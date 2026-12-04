---
name: Aquathlon results explorer
description: A conventional sports-results interface for scanning ranks and comparing finish times.
colors:
  accent: "#2f5da5"
  focus: "#2f5da5"
  athlete-underline: "#607da8"
  plot-band: "#dce7f7"
  plot-edge: "#6b86ae"
  ink: "#232832"
  muted: "#505968"
  paper: "#fff"
  canvas: "#f5f6f8"
  mist: "#ecedf1"
  line: "#d5dbe4"
  rule: "#e1e5eb"
  control: "#fff"
  control-line: "#798294"
  backdrop: "#2328329e"
  gold-bg: "#fff0cb"
  gold-ink: "#604400"
  silver-bg: "#e0eaf3"
  silver-ink: "#304a62"
  bronze-bg: "#f7e5d9"
  bronze-ink: "#713d26"
  fourth-bg: "#dcefe7"
  fourth-ink: "#215b50"
  accent-dark: "#a3c6ff"
  focus-dark: "#a3c6ff"
  athlete-underline-dark: "#88a5cd"
  plot-band-dark: "#304661"
  plot-edge-dark: "#8daacf"
  ink-dark: "#e9eff8"
  muted-dark: "#b4c2d6"
  paper-dark: "#222a36"
  canvas-dark: "#181d27"
  mist-dark: "#2d3746"
  line-dark: "#465266"
  rule-dark: "#384455"
  control-dark: "#1c2330"
  control-line-dark: "#8594a9"
  backdrop-dark: "#0c121cb3"
  gold-bg-dark: "#4c3d21"
  gold-ink-dark: "#f9df9a"
  silver-bg-dark: "#304657"
  silver-ink-dark: "#d5e9fb"
  bronze-bg-dark: "#50372e"
  bronze-ink-dark: "#ffc9ad"
  fourth-bg-dark: "#284a43"
  fourth-ink-dark: "#a7e9d7"
typography:
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "1rem"
    lineHeight: 1.5
  headline:
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.18
    letterSpacing: "-.028em"
  headline-compact:
    fontSize: "1.65rem"
    fontWeight: 700
    lineHeight: 1.18
    letterSpacing: "-.028em"
  dialog-title:
    fontSize: "1.35rem"
    lineHeight: 1.2
  label:
    fontSize: ".875rem"
    fontWeight: 650
  metadata:
    fontSize: ".8125rem"
    fontWeight: 550
  button:
    fontWeight: 650
  input:
    fontSize: "1rem"
    fontWeight: 500
  nav:
    fontWeight: 550
  place:
    fontWeight: 700
rounded:
  control: ".3125rem"
  place-label: ".125rem"
  plot-marker: ".2rem"
spacing:
  filter-gap: ".75rem"
  filter-padding: ".75rem"
  compact-filter-gap: ".55rem"
  compact-filter-padding: ".6rem"
  button-padding: ".35rem .75rem"
  input-padding: ".4rem .6rem"
  nav-link-padding: ".7rem 0 .62rem"
  place-label-padding: ".13rem .43rem"
  table-cell-padding: ".35rem .75rem"
components:
  button:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "{spacing.button-padding}"
  button-text:
    backgroundColor: "transparent"
    textColor: "{colors.accent}"
    typography: "{typography.button}"
    padding: ".35rem"
  button-athlete:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    padding: "0"
  button-theme:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "{spacing.button-padding}"
  input-search:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
    typography: "{typography.input}"
    rounded: "{rounded.control}"
    padding: "{spacing.input-padding}"
  view-nav:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted}"
    typography: "{typography.nav}"
    padding: "{spacing.nav-link-padding}"
  place-label-gold:
    backgroundColor: "{colors.gold-bg}"
    textColor: "{colors.gold-ink}"
    typography: "{typography.place}"
    rounded: "{rounded.place-label}"
    padding: "{spacing.place-label-padding}"
  place-label-silver:
    backgroundColor: "{colors.silver-bg}"
    textColor: "{colors.silver-ink}"
    typography: "{typography.place}"
    rounded: "{rounded.place-label}"
    padding: "{spacing.place-label-padding}"
  place-label-bronze:
    backgroundColor: "{colors.bronze-bg}"
    textColor: "{colors.bronze-ink}"
    typography: "{typography.place}"
    rounded: "{rounded.place-label}"
    padding: "{spacing.place-label-padding}"
  place-label-fourth:
    backgroundColor: "{colors.fourth-bg}"
    textColor: "{colors.fourth-ink}"
    typography: "{typography.place}"
    rounded: "{rounded.place-label}"
    padding: "{spacing.place-label-padding}"
  table-shell:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    width: "100%"
---

# Design System: Aquathlon results explorer

## Overview

**Creative North Star: "The conventional results sheet"**

The data holds the page together. Use a compact hierarchy and flat, ruled surfaces so athletes can scan their own standing as easily as they can explore the wider field.

**Key Characteristics:**
- Neutral paper and slate themes with blue interaction.
- Compact, ruled results with low-radius controls.
- The same place-color meanings in both themes.

## Colors

### Primary
- **Interaction blue:** Links, selected view, keyboard focus and comparison emphasis. A separate underline token keeps athlete-name buttons identifiable without making all names blue. The plot band and edge mark the timed range.

### Secondary
- **Place pairs:** Gold for 1st, silver for 2nd, bronze for 3rd and green for 4th. Use each background with its matching ink and a text or numeric label.

### Neutral
- **Paper and slate:** Canvas surrounds paper surfaces; mist distinguishes headings and hover states. Ink carries results; muted ink carries supporting information. Lines separate surfaces, rules divide rows, and control lines outline fields.

Unsuffixed color keys describe the light default and match the CSS custom property names. The `-dark` values replace those same properties under `:root[data-theme='dark']`.

**The Place Colors Rule.** Reserve gold, silver, bronze and green for their places; keep the surrounding interface neutral.

## Typography

Use system UI throughout. Body and text inputs use the browser-relative `1rem` baseline; the root line height is `1.5`. View headings are compact (`2rem`, weight `700`), with a `1.65rem` narrow variant. Filter labels use `.875rem`; rank metadata and plot markers use `.8125rem`. Use tabular numerals for rank, tallies and plotted-place values.

## Layout

**The Compact Results Rule.** Reflow filters and plot structure before reducing type; preserve readable data and full-height controls at narrow widths.

| Named width | Implemented scale |
| --- | --- |
| Wide, above `55rem` | Centered wrapper `min(100% - 4rem, 73.75rem)`; rankings filters `1:1:1:1.2`, depth filters `2:1:1`; rank and place columns `4.625rem` and `7rem`. |
| Fluid columns, `≤55rem` | Place columns become `12%`. |
| Stacked depth, `≤48rem` | Wrapper `min(100% - 2rem, 72rem)`; two filter tracks with event full width. Depth rows become one column; the axis moves to column one and redundant headings hide. Rank cells use `.45rem .4rem` padding. |
| Short place labels, `≤40rem` | Place columns become `2.75rem`; gold, silver and bronze switch to `1st`, `2nd`, `3rd` visually. Theme control shows only its icon, retaining the accessible name. |
| Narrow gutters, `≤31rem` | Wrapper `calc(100% - 1.25rem)`; rank/place columns `2.75rem`/`2.35rem`, rank-cell inline padding `.2rem`. Heading and place labels use compact type; filter gap and padding step down to `.55rem` and `.6rem`. |

## Elevation & Depth

**The Flat Results Rule.** Separate surfaces with tone and 1px rules, not shadows. The detail dialog uses a themed dimming backdrop; the visual system adds no motion transitions.

## Shapes

Controls and the detail dialog use a small `.3125rem` radius. Place labels are squarer (`.125rem`); numbered plot markers use `.2rem`. Results shells stay square and use block-edge borders.

## Components

- **Buttons:** Neutral outlined buttons use a `2.75rem` minimum height, mist on hover and an accent border on press. Text actions use blue without a border; athlete-name buttons use underlined ink and a `1.5rem` minimum height. The pressed theme toggle uses mist and blue.
- **Inputs:** Use a control fill and outline, `2.75rem` minimum height, muted placeholder and blue caret. Selects add a themed chevron; forced colors restores native select appearance. Keyboard focus uses a `2px` outline with `3px` offset, inset where needed for grouped controls.
- **View navigation:** Wrap plain links, with muted default text and blue hover/current text. The current view adds a `.1875rem` underline and weight `650`; keyboard focus is inset.
- **Place labels:** Use compact, bold text on the matching place fill. Keep the full accessible names for the abbreviated medal headings.
- **Table shell:** Paper with top and bottom lines, a mist header, and row separators. Use a fixed, collapsed table; left-align athlete names and center numerical columns. Let long athlete names wrap.

## Do's and Don'ts

- **Do** keep published places, derived comparisons and missing results visually distinct.
- **Do** keep text or numbers alongside semantic place colors.
- **Don't** tint general controls or surfaces with place colors.
- **Don't** add shadows or card chrome around ordinary results.
