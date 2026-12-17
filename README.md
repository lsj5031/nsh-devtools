# nsh-devtools

Developer tools for [nsh](https://nsh.dev) apps: a UI linter, screenshot
capture, and screen recording.

The tools are a small rule engine plus a thin wrapper over `nsh test`. They do
not replace or reimplement nsh. Lint runs inside `nsh test` using the public
JS API. Screenshots and recordings use a real nsh target (`--target windows`,
`--target web`, and so on) plus `app.screenshot()` and ffmpeg.

## Who it is for

nsh app developers who want to catch common UI problems in tests, and who want
repeatable screenshots and short recordings of their app without writing a
custom harness.

## What it does

- **`lint`**: lints every screen and window size in a flow script. It checks
  layout, spacing, alignment, overlap, clipping, target size, accessible names,
  type scale, and contrast. It prints a text or Markdown report, can write JSON,
  and exits non-zero on errors.
- **`screenshots`**: saves PNG screenshots at several window sizes and color
  schemes through `nsh test --target` and `app.screenshot()`.
- **`record`**: drives the app with a paused manual clock
  (`app.clock.pause()` / `app.clock.runFor()`), takes one `app.screenshot()`
  per frame, and encodes the frames to MP4 and GIF with ffmpeg.

## Requirements

- `nsh` on `PATH`. Tested with `nsh 0.10.0 (138a434)`. nsh 0.10.0 or newer gives the hybrid lint source; older versions fall back to `viewScan`.
- Node.js 20 or newer. Tested with Node 26. There are no npm dependencies.
- `ffmpeg` on `PATH` for MP4 and GIF output.
- For `screenshots` and `record`: a real target that draws the app
  (`--target windows`, `--target web`, and so on). Headless runs reject
  `app.screenshot()` with "a screenshot needs a real platform".
- For `--target web`: Chrome, Edge, or Chromium. An app with a Rust crate
  builds that crate to wasm and needs `clang`; pure TSX apps do not.

## Install

Clone the repo and run the CLI with Node. There are no dependencies to install.

```bash
git clone https://github.com/lsj5031/nsh-devtools.git
cd nsh-devtools
node bin/nsh-devtools.mjs --help
```

To put `nsh-devtools` on your `PATH`, run `npm link` in the repo.

## First run

Lint the bundled demo app (headless, about one second):

```bash
node bin/nsh-devtools.mjs lint packages/nsh-uicheck/fixtures/demo-app \
  --entry App.tsx --size 420x320 --scheme light
```

Expected result: exit code 1, 6 errors, 7 warnings, 1 info. The fixture has
deliberate defects for each rule.

Take screenshots of the demo app on the web target:

```bash
node bin/nsh-devtools.mjs screenshots packages/nsh-uicheck/fixtures/demo-app \
  --script examples/render/demo-web-screenshots.json \
  --out out/demo-shots --target web
```

Record the demo app on the web target:

```bash
node bin/nsh-devtools.mjs record packages/nsh-uicheck/fixtures/demo-app \
  --script examples/render/demo-web-record.json \
  --out out/demo-record --target web --fps 8 --format all
```

The tool stages helper sources in `<app>/.nsh-devtools/` for the run and
removes the folder afterwards unless you pass `--keep`. `nsh test` does not
auto-discover hidden folders.

## Commands

The entry point is `bin/nsh-devtools.mjs` (npm bin name: `nsh-devtools`). Run a
command with `--help` for its full options.

```text
nsh-devtools lint <app-dir> [--flow <flow.json>] [options]
nsh-devtools screenshots <app-dir> --script <file> --out <dir> [--target windows|web]
nsh-devtools record <app-dir> --script <file> --out <dir> [--target windows|web] [--fps 8]
```

`storyboard` is accepted as an alias for `screenshots`.

### lint

Flow mode lints several screens and window sizes in one run:

```bash
node bin/nsh-devtools.mjs lint /path/to/your-app \
  --flow examples/flows/my-app.json \
  --json out/report.json --markdown out/report.md --verbose
```

A flow script is JSON:

```json
{
  "entry": "tests/VisualFixture.tsx",
  "waitFor": "text:My App",
  "sizes": [[1440, 900], [1040, 720], [760, 520]],
  "schemes": ["dark"],
  "settleMs": 250,
  "config": { "disable": ["token-contrast"] },
  "screens": [
    { "name": "home", "steps": [] },
    { "name": "settings", "steps": [
      { "press": "label:Settings" },
      { "waitFor": "id:settings-content" }
    ] }
  ]
}
```

- `entry`: TSX file opened with `open()`, relative to the app folder.
- `sizes`: `[width, height]` pairs in points. Default `[[1040, 720]]`.
- `schemes`: `["light"]`, `["dark"]`, or both. Default `["dark"]`.
- `screens`: each screen runs the steps added since the previous screen. The
  app is opened fresh for each size and scheme, then all screens replay in
  order. Each screen gives one snapshot and one report.
- `config`: lint configuration overrides (same fields as `UicheckConfig`).
- Steps: `{ "press": sel }`, `{ "pressIfShows": sel }`,
  `{ "type": { "selector": sel, "text": "..." } }`,
  `{ "scroll": { "selector": sel, "distance": n } }`,
  `{ "waitFor": sel, "timeout": ms }`, `{ "wait": ms }`.

Without a flow file, `--entry`, `--size` (repeatable), `--scheme dark|light|both`,
`--wait-for`, and `--press` (repeatable) lint one screen per size and scheme.
When a flow file is given, `--entry`, `--size`, `--scheme`, and `--wait-for`
override the flow values.

Common options:

| Option | Meaning |
|---|---|
| `--target windows\|web` | Run on a real nsh host instead of headless |
| `--platform <p>` | Platform the headless app sees (default `windows`) |
| `--source auto\|hybrid\|layoutTree\|viewScan` | Snapshot source (default `auto`: hybrid when the nsh build has `layoutTree`, else viewScan) |
| `--settle <ms>` | Wait after steps before collecting (default `200`) |
| `--config <file>` | JSON file with `UicheckConfig` overrides |
| `--tokens <file>` | Theme JSON for token colors (default `<app>/theme.json`) |
| `--json <file>`, `--markdown <file>` | Write machine- and human-readable reports |
| `--snapshot <file>` | Write the collected snapshot(s) as JSON |
| `--max <n>` | Maximum findings printed per report (default 80) |
| `--verbose` | Print notes |
| `--fail-on-warnings` | Exit non-zero on warnings too |
| `--keep` | Keep `<app>/.nsh-devtools/` |

Exit codes: `0` when there are no errors, `1` on errors (or warnings with
`--fail-on-warnings`), `2` for usage errors. A failed `nsh test` run also exits
non-zero and prints the nsh output.

### screenshots

```bash
node bin/nsh-devtools.mjs screenshots /path/to/your-app \
  --script examples/render/demo-web-screenshots.json \
  --out out/shots --target windows
```

Script fields: `entry`, optional `waitFor`, `sizes`, `schemes`, `settleMs`, and
`shots` (`{ "name": "...", "steps": [...] }`). Each file is named
`<shot>-<width>x<height>-<scheme>.png`. Files are device pixels: on a 2x display
1040x720 points becomes 2080x1440 pixels.

An entry that pins its own color scheme (for example `setColorScheme("dark")`
at startup) ignores `app.setColorScheme()`, so light and dark files are the
same. Use an entry that follows the system appearance for distinct schemes.

Options: `--target <windows|web|macos|linux>` (default `windows`), `--browser
<path>` for web, `--out <dir>`, `--script <file>`, `--keep`.

### record

```bash
node bin/nsh-devtools.mjs record /path/to/your-app \
  --script examples/render/demo-web-record.json \
  --out out/record --target windows --fps 8 --format all
```

Script fields: `entry`, optional `waitFor`, `viewport`, `scheme`, `before`
(steps before recording starts), `holdAfterStepMs` (default 300), `maxFrames`
(default 500), and `steps` (the same step objects plus `{ "hold": ms }`).

Recording follows the nsh design: open with `{ clock: {} }`, call
`app.clock.pause()`, advance with `app.clock.runFor(1000/fps)` and take one
`app.screenshot()` per frame, then encode with ffmpeg. On `--target windows`
the paused clock makes frame timing deterministic. `--target web` rejects
`clock.pause()` in nsh 0.9.0; `record` falls back to real-time frame capture
and writes the reason in `manifest.json` (`mode: "wall"`). Use `--target
windows` (or another target that supports `clock.pause()`) for deterministic
recording, and `--target web` for CI screenshots.

Options: `--fps <n>` (default 8, range 1..60), `--format mp4|gif|frames|all`
(default `all`), `--target`, `--browser`, `--script`, `--out`, `--keep`.

Output: `manifest.json` (fps, frame step, mode, notes, per-frame start time and
duration), `frames/` (when requested), `recording.mp4` (H.264, yuv420p,
faststart), and `recording.gif` (palettegen/paletteuse). The concat demuxer uses
the per-frame durations from the manifest.

## Rules

Each rule has a kind. **Reliable** rules use exact box, tree, or resolved style
data and are errors by default. **Heuristic** rules use boxes and inferred
hierarchy, or a configurable scale, and are warnings (or info) by default.

| Rule | Kind | Default severity | Data and notes |
|---|---|---|---|
| `target-size` | reliable | error below 16 pt, warning below 24 pt | a11y role + box; config `minTarget`, `minTargetError` |
| `unnamed-interactive` | reliable | error | interactive role without label or text |
| `off-window` | reliable | error | unclipped view spills outside the viewport |
| `contrast` | reliable | error below 3:1, warning below threshold | leaf `spanStyle.color` against composited ancestor backgrounds; disabled controls and text without an opaque background ancestor are skipped and counted in notes |
| `token-contrast` | reliable | error below 3:1, warning below 4.5:1 | theme tokens from `<app>/theme.json` (`var()` and `oklch()` resolved); checks common text/surface pairs in light and dark |
| `type-scale` | heuristic | warning / info | leaf `spanStyle.fontSize` against `fontSizes`; >`maxFontSizes` distinct sizes is info |
| `grid-spacing` | heuristic | warning | sibling gaps and container insets off the spacing grid; default grid 2 pt (accepts 2 pt half-steps), `minSpacing` 4 pt, `maxSpacingGap` 32 pt; skips text paragraph rhythm, thin decorations, transparent wrappers, and shells with a dominant child |
| `padding-symmetry` | heuristic | warning | opposite insets of a visible-background container with at least two children; ignores differences of 2 pt or less and insets below `minSpacing` |
| `near-misalignment` | heuristic | warning | same-height row siblings or same-width stacked siblings with top/left edges off by more than 1 pt and up to 8 pt; skips text and overlapping layers |
| `sibling-overlap` | heuristic | warning if interactive, else info | sibling boxes overlap without containment; non-interactive overlaps smaller than 8 pt on either axis are skipped |
| `clipped` | heuristic | info | `layout.clipped`; scroll content also reports clipped, so this stays info |

`UicheckConfig` fields (pass with `--config` or in a flow `config` block):
`grid`, `gridTolerance`, `minSpacing`, `minTarget`, `minTargetError`,
`fontSizes`, `maxFontSizes`, `minContrast`, `minContrastLarge`,
`offWindowTolerance`, `overlapTolerance`, `maxSpacingGap`, `maxPerRule`,
`disable` (rule names), `tokens`, `contrastPairs`.

### Sample report

`examples/reports/demo-app.txt` is the demo fixture report: 6 errors, 7
warnings, 1 info, exit code 1. It shows every rule firing once.

## Snapshot model and sources

The rule engine reads one `Snapshot` shape: nodes with box, parent, hidden,
clipped, opacity/background, accessibility info, and leaf text style. The
collector is a swappable source:

- **`hybrid`** (default with nsh 0.10+): `app.layoutTree()` supplies exact
  geometry and topology (`type`, `testID`, `frame`, `hidden`, `clipped`,
  exact `parent` links, tree order). A `view:<id>` scan supplies what the tree
  lacks: resolved `viewStyle` (background, opacity), `accessibility`, and
  `spanStyle` for leaf text. Scan nodes are matched to tree nodes by exact
  frame, breaking ties by hidden/clipped, matched parent, and view id; tree
  nodes the scan did not reach fall back to a unique `id:<testID>` lookup
  (using `id:<testID> >> text:/.+/` for text spans). Duplicate testIDs are
  matched by frame when the scan sees them; only truly ambiguous ones are
  skipped, with one warning per testID. This keeps style and accessibility
  checks for nodes without a testID and removes the inferred-parent false
  positives of `viewScan` (for example hidden wrappers and overlays).
- **`layoutTree`**: `app.layoutTree()` alone. Exact geometry and types, but
  styles and accessibility only for nodes with a unique testID. Use
  `--source layoutTree` to require it and fail if the installed nsh lacks it.
- **`viewScan`**: fallback for nsh versions without `layoutTree`, and for
  comparison. The selector `view:<id>` names a view by its node id, so the
  collector scans ids from 1 to `maxId` and keeps every id with a layout.
  It reads `layout`, `viewStyle`, `accessibility`, and `spanStyle` per leaf
  text. Parent links are inferred from box containment (smallest container;
  equal-frame wrappers ordered by id). Use `--source viewScan` to force it.

In the hybrid and view scan paths, `clipped` is true for scroll content too.
Platform-drawn native backgrounds (for example native switches) are not in
`ViewStyle`, so some text views are skipped by the contrast rule and counted
in the report notes. Focus, press handlers, tooltip copy, and custom modal
semantics are not reachable from `nsh/test`. `viewScan` cannot see view kind,
testID, or the true parent; hybrid gets those from `layoutTree`. Hidden or
zero-size tree nodes have no scan data, so their styles and accessibility are
read only when they have a unique testID.

## Known limits and false positives

- **Hybrid matching uses exact frames.** A scan node is matched to a tree node
  by the same frame; equal-frame wrappers are disambiguated by tree order and
  parent. A scan node with no tree match is kept and attached to its smallest
  containing node. If a view is missing from the scan at a small window size
  (for example an off-window view), the tree node is still kept and geometry
  rules still report it.
- **Heuristic rules can be false positives.** `grid-spacing`,
  `padding-symmetry`, `near-misalignment`, `sibling-overlap`, `type-scale`, and
  `clipped` use a configurable scale and, in `viewScan` mode, inferred parents,
  so wrappers, overlays, and custom layouts can trigger warnings. Hybrid uses
  exact parents from `layoutTree`, which removes most of these. Review
  heuristic findings before acting on them. Disable noisy rules with
  `config.disable` or tune thresholds.
- **Contrast can miss text.** Text without an opaque ancestor background,
  disabled controls, and text whose background is drawn natively are skipped.
  Notes in each report show the skipped counts.
- **`clipped` is info-only** because scroll content also reports `clipped`.
- **`--target web` and Rust apps.** Apps with a Rust crate need `clang` to
  build for wasm32. Use `--target windows` (or another native target) when
  `clang` is not available.
- **Recording on web is real-time.** In nsh 0.10.0, `--target web` rejects
  `clock.pause()`, so `record` uses wall-clock frame capture there
  (`mode: "wall"`). Use a target that supports `clock.pause()` for
  deterministic frames.
- **Not implemented:** `--attach`, `--target tui`, and `--target gpui`.
- **Not published to npm.** Run the CLI from a clone, or run `npm link`.

## Status

Working for the tested path (nsh 0.10.0, hybrid headless lint, web-target
screenshots and recording). The test suite (`npm test`) has 5 end-to-end tests:
lint rule outcomes, flow mode, hybrid vs layoutTree-only geometry/style checks,
duplicate testIDs and untagged buttons, and screenshots plus recording on the
web target.

## Tests

```bash
npm test
```

The tests run the real CLI:

- `test/lint.test.mjs`: rule outcomes on the demo fixture (exact error, warning,
  and info outcomes by rule), JSON/Markdown/snapshot output, a flow script with
  two screens and two window sizes plus CLI overrides, a hybrid vs
  layoutTree-only check for target size, unnamed controls and contrast, and a
  duplicate-testID fixture with untagged 20x20 buttons.
- `test/render.test.mjs`: web-target screenshots (PNG signature and pixel
  dimensions), record pipeline (manifest, frames, PNG count, MP4 and GIF
  signatures and size), and `--fps` reaching the manifest.

The render test needs `nsh` with the web runtime, a browser, and `ffmpeg`.
Tests copy the fixture to a temp folder, so they do not modify the repo.

## Repository layout

```text
bin/nsh-devtools.mjs              unified CLI: lint, screenshots, record
packages/nsh-uicheck/             snapshot sources, rule engine, reports
  src/                            TS helpers staged into the app for nsh test
  bin/uicheck.mjs                 lint subcommand implementation
  fixtures/demo-app/              small app with one defect per rule
packages/nsh-render/              steps, screenshots, record helpers
  src/                            TS helpers staged into the app for nsh test
  bin/render.mjs                  screenshots and record subcommands
examples/render/                  screenshot and record scripts for the demo app
examples/reports/                 sample report from the demo fixture
test/                             node:test end-to-end tests
```

## Feedback

Open an issue at
<https://github.com/lsj5031/nsh-devtools/issues>. Bug reports with a small
repro (app TSX or flow script) and false-positive examples are especially
useful.

## License

MIT. See [LICENSE](LICENSE).
