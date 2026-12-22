// Offline conversion of the reviewed release only. Never accept HTML in HTTP routes.
// No DOM, eval, JS interpreter, network or automatic file resolution.
import { parse, serialize } from 'parse5';
import { createHash } from 'node:crypto';
import { validatePublication } from './tables.mjs';

function* nodes(node) {
  yield node;
  for (const child of node.childNodes ?? []) yield* nodes(child);
}
const attr = (n, name) => n.attrs?.find(a => a.name === name)?.value;
const tags = new Set(('html head body meta title style header p h1 h2 h3 a main div button input select option span ' +
  'table details summary ul li small section strong svg line text path polyline circle i label output g rect ' +
  'thead tr th tbody td fieldset legend footer iframe nav').split(' '));
const attributes = new Set(('lang charset name content id target rel class aria-pressed type aria-label placeholder hidden ' +
  'role tabindex href viewBox x1 x2 y1 y2 x y text-anchor d stroke stroke-width stroke-dasharray points fill ' +
  'stroke-linejoin cx cy r style for min max step aria-live value data-index width height rx selected checked ' +
  'title aria-labelledby open aria-hidden scope').split(' '));

function ensure(value) {
  if (!value) throw Error('Source format changed. Review the input privately.');
  return value;
}
function readPanel(raw, parent = false) {
  const doc = parse(raw);
  const scripts = [], panels = [];
  let visuals = 0;
  for (const n of [...nodes(doc)]) {
    if (n.tagName === 'script' || n.nodeName === '#comment') {
      if (n.tagName) scripts.push(ensure(n.childNodes[0]?.value));
      n.parentNode.childNodes = n.parentNode.childNodes.filter(c=>c!==n);
      continue;
    }
    if (!n.tagName) continue;
    ensure(tags.has(n.tagName));
    if (n.tagName === 'iframe') {
      ensure(parent && ['paparan-sub','paparan-rek'][panels.length] === attr(n,'id'));
      panels.push(readPanel(ensure(attr(n,'srcdoc'))));
      n.attrs = n.attrs.filter(a=>a.name!=='srcdoc');
    }
    if (n.tagName === 'svg') visuals++;
    if (n.tagName === 'style') ensure(!/@import|url\s*\(|expression\s*\(/i.test(n.childNodes[0]?.value));
    for (const a of n.attrs) {
      ensure(attributes.has(a.name) && !a.namespace);
      if (a.name === 'href') ensure(/^https:\/\//.test(a.value));
      if (a.name === 'style') ensure(!/url\s*\(|expression\s*\(/i.test(a.value));
    }
  }
  const html = serialize(doc);
  ensure(!/<script\b|srcdoc\s*=|\son\w+\s*=/i.test(html));
  return { html, scripts, panels, visuals };
}

const strings = row => row.map(x=>String(x ?? ''));
const suffix = i => String(i+1).padStart(2,'0');
export function extract(buffer, approvedSha256) {
  const digest = createHash('sha256').update(buffer).digest('hex');
  ensure(buffer.length < 20000000 && digest === approvedSha256);
  const outer = readPanel(new TextDecoder('utf-8',{fatal:true}).decode(buffer), true);
  const [index, recruitment] = outer.panels;
  ensure(outer.scripts.length===5 && recruitment.visuals===94 && index.scripts.length===2
    && recruitment.scripts.length===2 && outer.panels.length===2);
  const research = JSON.parse(index.scripts[0]);
  const stats = JSON.parse(recruitment.scripts[0]);
  const retina = JSON.parse(outer.scripts[0]);
  const dexa = JSON.parse(outer.scripts[2]);
  const results = JSON.parse(ensure(outer.scripts[4].match(/const data = (.+);/))[1]);
  const calls = JSON.parse(ensure(outer.scripts[4].match(/const followUp = (.+);/))[1]);
  const retinaNames = JSON.parse(ensure(outer.scripts[1].match(/const names = (.+);/))[1]);
  const labels = JSON.parse(ensure(recruitment.scripts[1].match(/const categories = (.+);/))[1]);
  const groups = { ifobt:Object.keys(results), retina:retinaNames, dexa:Object.keys(dexa) };
  const span = ensure(outer.scripts[4].match(/length:(\d+)\}, \(_, i\) => String\((\d{4})\+i\)/));
  ensure(Number(span[1])<=100);
  const screeningYears=Array.from({length:Number(span[1])},(_,i)=>String(Number(span[2])+i));
  const year = stats.cutoff.slice(0,4);
  const tables = {
    projects: research.rows.map(r=>strings([r.n,r.parent,r.title,r.c[1][0],r.years.join(',')])),
    annual: [[year,String(stats.target),stats.cutoff]],
    monthly: stats.months.map((r,i)=>strings([year+'-'+suffix(i), ...r])),
    daily: stats.days.map((r,i)=>{
      const date = new Date(Date.UTC(Number(year),0,i+1));
      ensure(r.length===10 && r[0]===date.getUTCDate()+'-'+date.toLocaleString('en-US',{month:'short',timeZone:'UTC'}));
      return strings([date.toISOString().slice(0,10),...r.slice(1)]);
    }),
    ifobt: groups.ifobt.flatMap(k=>Object.entries(results[k].years).flatMap(([y,months])=>{
      ensure(months.length===12 && calls[k][y].length===12);
      return months.map((r,i)=>strings([k,y+'-'+suffix(i),...r,...calls[k][y][i]]));
    })),
    retina: retina.agg.flatMap((g,i)=>Object.entries(g).map(([d,n])=>strings([retinaNames[i],d,n]))),
    dexa: groups.dexa.flatMap(k=>Object.entries(dexa[k]).map(([y,n])=>strings([k,y,n]))),
  };
  const layout = {
    templates: { report:outer.html, projects:index.html, recruitment:recruitment.html },
    groups, research, year, labels, screeningYears, retinaIds:retina.ids, dates:stats.days.map(r=>r[0]),
    omitted:Object.fromEntries(groups.ifobt.map(k=>[k,results[k].omitted])),
  };
  validatePublication(tables,layout);
  return {digest,layout,tables};
}
