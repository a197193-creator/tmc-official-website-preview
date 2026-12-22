import { createStaffHandler, settingsFrom } from '../staff-app/server.mjs';
import { isIP } from 'node:net';

const host='tmc-official-website-preview.vercel.app';
const origin='https://'+host;
const allowed=/^\/(?:dashboard(?:\/[a-z]+(?:\.js|\.css)?)?|auth\/(?:google(?:\/callback)?|logout)|signed-out)$/;

export function deploymentSettings(env) {
  if (env.VERCEL_ENV!=='production' || env.TMC_STAFF_ORIGIN!==origin ||
      env.TMC_ALLOWED_HOSTED_DOMAINS!=='ukm.edu.my' || env.TMC_DATA_MODE!=='synthetic' ||
      !env.TMC_DATABASE_URL || env.TMC_CLOUD_ENABLED!=='true') return null;
  const {GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET,TMC_DATABASE_URL}=env;
  return settingsFrom({GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET,TMC_DATABASE_URL,
    TMC_STAFF_ORIGIN:origin,TMC_DATA_MODE:'synthetic',TMC_CLOUD_ENABLED:'true',
    TMC_GOOGLE_DEMO_VIEWERS:env.TMC_GOOGLE_DEMO_VIEWERS,
    TMC_ALLOWED_HOSTED_DOMAINS:'ukm.edu.my'});
}

export function staffPath(raw) {
  if (!raw?.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return;
  const url=new URL(raw,origin);
  let path=url.pathname;
  if (path==='/api/staff' || path==='/api/staff.mjs') {
    if (url.searchParams.getAll('__page').length!==1) return;
    path='/'+url.searchParams.get('__page');
  }
  if (!allowed.test(path)) return;
  url.searchParams.delete('__page');
  return path+url.search;
}

let handler;
export default async function staff(req,res) {
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('Vercel-CDN-Cache-Control','no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Referrer-Policy','no-referrer');
  const path=staffPath(req.url);
  if (!path || req.headers.host!==host || process.env.VERCEL_ENV!=='production') {
    res.writeHead(404);
    return res.end('Not found.');
  }
  try {
    handler ??= createStaffHandler({settings:deploymentSettings(process.env)});
    req.url=path;
    const address=req.headers['x-vercel-forwarded-for']?.split(',')[0].trim();
    req.staffClientAddress=isIP(address)?address:'unknown';
    return await handler(req,res);
  } catch {
    if (res.headersSent) return res.destroy();
    res.writeHead(503);
    res.end('Staff sign-in is unavailable.');
  }
}
