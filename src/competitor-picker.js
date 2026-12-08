import { fold } from './analysis.js';

const maxOptions = 50;
const number = new Intl.NumberFormat('en');

export function matchingCompetitors(choices, text) {
  const query = fold(text);
  if (!query) return [...choices];
  const terms = query.split(/\s+/);
  const prefix = [];
  const other = [];
  for (const choice of choices) {
    const { result, event, program } = choice;
    const name = fold(result.name);
    if (name.startsWith(query)) prefix.push(choice);
    else {
      const searchable = fold([result.name, result.noc, result.nation, event?.title, choice.raceLabel, program?.date].join(' '));
      if (terms.every((term) => searchable.includes(term))) other.push(choice);
    }
  }
  return prefix.concat(other);
}

export function createCompetitorPicker(root, onChange) {
  const input = root.querySelector('#competitor');
  const toggle = root.querySelector('#competitor-toggle');
  const clear = root.querySelector('#competitor-clear');
  const popup = root.querySelector('#competitor-popup');
  const list = root.querySelector('#competitor-matches');
  const empty = root.querySelector('#competitor-empty');
  const refine = root.querySelector('#competitor-refine');
  const count = root.querySelector('#competitor-count');
  let choices = new Map();
  let matches = [];
  let selected;
  let raw = '';
  let editing = false;
  let active = -1;

  function setExpanded(expanded) {
    popup.hidden = !expanded;
    input.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'Hide competitor matches' : 'Show competitor matches');
  }

  function updateClear() {
    clear.hidden = !input.value && !selected;
  }

  function setActive(index, scroll = false) {
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = index;
    const option = list.children[active];
    if (!option) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    if (scroll) {
      const top = option.offsetTop;
      const bottom = top + option.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
  }

  function close({ restore = true } = {}) {
    if (restore) {
      editing = false;
      raw = '';
      input.value = selected?.result.name ?? '';
    } else if (input.value !== raw && editing) input.value = raw;
    setActive(-1);
    setExpanded(false);
    count.textContent = '';
    updateClear();
  }

  function show({ autocomplete = false, last = false } = {}) {
    const results = matchingCompetitors(choices.values(), raw);
    matches = results.slice(0, maxOptions);
    list.replaceChildren(...matches.map(({ key, result, meta, raceLabel, courseLabel }) => {
      const option = document.createElement('li');
      option.id = `competitor-option-${key}`;
      option.dataset.key = key;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const name = document.createElement('span');
      name.textContent = result.name;
      const detail = document.createElement('span');
      detail.className = 'competitor-option-meta';
      detail.textContent = meta;
      const race = document.createElement('span');
      race.className = 'competitor-option-meta';
      race.textContent = [raceLabel, courseLabel].filter(Boolean).join(' · ');
      option.append(name, detail, race);
      return option;
    }));
    empty.hidden = matches.length > 0;
    refine.hidden = results.length <= maxOptions;
    refine.textContent = refine.hidden ? '' : `Showing ${maxOptions} of ${number.format(results.length)} matches. Type more to narrow results.`;
    count.textContent = refine.hidden ? `${results.length} ${results.length === 1 ? 'match' : 'matches'}` : refine.textContent;
    list.scrollTop = 0;
    setExpanded(true);
    if (!matches.length) setActive(-1);
    else setActive(last ? matches.length - 1 : 0, last);

    // Only append a suffix if the first name begins with what's typed. Surname and nation
    // matches still highlight the first option without replacing the user's text.
    const name = matches[0]?.result.name;
    if (autocomplete && raw && name?.length > raw.length && fold(name.slice(0, raw.length)) === fold(raw) &&
        (/\s$/.test(raw) === /\s$/.test(name.slice(0, raw.length)))) {
      input.value = raw + name.slice(raw.length);
      input.setSelectionRange(raw.length, input.value.length);
    }
    updateClear();
  }

  function select(choice) {
    selected = choice;
    close();
  }

  function accept(key) {
    const next = choices.get(key);
    const changed = selected?.key !== next?.key;
    select(next);
    input.focus({ preventScroll: true });
    if (changed) onChange(next);
  }

  function edit(autocomplete) {
    raw = input.value;
    editing = true;
    show({ autocomplete });
  }

  input.addEventListener('input', (event) => {
    if (event.isComposing) return;
    edit(input.selectionStart === input.value.length && event.inputType?.startsWith('insert'));
  });
  input.addEventListener('compositionend', () => edit(false));
  input.addEventListener('click', () => {
    if (popup.hidden) edit(false);
  });
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (popup.hidden) show({ last: event.key === 'ArrowUp' });
      else if (matches.length && !event.altKey) {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        if (editing && input.value !== raw) input.value = raw;
        setActive(Math.max(0, Math.min(active + step, matches.length - 1)), true);
      }
    } else if (event.key === 'Enter' && !popup.hidden && matches[active]) {
      event.preventDefault();
      accept(matches[active].key);
    } else if (event.key === 'Escape' && (!popup.hidden || editing)) {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab' && (!popup.hidden || editing)) close();
  });
  toggle.addEventListener('mousedown', (event) => event.preventDefault());
  toggle.addEventListener('click', () => {
    input.focus({ preventScroll: true });
    if (popup.hidden) show();
    else close({ restore: false });
  });
  clear.addEventListener('click', () => accept(''));
  list.addEventListener('mousedown', (event) => event.preventDefault());
  list.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option) accept(option.dataset.key);
  });
  root.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !root.contains(event.relatedTarget)) close();
  });
  document.addEventListener('pointerdown', (event) => {
    if ((!popup.hidden || editing) && !root.contains(event.target)) close();
  });

  return {
    setChoices(next, choice) {
      choices = next;
      select(choice);
    },
    select,
  };
}
