import { App, getAllTags, getLinkpath, TFile } from "obsidian";
import {
    GraphEdgeData,
    GraphNodeData,
    NodeShapeType,
    RequiresEntry,
    StructuredGraphSettings,
    SubgraphData,
} from "./types";

const MAX_TREE_NODES = 350;

export class VaultHierarchyIndex {
    private app: App;
    private getSettings: () => StructuredGraphSettings;
    private built = false;

    private parents = new Map<string, Set<string>>();
    private children = new Map<string, Set<string>>();
    private siblings = new Map<string, Set<string>>();
    private requiresMap = new Map<string, RequiresEntry[]>();

    private sourceContributions = new Map<
        string,
        {
            parents: string[];
            children: string[];
            siblings: string[];
        }
    >();
    private fileSignatures = new Map<string, string>();

    constructor(app: App, getSettings: () => StructuredGraphSettings) {
        this.app = app;
        this.getSettings = getSettings;
    }

    ensureBuilt(): void {
        if (this.built) return;
        this.rebuild();
    }

    rebuild(): void {
        this.parents.clear();
        this.children.clear();
        this.siblings.clear();
        this.requiresMap.clear();
        this.sourceContributions.clear();
        this.fileSignatures.clear();

        for (const file of this.app.vault.getMarkdownFiles()) {
            this.indexFile(file);
        }
        this.built = true;
    }

    updateFile(file: TFile): boolean {
        if (!this.built) return false;
        if (file.extension !== "md") {
            const hadEntry = this.fileSignatures.has(file.path);
            this.removeFile(file.path);
            return hadEntry;
        }
        const nextSig = this.computeFileSignature(file);
        if (this.fileSignatures.get(file.path) === nextSig) {
            return false;
        }
        this.removeFile(file.path);
        this.indexFile(file, nextSig);
        return true;
    }

    removeFile(path: string): void {
        if (!this.built) return;
        const contrib = this.sourceContributions.get(path);
        if (contrib) {
            for (const p of contrib.parents) {
                this.parents.get(path)?.delete(p);
                this.children.get(p)?.delete(path);
            }
            for (const c of contrib.children) {
                this.children.get(path)?.delete(c);
                this.parents.get(c)?.delete(path);
            }
            for (const s of contrib.siblings) {
                this.siblings.get(path)?.delete(s);
                this.siblings.get(s)?.delete(path);
            }
            this.sourceContributions.delete(path);
        }
        this.requiresMap.delete(path);
        this.fileSignatures.delete(path);
    }

    private normalizeFieldSet(fields: string[]): Set<string> {
        const set = new Set<string>();
        for (const f of fields) {
            const trimmed = f.trim().toLowerCase();
            if (trimmed) set.add(trimmed);
        }
        return set;
    }

    private ensureSet(map: Map<string, Set<string>>, key: string): Set<string> {
        let set = map.get(key);
        if (!set) {
            set = new Set<string>();
            map.set(key, set);
        }
        return set;
    }

    private computeFileSignature(file: TFile): string {
        const cache = this.app.metadataCache.getFileCache(file);
        if (!cache) return "";

        const settings = this.getSettings();
        const relevantKeys = new Set<string>([
            ...this.normalizeFieldSet(settings.upFields),
            ...this.normalizeFieldSet(settings.downFields),
            ...this.normalizeFieldSet(settings.siblingFields),
            ...this.normalizeFieldSet(settings.requiresFields),
        ]);
        const requiresSet = this.normalizeFieldSet(settings.requiresFields);

        const parts: string[] = [this.getFileDisplayLabel(file)];

        const statusKey = settings.statusField.trim();
        if (statusKey) {
            const statusVal: unknown = cache.frontmatter?.[statusKey];
            const statusText =
                typeof statusVal === "boolean" || typeof statusVal === "string" || typeof statusVal === "number"
                    ? String(statusVal)
                    : "";
            parts.push(`st:${statusText}`);
        }

        if (cache.frontmatterLinks) {
            for (const lc of cache.frontmatterLinks) {
                const k = lc.key.split(".")[0].trim().toLowerCase();
                if (relevantKeys.has(k)) {
                    parts.push(`fl:${k}:${lc.link}|${lc.displayText ?? ""}`);
                }
            }
        }

        if (cache.frontmatter) {
            for (const [fmKey, fmVal] of Object.entries(cache.frontmatter)) {
                if (requiresSet.has(fmKey.trim().toLowerCase()) && fmVal) {
                    parts.push(`rq:${JSON.stringify(fmVal)}`);
                }
            }
        }

        const tags = getAllTags(cache);
        if (tags && tags.length > 0) {
            parts.push(`tg:${tags.join(",")}`);
        }

        return parts.join("\x1f");
    }

    private indexFile(file: TFile, precomputedSignature?: string): void {
        const cache = this.app.metadataCache.getFileCache(file);
        if (!cache) return;

        this.fileSignatures.set(
            file.path,
            precomputedSignature ?? this.computeFileSignature(file)
        );

        const settings = this.getSettings();
        const upSet = this.normalizeFieldSet(settings.upFields);
        const downSet = this.normalizeFieldSet(settings.downFields);
        const siblingSet = this.normalizeFieldSet(settings.siblingFields);
        const requiresSet = this.normalizeFieldSet(settings.requiresFields);

        const contrib = {
            parents: [] as string[],
            children: [] as string[],
            siblings: [] as string[],
        };

        const requiresEntries: RequiresEntry[] = [];
        const seenRequires = new Set<string>();

        const addRequiresEntry = (rawLink: string, displayText?: string) => {
            const cleaned = getLinkpath(rawLink).trim();
            if (!cleaned) return;
            const targetFile = this.app.metadataCache.getFirstLinkpathDest(cleaned, file.path);
            const dedupeKey = targetFile ? targetFile.path : `unresolved:${cleaned.toLowerCase()}`;
            if (seenRequires.has(dedupeKey)) return;
            seenRequires.add(dedupeKey);

            if (targetFile) {
                requiresEntries.push({
                    path: targetFile.path,
                    label: this.getFileDisplayLabel(targetFile, displayText),
                    resolved: true,
                });
            } else {
                requiresEntries.push({
                    path: null,
                    label: displayText && displayText.trim() ? displayText.trim() : cleaned,
                    resolved: false,
                });
            }
        };

        if (cache.frontmatterLinks) {
            for (const linkCache of cache.frontmatterLinks) {
                const key = linkCache.key.split(".")[0].trim().toLowerCase();

                if (requiresSet.has(key)) {
                    addRequiresEntry(linkCache.link, linkCache.displayText);
                    continue;
                }

                const targetFile = this.app.metadataCache.getFirstLinkpathDest(
                    getLinkpath(linkCache.link),
                    file.path
                );
                if (!targetFile || targetFile.path === file.path) continue;
                const targetPath = targetFile.path;

                if (upSet.has(key)) {
                    this.ensureSet(this.parents, file.path).add(targetPath);
                    this.ensureSet(this.children, targetPath).add(file.path);
                    contrib.parents.push(targetPath);
                } else if (downSet.has(key)) {
                    this.ensureSet(this.children, file.path).add(targetPath);
                    this.ensureSet(this.parents, targetPath).add(file.path);
                    contrib.children.push(targetPath);
                } else if (siblingSet.has(key)) {
                    this.ensureSet(this.siblings, file.path).add(targetPath);
                    this.ensureSet(this.siblings, targetPath).add(file.path);
                    contrib.siblings.push(targetPath);
                }
            }
        }

        // Fallback for plain string/array values in configured requires frontmatter fields
        const fm = cache.frontmatter;
        if (fm) {
            for (const [fmKey, fmVal] of Object.entries(fm)) {
                if (!requiresSet.has(fmKey.trim().toLowerCase()) || !fmVal) continue;
                const values = Array.isArray(fmVal) ? fmVal : [fmVal];
                for (const val of values) {
                    if (typeof val !== "string") continue;
                    const trimmed = val.trim();
                    if (!trimmed) continue;
                    if (trimmed.startsWith("[[") && trimmed.endsWith("]]")) {
                        const inner = trimmed.slice(2, -2);
                        const pipeIdx = inner.indexOf("|");
                        const linkTarget = pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner;
                        const display = pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : undefined;
                        addRequiresEntry(linkTarget, display);
                    } else {
                        addRequiresEntry(trimmed);
                    }
                }
            }
        }

        if (requiresEntries.length > 0) {
            this.requiresMap.set(file.path, requiresEntries);
        }

        this.sourceContributions.set(file.path, contrib);
    }

    getRequires(path: string): RequiresEntry[] {
        this.ensureBuilt();
        return this.requiresMap.get(path) ?? [];
    }

    getFileDisplayLabel(file: TFile, fallbackDisplay?: string): string {
        const labelKey = this.getSettings().labelField.trim();
        if (labelKey) {
            const fmVal: unknown = this.app.metadataCache.getFileCache(file)?.frontmatter?.[labelKey];
            if (Array.isArray(fmVal) && fmVal.length > 0 && typeof fmVal[0] === "string" && fmVal[0].trim()) {
                return fmVal[0].trim();
            }
            if (typeof fmVal === "string" && fmVal.trim()) {
                return fmVal.trim();
            }
        }
        if (fallbackDisplay && fallbackDisplay.trim()) {
            return fallbackDisplay.trim();
        }
        return file.basename;
    }

    private resolveNodeStyle(
        path: string,
        tags: string[]
    ): { shape: NodeShapeType; color: string } {
        const settings = this.getSettings();
        const lowerTags = tags.map((t) => t.toLowerCase());

        for (const rule of settings.nodeStyleRules) {
            const pattern = rule.pattern.trim();
            if (!pattern) continue;

            if (rule.matchType === "folder") {
                const normalizedPrefix = pattern.endsWith("/") ? pattern : `${pattern}/`;
                if (path.startsWith(normalizedPrefix) || path === pattern) {
                    return { shape: rule.shape, color: rule.color };
                }
            } else if (rule.matchType === "tag") {
                const targetTag = pattern.replace(/^#/, "").toLowerCase();
                if (
                    lowerTags.some(
                        (t) => t === targetTag || t.startsWith(`${targetTag}/`)
                    )
                ) {
                    return { shape: rule.shape, color: rule.color };
                }
            }
        }

        return {
            shape: settings.defaultNodeShape,
            color: settings.defaultNodeColor,
        };
    }

    getNodeInfo(path: string, isCenter: boolean): GraphNodeData {
        const settings = this.getSettings();
        const file = this.app.vault.getFileByPath(path);
        const cache = file ? this.app.metadataCache.getFileCache(file) : null;
        const label = file ? this.getFileDisplayLabel(file) : path;
        const title = file ? file.basename : path;

        let status: boolean | null = null;
        const statusKey = settings.statusField.trim();
        if (statusKey) {
            const rawStatus: unknown = cache?.frontmatter?.[statusKey];
            if (typeof rawStatus === "boolean") {
                status = rawStatus;
            } else if (typeof rawStatus === "string") {
                const lower = rawStatus.trim().toLowerCase();
                if (lower === "true") status = true;
                else if (lower === "false") status = false;
            }
        }

        const tags = cache ? (getAllTags(cache) ?? []).map((t) => t.replace(/^#/, "")) : [];
        const { shape, color } = this.resolveNodeStyle(path, tags);
        const requiresCount = this.requiresMap.get(path)?.length ?? 0;

        return {
            id: path,
            label,
            title,
            shape,
            color,
            status,
            requiresCount,
            tags,
            isCenter,
        };
    }

    extractSubgraph(
        centerPath: string,
        depth: number,
        searchFilter: string
    ): SubgraphData {
        this.ensureBuilt();

        const visited = new Set<string>([centerPath]);
        const queue: { path: string; dist: number }[] = [{ path: centerPath, dist: 0 }];

        const getNeighbors = (nodePath: string): string[] => {
            const neighbors: string[] = [];
            for (const p of this.parents.get(nodePath) ?? []) neighbors.push(p);
            for (const s of this.siblings.get(nodePath) ?? []) neighbors.push(s);
            for (const c of this.children.get(nodePath) ?? []) neighbors.push(c);
            return neighbors;
        };

        while (queue.length > 0 && visited.size < MAX_TREE_NODES) {
            const current = queue.shift()!;
            if (depth > 0 && current.dist >= depth) continue;

            for (const nextPath of getNeighbors(current.path)) {
                if (visited.has(nextPath)) continue;
                if (!this.app.vault.getFileByPath(nextPath)) continue;
                visited.add(nextPath);
                queue.push({ path: nextPath, dist: current.dist + 1 });
                if (visited.size >= MAX_TREE_NODES) break;
            }
        }

        const query = searchFilter.trim().toLowerCase();
        const includedIds = new Set<string>();
        const nodeInfos = new Map<string, GraphNodeData>();

        for (const id of visited) {
            const info = this.getNodeInfo(id, id === centerPath);
            if (!query || id === centerPath) {
                includedIds.add(id);
                nodeInfos.set(id, info);
                continue;
            }

            const tagQuery = query.startsWith("#") ? query.slice(1) : query;
            const matches =
                info.label.toLowerCase().includes(query) ||
                info.title.toLowerCase().includes(query) ||
                info.id.toLowerCase().includes(query) ||
                info.tags.some((t) => t.toLowerCase().includes(tagQuery));

            if (matches) {
                includedIds.add(id);
                nodeInfos.set(id, info);
            }
        }

        const subParents = new Map<string, Set<string>>();
        const subChildren = new Map<string, Set<string>>();
        const subSiblings = new Map<string, Set<string>>();
        for (const id of includedIds) {
            subParents.set(id, new Set());
            subChildren.set(id, new Set());
            subSiblings.set(id, new Set());
        }

        const edges: GraphEdgeData[] = [];
        const emittedHierarchy = new Set<string>();
        const emittedSibling = new Set<string>();

        for (const id of includedIds) {
            for (const p of this.parents.get(id) ?? []) {
                if (!includedIds.has(p)) continue;
                subParents.get(id)?.add(p);
                subChildren.get(p)?.add(id);
                const key = `${p}=>${id}`;
                if (!emittedHierarchy.has(key)) {
                    emittedHierarchy.add(key);
                    edges.push({
                        id: `h:${key}`,
                        source: p,
                        target: id,
                        kind: "hierarchy",
                        linkType: "up/down",
                    });
                }
            }

            for (const c of this.children.get(id) ?? []) {
                if (!includedIds.has(c)) continue;
                subChildren.get(id)?.add(c);
                subParents.get(c)?.add(id);
                const key = `${id}=>${c}`;
                if (!emittedHierarchy.has(key)) {
                    emittedHierarchy.add(key);
                    edges.push({
                        id: `h:${key}`,
                        source: id,
                        target: c,
                        kind: "hierarchy",
                        linkType: "up/down",
                    });
                }
            }

            for (const s of this.siblings.get(id) ?? []) {
                if (!includedIds.has(s) || id === s) continue;
                subSiblings.get(id)?.add(s);
                subSiblings.get(s)?.add(id);
                const [a, b] = id < s ? [id, s] : [s, id];
                const key = `${a}<=>${b}`;
                if (!emittedSibling.has(key)) {
                    emittedSibling.add(key);
                    edges.push({
                        id: `s:${key}`,
                        source: a,
                        target: b,
                        kind: "sibling",
                        linkType: "sibling",
                    });
                }
            }
        }

        return {
            nodes: [...nodeInfos.values()],
            edges,
            parents: subParents,
            children: subChildren,
            siblings: subSiblings,
        };
    }
}
