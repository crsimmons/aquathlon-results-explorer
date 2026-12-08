const validNumber = (value) => /^\d+$/.test(value ?? '') && Number.isSafeInteger(Number(value)) && Number(value) > 0;
const fields = ['nation', 'category', 'age', 'q', 'event', 'shown', 'against', 'competitor'];

export function readViewState(params) {
  const list = (name) => params.has(name) ? params.get(name).split(',').filter(Boolean) : null;
  const races = list('races');
  const page = params.get('page');
  return {
    regions: list('regions'),
    races: races?.filter(validNumber).map(Number) ?? null,
    page: validNumber(page) ? Number(page) : 1,
    matchCourse: params.get('matchCourse') === '1',
    ...Object.fromEntries(fields.map((key) => [key, params.get(key) ?? ''])),
  };
}

export function writeViewState(url, state) {
  const params = url.searchParams;
  for (const key of ['regions', 'races']) {
    const values = state[key];
    if (values === null) params.delete(key);
    else params.set(key, [...values].sort().join(','));
  }
  for (const key of fields) {
    if (state[key]) params.set(key, state[key]);
    else params.delete(key);
  }
  if (state.matchCourse) params.set('matchCourse', '1');
  else params.delete('matchCourse');
  if (state.page > 1) params.set('page', state.page);
  else params.delete('page');
  return url;
}
