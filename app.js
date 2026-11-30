import {getData, projects} from './data.js';
import {renderChart, runnerIllustration} from './chart.js';
import {renderList, detailContent, recentPipelines, csvRows} from './views.js';
import {icon} from './icons.js';
import {projectHealth} from './health.js';
const screens = {
  overview: {name:'운영 개요', icon:'overview', group:'워크스페이스'},
  pipelines: {name:'파이프라인', icon:'pipeline', group:'워크스페이스'},
  runners: {name:'러너 클러스터', icon:'runner', group:'워크스페이스'},
  merges: {name:'머지 리퀘스트', icon:'merge', group:'협업 및 대응'},
  incidents: {name:'인시던트', icon:'incident', group:'협업 및 대응'},
};
const state={view:'overview',period:7,project:'all',status:'all',query:'',page:1};
const main=document.querySelector('#main');
const rail=document.querySelector('#rail');
const overlay=document.querySelector('#overlay');
let data;
let searchItems=[];
let chartDispose=()=>{};
let mobileOrigin;
let lastDialogTrigger;
const dateFormat=new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',timeZone:'Asia/Seoul'});
const number=v=>Number(v).toLocaleString('ko-KR');
const safe=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labelPeriod=()=>state.period===1?'오늘':`최근 ${state.period}일`;
const kindList={pipeline:'pipelines',runner:'runners',merge:'mergeRequests',incident:'incidents'};
const kindName={pipeline:'파이프라인',runner:'러너',merge:'머지 리퀘스트',incident:'인시던트'};

function syncRoute() {
  const [raw,params]=location.hash.slice(1).split('?');
  const q=new URLSearchParams(params);
  state.view=Object.hasOwn(screens,raw)?raw:'overview';
  state.period=[1,7,14,30].includes(Number(q.get('days')))?Number(q.get('days')):7;
  state.project=projects.some(p=>p.id===q.get('project'))?q.get('project'):'all';
  state.status=q.get('status')||'all';
  state.query='';
  state.page=1;
}
function go(view,opts={}) {
  const p=new URLSearchParams();
  const days=opts.period??state.period,project=opts.project??state.project;
  if(days!==7)p.set('days',days);
  if(project!=='all')p.set('project',project);
  if(opts.status && opts.status!=='all')p.set('status',opts.status);
  const next=`#${view}${p.size?'?'+p:''}`;
  if(overlay.open)overlay.close();
  closeMenu();
  if(location.hash===next){syncRoute();render();return;}
  location.hash=next;
}
function sidebar() {
  const nav=group=>Object.entries(screens).filter(([,s])=>s.group===group).map(([key,s])=>
    `<button data-nav="${key}" class="navitem ${state.view===key?'selected':''}" ${state.view===key?'aria-current="page"':''}>${icon(s.icon)}<span>${s.name}</span>${key==='incidents'&&data.metrics.openIncidents?`<small>${data.metrics.openIncidents}</small>`:''}</button>`).join('');
  rail.innerHTML=`<div class="rail-brand"><button data-nav="overview" aria-label="Relay 운영 개요" class="brand"><img src="./assets/relay.svg" width="37" height="37" alt=""><span>Relay<i>.</i></span></button><button class="rail-close iconbtn" data-action="close-menu" aria-label="메뉴 닫기">${icon('close')}</button></div>
    <button class="workspace" data-action="source"><span class="org-icon">${icon('gitlab',23)}</span><span><b>GitLab Ops</b><small>Self-Managed</small></span>${icon('info',14)}</button>
    <nav>${['워크스페이스','협업 및 대응'].map(g=>`<div class="navgroup"><h2>${g}</h2>${nav(g)}</div>`).join('')}</nav>
    <div class="rail-bottom"><button data-action="source" class="source-link">${icon('info',17)}데이터 안내</button><div class="user-info"><span class="avatar">M</span><span><b>majitap</b><small>개인 워크스페이스</small></span></div></div>`;
}
function topbar() {
  document.querySelector('#bar').innerHTML=`<div class="breadcrumb"><button class="iconbtn opener" data-action="menu" aria-label="탐색 메뉴 열기" aria-controls="rail">${icon('menu')}</button>${icon('panel',17)}<span>워크스페이스</span><i>/</i><b>${screens[state.view].name}</b></div>
    <div class="bar-tools"><button data-action="search" class="search-button" aria-label="워크스페이스 검색">${icon('search',16)}<span>워크스페이스 검색</span><kbd>Ctrl K</kbd></button><span class="bar-divider"></span><button class="alert-btn iconbtn" data-action="alerts" aria-label="열린 인시던트 ${data.metrics.openIncidents}건 보기">${icon('bell',20)}${data.metrics.openIncidents?'<i></i>':''}</button><button data-action="source" class="avatar top-avatar" aria-label="majitap 워크스페이스 정보">M</button></div>`;
}
function filters(){
  const p=projects.find(p=>p.id===state.project);
  return `<div class="filters"><label class="pick">${icon('folder',16)}<span>${p?p.name:'전체 프로젝트'}</span>${icon('chev',14)}<select id="project" aria-label="프로젝트 선택"><option value="all">전체 프로젝트</option>${projects.map(p=>`<option value="${p.id}" ${state.project===p.id?'selected':''}>${p.name}</option>`).join('')}</select></label>
  <label class="pick">${icon('calendar',15)}<span>${labelPeriod()}</span>${icon('chev',14)}<select id="period" aria-label="조회 기간">${[1,7,14,30].map(d=>`<option value="${d}" ${state.period===d?'selected':''}>${d===1?'오늘':`최근 ${d}일`}</option>`).join('')}</select></label></div>`;
}
function intro() {
  const day=new Date(data.asOf);
  const date=new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'long',timeZone:'Asia/Seoul'}).format(day);
  return `<section class="intro"><div><div class="titleline"><h1>${screens[state.view].name}</h1><button class="demo" data-action="source"><i></i>데모</button></div><p>${date}<span class="meta-dot">·</span>18:30 KST 기준</p></div>${filters()}</section>`;
}
function spark(values,color){
  const hi=Math.max(...values),lo=Math.min(...values);
  const points=values.map((v,i)=>`${2+69*i/Math.max(1,values.length-1)},${25-20*(v-lo)/(hi-lo||1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 74 30" aria-hidden="true"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
function metrics(){
  const m=data.metrics,prev=data.previousMetrics;
  const specs=[
    {k:'total',title:'전체 파이프라인',icon:'pipeline',tint:'blue',color:'#7094bc',value:number(m.total),unit:'건',route:'pipelines'},
    {k:'successRate',title:'파이프라인 성공률',icon:'success',tint:'mint',color:'#258d74',value:m.successRate.toFixed(1),unit:'%',route:'pipelines',status:'success'},
    {k:'avgDuration',title:'평균 소요 시간',icon:'clock',tint:'violet',color:'#8a80b7',value:`${Math.floor(m.avgDuration/60)}<em>분</em> ${m.avgDuration%60}`,unit:'초',route:'pipelines'},
    {k:'deployments',title:'성공한 배포',icon:'deploy',tint:'peach',color:'#d87c4d',value:number(m.deployments),unit:'회',route:'pipelines',status:'deployed'}
  ];
  return `<div class="kpis">${specs.map(s=>{
    const diff=+(m[s.k]-prev[s.k]).toFixed(1);
    const unit=({successRate:'%p',avgDuration:'초',total:'건',deployments:'회'})[s.k];
    const improved=(s.k==='successRate'&&diff>0)||(s.k==='avgDuration'&&diff<0);
    return `<button class="kpi" data-nav="${s.route}" data-to-status="${s.status||'all'}"><span class="kpi-label"><span class="kicon ${s.tint}">${icon(s.icon,16)}</span>${s.title}</span><span class="kpi-middle"><strong>${s.value}<em>${s.unit}</em></strong>${spark(data.series.map(v=>v[s.k]),s.color)}</span><span class="kpi-foot"><b class="${improved?'better':''}">${diff?icon(diff>0?'up':'down',12):''}${number(Math.abs(diff))}${unit}</b><span>이전 ${state.period}일 대비</span></span></button>`;
  }).join('')}</div>`;
}
function overview(){
  const {runners:rs,series}=data;
  const online=rs.filter(r=>r.status==='online'),active=online.reduce((a,r)=>a+r.active,0),cap=online.reduce((a,r)=>a+r.capacity,0);
  const first=series[0],last=series.at(-1);
  const chartDate=d=>dateFormat.format(new Date(d.date+'T12:00:00+09:00'));
  return `${metrics()}<div class="visual-row"><section class="chartcard"><div class="chart-head"><div><span class="chart-eyebrow">${icon('activity',14)} CI/CD ANALYTICS</span><h2>파이프라인 추이</h2></div><span class="chart-range">${state.period===1?chartDate(first):`${chartDate(first)} – ${chartDate(last)}`}</span></div><div class="chart-meta"><div class="legend"><span><i></i>성공</span><span><i></i>실패</span></div><span>${state.period===1?'시간별':'일별'} 실행 건수</span></div><div id="pipeline-chart"></div></section>
    <section class="cluster-card"><div class="cluster-head"><span class="card-title">${icon('runner',19)}<h2>러너 클러스터</h2></span><button class="square-arrow" data-nav="runners" aria-label="러너 클러스터 전체 보기">${icon('arrow',16)}</button></div>
    <div class="rack-art">${runnerIllustration()}</div><div class="cluster-facts"><div><span class="small-caption"><i class="green-dot"></i>온라인 러너</span><strong>${online.length}<em> / ${rs.length}대</em></strong></div><div><span class="small-caption">사용 중인 슬롯</span><strong>${active}<em> / ${cap}개</em></strong></div></div>
    <div class="capacity" aria-label="온라인 슬롯 사용률 ${Math.round(100*active/(cap||1))}%"><div class="capacity-track"><i style="width:${100*active/(cap||1)}%"></i></div><span>${Math.round(100*active/(cap||1))}% 사용</span></div></section></div>${recentPipelines(data)}${projectHealth(data,projects)}`;
}
function render() {
  chartDispose();chartDispose=()=>{};
  data=getData(state.period,state.project);
  sidebar();topbar();
  main.innerHTML=intro()+(state.view==='overview'?overview():`<div id="listing">${renderList(state.view,data,state)}</div>`);
  if(state.view==='overview'){
    const holder=document.querySelector('#pipeline-chart');
    const dispose=renderChart(holder,data.series);if(typeof dispose==='function')chartDispose=dispose;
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
  openDialog('drawer',`${kindName[kind]} 상세`,detailContent(kind,item,data));
}
function openSource(){
  openDialog('info-modal','워크스페이스 정보',`<div class="source-body"><img src="./assets/relay.svg" width="51" height="51" alt=""><h2>Relay</h2><p>GitLab Self-Managed 환경의 CI/CD 운영을 살펴볼 수 있는 공개 데모입니다. 프로젝트, 실행 기록과 인시던트에는 예시 데이터를 사용합니다.</p><dl><div><dt>워크스페이스</dt><dd>majitap</dd></div><div><dt>데이터 기준</dt><dd>2026.11.30 18:30 KST</dd></div><div><dt>프로젝트</dt><dd>${projects.length}개</dd></div></dl><a href="https://github.com/majitap/dash2" target="_blank" rel="noopener">GitHub 저장소 열기 ${icon('up',15)}</a></div>`);
}
function alerts(){
  const rows=data.incidents.filter(i=>i.status!=='resolved');
  openDialog('info-modal','열린 인시던트',`<div class="alert-list">${rows.length?rows.map(i=>`<button data-detail="incident:${i.id}"><span class="kicon peach">${icon('incident',17)}</span><span><b>${i.title}</b><small>${i.projectName} · INC-${i.id}</small></span>${icon('right',15)}</button>`).join(''):'<p>선택한 프로젝트에 열린 인시던트가 없습니다.</p>'}</div>`);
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
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`relay-pipelines-${state.project}-${state.period}d.csv`;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
  const toast=document.querySelector('#notice');toast.textContent='파이프라인 CSV를 내보냈습니다.';setTimeout(()=>toast.textContent='',2600);
}
function menu(){
  mobileOrigin=document.activeElement;document.body.classList.add('nav-open');
  document.querySelector('#mobile-shade').hidden=false;
  document.querySelector('.stage').inert=true;
  rail.querySelector('.rail-close').focus();
}
function closeMenu(){
  if(!document.body.classList.contains('nav-open'))return;
  document.body.classList.remove('nav-open');document.querySelector('#mobile-shade').hidden=true;
  document.querySelector('.stage').inert=false;mobileOrigin?.focus();
}
document.addEventListener('click',e=>{
  if(e.target.closest('.skip')){e.preventDefault();main.focus({preventScroll:true});main.scrollIntoView({block:'start'});return;}
  if(e.target===overlay){const r=overlay.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)overlay.close();return;}
  if(e.target.id==='mobile-shade'){closeMenu();return;}
  const b=e.target.closest('[data-nav],[data-action],[data-detail],[data-page],[data-export],[data-project-link],[data-project-pipelines]');
  if(!b)return;
  const ds=b.dataset;
  if(ds.projectPipelines){go('pipelines',{project:ds.projectPipelines});return;}
  if(ds.nav){go(ds.nav,{status:ds.toStatus});return;}
  if(ds.projectLink){go('overview',{project:ds.projectLink});return;}
  if(ds.detail){openDetail(ds.detail);return;}
  if(ds.page!==undefined){state.page=Number(ds.page);listOnly();return;}
  if(ds.export!==undefined){downloadCsv();return;}
  ({menu, 'close-menu':closeMenu,source:openSource,search,alerts,dismiss:()=>overlay.close()})[ds.action]?.();
});
document.addEventListener('change',e=>{
  if(e.target.id==='project')go(state.view,{project:e.target.value,status:state.status});
  if(e.target.id==='period')go(state.view,{period:Number(e.target.value),status:state.status});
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
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();closeMenu();search();return;}
  if(e.key==='Escape'&&!overlay.open){closeMenu();return;}
  if(document.body.classList.contains('nav-open')&&!overlay.open&&e.key==='Tab'){
    const buttons=[...rail.querySelectorAll('button')].filter(b=>b.getClientRects().length);
    if(e.shiftKey&&document.activeElement===buttons[0]){e.preventDefault();buttons.at(-1).focus();}
    else if(!e.shiftKey&&document.activeElement===buttons.at(-1)){e.preventDefault();buttons[0].focus();}
  }
  if(!overlay.open||!overlay.classList.contains('search-modal')||e.isComposing)return;
  const idx=searchItems.indexOf(document.activeElement);
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const next=e.key==='ArrowDown'?Math.min(idx+1,searchItems.length-1):idx-1; (next<0?document.querySelector('#search-input'):searchItems[next])?.focus();}
  if(e.key==='Enter'&&document.activeElement?.id==='search-input'&&searchItems.length){e.preventDefault();searchItems[0].click();}
});
overlay.addEventListener('close',()=>{document.body.classList.remove('modal-open');if(lastDialogTrigger?.isConnected)lastDialogTrigger.focus();});
window.addEventListener('hashchange',()=>{if(overlay.open)overlay.close();syncRoute();render();window.scrollTo(0,0);main.focus({preventScroll:true});});
window.matchMedia('(min-width: 901px)').addEventListener('change',e=>{if(e.matches)closeMenu();});
syncRoute();render();
