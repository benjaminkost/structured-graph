export const VIEW_TYPE_STRUCTURED_GRAPH = "structured-graph-view";

export type NodeShapeType =
    | "ellipse"
    | "round-rectangle"
    | "rectangle"
    | "hexagon"
    | "diamond"
    | "triangle";

export type NodeStyleMatchType = "folder" | "tag";

export interface NodeStyleRule {
    matchType: NodeStyleMatchType;
    pattern: string;
    shape: NodeShapeType;
    color: string;
}

export interface RequiresEntry {
    path: string | null;
    label: string;
    resolved: boolean;
}

export interface GraphNodeData {
    id: string;
    label: string;
    title: string;
    shape: NodeShapeType;
    color: string;
    requiresCount: number;
    tags: string[];
    isCenter: boolean;
}

export type EdgeKind = "hierarchy" | "sibling";

export type DepthDirection = "both" | "up" | "down";

export type OpenViewLocation = "sidebar" | "tab";

export interface StructuredGraphViewState {
    centerPath?: string | null;
    depth?: number;
    direction?: DepthDirection;
    searchQuery?: string;
    isLocked?: boolean;
}

export interface GraphEdgeData {
    id: string;
    source: string;
    target: string;
    kind: EdgeKind;
    linkType: string;
}

export interface SubgraphData {
    nodes: GraphNodeData[];
    edges: GraphEdgeData[];
    parents: Map<string, Set<string>>;
    children: Map<string, Set<string>>;
    siblings: Map<string, Set<string>>;
}

export interface StructuredGraphSettings {
    // Frontmatter field configuration
    upFields: string[];
    downFields: string[];
    siblingFields: string[];
    requiresFields: string[];
    labelField: string;

    // Node styling
    defaultNodeShape: NodeShapeType;
    defaultNodeColor: string;
    nodeStyleRules: NodeStyleRule[];

    // Graph & interaction
    defaultDepth: number;
    defaultDirection: DepthDirection;
    defaultOpenLocation: OpenViewLocation;
    showRequiresOnHover: boolean;
    openInNewTab: boolean;
    treeStepX: number;
    treeStepY: number;
}

export const DEFAULT_SETTINGS: StructuredGraphSettings = {
    upFields: ["up", "parent", "parents"],
    downFields: ["down", "child", "childs"],
    siblingFields: ["sibling", "siblings"],
    requiresFields: ["requires"],
    labelField: "aliases",

    defaultNodeShape: "ellipse",
    defaultNodeColor: "#52b7e0",
    nodeStyleRules: [],

    defaultDepth: 2,
    defaultDirection: "both",
    defaultOpenLocation: "sidebar",
    showRequiresOnHover: true,
    openInNewTab: false,
    treeStepX: 210,
    treeStepY: 145,
};
