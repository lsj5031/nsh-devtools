# nsh-devtools

Developer tools for nsh apps: a UI linter, screenshot capture, and screen
recording. The tools are a rule engine plus a thin wrapper over `nsh test`.
They do not replace or reimplement nsh.

## What you get

- **`lint`**: lints every screen and window size in a flow script. It checks
  layout, spacing, alignment, overlap, clipping, target size, accessible names,
  type scale, and contrast. It prints a text or Markdown report, writes JSON,
  and exits non-zero on errors.
- **`screenshots`**: saves PNG screenshots at several window sizes and color
  schemes through `nsh test --target` and `app.screenshot()`.
- **`record`**: drives the app with a paused manual clock
  (`app.clock.pause()` / `app.clock.runFor()`), takes one `app.screenshot()`
  per frame, and encodes the frames to MP4 and GIF with ffmpeg.

## What you need

- `nsh` 0.9.0 on `PATH` (tested with `nsh 0.9.0 (24aaed6)`).
- Node.js 20 or newer (tested with Node 26). There are no npm dependencies.
- `ffmpeg` on `PATH` for MP4 and GIF output.
- For `screenshots` and `record`: a real target that draws the app
  (`--target windows`, `--target web`, and so on). Headless runs reject
  `app.screenshot()` with "a screenshot needs a real platform".
- For `--target web`: Chrome, Edge, or Chromium. `--target web` is the
  documented CI screenshot route on Linux. An app with a Rust crate builds that
  crate to wasm and needs `clang`; pure TSX apps do not.

## First run

Lint the bundled demo app (headless, about one second):

```bash
node bin/nsh-devtools.mjs lint packages/nsh-uicheck/fixtures/demo-app \
  --entry App.tsx --size 420x320 --scheme light
```

Expected result: exit code 1, 6 errors, 7 warnings, 1 info. The fixture has one
deliberate defect per rule.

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
node bin/nsh-devtools.mjs lint /path/to/openclaw-shell-copy \
  --flow examples/flows/openclaw-shell.json \
  --json out/openclaw.json --markdown out/openclaw.md --verbose
```

A flow script is JSON:

```json
{
  "entry": "tests/VisualConsoleFixture.tsx",
  "waitFor": "text:OpenClaw Shell",
  "sizes": [[1440, 900], [1040, 720], [760, 520]],
  "schemes": ["dark"],
  "settleMs": 250,
  "config": { "disable": ["token-contrast"] },
  "screens": [
    { "name": "console", "steps": [] },
    { "name": "packaging", "steps": [
      { "press": "label:Open Packaging" },
      { "waitFor": "text:Desktop build" }
    ] },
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
| `--source auto\|layoutTree\|viewScan` | Snapshot source (default `auto`) |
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
node bin/nsh-devtools.mjs screenshots /path/to/openclaw-shell-copy \
  --script examples/render/openclaw-screenshots.json \
  --out out/openclaw-shots --target windows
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
node bin/nsh-devtools.mjs record /path/to/openclaw-shell-copy \
  --script examples/render/openclaw-record.json \
  --out out/openclaw-record --target windows --fps 8 --format all
```

Script fields: `entry`, optional `waitFor`, `viewport`, `scheme`, `before`
(steps before recording starts), `holdAfterStepMs` (default 300), `maxFrames`
(default 500), and `steps` (the same step objects plus `{ "hold": ms }`).

Recording follows the upstream design: open with `{ clock: {} }`, call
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

Each rule has a kind. Reliable rules use exact box, tree, or resolved style
data and are errors by default. Heuristic rules use boxes and inferred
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

`examples/reports/openclaw-shell.md` and `.json` contain a real run of
`examples/flows/openclaw-shell.json` on a clean copy of openclaw-shell at
1440x900, 1040x720, and 760x520, across the console, packaging, and settings
screens (9 snapshots). Result: **0 errors, 27 warnings, 32 info**; exit code 0.
All geometric heuristic warnings are gone after tuning; the remaining warnings
are reliable data findings: 21 `target-size` (Attach images 20x20, four
switches 40x20) and 6 `type-scale` (17 pt headings).

`examples/reports/demo-app.txt` is the demo fixture report: 6 errors, 7
warnings, 1 info, exit code 1.

## Snapshot model and sources

The rule engine reads one `Snapshot` shape: nodes with box, parent, hidden,
clipped, opacity/background, accessibility info, and leaf text style. The
collector is a swappable source:

- **`layoutTree`**: used automatically when the installed nsh has
  `app.layoutTree()` (`typeof app.layoutTree === "function"`). It reads the
  exact tree from upstream: `type`, optional `testID`, `frame`, `hidden`,
  `clipped`, and `children`. Parent links are exact (`parentInferred: false`).
  `app.layoutTree()` has no node ids and no resolved styles; the collector reads
  `viewStyle`, `spanStyle`, and `accessibility` for nodes that have a `testID`
  (`id:<testID>`). Use `--source layoutTree` to require it and fail if the
  installed nsh lacks it.
- **`viewScan`**: fallback for nsh 0.9.0, which does not have `layoutTree`.
  The selector `view:<id>` names a view by its node id, so the collector scans
  ids from 1 upward and keeps every id with a layout. It reads `layout`,
  `viewStyle`, `accessibility`, and `spanStyle` per leaf text. Parent links are
  inferred from box containment (smallest container; equal-frame wrappers
  ordered by id). Use `--source viewScan` to force it.

In the view scan path, the JS API does not expose view kind, testID, or the
true parent. `clipped` is true for scroll content too. Platform-drawn native
backgrounds (for example native switches) are not in `ViewStyle`, so 12 to 37
text views per screen on openclaw-shell are skipped by the contrast rule and
counted in the report notes. Focus, press handlers, tooltip copy, and custom
modal semantics are not reachable from `nsh/test`.

## Context and upstream decisions

nsh-devtools exists because Leo's nsh apps (openclaw-shell, a photo tool, and a
NAS client) need UI checks and screenshots/recordings, and the Go/MyGO
`uicheck` from joplin-lite does not work on nsh projects: nsh apps are TSX apps
on the nsh runtime, not Go/MyGO apps. The rules and flow scripts here are built
over the public `nsh/test` API instead.

The design follows the upstream discussion on
[longbridge/nsh#6152](https://github.com/longbridge/nsh/issues/6152):

- **Layout tree.** On 2026-12-15, maintainer huacnlee accepted a narrowed
  `app.layoutTree()`: one tree of the nodes the test harness already keeps,
  with frame, hidden/clipped flags, view type, testID, and children. Resolved
  styles are not included; styles stay on the existing `app.viewStyle` /
  `app.spanStyle`. [longbridge/nsh#6164](https://github.com/longbridge/nsh/pull/6164)
  adds `app.layoutTree()` and was open at the time of writing. This tool uses
  it automatically as soon as the installed nsh has it, and keeps the
  `view:<id>` scan only as the fallback until then.
- **Screenshots.** CI screenshots use the documented `--target web` route
  rather than a new offscreen renderer in the headless runner. Headless
  `app.screenshot()` stays rejected by design.
- **Recording.** No built-in `app.record()` is planned. Recording is
  `app.clock.pause()` / `app.clock.runFor()` plus `app.screenshot()` per step
  plus ffmpeg. This tool implements exactly that.
- **`--attach`.** Frames and layout from an attached running session are
  tracked with [longbridge/nsh#3491](https://github.com/longbridge/nsh/issues/3491),
  not as a separate API. `nsh-devtools` reopens the entry per run instead.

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
examples/flows/                   flow scripts (openclaw-shell)
examples/render/                  screenshot and record scripts
examples/reports/                 real sample reports from this repo
examples/output/                  sample PNGs, MP4, GIF and manifest
test/                             node:test end-to-end tests
```

## Tests

```bash
npm test
```

The tests run the real CLI:

- `test/lint.test.mjs`: rule outcomes on the demo fixture (exact error, warning,
  and info outcomes by rule), JSON/Markdown/snapshot output, and a flow script
  with two screens and two window sizes plus CLI overrides.
- `test/render.test.mjs`: web-target screenshots (PNG signature and pixel
  dimensions), record pipeline (manifest, frames, PNG count, MP4 and GIF
  signatures and size), and `--fps` reaching the manifest.

The render test needs `nsh` with the web runtime, a browser, and `ffmpeg`.
Tests copy the fixture to a temp folder, so they do not modify the repo.

## Limits and open items

- In nsh 0.9.0, `app.layoutTree()` is not released yet (PR #6164 is open), so
  all real runs here use the `viewScan` source. The `layoutTree` source follows
  the PR shape and runs when the installed nsh has the method.
- `--target web` on openclaw-shell fails building its Rust crate for wasm32
  because `clang` is not on this machine. Use `--target windows` for that app;
  pure TSX apps work on `--target web`.
- `--attach`, `--target tui`, and `--target gpui` are not implemented or tested.
- Open items for Leo: where the joplin-lite Go/MyGO `uicheck` rules live (to
  compare rule coverage), which screens and sizes the other two apps should
  cover, and whether the CLI should be packaged (npm package vs a binary).
