# Aquathlon results explorer

A static explorer for World Triathlon age-group aquathlon results. Use **Race regions** to include Africa, Americas, Asia, Europe, Oceania, or Worlds in rankings or category depth. World Championships are grouped under Worlds rather than their host region. When you choose a year or All years, every race in that period is included by default. The URL captures the active filters so a view can be shared or bookmarked. The site has no database, backend, API keys, or user accounts.

- **Athlete rankings:** golds first, then silvers, bronzes, fourths, and counts at every lower placing in order. Exact ties share a rank. When the visible counts match but ranks differ, the leaderboard shows which lower placing separates them. Choose any combination of races, such as the World and European Championships. Uncheck races to exclude them from the rankings; use **Show all races** to restore them. Nation, category, and latest recorded age group within the selection further define the field. Name search finds athletes without changing their rank.
- **Category depth:** each category’s top four are plotted on the same overall place scale for the selected event and course. Choose which categories to show separately from the comparison field (all finishers, Female, or Open). An athlete outside the selected field is shown where their time would place if added on its own. Select a place to see the athlete and their finish time. Under **Test a finish time against this field**, search by name, nation, race, or year. Select a specific result from any year or region; its recorded time stays selected as you change the target event or year. An otter marks where the time would place in the target field. A double ring and **Actual** label appear only for the category the selected result came from. Cross-race comparisons use raw times, with no adjustment for distance or conditions. If the selected result has recorded distances, you can restrict the target event list and chart to the same sequence of sports and distance per leg. Choose **Same or unlisted distances** to include older races without allowing known mismatches. Unlisted distances get a separate raw-time field per race date, even without a selected competitor. Non-finishers and invalid times are not plotted. Equal times share a place. Derived places are not official results.
- **History:** search for one or two athletes across all years, or open **Compare across years** from a result. A solo history shows time changes from the previous dated finish with the same recorded format and distances, without adjusting for conditions. Filter by course or show only events both athletes entered. A gap is shown only for a single timed finish per athlete at the same event, on the same recorded date and format. Other results remain visible without an inferred gap.

## Run locally

Use Node.js 22 or later. No dependencies to install.

```sh
npm test
npm run build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173).

## Fetch World Triathlon results

The importer needs Python 3.10 or later and a [World Triathlon API key](https://developers.triathlon.org/docs/register-and-manage-your-app). It uses only the Python standard library. From the repository root:

```sh
export WORLD_TRIATHLON_API_KEY='your-key'
python3 bin/fetch_world_triathlon_results.py 2026
npm run build
```

Pass one year or several, for example `python3 bin/fetch_world_triathlon_results.py 2022 2023 2024 2025 2026`. With no years, it defaults to 2026. The importer also accepts the existing `API_KEY` environment variable. It discovers individual age-group aquathlons worldwide, then writes one program object per line directly to [`results/aquathlon-YYYY.jsonl`](results/). It preserves empty result arrays and skips missing (`null`) listings or results. Each year is updated independently: if a request or validation fails, that year’s previous snapshot is left untouched, the other years are still attempted, and the command exits nonzero. No intermediate event manifest is needed.

Use `python3 bin/fetch_world_triathlon_results.py --all-years` to scan the full World Triathlon archive. The script groups events by the year of their start date and writes a snapshot only for years with published age-group results. Events without a usable date are skipped. Don't combine `--all-years` with explicit years.

Result downloads run up to five requests at a time within each competition. Override the limit with `--concurrency N` in either mode. Use `--concurrency 1` for sequential downloads.

The build detects all matching years automatically. The selector defaults to the newest one; select **All years** to rank athletes across seasons or browse any included event in Category depth. Men’s and Open programs share the Open comparison field. Only the fields used by the explorer are written to `dist/data/`; the raw exports are not served by the app.

Run `python3 -m unittest discover -s test -p 'test_*.py'` to test the importer without an API key.

To list event names worldwide across all years, run `./bin/list_world_triathlon_aquathlon_events.sh` with the same API key. It uses `curl` and `jq` and does not write any result files.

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
