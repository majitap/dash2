const chartCleanup = new WeakMap();
let nextGraphicId = 0;
const mint = '#70ebc7';
const coral = '#ff9c71';

function html(text) {
  return String(text).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function count(value) {
  return Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
}

function scaleMax(highest) {
  const interval = Math.max(highest, 3) / 3;
  const unit = Math.pow(10, Math.floor(Math.log10(interval)));
  const step = [1, 2, 2.5, 5, 10].find(step => step >= interval / unit);
  return Math.ceil(step * unit) * 3;
}

function axisLabel(point) {
  const raw = String(point.label);
  const iso = raw.match(/^\d{4}-(\d{2})-(\d{2})$/);
  return iso ? `${Number(iso[1])}/${Number(iso[2])}` : raw;
}

// Horizontal tangents at extrema keep transitions smooth without overshooting counts.
function linePath(points) {
  let path = `M${points[0].x},${points[0].y}`;
  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1];
    const current = points[index];
    const control = (current.x - previous.x) * 0.42;
    path += ` C${previous.x + control},${previous.y} ${current.x - control},${current.y} ${current.x},${current.y}`;
  }
  return path;
}

export function renderChart(container, points) {
  chartCleanup.get(container)?.();
  const chart = document.createElement('div');
  chart.className = 'ops-plot';
  container.replaceChildren(chart);
  if (!points.length) {
    chart.innerHTML = '<div class="plot-empty">표시할 파이프라인 데이터가 없습니다.</div>';
    return;
  }
  const id = `ops-plot-${++nextGraphicId}`;
  const tooltip = document.createElement('div');
  const canvas = document.createElement('div');
  canvas.style.height = '100%';
  tooltip.className = 'plot-tooltip';
  tooltip.hidden = true;
  chart.append(canvas, tooltip);
  chart.tabIndex = 0;
  chart.setAttribute('role', 'slider');
  chart.setAttribute('aria-label', '날짜별 파이프라인. 좌우 방향키로 날짜별 성공 및 실패 건수를 확인하세요.');
  chart.setAttribute('aria-valuemin', '1');
  chart.setAttribute('aria-valuemax', String(points.length));
  const yMax = scaleMax(Math.max(...points.map(p => Math.max(count(p.success), count(p.failed)))));
  let selected = points.length - 1;
  let width, height, left, right, top, bottom;
  let pinned = false;
  let mouseFocus = false;
  const x = i => points.length === 1 ? (left + right) / 2 : left + (right - left) * i / (points.length - 1);
  const y = n => bottom - (bottom - top) * count(n) / yMax;
  const label = i => `${points[i].label}, 성공 ${count(points[i].success)}건, 실패 ${count(points[i].failed)}건`;

  function inspect(index, visible = true) {
    selected = Math.max(0, Math.min(points.length - 1, index));
    const point = points[selected];
    chart.setAttribute('aria-valuenow', String(selected + 1));
    chart.setAttribute('aria-valuetext', label(selected));
    const guide = canvas.querySelector('.plot-guide');
    guide.setAttribute('visibility', visible ? 'visible' : 'hidden');
    tooltip.hidden = !visible;
    if (!visible) return;
    const position = x(selected);
    guide.innerHTML = `
      <path d="M${position} ${top}V${bottom}" stroke="#c6e7df" stroke-opacity=".72" stroke-dasharray="3 4"/>
      <circle cx="${position}" cy="${y(point.success)}" r="4.4" fill="${mint}" stroke="#172a36" stroke-width="2"/>
      <circle cx="${position}" cy="${y(point.failed)}" r="3.6" fill="${coral}" stroke="#172a36" stroke-width="2"/>`;
    tooltip.innerHTML = `<time>${html(point.label)}</time>
      <div class="plot-value"><i></i>성공 <b>${count(point.success)}건</b></div>
      <div class="plot-value"><i></i>실패 <b>${count(point.failed)}건</b></div>`;
    const tooltipWidth = tooltip.offsetWidth;
    const desired = position + tooltipWidth + 16 < width ? position + 12 : position - tooltipWidth - 12;
    tooltip.style.transform = `translate(${Math.max(0, Math.min(width - tooltipWidth, desired))}px, ${top}px)`;
  }

  function draw() {
    const bounds = chart.getBoundingClientRect();
    width = Math.max(140, Math.round(bounds.width) || 600);
    height = Math.max(90, Math.round(bounds.height) || 162);
    left = yMax < 1000 ? 25 : 38;
    right = width - 8;
    top = 9;
    bottom = height - 24;
    const ticks = Math.min(points.length, Math.max(2, Math.min(7, Math.floor((right - left) / 55) + 1)));
    let grid = '';
    for (let step = 0; step <= 3; step++) {
      const value = step * yMax / 3;
      grid += `<path d="M${left} ${y(value)}H${right}" stroke="#9bb8c7" stroke-opacity="${step ? 0.16 : 0.27}" ${step ? 'stroke-dasharray="3 5"' : ''}/>`;
      grid += `<text class="plot-axis" x="${left - 7}" y="${y(value) + 3.5}" text-anchor="end">${value}</text>`;
    }
    for (let tick = 0; tick < ticks; tick++) {
      const i = ticks === 1 ? 0 : Math.round(tick * (points.length - 1) / (ticks - 1));
      const anchor = ticks === 1 ? 'middle' : tick === 0 ? 'start' : tick === ticks - 1 ? 'end' : 'middle';
      grid += `<text class="plot-axis" x="${x(i)}" y="${height - 3}" text-anchor="${anchor}">${html(axisLabel(points[i]))}</text>`;
    }
    function series(key, color) {
      const path = linePath(points.map((point, i) => ({x: x(i), y: y(point[key])})));
      const last = points.length - 1;
      const firstX = x(0), lastX = x(last), lastY = y(points[last][key]);
      const opacity = key === 'success' ? '.19' : '.08';
      return `<defs><linearGradient id="${id}-${key}" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
          <stop offset="0%" stop-color="${color}" stop-opacity="${opacity}"/>
          <stop offset="100%" stop-color="${color}" stop-opacity=".012"/>
        </linearGradient></defs>
        <path d="${path} L${lastX},${bottom} L${firstX},${bottom} Z" fill="url(#${id}-${key})"/>
        <path d="${path}" fill="none" stroke="${color}" stroke-width="${key === 'success' ? 2.7 : 1.8}" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="${lastX}" cy="${lastY}" r="${key === 'success' ? 5.5 : 4}" fill="${color}" opacity=".15"/>
        <circle cx="${lastX}" cy="${lastY}" r="2.6" fill="${color}"/>`;
    }
    canvas.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${grid}
      ${series('success', mint)}${series('failed', coral)}<g class="plot-guide"></g></svg>`;
    inspect(selected, !tooltip.hidden);
  }

  function inspectPointer(event) {
    const relative = event.clientX - chart.getBoundingClientRect().left;
    inspect(Math.round((relative - left) / (right - left) * (points.length - 1)));
  }
  chart.addEventListener('pointerdown', event => {
    mouseFocus = true;
    pinned = event.pointerType !== 'mouse';
    inspectPointer(event);
  });
  chart.addEventListener('pointermove', event => { if (!pinned || event.buttons) inspectPointer(event); });
  chart.addEventListener('pointerleave', () => {
    if (!pinned && (document.activeElement !== chart || mouseFocus)) inspect(selected, false);
  });
  chart.addEventListener('focus', () => inspect(selected));
  chart.addEventListener('blur', () => { pinned = false; mouseFocus = false; inspect(selected, false); });
  chart.addEventListener('keydown', event => {
    mouseFocus = false;
    if (event.key === 'Escape') { pinned = false; inspect(selected, false); return; }
    const choices = {ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: points.length - 1};
    if (!(event.key in choices)) return;
    event.preventDefault();
    inspect(choices[event.key]);
  });
  draw();
  const observer = new ResizeObserver(entries => {
    if (!chart.isConnected) { observer.disconnect(); return; }
    const box = entries[0].contentRect;
    if (Math.round(box.width) !== width || Math.round(box.height) !== height) draw();
  });
  observer.observe(chart);
  const dispose = () => observer.disconnect();
  chartCleanup.set(container, dispose);
  return dispose;
}

export function runnerIllustration() {
  const id = `ops-rack-${++nextGraphicId}`;
  // A single isometric projection keeps the enclosure vents, stacked chassis and board traces aligned.
  const project = ([u, v, z = 0]) => `${(147 + 0.99 * (u - v)).toFixed(2)},${(90 + 0.36 * (u + v) - z).toFixed(2)}`;
  const points = vertices => vertices.map(project).join(' ');
  const polygon = (vertices, fill, extras = '') => `<polygon points="${points(vertices)}" fill="${fill}" ${extras}/>`;
  const line = (vertices, stroke, thickness, extras = '') => `<polyline points="${points(vertices)}" stroke="${stroke}" stroke-width="${thickness}" fill="none" stroke-linejoin="round" stroke-linecap="round" ${extras}/>`;
  function rack(u, v, h, accent) {
    const w = 38, d = 25;
    const outer = (x, y, z) => [u + x, v + y, z];
    const shape = (...vertices) => vertices.map(vertex => outer(...vertex));
    const part = (vertices, fill, extras) => polygon(shape(...vertices), fill, extras);
    const trace = (vertices, stroke, weight, extras) => line(shape(...vertices), stroke, weight, extras);
    let svg = part([[-3,-3,0],[w+3,-3,0],[w+3,d+3,0],[-3,d+3,0]], '#afc7cc', 'opacity=".7"');
    svg += part([[0,d,1],[w,d,1],[w,d,h],[0,d,h]], `url(#${id}-front)`);
    svg += part([[w,0,1],[w,d,1],[w,d,h],[w,0,h]], `url(#${id}-side)`);
    svg += part([[0,0,h],[w,0,h],[w,d,h],[0,d,h]], `url(#${id}-top)`, 'stroke="#587982" stroke-width=".5"');
    svg += part([[3,3,h+.1],[w-3,3,h+.1],[w-3,d-3,h+.1],[3,d-3,h+.1]], '#7998a2');
    for (let k = 7; k < 29; k += 3.4) {
      svg += trace([[k,7,h+.1],[k,d-6,h+.1]], '#3c5964', 1.2);
    }
    for (let z = 6; z < h - 5; z += 7.7) {
      svg += part([[3,d,z],[w-3,d,z],[w-3,d,z+4.4],[3,d,z+4.4]], '#132c39');
      svg += trace([[5,d,z+2.1],[19,d,z+2.1]], '#57767c', .7);
      svg += trace([[w-9,d,z+2.1],[w-7,d,z+2.1]], accent, 1.45);
      svg += trace([[w,d-3,z],[w,3,z]], '#67828a', .55, 'opacity=".65"');
    }
    svg += trace([[0,d,h],[w,d,h],[w,0,h]], '#b5e2d9', 1);
    svg += trace([[w,d,1],[w,d,h]], '#6f939c', .8);
    svg += trace([[1,d,h-3],[w-1,d,h-3]], accent, 1.15);
    return svg;
  }
  let board = '';
  for(let i = -160; i <= 160; i += 12) {
    board += line([[i,-170],[i,150]], '#779398', .45, 'opacity=".23"');
    board += line([[-150,i],[150,i]], '#779398', .45, 'opacity=".23"');
  }
  const tracks = [
    [[-69,60],[-69,35],[-50,35]], [[13,76],[13,56],[32,56],[32,29]], [[78,44],[78,28],[56,28],[56,19]],
    [[30,-74],[30,-54],[12,-54],[12,-35]], [[-8,70],[-8,56],[-17,56],[-17,35]]
  ];
  let traces = '';
  tracks.forEach((track, index) => {
    const color = index === 3 ? '#d99560' : '#6fb3a6';
    const [cx,cy] = project(track[0]).split(',');
    traces += line(track, color, 1.1) + `<ellipse cx="${cx}" cy="${cy}" rx="2.5" ry="1.25" fill="#f0f6f5" stroke="${color}" stroke-width=".9"/>`;
  });
  return `<svg class="ops-rack-illustration" viewBox="0 0 300 132" preserveAspectRatio="xMidYMid meet" role="img" aria-label="네트워크로 연결된 세 개의 러너 서버">
    <defs>
      <linearGradient id="${id}-front" x1="0" x2="1" y1="0" y2=".7"><stop stop-color="#526e77"/><stop offset=".45" stop-color="#355460"/><stop offset="1" stop-color="#243f4e"/></linearGradient>
      <linearGradient id="${id}-side" x1="1" x2="0" y1="0" y2="1"><stop stop-color="#45636d"/><stop offset="1" stop-color="#203b49"/></linearGradient>
      <linearGradient id="${id}-top" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#c3d8db"/><stop offset=".62" stop-color="#a4bdc4"/><stop offset="1" stop-color="#81a1ac"/></linearGradient>
      <radialGradient id="${id}-fade"><stop offset="10%" stop-color="white"/><stop offset="100%" stop-color="black"/></radialGradient>
      <mask id="${id}-mask"><rect width="300" height="132" fill="url(#${id}-fade)"/></mask>
      <filter id="${id}-shadow" x="-35%" y="-85%" width="170%" height="270%"><feGaussianBlur stdDeviation="5"/></filter>
    </defs>
    <g mask="url(#${id}-mask)">${board}</g>
    <ellipse cx="145" cy="94" rx="66" ry="16" fill="#627e85" opacity=".23" filter="url(#${id}-shadow)"/>
    ${traces}${rack(-23,-44,51,'#84efc8')}${rack(-48,1,38,'#ffac76')}${rack(8,-1,44,'#84efc8')}
  </svg>`;
}
