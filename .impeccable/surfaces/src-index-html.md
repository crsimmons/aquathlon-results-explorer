---
version: 1
slug: "src-index-html"
primary_target: "src/index.html"
related_targets: ["src/styles.css","src/app.js"]
---

# Results explorer

Mode: Operate. Primary target: `src/index.html` (Athlete rankings and Category depth).

Both personal benchmarking and broader results exploration matter. Keep the existing race scope, ranking and chart controls, shareable state, methodology, source coverage, and recovery paths. Use World Athletics and Swimcloud as craft benchmarks for clear results, not for branding or feature parity.

## Direction contract

**THESIS:** A conventional sports results explorer whose data, rather than generic card chrome, holds the page together.

**OWN-WORLD:** Neutral paper and slate themes, blue for interaction, flat ruled results, low-radius controls, and the existing gold, silver, bronze, and green place colors in both themes.

**STORY:** Choose a season or race scope, filter or find an athlete, scan results, then open detail or compare finish times on the shared chart axis.

**FIRST VIEWPORT:** Compact product bar with year and theme, two underlined view links, then title, race scope, one horizontal filter strip, and the result count and leaderboard. Category depth mirrors that order, with the event and the shared place scale leading its data. Opening an athlete row or numbered plot result shows the evidence without changing the result scope. No extra motion.

**FORM:** User-selected category standard from round 2; code-led; approved first-viewport sketch: `.impeccable/mocks/decision/conventional-r2.html`; seed:ad8dc9c7e581e6d9.

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
