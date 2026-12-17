// Rule engine over a Snapshot. Each rule is pure: it reads boxes, resolved
// view backgrounds/opacity, accessibility info and per-leaf text styles.

import { composite, contrastRatio, hexOf, parseColor, type RGBA } from "./color";
import { ancestors, area, bottom, childrenMap, containsBox, isHidden, overlapBox, right, sameBox } from "./infer";
import type { Finding, NodeSnapshot, Report, ReportSummary, Severity, Snapshot, UicheckConfig } from "./types";

export const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "checkbox",
  "switch",
  "radio",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "textbox",
  "combobox",
  "search",
  "spinbutton",
  "option",
  "imagebutton",
]);

export const DEFAULT_CONTRAST_PAIRS: [string, string][] = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["foreground", "popover"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["muted-foreground", "muted"],
  ["faint", "background"],
  ["faint", "card"],
  ["primary-foreground", "primary"],
  ["secondary-foreground", "secondary"],
  ["destructive-foreground", "destructive"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["brand", "background"],
  ["success", "background"],
  ["warning", "background"],
  ["destructive", "background"],
];

interface ResolvedConfig {
  grid: number;
  gridTolerance: number;
  minTarget: number;
  minTargetError: number;
  fontSizes: number[];
  maxFontSizes: number;
  minContrast: number;
  minContrastLarge: number;
  offWindowTolerance: number;
  overlapTolerance: number;
  minSpacing: number;
  maxSpacingGap: number;
  maxPerRule: number;
  disable: Set<string>;
  tokens?: UicheckConfig["tokens"];
  contrastPairs: [string, string][];
}

export const DEFAULT_CONFIG: UicheckConfig = {
  grid: 2,
  gridTolerance: 0.6,
  minSpacing: 4,
  minTarget: 24,
  minTargetError: 16,
  fontSizes: [11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48],
  maxFontSizes: 8,
  minContrast: 4.5,
  minContrastLarge: 3,
  offWindowTolerance: 0.5,
  overlapTolerance: 2,
  maxSpacingGap: 32,
  maxPerRule: 20,
  disable: [],
  contrastPairs: DEFAULT_CONTRAST_PAIRS,
};

export function resolveConfig(config: UicheckConfig = {}): ResolvedConfig {
  const merged = { ...DEFAULT_CONFIG, ...config };
  return {
    grid: merged.grid!,
    gridTolerance: merged.gridTolerance!,
    minTarget: merged.minTarget!,
    minTargetError: merged.minTargetError!,
    fontSizes: merged.fontSizes!,
    maxFontSizes: merged.maxFontSizes!,
    minContrast: merged.minContrast!,
    minContrastLarge: merged.minContrastLarge!,
    offWindowTolerance: merged.offWindowTolerance!,
    overlapTolerance: merged.overlapTolerance!,
    minSpacing: merged.minSpacing!,
    maxSpacingGap: merged.maxSpacingGap!,
    maxPerRule: merged.maxPerRule!,
    disable: new Set(merged.disable ?? []),
    tokens: merged.tokens,
    contrastPairs: merged.contrastPairs ?? DEFAULT_CONTRAST_PAIRS,
  };
}

export interface Rule {
  name: string;
  /** "reliable" rules gate CI (errors by default); "heuristic" rules warn. */
  kind: "reliable" | "heuristic";
  description: string;
  run(ctx: RuleContext): Finding[];
}

export interface RuleContext {
  snap: Snapshot;
  config: ResolvedConfig;
  byId: Map<number, NodeSnapshot>;
  children: Map<number | null, NodeSnapshot[]>;
  notes: string[];
}

function selectorOf(node: NodeSnapshot): string {
  const label = node.ax?.label?.trim();
  if (label) return `label:${label}`;
  return node.selector ?? `view:${node.id}`;
}

function snippet(text: string, max = 40): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1) + "…" : flat;
}

function nodeName(node: NodeSnapshot): string {
  const label = node.ax?.label?.trim();
  if (label) return `"${snippet(label, 30)}"`;
  const name = node.ax?.name?.trim();
  if (name) return `"${snippet(name, 30)}"`;
  if (node.type && node.type !== "view") return `${node.type}#${node.id}`;
  return node.selector ? node.selector : `view:${node.id}`;
}

function offGrid(value: number, grid: number, tolerance: number): boolean {
  const steps = Math.round(value / grid);
  return Math.abs(value - steps * grid) > tolerance;
}

function round(n: number, digits = 2): number {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

/** A view's own background is visible (some alpha). Inferred wrappers often have none. */
function hasVisibleBackground(node: NodeSnapshot): boolean {
  const parsed = parseColor(node.background);
  return !!parsed && parsed.a > 0;
}

/** A child that spans most of the parent: the parent is a shell around content, not a padded card. */
function hasDominantChild(parent: NodeSnapshot, visible: NodeSnapshot[]): boolean {
  const w = parent.box.width;
  const h = parent.box.height;
  if (w <= 0 || h <= 0) return false;
  return visible.some((k) => k.box.width >= w * 0.75 || k.box.height >= h * 0.75);
}

/** Text block: has a resolved text style, or is a role-less named view (text and its wrappers). */
function looksLikeText(ctx: RuleContext, node: NodeSnapshot): boolean {
  if (node.text) return true;
  if (node.type === "text") return true;
  if (node.ax?.role) return false;
  return !!node.ax?.name?.trim();
}

// ---------------------------------------------------------------------------
// Rules

const targetSizeRule: Rule = {
  name: "target-size",
  kind: "reliable",
  description: "Interactive views must be at least minTarget (warning) / minTargetError (error) points on both sides.",
  run(ctx) {
    const out: Finding[] = [];
    const { minTarget, minTargetError } = ctx.config;
    for (const node of ctx.snap.nodes) {
      const role = node.ax?.role;
      if (!role || !INTERACTIVE_ROLES.has(role)) continue;
      if (isHidden(node)) continue;
      const { width, height } = node.box;
      if (width <= 0 || height <= 0) continue;
      const minDim = Math.min(width, height);
      if (minDim >= minTarget - 0.01) continue;
      const severity: Severity = minDim < minTargetError ? "error" : "warning";
      out.push({
        rule: this.name,
        severity,
        message: `${role} ${nodeName(node)} is ${round(width)}x${round(height)} (minimum ${minTarget}pt, error below ${minTargetError}pt)`,
        nodeIds: [node.id],
        selector: selectorOf(node),
        bounds: node.box,
        detail: { role, width: round(width), height: round(height), minTarget, minTargetError, name: node.ax?.name ?? "" },
      });
    }
    return out;
  },
};

const unnamedInteractiveRule: Rule = {
  name: "unnamed-interactive",
  kind: "reliable",
  description: "Interactive views need an accessible name (label or inner text).",
  run(ctx) {
    const out: Finding[] = [];
    for (const node of ctx.snap.nodes) {
      const role = node.ax?.role;
      if (!role || !INTERACTIVE_ROLES.has(role)) continue;
      if (isHidden(node)) continue;
      const name = (node.ax?.label ?? "").trim() || (node.ax?.name ?? "").trim();
      if (name) continue;
      out.push({
        rule: this.name,
        severity: "error",
        message: `${role} at ${round(node.box.width)}x${round(node.box.height)} has no accessible name`,
        nodeIds: [node.id],
        selector: node.selector ?? `view:${node.id}`,
        bounds: node.box,
        detail: { role, bounds: node.box },
      });
    }
    return out;
  },
};

const clippedRule: Rule = {
  name: "clipped",
  kind: "heuristic",
  description: "Views cut by a clipping ancestor. In the JS path scroll content is also reported as clipped, so this is info-only.",
  run(ctx) {
    const out: Finding[] = [];
    for (const node of ctx.snap.nodes) {
      if (!node.clipped || isHidden(node)) continue;
      const role = node.ax?.role;
      const interactive = !!role && INTERACTIVE_ROLES.has(role);
      const isText = !!node.text;
      if (!interactive && !isText) continue;
      out.push({
        rule: this.name,
        severity: "info",
        message: `${interactive ? role : "text"} ${nodeName(node)} is clipped by an ancestor (scroll content also reports as clipped)`,
        nodeIds: [node.id],
        selector: selectorOf(node),
        bounds: node.box,
        detail: { role: role ?? null, text: node.text ? snippet(node.ax?.name ?? "", 80) : null },
      });
    }
    return out;
  },
};

const offWindowRule: Rule = {
  name: "off-window",
  kind: "reliable",
  description: "Unclipped views that spill outside the viewport.",
  run(ctx) {
    const out: Finding[] = [];
    const { width: vw, height: vh } = ctx.snap.viewport;
    const tol = ctx.config.offWindowTolerance;
    for (const node of ctx.snap.nodes) {
      if (isHidden(node) || node.clipped) continue;
      const overflowLeft = -node.box.x;
      const overflowTop = -node.box.y;
      const overflowRight = right(node.box) - vw;
      const overflowBottom = bottom(node.box) - vh;
      const worst = Math.max(overflowLeft, overflowTop, overflowRight, overflowBottom);
      if (worst <= tol) continue;
      const sides: string[] = [];
      if (overflowLeft > tol) sides.push(`left by ${round(overflowLeft)}`);
      if (overflowTop > tol) sides.push(`top by ${round(overflowTop)}`);
      if (overflowRight > tol) sides.push(`right by ${round(overflowRight)}`);
      if (overflowBottom > tol) sides.push(`bottom by ${round(overflowBottom)}`);
      out.push({
        rule: this.name,
        severity: "error",
        message: `${node.ax?.role ?? node.type ?? "view"} ${nodeName(node)} spills outside the ${vw}x${vh} window (${sides.join(", ")})`,
        nodeIds: [node.id],
        selector: selectorOf(node),
        bounds: node.box,
        detail: { sides, overflow: { left: round(overflowLeft), top: round(overflowTop), right: round(overflowRight), bottom: round(overflowBottom) } },
      });
    }
    return out;
  },
};

const gridSpacingRule: Rule = {
  name: "grid-spacing",
  kind: "heuristic",
  description: "Sibling gaps and child insets close to the spacing grid should sit on a grid step (heuristic parent inference).",
  run(ctx) {
    const out: Finding[] = [];
    const { grid, gridTolerance, maxSpacingGap, minSpacing } = ctx.config;
    for (const [parentId, kids] of ctx.children) {
      if (parentId === null) continue;
      const visible = kids.filter((k) => !isHidden(k) && k.box.width > 0 && k.box.height > 0);
      if (visible.length < 2) continue;

      // Horizontal gaps between children sharing a row band.
      const byX = [...visible].sort((a, b) => a.box.x - b.box.x);
      for (let i = 0; i < byX.length; i++) {
        for (let j = i + 1; j < byX.length; j++) {
          const a = byX[i];
          const b = byX[j];
          const yOverlap = Math.min(bottom(a.box), bottom(b.box)) - Math.max(a.box.y, b.box.y);
          if (yOverlap < 0.5 * Math.min(a.box.height, b.box.height)) continue;
          const gap = b.box.x - right(a.box);
          if (gap < minSpacing || gap > maxSpacingGap) continue;
          // Thin decorations (scrollbars, dividers, selection markers) are not spacing blocks.
          if (a.box.width < 8 || b.box.width < 8) continue;
          if (offGrid(gap, grid, gridTolerance)) {
            out.push({
              rule: this.name,
              severity: "warning",
              message: `horizontal gap ${round(gap)}pt between ${nodeName(a)} and ${nodeName(b)} is off the ${grid}pt grid`,
              nodeIds: [a.id, b.id],
              selector: selectorOf(b),
              bounds: { x: right(a.box), y: Math.max(a.box.y, b.box.y), width: gap, height: yOverlap },
              detail: { axis: "horizontal", gap: round(gap), grid },
            });
          }
          break; // only the nearest neighbour to the right
        }
      }

      // Vertical gaps between children sharing a column band.
      const byY = [...visible].sort((a, b) => a.box.y - b.box.y);
      for (let i = 0; i < byY.length; i++) {
        for (let j = i + 1; j < byY.length; j++) {
          const a = byY[i];
          const b = byY[j];
          const xOverlap = Math.min(right(a.box), right(b.box)) - Math.max(a.box.x, b.box.x);
          if (xOverlap < 0.5 * Math.min(a.box.width, b.box.width)) continue;
          const gap = b.box.y - bottom(a.box);
          if (gap < minSpacing || gap > maxSpacingGap) continue;
          if (a.box.height < 8 || b.box.height < 8) continue;
          // Vertical gaps between two text views are paragraph rhythm, not layout spacing.
          if (looksLikeText(ctx, a) && looksLikeText(ctx, b)) continue;
          if (offGrid(gap, grid, gridTolerance)) {
            out.push({
              rule: this.name,
              severity: "warning",
              message: `vertical gap ${round(gap)}pt between ${nodeName(a)} and ${nodeName(b)} is off the ${grid}pt grid`,
              nodeIds: [a.id, b.id],
              selector: selectorOf(b),
              bounds: { x: Math.max(a.box.x, b.box.x), y: bottom(a.box), width: xOverlap, height: gap },
              detail: { axis: "vertical", gap: round(gap), grid },
            });
          }
          break;
        }
      }

      // Insets of the children block inside the parent (padding). Only a
      // parent with its own visible background is read as a padded container.
      const parent = ctx.byId.get(parentId);
      if (!parent) continue;
      if (!hasVisibleBackground(parent) || hasDominantChild(parent, visible)) continue;
      const minX = Math.min(...visible.map((k) => k.box.x));
      const maxX = Math.max(...visible.map((k) => right(k.box)));
      const minY = Math.min(...visible.map((k) => k.box.y));
      const maxY = Math.max(...visible.map((k) => bottom(k.box)));
      const insets: [string, number][] = [
        ["left", minX - parent.box.x],
        ["right", right(parent.box) - maxX],
        ["top", minY - parent.box.y],
        ["bottom", bottom(parent.box) - maxY],
      ];
      for (const [side, inset] of insets) {
        if (inset < minSpacing || inset > maxSpacingGap) continue;
        if (!offGrid(inset, grid, gridTolerance)) continue;
        out.push({
          rule: this.name,
          severity: "warning",
          message: `${side} inset ${round(inset)}pt of ${nodeName(parent)} is off the ${grid}pt grid`,
          nodeIds: [parent.id],
          selector: selectorOf(parent),
          bounds: parent.box,
          detail: { side, inset: round(inset), grid },
        });
      }
    }
    return out;
  },
};

const paddingSymmetryRule: Rule = {
  name: "padding-symmetry",
  kind: "heuristic",
  description: "A container's content should keep the same padding on opposite sides (heuristic).",
  run(ctx) {
    const out: Finding[] = [];
    for (const [parentId, kids] of ctx.children) {
      if (parentId === null) continue;
      const parent = ctx.byId.get(parentId);
      if (!parent || isHidden(parent)) continue;
      const visible = kids.filter((k) => !isHidden(k) && k.box.width > 0 && k.box.height > 0);
      if (visible.length < 2) continue;
      if (!hasVisibleBackground(parent) || hasDominantChild(parent, visible)) continue;
      const minX = Math.min(...visible.map((k) => k.box.x));
      const maxX = Math.max(...visible.map((k) => right(k.box)));
      const minY = Math.min(...visible.map((k) => k.box.y));
      const maxY = Math.max(...visible.map((k) => bottom(k.box)));
      const left = minX - parent.box.x;
      const rightInset = right(parent.box) - maxX;
      const top = minY - parent.box.y;
      const bottomInset = bottom(parent.box) - maxY;
      const maxPad = 32;
      const minPad = ctx.config.minSpacing;
      if (left >= minPad && rightInset >= minPad && left <= maxPad && rightInset <= maxPad && Math.abs(left - rightInset) > 2) {
        out.push({
          rule: this.name,
          severity: "warning",
          message: `${nodeName(parent)} has asymmetric horizontal padding: left ${round(left)}pt, right ${round(rightInset)}pt`,
          nodeIds: [parent.id],
          selector: selectorOf(parent),
          bounds: parent.box,
          detail: { axis: "horizontal", left: round(left), right: round(rightInset) },
        });
      }
      if (top >= minPad && bottomInset >= minPad && top <= maxPad && bottomInset <= maxPad && Math.abs(top - bottomInset) > 2) {
        out.push({
          rule: this.name,
          severity: "warning",
          message: `${nodeName(parent)} has asymmetric vertical padding: top ${round(top)}pt, bottom ${round(bottomInset)}pt`,
          nodeIds: [parent.id],
          selector: selectorOf(parent),
          bounds: parent.box,
          detail: { axis: "vertical", top: round(top), bottom: round(bottomInset) },
        });
      }
    }
    return out;
  },
};

const siblingOverlapRule: Rule = {
  name: "sibling-overlap",
  kind: "heuristic",
  description: "Visible siblings should not overlap unless one contains the other.",
  run(ctx) {
    const out: Finding[] = [];
    const tol = ctx.config.overlapTolerance;
    for (const [parentId, kids] of ctx.children) {
      if (parentId === null) continue;
      const visible = kids.filter((k) => !isHidden(k) && k.box.width > 0 && k.box.height > 0);
      for (let i = 0; i < visible.length; i++) {
        for (let j = i + 1; j < visible.length; j++) {
          const a = visible[i];
          const b = visible[j];
          if (sameBox(a.box, b.box) || containsBox(a.box, b.box) || containsBox(b.box, a.box)) continue;
          const overlap = overlapBox(a.box, b.box);
          if (!overlap || overlap.width <= tol || overlap.height <= tol) continue;
          const aInteractive = !!a.ax?.role && INTERACTIVE_ROLES.has(a.ax.role);
          const bInteractive = !!b.ax?.role && INTERACTIVE_ROLES.has(b.ax.role);
          // Non-interactive overlaps in the inferred tree are mostly wrappers,
          // borders and overlays: report only substantial ones as info.
          if (!aInteractive && !bInteractive && (overlap.width < 8 || overlap.height < 8)) continue;
          const severity: Severity = aInteractive || bInteractive ? "warning" : "info";
          out.push({
            rule: this.name,
            severity,
            message: `siblings ${nodeName(a)} and ${nodeName(b)} overlap by ${round(overlap.width)}x${round(overlap.height)}pt`,
            nodeIds: [a.id, b.id],
            selector: selectorOf(b),
            bounds: overlap,
            detail: { overlap: { width: round(overlap.width), height: round(overlap.height) }, interactive: aInteractive || bInteractive },
          });
        }
      }
    }
    return out;
  },
};

const alignmentRule: Rule = {
  name: "near-misalignment",
  kind: "heuristic",
  description: "Same-size siblings in a row or column should share their top/left edge exactly.",
  run(ctx) {
    const out: Finding[] = [];
    for (const [parentId, kids] of ctx.children) {
      if (parentId === null) continue;
      const visible = kids.filter((k) => !isHidden(k) && k.box.width > 0 && k.box.height > 0);
      for (let i = 0; i < visible.length; i++) {
        for (let j = i + 1; j < visible.length; j++) {
          const a = visible[i];
          const b = visible[j];
          // Text baselines and overlapping layers (sheets, scrollbars) are not misalignment.
          if (looksLikeText(ctx, a) || looksLikeText(ctx, b)) continue;
          if (overlapBox(a.box, b.box)) continue;
          const yOverlap = Math.min(bottom(a.box), bottom(b.box)) - Math.max(a.box.y, b.box.y);
          const sameHeight = Math.abs(a.box.height - b.box.height) <= 1;
          if (sameHeight && yOverlap > 0.5 * Math.min(a.box.height, b.box.height)) {
            const dy = Math.abs(a.box.y - b.box.y);
            if (dy > 1 && dy <= 8) {
              out.push({
                rule: this.name,
                severity: "warning",
                message: `row siblings ${nodeName(a)} and ${nodeName(b)} have the same height but top edges differ by ${round(dy)}pt`,
                nodeIds: [a.id, b.id],
                selector: selectorOf(b),
                bounds: { x: Math.min(a.box.x, b.box.x), y: Math.min(a.box.y, b.box.y), width: Math.max(right(a.box), right(b.box)) - Math.min(a.box.x, b.box.x), height: Math.max(bottom(a.box), bottom(b.box)) - Math.min(a.box.y, b.box.y) },
                detail: { axis: "horizontal", delta: round(dy) },
              });
            }
          }
          const xOverlap = Math.min(right(a.box), right(b.box)) - Math.max(a.box.x, b.box.x);
          const sameWidth = Math.abs(a.box.width - b.box.width) <= 1;
          if (sameWidth && xOverlap > 0.5 * Math.min(a.box.width, b.box.width)) {
            const dx = Math.abs(a.box.x - b.box.x);
            if (dx > 1 && dx <= 8) {
              out.push({
                rule: this.name,
                severity: "warning",
                message: `stacked siblings ${nodeName(a)} and ${nodeName(b)} have the same width but left edges differ by ${round(dx)}pt`,
                nodeIds: [a.id, b.id],
                selector: selectorOf(b),
                bounds: { x: Math.min(a.box.x, b.box.x), y: Math.min(a.box.y, b.box.y), width: Math.max(right(a.box), right(b.box)) - Math.min(a.box.x, b.box.x), height: Math.max(bottom(a.box), bottom(b.box)) - Math.min(a.box.y, b.box.y) },
                detail: { axis: "vertical", delta: round(dx) },
              });
            }
          }
        }
      }
    }
    return out;
  },
};

const typeScaleRule: Rule = {
  name: "type-scale",
  kind: "heuristic",
  description: "Distinct font sizes should sit on the configured type scale.",
  run(ctx) {
    const out: Finding[] = [];
    const allowed = ctx.config.fontSizes;
    const sizes = new Map<number, { count: number; sample: string; nodeId: number; selector?: string | null }>();
    for (const node of ctx.snap.nodes) {
      if (!node.text || isHidden(node)) continue;
      const size = round(node.text.fontSize, 1);
      const entry = sizes.get(size);
      if (entry) entry.count++;
      else sizes.set(size, { count: 1, sample: snippet(node.ax?.name ?? ""), nodeId: node.id, selector: node.selector });
    }
    const sorted = [...sizes.keys()].sort((a, b) => a - b);
    for (const size of sorted) {
      const onScale = allowed.some((a) => Math.abs(size - a) <= 0.3);
      if (onScale) continue;
      const entry = sizes.get(size)!;
      out.push({
        rule: this.name,
        severity: "warning",
        message: `font size ${size}pt is off the type scale (${entry.count} text${entry.count === 1 ? "" : "s"}, e.g. "${entry.sample}")`,
        nodeIds: [entry.nodeId],
        selector: entry.selector ?? `view:${entry.nodeId}`,
        detail: { fontSize: size, count: entry.count, sample: entry.sample, allowed },
      });
    }
    if (sorted.length > ctx.config.maxFontSizes) {
      out.push({
        rule: this.name,
        severity: "info",
        message: `${sorted.length} distinct font sizes on one screen (max ${ctx.config.maxFontSizes}): ${sorted.join(", ")}`,
        detail: { sizes: sorted },
      });
    }
    return out;
  },
};

interface BackgroundResult {
  color: RGBA;
  hex: string;
}

/** Composite the node's own background and its ancestors' until an opaque base. */
function isDisabled(node: NodeSnapshot, byId: Map<number, NodeSnapshot>): boolean {
  if (node.ax?.disabled) return true;
  return ancestors(node, byId).some((a) => a.ax?.disabled === true);
}

function resolveBackground(node: NodeSnapshot, byId: Map<number, NodeSnapshot>): BackgroundResult | null {
  const chain = [node, ...ancestors(node, byId)];
  const layers: RGBA[] = [];
  for (const item of chain) {
    const parsed = parseColor(item.background);
    if (!parsed || parsed.a <= 0) continue;
    const opacity = item.id === node.id ? item.effectiveOpacity : item.effectiveOpacity;
    const withOpacity = { ...parsed, a: parsed.a * Math.max(0, Math.min(1, opacity)) };
    layers.push(withOpacity);
    if (withOpacity.a >= 0.999) {
      let result = layers[layers.length - 1];
      for (let i = layers.length - 2; i >= 0; i--) result = composite(layers[i], result);
      return { color: result, hex: hexOf(result) };
    }
  }
  return null;
}

const contrastRule: Rule = {
  name: "contrast",
  kind: "reliable",
  description: "WCAG contrast of resolved text colors against the composited background chain.",
  run(ctx) {
    const out: Finding[] = [];
    const { minContrast, minContrastLarge } = ctx.config;
    const seen = new Map<string, { count: number; nodeId: number; selector?: string | null; sample: string; ratio: number; fontSize: number; fontWeight: number; color: string; bg: string; severity: Severity; required: number }>();
    let unchecked = 0;
    let disabledSkipped = 0;
    for (const node of ctx.snap.nodes) {
      if (!node.text || isHidden(node)) continue;
      // WCAG contrast does not apply to inactive controls.
      if (isDisabled(node, ctx.byId)) {
        disabledSkipped++;
        continue;
      }
      const bg = resolveBackground(node, ctx.byId);
      if (!bg) {
        unchecked++;
        continue;
      }
      const rawFg = parseColor(node.text.color);
      if (!rawFg) continue;
      const fg = rawFg.a < 0.999 ? composite(rawFg, bg.color) : rawFg;
      const ratio = contrastRatio(fg, bg.color);
      const large = node.text.fontSize >= 24 || (node.text.fontSize >= 18.66 && node.text.fontWeight >= 700);
      const required = large ? minContrastLarge : minContrast;
      if (ratio >= required - 0.005) continue;
      const severity: Severity = ratio < 3 - 0.005 ? "error" : "warning";
      const key = `${node.text.color}|${bg.hex}|${node.text.fontSize}|${node.text.fontWeight}|${required}`;
      const existing = seen.get(key);
      if (existing) {
        existing.count++;
      } else {
        const sample = snippet(node.ax?.name ?? "");
        seen.set(key, {
          count: 1,
          nodeId: node.id,
          selector: node.selector ?? `view:${node.id}`,
          sample,
          ratio: round(ratio, 2),
          fontSize: round(node.text.fontSize, 1),
          fontWeight: node.text.fontWeight,
          color: node.text.color,
          bg: bg.hex,
          severity,
          required,
        });
      }
    }
    for (const entry of seen.values()) {
      out.push({
        rule: this.name,
        severity: entry.severity,
        message: `contrast ${entry.ratio}:1 (needs ${entry.required}:1) for ${entry.fontSize}px/${entry.fontWeight} text ${entry.color} on ${entry.bg}${entry.sample ? `, e.g. "${entry.sample}"` : ""}${entry.count > 1 ? ` (${entry.count} views)` : ""}`,
        nodeIds: [entry.nodeId],
        selector: entry.selector ?? `view:${entry.nodeId}`,
        detail: {
          ratio: entry.ratio,
          required: entry.required,
          fontSize: entry.fontSize,
          fontWeight: entry.fontWeight,
          color: entry.color,
          background: entry.bg,
          sample: entry.sample,
          count: entry.count,
          backgroundEstimated: false,
        },
      });
    }
    if (unchecked > 0) {
      ctx.notes.push(`contrast: ${unchecked} text view(s) skipped because no opaque background was found in their ancestor chain.`);
    }
    if (disabledSkipped > 0) {
      ctx.notes.push(`contrast: ${disabledSkipped} text view(s) in disabled controls skipped (inactive controls are exempt).`);
    }
    return out;
  },
};

const tokenContrastRule: Rule = {
  name: "token-contrast",
  kind: "reliable",
  description: "Theme token pairs (from resolved tokens supplied by the runner) should meet WCAG contrast in light and dark.",
  run(ctx) {
    const out: Finding[] = [];
    if (!ctx.config.tokens) return out;
    const schemes: ("light" | "dark")[] = ["light", "dark"];
    for (const scheme of schemes) {
      const tokens = ctx.config.tokens[scheme];
      if (!tokens) continue;
      for (const [fgName, bgName] of ctx.config.contrastPairs) {
        const fgRaw = tokens[fgName];
        const bgRaw = tokens[bgName];
        if (!fgRaw || !bgRaw) continue;
        const fg = parseColor(fgRaw);
        const bg = parseColor(bgRaw);
        if (!fg || !bg) continue;
        const fgSolid = fg.a < 0.999 ? composite(fg, { ...bg, a: 1 }) : fg;
        const bgSolid = { ...bg, a: 1 };
        const ratio = contrastRatio(fgSolid, bgSolid);
        const required = ctx.config.minContrast;
        if (ratio >= required - 0.005) continue;
        const severity: Severity = ratio < ctx.config.minContrastLarge ? "error" : "warning";
        out.push({
          rule: this.name,
          severity,
          message: `(${scheme}) ${fgName} on ${bgName}: ${round(ratio, 2)}:1 (needs ${required}:1)`,
          detail: { scheme, foreground: fgName, background: bgName, foregroundColor: hexOf(fgSolid), backgroundColor: hexOf(bgSolid), ratio: round(ratio, 2) },
        });
      }
    }
    return out;
  },
};

export const RULES: Rule[] = [
  targetSizeRule,
  unnamedInteractiveRule,
  clippedRule,
  offWindowRule,
  gridSpacingRule,
  paddingSymmetryRule,
  siblingOverlapRule,
  alignmentRule,
  typeScaleRule,
  contrastRule,
  tokenContrastRule,
];

export function lint(snap: Snapshot, config: UicheckConfig = {}): Report {
  const resolved = resolveConfig(config);
  const byId = new Map<number, NodeSnapshot>();
  for (const node of snap.nodes) byId.set(node.id, node);
  const children = childrenMap(snap.nodes);
  const notes: string[] = [];
  const ctx: RuleContext = { snap, config: resolved, byId, children, notes };
  const findings: Finding[] = [];
  const rulesRun: string[] = [];
  const rulesSkipped: string[] = [];

  for (const rule of RULES) {
    if (resolved.disable.has(rule.name)) {
      rulesSkipped.push(rule.name);
      continue;
    }
    rulesRun.push(rule.name);
    let results: Finding[];
    try {
      results = rule.run(ctx);
    } catch (error) {
      notes.push(`rule ${rule.name} failed: ${String(error)}`);
      continue;
    }
    if (results.length > resolved.maxPerRule) {
      const extra = results.length - resolved.maxPerRule;
      results = results.slice(0, resolved.maxPerRule);
      results.push({
        rule: rule.name,
        severity: "info",
        message: `${extra} more ${rule.name} finding(s) hidden by maxPerRule (${resolved.maxPerRule})`,
        detail: { hidden: extra },
      });
    }
    findings.push(...results);
  }

  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.rule.localeCompare(b.rule));

  const summary: ReportSummary = {
    errors: findings.filter((f) => f.severity === "error").length,
    warnings: findings.filter((f) => f.severity === "warning").length,
    infos: findings.filter((f) => f.severity === "info").length,
    nodes: snap.nodes.length,
    rulesRun: rulesRun.length,
    rulesSkipped,
  };

  if (snap.source === "hybrid") {
    notes.push(
      "hybrid source: tree geometry, parents, types, testIDs, hidden and clipped come from app.layoutTree(); styles, accessibility and text styles come from the view:<id> scan matched onto tree nodes by frame and tree order.",
      "tree nodes the scan did not reach use a unique id:<testID> lookup; duplicate testIDs are skipped with one warning. contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).",
    );
  } else if (snap.source === "layoutTree") {
    notes.push(
      "tree data comes from app.layoutTree(): exact parent links, view types, testIDs, frames, hidden and clipped flags.",
      "app.layoutTree() carries no styles: viewStyle/spanStyle/accessibility are read only for nodes with a testID (id:<testID>).",
    );
  } else {
    notes.push(
      "app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.",
      "text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).",
    );
  }
  notes.push(
    "clipped findings are info-only because scroll content also reports clipped=true in the JS API.",
    "spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.",
    "reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.",
  );

  return {
    ok: summary.errors === 0,
    app: snap.app,
    entry: snap.entry,
    platform: snap.platform,
    colorScheme: snap.colorScheme,
    viewport: snap.viewport,
    screen: snap.screen ?? undefined,
    source: snap.source,
    capturedAt: snap.capturedAt,
    summary,
    findings,
    notes: [...notes, ...(snap.warnings.length ? [`collection warnings: ${snap.warnings.slice(0, 5).join("; ")}`] : [])],
  };
}
