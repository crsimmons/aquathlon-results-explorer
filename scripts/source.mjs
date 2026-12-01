const ageGroupName = /^(\d+)[-–](\d+) (Female|Open) AG$/i;
function isoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}
const label = (value) => typeof value === 'string' ? value.trim() : '';
const hasId = (value) => Number.isSafeInteger(value) && value > 0;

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
      const match = ageGroupName.exec(row.prog_name.trim());
      if (!match || row.is_race === false || row.team === true) continue;
      if (!hasId(row.event_id) || !hasId(row.prog_id) || !Array.isArray(row.results)) {
        throw new Error('Expected event and program IDs and a results array');
      }
      if (seen.has(row.prog_id)) throw new Error(`Duplicate program ${row.prog_id}`);
      seen.add(row.prog_id);
      const event = row.event ?? {};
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
        age: `${match[1]}–${match[2]}`,
        division: match[3].toLowerCase(),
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
