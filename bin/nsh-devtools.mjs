#!/usr/bin/env node
// nsh-devtools: lint, screenshots and recording for nsh apps.

import { runLint } from "../packages/nsh-uicheck/bin/uicheck.mjs";
import { runRender } from "../packages/nsh-render/bin/render.mjs";

const VERSION = "0.1.0";

function usage(code = 0) {
  console.log(`nsh-devtools ${VERSION}: lint, screenshots and recording for nsh apps

  nsh-devtools lint <app-dir> [--flow <flow.json>] [options]
  nsh-devtools screenshots <app-dir> --script <file> --out <dir> [--target windows|web]
  nsh-devtools record <app-dir> --script <file> --out <dir> [--target windows|web] [--fps 8]

  Run a command with --help for its options.
  Needs \`nsh\` 0.10.0 on PATH (older versions fall back to view scan); record/screenshots need a real target and ffmpeg for mp4/gif.
`);
  process.exit(code);
}

const argv = process.argv.slice(2);
const command = argv[0];
if (!command || command === "--help" || command === "-h" || command === "help") usage(argv.length === 0 ? 2 : 0);
if (command === "--version" || command === "-v" || command === "version") {
  console.log(VERSION);
  process.exit(0);
}

let code;
if (command === "lint") {
  code = await runLint(argv.slice(1), { binName: "nsh-devtools lint" });
} else if (command === "screenshots" || command === "storyboard" || command === "record") {
  code = await runRender(command, argv.slice(1), { binName: "nsh-devtools" });
} else {
  console.error(`nsh-devtools: unknown command ${command} (want lint, screenshots or record)`);
  code = 2;
}
process.exit(code);
