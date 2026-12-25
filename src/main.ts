import { Plugin, TFile, WorkspaceLeaf } from "obsidian";
import { StructuredGraphView } from "./graphView";
import { StructuredGraphSettingTab } from "./settingsTab";
import {
    DEFAULT_SETTINGS,
    DepthDirection,
    StructuredGraphSettings,
    VIEW_TYPE_STRUCTURED_GRAPH,
} from "./types";
import { VaultHierarchyIndex } from "./vaultIndex";

export default class StructuredGraphPlugin extends Plugin {
    settings: StructuredGraphSettings = { ...DEFAULT_SETTINGS };
    index!: VaultHierarchyIndex;
    private refreshTimer: number | null = null;
    private lastMarkdownLeaf: WorkspaceLeaf | null = null;

    async onload(): Promise<void> {
        await this.loadSettings();
        this.index = new VaultHierarchyIndex(this.app, () => this.settings);

        this.registerView(
            VIEW_TYPE_STRUCTURED_GRAPH,
            (leaf) => new StructuredGraphView(leaf, this)
        );

        this.addRibbonIcon("git-fork", "Open Structured Graph", () => {
            void this.activateView();
        });

        this.addCommands();
        this.addSettingTab(new StructuredGraphSettingTab(this.app, this));

        this.app.workspace.onLayoutReady(() => {
            this.index.rebuild();
            this.refreshOpenViews();
        });

        this.registerEvent(
            this.app.workspace.on("active-leaf-change", (leaf) => {
                if (!leaf) return;
                const viewFile = (leaf.view as { file?: TFile }).file;
                if (viewFile instanceof TFile && viewFile.extension === "md") {
                    this.lastMarkdownLeaf = leaf;
                    for (const graphView of this.getOpenViews()) {
                        graphView.setCenterPath(viewFile.path);
                    }
                }
            })
        );

        this.registerEvent(
            this.app.metadataCache.on("changed", (file) => {
                if (file.extension !== "md") return;
                if (this.index.updateFile(file)) {
                    this.scheduleRefresh();
                }
            })
        );

        this.registerEvent(
            this.app.vault.on("delete", (file) => {
                this.index.removeFile(file.path);
                this.scheduleRefresh();
            })
        );

        this.registerEvent(
            this.app.vault.on("rename", (file, oldPath) => {
                this.index.removeFile(oldPath);
                if (file instanceof TFile) {
                    this.index.updateFile(file);
                }
                this.scheduleRefresh();
            })
        );
    }

    onunload(): void {
        if (this.refreshTimer !== null) {
            window.clearTimeout(this.refreshTimer);
            this.refreshTimer = null;
        }
        this.lastMarkdownLeaf = null;
    }

    getLastMarkdownLeaf(): WorkspaceLeaf | null {
        return this.lastMarkdownLeaf;
    }

    async loadSettings(): Promise<void> {
        const data = (await this.loadData()) as Partial<StructuredGraphSettings> | null;
        this.settings = Object.assign({}, DEFAULT_SETTINGS, data ?? {});
        if (!Array.isArray(this.settings.nodeStyleRules)) {
            this.settings.nodeStyleRules = [];
        }
        if (
            this.settings.defaultDirection !== "both" &&
            this.settings.defaultDirection !== "up" &&
            this.settings.defaultDirection !== "down"
        ) {
            this.settings.defaultDirection = "both";
        }
    }

    async saveSettings(): Promise<void> {
        await this.saveData(this.settings);
    }

    async activateView(): Promise<void> {
        const { workspace } = this.app;
        const activeFile = workspace.getActiveFile();

        let leaf: WorkspaceLeaf | null =
            workspace.getLeavesOfType(VIEW_TYPE_STRUCTURED_GRAPH)[0] ?? null;
        if (!leaf) {
            leaf = workspace.getRightLeaf(false);
            if (!leaf) {
                leaf = workspace.getLeaf(true);
            }
            await leaf.setViewState({
                type: VIEW_TYPE_STRUCTURED_GRAPH,
                active: true,
            });
        }

        await workspace.revealLeaf(leaf);
        if (activeFile instanceof TFile && activeFile.extension === "md") {
            const view = leaf.view;
            if (view instanceof StructuredGraphView) {
                view.setCenterPath(activeFile.path, true);
            }
        }
    }

    getOpenViews(): StructuredGraphView[] {
        return this.app.workspace
            .getLeavesOfType(VIEW_TYPE_STRUCTURED_GRAPH)
            .map((leaf) => leaf.view)
            .filter((view): view is StructuredGraphView => view instanceof StructuredGraphView);
    }

    refreshOpenViews(force = false): void {
        for (const view of this.getOpenViews()) {
            view.refresh(force);
        }
    }

    applyDirectionToOpenViews(direction: DepthDirection): void {
        for (const view of this.getOpenViews()) {
            view.setDirection(direction);
        }
    }

    rebuildIndexAndRefresh(): void {
        this.index.rebuild();
        this.refreshOpenViews(true);
    }

    private scheduleRefresh(): void {
        if (this.refreshTimer !== null) {
            window.clearTimeout(this.refreshTimer);
        }
        this.refreshTimer = window.setTimeout(() => {
            this.refreshTimer = null;
            this.refreshOpenViews();
        }, 250);
    }

    private addCommands(): void {
        this.addCommand({
            id: "open",
            name: "Open view",
            callback: () => {
                void this.activateView();
            },
        });

        this.addCommand({
            id: "toggle-requires",
            name: "Toggle requires hover list",
            checkCallback: (checking) => {
                const views = this.getOpenViews();
                if (views.length === 0) return false;
                if (!checking) {
                    views[0].toggleRequiresHover();
                }
                return true;
            },
        });
    }
}
