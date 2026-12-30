import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { lintFeedbackSource } from "../packages/nsh-uicheck/src/feedback.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(repo, "bin", "nsh-devtools.mjs");
const fixture = path.join(repo, "packages", "nsh-uicheck", "fixtures", "demo-app");
const tmpRoots = [];

function tempDir(prefix) {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpRoots.push(dir);
  return dir;
}

function appWith(files) {
  const dir = tempDir("nsh-devtools-feedback-");
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content, "utf8");
  }
  return dir;
}

function rules(result) {
  return result.findings.map((finding) => `${finding.rule}: ${finding.file}: ${finding.message}`);
}

after(() => {
  for (const dir of tmpRoots) rmSync(dir, { recursive: true, force: true });
});

test("feedback-swallowed-error fires on a silent failure and passes a surfaced one", () => {
  const bad = lintFeedbackSource(appWith({
    "App.tsx": `function collect(risky: () => void) {
  try { risky(); } catch { skipped.push(1); }
  void Promise.resolve().catch(() => skipped.push(2));
}
`,
  }));
  assert.equal(bad.findings.filter((f) => f.rule === "feedback-swallowed-error").length, 2, rules(bad).join("\n"));

  const good = lintFeedbackSource(appWith({
    "App.tsx": `const error = { set(_value: string) {} };
const skipped: number[] = [];
function collect(risky: () => void) {
  try { risky(); } catch (cause) { error.set(String(cause)); }
  void Promise.resolve().catch((cause) => error.set(String(cause)));
}
`,
  }));
  assert.equal(good.findings.filter((f) => f.rule === "feedback-swallowed-error").length, 0, rules(good).join("\n"));
});

test("feedback-async-busy fires when an await has no busy state or never clears it", () => {
  const bad = lintFeedbackSource(appWith({
    "session.ts": `const list = { set(_value: unknown) {} };
export async function save() {
  const value = await load();
  list.set(value);
}
export async function leak() {
  loading.set(true);
  const value = await load();
  list.set(value);
}
`,
  }));
  const busy = bad.findings.filter((f) => f.rule === "feedback-async-busy");
  assert.equal(busy.length, 2, rules(bad).join("\n"));
  assert.match(busy.map((f) => f.message).join("\n"), /save\(\) awaits without setting/);
  assert.match(busy.map((f) => f.message).join("\n"), /leak\(\) sets a busy state but never clears/);

  const good = lintFeedbackSource(appWith({
    "session.ts": `export async function save() {
  loading.set(true);
  try { await saveToDisk(); } finally { loading.set(false); }
}
`,
  }));
  assert.equal(good.findings.filter((f) => f.rule === "feedback-async-busy").length, 0, rules(good).join("\n"));
});

test("feedback-slow-command fires when a slow command has no pending state nearby", () => {
  const bad = lintFeedbackSource(appWith({
    "session.ts": `export function retryNow() {
  send("retry");
}
`,
  }));
  assert.equal(bad.findings.filter((f) => f.rule === "feedback-slow-command").length, 1, rules(bad).join("\n"));

  const good = lintFeedbackSource(appWith({
    "session.ts": `export function retryNow() {
  saving.set(true);
  send("retry");
}
export function quickNote() {
  send("welcome_seen");
}
`,
  }));
  assert.equal(good.findings.filter((f) => f.rule === "feedback-slow-command").length, 0, rules(good).join("\n"));
});

test("feedback-retry-reset fires when a Retry button does not clear failed state or set busy", () => {
  const bad = lintFeedbackSource(appWith({
    "Panel.tsx": `function retry() { attempts += 1; }
export function Panel() {
  return <Tool label="Retry save" disabled={busy()} onPress={() => retry()} />;
}
`,
  }));
  assert.equal(bad.findings.filter((f) => f.rule === "feedback-retry-reset").length, 1, rules(bad).join("\n"));

  const good = lintFeedbackSource(appWith({
    "Panel.tsx": `function retry() { error.set(""); saving.set(true); }
function retryExternal() { error.set(""); }
export function Panel() {
  return <View>
    <Tool label="Retry save" disabled={saving()} onPress={() => retry()} />
    <Tool label="Retry photo" disabled={busy()} onPress={retryExternal} />
    <Tool label="Retry photo" onPress={props.onRetry} />
  </View>;
}
`,
  }));
  assert.equal(good.findings.filter((f) => f.rule === "feedback-retry-reset").length, 0, rules(good).join("\n"));
});

test("feedback-slow-button fires when a slow handler has no disabled state", () => {
  const bad = lintFeedbackSource(appWith({
    "Panel.tsx": `function exportNow() { starting.set(true); send("export"); }
export function Panel() {
  return <Tool label="Export keeps…" onPress={() => exportNow()} />;
}
`,
  }));
  assert.equal(bad.findings.filter((f) => f.rule === "feedback-slow-button").length, 1, rules(bad).join("\n"));

  const good = lintFeedbackSource(appWith({
    "Panel.tsx": `function exportNow() { starting.set(true); send("export"); }
export function Panel() {
  return <Tool label="Export keeps…" disabled={starting()} onPress={() => exportNow()} />;
}
`,
  }));
  assert.equal(good.findings.filter((f) => f.rule === "feedback-slow-button").length, 0, rules(good).join("\n"));
});

test("lint CLI includes feedback findings in text output, JSON, and exit status", () => {
  const app = path.join(tempDir("nsh-devtools-feedback-cli-"), "demo-app");
  cpSync(fixture, app, { recursive: true });
  writeFileSync(path.join(app, "feedback-bad.ts"), `declare function risky(): void;
const skipped: number[] = [];
export function collect() {
  try { risky(); } catch { skipped.push(1); }
}
`, "utf8");
  const out = tempDir("nsh-devtools-feedback-out-");
  const jsonFile = path.join(out, "report.json");
  const res = spawnSync(process.execPath, [cli, "lint", app, "--entry", "App.tsx", "--size", "420x320", "--scheme", "light", "--json", jsonFile], {
    cwd: repo, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: 180_000,
  });
  assert.equal(res.status, 1, `expected exit 1\n${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /feedback source: \d+ file\(s\), 1 error\(s\), 0 warning\(s\)/);
  assert.match(res.stdout, /feedback-swallowed-error: catch block swallows/);
  const report = JSON.parse(readFileSync(jsonFile, "utf8"));
  assert.equal(report.feedback.summary.errors, 1);
  assert.equal(report.feedback.findings[0].rule, "feedback-swallowed-error");
  assert.equal(report.feedback.findings[0].file, "feedback-bad.ts");
  // Snapshot totals keep their existing shape for callers.
  assert.equal(report.total.snapshots, 1);
  assert.equal(report.total.errors, 6);
});
