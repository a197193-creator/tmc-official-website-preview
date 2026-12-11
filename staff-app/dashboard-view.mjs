import { cellLength, maxRows, titleLength } from './dashboard-data.mjs';

const toNumber = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 10 });
const toTime = new Intl.DateTimeFormat('en-MY', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur',
});
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => entities[character]);

const css = `
  :root { color-scheme: light; --ink:#172c45; --muted:#485969; --accent:#812d3d; --line:#d6dde2; --panel:#fff; --bg:#f4f6f7; --teal:#176278; }
  * { box-sizing:border-box; }
  body { margin:0; color:var(--ink); background:var(--bg); font:1rem/1.5 system-ui,sans-serif; }
  .shell { width:min(76rem,calc(100% - 2rem)); margin-inline:auto; }
  header { background:var(--panel); border-top:5px solid var(--ink); border-bottom:1px solid var(--line); }
  header .shell { display:flex; align-items:center; justify-content:space-between; gap:1rem; flex-wrap:wrap; padding-block:.9rem; }
  .brand { color:var(--ink); font-weight:750; text-decoration:none; }
  .actions { display:flex; align-items:center; gap:.6rem; flex-wrap:wrap; }
  main { padding-block:1.65rem 3.5rem; }
  h1,h2,h3,p { margin-block-start:0; }
  h1 { font:700 clamp(1.8rem,4vw,2.6rem)/1.12 Georgia,serif; margin-block-end:.65rem; }
  h2 { font-size:1.35rem; margin-block-end:.85rem; }
  h3 { font-size:1rem; }
  a { color:var(--teal); text-underline-offset:.15em; }
  .button,button { display:inline-flex; align-items:center; min-height:2.5rem; border:1px solid #718191; border-radius:.25rem; background:#fff; color:var(--ink); padding:.42rem .75rem; font:650 .9rem/1.3 system-ui,sans-serif; text-decoration:none; cursor:pointer; }
  .primary { color:#fff; border-color:var(--ink); background:var(--ink); }
  .quiet { border-color:transparent; background:none; }
  :focus-visible { outline:3px solid #a96209; outline-offset:3px; }
  .muted { color:var(--muted); }
  .notice { border-left:4px solid var(--teal); padding:.65rem .85rem; background:#eaf2f5; }
  .notice.error { border-left-color:var(--accent); background:#f8e9ec; }
  .sections { display:flex; gap:0 .35rem; flex-wrap:wrap; border-bottom:1px solid var(--line); margin:1.25rem 0; }
  .sections a { padding:.65rem .75rem; border-bottom:3px solid transparent; color:var(--ink); text-decoration:none; }
  .sections a[aria-current] { border-color:var(--accent); color:var(--accent); font-weight:700; }
  .panel { padding:clamp(.9rem,3vw,1.45rem); border:1px solid var(--line); border-radius:.35rem; background:var(--panel); margin-block:1rem; }
  .section-title { display:grid; gap:.3rem; max-width:40rem; font-weight:650; }
  input:not([type=hidden]) { min-height:2.5rem; padding:.45rem; border:1px solid #81909f; border-radius:.2rem; color:inherit; background:#fff; font:inherit; width:100%; min-width:8rem; }
  .table-wrap { max-width:100%; overflow:auto; margin-block:.8rem 1rem; }
  table { border-collapse:collapse; width:100%; font-variant-numeric:tabular-nums; }
  th,td { text-align:left; border-bottom:1px solid var(--line); padding:.5rem .6rem; vertical-align:top; }
  th { background:#edf2f5; font-weight:680; }
  td.number,th.number { text-align:right; }
  .form-rows td { padding:.35rem; vertical-align:middle; }
  .form-rows th[scope=row] { background:transparent; vertical-align:middle; }
  .chart { max-height:24rem; overflow:auto; padding:.15rem .25rem; margin-block:.75rem; }
  .chart-row { display:grid; grid-template-columns:clamp(6rem,25%,13rem) 1fr; gap:.65rem; align-items:center; padding:.35rem 0; border-bottom:1px solid #e9edf0; }
  .bar { display:grid; grid-template-columns:1fr auto; align-items:center; gap:.4rem; font-size:.86rem; font-variant-numeric:tabular-nums; }
  .track { background:#e9edf0; min-height:.54rem; border-radius:.1rem; }
  .fill { height:.54rem; border-radius:.1rem; background:var(--teal); }
  .series-1 { background:#a15136; } .series-2 { background:#425d9c; } .series-3 { background:#63548d; }
  .legend { display:flex; flex-wrap:wrap; gap:.35rem 1rem; padding:0; list-style:none; margin:.5rem 0; }
  .key { display:inline-block; width:.8rem; height:.8rem; margin-right:.3rem; }
  details { margin-block:1rem; }
  summary { cursor:pointer; font-weight:700; }
`;

function csrf(session) {
  return `<input name="csrf" type="hidden" value="${escape(session.csrf)}">`;
}

function layout({ heading, session, actions = '', body, editor = false }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(heading)} | TMC</title>
  <style>${css}</style>
  ${editor ? '<script src="/dashboard/edit.js" defer></script>' : ''}
</head>
<body>
  <header><div class="shell">
    <a class="brand" href="/dashboard">The Malaysian Cohort</a>
    <div class="actions">${actions}
      <form action="/auth/logout" method="post">${csrf(session)}<button class="quiet" type="submit">Sign out</button></form>
    </div>
  </div></header>
  <main class="shell"><h1>${escape(heading)}</h1>${body}</main>
</body></html>`;
}

function navigation(schema, active, content, route) {
  return `<nav class="sections" aria-label="Dashboard sections">${schema.map(section =>
    `<a href="${route}?section=${section.id}"${section.id === active.id ? ' aria-current="page"' : ''}>${escape(content[section.id]?.title ?? section.title)}</a>`
  ).join('')}</nav>`;
}

function sheetLink(section) {
  const { id, gid } = section.sheet;
  const suffix = gid === undefined ? '' : '#gid=' + gid;
  return `<a href="https://docs.google.com/spreadsheets/d/${id}/edit${suffix}" target="_blank" rel="noreferrer">Open source Google Sheet</a>`;
}

function chart(section, rows) {
  if (!section.chart || !rows.length) return '';
  const label = section.columns.findIndex(column => column.id === section.chart.label);
  const series = section.chart.values.map(id => section.columns.findIndex(column => column.id === id));
  const usable = rows.filter(row => row[label] && series.some(index => typeof row[index] === 'number'));
  if (!usable.length) return '';
  const maximum = usable.reduce((max, row) =>
    Math.max(max, ...series.map(index => row[index] ?? 0)), 1);
  const legend = series.map((index, number) => `<li><span class="key fill series-${number}"></span>${escape(section.columns[index].label)}</li>`).join('');
  const bars = usable.map(row => `<div class="chart-row"><span>${escape(row[label])}</span><div>${series.map((index, number) => {
    const value = row[index];
    if (typeof value !== 'number') return '';
    return `<div class="bar" title="${escape(section.columns[index].label)}"><span class="track"><span class="fill series-${number}" style="display:block;width:${100 * value / maximum}%"></span></span><span>${toNumber.format(value)}</span></div>`;
  }).join('')}</div></div>`).join('');
  return `<div aria-hidden="true"><ul class="legend">${legend}</ul><div class="chart">${bars}</div></div>`;
}

function columnHead(column) {
  return `<th scope="col"${column.type === 'number' ? ' class="number"' : ''}>${escape(column.label)}</th>`;
}

function valuesTable(section, rows) {
  if (!rows.length) return '<p class="muted">No rows have been entered for this section.</p>';
  const values = rows.map(row => `<tr>${section.columns.map((column, index) => {
    const value = row[index];
    if (value == null) return '<td>–</td>';
    if (column.type === 'link') {
      const url = URL.parse(value);
      if (url?.protocol === 'https:' && !url.username && !url.password) {
        return `<td><a href="${escape(value)}" target="_blank" rel="noreferrer">Open link</a></td>`;
      }
    }
    if (column.type === 'number') return `<td class="number">${toNumber.format(value)}</td>`;
    return `<td>${escape(value)}</td>`;
  }).join('')}</tr>`).join('');
  return `<div class="table-wrap"><table><thead><tr>${section.columns.map(columnHead).join('')}</tr></thead><tbody>${values}</tbody></table></div>`;
}

export function dashboardPage({ session, editor, schema, active, content, rows, unavailable, version, preview, error }) {
  const route = preview ? '/dashboard/preview' : '/dashboard';
  const title = content?.[active.id]?.title ?? active.title;
  let body = '';
  if (error) body += `<p class="notice error" role="alert">${escape(error)}</p>`;
  if (preview) body += '<p class="notice">You are viewing the saved draft. Staff viewers still see the published dashboard.</p>';
  else if (content) body += `<p class="muted">Published version ${version}</p>`;
  if (!content) {
    body += '<p>No dashboard has been published yet.</p>';
  } else {
    body += navigation(schema, active, content, route);
    body += `<section class="panel"><h2>${escape(title)}</h2>`;
    if (active.sheet) body += '<p class="muted">Figures from the approved Google Sheet.</p>';
    body += unavailable ? '<p class="notice error">The source is temporarily unavailable.</p>' : chart(active, rows) + valuesTable(active, rows);
    body += '</section>';
  }
  const edit = editor ? `<a class="button" href="/dashboard/edit?section=${active.id}">${preview ? 'Back to editor' : 'Edit Dashboard'}</a>` : '';
  const publish = preview && content
    ? `<form action="/dashboard/publish" method="post">${csrf(session)}<input type="hidden" name="revision" value="${version}"><button class="primary" type="submit">Publish to Staff</button></form>`
    : '';
  return layout({ heading: preview ? 'Dashboard preview' : 'TMC Dashboard', session, actions: edit + publish, body });
}

function editorRow(section, row, number) {
  return `<tr><th scope="row" data-row-number>${number}</th>${section.columns.map((column, index) => {
    const label = escape(column.label);
    const constraint = column.type === 'number'
      ? 'type="number" step="any" min="0" max="1000000000000"'
      : `type="${column.type === 'link' ? 'url' : 'text'}" maxlength="${column.type === 'link' ? 2000 : cellLength}"`;
    return `<td><input name="cell" ${constraint} data-column="${label}" aria-label="${label}, row ${number}" value="${escape(row[index])}"></td>`;
  }).join('')}<td><button type="button" data-remove>Remove</button></td></tr>`;
}

function historyPanel(state, session) {
  if (!state.history.length) return '';
  const history = state.history.map(entry => `<tr><td>${escape(toTime.format(new Date(entry.at)))}</td><td>${escape(entry.actor)}</td><td>${escape(entry.summary)}</td></tr>`).join('');
  const restore = state.previous.length ? `<form action="/dashboard/restore" method="post" class="actions" data-confirm-restore>
    ${csrf(session)}<input type="hidden" name="revision" value="${state.revision}">
    <label>Previous version <select name="version">${state.previous.map(entry => `<option value="${entry.version}">Version ${entry.version}</option>`).join('')}</select></label>
    <button type="submit">Restore to Draft</button>
  </form><p class="muted">Restoring replaces the saved draft. Staff see the restored version after you publish it.</p>` : '';
  return `<details class="panel"><summary>Change history</summary><div class="table-wrap"><table><thead><tr><th scope="col">Malaysia time</th><th scope="col">Changed by</th><th scope="col">Change</th></tr></thead><tbody>${history}</tbody></table></div>${restore}</details>`;
}

export function editorPage({ session, schema, active, state, content, saved, restored, error }) {
  const section = content[active.id];
  const editRows = active.sheet
    ? `<p class="notice">Update rows and figures in the approved Google Sheet. ${sheetLink(active)}</p>`
    : `<div class="table-wrap"><table class="form-rows"><thead><tr><th scope="col">Row</th>${active.columns.map(columnHead).join('')}<th scope="col">Actions</th></tr></thead>
        <tbody data-editor-rows>${section.rows.map((row, index) => editorRow(active, row, index + 1)).join('')}</tbody>
      </table></div>
      <template data-editor-template>${editorRow(active, [], 0)}</template>
      <button type="button" data-add data-limit="${maxRows}">Add row</button>`;
  const status = error ? `<p class="notice error" role="alert">${escape(error)}</p>` : saved
    ? '<p class="notice" role="status">Draft saved.</p>'
    : restored ? '<p class="notice" role="status">Previous version restored to the draft.</p>' : '';
  const body = `${status}<p class="muted">Save changes to each section before previewing the dashboard.</p>
    ${navigation(schema, active, content, '/dashboard/edit')}
    <form class="panel" action="/dashboard/save-draft" method="post" data-dashboard-form>
      ${csrf(session)}
      <input type="hidden" name="revision" value="${state.revision}">
      <input type="hidden" name="section" value="${active.id}">
      <h2>${escape(active.title)}</h2>
      <label class="section-title">Section title <input name="title" required maxlength="${titleLength}" value="${escape(section.title)}"></label>
      ${editRows}
      <div class="actions" style="margin-top:1rem">
        <button type="submit" class="primary">Save Draft</button>
        ${state.draft ? `<a class="button" href="/dashboard/preview?section=${active.id}">Preview</a>` : ''}
      </div>
    </form>
    ${historyPanel(state, session)}`;
  return layout({ heading: 'Edit Dashboard', session, actions: '<a class="button" href="/dashboard">Published dashboard</a>', editor: true, body });
}
