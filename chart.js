const minute = 60_000;
const windows = [[30, '30분'], [120, '2시간'], [360, '6시간']];
const names = {success:'성공', failed:'실패', running:'실행 중', pending:'대기', canceled:'취소'};
const palette = {success:'#297667', failed:'#b74735', running:'#245891', pending:'#866b37', canceled:'#758087'};
let sequence = 0;

function safe(value) {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
}
function kst(time) { return new Date(time + 9 * 60 * minute).toISOString().slice(11,16); }
function elapsed(seconds) {
  const mins = Math.floor(seconds / 60), secs = seconds % 60;
  return mins ? `${mins}분 ${secs}초` : `${secs}초`;
}
function sign(state) {
  const shapes = {
    success:'<path d="m2 4.1 1.5 1.5L6.5 2.4"/>',
    failed:'<path d="m2.4 2.4 3.2 3.2m0-3.2L2.4 5.6"/>',
    running:'<path d="m2.4 1.8 2.1 2.2-2.1 2.2m2.2-4.4L6.7 4 4.6 6.2"/>',
    pending:'<path d="M2.8 1.8v4.4m2.4-4.4v4.4"/>',
    canceled:'<path d="M1.9 4h4.2"/>'
  };
  return `<svg viewBox="0 0 8 8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[state] || shapes.canceled}</svg>`;
}
function legend(states) {
  return `<div class="ac-legend">${states.map(s=>`<span><i class="ac-symbol ac-${s}">${sign(s)}</i>${names[s]}</span>`).join('')}</div>`;
}

function intervals(data, projectList, length) {
  const end = Date.parse(data.asOf);
  const start = end - length * minute;
  const lanes = projectList.filter(p => data.project === 'all' || data.project === p.id).map(project => ({project, runs:[]}));
  const byId = new Map(lanes.map(l => [l.project.id,l]));
  for (const run of data.pipelines) {
    const lane = byId.get(run.projectId);
    if (!lane) continue;
    const created = Date.parse(run.createdAt);
    const finished = run.finishedAt ? Date.parse(run.finishedAt) : end;
    if (created > end || finished < start) continue;
    const jobs = run.jobs.filter(job => job.startedAt && job.duration > 0).map(job => ({
      stage:job.stage, label:job.label, duration:job.duration, start:Date.parse(job.startedAt), end:Date.parse(job.startedAt) + job.duration * 1000
    }));
    lane.runs.push({run,created,finished,jobs});
  }
  lanes.forEach(l => l.runs.sort((a,b) => a.created - b.created || a.run.id - b.run.id));
  return {start,end,lanes};
}

function geometry(item, start, end, width, minHit) {
  const px = time => Math.max(0,Math.min(width,(time-start)/(end-start)*width));
  const x = px(item.created), finish = px(item.finished);
  const band = Math.max(2,finish-x);
  const hit = Math.max(minHit,band);
  const hitX = Math.max(0,Math.min(width-hit,x-(hit-band)/2));
  return {band,hit,hitX,offset:Math.max(0,Math.min(width-band,x)-hitX)};
}

// Separate actual activity as well as the larger transparent touch targets for short runs.
function tracksFor(items, start, end, width, minHit) {
  const trackEnds = [];
  for (const item of items) {
    item.box = geometry(item,start,end,width,minHit);
    let track = trackEnds.findIndex(right => right + 2 <= item.box.hitX);
    if (track < 0) track = trackEnds.length;
    trackEnds[track] = item.box.hitX + item.box.hit;
    item.track = track;
  }
  return Math.max(1,trackEnds.length);
}

function bar(item, start, end, spacing, active) {
  const {run,created,finished,jobs,track,box} = item;
  const left = Math.max(start,created), right = Math.min(end,finished);
  const px = box.band;
  const cuts = jobs.slice(1).filter(job => job.start > left && job.start < right);
  const jobSlices = jobs.filter(job=>job.end>left && job.start<right).map(job=>{
    const startPct=100*(Math.max(left,job.start)-left)/(right-left);
    const endPct=100*(Math.min(right,job.end)-left)/(right-left);
    const label=`#${run.id} · ${job.label} · ${elapsed(job.duration)} · ${kst(job.start)}–${kst(job.end)} KST`;
    return `<span class="ac-stage" style="left:${startPct}%;width:${endPct-startPct}%" title="${safe(label)}"></span>`;
  }).join('');
  const marker = px > 14 ? `<i>${sign(run.status)}</i>` : '';
  const time = `${kst(created)}~${kst(finished)}`;
  const tooltip = `#${run.id} · ${run.projectName} · ${names[run.status]} · ${time} KST · ${run.title}`;
  return `<button type="button" class="ac-run ac-${safe(run.status)}${active ? ' is-current' : ''}" data-run="${run.id}"
    data-detail="pipeline:${run.id}" style="left:${box.hitX}px;width:${box.hit}px;height:${spacing}px;top:${track*spacing}px"
    tabindex="${active?0:-1}" title="${safe(tooltip)}" aria-label="${safe(tooltip)} 상세 보기">
    <span class="ac-run-band" style="width:${box.band}px;margin-left:${box.offset}px">${jobSlices}${cuts.map(job=>`<b style="left:${100*(job.start-left)/(right-left)}%"></b>`).join('')}${marker}${px > 82 ? `<span class="ac-run-id">#${run.id}</span>` : ''}</span></button>`;
}

function trendMax(points) {
  const max = Math.max(1,...points.map(p=>p.success + p.failed));
  const rough = max / 4;
  const exp = Math.pow(10,Math.floor(Math.log10(rough)));
  const step = [1,2,2.5,5,10].find(x => x * exp >= rough);
  return Math.ceil(step * exp) * 4;
}

export function mountActivity(container, data, projects) {
  const id = `run-history-${++sequence}`;
  const panel = document.createElement('section');
  panel.className = 'ac-history';
  panel.setAttribute('aria-labelledby', `${id}-title`);
  container.replaceChildren(panel);
  let mode = 'timeline', zoom = 30, activeId = null, pointIndex = Math.max(0,data.series.length - 1);
  let visible, runs = new Map(), trendGeometry, layoutWidth;
  const signal = new AbortController();
  panel.innerHTML = `<header class="ac-heading"><h2 id="${id}-title">파이프라인 실행 기록</h2>
    <div class="ac-tabs" role="tablist" aria-label="실행 기록 보기">${[['timeline','타임라인'],['trend','기간 추이']].map(([key,text]) =>
    `<button type="button" id="${id}-${key}" role="tab" data-tab="${key}" aria-controls="${id}-body">${text}</button>`).join('')}</div></header>
    <div class="ac-body" id="${id}-body" role="tabpanel"></div>`;
  const body = panel.querySelector('.ac-body');

  function readRun(item) {
    const slot = body.querySelector('.ac-readout');
    if (!slot) return;
    if (!item) { slot.textContent = '이 시간대에 실행된 파이프라인이 없습니다.'; return; }
    const {run,created,finished} = item;
    const seconds = run.status === 'pending' ? Math.round((finished-created)/1000) : run.duration;
    const duration = run.status === 'pending' ? `대기 ${elapsed(seconds)}` : elapsed(seconds);
    slot.innerHTML = `<span class="ac-chosen"><i class="ac-symbol ac-${run.status}">${sign(run.status)}</i><b>#${run.id}</b></span>
      <span class="ac-run-title">${safe(run.title)}</span><span class="ac-read-time">${kst(created)}–${kst(finished)}<i>·</i>${duration}</span>
      <button class="ac-detail" type="button" data-detail="pipeline:${run.id}" aria-label="파이프라인 ${run.id} 상세 보기">상세 보기 <span aria-hidden="true">›</span></button>`;
  }

  function activate(runId) {
    const item = runs.get(Number(runId));
    if (!item || activeId === item.run.id) return;
    const old = body.querySelector('.ac-run.is-current');
    if (old) {old.classList.remove('is-current'); old.tabIndex = -1;}
    activeId = item.run.id;
    const button = body.querySelector(`[data-run="${activeId}"]`);
    button.classList.add('is-current');button.tabIndex = 0;
    readRun(item);
  }

  function drawLanes() {
    const track = body.querySelector('.ac-lane-track');
    if (!track) return;
    const width = track.getBoundingClientRect().width || 490;
    const compact = window.matchMedia('(max-width: 600px), (pointer: coarse)').matches;
    const spacing = compact ? 25 : 22;
    const minHit = compact ? 26 : 23;
    const focusRun = document.activeElement?.dataset?.run;
    const {start,end,lanes} = visible;
    const tickCount = width < 270 ? 3 : width < 600 ? 4 : 7;
    const axis = body.querySelector('.ac-axis-track');
    axis.innerHTML = Array.from({length:tickCount}, (_,i) => {
      const fraction = i/(tickCount-1);
      return `<time style="left:${fraction*100}%" class="${i === 0 ? 'ac-first' : i === tickCount-1 ? 'ac-last' : ''}">${kst(start+(end-start)*fraction)}</time>`;
    }).join('');
    // All ticks align against the same clock percentages used to position every run.
    const lines = Array.from({length:tickCount}, (_,i) => `<i class="ac-gridline${i===tickCount-1?' ac-limit':''}" style="left:${100*i/(tickCount-1)}%"></i>`).join('');
    body.querySelectorAll('.ac-lane-track').forEach((target,i) => {
      const lane = lanes[i];
      const count = tracksFor(lane.runs,start,end,width,minHit);
      target.style.setProperty('--ac-lane-height',`${Math.max(34,6+spacing*count)}px`);
      target.innerHTML = `<div class="ac-gridlines">${lines}</div><div class="ac-intervals" style="height:${count*spacing}px">
        ${lane.runs.map(item=>bar(item,start,end,spacing,item.run.id===activeId)).join('')}</div>`;
    });
    if (focusRun) body.querySelector(`[data-run="${focusRun}"]`)?.focus({preventScroll:true});
  }

  function timeline() {
    visible = intervals(data,projects,zoom);
    runs = new Map(visible.lanes.flatMap(l=> l.runs.map(item=>[item.run.id,item])));
    if (!runs.has(activeId)) {
      const ordered = [...runs.values()].sort((a,b)=>b.created-a.created);
      activeId = ordered[0]?.run.id ?? null;
    }
    const states = ['success','running','failed','pending'];
    if ([...runs.values()].some(item => item.run.status === 'canceled')) states.push('canceled');
    body.innerHTML = `<div class="ac-controls"><div class="ac-window" role="group" aria-label="표시할 시간 범위">
      ${windows.map(([n,text])=>`<button type="button" data-minutes="${n}" aria-pressed="${n===zoom}">${text}</button>`).join('')}</div>
      ${legend(states)}</div>
      <div class="ac-timeline" role="group" aria-label="프로젝트별 실행 타임라인. 좌우 방향키로 같은 프로젝트의 실행을, 위아래 방향키로 프로젝트를 선택한 뒤 Enter로 상세 정보를 엽니다.">
      <div class="ac-axis"><span>프로젝트 <small>KST</small></span><div class="ac-axis-track"></div></div>
      ${visible.lanes.map(({project})=>`<div class="ac-lane"><div class="ac-lane-name" title="${safe(project.name)}">${safe(project.name)}</div><div class="ac-lane-track"></div></div>`).join('')}</div>
      <div class="ac-readout"></div>`;
    drawLanes();
    readRun(runs.get(activeId));
  }

  function inspectPoint(index) {
    pointIndex = Math.max(0,Math.min(data.series.length-1,index));
    const p = data.series[pointIndex], geometry=trendGeometry;
    if (!p || !geometry) return;
    const read = body.querySelector('.ac-series-read');
    const name = data.period === 1 ? `${p.date} ${p.label} KST` : p.date;
    read.innerHTML = `<b>${safe(name)}</b><span>성공 <strong>${p.success}건</strong></span><span>실패 <strong>${p.failed}건</strong></span>`;
    const box = body.querySelector('.ac-trend-plot');
    box.setAttribute('aria-valuenow',String(pointIndex+1));
    box.setAttribute('aria-valuetext',`${name}, 성공 ${p.success}건, 실패 ${p.failed}건`);
    const cursor = box.querySelector('.ac-cursor');
    cursor.setAttribute('x',String(geometry.left+pointIndex*geometry.step+1));
  }

  function drawTrend() {
    const box = body.querySelector('.ac-trend-plot');
    if (!box || !data.series.length) return;
    const width = Math.max(160,box.clientWidth || 650),height = 202;
    const left = 28, right = width-3, top=10,bottom=height-23;
    const points=data.series, n=points.length, ymax=trendMax(points), step=(right-left)/n;
    trendGeometry={left,step};
    const y=value=>bottom-value/ymax*(bottom-top);
    let grid='';
    for(let i=0;i<=4;i++) {
      const value=ymax*i/4;
      grid+=`<line x1="${left}" x2="${right}" y1="${y(value)}" y2="${y(value)}" stroke="#dce2e3" ${i?'stroke-dasharray="2 4"':''}/>
        <text class="ac-svg-axis" x="${left-6}" y="${y(value)+3}" text-anchor="end">${value}</text>`;
    }
    const maxTicks=Math.max(2,Math.min(8,Math.floor((right-left)/58)));
    const ticks=new Set(Array.from({length:Math.min(n,maxTicks)},(_,i)=>Math.round(i*(n-1)/Math.max(1,Math.min(n,maxTicks)-1))));
    const bw=Math.max(2,Math.min(31,step*.58));
    const columns=points.map((p,i)=>{
      const x=left+(i+.5)*step, split=y(p.success), sum=y(p.success+p.failed);
      return `<rect x="${x-bw/2}" y="${split}" width="${bw}" height="${bottom-split}" fill="#297667"/>
        <rect x="${x-bw/2}" y="${sum}" width="${bw}" height="${split-sum}" fill="url(#${id}-fail-hatch)"/>
        ${ticks.has(i)?`<text class="ac-svg-axis" x="${i===0?left:i===n-1?right:x}" y="${height-3}" text-anchor="${i===0?'start':i===n-1?'end':'middle'}">${safe(p.label)}</text>`:''}`;
    }).join('');
    box.innerHTML=`<svg aria-hidden="true" viewBox="0 0 ${width} ${height}">
    <defs><pattern id="${id}-fail-hatch" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#b74735"/><path d="m-1 1 2-2m-1 6 6-6m-1 6 2-2" stroke="#fff" stroke-opacity=".6" stroke-width="1"/></pattern></defs>
    <rect class="ac-cursor" y="${top}" height="${bottom-top}" width="${Math.max(1,step-2)}" fill="#e9eff2"/>
    ${grid}${columns}</svg>`;
    inspectPoint(pointIndex);
  }

  function trend() {
    body.innerHTML=`<div class="ac-controls"><span class="ac-unit">${data.period===1?'시간별':'일별'} 실행 건수</span>${legend(['success','failed'])}</div>
      ${data.series.length?`<div class="ac-trend-plot" role="slider" aria-label="기간 추이. 좌우 방향키로 구간별 건수를 확인하세요." aria-valuemin="1" aria-valuemax="${data.series.length}" tabindex="0"></div><div class="ac-series-read"></div>`:'<div class="ac-readout">이 기간에 표시할 기록이 없습니다.</div>'}`;
    drawTrend();
  }

  function render() {
    for (const tab of panel.querySelectorAll('[data-tab]')) {
      const chosen=tab.dataset.tab===mode;
      tab.setAttribute('aria-selected',String(chosen));tab.tabIndex=chosen?0:-1;
    }
    body.setAttribute('aria-labelledby',`${id}-${mode}`);
    if (mode==='timeline') timeline(); else trend();
    layoutWidth=panel.getBoundingClientRect().width;
  }

  function moveRun(button,key) {
    const {lanes} = visible;
    const here = runs.get(Number(button.dataset.run));
    const li=lanes.findIndex(l=>l.project.id===here.run.projectId);
    const items = lanes[li].runs;
    const idx=items.indexOf(here);
    if (key==='Home') return items[0];
    if (key==='End') return items.at(-1);
    if (key==='ArrowLeft' || key==='ArrowRight') return items[Math.min(items.length-1,Math.max(0,idx+(key==='ArrowRight'?1:-1)))];
    if (key==='ArrowDown' || key==='ArrowUp') {
      for (let i=li+(key==='ArrowDown'?1:-1);i>=0 && i<lanes.length;i+=key==='ArrowDown'?1:-1) {
        if (lanes[i].runs.length) return lanes[i].runs.reduce((closest,p)=> Math.abs(p.created-here.created)<Math.abs(closest.created-here.created)?p:closest);
      }
    }
  }
  const on = (name,fn)=>panel.addEventListener(name,fn,{signal:signal.signal});
  on('click',event=>{
    const tab=event.target.closest('[data-tab]');
    const windowButton=event.target.closest('[data-minutes]');
    if (tab && tab.dataset.tab!==mode) {mode=tab.dataset.tab;render();return;}
    if (windowButton && Number(windowButton.dataset.minutes)!==zoom) {
      zoom=Number(windowButton.dataset.minutes);render();body.querySelector(`[data-minutes="${zoom}"]`).focus();
    }
  });
  on('focusin',event=>{const b=event.target.closest('[data-run]');if (b) activate(b.dataset.run);});
  on('pointerover',event=>{
    const b=event.target.closest('[data-run]');
    if (b && !body.querySelector('.ac-run:focus')) activate(b.dataset.run);
  });
  const inspectTrendPointer = event=>{
    const plot=event.target.closest('.ac-trend-plot');
    if (plot && trendGeometry) inspectPoint(Math.floor((event.clientX-plot.getBoundingClientRect().left-trendGeometry.left)/trendGeometry.step));
  };
  on('pointermove',inspectTrendPointer);
  on('pointerdown',inspectTrendPointer);
  on('keydown',event=>{
    const btn=event.target;
    if(btn.matches('[data-tab]') && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
      event.preventDefault();mode=event.key==='Home'?'timeline':event.key==='End'?'trend':mode==='timeline'?'trend':'timeline';
      render();panel.querySelector(`[data-tab="${mode}"]`).focus();return;
    }
    if(btn.matches('[data-run]') && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) {
      event.preventDefault();
      const next=moveRun(btn,event.key);
      if(next) body.querySelector(`[data-run="${next.run.id}"]`).focus({preventScroll:true});
    }
    if(btn.matches('.ac-trend-plot')) {
      const indices={ArrowLeft:pointIndex-1,ArrowRight:pointIndex+1,Home:0,End:data.series.length-1};
      if(event.key in indices) {event.preventDefault();inspectPoint(indices[event.key]);}
    }
  });
  render();
  const observer=new ResizeObserver(entries=>{
    const newWidth=panel.getBoundingClientRect().width;
    if(!panel.isConnected || Math.abs(newWidth-layoutWidth)<1) return;
    layoutWidth=newWidth;
    if(mode==='timeline')drawLanes();else drawTrend();
  });
  observer.observe(panel);
  return ()=>{signal.abort();observer.disconnect();};
}
