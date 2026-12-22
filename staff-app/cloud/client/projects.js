'use strict';
const by=id=>document.getElementById(id);
const model=JSON.parse(by('records-json').textContent);
const node=(host,tag,text)=>{
  const child=document.createElement(tag);
  if (text!==undefined) child.textContent=text;
  host.append(child);
  return child;
};
function anchor(parent,caption,url) {
  if(!/^https?:\/\//i.test(url)) return parent.append(caption);
  const a=node(parent,'a',caption);
  a.href=url;
  a.target='_blank';
  a.rel='noopener noreferrer';
}
const original=new Map(model.rows.map(r=>[String(r.n),r]));
const branches=new Map();
const years=new Set();
const norm=s=>s.toLocaleLowerCase('ms');
for(const [id,parent,title,description,periods] of model.projects) {
  const ref=original.get(id);
  const fields=ref?.c.slice() ?? [[title]];
  fields[1]=[description];
  const list=periods ? periods.split(',') : ['unknown'];
  for(const y of list) years.add(y);
  if(!branches.has(parent)) branches.set(parent,[]);
  branches.get(parent).push({id,title,description,fields,list,folder:ref?.folder,
    keyword:norm([title,...fields.map(f=>f[0])].join(' '))});
}
for(const id of ['sheet','root']) if(/^https:\/\//i.test(model[id])) by(id).href=model[id];
by('notes').textContent=model.note;
by('metrics').textContent=model.projects.length+' baris projek dan subprojek · '+model.uniqueFiles+' fail unik dalam katalog';
for(const e of model.errors) {
  const row=node(by('errors'),'li');
  anchor(row,[...e.path,e.title].join(' › '),e.url);
  row.append(' · '+e.reason);
}
const scope=by('scope'),year=by('year'),search=by('query');
const folder=f=>(f.folder?[...f.path,f.title]:f.path).join(' › ')||'Fail di folder induk';
scope.add(new Option('Semua folder',''));
for(const label of [...new Set(model.files.map(folder))].sort((a,b)=>a.localeCompare(b,'ms',{numeric:true}))) scope.add(new Option(label,label));
year.add(new Option('Semua tahun',''));
for(const y of [...years].filter(y=>y!=='unknown').sort().reverse()) year.add(new Option(y,y));
if(years.has('unknown')) year.add(new Option('Tahun tidak dinyatakan','unknown'));
let files=false,page=0;
function switchTo(catalog,where='') {
  files=catalog;
  scope.value=where;
  search.value='';
  page=0;
  draw();
}
function expand(control,target,caption,open=false) {
  control.setAttribute('aria-controls',target.id);
  const update=()=>{
    target.hidden=!open;
    control.setAttribute('aria-expanded',String(open));
    control.textContent=caption(open);
  };
  control.onclick=()=>{ open=!open; update(); };
  update();
}
function filtered(parent,keyword,inherited=false) {
  return (branches.get(parent)||[]).flatMap(item=>{
    const found=inherited || item.keyword.includes(keyword);
    const children=filtered(item.id,keyword,found);
    return children.length || (found && (!year.value || item.list.includes(year.value))) ? [{item,children}] : [];
  });
}
function project(host,{item,children}) {
  const article=node(host,'article');
  article.className='project';
  const heading=node(article,'div');
  heading.className='project-head';
  const title=node(heading,'button');
  node(heading,'p',item.description).className='desc';
  const info=children.length?node(heading,'button'):title;
  if(children.length) info.className='info';
  const details=node(article,'div');
  details.className='metadata';
  details.id='butiran-'+item.id;
  const old=item.fields[0][0].trim();
  if(old!==item.title) node(details,'strong',old);
  const dl=node(details,'dl');
  item.fields.slice(2).forEach(([value,url,runs=[]],i)=>{
    if(!value&&!url) return;
    const field=node(dl,'div');
    node(field,'dt',model.headers[i+2]);
    const dd=node(field,'dd');
    if(url) return anchor(dd,value||url,url);
    let end=0;
    runs.forEach(([start,target],j)=>{
      dd.append(value.slice(end,start));
      end=runs[j+1]?.[0]??value.length;
      anchor(dd,value.slice(start,end),target);
    });
    dd.append(value.slice(end));
  });
  if(!dl.children.length) node(details,'p','Tiada butiran tambahan dalam Google Sheet.');
  if(item.folder) node(details,'button','Lihat katalog fail Drive').onclick=()=>switchTo(true,item.folder);
  const name=open=>item.title+(open?' ▾':' ▸');
  expand(info,details,children.length?open=>open?'Tutup butiran':'Butiran':name);
  if(children.length) {
    const branch=node(article,'div');
    branch.className='children';
    branch.id='subprojek-'+item.id;
    children.forEach(child=>project(branch,child));
    expand(title,branch,open=>name(open)+' ('+children.length+')',Boolean(year.value||search.value.trim()));
  }
}
function draw() {
  const keyword=norm(search.value.trim());
  by('projects').hidden=year.hidden=files;
  by('fileScroll').hidden=scope.hidden=by('pages').hidden=!files;
  by('projectTab').setAttribute('aria-pressed',String(!files));
  by('fileTab').setAttribute('aria-pressed',String(files));
  search.placeholder=files?'Cari nama fail atau subfolder…':'Cari projek atau kata kunci…';
  if(!files) {
    const roots=filtered('',keyword);
    by('projects').replaceChildren();
    roots.forEach(r=>project(by('projects'),r));
    by('count').textContent=roots.length+' projek peringkat utama';
    if(!roots.length) node(by('projects'),'p','Tiada padanan');
    return;
  }
  const list=model.files.filter(f=>(!scope.value||folder(f)===scope.value||folder(f).startsWith(scope.value+' › ')) &&
    norm([f.title,...f.path,f.type].join(' ')).includes(keyword));
  const last=Math.max(0,Math.ceil(list.length/100)-1);
  page=Math.min(last,Math.max(0,page));
  by('count').textContent=list.length+' entri';
  by('page').textContent=(page+1)+' / '+(last+1);
  by('prev').disabled=page===0;
  by('next').disabled=page===last;
  const table=by('files');
  table.replaceChildren();
  const header=table.createTHead().insertRow();
  for(const field of ['Nama asal di Drive','Lokasi','Jenis','Diubah suai']) node(header,'th',field).scope='col';
  const body=table.createTBody();
  if(!list.length) node(body.insertRow(),'td','Tiada padanan').colSpan=4;
  for(const f of list.slice(page*100,page*100+100)) {
    const tr=body.insertRow();
    anchor(tr.insertCell(),f.title,f.url);
    for(const value of [f.path.join(' › ')||'Folder induk',f.type,f.modified?.slice(0,10)||'—']) node(tr,'td',value);
  }
}
by('projectTab').onclick=()=>switchTo(false);
by('fileTab').onclick=()=>switchTo(true);
search.oninput=scope.onchange=year.onchange=()=>{page=0;draw();};
by('prev').onclick=()=>{page--;draw();};
by('next').onclick=()=>{page++;draw();};
draw();
