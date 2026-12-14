import { Plugin, TFile, WorkspaceLeaf } from "obsidian";
import { HierarchyGraphView } from "./graphView";
import { HierarchyGraphSettingTab } from "./settingsTab";
import {
    DEFAULT_SETTINGS,
    HierarchyGraphSettings,
    VIEW_TYPE_HIERARCHY_GRAPH,
} from "./types";
import { VaultHierarchyIndex } from "./vaultIndex";

export default class HierarchyGraphPlugin extends Plugin {
    settings: HierarchyGraphSettings = { ...DEFAULT_SETTINGS };
    index!: VaultHierarchyIndex;
    private refreshTimer: number | null = null;

    async onload(): Promise<void> {
        await this.loadSettings();
        this.index = new VaultHierarchyIndex(this.app, () => this.settings);

        this.registerView(
            VIEW_TYPE_HIERARCHY_GRAPH,
            (leaf) => new HierarchyGraphView(leaf, this)
        );

        this.addRibbonIcon("git-fork", "Open Hierarchy Graph", () => {
            this.activateView();
        });

        this.addCommands();
        this.addSettingTab(new HierarchyGraphSettingTab(this.app, this));

        this.app.workspace.onLayoutReady(() => {
            this.index.rebuild();
            this.refreshOpenViews();
        });

        this.registerEvent(
            this.app.workspace.on("active-leaf-change", (leaf) => {
                if (!leaf) return;
                const viewFile = (leaf.view as { file?: TFile }).file;
                if (viewFile instanceof TFile && viewFile.extension === "md") {
                    for (const graphView of this.getOpenViews()) {
                        graphView.setCenterPath(viewFile.path);
                    }
                }
            })
        );

        this.registerEvent(
            this.app.metadataCache.on("changed", (file) => {
                if (file.extension !== "md") return;
                this.index.updateFile(file);
                this.scheduleRefresh();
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
    }

    async loadSettings(): Promise<void> {
        const data = await this.loadData();
        this.settings = Object.assign({}, DEFAULT_SETTINGS, data ?? {});
        if (!Array.isArray(this.settings.nodeStyleRules)) {
            this.settings.nodeStyleRules = [];
        }
    }

    async saveSettings(): Promise<void> {
        await this.saveData(this.settings);
    }

    async activateView(): Promise<void> {
        const { workspace } = this.app;
        const activeFile = workspace.getActiveFile();

        let leaf: WorkspaceLeaf | null =
            workspace.getLeavesOfType(VIEW_TYPE_HIERARCHY_GRAPH)[0] ?? null;
        if (!leaf) {
            leaf = workspace.getRightLeaf(false);
            if (!leaf) {
                leaf = workspace.getLeaf(true);
            }
            await leaf.setViewState({
                type: VIEW_TYPE_HIERARCHY_GRAPH,
                active: true,
            });
        }

        workspace.revealLeaf(leaf);
        if (activeFile instanceof TFile && activeFile.extension === "md") {
            const view = leaf.view;
            if (view instanceof HierarchyGraphView) {
                view.setCenterPath(activeFile.path, true);
            }
        }
    }

    getOpenViews(): HierarchyGraphView[] {
        return this.app.workspace
            .getLeavesOfType(VIEW_TYPE_HIERARCHY_GRAPH)
            .map((leaf) => leaf.view)
            .filter((view): view is HierarchyGraphView => view instanceof HierarchyGraphView);
    }

    refreshOpenViews(): void {
        for (const view of this.getOpenViews()) {
            view.refresh();
        }
    }

    rebuildIndexAndRefresh(): void {
        this.index.rebuild();
        this.refreshOpenViews();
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
            id: "open-hierarchy-graph",
            name: "Open Hierarchy Graph",
            callback: () => {
                this.activateView();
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
