// Entirely fictional records. No official source values or links.
export function fixture() {
  const labels=['TMC','MSB','Retina','DXA','UWC','HeDIMS'];
  const select=(id,values)=>'<select id="'+id+'">'+values.map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select>';
  const make=(tag,ids)=>ids.split(' ').map(id=>'<'+tag+' id="'+id+'"></'+tag+'>').join('');
  const wrap=text=>'<!doctype html><html><body><main>Synthetic test only '+text+'</main></body></html>';
  const templates={
    report:wrap('<iframe id="paparan-sub"></iframe><iframe id="paparan-rek"></iframe>'+
      select('ifobt-project',[['Demo','Demo']])+select('ifobt-measure',[['total','Total'],[0,'Demo']])+
      select('ifobt-type',[['bar','Bar'],['line','Line']])+select('dexa-project',[['all','All'],['bone','Demo']])+
      make('select','ifobt-year retina-project retina-year retina-month')+
      make('div','ifobt-summary ifobt-chart ifobt-follow-chart ifobt-coverage ifobt-follow-summary dexa-bars dexa-summary dexa-legend retina-summary retina-bars')+
      '<table><thead id="dexa-head"></thead>'+make('tbody','dexa-periods retina-sources retina-periods ifobt-rows ifobt-follow-rows')+'</table>'),
    projects:wrap(make('a','sheet root')+make('div','metrics notes errors projects fileScroll pages count page')+
      make('button','fileTab projectTab prev next')+make('select','year scope')+'<input id="query"><table id="files"></table>'),
    recruitment:wrap(select('category',[-1,0,1,2,3,4,5].map(i=>[i,String(i)]))+
      select('month',Array.from({length:12},(_,i)=>[i,String(i+1)]))+
      make('div','annual monthly daily dailyTitle dayCaption selectedDay records required reconcile dailySection')+
      '<div id="legend"></div><a id="dailySource"></a><table id="table"></table><input id="remaining" type="number">'+
      '<div id="cards">'+'<span></span><strong></strong>'.repeat(4)+'</div>'),
  };
  const layout={templates,labels,year:'2030',dates:Array.from({length:365},(_,i)=>String(i+1)),
    groups:{ifobt:['Demo'],retina:['Demo'],dexa:['bone']},omitted:{Demo:{date:0}},retinaIds:['test'],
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
