import {icon} from './icons.js';

function escapeMarkup(value) {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
}

export function projectHealth(data, projects) {
  const hourly = data.period === 1;
  const key = point => hourly ? `${point.date}T${point.label.slice(0, 2)}` : point.date;
  const dateIndexes = new Map(data.series.map((point, index) => [key(point), index]));
  const selected = projects.filter(project => data.project === 'all' || project.id === data.project);
  const stats = new Map(selected.map(project => [project.id, {
    total: 0, success: 0, failed: 0, bins: Array(data.series.length).fill(0)
  }]));
  let peak = 0;
  for (const pipeline of data.pipelines) {
    const row = stats.get(pipeline.projectId);
    if (!row) continue;
    row.total++;
    if (pipeline.status === 'success') row.success++;
    if (pipeline.status === 'failed') row.failed++;
    const kst = new Date(Date.parse(pipeline.createdAt) + 9 * 3_600_000).toISOString();
    const index = dateIndexes.get(kst.slice(0, hourly ? 13 : 10));
    if (index !== undefined) peak = Math.max(peak, ++row.bins[index]);
  }
  const rows = selected.map(project => {
    const {total, success, failed, bins} = stats.get(project.id);
    const rate = success + failed ? `${(success * 100 / (success + failed)).toFixed(1)}%` : '—';
    const cells = bins.map((count, index) => {
      const interval = data.series[index];
      const level = count ? Math.min(4, Math.ceil(count / peak * 4)) : 0;
      const text = `${interval.date}${hourly ? ' ' + interval.label + ' KST' : ''} 실행 ${count}건`;
      return `<span class="ph-cell ph-l${level}" role="img" aria-label="${escapeMarkup(text)}" title="${escapeMarkup(text)}"></span>`;
    }).join('');
    const id = escapeMarkup(project.id), name = escapeMarkup(project.name);
    return `<tr data-project-pipelines="${id}">
      <th scope="row"><button class="ph-link" type="button" data-project-pipelines="${id}" aria-label="${name} 파이프라인 보기">
        <span class="ph-project-mark" aria-hidden="true">${icon('folder', 16)}</span><span>${name}<small>${escapeMarkup(project.group)}</small></span></button></th>
      <td class="ph-stat"><span class="ph-mobile-label" aria-hidden="true">실행</span><b>${total.toLocaleString('ko-KR')}</b><em>건</em></td>
      <td class="ph-stat ph-rate"><span class="ph-mobile-label" aria-hidden="true">성공률</span><b>${rate}</b></td>
      <td class="ph-stat ${failed ? 'ph-fail' : ''}"><span class="ph-mobile-label" aria-hidden="true">실패</span><b>${failed}</b><em>건</em></td>
      <td class="ph-graph"><div class="ph-intervals" style="--ph-count:${bins.length}">${cells}</div></td>
      <td class="ph-open" aria-hidden="true">${icon('right', 15)}</td></tr>`;
  }).join('');
  return `<section class="project-health" aria-labelledby="ph-title">
    <header class="ph-heading"><div><h2 id="ph-title">프로젝트별 실행 현황</h2></div>
      <div class="ph-scale" aria-label="밝은색에서 어두운색으로 갈수록 실행량이 많습니다.">
        <span>${hourly ? '시간별' : '일별'} 실행량</span><small>적음</small><i class="ph-l0"></i><i class="ph-l1"></i><i class="ph-l2"></i><i class="ph-l3"></i><i class="ph-l4"></i><small>많음</small>
      </div></header>
    <table aria-label="선택한 기간의 프로젝트별 파이프라인 실행 통계"><thead><tr><th scope="col">프로젝트</th><th scope="col">실행</th><th scope="col">성공률</th><th scope="col">실패</th>
      <th scope="col" class="ph-range">${escapeMarkup(data.series[0]?.label || '')}<span>—</span>${escapeMarkup(data.series.at(-1)?.label || '')}${hourly ? ' KST' : ''}</th><th scope="col" aria-label="파이프라인 보기"></th></tr></thead>
      <tbody>${rows}</tbody></table>
  </section>`;
}
