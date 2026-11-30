// Time runs left to right. Depth separates projects. All modes share the same buckets.
const kstKey=(stamp,hourly)=>new Date(Date.parse(stamp)+32_400_000).toISOString().slice(0,hourly?13:10);
const escape=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
let chartSequence=0;

function collect(data,projects) {
  const hourly=data.period===1;
  const groupSize=Math.ceil(data.series.length/12);
  const snapshotClock=new Date(Date.parse(data.asOf)+32_400_000).toISOString().slice(11,16);
  const bands=[];
  const groupFor=new Map();
  data.series.forEach((point,index)=>{
    const slot=Math.floor(index/groupSize);
    groupFor.set(hourly?point.date+'T'+point.label.slice(0,2):point.date,slot);
    if(!bands[slot])bands[slot]={from:point.label,to:point.label};
    if(hourly) {
      const hour=Number(point.label.slice(0,2))+1;
      const end=String(hour).padStart(2,'0')+':00';
      bands[slot].to=end>snapshotClock?snapshotClock:end;
    } else {
      bands[slot].to=point.label;
    }
  });
  const lanes=projects.filter(p=>data.project==='all'||p.id===data.project).map(project=>({
    project,color:/^#[0-9a-f]{6}$/i.test(project.color)?project.color:'#7dcfef',buckets:bands.map(()=>[])
  }));
  const byId=new Map(lanes.map(lane=>[lane.project.id,lane]));
  for(const run of data.pipelines) {
    const slot=groupFor.get(kstKey(run.createdAt,hourly));
    if(slot!==undefined)byId.get(run.projectId)?.buckets[slot].push(run);
  }
  return {lanes,bands};
}
function periodLabel(band) {return band.from===band.to?band.from:band.from+'–'+band.to;}
function mix(hex,other,amount) {
  const channels=[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*(1-amount)+parseInt(other.slice(i,i+2),16)*amount));
  return '#'+channels.map(v=>v.toString(16).padStart(2,'0')).join('');
}
function pigments(lane,id) {
  const ice=mix(lane.color,'#89e5f1',.36);
  const gradient=(face,stops)=>`<linearGradient id="${id}-${face}" x1="0" y1="0" x2="${face==='top'?'1':'0'}" y2="1">${stops.map(([offset,color])=>`<stop offset="${offset}" stop-color="${color}"/>`).join('')}</linearGradient>`;
  return gradient('front',[[0,mix(ice,'#e8ffff',.22)],[.09,mix(ice,'#17384a',.16)],[1,mix(ice,'#0a1728',.75)]])+
    gradient('side',[[0,mix(ice,'#172b42',.45)],[1,mix(ice,'#07111e',.84)]])+
    gradient('top',[[0,mix(ice,'#f4fffa',.52)],[1,mix(ice,'#6eacca',.21)]]);
}
const coordinates=points=>points.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ');
const polygon=(corners,fill,cls)=>`<polygon points="${coordinates(corners)}" fill="${fill}" class="${cls}"/>`;
const line=(a,b)=>`<polyline points="${coordinates([a,b])}"/>`;
function scaleFor(peak) {
  const half=Math.max(1,peak/2);
  const unit=10**Math.floor(Math.log10(half));
  const step=Math.max(1,Math.ceil(unit*[1,2,2.5,5,10].find(s=>unit*s>=half)));
  return Math.max(step,Math.ceil(peak/step)*step);
}
function surface(lanes,bands,peak,uid) {
  const depth=lanes.length, width=bands.length;
  const dx=314/width,dz=16,dy=10,tilt=14/width,ceiling=scaleFor(peak);
  const project=(t,z,h=0)=>[t*dx-z*dz,z*dy+t*tilt-h];
  const back=project(0,0),front=project(0,depth);
  let floor=polygon([back,project(width,0),project(width,depth),front],'var(--vol-plane)','floor-face');
  for(let j=0;j<=depth;j++)floor+=line(project(0,j),project(width,j));
  for(let i=0;i<=width;i++)floor+=line(project(i,0),project(i,depth));
  const axisX=front[0]-8;
  let axes=line([axisX,front[1]+1],[axisX,front[1]-66]);
  const levels=ceiling%2===0?[0,ceiling/2,ceiling]:[0,ceiling];
  levels.forEach(tick=>{
    const y=front[1]-tick/ceiling*66;
    axes+=line([axisX-4,y],[axisX,y])+`<text x="${axisX-6}" y="${y}" dominant-baseline="middle" text-anchor="end">${tick}</text>`;
  });
  axes+=`<text x="${axisX}" y="${front[1]-77}" text-anchor="end">건</text>`;
  const dates=width>1?[[0,bands[0].from],[width,bands.at(-1).to]]:[[0,bands[0].from]];
  dates.forEach(([slot,label])=>{
    const [x,y]=project(slot,depth);
    axes+=line([x,y+2],[x,y+6])+`<text class="volume-date" x="${x}" y="${y+20}" text-anchor="${slot?'end':'start'}">${escape(label)}</text>`;
  });
  let bars='',topBound=front[1]-96;
  for(let j=0;j<depth;j++)for(let i=0;i<width;i++) {
    const lane=lanes[j],count=lane.buckets[i].length,h=count/ceiling*66;
    const id=uid+'-lane-'+j;
    const corners=[[i+.17,j+.14],[i+.82,j+.14],[i+.82,j+.86],[i+.17,j+.86]];
    const bottom=corners.map(([a,b])=>project(a,b)),top=corners.map(([a,b])=>project(a,b,h));
    const center=project(i+.5,j+.5,h);
    topBound=Math.min(topBound,center[1]-33);
    const faces=count
      ? polygon([top[3],top[2],bottom[2],bottom[3]],'url(#'+id+'-front)','pillar-front')+
        polygon([top[1],top[2],bottom[2],bottom[1]],'url(#'+id+'-side)','pillar-side')+
        polygon(top,'url(#'+id+'-top)','pillar-cap')
      : polygon(top,'var(--vol-empty)','pillar-cap');
    const label=lane.project.name+' '+periodLabel(bands[i])+', 실행 '+count+'건, 기록 열기';
    bars+=`<g role="button" tabindex="-1" data-slot="${i}" data-lane="${j}" data-pin="${center.join(' ')}" aria-label="${escape(label)}">${faces}</g>`;
  }
  const defs=lanes.map((lane,j)=>pigments(lane,uid+'-lane-'+j)).join('');
  return `<svg class="volume-scene" role="group" aria-label="프로젝트별 실행량 입체 그래프. 방향키로 날짜와 프로젝트를 선택하고 Enter로 기록을 엽니다." viewBox="${front[0]-42} ${topBound} ${314-front[0]+54} ${front[1]+42-topBound}" preserveAspectRatio="xMidYMid meet">
    <defs>${defs}</defs><g class="volume-floor">${floor}</g>${bars}<g class="volume-axes" aria-hidden="true">${axes}</g>
    <g class="volume-pin" aria-hidden="true"><path d="M0 0v-10"/><circle cx="0" cy="0" r="2"/><rect x="-14" y="-25" width="28" height="15" rx="4"/><text text-anchor="middle" y="-13.6"></text></g>
    </svg>`;
}
function table(lanes,bands,peak) {
  const headings=bands.map(band=>`<th scope="col">${escape(periodLabel(band))}</th>`).join('');
  const contents=lanes.map((lane,j)=>{
    const cells=lane.buckets.map((bucket,i)=>{
      const label=escape(lane.project.name+' '+periodLabel(bands[i])+' 실행 '+bucket.length+'건, 기록 열기');
      return `<td><button type="button" data-slot="${i}" data-lane="${j}" aria-label="${label}" tabindex="-1" style="--vol-density:${Math.round(bucket.length/peak*33)}%">${bucket.length}</button></td>`;
    }).join('');
    return `<tr><th scope="row"><i style="--vol-project:${lane.color}"></i>${escape(lane.project.name)}</th>${cells}</tr>`;
  }).join('');
  return `<table class="volume-table"><caption class="sr-only">프로젝트와 기간별 파이프라인 실행 건수. 방향키로 셀을 이동하고 Enter로 해당 기록을 엽니다.</caption><thead><tr><th scope="col">프로젝트</th>${headings}</tr></thead><tbody>${contents}</tbody></table>`;
}
export function mountVolume(holder,data,projects,openRecords) {
  const {lanes,bands}=collect(data,projects);
  if(!lanes.length||!bands.length)return;
  const peak=Math.max(1,...lanes.flatMap(lane=>lane.buckets.map(bucket=>bucket.length)));
  const uid='volume-'+(++chartSequence);
  holder.innerHTML=`<div class="volume-heading"><h2>프로젝트별 실행량</h2><div class="volume-mode" role="group" aria-label="실행량 보기">
    <button type="button" data-volume-mode="plot" aria-pressed="true" aria-controls="${uid}-plot">입체</button>
    <button type="button" data-volume-mode="table" aria-pressed="false" aria-controls="${uid}-table">표</button></div></div>
    <div class="volume-plot" id="${uid}-plot">${surface(lanes,bands,peak,uid)}</div>
    <div class="volume-table-panel" id="${uid}-table" role="region" aria-label="실행량 표" hidden>${table(lanes,bands,peak)}</div>
    <div class="volume-readout"><span class="volume-dot"></span><span class="volume-value"></span><button type="button" data-volume-records>기록 보기 <span aria-hidden="true">↗</span></button></div>`;
  const surfacePanel=holder.querySelector('.volume-plot');
  const scene=surfacePanel.querySelector('svg');
  const tablePanel=holder.querySelector('.volume-table-panel');
  const pin=scene.querySelector('.volume-pin');
  const shapeButtons=[...scene.querySelectorAll('[data-slot]')];
  const tableButtons=[...tablePanel.querySelectorAll('[data-slot]')];
  let laneIndex=0,slotIndex=bands.length-1,mode='plot',lastIndex=null;
  function update(j,i,focus=false) {
    const index=j*bands.length+i,shape=shapeButtons[index],button=tableButtons[index];
    if(!shape)return;
    if(lastIndex!==null && lastIndex!==index) {
      [shapeButtons[lastIndex],tableButtons[lastIndex]].forEach(el=>{el.removeAttribute('data-active');el.setAttribute('tabindex','-1');});
    }
    lastIndex=index;laneIndex=j;slotIndex=i;
    [shape,button].forEach(el=>{el.setAttribute('data-active','');el.setAttribute('tabindex','0');});
    const lane=lanes[j],count=lane.buckets[i].length;
    pin.setAttribute('transform','translate('+shape.dataset.pin+')');
    pin.querySelector('text').textContent=count;
    holder.querySelector('.volume-value').textContent=lane.project.name+' · '+periodLabel(bands[i])+' · '+count+'건';
    holder.querySelector('.volume-dot').style.background=lane.color;
    if(focus) {
      const target=mode==='plot'?shape:button;
      target.focus({preventScroll:true});
      if(mode==='table') {
        const box=tablePanel.getBoundingClientRect(),cell=button.getBoundingClientRect();
        const left=box.left+tablePanel.querySelector('tbody th').offsetWidth,top=box.top+tablePanel.querySelector('thead').offsetHeight;
        if(cell.left<left)tablePanel.scrollLeft+=cell.left-left;
        else if(cell.right>box.right)tablePanel.scrollLeft+=cell.right-box.right;
        if(cell.top<top)tablePanel.scrollTop+=cell.top-top;
        else if(cell.bottom>box.bottom)tablePanel.scrollTop+=cell.bottom-box.bottom;
      }
    }
  }
  function selectCell(el,focus=false) {
    if(el)update(Number(el.dataset.lane),Number(el.dataset.slot),focus);
  }
  function open() {openRecords(lanes[laneIndex].project.name,periodLabel(bands[slotIndex]),lanes[laneIndex].buckets[slotIndex]);}
  holder.addEventListener('click',event=>{
    const toggle=event.target.closest('[data-volume-mode]');
    if(toggle) {
      mode=toggle.dataset.volumeMode;
      holder.querySelectorAll('[data-volume-mode]').forEach(el=>el.setAttribute('aria-pressed',String(el===toggle)));
      surfacePanel.hidden=mode!=='plot';tablePanel.hidden=mode!=='table';
      return;
    }
    const cell=event.target.closest('[data-slot]');
    if(cell){selectCell(cell);open();}
    else if(event.target.closest('[data-volume-records]'))open();
  });
  scene.addEventListener('pointerover',event=>{if(!scene.contains(document.activeElement))selectCell(event.target.closest('[data-slot]'));});
  holder.addEventListener('focusin',event=>selectCell(event.target.closest('[data-slot]')));
  holder.addEventListener('keydown',event=>{
    const target=event.target.closest('[data-slot]');
    if(!target)return;
    selectCell(target);
    if(mode==='plot' && (event.key==='Enter'||event.key===' ')){event.preventDefault();open();return;}
    const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1],Home:[-slotIndex,0],End:[bands.length-1-slotIndex,0]}[event.key];
    if(!move)return;
    event.preventDefault();
    const i=Math.max(0,Math.min(bands.length-1,slotIndex+move[0]));
    const j=Math.max(0,Math.min(lanes.length-1,laneIndex+move[1]));
    update(j,i,true);
  });
  update(laneIndex,slotIndex);
}
