# nsh-devtools (feasibility spike)

Developer tools for nsh apps (nsh 0.9.0, Windows host). This repo is a small
spike with two candidate packages:

- **`packages/nsh-uicheck`**: a UI linter that runs inside `nsh test` against
  any nsh app. It collects every view on screen through the public `nsh/test`
  API, checks layout/spacing/type/contrast/target-size/a11y/style rules, prints
  a text or Markdown report, writes JSON, and exits non-zero on errors.
- **`packages/nsh-render`**: storyboards (screenshots at several window sizes
  and light/dark schemes) and interaction recordings (PNG frames → mp4/gif via
  ffmpeg) on a real nsh target (`--target windows` or `--target web`).

Full findings, limits and recommendations: **[docs/spike.md](docs/spike.md)**.

## Quick start

Requirements: `nsh` 0.9.0 on PATH, Node 20+ (for the small CLI wrappers).
Recording also needs `ffmpeg` on PATH.

```bash
# UI linter on the bundled fixture app (headless, no Rust crate, ~1 s)
node packages/nsh-uicheck/bin/uicheck.mjs packages/nsh-uicheck/fixtures/demo-app \
  --entry App.tsx --size 420x320 --scheme light
# exit code 1: 5 errors, 9 warnings, 1 info

# Storyboard on the bundled fixture app (web target)
node packages/nsh-render/bin/render.mjs storyboard packages/nsh-uicheck/fixtures/demo-app \
  --script /tmp/demo-story.json --out /tmp/demo-shots --target web

# Against a copy of openclaw-shell (never run against a dirty working tree)
node packages/nsh-uicheck/bin/uicheck.mjs /path/to/openclaw-shell-copy \
  --entry tests/ChatFixture.tsx --wait-for "text:OpenClaw Shell" \
  --press "label:Settings" --size 1040x720 --scheme both
node packages/nsh-render/bin/render.mjs storyboard /path/to/openclaw-shell-copy \
  --script packages/nsh-render/examples/openclaw-storyboard.json \
  --out /tmp/openclaw-shots --target windows
node packages/nsh-render/bin/render.mjs record /path/to/openclaw-shell-copy \
  --script packages/nsh-render/examples/openclaw-record.json \
  --out /tmp/openclaw-record --target windows --format all
```

The CLIs stage a hidden folder inside the app directory for the duration of a
run (`<app>/.nsh-uicheck/` or `<app>/.nsh-render/`) and remove it afterwards
unless `--keep` is given. `nsh test` never auto-discovers hidden folders.

## Layout

```
packages/nsh-uicheck/   TS linter helper + CLI + demo fixture app + README
packages/nsh-render/    TS storyboard/record helpers + CLI + example scripts + README
examples/output/        Reports, screenshots and recordings produced by this spike
docs/spike.md           Findings, measurements, limits, recommended design, next steps
```

## Status

| Item | Result |
|---|---|
| Linter via public JS API (headless) | Works on demo fixture and openclaw-shell copy |
| Linter via public JS API (`--target windows/web`) | Not tested |
| Exact tree (`LayoutNode.parent/kind/text/testID`) from JS | Not exposed; Rust harness exists in nsh-testing source but was not built |
| Screenshot on `--target windows` | Works: 12 storyboard PNGs in 25 s after first host build |
| Screenshot on `--target web` | Works for pure TSX apps; fails for openclaw-shell (Rust→wasm needs clang, missing) |
| Screenshot headless | Rejected by nsh: "a screenshot needs a real platform" |
| Recording to mp4/gif | Works: 63 frames in 7.9 s → 8 s mp4 (H.264) + gif |
