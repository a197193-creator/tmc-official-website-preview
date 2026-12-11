import { createHash } from 'node:crypto';
import { parse } from 'parse5';
import { DashboardError, normalizeRows } from './dashboard-data.mjs';

export const encodedDocument = name => name.split('/').map(encodeURIComponent).join('/');
const invalid = message => new DashboardError(422, message);
const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');

function* nodes(element) {
  yield element;
  for (const child of element.childNodes ?? []) yield* nodes(child);
}

function textLocation(node) {
  const location = node?.sourceCodeLocation;
  if (!location?.startTag || !location?.endTag || node.childNodes?.length !== 1
    || node.childNodes[0].nodeName !== '#text') throw invalid('An original dashboard field has changed its structure.');
  return { start: location.startTag.endOffset, end: location.endTag.startOffset };
}

function inspect(buffer, section) {
  const rule = section.original;
  if (sha256(buffer) !== rule.sha256) throw invalid('The original dashboard file has changed. Ask IT to review the source before editing.');
  const raw = buffer.toString('utf8');
  const elements = [...nodes(parse(raw, { sourceCodeLocationInfo: true }))];
  const scripts = elements.filter(node => node.tagName === 'script'
    && node.attrs.some(attr => attr.name === 'id' && attr.value === rule.script)
    && node.attrs.some(attr => attr.name === 'type' && attr.value === 'application/json'));
  const headings = elements.filter(node => node.tagName === rule.heading
    && node.childNodes?.length === 1 && node.childNodes[0].value === section.title);
  if (scripts.length !== 1 || headings.length !== 1) throw invalid('An approved chart or heading could not be found in the original.');
  const dataLocation = textLocation(scripts[0]);
  const titleLocation = textLocation(headings[0]);
  const table = JSON.parse(raw.slice(dataLocation.start, dataLocation.end));
  if (!table || typeof table !== 'object' || !Object.keys(table).length || Array.isArray(table)) {
    throw invalid('The original chart data has an unexpected format.');
  }
  const groups = Object.keys(table);
  const rows = groups.flatMap(group => Object.entries(table[group]).map(([year, figure]) => [group, year, figure]));
  const baseline = { title: section.title, rows: normalizeRows(section, rows, { complete: true }) };
  return { dataLocation, titleLocation, baseline, groups };
}

function checkBinding(section, documents) {
  const rule = section.original;
  if (!rule || !documents.includes(rule.file) || !/^[a-f0-9]{64}$/.test(rule.sha256)
    || typeof rule.script !== 'string' || !/^[\w-]+$/.test(rule.script) || !/^h[1-6]$/.test(rule.heading)
    || section.sheet || section.columns.map(column => column.type).join() !== 'text,text,number') {
    throw invalid('An editorial section must map to an approved original chart.');
  }
}

export async function originalSchema(schema, documents, files) {
  const targets = new Set();
  const headings = new Set();
  return Promise.all(schema.map(async section => {
    checkBinding(section, documents);
    const target = section.original.file + ':' + section.original.script;
    if (targets.has(target)) throw invalid('An original chart can only be edited from one section.');
    targets.add(target);
    const original = await files.get(section.original.file);
    if (!original) throw invalid('An original dashboard file is missing from private storage.');
    const source = inspect(await original.handle.readFile().finally(() => original.handle.close()), section);
    const heading = section.original.file + ':' + source.titleLocation.start;
    if (headings.has(heading)) throw invalid('An original heading can only be edited from one section.');
    headings.add(heading);
    return { ...section, initial: source.baseline, groups: source.groups };
  }));
}

export function checkOriginalEdits(schema, draft) {
  for (const section of schema) {
    const rows = draft[section.id].rows;
    const keys = new Set();
    for (const [group, year] of rows) {
      const key = JSON.stringify([group, year]);
      if (!section.groups.includes(group) || !/^\d{4}$/.test(year) || keys.has(key)) {
        throw invalid(`${section.title} needs one figure per existing project and year.`);
      }
      keys.add(key);
    }
    if (section.groups.some(group => !rows.some(row => row[0] === group))) {
      throw invalid(`${section.title} needs at least one year for each existing project.`);
    }
  }
}

export function renderOriginal(buffer, sections, content) {
  const edits = sections.flatMap(section => {
    const original = inspect(buffer, section);
    const value = content[section.id];
    if (!value) return [];
    const changed = [];
    if (value.title !== original.baseline.title) {
      changed.push({ ...original.titleLocation,
        text: value.title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') });
    }
    if (JSON.stringify(value.rows) !== JSON.stringify(original.baseline.rows)) {
      const data = Object.fromEntries(original.groups.map(group => [
        group, Object.fromEntries(value.rows.filter(row => row[0] === group).map(row => [row[1], row[2]])),
      ]));
      changed.push({ ...original.dataLocation, text: JSON.stringify(data) });
    }
    return changed;
  }).sort((a, b) => b.start - a.start);
  if (!edits.length) return buffer;
  let output = buffer.toString('utf8');
  let end = output.length;
  for (const edit of edits) {
    if (edit.end > end) throw invalid('Original dashboard fields overlap.');
    output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
    end = edit.start;
  }
  return Buffer.from(output, 'utf8');
}
