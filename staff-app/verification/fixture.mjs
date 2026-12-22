// Entirely fictional records. No official source values or links.
export function fixture() {
  const labels=['TMC','MSB','Retina','DXA','UWC','HeDIMS'];
  const select=(id,values,caption)=>'<select aria-label="'+caption+'" id="'+id+'">'+values.map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select>';
  const make=(tag,ids)=>ids.split(' ').map(id=>'<'+tag+' id="'+id+'"></'+tag+'>').join('');
  const wrap=text=>`<!doctype html><html lang="ms"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>TMC · Synthetic test</title><style>
    *{box-sizing:border-box}body{margin:0;color:#142f42;font:16px/1.5 system-ui,sans-serif;background:#f6f9f9}
    main{max-width:1300px;margin:auto;padding:clamp(10px,2vw,26px)}
    h2{font-size:1.3rem;margin:.75rem 0}small{color:#805313;font-weight:700}iframe{height:76vh;width:100%;border:0}
    section{display:none}input[type=radio]{position:absolute;opacity:0}
    button,label,select,input{display:inline-block;margin:4px 6px 8px 0;padding:.6rem .75rem;border:1px solid #abbdc2;
      background:white;border-radius:7px;font:inherit;color:inherit;max-width:100%}button,label,select{cursor:pointer}
    input:focus-visible+label{outline:3px solid #a8470c}input:checked+label,[aria-pressed=true]{background:#075d55;color:#fff}
    article,#cards,.panel{background:white;padding:1rem;margin:8px 0;border:1px solid #dce6e6;border-radius:10px}
    article article{border-left:3px solid #10766a}table{border-collapse:collapse;width:100%;background:white}
    th,td{padding:.45rem;text-align:left;border-bottom:1px solid #ddd;font-size:.9rem}#records,.panel,#fileScroll{overflow:auto}
    #cards{display:grid;grid-template-columns:auto 1fr;gap:.4rem 2rem}#legend span{margin-right:1rem}
    #legend i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:3px}
    svg{min-width:700px;width:100%;font-size:14px}.chart-grid{stroke:#dee7e7}#daily,#annual,#monthly,#ifobt-chart,#ifobt-follow-chart{overflow:auto}
    #retina-bars,#dexa-bars{display:flex;gap:2rem;align-items:end;margin:1rem 0;overflow:auto}
    .retina-bar-group{text-align:center}.retina-bar{width:30px;min-height:2px;background:#12766a;border-radius:4px 4px 0 0;margin:auto}
    </style><body><main><small>Synthetic test only · 2030</small><br>${text}</main></body></html>`;
  const tabs=['Research index','Recruitment','iFOBT','DEXA','Retina'];
  const options=tabs.map((name,i)=>'<input type="radio" name="view" value="'+i+'" id="view'+i+'"'+(i===0?' checked':'')+'><label for="view'+i+'">'+name+'</label>').join('');
  const panels=items=>'<style>'+items.map((_,i)=>'#view'+i+':checked~#panel'+i+'{display:block}').join('')+'</style>'+
    options+items.map((text,i)=>'<section id="panel'+i+'">'+text+'</section>').join('');
  const table=(id,head)=>'<table><thead><tr>'+head.split('|').map(t=>'<th scope="col">'+t+'</th>').join('')+'</tr></thead><tbody id="'+id+'"></tbody></table>';
  const templates={
    report:wrap(panels([
      '<iframe id="paparan-sub" title="Research index"></iframe>',
      '<iframe id="paparan-rek" title="Recruitment"></iframe>',
      '<h2>iFOBT</h2>'+select('ifobt-project',[['Demo','Demo']],'Project')+select('ifobt-year',[],'Year')+
      select('ifobt-measure',[['total','Total'],[0,'Positive'],[1,'Negative'],[2,'Invalid']],'Measure')+
      select('ifobt-type',[['bar','Bar'],['line','Line']],'Type')+
      '<div class="panel">'+make('div','ifobt-summary ifobt-chart ifobt-coverage')+table('ifobt-rows','Period|Total|Positive|Negative|Invalid')+'</div>'+
      '<div class="panel">'+make('div','ifobt-follow-summary ifobt-follow-chart')+table('ifobt-follow-rows','Period|Total|Called|No call date')+'</div>',
      '<h2>DEXA</h2>'+select('dexa-project',[['all','All'],['bone','Demo']],'Project')+'<div class="panel">'+
      make('div','dexa-summary dexa-legend dexa-bars')+'<table><thead id="dexa-head"></thead><tbody id="dexa-periods"></tbody></table></div>',
      '<h2>Retina</h2>'+select('retina-project',[],'Project')+select('retina-year',[],'Year')+select('retina-month',[],'Month')+
      '<div class="panel">'+make('div','retina-summary retina-bars')+table('retina-periods','Period|Tests')+table('retina-sources','Project|Tests|Dates')+'</div>',
    ])),
    projects:wrap('<h2>Research index</h2>'+make('a','sheet root')+make('div','metrics notes errors')+
      '<button id="projectTab">Projects</button><button id="fileTab">Files</button><input id="query" type="search" aria-label="Search">'+
      select('year',[],'Year')+select('scope',[],'Folder')+make('div','count projects')+
      '<div id="fileScroll"><table id="files"></table></div><div id="pages"><button id="prev">Previous</button><span id="page"></span><button id="next">Next</button></div>'),
    recruitment:wrap('<h2>Recruitment</h2>'+select('category',['All',...labels].map((label,i)=>[i-1,label]),'Category')+
      select('month',Array.from({length:12},(_,i)=>[i,String(i+1)]),'Month')+
      '<div id="cards">'+['Total','Target','Progress','Remaining'].map(s=>'<span>'+s+'</span><strong></strong>').join('')+'</div>'+
      '<input id="remaining" aria-label="Days remaining" type="number" min="1" max="17">'+make('div','required reconcile')+
      '<div class="panel"><h2>Annual</h2><div id="annual"></div><h2>Monthly</h2>'+make('div','legend monthly')+'</div>'+
      '<div id="dailySection" class="panel">'+make('div','dailyTitle daily dayCaption selectedDay')+
      '<a id="dailySource"></a><details id="records"><summary>Records</summary><table id="table"></table></details></div>'),
  };
  const layout={templates,labels,year:'2030',dates:Array.from({length:365},(_,i)=>String(i+1)),
    groups:{ifobt:['Demo'],retina:['Demo'],dexa:['bone']},omitted:{Demo:{date:0}},retinaIds:[],
    research:{rows:[],files:[],headers:[],note:'Sample',uniqueFiles:0,errors:[],root:'#',sheet:'#'}};
  const tables={
    projects:[['1','','Fictional team','Test project','2030'],['2','1','Sample child','Test','2030']],
    annual:[['2030','100','2030-12-31']],monthly:[['2030-01','1','0','0','0','0','0','1']],
    daily:[['2030-01-01','Selasa','1','','','0','','','1','']],
    retina:[['Demo','2030-01-01','2']],dexa:[['bone','2030','2']],
    ifobt:[['Demo','2030-01','1','0','0','0','0','0','1','0']],
  };
  return {layout,tables};
}
