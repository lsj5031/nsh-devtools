# nsh-uicheck

Internal package behind `nsh-devtools lint`. It holds the snapshot sources and
the rule engine. See the [root README](../../README.md) for commands, rules,
flow scripts, and the sample reports.

- `src/types.ts`: `Snapshot`, `NodeSnapshot`, `Finding`, `Report`, config types.
- `src/collect.ts`: `viewScan` source (fallback for nsh 0.9.0) and
  `collectSnapshot()` source selection.
- `src/layout-tree.ts`: `layoutTree` source over upstream `app.layoutTree()`
  (nsh PR #6164), selected automatically when the method exists.
- `src/infer.ts`: geometry helpers and box-containment parent inference for the
  view scan.
- `src/rules.ts`: the 11 rules (`reliable` vs `heuristic` kinds) and `lint()`.
- `src/color.ts`: CSS color parsing (`#hex`, `rgb()`, `oklch()`) and WCAG
  contrast math.
- `src/steps.ts`: JSON flow-step runner.
- `src/report.ts`: text and Markdown formatting.
- `bin/uicheck.mjs`: `runLint()` implementation used by `bin/nsh-devtools.mjs`.
- `fixtures/demo-app`: 420x320 app with one defect per rule.
