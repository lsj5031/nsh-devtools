// Source feedback lint: catches actions whose failure, wait, or completion the user never sees.
// These rules scan app source directly, so they run before and alongside the snapshot rules.
// Project-specific names (slow commands, pending/reset state names) live here, in nsh-devtools,
// and can be extended with a `feedback` object in a lint flow/config file.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

export const DEFAULT_FEEDBACK_CONFIG = {
  slowCommands: [
    "session", "sessions", "history", "prepare_batch_choice", "apply_batch_choice",
    "decide", "decide_group", "flag", "undo", "review", "analysis", "audit",
    "retry", "export", "cancel_export", "recycle", "delete_rejects", "quit", "ai_review",
  ],
  pending:
    "loading|pending|pendingAction|busy|saving|retrying|preparing|preparingBulk|starting|cancelling|operation|progress|modalNative|closing|recycleSubmission|queuedFeedback|historyLoading|sessionsLoading|analysisAction|auditPending|exportStarting|exportCancelling|preferenceSaving|copyBusy|aiCancelling|aiOperation|resuming|preferenceError|bulkConfirmation",
  reset:
    "error|fail|problem|notice|message|phase|plan|progress|operation|result|loading|pending|pendingAction|busy|saving|retrying|preparing|preparingBulk|starting|cancelling|historyLoading|sessionsLoading|analysisAction|auditPending|exportStarting|exportCancelling|preferenceSaving|copyBusy|queuedFeedback|aiPlan|aiError|aiProgress|aiOperation|resuming|preferenceError|bulkConfirmation",
  ignoreDirs: [
    "node_modules", ".git", ".nsh-devtools", ".nsh", "target", "dist", "tests", ".visual",
    "hack", "coverage", "fixtures", "__snapshots__",
  ],
};

export function feedbackConfig(overrides = {}) {
  const base = DEFAULT_FEEDBACK_CONFIG;
  return {
    slowCommands: overrides.slowCommands ?? base.slowCommands,
    pending: overrides.pending ?? base.pending,
    reset: overrides.reset ?? base.reset,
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
        // Skip a template expression, keeping its nested braces and strings balanced.
        let depth = 1;
        j += 2;
        while (j < text.length && depth > 0) {
          if (text[j] === "{" ) depth++;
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

function extractFunctions(file, source) {
  const fns = [];
  const patterns = [
    /(?:^|\n)[ \t]*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^{]+)?\{/g,
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(async\s+)?\([^)]*\)\s*(?::\s*[^=]+)?=>\s*\{/g,
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(async\s+)?[A-Za-z_$][\w$]*\s*=>\s*\{/g,
  ];
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(source))) {
      const brace = match.index + match[0].length - 1;
      const end = matchDelim(source, brace);
      if (end < 0) continue;
      const header = source.slice(match.index, brace);
      fns.push({
        file,
        name: match[1],
        async: /\basync\b/.test(header) || /\basync\s*$/.test(match[0].slice(0, match[0].lastIndexOf("=>"))) || /=\s*async\b/.test(header),
        start: brace,
        end,
        bodyStart: brace + 1,
        body: source.slice(brace + 1, end),
      });
      if (fns.length > 5000) return fns;
    }
  }
  return fns;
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

function scanJsxElements(source) {
  const elements = [];
  const re = /<(Tool|Button)\b/g;
  let match;
  while ((match = re.exec(source))) {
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
    const props = source.slice(re.lastIndex, j);
    elements.push({
      tag: match[1],
      index: match.index,
      line: lineAt(source, match.index),
      props,
      label: propValue(props, "label"),
      onPress: propValue(props, "onPress"),
      hasDisabled: /(^|\s)disabled\s*=/.test(props),
      hasOnPress: /(^|\s)onPress\s*=/.test(props),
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

function bodyHasPendingWrite(body, pendingPattern) {
  const receiver = new RegExp(`([A-Za-z_$][\\w$]*)\\s*\\.set\\s*\\(`, "g");
  let match;
  while ((match = receiver.exec(body))) {
    if (new RegExp(`^(?:${pendingPattern})$`).test(match[1])) return true;
  }
  return /set(?:Busy|Pending|Loading|Saving)\s*\(|requestPause\s*\(/.test(body);
}

function bodyHasResetWrite(body, resetPattern) {
  const receiver = new RegExp(`([A-Za-z_$][\\w$]*)\\s*\\.set\\s*\\(`, "g");
  let match;
  while ((match = receiver.exec(body))) {
    if (new RegExp(`^(?:${resetPattern})$`).test(match[1])) return true;
  }
  return /set(?:Error|Problem|Notice|Phase)\s*\(/.test(body);
}

function feedbackWriteNear(text, index, pendingPattern, radius = 420) {
  const from = Math.max(0, index - radius), to = Math.min(text.length, index + radius);
  return bodyHasPendingWrite(text.slice(from, to), pendingPattern);
}

function swalledCatchFindings(file, source) {
  const findings = [];
  const re = /\bcatch\s*(?:\([^)]*\))?\s*\{/g;
  let match;
  while ((match = re.exec(source))) {
    const brace = match.index + match[0].length - 1;
    const end = matchDelim(source, brace);
    if (end < 0) continue;
    const body = source.slice(brace + 1, end);
    const visible = /\.set\s*\(|set(?:Error|Problem|Notice|Message|Failure|Status|Phase)\s*\(|\bthrow\b|\bshowPanel\s*\(|\breturn\s+(?:error|result|message|problem|Err)\b/.test(body);
    if (!visible) {
      findings.push(makeFinding(file, source, match.index, "feedback-swallowed-error",
        "catch block swallows a failure without a visible message, error state, or rethrow"));
    }
  }
  const catchCall = /\.catch\s*\(/g;
  while ((match = catchCall.exec(source))) {
    const open = match.index + match[0].length - 1;
    const end = matchDelim(source, open, "(", ")");
    if (end < 0) continue;
    const body = source.slice(open + 1, end);
    const visible = /\.set\s*\(|set(?:Error|Problem|Notice|Message|Failure|Status|Phase)\s*\(|\bthrow\b|\bshowPanel\s*\(/.test(body);
    if (!visible) {
      findings.push(makeFinding(file, source, match.index, "feedback-swallowed-error",
        ".catch() swallows a failure without a visible message or error state"));
    }
  }
  return findings;
}

function asyncBusyFindings(file, source, functions, pendingPattern) {
  const findings = [];
  for (const fn of functions) {
    if (!fn.async) continue;
    const awaitAt = fn.body.search(/\bawait\b/);
    if (awaitAt < 0) continue;
    const before = fn.body.slice(0, awaitAt);
    const after = fn.body.slice(awaitAt);
    if (!bodyHasPendingWrite(before, pendingPattern)) {
      findings.push(makeFinding(file, source, fn.start, "feedback-async-busy",
        `async function ${fn.name}() awaits without setting a busy or pending state first`));
      continue;
    }
    const cleared = /finally\s*\{/.test(fn.body) ||
      new RegExp(`\\.set\\s*\\(\\s*(?:false|""|''|null|undefined)\\s*\\)`).test(after);
    if (!cleared) {
      findings.push(makeFinding(file, source, fn.start, "feedback-async-busy",
        `async function ${fn.name}() sets a busy state but never clears it after awaiting`));
    }
  }
  return findings;
}

function slowCommandFindings(file, source, config) {
  const findings = [];
  const slow = new Set(config.slowCommands);
  const re = /\bsend\s*\(\s*["']([A-Za-z0-9_]+)["']/g;
  let match;
  while ((match = re.exec(source))) {
    if (!slow.has(match[1])) continue;
    if (!feedbackWriteNear(source, match.index, config.pending)) {
      findings.push(makeFinding(file, source, match.index, "feedback-slow-command",
        `send("${match[1]}") starts a slow command with no nearby pending, busy, or progress state`));
    }
  }
  return findings;
}

function retryResetFindings(file, source, elements, allFunctions, resetPattern) {
  const findings = [];
  const resetRe = new RegExp(`^(?:${resetPattern})$`);
  const fnByName = (name, fromFile) =>
    allFunctions.find(fn => fn.name === name && fn.file === fromFile) ??
    allFunctions.find(fn => fn.name === name);

  const bodyResets = (fn, depth) => {
    if (bodyHasResetWrite(fn.body, resetPattern)) return true;
    if (depth <= 0) return false;
    const callRe = /\b([A-Za-z_$][\w$]*)\s*\(/g;
    let call;
    while ((call = callRe.exec(fn.body))) {
      if (/^(?:if|for|while|switch|catch|function|return|new|typeof|Promise|JSON|String|Number)$/.test(call[1])) continue;
      const next = fnByName(call[1], fn.file);
      if (next && next !== fn && bodyResets(next, depth - 1)) return true;
    }
    return false;
  };

  const exprResets = (expr, fromFile) => {
    if (/\.set\s*\(/.test(expr)) {
      const re = /([A-Za-z_$][\w$]*)\s*\.set\s*\(/g;
      let match;
      while ((match = re.exec(expr))) if (resetRe.test(match[1])) return true;
    }
    const block = /\{([\s\S]*)\}/.exec(expr);
    if (block && bodyHasResetWrite(block[1], resetPattern)) return true;
    const callRe = /\b([A-Za-z_$][\w$]*)\s*\(/g;
    let call;
    while ((call = callRe.exec(expr))) {
      if (/^(?:if|for|while|switch|function|return|new|typeof)$/.test(call[1])) continue;
      const fn = fnByName(call[1], fromFile);
      if (fn && bodyResets(fn, 2)) return true;
    }
    const bare = /^\s*([A-Za-z_$][\w$]*)\s*$/.exec(expr);
    if (bare) {
      const fn = fnByName(bare[1], fromFile);
      if (fn && bodyResets(fn, 2)) return true;
    }
    return false;
  };

  for (const element of elements) {
    if (!element.label || element.label.kind !== "string") continue;
    if (!/\bRetry\b/i.test(element.label.text)) continue;
    if (!element.onPress || element.onPress.kind !== "expr") continue;
    const expr = element.onPress.text.trim();
    if (/^props\./.test(expr) || /^props\b/.test(expr) || /^on[A-Z]/.test(expr)) continue;
    if (!exprResets(expr, file)) {
      findings.push(makeFinding(file, source, element.index, "feedback-retry-reset",
        `"${element.label.text}" button does not clear the failed state or set a busy state before retrying`));
    }
  }
  return findings;
}

function slowButtonFindings(file, source, elements, functions, config) {
  const findings = [];
  const slow = new Set();
  const slowSend = new RegExp(`\\bsend\\s*\\(\\s*["'](?:${config.slowCommands.join("|")})["']`);
  for (const fn of functions) {
    if (/\bawait\b/.test(fn.body) || /Clipboard\s*\.\s*writeText/.test(fn.body) || slowSend.test(fn.body)) {
      slow.add(fn.name);
    }
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const fn of functions) {
      if (slow.has(fn.name)) continue;
      for (const name of slow) {
        if (new RegExp(`\\b${name}\\s*\\(`).test(fn.body)) { slow.add(fn.name); changed = true; break; }
      }
    }
  }
  for (const element of elements) {
    if (!element.hasOnPress || element.hasDisabled) continue;
    if (!element.onPress || element.onPress.kind !== "expr") continue;
    const expr = element.onPress.text.trim();
    if (/^props\./.test(expr) || /^props\b/.test(expr) || /^on[A-Z]/.test(expr)) continue;
    let invokesSlow = slowSend.test(expr);
    if (!invokesSlow) {
      const callRe = /\b([A-Za-z_$][\w$]*)\s*\(/g;
      let call;
      while ((call = callRe.exec(expr))) if (slow.has(call[1])) { invokesSlow = true; break; }
      const bare = /^\s*([A-Za-z_$][\w$]*)\s*$/.exec(expr);
      if (!invokesSlow && bare && slow.has(bare[1])) invokesSlow = true;
    }
    if (!invokesSlow) continue;
    const label = element.label?.text ?? "(no label)";
    findings.push(makeFinding(file, source, element.index, "feedback-slow-button",
      `button "${label}" starts a slow action but has no disabled or pending handling`));
  }
  return findings;
}

export function lintFeedbackSource(appDir, overrides = {}) {
  const config = feedbackConfig(overrides);
  const files = listSources(appDir, config.ignoreDirs);
  const findings = [];
  const parsed = [];
  for (const absolute of files) {
    let source;
    try { source = readFileSync(absolute, "utf8"); } catch { continue; }
    if (!statSync(absolute).isFile()) continue;
    const file = path.relative(appDir, absolute).replace(/\\/g, "/");
    const functions = extractFunctions(file, source);
    const elements = scanJsxElements(source);
    parsed.push({ file, source, functions, elements });
    findings.push(...swalledCatchFindings(file, source));
    findings.push(...asyncBusyFindings(file, source, functions, config.pending));
    findings.push(...slowCommandFindings(file, source, config));
  }
  const allFunctions = parsed.flatMap(item => item.functions);
  for (const item of parsed) {
    findings.push(...retryResetFindings(item.file, item.source, item.elements, allFunctions, config.reset));
    findings.push(...slowButtonFindings(item.file, item.source, item.elements, item.functions, config));
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return {
    files: files.length,
    findings,
    summary: {
      files: files.length,
      errors: findings.filter(f => f.severity === "error").length,
      warnings: findings.filter(f => f.severity === "warning").length,
    },
  };
}
