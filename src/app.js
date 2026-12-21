import { compareLabels, courseFormat, datasetCompetitors, divisionLabel, eventDepth, eventsInGroups, eventsWithCourse, rankAthletes, seasonAthletes, timeInMillis } from './analysis.js';
import { createCompetitorPicker } from './competitor-picker.js';
import { createHistory } from './history.js';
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
let allResults;
let competitorChoices;
let competitorLoad = 'idle';
let competitorKey = '';
let matchCourse = false;
let includeUnrecorded = false;
let view = 'rankings';
let page = 1;
let loadVersion = 0;
const historyView = createHistory({ element, distanceLabel, categoryFinishLabel, updateNav });
const competitorPicker = createCompetitorPicker($('competitor-picker'), (choice) => {
  competitorKey = choice?.key ?? '';
  if (!choice?.program.course) matchCourse = includeUnrecorded = false;
  setDepthEvents();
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
  if (targetView !== 'rankings') url.searchParams.set('view', targetView);
  else url.searchParams.delete('view');
  url.hash = '';
  return url;
}

function updateNav() {
  for (const link of nav) {
    link.href = urlFor(link.dataset.view, view === 'history' || !requestedYear ? new URL(location.href).searchParams.get('year') : requestedYear);
    if (link.dataset.view === view) {
      link.setAttribute('aria-current', 'page');
      const heading = $('view-heading');
      if (heading.textContent !== link.textContent) heading.textContent = link.textContent;
    } else link.removeAttribute('aria-current');
  }
}

function navigate(targetView, targetYear) {
  if (view === 'history') targetYear = new URL(location.href).searchParams.get('year');
  const url = urlFor(targetView, targetYear);
  if (view !== 'history' && targetYear !== requestedYear) {
    for (const key of ['regions', 'races', 'event', 'page']) url.searchParams.delete(key);
  }
  if (url.href !== location.href) history.pushState(null, '', url);
  syncLocation();
}

function syncLocation(restore = false) {
  const params = new URL(location.href).searchParams;
  view = nav.find((link) => link.dataset.view === params.get('view'))?.dataset.view ?? 'rankings';
  const yearParam = view === 'history' ? allYears : params.get('year');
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
  competitorKey = state.competitor;
  const competitor = competitorChoices?.get(competitorKey);
  matchCourse = Boolean(state.matchCourse && competitorKey && (!competitorChoices || competitor?.program.course));
  includeUnrecorded = matchCourse && state.includeUnrecorded;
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
  competitorPicker.select(competitor);
  if (competitorKey) $('competitor-filter').open = true;
  page = state.page;
}

function saveFilters() {
  if (year !== requestedYear) return;
  const event = $('event');
  const url = writeViewState(urlFor(view, year), {
    regions: selectedGroups, races: selectedRaceIds, page, competitor: competitorKey, matchCourse, includeUnrecorded,
    ...Object.fromEntries(Object.entries(filterControls).map(([key, id]) => [key, $(id).value])),
    event: event.selectedIndex > 0 || competitorKey ? event.value : '',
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
    const data = await (targetYear === allYears ? getAllResults() : getJSON(`./data/${targetYear}.json?schema=2`));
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
    if (noticeFocused) $(view === 'history' ? 'main' : 'year').focus({ preventScroll: true });
    renderCoverage();
    render();
  } catch (error) {
    if (version !== loadVersion) return;
    console.error(error);
    setNotice(`Could not load results for ${period}.${previous} Try again.`, true);
  }
}

function render() {
  const inHistory = view === 'history';
  $('year').parentElement.hidden = inHistory;
  $('history').hidden = !inHistory || year !== allYears;
  $('view-intro').hidden = !season;
  $('rank-intro').hidden = view !== 'rankings';
  $('depth-intro').hidden = view !== 'depth';
  $('race-scope').hidden = !season || inHistory;
  $('race-filter').hidden = view !== 'rankings';
  $('rankings').hidden = !season || view !== 'rankings';
  $('depth').hidden = !season || view !== 'depth';
  $('coverage').hidden = !season;
  if (season) {
    if (inHistory) {
      if (year === allYears) historyView.render(season);
    } else if (view === 'depth') renderDepth();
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
  setDepthEvents();
  setRaceOptions();
}

function matchedFormat() {
  return matchCourse ? courseFormat(competitorChoices?.get(competitorKey)?.program.course) : '';
}

function setDepthEvents() {
  const format = matchedFormat();
  const events = eventsWithCourse(groupEvents, season.programs, format, includeUnrecorded);
  const verified = format && includeUnrecorded
    ? new Set(eventsWithCourse(groupEvents, season.programs, format).map(({ id }) => id)) : null;
  const choices = events.map((event) => [String(event.id),
    eventOptionLabel(event) + (verified && !verified.has(event.id) ? ' · Distances not recorded' : '')]);
  setOptions($('event'), choices.length ? choices : [['', format ? 'No matching races' : 'No events']]);
  $('event').disabled = !choices.length;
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

function getAllResults() {
  return allResults ??= getJSON('./data/all.json?schema=2').catch((error) => {
    allResults = undefined;
    throw error;
  });
}

const hasTimedFinish = ({ place, time }) => place !== null && timeInMillis(time) !== null;

function categoryFinishLabel(result, program) {
  const finish = result.place === null ? 'No recorded place' : ordinal(result.place);
  return `${finish} in ${program.age} ${divisionLabel(program.division)}`;
}

async function loadCompetitors() {
  if (competitorLoad === 'loading' || competitorChoices) return;
  competitorLoad = 'loading';
  const notice = $('competitor-load');
  const retry = $('competitor-retry');
  notice.hidden = false;
  notice.textContent = 'Loading competitor results from all years…';
  retry.hidden = true;
  try {
    const data = await getAllResults();
    competitorChoices = new Map(datasetCompetitors(data).map((entry) => {
      const { event, program, result } = entry;
      entry.raceLabel = [event.year, event.shortTitle].filter(Boolean).join(' · ');
      entry.courseLabel = program.course ? distanceLabel(program.course) : 'Course distances not recorded';
      entry.meta = [result.noc, categoryFinishLabel(result, program),
        hasTimedFinish(result) ? result.time : result.status || 'No valid timed finish',
        program.date && dateLabel(program.date)].filter(Boolean).join(' · ');
      return [entry.key, entry];
    }));
    competitorLoad = 'ready';
    const competitor = competitorChoices.get(competitorKey);
    if (!competitor?.program.course) matchCourse = includeUnrecorded = false;
    competitorPicker.setChoices(competitorChoices, competitor);
    $('competitor').disabled = $('competitor-toggle').disabled = false;
    if (notice === document.activeElement) $('competitor').focus({ preventScroll: true });
    notice.textContent = '';
    notice.hidden = true;
    if (competitorKey) {
      setDepthEvents();
      if (view === 'depth') renderDepth();
    }
  } catch (error) {
    console.error(error);
    competitorLoad = 'failed';
    notice.textContent = 'Could not load competitor results.';
    retry.hidden = false;
    if (notice === document.activeElement) retry.focus({ preventScroll: true });
  }
}

function renderDepth() {
  const event = eventById.get(Number($('event').value));
  const categories = $('categories').value;
  const field = $('field').value;
  const picker = $('competitor-filter');
  if (picker.open && competitorLoad === 'idle') loadCompetitors();
  const competitor = competitorChoices?.get(competitorKey);
  const format = matchedFormat();
  const crossRace = Boolean(event && competitor && competitor.program.event !== event.id);
  const groups = event ? eventDepth(season, event.id, { categories, field, competitor, format, includeUnrecorded }) : [];
  const summary = competitor ? 'Change or clear source result' : 'Test a finish time against this field';
  if (picker.querySelector('summary').textContent !== summary) picker.querySelector('summary').textContent = summary;
  const status = $('competitor-status');
  const message = competitor ? competitorMessage(competitor, event, groups, categories, crossRace)
    : competitorKey && competitorChoices ? 'The linked result is not in the dataset. Choose another competitor result.' : '';
  if (competitor) status.replaceChildren(...message);
  else status.textContent = message;
  status.hidden = !message;
  $('course-filter').hidden = !competitor?.program.course;
  $('course-mode').value = !format ? '' : includeUnrecorded ? 'unknown' : 'match';
  const matches = $('event').disabled ? 0 : $('event').options.length;
  const matchCount = format ? `${number(matches)} of ${countLabel(groupEvents.length, 'race')} in scope` : '';
  if ($('course-filter-count').textContent !== matchCount) $('course-filter-count').textContent = matchCount;
  const container = $('depth-results');
  if (!groups.length) {
    const empty = event ? 'No categories match this selection for this event.'
      : format && groupEvents.length ? (includeUnrecorded
        ? 'No races in scope have matching or unrecorded distances. Change the year or regions, or turn off the format filter.'
        : 'No races in scope match the selected format and distances. Choose all courses or include unlisted distances.')
        : season.events.length ? 'No races in the selected regions. Choose another region or show all.'
          : 'No age-group events for the selected period.';
    container.replaceChildren(element('p', empty, 'empty'));
    return;
  }
  container.replaceChildren(...groups.map((group) => depthChart(group, event, field)));
}

function competitorMessage({ result, program, raceLabel, courseLabel }, event, groups, categories, crossRace) {
  const timed = hasTimedFinish(result);
  const source = [raceLabel, categoryFinishLabel(result, program), courseLabel].join(' · ');
  let note;
  if (!timed) note = 'No valid timed finish; not plotted.';
  else if (!event) note = matchCourse ? '' : 'Select a race to compare this time.';
  else if (crossRace) {
    note = 'Cross-race comparison. Times are not adjusted for course distance or conditions.';
    if (groups.length && groups.every(({ overlay }) => overlay.overall === null)) {
      note += ' No timed finishers in the selected comparison field; no otter marker.';
    }
  } else if (!groups.some(({ overlay }) => overlay)) note = 'No displayed categories are in the same comparison field as this result.';
  else if (!groups.some(({ overlay }) => overlay && overlay.overall !== null)) {
    note = 'No timed finishers in the comparison field; no otter marker.';
  } else note = categories && categories !== program.division ? 'The otter marks this time.' : 'A double-ringed otter marks their own age group.';
  const hint = !crossRace && event && categories && categories !== program.division ? ' Show all divisions to see their own category.' : '';
  const field = $('field').value;
  const target = event ? [year === allYears ? event.year : year, event.shortTitle,
    field ? divisionLabel(field) + ' finishers' : 'All finishers'].join(' · ') : 'No race selected';
  const from = element('span');
  from.append(element('strong', `${result.name}${timed ? ' · ' + result.time : ''} from `), source);
  const against = element('span');
  against.append(element('strong', 'Against: '), target);
  return [from, against, element('span', note + hint)];
}

function depthChart(group, event, field) {
  const section = element('section', undefined, 'depth-group');
  const info = element('div', undefined, 'depth-info');
  const heading = group.course ? distanceLabel(group.course) : 'Distances not listed';
  info.append(element('h2', heading), element('p', dateLabel(group.date)));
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
  if (total && !group.course && group.date) {
    section.append(element('p', 'Ranked by raw time on this date. Course distances may differ.', 'depth-note'));
  }
  if (total && !group.date) {
    section.append(element('p', group.course ? 'This field may include results from different dates.'
      : 'This field may include results from different courses or dates.', 'depth-note'));
  }
  if ((total || group.course) && group.placed > total) {
    section.append(element('p', `${countLabel(group.placed - total, 'finisher')} without a valid time excluded from the comparison field.`, 'depth-note'));
  }
  if (overlayPlace !== null) {
    const qualifier = group.overlay.hypothetical ? ' if added to the field' : '';
    section.append(element('p', `Otter: ${ordinal(overlayPlace)} overall${qualifier}.`, 'depth-note'));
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

function showDetail(id, title, meta, items, tieBreak = null) {
  const url = urlFor('history', year);
  url.searchParams.set('athlete', id);
  url.searchParams.delete('rival');
  url.searchParams.delete('shared');
  $('detail-history').href = url;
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
  showDetail(athlete.id, athlete.name, meta.join(' · '), items, athlete.tieBreak);
}

function depthPlaceLabel(place, { total, division, hypothetical }) {
  if (place === null) return 'overall place unavailable in this field';
  const count = countLabel(total, 'timed finisher');
  if (hypothetical) return `would place ${ordinal(place)} if added to the ${division || 'combined'} field of ${count}`;
  return `${ordinal(place)} overall of ${count} in the ${division || 'combined'} field`;
}

function showDepthResult(result, program, event, label) {
  const comparison = `${label[0].toUpperCase()}${label.slice(1)}.`;
  showDetail(result.id, result.name, result.nation || result.noc || 'Nation unknown', [raceItem(result, program, event, comparison)]);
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
$('course-mode').addEventListener('change', () => {
  matchCourse = Boolean($('course-mode').value);
  includeUnrecorded = $('course-mode').value === 'unknown';
  setDepthEvents();
  renderDepth();
  saveFilters();
});
$('competitor-filter').addEventListener('toggle', () => {
  if ($('competitor-filter').open && competitorLoad === 'idle') loadCompetitors();
});
$('competitor-retry').addEventListener('click', () => {
  $('competitor-load').focus({ preventScroll: true });
  loadCompetitors();
});
$('rank-summary').tabIndex = -1;
syncLocation();
start();
