import { randomUUID } from 'node:crypto';
import { lstat, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GoogleAuth } from 'google-auth-library';
import { externalPath } from './files.mjs';

export const maxRows = 2000;
export const titleLength = 100;
export const cellLength = 300;

export class DashboardError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const isId = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(value);
const isText = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const schemaError = () => new Error('Invalid dashboard schema');

function checkSection(section) {
  const { id, title, columns, chart, sheet } = section ?? {};
  if (!isId(id) || !isText(title, titleLength) || !Array.isArray(columns) || !columns.length || columns.length > 15) {
    throw schemaError();
  }
  const fields = new Map();
  for (const column of columns) {
    if (!isId(column?.id) || !isText(column.label, 60)
      || !['text', 'number', 'link'].includes(column.type) || fields.has(column.id)) throw schemaError();
    if (column.required !== undefined && typeof column.required !== 'boolean') throw schemaError();
    fields.set(column.id, column.type);
  }
  if (chart && (fields.get(chart.label) !== 'text'
    || !Array.isArray(chart.values) || !chart.values.length || chart.values.length > 4
    || new Set(chart.values).size !== chart.values.length
    || !chart.values.every(id => fields.get(id) === 'number'))) throw schemaError();
  if (sheet && (typeof sheet.id !== 'string' || !/^[A-Za-z0-9_-]{10,120}$/.test(sheet.id)
    || !isText(sheet.range, 200) || (sheet.gid !== undefined && !/^\d+$/.test(String(sheet.gid))))) {
    throw schemaError();
  }
  return section;
}

export async function readSchema(file) {
  const sections = JSON.parse(await readFile(await externalPath(file), 'utf8'));
  if (!Array.isArray(sections) || !sections.length || sections.length > 20) throw schemaError();
  sections.forEach(checkSection);
  if (new Set(sections.map(section => section.id)).size !== sections.length) throw schemaError();
  return sections;
}

export function dashboardContent(schema) {
  return Object.fromEntries(schema.map(section => [
    section.id, section.initial ? structuredClone(section.initial)
      : section.sheet ? { title: section.title } : { title: section.title, rows: [] },
  ]));
}

function validation(message) {
  return new DashboardError(422, message);
}

export function normalizeRows(section, rows, { complete = false, sheet = false } = {}) {
  if (!Array.isArray(rows) || rows.length > maxRows || (complete && !rows.length)) {
    throw validation(`${section.title} needs between ${complete ? 1 : 0} and ${maxRows} rows.`);
  }
  return rows.map((row, index) => {
    if (!Array.isArray(row) || row.length !== section.columns.length) {
      throw validation(`Check the number of fields in row ${index + 1} of ${section.title}.`);
    }
    return section.columns.map((column, position) => {
      const original = row[position];
      const value = (typeof original === 'number' || typeof original === 'string') ? String(original).trim() : '';
      const field = `${section.title}, row ${index + 1}, ${column.label}`;
      if (original !== null && typeof original !== 'number' && typeof original !== 'string') {
        throw validation(`${field} has an invalid value.`);
      }
      if (value === '') {
        if (complete && (column.required !== false || section.chart?.values.includes(column.id)
          || section.chart?.label === column.id)) throw validation(`${field} is required.`);
        return null;
      }
      if (column.type === 'number') {
        if (sheet && typeof original !== 'number') throw validation(`${field} must be a numeric cell in Google Sheets.`);
        if ((typeof original !== 'number' && !/^\d+(?:\.\d+)?$/.test(value))
          || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1e12) {
          throw validation(`${field} must be a number between 0 and 1 trillion.`);
        }
        return Number(value);
      }
      if (value.length > (column.type === 'link' ? 2000 : cellLength)) {
        throw validation(`${field} is too long.`);
      }
      if (column.type === 'link') {
        const url = URL.parse(value);
        if (url?.protocol !== 'https:' || url.username || url.password) {
          throw validation(`${field} must be an HTTPS link.`);
        }
      }
      return value;
    });
  });
}

export function normalizeSection(section, title, rows) {
  if (!isText(title, titleLength)) throw validation(`Enter a section title of 1–${titleLength} characters.`);
  if (section.sheet) {
    if (rows !== undefined) throw validation('Update these figures in the approved Google Sheet.');
    return { title: title.trim() };
  }
  return { title: title.trim(), rows: normalizeRows(section, rows) };
}

export function createSheetReader(requestForTests) {
  const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
  const read = requestForTests ?? (options => auth.request(options));
  return async section => {
    const { id, range } = section.sheet;
    const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(range)}`);
    url.search = new URLSearchParams({ majorDimension: 'ROWS', valueRenderOption: 'UNFORMATTED_VALUE' });
    const { data } = await read({ url: url.href, method: 'GET', timeout: 8000 });
    const rows = data?.values ?? [];
    if (!Array.isArray(rows) || rows.some(row => !Array.isArray(row) || row.length > section.columns.length)) {
      throw validation(`${section.title} does not match its approved Sheet columns.`);
    }
    const padded = rows.map(row => section.columns.map((_, index) => row[index] ?? null));
    return normalizeRows(section, padded, { complete: true, sheet: true });
  };
}

async function storeLocation(file, controlFiles) {
  if (!file || !path.isAbsolute(file)) throw new Error('Use an absolute dashboard store path');
  const folder = await externalPath(path.dirname(file));
  const target = path.join(folder, path.basename(file));
  for (const control of controlFiles.filter(Boolean)) {
    const controlPath = await externalPath(control).catch(error => {
      if (error.code === 'ENOENT') return path.resolve(control);
      throw error;
    });
    if (path.relative(target, controlPath) === '') throw new Error('Give the dashboard store its own file');
  }
  try {
    if (!(await lstat(target)).isFile()) throw new Error('Use a regular dashboard store file');
    await externalPath(target);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return target;
}

function emptyState() {
  return { revision: 0, version: 0, published: null, draft: null, previous: [], history: [] };
}

async function readStore(file) {
  try {
    const state = JSON.parse(await readFile(file, 'utf8'));
    if (!Number.isSafeInteger(state.revision) || state.revision < 0
      || !Number.isSafeInteger(state.version) || state.version < 0
      || !Array.isArray(state.previous) || !Array.isArray(state.history)) {
      throw new Error('Invalid dashboard store');
    }
    return state;
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    throw error;
  }
}

async function saveStore(file, state) {
  const temporary = path.join(path.dirname(file), '.' + randomUUID() + '.tmp');
  try {
    await writeFile(temporary, JSON.stringify(state), { flag: 'wx', mode: 0o600, flush: true });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

function updateSummary(before, after, section) {
  const updates = [];
  if (before.title !== after.title) updates.push(`Title changed from “${before.title}” to “${after.title}”`);
  if (after.rows) {
    const common = Math.min(before.rows.length, after.rows.length);
    const edited = [];
    for (let index = 0; index < common; index++) {
      const fields = section.columns.filter((_, column) => after.rows[index][column] !== before.rows[index][column]);
      if (fields.length) edited.push(`Row ${index + 1} (${fields.map(field => field.label).join(', ')})`);
    }
    updates.push(...edited.slice(0, 5));
    if (edited.length > 5) updates.push(`${edited.length - 5} more rows updated`);
    const net = after.rows.length - before.rows.length;
    if (net) updates.push(`${Math.abs(net)} ${Math.abs(net) === 1 ? 'row' : 'rows'} ${net > 0 ? 'added' : 'removed'}`);
  }
  return `${section.title}: ${updates.join(', ') || 'Saved with no changes'}.`;
}

export function dashboardStore(settings, requestForTests) {
  const readSheet = createSheetReader(requestForTests);
  const location = () => storeLocation(settings.storeFile, [
    settings.schemaFile, settings.allowlistFile, settings.editorFile, settings.originalsFile, settings.manifestFile,
  ]);
  let writes = Promise.resolve();

  async function read() {
    return readStore(await location());
  }

  function write({ action, revision, actor, payload, schema, mayWrite, validateOriginal }) {
    const pending = writes.then(async () => {
      if (!await mayWrite()) throw new DashboardError(403, 'Editor permissions are required.');
      const target = await location();
      const state = await readStore(target);
      if (revision !== state.revision) {
        throw new DashboardError(409, 'Someone updated the dashboard. Reload the editor and review the latest draft.');
      }
      let summary;
      if (action === 'save') {
        const section = schema.find(item => item.id === payload.section);
        if (!section) throw validation('Choose a dashboard section.');
        state.draft ??= structuredClone(state.published ?? dashboardContent(schema));
        const before = state.draft[section.id] ?? dashboardContent([section])[section.id];
        const after = normalizeSection(section, payload.title, payload.rows);
        state.draft[section.id] = after;
        summary = updateSummary(before, after, section);
      } else if (action === 'publish') {
        if (!state.draft) throw validation('Save a draft before publishing.');
        const draft = {};
        for (const section of schema) {
          const content = state.draft[section.id];
          if (!content) throw validation(`The draft is missing ${section.title}.`);
          draft[section.id] = normalizeSection(section, content.title, content.rows);
          if (!section.sheet) normalizeRows(section, content.rows, { complete: true });
        }
        const checks = await Promise.allSettled(schema.filter(section => section.sheet).map(readSheet));
        if (checks.some(check => check.status === 'rejected')) {
          throw validation('An approved Google Sheet could not be read or has invalid rows. Review the source and retry.');
        }
        if (validateOriginal) validateOriginal(draft);
        if (state.published) {
          state.previous.unshift({ version: state.version, content: state.published });
          state.previous.length = Math.min(state.previous.length, 10);
        } else if (validateOriginal) {
          state.previous.push({ version: 0, content: dashboardContent(schema) });
        }
        state.published = draft;
        state.draft = null;
        state.version++;
        summary = `Published version ${state.version} to staff.`;
      } else {
        const previous = state.previous.find(entry => entry.version === payload.version);
        if (!previous) throw validation('That previous version is unavailable.');
        state.draft = structuredClone(previous.content);
        summary = `Restored version ${previous.version} to the draft.`;
      }
      if (!await mayWrite()) throw new DashboardError(403, 'Editor permissions are required.');
      state.revision++;
      state.history.unshift({ action, actor, at: new Date().toISOString(), summary });
      state.history.length = Math.min(state.history.length, 50);
      await saveStore(target, state);
      return state;
    });
    writes = pending.catch(() => {});
    return pending;
  }

  return { read, write, readSheet };
}
