import assert from 'node:assert/strict';
import test from 'node:test';
import { matchingCompetitors } from '../src/competitor-picker.js';

const choices = [
  { key: 'a', result: { name: 'Anna Zoë', noc: 'ESP', nation: 'Spain' }, meta: '25–29 Female · ESP' },
  { key: 'b', result: { name: 'Zoë Walker', noc: 'GBR', nation: 'Great Britain' }, meta: '20–24 Female · GBR' },
  { key: 'c', result: { name: 'Zoë Young', noc: 'GBR', nation: 'Great Britain' }, meta: '30–34 Female · GBR',
    event: { title: '2026 Europe Triathlon Aquathlon Championships Banyoles' }, raceLabel: '2026 · Banyoles (European Championships)' },
];
const keysFor = (query) => matchingCompetitors(choices.values(), query).map(({ key }) => key);

test('suggests name prefixes first, preserving list order within matches', () => {
  assert.deepEqual(keysFor('zoe'), ['b', 'c', 'a']);
  assert.deepEqual(keysFor('  WALK '), ['b']);
  assert.deepEqual(keysFor(''), ['a', 'b', 'c']);
});

test('searches nation names and codes, but not age groups or divisions', () => {
  assert.deepEqual(keysFor('gbr'), ['b', 'c']);
  assert.deepEqual(keysFor('britain'), ['b', 'c']);
  assert.deepEqual(keysFor('25–29'), []);
  assert.deepEqual(keysFor('Female'), []);
});

test('can narrow a name or nation search to a source race or year', () => {
  assert.deepEqual(keysFor('zoe banyoles'), ['c']);
  assert.deepEqual(keysFor('2026 gbr'), ['c']);
  assert.deepEqual(keysFor('young triathlon'), ['c']);
  assert.deepEqual(keysFor('walker banyoles'), []);
});
