import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { combineSeasons, prepareSeason } from './source.mjs';

const root = new URL('../', import.meta.url);
const entries = await readdir(new URL('results/', root), { withFileTypes: true });
const seasons = entries.flatMap((entry) => {
  const match = /^aquathlon-(\d{4})\.jsonl$/.exec(entry.name);
  return entry.isFile() && match ? [[match[1], entry.name]] : [];
}).sort((a, b) => b[0].localeCompare(a[0]));

if (!seasons.length) throw new Error('Add at least one results/aquathlon-YYYY.jsonl file.');
const data = await Promise.all(seasons.map(async ([year, file]) => {
  const path = `results/${file}`;
  return [year, prepareSeason(await readFile(new URL(path, root), 'utf8'), path)];
}));

const allYears = combineSeasons(data);
const target = new URL('dist/', root);
await rm(target, { recursive: true, force: true });
await cp(new URL('src/', root), target, { recursive: true });
await mkdir(new URL('data/', target));
await writeFile(new URL('data/seasons.json', target), JSON.stringify(seasons.map(([year]) => year)));
await Promise.all([...data, ['all', allYears]].map(([year, season]) =>
  writeFile(new URL(`data/${year}.json`, target), JSON.stringify(season))
));
console.log(`Built dist/ for ${seasons.map(([year]) => year).join(', ')}`);
