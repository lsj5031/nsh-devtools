import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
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
  const dir = tempDir("nsh-devtools-render-");
  cpSync(fixture, dir, { recursive: true });
  return dir;
}

function runCli(args) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: repo,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    timeout: 180_000,
  });
}

after(() => {
  for (const dir of tmpRoots) rmSync(dir, { recursive: true, force: true });
});

test("screenshots and record produce images and encoded video on the web target", () => {
  const app = copyFixture();
  const shotsDir = tempDir("nsh-devtools-shots-");
  const shots = runCli(["screenshots", app, "--script", path.join(repo, "examples/render/demo-web-screenshots.json"), "--out", shotsDir, "--target", "web"]);
  assert.equal(shots.status, 0, `screenshots failed\n${shots.stdout}\n${shots.stderr}`);

  for (const [name, width, height] of [
    ["home-420x320-light.png", 420, 320],
    ["home-360x280-light.png", 360, 280],
  ]) {
    const file = path.join(shotsDir, name);
    assert.ok(existsSync(file), `${name} missing`);
    const png = readFileSync(file);
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
  }

  const recDir = tempDir("nsh-devtools-rec-");
  const rec = runCli(["record", app, "--script", path.join(repo, "examples/render/demo-web-record.json"), "--out", recDir, "--target", "web", "--format", "all"]);
  assert.equal(rec.status, 0, `record failed\n${rec.stdout}\n${rec.stderr}`);

  const manifest = JSON.parse(readFileSync(path.join(recDir, "manifest.json"), "utf8"));
  assert.equal(manifest.fps, 8);
  assert.equal(manifest.frameMs, 125);
  assert.equal(manifest.target, "web");
  assert.ok(["paused", "wall"].includes(manifest.mode));
  assert.ok(manifest.frames.length >= 2, `expected at least 2 frames, got ${manifest.frames.length}`);
  for (const frame of manifest.frames) {
    assert.ok(existsSync(path.join(recDir, "frames", frame.file)), `${frame.file} missing`);
  }
  const mp4 = path.join(recDir, "recording.mp4");
  const gif = path.join(recDir, "recording.gif");
  assert.ok(existsSync(mp4), "recording.mp4 missing");
  assert.ok(existsSync(gif), "recording.gif missing");
  assert.equal(readFileSync(mp4).subarray(4, 8).toString(), "ftyp");
  assert.ok(statSync(mp4).size > 1000);
  assert.equal(readFileSync(gif).subarray(0, 3).toString(), "GIF");
  assert.ok(statSync(gif).size > 1000);

  // --fps is a flag and reaches the manifest.
  const fpsDir = tempDir("nsh-devtools-fps-");
  const fpsRun = runCli(["record", app, "--script", path.join(repo, "examples/render/demo-web-record.json"), "--out", fpsDir, "--target", "web", "--format", "frames", "--fps", "4"]);
  assert.equal(fpsRun.status, 0, `record --fps failed\n${fpsRun.stdout}\n${fpsRun.stderr}`);
  const fpsManifest = JSON.parse(readFileSync(path.join(fpsDir, "manifest.json"), "utf8"));
  assert.equal(fpsManifest.fps, 4);
  assert.equal(fpsManifest.frameMs, 250);
});
