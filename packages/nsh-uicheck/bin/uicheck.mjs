#!/usr/bin/env node
// Lint subcommand: stages the rule engine and collectors into
// <app>/.nsh-devtools/lint, runs them inside `nsh test`, prints findings and
// exits non-zero on errors.
//
// Run through the unified CLI:
//   nsh-devtools lint <app-dir> [--flow <flow.json>] [options]

import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lintFeedbackSource } from "../src/feedback.mjs";
import { lintUxSource } from "../src/ux.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, "..");
const srcDir = path.join(pkgRoot, "src");
const MARKER = "@@UICHECK_REPORT@@";

function usage(code = 0) {
  console.log(`nsh-devtools lint: UI linter for nsh apps

  nsh-devtools lint <app-dir> [options]

  Flow mode:
    --flow <file>         JSON flow script: entry, waitFor, sizes, schemes, screens
    --entry <rel>         entry TSX opened by open() (default App.tsx)
    --size <WxH>          viewport size; repeatable (default 1040x720)
    --scheme <s>          dark | light | both (default dark)
    --wait-for <sel>      wait for this selector after opening
    --press <sel>         press this selector before the screen is linted (simple mode, repeatable)

  Other options:
    --target <t>          windows | web (run on a real nsh host); omit for headless
    --platform <p>        platform the headless app believes it runs on (default windows)
    --source <s>          auto | hybrid | layoutTree | viewScan (default auto: hybrid when nsh has layoutTree)
    --settle <ms>         wait after steps before collecting a snapshot (default 200)
    --config <file>       JSON file with UicheckConfig overrides
    --tokens <file>       theme.json for token colors (default <app>/theme.json if present)
    --snapshot <file>     write the collected snapshot(s) as JSON
    --json <file>         write the full JSON report(s)
    --markdown <file>     write a markdown report
    --max <n>             max findings printed per report (default 80)
    --verbose             print notes
    --fail-on-warnings    exit non-zero on warnings too
    --keep                keep <app>/.nsh-devtools
`);
  process.exit(code);
}

function fail(message, code = 2) {
  console.error(message);
  return code;
}

function fmtText(report, opts) {
  const lines = [];
  const s = report.summary;
  const screen = report.screen ? `  [${report.screen}]` : "";
  lines.push(`nsh-devtools lint  ${report.app}  ${report.viewport.width}x${report.viewport.height}  ${report.colorScheme}  (${report.platform})${screen}`);
  lines.push(`${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} info  |  ${s.nodes} views  |  ${s.rulesRun} rules  |  source ${report.source}`);
  const shown = report.findings.slice(0, opts.max);
  let lastRule = "";
  for (const f of shown) {
    if (f.rule !== lastRule) {
      lines.push("");
      lastRule = f.rule;
    }
    lines.push(`  ${f.severity.toUpperCase().padEnd(7)} ${f.rule}: ${f.message}${f.selector ? ` [${f.selector}]` : ""}`);
  }
  if (report.findings.length > shown.length) {
    lines.push("");
    lines.push(`  ... ${report.findings.length - shown.length} more finding(s) (raise --max or use --json)`);
  }
  if (opts.verbose && report.notes?.length) {
    lines.push("");
    lines.push("Notes:");
    for (const note of report.notes) lines.push(`  - ${note}`);
  }
  return lines.join("\n");
}

function fmtMarkdown(report) {
  const s = report.summary;
  const title = report.screen ? `${report.app} / ${report.screen}` : report.app;
  const lines = [
    `## nsh-devtools lint: ${title}`,
    "",
    `- Screen: ${report.viewport.width}x${report.viewport.height}, ${report.colorScheme}, ${report.platform}${report.screen ? `, screen ${report.screen}` : ""}`,
    `- Source: ${report.source}`,
    `- Result: ${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} info, ${s.nodes} views, ${s.rulesRun} rules`,
    "",
    "| Severity | Rule | Message | Selector |",
    "|---|---|---|---|",
  ];
  for (const f of report.findings) lines.push(`| ${f.severity} | ${f.rule} | ${String(f.message).replace(/\|/g, "\\|")} | ${f.selector ?? ""} |`);
  lines.push("");
  if (report.notes?.length) {
    lines.push("### Notes", "");
    for (const note of report.notes) lines.push(`- ${note}`);
    lines.push("");
  }
  return lines.join("\n");
}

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

function parseSize(text) {
  const m = String(text).match(/^(\d+)x(\d+)$/);
  if (!m) return null;
  return { width: parseInt(m[1], 10), height: parseInt(m[2], 10) };
}

export async function runLint(argv, meta = {}) {
  const binName = meta.binName ?? "nsh-devtools lint";
  const help = argv.includes("--help") || argv.includes("-h");
  if (help) {
    usage(0);
  }
  if (argv.length === 0) {
    console.error(`${binName}: missing app directory (use --help for usage)`);
    return 2;
  }

  let appDir = null;
  const cli = {
    flow: null,
    entry: null,
    sizes: [],
    scheme: null,
    target: null,
    platform: "windows",
    waitFor: null,
    presses: [],
    config: null,
    tokens: undefined,
    snapshot: null,
    json: null,
    markdown: null,
    max: 80,
    verbose: false,
    failOnWarnings: false,
    keep: false,
    source: "auto",
    settle: 200,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}`);
      return v;
    };
    try {
      if (arg === "--flow") cli.flow = next();
      else if (arg === "--entry") cli.entry = next();
      else if (arg === "--size") cli.sizes.push(next());
      else if (arg === "--scheme") cli.scheme = next();
      else if (arg === "--target") cli.target = next();
      else if (arg === "--platform") cli.platform = next();
      else if (arg === "--wait-for") cli.waitFor = next();
      else if (arg === "--press") cli.presses.push(next());
      else if (arg === "--config") cli.config = next();
      else if (arg === "--tokens") cli.tokens = next();
      else if (arg === "--source") cli.source = next();
      else if (arg === "--settle") cli.settle = parseInt(next(), 10);
      else if (arg === "--snapshot") cli.snapshot = next();
      else if (arg === "--json") cli.json = next();
      else if (arg === "--markdown") cli.markdown = next();
      else if (arg === "--max") cli.max = parseInt(next(), 10);
      else if (arg === "--verbose") cli.verbose = true;
      else if (arg === "--fail-on-warnings") cli.failOnWarnings = true;
      else if (arg === "--keep") cli.keep = true;
      else if (arg.startsWith("--")) return fail(`${binName}: unknown option ${arg}`);
      else if (!appDir) appDir = arg;
      else return fail(`${binName}: unexpected argument ${arg}`);
    } catch (error) {
      return fail(`${binName}: ${String(error.message ?? error)}`);
    }
  }
  if (!appDir) return fail(`${binName}: missing app directory`);
  appDir = path.resolve(appDir);
  if (!existsSync(path.join(appDir, "nsh.json"))) return fail(`${binName}: not an nsh app (no nsh.json): ${appDir}`);

  let flow = {};
  if (cli.flow) {
    const flowPath = path.resolve(cli.flow);
    if (!existsSync(flowPath)) return fail(`${binName}: flow script not found: ${flowPath}`);
    try {
      flow = JSON.parse(readFileSync(flowPath, "utf8"));
    } catch (error) {
      return fail(`${binName}: bad flow script ${flowPath}: ${String(error.message ?? error)}`);
    }
  }

  const entry = cli.entry ?? flow.entry ?? "App.tsx";
  if (!existsSync(path.join(appDir, entry))) return fail(`${binName}: entry not found: ${entry}`);

  let sizes;
  if (cli.sizes.length) {
    sizes = cli.sizes.map(parseSize);
    if (sizes.some((s) => !s)) return fail(`${binName}: bad --size (want WxH)`);
  } else if (Array.isArray(flow.sizes) && flow.sizes.length) {
    sizes = flow.sizes.map((item) => (Array.isArray(item) ? parseSize(`${item[0]}x${item[1]}`) : typeof item === "string" ? parseSize(item) : parseSize(`${item?.width}x${item?.height}`)));
    if (sizes.some((s) => !s)) return fail(`${binName}: bad flow sizes (want [[W,H], ...])`);
  } else {
    sizes = [{ width: 1040, height: 720 }];
  }

  let schemes;
  if (cli.scheme !== null) schemes = cli.scheme === "both" ? ["light", "dark"] : [cli.scheme];
  else if (Array.isArray(flow.schemes) && flow.schemes.length) schemes = [...flow.schemes];
  else if (typeof flow.scheme === "string") schemes = flow.scheme === "both" ? ["light", "dark"] : [flow.scheme];
  else schemes = ["dark"];
  if (schemes.some((s) => s !== "light" && s !== "dark")) return fail(`${binName}: bad scheme (want dark, light or both)`);

  if (cli.source !== "auto" && cli.source !== "hybrid" && cli.source !== "layoutTree" && cli.source !== "viewScan") return fail(`${binName}: bad --source ${cli.source} (want auto, hybrid, layoutTree or viewScan)`);
  if (!Number.isFinite(cli.settle) || cli.settle < 0) return fail(`${binName}: bad --settle ${cli.settle}`);

  let screens;
  if (Array.isArray(flow.screens) && flow.screens.length) {
    if (cli.presses.length) return fail(`${binName}: --press cannot be combined with a flow script that defines screens; put presses in screen steps`);
    try {
      screens = flow.screens.map((screen, index) => {
        if (!screen || typeof screen !== "object") throw new Error(`screen ${index + 1} is not an object`);
        if (screen.steps !== undefined && !Array.isArray(screen.steps)) throw new Error(`screen ${screen.name ?? index + 1}: steps must be an array`);
        return {
          name: String(screen.name ?? `screen-${index + 1}`),
          steps: screen.steps ?? [],
          settleMs: typeof screen.settleMs === "number" ? screen.settleMs : undefined,
        };
      });
    } catch (error) {
      return fail(`${binName}: bad flow script: ${String(error.message ?? error)}`);
    }
  } else if (Array.isArray(flow.steps)) {
    screens = [{ name: flow.name ?? undefined, steps: flow.steps, settleMs: typeof flow.settleMs === "number" ? flow.settleMs : undefined }];
  } else {
    screens = [{ name: undefined, steps: cli.presses.map((press) => ({ press })), settleMs: undefined }];
  }

  const waitFor = cli.waitFor ?? flow.waitFor ?? null;

  let extraConfig = {};
  const configSources = [];
  if (flow.config && typeof flow.config === "object") configSources.push(flow.config);
  if (cli.config) {
    try {
      configSources.push(JSON.parse(readFileSync(path.resolve(cli.config), "utf8")));
    } catch (error) {
      return fail(`${binName}: bad --config ${cli.config}: ${String(error.message ?? error)}`);
    }
  }
  for (const source of configSources) extraConfig = { ...extraConfig, ...source };
  const themeFile = cli.tokens === undefined ? path.join(appDir, "theme.json") : cli.tokens;
  const tokens = resolveThemeTokens(themeFile);
  const config = { ...extraConfig };
  if (tokens && !config.tokens) config.tokens = tokens;

  const cases = [];
  for (const scheme of schemes) {
    for (const size of sizes) {
      cases.push({
        width: size.width,
        height: size.height,
        colorScheme: scheme,
        waitFor,
        screens,
      });
    }
  }

  // --- stage helper inside the app -----------------------------------------
  const rootStage = path.join(appDir, ".nsh-devtools");
  const stageDir = path.join(rootStage, "lint");
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(path.join(stageDir, "src"), { recursive: true });
  for (const file of readdirSync(srcDir)) {
    if (file.endsWith(".ts")) copyFileSync(path.join(srcDir, file), path.join(stageDir, "src", file));
  }

  function relEntry() {
    return path.relative(stageDir, path.resolve(appDir, entry)).replace(/\\/g, "/");
  }

  writeFileSync(
    path.join(stageDir, "generated.ts"),
    `// Generated by nsh-devtools lint.
export const APP = ${JSON.stringify(path.basename(appDir))};
export const ENTRY = ${JSON.stringify(relEntry())};
export const PLATFORM = ${JSON.stringify(cli.platform)};
export const TARGET = ${JSON.stringify(cli.target)};
export const SOURCE = ${JSON.stringify(cli.source)};
export const SETTLE_MS = ${JSON.stringify(cli.settle)};
export const CONFIG: any = ${JSON.stringify(config)};
export const WANT_SNAPSHOT = ${JSON.stringify(!!cli.snapshot)};
export const CASES: any = ${JSON.stringify(cases)};
`,
  );

  writeFileSync(
    path.join(stageDir, "run.test.tsx"),
    `// Generated by nsh-devtools lint: runs inside \`nsh test\`.
import { test, open } from "nsh/test";
import { collectSnapshot, lint, runSteps } from "./src/index";
import { APP, ENTRY, PLATFORM, TARGET, SOURCE, SETTLE_MS, CONFIG, CASES, WANT_SNAPSHOT } from "./generated";

test("lint", async () => {
  const reports: any[] = [];
  const snapshots: any[] = [];
  for (const c of CASES) {
    const app = TARGET
      ? await open(ENTRY)
      : await open(ENTRY, { platform: PLATFORM as any, width: c.width, height: c.height, colorScheme: c.colorScheme as any });
    try {
      if (c.waitFor) await app.waitFor(c.waitFor, { timeout: 120_000 });
      if (TARGET) {
        await app.setViewport(c.width, c.height);
        await app.setColorScheme(c.colorScheme as any);
      }
      for (const screen of c.screens) {
        await runSteps(app, screen.steps);
        await app.wait(screen.settleMs ?? SETTLE_MS);
        const snap = await collectSnapshot(app, {
          app: APP,
          entry: ENTRY,
          platform: PLATFORM,
          colorScheme: c.colorScheme,
          viewport: { width: c.width, height: c.height },
          screen: screen.name ?? undefined,
          source: SOURCE as any,
        });
        snapshots.push(snap);
        reports.push(lint(snap, CONFIG));
      }
    } finally {
      try { app.dispose(); } catch {}
    }
  }
  const ascii = (value: unknown) => Array.from(JSON.stringify(value)).map((ch) => ch.charCodeAt(0) > 127 ? String.fromCharCode(92) + "u" + ch.charCodeAt(0).toString(16).padStart(4, "0") : ch).join("");
  console.log("${MARKER}" + ascii({ reports, snapshots: WANT_SNAPSHOT ? snapshots : undefined }));
}, 1_200_000);
`,
  );

  // --- run nsh test ---------------------------------------------------------
  const args = ["test", ".nsh-devtools/lint/run.test.tsx"];
  if (cli.target) args.push("--target", cli.target);
  const result = spawnSync("nsh", args, { cwd: appDir, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 64 * 1024 * 1024 });
  const combined = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  const markerLine = combined.split(/\r?\n/).find((line) => line.includes(MARKER));

  if (!cli.keep) {
    rmSync(stageDir, { recursive: true, force: true });
    try {
      if (existsSync(rootStage) && readdirSync(rootStage).length === 0) rmSync(rootStage, { recursive: true, force: true });
    } catch {}
  }

  if (!markerLine) {
    console.error(`${binName}: no report from nsh test. Output follows:`);
    console.error(combined.trim());
    if (result.error) console.error(String(result.error));
    return result.status && result.status !== 0 ? result.status : 1;
  }

  const payload = JSON.parse(markerLine.slice(markerLine.indexOf(MARKER) + MARKER.length));
  const reports = payload.reports;
  for (const report of reports) {
    console.log(fmtText(report, cli));
    console.log("");
  }
  const errors = reports.reduce((n, r) => n + r.summary.errors, 0);
  const warnings = reports.reduce((n, r) => n + r.summary.warnings, 0);
  const infos = reports.reduce((n, r) => n + r.summary.infos, 0);
  console.log(`total: ${reports.length} snapshot(s), ${errors} error(s), ${warnings} warning(s), ${infos} info`);
  // Source feedback rules scan the app before it runs, so swallowed failures, silent slow
  // commands, missing retry resets, and unguarded slow buttons are caught even without a screen.
  const feedback = lintFeedbackSource(appDir, config.feedback ?? {});
  console.log(`feedback source: ${feedback.summary.files} file(s), ${feedback.summary.errors} error(s), ${feedback.summary.warnings} warning(s)`);
  for (const finding of feedback.findings.slice(0, cli.max)) {
    console.log(`  ${finding.severity.toUpperCase().padEnd(7)} ${finding.rule}: ${finding.message} [${finding.file}:${finding.line}]`);
  }
  if (feedback.findings.length > cli.max) {
    console.log(`  ... ${feedback.findings.length - cli.max} more feedback finding(s)`);
  }
  // Source UX rules catch main-stage remounts, forced focus rings, hidden primary filters
  // and gated analysis findings before a screen is even opened.
  const ux = lintUxSource(appDir, config.ux ?? {});
  console.log(`ux source: ${ux.summary.files} file(s), ${ux.summary.errors} error(s), ${ux.summary.warnings} warning(s)`);
  for (const finding of ux.findings.slice(0, cli.max)) {
    console.log(`  ${finding.severity.toUpperCase().padEnd(7)} ${finding.rule}: ${finding.message} [${finding.file}:${finding.line}]`);
  }
  if (ux.findings.length > cli.max) {
    console.log(`  ... ${ux.findings.length - cli.max} more ux finding(s)`);
  }
  if (cli.snapshot) {
    writeFileSync(path.resolve(cli.snapshot), JSON.stringify(payload.snapshots, null, 2));
    console.log(`Snapshot: ${path.resolve(cli.snapshot)}`);
  }
  if (cli.json) {
    writeFileSync(path.resolve(cli.json), JSON.stringify({ reports, total: { snapshots: reports.length, errors, warnings, infos }, feedback, ux }, null, 2));
    console.log(`JSON report: ${path.resolve(cli.json)}`);
  }
  if (cli.markdown) {
    const feedbackMd = feedback.findings.length ? ["", "## nsh-devtools feedback lint", "", "| Severity | Rule | File | Line | Message |", "|---|---|---|---|---|",
      ...feedback.findings.map(f => `| ${f.severity} | ${f.rule} | ${f.file} | ${f.line} | ${String(f.message).replace(/\|/g, "\\|")} |`), ""].join("\n") : "";
    const uxMd = ux.findings.length ? ["", "## nsh-devtools ux lint", "", "| Severity | Rule | File | Line | Message |", "|---|---|---|---|---|",
      ...ux.findings.map(f => `| ${f.severity} | ${f.rule} | ${f.file} | ${f.line} | ${String(f.message).replace(/\|/g, "\\|")} |`), ""].join("\n") : "";
    writeFileSync(path.resolve(cli.markdown), reports.map(fmtMarkdown).join("\n") + feedbackMd + uxMd);
    console.log(`Markdown report: ${path.resolve(cli.markdown)}`);
  }
  const allErrors = errors + feedback.summary.errors + ux.summary.errors;
  const allWarnings = warnings + feedback.summary.warnings + ux.summary.warnings;
  return allErrors > 0 || (cli.failOnWarnings && allWarnings > 0) ? 1 : 0;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  runLint(process.argv.slice(2)).then((code) => process.exit(code));
}
