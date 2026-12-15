// Snapshot source over upstream `app.layoutTree()` (nsh PR #6164).
//
// Each node has `type`, optional `testID`, `frame`, `hidden`, `clipped` and
// `children`; there are no resolved styles and no node ids. Styles and
// accessibility data are read with `viewStyle` / `spanStyle` /
// `accessibility` where the node has a testID (`id:<testID>` selector).

import type { App, AccessibilityNode, SpanStyle, ViewStyle } from "nsh/test";

import type { CollectOptions, SnapshotSource } from "./collect";
import type { AxInfo, NodeSnapshot, Snapshot, TextStyle } from "./types";

interface LayoutFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface LayoutTreeNode {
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

async function collectViaLayoutTree(app: App, options: CollectOptions): Promise<Snapshot> {
  const warnings: string[] = [];
  const raw = await (app as unknown as { layoutTree(): Promise<LayoutTreeNode[] | LayoutTreeNode | null> }).layoutTree();
  const roots: LayoutTreeNode[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const nodes: NodeSnapshot[] = [];
  let nextId = 0;

  const walk = (rawNode: LayoutTreeNode, parent: number | null): void => {
    const id = ++nextId;
    const frame = rawNode.frame ?? { x: 0, y: 0, width: 0, height: 0 };
    const testID = rawNode.testID ?? null;
    const selector = testID ? `id:${testID}` : null;
    const node: NodeSnapshot = {
      id,
      type: rawNode.type ?? "view",
      testID,
      selector,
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
    };
    nodes.push(node);

    if (selector) {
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
        node.text = textStyleOf(app.spanStyle(selector));
      } catch {
        // Not a text view, or the testID names a container.
      }
    }

    for (const child of rawNode.children ?? []) walk(child, id);
  };

  for (const root of roots) walk(root, null);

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
