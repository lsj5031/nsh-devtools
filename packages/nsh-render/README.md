# nsh-render

Internal package behind `nsh-devtools screenshots` and `nsh-devtools record`.
It holds the JSON step runner and the helpers staged into the app for
`nsh test`. See the [root README](../../README.md) for commands, scripts, and
measured output.

- `src/script.ts`: JSON step runner (`press`, `pressIfShows`, `type`, `scroll`,
  `waitFor`, `wait`).
- `src/storyboard.ts`: screenshots at several sizes and schemes with
  `app.setViewport()`, `app.setColorScheme()`, and `app.screenshot()`.
- `src/record.ts`: `app.clock.pause()` / `app.clock.runFor()` plus
  `app.screenshot()` per frame, with a real-time fallback on targets that
  reject `clock.pause()` (web in nsh 0.9.0).
- `bin/render.mjs`: `runRender()` implementation used by
  `bin/nsh-devtools.mjs`; copies frames and encodes MP4/GIF with ffmpeg.
