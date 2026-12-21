import { compareLabels, courseFormat, datasetCompetitors, timeInMillis } from './analysis.js';
import { createCompetitorPicker } from './competitor-picker.js';

const $ = (id) => document.getElementById(id);
const formatOf = (entry) => courseFormat(entry.program.course) || 'unknown';
const timeOf = ({ result }) => result.place === null ? null : timeInMillis(result.time);

export function athleteIndex(data) {
  const athletes = new Map();
  for (const entry of datasetCompetitors(data)) {
    const key = String(entry.result.id);
    if (!athletes.has(key)) athletes.set(key, { key, entries: [] });
    athletes.get(key).entries.push(entry);
  }
  for (const athlete of athletes.values()) {
    athlete.entries.sort((a, b) => compareLabels(b.program.date ?? b.event.year, a.program.date ?? a.event.year));
    const { result, program } = athlete.entries[0];
    const years = new Set(athlete.entries.map(({ event }) => event.year));
    athlete.result = result;
    athlete.meta = [result.noc, program.age, [...years].join(', '), `ID ${athlete.key}`].filter(Boolean).join(' · ');
  }
  return athletes;
}

export function historyRows(athletes, format = '', shared = false) {
  const events = new Map();
  athletes.forEach(({ entries }, index) => {
    for (const entry of entries) {
      if (format && formatOf(entry) !== format) continue;
      const { event } = entry;
      if (!events.has(event.id)) events.set(event.id, { event, sides: athletes.map(() => []) });
      events.get(event.id).sides[index].push(entry);
    }
  });
  return [...events.values()].filter(({ sides }) => !shared || sides.every((side) => side.length))
    .sort((a, b) => compareLabels(b.event.date ?? b.event.year, a.event.date ?? a.event.year));
}

export function raceGap([left, right]) {
  if (!left.length || !right.length) return 'No shared result';
  if (left.length !== 1 || right.length !== 1) return 'Multiple results';
  const [a] = left;
  const [b] = right;
  if (timeOf(a) === null || timeOf(b) === null) return 'No timed pair';
  if (!a.program.course || !b.program.course) return 'Distances unknown';
  if (formatOf(a) !== formatOf(b)) return 'Different courses';
  if (!a.program.courseDate || !b.program.courseDate) return 'Date unknown';
  if (a.program.courseDate !== b.program.courseDate) return 'Different dates';
  return timeOf(a) - timeOf(b);
}

// Compare to the preceding timed finish of the same format, never to a
// different course just because it happens to be the next row.
export function previousFinishes(rows) {
  const previous = new Map();
  const changes = new Map();
  for (const row of rows.toReversed()) {
    const [side] = row.sides;
    if (side.length !== 1) continue;
    const [entry] = side;
    const date = entry.program.courseDate;
    if (!date || !entry.program.course || timeOf(entry) === null) continue;
    const format = formatOf(entry);
    const prior = previous.get(format);
    if (prior && prior.program.courseDate < date) {
      changes.set(row, { event: prior.event, ms: timeOf(entry) - timeOf(prior) });
    }
    previous.set(format, entry);
  }
  return changes;
}

function duration(ms) {
  const seconds = (ms % 60000) / 1000;
  return `${Math.floor(ms / 60000)}:${seconds < 10 ? '0' : ''}${seconds}`;
}

function addPicker(id, label, change) {
  const root = $('competitor-picker').cloneNode(true);
  for (const node of [root, ...root.querySelectorAll('[id], [for], [aria-controls]')]) {
    for (const attr of ['id', 'for', 'aria-controls']) {
      if (node.hasAttribute(attr)) node.setAttribute(attr, node.getAttribute(attr).replace('competitor', id));
    }
  }
  root.querySelector('label').textContent = label;
  root.querySelector('input').placeholder = 'Name or nation';
  root.querySelector('[role=listbox]').setAttribute('aria-label', `${label} matches`);
  root.querySelector('button').setAttribute('aria-label', `Clear ${label.toLowerCase()}`);
  root.querySelector(`#${id}-empty`).textContent = 'No matching athletes. Try another name or nation.';
  for (const control of root.querySelectorAll('[disabled]')) control.disabled = false;
  $('history-pickers').append(root);
  return createCompetitorPicker(root, change);
}

export function createHistory({ element, distanceLabel, categoryFinishLabel, updateNav }) {
  let index;
  let selected = [];
  const course = $('history-course');
  const shared = $('shared');
  const pickers = ['Athlete', 'Compare with (optional)'].map((label, i) => addPicker(`person${i}`, label, (choice) => {
    selected[i] = choice;
    selected = selected.filter(Boolean);
    if (!choice && i === 0) $('person0').focus({ preventScroll: true });
    shared.checked = false;
    update('');
    save();
  }));

  function save() {
    const url = new URL(location.href);
    for (const [key, value] of [['athlete', selected[0]?.key], ['rival', selected[1]?.key],
      ['shared', shared.checked && '1'], ['course', course.value]]) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, '', url);
    updateNav();
  }

  function update(format) {
    pickers.forEach((picker, i) => {
      const choices = new Map(index);
      choices.delete(selected[1 - i]?.key);
      picker.setChoices(choices, selected[i]);
    });
    $('person1').disabled = $('person1-toggle').disabled = !selected.length;
    const formats = new Map();
    for (const { entries } of selected) {
      for (const entry of entries) {
        formats.set(formatOf(entry), entry.program.course ? distanceLabel(entry.program.course) : 'Distances not listed');
      }
    }
    course.replaceChildren(new Option('All courses', ''), ...[...formats].map(([value, label]) => new Option(label, value)));
    course.value = formats.has(format) ? format : '';
    $('history-course-label').hidden = formats.size < 2;
    $('shared-filter').hidden = selected.length !== 2;
    draw();
  }

  function draw() {
    const container = $('history-results');
    container.replaceChildren();
    const rows = historyRows(selected, course.value, shared.checked);
    const pair = selected.length === 2;
    const status = $('history-status');
    status.textContent = '';
    if (!selected.length) return;
    if (!rows.length) {
      status.textContent = 'No shared events here. Show all entries or choose another course.';
      return;
    }
    const years = new Set(rows.map(({ event }) => event.year));
    status.textContent = `${rows.length} event${rows.length === 1 ? '' : 's'} · ${years.size} year${years.size === 1 ? '' : 's'}`;
    const names = selected.map(({ result }) => result.name);
    if (pair && names[0] === names[1]) selected.forEach(({ key }, i) => names[i] += ` (#${key})`);
    const changes = pair ? null : previousFinishes(rows);
    const heading = element('div', undefined, 'history-row history-head');
    for (const label of ['Race', ...names, ...(pair ? ['Time gap'] : changes.size ? ['Change at same distances'] : [])]) heading.append(element('strong', label));
    container.className = pair ? 'paired' : changes.size ? 'with-changes' : '';
    container.append(heading);
    for (const item of rows) {
      const { event, sides } = item;
      const row = element('section', undefined, 'history-row');
      const title = element('h2', `${event.year} · ${event.shortTitle}`);
      row.append(title);
      const entries = sides.flat();
      const same = entries.every((entry) => formatOf(entry) === formatOf(entries[0]));
      const distances = ({ program }) => program.course ? distanceLabel(program.course) : 'Distances not listed';
      if (same) title.append(element('span', distances(entries[0]), 'history-meta'));
      sides.forEach((side, i) => {
        const cell = element('div');
        cell.append(element('span', names[i], 'history-name'));
        if (!side.length) cell.append(element('span', 'No result', 'muted'));
        for (const entry of side) {
          const { program, result } = entry;
          cell.append(element('strong', timeOf(entry) === null ? result.status || 'No valid time' : result.time),
            element('span', categoryFinishLabel(result, program), 'history-meta'));
          if (!same) cell.append(element('span', distances(entry), 'history-meta'));
        }
        row.append(cell);
      });
      if (pair) {
        const gap = raceGap(sides);
        const label = typeof gap === 'string' ? gap : gap === 0 ? 'Tie' : `${names[gap < 0 ? 0 : 1]} faster by ${duration(Math.abs(gap))}`;
        row.append(element('div', label, 'history-gap'));
      } else if (changes.has(item)) {
        const { ms, event: prior } = changes.get(item);
        const difference = ms === 0 ? 'Same time' : `${duration(Math.abs(ms))} ${ms < 0 ? 'faster' : 'slower'}`;
        const cell = element('div', difference, 'history-gap');
        cell.append(element('span', `vs ${prior.year} · ${prior.shortTitle}`, 'history-meta'));
        row.append(cell);
      }
      container.append(row);
    }
  }

  for (const control of [course, shared]) control.addEventListener('change', () => { draw(); save(); });
  return {
    render(data) {
      index ??= athleteIndex(data);
      const params = new URL(location.href).searchParams;
      const ids = [...new Set(['athlete', 'rival'].map((key) => params.get(key)).filter(Boolean))];
      selected = ids.map((id) => index.get(id)).filter(Boolean);
      shared.checked = selected.length === 2 && params.get('shared') === '1';
      $('history-pickers').hidden = false;
      update(params.get('course'));
      if (ids.length !== selected.length) $('history-status').append(' A linked athlete was not found.');
    },
  };
}
