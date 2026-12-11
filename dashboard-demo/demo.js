import { sampleSections } from './sample-data.js';

const storageKey = 'tmc-dummy-dashboard-v1';
const maxRows = 30;
const maxFigure = 1000000000000;
const dateTime = new Intl.DateTimeFormat('en-MY', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur',
});
const numbers = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 10 });

const get = id => document.getElementById(id);
const fields = get('fields');
const form = get('edit-form');
const title = get('section-title');
const figures = get('figures');
const feedback = get('feedback');

let mode = 'view';
let selected = 0;
let dirty = false;
let state = load();

function original() {
  return { version: 1, published: structuredClone(sampleSections), draft: null, previous: [], history: [] };
}

function load() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey));
    if (Number.isSafeInteger(stored?.version) && stored.published?.length === sampleSections.length
      && Array.isArray(stored.previous) && Array.isArray(stored.history)) return stored;
  } catch {
    // The demo can still run when session storage is unavailable.
  }
  return original();
}

function remember() {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Keep the current state in memory when session storage is unavailable.
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function announce(message = '', error = false) {
  feedback.textContent = message;
  feedback.classList.toggle('error', error);
}

function activeSections() {
  return mode === 'view' ? state.published : state.draft ?? state.published;
}

function canLeave() {
  return !dirty || window.confirm('Discard the unsaved changes to this section?');
}

function show(next) {
  if (mode === next || !canLeave()) return;
  if (next === 'preview' && !state.draft) {
    announce('Save a draft before opening the preview.', true);
    return;
  }
  dirty = false;
  mode = next;
  announce();
  render();
}

function renderTabs(sections) {
  get('sections').replaceChildren(...sections.map((section, index) => {
    const tab = element('button', section.title);
    tab.type = 'button';
    if (index === selected) tab.setAttribute('aria-current', 'true');
    tab.addEventListener('click', () => {
      if (index === selected || !canLeave()) return;
      selected = index;
      dirty = false;
      announce();
      render();
      get('sections').children[index].focus();
    });
    return tab;
  }));
}

function rowFields(section, values = []) {
  const row = element('div', null, 'edit-row');
  section.columns.forEach((column, index) => {
    const label = element('label', column);
    const input = element('input');
    input.name = 'cell';
    input.value = values[index] ?? '';
    if (index === 0) {
      input.maxLength = 120;
    } else {
      input.type = 'number';
      input.min = '0';
      input.max = String(maxFigure);
      input.step = 'any';
    }
    label.append(input);
    row.append(label);
  });
  const remove = element('button', 'Remove');
  remove.type = 'button';
  remove.addEventListener('click', () => {
    const adjacent = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    markDirty();
    refreshRowLabels(section);
    (adjacent?.querySelector('input') ?? get('add-row')).focus();
  });
  row.append(remove);
  return row;
}

function refreshRowLabels(section) {
  Array.from(fields.children).forEach((row, rowIndex) => {
    Array.from(row.querySelectorAll('input')).forEach((field, index) =>
      field.setAttribute('aria-label', section.columns[index] + ', row ' + (rowIndex + 1)));
    row.querySelector('button').setAttribute('aria-label', 'Remove row ' + (rowIndex + 1));
  });
  get('add-row').disabled = fields.children.length >= maxRows;
}

function markDirty() {
  dirty = true;
  get('preview').disabled = true;
  announce('Unsaved changes.');
}

function renderEditor(section) {
  get('editor-title').textContent = 'Edit ' + section.title;
  title.value = section.title;
  get('source-note').hidden = !section.source;
  get('row-fields').hidden = Boolean(section.source);
  fields.replaceChildren(...(section.source ? [] : section.rows.map(row => rowFields(section, row))));
  refreshRowLabels(section);
  get('preview').disabled = !state.draft;
}

function renderChart(section) {
  const chart = get('chart');
  const scale = section.rows.reduce((max, row) => Math.max(max, ...row.slice(1)), 1);
  const legend = element('ul', null, 'legend');
  section.columns.slice(1).forEach((label, index) => {
    const item = element('li');
    item.append(element('span', null, index === 1 ? 'second' : ''), label);
    legend.append(item);
  });
  const bars = section.rows.filter(row => row[0]).map(row => {
    const group = element('div', null, 'chart-row');
    const measures = element('div');
    row.slice(1).forEach((number, index) => {
      if (number == null) return;
      const bar = element('div', null, 'bar');
      const meter = element('meter', null, index === 1 ? 'second' : '');
      meter.max = scale;
      meter.value = number;
      bar.append(meter, element('span', numbers.format(number)));
      measures.append(bar);
    });
    group.append(element('span', row[0]), measures);
    return group;
  });
  chart.replaceChildren(...(bars.length ? [legend, ...bars] : []));
}

function renderDashboard(section) {
  get('dashboard-title').textContent = section.title;
  get('view-state').textContent = mode === 'preview' ? 'Saved draft preview' : 'Published demo · Version ' + state.version;
  get('preview-actions').hidden = mode !== 'preview';
  renderChart(section);
  const headings = element('tr');
  section.columns.forEach((column, index) => {
    const heading = element('th', column, index ? 'number' : '');
    heading.scope = 'col';
    headings.append(heading);
  });
  figures.tHead.replaceChildren(headings);
  figures.tBodies[0].replaceChildren(...section.rows.map(row => {
    const line = element('tr');
    row.forEach((value, index) => {
      line.append(element('td', value == null || value === '' ? '–' : index ? numbers.format(value) : value, index ? 'number' : ''));
    });
    return line;
  }));
  figures.setAttribute('aria-label', section.title + ' figures');
}

function renderHistory() {
  get('history').hidden = mode !== 'edit' || !state.history.length;
  get('changes').replaceChildren(...state.history.map(entry => {
    const time = element('time', dateTime.format(new Date(entry.at)));
    time.dateTime = entry.at;
    const item = element('li');
    item.append(time, ' · Demo editor · ' + entry.change);
    return item;
  }));
  get('restore-tools').hidden = !state.previous.length;
  get('version').replaceChildren(...state.previous.map(entry => {
    const option = element('option', 'Version ' + entry.version);
    option.value = entry.version;
    return option;
  }));
}

function render() {
  const sections = activeSections();
  const active = sections[selected];
  get('editor-mode').setAttribute('aria-pressed', String(mode !== 'view'));
  get('viewer-mode').setAttribute('aria-pressed', String(mode === 'view'));
  get('editor').hidden = mode !== 'edit';
  get('dashboard').hidden = mode === 'edit';
  renderTabs(sections);
  if (mode === 'edit') renderEditor(active);
  else renderDashboard(active);
  renderHistory();
}

function record(change) {
  state.history.unshift({ at: new Date().toISOString(), change });
  state.history = state.history.slice(0, 20);
  remember();
}

document.querySelectorAll('[data-mode]').forEach(button =>
  button.addEventListener('click', () => show(button.dataset.mode)));
get('preview').addEventListener('click', () => show('preview'));
form.addEventListener('input', markDirty);
get('add-row').addEventListener('click', () => {
  const section = activeSections()[selected];
  const row = rowFields(section);
  fields.append(row);
  refreshRowLabels(section);
  row.querySelector('input').focus();
  markDirty();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const name = title.value.trim();
  if (!name) {
    announce('Enter a section title.', true);
    title.focus();
    return;
  }
  state.draft ??= structuredClone(state.published);
  const section = state.draft[selected];
  const before = structuredClone(section);
  section.title = name;
  if (!section.source) {
    section.rows = Array.from(fields.children, row =>
      Array.from(row.querySelectorAll('input'), (input, index) => {
        const value = input.value.trim();
        return index ? (value === '' ? null : Number(value)) : value;
      }));
  }
  const changes = [];
  if (before.title !== name) changes.push('renamed from “' + before.title + '”');
  if (JSON.stringify(before.rows) !== JSON.stringify(section.rows)) changes.push('updated rows and figures');
  record(name + (changes.length ? ' · ' + changes.join(', ') : ' · saved draft'));
  dirty = false;
  render();
  announce('Draft saved. Select Preview to review it.');
});

get('publish').addEventListener('click', () => {
  if (!state.draft) return;
  const incomplete = state.draft.find(section => !section.rows.length
    || section.rows.some(row => !row[0] || row.slice(1).some(number =>
      !Number.isFinite(number) || number < 0 || number > maxFigure)));
  if (incomplete) {
    announce('Complete the rows and figures for ' + incomplete.title + ' before publishing.', true);
    return;
  }
  state.previous.unshift({ version: state.version, sections: state.published });
  state.previous = state.previous.slice(0, 10);
  state.published = state.draft;
  state.draft = null;
  state.version++;
  record('Published demo version ' + state.version + '.');
  mode = 'view';
  render();
  announce('Demo published in this tab.');
});

get('restore').addEventListener('click', () => {
  if (!window.confirm('Replace the demo draft with this previous version?')) return;
  const version = Number(get('version').value);
  const previous = state.previous.find(entry => entry.version === version);
  if (!previous) return;
  state.draft = structuredClone(previous.sections);
  record('Restored version ' + version + ' to the draft.');
  dirty = false;
  render();
  announce('Previous version restored to draft. Preview and publish it to update the demo.');
});

get('reset').addEventListener('click', () => {
  if (!window.confirm('Reset this tab to the original dummy figures?')) return;
  state = original();
  remember();
  dirty = false;
  mode = 'view';
  selected = 0;
  render();
  announce('Demo reset.');
});

window.addEventListener('beforeunload', event => { if (dirty) event.preventDefault(); });
render();
