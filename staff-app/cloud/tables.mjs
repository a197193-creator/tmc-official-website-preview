import { parse } from 'csv-parse/sync';
import { DashboardError } from '../dashboard-data.mjs';

const categories = ['TMC','MSB','Retina','DXA','UWC','HeDIMS','Jumlah rasmi'];
export const definitions = {
  projects: ['Subpenyelidikan', ['ID','Parent ID','Project/ Sub Project Name','Description','Years'], 1],
  annual: ['Rekrutmen · KPI', ['Year','Target','Cutoff'], 1],
  monthly: ['Rekrutmen · Bulanan', ['Month', ...categories], 1],
  daily: ['Rekrutmen · Harian', ['Date','Hari', ...categories,'Source row'], 1],
  ifobt: ['iFOBT', ['Project','Month','Positif','Negatif','Invalid','Kit','Tarikh laporan','Tarikh SID',
    'Tarikh direkodkan','Tiada tarikh yang boleh digunakan'], 2],
  retina: ['Retina', ['Project','Date','Count'], 2],
  dexa: ['DEXA', ['Project','Year','Count'], 2],
};
export const names = Object.keys(definitions);
export function invalid(text) { throw new DashboardError(422, text); }
const id = s => /^[1-9]\d{0,8}$/.test(s);
const year = s => /^(19|20|21)\d\d$/.test(s);
const month = s => year(s.slice(0,4)) && /^....-(0[1-9]|1[012])$/.test(s);
const date = s => month(s.slice(0,7)) && /^.{7}-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const count = s => /^(0|[1-9]\d{0,8})$/.test(s);
const project = s => !!s.trim() && s.length <= 500;
const optional = check => s => !s || check(s);
const days = ['Ahad','Isnin','Selasa','Rabu','Khamis','Jumaat','Sabtu'];
const dailyCell = s => !s || count(s) || /^\d{1,3}(,\d{3})+$/.test(s) && count(s.replaceAll(',',''))
  || /^[\p{L}][\p{L} \t.()/'&,-]{0,150}$/u.test(s);

function rules(name, row, layout) {
  const group = s => layout.groups[name]?.includes(s);
  switch (name) {
    case 'projects': return [id, optional(id), project, s => s.length <= 5000,
      optional(s => s.split(',').every(year))];
    case 'annual': return [year, id, s => date(s) && s.startsWith(row[0]+'-')];
    case 'monthly': return [month, ...categories.map(() => count)];
    case 'daily': return [date, s => s === days[new Date(row[0]).getUTCDay()],
      ...categories.slice(0,6).map(() => dailyCell), optional(count), optional(id)];
    case 'ifobt': return [group, month, ...Array(8).fill(count)];
    case 'retina': return [group, date, count];
    case 'dexa': return [group, year, count];
  }
}

export function key(name, row) {
  return JSON.stringify(row.slice(0, definitions[name][2]));
}
export function validate(name, rows, layout, partial = false) {
  if (!names.includes(name) || !Array.isArray(rows) || !rows.length || rows.length > 10000) {
    invalid('Choose a section and supply 1–10,000 rows.');
  }
  const fields = definitions[name][1];
  const seen = new Set();
  const parents = new Map();
  rows.forEach((row, index) => {
    const prefix = 'Row ' + (index + 1) + ' · ';
    if (!Array.isArray(row) || row.length !== fields.length) invalid(prefix+'check the column count.');
    const checks = rules(name, row, layout);
    row.forEach((s, i) => {
      if (typeof s !== 'string' || [...s].some(c=>c<' ' && !'\t\n\r'.includes(c))
        || /<\s*[/!a-z]|^\s*[=+@]/i.test(s) || !checks[i](s)) {
        invalid(prefix+fields[i]+' is invalid. Check required values, dates, project names and whole counts.');
      }
    });
    const k = key(name, row);
    if (seen.has(k)) invalid(prefix+'duplicate record.');
    seen.add(k);
    if (name === 'projects') parents.set(row[0], row[1]);
  });
  for (const [i, [start]] of rows.entries()) {
    if (name !== 'projects' || partial) break;
    let current = start;
    const branch = new Set();
    while (current) {
      if (!parents.has(current) || branch.has(current) || branch.size >= 40) {
        invalid('Row '+(i+1)+' · missing, circular or excessively deep parent.');
      }
      branch.add(current);
      current = parents.get(current);
    }
  }
  return rows;
}

export function validatePublication(tables, layout) {
  for (const name of names) validate(name, tables[name], layout);
  const active = new Set(tables.annual.map(r => r[0]));
  for (const r of [...tables.monthly, ...tables.daily]) {
    if (!active.has(r[0].slice(0,4))) invalid('Supply a KPI and cutoff for each recruitment year.');
  }
  for (const name of ['ifobt','retina','dexa']) {
    for (const group of layout.groups[name]) {
      if (!tables[name].some(r => r[0] === group)) invalid('Keep at least one row for every '+name+' project.');
    }
  }
}

export function csv(text) {
  if (typeof text !== 'string' || !text.trim() || text.includes('\0') || /<\s*[!/?a-z]/i.test(text)) {
    invalid('Upload plain UTF-8 CSV only.');
  }
  let data;
  try {
    data = parse(text, { bom:true, skip_empty_lines:true, max_record_size:16000 });
  } catch (error) {
    invalid('Malformed CSV near line '+(error.lines ?? 1)+'. Check quoting and column count.');
  }
  const [headers,...body] = data;
  if (!headers?.length || headers.length > 30 || headers.some(s=>!s.trim() || s.length>100)
    || new Set(headers).size !== headers.length || !body.length || body.length>10000) {
    invalid('Use distinct headers and 1–10,000 data rows.');
  }
  return {headers,body};
}

export function prepare(request, tables, layout) {
  const {section, action, mapping, confirmed} = request;
  if (!names.includes(section)) invalid('Choose a section.');
  const prior = tables[section];
  let rows;
  if (action === 'save') {
    const {row, index} = request;
    if (!Number.isInteger(index) || index < 0 || index > prior.length) invalid('Choose a valid row.');
    rows = prior.slice();
    rows[index] = row;
  } else {
    if (!['append','replace'].includes(action)) invalid('Choose append or replace.');
    const {headers,body} = csv(request.csv);
    if (!Array.isArray(mapping) || mapping.length !== definitions[section][1].length
      || mapping.length !== headers.length || new Set(mapping).size !== mapping.length
      || !mapping.every(n=>Number.isInteger(n) && n>=0 && n<headers.length)) {
      invalid('Map each column exactly once.');
    }
    rows = body.map(row => mapping.map(i => row[i]));
    validate(section, rows, layout, action==='append');
    if (action === 'append') {
      const keys = new Set(prior.map(row=>key(section,row)));
      rows.forEach((r,i)=>{ if (keys.has(key(section,r))) invalid('Row '+(i+1)+' · already exists. Use Edit to update.'); });
      rows = prior.concat(rows);
    }
    if (!request.preview && confirmed !== action) invalid('Confirm the import mode.');
  }
  validate(section, rows, layout);
  const detail = definitions[section][0]+' · '+(action==='save' ?
    (request.index===prior.length?'Add':'Update')+' row '+(request.index+1) :
    action+' · '+prior.length+' → '+rows.length+' rows');
  return { tables:{ ...tables, [section]:rows }, detail };
}
