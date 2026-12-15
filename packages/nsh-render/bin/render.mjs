#!/usr/bin/env node
// Screenshots and record subcommands: thin wrapper over `nsh test --target`
// plus `app.screenshot()` and ffmpeg. Staging goes to <app>/.nsh-devtools/render
// and is removed afterwards unless --keep.
//
//   nsh-devtools screenshots <app-dir> --script <file> --out <dir> [--target windows|web]
//   nsh-devtools record      <app-dir> --script <file> --out <dir> [--target windows|web] [--fps 8]

import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, "..", "src");
const RECORD_MARKER = "@@RENDER_RECORD@@";
const STORY_MARKER = "@@RENDER_STORY@@";

function usage(code = 0) {
  console.log(`nsh-devtools screenshots|record: screenshots and recordings for nsh apps

  nsh-devtools screenshots <app-dir> --script <file> --out <dir> [options]
  nsh-devtools record      <app-dir> --script <file> --out <dir> [options]

  Options:
    --target <windows|web>          real nsh target (default windows; web is the CI route)
    --browser <path>                browser executable for --target web
    --format <mp4|gif|frames|all>   record output (default all)
    --fps <n>                       record frame rate (default 8)
    --keep                          keep <app>/.nsh-devtools
`);
  process.exit(code);
}

function fail(message) {
  console.error(message);
  return 2;
}

function concatList(framesDir, frames, frameMs) {
  const list = [];
  for (let i = 0; i < frames.length; i++) {
    const next = frames[i + 1];
    const dt = next ? Math.max(0.001, (next.t - frames[i].t) / 1000) : Math.max(0.001, (frameMs || 125) / 1000);
    list.push(`file '${path.join(framesDir, frames[i].file).replace(/\\/g, "/")}'`);
    list.push(`duration ${dt.toFixed(3)}`);
  }
  if (frames.length > 0) list.push(`file '${path.join(framesDir, frames[frames.length - 1].file).replace(/\\/g, "/")}'`);
  const tmp = mkdtempSync(path.join(os.tmpdir(), "nsh-devtools-"));
  const listFile = path.join(tmp, "list.txt");
  writeFileSync(listFile, list.join("\n") + "\n");
  return { tmp, listFile };
}

function encodeMp4(framesDir, frames, out, fps, frameMs, cwd) {
  if (frames.length === 0) {
    console.error("record: no frames captured");
    return 1;
  }
  const { tmp, listFile } = concatList(framesDir, frames, frameMs);
  const ff = spawnSync(
    "ffmpeg",
    ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-vf", `fps=${fps},scale=trunc(iw/2)*2:trunc(ih/2)*2`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out],
    { cwd, encoding: "utf8" },
  );
  rmSync(tmp, { recursive: true, force: true });
  if (ff.status !== 0) {
    console.error("ffmpeg (mp4) failed:\n" + (ff.stderr ?? "").split("\n").slice(-12).join("\n"));
    if (ff.error) console.error(String(ff.error));
    return ff.status || 1;
  }
  console.log(out);
  return 0;
}

function encodeGif(framesDir, frames, out, fps, frameMs, cwd) {
  if (frames.length === 0) return 1;
  const { tmp, listFile } = concatList(framesDir, frames, frameMs);
  const filter = `fps=${fps},scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer`;
  const ff = spawnSync("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-vf", filter, "-loop", "0", out], { cwd, encoding: "utf8" });
  rmSync(tmp, { recursive: true, force: true });
  if (ff.status !== 0) {
    console.error("ffmpeg (gif) failed:\n" + (ff.stderr ?? "").split("\n").slice(-12).join("\n"));
    if (ff.error) console.error(String(ff.error));
    return ff.status || 1;
  }
  console.log(out);
  return 0;
}

export async function runRender(commandArg, argv, meta = {}) {
  const binName = meta.binName ?? "nsh-devtools";
  if (argv.includes("--help") || argv.includes("-h")) usage(0);
  const command = commandArg === "storyboard" ? "screenshots" : commandArg;
  if (command !== "screenshots" && command !== "record") return fail(`${binName}: unknown command ${commandArg} (want lint, screenshots or record)`);

  let appDir = null;
  let scriptFile = null;
  let outDir = null;
  let target = "windows";
  let browser = null;
  let format = "all";
  let fps = 8;
  let keep = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}`);
      return v;
    };
    try {
      if (arg === "--script") scriptFile = next();
      else if (arg === "--out") outDir = next();
      else if (arg === "--target") target = next();
      else if (arg === "--browser") browser = next();
      else if (arg === "--format") format = next();
      else if (arg === "--fps") fps = parseInt(next(), 10);
      else if (arg === "--keep") keep = true;
      else if (arg.startsWith("--")) return fail(`${binName}: unknown option ${arg}`);
      else if (!appDir) appDir = arg;
      else return fail(`${binName}: unexpected argument ${arg}`);
    } catch (error) {
      return fail(`${binName}: ${String(error.message ?? error)}`);
    }
  }
  if (!appDir || !scriptFile || !outDir) return fail(`${binName}: usage: ${command} <app-dir> --script <file> --out <dir>`);
  if (!Number.isFinite(fps) || fps < 1 || fps > 60) return fail(`${binName}: bad --fps ${fps} (want 1..60)`);
  if (!["mp4", "gif", "frames", "all"].includes(format)) return fail(`${binName}: bad --format ${format}`);
  if (target !== "windows" && target !== "web" && target !== "macos" && target !== "linux") return fail(`${binName}: unsupported --target ${target}`);
  appDir = path.resolve(appDir);
  outDir = path.resolve(outDir);
  if (!existsSync(path.join(appDir, "nsh.json"))) return fail(`${binName}: not an nsh app (no nsh.json): ${appDir}`);
  if (!existsSync(scriptFile)) return fail(`${binName}: script not found: ${scriptFile}`);
  let script;
  try {
    script = JSON.parse(readFileSync(scriptFile, "utf8"));
  } catch (error) {
    return fail(`${binName}: bad script ${scriptFile}: ${String(error.message ?? error)}`);
  }
  if (!script.entry) return fail(`${binName}: script needs an \`entry\` (relative to the app dir)`);
  if (!existsSync(path.join(appDir, script.entry))) return fail(`${binName}: entry not found: ${script.entry}`);

  const rootStage = path.join(appDir, ".nsh-devtools");
  const stageDir = path.join(rootStage, "render");
  const outRoot = ".nsh-devtools/render/out";
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(path.join(stageDir, "src"), { recursive: true });
  for (const file of readdirSync(srcDir)) {
    if (file.endsWith(".ts")) copyFileSync(path.join(srcDir, file), path.join(stageDir, "src", file));
  }

  const entry = path.relative(stageDir, path.resolve(appDir, script.entry)).replace(/\\/g, "/");
  const generated = `// Generated by nsh-devtools.
export const SCRIPT: any = ${JSON.stringify({ ...script, entry, outRoot, fps: command === "record" ? fps : undefined })};
`;
  writeFileSync(path.join(stageDir, "generated.ts"), generated);

  const asciiHelper = `const ascii = (value: unknown) => Array.from(JSON.stringify(value)).map((ch) => ch.charCodeAt(0) > 127 ? String.fromCharCode(92) + "u" + ch.charCodeAt(0).toString(16).padStart(4, "0") : ch).join("");`;

  let testFile;
  if (command === "screenshots") {
    testFile = ".nsh-devtools/render/screenshots.test.tsx";
    writeFileSync(
      path.join(stageDir, "screenshots.test.tsx"),
      `// Generated by nsh-devtools screenshots.
import { test, open } from "nsh/test";
import { storyboard } from "./src/index";
import { SCRIPT } from "./generated";

test("screenshots", async () => {
  const app = await open(SCRIPT.entry);
  try {
    const files = await storyboard(app, {
      outDir: SCRIPT.outRoot,
      waitFor: SCRIPT.waitFor,
      sizes: SCRIPT.sizes ?? [[1040, 720]],
      schemes: SCRIPT.schemes ?? ["dark"],
      shots: SCRIPT.shots ?? [{ name: "shot" }],
      settleMs: SCRIPT.settleMs ?? 400,
    });
    ${asciiHelper}
    console.log(${JSON.stringify(STORY_MARKER)} + ascii(files));
  } finally {
    try { app.dispose(); } catch {}
  }
}, 600_000);
`,
    );
  } else {
    testFile = ".nsh-devtools/render/record.test.tsx";
    writeFileSync(
      path.join(stageDir, "record.test.tsx"),
      `// Generated by nsh-devtools record.
import { test, open } from "nsh/test";
import { record, runSteps } from "./src/index";
import { SCRIPT } from "./generated";

test("record", async () => {
  let app: any = null;
  let openNote = "";
  try {
    app = await open(SCRIPT.entry, { clock: {} });
  } catch (error) {
    openNote = "open with manual clock failed: " + String(error);
    app = await open(SCRIPT.entry);
  }
  try {
    if (SCRIPT.waitFor) await app.waitFor(SCRIPT.waitFor, { timeout: 120_000 });
    if (SCRIPT.viewport) {
      await app.setViewport(SCRIPT.viewport[0], SCRIPT.viewport[1]);
      await app.wait(300);
    }
    if (SCRIPT.scheme) {
      await app.setColorScheme(SCRIPT.scheme);
      await app.wait(300);
    }
    await runSteps(app, SCRIPT.before);
    const result = await record(app, {
      framesDir: SCRIPT.outRoot + "/frames",
      steps: SCRIPT.steps ?? [],
      fps: SCRIPT.fps ?? 8,
      holdAfterStepMs: SCRIPT.holdAfterStepMs ?? 300,
      maxFrames: SCRIPT.maxFrames ?? 500,
    });
    if (openNote) result.notes.push(openNote);
    ${asciiHelper}
    console.log(${JSON.stringify(RECORD_MARKER)} + ascii(result));
  } finally {
    try { app.dispose(); } catch {}
  }
}, 900_000);
`,
    );
  }

  mkdirSync(path.join(appDir, outRoot, ...(command === "record" ? ["frames"] : [])), { recursive: true });
  const args = ["test", testFile, "--target", target];
  if (browser) args.push("--browser", browser);
  const result = spawnSync("nsh", args, { cwd: appDir, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 64 * 1024 * 1024 });
  const combined = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  const marker = command === "screenshots" ? STORY_MARKER : RECORD_MARKER;
  const markerLine = combined.split(/\r?\n/).find((line) => line.includes(marker));
  const outInside = path.join(stageDir, "out");

  if (!markerLine) {
    console.error(`${binName}: no result from nsh test (exit ${result.status}). Output follows:`);
    console.error(combined.trim());
    if (result.error) console.error(String(result.error));
    if (!keep) {
      rmSync(stageDir, { recursive: true, force: true });
      try {
        if (existsSync(rootStage) && readdirSync(rootStage).length === 0) rmSync(rootStage, { recursive: true, force: true });
      } catch {}
    }
    return result.status && result.status !== 0 ? result.status : 1;
  }

  mkdirSync(outDir, { recursive: true });
  let exitCode = 0;

  if (command === "screenshots") {
    const files = JSON.parse(markerLine.slice(markerLine.indexOf(marker) + marker.length));
    for (const file of files) {
      const abs = path.join(appDir, file);
      if (!existsSync(abs)) continue;
      copyFileSync(abs, path.join(outDir, path.basename(file)));
      console.log(path.join(outDir, path.basename(file)));
    }
    console.log(`screenshots: ${files.length} image(s) in ${outDir}`);
  } else {
    const recorded = JSON.parse(markerLine.slice(markerLine.indexOf(marker) + marker.length));
    const framesDir = path.join(outInside, "frames");
    const manifest = {
      fps,
      frameMs: recorded.frameMs,
      mode: recorded.mode,
      notes: recorded.notes ?? [],
      target,
      entry: script.entry,
      durationMs: recorded.durationMs,
      frames: recorded.frames,
    };
    writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
    if (format === "frames" || format === "all") {
      const dest = path.join(outDir, "frames");
      rmSync(dest, { recursive: true, force: true });
      mkdirSync(dest, { recursive: true });
      for (const frame of recorded.frames) copyFileSync(path.join(framesDir, frame.file), path.join(dest, frame.file));
    }
    console.log(`record: ${recorded.frames.length} frame(s), ${recorded.durationMs}ms, ${fps} fps, mode ${recorded.mode}`);
    for (const note of recorded.notes ?? []) console.log(`note: ${note}`);
    if (format === "mp4" || format === "all") {
      exitCode = Math.max(exitCode, encodeMp4(framesDir, recorded.frames, path.join(outDir, "recording.mp4"), fps, recorded.frameMs, appDir));
    }
    if (format === "gif" || format === "all") {
      exitCode = Math.max(exitCode, encodeGif(framesDir, recorded.frames, path.join(outDir, "recording.gif"), fps, recorded.frameMs, appDir));
    }
  }

  if (!keep) {
    rmSync(stageDir, { recursive: true, force: true });
    try {
      if (existsSync(rootStage) && readdirSync(rootStage).length === 0) rmSync(rootStage, { recursive: true, force: true });
    } catch {}
  }
  return exitCode;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  runRender(process.argv[2], process.argv.slice(3)).then((code) => process.exit(code));
}
