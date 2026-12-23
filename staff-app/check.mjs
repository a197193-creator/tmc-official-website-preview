// Static deployment. Validate the files Vercel will use, without copying private material.
import { readdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { parse } from 'parse5';
const root=new URL('../',import.meta.url);
const read=file=>readFile(new URL(file,root),'utf8');
const files=await readdir(root);
const config=JSON.parse(await read('vercel.json'));
for(const route of ['resources','staff-dashboard']) {
  assert(config.rewrites.some(r=>r.source==='/api/'+route+'.php' && r.destination.startsWith('/api/portal?')));
}
assert.equal(config.outputDirectory,'portal-static');
assert.equal(config.buildCommand,'node build-public.mjs');
const ignored=(await read('.vercelignore')).split(/\r?\n/);
for(const entry of ['private','dashboard-files','migrations','verification','test']) {
  assert(ignored.includes('/staff-app/'+entry+'/'));
}
assert(ignored.includes('/staff-app/cloud/demo.mjs'));
const build=spawnSync(process.execPath,['build-public.mjs'],{cwd:root});
assert.equal(build.status,0,build.stderr?.toString());
const pages=files.filter(f=>f.endsWith('.html'));
assert.equal(pages.length,8);
for(const path of pages) {
  const markup=await read(path);
  const document=parse(markup);
  const staffLinks=[];
  function visit(node,insideFooter=false) {
    const footer=insideFooter || node.tagName==='footer';
    if(node.tagName==='a' && node.attrs.some(a=>a.name==='href' && a.value==='api/staff-dashboard.php')) staffLinks.push(footer);
    for (const child of node.childNodes??[]) visit(child,footer);
  }
  visit(document);
  assert.deepEqual(staffLinks,[true],path+' must have exactly one footer-only staff link');
  assert.match(markup,/Staff Only<\/span> – TMC Dashboard/);
}
for(const name of ['.','cloud','cloud/client','..','../dashboard-demo','../api']) {
  for(const file of await readdir(name)) {
    if(!/\.m?js$/.test(file)) continue;
    const result=spawnSync(process.execPath,['--check',name+'/'+file]);
    assert.equal(result.status,0,result.stderr?.toString());
  }
}
console.log('Checked eight portal pages, static assets, staff scripts and Vercel exclusions.');
