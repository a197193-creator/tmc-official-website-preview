'use strict';
const by=id=>document.getElementById(id);
const model=JSON.parse(by('records-json').textContent);
by('paparan-sub').src='/dashboard/projects'+model.query;
by('paparan-rek').src='/dashboard/recruitment'+model.query;
const months=['Jan','Feb','Mac','Apr','Mei','Jun','Jul','Ogo','Sep','Okt','Nov','Dis'];
const fmt=n=>n.toLocaleString('ms-MY');
function add(host,tag,text,style) {
  const el=document.createElement(tag);
  if(text!==undefined) el.textContent=text;
  if(style) el.className=style;
  host.append(el);
  return el;
}
function reset(...ids) { for(const id of ids) by(id).replaceChildren(); }
function choose(select,label,values,title=x=>x) {
  const prior=select.value;
  select.replaceChildren(new Option(label,''));
  values.forEach(v=>select.add(new Option(title(v),v)));
  if(values.includes(prior)) select.value=prior;
}
function table(id,label,cells) {
  const row=add(by(id),'tr');
  add(row,'th',label).scope='row';
  for(const v of cells) add(row,'td',v);
}
function bar(host,label,height,extra='') {
  const block=add(host,'div',undefined,'retina-bar '+extra);
  block.style.height=height+'px';
  block.title=label;
  block.tabIndex=0;
  block.setAttribute('aria-label',label);
}
const unique=list=>[...new Set(list)].sort();

function retina() {
  const project=by('retina-project'),year=by('retina-year'),month=by('retina-month');
  const records=model.retina.filter(r=>!project.value || r[0]===model.groups.retina[Number(project.value)]);
  choose(year,'Semua tahun',unique(records.map(r=>r[1].slice(0,4))));
  choose(month,'Semua bulan',year.value?unique(records.filter(r=>r[1].startsWith(year.value)).map(r=>r[1].slice(5,7))):[],
    m=>months[Number(m)-1]);
  month.disabled=!year.value;
  const totals=new Map();
  const prefix=year.value+(month.value?'-'+month.value:'');
  let sum=0;
  for(const [,day,n] of records) {
    if(!day.startsWith(prefix)) continue;
    const key=month.value?day.slice(8):year.value?day.slice(5,7):day.slice(0,4);
    totals.set(key,(totals.get(key)||0)+Number(n));
    sum+=Number(n);
  }
  by('retina-summary').textContent=fmt(sum)+' rekod ujian bagi pilihan ini';
  reset('retina-bars','retina-periods');
  const max=Math.max(1,...totals.values());
  for(const key of [...totals.keys()].sort()) {
    const label=month.value?String(Number(key)):year.value?months[Number(key)-1]:key;
    const n=totals.get(key);
    const group=add(by('retina-bars'),'div',undefined,'retina-bar-group');
    group.title=label+' · '+fmt(n);
    add(group,'strong',fmt(n));
    bar(group,group.title,n/max*126);
    add(group,'span',label);
    table('retina-periods',label,[fmt(n)]);
  }
}
choose(by('retina-project'),'Semua kajian',model.groups.retina.map((_,i)=>String(i)),i=>model.groups.retina[i]);
model.groups.retina.forEach((name,i)=>{
  const rows=model.retina.filter(r=>r[0]===name);
  const dates=rows.map(r=>r[1]).sort();
  const date=d=>new Date(d).toLocaleDateString('ms-MY',{dateStyle:'medium',timeZone:'Asia/Kuala_Lumpur'});
  const row=add(by('retina-sources'),'tr');
  const source=add(row,'td');
  if(model.retinaIds[i]) {
    const link=add(source,'a',name);
    link.href='https://docs.google.com/spreadsheets/d/'+encodeURIComponent(model.retinaIds[i])+'/edit#gid=0';
    link.target='_blank';
    link.rel='noopener noreferrer';
  } else source.textContent=name;
  add(row,'td',fmt(rows.reduce((a,r)=>a+Number(r[2]),0)));
  add(row,'td',dates.length?date(dates[0])+' – '+date(dates.at(-1)):'—');
});

function dexa() {
  const select=by('dexa-project');
  const projects=[...select.options].filter(o=>o.value!=='all' && (select.value==='all'||o.value===select.value));
  const rows=model.dexa.filter(r=>projects.some(o=>o.value===r[0]));
  const max=Math.max(1,...rows.map(r=>Number(r[2])));
  const format=(key,n)=>(key==='tmc'?'≥':'')+fmt(n);
  reset('dexa-head','dexa-legend','dexa-bars','dexa-periods');
  const header=by('dexa-head').insertRow();
  add(header,'th','Tahun').scope='col';
  by('dexa-summary').textContent=projects.map(({value,text})=>{
    add(header,'th',text).scope='col';
    add(by('dexa-legend'),'span',text,'dexa-'+value);
    const n=rows.filter(r=>r[0]===value).reduce((sum,r)=>sum+Number(r[2]),0);
    return text+' '+format(value,n);
  }).join(' · ');
  for(const year of unique(rows.map(r=>r[1]))) {
    const group=add(by('dexa-bars'),'div',undefined,'retina-bar-group');
    const row=by('dexa-periods').insertRow();
    row.insertCell().textContent=year;
    for(const {value,text} of projects) {
      const record=rows.find(r=>r[0]===value&&r[1]===year);
      const label=record?format(value,Number(record[2])):'—';
      row.insertCell().textContent=label;
      if(!record) continue;
      group.append(label);
      bar(group,year+' · '+text+' · '+label,Math.max(2,Number(record[2])/max*136),'dexa-'+value);
    }
    group.append(year);
  }
}

function svg(host,caption) {
  host.replaceChildren();
  const chart=document.createElementNS('http://www.w3.org/2000/svg','svg');
  chart.setAttribute('viewBox','0 0 705 246');
  chart.setAttribute('role','img');
  chart.setAttribute('aria-label',caption);
  host.append(chart);
  return (tag,attrs,text)=>{
    const item=document.createElementNS(chart.namespaceURI,tag);
    for(const [key,value] of Object.entries(attrs)) item.setAttribute(key,value);
    if(tag==='text') item.textContent=text;
    else if(text!==undefined) {
      const title=document.createElementNS(chart.namespaceURI,'title');
      title.textContent=text;
      item.append(title);
      item.setAttribute('tabindex','0');
    }
    chart.append(item);
  };
}
function plot(labels,values,caption,follow=false) {
  const draw=svg(by(follow?'ifobt-follow-chart':'ifobt-chart'),caption);
  const step=Math.ceil(Math.max(4,...values.map(v=>Array.isArray(v)?v[0]+v[1]:v))/4);
  const x=i=>58+(i+.5)*628/labels.length;
  const y=n=>211-180*n/(step*4);
  const green='#146955';
  for(let i=0;i<=4;i++) {
    const yy=y(i*step);
    draw('line',{x1:58,x2:686,y1:yy,y2:yy,stroke:'#d7e4df'});
    draw('text',{x:49,y:yy+4,'text-anchor':'end'},fmt(i*step));
  }
  labels.forEach((label,i)=>{
    const v=values[i],px=x(i);
    draw('text',{x:px,y:233,'text-anchor':'middle'},label);
    if(v===null) return;
    if(follow) {
      v.forEach((n,j)=>{
        if(!n) return;
        const start=j?v[0]:0;
        draw('rect',{x:px-12,width:24,y:y(start+n),height:y(start)-y(start+n),fill:j?'#a85b16':green},
          label+' · '+(j?'Tiada tarikh yang boleh digunakan':'Tarikh direkodkan')+' · '+fmt(n));
      });
    } else if(by('ifobt-type').value==='bar') {
      draw('rect',{x:px-12,width:24,y:Math.min(209,y(v)),height:Math.max(2,211-y(v)),rx:2,fill:green},label+' · '+fmt(v));
    } else {
      if(i && values[i-1]!==null) draw('line',{x1:x(i-1),x2:px,y1:y(values[i-1]),y2:y(v),stroke:green,'stroke-width':3});
      draw('circle',{cx:px,cy:y(v),r:4,fill:green},label+' · '+fmt(v));
    }
  });
}
const total=r=>r[0]+r[1]+r[2];
const sum=rows=>rows.reduce((a,row)=>a.map((v,i)=>v+row[i]),Array(8).fill(0));
const range=unique([...(model.screeningYears??[]),...model.ifobt.map(r=>r[1].slice(0,4))]);
function screening() {
  const key=by('ifobt-project').value;
  const measure=by('ifobt-measure');
  const year=by('ifobt-year');
  const selected=model.ifobt.filter(r=>r[0]===key);
  choose(year,'Semua tahun',unique(selected.map(r=>r[1].slice(0,4))).reverse());
  const labels=year.value?months:range;
  const heading=key+' · '+(year.value||range[0]+'–'+range.at(-1));
  const rows=labels.map((s,i)=>{
    const prefix=year.value?year.value+'-'+String(i+1).padStart(2,'0'):s;
    const matches=selected.filter(r=>r[1].startsWith(prefix));
    return matches.length?sum(matches.map(r=>r.slice(2).map(Number))):null;
  });
  const counts=sum(rows.filter(Boolean));
  const [positive,negative,bad,kits,dates,sid,called,absent]=counts.map(fmt);
  const omitted=model.omitted[key];
  by('ifobt-summary').textContent=heading+' · '+fmt(total(counts))+' keputusan ('+positive+' positif, '+negative+' negatif, '+bad+' invalid)';
  by('ifobt-coverage').textContent='Liputan rekod '+key+': '+fmt(omitted.date)+' baris berkeputusan tanpa tarikh yang boleh digunakan'+
    (omitted.incomplete?', '+fmt(omitted.incomplete)+' baris dengan keputusan kit yang belum mencukupi':'')+
    '. Dalam paparan ini, '+kits+' keputusan dirumus daripada kit dan '+dates+' menggunakan tarikh laporan, serahan atau timestamp.'+
    (counts[5]?' Tarikh SID digunakan untuk '+sid+' rekod TMC.':'');
  const calls=counts[6]+counts[7];
  by('ifobt-follow-summary').textContent=heading+' · '+(calls?fmt(calls)+' kes positif, '+called+
    ' dengan tarikh panggilan dan '+absent+' tanpa tarikh panggilan yang boleh digunakan':'Tiada kes positif bertarikh dalam tempoh ini');
  reset('ifobt-rows','ifobt-follow-rows');
  rows.forEach((r,i)=>{
    table('ifobt-rows',labels[i],r&&total(r)?[total(r),...r.slice(0,3)].map(fmt):Array(4).fill('—'));
    table('ifobt-follow-rows',labels[i],r&&(r[6]+r[7])?[r[6]+r[7],r[6],r[7]].map(fmt):Array(3).fill('—'));
  });
  plot(labels,rows.map(r=>r&&total(r)?measure.value==='total'?total(r):r[Number(measure.value)]:null),
    heading+' · '+measure.selectedOptions[0].text);
  plot(labels,rows.map(r=>r?r.slice(6):[0,0]),'Panggilan susulan pertama '+heading,true);
}
for(const [prefix,update] of [['retina',retina],['dexa',dexa],['ifobt',screening]]) {
  document.querySelectorAll('select[id^="'+prefix+'-"]').forEach(s=>s.onchange=update);
  update();
}
