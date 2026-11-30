const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

function feature({name,description,button,route,photo,style,width,height}){
  return `<article class="photo-tile ${style}">
    <div class="tile-copy"><h2>${name}</h2><p>${description}</p><button class="text-link" data-nav="${route}">${button}<span aria-hidden="true"> ›</span></button></div>
    <img class="tile-photo" src="./assets/studio-${photo}.webp" srcset="./assets/studio-${photo}-small.webp 520w, ./assets/studio-${photo}.webp 1040w" sizes="(max-width: 720px) 100vw, 50vw" width="${width}" height="${height}" alt="" loading="lazy" decoding="async">
  </article>`;
}

export function homePage(data,projects,{notice,indicators,filterBar,snapshot}){
  const m=data.metrics;
  const online=data.runners.filter(r=>r.status==='online');
  const available=online.reduce((total,r)=>total+r.capacity-r.active,0);
  const selected=projects.filter(p=>data.project==='all'||p.id===data.project);
  const status=m.running?`파이프라인 ${m.running}건이 실행 중입니다.`:'실행 중인 파이프라인이 없습니다.';
  return `${notice}
    <section class="studio-hero" aria-labelledby="home-title">
      <div class="hero-copy"><h1 id="home-title">배포 관제실</h1><p>${status}</p>
        <div class="hero-actions"><button class="studio-button filled" data-nav="flow">배포 흐름 보기</button><button class="studio-button outlined" data-nav="pipelines">실행 기록</button></div>
      </div>
      <img class="hero-art" src="./assets/studio-relay.webp" srcset="./assets/studio-relay-small.webp 800w, ./assets/studio-relay.webp 1680w" sizes="(max-width: 720px) 96vw, (max-width: 1300px) 76vw, 1000px" width="1680" height="672" alt="" fetchpriority="high" decoding="async">
    </section>
    <section class="home-metrics content-width" aria-labelledby="metric-title">
      <div class="section-row"><div><h2 id="metric-title">운영 지표</h2><p>${snapshot} 기준 · 예시 데이터</p></div>${filterBar}</div>
      ${indicators}
    </section>
    <div class="feature-pair">
      ${feature({name:'러너',description:`온라인 ${online.length}대. 사용 가능한 슬롯 ${available}개.`,button:'러너 살펴보기',route:'runners',photo:'runner',style:'hardware-tile',width:1040,height:693})}
      ${feature({name:'인계 노트',description:`미해결 인시던트 ${m.openIncidents}건과 최근 실패 기록.`,button:'인계 노트 열기',route:'handoff',photo:'notes',style:'paper-tile',width:1040,height:578})}
    </div>
    <section class="home-projects content-width" aria-labelledby="project-title">
      <div class="section-row"><h2 id="project-title">프로젝트</h2><button class="text-link" data-nav="insights">실행량 분석 <span aria-hidden="true">›</span></button></div>
      <div class="project-directory">${selected.map(p=>`<button data-project-pipelines="${esc(p.id)}"><span><b>${esc(p.name)}</b><small>${esc(p.description)}</small></span><span class="dir-chevron" aria-hidden="true">›</span></button>`).join('')}</div>
    </section>`;
}
