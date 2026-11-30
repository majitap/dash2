import {icon} from './icons.js';

const stages = [
  ['validate','검증','terminal'], ['test','테스트','activity'],
  ['build','빌드','layers'], ['deploy','배포','deploy']
];
const statusNames = {success:'성공',running:'실행 중',failed:'실패',pending:'대기',created:'예정',skipped:'건너뜀',canceled:'취소',none:'해당 없음',empty:'실행 없음'};
const symbols = {
  success:'<path d="m4 9 3.2 3.2L14 5.4"/>',
  running:'<path d="m5.4 4.8 4.2 4.2-4.2 4.2m4.4-8.4 4.2 4.2-4.2 4.2"/>',
  failed:'<path d="m5 5 8 8m0-8-8 8"/>',
  pending:'<path d="M6.3 4.8v8.4m5.4-8.4v8.4"/>',
  created:'<circle cx="9" cy="9" r="2.2"/>',
  skipped:'<path d="m4.5 12.5 8-7m-5 0h5v5"/>',
  canceled:'<path d="m5.3 12.7 7.4-7.4"/>',
  none:'<path d="M5.5 9h7"/>',
  play:'<path d="m6 4 7 5-7 5z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M6 4.5v9m6-9v9" stroke-width="2.6"/>',
  prev:'<path d="m11.5 4-5 5 5 5"/>',next:'<path d="m6.5 4 5 5-5 5"/>',
  filter:'<path d="M2.5 4.5h13m-10.8 4.5h8.6m-6.3 4.5h4"/>',
  chevron:'<path d="m5.5 7.5 3.5 3.5 3.5-3.5"/>'
};
const projectSymbols = {
  'core-api':'<path d="m6.3 4.8-3.9 4.2 3.9 4.2m5.4-8.4 3.9 4.2-3.9 4.2"/>',
  'web-console':'<rect x="2.2" y="3.2" width="13.6" height="11.6" rx="2"/><path d="M2.5 6.7h13m-10.1-2h.6"/>',
  'payment-gateway':'<rect x="2" y="4" width="14" height="10" rx="2"/><path d="M2.3 7.6h13.4M5 11h2.6"/>',
  'infra-config':'<path d="m9 2.5 6.6 3.4L9 9.4 2.4 5.9Zm-6.5 6.3L9 12.3l6.5-3.5M2.5 12.2 9 15.5l6.5-3.3"/>',
  'event-stream':'<path d="M2 9h2.8l2.1-5 3.6 10 2.6-7 1.2 2h1.7"/>',
  'mobile-app':'<rect x="4.5" y="1.8" width="9" height="14.4" rx="2"/><path d="M7.8 13.7h2.4"/>'
};
let sequence = 0;

function escape(value) {
  return String(value).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c]);
}
function clock(time,seconds=false) {
  return new Date(time+9*3_600_000).toISOString().slice(11,seconds?19:16);
}
function glyph(shape) {
  return `<svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`;
}
function statusAt(run,time) {
  if(!run)return 'empty';
  if(run.finishedAt && Date.parse(run.finishedAt)<=time)return run.status;
  return run.jobs.some(job=>job.startedAt && Date.parse(job.startedAt)<=time)?'running':'pending';
}
function cellAt(job,time,overall) {
  if(!job)return {state:'none',value:'—',title:'이 실행에 구성되지 않은 단계'};
  const started=job.startedAt?Date.parse(job.startedAt):null;
  let state='created',value='';
  if(started!==null && time>=started) {
    const elapsed=Math.max(0,Math.floor((time-started)/1000));
    const spent=Math.min(elapsed,job.duration);
    state=elapsed<job.duration||job.status==='running'?'running':job.status;
    value=`${Math.floor(spent/60)}:${String(spent%60).padStart(2,'0')}`;
  } else if(['failed','success','canceled'].includes(overall) && job.status==='skipped') {
    state='skipped';
  } else if(job.status==='pending') {
    state='pending';
  }
  return {state,value:value||statusNames[state],title:`${job.label} · ${statusNames[state]}${value?' · '+value:''}`};
}

function tracks(cells) {
  // A normalized coordinate space keeps packet routes and stage columns aligned at every size.
  const x=i=>125+250*i;
  let before=-1;
  const paths=[];
  cells.forEach((cell,i)=>{
    if(cell.state==='none')return;
    const start=before<0?0:x(before), finish=x(i);
    const mid=(start+finish)/2;
    const lift=cell.state==='running'?-5:cell.state==='failed'?6:0;
    const d=lift
      ? `M${start} 30 H${mid-32} L${mid-21} ${30+lift} H${mid+20} L${mid+31} 30 H${finish}`
      : `M${start} 30 H${finish}`;
    paths.push(`<path class="fl-link fl-s-${cell.state}" d="${d}"/>`);
    if(cell.state==='running')paths.push(`<path class="fl-packet" d="${d}" pathLength="100"/>`);
    before=i;
  });
  const nodes=cells.map((cell,i)=>`<span class="fl-stage fl-s-${cell.state}" title="${escape(cell.title)}" style="--fl-pos:${12.5+25*i}%">
    <span class="fl-node">${glyph(symbols[cell.state])}<span class="fl-duration">${escape(cell.value)}</span></span></span>`).join('');
  return `<svg class="fl-wires" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>${nodes}`;
}
function laneFrame(lane,time,override) {
  const eligible=lane.records.filter(record=>Date.parse(record.createdAt)<=time);
  const run=eligible.find(record=>record.id===override)||eligible[0];
  const overall=statusAt(run,time);
  const cells=stages.map(([stage])=>cellAt(run?.jobs.find(job=>job.stage===stage),time,overall));
  return {project:lane.project,eligible,run,overall,cells};
}
function drawLane({project,eligible,run,overall,cells},historical) {
  const id=escape(project.id),name=escape(project.name);
  const details=run?`data-detail="pipeline:${run.id}"${historical?' data-flow-historical="true"':''}`:'disabled';
  const title=escape(run?`${project.name} #${run.id} ${statusNames[overall]}. ${cells.map((c,i)=>stages[i][1]+' '+statusNames[c.state]).join(', ')}. 실행 상세 보기`:`${project.name} 이 시점에 실행 없음`);
  const picker=run?`<label class="fl-select-wrap"><select data-flow-select="${id}" aria-label="${name} 실행 선택">${eligible.map(r=>`<option value="${r.id}"${r.id===run.id?' selected':''}>#${r.id}</option>`).join('')}</select>${glyph(symbols.chevron)}</label>`:'<span class="fl-no-run">실행 없음</span>';
  const mark=projectSymbols[project.id]||projectSymbols['core-api'];
  const tint=/^#[0-9a-f]{6}$/i.test(project.color)?project.color:'#98b9da';
  return `<div class="fl-lane fl-row-${overall}"><div class="fl-project">
    <span class="fl-emblem" style="--fl-tint:${tint}">${glyph(mark)}</span>
    <div class="fl-project-id"><button type="button" class="fl-name" ${details} tabindex="-1" title="${title}">${name}</button>
    <div class="fl-runref">${picker}${run?`<small title="${escape(run.ref)}">${escape(run.ref)}</small>`:''}</div></div>
    </div><button type="button" class="fl-track" data-flow-project="${id}" ${details} aria-label="${title}">${tracks(cells)}</button></div>`;
}
function history(lanes,start,now) {
  const moments=new Set([start,now]);
  const bins=Array.from({length:60},()=>({count:0,failed:false}));
  for(const {records} of lanes)for(const run of records) {
    const edges=new Set([Date.parse(run.createdAt),Date.parse(run.finishedAt)]);
    for(const job of run.jobs)if(job.startedAt) {
      const begun=Date.parse(job.startedAt);
      edges.add(begun);
      if(job.status!=='running')edges.add(begun+job.duration*1000);
    }
    for(const time of edges)if(time>=start && time<=now) {
      moments.add(time);
      const bin=bins[Math.min(59,Math.floor((time-start)/30_000))];
      bin.count++;
      if(run.status==='failed' && time===Date.parse(run.finishedAt))bin.failed=true;
    }
  }
  const peak=Math.max(1,...bins.map(b=>b.count));
  return {times:[...moments].sort((a,b)=>a-b),bars:bins.map(bin=>
    `<i class="${bin.failed?'fl-bin-failed':''}" style="--fl-h:${bin.count?Math.round(18+82*bin.count/peak):8}%"></i>`).join('')};
}
export function mountFlow(container,data,projects) {
  const uid=`fl-${++sequence}`;
  const now=Date.parse(data.asOf),start=now-30*60_000;
  const lanes=projects.filter(p=>data.project==='all'||p.id===data.project).map(project=>{
    const all=data.pipelines.filter(run=>run.projectId===project.id).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
    const records=all.filter(run=>Date.parse(run.createdAt)>=start || !run.finishedAt || Date.parse(run.finishedAt)>=start);
    const previous=all.find(run=>Date.parse(run.createdAt)<start);
    if(previous && !records.includes(previous))records.push(previous);
    return {project,records};
  });
  const {times,bars}=history(lanes,start,now);
  const overrides=new Map();
  const board=document.createElement('section');
  board.className='fl-board';
  board.setAttribute('aria-labelledby',uid+'-title');
  board.innerHTML=`<header class="fl-head">
    <div class="fl-heading"><h2 id="${uid}-title">배포 흐름도</h2><p class="fl-subtitle">프로젝트별 최근 실행 · 경로를 눌러 작업 기록 보기</p></div>
    <div class="fl-filter" role="group" aria-label="표시할 실행"><button type="button" data-flow-filter="all" aria-pressed="true">전체 <b>${lanes.length}</b></button><button type="button" data-flow-filter="issue" aria-pressed="false" title="선택한 실행이 실패했거나 대기 중인 프로젝트">${glyph(symbols.filter)}문제 구간 <b></b></button></div>
    </header>
    <div class="fl-grid"><div class="fl-columns"><span class="fl-project-col">프로젝트</span>
    <div class="fl-stage-cols">${stages.map(([,name,mark])=>`<b>${icon(mark,16)}${name}</b>`).join('')}</div></div>
    <div class="fl-lanes"></div></div>
    <div class="fl-key" aria-label="경로 범례">${['success','running','failed','pending'].map(s=>`<span class="fl-s-${s}">${glyph(symbols[s])}${statusNames[s]}</span>`).join('')}</div>
    <div class="fl-playback">
      <div class="fl-buttons"><button type="button" data-flow-action="prev" aria-label="이전 이벤트" title="이전 이벤트">${glyph(symbols.prev)}</button><button type="button" class="fl-play" data-flow-action="play" aria-label="이벤트 순서로 재생" title="이벤트 순서로 재생">${glyph(symbols.play)}</button><button type="button" data-flow-action="next" aria-label="다음 이벤트" title="다음 이벤트">${glyph(symbols.next)}</button></div>
      <div class="fl-seek"><div class="fl-scope" title="막대 높이는 30초마다 집계한 상태 변경 횟수입니다. 붉은 막대는 실패가 발생한 구간입니다."><div class="fl-bins" aria-hidden="true">${bars}</div><input type="range" min="0" max="1800" step="1" value="1800" aria-label="최근 30분 조회 시각"></div><div class="fl-scale"><time>${clock(start)}</time><time>${clock(now)}</time></div></div>
      <div class="fl-timebox"><span>조회 시각 <small>KST</small></span><output id="${uid}-clock" aria-live="off"></output></div>
    </div>`;
  container.replaceChildren(board);
  const events=new AbortController();
  const options={signal:events.signal};
  const rows=board.querySelector('.fl-lanes');
  const range=board.querySelector('input[type=range]');
  const play=board.querySelector('.fl-play');
  const toggle=board.querySelector('[data-flow-filter="issue"]');
  let time=now, timer=null, onlyIssues=false;

  function playing(on) {
    if(timer!==null)clearInterval(timer);
    timer=on?setInterval(()=>advance(1),900):null;
    play.innerHTML=glyph(symbols[on?'pause':'play']);
    play.setAttribute('aria-label',on?'재생 일시 정지':'이벤트 순서로 재생');
    play.title=play.getAttribute('aria-label');
  }
  function draw() {
    const focused=document.activeElement;
    const focusId=rows.contains(focused)?focused.dataset.flowSelect||focused.dataset.flowProject:null;
    const wasSelect=focused?.hasAttribute('data-flow-select');
    const frames=lanes.map(lane=>laneFrame(lane,time,overrides.get(lane.project.id)));
    const issues=frames.filter(frame=>frame.overall==='failed'||frame.overall==='pending');
    toggle.querySelector('b').textContent=issues.length;
    toggle.setAttribute('aria-pressed',String(onlyIssues));
    board.querySelector('[data-flow-filter="all"]').setAttribute('aria-pressed',String(!onlyIssues));
    board.querySelector('.fl-timebox output').textContent=clock(time,true);
    range.value=String(Math.round((time-start)/1000));
    range.setAttribute('aria-valuetext',clock(time,true)+' 한국 표준시');
    range.style.setProperty('--fl-pct',`${100*(time-start)/(now-start)}%`);
    board.querySelector('[data-flow-action="prev"]').disabled=time<=start;
    board.querySelector('[data-flow-action="next"]').disabled=time>=now;
    rows.innerHTML=(onlyIssues?issues:frames).map(frame=>drawLane(frame,time<now)).join('')||
      `<p class="fl-empty">${icon('check',20)} 이 시각에 실패하거나 대기 중인 실행이 없습니다.</p>`;
    if(focusId) {
      const key=wasSelect?'flowSelect':'flowProject';
      const target=[...rows.querySelectorAll(wasSelect?'select':'.fl-track')].find(el=>el.dataset[key]===focusId);
      (target||toggle).focus({preventScroll:true});
    }
  }
  function advance(direction) {
    const moment=direction>0?times.find(t=>t>time):times.findLast(t=>t<time);
    if(moment!==undefined)time=moment;
    draw();
    if(time===now && direction>0)playing(false);
  }
  board.addEventListener('click',event=>{
    if(event.target.closest('[data-detail]')){playing(false);return;}
    const filter=event.target.closest('[data-flow-filter]');
    if(filter){playing(false);onlyIssues=filter.dataset.flowFilter==='issue';draw();return;}
    const action=event.target.closest('[data-flow-action]')?.dataset.flowAction;
    if(!action)return;
    if(action==='play') {
      if(timer!==null){playing(false);return;}
      if(time===now)time=start;
      overrides.clear();
      draw();
      playing(true);
    } else {
      playing(false);
      advance(action==='next'?1:-1);
    }
  },options);
  board.addEventListener('input',event=>{
    if(event.target!==range)return;
    playing(false);overrides.clear();time=start+Number(range.value)*1000;draw();
  },options);
  board.addEventListener('change',event=>{
    if(!event.target.matches('[data-flow-select]'))return;
    playing(false);overrides.set(event.target.dataset.flowSelect,Number(event.target.value));draw();
  },options);
  board.addEventListener('focusin',event=>{if(rows.contains(event.target)&&timer!==null)playing(false);},options);
  document.addEventListener('visibilitychange',()=>{if(document.hidden && timer!==null)playing(false);},options);
  const visibility=new IntersectionObserver(([entry])=>{
    board.toggleAttribute('data-offscreen',!entry.isIntersecting);
  });
  visibility.observe(board);
  draw();
  return ()=>{playing(false);visibility.disconnect();events.abort();};
}
