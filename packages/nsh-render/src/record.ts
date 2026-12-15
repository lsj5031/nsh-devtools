// Frame capture while driving the app on a real target. Each frame is an
// app.screenshot(path) PNG plus a timestamp; the CLI encodes frames into
// mp4/gif with ffmpeg.

import type { App } from "nsh/test";

import { runSteps, type Step } from "./script";

export type RecordStep = Step | { hold: number };

export interface RecordConfig {
  /** Frames directory, relative to the app dir (the nsh test working directory). */
  framesDir: string;
  waitFor?: string;
  steps: RecordStep[];
  /** Frames captured after each non-hold step (ms). Default 250. */
  holdAfterStepMs?: number;
  /** Longest side cap; frames are still screenshots at window size. */
  maxFrames?: number;
}

export interface FrameInfo {
  file: string;
  t: number;
  width?: number;
  height?: number;
}

export interface RecordResult {
  frames: FrameInfo[];
  durationMs: number;
}

export async function record(app: App, config: RecordConfig): Promise<RecordResult> {
  const frames: FrameInfo[] = [];
  const start = Date.now();
  const maxFrames = config.maxFrames ?? 400;

  async function capture(): Promise<void> {
    if (frames.length >= maxFrames) return;
    const n = frames.length + 1;
    const file = `frame-${String(n).padStart(4, "0")}.png`;
    const t = Date.now() - start;
    await app.screenshot(`${config.framesDir}/${file}`);
    frames.push({ file, t });
  }

  async function captureFor(ms: number): Promise<void> {
    const until = Date.now() + ms;
    await capture();
    while (Date.now() < until && frames.length < maxFrames) {
      await capture();
    }
  }

  if (config.waitFor) await app.waitFor(config.waitFor, { timeout: 120_000 });
  await captureFor(config.holdAfterStepMs ?? 300);

  for (const step of config.steps) {
    if ("hold" in step) {
      await captureFor(step.hold);
      continue;
    }
    await runSteps(app, [step]);
    await captureFor(config.holdAfterStepMs ?? 300);
  }
  await capture();
  return { frames, durationMs: Date.now() - start };
}
