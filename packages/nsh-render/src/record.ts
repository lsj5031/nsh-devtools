// Recording follows the upstream guidance for nsh (issue #6152): no custom
// frame recorder. Open the app with a manual clock, pause it with
// `app.clock.pause()`, advance it with `app.clock.runFor()` in 1/fps steps and
// call `app.screenshot(path)` for each frame. The CLI encodes the PNG frames
// into mp4/gif with ffmpeg.
//
// Targets that reject `clock.pause()` (for example `--target web` in nsh
// 0.9.0) fall back to real-time frame capture with app.wait().

import type { App } from "nsh/test";

import { runSteps, type Step } from "./script";

export type RecordStep = Step | { hold: number };

export interface RecordConfig {
  /** Frames directory, relative to the app dir (the nsh test working directory). */
  framesDir: string;
  waitFor?: string;
  steps: RecordStep[];
  /** Frames per second (default 8). Controls clock steps and encode rate. */
  fps?: number;
  /** Virtual/real time captured after each non-hold step (ms). Default 300. */
  holdAfterStepMs?: number;
  /** Largest number of frames to capture. Default 500. */
  maxFrames?: number;
}

export interface FrameInfo {
  file: string;
  /** Start time of the frame in milliseconds on the recording timeline. */
  t: number;
}

export interface RecordResult {
  frames: FrameInfo[];
  durationMs: number;
  /** Frame step in milliseconds (1000 / fps). */
  frameMs: number;
  /** `paused`: clock pause/runFor; `wall`: real-time fallback. */
  mode: "paused" | "wall";
  notes: string[];
}

export async function record(app: App, config: RecordConfig): Promise<RecordResult> {
  const fps = Math.max(1, config.fps ?? 8);
  const frameMs = 1000 / fps;
  const maxFrames = config.maxFrames ?? 500;
  const holdAfterStepMs = config.holdAfterStepMs ?? 300;
  const frames: FrameInfo[] = [];
  const notes: string[] = [];
  const start = Date.now();
  let clock: App["clock"] = null;
  let paused = false;
  let pauseError = false;

  if (config.waitFor) await app.waitFor(config.waitFor, { timeout: 120_000 });

  try {
    clock = app.clock;
    if (clock) {
      clock.pause();
      paused = true;
    }
  } catch (error) {
    pauseError = true;
    notes.push(`clock.pause() rejected; using real-time capture: ${String(error)}`);
    clock = null;
    paused = false;
  }
  if (!paused && !pauseError) {
    notes.push("no manual clock; using real-time capture");
  }

  async function capture(t: number): Promise<void> {
    if (frames.length >= maxFrames) return;
    const n = frames.length + 1;
    const file = `frame-${String(n).padStart(4, "0")}.png`;
    await app.screenshot(`${config.framesDir}/${file}`);
    frames.push({ file, t: Math.round(t) });
  }

  async function captureWindow(ms: number, t: number): Promise<number> {
    if (paused && clock) {
      const count = Math.max(1, Math.round(ms / frameMs));
      for (let i = 0; i < count && frames.length < maxFrames; i++) {
        await clock.runFor(frameMs);
        t += frameMs;
        await capture(t);
      }
      return t;
    }
    const until = Date.now() + ms;
    let now = t;
    await capture(now);
    while (Date.now() < until && frames.length < maxFrames) {
      now = Date.now() - start;
      await capture(now);
    }
    return now;
  }

  let t = 0;
  await capture(0);
  t = await captureWindow(holdAfterStepMs, t);
  for (const step of config.steps) {
    if ("hold" in step) {
      t = await captureWindow(step.hold, t);
      continue;
    }
    await runSteps(app, [step]);
    t = await captureWindow(holdAfterStepMs, t);
  }

  let durationMs = Math.round(t + frameMs);
  if (!paused) durationMs = Math.max(Math.round(Date.now() - start), frames.length > 0 ? frames[frames.length - 1].t : 0);
  try {
    if (paused && clock) clock.resume();
  } catch {
    // Resume is best effort; the app closes when the test ends.
  }
  return { frames, durationMs, frameMs: Math.round(frameMs), mode: paused ? "paused" : "wall", notes };
}
