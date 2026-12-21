import assert from 'node:assert/strict';
import test from 'node:test';
import { combineSeasons, prepareSeason } from '../scripts/source.mjs';
import { courseFormat, datasetCompetitors, eventDepth, eventsInGroups, eventsWithCourse, rankAthletes, seasonAthletes, timeInMillis } from '../src/analysis.js';

const course = [{ segment: 'Swim', distance: 1000 }, { segment: 'Run', distance: 5000 }];
const result = (id, place, time = '00:30:00', fields = {}) => ({
  athlete_id: id,
  athlete_full_name: `Athlete ${id}`,
  athlete_gender: 'female',
  athlete_noc: 'GBR',
  athlete_country_name: 'Great Britain',
  position: place,
  total_time: time,
  ...fields,
});
const program = (id, results, fields = {}) => ({
  event_id: 100,
  prog_id: id,
  prog_name: '25-29 Female AG',
  is_race: true,
  prog_date: '2026-07-18',
  prog_distances: course,
  results,
  event: {
    event_title: '2026 Europe Triathlon Aquathlon Championships Banyoles',
    event_region_name: 'Europe',
    event_date: '2026-07-18',
    event_listing: 'https://www.triathlon.org/events/banyoles',
  },
  ...fields,
});
const seasonOf = (...rows) => prepareSeason(rows.map((row) => JSON.stringify(row)).join('\n'));

test('normalizes JSONL, omits irrelevant programs and keeps empty age groups', () => {
  const entries = [
    program(1, [], { prog_name: 'Elite Women' }),
    program(2, [], { team: true }),
    program(3, [], { prog_name: '80-84 Open AG' }),
    program(4, [result(1, '2'), result(2, 'DNF', 'DNF')], { event: { event_region_name: 'Europe', event_listing: 'javascript:alert(1)' } }),
  ];
  const data = prepareSeason('\n' + entries.map((row) => JSON.stringify(row)).join('\r\n') + '\n');
  assert.deepEqual(data.programs.map(({ id, age, division }) => [id, age, division]), [[3, '80–84', 'open'], [4, '25–29', 'female']]);
  assert.deepEqual(data.programs[1].results.map(({ place, status }) => [place, status]), [[2, null], [null, 'DNF']]);
  assert.equal(data.events[0].name, 'Banyoles');
  assert.equal(seasonOf(entries[3]).events[0].url, null);
  assert.equal('athlete_id' in data.programs[1].results[0], false);
});

test('recognizes age-group names beyond standard championship labels', () => {
  const season = seasonOf(
    program(1, [], { prog_name: 'Aquathlon Age Group Women 25-29' }),
    program(2, [], { prog_name: '40-44 Male AG' }),
    program(3, [], { prog_name: 'Age Group Aquathlon', prog_gender: 'female', prog_min_age: 30, prog_max_age: 34 }),
    program(4, [], { prog_name: 'Age Group Open Aquathlon' }),
    program(5, [], { prog_name: 'Aquathlon Age Group Relay Women' }),
  );
  assert.deepEqual(season.programs.map(({ age, division }) => [age, division]), [
    ['25–29', 'female'], ['40–44', 'open'], ['30–34', 'female'], ['Age band not recorded', 'open'],
  ]);
});

test('reports bad JSONL lines and duplicate programs instead of silently counting them', () => {
  assert.throws(() => prepareSeason('\n{', 'aquathlon-2026.jsonl'), /aquathlon-2026\.jsonl:2:/);
  assert.throws(() => seasonOf(program(1, []), program(1, [])), /Duplicate program 1/);
  assert.throws(() => seasonOf(program(1, [result(null, 1)])), /Expected an athlete ID/);
});

test('compares every placing, preserves exact ties, uses latest metadata and excludes athletes without a placing', () => {
  const season = seasonOf(
    program(1, [result(1, 1), result(2, 1), result(3, 1), result(4, 2), result(5, 'DNF')]),
    program(2, [
      result(1, '6', '00:40:00', { athlete_full_name: 'Ána Silva', athlete_gender: 'male', athlete_noc: 'ESP', athlete_country_name: 'Spain' }),
      result(2, 5), result(3, 5), result(4, 2), result(5, null),
    ], { event_id: 200, prog_date: '2026-11-20', prog_name: '30-34 Female AG' }),
  );
  const athletes = seasonAthletes(season);
  assert.equal(athletes.length, 4);
  assert.deepEqual(rankAthletes(athletes).matches.map(({ id, rank }) => [id, rank]), [[2, 1], [3, 1], [1, 3], [4, 4]]);
  const search = rankAthletes(athletes, { query: 'ana silva' });
  assert.equal(search.fieldSize, 4);
  assert.equal(search.matches[0].rank, 3);
  assert.equal(search.matches[0].tied, false);
  assert.deepEqual(search.matches[0].tieBreak, { place: 5, count: 0, higherCount: 1, higherRank: 1 });
  const filtered = rankAthletes(athletes, { noc: 'ESP', sex: 'male', age: '30–34' });
  assert.equal(filtered.fieldSize, 1);
  assert.equal(filtered.matches[0].rank, 1);
  assert.equal(filtered.matches[0].tieBreak, null);
  assert.equal(filtered.matches[0].finishes, 2);
  assert.equal(rankAthletes(athletes, { age: '25–29' }).fieldSize, 0);
});

test('keeps worldwide results and groups Worlds separately from the host region', () => {
  const season = seasonOf(
    program(1, [result(1, 1)], { event: { event_region_name: ' Europe ' } }),
    program(2, [result(1, 1)], { event_id: 200, event: { event_region_name: 'Asia', event_categories: [{ cat_id: 348 }] } }),
    program(3, [result(3, 1)], { event_id: 300, event: { event_region_id: 12 } }),
    program(4, [result(4, 1)], { event_id: 400, event: { event_region_id: 13 } }),
    program(5, [], { event_id: 500, event: { event_region_id: 11 } }),
    program(6, [], { event_id: 600, event: { event_region_id: 14 } }),
    program(7, [], { event_id: 700, event: { event_region_id: 10, event_categories: [{ cat_name: 'World Championships' }] } }),
    program(8, [], { event_id: 800, event: {} }),
  );
  assert.deepEqual(season.events.map(({ group }) => group), ['europe', 'worlds', 'africa', 'asia', 'americas', 'oceania', 'worlds', 'unknown']);
  const ids = (groups) => eventsInGroups(season.events, groups).map(({ id }) => id);
  assert.deepEqual(ids(new Set(['europe', 'worlds'])), [100, 200, 700]);
  assert.deepEqual(ids(new Set(['asia', 'africa'])), [300, 400]);
  assert.deepEqual(ids(new Set()), []);
  assert.equal(ids(null).length, 8);
  const included = new Set(ids(new Set(['europe', 'worlds'])));
  assert.equal(rankAthletes(seasonAthletes(season, included)).matches[0].finishes, 2);
});

test('combines years without double-counting a repeated program and uses the latest athlete metadata', () => {
  const original = program(9, [result(1, 2)], {
    event: { event_region_name: 'Europe', event_date: '2025-07-18' },
    prog_date: '2025-07-18',
  });
  const older = seasonOf(original);
  const newer = seasonOf(
    { ...original, results: [result(1, 1)] },
    program(1, [result(1, 1)], {
      event_id: 200,
      event: { event_region_name: 'Europe' },
      prog_date: null,
      prog_name: '30-34 Female AG',
    }),
  );
  const combined = combineSeasons([['2025', older], ['2026', newer]]);
  assert.equal(combined.programs.length, 2);
  assert.deepEqual(combined.events.map(({ id, year }) => [id, year]), [[200, '2026'], [100, '2025']]);
  const [athlete] = seasonAthletes(combined);
  assert.equal(athlete.finishes, 2);
  assert.equal(athlete.counts.get(1), 2);
  assert.equal(athlete.age, '30–34');
  assert.throws(() => combineSeasons([['2025', older], ['2026', seasonOf({ ...original, event_id: 200 })]]),
    /Program 9 belongs to conflicting events/);
});

test('race combinations only count results and athlete metadata from included events', () => {
  const season = seasonOf(
    program(1, [result(1, 1), result(2, 2)]),
    program(2, [result(1, 3), result(2, 1)], { event_id: 200, prog_date: '2026-08-19' }),
    program(3, [result(2, 1), result(3, 2)], { event_id: 300, prog_date: '2026-09-19', prog_name: '30-34 Female AG' }),
  );
  const [all] = rankAthletes(seasonAthletes(season)).matches;
  assert.equal(all.id, 2);
  assert.equal(all.age, '30–34');
  assert.equal(all.counts.get(1), 2);

  const selection = rankAthletes(seasonAthletes(season, new Set([100, 200]))).matches;
  assert.deepEqual(selection.map(({ id, rank, age }) => [id, rank, age]), [[2, 1, '25–29'], [1, 2, '25–29']]);
  assert.deepEqual(selection[0].history.map((entry) => entry.program.event), [200, 100]);
  assert.equal(selection[0].counts.get(1), 1);
});

test('reports the first hidden difference against the next higher rank for everyone tied at the lower rank', () => {
  const people = [
    { id: 1, name: 'Ace', counts: new Map([[2, 1], [5, 2], [6, 1]]) },
    { id: 2, name: 'Bea', counts: new Map([[2, 1], [5, 1], [7, 1]]) },
    { id: 3, name: 'Cy', counts: new Map([[2, 1], [5, 1], [7, 1]]) },
    { id: 4, name: 'Dan', counts: new Map([[2, 1], [5, 1]]) },
    { id: 5, name: 'Eve', counts: new Map([[4, 1], [5, 2]]) },
  ];
  const { matches } = rankAthletes(people);
  assert.deepEqual(matches.map(({ rank, tieBreak }) => [rank, tieBreak?.place ?? null]), [
    [1, null], [2, 5], [2, 5], [4, 7], [5, null],
  ]);
  assert.deepEqual(matches[3].tieBreak, { place: 7, count: 0, higherCount: 1, higherRank: 2 });
  const [searched] = rankAthletes(people, { query: 'cy' }).matches;
  assert.equal(searched.tied, true);
  assert.deepEqual(searched.tieBreak, { place: 5, count: 1, higherCount: 2, higherRank: 1 });
});

test('converts finish times to comparable values without treating invalid times as fast finishes', () => {
  assert.equal(timeInMillis('01:02:03.04'), 3723040);
  assert.equal(timeInMillis('00:00:03,4'), 3400);
  for (const value of ['00:00:00', '00:60:00', 'DNF', '00:00', '4', null, '-01:12:34']) {
    assert.equal(timeInMillis(value), null);
  }
});

test('compares by time within an event, course, and selected field; preserves missing ranks and ties', () => {
  const season = seasonOf(
    program(1, [result(1, 1), result(2, 2), result(3, 3, '00:00:00'), result(4, 'DSQ', '00:20:00')]),
    program(2, [result(5, 1, '00:25:00'), result(6, 2, '00:32:00')], { prog_name: '25-29 Open AG' }),
    program(3, [result(7, 1, '00:18:00')], { prog_name: '16-19 Open AG', prog_distances: [{ segment: 'Run', distance: 2500 }] }),
    program(4, [result(8, 1, '00:18:00')], { event_id: 200 }),
    program(5, [result(9, 1, '00:18:00')], { prog_date: '2026-07-19' }),
    program(6, [result(10, 1, '00:18:00')], { prog_distances: [] }),
    program(7, [result(11, 1, '00:18:00')], { prog_date: null }),
  );
  const groups = eventDepth(season, 100);
  assert.equal(groups.length, 5);
  const main = groups.find((group) => group.fieldSize === 4);
  assert.equal(main.placed, 5);
  assert.deepEqual(main.categories[0].top.map((rows) => rows.map((row) => row.overall)), [[2], [2], [null], []]);
  assert.deepEqual(main.categories[1].top.map((rows) => rows.map((row) => row.overall)), [[1], [4], [], []]);
  const female = eventDepth(season, 100, { categories: 'female', field: 'female' }).find((group) => group.fieldSize === 2);
  assert.equal(female.categories[0].top[0][0].overall, 1);
  assert.equal(female.categories[0].hypothetical, false);
  const unverified = groups.find((group) => !group.course);
  assert.equal(unverified.fieldSize, 1);
  assert.equal(unverified.categories.length, 1);
  assert.equal(unverified.categories[0].top[0][0].overall, 1);
  assert.equal(groups.find((group) => !group.date).fieldSize, 0);
});

test('keeps displayed age groups independent from the reference field', () => {
  const season = seasonOf(
    program(1, [
      result(1, 1, '00:24:00'), result(2, 2, '00:25:00'),
      result(3, 3, '00:31:00'), result(4, 4, '00:36:00'),
    ]),
    program(2, [result(5, 1, '00:25:00'), result(6, 2, '00:35:00'), result(7, 3, '00:00:00'), result(8, 'DNF', '00:26:00')], { prog_name: '25-29 Open AG' }),
    program(3, [result(9, 1, '00:36:00')], { prog_date: '2026-07-19' }),
    program(4, [result(10, 1, '00:22:00')], { prog_name: '30-34 Open AG', prog_distances: [{ segment: 'Run', distance: 2500 }] }),
  );
  const [againstOpen, otherDate] = eventDepth(season, 100, { categories: 'female', field: 'open' });
  assert.equal(againstOpen.categories.length, 1);
  const [female] = againstOpen.categories;
  assert.equal(female.hypothetical, true);
  assert.equal(againstOpen.fieldSize, 2);
  assert.equal(againstOpen.placed, 3);
  // Each athlete is compared on their own, including ties and placing after the last reference finisher.
  assert.deepEqual(female.top.map((rows) => rows[0].overall), [1, 1, 2, 3]);
  assert.equal(otherDate.fieldSize, 0);
  assert.equal(otherDate.categories[0].top[0][0].overall, null);

  const [againstCombined] = eventDepth(season, 100, { categories: 'female' });
  assert.equal(againstCombined.fieldSize, 6);
  assert.equal(againstCombined.categories[0].hypothetical, false);
  assert.deepEqual(againstCombined.categories[0].top.map((rows) => rows[0].overall), [1, 2, 4, 6]);

  const [allAgainstFemale] = eventDepth(season, 100, { field: 'female' });
  assert.equal(allAgainstFemale.fieldSize, 4);
  assert.deepEqual(allAgainstFemale.categories.map(({ hypothetical }) => hypothetical), [false, true]);
  assert.deepEqual(allAgainstFemale.categories[1].top.map((rows) => rows[0]?.overall), [2, 4, null, undefined]);
});

test('plots a competitor by time while distinguishing official and hypothetical category places', () => {
  const season = seasonOf(
    program(1, [result(1, 5, '00:25:00'), result(2, 1, '00:21:00')]),
    program(2, [result(3, 1, '00:22:00'), result(4, 2, '00:25:00'), result(5, 3, '00:27:00'),
      result(6, 'DNF', '00:20:00'), result(7, 4, '00:00:00')], { prog_name: '25-29 Open AG' }),
    program(3, [result(8, 1, '00:10:00')], { prog_name: '30-34 Open AG' }),
    program(4, [result(9, 1, '00:12:00')], { prog_name: '30-34 Female AG', prog_date: '2026-07-19' }),
    program(5, [result(10, 1, '00:15:00')], { prog_name: '35-39 Open AG', prog_distances: [{ segment: 'Run', distance: 2500 }] }),
    program(6, [result(11, 1, '00:08:00')], { event_id: 200 }),
    program(7, [result(12, 1, '00:00:00')], { prog_name: '35-39 Female AG' }),
  );
  const competitors = datasetCompetitors(season).filter(({ event }) => event.id === 100);
  assert.equal(competitors.length, 11);
  const competitor = competitors.find(({ key }) => key === '1-1');
  const groups = eventDepth(season, 100, { competitor, field: 'open' });
  const [active] = groups.filter(({ overlay }) => overlay);
  assert.equal(groups.filter(({ overlay }) => overlay).length, 1);
  assert.deepEqual(active.overlay, { overall: 3, hypothetical: true });
  assert.deepEqual(active.categories.map(({ competitorPlace }) => competitorPlace), [
    { actual: true, place: 5 },
    { actual: false, place: null, fieldSize: 0, tied: false },
    { actual: false, place: 2, fieldSize: 3, tied: true },
    { actual: false, place: 2, fieldSize: 1, tied: false },
  ]);
});

test('keeps each source result selectable and compares its exact time across races and years', () => {
  const source = seasonOf(program(1, [result(1, 2, '00:30:00'), result(2, 'DNF', '00:20:00')], {
    prog_date: '2025-07-18', prog_distances: [], event: { event_date: '2025-07-18' },
  }));
  const target = seasonOf(
    program(2, [result(1, 1, '00:22:00'), result(3, 2, '00:29:00')], { event_id: 200 }),
    program(3, [result(4, 1, '00:30:00')], { event_id: 200, prog_distances: [{ segment: 'Run', distance: 2500 }] }),
    program(4, [result(5, 1, '00:24:00')], { event_id: 200, prog_distances: [] }),
    program(5, [result(6, 1, '00:31:00')], { event_id: 300 }),
    program(6, [result(7, 1, '00:00:00')], { event_id: 400 }),
  );
  const dataset = combineSeasons([['2025', source], ['2026', target]]);
  const competitors = datasetCompetitors(dataset);
  assert.deepEqual(competitors.filter(({ result }) => result.id === 1).map(({ key, event }) => [key, event.year]), [
    ['2-1', '2026'], ['1-1', '2025'],
  ]);
  const competitor = competitors.find(({ key }) => key === '1-1');
  const groups = new Map(eventDepth(target, 200, { competitor }).map((group) => [group.categories[0].program.id, group]));
  for (const [id, place, fieldSize, tied] of [[2, 3, 2, false], [3, 1, 1, true], [4, 2, 1, false]]) {
    const group = groups.get(id);
    assert.deepEqual(group.overlay, { overall: place, hypothetical: true });
    assert.equal(group.fieldSize, fieldSize);
    assert.deepEqual(group.categories[0].competitorPlace, { actual: false, place, fieldSize, tied });
  }
  assert.equal(eventDepth(target, 200).find(({ course }) => !course).fieldSize, 1);
  assert.equal(eventDepth(target, 300, { competitor })[0].overlay.overall, 1);
  assert.equal(eventDepth(target, 400, { competitor })[0].overlay.overall, null);
  const [againstOpen] = eventDepth(target, 200, { competitor, field: 'open' });
  assert.equal(againstOpen.overlay.overall, null);
  assert.ok(againstOpen.categories[0].competitorPlace); // Category rank is independent of the plot field.

  const nonFinisher = competitors.find(({ key }) => key === '1-2');
  for (const group of eventDepth(target, 200, { competitor: nonFinisher })) {
    assert.equal(group.overlay.overall, null);
    assert.equal(group.categories[0].competitorPlace, null);
  }
});

test('filters events and comparison fields by ordered leg distances, ignoring lap counts and leg numbering', () => {
  const legs = (first, last) => [
    { segment: 'run', distance: first }, { segment: 'swim', distance: 1000 }, { segment: 'run', distance: last },
  ];
  const format = courseFormat(legs(2500, 2500));
  const season = seasonOf(
    program(1, [result(1, 1)], { prog_distances: legs(2500, 2500) }),
    program(2, [result(2, 1)], { event_id: 200, prog_date: '2026-07-19', prog_distances: [
      { segment: 'run 1', distance: 2500, laps: 1 }, { segment: 'swim', distance: 1000, laps: 2 },
      { segment: 'run 2', distance: 2500, laps: 2 },
    ] }),
    program(3, [result(3, 1)], { event_id: 200, prog_distances: legs(2700, 2300) }),
    program(4, [result(4, 1)], { event_id: 200, prog_distances: [] }),
    program(5, [result(5, 1)], { event_id: 300 }),
    program(6, [result(6, 1)], { event_id: 400, prog_distances: [] }),
  );
  assert.notEqual(courseFormat([legs(2500, 2500)[1], legs(2500, 2500)[0], legs(2500, 2500)[2]]), format);
  assert.deepEqual(eventsWithCourse(season.events, season.programs, format).map(({ id }) => id), [100, 200]);
  assert.deepEqual(eventsWithCourse(season.events.filter(({ id }) => id !== 100), season.programs, format).map(({ id }) => id), [200]);
  assert.equal(eventsWithCourse(season.events, season.programs, '').length, 4);
  const competitor = datasetCompetitors(season).find(({ key }) => key === '1-1');
  assert.equal(eventDepth(season, 200, { competitor }).length, 3);
  const matched = eventDepth(season, 200, { competitor, format });
  assert.equal(matched.length, 1);
  assert.equal(matched[0].categories[0].program.id, 2);
  assert.equal(matched[0].fieldSize, 1);
  assert.deepEqual(matched[0].overlay, { overall: 1, hypothetical: true });

  assert.deepEqual(eventsWithCourse(season.events, season.programs, format, true).map(({ id }) => id), [100, 200, 400]);
  const includingUnrecorded = eventDepth(season, 200, { competitor, format, includeUnrecorded: true });
  assert.deepEqual(includingUnrecorded.map((group) => group.categories[0].program.id), [2, 4]);
  const [unrecordedOnly] = eventDepth(season, 400, { competitor, format, includeUnrecorded: true });
  assert.equal(unrecordedOnly.course, null);
  assert.equal(unrecordedOnly.fieldSize, 1);
  assert.deepEqual(unrecordedOnly.overlay, { overall: 1, hypothetical: true });
  assert.deepEqual(eventDepth(season, 300, { competitor, format, includeUnrecorded: true }), []);
});

test('keeps distinct results with reused athlete IDs but does not count identical rows twice', () => {
  const first = result(1, 1, '00:28:00');
  const season = seasonOf(
    program(1, [first, first, result(1, 2, '00:30:00')]),
    program(2, [result(2, 1, '00:29:00')], { event_id: 200 }),
  );
  const [fast, slow] = datasetCompetitors(season);
  assert.deepEqual([fast.key, slow.key], ['1-1', '1-1-2']);
  assert.equal(eventDepth(season, 100)[0].fieldSize, 2);
  assert.equal(eventDepth(season, 200, { competitor: fast })[0].overlay.overall, 1);
  assert.equal(eventDepth(season, 200, { competitor: slow })[0].overlay.overall, 2);
});

test('compares a valid result in its unverified source field but does not project invalid times', () => {
  const season = seasonOf(
    program(1, [result(1, 3, '00:28:00')], { prog_distances: [] }),
    program(2, [result(2, 4, '00:00:00')]),
    program(3, [result(3, 'DNF', '00:21:00')], { prog_name: '25-29 Open AG' }),
    program(4, [result(4, 1, '00:30:00')], { prog_name: '30-34 Open AG' }),
  );
  for (const [index, competitor] of datasetCompetitors(season).slice(0, 3).entries()) {
    const active = eventDepth(season, 100, { competitor }).find(({ overlay }) => overlay);
    assert.equal(active.overlay.overall, index === 0 ? 1 : null);
    assert.deepEqual(active.categories.map(({ competitorPlace }) => competitorPlace).filter(Boolean), [
      { actual: true, place: [3, 4, null][index] },
    ]);
  }
});
