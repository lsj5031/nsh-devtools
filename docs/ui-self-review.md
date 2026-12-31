# UI self-review checklist

Use this before you report a UI change, and at the start of every review round.
`nsh-devtools lint` catches what can be checked in source and in a snapshot.
The rest needs a real window and a second pair of eyes.

## 1. Run lint first

```bash
nsh-devtools lint <app-dir> --flow flow.json --json out/lint.json --markdown out/lint.md
```

- Fix every error. Explain or tune every warning in the report; do not hide it
  with `disable`.
- The source rules run even when no flow or screenshot is available:
  - `feedback-*`: swallowed errors, missing pending states, slow commands and
    buttons without pending handling, Retry without a reset.
  - `ux-*`: main image layer remounted by UI state, focus ring forced on the
    photo surface, primary filter hidden under More filters, analysis finding
    hidden by a conflict or AI-result gate.
- Tune project names with a `feedback` or `ux` object in the flow `config`
  block or `--config`. Defaults live in
  [`packages/nsh-uicheck/src/feedback.mjs`](../packages/nsh-uicheck/src/feedback.mjs)
  and [`packages/nsh-uicheck/src/ux.mjs`](../packages/nsh-uicheck/src/ux.mjs).

## 2. Look at the real interface

Take screenshots or a short recording from a real target (`--target windows`
or `--target web`), at wide and narrow sizes, light and dark where the app
supports both. Headless tests and lint snapshots do not count as looking.

Check these states:

- [ ] First load of the main content: no flash, no dim or bright intermediate
      frame, no empty stage before the real content paints.
- [ ] Switching photos and modes (Fit / Full / Loupe / Compare): the main image
      stays on a stable layer. No half-old, half-new frame, no reload on a
      mode, overlay, panel or state change.
- [ ] Focus rings: only on keyboard focus. The main photo or stage never gets
      a forced ring after a pointer press or on load.
- [ ] Every slow action: immediate pending state or progress, disabled control
      while busy, cleared on success, failure and cancel. A retry clears the
      failed state and shows pending again.
- [ ] Every failure: says what failed and what to do next. No timeout or
      missing key is swallowed into "skipped" or an empty result.
- [ ] Every main flow: controls that exist in one flow (Browse, guided Cull,
      Edits, Results) can be reached in the others that do the same job.
      Dialogs and filters are not missing from a flow.
- [ ] After every async result lands: the user is not left on an empty filter
      or empty list when matching items exist. Say what is shown instead.
- [ ] Every photo: each analysis result and its reason can be seen, not only
      when it conflicts with another result. Rare findings (for example a
      suggested reject that is not in the shortlist) show their count and one
      click jumps to them.
- [ ] Filters: primary filters are visible by default. Only rare or diagnostic
      ones sit behind "More filters".
- [ ] Empty, loading, error, paused, cancelled and retry states in every main
      flow and dialog.
- [ ] Copy: describes the real workflow and the next step, not a feature limit
      or an apology.
- [ ] Layout at the narrow window: no scrollbar covers a control or text, no
      control or footer is cut off, dialogs scroll their body and keep their
      actions reachable.

## 3. Report what you looked at

A review report names the screens, states, sizes, themes and theme flow it
checked, and lists the real defects found and fixed. "I ran the tests and lint,
please take a look" is not a finished report. Your own "looks fine" is not
acceptance: an independent reviewer must check the same screens or the
screenshots before the work is called done.

## 4. Lessons this checklist comes from

| Symptom | Rule or check |
|---|---|
| Main photo flashes a bright or un-developed frame on load | Checklist 2: first load, no intermediate frame |
| Switching photos shows half-old, half-new or flickers | Checklist 2: stable main image layer |
| Photo reloads when mode, overlay or state changes | `ux-image-layer-key` |
| Focus ring forced on the main photo | `ux-main-focus-ring` |
| Missing AI key accepted, timeout turned into "skipped" | Checklist 2 + `feedback-swallowed-error` |
| No pending feedback, stuck pending, Retry keeps the failed state | `feedback-async-busy`, `feedback-slow-command`, `feedback-slow-button`, `feedback-retry-reset` |
| Guided flow has no Filters control; AI result leaves an empty filter; local findings hidden when AI result exists | `ux-finding-gated` + checklist 2 |
| Rare local finding unreachable in a per-photo flow | Checklist 2: rare findings count and jump |
| Shortlist hidden under More filters | `ux-primary-hidden` |
| Copy explains a feature limit instead of the next step | Checklist 2: copy |
| Scrollbar covers controls; no immediate feedback | Checklist 2: layout and pending states |
| Round reported done after tests and lint only | Section 3 and independent review |
