import { compareLabels, divisionLabel, eventDepth, rankAthletes, seasonAthletes, timeInMillis } from './analysis.js';

const $ = (id) => document.getElementById(id);
const nav = [...document.querySelectorAll('[data-view]')];
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const numberFormat = new Intl.NumberFormat('en');
const number = (value) => numberFormat.format(value);
const dateLabel = (date) => date ? dateFormat.format(new Date(`${date}T00:00:00Z`)) : 'Date not recorded';
const countLabel = (count, singular, plural = `${singular}s`) => `${number(count)} ${count === 1 ? singular : plural}`;
const sexLabel = (sex) => ({ female: 'Female', male: 'Male' })[sex] ?? 'Unknown';
const places = ['Gold', 'Silver', 'Bronze', '4th'];
const placeClasses = ['gold', 'silver', 'bronze', 'fourth'];
const pageSize = 20;
let years;
let year;
let season;
let athletes;
let eventById;
let view = 'rankings';
let page = 1;
let loadVersion = 0;

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function action(text, handler, className) {
  const button = element('button', text, className);
  button.type = 'button';
  button.addEventListener('click', handler);
  return button;
}

function setOptions(select, choices, preserve = true) {
  const selected = select.value;
  select.replaceChildren(...choices.map(([value, name]) => new Option(name, value)));
  if (preserve && choices.some(([value]) => value === selected)) select.value = selected;
}

function urlFor(targetView, targetYear) {
  const url = new URL(location.href);
  if (targetYear) url.searchParams.set('year', targetYear);
  else url.searchParams.delete('year');
  if (targetView === 'depth') url.searchParams.set('view', 'depth');
  else url.searchParams.delete('view');
  url.hash = '';
  return url;
}

function navigate(targetView, targetYear) {
  const url = urlFor(targetView, targetYear);
  if (url.href !== location.href) history.pushState(null, '', url);
  syncLocation();
}

function syncLocation() {
  const params = new URL(location.href).searchParams;
  view = params.get('view') === 'depth' ? 'depth' : 'rankings';
  const requestedYear = params.get('year');
  const targetYear = years && (years.includes(requestedYear) ? requestedYear : years[0]);
  for (const link of nav) {
    link.href = urlFor(link.dataset.view, targetYear ?? requestedYear);
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (targetYear && targetYear !== year) loadYear(targetYear);
  else render();
}

function setNotice(message, retry = false) {
  $('notice').hidden = !message;
  $('notice-message').textContent = message;
  $('retry').hidden = !retry;
}

async function getJSON(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function start() {
  setNotice('Loading results…');
  try {
    const list = await getJSON('./data/seasons.json');
    if (!Array.isArray(list) || !list.length || list.some((value) => typeof value !== 'string' || !/^\d{4}$/.test(value))) {
      throw new Error('Invalid season list');
    }
    years = list;
    setOptions($('year'), years.map((value) => [value, value]));
    $('year').disabled = false;
    syncLocation();
  } catch (error) {
    console.error(error);
    setNotice('Could not load the available years. Try again.', true);
  }
}

async function loadYear(targetYear) {
  const version = ++loadVersion;
  year = targetYear;
  $('year').value = year;
  season = null;
  render();
  setNotice(`Loading ${year} results…`);
  try {
    const data = await getJSON(`./data/${targetYear}.json`);
    if (version !== loadVersion) return;
    const people = seasonAthletes(data);
    const nations = new Map();
    for (const athlete of people) {
      const { noc, nation } = athlete;
      if (noc && (nation || !nations.has(noc))) nations.set(noc, nation || noc);
    }
    const sexes = [...new Set(people.map((athlete) => athlete.sex ?? 'unknown'))];
    const ages = [...new Set(people.map((athlete) => athlete.age))].sort(compareLabels);
    setOptions($('nation'), [['', 'All nations'], ...[...nations].sort((a, b) => compareLabels(a[1], b[1]))]);
    setOptions($('sex'), [['', 'All sexes'], ...sexes.sort().map((sex) => [sex, sexLabel(sex)])]);
    setOptions($('age'), [['', 'All ages'], ...ages.map((value) => [value, value])]);
    setOptions($('event'), data.events.map((event) => [String(event.id), event.shortTitle]), false);
    eventById = new Map(data.events.map((event) => [event.id, event]));
    athletes = people;
    season = data;
    page = 1;
    setNotice('');
    renderCoverage();
    render();
  } catch (error) {
    if (version !== loadVersion) return;
    console.error(error);
    season = null;
    render();
    setNotice(`Could not load the ${targetYear} results. Try again or select another year.`, true);
  }
}

function render() {
  $('rankings').hidden = !season || view !== 'rankings';
  $('depth').hidden = !season || view !== 'depth';
  $('coverage').hidden = !season;
  if (season) {
    if (view === 'depth') renderDepth();
    else renderRanks();
  }
}

function summary(text) {
  const node = $('rank-summary');
  if (node.textContent !== text) node.textContent = text;
}

function renderRanks() {
  const filters = { noc: $('nation').value, sex: $('sex').value, age: $('age').value, query: $('search').value };
  const { matches, fieldSize } = rankAthletes(athletes, filters);
  const filtered = Object.values(filters).some((value) => value.trim());
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  page = Math.min(page, pages);
  const start = (page - 1) * pageSize;
  const total = `${countLabel(athletes.length, 'ranked athlete')} across ${countLabel(season.events.length, 'event')}`;
  const match = filters.query.trim() ? `${countLabel(matches.length, 'match', 'matches')} in a field of ${number(fieldSize)}`
    : `${countLabel(fieldSize, 'athlete')} in this field`;
  summary(filtered ? `${match} · ${total}` : total);
  $('clear').hidden = !filtered;
  $('rank-empty').hidden = matches.length > 0;
  $('rank-empty').textContent = athletes.length ? 'No ranked athletes match these filters.' : 'No published age-group placings in this year’s results.';
  $('rank-table').hidden = !matches.length;
  $('pager').hidden = pages === 1;
  $('previous').setAttribute('aria-disabled', String(page <= 1));
  $('next').setAttribute('aria-disabled', String(page >= pages));
  $('page-info').textContent = `Page ${number(page)} of ${number(pages)}`;
  $('rank-rows').replaceChildren(...matches.slice(start, start + pageSize).map((athlete) => {
    const tr = element('tr');
    const rank = element('td', number(athlete.rank), 'rank-number');
    const name = element('th', undefined, 'athlete');
    name.scope = 'row';
    const meta = [athlete.noc || 'Nation unknown', athlete.age, divisionLabel(athlete.division)];
    name.append(action(athlete.name, () => showAthlete(athlete), 'athlete-button'), element('span', meta.join(' · '), 'athlete-meta'));
    tr.append(rank, name);
    for (const position of [1, 2, 3, 4]) {
      const count = athlete.counts.get(position) ?? 0;
      tr.append(element('td', number(count), count ? 'tally' : 'tally zero'));
    }
    return tr;
  }));
}

function renderCoverage() {
  $('coverage-summary').textContent = `Source results · ${countLabel(season.events.length, 'event')}`;
  $('source-events').replaceChildren(...season.events.map((event) => {
    const li = element('li');
    if (event.url) {
      const link = element('a', event.title);
      link.href = event.url;
      li.append(link);
    } else li.append(element('span', event.title));
    li.append(element('span', dateLabel(event.date), 'source-date'));
    return li;
  }));
}

function distanceLabel(course) {
  return course.map(({ segment, distance }) => {
    const name = segment.charAt(0).toUpperCase() + segment.slice(1);
    return `${name} ${distance >= 1000 ? `${number(distance / 1000)} km` : `${number(distance)} m`}`;
  }).join(' / ');
}

function renderDepth() {
  const event = eventById.get(Number($('event').value));
  const groups = event ? eventDepth(season, event.id, $('field').value) : [];
  const container = $('depth-results');
  if (!groups.length) {
    container.replaceChildren(element('p', event ? 'No age-group categories in this field.' : 'No age-group events in this year’s results.', 'empty'));
    return;
  }
  container.replaceChildren(...groups.map((group) => depthTable(group, event)));
}

function depthTable(group, event) {
  const section = element('section', undefined, 'depth-group');
  const info = element('div', undefined, 'depth-info');
  const heading = group.course ? distanceLabel(group.course) : 'Unverified course';
  info.append(element('h2', heading), element('p', group.date ? dateLabel(group.date) : 'Course or race date not recorded'));
  const field = group.course ? countLabel(group.fieldSize, 'timed finisher') : 'Overall places unavailable';
  info.append(element('p', field, 'field-count'));
  section.append(info);
  if (group.course && group.placed > group.fieldSize) {
    section.append(element('p', `${countLabel(group.placed - group.fieldSize, 'finisher')} without a valid time excluded from overall places.`, 'muted'));
  }
  const frame = element('div', undefined, 'table-frame');
  const table = element('table', undefined, 'depth-table');
  table.append(element('caption', `Overall age-group places at ${event.name}: ${heading}`, 'sr-only'));
  const header = table.createTHead().insertRow();
  for (const [index, label] of ['Category', ...places].entries()) {
    const th = element('th');
    th.scope = 'col';
    if (index) th.append(element('span', label, `place ${placeClasses[index - 1]}`));
    else th.textContent = label;
    header.append(th);
  }
  const body = table.createTBody();
  for (const { program, finishes, top } of group.categories) {
    const tr = body.insertRow();
    const name = element('th', undefined, 'category');
    name.scope = 'row';
    name.append(element('span', `${program.age} ${divisionLabel(program.division)}`), element('span', countLabel(finishes, 'finisher'), 'category-size'));
    tr.append(name);
    top.forEach((results, index) => {
      const td = tr.insertCell();
      if (!results.length) {
        const dash = element('span', '—', 'no-place');
        dash.setAttribute('aria-hidden', 'true');
        td.append(dash, element('span', 'No result', 'sr-only'));
      }
      for (const result of results) {
        const button = action(undefined, () => showDepthResult(result, program, event, group.fieldSize), `depth-result ${placeClasses[index]}`);
        button.setAttribute('aria-label', `${result.name}, ${result.overall === null ? 'overall place unavailable' : `${result.overall} of ${group.fieldSize} timed finishers`}`);
        const value = element('span', undefined, 'depth-value');
        if (result.overall === null) value.textContent = 'Not ranked';
        else value.append(number(result.overall), element('span', ` / ${number(group.fieldSize)}`, 'depth-denominator'));
        button.append(value, element('span', result.name, 'depth-name'));
        if (result.overall !== null) {
          const track = element('span', undefined, 'track');
          track.setAttribute('aria-hidden', 'true');
          const progress = group.fieldSize > 1 ? 100 * (result.overall - 1) / (group.fieldSize - 1) : 0;
          track.style.setProperty('--progress', `${progress}%`);
          button.append(track);
        }
        td.append(button);
      }
    });
  }
  frame.append(table);
  section.append(frame);
  return section;
}

function ordinal(place) {
  const mod = place % 100;
  const suffix = mod >= 11 && mod <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[place % 10] ?? 'th';
  return `${number(place)}${suffix}`;
}

function raceItem(result, program, event, comparison) {
  const item = element('li');
  const race = element('div');
  const title = element(event.url ? 'a' : 'strong', event.title);
  if (event.url) title.href = event.url;
  race.append(title, element('div', `${dateLabel(program.date)} · ${program.age} ${divisionLabel(program.division)}`, 'muted'));
  const outcome = element('div', undefined, 'outcome');
  outcome.append(element('strong', result.place ? ordinal(result.place) : result.status || 'No place'),
    element('div', timeInMillis(result.time) !== null ? result.time : 'No valid time', 'muted'));
  item.append(race, outcome);
  if (comparison) item.append(element('p', comparison, 'comparison'));
  return item;
}

function showDetail(title, meta, items) {
  $('detail-title').textContent = title;
  $('detail-meta').textContent = meta;
  $('detail-results').replaceChildren(...items);
  $('detail').showModal();
}

function showAthlete(athlete) {
  const meta = [athlete.nation || athlete.noc || 'Nation unknown', countLabel(athlete.finishes, 'ranked finish', 'ranked finishes')];
  showDetail(athlete.name, meta.join(' · '), athlete.history.map((result) => raceItem(result, result.program, eventById.get(result.program.event))));
}

function showDepthResult(result, program, event, total) {
  const comparison = result.overall === null ? 'Overall place unavailable in this field.'
    : `${ordinal(result.overall)} of ${number(total)} timed finishers in the selected field.`;
  showDetail(result.name, result.nation || result.noc || 'Nation unknown', [raceItem(result, program, event, comparison)]);
}

for (const link of nav) {
  link.addEventListener('click', (event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(link.dataset.view, year);
  });
}
window.addEventListener('popstate', syncLocation);
$('year').addEventListener('change', () => navigate(view, $('year').value));
$('retry').addEventListener('click', () => {
  $('main').focus();
  if (years) loadYear(year);
  else start();
});
for (const id of ['nation', 'sex', 'age', 'search']) {
  $(id).addEventListener(id === 'search' ? 'input' : 'change', () => {
    page = 1;
    renderRanks();
  });
}
$('clear').addEventListener('click', () => {
  for (const id of ['nation', 'sex', 'age', 'search']) $(id).value = '';
  $('nation').focus();
  page = 1;
  renderRanks();
});
for (const [id, step] of [['previous', -1], ['next', 1]]) {
  $(id).addEventListener('click', () => {
    if ($(id).getAttribute('aria-disabled') === 'true') return;
    page += step;
    renderRanks();
    $('rank-summary').focus({ preventScroll: true });
    $('rank-summary').scrollIntoView({ block: 'start' });
  });
}
for (const id of ['event', 'field']) $(id).addEventListener('change', renderDepth);
$('rank-summary').tabIndex = -1;
syncLocation();
start();
