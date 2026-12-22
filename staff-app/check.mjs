// Static deployment. Validate the files Vercel will use, without copying private material.
import { readdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { parse } from 'parse5';
const root=new URL('../',import.meta.url);
const read=file=>readFile(new URL(file,root),'utf8');
const files=await readdir(root);
assert.equal(JSON.parse(await read('vercel.json')).functions['api/*.php'].runtime.startsWith('vercel-php@'), true);
assert.match(await read('.vercelignore'),/^\/staff-app\/\r?$/m);
const pages=files.filter(f=>f.endsWith('.html'));
assert.equal(pages.length,8);
for(const path of pages) {
  const markup=await read(path);
  parse(markup);
  assert.equal(markup.match(/href="api\/staff-dashboard.php"/g)?.length,1);
  assert.match(markup,/Staff Only<\/small> TMC Dashboard/);
}
for(const name of ['.','cloud','cloud/client','..','../dashboard-demo']) {
  for(const file of await readdir(name)) {
    if(!/\.m?js$/.test(file)) continue;
    const result=spawnSync(process.execPath,['--check',name+'/'+file]);
    assert.equal(result.status,0,result.stderr?.toString());
  }
}
console.log('Checked eight portal pages, static assets, staff scripts and Vercel exclusions.');
