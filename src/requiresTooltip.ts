import { App } from "obsidian";
import { RequiresEntry } from "./types";

export class RequiresTooltip {
    private app: App;
    private containerEl: HTMLElement;
    private tooltipEl: HTMLDivElement;
    private hideTimer: number | null = null;
    private onOpenNote: (path: string, forceNewTab?: boolean) => void;

    constructor(
        app: App,
        containerEl: HTMLElement,
        onOpenNote: (path: string, forceNewTab?: boolean) => void
    ) {
        this.app = app;
        this.containerEl = containerEl;
        this.onOpenNote = onOpenNote;

        this.tooltipEl = this.containerEl.createDiv({
            cls: "hg-requires-tooltip is-hidden",
        });

        this.tooltipEl.addEventListener("mouseenter", () => {
            this.cancelHide();
        });
        this.tooltipEl.addEventListener("mouseleave", () => {
            this.scheduleHide();
        });
    }

    show(
        nodeLabel: string,
        entries: RequiresEntry[],
        clientX: number,
        clientY: number
    ): void {
        this.cancelHide();
        if (entries.length === 0) {
            this.hideImmediate();
            return;
        }

        this.tooltipEl.empty();

        const header = this.tooltipEl.createDiv({ cls: "hg-requires-header" });
        header.createSpan({ cls: "hg-requires-title", text: nodeLabel });
        header.createSpan({
            cls: "hg-requires-badge",
            text: `Requires (${entries.length})`,
        });

        const list = this.tooltipEl.createEl("ul", { cls: "hg-requires-list" });
        for (const entry of entries) {
            const li = list.createEl("li");
            if (entry.resolved && entry.path) {
                const link = li.createEl("a", {
                    cls: "hg-requires-link",
                    text: entry.label,
                    href: "#",
                });
                const targetPath = entry.path;
                link.addEventListener("click", (evt) => {
                    evt.preventDefault();
                    evt.stopPropagation();
                    this.hideImmediate();
                    this.onOpenNote(targetPath, evt.metaKey || evt.ctrlKey);
                });
            } else {
                li.addClass("is-unresolved");
                li.setText(entry.label);
            }
        }

        this.tooltipEl.removeClass("is-hidden");
        this.position(clientX, clientY);
    }

    private position(clientX: number, clientY: number): void {
        const rect = this.containerEl.getBoundingClientRect();
        const width = this.tooltipEl.offsetWidth || 260;
        const height = this.tooltipEl.offsetHeight || 120;

        let x = clientX - rect.left + 14;
        let y = clientY - rect.top + 14;

        const maxX = Math.max(8, rect.width - width - 8);
        const maxY = Math.max(8, rect.height - height - 8);

        x = Math.min(Math.max(8, x), maxX);
        y = Math.min(Math.max(8, y), maxY);

        this.tooltipEl.setCssStyles({
            left: `${x}px`,
            top: `${y}px`,
        });
    }

    scheduleHide(): void {
        this.cancelHide();
        this.hideTimer = window.setTimeout(() => {
            this.hideTimer = null;
            this.hideImmediate();
        }, 180);
    }

    private cancelHide(): void {
        if (this.hideTimer !== null) {
            window.clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }
    }

    hideImmediate(): void {
        this.cancelHide();
        this.tooltipEl.addClass("is-hidden");
    }

    destroy(): void {
        this.cancelHide();
        this.tooltipEl.remove();
    }
}
