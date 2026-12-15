#!/usr/bin/env node
// nsh-uicheck CLI: stages the TS helper into <app>/.nsh-uicheck, runs it with
// `nsh test`, prints findings and exits non-zero on errors.
//
// Usage:
//   node uicheck.mjs <app-dir> [--entry tests/ChatFixture.tsx] [--size 1040x720]
//     [--scheme dark|light|both] [--target windows|web] [--platform windows]
//     [--wait-for <selector>] [--press <selector>]... [--config <json>]
//     [--json <file>] [--markdown <file>] [--max <n>] [--verbose]
//     [--fail-on-warnings] [--keep]

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, copyFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, "..");
const srcDir = path.join(pkgRoot, "src");
const MARKER = "@@UICHECK_REPORT@@";

function usage(code = 0) {
  console.log(`nsh-uicheck: layout/style linter for nsh apps (spike)

  node uicheck.mjs <app-dir> [options]

  --entry <rel>         entry TSX opened by `+"`open()`"+` (default App.tsx)
  --size <WxH>          viewport size (default 1040x720)
  --scheme <s>          dark | light | both (default dark)
  --target <t>          windows | web (run on a real nsh host); omit for headless
  --platform <p>        platform the headless app believes it runs on (default windows)
  --wait-for <sel>      wait for this selector before linting
  --press <sel>         press this selector before linting (repeatable)
  --config <file>       JSON file with UicheckConfig overrides
  --tokens <file>       theme.json to read token colors from (default <app>/theme.json if present)
  --snapshot <file>     write the collected snapshot(s) as JSON
  --json <file>         write the full JSON report(s)
  --markdown <file>     write a markdown report
  --max <n>             max findings printed per report (default 80)
  --verbose             print notes
  --fail-on-warnings    exit non-zero on warnings too
  --keep                keep <app>/.nsh-uicheck
`);
  process.exit(code);
}

const argv = process.argv.slice(2);
if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) usage(argv.length === 0 ? 2 : 0);

let appDir = null;
const opts = { entry: "App.tsx", size: "1040x720", scheme: "dark", target: null, platform: "windows", waitFor: null, presses: [], config: null, tokens: undefined, json: null, markdown: null, max: 80, verbose: false, failOnWarnings: false, keep: false };
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  const next = () => {
    const v = argv[++i];
    if (v === undefined) {
      console.error(`missing value for ${arg}`);
      process.exit(2);
    }
    return v;
  };
  if (arg === "--entry") opts.entry = next();
  else if (arg === "--size") opts.size = next();
  else if (arg === "--scheme") opts.scheme = next();
  else if (arg === "--target") opts.target = next();
  else if (arg === "--platform") opts.platform = next();
  else if (arg === "--wait-for") opts.waitFor = next();
  else if (arg === "--press") opts.presses.push(next());
  else if (arg === "--config") opts.config = next();
  else if (arg === "--tokens") opts.tokens = next();
  else if (arg === "--snapshot") opts.snapshot = next();
  else if (arg === "--json") opts.json = next();
  else if (arg === "--markdown") opts.markdown = next();
  else if (arg === "--max") opts.max = parseInt(next(), 10);
  else if (arg === "--verbose") opts.verbose = true;
  else if (arg === "--fail-on-warnings") opts.failOnWarnings = true;
  else if (arg === "--keep") opts.keep = true;
  else if (arg.startsWith("--")) {
    console.error(`unknown option ${arg}`);
    process.exit(2);
  } else if (!appDir) appDir = arg;
  else {
    console.error(`unexpected argument ${arg}`);
    process.exit(2);
  }
}
if (!appDir) usage(2);
appDir = path.resolve(appDir);
if (!existsSync(path.join(appDir, "nsh.json"))) {
  console.error(`not an nsh app (no nsh.json): ${appDir}`);
  process.exit(2);
}

const m = opts.size.match(/^(\d+)x(\d+)$/);
if (!m) {
  console.error(`bad --size ${opts.size} (want WxH)`);
  process.exit(2);
}
const width = parseInt(m[1], 10);
const height = parseInt(m[2], 10);
const schemes = opts.scheme === "both" ? ["light", "dark"] : [opts.scheme];
if (schemes.some((s) => s !== "light" && s !== "dark")) {
  console.error(`bad --scheme ${opts.scheme}`);
  process.exit(2);
}

// --- theme tokens -----------------------------------------------------------
function resolveThemeTokens(file) {
  if (!file || !existsSync(file)) return undefined;
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const cssVars = raw.cssVars ?? raw;
  const common = cssVars.theme ?? {};
  const out = {};
  for (const scheme of ["light", "dark"]) {
    const layer = { ...common, ...(cssVars[scheme] ?? {}) };
    const resolve = (value, depth = 0) => {
      if (typeof value !== "string" || depth > 8) return value;
      const ref = value.match(/^var\(--([^)]+)\)$/);
      if (ref) return resolve(layer[ref[1]], depth + 1);
      return value;
    };
    const tokens = {};
    for (const [name, value] of Object.entries(layer)) {
      if (typeof value !== "string" || !/color|oklch|rgb|#|var\(/.test(value)) continue;
      tokens[name] = resolve(value);
    }
    out[scheme] = tokens;
  }
  return out;
}

const themeFile = opts.tokens === undefined ? path.join(appDir, "theme.json") : opts.tokens;
const tokens = resolveThemeTokens(themeFile);
const extraConfig = opts.config ? JSON.parse(readFileSync(path.resolve(opts.config), "utf8")) : {};
const config = { ...extraConfig };
if (tokens && !config.tokens) config.tokens = tokens;

// --- stage helper inside the app --------------------------------------------
const stageDir = path.join(appDir, ".nsh-uicheck");
rmSync(stageDir, { recursive: true, force: true });
mkdirSync(path.join(stageDir, "src"), { recursive: true });
for (const file of readdirSync(srcDir)) {
  if (file.endsWith(".ts")) copyFileSync(path.join(srcDir, file), path.join(stageDir, "src", file));
}

function relEntry() {
  const abs = path.resolve(appDir, opts.entry);
  return path.relative(stageDir, abs).replace(/\\/g, "/");
}

writeFileSync(
  path.join(stageDir, "generated.ts"),
  `// Generated by nsh-uicheck.
export const APP = ${JSON.stringify(path.basename(appDir))};
export const ENTRY = ${JSON.stringify(relEntry())};
export const PLATFORM = ${JSON.stringify(opts.platform)};
export const TARGET = ${JSON.stringify(opts.target)};
export const WAIT_FOR = ${JSON.stringify(opts.waitFor)};
export const PRESSES: string[] = ${JSON.stringify(opts.presses)};
export const CONFIG: any = ${JSON.stringify(config)};
export const WANT_SNAPSHOT = ${JSON.stringify(!!opts.snapshot)};
export const CASES = ${JSON.stringify(schemes.map((scheme) => ({ scheme, width, height })))};
`,
);

writeFileSync(
  path.join(stageDir, "run.test.tsx"),
  `// Generated by nsh-uicheck: runs inside \`nsh test\`.
import { test, open } from "nsh/test";
import { collectSnapshot, lint } from "./src/index";
import { APP, ENTRY, PLATFORM, TARGET, WAIT_FOR, PRESSES, CONFIG, CASES, WANT_SNAPSHOT } from "./generated";

test("uicheck snapshot", async () => {
  const reports: any[] = [];
  const snapshots: any[] = [];
  for (const c of CASES) {
    const app = TARGET
      ? await open(ENTRY)
      : await open(ENTRY, { platform: PLATFORM as any, width: c.width, height: c.height, colorScheme: c.scheme as any });
    if (WAIT_FOR) await app.waitFor(WAIT_FOR, { timeout: 60_000 });
    if (TARGET) {
      await app.setViewport(c.width, c.height);
      await app.setColorScheme(c.scheme as any);
    }
    for (const selector of PRESSES) await app.press(selector);
    await app.wait(250);
    const snap = await collectSnapshot(app, {
      app: APP,
      entry: ENTRY,
      platform: PLATFORM,
      colorScheme: c.scheme,
      viewport: { width: c.width, height: c.height },
    });
    snapshots.push(snap);
    reports.push(lint(snap, CONFIG));
  }
  const ascii = (value: unknown) => Array.from(JSON.stringify(value)).map((ch) => ch.charCodeAt(0) > 127 ? String.fromCharCode(92) + "u" + ch.charCodeAt(0).toString(16).padStart(4, "0") : ch).join("");
  console.log("${MARKER}" + ascii({ reports, snapshots: WANT_SNAPSHOT ? snapshots : undefined }));
}, 600_000);
`,
);

// --- run nsh test ------------------------------------------------------------
const args = ["test", ".nsh-uicheck/run.test.tsx"];
if (opts.target) args.push("--target", opts.target);
const result = spawnSync("nsh", args, { cwd: appDir, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 64 * 1024 * 1024 });
const combined = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
const markerLine = combined.split(/\r?\n/).find((line) => line.includes(MARKER));

if (!opts.keep) rmSync(stageDir, { recursive: true, force: true });

if (!markerLine) {
  console.error("nsh-uicheck: no report from nsh test. Output follows:");
  console.error(combined.trim());
  if (result.error) console.error(String(result.error));
  process.exit(result.status && result.status !== 0 ? result.status : 1);
}

const payload = JSON.parse(markerLine.slice(markerLine.indexOf(MARKER) + MARKER.length));
const reports = payload.reports;
// Formatting is duplicated here in plain JS (report.ts exports the same helpers for TS callers).
function textReport(r) {
  const lines = [];
  const s = r.summary;
  lines.push(`nsh-uicheck  ${r.app}  ${r.viewport.width}x${r.viewport.height}  ${r.colorScheme}  (${r.platform})`);
  lines.push(`${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} info  |  ${s.nodes} views  |  ${s.rulesRun} rules`);
  const shown = r.findings.slice(0, opts.max);
  let lastRule = "";
  for (const f of shown) {
    if (f.rule !== lastRule) {
      lines.push("");
      lastRule = f.rule;
    }
    lines.push(`  ${f.severity.toUpperCase().padEnd(7)} ${f.rule}: ${f.message}${f.selector ? ` [${f.selector}]` : ""}`);
  }
  if (r.findings.length > shown.length) {
    lines.push("");
    lines.push(`  ... ${r.findings.length - shown.length} more finding(s) (raise --max or use --json)`);
  }
  if (opts.verbose && r.notes?.length) {
    lines.push("");
    lines.push("Notes:");
    for (const note of r.notes) lines.push(`  - ${note}`);
  }
  return lines.join("\n");
}
function markdownReport(r) {
  const s = r.summary;
  const lines = [`# nsh-uicheck: ${r.app}`, "", `- Screen: ${r.viewport.width}x${r.viewport.height}, ${r.colorScheme}, ${r.platform}`, `- Result: ${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} info, ${s.nodes} views, ${s.rulesRun} rules`, "", "| Severity | Rule | Message | Selector |", "|---|---|---|---|"];
  for (const f of r.findings) lines.push(`| ${f.severity} | ${f.rule} | ${String(f.message).replace(/\|/g, "\\|")} | ${f.selector ?? ""} |`);
  lines.push("");
  if (r.notes?.length) {
    lines.push("## Notes", "");
    for (const note of r.notes) lines.push(`- ${note}`);
  }
  return lines.join("\n");
}

for (const r of reports) {
  console.log(textReport(r));
  console.log("");
}
if (opts.snapshot) {
  writeFileSync(path.resolve(opts.snapshot), JSON.stringify(payload.snapshots, null, 2));
  console.log(`Snapshot: ${path.resolve(opts.snapshot)}`);
}
if (opts.json) {
  writeFileSync(path.resolve(opts.json), JSON.stringify({ reports }, null, 2));
  console.log(`JSON report: ${path.resolve(opts.json)}`);
}
if (opts.markdown) {
  writeFileSync(path.resolve(opts.markdown), reports.map(markdownReport).join("\n\n"));
  console.log(`Markdown report: ${path.resolve(opts.markdown)}`);
}
const errors = reports.reduce((n, r) => n + r.summary.errors, 0);
const warnings = reports.reduce((n, r) => n + r.summary.warnings, 0);
process.exit(errors > 0 || (opts.failOnWarnings && warnings > 0) ? 1 : 0);
