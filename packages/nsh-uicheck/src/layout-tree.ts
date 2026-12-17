// Snapshot source over upstream `app.layoutTree()` (nsh PR #6164).
//
// Each node has `type`, optional `testID`, `frame`, `hidden`, `clipped` and
// `children`; there are no resolved styles and no node ids. Styles and
// accessibility data are read with `viewStyle` / `spanStyle` /
// `accessibility` where the node has a unique testID (`id:<testID>` selector).

import type { App, AccessibilityNode, SpanStyle, ViewStyle } from "nsh/test";

import type { CollectOptions, SnapshotSource } from "./collect";
import type { AxInfo, NodeSnapshot, Snapshot, TextStyle } from "./types";

export interface LayoutFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutTreeNode {
  type?: string;
  testID?: string | null;
  frame?: LayoutFrame;
  hidden?: boolean;
  clipped?: boolean;
  children?: LayoutTreeNode[];
}

export function hasLayoutTree(app: unknown): boolean {
  return typeof (app as { layoutTree?: unknown } | null)?.layoutTree === "function";
}

export async function readLayoutTree(app: App): Promise<LayoutTreeNode[]> {
  const raw = await (app as unknown as { layoutTree(): Promise<LayoutTreeNode[] | LayoutTreeNode | null> }).layoutTree();
  return Array.isArray(raw) ? raw : raw ? [raw] : [];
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

/** Build the node list from a raw layout tree, keeping exact parents and tree order. */
export function baseNodesFromLayoutTree(roots: LayoutTreeNode[]): NodeSnapshot[] {
  const nodes: NodeSnapshot[] = [];
  let nextId = 0;

  const walk = (rawNode: LayoutTreeNode, parent: number | null): void => {
    const id = ++nextId;
    const frame = rawNode.frame ?? { x: 0, y: 0, width: 0, height: 0 };
    const testID = rawNode.testID ?? null;
    nodes.push({
      id,
      type: rawNode.type ?? "view",
      testID,
      selector: testID ? `id:${testID}` : null,
      box: {
        x: Number(frame.x),
        y: Number(frame.y),
        width: Number(frame.width),
        height: Number(frame.height),
      },
      hidden: !!rawNode.hidden,
      clipped: !!rawNode.clipped,
      parent,
      parentInferred: false,
      background: null,
      opacity: 1,
      effectiveOpacity: 1,
      ax: null,
      text: null,
    });
    for (const child of rawNode.children ?? []) walk(child, id);
  };

  for (const root of roots) walk(root, null);
  return nodes;
}

/** Count testIDs across a tree so duplicate selectors can be detected once. */
export function countTestIds(nodes: NodeSnapshot[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    if (node.testID) counts.set(node.testID, (counts.get(node.testID) ?? 0) + 1);
  }
  return counts;
}

/**
 * Fill `viewStyle`, `accessibility` and `spanStyle` for a node whose testID is
 * unique in the tree. A duplicate testID makes nsh reject the selector, so it
 * is skipped with one warning instead of one warning per node.
 */
export function enrichNodeFromTestId(
  app: App,
  node: NodeSnapshot,
  counts: Map<string, number>,
  warned: Set<string>,
  warnings: string[],
): void {
  const testID = node.testID;
  if (!testID) return;
  const selector = `id:${testID}`;
  node.selector = selector;
  const count = counts.get(testID) ?? 1;
  if (count > 1) {
    if (!warned.has(testID)) {
      warned.add(testID);
      warnings.push(`${selector} matches ${count} views; styles and accessibility skipped for them`);
    }
    return;
  }

  let style: ViewStyle | null = null;
  try {
    style = app.viewStyle(selector);
  } catch (error) {
    warnings.push(`viewStyle(${selector}) failed: ${String(error)}`);
  }
  if (style) {
    node.background = style.backgroundColor ?? null;
    node.opacity = style.opacity ?? 1;
    node.effectiveOpacity = style.effectiveOpacity ?? 1;
  }
  try {
    const ax = app.accessibility(selector);
    if (ax) node.ax = axOf(ax);
  } catch (error) {
    warnings.push(`accessibility(${selector}) failed: ${String(error)}`);
  }
  try {
    // `id:<testID>` names the text view, but spanStyle needs a text span:
    // `id:<testID> >> text:...` (nsh 0.10.0 rejects the bare id).
    node.text =
      node.type === "text"
        ? textStyleOf(app.spanStyle(`${selector} >> text:/.+/`))
        : textStyleOf(app.spanStyle(selector));
  } catch {
    if (node.type === "text") {
      try {
        node.text = textStyleOf(app.spanStyle(selector));
      } catch {
        // Empty text span, or the testID names a container.
      }
    }
  }
}

async function collectViaLayoutTree(app: App, options: CollectOptions): Promise<Snapshot> {
  const warnings: string[] = [];
  const nodes = baseNodesFromLayoutTree(await readLayoutTree(app));
  const counts = countTestIds(nodes);
  const warned = new Set<string>();
  for (const node of nodes) enrichNodeFromTestId(app, node, counts, warned, warnings);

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
    source: "layoutTree",
    nodes,
    texts,
    capturedAt: new Date().toISOString(),
    warnings,
  };
}

export const layoutTreeSource: SnapshotSource = {
  name: "layoutTree",
  available: hasLayoutTree,
  collect: collectViaLayoutTree,
};
