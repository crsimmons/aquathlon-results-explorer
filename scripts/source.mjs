function parseAgeGroup(row) {
  const name = row.prog_name;
  if (!/\b(?:age[ -]group|AG)\b/i.test(name) || /\b(?:relay|teams?)\b/i.test(name)) return null;
  const namedDivision = name.match(/\b(female|women|open|male|men)\b/i)?.[1];
  const category = label(namedDivision ?? row.prog_gender).toLowerCase();
  const division = ['female', 'women'].includes(category) ? 'female'
    : ['open', 'male', 'men', 'mixed'].includes(category) ? 'open' : null;
  if (!division) return null;
  const range = name.match(/\b(\d+)\s*[-–]\s*(\d+)\b/);
  const min = range ? Number(range[1]) : row.prog_min_age;
  const max = range ? Number(range[2]) : row.prog_max_age;
  const age = hasId(min) && hasId(max) && min <= max ? `${min}–${max}` : 'Age band not recorded';
  return { age, division };
}

function isoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}
const label = (value) => typeof value === 'string' ? value.trim() : '';
const hasId = (value) => Number.isSafeInteger(value) && value > 0;

const europeRegionId = 10;
const worldChampionshipsId = 348;
const aquathlonId = 353;

function eventInScope(event) {
  const region = label(event.event_region_name).toLowerCase();
  if (region === 'europe' || (!region && event.event_region_id === europeRegionId)) return true;

  const worlds = Array.isArray(event.event_categories) && event.event_categories.some((category) =>
    category?.cat_id === worldChampionshipsId || label(category?.cat_name).toLowerCase() === 'world championships');
  // Exclude a multisport umbrella listing when it is tagged with other sports.
  return worlds && (!Array.isArray(event.event_specifications) || event.event_specifications.every((spec) =>
    spec?.cat_id === aquathlonId || spec?.cat_parent_id === aquathlonId));
}

function sourceLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function getCourse(value) {
  if (!Array.isArray(value) || !value.length) return null;
  const legs = value.map(({ segment, distance, laps }) => ({
    segment: label(segment).toLowerCase(),
    distance: Number(distance),
    laps: hasId(Number(laps)) ? Number(laps) : null,
  }));
  if (!legs.every(({ segment, distance }) => segment && Number.isFinite(distance) && distance > 0)) return null;
  return legs;
}

export function prepareSeason(text, file = 'results') {
  const events = new Map();
  const programs = [];
  const seen = new Set();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      if (!row || typeof row.prog_name !== 'string') throw new Error('Expected a program with a name');
      const category = parseAgeGroup(row);
      const event = row.event ?? {};
      if (!category || row.is_race === false || row.team === true || !eventInScope(event)) continue;
      if (!hasId(row.event_id) || !hasId(row.prog_id) || !Array.isArray(row.results)) {
        throw new Error('Expected event and program IDs and a results array');
      }
      if (seen.has(row.prog_id)) throw new Error(`Duplicate program ${row.prog_id}`);
      seen.add(row.prog_id);
      const eventDate = isoDate(event.event_date);
      const courseDate = isoDate(row.prog_date) ?? (isoDate(event.event_finish_date) === eventDate ? eventDate : null);
      const date = isoDate(row.prog_date) ?? eventDate;
      const title = label(event.event_title) || `Event ${row.event_id}`;
      if (!events.has(row.event_id)) {
        const championship = /^\d{4} (Europe|World) Triathlon Aquathlon Championships\s+(.+)$/.exec(title);
        events.set(row.event_id, {
          id: row.event_id,
          title,
          name: championship?.[2] ?? title,
          shortTitle: championship ? `${championship[2]} (${championship[1] === 'Europe' ? 'European' : 'World'} Championships)` : title,
          date: eventDate ?? date,
          url: sourceLink(event.event_listing),
        });
      }
      const results = row.results.map((result) => {
        if (!hasId(result?.athlete_id)) throw new Error('Expected an athlete ID');
        const name = label(result.athlete_full_name) || label(result.athlete_title) || `Athlete ${result.athlete_id}`;
        const position = result.position;
        const place = typeof position === 'number' || /^\d+$/.test(position) ? Number(position) : null;
        const sex = label(result.athlete_gender).toLowerCase();
        return {
          id: result.athlete_id,
          name,
          noc: label(result.athlete_noc),
          nation: label(result.athlete_country_name),
          sex: ['female', 'male'].includes(sex) ? sex : null,
          place: Number.isSafeInteger(place) && place > 0 ? place : null,
          time: label(result.total_time) || null,
          status: (typeof position === 'string' && /^[A-Z]{2,5}$/.test(position) ? position : null)
            ?? (/^[A-Z]{2,5}$/.test(result.total_time) ? result.total_time : null),
        };
      });
      programs.push({
        id: row.prog_id,
        event: row.event_id,
        date,
        ...category,
        courseDate,
        course: getCourse(row.prog_distances),
        results,
      });
    } catch (error) {
      throw new Error(`${file}:${index + 1}: ${error.message}`, { cause: error });
    }
  }
  return {
    events: [...events.values()].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.id - b.id),
    programs,
  };
}

export function combineSeasons(seasons) {
  const events = new Map();
  const programs = new Map();
  // Keep the newest record if a program appears in more than one year's export.
  for (const [year, season] of [...seasons].sort(([a], [b]) => b.localeCompare(a))) {
    for (const event of season.events) {
      if (!events.has(event.id)) events.set(event.id, { ...event, year: event.date?.slice(0, 4) ?? year });
    }
    for (const program of season.programs) {
      const existing = programs.get(program.id);
      if (existing && existing.event !== program.event) {
        throw new Error(`Program ${program.id} belongs to conflicting events across years`);
      }
      if (!existing) programs.set(program.id, { ...program, year });
    }
  }
  return { events: [...events.values()], programs: [...programs.values()] };
}
