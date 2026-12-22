'use strict';
const state = JSON.parse(document.getElementById('records-json').textContent);
const root = document.getElementById('editor');
const feedback = document.getElementById('feedback');
const section = Object.hasOwn(state.tables,location.hash.slice(1)) ? location.hash.slice(1) : 'projects';
const [label, fields] = state.definitions[section];
const rows = state.tables[section];
function el(tag, text, parent=root) {
  const node=document.createElement(tag);
  if (text!==null) node.textContent=text;
  parent.append(node);
  return node;
}
function button(parent, title, action) {
  const b=el('button', title, parent);
  b.type='button';
  b.onclick=async ()=>{
    b.disabled=true;
    try { await action(); } catch (error) { notice(error.message,true); }
    finally { b.disabled=false; }
  };
  return b;
}
function link(parent,title,target) {
  const a=el('a',title,parent);
  a.href=target;
  return a;
}
function notice(text,error=false) {
  feedback.textContent=text;
  feedback.setAttribute('role',error?'alert':'status');
  if(error) feedback.scrollIntoView({block:'nearest'});
}
async function post(payload) {
  notice('Checking records…');
  const res=await fetch('/dashboard/manage',{method:'POST',headers:{'Content-Type':'application/json','X-TMC-CSRF':state.csrf},
    body:JSON.stringify({...payload,revision:state.revision})});
  if (!res.ok) throw Error(res.status>=500?'Service unavailable. Reload to check the latest revision.':await res.text());
  notice('');
  return res.json();
}
async function commit(payload) {
  await post(payload);
  if(payload.action==='publish') location.assign('/dashboard');
  else location.replace('/dashboard/edit?saved='+(state.revision+1)+'#'+section);
}
function table(parent, values, offset) {
  const wrap=el('div',null,parent);
  wrap.className='scroll';
  const grid=el('table',null,wrap);
  const header=el('tr',null,grid);
  if(offset!==undefined) el('th','Action',header);
  fields.forEach(f=>el('th',f,header));
  values.forEach((row,i)=>{
    const tr=el('tr',null,grid);
    if(offset!==undefined) button(el('td',null,tr),'Edit',()=>edit(i+offset));
    row.forEach(value=>el('td',value===''?'—':value,tr));
  });
}

root.replaceChildren();
const nav=el('nav',null);
for (const [key,[title]] of Object.entries(state.definitions)) {
  const a=link(nav,title,'/dashboard/edit#'+key);
  if(key===section) a.setAttribute('aria-current','page');
}
window.addEventListener('hashchange',()=>location.reload());
const panel=el('section',null);
el('h2',label,panel);
el('p',rows.length+' records · Revision '+state.revision+' · Changes stay in draft until published.',panel);
const tools=el('div',null,panel);
tools.className='tools';
const workspace=el('div',null,panel);
button(tools,'Add record',()=>edit(rows.length));
button(tools,'Upload CSV',upload);
const template=link(tools,'Download template',URL.createObjectURL(new Blob([fields.join(',')+'\r\n'],{type:'text/csv'})));
template.download=section+'.csv';
link(tools,'Preview draft','/dashboard?preview=1').target='_blank';
if(state.admin) link(tools,'Export backup','/dashboard/export');
button(tools,'Publish to staff',async ()=>{
  if(confirm('Publish the entire saved draft to all TMC viewers?')) await commit({action:'publish',confirmed:'publish'});
});
el('p','Use YYYY-MM-DD for dates, YYYY-MM for months and whole counts without units. Blank daily fields mean missing. Enter 0 for a recorded zero. Project years are comma-separated. Use the source weekday in Malay.',panel);
const list=el('div',null,panel);
let page=0;
function display() {
  list.replaceChildren();
  const pager=el('div',null,list);
  pager.className='tools';
  button(pager,'Previous',()=>{page--;display();}).disabled=!page;
  el('span','Page '+(page+1)+' of '+Math.ceil(rows.length/20),pager);
  button(pager,'Next',()=>{page++;display();}).disabled=(page+1)*20>=rows.length;
  table(list,rows.slice(page*20,page*20+20),page*20);
}
display();

function edit(index) {
  workspace.replaceChildren();
  el('h3',index===rows.length?'Add record':'Update row '+(index+1),workspace);
  const form=el('div',null,workspace);
  form.className='fields';
  const controls=fields.map((title,i)=>{
    const field=el('label',title,form);
    const choices=i===0 && state.groups[section];
    const input=el(choices?'select':title==='Description'?'textarea':'input',null,field);
    if(choices) choices.forEach(s=>input.add(new Option(s,s)));
    if(rows[index]) input.value=rows[index][i];
    return input;
  });
  button(workspace,'Save draft',()=>commit({action:'save',section,index,row:controls.map(c=>c.value)}));
  button(workspace,'Cancel',()=>workspace.replaceChildren());
  controls[0].focus();
}

function upload() {
  workspace.replaceChildren();
  const field=el('label','Choose a UTF-8 CSV file',workspace);
  const input=el('input',null,field);
  input.type='file';
  input.accept='.csv';
  const options=el('div',null,workspace);
  input.onchange=async ()=>{
    options.replaceChildren();
    try {
      const file=input.files[0];
      if(!file || !/\.csv$/i.test(file.name) || file.size>1500000) throw Error('Use a CSV file up to 1.5 MB.');
      const csv=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      const {headers}=await post({action:'columns',csv});
      const label=el('label','Import mode',options);
      const mode=el('select',null,label);
      mode.add(new Option('Append new records','append'));
      mode.add(new Option('Replace the entire section','replace'));
      const map=el('div',null,options);
      map.className='fields';
      const selectors=fields.map(f=>{
        const selector=el('select',null,el('label',f,map));
        selector.add(new Option('Choose column','-1'));
        headers.forEach((h,i)=>selector.add(new Option(h,String(i))));
        selector.value=String(headers.indexOf(f));
        return selector;
      });
      const preview=el('div',null,options);
      options.onchange=()=>preview.replaceChildren();
      button(options,'Preview upload',async ()=>{
        preview.replaceChildren();
        const payload={action:mode.value,section,csv,mapping:selectors.map(x=>Number(x.value))};
        const {sample,detail,proof}=await post({...payload,preview:true});
        el('h3',detail,preview);
        el('p','First 10 imported rows. Save to draft to preview charts.',preview);
        table(preview,sample);
        button(preview,'Confirm and save draft',async ()=>{
          if(confirm(payload.action==='replace'?'Replace ALL rows in this section, including earlier periods?':'Append these records to the draft?')) {
            await commit({...payload,confirmed:payload.action,proof});
          }
        });
      });
    } catch(error) { notice(error.message,true); }
  };
  input.focus();
}

const historyPanel=el('details',null);
el('summary','Version history & restore',historyPanel);
const formatter=new Intl.DateTimeFormat('en-MY',{timeZone:'Asia/Kuala_Lumpur',dateStyle:'medium',timeStyle:'short'});
state.history.forEach(item=>{
  const line=el('p','v'+item.revision+' · '+formatter.format(new Date(item.changed_at))+' MYT · '+item.actor+' · '+item.detail+' ',historyPanel);
  if(item.revision!==state.revision) button(line,'Restore to draft',async ()=>{
    if(confirm('Replace the entire draft with revision '+item.revision+'? The published view will stay unchanged.')) {
      await commit({action:'restore',version:item.revision,confirmed:'restore'});
    }
  });
});
if(new URLSearchParams(location.search).get('saved')===String(state.revision)) notice('Draft saved. Review the preview before publishing.');
