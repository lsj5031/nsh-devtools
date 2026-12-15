# nsh-uicheck

UI linter for nsh apps. It runs inside `nsh test`, collects every view on
screen with the public `nsh/test` API, applies geometric/style/accessibility
rules, and reports findings for a human or an agent.

## How it works

nsh 0.9.0's public `nsh/test` API has no "dump the tree" call. It has
`app.layout(selector)`, `app.viewStyle(selector)`, `app.spanStyle(selector)`
and `app.accessibility(selector?)`, one selector at a time. The selector
`view:<nodeId>` names a view by its node id (the id `--trace` prints), so the
collector scans ids from 1 upward and keeps every id that has a layout. Each
view costs 3–4 calls (`layout`, `viewStyle`, `accessibility`, and `spanStyle`
for leaf text). Measured: 55 views on openclaw-shell's ChatFixture in 6 ms;
98 views with Settings open in a test run of about 2 s.

What the JS API gives:

- `layout`: box in root points, `hidden`, `clipped` (clipped by any ancestor,
  including a scroll view).
- `viewStyle`: resolved `backgroundColor` (`#rrggbbaa`) and opacity. Platform-drawn
  native control backgrounds are not included.
- `accessibility`: role, label, accessible name, disabled/selected/checked/
  expanded/pressed/busy/value/level/description. Note: a container's `name` is
  the text of its descendants, so only leaf views are used for text styles.
- `spanStyle`: resolved text style for a leaf view via
  `view:<id> >> text:/\A...\z/` (color, background, fontSize, fontWeight,
  lineHeight, letterSpacing, fontFamily, decorations).

What it does not give (in the JS path): exact parent id, view kind, testID,
scroll metadata. **Parents are inferred from box containment** (smallest
container, same-frame wrappers ordered by id), so hierarchy-based rules are
heuristics.

## Usage

```bash
node bin/uicheck.mjs <app-dir> --entry tests/ChatFixture.tsx \
  --wait-for "text:OpenClaw Shell" --press "label:Settings" \
  --size 1040x720 --scheme both --json report.json --markdown report.md
```

Options:

| Option | Meaning |
|---|---|
| `--entry <rel>` | entry TSX opened by `open()` (default `App.tsx`) |
| `--size <WxH>` | viewport in points (default `1040x720`) |
| `--scheme dark\|light\|both` | color scheme passed to `open()` (default `dark`) |
| `--target windows\|web` | run on a real nsh host instead of headless (not tested in the spike) |
| `--platform <p>` | platform the headless app believes it runs on (default `windows`) |
| `--wait-for <sel>` | wait for a selector before taking steps and linting |
| `--press <sel>` | press before linting; repeatable |
| `--config <file>` | JSON overrides for `UicheckConfig` |
| `--tokens <file>` | theme JSON for token contrast (default `<app>/theme.json` if present) |
| `--json`, `--markdown` | write full reports |
| `--snapshot <file>` | write the collected snapshot(s) (for debugging/custom rules) |
| `--max <n>` | max findings printed per report (default 80) |
| `--verbose` | print notes |
| `--fail-on-warnings` | exit non-zero on warnings too |
| `--keep` | keep `<app>/.nsh-uicheck/` |

Exit code: `1` if any report has errors (or warnings with
`--fail-on-warnings`), `0` otherwise, `2` for usage errors or a failed test
run.

## Rules

| Rule | Severity | Data | Notes |
|---|---|---|---|
| `target-size` | error < 16 pt, warning < 24 pt | a11y role + box | interactive roles only; config `minTarget` / `minTargetError` |
| `unnamed-interactive` | error | a11y role/label/name | interactive view without label or inner text |
| `clipped` | info | `layout.clipped` | scroll content also reports `clipped=true`, so info-only in the JS path |
| `off-window` | warning | box vs viewport | unclipped views spilling outside the window |
| `grid-spacing` | warning | inferred parent/children boxes | sibling gaps and child insets within 48 pt that are off the 4 pt grid; noisy (borders, wrappers, flex gaps) |
| `padding-symmetry` | warning | inferred parent/children boxes | opposite insets up to 32 pt that differ by more than 1 pt |
| `sibling-overlap` | warning if an interactive view overlaps, else info | sibling boxes | containment/equal boxes ignored |
| `near-misalignment` | warning | sibling boxes | same-size siblings whose top/left edges differ by 0.5–8 pt |
| `type-scale` | warning / info | leaf `spanStyle.fontSize` | sizes off the configured scale; distinct-size count |
| `contrast` | error < 3:1, warning below threshold | leaf `spanStyle.color` + composited ancestor `backgroundColor` | skips disabled controls and text with no opaque background ancestor |
| `token-contrast` | error < 3:1, warning < 4.5:1 | `<app>/theme.json` `cssVars` | resolves `var(--x)` and `oklch()`; checks common text/surface pairs in light and dark |

Disabled controls are exempt from WCAG contrast and skipped. Contrast findings
whose background is platform-drawn (not in `ViewStyle`) are skipped and counted
in the report notes.

## Configuration

`UicheckConfig` (see `src/types.ts`, pass via `--config`):
`grid`, `gridTolerance`, `minTarget`, `minTargetError`, `fontSizes`,
`maxFontSizes`, `minContrast`, `minContrastLarge`, `offWindowTolerance`,
`overlapTolerance`, `maxSpacingGap`, `maxPerRule`, `disable` (rule names),
`tokens`, `contrastPairs`.

## Fixture

`fixtures/demo-app` is a 420×320 nsh app with one deliberate defect per rule.
Running the linter on it gives 5 errors, 9 warnings and 1 info (see
`examples/output/demo-app-report.txt`). All 11 rules fire.

## Limits found in the spike

- Heuristic spacing/padding/alignment/overlap rules produced 32 warnings and
  10 infos on one openclaw-shell screen (Settings open), most of them
  grid-spacing on wrappers and borders. Tune, disable, or move to exact
  tree data before treating these as gates.
- The JS path cannot tell whether a clipped view is scroll content.
- `spanStyle` is resolved per leaf view; rich text spans inside one text view
  only report the style of their first matching characters.
- Focus state, press handlers, tooltip copy and custom modal semantics are not
  reachable from `nsh/test`; MyGO-style focus/dialog/copy rules need either
  test steps (press Tab, open dialogs, read `app.texts()`) or upstream API.

## Development

The package has no npm dependencies. `bin/uicheck.mjs` copies `src/*.ts` into
`<app>/.nsh-uicheck/src/`, generates a `run.test.tsx` there, runs
`nsh test .nsh-uicheck/run.test.tsx`, and reads a marker-prefixed JSON payload
from stdout (non-ASCII escaped so Windows console code pages do not corrupt it).
