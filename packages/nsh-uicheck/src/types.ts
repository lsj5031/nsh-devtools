// Shared types for nsh-uicheck. Pure data: no nsh imports here so the rule
// engine can also run in plain Node/TypeScript for tests.

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AxInfo {
  role?: string | null;
  label?: string | null;
  name: string;
  disabled: boolean;
  selected: boolean;
  checked?: string | null;
  expanded?: boolean | null;
  pressed?: string | null;
  busy: boolean;
  value?: string | null;
  level?: number | null;
  description?: string | null;
}

export interface TextStyle {
  color: string;
  backgroundColor?: string | null;
  fontSize: number;
  fontWeight: number;
  lineHeight?: number | null;
  letterSpacing: number;
  fontFamily?: string | null;
  italic?: boolean;
  underline?: boolean;
  lineThrough?: boolean;
}

export interface NodeSnapshot {
  id: number;
  /** View kind from `app.layoutTree()`; `null` in the view scan fallback. */
  type?: string | null;
  testID?: string | null;
  /** Selector that addresses this node, when one is known. */
  selector?: string | null;
  box: Box;
  hidden: boolean;
  clipped: boolean;
  parent: number | null;
  parentInferred: boolean;
  background?: string | null;
  opacity: number;
  effectiveOpacity: number;
  ax?: AxInfo | null;
  text?: TextStyle | null;
}

export type SnapshotSource = "hybrid" | "layoutTree" | "viewScan";

export interface Snapshot {
  app: string;
  entry: string;
  platform: string;
  colorScheme: string;
  viewport: { width: number; height: number };
  /** Name of the screen in the flow script (when linting a flow). */
  screen?: string;
  /** Which source collected the tree: upstream `app.layoutTree()` or the `view:<id>` scan. */
  source: SnapshotSource;
  nodes: NodeSnapshot[];
  texts: string[];
  capturedAt: string;
  warnings: string[];
}

export type Severity = "error" | "warning" | "info";

export interface Finding {
  rule: string;
  severity: Severity;
  message: string;
  nodeIds?: number[];
  selector?: string;
  bounds?: Box;
  detail?: Record<string, unknown>;
}

export interface TokenSet {
  light?: Record<string, string>;
  dark?: Record<string, string>;
}

export interface UicheckConfig {
  /** Spacing grid in points (default 2: accepts 2pt half-steps; set 4 for a strict 4pt grid). */
  grid?: number;
  /** Tolerance around grid steps in points (default 0.6). */
  gridTolerance?: number;
  /** Gaps and insets smaller than this are ignored as optical adjustments (default 4). */
  minSpacing?: number;
  /** Interactive target minimum, warning (default 24). */
  minTarget?: number;
  /** Interactive target minimum, error (default 16). */
  minTargetError?: number;
  /** Font sizes on the type scale (default: WinUI-ish 11..32). */
  fontSizes?: number[];
  /** Maximum distinct font sizes on one screen before an info finding. */
  maxFontSizes?: number;
  /** Minimum WCAG contrast for normal text (default 4.5). */
  minContrast?: number;
  /** Minimum WCAG contrast for large text (default 3). */
  minContrastLarge?: number;
  /** Allowed spill outside the window before a finding (default 0.5). */
  offWindowTolerance?: number;
  /** Overlap below this many points on either axis is ignored (default 2). */
  overlapTolerance?: number;
  /** Sibling gaps above this are treated as flexible space, not spacing (default 32). */
  maxSpacingGap?: number;
  /** Maximum findings per rule (default 20). */
  maxPerRule?: number;
  /** Rules to skip by name. */
  disable?: string[];
  /** Resolved theme colors for token-level contrast checks, per scheme. */
  tokens?: TokenSet;
  /** Extra token pairs to check, e.g. [["muted-foreground", "card"]]. */
  contrastPairs?: [string, string][];
}

export interface ReportSummary {
  errors: number;
  warnings: number;
  infos: number;
  nodes: number;
  rulesRun: number;
  rulesSkipped: string[];
}

export interface Report {
  ok: boolean;
  app: string;
  entry: string;
  platform: string;
  colorScheme: string;
  viewport: { width: number; height: number };
  screen?: string;
  source: SnapshotSource;
  capturedAt: string;
  summary: ReportSummary;
  findings: Finding[];
  notes: string[];
}
