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
    status: boolean | null;
    requiresCount: number;
    tags: string[];
    isCenter: boolean;
}

export type EdgeKind = "hierarchy" | "sibling";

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
    statusField: string;

    // Node styling
    defaultNodeShape: NodeShapeType;
    defaultNodeColor: string;
    nodeStyleRules: NodeStyleRule[];
    showStatusBorder: boolean;

    // Graph & interaction
    defaultDepth: number;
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
    statusField: "",

    defaultNodeShape: "ellipse",
    defaultNodeColor: "#52b7e0",
    nodeStyleRules: [],
    showStatusBorder: true,

    defaultDepth: 2,
    showRequiresOnHover: true,
    openInNewTab: true,
    treeStepX: 210,
    treeStepY: 145,
};
