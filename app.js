import {getData, projects} from './data.js';
import {mountActivity} from './chart.js?rev=4';
import {renderList, detailContent, recentPipelines, csvRows, pipelineComparison} from './views.js?rev=4';
import {icon} from './icons.js';
import {projectHealth} from './health.js?rev=4';
import {triagePanel, handoffDetail, handoffEntries, handoffNotes, initHandoff} from './handoff.js?rev=4';
import {mountFlow} from './flow.js?rev=4';
import {mountVolume} from './volume.js?rev=4';
const screens = {
  overview: {name:'관제실', icon:'overview'},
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
let flowDispose=()=>{};
let noticeTimer;
let lastDialogTrigger;
let lastVolumeSelection;
let closeStageWindow;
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
const autoCompact=matchMedia('(min-width: 1021px) and (max-width: 1210px)');
function isCompact(){
  const mode=document.documentElement.dataset.rail;
  return mode==='compact' || (!mode && autoCompact.matches);
}
function collapseLabel(){
  const button=document.querySelector('.rail-collapse');
  const text=isCompact()?'메뉴 펼치기':'메뉴 접기';
  button.innerHTML=icon('panel',18)+'<span>'+text+'</span>';
  button.title=text;button.setAttribute('aria-label',text);button.setAttribute('aria-expanded',String(!isCompact()));
}
function changeRail(){
  const mode=isCompact()?'wide':'compact';
  document.documentElement.dataset.rail=mode;
  try{localStorage.setItem('relay.rail',mode);}catch{}
  collapseLabel();
}
autoCompact.addEventListener('change',collapseLabel);
function sidebar(){
  const counts={pipelines:data.metrics.running,incidents:data.metrics.openIncidents};
  rail.innerHTML=Object.entries(screens).map(([key,s])=>`<button data-nav="${key}" title="${s.name}" aria-label="${s.name}${counts[key]?', '+(key==='pipelines'?'실행 중':'미해결')+' '+counts[key]+'건':''}" class="navitem ${key===state.view?'selected':''}" ${key===state.view?'aria-current="page"':''}>${icon(s.icon,19)}<span>${s.name}</span>${counts[key]?`<small>${counts[key]}</small>`:''}</button>`).join('');
  document.querySelector('#project-rail').innerHTML=projects.map(p=>`<button data-project-link="${p.id}" title="${safe(p.name)}" aria-label="${safe(p.name)} 관제실" ${p.id===state.project?'aria-current="true"':''}><i style="--project-hue:${p.color}"></i><span>${safe(p.name)}</span></button>`).join('');
  document.querySelector('#route-title').textContent=screens[state.view].name;
  collapseLabel();
  const active=rail.querySelector('.selected');
  if(active&&rail.scrollWidth>rail.clientWidth)rail.scrollLeft=active.offsetLeft-rail.offsetLeft-rail.clientWidth/2+active.offsetWidth/2;
}
function topbar(){
  const dark=document.documentElement.dataset.theme==='dark';
  const symbol=dark?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.8 4.8l1.5 1.5m11.4 11.4 1.5 1.5m0-14.4-1.5 1.5M6.3 17.7l-1.5 1.5"/>':'<path d="M20 14.5A8.8 8.8 0 0 1 9.5 4 8.8 8.8 0 1 0 20 14.5Z"/>';
  const shortcut=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K';
  document.querySelector('#bar').innerHTML=`<button class="console-search" data-action="search" aria-label="워크스페이스 검색">${icon('search',16)}<span>워크스페이스 검색</span><kbd>${shortcut}</kbd></button><button class="snapshot-chip" data-action="source" aria-label="예시 스냅샷 안내"><span class="sample-marker"></span>예시 데이터</button><button class="appearance" data-action="theme" title="${dark?'라이트':'다크'} 테마로 전환" aria-label="${dark?'라이트':'다크'} 테마로 전환"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">${symbol}</svg></button>`;
}
function changeTheme(){
  const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
  document.documentElement.dataset.theme=next;
  try{localStorage.setItem('relay.appearance',next);}catch{}
  document.querySelector('meta[name="theme-color"]').content=next==='dark'?'#0d1520':'#fbfcfe';
  topbar();document.querySelector('[data-action="theme"]').focus({preventScroll:true});
}
function filters(){
  return `<div class="filters"><label class="field-pick"><span class="sr-only">프로젝트</span>${icon('folder',16)}<select id="project" aria-label="프로젝트"><option value="all">전체 프로젝트</option>${projects.map(p=>`<option value="${p.id}" ${state.project===p.id?'selected':''}>${p.name}</option>`).join('')}</select>${icon('chev',14)}</label><label class="field-pick"><span class="sr-only">조회 기간</span>${icon('calendar',16)}<select id="period" aria-label="조회 기간">${[1,7,14,30].map(d=>`<option value="${d}" ${state.period===d?'selected':''}>${d===1?'오늘':`최근 ${d}일`}</option>`).join('')}</select>${icon('chev',14)}</label></div>`;
}
function snapshotTime(){
  const date=new Date(data.asOf);
  const day=new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'long',timeZone:'Asia/Seoul'}).format(date);
  const time=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Seoul'}).format(date);
  return `${day} <b>${time} KST</b>`;
}
function incidentSpotlight(){
  const outstanding=data.incidents.filter(i=>i.status!=='resolved').sort((a,b)=>Number(b.severity==='critical')-Number(a.severity==='critical')||b.createdAt.localeCompare(a.createdAt));
  const issue=outstanding[0];
  if(!issue)return `<aside class="incident-quiet">${icon('check',18)} 선택한 프로젝트에 미해결 인시던트가 없습니다.</aside>`;
  const severity=issue.severity==='critical'?'높음':'보통';
  const status=issue.status==='monitoring'?'모니터링 중':'조사 중';
  return `<aside class="priority-signal ${issue.severity==='critical'?'is-critical':'is-warning'}" aria-label="우선 확인할 인시던트"><span class="signal-rank">${icon('incident',18)} 심각도 ${severity}</span><div class="signal-copy"><strong>${safe(issue.title)}</strong><span>INC-${issue.id} · ${safe(issue.projectName)} · ${safe(issue.owner)} 담당 · ${status}</span></div><button data-detail="incident:${issue.id}" aria-label="INC-${issue.id} 상세 기록 열기"><span>기록 열기</span>${icon('right',16)}</button></aside>`;
}
function intro(){
  const m=data.metrics;
  const online=data.runners.filter(r=>r.status==='online').length;
  if(state.view==='overview'){
    const head=m.running?`파이프라인 ${m.running}건이<br>실행 중입니다`:'실행 중인<br>파이프라인이 없습니다';
    return `${incidentSpotlight()}<section class="watch-overview"><div class="watch-lead"><p class="snapshot-time">${icon('clock',15)}${snapshotTime()}</p><h1>${head}</h1><div class="operating-line"><button data-nav="pipelines" data-to-status="pending"><i class="dot-pending"></i>러너 대기 <b>${m.pending}건</b></button><button data-nav="runners"><i class="dot-online"></i>온라인 러너 <b>${online}대</b></button></div></div><figure id="volume-map" class="volume-map" aria-label="프로젝트와 날짜별 파이프라인 실행 기록"></figure></section>`;
  }
  const subtitles={pipelines:`${labelPeriod()}의 실행 ${number(m.total)}건 중 ${m.failed}건 실패`,runners:`온라인 ${online}대 / 전체 ${data.runners.length}대`,merges:`열린 병합 요청 ${m.openMRs}건`,incidents:`미해결 인시던트 ${m.openIncidents}건`};
  return `<section class="view-intro"><p class="snapshot-time">${icon('clock',15)}${snapshotTime()}</p><h1>${screens[state.view].name}</h1><p>${subtitles[state.view]}</p></section><div class="scope-bar">${filters()}</div>`;
}
function volumeRecords(project,period,runs){
  lastVolumeSelection={project,period,runs};
  const statusNames={success:'성공',failed:'실패',running:'실행 중',pending:'대기',canceled:'취소'};
  const records=runs.map(r=>`<button type="button" data-detail="pipeline:${r.id}"><span><small>#${r.id} · ${safe(r.ref)}</small><b>${safe(r.title)}</b></span><em>${statusNames[r.status]}</em>${icon('right',15)}</button>`).join('');
  openDialog('drawer','시간대별 실행 기록',`<section class="bin-records"><h2>${safe(project)}</h2><p>${safe(period)} · 실행 ${runs.length}건</p>${records||'<p>이 구간에는 실행 기록이 없습니다.</p>'}</section>`);
}
function sparkline(key){
  const values=data.series.map(s=>s[key]||0);
  if(values.length<2)return '';
  const lo=Math.min(...values),hi=Math.max(...values);
  const xy=values.map((v,i)=>[2+78*i/(values.length-1),28-(v-lo)*22/(hi-lo||1)]);
  const points=xy.map(([x,y])=>`${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [x,y]=xy.at(-1);
  return `<svg class="metric-trace" viewBox="0 0 84 34" aria-hidden="true"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="2.4" fill="currentColor"/></svg>`;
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
    return `<button data-nav="pipelines" data-to-status="${status}"><span class="sum-name">${title}</span><span class="sum-reading"><b>${value}</b>${sparkline(key)}</span><small>이전 ${state.period}일 대비 <strong>${change>0?'+':change<0?'−':''}${Math.abs(change)}${unit}</strong></small></button>`;
  }).join('')}</section>`;
}
function runnerLedger(){
  const rs=data.runners;
  const online=rs.filter(r=>r.status==='online');
  const sum=(key)=>online.reduce((total,r)=>total+r[key],0);
  return `<section class="runner-ledger"><header><h2>러너 배정 현황</h2><button class="text-action" data-nav="runners">전체 보기</button></header><p class="runner-summary">사용 가능 <b>${sum('capacity')-sum('active')}</b> / ${sum('capacity')} 슬롯</p><ul>${rs.map(r=>`<li><button data-detail="runner:${r.id}"><span class="runner-name">${r.name}<small>${r.pool}</small></span><span class="runner-state"><span class="slot-strip ${r.status==='paused'?'paused':''}" aria-hidden="true">${Array.from({length:r.capacity},(_,n)=>`<i class="${n<r.active?'busy':''}"></i>`).join('')}</span><span>${r.status==='paused'?'일시 정지':`${r.active} / ${r.capacity} 사용`}</span></span></button></li>`).join('')}</ul></section>`;
}
function fullscreenLabel(){
  const b=document.querySelector('[data-action="expand"]');
  if(!b)return;
  const expanded=!!document.fullscreenElement || !!closeStageWindow;
  const text=expanded?'확대 닫기':'크게 보기';
  b.title=text;b.setAttribute('aria-label',text);b.setAttribute('aria-pressed',String(expanded));
  b.innerHTML='<svg class="icon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg><span>'+text+'</span>';
}
function openStageWindow(stage){
  const layer=document.createElement('dialog');
  layer.className='stage-window';
  layer.setAttribute('aria-label','배포 흐름도 크게 보기');
  const anchor=document.createComment('flow-stage');
  stage.before(anchor);
  document.body.append(layer);
  layer.append(stage);
  function restore(){
    if(!layer.isConnected)return;
    closeStageWindow=null;
    if(layer.open)layer.close();
    anchor.replaceWith(stage);
    layer.remove();fullscreenLabel();
    stage.querySelector('[data-action="expand"]').focus({preventScroll:true});
  }
  closeStageWindow=restore;
  layer.addEventListener('close',restore,{once:true});
  layer.showModal();fullscreenLabel();
  stage.querySelector('[data-action="expand"]').focus({preventScroll:true});
}
async function expandFlow(){
  if(closeStageWindow){closeStageWindow();return;}
  if(document.fullscreenElement){await document.exitFullscreen();return;}
  const stage=document.querySelector('#flow-stage');
  if(document.fullscreenEnabled){
    try{await stage.requestFullscreen();return;}catch{}
  }
  if(stage?.isConnected)openStageWindow(stage);
}
document.addEventListener('fullscreenchange',fullscreenLabel);
function overview(){
  return `<section id="flow-stage" aria-label="배포 흐름 관제"><div class="scope-bar">${filters()}<div class="scope-actions"><button class="flow-expand" data-action="expand"></button><button data-action="report" class="report-launch">${docIcon()}<span>인계서 작성</span></button></div></div><div id="flow-board"></div></section>${summary()}<div class="review-grid">${triagePanel(data)}<div id="activity" class="activity-host"></div></div><div class="ledger-grid">${recentPipelines(data)}${runnerLedger()}</div>${projectHealth(data,projects)}`;
}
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
  closeStageWindow?.();
  chartDispose();flowDispose();chartDispose=()=>{};flowDispose=()=>{};
  data=getData(state.period,state.project);
  sidebar();topbar();
  main.innerHTML=intro()+(state.view==='overview'?overview():`<div id="listing">${renderList(state.view,data,state)}</div>`);
  if(state.view==='overview'){
    fullscreenLabel();
    mountVolume(document.querySelector('#volume-map'),data,projects,volumeRecords);
    flowDispose=mountFlow(document.querySelector('#flow-board'),data,projects)||(()=>{});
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
function openDetail(key,historical=false){
  const [kind,id]=key.split(':');
  const item=data[kindList[kind]]?.find(i=>String(i.id)===id);
  if(!item)return;
  const caption=historical?`<p class="replay-detail-note">이 실행의 상세 기록은 ${snapshotTime()} 기준입니다.</p>`:'';
  const back=overlay.open && overlay.querySelector('.bin-records')?'<button type="button" data-action="back-bin" class="bin-back">‹ 시간대별 실행 기록</button>':'';
  openDialog('drawer',`${kindName[kind]} 상세`,back+caption+detailContent(kind,item,data)+handoffDetail(kind,item));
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
  if(ds.action==='back-bin'&&lastVolumeSelection){const {project,period,runs}=lastVolumeSelection;volumeRecords(project,period,runs);return;}
  if(ds.openComparison!==undefined){compareRuns();return;}
  if(ds.clearComparison!==undefined){clearComparison();return;}
  if(ds.projectPipelines){go('pipelines',{project:ds.projectPipelines});return;}
  if(ds.nav){go(ds.nav,{status:ds.toStatus});return;}
  if(ds.projectLink){go('overview',{project:ds.projectLink});return;}
  if(ds.detail){openDetail(ds.detail,ds.flowHistorical==='true');return;}
  if(ds.page!==undefined){state.page=Number(ds.page);listOnly();document.querySelector('.vw-page-list [aria-current="page"]')?.focus();return;}
  if(ds.export!==undefined){downloadCsv();return;}
  ({collapse:changeRail,expand:expandFlow,theme:changeTheme,report,'report-copy':copyReport,'report-file':fileReport,source:openSource,search,dismiss:()=>overlay.close()})[ds.action]?.();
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
overlay.addEventListener('close',()=>{lastVolumeSelection=null;document.body.classList.remove('modal-open');if(lastDialogTrigger?.isConnected)lastDialogTrigger.focus();});
window.addEventListener('hashchange',()=>{if(overlay.open)overlay.close();syncRoute();render();window.scrollTo(0,0);main.focus({preventScroll:true});});
initHandoff({getData:()=>data,notify});
syncRoute();render();
