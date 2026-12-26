import { ItemView, setIcon, TFile, ViewStateResult, WorkspaceLeaf } from "obsidian";
import cytoscape, { Core, ElementDefinition, NodeSingular, StylesheetStyle } from "cytoscape";
import { computeTreePositions } from "./layouts";
import { RequiresTooltip } from "./requiresTooltip";
import {
    DepthDirection,
    GraphNodeData,
    StructuredGraphViewState,
    SubgraphData,
    VIEW_TYPE_STRUCTURED_GRAPH,
} from "./types";
import type StructuredGraphPlugin from "./main";

export class StructuredGraphView extends ItemView {
    private plugin: StructuredGraphPlugin;
    private cy: Core | null = null;
    private resizeObserver: ResizeObserver | null = null;
    private requiresTooltip: RequiresTooltip | null = null;

    private centerPath: string | null = null;
    private depth: number;
    private direction: DepthDirection;
    private isLocked = false;
    private searchQuery = "";

    private toolbarEl!: HTMLDivElement;
    private canvasEl!: HTMLDivElement;
    private emptyEl!: HTMLDivElement;
    private footerEl!: HTMLDivElement;
    private searchInput!: HTMLInputElement;

    private depthButtons = new Map<number, HTMLButtonElement>();
    private directionButtons = new Map<DepthDirection, HTMLButtonElement>();
    private requiresBtn!: HTMLButtonElement;
    private lockBtn!: HTMLButtonElement;
    private popoutBtn!: HTMLButtonElement;

    private tapTimer: number | null = null;
    private lastTappedId: string | null = null;
    private pendingRender = false;
    private lastWidth = 0;
    private lastHeight = 0;
    private lastSubgraphSignature = "";

    constructor(leaf: WorkspaceLeaf, plugin: StructuredGraphPlugin) {
        super(leaf);
        this.plugin = plugin;
        this.depth = plugin.settings.defaultDepth;
        this.direction = plugin.settings.defaultDirection;
    }

    getViewType(): string {
        return VIEW_TYPE_STRUCTURED_GRAPH;
    }

    getDisplayText(): string {
        return "Structured Graph";
    }

    getIcon(): string {
        return "git-fork";
    }

    getCenterPath(): string | null {
        return this.centerPath;
    }

    getState(): Record<string, unknown> {
        return {
            centerPath: this.centerPath,
            depth: this.depth,
            direction: this.direction,
            searchQuery: this.searchQuery,
            isLocked: this.isLocked,
        };
    }

    async setState(state: unknown, result: ViewStateResult): Promise<void> {
        await super.setState(state, result);
        if (state && typeof state === "object") {
            this.applyState(state as StructuredGraphViewState);
        }
    }

    applyState(state: StructuredGraphViewState): void {
        if (state.centerPath !== undefined) {
            this.centerPath = typeof state.centerPath === "string" ? state.centerPath : null;
        }
        if (typeof state.depth === "number" && !isNaN(state.depth)) {
            this.depth = state.depth;
        }
        if (state.direction === "both" || state.direction === "up" || state.direction === "down") {
            this.direction = state.direction;
        }
        if (typeof state.searchQuery === "string") {
            this.searchQuery = state.searchQuery;
            if (this.searchInput) {
                this.searchInput.value = this.searchQuery;
            }
        }
        if (typeof state.isLocked === "boolean") {
            this.isLocked = state.isLocked;
        }
        if (this.requiresBtn && this.lockBtn && this.popoutBtn) {
            this.updateToolbarState();
        }
        if (this.canvasEl) {
            this.renderGraph(true);
        }
    }

    private isInMainTab(): boolean {
        return this.leaf.getRoot() === this.app.workspace.rootSplit;
    }

    async onOpen(): Promise<void> {
        const container = this.contentEl;
        container.empty();
        container.addClass("hg-view-container");

        this.buildToolbar(container);
        this.canvasEl = container.createDiv({ cls: "hg-canvas" });
        this.emptyEl = container.createDiv({
            cls: "hg-empty-state is-hidden",
            text: "Open a Markdown note to display its hierarchy.",
        });
        this.footerEl = container.createDiv({ cls: "hg-footer" });

        this.requiresTooltip = new RequiresTooltip(this.app, container, (path, forceNewTab) => {
            this.openNote(path, forceNewTab);
        });

        this.resizeObserver = new ResizeObserver((entries) => {
            const rect = entries[0]?.contentRect;
            const w = Math.round(rect?.width ?? this.canvasEl.clientWidth);
            const h = Math.round(rect?.height ?? this.canvasEl.clientHeight);
            if (w === this.lastWidth && h === this.lastHeight) return;
            this.lastWidth = w;
            this.lastHeight = h;
            if (w > 0 && h > 0) {
                if (this.pendingRender) {
                    this.pendingRender = false;
                    this.renderGraph(true);
                } else {
                    this.cy?.resize();
                }
            }
        });
        this.resizeObserver.observe(this.canvasEl);

        if (!this.centerPath) {
            const activeFile = this.app.workspace.getActiveFile();
            if (activeFile && activeFile.extension === "md") {
                this.centerPath = activeFile.path;
            }
        }
        this.updateToolbarState();
        this.renderGraph();
    }

    async onClose(): Promise<void> {
        if (this.tapTimer !== null) {
            window.clearTimeout(this.tapTimer);
            this.tapTimer = null;
        }
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.requiresTooltip?.destroy();
        this.requiresTooltip = null;
        this.cy?.destroy();
        this.cy = null;
    }

    setDepth(depth: number): void {
        this.depth = depth;
        this.updateToolbarState();
        this.renderGraph();
    }

    setDirection(direction: DepthDirection): void {
        if (this.direction === direction) return;
        this.direction = direction;
        this.updateToolbarState();
        this.renderGraph();
    }

    toggleRequiresHover(): void {
        this.plugin.settings.showRequiresOnHover = !this.plugin.settings.showRequiresOnHover;
        void this.plugin.saveSettings();
        if (!this.plugin.settings.showRequiresOnHover) {
            this.requiresTooltip?.hideImmediate();
        }
        this.updateToolbarState();
        this.applyRequiresIndicatorClass();
    }

    setCenterPath(path: string, force = false): void {
        if (this.isLocked && !force) return;
        if (this.centerPath === path && !force) return;
        this.centerPath = path;
        this.renderGraph();
    }

    refresh(force = false): void {
        this.renderGraph(force);
    }

    private buildToolbar(parent: HTMLElement): void {
        this.toolbarEl = parent.createDiv({ cls: "hg-toolbar" });

        const depthGroup = this.toolbarEl.createDiv({ cls: "hg-btn-group" });
        for (const [val, label] of [[1, "1"], [2, "2"], [3, "3"], [0, "∞"]] as [number, string][]) {
            const btn = depthGroup.createEl("button", {
                cls: "hg-btn hg-btn-compact",
                text: label,
                attr: { title: val === 0 ? "Show full connected hierarchy" : `Depth: ${val} hop(s)` },
            });
            btn.addEventListener("click", () => this.setDepth(val));
            this.depthButtons.set(val, btn);
        }

        const directionGroup = this.toolbarEl.createDiv({ cls: "hg-btn-group" });
        const directionDefs: [DepthDirection, string, string][] = [
            ["up", "arrow-up", "Direction: Up only (parents & siblings)"],
            ["both", "arrow-up-down", "Direction: Both directions (up & down)"],
            ["down", "arrow-down", "Direction: Down only (children & siblings)"],
        ];
        for (const [dir, icon, tooltip] of directionDefs) {
            const btn = directionGroup.createEl("button", {
                cls: "hg-btn hg-btn-icon-only",
                attr: { title: tooltip, "aria-label": tooltip },
            });
            setIcon(btn, icon);
            btn.addEventListener("click", () => this.setDirection(dir));
            this.directionButtons.set(dir, btn);
        }

        const actionsGroup = this.toolbarEl.createDiv({ cls: "hg-btn-group" });

        this.requiresBtn = actionsGroup.createEl("button", {
            cls: "hg-btn",
            attr: { title: "Toggle requires hover list" },
        });
        setIcon(this.requiresBtn.createSpan({ cls: "hg-btn-icon" }), "list-checks");
        this.requiresBtn.createSpan({ text: "Requires" });
        this.requiresBtn.addEventListener("click", () => this.toggleRequiresHover());

        this.lockBtn = actionsGroup.createEl("button", {
            cls: "hg-btn hg-btn-icon-only",
            attr: { title: "Lock current center note" },
        });
        this.lockBtn.addEventListener("click", () => {
            this.isLocked = !this.isLocked;
            this.updateToolbarState();
        });

        const fitBtn = actionsGroup.createEl("button", {
            cls: "hg-btn hg-btn-icon-only",
            attr: { title: "Fit graph to view" },
        });
        setIcon(fitBtn, "maximize-2");
        fitBtn.addEventListener("click", () => {
            this.cy?.fit(undefined, 36);
        });

        this.popoutBtn = actionsGroup.createEl("button", {
            cls: "hg-btn hg-btn-icon-only",
        });
        this.popoutBtn.addEventListener("click", () => {
            const state: StructuredGraphViewState = {
                centerPath: this.centerPath,
                depth: this.depth,
                direction: this.direction,
                searchQuery: this.searchQuery,
                isLocked: this.isLocked,
            };
            if (this.isInMainTab()) {
                void this.plugin.openInSidebar(state);
            } else {
                void this.plugin.openInTab(state, false);
            }
        });

        this.searchInput = this.toolbarEl.createEl("input", {
            cls: "hg-search-input",
            type: "search",
            placeholder: "Filter (name / #tag)…",
        });
        this.searchInput.addEventListener("input", () => {
            this.searchQuery = this.searchInput.value;
            this.renderGraph();
        });

        this.updateToolbarState();
    }

    private updateToolbarState(): void {
        for (const [d, btn] of this.depthButtons) {
            btn.toggleClass("is-active", d === this.depth);
        }
        for (const [dir, btn] of this.directionButtons) {
            btn.toggleClass("is-active", dir === this.direction);
        }
        this.requiresBtn.toggleClass("is-active", this.plugin.settings.showRequiresOnHover);
        this.lockBtn.toggleClass("is-active", this.isLocked);
        this.lockBtn.empty();
        setIcon(this.lockBtn, this.isLocked ? "lock" : "unlock");
        this.updatePopoutButton();
    }

    private updatePopoutButton(): void {
        if (!this.popoutBtn) return;
        const inTab = this.isInMainTab();
        const tooltip = inTab ? "Open graph in right sidebar" : "Open graph in new tab";
        this.popoutBtn.setAttribute("title", tooltip);
        this.popoutBtn.setAttribute("aria-label", tooltip);
        this.popoutBtn.empty();
        setIcon(this.popoutBtn, inTab ? "panel-right" : "external-link");
    }

    private renderGraph(force = false): void {
        this.requiresTooltip?.hideImmediate();
        this.updatePopoutButton();

        if (!this.centerPath || !this.app.vault.getFileByPath(this.centerPath)) {
            this.emptyEl.removeClass("is-hidden");
            this.footerEl.setText("");
            this.lastSubgraphSignature = "";
            this.pendingRender = false;
            this.cy?.destroy();
            this.cy = null;
            return;
        }
        this.emptyEl.addClass("is-hidden");

        if (this.canvasEl.clientWidth === 0 || this.canvasEl.clientHeight === 0) {
            this.pendingRender = true;
            return;
        }
        this.pendingRender = false;

        const subgraph = this.plugin.index.extractSubgraph(
            this.centerPath,
            this.depth,
            this.searchQuery,
            this.direction
        );

        const nextSignature = this.computeSubgraphSignature(subgraph);
        if (!force && this.cy && nextSignature === this.lastSubgraphSignature) {
            return;
        }
        this.lastSubgraphSignature = nextSignature;

        const elements = this.buildElements(subgraph);

        this.cy?.destroy();
        this.cy = cytoscape({
            container: this.canvasEl,
            elements,
            style: this.getCytoscapeStyle(),
            minZoom: 0.15,
            maxZoom: 3.5,
            wheelSensitivity: 0.25,
        });

        this.applyLayout(subgraph);
        this.applyRequiresIndicatorClass();
        this.bindCytoscapeEvents();
        this.updateFooter(subgraph);
    }

    private computeSubgraphSignature(subgraph: SubgraphData): string {
        const s = this.plugin.settings;
        const header = `${this.centerPath}|${this.depth}|${this.direction}|${this.searchQuery}|${s.treeStepX}|${s.treeStepY}`;
        const nodesSig = subgraph.nodes
            .map(
                (n) =>
                    `${n.id}:${n.label}:${n.shape}:${n.color}:${n.requiresCount}:${n.isCenter ? 1 : 0}`
            )
            .join(";");
        const edgesSig = subgraph.edges.map((e) => e.id).join(";");
        return `${header}#${nodesSig}#${edgesSig}`;
    }

    private buildElements(subgraph: SubgraphData): ElementDefinition[] {
        const elements: ElementDefinition[] = [];

        for (const node of subgraph.nodes) {
            const classes: string[] = [];
            if (node.isCenter) classes.push("is-center");
            if (this.plugin.settings.showRequiresOnHover && node.requiresCount > 0) {
                classes.push("has-requires");
            }

            elements.push({
                group: "nodes",
                data: {
                    id: node.id,
                    label: this.truncateLabel(node.label, 38),
                    fullLabel: node.label,
                    shape: node.shape,
                    color: node.color,
                    requiresCount: node.requiresCount,
                },
                classes: classes.join(" "),
            });
        }

        for (const edge of subgraph.edges) {
            elements.push({
                group: "edges",
                data: {
                    id: edge.id,
                    source: edge.source,
                    target: edge.target,
                    kind: edge.kind,
                    linkType: edge.linkType,
                },
                classes: `edge-${edge.kind}`,
            });
        }

        return elements;
    }

    private applyLayout(subgraph: SubgraphData): void {
        if (!this.cy || !this.centerPath) return;

        const positions = Object.fromEntries(
            computeTreePositions(
                subgraph,
                this.centerPath,
                this.plugin.settings.treeStepX,
                this.plugin.settings.treeStepY
            )
        );
        this.cy
            .layout({
                name: "preset",
                positions,
                fit: true,
                padding: 40,
            })
            .run();
    }

    private applyRequiresIndicatorClass(): void {
        if (!this.cy) return;
        const show = this.plugin.settings.showRequiresOnHover;
        this.cy.nodes().forEach((node) => {
            const count = (node.data("requiresCount") as number | undefined) ?? 0;
            node.toggleClass("has-requires", show && count > 0);
        });
    }

    private bindCytoscapeEvents(): void {
        if (!this.cy) return;

        this.cy.on("mouseover", "node", (evt) => {
            const node = evt.target as NodeSingular;
            node.addClass("is-hovered");
            node.connectedEdges().addClass("is-highlighted");

            if (!this.plugin.settings.showRequiresOnHover) return;
            const nodeId = node.id();
            const entries = this.plugin.index.getRequires(nodeId);
            if (entries.length === 0) return;

            const orig = evt.originalEvent as MouseEvent | undefined;
            const rect = this.canvasEl.getBoundingClientRect();
            const clientX =
                orig && typeof orig.clientX === "number"
                    ? orig.clientX
                    : rect.left + evt.renderedPosition.x;
            const clientY =
                orig && typeof orig.clientY === "number"
                    ? orig.clientY
                    : rect.top + evt.renderedPosition.y;

            const fullLabel = node.data("fullLabel") as string | undefined;
            const shortLabel = node.data("label") as string | undefined;
            this.requiresTooltip?.show(
                fullLabel ?? shortLabel ?? nodeId,
                entries,
                clientX,
                clientY
            );
        });

        this.cy.on("mouseout", "node", (evt) => {
            const node = evt.target as NodeSingular;
            node.removeClass("is-hovered");
            node.connectedEdges().removeClass("is-highlighted");
            this.requiresTooltip?.scheduleHide();
        });

        this.cy.on("pan zoom", () => {
            this.requiresTooltip?.hideImmediate();
        });

        this.cy.on("tap", "node", (evt) => {
            const node = evt.target as NodeSingular;
            const nodeId: string = node.id();
            const orig = evt.originalEvent as MouseEvent | undefined;
            const forceNewTab = Boolean(orig && (orig.metaKey || orig.ctrlKey));
            if (this.tapTimer !== null && this.lastTappedId === nodeId) {
                window.clearTimeout(this.tapTimer);
                this.tapTimer = null;
                this.lastTappedId = null;
                this.setCenterPath(nodeId, true);
                return;
            }

            if (this.tapTimer !== null) {
                window.clearTimeout(this.tapTimer);
            }
            this.lastTappedId = nodeId;
            this.tapTimer = window.setTimeout(() => {
                this.tapTimer = null;
                this.lastTappedId = null;
                this.openNote(nodeId, forceNewTab);
            }, 220);
        });
    }

    private resolveTargetLeaf(openNewTab: boolean): WorkspaceLeaf {
        if (openNewTab) {
            return this.app.workspace.getLeaf("tab");
        }

        const isReusableLeaf = (leaf: WorkspaceLeaf | null): leaf is WorkspaceLeaf =>
            Boolean(leaf && leaf !== this.leaf && !leaf.getViewState().pinned);

        const mdLeaves = this.app.workspace.getLeavesOfType("markdown");

        const lastMd = this.plugin.getLastMarkdownLeaf();
        if (isReusableLeaf(lastMd) && mdLeaves.includes(lastMd)) {
            return lastMd;
        }

        const recent = this.app.workspace.getMostRecentLeaf(this.app.workspace.rootSplit);
        if (isReusableLeaf(recent)) {
            return recent;
        }

        if (this.centerPath) {
            const centerLeaf = mdLeaves.find((l) => {
                const f = (l.view as { file?: TFile }).file;
                return f instanceof TFile && f.path === this.centerPath && isReusableLeaf(l);
            });
            if (centerLeaf) return centerLeaf;
        }

        const firstReusable = mdLeaves.find((l) => isReusableLeaf(l));
        if (firstReusable) return firstReusable;

        return this.app.workspace.getLeaf("tab");
    }

    private openNote(path: string, forceNewTab = false): void {
        const file = this.app.vault.getFileByPath(path);
        if (!(file instanceof TFile)) return;
        const leaf = this.resolveTargetLeaf(forceNewTab || this.plugin.settings.openInNewTab);
        void leaf.openFile(file);
        this.app.workspace.setActiveLeaf(leaf, { focus: true });
    }

    private updateFooter(subgraph: SubgraphData): void {
        const centerNode: GraphNodeData | undefined = subgraph.nodes.find((n) => n.isCenter);
        const title = centerNode?.label ?? this.centerPath ?? "";
        this.footerEl.setText(
            `${title}  •  ${subgraph.nodes.length} nodes, ${subgraph.edges.length} edges  •  Click: Open | Double-click: Focus`
        );
    }

    private truncateLabel(text: string, maxLen: number): string {
        if (text.length <= maxLen) return text;
        return text.slice(0, maxLen - 1) + "…";
    }

    private getCytoscapeStyle(): StylesheetStyle[] {
        const bodyStyle = getComputedStyle(document.body);
        const textColor = bodyStyle.getPropertyValue("--text-normal").trim() || "#dcddde";
        const mutedText = bodyStyle.getPropertyValue("--text-muted").trim() || "#999";
        const bgPrimary = bodyStyle.getPropertyValue("--background-primary").trim() || "#1e1e1e";

        return [
            {
                selector: "node",
                style: {
                    label: "data(label)",
                    "font-size": 11,
                    "font-family": "var(--font-interface, sans-serif)",
                    color: textColor,
                    "text-valign": "bottom",
                    "text-halign": "center",
                    "text-margin-y": 6,
                    "text-wrap": "wrap",
                    "text-max-width": "145px",
                    "text-background-color": bgPrimary,
                    "text-background-opacity": 0.78,
                    "text-background-padding": "2px",
                    "text-background-shape": "roundrectangle",
                    width: 30,
                    height: 30,
                    "background-color": "data(color)",
                    "border-width": 2,
                    "border-color": bgPrimary,
                    shape: "data(shape)" as unknown as cytoscape.Css.NodeShape,
                },
            },
            {
                selector: "node.has-requires",
                style: {
                    "outline-width": 2,
                    "outline-color": "#e05252",
                    "outline-offset": 3,
                    "outline-opacity": 0.75,
                },
            },
            {
                selector: "node.is-center",
                style: {
                    width: 38,
                    height: 38,
                    "border-color": "#f59e0b",
                    "border-width": 4,
                    "font-weight": "bold",
                },
            },
            {
                selector: "node.is-hovered",
                style: {
                    "overlay-color": "#f59e0b",
                    "overlay-opacity": 0.16,
                    "z-index": 20,
                },
            },
            {
                selector: "edge",
                style: {
                    width: 2,
                    "curve-style": "bezier",
                    "line-color": mutedText,
                    "target-arrow-color": mutedText,
                    "target-arrow-shape": "triangle",
                    "arrow-scale": 0.9,
                    opacity: 0.8,
                },
            },
            {
                selector: "edge.edge-hierarchy",
                style: {
                    "line-color": "#4c8bf5",
                    "target-arrow-color": "#4c8bf5",
                    "target-arrow-shape": "triangle",
                    width: 2.2,
                },
            },
            {
                selector: "edge.edge-sibling",
                style: {
                    "line-color": "#a78bfa",
                    "line-style": "dashed",
                    "target-arrow-shape": "none",
                    width: 2,
                },
            },
            {
                selector: "edge.is-highlighted",
                style: {
                    width: 3.4,
                    opacity: 1,
                    "z-index": 15,
                },
            },
        ];
    }
}
