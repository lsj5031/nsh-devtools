## nsh-devtools lint: openclaw-shell / console

- Screen: 1440x900, dark, windows, screen console
- Source: viewScan
- Result: 0 error(s), 1 warning(s), 0 info, 140 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |

### Notes

- contrast: 12 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.

## nsh-devtools lint: openclaw-shell / packaging

- Screen: 1440x900, dark, windows, screen packaging
- Source: viewScan
- Result: 0 error(s), 2 warning(s), 0 info, 214 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |
| warning | type-scale | font size 17pt is off the type scale (1 text, e.g. "Desktop build") | view:57 |

### Notes

- contrast: 12 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.

## nsh-devtools lint: openclaw-shell / settings

- Screen: 1440x900, dark, windows, screen settings
- Source: viewScan
- Result: 0 error(s), 6 warning(s), 2 info, 257 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |
| warning | target-size | switch "Show thinking" is 40x20 (minimum 24pt, error below 16pt) | label:Show thinking |
| warning | target-size | switch "Start hidden in tray" is 40x20 (minimum 24pt, error below 16pt) | label:Start hidden in tray |
| warning | target-size | switch "Remote commands" is 40x20 (minimum 24pt, error below 16pt) | label:Remote commands |
| warning | target-size | switch "Run shell commands" is 40x20 (minimum 24pt, error below 16pt) | label:Run shell commands |
| warning | type-scale | font size 17pt is off the type scale (2 texts, e.g. "Desktop build") | view:57 |
| info | sibling-overlap | siblings "OpenClaw Shell Connected" and "Settings" overlap by 130x24pt | view:844 |
| info | sibling-overlap | siblings view:118 and "Settings" overlap by 180x24pt | view:844 |

### Notes

- contrast: 19 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.

## nsh-devtools lint: openclaw-shell / console

- Screen: 1040x720, dark, windows, screen console
- Source: viewScan
- Result: 0 error(s), 1 warning(s), 0 info, 140 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |

### Notes

- contrast: 12 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.

## nsh-devtools lint: openclaw-shell / packaging

- Screen: 1040x720, dark, windows, screen packaging
- Source: viewScan
- Result: 0 error(s), 2 warning(s), 0 info, 214 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |
| warning | type-scale | font size 17pt is off the type scale (1 text, e.g. "Desktop build") | view:57 |

### Notes

- contrast: 12 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.

## nsh-devtools lint: openclaw-shell / settings

- Screen: 1040x720, dark, windows, screen settings
- Source: viewScan
- Result: 0 error(s), 6 warning(s), 2 info, 257 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |
| warning | target-size | switch "Show thinking" is 40x20 (minimum 24pt, error below 16pt) | label:Show thinking |
| warning | target-size | switch "Start hidden in tray" is 40x20 (minimum 24pt, error below 16pt) | label:Start hidden in tray |
| warning | target-size | switch "Remote commands" is 40x20 (minimum 24pt, error below 16pt) | label:Remote commands |
| warning | target-size | switch "Run shell commands" is 40x20 (minimum 24pt, error below 16pt) | label:Run shell commands |
| warning | type-scale | font size 17pt is off the type scale (2 texts, e.g. "Desktop build") | view:57 |
| info | sibling-overlap | siblings "OpenClaw Shell Connected" and "Settings" overlap by 130x24pt | view:844 |
| info | sibling-overlap | siblings view:118 and "Settings" overlap by 180x24pt | view:844 |

### Notes

- contrast: 18 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.

## nsh-devtools lint: openclaw-shell / console

- Screen: 760x520, dark, windows, screen console
- Source: viewScan
- Result: 0 error(s), 1 warning(s), 0 info, 140 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |

### Notes

- contrast: 12 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.

## nsh-devtools lint: openclaw-shell / packaging

- Screen: 760x520, dark, windows, screen packaging
- Source: viewScan
- Result: 0 error(s), 2 warning(s), 12 info, 218 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |
| warning | type-scale | font size 17pt is off the type scale (1 text, e.g. "Desktop build") | view:57 |
| info | clipped | text "Write the short note for the …" is clipped by an ancestor (scroll content also reports as clipped) | view:113 |
| info | clipped | text "Today" is clipped by an ancestor (scroll content also reports as clipped) | view:680 |
| info | clipped | text "You" is clipped by an ancestor (scroll content also reports as clipped) | view:694 |
| info | clipped | text "08:50" is clipped by an ancestor (scroll content also reports as clipped) | view:698 |
| info | clipped | button "Copy message" is clipped by an ancestor (scroll content also reports as clipped) | label:Copy message |
| info | clipped | text "Write the short note for the …" is clipped by an ancestor (scroll content also reports as clipped) | view:710 |
| info | clipped | text "Write the short note for the …" is clipped by an ancestor (scroll content also reports as clipped) | view:716 |
| info | clipped | text "OpenClaw" is clipped by an ancestor (scroll content also reports as clipped) | view:734 |
| info | clipped | text "08:53" is clipped by an ancestor (scroll content also reports as clipped) | view:738 |
| info | clipped | button "Copy message" is clipped by an ancestor (scroll content also reports as clipped) | label:Copy message |
| info | sibling-overlap | siblings "NEEDS ATTENTION R The release…" and "OpenClaw 08:53 Desktop build …" overlap by 504x215pt | view:718 |
| info | sibling-overlap | siblings "OpenClaw Shell Connected" and "OpenClaw 08:53 Desktop build …" overlap by 504x12pt | view:718 |

### Notes

- contrast: 28 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.

## nsh-devtools lint: openclaw-shell / settings

- Screen: 760x520, dark, windows, screen settings
- Source: viewScan
- Result: 0 error(s), 6 warning(s), 16 info, 261 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |
| warning | target-size | switch "Show thinking" is 40x20 (minimum 24pt, error below 16pt) | label:Show thinking |
| warning | target-size | switch "Start hidden in tray" is 40x20 (minimum 24pt, error below 16pt) | label:Start hidden in tray |
| warning | target-size | switch "Remote commands" is 40x20 (minimum 24pt, error below 16pt) | label:Remote commands |
| warning | target-size | switch "Run shell commands" is 40x20 (minimum 24pt, error below 16pt) | label:Run shell commands |
| warning | type-scale | font size 17pt is off the type scale (1 text, e.g. "Settings") | view:854 |
| info | clipped | text "Write the short note for the …" is clipped by an ancestor (scroll content also reports as clipped) | view:113 |
| info | clipped | text "Today" is clipped by an ancestor (scroll content also reports as clipped) | view:680 |
| info | clipped | text "You" is clipped by an ancestor (scroll content also reports as clipped) | view:694 |
| info | clipped | text "08:50" is clipped by an ancestor (scroll content also reports as clipped) | view:698 |
| info | clipped | button "Copy message" is clipped by an ancestor (scroll content also reports as clipped) | label:Copy message |
| info | clipped | text "Write the short note for the …" is clipped by an ancestor (scroll content also reports as clipped) | view:710 |
| info | clipped | text "Write the short note for the …" is clipped by an ancestor (scroll content also reports as clipped) | view:716 |
| info | clipped | text "OpenClaw" is clipped by an ancestor (scroll content also reports as clipped) | view:734 |
| info | clipped | text "08:53" is clipped by an ancestor (scroll content also reports as clipped) | view:738 |
| info | clipped | button "Copy message" is clipped by an ancestor (scroll content also reports as clipped) | label:Copy message |
| info | sibling-overlap | siblings "Keep it to the three lines." and view:135 overlap by 36x16pt | view:135 |
| info | sibling-overlap | siblings "OpenClaw Shell Connected" and "Settings" overlap by 130x24pt | view:848 |
| info | sibling-overlap | siblings view:118 and "Settings" overlap by 180x24pt | view:848 |
| info | sibling-overlap | siblings "Settings Show thinking Connec…" and "OpenClaw 08:53 Desktop build …" overlap by 344x227pt | view:718 |
| info | sibling-overlap | siblings view:127 and "You 08:54" overlap by 21x14pt | view:768 |
| info | sibling-overlap | siblings "Desktop build The portable fo…" and "Connection wss://gateway.exam…" overlap by 308x67pt | view:888 |

### Notes

- contrast: 37 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- app.layoutTree() is not in this nsh build; snapshots come from the view:<id> scan, with parent links inferred from box containment.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- reliable rules produce errors (target-size below minTargetError, unnamed-interactive, off-window, contrast below 3:1, token-contrast below 3:1); heuristic rules warn by default.
