// Declarative interaction steps shared by the screenshots and record runners.
// The script is JSON so one CLI can drive any app without app-specific glue.

import type { App } from "nsh/test";

export type Step =
  | { press: string }
  | { pressIfShows: string }
  | { type: { selector: string; text: string } }
  | { scroll: { selector: string; distance: number } }
  | { waitFor: string; timeout?: number }
  | { wait: number };

export async function runSteps(app: App, steps: Step[] | undefined): Promise<void> {
  for (const step of steps ?? []) {
    if ("press" in step) await app.press(step.press);
    else if ("pressIfShows" in step) {
      if (app.shows(step.pressIfShows)) await app.press(step.pressIfShows);
    } else if ("type" in step) await app.type(step.type.selector, step.type.text);
    else if ("scroll" in step) await app.scroll(step.scroll.selector, step.scroll.distance);
    else if ("waitFor" in step) await app.waitFor(step.waitFor, { timeout: step.timeout ?? 60_000 });
    else if ("wait" in step) await app.wait(step.wait);
  }
}
