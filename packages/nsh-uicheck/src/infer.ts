// Geometry helpers and parent inference for the JS-only collection path.

import type { Box, NodeSnapshot } from "./types";

const EPS = 0.5;

export function containsBox(outer: Box, inner: Box, eps = EPS): boolean {
  return (
    inner.x >= outer.x - eps &&
    inner.y >= outer.y - eps &&
    inner.x + inner.width <= outer.x + outer.width + eps &&
    inner.y + inner.height <= outer.y + outer.height + eps
  );
}

export function sameBox(a: Box, b: Box, eps = EPS): boolean {
  return (
    Math.abs(a.x - b.x) <= eps &&
    Math.abs(a.y - b.y) <= eps &&
    Math.abs(a.width - b.width) <= eps &&
    Math.abs(a.height - b.height) <= eps
  );
}

export function area(box: Box): number {
  return Math.max(0, box.width) * Math.max(0, box.height);
}

export function right(box: Box): number {
  return box.x + box.width;
}

export function bottom(box: Box): number {
  return box.y + box.height;
}

export function overlapBox(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(right(a), right(b));
  const bt = Math.min(bottom(a), bottom(b));
  if (r <= x || bt <= y) return null;
  return { x, y, width: r - x, height: bt - y };
}

/**
 * Infer parents from boxes. A container must contain the child (with
 * tolerance). The smallest area wins; equal-area boxes (wrappers with the
 * same frame) prefer the closest id below the child, else the closest above.
 * Mutates `parent` / `parentInferred` on each node.
 */
export function inferParents(nodes: NodeSnapshot[]): void {
  for (const node of nodes) {
    let best: NodeSnapshot | null = null;
    let bestArea = Infinity;
    const nodeArea = area(node.box);
    for (const candidate of nodes) {
      if (candidate.id === node.id) continue;
      if (!containsBox(candidate.box, node.box)) continue;
      const cArea = area(candidate.box);
      if (cArea < nodeArea - 0.01) continue;
      // Equal-area boxes are wrappers with the same frame: only an earlier
      // id can be the outer one, which keeps the links acyclic.
      if (Math.abs(cArea - nodeArea) <= 0.01 && candidate.id > node.id) continue;
      if (best === null) {
        best = candidate;
        bestArea = cArea;
        continue;
      }
      if (cArea < bestArea - 0.01) {
        best = candidate;
        bestArea = cArea;
        continue;
      }
      if (Math.abs(cArea - bestArea) <= 0.01 && tieBetter(candidate, best, node.id)) {
        best = candidate;
      }
    }
    node.parent = best ? best.id : null;
    node.parentInferred = true;
  }
}

function tieBetter(candidate: NodeSnapshot, current: NodeSnapshot, childId: number): boolean {
  // Same-frame wrappers: the nearest earlier id is the tightest wrapper.
  return candidate.id < childId && candidate.id > current.id;
}

export function ancestors(node: NodeSnapshot, byId: Map<number, NodeSnapshot>): NodeSnapshot[] {
  const chain: NodeSnapshot[] = [];
  const seen = new Set<number>();
  let current = node.parent;
  while (current !== null && !seen.has(current)) {
    seen.add(current);
    const parent = byId.get(current);
    if (!parent) break;
    chain.push(parent);
    current = parent.parent;
  }
  return chain;
}

export function childrenMap(nodes: NodeSnapshot[]): Map<number | null, NodeSnapshot[]> {
  const map = new Map<number | null, NodeSnapshot[]>();
  for (const node of nodes) {
    const list = map.get(node.parent) ?? [];
    list.push(node);
    map.set(node.parent, list);
  }
  for (const list of map.values()) list.sort((a, b) => a.id - b.id);
  return map;
}

export function isHidden(node: NodeSnapshot): boolean {
  return node.hidden || node.opacity <= 0.02 || node.effectiveOpacity <= 0.02;
}
