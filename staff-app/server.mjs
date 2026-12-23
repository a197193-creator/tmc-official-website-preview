import { createServer as createHttpServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { googleIssuer, googleSignIn } from './google.mjs';
import { connect, repository } from './cloud/store.mjs';
import { identityStore } from './cloud/identity.mjs';
import { cloudRoute } from './cloud/routes.mjs';
import { memberOf, originalDocuments, privateFiles } from './files.mjs';
import { DashboardError, dashboardContent, dashboardStore, normalizeRows, readSchema } from './dashboard-data.mjs';
import { dashboardPage, editorPage } from './dashboard-view.mjs';
import { checkOriginalEdits, encodedDocument, originalSchema, renderOriginal } from './original-view.mjs';

const sessionCookie = '__Host-tmc_staff';
const staffDomain='ukm.edu.my';
const loginCookie = '__Host-tmc_oidc';
const sessionSeconds = 4 * 60 * 60;
const loginSeconds = 10 * 60;
const maxEntries = 2000;
const contentPrefix = '/dashboard/content/';
const previewPrefix = '/dashboard/preview-source/';
const downloadsPrefix = 'downloads/';
const shellPolicy = "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const editorPolicy = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const contentPolicy = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; font-src 'self' data:; media-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
const originalPolicy = contentPolicy.replace("connect-src 'self'", "connect-src 'none'")
  + '; sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads';
const editorRoutes = new Set(['/dashboard/edit', '/dashboard/edit.js', '/dashboard/preview',
  '/dashboard/save-draft', '/dashboard/publish', '/dashboard/restore']);

function token() {
  return randomBytes(32).toString('base64url');
}

function secureMatch(value, expected) {
  return typeof value === 'string' && value.length === expected.length
    && Buffer.byteLength(value) === expected.length
    && timingSafeEqual(Buffer.from(value), Buffer.from(expected));
}

function cookie(req, name) {
  return req.headers.cookie?.match(new RegExp('(?:^|;\\s*)' + name + '=([a-zA-Z0-9_-]{43})(?:;|$)'))?.[1];
}

function setCookie(res, name, value, seconds) {
  res.appendHeader('Set-Cookie', `${name}=${value}; Max-Age=${seconds}; Path=/; Secure; HttpOnly; SameSite=Lax`);
}

function record(store, value, seconds) {
  const now = Date.now();
  for (const [id, entry] of store) {
    if (entry.expires <= now) store.delete(id);
  }
  if (store.size >= maxEntries) return null;
  const id = token();
  store.set(id, { ...value, expires: now + seconds * 1000 });
  return id;
}

function lookup(store, id) {
  const entry = store.get(id);
  if (!entry || entry.expires > Date.now()) return entry;
  store.delete(id);
}

function redirect(res, to, status = 302) {
  res.writeHead(status, { Location: to });
  res.end();
}

function message(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(body);
}

function staffDenied(res) {
  res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>Staff access required | The Malaysian Cohort</title><style>body{font:1rem/1.6 system-ui;color:#172c45;'+
    'background:#fbfaf7;max-width:36rem;margin:10vh auto;padding:1.5rem}a{color:#84283b}h1{line-height:1.2}</style>'+
    '<main><p>The Malaysian Cohort</p><h1>Staff access required</h1>'+
    '<p>Use your verified UKM staff account. Access also requires an individual TMC staff assignment.</p>'+
    '<p><a href="/auth/google">Choose another account</a></p>'+
    '<p><a href="https://tmc-official-website-preview.vercel.app/">Return to the public portal</a></p></main></html>');
}

function method(req, res, ...allowed) {
  if (allowed.includes(req.method)) return true;
  res.setHeader('Allow', allowed.join(', '));
  message(res, 405, 'Method not allowed.');
  return false;
}

function escapeText(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function dashboard(res, session, { documents = ['index.html'], selected, editor, preview, error, status = 200 } = {}) {
  const active = documents.includes(selected) ? selected : documents[0];
  const source = (preview ? previewPrefix : contentPrefix) + encodedDocument(active);
  const controls = documents.length > 1 ? `<nav aria-label="Dashboard files">${documents.map(name => {
    const href = (preview ? '/dashboard/preview' : '/dashboard') + '?document=' + encodeURIComponent(name);
    return `<a href="${href}"${name === active ? ' aria-current="page"' : ''}>${escapeText(name)}</a>`;
  }).join(' ')}</nav>` : '';
  const revision = preview && !error ? `<form action="/dashboard/publish" method="post"><input type="hidden" name="csrf" value="${session.csrf}"><input type="hidden" name="revision" value="${preview.revision}"><button type="submit">Publish to Staff</button></form>` : '';
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Referrer-Policy': 'same-origin',
  });
  res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>TMC Dashboard | Staff</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100dvh; display: grid; grid-template-rows: auto 1fr; color: #16283a; background: #f5f7f9; font-family: system-ui, sans-serif; }
    header, nav, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; }
    header { justify-content: space-between; padding: .75rem clamp(1rem, 3vw, 2rem); background: #fff; border-bottom: 1px solid #cbd5df; }
    h1 { margin: 0; font-size: 1.15rem; }
    a { color: #176278; text-underline-offset: .2em; }
    [aria-current="page"] { font-weight: 700; }
    header p { flex-basis: 100%; margin: 0; }
    button { padding: .5rem .85rem; color: #16283a; background: #fff; border: 1px solid #667585; border-radius: .25rem; font: inherit; cursor: pointer; }
    iframe { width: 100%; height: 100%; min-height: 65dvh; border: 0; }
  </style>
</head>
<body>
  <header>
    <h1>${preview ? 'Dashboard preview' : 'TMC Dashboard'}</h1>
    ${controls}
    <div class="actions">
      <a href="${source}" target="_blank" rel="noopener">Open full size</a>
      ${editor ? `<a href="/dashboard/edit">${preview ? 'Back to editor' : 'Edit Dashboard'}</a>` : ''}
      ${revision}
      <form action="/auth/logout" method="post">
        <input name="csrf" type="hidden" value="${session.csrf}">
        <button type="submit">Sign out</button>
      </form>
    </div>
    ${preview ? '<p>Staff viewers continue to see the published dashboard.</p>' : ''}
    ${error ? `<p role="alert">${escapeText(error)}</p>` : ''}
  </header>
  <iframe title="TMC research and recruitment dashboard" src="${source}"></iframe>
</body>
</html>`);
}

async function protectedForm(req, res, origin, session, limit) {
  if (req.headers.origin !== origin || !session) {
    message(res, 403, 'Request denied.');
    return;
  }
  if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    message(res, 415, 'Unsupported form format.');
    return;
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) {
      req.resume();
      res.setHeader('Connection', 'close');
      message(res, 413, 'Form too large.');
      return;
    }
    chunks.push(chunk);
  }
  const fields = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  if (!secureMatch(fields.get('csrf'), session.csrf)) {
    message(res, 403, 'Request denied.');
    return;
  }
  return fields;
}

async function signOut(req, res, origin, sessions, identity) {
  if (!method(req, res, 'POST')) return;
  const id = cookie(req, sessionCookie);
  const session=identity ? await identity.session(id) : lookup(sessions,id);
  if (!await protectedForm(req, res, origin, session, 1024)) return;
  if (identity) await identity.revoke('session',id);
  else sessions.delete(id);
  setCookie(res, sessionCookie, '', 0);
  return redirect(res, '/signed-out', 303);
}

function formNumber(value) {
  return value !== null && /^\d{1,15}$/.test(value) ? Number(value) : NaN;
}

function formRows(fields, active) {
  const cells = fields.getAll('cell');
  if (active.sheet && !cells.length) return;
  const columns = active.columns.length;
  if (cells.length % columns) throw new DashboardError(422, 'One or more rows has missing fields.');
  const rows = [];
  for (let index = 0; index < cells.length; index += columns) {
    rows.push(cells.slice(index, index + columns));
  }
  return rows;
}

async function managedDashboard(req, res, { pathname, search, session, editor, mayWrite, settings, store, files, documents }) {
  const editing = pathname === '/dashboard/edit';
  const preview = pathname === '/dashboard/preview';
  const script = pathname === '/dashboard/edit.js';
  const writing = pathname === '/dashboard/save-draft' || pathname === '/dashboard/publish' || pathname === '/dashboard/restore';
  if (!method(req, res, ...(writing ? ['POST'] : ['GET', 'HEAD']))) return;
  if (script) return messageScript(res, await readFile(new URL('./editor.js', import.meta.url)));

  const configured = await readSchema(settings.schemaFile);
  const schema = documents ? await originalSchema(configured, documents, files) : configured;
  const query = new URLSearchParams(search);
  let active = schema.find(section => section.id === query.get('section')) ?? schema[0];
  let status = 200;
  let error;
  const willPreview = preview || pathname === '/dashboard/publish';
  if (writing) {
    const action = pathname === '/dashboard/save-draft' ? 'save' : pathname.slice('/dashboard/'.length);
    const fields = await protectedForm(req, res, settings.origin, session, action === 'save' ? 8 * 1024 * 1024 : 1024);
    if (!fields) return;
    const requestedSection = schema.find(section => section.id === fields.get('section'));
    active = requestedSection ?? active;
    try {
      const payload = action === 'save'
        ? { section: requestedSection?.id, title: fields.get('title'), rows: formRows(fields, active) }
        : { version: formNumber(fields.get('version')) };
      await store.write({ action, actor: session.actor, revision: formNumber(fields.get('revision')), payload, schema, mayWrite,
        validateOriginal: documents ? draft => checkOriginalEdits(schema, draft) : undefined });
      if (action === 'publish') return redirect(res, '/dashboard', 303);
      const result = action === 'restore' ? 'restored' : 'saved';
      return redirect(res, `/dashboard/edit?section=${active.id}&${result}=1`, 303);
    } catch (failure) {
      if (!(failure instanceof DashboardError)) throw failure;
      if (failure.status === 403) return message(res, 403, failure.message);
      status = failure.status;
      error = failure.message;
    }
  }

  const state = await store.read();
  if (documents && willPreview) {
    if (!state.draft) return redirect(res, '/dashboard/edit');
    try {
      for (const section of schema) normalizeRows(section, state.draft[section.id]?.rows, { complete: true });
      checkOriginalEdits(schema, state.draft);
    } catch (failure) {
      if (!(failure instanceof DashboardError)) throw failure;
      error ||= failure.message;
      status = failure.status;
    }
    return dashboard(res, session, { editor, documents,
      selected: query.get('document') ?? active.original.file,
      preview: { revision: state.revision }, error, status });
  }
  const content = editing || writing || preview
    ? state.draft ?? (willPreview ? null : state.published ?? dashboardContent(schema))
    : state.published;
  const editorView = editing || (writing && !willPreview);
  let body;
  if (editorView) {
    const visualContent = { ...dashboardContent(schema), ...content };
    body = editorPage({ session, schema, active, state, content: visualContent, error,
      saved: query.has('saved'), restored: query.has('restored') });
  } else {
    let rows = content?.[active.id]?.rows ?? [];
    let unavailable = false;
    if (content && active.sheet) {
      try {
        rows = await store.readSheet(active);
      } catch {
        unavailable = true;
      }
    }
    body = dashboardPage({ session, editor, schema, active, content, rows, unavailable,
      version: willPreview ? state.revision : state.version, preview: willPreview, error });
  }
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': editorView ? editorPolicy : shellPolicy,
    'Referrer-Policy': 'same-origin',
  });
  res.end(body);
}

function messageScript(res, script) {
  res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
  res.end(script);
}

export function settingsFrom(env) {
  const { TMC_STAFF_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
    TMC_ALLOWED_HOSTED_DOMAINS, TMC_STAFF_ALLOWLIST_FILE,
    TMC_DASHBOARD_ROOT, TMC_DASHBOARD_MANIFEST_FILE, TMC_STAFF_EDITOR_ALLOWLIST_FILE,
    TMC_DASHBOARD_SCHEMA_FILE, TMC_DASHBOARD_STORE_FILE, TMC_DASHBOARD_ORIGINALS_FILE } = env;
  const origin = URL.parse(TMC_STAFF_ORIGIN ?? '');
  const managed = Boolean(TMC_DASHBOARD_SCHEMA_FILE && TMC_DASHBOARD_STORE_FILE);
  const requestedManaged = TMC_DASHBOARD_SCHEMA_FILE || TMC_DASHBOARD_STORE_FILE;
  const legacy = TMC_DASHBOARD_ROOT && TMC_DASHBOARD_MANIFEST_FILE;
  const cloud = Boolean(env.TMC_DATABASE_URL);
  if (cloud && (legacy || requestedManaged || env.TMC_CLOUD_ENABLED !== 'true')) return null;
  if (!cloud && env.TMC_CLOUD_ENABLED) return null;
  if (origin?.protocol !== 'https:' || origin.origin !== TMC_STAFF_ORIGIN
    || TMC_ALLOWED_HOSTED_DOMAINS !== staffDomain
    || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET
    || (!cloud && (!TMC_STAFF_ALLOWLIST_FILE || (requestedManaged ? !managed : !legacy)))
    || (TMC_DASHBOARD_ORIGINALS_FILE && !legacy)) return null;
  return {
    origin: origin.origin,
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    domain: staffDomain,
    databaseUrl: env.TMC_DATABASE_URL,
    syntheticOnly: env.TMC_DATA_MODE==='synthetic',
    allowlistFile: TMC_STAFF_ALLOWLIST_FILE,
    dashboardRoot: TMC_DASHBOARD_ROOT,
    manifestFile: TMC_DASHBOARD_MANIFEST_FILE,
    editorFile: TMC_STAFF_EDITOR_ALLOWLIST_FILE,
    schemaFile: TMC_DASHBOARD_SCHEMA_FILE,
    storeFile: TMC_DASHBOARD_STORE_FILE,
    originalsFile: TMC_DASHBOARD_ORIGINALS_FILE,
    managed,
  };
}

export function createStaffHandler({ settings, fetchForTests, sheetRequestForTests, poolForTests } = {}) {
  const pool = settings?.databaseUrl && (poolForTests ?? connect(settings.databaseUrl));
  const database = pool && repository(pool,settings);
  // Separate staff sessions and pending callbacks from the old demo policy.
  const identity = pool && identityStore(pool,['staff-only-v2',settings.origin,settings.clientId,staffDomain,settings.syntheticOnly]);
  const attempts = new Map();
  async function limited(key, limit) {
    if (identity) return identity.limited(key,limit);
    const now = Date.now();
    for (const [entry, value] of attempts) if (value.until <= now) attempts.delete(entry);
    if (!attempts.has(key)) {
      if (attempts.size >= maxEntries) return true;
      attempts.set(key, { count: 0, until: now + 60000 });
    }
    return ++attempts.get(key).count > limit;
  }
  const sessions = new Map();
  const transactions = new Map();
  const google = settings && googleSignIn(settings, fetchForTests);
  const files = settings && privateFiles(settings);
  const store = settings?.managed && dashboardStore(settings, sheetRequestForTests);

  async function route(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Vary', 'Cookie');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', shellPolicy);

    if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) {
      return message(res, 400, 'Invalid request.');
    }
    const { pathname, search } = new URL('http://localhost' + req.url);
    if (pathname === '/') {
      if (method(req, res, 'GET', 'HEAD')) return redirect(res, '/dashboard');
      return;
    }

    if (!settings) return message(res, 503, 'Staff access is being set up.');
    if (pathname.startsWith('/auth/google') && await limited('login:'+(req.staffClientAddress ?? req.socket.remoteAddress), 60)) {
      res.setHeader('Retry-After','60');
      return message(res,429,'Too many sign-in attempts. Please wait one minute.');
    }

    if (pathname === '/signed-out') {
      if (method(req, res, 'GET', 'HEAD')) return message(res, 200, 'You have signed out of the TMC Dashboard.');
      return;
    }

    if (pathname === '/auth/google') {
      if (!method(req, res, 'GET')) return;
      const transaction = await google.begin();
      const previous=cookie(req,loginCookie);
      if (identity) await identity.revoke('login',previous);
      else transactions.delete(previous);
      const {state,nonce,verifier}=transaction;
      const id = identity ? await identity.issue('login',{state,nonce,verifier},loginSeconds)
        : record(transactions, transaction, loginSeconds);
      if (!id) return message(res, 503, 'Sign-in is temporarily unavailable.');
      setCookie(res, loginCookie, id, loginSeconds);
      return redirect(res, transaction.url.href);
    }

    if (pathname === '/auth/google/callback') {
      if (!method(req, res, 'GET')) return;
      const id = cookie(req, loginCookie);
      const transaction = identity ? await identity.take(id) : lookup(transactions, id);
      setCookie(res, loginCookie, '', 0);
      if (!transaction) return message(res, 403, 'Sign-in denied. Start again from the TMC Dashboard.');
      transactions.delete(id);
      let user;
      try {
        user = await google.complete(search, transaction);
      } catch {
        return message(res, 403, 'Sign-in denied. Start again from the TMC Dashboard.');
      }
      // Switching identities must not leave a previous account authenticated.
      const previous=cookie(req,sessionCookie);
      if (previous) {
        if (identity) await identity.revoke('session',previous);
        else sessions.delete(previous);
        setCookie(res,sessionCookie,'',0);
      }
      if (user?.iss !== googleIssuer || user.email_verified !== true || user.hd!==staffDomain
        || typeof user.email !== 'string' || user.email.length>254 || !/^[^@\s]+@[^@\s]+$/.test(user.email)
        || user.email.split('@')[1].toLowerCase()!==staffDomain
        || typeof user.sub !== 'string' || !/^[0-9]{1,255}$/.test(user.sub)
        || (!database && !await files.permits(user.sub))) return staffDenied(res);
      let epoch;
      if (database) {
        try {
          epoch = (await database.authorize(user)).epoch;
        } catch (error) {
          if (error.status!==403) throw error;
          return staffDenied(res);
        }
        if (!epoch) return staffDenied(res);
      }
      const payload={subject:user.sub,epoch,csrf:token(),proofKey:token()};
      const session = identity ? await identity.issue('session',payload,sessionSeconds)
        : record(sessions,{...payload, actor:user.email},sessionSeconds);
      if (!session) return message(res, 503, 'Sign-in is temporarily unavailable.');
      setCookie(res, sessionCookie, session, sessionSeconds);
      return redirect(res, '/dashboard', 303);
    }

    if (pathname === '/auth/logout') return signOut(req, res, settings.origin, sessions, identity);

    const isDashboard = pathname === '/dashboard';
    const previewSource = Boolean(settings.originalsFile && pathname.startsWith(previewPrefix));
    const isEditorRoute = editorRoutes.has(pathname) || previewSource;
    const isContent = pathname.startsWith(contentPrefix);
    const available = isDashboard || (store && isEditorRoute) || (isContent && (!store || settings.originalsFile));
    if (!database && !available) return message(res, 404, 'Page not found.');

    const id = cookie(req, sessionCookie);
    const session = identity ? await identity.session(id) : lookup(sessions, id);
    if (!session) {
      if (isDashboard) return redirect(res, '/auth/google');
      return message(res, 401, 'Sign in to the TMC Dashboard to continue.');
    }
    if (!session.subject || (database && !session.epoch)) return staffDenied(res);
    if (req.method === 'POST' && await limited('write:'+session.subject, 60)) return message(res,429,'Please wait one minute.');
    if (database) return cloudRoute(req,res,{ settings, session:{...session,syntheticOnly:settings.syntheticOnly}, store:database,
      current: () => session.deadline>Date.now() });
    if (!await files.permits(session.subject)) {
      sessions.delete(id);
      setCookie(res, sessionCookie, '', 0);
      return message(res, 403, 'TMC staff access is required.');
    }

    const mayWrite = async () => lookup(sessions, id) === session && await files.permits(session.subject)
      && await memberOf(settings.editorFile, session.subject).catch(() => false);
    const editor = Boolean(store && (isDashboard || isEditorRoute) && await mayWrite());
    if (isEditorRoute && !editor) return message(res, 403, 'Editor permissions are required.');
    const documents = settings.originalsFile ? await originalDocuments(settings.originalsFile) : undefined;
    if (store && !previewSource && (isEditorRoute || (isDashboard && !documents))) {
      return managedDashboard(req, res, { pathname, search, session, editor, mayWrite, settings, store, files, documents });
    }

    if (!method(req, res, 'GET', 'HEAD')) return;
    if (isDashboard) return dashboard(res, session, { editor, documents: documents || undefined,
      selected: new URLSearchParams(search).get('document') });

    let name;
    try {
      name = decodeURIComponent(pathname.slice((previewSource ? previewPrefix : contentPrefix).length));
    } catch {
      return message(res, 400, 'Invalid file path.');
    }
    const file = await files.get(name);
    if (!file) return message(res, 404, 'File not found.');
    res.setHeader('Content-Security-Policy', documents ? originalPolicy : contentPolicy);
    res.setHeader('Content-Type', file.type);
    res.setHeader('Content-Length', file.bytes);
    if (name.startsWith(downloadsPrefix)) {
      const filename = name.split('/').at(-1);
      const disposition = /^[\w.-]+$/.test(filename)
        ? `filename="${filename}"` : `filename*=UTF-8''${encodeURIComponent(filename)}`;
      res.setHeader('Content-Disposition', 'attachment; ' + disposition);
    }
    if (store && documents?.includes(name)) {
      let mapped = [];
      try {
        const state = await store.read();
        const changes = previewSource ? state.draft : state.published;
        if (changes) {
          const configured = await readSchema(settings.schemaFile);
          mapped = configured.filter(section => section.original?.file === name);
          if (previewSource) {
            const schema = await originalSchema(mapped, documents, files);
            for (const section of schema) normalizeRows(section, changes[section.id]?.rows, { complete: true });
            checkOriginalEdits(schema, changes);
          }
        }
        if (mapped.length) {
          const output = renderOriginal(await file.handle.readFile(), mapped, changes);
          res.setHeader('Content-Length', output.byteLength);
          await file.handle.close();
          return res.end(req.method === 'HEAD' ? undefined : output);
        }
      } catch (error) {
        await file.handle.close();
        if (previewSource && error instanceof DashboardError) {
          res.removeHeader('Content-Length');
          return message(res, 422, error.message);
        }
        throw error;
      }
    }
    if (req.method === 'HEAD') {
      await file.handle.close();
      return res.end();
    }
    await pipeline(file.handle.createReadStream(), res);
  }

  return (req, res) =>
    route(req, res).catch(() => {
      if (res.headersSent) return res.destroy();
      res.removeHeader('Content-Length');
      res.removeHeader('Content-Disposition');
      message(res, 503, 'The TMC Dashboard is temporarily unavailable.');
    });
}

export function createStaffServer(options) {
  return createHttpServer(createStaffHandler(options));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const settings = settingsFrom(process.env);
  if (!settings) console.warn('Staff access is disabled. Check the required environment settings.');
  const host = process.env.TMC_STAFF_BIND_HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 8090);
  createStaffServer({ settings }).listen(port, host, () => console.log('TMC staff dashboard server is listening.'));
}
