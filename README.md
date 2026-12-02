# Aquathlon results explorer

A static explorer for age-group aquathlon races in World Triathlon’s Europe region and the World Aquathlon Championships wherever they take place. Both are included by default. The site has no database, backend, API keys, or user accounts.

- **Athlete rankings:** golds first, then silvers, bronzes, fourths, and counts at every lower placing in order. Exact ties share a rank. When the visible counts match but ranks differ, the leaderboard shows which lower placing separates them. Choose any combination of races, such as the World and European Championships. Leave the race selection empty to rank across all included races. Nation, category, and latest recorded age group within the selection further define the field. Name search finds athletes without changing their rank.
- **Category depth:** each category’s top four are plotted on the same overall place scale for the selected event and course. Choose which categories to show separately from the comparison field (all finishers, Female, or Open). An athlete outside the selected field is shown where their time would place if added on its own. Select a place to see the athlete and their finish time. The app compares recorded times on the same course and date, excludes non-finishers and invalid times, and gives equal times the same place. This is a derived comparison, not an official overall result.

## Run locally

Use Node.js 22 or later. No dependencies to install.

```sh
npm test
npm run build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173).

## Update results

Put a file named `aquathlon-YYYY.jsonl` in [`results/`](results/), with one World Triathlon program object per line, as produced by the [results downloader](https://github.com/crsimmons/aquathlon-results). The build detects all matching years automatically. The selector defaults to the newest one; select **All years** to rank athletes across seasons or browse any included event in Category depth. Use the year’s existing filename to replace a snapshot. The explorer reads individual age-group aquathlon programs. Men’s and Open programs share the Open comparison field; relays and teams are excluded. Only the fields used by the explorer are written to `dist/data/`; the raw exports are not served by the app.

## Deploy to Cloudflare Pages

In Cloudflare, go to **Workers & Pages** and [import this GitHub repository as a Pages project](https://developers.cloudflare.com/pages/get-started/git-integration/). Use these settings:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | Repository root (leave blank) |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |

Use the v3 build image (Node.js 22 by default), or set `NODE_VERSION` to `22` if the project uses an older image. No Pages Functions, Wrangler config, or GitHub Actions workflow is needed. Commit the source and JSONL files, not `dist/`. Pages rebuilds when changes are pushed to the configured branch.
