import test from 'node:test';
import assert from 'node:assert/strict';
import { athleteIndex, historyRows, previousFinishes, raceGap } from '../src/history.js';
import { courseFormat } from '../src/analysis.js';

const course = [{ segment: 'swim', distance: 1000 }, { segment: 'run', distance: 5000 }];
const finish = (id, time) => ({ id, name: 'Alex Smith', place: 1, time });
const events = [2025, 2024, 2023].map((year) => ({ id: year, year: String(year), date: `${year}-06-01` }));
const programs = events.map(({ id, date }, i) => ({
  id, event: id, course: i === 2 ? null : course, date, courseDate: date, age: '30–34',
  results: [finish(1, '00:32:00'), ...(i === 1 ? [] : [finish(2, '00:32:01.5')])],
}));

test('history groups by athlete and event IDs, not names or years, and keeps unmatched races', () => {
  const athletes = athleteIndex({ events: [...events, { id: 99, year: '2025', date: '2025-05-02' }],
    programs: [...programs, { ...programs[0], event: 99, id: 99, results: [finish(2, '00:30:00')] }] });
  const pair = [athletes.get('1'), athletes.get('2')];
  assert.equal(historyRows([pair[0]]).length, 3);
  const rows = historyRows(pair);
  assert.deepEqual(rows.map(({ event }) => event.id), [2025, 99, 2024, 2023]);
  assert.equal(raceGap(rows[1].sides), 'No shared result');
  assert.equal(historyRows(pair, '', true).length, 2);
  assert.equal(historyRows(pair, courseFormat(course), true).length, 1);
  assert.equal(raceGap(historyRows(pair, 'unknown')[0].sides), 'Distances unknown');
});

test('solo comparisons skip missing distances, non-finishes and different formats', () => {
  const solo = [2026, 2025, 2024, 2023, 2022].map((id) => ({
    id, year: String(id), date: `${id}-06-01`,
  }));
  const athlete = athleteIndex({ events: solo, programs: solo.map(({ id, date }, i) => ({
    id, event: id, courseDate: date, date, course: [course, null, course.slice(1), course, course][i],
    results: [{ ...finish(1, `00:3${i}:00`), place: i === 3 ? null : 1 }],
  })) }).get('1');
  const rows = historyRows([athlete]);
  const changes = previousFinishes(rows);
  assert.equal(changes.size, 1);
  assert.deepEqual(changes.get(rows[0]), { event: solo[4], ms: -240000 });
});

test('gaps require a single timed finish for each athlete on the same date and format', () => {
  const [a, b] = programs[0].results.map((result) => ({ result, program: programs[0] }));
  const gap = (changes) => raceGap([[a], [{ ...b, program: { ...b.program, ...changes } }]]);
  assert.equal(gap({}), -1500);
  assert.equal(raceGap([[b], [a]]), 1500);
  assert.equal(raceGap([[a], [a]]), 0);
  assert.equal(gap({ courseDate: '2025-06-02' }), 'Different dates');
  assert.equal(gap({ courseDate: null }), 'Date unknown');
  assert.equal(gap({ course: course.slice(1) }), 'Different courses');
  assert.equal(raceGap([[a, b], [b]]), 'Multiple results');
  assert.equal(raceGap([[a], [{ ...b, result: { ...b.result, place: null, status: 'DNF' } }]]), 'No timed pair');
});
