import {getData, projects} from './data.js';
import {mountActivity} from './chart.js?rev=2';
import {renderList, detailContent, recentPipelines, csvRows, pipelineComparison} from './views.js?rev=2';
import {icon} from './icons.js';
import {projectHealth} from './health.js?rev=2';
import {triagePanel, handoffDetail, handoffEntries, handoffNotes, initHandoff} from './handoff.js?rev=2';
const screens = {
  overview: {name:'교대 현황', icon:'overview'},
  pipelines: {name:'파이프라인', icon:'pipeline'},
  runners: {name:'러너', icon:'runner'},
  merges: {name:'병합 요청', icon:'merge'},
  incidents: {name:'인시던트', icon:'incident'},
};
const state={view:'overview',period:7,project:'all',status:'all',query:'',page:1,sort:'recent',compareIds:[]};
const main=document.querySelector('#main');
const rail=document.querySelector('#rail');
const overlay=document.querySelector('#overlay');
let data;
let searchItems=[];
let chartDispose=()=>{};
let noticeTimer;
let lastDialogTrigger;
const number=v=>Number(v).toLocaleString('ko-KR');
const safe=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labelPeriod=()=>state.period===1?'오늘':`최근 ${state.period}일`;
const kindList={pipeline:'pipelines',runner:'runners',merge:'mergeRequests',incident:'incidents'};
const kindName={pipeline:'파이프라인',runner:'러너',merge:'병합 요청',incident:'인시던트'};

function syncRoute() {
  const [raw,params]=location.hash.slice(1).split('?');
  const q=new URLSearchParams(params);
  const lastScope=state.project+'|'+state.period;
  state.view=Object.hasOwn(screens,raw)?raw:'overview';
  state.period=[1,7,14,30].includes(Number(q.get('days')))?Number(q.get('days')):7;
  state.project=projects.some(p=>p.id===q.get('project'))?q.get('project'):'all';
  state.status=q.get('status')||'all';
  if(lastScope!==state.project+'|'+state.period)state.compareIds=[];
  state.sort=q.get('sort')==='slowest'?'slowest':'recent';
  state.query='';
  state.page=1;
}
function go(view,opts={}) {
  const p=new URLSearchParams();
  const days=opts.period??state.period,project=opts.project??state.project;
  if(days!==7)p.set('days',days);
  if(project!=='all')p.set('project',project);
  if(opts.status && opts.status!=='all')p.set('status',opts.status);
  if(view==='pipelines'&&opts.sort==='slowest')p.set('sort','slowest');
  const next=`#${view}${p.size?'?'+p:''}`;
  if(overlay.open)overlay.close();
  if(location.hash===next){syncRoute();render();return;}
  location.hash=next;
}
function sidebar(){
  rail.innerHTML=Object.entries(screens).map(([key,s])=>`<button data-nav="${key}" class="navitem ${key===state.view?'selected':''}" ${key===state.view?'aria-current="page"':''}>${s.name}</button>`).join('');
}
function topbar(){
  document.querySelector('#bar').innerHTML=`<div class="mast-left"><button class="brand" data-nav="overview" aria-label="Relay 교대 현황"><img src="./assets/relay.svg" width="35" height="35" alt=""><b>Relay</b></button><span class="mast-rule"></span><span class="workspace-name">majitap <i>/</i> <strong>GitLab 운영실</strong></span></div><div class="mast-tools"><button class="global-search" data-action="search" aria-label="워크스페이스 검색">${icon('search',17)}<span>검색</span><kbd>${/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K'}</kbd></button><button class="mast-source" data-action="source" aria-label="예시 데이터 안내">${icon('info',15)}<span>예시 데이터</span></button></div>`;
}
function filters(){
  return `<div class="filters"><label class="field-pick"><span class="sr-only">프로젝트</span>${icon('folder',16)}<select id="project" aria-label="프로젝트"><option value="all">전체 프로젝트</option>${projects.map(p=>`<option value="${p.id}" ${state.project===p.id?'selected':''}>${p.name}</option>`).join('')}</select>${icon('chev',14)}</label><label class="field-pick"><span class="sr-only">조회 기간</span>${icon('calendar',16)}<select id="period" aria-label="조회 기간">${[1,7,14,30].map(d=>`<option value="${d}" ${state.period===d?'selected':''}>${d===1?'오늘':`최근 ${d}일`}</option>`).join('')}</select>${icon('chev',14)}</label></div>`;
}
function intro(){
  const date=new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'long',timeZone:'Asia/Seoul'}).format(new Date(data.asOf));
  return `<section class="intro"><div class="intro-left"><h1>${screens[state.view].name}</h1><p>${date} <span>18:30 KST</span> 기준<small class="mobile-demo">예시 데이터</small></p></div><div class="intro-tools">${filters()}${state.view==='overview'?`<button data-action="report" class="primary-action">${docIcon()}인계서 작성</button>`:''}</div></section>`;
}
function docIcon(){
  return '<svg class="icon" aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M5 3h10l4 4v14H5zM15 3v5h4M8 12h8m-8 4h6"/></svg>';
}
function summary(){
  const m=data.metrics,prior=data.previousMetrics;
  const duration=s=>`${Math.floor(s/60)}<em>분</em> ${s%60}<em>초</em>`;
  const specs=[
    ['total','전체 실행',`${number(m.total)}<em>건</em>`,'건','all'],
    ['successRate','실행 성공률',m.successRate.toFixed(1)+'<em>%</em>','%p','success'],
    ['avgDuration','평균 소요 시간',duration(m.avgDuration),'초','all'],
    ['deployments','성공한 배포',`${number(m.deployments)}<em>회</em>`,'회','deployed']
  ];
  return `<section class="period-summary" aria-label="${labelPeriod()} 운영 지표">${specs.map(([key,title,value,unit,status])=>{
    const change=Number((m[key]-prior[key]).toFixed(1));
    return `<button data-nav="pipelines" data-to-status="${status}"><span class="sum-name">${title}</span><b>${value}</b><small>이전 ${state.period}일 대비 <strong>${change>0?'+':change<0?'−':''}${Math.abs(change)}${unit}</strong></small></button>`;
  }).join('')}</section>`;
}
function runnerLedger(){
  const rs=data.runners;
  const online=rs.filter(r=>r.status==='online');
  const sum=(key)=>online.reduce((total,r)=>total+r[key],0);
  return `<section class="runner-ledger"><header><h2>러너 배정 현황</h2><button class="text-action" data-nav="runners">전체 보기</button></header><p class="runner-summary">사용 가능 <b>${sum('capacity')-sum('active')}</b> / ${sum('capacity')} 슬롯</p><ul>${rs.map(r=>`<li><button data-detail="runner:${r.id}"><span class="runner-name">${r.name}<small>${r.pool}</small></span><span class="runner-state"><span class="slot-strip ${r.status==='paused'?'paused':''}" aria-hidden="true">${Array.from({length:r.capacity},(_,n)=>`<i class="${n<r.active?'busy':''}"></i>`).join('')}</span><span>${r.status==='paused'?'일시 정지':`${r.active} / ${r.capacity} 사용`}</span></span></button></li>`).join('')}</ul></section>`;
}
function overview(){
  return `<div class="desk-grid"><section id="activity" class="activity-host" aria-label="파이프라인 실행 기록"></section>${triagePanel(data)}</div>${summary()}<div class="ledger-grid">${recentPipelines(data)}${runnerLedger()}</div>${projectHealth(data,projects)}`;
}
const compactDesk=window.matchMedia('(max-width: 900px)');
function orderDesk(){
  const desk=main.querySelector('.desk-grid');
  if(!desk)return;
  const first=desk.querySelector(compactDesk.matches?'[data-triage-panel]':'#activity');
  if(first && desk.firstElementChild!==first)desk.prepend(first);
}
compactDesk.addEventListener('change',orderDesk);
function notify(message){
  clearTimeout(noticeTimer);
  const el=document.getElementById('notice');el.textContent=message;
  noticeTimer=setTimeout(()=>{el.textContent='';},3200);
}
function prepareReport(){
  const m=data.metrics;
  const entries=handoffEntries(data);
  const project=projects.find(p=>p.id===state.project)?.name||'전체 프로젝트';
  const rows=entries.filter(i=>i.kind==='incident');
  const failed=entries.filter(i=>i.kind==='pipeline');
  const fmt=i=>`${i.checked?'[확인함]':'[미확인]'} ${i.projectName} ${i.kind==='incident'?'INC-':'#'}${i.id}  ${i.title}`;
  const notes=handoffNotes(data);
  return [
    `GitLab 교대 인계서 | ${project}`,
    `2026-11-30 18:30 KST 기준 (예시 데이터)`,
    `조회 기간: ${data.series[0].date} ~ ${data.series.at(-1).date}`,
    '',
    `실행 ${number(m.total)}건 / 성공률 ${m.successRate}% / 평균 ${Math.floor(m.avgDuration/60)}분 ${m.avgDuration%60}초 / 배포 ${m.deployments}회`,
    `실행 중 ${m.running}건 / 대기 ${m.pending}건`,
    '',`미해결 인시던트 (${rows.length}건)`,...(rows.length?rows.map(fmt):['해당 없음']),
    '',`실패한 파이프라인 (전체 ${failed.length}건, 최근 ${Math.min(5,failed.length)}건)`,...(failed.length?failed.slice(0,5).map(fmt):['해당 없음']),
    '',`인계 메모 (${notes.length}건)`,...(notes.length?notes.map(i=>`${fmt(i)}\n  ${i.note}`):['저장된 메모 없음'])
  ].join('\n');
}
function report(){
  openDialog('report-modal','교대 인계서',`<div class="report-body"><label for="report-text">인계 내용</label><p>선택한 프로젝트의 실행 결과와 이 브라우저에 저장한 메모를 모았습니다. 내용을 편집해 복사하거나 파일로 받을 수 있습니다.</p><textarea id="report-text" spellcheck="false" rows="15">${safe(prepareReport())}</textarea><div class="report-tools"><button class="outline-action" data-action="report-file">텍스트 파일 받기</button><button class="primary-action" data-action="report-copy">내용 복사</button></div><span id="report-status" role="status"></span></div>`);
}
async function copyReport(){
  const t=document.getElementById('report-text');
  const s=document.getElementById('report-status');
  try{await navigator.clipboard.writeText(t.value);s.textContent='인계 내용을 복사했습니다.';}
  catch{t.select();s.textContent='내용을 선택했습니다. 복사 단축키를 눌러 주세요.';}
}
function saveFile(content,mime,filename){
  const url=URL.createObjectURL(new Blob([content],{type:mime}));
  const link=document.createElement('a');link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function fileReport(){
  saveFile(document.getElementById('report-text').value,'text/plain;charset=utf-8',`relay-인계서-${state.project}-20261130.txt`);
  document.getElementById('report-status').textContent='텍스트 파일을 내보냈습니다.';
}
function compareRuns(){
  const pair=state.compareIds.map(id=>data.pipelines.find(p=>p.id===id));
  if(pair.length===2&&pair.every(Boolean))openDialog('comparison-modal','파이프라인 실행 비교',pipelineComparison(...pair));
}
function clearComparison(){
  state.compareIds=[];listOnly();
  document.querySelector('[data-compare-run]')?.focus();
}
function render() {
  chartDispose();chartDispose=()=>{};
  data=getData(state.period,state.project);
  sidebar();topbar();
  main.innerHTML=intro()+(state.view==='overview'?overview():`<div id="listing">${renderList(state.view,data,state)}</div>`);
  if(state.view==='overview'){
    orderDesk();
    chartDispose=mountActivity(document.querySelector('#activity'),data,projects)||(()=>{});
  }
  document.title=`${screens[state.view].name} · Relay`;
}
function listOnly(focusQuery=false){
  const section=document.querySelector('#listing');if(!section)return;
  section.innerHTML=renderList(state.view,data,state);
  if(focusQuery){const input=section.querySelector('[data-filter-query]');input?.focus();input?.setSelectionRange(state.query.length,state.query.length);}
}
function openDialog(type,heading,body,focusSelector) {
  if(!overlay.open)lastDialogTrigger=document.activeElement;
  overlay.className=type;
  overlay.setAttribute('aria-labelledby','dialog-heading');
  overlay.innerHTML=`<div class="dialog-top"><span id="dialog-heading">${heading}</span><button class="iconbtn" data-action="dismiss" aria-label="닫기">${icon('close')}</button></div>${body}`;
  if(!overlay.open)overlay.showModal();
  document.body.classList.add('modal-open');
  (overlay.querySelector(focusSelector||'.dialog-top button'))?.focus();
}
function openDetail(key){
  const [kind,id]=key.split(':');
  const item=data[kindList[kind]]?.find(i=>String(i.id)===id);
  if(!item)return;
  openDialog('drawer',`${kindName[kind]} 상세`,detailContent(kind,item,data)+handoffDetail(kind,item));
}
function openSource(){
  openDialog('info-modal','워크스페이스 정보',`<div class="source-body"><img src="./assets/relay.svg" width="51" height="51" alt=""><h2>Relay</h2><p>GitLab Self-Managed 환경의 CI/CD 운영을 살펴볼 수 있는 공개 데모입니다. 프로젝트, 실행 기록과 인시던트에는 예시 데이터를 사용합니다.</p><dl><div><dt>워크스페이스</dt><dd>majitap</dd></div><div><dt>데이터 기준</dt><dd>2026.11.30 18:30 KST</dd></div><div><dt>프로젝트</dt><dd>${projects.length}개</dd></div></dl><a href="https://github.com/majitap/dash2" target="_blank" rel="noopener">GitHub 저장소 열기 ${icon('up',15)}</a></div>`);
}
function search(){
  openDialog('search-modal','워크스페이스 검색',`<label class="search-field">${icon('search',21)}<input type="search" id="search-input" placeholder="화면, 프로젝트, 실행 번호 검색" autocomplete="off"></label><div id="results"></div><div class="search-foot"><kbd>↑</kbd><kbd>↓</kbd>이동 <kbd>Enter</kbd>열기 <kbd>Esc</kbd>닫기</div>`,'#search-input');
  showResults('');
}
function showResults(text){
  const query=text.trim().toLocaleLowerCase();
  const screenRows=Object.entries(screens).map(([key,s])=>({type:'화면',label:s.name,extra:'운영 콘솔',button:`data-nav="${key}"`,icon:s.icon}));
  const ps=projects.map(p=>({type:'프로젝트',label:p.name,extra:p.group,button:`data-project-link="${p.id}"`,icon:'folder'}));
  const found=[];
  if(query){
    for(const [kind,key] of Object.entries(kindList)){
      const mark=kind==='pipeline'?'#':kind==='merge'?'!':kind==='incident'?'INC-':'';
      for(const item of data[key]){
        const row={type:kindName[kind],label:item.title||item.name,extra:`${mark}${item.id} · ${item.projectName||item.pool}`,button:`data-detail="${kind}:${item.id}"`,icon:{pipeline:'pipeline',runner:'runner',incident:'incident',merge:'merge'}[kind]};
        if(`${row.label} ${row.extra} ${item.ref||''} ${item.sha||''}`.toLowerCase().includes(query))found.push(row);
        if(found.length>=28)break;
      }
    }
  }
  const items=[...screenRows,...ps].filter(i=>!query||`${i.label} ${i.extra}`.toLowerCase().includes(query)).concat(found).slice(0,24);
  const results=document.querySelector('#results');
  results.innerHTML=items.length?items.map(i=>`<button ${i.button} class="result"><span class="result-icon">${icon(i.icon,17)}</span><span><b>${safe(i.label)}</b><small>${safe(i.extra)}</small></span><em>${i.type}</em></button>`).join(''):'<p class="empty">검색 결과가 없습니다.</p>';
  searchItems=[...results.querySelectorAll('button')];
}
function downloadCsv(){
  const csv=csvRows(data,state).map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  saveFile('\uFEFF'+csv,'text/csv;charset=utf-8',`relay-pipelines-${state.project}-${state.period}d.csv`);
  notify('파이프라인 CSV를 내보냈습니다.');
}
document.addEventListener('click',e=>{
  if(e.target.closest('.skip')){e.preventDefault();main.focus({preventScroll:true});main.scrollIntoView({block:'start'});return;}
  if(e.target===overlay){const r=overlay.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)overlay.close();return;}
  const b=e.target.closest('[data-nav],[data-action],[data-detail],[data-page],[data-export],[data-project-link],[data-project-pipelines],[data-open-comparison],[data-clear-comparison]');
  if(!b)return;
  const ds=b.dataset;
  if(ds.openComparison!==undefined){compareRuns();return;}
  if(ds.clearComparison!==undefined){clearComparison();return;}
  if(ds.projectPipelines){go('pipelines',{project:ds.projectPipelines});return;}
  if(ds.nav){go(ds.nav,{status:ds.toStatus});return;}
  if(ds.projectLink){go('overview',{project:ds.projectLink});return;}
  if(ds.detail){openDetail(ds.detail);return;}
  if(ds.page!==undefined){state.page=Number(ds.page);listOnly();document.querySelector('.vw-page-list [aria-current="page"]')?.focus();return;}
  if(ds.export!==undefined){downloadCsv();return;}
  ({report,'report-copy':copyReport,'report-file':fileReport,source:openSource,search,dismiss:()=>overlay.close()})[ds.action]?.();
});
document.addEventListener('change',e=>{
  if(e.target.matches('[data-compare-run]')){
    const id=Number(e.target.dataset.compareRun);
    state.compareIds=state.compareIds.filter(n=>n!==id);
    if(e.target.checked&&state.compareIds.length<2)state.compareIds.push(id);
    listOnly();document.querySelector('[data-compare-run="'+id+'"]')?.focus();return;
  }
  if(e.target.matches('[data-sort]')){
    state.sort=e.target.value==='slowest'?'slowest':'recent';state.page=1;
    const q=new URLSearchParams(location.hash.split('?')[1]||'');if(state.sort==='recent')q.delete('sort');else q.set('sort',state.sort);
    history.replaceState(null,'','#pipelines'+(q.size?'?'+q:''));listOnly();document.querySelector('[data-sort]')?.focus();return;
  }
  if(e.target.id==='project')go(state.view,{project:e.target.value,status:state.status,sort:state.sort});
  if(e.target.id==='period')go(state.view,{period:Number(e.target.value),status:state.status,sort:state.sort});
  if(e.target.matches('[data-status]')){state.status=e.target.value;state.page=1;const p=new URLSearchParams(location.hash.split('?')[1]||'');if(state.status==='all')p.delete('status');else p.set('status',state.status);history.replaceState(null,'',`#${state.view}${p.size?'?'+p:''}`);listOnly();document.querySelector('[data-status]')?.focus();}
});
document.addEventListener('input',e=>{
  if(e.target.id==='search-input')showResults(e.target.value);
  if(e.target.matches('[data-filter-query]')&&!e.isComposing){state.query=e.target.value;state.page=1;listOnly(true);}
});
document.addEventListener('compositionend',e=>{
  if(e.target.matches('[data-filter-query]')){state.query=e.target.value;state.page=1;listOnly(true);}
});
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search();return;}
  if(!overlay.open||!overlay.classList.contains('search-modal')||e.isComposing)return;
  const idx=searchItems.indexOf(document.activeElement);
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const next=e.key==='ArrowDown'?Math.min(idx+1,searchItems.length-1):idx-1; (next<0?document.querySelector('#search-input'):searchItems[next])?.focus();}
  if(e.key==='Enter'&&document.activeElement?.id==='search-input'&&searchItems.length){e.preventDefault();searchItems[0].click();}
});
overlay.addEventListener('close',()=>{document.body.classList.remove('modal-open');if(lastDialogTrigger?.isConnected)lastDialogTrigger.focus();});
window.addEventListener('hashchange',()=>{if(overlay.open)overlay.close();syncRoute();render();window.scrollTo(0,0);main.focus({preventScroll:true});});
initHandoff({getData:()=>data,notify});
syncRoute();render();
