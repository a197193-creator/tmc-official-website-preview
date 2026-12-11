import { createServer as createHttpServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { googleIssuer, googleSignIn } from './google.mjs';
import { privateFiles } from './files.mjs';

const sessionCookie = '__Host-tmc_staff';
const loginCookie = '__Host-tmc_oidc';
const sessionSeconds = 4 * 60 * 60;
const loginSeconds = 10 * 60;
const maxEntries = 2000;
const contentPrefix = '/dashboard/content/';
const downloadsPrefix = 'downloads/';
const shellPolicy = "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const contentPolicy = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; font-src 'self' data:; media-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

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

function method(req, res, ...allowed) {
  if (allowed.includes(req.method)) return true;
  res.setHeader('Allow', allowed.join(', '));
  message(res, 405, 'Method not allowed.');
  return false;
}

function dashboard(res, session) {
  res.writeHead(200, {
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
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: .5rem 1rem; padding: .75rem clamp(1rem, 3vw, 2rem); background: #fff; border-bottom: 1px solid #cbd5df; }
    h1 { margin: 0; font-size: 1.15rem; }
    button { padding: .5rem .85rem; color: #16283a; background: #fff; border: 1px solid #667585; border-radius: .25rem; font: inherit; cursor: pointer; }
    iframe { width: 100%; height: 100%; min-height: 65dvh; border: 0; }
  </style>
</head>
<body>
  <header>
    <h1>TMC Dashboard</h1>
    <form action="/auth/logout" method="post">
      <input name="csrf" type="hidden" value="${session.csrf}">
      <button type="submit">Sign out</button>
    </form>
  </header>
  <iframe title="TMC research and recruitment dashboard" src="/dashboard/content/index.html"></iframe>
</body>
</html>`);
}

async function signOut(req, res, origin, sessions) {
  if (!method(req, res, 'POST')) return;
  const id = cookie(req, sessionCookie);
  const session = lookup(sessions, id);
  if (req.headers.origin !== origin || !session) return message(res, 403, 'Sign-out request denied.');
  if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return message(res, 415, 'Unsupported form format.');
  }
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    body += chunk;
    if (Buffer.byteLength(body) > 1024) {
      req.resume();
      res.setHeader('Connection', 'close');
      return message(res, 413, 'Form too large.');
    }
  }
  if (!secureMatch(new URLSearchParams(body).get('csrf'), session.csrf)) {
    return message(res, 403, 'Sign-out request denied.');
  }
  sessions.delete(id);
  setCookie(res, sessionCookie, '', 0);
  return redirect(res, '/signed-out', 303);
}

export function settingsFrom(env) {
  const { TMC_STAFF_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
    TMC_ALLOWED_HOSTED_DOMAINS, TMC_STAFF_ALLOWLIST_FILE,
    TMC_DASHBOARD_ROOT, TMC_DASHBOARD_MANIFEST_FILE } = env;
  const origin = URL.parse(TMC_STAFF_ORIGIN ?? '');
  const domains = TMC_ALLOWED_HOSTED_DOMAINS?.split(',').map(value => value.trim());
  if (origin?.protocol !== 'https:' || origin.origin !== TMC_STAFF_ORIGIN
    || !domains?.every(value => /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(value))
    || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !TMC_STAFF_ALLOWLIST_FILE
    || !TMC_DASHBOARD_ROOT || !TMC_DASHBOARD_MANIFEST_FILE) return null;
  return {
    origin: origin.origin,
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    domains: new Set(domains),
    allowlistFile: TMC_STAFF_ALLOWLIST_FILE,
    dashboardRoot: TMC_DASHBOARD_ROOT,
    manifestFile: TMC_DASHBOARD_MANIFEST_FILE,
  };
}

export function createStaffServer({ settings, fetchForTests } = {}) {
  const sessions = new Map();
  const transactions = new Map();
  const google = settings && googleSignIn(settings, fetchForTests);
  const files = settings && privateFiles(settings);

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

    if (pathname === '/signed-out') {
      if (method(req, res, 'GET', 'HEAD')) return message(res, 200, 'You have signed out of the TMC Dashboard.');
      return;
    }

    if (pathname === '/auth/google') {
      if (!method(req, res, 'GET')) return;
      const transaction = await google.begin();
      transactions.delete(cookie(req, loginCookie));
      const id = record(transactions, transaction, loginSeconds);
      if (!id) return message(res, 503, 'Sign-in is temporarily unavailable.');
      setCookie(res, loginCookie, id, loginSeconds);
      return redirect(res, transaction.url.href);
    }

    if (pathname === '/auth/google/callback') {
      if (!method(req, res, 'GET')) return;
      const id = cookie(req, loginCookie);
      const transaction = lookup(transactions, id);
      setCookie(res, loginCookie, '', 0);
      if (!transaction) return message(res, 403, 'Sign-in denied. Start again from the TMC Dashboard.');
      transactions.delete(id);
      let user;
      try {
        user = await google.complete(search, transaction);
      } catch {
        return message(res, 403, 'Sign-in denied. Start again from the TMC Dashboard.');
      }
      if (user?.iss !== googleIssuer || user.email_verified !== true
        || !settings.domains.has(user.hd) || typeof user.sub !== 'string'
        || !await files.permits(user.sub)) {
        return message(res, 403, 'TMC staff access is required.');
      }
      sessions.delete(cookie(req, sessionCookie));
      const session = record(sessions, { subject: user.sub, csrf: token() }, sessionSeconds);
      if (!session) return message(res, 503, 'Sign-in is temporarily unavailable.');
      setCookie(res, sessionCookie, session, sessionSeconds);
      return redirect(res, '/dashboard', 303);
    }

    if (pathname === '/auth/logout') return signOut(req, res, settings.origin, sessions);

    const isDashboard = pathname === '/dashboard';
    if (!isDashboard && !pathname.startsWith(contentPrefix)) return message(res, 404, 'Page not found.');
    if (!method(req, res, 'GET', 'HEAD')) return;

    const id = cookie(req, sessionCookie);
    const session = lookup(sessions, id);
    if (!session) {
      if (isDashboard) return redirect(res, '/auth/google');
      return message(res, 401, 'Sign in to the TMC Dashboard to access this file.');
    }
    if (!await files.permits(session.subject)) {
      sessions.delete(id);
      setCookie(res, sessionCookie, '', 0);
      return message(res, 403, 'TMC staff access is required.');
    }

    if (isDashboard) return dashboard(res, session);

    let name;
    try {
      name = decodeURIComponent(pathname.slice(contentPrefix.length));
    } catch {
      return message(res, 400, 'Invalid file path.');
    }
    const file = await files.get(name);
    if (!file) return message(res, 404, 'File not found.');
    res.setHeader('Content-Security-Policy', contentPolicy);
    res.setHeader('Content-Type', file.type);
    res.setHeader('Content-Length', file.bytes);
    if (name.startsWith(downloadsPrefix)) {
      res.setHeader('Content-Disposition', `attachment; filename="${name.split('/').at(-1)}"`);
    }
    if (req.method === 'HEAD') {
      await file.handle.close();
      return res.end();
    }
    await pipeline(file.handle.createReadStream(), res);
  }

  return createHttpServer((req, res) => {
    route(req, res).catch(() => {
      if (res.headersSent) return res.destroy();
      res.removeHeader('Content-Length');
      res.removeHeader('Content-Disposition');
      message(res, 503, 'The TMC Dashboard is temporarily unavailable.');
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const settings = settingsFrom(process.env);
  if (!settings) console.warn('Staff access is disabled. Check the required environment settings.');
  const host = process.env.TMC_STAFF_BIND_HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 8090);
  createStaffServer({ settings }).listen(port, host, () => console.log('TMC staff dashboard server is listening.'));
}
