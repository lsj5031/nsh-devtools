import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { lintUxSource } from "../packages/nsh-uicheck/src/ux.mjs";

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
  const dir = tempDir("nsh-devtools-ux-");
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content, "utf8");
  }
  return dir;
}

function rules(result) {
  return result.findings.map((finding) => `${finding.rule}: ${finding.file}:${finding.line}: ${finding.message}`);
}

after(() => {
  for (const dir of tmpRoots) rmSync(dir, { recursive: true, force: true });
});

// Real pre-fix snippet from CheekyPick r27 (reborn/review/pane.tsx, before 8682a60):
// the main stage image was inside <Each> keyed by index and mode, so a Fit/Full
// change remounted the native layer.
const preFixStage = `<View testID="photo-stage">
  <Each of={frames()} key={frame => \`\${frame.index}:\${frame.mode}\`}>
    {frame => (
      <View testID="current-frame" style={{ pointerEvents: "none" }}>
        <PhotoPixels frame={frame().frame} />
      </View>
    )}
  </Each>
</View>
`;

// Fixed shape from CheekyPick r31/r36 (reborn/review/pane.tsx): both stage layers
// stay mounted; only the loupe list is keyed, and only by frame.
const fixedStage = `function StageLayer(props: { frame: number }) {
  return <PhotoPixels frame={props.frame} />;
}
function MainStage() {
  return <>
    <View testID="previous-frame"><StageLayer frame={1} /></View>
    <View testID="current-frame"><StageLayer frame={2} /></View>
  </>;
}
function Loupe(props: { loupeLayers: () => { frame: number }[] }) {
  return <Each of={props.loupeLayers()} key={tile => tile.frame}>
    {tile => <LoupePixels frame={tile().frame} />}
  </Each>;
}
`;

test("ux-image-layer-key fires on a key that changes with mode or index and passes a frame-only key", () => {
  const bad = lintUxSource(appWith({ "Pane.tsx": preFixStage }));
  const layer = bad.findings.filter((finding) => finding.rule === "ux-image-layer-key");
  assert.equal(layer.length, 1, rules(bad).join("\n"));
  assert.match(layer[0].message, /keys on mode, index/);

  const badDirect = lintUxSource(appWith({ "Pane.tsx": `<PhotoPixels frame={frame} key={mode()} />\n` }));
  assert.equal(badDirect.findings.filter((finding) => finding.rule === "ux-image-layer-key").length, 1);

  const good = lintUxSource(appWith({ "Pane.tsx": fixedStage }));
  assert.equal(good.findings.filter((finding) => finding.rule === "ux-image-layer-key").length, 0, rules(good).join("\n"));
});

test("ux-main-focus-ring fires on an unconditional ring on the photo surface and passes a keyboard-only ring", () => {
  const bad = lintUxSource(appWith({
    "Pane.tsx": `<View testID="photo-preview" focusVisibleStyle={{ outlineWidth: 2, outlineColor: "#005fb8", outlineOffset: -2 }} />\n`,
  }));
  assert.equal(bad.findings.filter((finding) => finding.rule === "ux-main-focus-ring").length, 1, rules(bad).join("\n"));

  const unguarded = lintUxSource(appWith({
    "Pane.tsx": `<View testID="photo-preview" focusStyle={{ outlineWidth: 2 }} />\n`,
  }));
  assert.equal(unguarded.findings.filter((finding) => finding.rule === "ux-main-focus-ring").length, 1);

  const good = lintUxSource(appWith({
    "Pane.tsx": `<View testID="photo-preview" onPress={() => {}} />\n<View focusStyle={inputModality() === "keyboard" ? { outlineWidth: 2 } : null} />\n<PhotoPixels frame={1} />\n`,
  }));
  assert.equal(good.findings.filter((finding) => finding.rule === "ux-main-focus-ring").length, 0, rules(good).join("\n"));
});

test("ux-primary-hidden fires when Shortlist is in More filters and passes the visible layout", () => {
  // Real pre-fix CheekyPick r35 (reborn/review/model.ts).
  const badArray = lintUxSource(appWith({
    "model.ts": `export const moreFilters: Filter[] = ["shortlist", "disagree", "skipped"];\n`,
  }));
  assert.equal(badArray.findings.filter((finding) => finding.rule === "ux-primary-hidden").length, 1, rules(badArray).join("\n"));

  const badToggle = lintUxSource(appWith({
    "dialogs.tsx": `export function Filters() {
  return <View>
    <Tool label={moreExpanded() ? "Fewer filters" : "More filters"} onPress={() => moreExpanded.set(!moreExpanded())} />
    {moreExpanded() && <View><Tool label="Shortlist" id="filter-shortlist" /></View>}
  </View>;
}
`,
  }));
  assert.equal(badToggle.findings.filter((finding) => finding.rule === "ux-primary-hidden").length, 1, rules(badToggle).join("\n"));

  // Fixed CheekyPick r36 shape.
  const good = lintUxSource(appWith({
    "model.ts": `export const primaryFilters: Filter[] = ["all", "kept", "rejected", "needs_review"];
export const shortlistFilters: Filter[] = ["shortlist"];
export const moreFilters: Filter[] = ["disagree", "skipped"];
export const localFilters: Filter[] = ["suggested_reject", "check"];
`,
    "dialogs.tsx": `export function Filters() {
  return <View>
    {shortlistFilters.map(value => <Tool label={filterLabel(value)} id={"filter-" + value} />)}
    {moreExpanded() && <View>{moreFilters.map(value => <View><Tool label={filterLabel(value)} id={"filter-" + value} /></View>)}</View>}
  </View>;
}
`,
  }));
  assert.equal(good.findings.filter((finding) => finding.rule === "ux-primary-hidden").length, 0, rules(good).join("\n"));
});

test("ux-finding-gated fires when local analysis is shown only on conflict or hidden by an AI result", () => {
  // Real pre-fix CheekyPick r35/r34 snippets (reborn/review/guide.tsx).
  const bad = lintUxSource(appWith({
    "guide.tsx": `export function GuidedPanel() {
  const localReject = () => !s.aiResult() && s.suggestedReject(index());
  return <View>
    {(conflict() || localReject()) && <View testID="guided-local-line">
      <Text>Local analysis suggests Reject</Text>
    </View>}
  </View>;
}
`,
  }));
  const findings = bad.findings.filter((finding) => finding.rule === "ux-finding-gated");
  assert.equal(findings.length, 2, rules(bad).join("\n"));

  // Fixed CheekyPick r35 shape.
  const good = lintUxSource(appWith({
    "guide.tsx": `export function GuidedPanel() {
  const localReject = () => s.suggestedReject(index());
  const localRejects = () => s.filterPhotos("suggested_reject").length;
  return <View>
    {!s.aiResult() && !aiRunning() && <View testID="guided-no-ai">
      <Text>No AI shortlist yet</Text>
    </View>}
    {(!!localLine() || localRejects() > 0) && <View testID="guided-local-finding">
      {localRejects() > 0 && <Tool label={\`Local suggested reject (\${localRejects()})\`} id="guided-local-rejects" />}
    </View>}
  </View>;
}
`,
  }));
  assert.equal(good.findings.filter((finding) => finding.rule === "ux-finding-gated").length, 0, rules(good).join("\n"));
});

test("lint CLI includes ux findings in text output, JSON, markdown, and exit status", () => {
  const app = path.join(tempDir("nsh-devtools-ux-cli-"), "demo-app");
  cpSync(fixture, app, { recursive: true });
  writeFileSync(path.join(app, "ux-bad.tsx"), `export function Stage() {
  return <View testID="photo-preview" focusVisibleStyle={{ outlineWidth: 2 }} />;
}
`, "utf8");
  const out = tempDir("nsh-devtools-ux-out-");
  const jsonFile = path.join(out, "report.json");
  const mdFile = path.join(out, "report.md");
  const res = spawnSync(process.execPath, [cli, "lint", app, "--entry", "App.tsx", "--size", "420x320", "--scheme", "light", "--json", jsonFile, "--markdown", mdFile], {
    cwd: repo, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: 180_000,
  });
  assert.equal(res.status, 1, `expected exit 1\n${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /ux source: \d+ file\(s\), 1 error\(s\), 0 warning\(s\)/);
  assert.match(res.stdout, /ux-main-focus-ring: main photo surface sets focusVisibleStyle/);
  const report = JSON.parse(readFileSync(jsonFile, "utf8"));
  assert.equal(report.ux.summary.errors, 1);
  assert.equal(report.ux.findings[0].rule, "ux-main-focus-ring");
  assert.equal(report.ux.findings[0].file, "ux-bad.tsx");
  assert.match(readFileSync(mdFile, "utf8"), /## nsh-devtools ux lint/);
});
