'use strict';
const by=id=>document.getElementById(id);
const model=JSON.parse(by('records-json').textContent);
const month=by('month'),category=by('category');
const labels=['Jan','Feb','Mac','Apr','Mei','Jun','Jul','Ogos','Sept','Okt','Nov','Dis'];
const colors=['#096454','#4168ac','#c77924','#754fa4','#2a8291','#a74969'];
const fmt=n=>n.toLocaleString('en-MY');
const sum=values=>values.reduce((a,n)=>a+(n??0),0);
const parse=s=>s&&/^\d[\d,]*$/.test(s)?Number(s.replaceAll(',','')):null;
const day=86400000;
const years=document.createElement('select');
years.setAttribute('aria-label','Tahun');
for(const [y] of model.annual) years.add(new Option(y,y));
years.value=model.year;
if(model.annual.length>1) category.before(years);
let daily,monthly,limit,target,balance,latest,year,days,average;
function calendar() {
  year=Number(years.value);
  const start=Date.UTC(year,0,1);
  days=(Date.UTC(year+1,0,1)-start)/day;
  const entry=model.annual.find(r=>r[0]===years.value);
  target=Number(entry[1]);
  limit=entry[2];
  latest=(Date.parse(limit)-start)/day;
  const rows=new Map(model.daily.map(r=>[r[0],r]));
  daily=Array.from({length:days},(_,i)=>{
    const date=new Date(start+i*day);
    const key=date.toISOString().slice(0,10);
    const row=rows.get(key);
    const raw=row?row.slice(2,8):Array(6).fill('');
    const values=raw.map(parse);
    const note=raw.find(x=>x && parse(x)===null);
    const total=row?parse(row[8]):null;
    const recorded=values.some(n=>n!==null) || total>0;
    const status=key>limit?'Selepas tarikh data':note?'Cuti / catatan':recorded?'Direkodkan':'Tiada entri';
    const label=years.value===model.year?model.dates[i]:date.getUTCDate()+'-'+date.toLocaleString('en-US',{month:'short',timeZone:'UTC'});
    return {month:date.getUTCMonth(),weekday:row?.[1]??'—',label,note,values,total,recorded,status,source:row?.[9]};
  });
  monthly=labels.map((_,i)=>{
    const row=model.monthly.find(r=>r[0]===years.value+'-'+String(i+1).padStart(2,'0'));
    return row?row.slice(1).map(Number):null;
  });
  const annual=sum(monthly.map(r=>r?.[6]));
  balance=Math.max(0,target-annual);
  const recent=daily.slice(0,latest+1).filter(r=>r.recorded&&!r.note&&!['Sabtu','Ahad'].includes(r.weekday)&&r.total!==null).slice(-10);
  average=recent.length?' Purata '+recent.length+' hari bekerja terkini yang ada entri: '+
    (sum(recent.map(r=>r.total))/recent.length).toFixed(1)+' sehari.':'';
  const cards=by('cards').querySelectorAll('strong');
  [fmt(annual),fmt(target),(annual/target*100).toFixed(2)+'%',fmt(balance)].forEach((text,i)=>cards[i].textContent=text);
  by('cards').querySelectorAll('span')[1].textContent='Sasaran '+year;
  by('reconcile').hidden=years.value!==model.year;
  annualPlot(annual);
  pace();
  render();
}
function pace() {
  const input=by('remaining');
  by('required').textContent=(input.value&&input.validity.valid?
    Math.ceil(balance/Number(input.value))+' sehari diperlukan (dibundarkan ke atas).':
    'Isi 1–17 hari untuk mengira kadar diperlukan.')+average;
}
function mark(parent,tag,attrs,text) {
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs)) n.setAttribute(k,v);
  if(text!==undefined) n.textContent=text;
  parent.append(n);
  return n;
}
function plot(name,caption,max) {
  const host=by(name);
  host.replaceChildren();
  const svg=mark(host,'svg',{viewBox:'0 0 980 248',role:name==='annual'?'img':'group','aria-label':caption});
  const y=n=>212-198*n/max;
  for(let i=0;i<=5;i++) {
    const n=max*i/5;
    mark(svg,'line',{class:'chart-grid',x1:56,x2:966,y1:y(n),y2:y(n)});
    mark(svg,'text',{x:48,y:y(n)+4,'text-anchor':'end'},fmt(n));
  }
  return {svg,y};
}
function annualPlot(annual) {
  const {svg,y}=plot('annual','Kumulatif '+fmt(annual)+' berbanding sasaran panduan sehingga '+fmt(target),target);
  let total=0;
  const path=['56,212'];
  const dots=[];
  monthly.forEach((r,i)=>{
    mark(svg,'text',{x:56+910*(i+.5)/12,y:235,'text-anchor':'middle'},labels[i]);
    if(!r) return;
    total+=r[6];
    const t=i===11?latest+1:(Date.UTC(year,i+1,1)-Date.UTC(year,0,1))/day;
    const x=56+910*t/days;
    path.push(x+','+y(total));
    dots.push([x,y(total),labels[i]+' · '+fmt(total)]);
  });
  mark(svg,'path',{d:'M56 212 L966 14',stroke:'#9b6224','stroke-width':2,'stroke-dasharray':'6 5'});
  mark(svg,'polyline',{points:path.join(' '),fill:'none',stroke:colors[0],'stroke-width':4,'stroke-linejoin':'round'});
  for(const [cx,cy,text] of dots) mark(mark(svg,'circle',{cx,cy,r:4,fill:colors[0],tabindex:0}),'title',{},text);
}
function group(svg,i,label,step,activate,selected) {
  const g=mark(svg,'g',{role:'button',tabindex:0,'data-index':i,'aria-label':label});
  if(selected!==undefined) g.setAttribute('aria-pressed',selected);
  mark(g,'title',{},label);
  mark(g,'rect',{x:56+step*i,y:14,width:step,height:225,rx:selected===undefined?0:5,fill:selected?'#e7f4ee':'transparent'});
  g.onclick=activate;
  g.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();activate();}};
  return g;
}
function monthPlot(index,cat) {
  const cats=cat<0?colors.map((_,i)=>i):[cat];
  const values=monthly.map(r=>r?r[cat<0?6:cat]:null);
  const {svg,y}=plot('monthly','Carta prestasi bulanan',Math.max(5,Math.ceil(Math.max(...values)/50)*50));
  const step=910/12;
  monthly.forEach((r,i)=>{
    const x=56+i*step;
    const value=values[i]===null?'—':fmt(values[i]);
    const g=group(svg,i,month.options[i].text+' · '+value,step,()=>{
      month.value=String(i);
      render();
      by('dailyTitle').focus();
      by('dailySection').scrollIntoView();
    },i===index);
    let base=0;
    if(r) for(const c of cats) {
      mark(g,'rect',{x:x+16,y:y(base+r[c]),width:step-32,height:y(base)-y(base+r[c]),fill:colors[c]});
      base+=r[c];
    }
    mark(g,'text',{x:x+step/2,y:Math.max(12,y(values[i])-6),'text-anchor':'middle'},value);
    mark(g,'text',{x:x+step/2,y:235,'text-anchor':'middle'},labels[i]+(i===11?'*':''));
  });
  by('legend').replaceChildren();
  for(const c of cats) {
    const span=document.createElement('span');
    const icon=document.createElement('i');
    icon.style.background=colors[c];
    span.append(icon,model.labels[c]);
    by('legend').append(span);
  }
}
function source(parent,row,text) {
  if(!row.source) return;
  const link=document.createElement('a');
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.href=by('dailySource').href+'&range=A'+row.source+':I'+row.source;
  link.textContent=text;
  parent.append(' · ',link);
}
function render() {
  const index=Number(month.value),cat=Number(category.value);
  monthPlot(index,cat);
  const title=month.options[index].text;
  const rows=daily.filter(r=>r.month===index);
  const visible=rows.filter(r=>r.status!=='Selepas tarikh data');
  const values=visible.map(r=>cat<0?r.recorded?r.total:null:r.values[cat]);
  const {svg,y}=plot('daily','Carta harian '+title,Math.max(5,Math.ceil(Math.max(...values)/5)*5));
  const step=910/rows.length;
  const detail=by('selectedDay');
  detail.textContent='Pilih satu tarikh pada carta untuk melihat butirannya.';
  visible.forEach((row,i)=>{
    const v=values[i],x=56+step*i;
    const g=group(svg,i,row.label+' · '+(v===null?row.status:fmt(v)),step,()=>{
      const strong=document.createElement('strong');
      strong.textContent=row.label;
      detail.replaceChildren(strong,' · '+model.labels.map((name,j)=>name+' '+(row.values[j]??'—')).join(' · ')+
        ' · Jumlah rasmi '+(row.recorded?row.total??'—':'—'));
      source(detail,row,'Buka baris sumber');
    });
    if(v===null) mark(g,'circle',{cx:x+step/2,cy:208,r:3,fill:'white',stroke:'#667f89'});
    else mark(g,'rect',{x:x+4,y:Math.min(210,y(v)),width:step-8,height:Math.max(2,212-y(v)),rx:2,fill:colors[Math.max(0,cat)]});
    mark(g,'text',{x:x+step/2,y:235,'text-anchor':'middle'},row.label.split('-')[0]);
  });
  by('dailyTitle').textContent='Rekod harian · '+title;
  by('dailyTitle').tabIndex=-1;
  by('dayCaption').textContent=(cat<0?'Jumlah rasmi harian':model.labels[cat])+' · Bulatan kosong menandakan tiada angka bagi paparan ini.';
  by('records').open=false;
  const table=by('table');
  table.replaceChildren();
  const header=table.createTHead().insertRow();
  ['Tarikh','Hari',...model.labels,'Jumlah rasmi','Status dan sumber'].forEach((text,i)=>{
    const th=document.createElement('th');
    th.textContent=text;
    if(cat>=0&&i===cat+2) th.style.background='#e7f4ee';
    header.append(th);
  });
  const body=table.createTBody();
  for(const r of rows) {
    const tr=body.insertRow();
    for(const item of [r.label,r.weekday,...r.values,r.recorded?r.total:null]) tr.insertCell().textContent=item??'—';
    const note=tr.insertCell();
    note.textContent=(r.note||r.status)+(r.recorded&&r.total!==null&&sum(r.values)!==r.total?' · Semak jumlah':'');
    source(note,r,'Baris '+r.source);
  }
}
month.value='11';
month.onchange=category.onchange=render;
years.onchange=calendar;
by('remaining').oninput=pace;
calendar();
document.querySelector('main').classList.add('interactive');
