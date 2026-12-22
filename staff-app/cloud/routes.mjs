import { readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createHmac } from 'node:crypto';
import { DashboardError } from '../dashboard-data.mjs';
import { names, definitions, invalid, csv, prepare, validatePublication } from './tables.mjs';
import { conflict } from './store.mjs';
import { fixture } from './demo.mjs';

const assets = new Set(['editor.js','staff.css','projects.js','report.js','recruitment.js']);
const frames = new Set(['report','projects','recruitment']);
const fail = (status, message) => { throw new DashboardError(status, message); };
const denied = () => fail(403,'Editor access is required.');
const json = data => JSON.stringify(data).replaceAll('<','\\u003c');
const html = 'text/html; charset=utf-8';
const data = 'application/json';
const content = (type, body, status = 200) => ({ type, body, status });
const reply = obj => content(data, json(obj));
const context = (session, revision) => '<input type="hidden" name="csrf" value="'+session.csrf+'">'+
  '<input type="hidden" name="revision" value="'+revision+'">';
function shell(session, role, revision, inside) {
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>TMC Dashboard | Staff Only</title><link rel="stylesheet" href="/dashboard/staff.css">'+
    '<header><a href="/dashboard" class="brand">The Malaysian Cohort</a><span>'+(session.demo?'Demo viewer':'Staff Only · '+role)+'</span>'+
    (session.syntheticOnly?'<strong>Test environment · Fictional data only</strong>':'')+
    '<form action="/auth/logout" method="post">'+context(session,revision)+'<button>Sign out</button></form></header>'+inside+'</html>';
}
export function report(panel, layout, tables, query) {
  const payload = panel==='projects' ? { ...layout.research, projects:tables.projects }
    : panel==='recruitment' ? { year:layout.year, labels:layout.labels, dates:layout.dates,
      annual:tables.annual, monthly:tables.monthly, daily:tables.daily }
      : { groups:layout.groups, retinaIds:layout.retinaIds, omitted:layout.omitted, screeningYears:layout.screeningYears,
        dexa:tables.dexa, retina:tables.retina, ifobt:tables.ifobt, query };
  return layout.templates[panel].replace('</body>', () =>
    '<noscript>Original reference only. Enable JavaScript to load current figures and controls.</noscript>'+
    '<style>:focus-visible{outline:3px solid #9d3146;outline-offset:2px}svg[role=group] [tabindex]:focus{outline-offset:-3px}'+
    '.plot,.retina-bars,.ifobt-table{overflow-x:auto}body{overflow-wrap:anywhere}</style>'+
    '<script type="application/json" id="records-json">'+json(payload)+'</script>'+
    '<script src="/dashboard/'+panel+'.js"></script></body>');
}

async function readBody(req, settings, session) {
  if (req.headers.origin !== settings.origin || req.headers['x-tmc-csrf'] !== session.csrf) fail(403,'Request denied.');
  if (req.headers['content-type'] !== data) fail(415,'Use structured JSON.');
  const pieces = [];
  let size = 0;
  for await (const piece of req.iterator({destroyOnReturn:false})) {
    size += piece.length;
    if (size>2*1024*1024) { req.resume(); fail(413,'Limit uploads to 2 MB.'); }
    pieces.push(piece);
  }
  try {
    const result = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(pieces)));
    if (result && typeof result==='object' && !Array.isArray(result)) return result;
  } catch { /* Reject malformed data without echoing it. */ }
  invalid('Invalid request body.');
}

function previewProof(session, input) {
  return createHmac('sha256',session.csrf+'|'+session.proofKey)
    .update(json([input.action,input.section,input.csv,input.mapping,input.revision])).digest('hex');
}

// This renderer has no database handle. It cannot read any staff revision,
// including staff uploads or content accidentally published in test mode.
async function demoView(session,path,params) {
  if(params.has('preview') || params.has('download') || params.has('revision')) denied();
  if(path==='') return content(html,shell(session,null,0,
    '<nav><strong>TMC Dashboard</strong><span>Read-only demo</span><a href="/">Return to portal</a></nav>'+
    '<iframe title="TMC dashboard demo" src="/dashboard/report?v=0"></iframe>'));
  if(frames.has(path) && params.get('v')==='0') {
    const {layout,tables}=fixture();
    return content(html,report(path,layout,tables,'?v=0'));
  }
  if(['staff.css','report.js','recruitment.js','projects.js'].includes(path)) {
    return content(path.endsWith('css')?'text/css':'text/javascript',
      await readFile(new URL('./client/'+path,import.meta.url)));
  }
  denied();
}

async function handle({session, path, params, current, input}, query, staff) {
  const editor = ['editor','admin'].includes(staff.role);
  const preview = params.has('preview');
  const editing = ['edit','editor.js','manage','export'].includes(path);
  if ((preview || editing) && !editor) denied();
  if (assets.has(path)) return content(path.endsWith('css')?'text/css':'text/javascript',
    await readFile(new URL('./client/'+path, import.meta.url)));
  if (path==='manage' && input.action==='columns') return reply({headers:csv(input.csv).headers});
  const working = editing || preview;
  const [state] = await query('SELECT revision, action, tables FROM tmc.revisions '+
    (working ? '' : "WHERE action='publish' ")+'ORDER BY revision DESC LIMIT 1');
  const revision = state?.revision ?? -1;
  const link = '?v='+revision+(preview?'&preview=1':'');
  if (path==='') {
    const controls = editor ? '<a href="/dashboard/edit">Edit Dashboard</a>' : '';
    const display = state ? '<iframe title="Dashboard TMC" src="/dashboard/report'+link+'"></iframe>'
      : '<main><h1>No dashboard published yet</h1><p>Contact the dashboard administrator.</p></main>';
    return content(html,shell(session,staff.role,revision,'<nav><strong>TMC Dashboard</strong>'+
      (preview?'<b>Draft preview · not published</b>':'')+controls+'</nav>'+display));
  }
  if (!state) fail(503,'The initial dataset has not been approved.');
  if (frames.has(path)) {
    if (params.get('v')!==String(revision)) throw conflict();
    const [ref] = await query('SELECT layout FROM tmc.reference');
    return content(html,report(path,ref.layout,state.tables,link));
  }
  const history = async () => query('SELECT revision, action, actor, changed_at, detail FROM tmc.revisions ORDER BY revision DESC LIMIT 100');
  if (path==='export') {
    if (staff.role!=='admin') fail(403,'Administrator access is required.');
    return { ...reply({ revision, tables:state.tables, history:await history() }), download:true };
  }
  if (path==='edit') {
    const [reference] = await query("SELECT layout->'groups' AS groups FROM tmc.reference");
    const payload = { definitions, tables:state.tables, groups:reference.groups, history:await history(),
      revision, csrf:session.csrf, admin:staff.role==='admin' };
    return content(html,shell(session,staff.role,revision,
      '<main><h1>Edit Dashboard</h1><div id="editor">Loading records…</div><p id="feedback" role="status"></p></main>'+
      '<script type="application/json" id="records-json">'+json(payload)+'</script><script src="/dashboard/editor.js"></script>'));
  }
  if (path!=='manage' || !editor) denied();
  if (input.revision!==revision) throw conflict();
  const [layout] = await query("SELECT layout->'groups' AS groups FROM tmc.reference");
  const {action} = input;
  let {tables} = state;
  let detail;
  if (action==='publish') {
    if (input.confirmed!=='publish' || state.action==='publish') invalid('Confirm the saved draft for publication.');
    validatePublication(tables,layout);
    detail='Published draft '+revision;
  } else if (action==='restore') {
    if (input.confirmed!=='restore' || !Number.isInteger(input.version) || input.version>=revision) invalid('Confirm a previous revision.');
    const [previous] = await query('SELECT tables FROM tmc.revisions WHERE revision=$1',[input.version]);
    if (!previous) invalid('Revision unavailable.');
    tables=previous.tables;
    detail='Restored revision '+input.version+' as a draft';
  } else {
    if (!names.includes(input.section)) invalid('Choose a section.');
    const next = prepare(input,tables,layout);
    detail=next.detail;
    tables=next.tables;
    if (input.preview) return reply({detail, sample:tables[input.section].slice(action==='append'?state.tables[input.section].length:0).slice(0,10),
      proof:previewProof(session,input)});
    if (action!=='save' && input.proof!==previewProof(session,input)) invalid('Preview this upload again.');
  }
  if (!current()) fail(403,'Session expired.');
  await query('INSERT INTO tmc.revisions(revision,action,actor,detail,tables) VALUES($1,$2,$3,$4,$5)',
    [revision+1,action,session.subject,detail,JSON.stringify(tables)]);
  return reply({revision:revision+1,detail});
}

export async function cloudRoute(req, res, options) {
  const {session, settings, store, current} = options;
  const {pathname,searchParams:params} = new URL(req.url,settings.origin);
  const path = pathname==='/dashboard' ? '' : pathname.slice('/dashboard/'.length);
  const frame = frames.has(path);
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "+
    "frame-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors "+(frame?"'self'":"'none'"));
  try {
    if (!pathname.startsWith('/dashboard') || !(pathname==='/dashboard' || pathname.startsWith('/dashboard/'))
      || !(['','manage','edit','export'].includes(path) || frame || assets.has(path))) fail(404,'Not found.');
    if (path==='manage'?req.method!=='POST':!['GET','HEAD'].includes(req.method)) fail(405,'Method not allowed.');
    const input = path==='manage' ? await readBody(req,settings,session) : undefined;
    if (!current()) fail(403,'Session expired.');
    if(session.demo && (!settings.syntheticOnly || !settings.googleDemo || path==='manage')) denied();
    const result = session.demo ? await demoView(session,path,params)
      : await store.run(session,(query,staff)=>handle({req,session,path,params,current,input},query,staff));
    if (result.download) res.setHeader('Content-Disposition','attachment; filename="tmc-staff-backup.json"');
    res.writeHead(result.status,{'Content-Type':result.type});
    if (req.method==='HEAD') return res.end();
    if (Buffer.byteLength(result.body)<1024*1024) return res.end(result.body);
    const body=Buffer.from(result.body);
    await pipeline((async function* () {
      for(let offset=0;offset<body.length;offset+=65536) yield body.subarray(offset,offset+65536);
    })(),res);
  } catch (error) {
    if (!(error instanceof DashboardError)) throw error;
    res.writeHead(error.status,{'Content-Type':'text/plain; charset=utf-8'});
    res.end(error.message);
  }
}
