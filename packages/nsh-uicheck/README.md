# nsh-uicheck

Package behind `nsh-devtools lint`. It holds the snapshot sources and
the rule engine. See the [root README](../../README.md) for commands, rules,
flow scripts, and the sample reports.

- `src/types.ts`: `Snapshot`, `NodeSnapshot`, `Finding`, `Report`, config types.
- `src/collect.ts`: `hybrid` source (layoutTree geometry + view scan
  styles/accessibility matched by frame), `viewScan` fallback, and
  `collectSnapshot()` source selection.
- `src/layout-tree.ts`: `layoutTree` source over upstream `app.layoutTree()`
  (nsh PR #6164), tree helpers for hybrid, and unique-testID style fallback.
- `src/infer.ts`: geometry helpers and box-containment parent inference for the
  view scan.
- `src/rules.ts`: the 11 snapshot rules (`reliable` vs `heuristic` kinds) and `lint()`.
- `src/feedback.mjs`: source feedback rules (swallowed errors, busy states, slow commands, retry reset).
- `src/ux.mjs`: source UX rules (stable image layer, no forced focus ring, visible primary filters, findings not gated).
- [`../../docs/ui-self-review.md`](../../docs/ui-self-review.md): the real-window checklist to run with lint before a report.
- `src/color.ts`: CSS color parsing (`#hex`, `rgb()`, `oklch()`) and WCAG
  contrast math.
- `src/steps.ts`: JSON flow-step runner.
- `src/report.ts`: text and Markdown formatting.
- `bin/uicheck.mjs`: `runLint()` implementation used by `bin/nsh-devtools.mjs`.
- `fixtures/demo-app`: 420x320 app with one defect per snapshot rule.
