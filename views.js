import {projects} from './data.js';

const pageSize = 12;
const counts = new Intl.NumberFormat('ko-KR');
const dates = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const stateInfo = {
  success:['성공','positive','check'], failed:['실패','negative','x'], running:['실행 중','blue','play'],
  pending:['대기','amber','clock'], created:['실행 예정','neutral','clock'], canceled:['취소','neutral','stop'], skipped:['건너뜀','neutral','minus'],
  online:['온라인','positive','radio'], paused:['일시 정지','neutral','pause'],
  opened:['검토 중','blue','merge'], merged:['병합됨','positive','merge'], closed:['닫힘','neutral','stop'],
  investigating:['조사 중','negative','search'], monitoring:['관찰 중','amber','pulse'], resolved:['해결됨','positive','check'],
};
const viewInfo = {
  pipelines:{key:'pipelines',kind:'pipeline',title:'실행 기록',placeholder:'ID, 커밋, 브랜치 검색',statuses:['success','running','failed','pending','canceled','deployed']},
  runners:{key:'runners',kind:'runner',title:'인스턴스 목록',placeholder:'이름, 풀, 태그 검색',statuses:['online','paused']},
  merges:{key:'mergeRequests',kind:'merge',title:'요청 목록',placeholder:'제목, 프로젝트, 작성자 검색',statuses:['opened','merged','closed']},
  incidents:{key:'incidents',kind:'incident',title:'대응 기록',placeholder:'제목, 프로젝트, 담당자 검색',statuses:['investigating','monitoring','resolved']},
};
const paths = {
  check:'<path d="m3.5 8 3 3 6-6"/>', x:'<path d="m4.5 4.5 7 7m0-7-7 7"/>', play:'<path d="m5.4 3.6 7 4.4-7 4.4z"/>',
  clock:'<circle cx="8" cy="8" r="5.6"/><path d="M8 4.7v3.6l2 1.2"/>', stop:'<circle cx="8" cy="8" r="5.6"/><path d="m4 4 8 8"/>',
  minus:'<path d="M3 8h10"/>', radio:'<circle cx="8" cy="8" r="2"/><path d="M4.1 3.8a5.7 5.7 0 0 0 0 8.4m7.8-8.4a5.7 5.7 0 0 1 0 8.4"/>',
  pause:'<path d="M5.5 3.5v9m5-9v9"/>', merge:'<circle cx="4.5" cy="3.4" r="1.7"/><circle cx="4.5" cy="12.6" r="1.7"/><circle cx="11.8" cy="4.8" r="1.7"/><path d="M4.5 5.1v5.8m0-3h2.2a5.1 5.1 0 0 0 4.6-2"/>',
  branch:'<circle cx="4.5" cy="3" r="1.6"/><circle cx="4.5" cy="12.5" r="1.6"/><circle cx="11.5" cy="4" r="1.6"/><path d="M4.5 4.6v6.3m0-2c4.5 0 7-1.1 7-3.3"/>',
  search:'<circle cx="6.9" cy="6.8" r="4.3"/><path d="m10.1 10 3.3 3.4"/>', pulse:'<path d="M1.2 8h3l2.3-4.7L9 12.5l2.2-4.5h3.6"/>',
  next:'<path d="m6 3.5 4.5 4.5L6 12.5"/>', prev:'<path d="m10 3.5-4.5 4.5 4.5 4.5"/>',
  down:'<path d="m4.5 6.5 3.5 3.5 3.5-3.5"/>', download:'<path d="M8 2v7M5 6.8l3 3 3-3M2.5 10v3.5h11V10"/>',
  server:'<rect x="2" y="2.6" width="12" height="4.2" rx="1"/><rect x="2" y="9.2" width="12" height="4.2" rx="1"/><path d="M4.5 4.7h.2m-.2 6.6h.2"/>',
  arrow:'<path d="M2.5 8h10.7m-4.6-4.6L13.2 8l-4.6 4.6"/>', filter:'<path d="M2 4h12M4.5 8h7M6.8 12h2.4"/>',
};
const icon = (name,size=16)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ''}</svg>`;
const escape = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const displayDate = value=>value ? dates.format(new Date(value)) : '—';
const formatDuration = seconds=>seconds==null ? '—' : seconds<60 ? `${seconds}초` : `${Math.floor(seconds/60)}분 ${String(seconds%60).padStart(2,'0')}초`;
const projectById = new Map(projects.map(p=>[p.id,p]));
const sourceNames = {push:'푸시',merge_request_event:'병합 요청',schedule:'예약 실행',web:'수동 실행'};

function badge(status) {
  const [label,tone,sign] = stateInfo[status] || [status,'neutral','minus'];
  return `<span class="vw-badge vw-${tone}">${icon(sign,12)}${escape(label)}</span>`;
}
function ago(date,now) {
  const minutes = Math.max(0,Math.floor((Date.parse(now)-Date.parse(date))/60000));
  if (minutes<1) return '방금';
  if (minutes<60) return `${minutes}분 전`;
  if (minutes<1440) return `${Math.floor(minutes/60)}시간 전`;
  return `${Math.floor(minutes/1440)}일 전`;
}
function searchAndFilter(view,data,options={}) {
  const config = viewInfo[view];
  const words = String(options.query??'').trim().toLocaleLowerCase('ko-KR').split(/\s+/).filter(Boolean);
  const status = config.statuses.includes(options.status) ? options.status : 'all';
  const filtered = data[config.key].filter(item=>{
    if (status==='deployed' && !(item.status==='success' && item.environment)) return false;
    if (status!=='all' && status!=='deployed' && item.status!==status) return false;
    const searchable = [item.id,`#${item.id}`,`!${item.id}`,item.name,item.title,item.ref,item.sha,item.author,item.reviewer,item.owner,item.projectName,item.group,item.pool,item.executor,item.environment,item.region,item.tags?.join(' '),item.status,stateInfo[item.status]?.[0]].filter(Boolean).join(' ').toLocaleLowerCase('ko-KR');
    return words.every(word=>searchable.includes(word));
  });
  if (view==='pipelines' && options.sort==='slowest') {
    filtered.sort((a,b)=>b.duration-a.duration || Date.parse(b.createdAt)-Date.parse(a.createdAt));
  }
  return filtered;
}
function openItem(kind,item,body,extra='') {
  return `<button type="button" class="vw-open ${extra}" data-detail="${kind}:${escape(item.id)}" aria-label="${escape(item.title || item.name)} 상세 보기">${body}</button>`;
}
function projectMark(id) {
  const project = projectById.get(id);
  return `<span class="vw-project"><i style="--vw-project-color:${project?.color || '#a0aebb'}"></i>${escape(project?.name||id)}</span>`;
}
function titleCell(kind,item,secondary) {
  return `<td class="vw-title-cell">${openItem(kind,item,`<span class="vw-record-title">${escape(item.title)}</span><span class="vw-subline">${secondary}</span><span class="vw-inline-project">${projectMark(item.projectId)}</span>`)}</td>`;
}
function stageStrip(jobs) {
  const labels=jobs.map(job=>`${job.label} ${stateInfo[job.status][0]}`);
  const steps=jobs.map((job,i)=>{
    const [,tone,sign]=stateInfo[job.status];
    return `<span class="vw-step vw-${tone}" title="${escape(labels[i])}">${icon(sign,11)}</span>`;
  });
  return `<span class="vw-stage-strip" role="img" aria-label="${escape(labels.join(', '))}">${steps.join('')}</span>`;
}
function pipelineTable(list,data,options={},compact=false) {
  const selected = options.compareIds || [];
  function selection(p) {
    if (compact) return '';
    const checked = selected.includes(p.id);
    return `<td class="vw-check-col"><label class="vw-check"><input type="checkbox" data-compare-run="${p.id}" aria-label="파이프라인 #${p.id} 비교 선택" ${checked?'checked':''} ${selected.length>=2&&!checked?'disabled':''}></label></td>`;
  }
  const rows = list.map(p=>`<tr${!compact&&selected.includes(p.id)?' class="vw-selected"':''}>${selection(p)}${titleCell('pipeline',p,`<b>#${p.id}</b><span class="vw-sub-sep">·</span>${icon('branch',11)}<span>${escape(p.ref)}</span>`)}
    <td class="vw-project-col">${projectMark(p.projectId)}</td>${compact?'':`<td class="vw-progress-col">${stageStrip(p.jobs)}</td>`}<td>${badge(p.status)}</td>
    <td class="vw-duration-col vw-numeric">${p.status==='pending'?'—':formatDuration(p.duration)}</td><td class="vw-time-col" title="${displayDate(p.createdAt)}">${ago(p.createdAt,data.asOf)}</td></tr>`).join('');
  return `<div class="vw-table-wrap"><table class="vw-table ${compact?'vw-compact':'vw-selectable'}"><thead><tr>${compact?'':'<th scope="col" class="vw-check-col">선택</th>'}<th scope="col">파이프라인</th><th scope="col" class="vw-project-col">프로젝트</th>${compact?'':'<th scope="col" class="vw-progress-col">단계 진행</th>'}<th scope="col">상태</th><th scope="col" class="vw-duration-col">소요 시간</th><th scope="col" class="vw-time-col">시작 시각</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function mergeTable(list,data) {
  const rows = list.map(item=>`<tr>${titleCell('merge',item,`<b>!${item.id}</b><span class="vw-sub-sep">·</span>${escape(item.ref)}`)}<td class="vw-project-col">${projectMark(item.projectId)}</td><td>${badge(item.status)}</td><td class="vw-duration-col">${escape(item.author)}</td><td class="vw-time-col">${ago(item.createdAt,data.asOf)}</td></tr>`).join('');
  return `<div class="vw-table-wrap"><table class="vw-table"><thead><tr><th scope="col">병합 요청</th><th scope="col" class="vw-project-col">프로젝트</th><th scope="col">상태</th><th scope="col" class="vw-duration-col">작성자</th><th scope="col" class="vw-time-col">등록 시각</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function severity(item) {
  return item.severity==='critical' ? '높음' : '보통';
}
function incidentTable(list,data) {
  const rows = list.map(item=>`<tr>${titleCell('incident',item,`<b>INC-${item.id}</b><span class="vw-sub-sep">·</span>심각도 ${severity(item)}`)}<td class="vw-project-col">${projectMark(item.projectId)}</td><td>${badge(item.status)}</td><td class="vw-duration-col">${escape(item.owner)}</td><td class="vw-time-col">${ago(item.createdAt,data.asOf)}</td></tr>`).join('');
  return `<div class="vw-table-wrap"><table class="vw-table"><thead><tr><th scope="col">인시던트</th><th scope="col" class="vw-project-col">프로젝트</th><th scope="col">상태</th><th scope="col" class="vw-duration-col">담당자</th><th scope="col" class="vw-time-col">발생 시각</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function slots(runner) {
  return `<span class="vw-slots" role="img" aria-label="작업 슬롯 ${runner.capacity}개 중 ${runner.active}개 사용">${Array.from({length:runner.capacity},(_,n)=>`<i class="${n<runner.active?'is-busy':''}"></i>`).join('')}</span>`;
}
function runnerCards(list) {
  return `<div class="vw-runners">${list.map(r=>`<article class="vw-runner">
    <div class="vw-machine"><span class="vw-server-icon">${icon('server',19)}</span><div>${openItem('runner',r,`<span class="vw-record-title">${escape(r.name)}</span>${icon('next',12)}`,'vw-runner-name')}<p>${escape(r.pool)} · ${escape(r.executor)}</p></div></div>
    <div class="vw-region"><span>리전</span><strong>${escape(r.region)}</strong></div>
    <div class="vw-runner-slots"><div class="vw-slot-meta"><span>사용 슬롯</span><strong>${r.active} / ${r.capacity}</strong></div>${slots(r)}</div>
    <div class="vw-runner-status">${badge(r.status)}</div></article>`).join('')}</div>`;
}
const empty = '<div class="vw-empty"><span class="vw-empty-icon">'+icon('search',22)+'</span><strong>표시할 항목이 없습니다</strong><span>다른 프로젝트, 기간 또는 검색 조건을 선택해 보세요.</span></div>';

export function recentPipelines(data) {
  const items = data.pipelines.slice(0,5);
  return `<section class="vw-panel vw-recent"><div class="vw-heading"><h2>최근 파이프라인</h2><button type="button" class="vw-link" data-nav="pipelines">전체 보기 ${icon('arrow',14)}</button></div>${items.length?pipelineTable(items,data,{},true):empty}</section>`;
}
function controls(view,options) {
  const config = viewInfo[view];
  const select = config.statuses.map(s=>`<option value="${s}" ${options.status===s?'selected':''}>${s==='deployed'?'성공한 배포':stateInfo[s][0]}</option>`).join('');
  const sort = view==='pipelines' ? `<label class="vw-select vw-sort"><select data-sort aria-label="실행 정렬"><option value="recent">최근 실행순</option><option value="slowest" ${options.sort==='slowest'?'selected':''}>오래 걸린 순</option></select>${icon('down',12)}</label>` : '';
  return `<div class="vw-controls"><label class="vw-search">${icon('search')}<input data-filter-query type="search" placeholder="${config.placeholder}" aria-label="${config.placeholder}" value="${escape(options.query)}"></label><label class="vw-select">${icon('filter',15)}<select data-status aria-label="상태 필터"><option value="all">모든 상태</option>${select}</select>${icon('down',12)}</label>${sort}</div>`;
}
function compareControls(ids=[]) {
  const names=ids.map(id=>`#${escape(id)}`).join(' · ');
  return `<div class="vw-compare-bar"><span class="vw-selection-count" role="status"><strong>${ids.length} / 2</strong> 선택<span class="vw-selection-ids">${names}</span></span><div class="vw-compare-actions">${ids.length?'<button class="vw-clear" type="button" data-clear-comparison>선택 해제</button>':''}<button type="button" class="vw-compare-open" data-open-comparison ${ids.length===2?'':'disabled'}>두 실행 비교</button></div></div>`;
}
function pagination(total,page) {
  if (total<=pageSize) return '';
  const pages = Math.ceil(total/pageSize);
  const lo = Math.max(1,Math.min(page-1,pages-2));
  const numbers = Array.from({length:Math.min(3,pages)},(_,i)=>lo+i);
  const nav = `<nav class="vw-page-list" aria-label="목록 페이지"><button type="button" data-page="${page-1}" ${page===1?'disabled':''} aria-label="이전 페이지">${icon('prev',13)}</button>${numbers.map(n=>`<button type="button" data-page="${n}" ${n===page?'aria-current="page"':''}>${n}</button>`).join('')}<button type="button" data-page="${page+1}" ${page===pages?'disabled':''} aria-label="다음 페이지">${icon('next',13)}</button></nav>`;
  return `<div class="vw-pagination"><span>총 <strong>${counts.format(total)}</strong>건 중 ${counts.format((page-1)*pageSize+1)}–${counts.format(Math.min(total,page*pageSize))}건</span>${nav}</div>`;
}
export function renderList(view,data,options={}) {
  const config = viewInfo[view];
  if (!config) return '';
  const filtered = searchAndFilter(view,data,options);
  const page = Math.max(1,Math.min(Number(options.page)||1,Math.ceil(filtered.length/pageSize)));
  const list = filtered.slice((page-1)*pageSize,page*pageSize);
  const render = {pipelines:pipelineTable,runners:runnerCards,merges:mergeTable,incidents:incidentTable}[view];
  const count=`${counts.format(filtered.length)}${view==='runners'?'대':'건'}`;
  return `<section class="vw-panel"><div class="vw-heading"><h2>${config.title} <span class="vw-count">${count}</span></h2>${view==='pipelines'?`<button type="button" class="vw-export" data-export>${icon('download',14)} CSV 내보내기</button>`:''}</div>${controls(view,options)}${view==='pipelines'?compareControls(options.compareIds):''}${list.length?render(list,data,options):empty}${pagination(filtered.length,page)}</section>`;
}
export function csvRows(data,options={}) {
  return [['ID','프로젝트','제목','상태','브랜치','커밋','작성자','트리거','환경','시작 (UTC)','종료 (UTC)','소요 시간 (초)'],...searchAndFilter('pipelines',data,options).map(p=>[p.id,p.projectName,p.title,stateInfo[p.status][0],p.ref,p.sha,p.author,sourceNames[p.source],p.environment||'',p.createdAt,p.finishedAt||'',p.duration])];
}
function fields(rows) {
  return `<dl class="vw-detail-fields">${rows.filter(([,v])=>v!=null).map(([k,v])=>`<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join('')}</dl>`;
}
function elapsed(item) {
  return item && item.startedAt !== null && item.status!=='pending' ? item.duration : null;
}
function delta(first,second) {
  if (first==null || second==null) return '';
  const diff = second-first;
  const label = diff===0 ? '차이 없음' : `${formatDuration(Math.abs(diff))} ${diff>0?'증가':'감소'}`;
  return `<small class="vw-delta ${diff>0?'vw-longer':diff<0?'vw-shorter':''}">${label}</small>`;
}
export function pipelineComparison(first,second) {
  if (!first || !second || first.id===second.id) return empty;
  function row(label,left,right) {
    return `<tr><th scope="row">${escape(label)}</th><td>${left}</td><td>${right}</td></tr>`;
  }
  function runHeader(p) {
    return `<th scope="col"><button type="button" class="vw-run-ref" data-detail="pipeline:${p.id}" aria-label="파이프라인 #${p.id} 상세 보기">#${p.id} ${icon('next',12)}</button><span class="vw-run-project">${escape(p.projectName)}</span></th>`;
  }
  function stageValue(job) {
    if (!job) return '<span class="vw-missing">단계 없음</span>';
    const runtime=elapsed(job);
    return `${badge(job.status)}${runtime!==null?`<span class="vw-stage-time">${formatDuration(runtime)}</span>`:''}`;
  }
  const [a,b]=[first,second].map(p=>new Map(p.jobs.map(job=>[job.name,job])));
  const keys=[...new Set([...a.keys(),...b.keys()])];
  const labels={validate:'구성 검증',test:'단위 테스트',build:'빌드',deploy:'배포'};
  const stages=keys.map(key=>row(labels[key]||a.get(key)?.label||b.get(key).label,stageValue(a.get(key)),stageValue(b.get(key))+delta(elapsed(a.get(key)),elapsed(b.get(key))))).join('');
  const partial=[first,second].some(p=>p.status==='running');
  const totalA=elapsed(first), totalB=elapsed(second);
  return `<div class="vw-comparison"><p id="vw-compare-hint">시간 차이는 #${first.id} 기준입니다.${partial?' 진행 중인 실행에는 데이터 기준 시각까지의 경과 시간을 표시합니다.':''}</p><table class="vw-compare-table" aria-label="파이프라인 실행 비교" aria-describedby="vw-compare-hint">
    <thead><tr><th scope="col">비교 항목</th>${runHeader(first)}${runHeader(second)}</tr></thead><tbody>
    ${row('실행 상태',badge(first.status),badge(second.status))}
    ${row('브랜치',escape(first.ref),escape(second.ref))}
    ${row('커밋',escape(first.sha),escape(second.sha))}
    ${row('환경',escape(first.environment||'—'),escape(second.environment||'—'))}
    ${row('시작 시각',escape(displayDate(first.createdAt)),escape(displayDate(second.createdAt)))}
    ${row('총 소요 시간',formatDuration(totalA),formatDuration(totalB)+delta(totalA,totalB))}
    </tbody><tbody><tr class="vw-stage-heading"><th colspan="3" scope="rowgroup">작업 단계별 소요 시간</th></tr>${stages}</tbody></table></div>`;
}
function pipelineDetails(item) {
  return fields([['프로젝트',item.group+'/'+item.projectName],['브랜치',item.ref],['커밋',item.sha],['실행자',item.author],['트리거',sourceNames[item.source]],['환경',item.environment],['시작 시각',displayDate(item.createdAt)],['소요 시간',item.status==='pending'?'—':formatDuration(item.duration)]])+
    `<section class="vw-detail-section"><h3>작업 단계</h3><ol class="vw-jobs">${item.jobs.map(j=>`<li><span class="vw-job-icon vw-${stateInfo[j.status][1]}">${icon(stateInfo[j.status][2],13)}</span><div><strong>${escape(j.label)}</strong><small>${escape(j.name)}</small></div>${badge(j.status)}<span class="vw-job-time">${j.startedAt ? formatDuration(j.duration) : '—'}</span></li>`).join('')}</ol></section>`;
}
function runnerDetails(item) {
  return fields([['러너 풀',item.pool],['실행기',item.executor],['지역',item.region],['활성 작업',`${item.active} / ${item.capacity} 슬롯`],['태그',item.tags.join(', ')]])+
    `<section class="vw-detail-section"><h3>슬롯 사용 현황</h3>${slots(item)}</section><section class="vw-detail-section"><h3>연결된 프로젝트</h3><div class="vw-projects">${item.projects.map(projectMark).join('')}</div></section>`;
}
function mergeDetails(item) {
  return fields([['프로젝트',item.group+'/'+item.projectName],['작성자',item.author],['검토자',item.reviewer],['등록 시각',displayDate(item.createdAt)],[item.status==='merged'?'병합 시각':'종료 시각',item.closedAt ? displayDate(item.closedAt) : null]])+
    `<section class="vw-detail-section"><h3>브랜치 변경 방향</h3><div class="vw-ref-flow"><span>${icon('branch',14)}${escape(item.ref)}</span>${icon('arrow',16)}<span>${escape(item.target)}</span></div></section>`;
}
function incidentDetails(item) {
  return fields([['프로젝트',item.projectName],['심각도',severity(item)],['담당자',item.owner],['발생 시각',displayDate(item.createdAt)],['해결 시각',item.resolvedAt ? displayDate(item.resolvedAt) : null]])+
    `<section class="vw-detail-section"><h3>처리 이력</h3><ol class="vw-events"><li><strong>인시던트 생성</strong><time>${displayDate(item.createdAt)}</time></li>${item.resolvedAt?`<li><strong>해결 완료</strong><time>${displayDate(item.resolvedAt)}</time></li>`:''}</ol></section>`;
}
export function detailContent(kind,item,data) {
  if (!item) return empty;
  const render = {pipeline:pipelineDetails,runner:runnerDetails,merge:mergeDetails,incident:incidentDetails}[kind];
  if (!render) return '';
  const id = {pipeline:'#',merge:'!',runner:'',incident:'INC-'}[kind]+item.id;
  return `<div class="vw-detail"><div class="vw-detail-identity"><span>${escape(id)}</span>${badge(item.status)}</div><h2>${escape(item.title || item.name)}</h2>${render(item,data)}</div>`;
}
