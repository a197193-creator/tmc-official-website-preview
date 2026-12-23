import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { createStaffServer, settingsFrom } from '../server.mjs';
import { googleIssuer } from '../google.mjs';

const mockOrigin = 'https://staff.example.test';
const mockDomain = 'ukm.edu.my';
const mockSubject = '100000000000001';
const mockClient = 'mock-client';
const mockHtml = '<h1>Mock TMC dashboard</h1>';
const mockData = '{"count":7}';
const mockDownload = 'day,total\n1,7\n';
const fileRoutes = [
  ['/dashboard/content/index.html', mockHtml],
  ['/dashboard/content/data/totals.json', mockData],
  ['/dashboard/content/downloads/totals.csv', mockDownload],
  ['/dashboard/content/ui.css', 'body { margin: 0; }'],
];
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'mock', alg: 'RS256', use: 'sig' };
const codes = new Map();
let directory;
let allowlistFile;
let settings;
let app;
let mockDiscoveryCalls = 0;

function jwt(claims, invalidSignature) {
  const data = [{ alg: 'RS256', kid: 'mock' }, claims]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url'))
    .join('.');
  const signature = sign('RSA-SHA256', Buffer.from(data), privateKey);
  if (invalidSignature) signature[0] ^= 1;
  return data + '.' + signature.toString('base64url');
}

async function googleFetch(input, options) {
  const endpoint = new URL(input);
  assert.equal(endpoint.origin, googleIssuer);
  switch (endpoint.pathname) {
    case '/.well-known/openid-configuration':
      mockDiscoveryCalls++;
      return Response.json({
        issuer: googleIssuer,
        authorization_endpoint: googleIssuer + '/o/oauth2/v2/auth',
        token_endpoint: googleIssuer + '/token',
        jwks_uri: googleIssuer + '/jwks',
        id_token_signing_alg_values_supported: ['RS256'],
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
        subject_types_supported: ['public'],
        token_endpoint_auth_methods_supported: ['client_secret_post'],
      });
    case '/jwks':
      return Response.json({ keys: [jwk] });
    case '/token': {
      assert.equal(options.method, 'POST');
      const body = new URLSearchParams(options.body);
      const code = body.get('code');
      const entry = codes.get(code);
      assert.ok(entry);
      codes.delete(code);
      assert.equal(body.get('client_id'), mockClient);
      assert.equal(body.get('client_secret'), 'mock-secret');
      assert.equal(body.get('redirect_uri'), mockOrigin + '/auth/google/callback');
      assert.equal(body.get('grant_type'), 'authorization_code');
      const challenge = createHash('sha256').update(body.get('code_verifier')).digest('base64url');
      assert.equal(challenge, entry.challenge);
      return Response.json({
        id_token: jwt(entry.claims, entry.invalidSignature),
        access_token: 'mock-access-token',
        token_type: 'Bearer',
      });
    }
    default:
      assert.fail('Unexpected provider request: ' + endpoint.pathname);
  }
}

async function listen(staffSettings, sheetRequestForTests, poolForTests) {
  const server = createStaffServer({ settings: staffSettings, fetchForTests: googleFetch, sheetRequestForTests, poolForTests });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    server,
    request(route, options) {
      return fetch('http://127.0.0.1:' + server.address().port + route, { redirect: 'manual', ...options });
    },
  };
}

function cookies(response) {
  return response.headers.getSetCookie();
}

function cookiePair(response, name) {
  const line = cookies(response).find(value => value.startsWith(name + '='));
  assert.ok(line);
  assert.match(line, /; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
  return line.split(';', 1)[0];
}

async function begin(claimOverrides = {}, { invalidSignature, stateOverride, target = app } = {}) {
  const redirect = await target.request('/auth/google');
  assert.equal(redirect.status, 302);
  const login = cookiePair(redirect, '__Host-tmc_oidc');
  const authorization = new URL(redirect.headers.get('location'));
  const query = authorization.searchParams;
  assert.equal(authorization.origin, googleIssuer);
  assert.equal(query.get('redirect_uri'), mockOrigin + '/auth/google/callback');
  assert.equal(query.get('code_challenge_method'), 'S256');
  assert.equal(query.get('hd'),mockDomain);
  const now = Math.floor(Date.now() / 1000);
  const code = 'mock-' + query.get('state');
  codes.set(code, {
    challenge: query.get('code_challenge'),
    invalidSignature,
    claims: {
      iss: googleIssuer,
      sub: mockSubject,
      aud: mockClient,
      email: 'mock.staff@' + mockDomain,
      email_verified: true,
      hd: mockDomain,
      nonce: query.get('nonce'),
      iat: now,
      exp: now + 300,
      ...claimOverrides,
    },
  });
  const callback = '/auth/google/callback?' + new URLSearchParams({
    code,
    state: stateOverride ?? query.get('state'),
  });
  return { callback, login };
}

async function signIn(overrides, options) {
  const { callback, login } = await begin(overrides, options);
  return (options?.target ?? app).request(callback, { headers: { Cookie: login } });
}

async function directFilesDenied(headers = {}) {
  for (const [route, privateBody] of fileRoutes) {
    const reply = await app.request(route, { headers });
    assert.equal(reply.status, 401);
    assert.match(reply.headers.get('cache-control'), /private, no-store/);
    assert.ok(!(await reply.text()).includes(privateBody));
  }
}

before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'tmc-mock-staff-'));
  const content = path.join(directory, 'content');
  await mkdir(path.join(content, 'data'), { recursive: true });
  await mkdir(path.join(content, 'downloads'));
  const filenames = [];
  for (const [route, body] of fileRoutes) {
    const name = route.slice('/dashboard/content/'.length);
    filenames.push(name);
    await writeFile(path.join(content, name), body);
  }
  await writeFile(path.join(content, 'hidden.json'), 'mock unlisted content');
  const manifestFile = path.join(directory, 'manifest.json');
  allowlistFile = path.join(directory, 'allowlist.json');
  await writeFile(manifestFile, JSON.stringify(filenames));
  await writeFile(allowlistFile, JSON.stringify([mockSubject]));
  settings = settingsFrom({
    TMC_STAFF_ORIGIN: mockOrigin,
    GOOGLE_CLIENT_ID: mockClient,
    GOOGLE_CLIENT_SECRET: 'mock-secret',
    TMC_ALLOWED_HOSTED_DOMAINS: mockDomain,
    TMC_STAFF_ALLOWLIST_FILE: allowlistFile,
    TMC_DASHBOARD_ROOT: content,
    TMC_DASHBOARD_MANIFEST_FILE: manifestFile,
  });
  app = await listen(settings);
});

after(async () => {
  if (app) await new Promise(resolve => app.server.close(resolve));
  if (directory) await rm(directory, { recursive: true, force: true });
});

test('missing settings deny access without contacting Google', async () => {
  assert.equal(settingsFrom({}), null);
  assert.equal(settingsFrom({ TMC_STAFF_ORIGIN: 'http://staff.example.test' }), null);
  const disabled = await listen(null);
  const discoveries = mockDiscoveryCalls;
  try {
    for (const route of ['/dashboard', '/auth/google', ...fileRoutes.map(([url]) => url)]) {
      const reply = await disabled.request(route);
      assert.equal(reply.status, 503);
      assert.equal(reply.headers.get('location'), null);
      assert.match(reply.headers.get('cache-control'), /no-store/);
    }
    assert.equal(mockDiscoveryCalls, discoveries);
  } finally {
    await new Promise(resolve => disabled.server.close(resolve));
  }
});

test('signed-out visitors are directed to Google and cannot fetch private content', async () => {
  const landing = await app.request('/dashboard');
  assert.equal(landing.status, 302);
  assert.equal(landing.headers.get('location'), '/auth/google');
  await begin();
  await directFilesDenied();
  assert.equal((await app.request('/dashboard/content/index.html', { method: 'HEAD' })).status, 401);
});

test('Google sign-in requires an exact verified hosted domain and a separate staff membership', async t => {
  const cases = [
    ['personal Gmail', { hd: undefined, email: 'mock.user@gmail.com' }],
    ['a matching email suffix without a hosted domain', { hd: undefined }],
    ['a different hosted domain', { hd: 'other.' + mockDomain }],
    ['an unverified email', { email_verified: false }],
    ['expired token', { exp:1 }],
    ['unexpected issuer', { iss:'https://other.example.test' }],
    ['a Workspace account outside TMC', { sub: '100000000000002' }],
  ];
  for (const [name, claims] of cases) {
    await t.test(name, async () => {
      const response = await signIn(claims);
      assert.equal(response.status, 403);
      assert.equal(response.headers.get('location'), null);
      assert.ok(!cookies(response).some(value => value.startsWith('__Host-tmc_staff=')));
    });
  }
});

test('rejects invalid OIDC signatures, nonce, audience, state and callback without a browser transaction', async t => {
  const cases = [
    ['signature', {}, { invalidSignature: true }],
    ['nonce', { nonce: 'wrong' }],
    ['audience', { aud: 'wrong' }],
    ['state', {}, { stateOverride: 'wrong' }],
  ];
  for (const [name, claims, options] of cases) {
    await t.test(name, async () => assert.equal((await signIn(claims, options)).status, 403));
  }
  const { callback } = await begin();
  assert.equal((await app.request(callback)).status, 403);
});

test('switching to an uninvited UKM identity revokes the previous staff session', async()=>{
  const cookie=cookiePair(await signIn(),'__Host-tmc_staff');
  const {callback,login}=await begin({sub:'77771',email:'mock.other@'+mockDomain});
  const response=await app.request(callback,{headers:{Cookie:cookie+'; '+login}});
  assert.equal(response.status,403);
  assert.match(await response.text(),/Staff access required/);
  await directFilesDenied({Cookie:cookie});
});

test('authorized mock staff can load the dashboard and allowlisted files, then sign out', async () => {
  const { callback, login } = await begin();
  const response = await app.request(callback, { headers: { Cookie: login } });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/dashboard');
  const authenticated = { Cookie: cookiePair(response, '__Host-tmc_staff') };
  assert.equal((await app.request(callback, { headers: { Cookie: login } })).status, 403);
  const landing = await app.request('/dashboard', { headers: authenticated });
  const shell = await landing.text();
  assert.equal(landing.status, 200);
  assert.match(shell, /src="\/dashboard\/content\/index\.html"/);
  assert.ok(!shell.includes(mockHtml));
  const csrf = shell.match(/name="csrf" type="hidden" value="([^"]+)"/)[1];
  for (const [url, expected] of fileRoutes) {
    const reply = await app.request(url, { headers: authenticated });
    assert.equal(reply.status, 200);
    assert.equal(await reply.text(), expected);
    assert.match(reply.headers.get('cache-control'), /private, no-store/);
    assert.equal(reply.headers.get('referrer-policy'), 'no-referrer');
    assert.match(reply.headers.get('content-security-policy'), /connect-src 'self'/);
    if (url.includes('/downloads/')) {
      assert.equal(reply.headers.get('content-disposition'), 'attachment; filename="totals.csv"');
    }
  }
  const head = await app.request(fileRoutes[0][0], { method: 'HEAD', headers: authenticated });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await app.request('/dashboard/content/hidden.json', { headers: authenticated })).status, 404);
  assert.equal((await app.request('/dashboard/content/data%2F..%2F..%2Fallowlist.json', { headers: authenticated })).status, 404);
  const logout = (origin, value) => app.request('/auth/logout', {
    method: 'POST',
    headers: { ...authenticated, Origin: origin },
    body: new URLSearchParams({ csrf: value }),
  });
  assert.equal((await logout('https://unrelated.example.test', csrf)).status, 403);
  assert.equal((await logout(mockOrigin, 'invalid')).status, 403);
  const signedOut = await logout(mockOrigin, csrf);
  assert.equal(signedOut.status, 303);
  assert.match(cookies(signedOut)[0], /__Host-tmc_staff=; Max-Age=0/);
  assert.equal((await app.request('/dashboard', { headers: authenticated })).status, 302);
  await directFilesDenied(authenticated);
});

test('IT can remove an active staff member without restarting the server', async () => {
  const response = await signIn();
  const headers = { Cookie: cookiePair(response, '__Host-tmc_staff') };
  await writeFile(allowlistFile, '[]');
  try {
    assert.equal((await app.request('/dashboard/content/index.html', { headers })).status, 403);
    await directFilesDenied(headers);
    assert.equal((await signIn()).status, 403);
  } finally {
    await writeFile(allowlistFile, JSON.stringify([mockSubject]));
  }
});

test('original documents stay exact through draft, preview, publish and restore', async t => {
  const viewerSubject = '100000000000002';
  const root = path.join(directory, 'originals');
  const paths = ['Mock Dashboard.html', 'Mock Earlier.html', 'theme.css'];
  const document = Buffer.from('<!doctype html>\r\n<h2>Taip asal</h2><details><summary>Nota</summary>Jangan ubah</details>\r\n'
    + '<link rel="stylesheet" href="theme.css"><script type="application/json" id="annual">{"pilot":{"2025":7}}</script>\r\n');
  const second = Buffer.from('<h1>Versi terdahulu</h1>\r\n');
  const editorFile = path.join(directory, 'original-editors.json');
  const originalsFile = path.join(directory, 'original-list.json');
  const manifestFile = path.join(directory, 'original-manifest.json');
  const schemaFile = path.join(directory, 'original-schema.json');
  const storeFile = path.join(directory, 'original-store.json');
  await mkdir(root);
  await Promise.all([
    writeFile(path.join(root, paths[0]), document),
    writeFile(path.join(root, paths[1]), second),
    writeFile(path.join(root, paths[2]), 'h2 { color: #176278 }'),
    writeFile(allowlistFile, JSON.stringify([mockSubject, viewerSubject])),
    writeFile(editorFile, JSON.stringify([mockSubject])),
    writeFile(originalsFile, JSON.stringify(paths.slice(0, 2))),
    writeFile(manifestFile, JSON.stringify(paths)),
    writeFile(schemaFile, JSON.stringify([{
      id: 'annual', title: 'Taip asal',
      columns: [{ id: 'project', label: 'Project', type: 'text' },
        { id: 'year', label: 'Year', type: 'text' }, { id: 'count', label: 'Count', type: 'number' }],
      original: { file: paths[0], script: 'annual', heading: 'h2',
        sha256: createHash('sha256').update(document).digest('hex') },
    }])),
  ]);
  const target = await listen({ ...settings, managed: true, dashboardRoot: root,
    manifestFile, originalsFile, schemaFile, storeFile, editorFile });
  t.after(async () => {
    await new Promise(resolve => target.server.close(resolve));
    await writeFile(allowlistFile, JSON.stringify([mockSubject]));
  });
  const editor = { Cookie: cookiePair(await signIn({}, { target }), '__Host-tmc_staff') };
  const viewer = { Cookie: cookiePair(await signIn({ sub: viewerSubject }, { target }), '__Host-tmc_staff') };
  const file = '/dashboard/content/Mock%20Dashboard.html';
  const older = '/dashboard/content/Mock%20Earlier.html';
  const preview = '/dashboard/preview-source/Mock%20Dashboard.html';
  const body = async (url, headers) => Buffer.from(await (await target.request(url, { headers })).arrayBuffer());
  const post = async (pathname, fields) => {
    const html = (await body('/dashboard/edit', editor)).toString();
    const csrf = html.match(/name="csrf" type="hidden" value="([^"]+)"/)[1];
    const revision = html.match(/name="revision" value="(\d+)"/)[1];
    const form = new URLSearchParams({ csrf, revision });
    for (const [key, value] of fields) form.append(key, value);
    return target.request(pathname, { method: 'POST', headers: { ...editor, Origin: mockOrigin }, body: form });
  };
  assert.equal((await target.request(file)).status, 401);
  assert.equal((await target.request('/dashboard/content/theme.css')).status, 401);
  assert.equal((await target.request(preview, { headers: viewer })).status, 403);
  const landing = (await body('/dashboard', viewer)).toString();
  assert.match(landing, /Mock%20Dashboard\.html/);
  assert.match(landing, /Mock%20Earlier\.html/);
  assert.doesNotMatch(landing, /Edit Dashboard/);
  assert.deepEqual(await body(file, viewer), document);
  assert.deepEqual(await body(older, viewer), second);
  const saved = await post('/dashboard/save-draft', [['section', 'annual'], ['title', 'Contoh & <selamat>'],
    ['cell', 'pilot'], ['cell', '2025'], ['cell', '10'], ['cell', 'pilot'], ['cell', '2026'], ['cell', '12']]);
  assert.equal(saved.status, 303);
  assert.deepEqual(await body(file, viewer), document);
  const projected = Buffer.from(document.toString().replace('Taip asal', 'Contoh &amp; &lt;selamat&gt;')
    .replace('{"pilot":{"2025":7}}', '{"pilot":{"2025":10,"2026":12}}'));
  assert.deepEqual(await body(preview, editor), projected);
  assert.equal((await post('/dashboard/publish', [])).status, 303);
  assert.deepEqual(await body(file, viewer), projected);
  assert.deepEqual(await body(older, viewer), second);
  assert.deepEqual(await readFile(path.join(root, paths[0])), document);
  assert.equal((await post('/dashboard/restore', [['version', '0']])).status, 303);
  assert.deepEqual(await body(preview, editor), document);
  assert.equal((await post('/dashboard/publish', [])).status, 303);
  assert.deepEqual(await body(file, viewer), document);
});

test('managed dashboard demo uses Editor and Viewer roles and keeps Sheet figures authoritative', async t => {
  const viewerSubject = '100000000000002';
  const editorFile = path.join(directory, 'editors.json');
  const schemaFile = path.join(directory, 'demo-schema.json');
  const storeFile = path.join(directory, 'store.json');
  await writeFile(editorFile, JSON.stringify([mockSubject]));
  await writeFile(allowlistFile, JSON.stringify([mockSubject, viewerSubject]));
  await writeFile(schemaFile, await readFile(new URL('./fixtures/demo-schema.json', import.meta.url)));
  let sheetValues = [['Dummy week one', 12345]];
  let sheetAvailable = true;
  let sheetCalls = 0;
  const managedSettings = { ...settings, managed: true, schemaFile, storeFile, editorFile };
  const managed = await listen(managedSettings, ({ url, method }) => {
    sheetCalls++;
    const request = new URL(url);
    assert.equal(method, 'GET');
    assert.equal(request.origin, 'https://sheets.googleapis.com');
    assert.match(decodeURIComponent(request.pathname), /SYNTHETIC_DASHBOARD_EXAMPLE\/values\/Dummy!A2:B7$/);
    assert.equal(request.searchParams.get('valueRenderOption'), 'UNFORMATTED_VALUE');
    if (!sheetAvailable) throw new Error('Synthetic upstream failure');
    return { data: { values: sheetValues } };
  });
  t.after(async () => {
    await new Promise(resolve => managed.server.close(resolve));
    await writeFile(allowlistFile, JSON.stringify([mockSubject]));
  });

  const editorLogin = await signIn({ email: 'mock.editor@' + mockDomain }, { target: managed });
  const viewerLogin = await signIn({ sub: viewerSubject }, { target: managed });
  const editor = { Cookie: cookiePair(editorLogin, '__Host-tmc_staff') };
  const viewer = { Cookie: cookiePair(viewerLogin, '__Host-tmc_staff') };
  const editorPage = section => managed.request('/dashboard/edit' + (section ? '?section=' + section : ''), { headers: editor });
  async function formValues() {
    const html = await (await editorPage()).text();
    return {
      csrf: html.match(/name="csrf" type="hidden" value="([^"]+)"/)[1],
      revision: html.match(/name="revision" value="([0-9]+)"/)[1],
    };
  }
  function submit(route, credentials, fields, origin = mockOrigin) {
    return managed.request(route, {
      method: 'POST',
      headers: { ...credentials, Origin: origin },
      body: new URLSearchParams(fields),
    });
  }
  async function save(section, title, cells) {
    const values = await formValues();
    const fields = new URLSearchParams({ ...values, section, title });
    for (const cell of cells ?? []) fields.append('cell', String(cell));
    return submit('/dashboard/save-draft', editor, fields);
  }
  const view = (route = '/dashboard') => managed.request(route, { headers: viewer });

  await t.test('only Editors can open the editor, preview, script and writes', async () => {
    const landing = await view();
    assert.equal(landing.status, 200);
    const html = await landing.text();
    assert.match(html, /No dashboard has been published/);
    assert.doesNotMatch(html, /Edit Dashboard|Change history/);
    assert.match(landing.headers.get('cache-control'), /private, no-store/);
    for (const route of ['/dashboard/edit', '/dashboard/preview', '/dashboard/edit.js']) {
      assert.equal((await view(route)).status, 403);
      assert.equal((await managed.request(route)).status, 401);
    }
    const fields = await formValues();
    for (const route of ['/dashboard/save-draft', '/dashboard/publish', '/dashboard/restore']) {
      assert.equal((await submit(route, viewer, fields)).status, 403);
      assert.equal((await submit(route, {}, fields)).status, 401);
      assert.equal((await submit(route, editor, fields, 'https://unrelated.example.test')).status, 403);
      assert.equal((await submit(route, editor, { ...fields, csrf: 'invalid' })).status, 403);
    }
    assert.equal((await view('/dashboard/content/index.html')).status, 404);
    assert.match(await (await managed.request('/dashboard/edit.js', { headers: editor })).text(), /Add|data-add/);
    assert.equal(sheetCalls, 0);
  });

  await t.test('save a draft, preview charts and validate publishing', async () => {
    assert.equal((await save('subprojects', 'Dummy Projects', ['Example study', '', 20])).status, 303);
    const preview = await managed.request('/dashboard/preview', { headers: editor });
    assert.equal(preview.status, 200);
    assert.match(await preview.text(), /Dummy Projects/);
    assert.doesNotMatch(await (await view()).text(), /Dummy Projects/);
    const incomplete = await submit('/dashboard/publish', editor, await formValues());
    assert.equal(incomplete.status, 422);
    assert.match(await incomplete.text(), /Current participants is required/);
    assert.equal((await save('subprojects', 'Dummy Projects', ['Example study', 10, 20])).status, 303);
    assert.equal((await save('ifobt', 'iFOBT', ['Example January', 4])).status, 303);
    assert.equal((await save('retina', 'Retina', ['Example January', 3])).status, 303);
    assert.equal((await save('dexa', 'DEXA', ['Example January', 2])).status, 303);
    const sheet = await (await editorPage('recruitment')).text();
    assert.match(sheet, /Open source Google Sheet/);
    assert.doesNotMatch(sheet, /data-editor-rows/);
    const forgedSourceSave = await save('recruitment', 'Test source', ['Example period', 99999]);
    assert.equal(forgedSourceSave.status, 422);
    assert.match(await forgedSourceSave.text(), /Update these figures in the approved Google Sheet/);
    assert.equal((await save('recruitment', 'Dummy Recruitment')).status, 303);
    sheetAvailable = false;
    const unavailable = await submit('/dashboard/publish', editor, await formValues());
    assert.equal(unavailable.status, 422);
    assert.match(await unavailable.text(), /approved Google Sheet could not be read/);
    sheetAvailable = true;
    const published = await submit('/dashboard/publish', editor, await formValues());
    assert.equal(published.status, 303);
    const publicToStaff = await (await view()).text();
    assert.match(publicToStaff, /Published version 1/);
    assert.match(publicToStaff, /Dummy Projects/);
    assert.match(publicToStaff, /width:50%/);
    assert.doesNotMatch(publicToStaff, /Edit Dashboard|Change history/);
  });

  await t.test('published charts read current Sheet figures without storing copies', async () => {
    assert.match(await (await view('/dashboard?section=recruitment')).text(), /12,345/);
    sheetValues = [['Dummy week one', 23456]];
    assert.match(await (await view('/dashboard?section=recruitment')).text(), /23,456/);
    const persisted = await readFile(storeFile, 'utf8');
    assert.doesNotMatch(persisted, /12345|23456|Dummy week one|SYNTHETIC_DASHBOARD_EXAMPLE/);
    assert.deepEqual(JSON.parse(persisted).published.recruitment, { title: 'Dummy Recruitment' });
  });

  await t.test('history records changes and earlier versions can be restored without replacing the live view', async () => {
    const stale = await formValues();
    assert.equal((await save('subprojects', 'Revised Dummy Projects', ['Example study', 16, 20, 'Example study two', 5, 12])).status, 303);
    const staleSave = await submit('/dashboard/save-draft', editor, { ...stale, section: 'subprojects', title: 'Old view' });
    assert.equal(staleSave.status, 409);
    assert.doesNotMatch(await (await view()).text(), /Revised Dummy Projects|Example study two/);
    assert.equal((await submit('/dashboard/publish', editor, await formValues())).status, 303);
    assert.match(await (await view()).text(), /Published version 2/);
    const history = await (await editorPage()).text();
    assert.ok(history.includes('mock.editor@'+mockDomain));
    assert.match(history, /Row 1 \(Current participants\)/);
    assert.match(history, /Published version 2 to staff/);
    const restored = await submit('/dashboard/restore', editor, { ...await formValues(), version: '1' });
    assert.equal(restored.status, 303);
    const restoredDraft = await (await managed.request('/dashboard/preview', { headers: editor })).text();
    assert.match(restoredDraft, /Dummy Projects/);
    assert.doesNotMatch(restoredDraft, /Revised Dummy Projects/);
    assert.match(await (await view()).text(), /Revised Dummy Projects/);
    assert.equal((await submit('/dashboard/publish', editor, await formValues())).status, 303);
    const finalDashboard = await (await view()).text();
    assert.match(finalDashboard, /Published version 3/);
    assert.doesNotMatch(finalDashboard, /Revised Dummy Projects/);
  });

  await t.test('removing Editor permissions takes effect without ending signed-in Viewer access', async () => {
    const fields = await formValues();
    await writeFile(editorFile, '[]');
    assert.equal((await submit('/dashboard/save-draft', editor, fields)).status, 403);
    assert.equal((await managed.request('/dashboard/preview', { headers: editor })).status, 403);
    const dashboard = await managed.request('/dashboard', { headers: editor });
    assert.equal(dashboard.status, 200);
    assert.doesNotMatch(await dashboard.text(), /Edit Dashboard/);
  });
});

test('PostgreSQL staff workflow and HTTP authorization', async t=>{
  const { exercise } = await import('../verification/workflow.mjs');
  await exercise(t, {
    subject:mockSubject, origin:mockOrigin, directory, domain:mockDomain, clientId:mockClient,
    start:(pool,obsoleteFlag=false)=>listen(settingsFrom({
      TMC_GOOGLE_DEMO_VIEWERS:obsoleteFlag?'true':'false',
      TMC_STAFF_ORIGIN:mockOrigin, GOOGLE_CLIENT_ID:mockClient, GOOGLE_CLIENT_SECRET:'mock-secret',
      TMC_ALLOWED_HOSTED_DOMAINS:mockDomain, TMC_DATABASE_URL:'postgres://example.test/test', TMC_CLOUD_ENABLED:'true', TMC_DATA_MODE:'synthetic',
    }),undefined,pool),
    async login(target,sub,email='mock.staff@'+mockDomain,finish=target,claims={}) {
      const {callback,login}=await begin({sub,email,...claims},{target});
      const response=await finish.request(callback,{headers:{Cookie:login}});
      if(finish!==target) assert.equal((await target.request(callback,{headers:{Cookie:login}})).status,403);
      if(response.status!==303) {
        assert.equal(response.status,403);
        assert.equal(response.headers.get('location'),null);
        assert.match(response.headers.get('cache-control'),/no-store/);
        assert.ok(!cookies(response).some(value=>value.startsWith('__Host-tmc_staff=')));
        const body=await response.text();
        assert.doesNotMatch(body,/Demo viewer|records-json|<iframe|mock\.staff@/);
        return response.status;
      }
      return cookiePair(response,'__Host-tmc_staff');
    },
  });
});
