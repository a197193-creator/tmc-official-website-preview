import { maxFigure, original, readDemo, record, remember } from './demo-state.js';

const maxRows = 30;
const dateTime = new Intl.DateTimeFormat('en-MY', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur',
});

const get = id => document.getElementById(id);
const fields = get('fields');
const form = get('edit-form');
const title = get('section-title');
const feedback = get('feedback');

let state = readDemo();
let selected = Math.max(0, state.published.findIndex(section => section.id === new URLSearchParams(location.search).get('tab')));
let dirty = false;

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
  return state.draft ?? state.published;
}

function canLeave() {
  return !dirty || window.confirm('Discard the unsaved changes to this section?');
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

function renderHistory() {
  get('history').hidden = !state.history.length;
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
  get('editor').hidden = false;
  get('viewer-link').href = '/dashboard-demo/?tab=' + active.id;
  renderTabs(sections);
  renderEditor(active);
  renderHistory();
}

get('preview').addEventListener('click', () => {
  if (!state.draft || dirty) return;
  location.href = '/dashboard-demo/?draft=1&tab=' + activeSections()[selected].id;
});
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
  record(state, name + (changes.length ? ' · ' + changes.join(', ') : ' · saved draft'));
  dirty = false;
  render();
  announce('Draft saved. Select Preview to review it.');
});

get('restore').addEventListener('click', () => {
  if (!window.confirm('Replace the demo draft with this previous version?')) return;
  const version = Number(get('version').value);
  const previous = state.previous.find(entry => entry.version === version);
  if (!previous) return;
  state.draft = structuredClone(previous.sections);
  record(state, 'Restored version ' + version + ' to the draft.');
  dirty = false;
  render();
  announce('Previous version restored to draft. Preview and publish it to update the demo.');
});

get('reset').addEventListener('click', () => {
  if (!window.confirm('Reset this tab to the original dummy figures?')) return;
  state = original();
  remember(state);
  dirty = false;
  selected = 0;
  render();
  announce('Demo reset.');
});

window.addEventListener('beforeunload', event => { if (dirty) event.preventDefault(); });
window.addEventListener('pageshow', event => {
  if (event.persisted) {
    state = readDemo();
    render();
  }
});
render();
