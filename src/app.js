import { compareLabels, competitorFromKey, competitorInRace, divisionLabel, eventCompetitors, eventDepth, eventsInGroups, rankAthletes, seasonAthletes, timeInMillis } from './analysis.js';
import { createCompetitorPicker } from './competitor-picker.js';
import { readViewState, writeViewState } from './view-state.js';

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
const allYears = 'all';
const groupLabels = {
  africa: 'Africa', americas: 'Americas', asia: 'Asia', europe: 'Europe', oceania: 'Oceania',
  worlds: 'Worlds', unknown: 'Region not recorded',
};
const eventOptionLabel = (event) => year === allYears && event.year ? `${event.year} — ${event.shortTitle}` : event.shortTitle;
let years;
let year;
let requestedYear;
let season;
let athletes;
let rankingAthletes;
let selectedGroups = null;
let groupEvents;
let selectedRaceIds = null;
let scopeRaceCount;
let eventById;
let competitorEvent;
let competitorChoices = new Map();
let competitorSelection;
let view = 'rankings';
let page = 1;
let loadVersion = 0;
const competitorPicker = createCompetitorPicker($('competitor-picker'), (choice) => {
  competitorSelection = choice;
  renderDepth();
  saveFilters();
});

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

function updateNav() {
  for (const link of nav) {
    link.href = urlFor(link.dataset.view, requestedYear ?? new URL(location.href).searchParams.get('year'));
    if (link.dataset.view === view) {
      link.setAttribute('aria-current', 'page');
      const heading = $('view-heading');
      if (heading.textContent !== link.textContent) heading.textContent = link.textContent;
    } else link.removeAttribute('aria-current');
  }
}

function navigate(targetView, targetYear) {
  const url = urlFor(targetView, targetYear);
  if (targetYear !== requestedYear) {
    for (const key of ['regions', 'races', 'event', 'competitor', 'page']) url.searchParams.delete(key);
  }
  if (url.href !== location.href) history.pushState(null, '', url);
  syncLocation();
}

function syncLocation(restore = false) {
  const params = new URL(location.href).searchParams;
  view = params.get('view') === 'depth' ? 'depth' : 'rankings';
  const yearParam = params.get('year');
  const available = yearParam === allYears || years?.includes(yearParam);
  const targetYear = years && (available ? yearParam : years[0]);
  const changedYear = targetYear !== requestedYear;
  requestedYear = targetYear;
  updateNav();
  if (targetYear) $('year').value = targetYear;
  if (targetYear && targetYear === year && season) {
    if (changedYear) {
      loadVersion++;
      setNotice('');
    }
    if (restore || changedYear) restoreFilters();
  } else if (targetYear && changedYear) loadYear(targetYear);
  render();
}

const filterControls = { nation: 'nation', category: 'sex', age: 'age', q: 'search', event: 'event', shown: 'categories', against: 'field' };
const periodLabel = (value) => value === allYears ? 'All years' : value;

function restoreFilters() {
  const state = readViewState(new URL(location.href).searchParams);
  selectedGroups = state.regions === null ? null : new Set(state.regions);
  selectedRaceIds = state.races === null ? null : new Set(state.races.filter((id) => eventById.has(id)));
  if (selectedRaceIds?.size === season.events.length) selectedRaceIds = null;
  setGroupOptions();
  applyGroupScope();
  for (const [key, id] of Object.entries(filterControls)) {
    const control = $(id);
    if (id === 'event' && ![...control.options].some(({ value }) => value === state.event)) control.selectedIndex = 0;
    else {
      control.value = state[key];
      if (control instanceof HTMLSelectElement && control.selectedIndex === -1) control.selectedIndex = 0;
    }
  }
  competitorSelection = competitorFromKey(season, state.competitor);
  syncCompetitorRace();
  competitorPicker.select(raceSelection());
  if (competitorSelection) $('competitor-filter').open = true;
  page = state.page;
}

function saveFilters() {
  if (year !== requestedYear) return;
  syncCompetitorRace();
  const event = $('event');
  const competitor = competitorSelection?.key ?? '';
  const url = writeViewState(urlFor(view, year), {
    regions: selectedGroups, races: selectedRaceIds, page, competitor,
    ...Object.fromEntries(Object.entries(filterControls).map(([key, id]) => [key, $(id).value])),
    event: event.selectedIndex > 0 || competitor ? event.value : '',
  });
  if (url.href !== location.href) history.replaceState(null, '', url);
  updateNav();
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
    setOptions($('year'), [[allYears, 'All years'], ...years.map((value) => [value, value])]);
    $('year').disabled = false;
    syncLocation();
  } catch (error) {
    console.error(error);
    setNotice('Could not load the available years. Try again.', true);
  }
}

async function loadYear(targetYear) {
  const version = ++loadVersion;
  const period = periodLabel(targetYear);
  const previous = season ? ` Still showing: ${periodLabel(year)}.` : '';
  setNotice(`Loading results for ${period}…${previous}`);
  try {
    // Version the season URL so cached exports without region data aren't reused.
    const data = await getJSON(`./data/${targetYear}.json?schema=2`);
    if (version !== loadVersion) return;
    const people = seasonAthletes(data);
    const nations = new Map();
    for (const athlete of people) {
      const { noc, nation } = athlete;
      if (noc && (nation || !nations.has(noc))) nations.set(noc, nation || noc);
    }
    const sexes = [...new Set(people.map((athlete) => athlete.sex ?? 'unknown'))];
    const ages = [...new Set(people.map((athlete) => athlete.age))].sort(compareLabels);
    setOptions($('nation'), [['', 'All nations'], ...[...nations].sort((a, b) => compareLabels(a[1], b[1]))], false);
    setOptions($('sex'), [['', 'All categories'], ...sexes.sort().map((sex) => [sex, sexLabel(sex)])], false);
    setOptions($('age'), [['', 'All ages'], ...ages.map((value) => [value, value])], false);
    eventById = new Map(data.events.map((event) => [event.id, event]));
    athletes = people;
    season = data;
    year = targetYear;
    restoreFilters();
    const noticeFocused = $('notice').contains(document.activeElement);
    setNotice('');
    if (noticeFocused) $('year').focus({ preventScroll: true });
    renderCoverage();
    render();
  } catch (error) {
    if (version !== loadVersion) return;
    console.error(error);
    setNotice(`Could not load results for ${period}.${previous} Try again or select another year.`, true);
  }
}

function render() {
  $('view-intro').hidden = !season;
  $('rank-intro').hidden = view !== 'rankings';
  $('depth-intro').hidden = view !== 'depth';
  $('race-scope').hidden = !season;
  $('race-filter').hidden = view !== 'rankings';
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

function checkboxOption(name, value, checked, count) {
  const label = element('label');
  const checkbox = element('input');
  checkbox.type = 'checkbox';
  checkbox.value = value;
  checkbox.disabled = count === 0;
  checkbox.checked = checked && !checkbox.disabled;
  const text = element('span', name);
  if (count !== undefined) text.append(element('span', ` (${number(count)})`, 'group-count'));
  label.append(checkbox, text);
  return label;
}

function setGroupOptions() {
  const counts = new Map();
  for (const { group = 'unknown' } of season.events) {
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  if (selectedGroups !== null) {
    selectedGroups = new Set([...selectedGroups].filter((group) => counts.has(group)));
    if (selectedGroups.size === counts.size) selectedGroups = null;
  }
  $('group-options').replaceChildren(...Object.entries(groupLabels)
    .filter(([key]) => key !== 'unknown' || counts.has(key))
    .map(([key, name]) => checkboxOption(name, key, selectedGroups === null || selectedGroups.has(key), counts.get(key) ?? 0)));
}

function applyGroupScope() {
  const groups = selectedGroups ? Object.keys(groupLabels).filter((group) => selectedGroups.has(group)) : null;
  const scope = groups === null ? 'all'
    : groups.length > 2 ? `${number(groups.length)} selected` : groups.map((group) => groupLabels[group]).join(' + ') || 'none';
  $('group-summary').textContent = `Race regions: ${scope}`;
  $('all-groups').hidden = groups === null;
  groupEvents = eventsInGroups(season.events, selectedGroups);
  const choices = groupEvents.map((event) => [String(event.id), eventOptionLabel(event)]);
  setOptions($('event'), choices.length ? choices : [['', 'No events']]);
  $('event').disabled = !choices.length;
  setRaceOptions();
}

function setRaceOptions() {
  const events = groupEvents;
  $('race-hint').textContent = events.length ? 'Check the races to include.' : 'No races in the selected regions.';
  $('race-options').replaceChildren(...events.map((event) =>
    checkboxOption(eventOptionLabel(event), String(event.id), selectedRaceIds === null || selectedRaceIds.has(event.id))));
  updateRaceScope();
}

function updateRaceScope() {
  const total = groupEvents.length;
  const raceIds = new Set(groupEvents.map(({ id }) => id).filter((id) => selectedRaceIds === null || selectedRaceIds.has(id)));
  scopeRaceCount = raceIds.size;
  rankingAthletes = scopeRaceCount === season.events.length ? athletes : seasonAthletes(season, raceIds);
  const label = !total ? 'none available' : scopeRaceCount === total ? `all ${number(total)}`
    : `${number(scopeRaceCount)} of ${number(total)} selected`;
  $('race-summary').textContent = `Races: ${label}`;
  $('all-races').hidden = scopeRaceCount === total;
}

function renderRanks() {
  const filters = { noc: $('nation').value, sex: $('sex').value, age: $('age').value, query: $('search').value };
  const { matches, fieldSize } = rankAthletes(rankingAthletes, filters);
  const filtered = Object.values(filters).some((value) => value.trim());
  const eventCount = season.events.length;
  const restricted = scopeRaceCount < eventCount;
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  page = Math.min(page, pages);
  const start = (page - 1) * pageSize;
  const raceLabel = countLabel(scopeRaceCount, 'race');
  const match = filters.query.trim() ? `${countLabel(matches.length, 'match', 'matches')} in a field of ${number(fieldSize)}`
    : countLabel(fieldSize, 'ranked athlete');
  summary(`${match} · ${raceLabel} in scope`);
  $('rank-baseline').hidden = !filtered && !restricted;
  $('rank-baseline').textContent = `${periodLabel(year)} total: ${countLabel(athletes.length, 'ranked athlete')} across ${countLabel(eventCount, 'race')}`;
  $('clear').hidden = !filtered && scopeRaceCount === groupEvents.length;
  $('rank-empty').hidden = matches.length > 0;
  $('rank-empty').textContent = rankingAthletes.length ? 'No ranked athletes match. Adjust or clear the ranking filters.'
    : eventCount && !groupEvents.length ? 'No races in the selected regions. Choose another region or show all.'
      : groupEvents.length && !scopeRaceCount ? 'No races selected. Check a race or show all races.'
        : restricted ? 'No published age-group placings in the included races.' : 'No published age-group placings for the selected period.';
  $('rank-table').hidden = !matches.length;
  $('pager').hidden = pages === 1;
  $('previous').setAttribute('aria-disabled', String(page <= 1));
  $('next').setAttribute('aria-disabled', String(page >= pages));
  $('page-info').textContent = `Page ${number(page)} of ${number(pages)}`;
  $('rank-rows').replaceChildren(...matches.slice(start, start + pageSize).map((athlete, index) => {
    const tr = element('tr');
    const rank = element('td', undefined, athlete.rank >= 1000 ? 'rank-number long-rank' : 'rank-number');
    if (athlete.tied) {
      const equals = element('span', '=', 'rank-tie');
      equals.setAttribute('aria-hidden', 'true');
      rank.append(equals, element('span', 'Tied at ', 'sr-only'));
    }
    rank.append(number(athlete.rank));
    const name = element('th', undefined, 'athlete');
    name.scope = 'row';
    const meta = [athlete.noc || 'Nation unknown', athlete.age, divisionLabel(athlete.division)];
    name.append(action(athlete.name, () => showAthlete(athlete), 'athlete-button'), element('span', meta.join(' · '), 'athlete-meta'));
    if (athlete.tieBreak && (index === 0 || matches[start + index - 1].rank !== athlete.rank)) {
      name.append(element('span', tieBreakLabel(athlete.tieBreak), 'rank-reason'));
    }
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

function raceSelection() {
  return competitorInRace(competitorSelection, competitorChoices) ?? competitorSelection;
}

function syncCompetitorRace() {
  const event = eventById.get(Number($('event').value));
  if (event === competitorEvent) return;
  competitorEvent = event;
  competitorChoices = new Map(event ? eventCompetitors(season, event.id).map((entry) => [entry.key, entry]) : []);
  const occurrences = new Map();
  for (const { result } of competitorChoices.values()) occurrences.set(result.id, (occurrences.get(result.id) ?? 0) + 1);
  for (const entry of competitorChoices.values()) {
    const { program, result } = entry;
    const extra = occurrences.get(result.id) > 1 ? [dateLabel(program.date), result.time || result.status] : [];
    entry.meta = [`${program.age} ${divisionLabel(program.division)}`, result.noc, ...extra].filter(Boolean).join(' · ');
  }
  competitorPicker.setChoices(competitorChoices, raceSelection());
}

function renderDepth() {
  syncCompetitorRace();
  const event = competitorEvent;
  const categories = $('categories').value;
  const field = $('field').value;
  const competitor = competitorChoices.get(competitorPicker.value);
  const groups = event ? eventDepth(season, event.id, { categories, field, competitor }) : [];
  const picker = $('competitor-filter');
  picker.hidden = !event || (!competitorChoices.size && !competitorSelection);
  const name = (competitor ?? competitorSelection)?.result.name;
  picker.querySelector('summary').textContent = name ? `Compare: ${name}` : 'Compare a competitor';
  const status = $('competitor-status');
  status.hidden = !competitorSelection;
  if (competitorSelection && !competitor) {
    status.textContent = event ? `No age-group result for ${name} in this race. They’re still selected.`
      : `Select a race to compare ${name}.`;
  } else if (competitor) {
    const { result, program } = competitor;
    const active = groups.find(({ overlay }) => overlay);
    const timed = result.place !== null && timeInMillis(result.time) !== null;
    const ownShown = !categories || categories === program.division;
    let note;
    if (!timed) note = 'No valid timed finish; not plotted.';
    else if (!program.course || !program.courseDate) note = 'Course or race date not recorded; not plotted.';
    else if (!active) note = 'No displayed categories share this course and date.';
    else if (active.overlay.overall === null) note = 'No timed finishers in the comparison field; no otter marker.';
    else {
      const placement = depthPlaceLabel(active.overlay.overall, {
        total: active.fieldSize, division: field ? divisionLabel(field) : '', hypothetical: active.overlay.hypothetical,
      });
      note = `Otter: ${placement}.${ownShown ? ' A double ring marks their own age group.' : ''}`;
    }
    const hint = !ownShown ? ' Show all divisions to see their own category.' : '';
    status.textContent = `${result.name}${timed ? ` · ${result.time}` : ''} · ${program.age} ${divisionLabel(program.division)}. ${note}${hint}`;
  }
  const container = $('depth-results');
  if (!groups.length) {
    const empty = event ? 'No categories match this selection for this event.'
      : season.events.length ? 'No races in the selected regions. Choose another region or show all.'
        : 'No age-group events for the selected period.';
    container.replaceChildren(element('p', empty, 'empty'));
    return;
  }
  container.replaceChildren(...groups.map((group) => depthChart(group, event, field)));
}

function depthChart(group, event, field) {
  const section = element('section', undefined, 'depth-group');
  const info = element('div', undefined, 'depth-info');
  const heading = group.course ? distanceLabel(group.course) : 'Unverified course';
  info.append(element('h2', heading), element('p', group.date ? dateLabel(group.date) : 'Course or race date not recorded'));
  section.append(info);

  const total = group.fieldSize;
  const division = field ? divisionLabel(field) : '';
  const finisher = division ? `timed ${division} finisher` : 'timed finisher';
  const overlayPlace = group.overlay?.overall ?? null;
  const hasHypothetical = total > 0 && ((overlayPlace !== null && group.overlay.hypothetical) ||
    group.categories.some(({ hypothetical, top }) => hypothetical && top.flat().some(({ overall }) => overall !== null)));
  const maxPlace = total + Number(hasHypothetical);
  const lead = hasHypothetical ? 'Compared with' : 'Overall place out of';
  const fieldLabel = total ? `${lead} ${countLabel(total, finisher)}`
    : group.course ? `No ${finisher}s on this course` : 'Overall places unavailable';
  section.append(element('p', fieldLabel, 'field-count'));
  if (group.course && group.placed > total) {
    section.append(element('p', `${countLabel(group.placed - total, 'finisher')} without a valid time excluded from the comparison field.`, 'depth-note'));
  }
  if (hasHypothetical) {
    section.append(element('p', `“If added” shows where each athlete’s time would place in the ${division} field on its own.`, 'depth-note'));
  }
  if (total) {
    section.append(element('p', 'Badges 1–4 show category place. The number beside each badge is the overall place. Select a result for details.', 'depth-note'));
  }

  const frame = element('div', undefined, `table-frame depth-frame${total ? '' : ' depth-unranked'}`);
  if (total) {
    const header = element('div', undefined, 'depth-grid depth-header');
    header.setAttribute('aria-hidden', 'true');
    const axis = element('div', undefined, 'depth-axis');
    axis.append(element('span', '1st (fastest)'));
    if (maxPlace > 1) {
      axis.append(element('span', hasHypothetical ? `${ordinal(maxPlace)} (after field)` : ordinal(maxPlace)));
    }
    header.append(element('span', 'Category', 'depth-category-label'), axis, element('span', 'Place by time', 'depth-column-label'));
    frame.append(header);
  }
  const list = element('ul', undefined, 'depth-rows');
  list.setAttribute('role', 'list');
  for (const { program, finishes, top, competitorPlace, hypothetical } of group.categories) {
    const row = element('li', undefined, 'depth-grid depth-row');
    const category = element('div', undefined, 'category');
    const label = element('h3', `${program.age} ${divisionLabel(program.division)}`);
    const size = element('span', countLabel(finishes, 'finisher'), 'category-size');
    if (hypothetical && hasHypothetical) size.append(` · If added to ${division}`);
    category.append(label, size);
    if (competitorPlace) {
      const { actual, place, fieldSize, tied } = competitorPlace;
      const placement = actual ? `Actual: ${place === null ? 'no recorded place' : ordinal(place)}`
        : place === null ? 'If added: no timed finishers to compare'
          : `If added: ${tied ? 'tied for ' : ''}${ordinal(place)} of ${number(fieldSize + 1)}`;
      category.append(element('span', placement, `competitor-place${actual ? ' competitor-actual' : ''}`));
    }
    row.append(category);
    if (total) row.append(depthPlot(top, maxPlace, overlayPlace, competitorPlace?.actual));
    row.append(depthDetails(top, program, event, { total, division, hypothetical }));
    list.append(row);
  }
  frame.append(list);
  section.append(frame);
  return section;
}

function depthPlot(top, maxPlace, overlayPlace, isActualCategory) {
  const timed = top.flat().flatMap(({ overall }) => overall === null ? [] : [overall]);
  const plot = element('div', undefined, 'depth-plot');
  if (!timed.length) {
    plot.append(element('p', 'No timed top-four finishes', 'depth-no-times'));
    if (overlayPlace === null) return plot;
  }
  const percentage = (place) => maxPlace > 1 ? 100 * (place - 1) / (maxPlace - 1) : 0;
  const strip = element('div', undefined, 'depth-strip');
  strip.setAttribute('aria-hidden', 'true');
  if (timed.length) {
    const first = percentage(Math.min(...timed));
    const last = percentage(Math.max(...timed));
    strip.style.setProperty('--first', `${first}%`);
    strip.style.setProperty('--last', `${last}%`);
    if (first !== last) strip.append(element('span', undefined, 'depth-spread'));
  }
  (timed.length ? top : []).forEach((results, index) => {
    // Stack tied category places on separate lanes when their overall places differ.
    const ranks = [...new Set(results.map(({ overall }) => overall).filter((overall) => overall !== null))].sort((a, b) => a - b);
    for (const rank of ranks.length ? ranks : [null]) {
      const lane = element('div', undefined, 'depth-lane');
      if (rank !== null) {
        const marker = element('span', String(index + 1), `depth-marker ${placeClasses[index]}`);
        marker.style.setProperty('--at', `${percentage(rank)}%`);
        lane.append(marker);
      }
      strip.append(lane);
    }
  });
  if (overlayPlace !== null) {
    const lane = element('div', undefined, 'depth-lane otter-lane');
    const marker = element('img', undefined, `otter-marker${isActualCategory ? ' otter-actual' : ''}`);
    marker.src = './otter.svg';
    marker.alt = '';
    marker.style.setProperty('--at', `${percentage(overlayPlace)}%`);
    lane.append(marker);
    strip.append(lane);
  }
  plot.append(strip);
  return plot;
}

function depthDetails(top, program, event, comparison) {
  const details = element('div', undefined, 'depth-places');
  top.forEach((results, index) => {
    const slot = element('div', undefined, 'depth-slot');
    function resultLabel(result, value) {
      const badge = element('span', String(index + 1), `depth-badge ${placeClasses[index]}`);
      badge.setAttribute('aria-hidden', 'true');
      const place = element('span', value, 'depth-value');
      place.setAttribute('aria-hidden', 'true');
      result.append(badge, place);
    }
    if (!results.length) {
      const empty = element('span', undefined, 'depth-missing');
      resultLabel(empty, '—');
      empty.append(element('span', `${places[index]}: no result`, 'sr-only'));
      slot.append(empty);
    }
    for (const result of results) {
      const overall = depthPlaceLabel(result.overall, comparison);
      const button = action(undefined, () => showDepthResult(result, program, event, overall), 'depth-result');
      button.setAttribute('aria-label', `${places[index]}: ${result.name}, ${overall}`);
      resultLabel(button, result.overall === null ? 'N/A' : number(result.overall));
      slot.append(button);
    }
    details.append(slot);
  });
  return details;
}

function ordinal(place) {
  const mod = place % 100;
  const suffix = mod >= 11 && mod <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[place % 10] ?? 'th';
  return `${number(place)}${suffix}`;
}

function tieBreakLabel({ place, count, higherCount, higherRank }) {
  const outcome = `${ordinal(place)}-place finish`;
  return `${countLabel(count, outcome, `${outcome}es`)} (rank ${number(higherRank)} has ${number(higherCount)})`;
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

function showDetail(title, meta, items, tieBreak = null) {
  $('detail-title').textContent = title;
  $('detail-meta').textContent = meta;
  $('detail-rank-reason').hidden = !tieBreak;
  $('detail-rank-reason').textContent = tieBreak ? tieBreakLabel(tieBreak) : '';
  $('detail-results').replaceChildren(...items);
  $('detail').showModal();
  $('detail-results').parentElement.scrollTop = 0;
}

function showAthlete(athlete) {
  const meta = [athlete.nation || athlete.noc || 'Nation unknown', countLabel(athlete.finishes, 'ranked finish', 'ranked finishes')];
  const items = athlete.history.map((result) => raceItem(result, result.program, eventById.get(result.program.event)));
  showDetail(athlete.name, meta.join(' · '), items, athlete.tieBreak);
}

function depthPlaceLabel(place, { total, division, hypothetical }) {
  if (place === null) return 'overall place unavailable in this field';
  const count = countLabel(total, 'timed finisher');
  if (hypothetical) return `would place ${ordinal(place)} if added to the ${division} field of ${count}`;
  return `${ordinal(place)} overall of ${count} in the ${division || 'combined'} field`;
}

function showDepthResult(result, program, event, label) {
  const comparison = `${label[0].toUpperCase()}${label.slice(1)}.`;
  showDetail(result.name, result.nation || result.noc || 'Nation unknown', [raceItem(result, program, event, comparison)]);
}

for (const link of nav) {
  link.addEventListener('click', (event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(link.dataset.view, requestedYear);
  });
}
window.addEventListener('popstate', () => syncLocation(true));
$('year').addEventListener('change', () => navigate(view, $('year').value));
$('retry').addEventListener('click', () => {
  $('notice-message').tabIndex = -1;
  $('notice-message').focus({ preventScroll: true });
  if (years) loadYear(requestedYear);
  else start();
});
function renderFirstPage() {
  page = 1;
  render();
  saveFilters();
}
for (const id of ['nation', 'sex', 'age', 'search']) {
  $(id).addEventListener(id === 'search' ? 'input' : 'change', renderFirstPage);
}
$('group-options').addEventListener('change', () => {
  const options = [...$('group-options').querySelectorAll('input:enabled')];
  const checked = options.filter((input) => input.checked);
  selectedGroups = checked.length === options.length ? null : new Set(checked.map((input) => input.value));
  applyGroupScope();
  renderFirstPage();
});
$('all-groups').addEventListener('click', () => {
  selectedGroups = null;
  for (const input of $('group-options').querySelectorAll('input:enabled')) input.checked = true;
  $('group-summary').focus();
  applyGroupScope();
  renderFirstPage();
});
$('race-options').addEventListener('change', ({ target }) => {
  const checked = selectedRaceIds ?? new Set(season.events.map(({ id }) => id));
  const id = Number(target.value);
  if (target.checked) checked.add(id);
  else checked.delete(id);
  selectedRaceIds = checked.size === season.events.length ? null : checked;
  updateRaceScope();
  renderFirstPage();
});
$('all-races').addEventListener('click', () => {
  selectedRaceIds = null;
  $('race-summary').focus();
  setRaceOptions();
  renderFirstPage();
});
$('clear').addEventListener('click', () => {
  for (const id of ['nation', 'sex', 'age', 'search']) $(id).value = '';
  selectedRaceIds = null;
  $('nation').focus();
  setRaceOptions();
  renderFirstPage();
});
for (const [id, step] of [['previous', -1], ['next', 1]]) {
  $(id).addEventListener('click', () => {
    if ($(id).getAttribute('aria-disabled') === 'true') return;
    page += step;
    renderRanks();
    saveFilters();
    $('rank-summary').focus({ preventScroll: true });
    $('rank-summary').scrollIntoView({ block: 'start' });
  });
}
for (const id of ['event', 'categories', 'field']) {
  $(id).addEventListener('change', () => {
    renderDepth();
    saveFilters();
  });
}
$('rank-summary').tabIndex = -1;
syncLocation();
start();
