# nsh-render

Storyboards and interaction recordings for nsh apps, on a real nsh target.

## Requirements

- `nsh` 0.9.0 on PATH (target host/runtime is fetched or built on first use)
- Node 20+ for the CLI
- `ffmpeg` on PATH for mp4/gif encoding (optional for `--format frames`)
- For `--target web`: Chrome, Edge or Chromium. `--target web` on an app with a
  Rust crate compiles the crate to wasm and needs `clang`; pure TSX apps work
  without it.

## Storyboard

Screenshots at several window sizes and light/dark schemes.

```bash
node bin/render.mjs storyboard <app-dir> --script script.json --out <dir> \
  --target windows
```

Script (`examples/openclaw-storyboard.json`):

```json
{
  "entry": "tests/VisualConsoleFixture.tsx",
  "waitFor": "text:OpenClaw Shell",
  "sizes": [[1440, 900], [1040, 720], [760, 520]],
  "schemes": ["dark", "light"],
  "settleMs": 400,
  "shots": [
    { "name": "01-console", "steps": [
        { "pressIfShows": "label:Close settings" },
        { "press": "label:Open Scratchpad" },
        { "waitFor": "text:Send your first message" } ] },
    { "name": "02-settings", "steps": [
        { "pressIfShows": "label:Close settings" },
        { "press": "label:Settings" },
        { "waitFor": "id:settings-content" } ] }
  ]
}
```

Output files: `<shot>-<width>x<height>-<scheme>.png` at device pixels (on this
2× Windows machine, 1040×720 points → 2080×1440 px). The app is opened once;
the runner calls `app.setColorScheme()`, `app.setViewport()` and
`app.screenshot(path)` (all public `nsh/test` API on a real target).

Step types: `press`, `pressIfShows`, `type: {selector, text}`,
`scroll: {selector, distance}`, `waitFor`, `wait: ms`.

## Record

Captures PNG frames while driving the app, then encodes mp4/gif with ffmpeg.

```bash
node bin/render.mjs record <app-dir> --script script.json --out <dir> \
  --target windows --format mp4|gif|frames|all [--fps 10]
```

Script (`examples/openclaw-record.json`):

```json
{
  "entry": "tests/VisualConsoleFixture.tsx",
  "waitFor": "text:OpenClaw Shell",
  "viewport": [1040, 720],
  "scheme": "dark",
  "holdAfterStepMs": 350,
  "steps": [
    { "press": "label:Open Packaging" },
    { "waitFor": "text:Desktop build" },
    { "hold": 700 },
    { "type": { "selector": "label:Message OpenClaw", "text": "Hello from the spike." } },
    { "hold": 900 }
  ]
}
```

Output: `manifest.json` (per-frame timestamp and duration), `frames/` when
requested, `recording.mp4` (H.264, yuv420p, faststart) and `recording.gif`
(palettegen/paletteuse) when requested. Encoding uses the concat demuxer with
per-frame durations from the manifest so playback speed matches wall time.

## Measured in the spike (openclaw-shell copy, Windows)

- `--target windows`: first run built the Rust crate (4m56s) and the Windows
  development host (2m37s); later runs ~3 s to open the window.
- Storyboard: 12 PNGs (3 sizes × 2 schemes × 2 shots) in 25 s.
- Record: 63 frames in 7.9 s (~8 fps capture) → 8.0 s mp4 at 2080×1440/10 fps
  (314 KB) and gif (1.4 MB).
- Light/dark: `app.setColorScheme()` switches system appearance, but an entry
  that pins its own scheme (`setColorScheme("dark")` at start, as
  openclaw-shell's `VisualConsoleFixture` does) ignores it. Dark and light PNGs
  were byte-identical for that fixture. Use an entry that does not pin the
  scheme to get distinct light/dark pictures.
- Headless `app.screenshot()` is rejected: "a screenshot needs a real platform,
  which draws the app: run the test with `--target`".
- `--target web` worked on the pure-TSX demo app (420×320 PNG). On
  openclaw-shell it failed building the Rust crate for wasm32 (cc-rs could not
  find `clang`).

## Not done in the spike

- `--attach` to a long-running `nsh run` session (openclaw-shell's own
  `scripts/visual.sh` already uses that route; this tool reopens the entry per
  run instead).
- `--target tui` / `--target gpui` (not installed on this machine).
- Explicit Chromium/Edge selection via `--browser` (both are installed; nsh
  picked its default).
