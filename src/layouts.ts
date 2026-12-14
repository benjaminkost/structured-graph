import { SubgraphData } from "./types";

export interface Point2D {
    x: number;
    y: number;
}

export function computeTreePositions(
    subgraph: SubgraphData,
    centerPath: string,
    stepX: number,
    stepY: number
): Map<string, Point2D> {
    const positions = new Map<string, Point2D>();
    if (subgraph.nodes.length === 0) return positions;

    const labelById = new Map<string, string>();
    for (const node of subgraph.nodes) {
        labelById.set(node.id, node.label);
    }

    const level = new Map<string, number>();

    const assignLevelsFrom = (startId: string, startLevel: number) => {
        if (level.has(startId)) return;
        level.set(startId, startLevel);
        const queue: string[] = [startId];

        while (queue.length > 0) {
            const u = queue.shift()!;
            const lvl = level.get(u)!;

            for (const s of subgraph.siblings.get(u) ?? []) {
                if (!level.has(s)) {
                    level.set(s, lvl);
                    queue.push(s);
                }
            }
            for (const p of subgraph.parents.get(u) ?? []) {
                if (!level.has(p)) {
                    level.set(p, lvl - 1);
                    queue.push(p);
                }
            }
            for (const c of subgraph.children.get(u) ?? []) {
                if (!level.has(c)) {
                    level.set(c, lvl + 1);
                    queue.push(c);
                }
            }
        }
    };

    if (labelById.has(centerPath)) {
        assignLevelsFrom(centerPath, 0);
    }

    const sortedIds = subgraph.nodes
        .map(n => n.id)
        .sort((a, b) => (labelById.get(a) ?? a).localeCompare(labelById.get(b) ?? b));

    for (const id of sortedIds) {
        if (!level.has(id) && (subgraph.parents.get(id)?.size ?? 0) === 0) {
            assignLevelsFrom(id, 0);
        }
    }
    for (const id of sortedIds) {
        if (!level.has(id)) {
            assignLevelsFrom(id, 0);
        }
    }

    const rows = new Map<number, string[]>();
    for (const [id, lvl] of level) {
        let row = rows.get(lvl);
        if (!row) {
            row = [];
            rows.set(lvl, row);
        }
        row.push(id);
    }

    const sortedLevels = [...rows.keys()].sort((a, b) => a - b);

    const placeRows = (levelsOrder: number[], useChildrenBarycenter: boolean) => {
        for (const lvl of levelsOrder) {
            const row = rows.get(lvl)!;
            row.sort((a, b) => {
                const aScore = barycenterScore(
                    a,
                    useChildrenBarycenter ? subgraph.children : subgraph.parents,
                    positions
                );
                const bScore = barycenterScore(
                    b,
                    useChildrenBarycenter ? subgraph.children : subgraph.parents,
                    positions
                );
                if (aScore !== null && bScore !== null && aScore !== bScore) {
                    return aScore - bScore;
                }
                if (aScore !== null && bScore === null) return -1;
                if (aScore === null && bScore !== null) return 1;
                return (labelById.get(a) ?? a).localeCompare(labelById.get(b) ?? b);
            });

            const grouped = groupSiblingsAdjacent(row, subgraph.siblings);
            const half = (grouped.length - 1) / 2;
            grouped.forEach((id, idx) => {
                positions.set(id, {
                    x: (idx - half) * stepX,
                    y: lvl * stepY,
                });
            });
        }
    };

    // Top-down pass then bottom-up refinement to minimize crossings
    placeRows(sortedLevels, false);
    placeRows([...sortedLevels].reverse(), true);
    placeRows(sortedLevels, false);

    // Anchor centerPath at (0, 0)
    const centerPos = positions.get(centerPath);
    if (centerPos) {
        const dx = centerPos.x;
        const dy = centerPos.y;
        for (const pos of positions.values()) {
            pos.x -= dx;
            pos.y -= dy;
        }
    }

    return positions;
}

function barycenterScore(
    id: string,
    neighborsMap: Map<string, Set<string>>,
    positions: Map<string, Point2D>
): number | null {
    const neighbors = neighborsMap.get(id);
    if (!neighbors || neighbors.size === 0) return null;

    let sum = 0;
    let count = 0;
    for (const neighbor of neighbors) {
        const pos = positions.get(neighbor);
        if (pos) {
            sum += pos.x;
            count++;
        }
    }
    return count > 0 ? sum / count : null;
}

function groupSiblingsAdjacent(row: string[], siblings: Map<string, Set<string>>): string[] {
    const rowSet = new Set(row);
    const visited = new Set<string>();
    const result: string[] = [];

    for (const id of row) {
        if (visited.has(id)) continue;
        visited.add(id);
        result.push(id);

        for (const sib of siblings.get(id) ?? []) {
            if (rowSet.has(sib) && !visited.has(sib)) {
                visited.add(sib);
                result.push(sib);
            }
        }
    }

    return result;
}
