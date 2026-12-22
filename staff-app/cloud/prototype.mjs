// Separate, synthetic, viewer-only experiment. No staff service or database integration.
import { createServer } from 'node:http';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive=promisify(scrypt);
const key=()=>randomBytes(32).toString('base64url');
const cookie='__Host-tmc_prototype';
export async function passwordRecord(value,salt=key()) {
  const hash=await derive(value,salt,64,{N:131072,r:8,p:1,maxmem:192*1024*1024});
  return salt+'.'+hash.toString('base64url');
}

export function prototypeServer(config=()=>process.env) {
  const sessions=new Map();
  let version,attempts=0,until=0,busy=false;
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Security-Policy',"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    res.setHeader('Content-Type','text/html; charset=utf-8');
    const send=(code,text='Access denied')=>{res.writeHead(code);res.end(text);};
    const {TMC_PROTOTYPE_ENABLED:enabled,TMC_PROTOTYPE_HASH:record,TMC_PROTOTYPE_ORIGIN:origin}=config();
    if(version!==record || enabled!=='synthetic-only') { sessions.clear(); version=record; }
    if(enabled!=='synthetic-only' || !/^[\w-]{43}\.[\w-]{86}$/.test(record) ||
      URL.parse(origin)?.origin!==origin || !origin?.startsWith('https://')) return send(503);
    const id=req.headers.cookie?.match(/(?:^|; )__Host-tmc_prototype=([\w-]{43})(?:;|$)/)?.[1];
    const now=Date.now();
    for(const [k,v] of sessions) if(v<=now) sessions.delete(k);
    const set=(v,age)=>res.setHeader('Set-Cookie',cookie+'='+v+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age);
    if(req.method==='GET' && req.url==='/') {
      return send(200,'<h1>Synthetic demonstration only</h1>'+(sessions.has(id)?
        '<p>Viewer · Example study · 12 fictional records</p><form method="post" action="/logout"><button>Sign out</button></form>':
        '<form method="post" action="/login"><label>Access code <input name="code" type="password"></label><button>View demo</button></form>'));
    }
    if(req.method!=='POST'||req.headers.origin!==origin) return send(403);
    if(req.url==='/logout') {sessions.delete(id);set('',0);return send(200,'Signed out');}
    if(req.url!=='/login'||req.headers['content-type']!=='application/x-www-form-urlencoded') return send(403);
    if(now>=until) {attempts=0;until=now+60000;}
    if(busy||++attempts>5) return send(429);
    busy=true;
    try {
      let data='';
      for await(const part of req.iterator({destroyOnReturn:false})) {
        data+=part;
        if(data.length>1024) {req.resume();return send(413);}
      }
      const submitted=new URLSearchParams(data).get('code');
      if(!submitted) return send(403);
      const result=await passwordRecord(submitted,record.split('.')[0]);
      if(!timingSafeEqual(Buffer.from(result),Buffer.from(record))||config().TMC_PROTOTYPE_HASH!==record) return send(403);
      const session=key();
      sessions.delete(id);
      sessions.set(session,Date.now()+900000);
      set(session,900);
      res.writeHead(303,{Location:'/'});
      res.end();
    } catch { send(503); }
    finally { busy=false; }
  });
}
