const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
export const compareLabels = collator.compare;
export const divisionLabel = (division) => division === 'female' ? 'Female' : 'Open';

export function timeInMillis(time) {
  if (typeof time !== 'string') return null;
  const match = /^(\d+):([0-5]\d):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(time);
  if (!match) return null;
  const [, hours, minutes, seconds, fraction = ''] = match;
  const ms = (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000
    + Number(fraction.padEnd(3, '0'));
  return Number.isSafeInteger(ms) && ms > 0 ? ms : null;
}

export function seasonAthletes(season) {
  const people = new Map();
  for (const program of season.programs) {
    for (const result of program.results) {
      if (!people.has(result.id)) people.set(result.id, { id: result.id, history: [], counts: new Map() });
      const person = people.get(result.id);
      person.history.push({ ...result, program });
      if (result.place !== null) {
        person.counts.set(result.place, (person.counts.get(result.place) ?? 0) + 1);
      }
    }
  }
  return [...people.values()].filter((athlete) => athlete.counts.size).map((athlete) => {
    athlete.history.sort((a, b) =>
      compareLabels(b.program.date ?? '', a.program.date ?? '') || b.program.id - a.program.id
    );
    const latest = athlete.history[0];
    return {
      ...athlete,
      name: latest.name,
      sex: latest.sex,
      noc: latest.noc,
      nation: latest.nation,
      age: latest.program.age,
      division: latest.program.division,
      finishes: athlete.history.filter((result) => result.place !== null).length,
    };
  });
}

const fold = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function rankAthletes(athletes, { noc = '', sex = '', age = '', query = '' } = {}) {
  const field = athletes.filter((athlete) =>
    (!noc || athlete.noc === noc) && (!sex || (athlete.sex ?? 'unknown') === sex) && (!age || athlete.age === age)
  );
  const positions = [...new Set(field.flatMap((person) => [...person.counts.keys()]))].sort((a, b) => a - b);
  const countAt = (athlete, place) => athlete.counts.get(place) ?? 0;
  const firstDifference = (a, b) => positions.find((place) => countAt(a, place) !== countAt(b, place));
  field.sort((a, b) => {
    const place = firstDifference(a, b);
    return place === undefined ? compareLabels(a.name, b.name) || a.id - b.id
      : countAt(b, place) - countAt(a, place);
  });
  const name = fold(query);
  let rank = 0;
  let tieBreak = null;
  const matches = field.flatMap((athlete, index) => {
    const higher = field[index - 1];
    const place = higher && firstDifference(athlete, higher);
    if (!higher || place !== undefined) {
      tieBreak = place > 4
        ? { place, count: countAt(athlete, place), higherCount: countAt(higher, place), higherRank: rank }
        : null;
      rank = index + 1;
    }
    return fold(athlete.name).includes(name) ? [{ ...athlete, rank, tieBreak }] : [];
  });
  return { matches, fieldSize: field.length };
}

export function eventDepth(season, eventId, division = '') {
  const groups = new Map();
  for (const program of season.programs) {
    if (program.event !== eventId || (division && program.division !== division)) continue;
    const course = program.course && program.courseDate ? program.course : null;
    const key = course ? JSON.stringify([program.courseDate, course]) : 'unknown';
    if (!groups.has(key)) groups.set(key, { course, date: course ? program.courseDate : null, programs: [] });
    groups.get(key).programs.push(program);
  }
  return [...groups.values()].sort((a, b) => compareLabels(a.date ?? 'unknown', b.date ?? 'unknown')).map((group) => {
    const placed = group.programs.flatMap((program) => program.results.filter((result) => result.place !== null));
    const timed = group.course ? placed.map((result) => ({ result, ms: timeInMillis(result.time) }))
      .filter(({ ms }) => ms !== null).sort((a, b) => a.ms - b.ms) : [];
    const overall = new Map();
    let rank = 0;
    timed.forEach(({ result, ms }, index) => {
      if (!index || ms !== timed[index - 1].ms) rank = index + 1;
      overall.set(result, rank);
    });
    return {
      course: group.course,
      date: group.date,
      fieldSize: timed.length,
      placed: placed.length,
      categories: group.programs.slice()
        .sort((a, b) => compareLabels(a.division, b.division) || compareLabels(a.age, b.age))
        .map((program) => ({
          program,
          finishes: program.results.filter((result) => result.place !== null).length,
          top: [1, 2, 3, 4].map((place) => program.results
            .filter((result) => result.place === place)
            .map((result) => ({ ...result, overall: overall.get(result) ?? null }))),
        })),
    };
  });
}
