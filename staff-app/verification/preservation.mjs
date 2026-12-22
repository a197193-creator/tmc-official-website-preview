// Run only in an approved offline environment with the already converted private packet.
// Report counts and test identifiers only. Never log the source, browser state or page errors.
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { report } from '../cloud/routes.mjs';
import { validatePublication } from '../cloud/tables.mjs';

const ensure=(test,stage)=>{if(!test) throw Error(stage);};
export async function verify({layout,tables}) {
  validatePublication(tables,layout);
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-breakpad']});
  try {
    const resources=new Map();
    for(const name of ['projects','report','recruitment']) {
      resources.set('/dashboard/'+name,['text/html',report(name,layout,tables,'?v=0')]);
      resources.set('/dashboard/'+name+'.js',['text/javascript',await readFile(new URL('../cloud/client/'+name+'.js',import.meta.url))]);
    }
    for(const width of [1366,768,390]) {
      const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block',acceptDownloads:false});
      let errors=0,blocked=0;
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url());
        const entry=url.hostname==='offline.invalid' && resources.get(url.pathname);
        if(!entry) { blocked++; return route.abort(); }
        return route.fulfill({contentType:entry[0]+';charset=utf-8',body:entry[1],headers:{
          'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-src 'self'; base-uri 'none'; connect-src 'none'",
        }});
      });
      const page=await context.newPage();
      page.setDefaultTimeout(6000);
      page.on('pageerror',()=>errors++);
      await page.goto('https://offline.invalid/dashboard/report');
      ensure(!errors,'initialize');
      const index=page.frames().find(f=>f.url().includes('/projects'));
      const recruitment=page.frames().find(f=>f.url().includes('/recruitment'));
      ensure(index && recruitment,'frames');
      ensure(await index.locator('.project').count()===tables.projects.length,'project count');
      const indexStates=await index.evaluate(()=>{
        const by=id=>document.getElementById(id);
        const search=by('query');
        search.value='__no_such_keyword_8343';
        search.dispatchEvent(new Event('input'));
        const empty=!document.querySelector('.project');
        search.value='';
        search.dispatchEvent(new Event('input'));
        const b=document.querySelector('.project-head button');
        b.click();
        const expanded=b.getAttribute('aria-expanded');
        const years=by('year');
        for(const option of years.options) {
          years.value=option.value;
          years.dispatchEvent(new Event('change'));
          if(!document.querySelector('.project')) return false;
        }
        by('fileTab').click();
        by('next').click();
        const ok=by('files').rows.length===101 && !by('prev').disabled;
        by('prev').click();
        by('projectTab').click();
        return empty && expanded==='true' && ok;
      });
      ensure(indexStates,'index filters');
      const check=await page.evaluate(()=>{
        const by=id=>document.getElementById(id);
        const choose=(id,val)=>{by(id).value=val;by(id).dispatchEvent(new Event('change'));};
        const options=id=>[...by(id).options].map(o=>o.value);
        const m=JSON.parse(by('records-json').textContent);
        const result={ifobt:0,retina:0,dexa:0};
        const format=n=>n.toLocaleString('ms-MY');
        const eq=(condition)=>{if(!condition) throw Error('comparison');};
        for(const key of ['sub','rek','ifobt','retina','dexa']) {
          by(key).click();
          eq(getComputedStyle(by('paparan-'+key)).display!=='none');
        }
        for(const project of options('ifobt-project')) {
          choose('ifobt-project',project);
          for(const year of options('ifobt-year')) {
            choose('ifobt-year',year);
            const expected=m.ifobt.filter(r=>r[0]===project && r[1].startsWith(year));
            const sum=expected.reduce((s,r)=>s+Number(r[2])+Number(r[3])+Number(r[4]),0);
            for(const measure of options('ifobt-measure')) {
              choose('ifobt-measure',measure);
              for(const type of options('ifobt-type')) {
                choose('ifobt-type',type);
                eq(by('ifobt-summary').textContent.includes(' · '+format(sum)+' keputusan'));
                eq(document.querySelectorAll('#ifobt-chart svg,#ifobt-follow-chart svg').length===2);
                eq(by('ifobt-rows').rows.length===by('ifobt-follow-rows').rows.length);
                result.ifobt++;
              }
            }
          }
        }
        for(const p of options('retina-project')) {
          choose('retina-project',p);
          for(const y of options('retina-year')) {
            choose('retina-year',y);
            for(const month of options('retina-month')) {
              choose('retina-month',month);
              const prefix=y+(month?'-'+month:'');
              const sum=m.retina.filter(r=>(!p||r[0]===m.groups.retina[Number(p)])&&r[1].startsWith(prefix))
                .reduce((a,r)=>a+Number(r[2]),0);
              eq(by('retina-summary').textContent.startsWith(format(sum)+' '));
              eq(by('retina-periods').rows.length===by('retina-bars').children.length);
              result.retina++;
            }
          }
        }
        for(const p of options('dexa-project')) {
          choose('dexa-project',p);
          const records=m.dexa.filter(r=>p==='all'||p===r[0]);
          eq(by('dexa-bars').querySelectorAll('.retina-bar').length===records.length);
          for(const [id,year,n] of records) {
            const row=[...by('dexa-periods').rows].find(r=>r.cells[0].textContent===year);
            eq([...row.cells].some(c=>c.textContent===(id==='tmc'?'≥':'')+format(Number(n))));
          }
          result.dexa++;
        }
        return result;
      });
      const stats=await recruitment.evaluate(()=>{
        const by=id=>document.getElementById(id);
        const data=JSON.parse(by('records-json').textContent);
        let views=0,checked=0;
        for(const cat of by('category').options) {
          by('category').value=cat.value;
          for(const month of by('month').options) {
            by('month').value=month.value;
            by('month').dispatchEvent(new Event('change'));
            const rows=by('table').tBodies[0].rows;
            const source=data.daily.filter(r=>Number(r[0].slice(5,7))===Number(month.value)+1);
            if(rows.length!==source.length||document.querySelectorAll('svg').length!==94) return false;
            for(const [i,row] of source.entries()) {
              for(let j=2;j<8;j++) {
                const value=row[j];
                const expected=/^\d[\d,]*$/.test(value)?String(Number(value.replaceAll(',',''))):'—';
                if(rows[i].cells[j].textContent!==expected) return false;
                checked++;
              }
            }
            by('daily').querySelector('[data-index]')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
            views++;
          }
        }
        return {views,checked};
      });
      ensure(stats && stats.views===84,'recruitment');
      ensure(!errors&&!blocked,'isolated rendering');
      console.log({width, ...check,...stats,errors,blocked});
      await context.close();
    }
  } finally { await browser.close(); }
}
