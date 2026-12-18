#!/usr/bin/env python3
"""Build the nsh-devtools promo video from the real CLI and a small demo app.

What it does, in order:

1. Runs the real CLI against `tools/promo/demo-app` (a small Fieldnotes notes
   app with a few deliberate, realistic defects):
     - `nsh-devtools lint ... --snapshot` for the report text and the node boxes
     - `nsh-devtools screenshots ... --target web` for the two real PNGs
     - `nsh-devtools record ... --target web` for the real frames, MP4 and GIF
2. Composes 1920 x 1080, 30 fps silent frames around that real output: a
   terminal that types the real command and prints the real report, the real
   screenshots annotated with boxes from the snapshot, and the real recording
   played in a player frame.
3. Encodes `docs/media/nsh-devtools-promo.mp4` (H.264), `.webm` (VP9),
   `-poster.png` and `.gif`, and copies the captured PNGs to `docs/screenshots/`.

Usage (from the repo root, with nsh 0.10.0, node, ffmpeg and Python with
Pillow + numpy installed):

    python tools/promo/build-promo.py
    python tools/promo/build-promo.py --stills   # also write key frames as PNGs

Nothing here is part of the product CLI: it is a one-off launch tool.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent.parent
OUT_MEDIA = ROOT / "docs" / "media"
OUT_SHOTS = ROOT / "docs" / "screenshots"
DEMO = "tools/promo/demo-app"
VIEW = "900x640"

W, H, FPS = 1920, 1080, 30

INK = (230, 238, 250)
MUTED = (147, 164, 191)
FAINT = (100, 116, 142)
DEEP = (9, 15, 27)
PANEL = (13, 22, 38)
PANEL_2 = (17, 27, 46)
BORDER = (36, 52, 80)
MINT = (94, 234, 212)
GREEN = (52, 211, 153)
AMBER = (251, 191, 36)
RED = (248, 113, 113)
BLUE = (96, 165, 250)
WHITE = (255, 255, 255)

FONT_DIRS = (Path("C:/Windows/Fonts"), Path("/usr/share/fonts/truetype/dejavu"), Path("/Library/Fonts"))
FONT_FILES = {
    "bold": ["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"],
    "semibold": ["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"],
    "regular": ["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf"],
    "mono": ["consola.ttf", "DejaVuSansMono.ttf"],
    "monob": ["consolab.ttf", "DejaVuSansMono-Bold.ttf", "consola.ttf"],
}
_font_cache: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def font(style: str, size: int) -> ImageFont.FreeTypeFont:
    key = (style, size)
    if key not in _font_cache:
        found = None
        for base in FONT_DIRS:
            for name in FONT_FILES[style]:
                path = base / name
                if path.exists():
                    found = ImageFont.truetype(str(path), size)
                    break
            if found:
                break
        if found is None:
            found = ImageFont.load_default()
        _font_cache[key] = found
    return _font_cache[key]


# --------------------------------------------------------------------------- capture


def run_cli(args: list[str]) -> subprocess.CompletedProcess[str]:
    cmd = ["node", "bin/nsh-devtools.mjs", *args]
    result = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return result


def clean_lines(text: str) -> list[str]:
    """Keep the real output lines, show repo-relative paths on Windows."""
    root = str(ROOT)
    variants = {root, root.replace("\\", "/")}
    out: list[str] = []
    for line in text.replace("\r\n", "\n").split("\n"):
        line = line.rstrip()
        for v in sorted(variants, key=len, reverse=True):
            if v and v in line:
                line = line.replace(v, "")
        line = line.replace("\\", "/")
        line = line.replace("/out/", "out/")
        out.append(line)
    while out and not out[-1].strip():
        out.pop()
    return out


def capture(work: Path, log) -> dict:
    data: dict = {}
    snap_path = work / "lint-snapshot.json"
    json_path = work / "lint-report.json"
    log("[promo] running lint")
    lint = run_cli([
        "lint", DEMO, "--entry", "App.tsx", "--size", VIEW, "--scheme", "light",
        "--snapshot", str(snap_path), "--json", str(json_path),
    ])
    data["lint_exit"] = lint.returncode
    lines = clean_lines(lint.stdout)
    lines = [ln for ln in lines if not ln.startswith("Snapshot:") and not ln.startswith("JSON report:")]
    data["lint_lines"] = lines
    data["snapshot"] = json.loads(snap_path.read_text(encoding="utf-8"))[0]
    data["report"] = json.loads(json_path.read_text(encoding="utf-8"))["reports"][0]
    if lint.returncode not in (0, 1) or not lines:
        raise SystemExit("[promo] lint failed:\n" + lint.stdout + lint.stderr)

    shots_dir = ROOT / "out" / "promo" / "shots"
    shutil.rmtree(shots_dir, ignore_errors=True)
    log("[promo] running screenshots on the web target")
    shots = run_cli([
        "screenshots", DEMO, "--script", "tools/promo/shots.json",
        "--out", "out/promo/shots", "--target", "web",
    ])
    if shots.returncode != 0:
        raise SystemExit("[promo] screenshots failed:\n" + shots.stdout + shots.stderr)
    data["shots_lines"] = clean_lines(shots.stdout)
    data["shot_files"] = sorted(shots_dir.glob("*.png"))
    if not data["shot_files"]:
        raise SystemExit("[promo] screenshots wrote no PNG files")

    rec_dir = ROOT / "out" / "promo" / "record"
    shutil.rmtree(rec_dir, ignore_errors=True)
    log("[promo] running record on the web target")
    rec = run_cli([
        "record", DEMO, "--script", "tools/promo/record.json",
        "--out", "out/promo/record", "--target", "web", "--fps", "12", "--format", "all",
    ])
    if rec.returncode != 0:
        raise SystemExit("[promo] record failed:\n" + rec.stdout + rec.stderr)
    data["record_lines"] = clean_lines(rec.stdout)
    data["record_dir"] = rec_dir
    data["manifest"] = json.loads((rec_dir / "manifest.json").read_text(encoding="utf-8"))
    frames = sorted((rec_dir / "frames").glob("*.png"))
    data["record_frames"] = frames
    if not frames:
        raise SystemExit("[promo] record wrote no frames")
    return data


# --------------------------------------------------------------------------- drawing


def gradient_bg(glow_x: float = 0.78, glow_y: float = 0.18, strength: float = 0.22, key: str = "base") -> Image.Image:
    """Deep navy gradient with a soft mint glow."""
    yy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    top = np.array((18, 30, 52), dtype=np.float32)
    bottom = np.array(DEEP, dtype=np.float32)
    base = top[None, None, :] * (1.0 - yy[:, :, None]) + bottom[None, None, :] * yy[:, :, None]
    xx = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]
    gy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    mint = np.array(MINT, dtype=np.float32)
    g1 = np.exp(-(((xx - glow_x) / 0.38) ** 2 + ((gy - glow_y) / 0.48) ** 2))
    g2 = np.exp(-(((xx - 0.05) / 0.32) ** 2 + ((gy - 0.98) / 0.40) ** 2))
    out = base + g1[:, :, None] * mint[None, None, :] * strength + g2[:, :, None] * np.array(BLUE, dtype=np.float32) * (strength * 0.35)
    out = np.clip(out, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGB")


BG_CACHE: dict[str, Image.Image] = {}


def bg(key: str, **kw) -> Image.Image:
    if key not in BG_CACHE:
        BG_CACHE[key] = gradient_bg(key=key, **kw)
    return BG_CACHE[key]


def spaced_text(draw: ImageDraw.ImageDraw, xy: tuple[float, float], text: str, fnt, fill, spacing: float = 2.8) -> float:
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=fnt, fill=fill)
        x += draw.textlength(ch, font=fnt) + spacing
    return x - xy[0]


def spaced_width(draw: ImageDraw.ImageDraw, text: str, fnt, spacing: float = 2.8) -> float:
    return sum(draw.textlength(c, font=fnt) + spacing for c in text) - spacing


def draw_mark(draw: ImageDraw.ImageDraw, x: float, y: float, size: float) -> None:
    """The nsh-devtools mark: a mint tile with three finding rows."""
    r = int(size * 0.24)
    draw.rounded_rectangle([x, y, x + size, y + size], radius=r, fill=MINT)
    # subtle inner highlight stripe
    inner = size * 0.16
    row_h = size * 0.105
    gap = size * 0.115
    start_y = y + size * 0.255
    colors = [(RED, 0.52), (AMBER, 0.68), (DEEP, 0.84)]
    for i, (col, width_frac) in enumerate(colors):
        ry = start_y + i * (row_h + gap)
        cx = x + inner
        draw.ellipse([cx, ry, cx + row_h, ry + row_h], fill=(11, 24, 38))
        bx = cx + row_h + size * 0.07
        draw.rounded_rectangle(
            [bx, ry + row_h * 0.12, bx + size * (width_frac - 0.32), ry + row_h * 0.88],
            radius=max(1, int(row_h * 0.35)),
            fill=(11, 24, 38),
        )


def draw_header(img: Image.Image, section: str) -> None:
    draw = ImageDraw.Draw(img)
    draw_mark(draw, 96, 46, 40)
    draw.text((150, 49), "nsh-devtools", font=font("bold", 27), fill=INK)
    label = section.upper()
    f = font("bold", 18)
    tw = spaced_width(draw, label, f, 3.6)
    spaced_text(draw, (W - 96 - tw, 53), label, f, MINT, 3.6)


def panel(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], fill=PANEL, outline=BORDER, radius: int = 16, width: int = 1) -> None:
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def terminal(img: Image.Image, box: tuple[int, int, int, int], title: str) -> tuple[ImageDraw.ImageDraw, int, int, int]:
    draw = ImageDraw.Draw(img)
    panel(draw, box)
    x0, y0, x1, _ = box
    draw.rounded_rectangle([x0 + 1, y0 + 1, x1 - 1, y0 + 46], radius=15, fill=PANEL_2)
    draw.rectangle([x0 + 1, y0 + 30, x1 - 1, y0 + 46], fill=PANEL_2)
    for i, col in enumerate([(248, 113, 113), (251, 191, 36), (52, 211, 153)]):
        cx = x0 + 26 + i * 22
        draw.ellipse([cx, y0 + 18, cx + 11, y0 + 29], fill=col)
    draw.text((x0 + 104, y0 + 13), title, font=font("semibold", 17), fill=MUTED)
    draw.line([x0 + 1, y0 + 46, x1 - 1, y0 + 46], fill=BORDER, width=1)
    return draw, x0 + 28, y0 + 68, x1 - x0 - 56


def wrap_px(draw: ImageDraw.ImageDraw, text: str, fnt, max_width: float) -> list[str]:
    if not text:
        return [""]
    words = text.split(" ")
    lines: list[str] = []
    cur = ""
    for word in words:
        cand = word if not cur else cur + " " + word
        if draw.textlength(cand, font=fnt) <= max_width or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


SEVERITY_COLORS = {"ERROR": RED, "WARNING": AMBER, "INFO": BLUE}


def draw_output_line(draw: ImageDraw.ImageDraw, x: float, y: float, line: str, fnt, fnt_bold, max_width: float, line_h: int) -> int:
    """Draw one wrapped terminal output line. Returns the new y."""
    wrapped = wrap_px(draw, line, fnt, max_width)
    for i, part in enumerate(wrapped):
        yy = y + i * line_h
        stripped = part.lstrip()
        # Header / total lines
        if i == 0 and (part.startswith("nsh-devtools ") or "error(s)," in part or part.startswith("total:")):
            draw.text((x, yy), part, font=fnt_bold, fill=INK)
            continue
        if i == 0 and stripped.startswith("ERROR"):
            indent = len(part) - len(stripped)
            draw.rectangle([x - 14, yy + 4, x - 11, yy + line_h - 6], fill=RED)
            draw.text((x, yy), part[:indent], font=fnt, fill=RED)
            rest = stripped
            sev = "ERROR"
            draw.text((x + draw.textlength(part[:indent], font=fnt), yy), sev, font=fnt_bold, fill=RED)
            rest = rest[len(sev):]
            draw.text((x + draw.textlength(part[:indent] + sev, font=fnt), yy), rest, font=fnt, fill=(201, 214, 232))
            continue
        if i == 0 and stripped.startswith("WARNING"):
            indent = len(part) - len(stripped)
            draw.rectangle([x - 14, yy + 4, x - 11, yy + line_h - 6], fill=AMBER)
            draw.text((x, yy), part[:indent], font=fnt, fill=AMBER)
            sev = "WARNING"
            draw.text((x + draw.textlength(part[:indent], font=fnt), yy), sev, font=fnt_bold, fill=AMBER)
            rest = stripped[len(sev):]
            draw.text((x + draw.textlength(part[:indent] + sev, font=fnt), yy), rest, font=fnt, fill=(201, 214, 232))
            continue
        if i == 0 and stripped.startswith("INFO"):
            indent = len(part) - len(stripped)
            draw.rectangle([x - 14, yy + 4, x - 11, yy + line_h - 6], fill=BLUE)
            draw.text((x, yy), part[:indent], font=fnt, fill=BLUE)
            sev = "INFO"
            draw.text((x + draw.textlength(part[:indent], font=fnt), yy), sev, font=fnt_bold, fill=BLUE)
            rest = stripped[len(sev):]
            draw.text((x + draw.textlength(part[:indent] + sev, font=fnt), yy), rest, font=fnt, fill=(201, 214, 232))
            continue
        # Continuation line or plain output line
        if i == 0 and part.startswith("$ "):
            draw.text((x, yy), "$ ", font=fnt_bold, fill=MINT)
            draw.text((x + draw.textlength("$ ", font=fnt_bold), yy), part[2:], font=fnt, fill=INK)
            continue
        fill = (201, 214, 232) if stripped else MUTED
        if stripped.startswith("record:") or stripped.startswith("screenshots:"):
            draw.text((x, yy), part, font=fnt_bold, fill=INK)
        else:
            draw.text((x, yy), part, font=fnt, fill=fill)
    return y + len(wrapped) * line_h


def draw_terminal_stream(img: Image.Image, box, title: str, cmd_full: str, typed: int, entered: bool,
                         out_lines: list[str], reveal: float, line_h: int = 31, gap: int = 10, tsize: int = 20) -> None:
    """Draw a terminal with typed command and progressively revealed output lines.

    typed: number of command characters visible (after the prompt).
    entered: the command has been submitted.
    reveal: float number of output lines revealed (fractional lines show partially).
    """
    draw, x, y, width = terminal(img, box, title)
    fnt = font("mono", tsize)
    fnt_bold = font("monob", tsize)
    # Command
    prompt = "$ "
    visible = cmd_full[:max(0, min(typed, len(cmd_full)))]
    lines = wrap_px(draw, prompt + visible, fnt, width)
    # draw prompt + typed text with wrapping (simple approach: wrap full string)
    cy = y
    for ln in lines:
        if ln.startswith("$ "):
            draw.text((x, cy), "$ ", font=fnt_bold, fill=MINT)
            draw.text((x + draw.textlength("$ ", font=fnt_bold), cy), ln[2:], font=fnt, fill=INK)
        else:
            draw.text((x + draw.textlength("$ ", font=fnt_bold), cy), ln, font=fnt, fill=INK)
        cy += line_h
    cursor_visible = (not entered) or (int(reveal * 2) % 2 == 0 and reveal <= 0)
    if not entered:
        # cursor after the typed text on the last command line
        last = lines[-1]
        prefix = "$ " if last.startswith("$ ") else ""
        cx = x + draw.textlength(prefix, font=fnt_bold) + draw.textlength(last[len(prefix):], font=fnt)
        if len(lines) == 1:
            cx = x + draw.textlength("$ ", font=fnt_bold) + draw.textlength(visible, font=fnt)
        draw.rectangle([cx + 2, cy - line_h + 5, cx + 12, cy - 4], fill=MINT)
    if not entered:
        return
    cy += gap
    for idx, line in enumerate(out_lines):
        if idx >= reveal:
            break
        if not line.strip():
            continue
        cy = draw_output_line(draw, x, cy, line, fnt, fnt_bold, width, line_h)
        cy += gap
        if cy > box[3] - 22:
            break


# --------------------------------------------------------------------------- scenes

DUR_INTRO = 2.9
DUR_LINT = 7.6
DUR_SHOTS = 6.5
DUR_RECORD = 6.5
DUR_OUTRO = 4.3
FADE = 0.45

SCENES = [
    ("intro", DUR_INTRO),
    ("lint", DUR_LINT),
    ("shots", DUR_SHOTS),
    ("record", DUR_RECORD),
    ("outro", DUR_OUTRO),
]
TOTAL = sum(d for _, d in SCENES)


def ease_out(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def intro_scene(t: float, ctx: dict) -> Image.Image:
    img = bg("intro", glow_x=0.5, glow_y=0.30, strength=0.30).copy()
    draw = ImageDraw.Draw(img)
    # Soft glow behind the mark
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([W / 2 - 300, 150, W / 2 + 300, 690], fill=(94, 234, 212, 46))
    glow = glow.filter(ImageFilter.GaussianBlur(90))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    draw = ImageDraw.Draw(img)

    size = 152
    draw_mark(draw, (W - size) / 2, 196, size)
    title = "nsh-devtools"
    tf = font("bold", 108)
    tw = draw.textlength(title, font=tf)
    draw.text(((W - tw) / 2, 408), title, font=tf, fill=INK)
    sub = "Catch real UI problems in your nsh app."
    sf = font("semibold", 44)
    sw = draw.textlength(sub, font=sf)
    draw.text(((W - sw) / 2, 566), sub, font=sf, fill=(205, 219, 238))
    spaced = "LINT   ·   SCREENSHOTS   ·   RECORD"
    sf2 = font("bold", 24)
    sw2 = spaced_width(draw, spaced, sf2, 4.0)
    spaced_text(draw, ((W - sw2) / 2, 668), spaced, sf2, MINT, 4.0)
    small = "For nsh apps  ·  MIT license"
    sf3 = font("regular", 24)
    sw3 = draw.textlength(small, font=sf3)
    draw.text(((W - sw3) / 2, 760), small, font=sf3, fill=MUTED)
    return img


# --- lint scene geometry and timing
LINT_TERM = (96, 148, 1256, 950)
CMD_LINT = "nsh-devtools lint tools/promo/demo-app --entry App.tsx --size 900x640 --scheme light"
LINT_TYPE_START = 0.18
LINT_TYPE_END = 1.62
LINT_ENTER = 1.82
LINT_OUT_START = 1.98
LINT_LINE_DELAY = 0.15

CARD_X, CARD_Y, CARD_W = 1322, 182, 500
CARD_H = int(CARD_W * 640 / 900)


def lint_timings(lines: list[str]) -> list[float]:
    times: list[float] = []
    t = LINT_OUT_START
    for line in lines:
        times.append(t)
        if line.strip():
            t += LINT_LINE_DELAY
    return times


def callout_specs(ctx: dict, lines: list[str]) -> list[dict]:
    """Build the four screenshot callouts from the real report and snapshot."""
    snap = ctx["snapshot"]
    nodes = snap["nodes"]
    by_selector = {n.get("selector"): n for n in nodes if n.get("selector")}
    times = lint_timings(lines)
    findings = ctx["report"]["findings"]

    def line_time(pred) -> float:
        for i, line in enumerate(lines):
            if pred(line):
                return times[i]
        return LINT_OUT_START

    def node_for_label(label: str):
        for n in nodes:
            ax = n.get("ax") or {}
            if ax.get("label") == label:
                return n
        return None

    specs = []
    contrast_t = line_time(lambda l: "ERROR" in l and "contrast:" in l)
    off_t = line_time(lambda l: "off-window:" in l)
    pin_t = line_time(lambda l: "target-size:" in l and '"Pin"' in l)
    unnamed_t = line_time(lambda l: "unnamed-interactive:" in l)
    contrast_f = next((f for f in findings if f["rule"] == "contrast" and f["severity"] == "error"), None)
    off_f = next((f for f in findings if f["rule"] == "off-window"), None)
    pin_f = next((f for f in findings if f["rule"] == "target-size" and "Pin" in (f.get("selector") or "") + (f.get("message") or "")), None)
    unnamed_f = next((f for f in findings if f["rule"] == "unnamed-interactive"), None)

    if contrast_f:
        n = by_selector.get(contrast_f.get("selector"))
        if n:
            specs.append({
                "t": contrast_t, "box": n["box"], "color": AMBER, "tag": "contrast",
                "text": f"Contrast {contrast_f['detail']['ratio']}:1 — needs {contrast_f['detail']['required']}:1",
            })
    if off_f:
        n = by_selector.get(off_f.get("selector"))
        if n:
            specs.append({
                "t": off_t, "box": n["box"], "color": RED, "tag": "off-window",
                "text": "Toast spills 40pt past the right edge (and 10pt down)",
                "edge": True,
            })
    if pin_f:
        n = node_for_label("Pin")
        if n:
            specs.append({
                "t": pin_t, "box": n["box"], "color": RED, "tag": "target-size",
                "text": '"Pin" button is 14x14 — minimum is 24pt',
            })
    if unnamed_f:
        n = by_selector.get(unnamed_f.get("selector"))
        if n:
            specs.append({
                "t": unnamed_t, "box": n["box"], "color": RED, "tag": "unnamed",
                "text": "36x28 button has no accessible name",
            })
    return specs


def lint_scene(t: float, ctx: dict) -> Image.Image:
    img = bg("main", glow_x=0.86, glow_y=0.10, strength=0.20).copy()
    draw = ImageDraw.Draw(img)
    draw_header(img, "lint")
    lines = ctx["lint_lines"]
    typed = int(max(0.0, min(1.0, (t - LINT_TYPE_START) / (LINT_TYPE_END - LINT_TYPE_START))) * len(CMD_LINT))
    entered = t >= LINT_ENTER
    if entered:
        reveal = max(0.0, (t - LINT_OUT_START) / LINT_LINE_DELAY)
    else:
        reveal = 0
    draw_terminal_stream(img, LINT_TERM, "nsh-devtools lint", CMD_LINT, typed, entered, lines, reveal)
    draw = ImageDraw.Draw(img)

    # Right column: real screenshot card + callouts
    x0, y0, x1, y1 = LINT_TERM
    right_x = CARD_X
    small = font("bold", 16)
    spaced_text(draw, (right_x, CARD_Y - 30), "REAL APP  ·  tools/promo/demo-app", small, MUTED, 2.0)

    shot = ctx["shot_image"].resize((CARD_W, CARD_H), Image.LANCZOS)
    mask = Image.new("L", (CARD_W, CARD_H), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, CARD_W - 1, CARD_H - 1], radius=12, fill=255)
    # Border frame
    draw.rounded_rectangle([right_x - 1, CARD_Y - 1, right_x + CARD_W + 1, CARD_Y + CARD_H + 1], radius=13, fill=BORDER)
    img.paste(shot, (right_x, CARD_Y), mask)
    draw = ImageDraw.Draw(img)

    sx = CARD_W / 900.0
    sy = CARD_H / 640.0
    specs = ctx["callouts"]
    legend_y = CARD_Y + CARD_H + 44
    for i, spec in enumerate(specs):
        if t < spec["t"]:
            continue
        box = spec["box"]
        color = spec["color"]
        bx0 = right_x + box["x"] * sx - 4
        by0 = CARD_Y + box["y"] * sy - 4
        bx1 = right_x + (box["x"] + box["width"]) * sx + 4
        by1 = CARD_Y + (box["y"] + box["height"]) * sy + 4
        # Clamp the outline to the card so an off-window box stays visible.
        cx0, cy0 = max(right_x + 2, bx0), max(CARD_Y + 2, by0)
        cx1, cy1 = min(right_x + CARD_W - 2, bx1), min(CARD_Y + CARD_H - 2, by1)
        overshoot = bx1 > right_x + CARD_W - 2 or by1 > CARD_Y + CARD_H - 2 or bx0 < right_x or by0 < CARD_Y
        overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay)
        od.rounded_rectangle([cx0, cy0, cx1, cy1], radius=8, fill=color + (36,), outline=color + (255,), width=3)
        img.paste(Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB"))
        draw = ImageDraw.Draw(img)
        if overshoot:
            # dashed-looking edge marker at the window edge
            draw.line([right_x + CARD_W - 1, max(CARD_Y, by0), right_x + CARD_W - 1, min(CARD_Y + CARD_H, by1)], fill=color, width=5)
            draw.line([max(right_x, bx0), CARD_Y + CARD_H - 1, min(right_x + CARD_W, bx1), CARD_Y + CARD_H - 1], fill=color, width=5)
        # number badge
        badge = 15
        bcx = min(max(bx0 - 2, right_x + badge + 2), right_x + CARD_W - badge - 2)
        bcy = min(max(by0 - 2, CARD_Y + badge + 2), CARD_Y + CARD_H - badge - 2)
        draw.ellipse([bcx - badge, bcy - badge, bcx + badge, bcy + badge], fill=color, outline=(10, 16, 28), width=2)
        num = str(i + 1)
        nf = font("bold", 17)
        nw = draw.textlength(num, font=nf)
        draw.text((bcx - nw / 2, bcy - 12), num, font=nf, fill=(12, 18, 30))

        # Legend row
        ly = legend_y + i * 66
        draw.rounded_rectangle([right_x, ly, right_x + 34, ly + 34], radius=8, fill=color)
        lf = font("bold", 19)
        lw = draw.textlength(num, font=lf)
        draw.text((right_x + 17 - lw / 2, ly + 5), num, font=lf, fill=(12, 18, 30))
        tagf = font("monob", 18)
        draw.text((right_x + 48, ly - 1), spec["tag"], font=tagf, fill=color)
        tf = font("regular", 17)
        for j, part in enumerate(wrap_px(draw, spec["text"], tf, 445)):
            draw.text((right_x + 48, ly + 21 + j * 21), part, font=tf, fill=(196, 208, 226))

    # Footer hint under the legend
    hint = "Real report, real boxes: the callout outlines come from the --snapshot file."
    hf = font("regular", 16)
    hy = legend_y + len(specs) * 66 + 10
    if hy < 1020:
        draw.text((right_x, hy), hint, font=hf, fill=FAINT)
    return img


SHOTS_TERM = (96, 236, 1824, 474)
CMD_SHOTS = "nsh-devtools screenshots tools/promo/demo-app --script tools/promo/shots.json --out out/promo/shots --target web"


def shots_scene(t: float, ctx: dict) -> Image.Image:
    img = bg("main", glow_x=0.86, glow_y=0.10, strength=0.20).copy()
    draw = ImageDraw.Draw(img)
    draw_header(img, "screenshots")
    spaced_text(draw, (96, 112), "SCREENSHOTS", font("bold", 19), MINT, 3.4)
    draw.text((96, 142), "Real PNGs at every window size.", font=font("bold", 48), fill=INK)
    draw.text((96, 202), "One command drives nsh test and app.screenshot() on a real target.", font=font("regular", 22), fill=MUTED)

    typed = int(max(0.0, min(1.0, (t - 0.2) / 1.25)) * len(CMD_SHOTS))
    entered = t >= 1.55
    reveal = max(0.0, (t - 1.72) / 0.28) if entered else 0
    draw_terminal_stream(img, SHOTS_TERM, "nsh-devtools screenshots", CMD_SHOTS, typed, entered,
                         ctx["shots_lines"], reveal, line_h=27, gap=8, tsize=18)
    draw = ImageDraw.Draw(img)

    # Two real screenshots as cards, largest first
    files = sorted(ctx["shot_files"], key=lambda p: Image.open(p).width, reverse=True)
    cards = []
    if len(files) > 0:
        cards.append((files[0], 160, 540, 0.66, 1.50))
    if len(files) > 1:
        cards.append((files[1], 840, 584, 0.66, 1.95))
    for path, x, y, scale, appear in cards:
        if t < appear:
            continue
        src = Image.open(path).convert("RGB")
        ow, oh = src.width, src.height
        w, h = int(ow * scale), int(oh * scale)
        im = src.resize((w, h), Image.LANCZOS)
        mask = Image.new("L", (w, h), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=12, fill=255)
        draw.rounded_rectangle([x - 2, y - 2, x + w + 2, y + h + 2], radius=14, fill=BORDER)
        img.paste(im, (x, y), mask)
        draw = ImageDraw.Draw(img)
        name = path.name
        size_label = f"{ow}x{oh}"
        draw.text((x, y - 30), name, font=font("monob", 17), fill=INK)
        nl = draw.textlength(name, font=font("monob", 17))
        draw.text((x + nl + 14, y - 30), f"{size_label} · light", font=font("regular", 17), fill=MUTED)

    # Right-hand bullets
    bx = 1392
    by = 580
    bullets = [
        ("No custom harness", "The script is a small JSON file."),
        ("One run, many sizes", "Desktop, small window, light and dark."),
        ("Real target", "--target web for CI, --target windows for desktop."),
    ]
    for i, (head, body) in enumerate(bullets):
        y = by + i * 118
        draw.ellipse([bx, y + 8, bx + 12, y + 20], fill=MINT)
        draw.text((bx + 26, y), head, font=font("bold", 24), fill=INK)
        for j, part in enumerate(wrap_px(draw, body, font("regular", 19), 400)):
            draw.text((bx + 26, y + 34 + j * 25), part, font=font("regular", 19), fill=MUTED)
    return img


RECORD_TERM = (96, 236, 1824, 548)
CMD_RECORD = "nsh-devtools record tools/promo/demo-app --script tools/promo/record.json --out out/promo/record --target web --fps 12 --format all"


def record_scene(t: float, ctx: dict) -> Image.Image:
    img = bg("main", glow_x=0.86, glow_y=0.10, strength=0.20).copy()
    draw = ImageDraw.Draw(img)
    draw_header(img, "record")
    spaced_text(draw, (96, 112), "RECORD", font("bold", 19), MINT, 3.4)
    draw.text((96, 142), "Frames to MP4 and GIF, without a custom recorder.", font=font("bold", 44), fill=INK)
    draw.text((96, 198), "app.screenshot() per frame, then ffmpeg encodes the take.", font=font("regular", 22), fill=MUTED)

    typed = int(max(0.0, min(1.0, (t - 0.2) / 1.35)) * len(CMD_RECORD))
    entered = t >= 1.65
    reveal = max(0.0, (t - 1.82) / 0.26) if entered else 0
    draw_terminal_stream(img, RECORD_TERM, "nsh-devtools record", CMD_RECORD, typed, entered,
                         ctx["record_lines"], reveal, line_h=27, gap=8, tsize=18)
    draw = ImageDraw.Draw(img)

    manifest = ctx["manifest"]
    frames = ctx["record_frames"]
    duration_ms = max(1, int(manifest.get("durationMs", 2000)))

    # Player card with the real recorded frames
    appear = 3.3
    px, py, pw = 290, 620, 560
    ph = int(pw * 640 / 900)
    if t >= appear and frames:
        prog = max(0.0, min(1.0, (t - appear) / max(0.5, (DUR_RECORD - appear - 0.4))))
        idx = min(len(frames) - 1, int(prog * len(frames)))
        im = Image.open(frames[idx]).convert("RGB").resize((pw, ph), Image.LANCZOS)
        draw.rounded_rectangle([px - 12, py - 46, px + pw + 12, py + ph + 58], radius=16, fill=PANEL, outline=BORDER, width=1)
        draw.text((px + 2, py - 32), "recording.mp4", font=font("monob", 18), fill=INK)
        meta = f"{manifest.get('fps')} fps · {len(frames)} frames · {duration_ms / 1000:.1f}s · mode {manifest.get('mode')}"
        mf = font("regular", 16)
        mw = draw.textlength(meta, font=mf)
        draw.text((px + pw - mw - 2, py - 30), meta, font=mf, fill=MUTED)
        mask = Image.new("L", (pw, ph), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, pw - 1, ph - 1], radius=8, fill=255)
        img.paste(im, (px, py), mask)
        draw = ImageDraw.Draw(img)
        # Progress bar
        bar_y = py + ph + 18
        draw.rounded_rectangle([px, bar_y, px + pw, bar_y + 6], radius=3, fill=(30, 44, 70))
        draw.rounded_rectangle([px, bar_y, px + max(8, int(pw * prog)), bar_y + 6], radius=3, fill=MINT)
        tt = f"{prog * duration_ms / 1000:.1f}s / {duration_ms / 1000:.1f}s"
        draw.text((px, bar_y + 16), tt, font=font("mono", 15), fill=MUTED)

    # Right info panel
    ix, iy, iw = 950, 622, 720
    if t >= appear:
        panel(draw, (ix, iy, ix + iw, iy + 330), fill=PANEL, outline=BORDER, radius=16)
        draw.text((ix + 28, iy + 24), "What the command wrote", font=font("bold", 23), fill=INK)
        rows = [
            ("recording.mp4", "H.264 · yuv420p · faststart"),
            ("recording.gif", "palettegen / paletteuse"),
            ("frames/", f"{len(frames)} PNG frames from app.screenshot()"),
            ("manifest.json", f"fps {manifest.get('fps')} · {duration_ms} ms · mode {manifest.get('mode')}"),
        ]
        for i, (name, desc) in enumerate(rows):
            ry = iy + 74 + i * 46
            draw.rounded_rectangle([ix + 28, ry + 4, ix + 240, ry + 36], radius=8, fill=PANEL_2, outline=BORDER)
            draw.text((ix + 40, ry + 10), name, font=font("monob", 17), fill=MINT)
            draw.text((ix + 262, ry + 10), desc, font=font("regular", 18), fill=(196, 208, 226))
        note = ("On --target web nsh 0.10.0 falls back to real-time capture (mode wall). "
                "Use --target windows for the paused clock.")
        for j, part in enumerate(wrap_px(draw, note, font("regular", 16), iw - 56)):
            draw.text((ix + 28, iy + 272 + j * 21), part, font=font("regular", 16), fill=MUTED)
    return img


def outro_scene(t: float, ctx: dict) -> Image.Image:
    img = bg("outro", glow_x=0.5, glow_y=0.88, strength=0.30).copy()
    draw = ImageDraw.Draw(img)
    size = 116
    draw_mark(draw, (W - size) / 2, 170, size)
    title = "nsh-devtools"
    tf = font("bold", 82)
    tw = draw.textlength(title, font=tf)
    draw.text(((W - tw) / 2, 336), title, font=tf, fill=INK)
    tag = "Lint. Screenshots. Record. For nsh apps."
    sf = font("semibold", 36)
    sw = draw.textlength(tag, font=sf)
    draw.text(((W - sw) / 2, 462), tag, font=sf, fill=(205, 219, 238))

    cmd = "git clone https://github.com/lsj5031/nsh-devtools"
    cf = font("mono", 28)
    cw = draw.textlength(cmd, font=cf)
    pill_w = cw + 92
    pill_x = (W - pill_w) / 2
    pill_y = 572
    draw.rounded_rectangle([pill_x, pill_y, pill_x + pill_w, pill_y + 78], radius=39, fill=PANEL, outline=BORDER, width=1)
    draw.ellipse([pill_x + 32, pill_y + 28, pill_x + 54, pill_y + 50], fill=MINT)
    draw.text((pill_x + 68, pill_y + 23), cmd, font=cf, fill=INK)

    url = "github.com/lsj5031/nsh-devtools"
    uf = font("semibold", 34)
    uw = draw.textlength(url, font=uf)
    draw.text(((W - uw) / 2, 716), url, font=uf, fill=MINT)
    small = "MIT license  ·  nsh 0.10.0 or newer  ·  lsj5031.github.io/nsh-devtools"
    sf3 = font("regular", 22)
    sw3 = draw.textlength(small, font=sf3)
    draw.text(((W - sw3) / 2, 790), small, font=sf3, fill=MUTED)
    return img


SCENE_FUNCS = {
    "intro": intro_scene,
    "lint": lint_scene,
    "shots": shots_scene,
    "record": record_scene,
    "outro": outro_scene,
}


def render_frame(t: float, ctx: dict) -> Image.Image:
    """Render the frame at global time t, with crossfades between scenes."""
    starts: list[tuple[str, float, float]] = []
    acc = 0.0
    for name, dur in SCENES:
        starts.append((name, acc, acc + dur))
        acc += dur
    for i, (name, s, e) in enumerate(starts):
        if s <= t < e or (i == len(starts) - 1 and t >= e):
            local = t - s
            img = SCENE_FUNCS[name](local, ctx)
            if i > 0 and local < FADE:
                prev_name, ps, pe = starts[i - 1]
                prev = SCENE_FUNCS[prev_name](pe - ps, ctx)
                img = Image.blend(prev, img, ease_out(local / FADE))
            return img
    return SCENE_FUNCS["intro"](0.0, ctx)


def render_gif(mp4: Path, gif: Path, width: int = 720, fps: int = 10) -> None:
    vf = f"fps={fps},scale={width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer"
    run = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(mp4), "-vf", vf, "-loop", "0", str(gif)])
    if run.returncode != 0:
        raise SystemExit("[promo] gif encode failed")


def encode_with_frames(ctx: dict, out_dir: Path, stills: bool) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    mp4 = out_dir / "nsh-devtools-promo.mp4"
    webm = out_dir / "nsh-devtools-promo.webm"
    poster = out_dir / "nsh-devtools-promo-poster.png"
    gif = out_dir / "nsh-devtools-promo.gif"

    total_frames = int(round(TOTAL * FPS))
    common_in = ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-"]
    mp4_proc = subprocess.Popen(
        ["ffmpeg", "-y", "-v", "error", *common_in, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "20",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(mp4)],
        stdin=subprocess.PIPE,
    )
    webm_proc = subprocess.Popen(
        ["ffmpeg", "-y", "-v", "error", *common_in, "-an", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "34",
         "-deadline", "good", "-cpu-used", "2", "-row-mt", "1", "-pix_fmt", "yuv420p", str(webm)],
        stdin=subprocess.PIPE,
    )
    assert mp4_proc.stdin is not None and webm_proc.stdin is not None
    s_lint = DUR_INTRO
    s_shots = s_lint + DUR_LINT
    s_record = s_shots + DUR_SHOTS
    poster_t = s_lint + DUR_LINT - 1.0  # late in the lint scene: all callouts visible
    still_times = {
        "poster": poster_t,
        "intro": 1.6,
        "lint-early": s_lint + 3.4,
        "lint": poster_t,
        "shots": s_shots + 4.6,
        "record": s_record + 5.2,
        "outro": TOTAL - 1.8,
    }
    still_dir = ROOT / "out" / "promo" / "stills" if stills else None
    if still_dir:
        still_dir.mkdir(parents=True, exist_ok=True)
    for i in range(total_frames):
        t = i / FPS
        frame = render_frame(t, ctx)
        raw = frame.tobytes()
        mp4_proc.stdin.write(raw)
        webm_proc.stdin.write(raw)
        if still_dir and i % 1 == 0:
            for name, st in still_times.items():
                if abs(t - st) <= 0.5 / FPS:
                    frame.save(still_dir / f"{name}.png")
        if i == int(round(poster_t * FPS)):
            frame.save(poster)
        if i % 90 == 0:
            print(f"[promo] frame {i}/{total_frames}", flush=True)
    mp4_proc.stdin.close()
    webm_proc.stdin.close()
    if mp4_proc.wait() != 0:
        raise SystemExit("[promo] mp4 encode failed")
    if webm_proc.wait() != 0:
        raise SystemExit("[promo] webm encode failed")
    print("[promo] encoding gif")
    render_gif(mp4, gif)
    print(f"[promo] wrote {mp4.name} ({mp4.stat().st_size / 1e6:.1f} MB), {webm.name} ({webm.stat().st_size / 1e6:.1f} MB), "
          f"{gif.name} ({gif.stat().st_size / 1e6:.1f} MB), {poster.name}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", default=str(OUT_MEDIA))
    parser.add_argument("--keep-work", action="store_true")
    parser.add_argument("--stills", action="store_true", help="also write key frames to out/promo/stills")
    args = parser.parse_args()

    for tool in ("node", "ffmpeg", "nsh"):
        if shutil.which(tool) is None:
            print(f"[promo] missing {tool} on PATH", file=sys.stderr)
            return 1
    work = Path(tempfile.mkdtemp(prefix="nsh-devtools-promo-"))
    print(f"[promo] work folder: {work}")
    try:
        data = capture(work, lambda m: print(m, flush=True))
        # Pick the 900x640 shot for the lint callouts.
        big = next((p for p in data["shot_files"] if "900x640" in p.name), data["shot_files"][0])
        ctx = dict(data)
        ctx["shot_image"] = Image.open(big).convert("RGB")
        ctx["callouts"] = callout_specs(ctx, data["lint_lines"])
        print("[promo] callouts:", [(c["tag"], c["t"]) for c in ctx["callouts"]], flush=True)
        # Publish the real screenshots as docs/screenshots/<slug>.png
        OUT_SHOTS.mkdir(parents=True, exist_ok=True)
        for p in data["shot_files"]:
            name = p.name.replace("notes-", "fieldnotes-")
            shutil.copyfile(p, OUT_SHOTS / name)
            print(f"[promo] screenshot -> docs/screenshots/{name}", flush=True)
        encode_with_frames(ctx, Path(args.out_dir), args.stills)
        print(f"[promo] total duration {TOTAL:.1f}s at {W}x{H}, {FPS} fps")
    finally:
        if args.keep_work:
            print(f"[promo] kept work folder: {work}")
        else:
            shutil.rmtree(work, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
