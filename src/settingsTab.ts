import { App, PluginSettingTab, Setting } from "obsidian";
import type StructuredGraphPlugin from "./main";
import { NodeShapeType, NodeStyleMatchType, NodeStyleRule } from "./types";

const SHAPE_OPTIONS: Record<NodeShapeType, string> = {
    ellipse: "Circle (Ellipse)",
    "round-rectangle": "Rounded Rectangle",
    rectangle: "Rectangle",
    hexagon: "Hexagon",
    diamond: "Diamond",
    triangle: "Triangle",
};

export class StructuredGraphSettingTab extends PluginSettingTab {
    private plugin: StructuredGraphPlugin;

    constructor(app: App, plugin: StructuredGraphPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    private parseCsv(value: string): string[] {
        return value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();

        containerEl.createEl("h2", { text: "Structured Graph Settings" });

        // -------------------- Frontmatter Fields --------------------
        containerEl.createEl("h3", { text: "Frontmatter Fields" });

        new Setting(containerEl)
            .setName("Parent fields")
            .setDesc("Comma-separated YAML keys pointing upward to parent notes (placed above).")
            .addText((text) =>
                text
                    .setPlaceholder("up, parent, parents")
                    .setValue(this.plugin.settings.upFields.join(", "))
                    .onChange(async (value) => {
                        this.plugin.settings.upFields = this.parseCsv(value);
                        await this.plugin.saveSettings();
                        this.plugin.rebuildIndexAndRefresh();
                    })
            );

        new Setting(containerEl)
            .setName("Child fields")
            .setDesc("Comma-separated YAML keys pointing downward to child notes (placed below).")
            .addText((text) =>
                text
                    .setPlaceholder("down, child, childs")
                    .setValue(this.plugin.settings.downFields.join(", "))
                    .onChange(async (value) => {
                        this.plugin.settings.downFields = this.parseCsv(value);
                        await this.plugin.saveSettings();
                        this.plugin.rebuildIndexAndRefresh();
                    })
            );

        new Setting(containerEl)
            .setName("Sibling fields")
            .setDesc("Comma-separated YAML keys for sibling notes (placed on the same level).")
            .addText((text) =>
                text
                    .setPlaceholder("sibling, siblings")
                    .setValue(this.plugin.settings.siblingFields.join(", "))
                    .onChange(async (value) => {
                        this.plugin.settings.siblingFields = this.parseCsv(value);
                        await this.plugin.saveSettings();
                        this.plugin.rebuildIndexAndRefresh();
                    })
            );

        new Setting(containerEl)
            .setName("Requires fields")
            .setDesc("Comma-separated YAML keys shown in the interactive hover list.")
            .addText((text) =>
                text
                    .setPlaceholder("requires")
                    .setValue(this.plugin.settings.requiresFields.join(", "))
                    .onChange(async (value) => {
                        this.plugin.settings.requiresFields = this.parseCsv(value);
                        await this.plugin.saveSettings();
                        this.plugin.rebuildIndexAndRefresh();
                    })
            );

        new Setting(containerEl)
            .setName("Label field")
            .setDesc("Frontmatter property used as the node display label instead of filename (leave empty to always use filename).")
            .addText((text) =>
                text
                    .setPlaceholder("aliases")
                    .setValue(this.plugin.settings.labelField)
                    .onChange(async (value) => {
                        this.plugin.settings.labelField = value.trim();
                        await this.plugin.saveSettings();
                        this.plugin.rebuildIndexAndRefresh();
                    })
            );

        new Setting(containerEl)
            .setName("Boolean status field (optional)")
            .setDesc("Optional true/false frontmatter field rendered as a green/red border (e.g. `correct`, `reviewed`). Leave empty to disable.")
            .addText((text) =>
                text
                    .setPlaceholder("e.g. reviewed")
                    .setValue(this.plugin.settings.statusField)
                    .onChange(async (value) => {
                        this.plugin.settings.statusField = value.trim();
                        await this.plugin.saveSettings();
                        this.plugin.refreshOpenViews();
                    })
            );

        new Setting(containerEl)
            .setName("Show status border")
            .setDesc("Highlight nodes with green/red borders based on the configured boolean status field.")
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.showStatusBorder)
                    .onChange(async (value) => {
                        this.plugin.settings.showStatusBorder = value;
                        await this.plugin.saveSettings();
                        this.plugin.refreshOpenViews();
                    })
            );

        // -------------------- Node Appearance & Style Rules --------------------
        containerEl.createEl("h3", { text: "Node Appearance & Style Rules" });

        new Setting(containerEl)
            .setName("Default node shape & color")
            .setDesc("Applied to notes that do not match any custom rule below.")
            .addDropdown((dd) => {
                for (const [key, label] of Object.entries(SHAPE_OPTIONS)) {
                    dd.addOption(key, label);
                }
                dd.setValue(this.plugin.settings.defaultNodeShape).onChange(async (value) => {
                    this.plugin.settings.defaultNodeShape = value as NodeShapeType;
                    await this.plugin.saveSettings();
                    this.plugin.refreshOpenViews();
                });
            })
            .addColorPicker((cp) =>
                cp
                    .setValue(this.plugin.settings.defaultNodeColor)
                    .onChange(async (value) => {
                        this.plugin.settings.defaultNodeColor = value;
                        await this.plugin.saveSettings();
                        this.plugin.refreshOpenViews();
                    })
            );

        const rulesDesc = containerEl.createEl("p", {
            cls: "setting-item-description",
            text: "Style rules are evaluated top-to-bottom (first match wins). Match either a folder path prefix (e.g. `Indexes/`) or a tag (e.g. `#project`).",
        });
        rulesDesc.style.marginBottom = "8px";

        const rulesContainer = containerEl.createDiv({ cls: "hg-style-rules-list" });
        this.renderStyleRules(rulesContainer);

        new Setting(containerEl).addButton((btn) =>
            btn
                .setButtonText("Add style rule")
                .setCta()
                .onClick(async () => {
                    const newRule: NodeStyleRule = {
                        matchType: "folder",
                        pattern: "",
                        shape: "hexagon",
                        color: "#e0b152",
                    };
                    this.plugin.settings.nodeStyleRules.push(newRule);
                    await this.plugin.saveSettings();
                    this.renderStyleRules(rulesContainer);
                })
        );

        // -------------------- Graph & Interaction --------------------
        containerEl.createEl("h3", { text: "Graph & Interaction" });

        new Setting(containerEl)
            .setName("Default depth")
            .setDesc("Number of hierarchy hops displayed around the active note.")
            .addDropdown((dd) =>
                dd
                    .addOption("1", "1 hop")
                    .addOption("2", "2 hops")
                    .addOption("3", "3 hops")
                    .addOption("0", "Full connected hierarchy (∞)")
                    .setValue(String(this.plugin.settings.defaultDepth))
                    .onChange(async (value) => {
                        this.plugin.settings.defaultDepth = Number(value);
                        await this.plugin.saveSettings();
                    })
            );

        new Setting(containerEl)
            .setName("Show requires on hover")
            .setDesc("Display the interactive requires list when hovering over a node and outline nodes that have prerequisites.")
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.showRequiresOnHover)
                    .onChange(async (value) => {
                        this.plugin.settings.showRequiresOnHover = value;
                        await this.plugin.saveSettings();
                        this.plugin.refreshOpenViews(true);
                    })
            );

        new Setting(containerEl)
            .setName("Open note in new tab on click")
            .setDesc("Single-click opens the note in a new tab; double-click focuses that note as the new tree center.")
            .addToggle((toggle) =>
                toggle
                    .setValue(this.plugin.settings.openInNewTab)
                    .onChange(async (value) => {
                        this.plugin.settings.openInNewTab = value;
                        await this.plugin.saveSettings();
                    })
            );

        new Setting(containerEl)
            .setName("Horizontal node spacing")
            .setDesc("Horizontal distance in pixels between neighboring nodes on the same level.")
            .addText((text) =>
                text
                    .setValue(String(this.plugin.settings.treeStepX))
                    .onChange(async (value) => {
                        const parsed = parseInt(value, 10);
                        if (!isNaN(parsed) && parsed >= 80) {
                            this.plugin.settings.treeStepX = parsed;
                            await this.plugin.saveSettings();
                            this.plugin.refreshOpenViews();
                        }
                    })
            );

        new Setting(containerEl)
            .setName("Vertical level spacing")
            .setDesc("Vertical distance in pixels between parent, current, and child levels.")
            .addText((text) =>
                text
                    .setValue(String(this.plugin.settings.treeStepY))
                    .onChange(async (value) => {
                        const parsed = parseInt(value, 10);
                        if (!isNaN(parsed) && parsed >= 60) {
                            this.plugin.settings.treeStepY = parsed;
                            await this.plugin.saveSettings();
                            this.plugin.refreshOpenViews();
                        }
                    })
            );
    }

    private renderStyleRules(container: HTMLElement): void {
        container.empty();

        this.plugin.settings.nodeStyleRules.forEach((rule, index) => {
            const row = new Setting(container);
            row.settingEl.addClass("hg-style-rule-row");

            row.addDropdown((dd) =>
                dd
                    .addOption("folder", "Folder")
                    .addOption("tag", "Tag")
                    .setValue(rule.matchType)
                    .onChange(async (value) => {
                        rule.matchType = value as NodeStyleMatchType;
                        await this.plugin.saveSettings();
                        this.plugin.refreshOpenViews();
                    })
            );

            row.addText((text) => {
                text.setPlaceholder(rule.matchType === "folder" ? "Folder/Path/" : "#tag")
                    .setValue(rule.pattern)
                    .onChange(async (value) => {
                        rule.pattern = value;
                        await this.plugin.saveSettings();
                        this.plugin.refreshOpenViews();
                    });
            });

            row.addDropdown((dd) => {
                for (const [key, label] of Object.entries(SHAPE_OPTIONS)) {
                    dd.addOption(key, label);
                }
                dd.setValue(rule.shape).onChange(async (value) => {
                    rule.shape = value as NodeShapeType;
                    await this.plugin.saveSettings();
                    this.plugin.refreshOpenViews();
                });
            });

            row.addColorPicker((cp) =>
                cp.setValue(rule.color).onChange(async (value) => {
                    rule.color = value;
                    await this.plugin.saveSettings();
                    this.plugin.refreshOpenViews();
                })
            );

            row.addExtraButton((btn) =>
                btn
                    .setIcon("trash")
                    .setTooltip("Delete rule")
                    .onClick(async () => {
                        this.plugin.settings.nodeStyleRules.splice(index, 1);
                        await this.plugin.saveSettings();
                        this.renderStyleRules(container);
                        this.plugin.refreshOpenViews();
                    })
            );
        });
    }
}
