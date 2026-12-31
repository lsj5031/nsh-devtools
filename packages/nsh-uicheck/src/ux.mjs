// Source UX lint: catches UI patterns that make a review screen flicker, hide
// controls, or hide findings. It scans app source directly, so it runs before
// and alongside the snapshot rules and the feedback rules.
// Project-specific names (stage testIDs, primary filters, gate tokens) live
// here in nsh-devtools and can be extended with a `ux` object in a lint
// flow/config file.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export const DEFAULT_UX_CONFIG = {
  stageImages: ["PhotoPixels", "LoupePixels"],
  stageTestIDs: ["photo-preview", "photo-stage"],
  ringProps: ["focusVisibleStyle", "focusStyle"],
  primaryFilterValues: ["shortlist", "suggested_reject", "check"],
  primaryFilterLabels: ["Shortlist", "Suggested reject", "Check"],
  hiddenFilterArrayPattern: "^(?:more|hidden|extra|secondary|advanced|collapsed|other)Filters$",
  toggleNamePattern: "more|fewer|expand|advanced|extra|hidden|toggle",
  // Regex fragments for conditions that hide a finding when another result exists.
  // "conflict()" is the old gated helper; "conflicts.includes(...)" is a real conflict note.
  findingGateTokens: ["conflict\\s*\\(", "aiResult\\s*\\("],
  findingTerms: ["local", "finding", "analysis", "suggested reject", "suggested_reject"],
  ignoreDirs: [
    "node_modules", ".git", ".nsh-devtools", ".nsh", "target", "dist", "tests", ".visual",
    "hack", "coverage", "fixtures", "__snapshots__",
  ],
};

export function uxConfig(overrides = {}) {
  const base = DEFAULT_UX_CONFIG;
  return {
    stageImages: overrides.stageImages ?? base.stageImages,
    stageTestIDs: overrides.stageTestIDs ?? base.stageTestIDs,
    ringProps: overrides.ringProps ?? base.ringProps,
    primaryFilterValues: overrides.primaryFilterValues ?? base.primaryFilterValues,
    primaryFilterLabels: overrides.primaryFilterLabels ?? base.primaryFilterLabels,
    hiddenFilterArrayPattern: overrides.hiddenFilterArrayPattern ?? base.hiddenFilterArrayPattern,
    toggleNamePattern: overrides.toggleNamePattern ?? base.toggleNamePattern,
    findingGateTokens: overrides.findingGateTokens ?? base.findingGateTokens,
    findingTerms: overrides.findingTerms ?? base.findingTerms,
    ignoreDirs: overrides.ignoreDirs ?? base.ignoreDirs,
  };
}

function listSources(dir, ignoreDirs, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory()) {
      if (ignoreDirs.includes(entry.name)) continue;
      listSources(path.join(dir, entry.name), ignoreDirs, out);
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !/\.d\.ts$/.test(entry.name) &&
      !/\.test\.(ts|tsx)$/.test(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function skipStringOrComment(text, i) {
  const ch = text[i], next = text[i + 1];
  if (ch === "/" && next === "/") {
    const end = text.indexOf("\n", i + 2);
    return end < 0 ? text.length : end;
  }
  if (ch === "/" && next === "*") {
    const end = text.indexOf("*/", i + 2);
    return end < 0 ? text.length : end + 2;
  }
  if (ch === '"' || ch === "'" || ch === "`") {
    let j = i + 1;
    while (j < text.length) {
      if (text[j] === "\\") { j += 2; continue; }
      if (text[j] === ch) return j + 1;
      if (ch === "`" && text[j] === "$" && text[j + 1] === "{") {
        let depth = 1;
        j += 2;
        while (j < text.length && depth > 0) {
          if (text[j] === "{") depth++;
          else if (text[j] === "}") depth--;
          else {
            const skipped = skipStringOrComment(text, j);
            if (skipped > j) { j = skipped; continue; }
          }
          j++;
        }
        continue;
      }
      j++;
    }
    return text.length;
  }
  return i;
}

function matchDelim(text, open, openCh = "{", closeCh = "}") {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const skipped = skipStringOrComment(text, i);
    if (skipped > i) { i = skipped - 1; continue; }
    if (text[i] === openCh) depth++;
    else if (text[i] === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function propValue(props, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*`, "m");
  const match = re.exec(props);
  if (!match) return null;
  const start = match.index + match[0].length;
  if (props[start] === "{") {
    const end = matchDelim(props, start);
    if (end < 0) return null;
    return { kind: "expr", text: props.slice(start + 1, end) };
  }
  if (props[start] === '"' || props[start] === "'") {
    const quote = props[start];
    const end = props.indexOf(quote, start + 1);
    if (end < 0) return null;
    return { kind: "string", text: props.slice(start + 1, end) };
  }
  return null;
}

/** Opening JSX tags with their raw prop text. */
function scanElements(source) {
  const elements = [];
  const re = /<([A-Z][A-Za-z0-9_.]*)/g;
  let match;
  while ((match = re.exec(source))) {
    const prev = source[match.index - 1] ?? "";
    if (/[A-Za-z0-9_$.)\]]/.test(prev)) continue;
    let j = re.lastIndex, brace = 0, quote = null;
    for (; j < source.length; j++) {
      const ch = source[j];
      if (quote) {
        if (ch === "\\") { j++; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
      if (ch === "{") brace++;
      else if (ch === "}") brace--;
      else if (ch === ">" && brace === 0) break;
    }
    if (j >= source.length) break;
    elements.push({
      tag: match[1],
      index: match.index,
      line: lineAt(source, match.index),
      props: source.slice(re.lastIndex, j),
      end: j,
    });
    re.lastIndex = j + 1;
  }
  return elements;
}

function makeFinding(file, source, index, rule, message) {
  return {
    rule,
    severity: "error",
    file,
    line: lineAt(source, index),
    message,
  };
}

function imageKeyProblem(expr) {
  if (!/[\s\S]/.test(expr)) return null;
  const forbidden = ["mode", "index", "selected", "target", "width", "height", "theme", "dialog", "filter", "state"];
  const hit = forbidden.filter((token) => new RegExp(`\\b${token}\\b`).test(expr));
  if (hit.length) return `keys on ${hit.join(", ")}`;
  if (!/\bframe\b/.test(expr)) return "does not key on the frame";
  return null;
}

function imageLayerKeyFindings(file, source, elements, config) {
  const findings = [];
  const stageRe = new RegExp(`<(?:${config.stageImages.join("|")})\\b`);
  for (const element of elements) {
    if (!config.stageImages.includes(element.tag) && element.tag !== "Each") continue;
    const key = propValue(element.props, "key");
    if (!key) continue;
    if (element.tag === "Each") {
      const close = source.indexOf("</Each>", element.end);
      const block = source.slice(element.end, close < 0 ? Math.min(source.length, element.end + 2000) : close);
      if (!stageRe.test(block)) continue;
    }
    const problem = imageKeyProblem(key.text);
    if (!problem) continue;
    findings.push(makeFinding(file, source, element.index, "ux-image-layer-key",
      `main photo layer key (${key.text.trim()}) ${problem}; leave it unkeyed or key it only on frame so a mode, overlay or state change never remounts the image`));
  }
  return findings;
}

function mainFocusRingFindings(file, source, elements, config) {
  const findings = [];
  const testIDRe = new RegExp(`testID\\s*=\\s*["'](?:${config.stageTestIDs.join("|")})["']`);
  for (const element of elements) {
    const isMain = config.stageImages.includes(element.tag) || testIDRe.test(element.props);
    if (!isMain) continue;
    for (const prop of config.ringProps) {
      const value = propValue(element.props, prop);
      if (!value) continue;
      if (prop === "focusVisibleStyle") {
        findings.push(makeFinding(file, source, element.index, "ux-main-focus-ring",
          `main photo surface sets ${prop}; remove it or gate the ring on keyboard input so a focus ring is not forced on the photo`));
        continue;
      }
      if (prop === "focusStyle" && !/inputModality|keyboard/.test(value.text)) {
        findings.push(makeFinding(file, source, element.index, "ux-main-focus-ring",
          `main photo surface sets ${prop} without a keyboard-input guard; gate it on inputModality() === "keyboard" or remove it`));
      }
    }
  }
  return findings;
}

function primaryHiddenFindings(file, source, config) {
  const findings = [];
  const hiddenName = new RegExp(config.hiddenFilterArrayPattern, "i");
  const primaryValues = new Set(config.primaryFilterValues);
  const arrayRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*\[([^\]]*)\]/g;
  let match;
  while ((match = arrayRe.exec(source))) {
    if (!hiddenName.test(match[1])) continue;
    const values = [...match[2].matchAll(/["']([^"']+)["']/g)].map((item) => item[1]);
    for (const value of values) {
      if (!primaryValues.has(value)) continue;
      findings.push(makeFinding(file, source, match.index, "ux-primary-hidden",
        `primary filter "${value}" sits in "${match[1]}", a collapsed filter list; keep primary filters visible by default`));
    }
  }

  const toggleRe = /\{\s*!*\s*([A-Za-z_$][\w$]*)\s*\(\s*\)\s*&&/g;
  const toggleName = new RegExp(config.toggleNamePattern, "i");
  const primaryLabels = config.primaryFilterLabels.map((label) => label.toLowerCase());
  while ((match = toggleRe.exec(source))) {
    if (!toggleName.test(match[1])) continue;
    const brace = source.indexOf("{", match.index);
    const end = matchDelim(source, brace);
    if (end < 0) continue;
    const block = source.slice(brace, end + 1);
    const literalRe = /(?:label|id)\s*=\s*["']([^"']*)["']/g;
    let literal;
    while ((literal = literalRe.exec(block))) {
      const text = literal[1].toLowerCase();
      const primary = primaryLabels.some((label) => text === label || text.startsWith(label + " ")) ||
        config.primaryFilterValues.some((value) => text === `filter-${value}` || text === value);
      if (!primary) continue;
      findings.push(makeFinding(file, source, match.index, "ux-primary-hidden",
        `primary control "${literal[1]}" is shown only when ${match[1]}() is open; keep it visible without a collapsed section`));
      break;
    }
  }
  return findings;
}

function findingGatedFindings(file, source, config) {
  const findings = [];
  const gateTokens = config.findingGateTokens;
  const termRe = new RegExp(config.findingTerms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i");
  const gateRe = new RegExp(gateTokens.join("|"));
  const conditionRe = /\{([^{}\n]*&&)/g;
  let match;
  while ((match = conditionRe.exec(source))) {
    const condition = match[1];
    if (!gateRe.test(condition)) continue;
    const brace = source.indexOf("{", match.index);
    const end = matchDelim(source, brace);
    if (end < 0) continue;
    const block = source.slice(brace, end + 1);
    if (!termRe.test(block)) continue;
    findings.push(makeFinding(file, source, match.index, "ux-finding-gated",
      `analysis finding is gated on "${condition.replace(/&&\s*$/, "").trim()}"; show local findings and AI results side by side instead of hiding one when the other exists`));
  }

  const hideRe = /=>\s*!\s*[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\.aiResult\(\)\s*&&/g;
  while ((match = hideRe.exec(source))) {
    findings.push(makeFinding(file, source, match.index, "ux-finding-gated",
      "a local finding is switched off whenever an AI result exists; show both results together"));
  }
  return findings;
}

export function lintUxSource(appDir, overrides = {}) {
  const config = uxConfig(overrides);
  const files = listSources(appDir, config.ignoreDirs);
  const findings = [];
  for (const absolute of files) {
    let source;
    try { source = readFileSync(absolute, "utf8"); } catch { continue; }
    const file = path.relative(appDir, absolute).replace(/\\/g, "/");
    const elements = scanElements(source);
    findings.push(...imageLayerKeyFindings(file, source, elements, config));
    findings.push(...mainFocusRingFindings(file, source, elements, config));
    findings.push(...primaryHiddenFindings(file, source, config));
    findings.push(...findingGatedFindings(file, source, config));
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return {
    files: files.length,
    findings,
    summary: {
      files: files.length,
      errors: findings.filter((finding) => finding.severity === "error").length,
      warnings: findings.filter((finding) => finding.severity === "warning").length,
    },
  };
}
