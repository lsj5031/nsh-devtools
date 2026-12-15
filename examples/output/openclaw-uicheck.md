# nsh-uicheck: openclaw-shell

- Screen: 1040x720, light, windows
- Result: 0 error(s), 32 warning(s), 10 info, 98 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | grid-spacing | top inset 9pt of "Send" is off the 4pt grid | view:10 |
| warning | grid-spacing | horizontal gap 2pt between "Attach images" and "Message OpenClaw" is off the 4pt grid | label:Message OpenClaw |
| warning | grid-spacing | right inset 5pt of view:14 is off the 4pt grid | view:14 |
| warning | grid-spacing | top inset 1pt of view:14 is off the 4pt grid | view:14 |
| warning | grid-spacing | bottom inset 1pt of view:14 is off the 4pt grid | view:14 |
| warning | grid-spacing | right inset 1pt of view:50 is off the 4pt grid | view:50 |
| warning | grid-spacing | horizontal gap 6pt between view:54 and "New chat" is off the 4pt grid | label:New chat |
| warning | grid-spacing | left inset 10pt of view:52 is off the 4pt grid | view:52 |
| warning | grid-spacing | right inset 10pt of view:52 is off the 4pt grid | view:52 |
| warning | grid-spacing | horizontal gap 6pt between view:58 and "Search sessions" is off the 4pt grid | label:Search sessions |
| warning | grid-spacing | left inset 10pt of view:54 is off the 4pt grid | view:54 |
| warning | grid-spacing | right inset 5pt of view:54 is off the 4pt grid | view:54 |
| warning | grid-spacing | top inset 1pt of view:54 is off the 4pt grid | view:54 |
| warning | grid-spacing | bottom inset 1pt of view:54 is off the 4pt grid | view:54 |
| warning | grid-spacing | horizontal gap 10pt between view:84 and "OpenClaw Shell" is off the 4pt grid | view:88 |
| warning | grid-spacing | horizontal gap 10pt between "OpenClaw Shell" and "Collapse sidebar" is off the 4pt grid | label:Collapse sidebar |
| warning | grid-spacing | horizontal gap 10pt between "Collapse sidebar" and "Offline" is off the 4pt grid | view:92 |
| warning | grid-spacing | horizontal gap 6pt between view:110 and "Offline" is off the 4pt grid | view:106 |
| warning | grid-spacing | horizontal gap 10pt between "Settings" and view:134 is off the 4pt grid | view:134 |
| warning | grid-spacing | horizontal gap 46pt between "Minimize" and "Close" is off the 4pt grid | label:Close |
| warning | near-misalignment | row siblings view:146 and view:190 have the same height but top edges differ by 5pt | view:190 |
| warning | near-misalignment | stacked siblings view:146 and view:190 have the same width but left edges differ by 2pt | view:190 |
| warning | padding-symmetry | view:54 has asymmetric horizontal padding: left 10pt, right 5pt | view:54 |
| warning | padding-symmetry | "Close settings" has asymmetric vertical padding: top 1pt, bottom 5pt | label:Close settings |
| warning | padding-symmetry | "Close" has asymmetric horizontal padding: left 13pt, right 9pt | label:Close |
| warning | padding-symmetry | "Close" has asymmetric vertical padding: top 17pt, bottom 6pt | label:Close |
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |
| warning | target-size | switch "Show thinking" is 40x20 (minimum 24pt, error below 16pt) | label:Show thinking |
| warning | target-size | switch "Start hidden in tray" is 40x20 (minimum 24pt, error below 16pt) | label:Start hidden in tray |
| warning | target-size | switch "Remote commands" is 40x20 (minimum 24pt, error below 16pt) | label:Remote commands |
| warning | target-size | switch "Run shell commands" is 40x20 (minimum 24pt, error below 16pt) | label:Run shell commands |
| warning | type-scale | font size 17pt is off the type scale (1 text, e.g. "Settings") | view:194 |
| info | grid-spacing | 14 more grid-spacing finding(s) hidden by maxPerRule (20) |  |
| info | sibling-overlap | siblings "Waiting for the gateway… Send" and view:164 overlap by 760x5pt | view:164 |
| info | sibling-overlap | siblings view:50 and view:164 overlap by 256x5pt | view:164 |
| info | sibling-overlap | siblings "Settings Show thinking Connec…" and "OpenClaw Shell Offline" overlap by 360x48pt | view:78 |
| info | sibling-overlap | siblings "OpenClaw Shell Offline" and view:166 overlap by 5x36pt | view:166 |
| info | sibling-overlap | siblings "OpenClaw Shell Offline" and "Settings" overlap by 130x24pt | view:188 |
| info | sibling-overlap | siblings view:118 and view:162 overlap by 189x5pt | view:162 |
| info | sibling-overlap | siblings view:118 and "Settings" overlap by 180x24pt | view:188 |
| info | sibling-overlap | siblings view:146 and view:190 overlap by 10x7pt | view:190 |
| info | sibling-overlap | siblings view:168 and view:280 overlap by 4x696pt | view:280 |

## Notes

- contrast: 7 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- parent links are inferred from box containment in the JS collection path; use the Rust harness for exact parent/kind data.
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).

# nsh-uicheck: openclaw-shell

- Screen: 1040x720, dark, windows
- Result: 0 error(s), 32 warning(s), 10 info, 98 views, 11 rules

| Severity | Rule | Message | Selector |
|---|---|---|---|
| warning | grid-spacing | top inset 9pt of "Send" is off the 4pt grid | view:10 |
| warning | grid-spacing | horizontal gap 2pt between "Attach images" and "Message OpenClaw" is off the 4pt grid | label:Message OpenClaw |
| warning | grid-spacing | right inset 5pt of view:14 is off the 4pt grid | view:14 |
| warning | grid-spacing | top inset 1pt of view:14 is off the 4pt grid | view:14 |
| warning | grid-spacing | bottom inset 1pt of view:14 is off the 4pt grid | view:14 |
| warning | grid-spacing | right inset 1pt of view:50 is off the 4pt grid | view:50 |
| warning | grid-spacing | horizontal gap 6pt between view:54 and "New chat" is off the 4pt grid | label:New chat |
| warning | grid-spacing | left inset 10pt of view:52 is off the 4pt grid | view:52 |
| warning | grid-spacing | right inset 10pt of view:52 is off the 4pt grid | view:52 |
| warning | grid-spacing | horizontal gap 6pt between view:58 and "Search sessions" is off the 4pt grid | label:Search sessions |
| warning | grid-spacing | left inset 10pt of view:54 is off the 4pt grid | view:54 |
| warning | grid-spacing | right inset 5pt of view:54 is off the 4pt grid | view:54 |
| warning | grid-spacing | top inset 1pt of view:54 is off the 4pt grid | view:54 |
| warning | grid-spacing | bottom inset 1pt of view:54 is off the 4pt grid | view:54 |
| warning | grid-spacing | horizontal gap 10pt between view:84 and "OpenClaw Shell" is off the 4pt grid | view:88 |
| warning | grid-spacing | horizontal gap 10pt between "OpenClaw Shell" and "Collapse sidebar" is off the 4pt grid | label:Collapse sidebar |
| warning | grid-spacing | horizontal gap 10pt between "Collapse sidebar" and "Offline" is off the 4pt grid | view:92 |
| warning | grid-spacing | horizontal gap 6pt between view:110 and "Offline" is off the 4pt grid | view:106 |
| warning | grid-spacing | horizontal gap 10pt between "Settings" and view:134 is off the 4pt grid | view:134 |
| warning | grid-spacing | horizontal gap 46pt between "Minimize" and "Close" is off the 4pt grid | label:Close |
| warning | near-misalignment | row siblings view:146 and view:190 have the same height but top edges differ by 5pt | view:190 |
| warning | near-misalignment | stacked siblings view:146 and view:190 have the same width but left edges differ by 2pt | view:190 |
| warning | padding-symmetry | view:54 has asymmetric horizontal padding: left 10pt, right 5pt | view:54 |
| warning | padding-symmetry | "Close settings" has asymmetric vertical padding: top 1pt, bottom 5pt | label:Close settings |
| warning | padding-symmetry | "Close" has asymmetric horizontal padding: left 13pt, right 9pt | label:Close |
| warning | padding-symmetry | "Close" has asymmetric vertical padding: top 17pt, bottom 6pt | label:Close |
| warning | target-size | button "Attach images" is 20x20 (minimum 24pt, error below 16pt) | label:Attach images |
| warning | target-size | switch "Show thinking" is 40x20 (minimum 24pt, error below 16pt) | label:Show thinking |
| warning | target-size | switch "Start hidden in tray" is 40x20 (minimum 24pt, error below 16pt) | label:Start hidden in tray |
| warning | target-size | switch "Remote commands" is 40x20 (minimum 24pt, error below 16pt) | label:Remote commands |
| warning | target-size | switch "Run shell commands" is 40x20 (minimum 24pt, error below 16pt) | label:Run shell commands |
| warning | type-scale | font size 17pt is off the type scale (1 text, e.g. "Settings") | view:194 |
| info | grid-spacing | 14 more grid-spacing finding(s) hidden by maxPerRule (20) |  |
| info | sibling-overlap | siblings "Waiting for the gateway… Send" and view:164 overlap by 760x5pt | view:164 |
| info | sibling-overlap | siblings view:50 and view:164 overlap by 256x5pt | view:164 |
| info | sibling-overlap | siblings "Settings Show thinking Connec…" and "OpenClaw Shell Offline" overlap by 360x48pt | view:78 |
| info | sibling-overlap | siblings "OpenClaw Shell Offline" and view:166 overlap by 5x36pt | view:166 |
| info | sibling-overlap | siblings "OpenClaw Shell Offline" and "Settings" overlap by 130x24pt | view:188 |
| info | sibling-overlap | siblings view:118 and view:162 overlap by 189x5pt | view:162 |
| info | sibling-overlap | siblings view:118 and "Settings" overlap by 180x24pt | view:188 |
| info | sibling-overlap | siblings view:146 and view:190 overlap by 10x7pt | view:190 |
| info | sibling-overlap | siblings view:168 and view:280 overlap by 4x696pt | view:280 |

## Notes

- contrast: 7 text view(s) skipped because no opaque background was found in their ancestor chain.
- contrast: 1 text view(s) in disabled controls skipped (inactive controls are exempt).
- parent links are inferred from box containment in the JS collection path; use the Rust harness for exact parent/kind data.
- clipped findings are info-only because scroll content also reports clipped=true in the JS API.
- spacing, padding, overlap and alignment rules are geometric heuristics; review warnings before acting on them.
- text styles are read per leaf text view via spanStyle; contrast uses the nearest opaque ancestor background (platform-drawn native backgrounds are not in ViewStyle).