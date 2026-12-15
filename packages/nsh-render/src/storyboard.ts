// Screenshot capture on a real nsh target (`nsh test --target windows|web`).
// Headless screenshots are empty by design in nsh 0.9.0; `--target web` is the
// documented CI route on Linux.

import type { App } from "nsh/test";

import { runSteps, type Step } from "./script";

export interface StoryboardConfig {
  /** Output directory, relative to the app dir (the nsh test working directory). */
  outDir: string;
  waitFor?: string;
  sizes: [number, number][];
  schemes: ("light" | "dark")[];
  shots: { name: string; steps?: Step[] }[];
  /** Pause after resizing/changing scheme and before each screenshot (ms). */
  settleMs?: number;
}

export async function storyboard(app: App, config: StoryboardConfig): Promise<string[]> {
  const files: string[] = [];
  const settle = config.settleMs ?? 400;
  if (config.waitFor) await app.waitFor(config.waitFor, { timeout: 120_000 });
  for (const scheme of config.schemes) {
    await app.setColorScheme(scheme);
    for (const [width, height] of config.sizes) {
      await app.setViewport(width, height);
      await app.wait(settle);
      for (const shot of config.shots) {
        await runSteps(app, shot.steps);
        await app.wait(settle);
        const file = `${config.outDir}/${shot.name}-${width}x${height}-${scheme}.png`;
        await app.screenshot(file);
        files.push(file);
        console.log(`[render] ${file}`);
      }
    }
  }
  return files;
}
