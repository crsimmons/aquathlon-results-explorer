import test from 'node:test';
import assert from 'node:assert/strict';
import { athleteIndex, historyRows, previousFinishes } from '../src/history.js';
import { courseFormat } from '../src/analysis.js';

const course = [{ segment: 'swim', distance: 1000 }, { segment: 'run', distance: 5000 }];
const finish = (id, time) => ({ id, name: 'Alex Smith', place: 1, time });
const events = [2025, 2024, 2023].map((year) => ({ id: year, year: String(year), date: `${year}-06-01` }));
const programs = events.map(({ id, date }, i) => ({
  id, event: id, course: i === 2 ? null : course, date, courseDate: date, age: '30–34',
  results: [finish(1, '00:32:00'), ...(i === 1 ? [] : [finish(2, '00:32:01.5')])],
}));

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
