import assert from 'node:assert/strict';
import test from 'node:test';
import { readViewState, writeViewState } from '../src/view-state.js';

const url = (query = '') => new URL(`https://example.test/${query}`);

test('view filters round-trip without changing the year, view or unrelated parameters', () => {
  const target = url('?year=all&view=depth&keep=1');
  const state = {
    regions: ['europe', 'worlds'], races: [195121, 195400], nation: 'GBR',
    category: 'female', age: '20–24', q: 'Ana & Émile', page: 2,
    event: '195400', shown: 'female', against: 'open', competitor: '23456-789', matchCourse: true, includeUnrecorded: true,
  };
  assert.equal(writeViewState(target, state), target);
  assert.deepEqual(readViewState(target.searchParams), state);
  assert.equal(target.searchParams.get('year'), 'all');
  assert.equal(target.searchParams.get('view'), 'depth');
  assert.equal(target.searchParams.get('matchCourse'), '1');
  assert.equal(target.searchParams.get('includeUnrecorded'), '1');
  assert.equal(target.searchParams.get('keep'), '1');
});

test('no selected races or regions is distinct from all, and default values stay out of URLs', () => {
  const target = url('?regions=&races=&q=Test&page=3');
  const empty = readViewState(target.searchParams);
  assert.deepEqual(empty.regions, []);
  assert.deepEqual(empty.races, []);
  writeViewState(target, empty);
  assert.equal(target.searchParams.has('races'), true);
  const defaults = readViewState(url().searchParams);
  assert.equal(defaults.regions, null);
  assert.equal(defaults.races, null);
  assert.equal(defaults.page, 1);
  assert.equal(defaults.matchCourse, false);
  writeViewState(target, defaults);
  assert.equal(target.search, '');
});

test('only keeps the unrecorded-distance option with the format filter', () => {
  const target = url('?includeUnrecorded=1');
  const state = readViewState(target.searchParams);
  assert.equal(state.includeUnrecorded, false);
  writeViewState(target, { ...state, includeUnrecorded: true });
  assert.equal(target.search, '');
});

test('ignores malformed race IDs and page numbers', () => {
  const state = readViewState(url('?races=0,-4,2.7,1e3,9007199254740992,195121&page=1e3&matchCourse=0').searchParams);
  assert.deepEqual(state.races, [195121]);
  assert.equal(state.page, 1);
  assert.equal(state.matchCourse, false);
});
