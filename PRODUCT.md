# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Age-group aquathletes looking up their results, checking their standing, or comparing their times with peers.
- Results enthusiasts and analysts exploring athlete records, competitive depth, and patterns across races.

Personal benchmarking and broader results exploration are equal priorities.

## Product Purpose

Make published World Triathlon age-group aquathlon results useful beyond an individual race results page. Users should be able to find an athlete, understand their standing across a chosen set of races, and see how recorded times compare across categories at an event.

## Positioning

The explorer combines a configurable, cross-race leaderboard with recorded finish-time comparisons. The leaderboard counts published age-group places; Category depth answers a different question: where a recorded finish time places in a chosen field. That comparison is derived, not an official overall result.

## Operating Context

The latest available year is selected by default. Users can select another year or **All years** and narrow the scope by region. World Championships are grouped under **Worlds**, not under the host region. The URL carries the active view and filters for bookmarking and sharing.

The browser app is static: no database, backend, user accounts, or API key is required to use it. A separate importer uses the World Triathlon API to update the checked-in snapshots; the build publishes only the fields the explorer uses. The data reflects those snapshots, not a live feed.

## Capabilities and Constraints

- **Athlete rankings:** Across the selected races, compare counts of first places, then second places, third places, and every lower place in order. Exact ties share a rank. If the visible counts are identical but ranks differ, show the lower placing that separates them. Nation, category, and age group come from the latest recorded race in the selection. Nation, category, and age-group filters define the ranking field; name search finds athletes without changing their rank.
- **Category depth:** Plot each category’s top four on a shared overall-place scale. Choose which categories to display independently of the comparison field (**All finishers**, **Female**, or **Open**). Group valid finishes by recorded course and date. Equal times share a place. A time from outside the field is placed as if added on its own; comparisons do not measure course difficulty.
- **Compare a competitor:** Choose a specific result from any race in the dataset and keep its recorded time selected across target races and years. Distinguish actual category places from hypothetical placements. Cross-race comparisons use raw times, with no distance or conditions adjustment. Rank results with unlisted distances separately by event and race date, without assuming a course.
- **History:** Compare one athlete’s results across all years or line up two athletes by event, independent of the rankings and depth filters. Only show gaps for unambiguous timed results with matching recorded dates and distances.

## Brand Commitments

Use a conventional, minimalist sports-results interface. Keep both light and dark modes and preserve the place-color mapping in both: gold for 1st, silver for 2nd, bronze for 3rd, and green for 4th. Keep the surrounding interface neutral rather than green-tinted.

## Evidence on Hand

- `results/aquathlon-YYYY.jsonl`: checked-in World Triathlon program and result snapshots. Use the races and results actually present; do not imply the archive is exhaustive.
- The app lists covered events and links to source results. `README.md` documents ranking rules, comparison rules, and how to refresh the source data.
- The existing product name is **Aquathlon results explorer**. `src/mark.svg` is the product mark; `src/otter.svg` marks the selected competitor in Category depth.

## Product Principles

- Give personal benchmarking and open-ended exploration equal weight.
- Make the selected races, comparison field, and ranking rules clear enough that users can explain what they are seeing.
- Keep published placings, derived comparisons, and missing results distinct. Do not present a hypothetical place as official or a missing result as zero.
- Keep views shareable without an account.
