# Feasibility spike: nsh UI linter and render/record tools

Date: 2026-12-15. Machine: Windows, Rust 1.100.1, Node 26.13.1, ffmpeg 9.1
(gyan.dev full build), Chrome and Edge installed.

Versions on this machine:

- `nsh --version` → `nsh 0.9.0 (24aaed6)`
- `nsh-testing` on crates.io: 0.9.0 is current (0.7.2 also exists). Source for
  this spike was read from the crates.io 0.9.0 crate tarball; the local Cargo
  registry had no `nsh-testing` copy.
- `nsh component list`: web runtime not installed at start, auto-installed by
  `--target web`; `tui`, `gpui`, `android`, `ios` not installed.

All tests on openclaw-shell used a `git archive HEAD` copy under
`%TEMP%\nsh-devtools-spike\openclaw-shell`. The original working trees were
not modified (`openclaw-shell` keeps its uncommitted `.gitignore` change;
CheekyPick-Reborn and SynPhoNeo were not touched).

---

## 1. Layout tree access

### What the public `nsh/test` JS API has (0.9.0, from generated `test.d.ts`)

`open(entry, options)` returns `App` with:

- `layout(selector)` → `{ x, y, width, height, hidden, clipped } | null`
- `viewStyle(selector)` → `{ backgroundColor?, opacity, effectiveOpacity } | null`
- `spanStyle(selector)` → resolved text style (color, fontSize, fontWeight,
  lineHeight, letterSpacing, fontFamily, decorations)
- `accessibility(selector?)` → a11y tree node(s), no node ids in the JS shape
- `screenshot(path?)` → PNG bytes + file, real targets only
- `setViewport`, `setColorScheme`, `press`, `type`, `scroll`, `drag`, `wait`,
  `waitFor`, `waitUntil`, `texts`, `shows`, `count`, `enabled`, `storage`,
  `dialogs`, `menu`, `window(id)`, etc.

There is **no call that returns the full list of views** or a parent link.
`Screen::layout_nodes()` does exist in `nsh-testing` (0.9.0, `src/screen.rs`)
and returns `Vec<LayoutNode>` with `id`, `kind`, `test_id`, `parent`, `bounds`,
`hidden`, `clips`, `corners`, `scroll`, and `text` (attributed text + content
box). It is `pub`, and `Headless::screen()` is `pub`, and `LayoutNode`,
`LayoutScroll`, `LayoutText`, `Screen` are re-exported from the crate root.
So the full tree is reachable from Rust code that depends on `nsh-testing`.

The host/attach protocol (`nsh test --target` / `--attach`) has only per-selector
queries: `TestStep::Layout { selector }`, `ViewStyle { selector }`,
`SpanStyle { selector }`, `Accessibility { selector }`. There is no tree step.
`nsh test --trace` prints mount items, not a layout/style tree.

### Options compared

**(a) TS helper run inside `nsh test` using the public JS API — WORKS.**

The selector `view:<id>` matches a view by its node id ("as `--trace` prints
it"). Scanning ids 1..N and keeping those with a non-null layout enumerates
every view on screen. Measured on openclaw-shell ChatFixture (headless):
55 views in 6 ms for layout/viewStyle/accessibility (oracle test), and 98 views
with Settings open in a full linter run of ~2 s.

Limits: no exact parent, kind or testID; `clipped` is true for scroll content
too; container accessibility names concatenate descendant text; `spanStyle`
needs a text scope (`view:<id> >> text:/\A...\z/`) and works per leaf view.
Parents are inferred from geometry (smallest containing box; equal boxes
ordered by id so no cycles).

Prototype: `packages/nsh-uicheck`. Ran headless on:

- `fixtures/demo-app` (420×320, light): 11 rules fired; 5 errors, 9 warnings,
  1 info; exit code 1 (`examples/output/demo-app-report.txt`).
- openclaw-shell copy, `tests/ChatFixture.tsx`, 1040×720, dark + light, after
  pressing `label:Settings`: 98 views, both schemes 0 errors, 32 warnings,
  10 infos, exit 0 (`examples/output/openclaw-uicheck.md/.json`). Findings:
  20 grid-spacing warnings, 4 padding-symmetry, 2 near-misalignment, 5
  target-size (4 switches 40×20, Attach images 20×20), 1 type-scale (17 pt
  "Settings"), 9 sibling-overlap infos, 1 clipped info. A contrast error on the
  disabled Send button was removed by exempting disabled controls, as WCAG
  does.

**(b) Rust harness crate depending on `nsh-testing` — REACHABLE IN SOURCE, NOT BUILT.**

`nsh_testing::tsx(entry, ui_sets)` and `compile_tsx` exist behind feature
`bundle` (`js` + `nsh-bundler` + `nsh-js`/rquickjs). `nsh` itself generates
exactly this kind of glue for each app with a Rust crate, e.g. in the copy:
`.nsh/rust/test/main.rs`:

```rust
fn main() -> std::process::ExitCode {
    nsh_testing::runner(vec![nsh_base::registry(), set_app_nsh_app_openclaw_shell()], None)
}
```

A harness that dumps `app.screen().layout_nodes()` needs the same per-app
generated crate: path dependency on the app crate (for its `#[native_module]`
registry), `nsh-base::registry()`, `nsh-testing` with `bundle`, and a JSON
printer (LayoutNode has no serde derive). Build cost is the blocker: nsh's own
headless runner build for openclaw-shell took 5m51s after the app crate built
(4m56s); `bundle` adds the bundler and rquickjs. It would also need updating
when feature flags or crate layout change. I did not compile or run a Rust
harness in this spike.

**(c) Upstream nsh change — only if exact tree data is wanted from JS.**

Missing API: a full-tree snapshot on `App`, e.g. `app.layoutTree()` (or a
`TestStep::Tree` query in the attach protocol) returning for every view on
screen: `id`, `parent`, `kind`, `testID`, `role`, `label`, `bounds`, `hidden`,
`clipped` (distinguishing clipping ancestors and excluding scroll viewports
when the view is inside a scroll view), `clips`, `scroll` metadata, `text`
spans with resolved styles, and `backgroundColor`/`opacity`. Draft issue:

> **Title:** Expose the full layout/style tree to `nsh/test` (`app.layoutTree()`)
>
> **Context:** UI linters (spacing grid, padding symmetry, alignment, target
> size, overlap/clip) need every view's box, parent and kind in one call.
> `app.layout(selector)` only resolves one selector at a time and does not
> return parent/kind/testID; `Screen::layout_nodes()` already computes the full
> tree internally for headless and attach runs.
>
> **Proposal:** Add `app.layoutTree(): LayoutNode[]` to `nsh/test` returning
> the data `Screen::layout_nodes()` already has (id, parent, kind, testID,
> bounds, hidden, clips, scroll, text), extended with the view's role/label,
> resolved background color/opacity, and whether clipping comes from a scroll
> viewport. Expose it as a `TestStep::Tree` in the host/attach protocol so it
> works with `--target` too.
>
> **Why not a test-file workaround:** selectors can name a view by `view:<id>`,
> so scanning ids works today, but parent/kind/testID are lost, scroll clipping
> cannot be told from overflow clipping, and each snapshot costs O(views)
> protocol calls.

### Decision

Use **(a)** now: it needs no new build step and runs in ~1 s headless on a
plain TSX app (longer for apps with Rust crates on first build). Keep the
snapshot model independent of collection so a Rust harness or a future
`app.layoutTree()` can replace `collect.ts` without changing rules. Push the
upstream request for `app.layoutTree()` only if exact parent/kind or scroll
clip info becomes a gate.

---

## 2. Screenshots and recording

Tools: ffmpeg 9.1 present; Chrome and Edge installed.

| Target | Result |
|---|---|
| headless | `app.screenshot()` throws: "a screenshot needs a real platform, which draws the app: run the test with `--target`" |
| `--target windows` | Works. Storyboards and frame capture both work on the openclaw-shell copy. |
| `--target web` | Works for the pure-TSX demo app (420×320 PNG, auto-installed web runtime). openclaw-shell fails: wasm build of its Rust crate stops in cc-rs with `failed to find tool "clang"`. |
| `--target tui`, `gpui` | Not tested (components not installed). |

Windows target notes:

- First `--target windows` run on the openclaw-shell copy built the Rust crate
  (4m56s) and the Windows development host (2m37s). Later runs opened the
  window in about 3 s.
- Screenshots are device pixels: 1040×720 points → 2080×1440 px on this 2×
  display.
- Storyboard: 12 PNGs (3 sizes × 2 schemes × 2 shots) in 25 s.
- Light/dark: `app.setColorScheme` works, but `tests/VisualConsoleFixture.tsx`
  calls `setColorScheme("dark")` at startup, so dark and light files were
  byte-identical (md5 checked). Use an entry that follows the system appearance
  to get real light shots.
- Record: 63 frames captured in 7.9 s (about 8 fps) while pressing, typing and
  waiting; 6 unique frames because `app.screenshot()` reflects committed UI
  state. Encoded to 8.0 s H.264 mp4 at 2080×1440, 10 fps (314 KB) and a 1.4 MB
  gif. Sample artifacts in `examples/output/openclaw-record/`.

Not tested: `--attach` (openclaw-shell's `scripts/visual.sh` already drives a
running `nsh run` window with `nsh test --attach` and `app.screenshot`;
`nsh-render` reopens the entry per run instead), GPUI/TUI targets, manual
browser selection with `--browser`.

Decision: keep `packages/nsh-render` as a wrapper over
`nsh test --target windows|web` + `app.screenshot()`. The frame loop is honest
screen capture (about 8 fps, state changes only), not 60 fps video; if smooth
motion video is needed later, use `--attach` for long sessions or ask upstream
for a frame-stream API.

---

## 3. Rules from boxes vs. color/token data

`joplin-lite`: I did not find `shell/uicheck.sh` or a 58-rule Go linter in
`D:\Code\work\joplin-lite` or in `/d/Code/mirrors/joplin-lite.git`
`origin/main`; `shell/ui_review.go` there is a 56-line UI-review modal, not a
linter. So the comparison below is against the categories listed in the task,
not the actual uicheck rules.

Box/element data reachable through the public API (headless tested):

- spacing grid, padding symmetry, near-misalignment, sibling overlap: need
  parent/child boxes. Inferred parents make these heuristics; they produced
  most of the 32 warnings on openclaw-shell (wrappers with 1–5 pt insets,
  2–6 pt flex gaps, etc.). They need tuning or exact tree data before gating.
- target size, unnamed interactive, clipped: a11y role/label/name + layout
  flag. Target size and unnamed interactive are reliable; `clipped` is
  info-only because scroll content reports clipped too.
- off-window spill: box vs viewport is reliable for unclipped views.
- type scale: leaf `spanStyle.fontSize` works (found 17 pt "Settings" on
  openclaw-shell).

Color/contrast data reachable:

- `viewStyle.backgroundColor` / `opacity` and `spanStyle.color` are resolved
  hex (`#rrggbbaa`). Contrast works when an opaque ancestor background exists;
  7 text views on the openclaw-shell screen were skipped (no opaque background
  in the ancestor chain). Platform-drawn native backgrounds (for example
  native switches) are not in `ViewStyle`; a screenshot sampler or upstream
  background reporting would be needed for full coverage.
- App theme tokens are reachable from files: `<app>/theme.json` `cssVars`
  (oklch values and `var(--x)` references), and apps may ship resolved
  `light.tokens.json` / `dark.tokens.json` (DTCG format). The linter's
  `token-contrast` rule reads `theme.json` and checks 17 common text/surface
  pairs in light and dark; openclaw-shell's theme passed all 17 pairs.

Not reachable through the current API (need more than box/color data):

- focus: no focused-view query.
- dialogs: `app.dialogs()` covers system alert/action dialogs only; custom
  modals are ordinary views (visible in the tree, but modal semantics, focus
  trap and escape behaviour are not exposed).
- copy: `app.texts()` lists on-screen text only; placeholder/tooltip copy is
  not readable until shown, and there is no static copy source.
- press handlers / interactivity: only the a11y role hints at it.

---

## Recommendation

1. **UI linter (recommended: TS helper in `nsh test`).** Keep the rules in a
   pure module and the collector swappable. Ship it as a single CLI that stages
   the helper into `<app>/.nsh-uicheck/` (already working). Split rules into
   "reliable" (target size, unnamed interactive, off-window, contrast,
   token-contrast, type scale) and "heuristic" (grid spacing, padding symmetry,
   alignment, overlap, clipped) with separate severity presets so CI gates on
   errors only. Add multi-step flows (script of press/type/scroll/wait/assert)
   so one run lints several screens; today only `--press` is supported.
2. **Render/record (recommended: wrapper over `--target windows`).**
   Storyboards and frame capture already work with the public API. Next: merge
   both CLIs into one `nsh-devtools` command, support `--attach` to reuse a
   running session, and keep ffmpeg encoding manifest-driven. Ask upstream for
   a screenshot frame stream only if >8 fps is required.

## Suggested next build step

Take `packages/nsh-uicheck` from spike to usable on openclaw-shell: add a JSON
flow script (like `nsh-render` has) for screens beyond Settings, run it on a
clean copy in CI, tune heuristic rule defaults against one real screen, and
publish/install the package so app repos keep only a small flow script (no
staged source copy). In parallel, open the upstream issue for
`app.layoutTree()` with the draft above.

## Open questions for Leo

- Where is the `shell/uicheck.sh` version of joplin-lite? This machine's
  checkout/mirror does not have it, so the rule comparison was category-level.
- Which screens/flows and window sizes should the linter cover first for
  openclaw-shell (and the other two apps)?
- Which heuristic rules should be warnings vs errors (or off by default)?
- Is ~8 fps acceptable for recordings, or should we pursue `--attach`/upstream
  frame streaming for 30–60 fps?
- Should the tools ship as a Node CLI (current spike) or as a single binary
  (for example Rust + TS helper) and under which package/repo name?
