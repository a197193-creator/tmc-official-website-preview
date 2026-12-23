import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function exerciseEditor(target,origin,editor,viewer) {
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const errors=[];
    async function open(cookie,width) {
      const context=await browser.newContext({viewport:{width,height:850}});
      const page=await context.newPage();
      page.setDefaultTimeout(5000);
      page.on('pageerror',e=>errors.push(e.name));
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin!==origin) return route.abort();
        const headers={cookie};
        for(const k of ['origin','content-type','x-tmc-csrf']) if(req.headers()[k]) headers[k]=req.headers()[k];
        const result=await target.request(url.pathname+url.search,{method:req.method(),headers,body:req.postDataBuffer()??undefined});
        await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
      });
      return page;
    }
    const user=await open(viewer,390);
    const page=await open(editor,1366);
    await user.goto(origin+'/dashboard');
    await page.goto(origin+'/dashboard');
    const report=user.frameLocator('iframe');
    const projects=report.frameLocator('#paparan-sub');
    await projects.locator('#query').fill('nonexistent');
    await projects.getByText('Tiada padanan').waitFor();
    await projects.locator('#query').fill('child');
    await projects.locator('#year').selectOption('2030');
    assert.equal(await projects.locator('article').count(),2);
    await projects.locator('#query').fill('');
    for(const [label,chart] of [['Recruitment','#paparan-rek'],['iFOBT','#ifobt-chart svg'],['DEXA','#dexa-bars'],['Retina','#retina-bars']]) {
      await report.getByText(label,{exact:true}).first().click();
      await report.locator(chart).waitFor();
      if(label==='Recruitment') await report.frameLocator(chart).locator('#monthly svg').waitFor();
    }
    await report.getByText('Research index',{exact:true}).first().click();
    assert.equal(await user.getByText('Edit Dashboard').count(),0);
    await page.getByText('Edit Dashboard').click();
    await page.getByText('Add record').click();
    const box=page.locator('.fields input');
    await box.nth(0).fill('3');
    await box.nth(1).fill('1');
    await box.nth(2).fill('Fictional follow-up');
    await page.getByText('Save draft',{exact:true}).click();
    await page.getByText('Draft saved.',{exact:false}).waitFor();
    await page.getByText('Upload CSV').click();
    await page.locator('input[type=file]').setInputFiles({name:'sample.csv',mimeType:'text/csv',
      buffer:Buffer.from('ID,Parent ID,Project/ Sub Project Name,Description,Years\n4,3,Example child,Demo,2030')});
    await page.getByText('Preview upload').click();
    page.on('dialog',dialog=>dialog.accept());
    await page.getByText('Confirm and save draft').click();
    await page.getByText('Example child',{exact:true}).waitFor();
    const displayed=p=>p.frameLocator('iframe').frameLocator('#paparan-sub').locator('article');
    assert.equal(await displayed(user).count(),2);
    await page.getByText('Publish to staff').click();
    await page.waitForURL(origin+'/dashboard');
    await user.reload();
    assert.equal(await displayed(user).count(),4);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}

async function portal(live) {
  const browser=await chromium.launch({channel:'chrome'});
  const origin='https://tmc-official-website-preview.vercel.app';
  const disabled=process.argv.includes('--disabled');
  try {
    if(live && !disabled) {
      const context=await browser.newContext();
      const request=context.request;
      const call=async (path,method='GET')=>{
        const response=await request.fetch(origin+path,{method,maxRedirects:0});
        assert.match(response.headers()['cache-control'],/no-store/);
        return response;
      };
      const dashboard=await call('/dashboard');
      assert.equal(dashboard.status(),302);
      assert.equal(dashboard.headers().location,'/auth/google');
      const login=await call('/auth/google');
      assert.equal(login.status(),302);
      const google=new URL(login.headers().location);
      const p=google.searchParams;
      assert.equal(google.origin,'https://accounts.google.com');
      assert.equal(p.get('redirect_uri'),origin+'/auth/google/callback');
      assert.equal(p.get('scope'),'openid email');
      assert.equal(p.get('hd'),'ukm.edu.my');
      assert.equal(p.get('code_challenge_method'),'S256');
      assert.ok(p.get('state') && p.get('nonce') && p.get('code_challenge'));
      const cookie=(await context.cookies(origin)).find(x=>x.name==='__Host-tmc_oidc');
      assert.ok(cookie?.secure && cookie.httpOnly && cookie.sameSite==='Lax');
      const refusal=await call('/auth/google/callback?error=access_denied&state='+encodeURIComponent(p.get('state')));
      assert.equal(refusal.status(),403);
      assert.ok(!(await context.cookies(origin)).some(x=>x.name==='__Host-tmc_staff'));
      for(const resource of ['edit','editor.js','report','projects','recruitment','report.js','staff.css','export','manage']) {
        assert.equal((await call('/dashboard/'+resource,resource==='manage'?'POST':'GET')).status(),401);
      }
      assert.equal((await call('/auth/logout','POST')).status(),403);
      assert.equal((await call('/api/staff?__page=dashboard/manage','POST')).status(),401);
      assert.equal((await request.get(origin+'/api/resources.php')).status(),200);
      await context.close();
      console.log('Staff redirect, declined login, direct requests and private cache checks passed.');
    }
    for(const width of [1366,768,390,320]) {
      const page=await browser.newPage({viewport:{width,height:850}});
      page.setDefaultTimeout(10000);
      const errors=[];
      page.on('pageerror',err=>errors.push(err.name));
      await page.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin) return route.abort();
        // Exercise keyboard navigation up to the actual redirect. Keep the
        // test browser on our own site. The full server chain is checked above.
        if(live && !disabled && url.pathname==='/api/staff-dashboard.php') {
          const actual=await route.fetch({maxRedirects:0});
          const headers=actual.headers();
          if(headers.location==='/dashboard') delete headers.location;
          else errors.push('Wrong dashboard destination');
          return route.fulfill({response:actual,headers});
        }
        if(live) return route.continue();
        const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
        if(!/^(?:[\w-]+\.(html|css|js|svg)|assets\/[\w.-]+)$/.test(name)) return route.abort();
        return route.fulfill({path:new URL('../../'+name,import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')});
      });
      for(const path of ['/','/introduction.html','/about.html','/participants.html','/research.html','/news.html','/resources.html','/contact.html']) {
        const response=await page.goto(origin+path,{waitUntil:'domcontentloaded'});
        assert.equal(response.status(),200);
        assert.equal(await page.locator('a[href="api/staff-dashboard.php"]').count(),1);
        assert.equal(await page.locator('header .tmc-staff-entry').count(),0);
        if(width<=760) {
          const menu=page.locator('.tmc-menu');
          await menu.click();
          await page.locator('#tmc-main-nav a[href="contact.html"]').waitFor();
          await menu.click();
        }
        const entry=page.locator('footer .tmc-footer-bottom a.tmc-staff-entry');
        await entry.scrollIntoViewIfNeeded();
        assert.match(await entry.innerText(),/Staff Only\s+–\s+TMC Dashboard/i);
        const bounds=await entry.boundingBox();
        assert.ok(bounds.x>=0 && bounds.x+bounds.width<=width+1 && bounds.height>=44);
        await entry.focus();
        assert.equal(await entry.evaluate(el=>el===document.activeElement),true);
        if(path==='/' && live) {
          const status=page.waitForResponse(r=>r.url()===origin+'/api/staff-dashboard.php');
          await entry.focus();
          await page.keyboard.press('Enter');
          const result=await status;
          assert.equal(result.status(),disabled?503:302);
          assert.match(result.headers()['cache-control'],/no-store/);
          const demoRequests=[];
          const checkIsolation=request=>{
            const url=new URL(request.url());
            if(url.origin===origin && /^\/(dashboard|auth|api)(\/|$)/.test(url.pathname)) demoRequests.push(url.pathname);
          };
          page.on('request',checkIsolation);
          if(disabled) await page.getByText('View the public demo with fictional data').click();
          else {
            await page.waitForURL(origin+'/api/staff-dashboard.php');
            await page.goto(origin+'/dashboard-demo/');
          }
          await page.locator('#dashboard-content > *').first().waitFor();
          for(const tab of ['recruitment','ifobt','retina','dexa','research']) {
            await page.locator('[data-tab="'+tab+'"]').click();
            await page.locator('[aria-current="page"][data-tab="'+tab+'"]').waitFor();
          }
          await page.goto(origin+'/dashboard-demo/editor.html');
          page.off('request',checkIsolation);
          assert.deepEqual(demoRequests,[]);
        }
      }
      assert.deepEqual(errors,[]);
      console.log('Portal PASS',width,live?'live':'local');
      await page.close();
    }
  } finally { await browser.close(); }
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await portal(process.argv.includes('--live'));
