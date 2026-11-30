const stages=[['validate','검증'],['test','테스트'],['build','빌드'],['deploy','배포']];
const label={success:'성공',running:'실행 중',failed:'실패',pending:'대기',created:'예정',skipped:'건너뜀',canceled:'취소',none:'단계 없음',empty:'실행 없음'};
const color={success:'#72dec1',running:'#92a9ff',failed:'#ff897d',pending:'#ebc67c',created:'#6d7f98',canceled:'#a1acbc',skipped:'#65758b',none:'#4e5e71',empty:'#4e5e71'};
const paths={
  success:'<path d="m5.5 10 3 3 6-6"/>',
  running:'<path d="m7 6 4 4-4 4m4-8 4 4-4 4"/>',
  failed:'<path d="m7 7 6 6m0-6-6 6"/>',
  pending:'<path d="M8 6.5v7m4-7v7"/>',
  created:'<circle cx="10" cy="10" r="1.5" fill="currentColor" stroke="none"/>',
  skipped:'<path d="m6 13 7-6m1 0v6"/>',
  canceled:'<path d="M6.5 10h7"/>',
  none:'<path d="M7 10h6"/>',
  empty:'<path d="M7 10h6"/>'
};
const controlIcons={
  prev:'<path d="m12 4-6 5 6 5"/>',next:'<path d="m6 4 6 5-6 5"/>',
  play:'<path d="m6 3.5 8 5.5-8 5.5z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M6 4v10m6-10v10" stroke-width="2.5"/>'
};
let instance=0;
function esc(v) {
  return String(v).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c]);
}
function clock(t, seconds=false) {
  return new Date(t+9*3_600_000).toISOString().slice(11,seconds?19:16);
}
function duration(sec) {
  return `${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`;
}
function svg(content,view='0 0 20 20') {
  return `<svg aria-hidden="true" viewBox="${view}" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;
}
function glyph(state) { return svg(paths[state]||paths.none); }
function toolIcon(key) {return svg(controlIcons[key],'0 0 18 18');}
function stateAt(run,time) {
  if(!run) return 'empty';
  if(run.finishedAt && Date.parse(run.finishedAt)<=time) return run.status;
  return run.jobs.some(j=>j.startedAt && Date.parse(j.startedAt)<=time)?'running':'pending';
}
function stageAt(job,time,runState) {
  if(!job)return {state:'none',value:'',title:'이 실행에 구성되지 않은 단계'};
  const started=job.startedAt?Date.parse(job.startedAt):null;
  const terminal=['success','failed','canceled'].includes(runState);
  let state;
  let seconds=0;
  if(started===null || started>time) {
    if(terminal && job.status==='skipped')state='skipped';
    else if(job.status==='pending')state='pending';
    else state='created';
  } else {
    const elapsed=Math.max(0,Math.floor((time-started)/1000));
    seconds=Math.min(job.duration,elapsed);
    state=elapsed<job.duration || job.status==='running'?'running':job.status;
  }
  const value=started!==null && started<=time ? duration(seconds) : (state==='skipped'?'건너뜀':state==='pending'?'대기':'');
  const title=`${job.label} · ${label[state]}${value && value!==label[state]?` · ${value}`:''}`;
  return {state,value,title};
}

// Each connector follows one real adjacency in the run. Unconfigured deployment stages have no track.
function trackDrawing(cells) {
  const x=i=>125+i*250;
  const y=state=>state==='success'?18:state==='failed'?30:state==='running'?23:26;
  const tail=last=>Math.min(997,x(last)+75);
  const enabled=cells.map((c,i)=>c.state!=='none'?i:-1).filter(i=>i>=0);
  let lines='';
  enabled.forEach((i,position)=>{
    const cell=cells[i],h=y(cell.state),before=enabled[position-1];
    const px=before===undefined?0:x(before),py=before===undefined?26:y(cells[before].state);
    const mid=(px+x(i))/2;
    const solid=['success','failed','running','canceled'].includes(cell.state);
    const waiting=cell.state==='pending';
    const d=`M${px},${py} H${mid-32} C${mid-13},${py} ${mid-13},${h} ${mid+6},${h} H${x(i)}`;
    const stroke=solid?color[cell.state]:waiting?color.pending:color.created;
    lines+=`<path d="${d}" class="fl-rail-line" stroke="${stroke}" stroke-opacity="${solid?'.77':'.68'}" stroke-width="${solid?'2':'1.2'}" ${solid?'':'stroke-dasharray="3 5"'}/>`;
    if(cell.state==='running')lines+=`<path d="${d}" class="fl-current-line" stroke="#c0caff" stroke-width="2" stroke-dasharray="7 110"/>`;
  });
  if(enabled.length) {
    const li=enabled.at(-1),s=cells[li].state;
    lines+=`<path class="fl-rail-line" d="M${x(li)},${y(s)}H${tail(li)}" stroke="${color[s]}" stroke-opacity=".65" stroke-dasharray="${s==='success'?'0':'2 3'}"/>`;
  }
  const metrics=cells.map((cell,i)=>`<span class="fl-stage fl-s-${cell.state}" style="--fl-x:${12.5+i*25}%;--fl-y:${y(cell.state)}px;--fl-s:${color[cell.state]}" title="${esc(cell.title)}">
    <span class="fl-node">${glyph(cell.state)}</span>${cell.value?`<span class="fl-duration">${esc(cell.value)}</span>`:''}</span>`).join('');
  return `<svg class="fl-wires" viewBox="0 0 1000 52" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${metrics}`;
}

export function mountFlow(container,data,projects) {
  const uid=`fl-${++instance}`;
  const now=Date.parse(data.asOf),start=now-30*60_000;
  const lanes=projects.filter(p=>data.project==='all'||p.id===data.project).map(project=>{
    const records=data.pipelines.filter(run=>run.projectId===project.id).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
    const inRange=records.filter(run=>Date.parse(run.createdAt)>=start || (!run.finishedAt || Date.parse(run.finishedAt)>=start));
    // Include the preceding last-known run so the first frame is a faithful snapshot.
    const baseline=records.find(run=>Date.parse(run.createdAt)<start);
    if(baseline && !inRange.includes(baseline))inRange.push(baseline);
    return {project,records:inRange};
  });
  const events=new Set([start,now]);
  for(const {records} of lanes)for(const run of records) {
    const dates=[Date.parse(run.createdAt),Date.parse(run.finishedAt)];
    for(const job of run.jobs)if(job.startedAt) {
      const t=Date.parse(job.startedAt);
      dates.push(t);
      if(job.status!=='running')dates.push(t+job.duration*1000);
    }
    for(const t of dates)if(t>=start && t<=now)events.add(t);
  }
  const times=[...events].sort((a,b)=>a-b);
  const overrides=new Map();
  let time=now,timer=null;
  const board=document.createElement('section');
  board.className='fl-board';
  board.setAttribute('aria-labelledby',`${uid}-title`);
  container.replaceChildren(board);
  const signal=new AbortController();
  const keyMark=svg('<path d="M2 14h4l4-8h8M11 14h3l2-4h2"/><circle cx="2" cy="14" r="1"/><circle cx="18" cy="6" r="1"/>');
  board.innerHTML=`<header class="fl-head"><div class="fl-heading"><span class="fl-mark">${keyMark}</span><h2 id="${uid}-title">배포 흐름</h2></div>
    <p class="fl-subtitle">프로젝트별 최근 실행 · 흐름선을 눌러 상세 기록을 확인하세요.</p>
    <div class="fl-legend" aria-label="단계 상태">${['success','running','failed','pending'].map(s=>`<span style="--fl-s:${color[s]}"><i>${glyph(s)}</i>${label[s]}</span>`).join('')}</div></header>
    <div class="fl-grid"><div class="fl-columns"><span class="fl-project-col">프로젝트 <i>/</i> 실행</span>
      <div class="fl-stage-cols">${stages.map(([,name])=>`<b>${name}</b>`).join('')}</div></div>
      <div class="fl-lanes"></div></div>
    <div class="fl-playback"><div class="fl-timebox"><span>조회 시각</span><output id="${uid}-clock"></output><small>KST</small></div>
      <div class="fl-seek"><input type="range" min="0" max="1800" step="1" value="1800" aria-label="최근 30분 조회 시각" aria-describedby="${uid}-clock"><div><time>${clock(start)}</time><time>${clock(now)}</time></div></div>
      <div class="fl-buttons"><button type="button" data-flow-action="prev" aria-label="이전 이벤트" title="이전 이벤트">${toolIcon('prev')}</button><button type="button" class="fl-play" data-flow-action="play" aria-label="이벤트 순서로 재생" title="이벤트 순서로 재생">${toolIcon('play')}</button><button type="button" data-flow-action="next" aria-label="다음 이벤트" title="다음 이벤트">${toolIcon('next')}</button></div></div>`;
  const rows=board.querySelector('.fl-lanes');
  const range=board.querySelector('input[type=range]');
  const play=board.querySelector('.fl-play');
  const updateButtons=()=>{
    play.innerHTML=toolIcon(timer?'pause':'play');
    play.setAttribute('aria-label',timer?'재생 일시 정지':'이벤트 순서로 재생');
    play.title=timer?'재생 일시 정지':'이벤트 순서로 재생';
  };
  function stop() {if(timer){clearInterval(timer);timer=null;} updateButtons();}

  function draw() {
    const focused=document.activeElement;
    const restore=rows.contains(focused)?focused?.getAttribute('data-flow-select') || focused?.getAttribute('data-flow-project'):null;
    const wasSelect=!!focused?.hasAttribute('data-flow-select');
    board.querySelector('.fl-timebox output').textContent=clock(time,true);
    range.value=String(Math.round((time-start)/1000));
    range.setAttribute('aria-valuetext',`${clock(time,true)} 한국 표준시`);
    range.style.setProperty('--fl-pct',`${100*(time-start)/(now-start)}%`);
    board.querySelector('[data-flow-action="prev"]').disabled=time<=start;
    board.querySelector('[data-flow-action="next"]').disabled=time>=now;
    rows.innerHTML=lanes.map(({project,records})=>{
      const eligible=records.filter(r=>Date.parse(r.createdAt)<=time);
      const chosen=eligible.find(r=>r.id===overrides.get(project.id))||eligible[0];
      const overall=stateAt(chosen,time);
      const cells=stages.map(([stage])=>stageAt(chosen?.jobs.find(j=>j.stage===stage),time,overall));
      const stageIndex=cells.findIndex(cell=>cell.state===overall);
      const stageName=stageIndex>=0?stages[stageIndex][1]:'';
      const brief=overall==='success'?'완료':stageName && ['running','failed','pending'].includes(overall)?
        `${stageName} ${overall==='running'?'중':label[overall]}`:label[overall];
      const text=chosen?`${project.name} #${chosen.id} ${label[overall]}. ${cells.map((c,i)=>`${stages[i][1]} ${label[c.state]}`).join(', ')}. 실행 상세 보기`:`${project.name} 이 시점의 실행 없음`;
      const projectName=esc(project.name),projectId=esc(project.id);
      const dropdown=chosen?`<label class="fl-select-wrap"><select data-flow-select="${projectId}" aria-label="${projectName} 실행 선택" title="이 시점의 다른 실행 선택">
          ${eligible.map(r=>`<option value="${r.id}"${r.id===chosen.id?' selected':''}>#${r.id}</option>`).join('')}</select>${svg('<path d="m6 8 4 4 4-4"/>')}</label>`:'<span class="fl-no-run">실행 없음</span>';
      const attrs=chosen?`data-detail="pipeline:${chosen.id}"${time<now?' data-flow-historical="true"':''}`:'disabled';
      return `<div class="fl-lane"><div class="fl-project"><div class="fl-project-id"><button type="button" class="fl-name" ${attrs} tabindex="-1" title="${esc(text)}">${projectName}</button>
        <div class="fl-runref">${dropdown}<small>${chosen?esc(chosen.ref):''}</small></div></div><span class="fl-brief fl-brief-${overall}">${brief}</span></div>
        <button type="button" class="fl-track" data-flow-project="${projectId}" ${attrs} aria-label="${esc(text)}">${trackDrawing(cells)}</button></div>`;
    }).join('');
    if(restore)Array.from(rows.querySelectorAll(wasSelect?'select':'.fl-track')).find(el=>el.getAttribute(wasSelect?'data-flow-select':'data-flow-project')===restore)?.focus({preventScroll:true});
  }
  function advance(direction) {
    const n=direction>0?times.find(t=>t>time):times.findLast(t=>t<time);
    if(n!==undefined)time=n;
    draw();
    if(time===now && direction>0)stop();
  }
  board.addEventListener('click',e=>{
    if(e.target.closest('[data-detail]')) {stop();return;}
    const action=e.target.closest('[data-flow-action]')?.dataset.flowAction;
    if(!action) return;
    if(action==='play') {
      if(timer){stop();return;}
      if(time===now)time=start;
      overrides.clear();draw();
      timer=setInterval(()=>advance(1),900);
      updateButtons();
    } else {stop();advance(action==='next'?1:-1);}
  },{signal:signal.signal});
  board.addEventListener('input',e=>{
    if(e.target!==range)return;
    stop();overrides.clear();time=start+Number(range.value)*1000;draw();
  },{signal:signal.signal});
  board.addEventListener('change',e=>{
    if(!e.target.matches('[data-flow-select]'))return;
    stop();overrides.set(e.target.dataset.flowSelect,Number(e.target.value));draw();
  },{signal:signal.signal});
  board.addEventListener('focusin',e=>{if(rows.contains(e.target)&&timer)stop();},{signal:signal.signal});
  draw();
  return ()=>{stop();signal.abort();};
}
