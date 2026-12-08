const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
export const compareLabels = collator.compare;
export const divisionLabel = (division) => division === 'female' ? 'Female' : 'Open';

export function eventsInGroups(events, groups) {
  return groups === null ? events : events.filter((event) => groups.has(event.group ?? 'unknown'));
}

export function timeInMillis(time) {
  if (typeof time !== 'string') return null;
  const match = /^(\d+):([0-5]\d):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(time);
  if (!match) return null;
  const [, hours, minutes, seconds, fraction = ''] = match;
  const ms = (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000
    + Number(fraction.padEnd(3, '0'));
  return Number.isSafeInteger(ms) && ms > 0 ? ms : null;
}

export function seasonAthletes(season, raceIds = null) {
  const people = new Map();
  for (const program of season.programs) {
    if (raceIds && !raceIds.has(program.event)) continue;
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
      compareLabels(b.program.date ?? b.program.year ?? '', a.program.date ?? a.program.year ?? '') || b.program.id - a.program.id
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

export const fold = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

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
    if (!fold(athlete.name).includes(name)) return [];
    const lower = field[index + 1];
    const tied = Boolean(higher && place === undefined || lower && firstDifference(athlete, lower) === undefined);
    return [{ ...athlete, rank, tied, tieBreak }];
  });
  return { matches, fieldSize: field.length };
}

function uniqueResults(results) {
  // Some source programs repeat identical rows, or reuse one athlete ID for distinct results.
  const seen = new Set();
  return results.filter((result) => {
    const key = JSON.stringify(result);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function datasetCompetitors(dataset) {
  const events = new Map(dataset.events.map((event) => [event.id, event]));
  return dataset.programs.flatMap((program) => {
    const occurrences = new Map();
    return uniqueResults(program.results).map((result) => {
      const count = (occurrences.get(result.id) ?? 0) + 1;
      occurrences.set(result.id, count);
      const key = `${program.id}-${result.id}${count > 1 ? `-${count}` : ''}`;
      return { key, result, program, event: events.get(program.event) };
    });
  }).sort((a, b) => compareLabels(a.result.name, b.result.name) ||
    compareLabels(b.program.date ?? b.event.year ?? '', a.program.date ?? a.event.year ?? '') ||
    compareLabels(a.program.age, b.program.age) || a.program.id - b.program.id);
}

function timedFinishes(results) {
  return results.filter((result) => result.place !== null).map((result) => timeInMillis(result.time))
    .filter((ms) => ms !== null).sort((a, b) => a - b);
}

function placeAgainst(ms, fieldTimes) {
  if (ms === null || !fieldTimes.length) return null;
  // Find the first time at least as slow as this one. Equal times share a place.
  let lo = 0;
  let hi = fieldTimes.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fieldTimes[mid] < ms) lo = mid + 1;
    else hi = mid;
  }
  return lo + 1;
}

export function courseFormat(course) {
  if (!course?.length) return '';
  // Some exports label repeated legs “run 1” and “run 2” instead of “run”.
  return JSON.stringify(course.map(({ segment, distance }) => [segment.replace(/\s+\d+$/, ''), distance]));
}

function courseInScope(course, format, includeUnrecorded) {
  if (!format) return true;
  const key = courseFormat(course);
  return key ? key === format : includeUnrecorded;
}

export function eventsWithCourse(events, programs, format, includeUnrecorded = false) {
  if (!format) return events;
  const ids = new Set(programs.filter(({ course }) => courseInScope(course, format, includeUnrecorded)).map(({ event }) => event));
  return events.filter(({ id }) => ids.has(id));
}

export function eventDepth(season, eventId, { categories = '', field = '', competitor = null, format = '', includeUnrecorded = false } = {}) {
  const groups = new Map();
  for (const program of season.programs) {
    if (program.event !== eventId || !courseInScope(program.course, format, includeUnrecorded)) continue;
    // With a format filter, show a known format even when its date is missing. Do not group it with unknown distances.
    const course = program.course && (program.courseDate || format) ? program.course : null;
    const key = course ? JSON.stringify([program.courseDate, course]) : 'unknown';
    if (!groups.has(key)) groups.set(key, { course, date: course ? program.courseDate : null, programs: [] });
    groups.get(key).programs.push(program);
  }
  const crossRace = Boolean(competitor && competitor.program.event !== eventId);
  const competitorTime = competitor && competitor.result.place !== null ? timeInMillis(competitor.result.time) : null;
  const byDate = (a, b) => compareLabels(a.date ?? 'unknown', b.date ?? 'unknown');
  return [...groups.values()].sort(byDate).flatMap((group) => {
    const shown = group.programs.filter((program) => !categories || program.division === categories);
    if (!shown.length) return [];
    const results = new Map(group.programs.map((program) => [program.id, uniqueResults(program.results)]));
    const placed = group.programs
      .filter((program) => !field || program.division === field)
      .flatMap((program) => results.get(program.id).filter((result) => result.place !== null));
    const actualProgram = crossRace ? undefined : group.programs.find(({ id }) => id === competitor?.program.id);
    const compareCompetitor = crossRace || Boolean(actualProgram);
    const selectedTime = compareCompetitor ? competitorTime : null;
    // A selected time can be compared against unverified results in a separate raw-time field.
    const timed = (group.course && group.date) || selectedTime !== null ? timedFinishes(placed) : [];
    const overlay = compareCompetitor ? {
      overall: placeAgainst(selectedTime, timed),
      hypothetical: crossRace || (!!field && competitor.program.division !== field),
    } : null;
    return [{
      course: group.course,
      date: group.date,
      fieldSize: timed.length,
      placed: placed.length,
      overlay,
      categories: shown
        .sort((a, b) => compareLabels(a.division, b.division) || compareLabels(a.age, b.age))
        .map((program) => {
          const rows = results.get(program.id);
          let competitorPlace = null;
          if (actualProgram?.id === program.id) {
            competitorPlace = { actual: true, place: competitor.result.place };
          } else if (selectedTime !== null) {
            const categoryTimes = timedFinishes(rows);
            const place = placeAgainst(selectedTime, categoryTimes);
            competitorPlace = { actual: false, place, fieldSize: categoryTimes.length, tied: place !== null && categoryTimes[place - 1] === selectedTime };
          }
          return {
            program,
            competitorPlace,
            hypothetical: !!field && program.division !== field,
            finishes: rows.filter((result) => result.place !== null).length,
            top: [1, 2, 3, 4].map((place) => rows
              .filter((result) => result.place === place)
              .map((result) => ({ ...result, overall: placeAgainst(timeInMillis(result.time), timed) }))),
          };
        }),
    }];
  });
}
