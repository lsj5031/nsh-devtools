import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(repo, "bin", "nsh-devtools.mjs");
const fixture = path.join(repo, "packages", "nsh-uicheck", "fixtures", "demo-app");
const tmpRoots = [];

function tempDir(prefix) {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpRoots.push(dir);
  return dir;
}

function copyFixture() {
  const root = tempDir("nsh-devtools-lint-");
  const dir = path.join(root, "demo-app");
  cpSync(fixture, dir, { recursive: true });
  return dir;
}

function runCli(args, opts = {}) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: repo,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    timeout: 180_000,
    ...opts,
  });
}

after(() => {
  for (const dir of tmpRoots) rmSync(dir, { recursive: true, force: true });
});

test("lint reports rule outcomes on the fixture app", () => {
  const app = copyFixture();
  const out = tempDir("nsh-devtools-lint-out-");
  const jsonFile = path.join(out, "report.json");
  const mdFile = path.join(out, "report.md");
  const snapFile = path.join(out, "snapshot.json");

  const res = runCli(["lint", app, "--entry", "App.tsx", "--size", "420x320", "--scheme", "light", "--json", jsonFile, "--markdown", mdFile, "--snapshot", snapFile]);
  assert.equal(res.status, 1, `expected exit 1\n${res.stdout}\n${res.stderr}`);

  const report = JSON.parse(readFileSync(jsonFile, "utf8"));
  assert.equal(report.total.snapshots, 1);
  assert.equal(report.total.errors, 6);
  assert.equal(report.total.warnings, 7);
  assert.equal(report.total.infos, 1);

  const one = report.reports[0];
  assert.equal(one.source, "viewScan");
  assert.equal(one.screen, undefined);
  const find = (rule, severity) => one.findings.find((f) => f.rule === rule && f.severity === severity);

  assert.match(find("target-size", "error").message, /button "Tiny" is 14x14/);
  assert.match(find("target-size", "warning").message, /button "Small" is 20x20/);
  assert.match(find("unnamed-interactive", "error").message, /36x28 has no accessible name/);
  assert.match(find("off-window", "error").message, /spills outside the 420x320 window/);
  assert.match(find("contrast", "error").message, /2\.17:1/);
  assert.equal(one.findings.filter((f) => f.rule === "token-contrast" && f.severity === "error").length, 2);
  assert.ok(find("grid-spacing", "warning"));
  assert.ok(find("padding-symmetry", "warning"));
  assert.ok(find("near-misalignment", "warning"));
  assert.ok(find("sibling-overlap", "warning"));
  assert.ok(find("type-scale", "warning"));
  assert.ok(find("clipped", "info"));

  const snapshot = JSON.parse(readFileSync(snapFile, "utf8"));
  assert.equal(snapshot.length, 1);
  assert.equal(snapshot[0].source, "viewScan");
  assert.ok(snapshot[0].nodes.length > 10);

  const markdown = readFileSync(mdFile, "utf8");
  assert.match(markdown, /## nsh-devtools lint: demo-app/);
  assert.match(markdown, /\| error \| off-window \|/);
  assert.match(markdown, /\| warning \| grid-spacing \|/);

  assert.match(res.stdout, /total: 1 snapshot\(s\), 6 error\(s\), 7 warning\(s\), 1 info/);
  assert.equal(existsSync(path.join(app, ".nsh-devtools")), false, "staging dir is removed after a run");
});

test("lint flow script checks several screens and window sizes in one run", () => {
  const app = copyFixture();
  const out = tempDir("nsh-devtools-flow-out-");
  const flowFile = path.join(out, "flow.json");
  const jsonFile = path.join(out, "flow-report.json");
  writeFileSync(
    flowFile,
    JSON.stringify({
      entry: "App.tsx",
      sizes: [
        [420, 320],
        [360, 280],
      ],
      schemes: ["light"],
      settleMs: 20,
      config: { disable: ["token-contrast"] },
      screens: [
        { name: "initial", steps: [] },
        { name: "second-screen", steps: [{ wait: 5 }] },
      ],
    }),
  );

  const res = runCli(["lint", app, "--flow", flowFile, "--json", jsonFile, "--max", "0"]);
  assert.equal(res.status, 1, `expected exit 1\n${res.stdout}\n${res.stderr}`);
  const report = JSON.parse(readFileSync(jsonFile, "utf8"));
  assert.equal(report.total.snapshots, 4);
  assert.deepEqual(
    report.reports.map((r) => `${r.viewport.width}x${r.viewport.height}/${r.colorScheme}/${r.screen}`),
    ["420x320/light/initial", "420x320/light/second-screen", "360x280/light/initial", "360x280/light/second-screen"],
  );
  for (const r of report.reports) {
    assert.ok(r.summary.rulesSkipped.includes("token-contrast"));
    assert.equal(r.findings.some((f) => f.rule === "token-contrast"), false);
    assert.equal(r.summary.errors, r.viewport.width === 420 ? 4 : 3);
  }
  // --size and --scheme on the command line override the flow script.
  const override = runCli(["lint", app, "--flow", flowFile, "--size", "400x300", "--scheme", "both", "--json", jsonFile, "--max", "0"]);
  assert.equal(override.status, 1, `expected exit 1\n${override.stdout}\n${override.stderr}`);
  const overridden = JSON.parse(readFileSync(jsonFile, "utf8"));
  assert.deepEqual(
    overridden.reports.map((r) => `${r.viewport.width}x${r.viewport.height}/${r.colorScheme}/${r.screen}`),
    ["400x300/light/initial", "400x300/light/second-screen", "400x300/dark/initial", "400x300/dark/second-screen"],
  );
});
