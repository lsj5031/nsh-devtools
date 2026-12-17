// Collects a Snapshot of the screen. Sources are swappable:
//
// - `hybrid` (default with nsh 0.10+): layoutTree's exact tree geometry and
//   topology, with the view:<id> scan supplying styles, accessibility and text
//   styles matched onto tree nodes by frame and tree order. Tree nodes the scan
//   did not reach fall back to a unique id:<testID> lookup.
// - `layoutTree`: upstream `app.layoutTree()` alone. Exact geometry and types;
//   styles and accessibility only where a node has a unique testID.
// - `viewScan`: fallback for nsh versions without `layoutTree`, and for
//   comparison. The selector `view:<id>` names a view by its node id, so
//   scanning ids 1..N enumerates every view on screen. Parents are inferred
//   from box containment.

import type { App, AccessibilityNode, SpanStyle, ViewStyle } from "nsh/test";

import { area, containsBox, inferParents, sameBox } from "./infer";
import { baseNodesFromLayoutTree, countTestIds, enrichNodeFromTestId, hasLayoutTree, layoutTreeSource, readLayoutTree } from "./layout-tree";
import type { AxInfo, Box, NodeSnapshot, Snapshot, SnapshotSource } from "./types";

export type { SnapshotSource };

export interface CollectOptions {
  app: string;
  entry: string;
  platform: string;
  colorScheme: string;
  viewport: { width: number; height: number };
  /** Name of the screen in the flow script. */
  screen?: string;
  /** Source to use: auto picks hybrid when layoutTree exists (default auto). */
  source?: "auto" | "hybrid" | "layoutTree" | "viewScan";
  /** Highest node id to probe in the view scan (default 6000). */
  maxId?: number;
  /** Stop after this many consecutive ids without a view (default: scan to maxId). */
  gap?: number;
  /** Skip spanStyle lookups (faster; no type or contrast findings). */
  skipTextStyles?: boolean;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function axOf(node: AccessibilityNode): AxInfo {
  return {
    role: node.role ?? null,
    label: node.label ?? null,
    name: node.name ?? "",
    disabled: !!node.disabled,
    selected: !!node.selected,
    checked: node.checked ?? null,
    expanded: node.expanded ?? null,
    pressed: node.pressed ?? null,
    busy: !!node.busy,
    value: node.value ?? null,
    level: node.level ?? null,
    description: node.description ?? null,
  };
}

function textStyleOf(style: SpanStyle) {
  return {
    color: style.color,
    backgroundColor: style.backgroundColor ?? null,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    lineHeight: style.lineHeight ?? null,
    letterSpacing: style.letterSpacing,
    fontFamily: style.fontFamily ?? null,
    italic: style.italic,
    underline: style.underline,
    lineThrough: style.lineThrough,
  };
}

async function collectViaViewScan(app: App, options: CollectOptions): Promise<Snapshot> {
  const maxId = options.maxId ?? 6000;
  // Ids are not contiguous (views are created and dropped), so a small gap
  // limit misses later views. Scanning to maxId costs little; only an explicit
  // gap option stops early.
  const gap = options.gap ?? maxId;
  const warnings: string[] = [];
  const nodes: NodeSnapshot[] = [];
  let misses = 0;

  for (let id = 1; id <= maxId; id++) {
    let layout = null;
    try {
      layout = app.layout(`view:${id}`);
    } catch (error) {
      warnings.push(`layout(view:${id}) failed: ${String(error)}`);
      layout = null;
    }
    if (!layout) {
      misses++;
      if (misses > gap) break;
      continue;
    }
    misses = 0;
    if (layout.width <= 0 && layout.height <= 0 && layout.hidden) continue;

    let style: ViewStyle | null = null;
    try {
      style = app.viewStyle(`view:${id}`);
    } catch (error) {
      warnings.push(`viewStyle(view:${id}) failed: ${String(error)}`);
    }
    let ax: AxInfo | null = null;
    try {
      const node = app.accessibility(`view:${id}`);
      if (node) ax = axOf(node);
    } catch (error) {
      warnings.push(`accessibility(view:${id}) failed: ${String(error)}`);
    }

    const box: Box = {
      x: Number(layout.x),
      y: Number(layout.y),
      width: Number(layout.width),
      height: Number(layout.height),
    };
    nodes.push({
      id,
      type: null,
      testID: null,
      selector: `view:${id}`,
      box,
      hidden: !!layout.hidden,
      clipped: !!layout.clipped,
      parent: null,
      parentInferred: true,
      background: style?.backgroundColor ?? null,
      opacity: style?.opacity ?? 1,
      effectiveOpacity: style?.effectiveOpacity ?? 1,
      ax,
      text: null,
    });
  }

  inferParents(nodes);
  const parents = new Set<number>();
  for (const node of nodes) if (node.parent !== null) parents.add(node.parent);

  if (!options.skipTextStyles) {
    for (const node of nodes) {
      if (parents.has(node.id)) continue; // not a leaf: its text lives in a child
      if (node.hidden || node.opacity <= 0.02) continue;
      const name = node.ax?.name?.trim();
      if (!name) continue;
      try {
        // Scope the lookup to this view so duplicated texts resolve to the
        // right node. \A..\z makes the match exact even with regex flags.
        const selector = `view:${node.id} >> text:/\\A${escapeRegex(name)}\\z/`;
        const style = app.spanStyle(selector);
        node.text = textStyleOf(style);
      } catch {
        // Not a text view (for example an icon button with a label).
      }
    }
  }

  let texts: string[] = [];
  try {
    texts = app.texts();
  } catch (error) {
    warnings.push(`texts() failed: ${String(error)}`);
  }

  return {
    app: options.app,
    entry: options.entry,
    platform: options.platform,
    colorScheme: options.colorScheme,
    viewport: options.viewport,
    screen: options.screen,
    source: "viewScan",
    nodes,
    texts,
    capturedAt: new Date().toISOString(),
    warnings,
  };
}

async function collectViaHybrid(app: App, options: CollectOptions): Promise<Snapshot> {
  const warnings: string[] = [];
  const scan = await collectViaViewScan(app, options);
  warnings.push(...scan.warnings);

  const base = baseNodesFromLayoutTree(await readLayoutTree(app));
  const testIdCounts = countTestIds(base);
  const warnedDuplicates = new Set<string>();
  const usedScan = new Set<number>();
  const scanIdByTreeId = new Map<number, number>();
  const nodes: NodeSnapshot[] = [];

  for (const treeNode of base) {
    const candidates = scan.nodes.filter((candidate) => !usedScan.has(candidate.id) && sameBox(candidate.box, treeNode.box));
    let match: NodeSnapshot | null = null;
    if (candidates.length > 0) {
      const parentScanId = treeNode.parent !== null ? scanIdByTreeId.get(treeNode.parent) : undefined;
      const rank = (candidate: NodeSnapshot): number[] => [
        candidate.hidden === treeNode.hidden ? 0 : 1,
        candidate.clipped === treeNode.clipped ? 0 : 1,
        parentScanId !== undefined ? (candidate.parent === parentScanId ? 0 : 1) : treeNode.parent === null && candidate.parent !== null ? 1 : 0,
        candidate.id,
      ];
      candidates.sort((a, b) => {
        const ra = rank(a);
        const rb = rank(b);
        for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
        return 0;
      });
      match = candidates[0];
      usedScan.add(match.id);
      scanIdByTreeId.set(treeNode.id, match.id);
    }

    const node: NodeSnapshot = { ...treeNode, box: { ...treeNode.box } };
    if (match) {
      node.selector = match.selector;
      node.background = match.background ?? null;
      node.opacity = match.opacity;
      node.effectiveOpacity = match.effectiveOpacity;
      node.ax = match.ax ?? null;
      node.text = match.text ?? null;
    } else if (node.testID) {
      // The scan did not reach this tree node (usually hidden or zero-size):
      // fall back to a unique testID lookup when the testID is unambiguous.
      enrichNodeFromTestId(app, node, testIdCounts, warnedDuplicates, warnings);
    }
    nodes.push(node);
  }

  // Keep any scan node the tree did not contain, attaching it to the smallest
  // containing node so its styles and accessibility are not lost.
  const extras: NodeSnapshot[] = [];
  let nextId = base.length;
  for (const scanNode of scan.nodes) {
    if (usedScan.has(scanNode.id)) continue;
    extras.push({
      id: ++nextId,
      type: null,
      testID: null,
      selector: scanNode.selector,
      box: { ...scanNode.box },
      hidden: scanNode.hidden,
      clipped: scanNode.clipped,
      parent: null,
      parentInferred: true,
      background: scanNode.background ?? null,
      opacity: scanNode.opacity,
      effectiveOpacity: scanNode.effectiveOpacity,
      ax: scanNode.ax ?? null,
      text: scanNode.text ?? null,
    });
  }
  if (extras.length > 0) {
    const all = [...nodes, ...extras];
    for (const extra of extras) {
      let best: NodeSnapshot | null = null;
      let bestArea = Infinity;
      const extraArea = area(extra.box);
      for (const candidate of all) {
        if (candidate.id === extra.id) continue;
        if (!containsBox(candidate.box, extra.box)) continue;
        const candidateArea = area(candidate.box);
        if (candidateArea < extraArea - 0.01) continue;
        if (Math.abs(candidateArea - extraArea) <= 0.01 && candidate.id > extra.id) continue;
        if (candidateArea < bestArea - 0.01 || (Math.abs(candidateArea - bestArea) <= 0.01 && best !== null && candidate.id < best.id)) {
          best = candidate;
          bestArea = candidateArea;
        }
      }
      extra.parent = best ? best.id : null;
    }
    nodes.push(...extras);
  }

  return {
    app: options.app,
    entry: options.entry,
    platform: options.platform,
    colorScheme: options.colorScheme,
    viewport: options.viewport,
    screen: options.screen,
    source: "hybrid",
    nodes,
    texts: scan.texts,
    capturedAt: new Date().toISOString(),
    warnings: [...new Set(warnings)],
  };
}

export const viewScanSource: SnapshotSource = {
  name: "viewScan",
  available: () => true,
  collect: collectViaViewScan,
};

export async function collectSnapshot(app: App, options: CollectOptions): Promise<Snapshot> {
  const wanted = options.source ?? "auto";
  if (wanted === "viewScan") return viewScanSource.collect(app, options);
  if (wanted === "layoutTree") {
    if (!layoutTreeSource.available(app)) {
      throw new Error("app.layoutTree() is not available in this nsh version; use --source auto or --source viewScan");
    }
    return layoutTreeSource.collect(app, options);
  }
  if (wanted === "hybrid") {
    if (!hasLayoutTree(app)) {
      throw new Error("app.layoutTree() is not available in this nsh version; hybrid lint needs nsh with layoutTree");
    }
    return collectViaHybrid(app, options);
  }
  if (hasLayoutTree(app)) return collectViaHybrid(app, options);
  return viewScanSource.collect(app, options);
}
