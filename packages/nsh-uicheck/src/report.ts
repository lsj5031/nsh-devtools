// Report formatting for humans and agents.

import type { Finding, Report } from "./types";

function screenOf(report: Report): string {
  const screen = report.screen ? `  [${report.screen}]` : "";
  return `${report.viewport.width}x${report.viewport.height}  ${report.colorScheme}  (${report.platform})${screen}`;
}

export function formatText(report: Report, opts: { maxFindings?: number; verbose?: boolean } = {}): string {
  const max = opts.maxFindings ?? 80;
  const lines: string[] = [];
  const s = report.summary;
  lines.push(`nsh-devtools lint  ${report.app}  ${screenOf(report)}`);
  lines.push(`${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} info  |  ${s.nodes} views  |  ${s.rulesRun} rules  |  source ${report.source}`);
  const shown = report.findings.slice(0, max);
  let lastRule = "";
  for (const f of shown) {
    if (f.rule !== lastRule) {
      lines.push("");
      lastRule = f.rule;
    }
    const tag = f.severity.toUpperCase().padEnd(7);
    const where = f.selector ? ` [${f.selector}]` : "";
    lines.push(`  ${tag} ${f.rule}: ${f.message}${where}`);
  }
  if (report.findings.length > shown.length) {
    lines.push("");
    lines.push(`  ... ${report.findings.length - shown.length} more finding(s) (raise --max or use --json)`);
  }
  if (opts.verbose && report.notes.length) {
    lines.push("");
    lines.push("Notes:");
    for (const note of report.notes) lines.push(`  - ${note}`);
  }
  return lines.join("\n");
}

export function formatMarkdown(report: Report): string {
  const s = report.summary;
  const title = report.screen ? `${report.app} / ${report.screen}` : report.app;
  const lines: string[] = [];
  lines.push(`## nsh-devtools lint: ${title}`);
  lines.push("");
  lines.push(`- Screen: ${screenOf(report).trim()}`);
  lines.push(`- Source: ${report.source}`);
  lines.push(`- Result: ${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} info, ${s.nodes} views, ${s.rulesRun} rules`);
  lines.push("");
  lines.push("| Severity | Rule | Message | Selector |");
  lines.push("|---|---|---|---|");
  for (const f of report.findings) {
    lines.push(`| ${f.severity} | ${f.rule} | ${f.message.replace(/\|/g, "\\|")} | ${f.selector ?? ""} |`);
  }
  lines.push("");
  if (report.notes.length) {
    lines.push("### Notes");
    lines.push("");
    for (const note of report.notes) lines.push(`- ${note}`);
    lines.push("");
  }
  return lines.join("\n");
}

export function countByRule(findings: Finding[]): Record<string, { error: number; warning: number; info: number }> {
  const out: Record<string, { error: number; warning: number; info: number }> = {};
  for (const f of findings) {
    const entry = out[f.rule] ?? { error: 0, warning: 0, info: 0 };
    entry[f.severity]++;
    out[f.rule] = entry;
  }
  return out;
}
