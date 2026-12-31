# nsh-devtools

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

nsh-devtools is a small toolkit for checking and capturing the UI of
[nsh](https://nsh.dev) apps. It finds real problems that tests and screenshots
miss: tiny or unnamed controls, low-contrast text, views that spill outside the
window, off-grid spacing, misaligned siblings, overlaps, clipped controls, and
theme tokens that fail contrast. It also takes repeatable screenshots and
records short videos of your app through a real nsh target.

You run it from a clone with Node. Your app keeps using plain `nsh test` and
the public JS API; nothing is added to nsh itself.

![A 27-second silent promo: the real lint report, then screenshots, then a recording](docs/media/nsh-devtools-promo.gif)

**The 27-second promo (silent):** lint a small notes app and see the report
with the real problem boxes, then `screenshots` and `record` on the web target.
[MP4](docs/media/nsh-devtools-promo.mp4) ·
[WebM](docs/media/nsh-devtools-promo.webm) ·
[Poster](docs/media/nsh-devtools-promo-poster.png). The video is rebuilt from
the real tool with `python tools/promo/build-promo.py`.

## What it catches

Here are two real captures of the Fieldnotes demo app
([`tools/promo/demo-app`](tools/promo/demo-app)), taken with
`nsh-devtools screenshots --target web`:

![Fieldnotes demo app at 900x640, light](docs/screenshots/fieldnotes-900x640-light.png)

![Fieldnotes demo app at 720x560, light](docs/screenshots/fieldnotes-720x560-light.png)

The same app gets this lint report:

```text
nsh-devtools lint  demo-app  900x640  light  (windows)
7 error(s), 1 warning(s), 1 info  |  88 views  |  11 rules  |  source hybrid

  ERROR   contrast: contrast 2.17:1 (needs 4.5:1) for 13px/400 text #b0b0b0ff on #ffffffff, e.g. "Oat milk, lemons, bread, coffee beans." [view:126]

  ERROR   off-window: view "Saved just now" spills outside the 900x640 window (right by 40, bottom by 10) [view:238]
  ERROR   off-window: view "Saved just now" spills outside the 900x640 window (right by 40, bottom by 10) [view:240]

  ERROR   target-size: button "Pin" is 14x14 (minimum 24pt, error below 16pt) [label:Pin]

  ERROR   token-contrast: (light) muted-foreground on background: 1.87:1 (needs 4.5:1)
  ERROR   token-contrast: (dark) muted-foreground on background: 2.19:1 (needs 4.5:1)

  ERROR   unnamed-interactive: button at 36x28 has no accessible name [view:94]

  WARNING target-size: button "Sort" is 20x20 (minimum 24pt, error below 16pt) [label:Sort]

  INFO    sibling-overlap: siblings "All notes Everything you wrot…" and "Saved just now" overlap by 150x28pt [view:238]

total: 1 snapshot(s), 7 error(s), 1 warning(s), 1 info
```

The exit code is `1` when there are errors. `--markdown` and `--json` write the
same findings in machine-readable form. A second fixture,
`packages/nsh-uicheck/fixtures/demo-app`, has one deliberate defect for every
rule (6 errors, 7 warnings, 1 info); its full output is at
[`examples/reports/demo-app.txt`](examples/reports/demo-app.txt).

## Install and first run

You need `nsh` 0.10.0 or newer on `PATH` and Node.js 20 or newer. There are no
npm dependencies to install.

```bash
git clone https://github.com/lsj5031/nsh-devtools.git
cd nsh-devtools
node bin/nsh-devtools.mjs lint packages/nsh-uicheck/fixtures/demo-app \
  --entry App.tsx --size 420x320 --scheme light
```

Expected: exit code `1`, 6 errors, 7 warnings, 1 info. To put `nsh-devtools` on
your `PATH`, run `npm link`. Then lint your own app:

```bash
nsh-devtools lint /path/to/your-app --entry App.tsx --size 1040x720 --scheme both
```

Lint a full flow of screens and window sizes in one run:

```bash
nsh-devtools lint /path/to/your-app --flow flow.json --markdown out/report.md
```

```json
{
  "entry": "tests/VisualFixture.tsx",
  "waitFor": "text:My App",
  "sizes": [[1440, 900], [1040, 720], [760, 520]],
  "schemes": ["dark"],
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

## Screenshots and recordings

`nsh-devtools screenshots` saves real PNGs at several sizes and color schemes by
driving `nsh test --target` and `app.screenshot()`. `nsh-devtools record` takes
one screenshot per frame and encodes the take with ffmpeg to MP4, GIF, or both,
with a `manifest.json` beside them.

```bash
nsh-devtools screenshots /path/to/your-app \
  --script shots.json --out out/shots --target web

nsh-devtools record /path/to/your-app \
  --script record.json --out out/record --target web --fps 8 --format all
```

A screenshot script has `entry`, optional `waitFor`, `sizes`, `schemes`, and
`shots` (each with a `name` and optional `steps`). A record script has `entry`,
`viewport`, `scheme`, `before`, and `steps` (the same step objects plus
`{"hold": ms}`). Files are named `<shot>-<width>x<height>-<scheme>.png`.
Screenshots and recordings need a real target (`--target web` or
`--target windows`); headless runs reject `app.screenshot()`. Run a command with
`--help` for all options.

## Rules

Reliable rules use exact boxes, tree links, or resolved styles and are errors by
default. Heuristic rules use boxes and an inferred or configurable scale and are
warnings or info by default. Tune or disable any of them with `--config` or a
flow `config` block.

| Rule | What it catches | Default |
|---|---|---|
| `target-size` | Interactive controls smaller than 24pt | error below 16pt, warning below 24pt |
| `unnamed-interactive` | Buttons and other interactive views with no label or text | error |
| `contrast` | Text below the contrast target for its size against the nearest opaque background | error below 3:1, warning below 4.5:1 |
| `token-contrast` | Theme text/surface pairs from `theme.json` in light and dark | error below 3:1, warning below 4.5:1 |
| `off-window` | Views that spill outside the window without being clipped | error |
| `clipped` | Views clipped by an ancestor (scroll content counts too) | info |
| `grid-spacing` | Sibling gaps and container insets off the spacing grid | warning |
| `padding-symmetry` | Opposite insets of a visible container that differ | warning |
| `near-misalignment` | Same-height row siblings or same-width stacked siblings whose edges differ by 2 to 8pt | warning |
| `sibling-overlap` | Sibling views that overlap without one containing the other | warning if interactive, else info |
| `type-scale` | Font sizes off the type scale | warning, info when there are too many sizes |

`examples/reports/demo-app.txt` shows every rule firing once. The rule
definitions live in
[`packages/nsh-uicheck/src/rules.ts`](packages/nsh-uicheck/src/rules.ts).

### Source feedback and UX rules

Two source scanners run on the app files before and alongside the snapshot
rules, so they work even without a flow or a running window. They extend the
same config and `--config` overrides under `feedback` and `ux` keys.

| Rule | What it catches |
|---|---|
| `feedback-swallowed-error` | `catch` or `.catch()` that hides a failure without a message, error state or rethrow |
| `feedback-async-busy` | an `await` with no busy state first, or a busy state never cleared |
| `feedback-slow-command` | `send("<slow command>")` with no nearby pending or progress state |
| `feedback-slow-button` | a button that starts a slow action with no disabled or pending handling |
| `feedback-retry-reset` | a Retry button that does not clear the failed state or set busy |
| `ux-image-layer-key` | a main photo layer keyed by mode, index or other UI state instead of the frame |
| `ux-main-focus-ring` | an unconditional `focusVisibleStyle` or unguarded `focusStyle` on the photo surface |
| `ux-primary-hidden` | a primary filter or control inside a collapsed More filters list or toggle |
| `ux-finding-gated` | an analysis finding shown only on conflict or hidden when an AI result exists |

## Self-review before you report

Before you report a UI change or open a review round: run lint, then look at
the real window at wide and narrow sizes and check the states in
[`docs/ui-self-review.md`](docs/ui-self-review.md). The report lists the
screens and states you looked at. A self "looks fine" is not acceptance; an
independent review must check the same screens before the work is done.

## How lint sees your app

With nsh 0.10.0 or newer, lint uses a **hybrid** source by default:

- **`app.layoutTree()`** gives exact geometry and structure: view type, testID,
  frame, hidden, clipped, true parent links, and tree order.
- **A view scan** (selectors `view:<id>`) gives what the tree lacks: resolved
  background and opacity, accessibility role and name, and text style.

The collector matches scan nodes to tree nodes by exact frame, breaking ties by
hidden/clipped, matched parent, and view id. A tree node the scan did not reach
falls back to a unique `id:<testID>` lookup. This keeps style and accessibility
checks for views without a testID and removes the inferred-parent false
positives of a pure view scan, such as hidden wrappers and overlays. Duplicate
testIDs are matched by frame when the scan sees them, and skipped with one
warning when they are truly ambiguous.

On older nsh versions without `layoutTree`, lint falls back to `viewScan`. You
can force a source with `--source hybrid`, `--source layoutTree`, or
`--source viewScan`.

## Known limits and false positives

- **Hybrid matches by exact frame.** Equal-frame wrappers are told apart by tree
  order and parent. A scan node with no tree match is kept and attached to its
  smallest containing node. A hidden or zero-size tree node has no scan data, so
  its styles and accessibility are read only when it has a unique testID.
- **Heuristic rules can be false positives.** `grid-spacing`,
  `padding-symmetry`, `near-misalignment`, `sibling-overlap`, `type-scale`, and
  `clipped` use a configurable scale and, in `viewScan` mode, inferred parents.
  Wrappers, overlays, and custom layouts can trigger warnings. Review heuristic
  findings before acting on them, and disable noisy rules with `config.disable`
  or tune thresholds.
- **Contrast can miss text.** Text without an opaque ancestor background,
  disabled controls, and text whose background is drawn natively are skipped.
  Each report's notes show the skipped counts. `clipped` is info-only because
  scroll content also reports `clipped`.
- **Web recording is real-time in nsh 0.10.0.** `--target web` rejects
  `clock.pause()`, so `record` captures on the wall clock there (`mode: "wall"`
  in `manifest.json`). Use `--target windows`, or another target that supports
  `clock.pause()`, for deterministic frames. `--target web` with a Rust crate
  also needs `clang` for the wasm build.
- **Not implemented:** `--attach`, `--target tui`, and `--target gpui`.
- **Not published to npm.** Run the CLI from a clone, or run `npm link`. The
  JS API also cannot see focus, press handlers, tooltip copy, or custom modal
  semantics.

## Feedback

Use [GitHub Issues](https://github.com/lsj5031/nsh-devtools/issues) for bugs
and false positives. A small repro (the app TSX or a flow script) and the report
output help a lot. Issues are the best place for rule ideas too.

## Development

`npm test` runs 5 end-to-end tests against the real CLI: rule outcomes, flow
mode, hybrid vs layoutTree-only checks, duplicate testIDs and untagged buttons,
and screenshots plus recording on the web target. The render tests need `nsh`
with the web runtime, a browser, and `ffmpeg`. See
[`tools/promo/README.md`](tools/promo/README.md) for the promo build and
[`site/`](site/) for the product page. The repo also keeps the per-package notes
in [`packages/nsh-uicheck/README.md`](packages/nsh-uicheck/README.md) and
[`packages/nsh-render/README.md`](packages/nsh-render/README.md).

## License

MIT. See [LICENSE](LICENSE).
