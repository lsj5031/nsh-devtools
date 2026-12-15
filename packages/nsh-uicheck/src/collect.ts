// Collects a snapshot of the view tree using only the public `nsh/test` App
// API: layout(), viewStyle(), accessibility() and spanStyle().
//
// There is no "dump the tree" call in the public JS API (nsh 0.9.0), but the
// selector `view:<id>` names a view by its node id, so scanning ids 1..N
// enumerates every view on screen. Parent links are inferred from geometry:
// the smallest (or, for equal boxes, nearest earlier-id) box that contains a
// view is taken as its parent. A Rust harness using nsh-testing's
// Screen::layout_nodes() gets exact parents and kinds instead.

import type { App, AccessibilityNode, SpanStyle, ViewStyle } from "nsh/test";

import { inferParents } from "./infer";
import type { AxInfo, Box, NodeSnapshot, Snapshot, TextStyle } from "./types";

export interface CollectOptions {
  app: string;
  entry: string;
  platform: string;
  colorScheme: string;
  viewport: { width: number; height: number };
  /** Highest node id to probe (default 6000). */
  maxId?: number;
  /** Stop after this many consecutive ids without a view (default 150). */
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

function textStyleOf(style: SpanStyle): TextStyle {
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

export async function collectSnapshot(app: App, options: CollectOptions): Promise<Snapshot> {
  const maxId = options.maxId ?? 6000;
  const gap = options.gap ?? 150;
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

  const byId = new Map<number, NodeSnapshot>();
  for (const node of nodes) byId.set(node.id, node);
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
    nodes,
    texts,
    capturedAt: new Date().toISOString(),
    warnings,
  };
}
