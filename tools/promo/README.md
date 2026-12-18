# Promo video build

`docs/media/nsh-devtools-promo.{mp4,webm,gif}` and `-poster.png` are built from
the real tool by `build-promo.py`. Nothing is mocked: the terminal shows the
real CLI output, the screenshots are real PNG files from
`nsh-devtools screenshots`, and the player shows frames from
`nsh-devtools record`.

## What it runs

`demo-app/` is a small Fieldnotes notes app (900x640, light) with a few
deliberate, realistic defects: a 14x14 "Pin" button, a 20x20 "Sort" button, a
36x28 button with no accessible name, a 2.17:1 text label, a toast that spills
40pt past the right edge, a 2pt card offset, and a low-contrast theme token.
`shots.json` and `record.json` are the real render scripts.

`build-promo.py` runs, from the repo root:

1. `nsh-devtools lint tools/promo/demo-app --entry App.tsx --size 900x640 --scheme light --snapshot ... --json ...`
2. `nsh-devtools screenshots tools/promo/demo-app --script tools/promo/shots.json --out out/promo/shots --target web`
3. `nsh-devtools record tools/promo/demo-app --script tools/promo/record.json --out out/promo/record --target web --fps 12 --format all`

Then it composes 1920 x 1080, 30 fps silent frames with Pillow and pipes them to
ffmpeg for H.264 (MP4) and VP9 (WebM). The GIF is made from the MP4. The two
real screenshots are copied to `docs/screenshots/` as
`fieldnotes-900x640-light.png` and `fieldnotes-720x560-light.png`.

For display only, the script strips the repo root from printed paths, removes
the extra `Snapshot:` and `JSON report:` lines that the capture flags add, and
draws the callout boxes from the real node boxes in the snapshot file.

## Run it again

Needs `nsh` 0.10.0 or newer, Node 20+, `ffmpeg`/`ffprobe`, and Python with
Pillow and numpy.

```bash
python tools/promo/build-promo.py
python tools/promo/build-promo.py --stills     # also writes key frames to out/promo/stills/
```

`out/promo/` is ignored by git. Timings are fixed constants at the top of each
scene in `build-promo.py`; if you change the demo app, check the lint report
length and the callout list it prints.
