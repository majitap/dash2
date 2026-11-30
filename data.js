// Reproducible sample telemetry. This module never contacts a GitLab instance.
// Timestamps use the fixed snapshot shown by the dashboard, in Korea Standard Time.
export const asOf = '2026-11-30T09:30:00.000Z';
const snapshot = Date.parse(asOf);
const dayMs = 86_400_000;
const kst = 9 * 3_600_000;
const midnight = Math.floor((snapshot + kst) / dayMs) * dayMs - kst;

export const projects = [
  {id:'core-api', name:'core-api', group:'platform', color:'#56b7ff', description:'인증, 사용자와 주문을 처리하는 공통 API'},
  {id:'web-console', name:'web-console', group:'product', color:'#aa91ff', description:'운영자용 웹 콘솔과 디자인 시스템'},
  {id:'payment-gateway', name:'payment-gateway', group:'commerce', color:'#ff9970', description:'결제 승인, 취소 및 정산 처리'},
  {id:'infra-config', name:'infra-config', group:'platform', color:'#51d9c6', description:'Kubernetes 클러스터와 배포 설정'},
  {id:'event-stream', name:'event-stream', group:'data', color:'#e6bd56', description:'이벤트 적재와 스트림 처리 파이프라인'},
  {id:'mobile-app', name:'mobile-app', group:'product', color:'#ee98c5', description:'iOS·Android 고객용 앱'},
];

const changes = {
  'core-api': [ ['인증 토큰 갱신 경합 수정','fix/token-refresh'], ['주문 조회 응답 캐시 적용','feat/order-cache'], ['API 응답 스키마 검증 강화','feat/schema-check'], ['사용자 조회 쿼리 최적화','perf/user-query'] ],
  'web-console': [ ['운영 개요 화면 접근성 개선','feat/overview-a11y'], ['프로젝트 전환 시 필터 상태 유지','fix/project-filter'], ['테이블 정렬 동작 개선','feat/table-sort'], ['디자인 토큰 동기화','chore/design-tokens'] ],
  'payment-gateway': [ ['중복 환불 요청 처리 개선','fix/refund-idempotency'], ['정산 배치 실행 시간 조정','chore/settlement-cron'], ['결제 승인 응답 검증 추가','feat/payment-check'], ['재시도 횟수 제한 적용','fix/retry-limit'] ],
  'infra-config': [ ['스테이징 배포 리소스 조정','chore/staging-limits'], ['러너 오토스케일 정책 업데이트','feat/runner-autoscale'], ['클러스터 상태 점검 간격 변경','chore/health-probes'], ['서비스 배포 매니페스트 검증','feat/manifest-check'] ],
  'event-stream': [ ['이벤트 소비자 재연결 처리','fix/consumer-reconnect'], ['데이터 보존 기간 설정 변경','chore/retention'], ['스트림 처리 지연 측정 추가','feat/stream-latency'], ['이벤트 스키마 호환성 검사','feat/event-schema'] ],
  'mobile-app': [ ['앱 시작 시 세션 복원 개선','fix/session-restore'], ['푸시 알림 딥링크 검증','feat/push-routing'], ['iOS 릴리스 설정 업데이트','chore/ios-release'], ['오프라인 동기화 재시도 개선','fix/offline-sync'] ],
};
const authors = ['김서윤','박도현','이서진','한지우','윤하늘','정민준','최유진','임수아'];
const pools = [
  {id:'runner-01', name:'seoul-linux-01', pool:'Linux shared', executor:'Docker', region:'서울', capacity:8, tags:['linux','docker'], projects:projects.map(p=>p.id)},
  {id:'runner-02', name:'seoul-linux-02', pool:'Linux shared', executor:'Docker', region:'서울', capacity:6, tags:['linux','docker'], projects:['core-api','web-console','payment-gateway','event-stream']},
  {id:'runner-03', name:'seoul-k8s-01', pool:'Kubernetes', executor:'Kubernetes', region:'서울', capacity:6, tags:['linux','k8s'], projects:['infra-config','core-api','event-stream','payment-gateway']},
  {id:'runner-04', name:'seoul-macos-01', pool:'Mobile builds', executor:'Shell', region:'서울', capacity:3, tags:['macos','ios'], projects:['mobile-app']},
  {id:'runner-05', name:'busan-edge-01', pool:'Edge standby', executor:'Docker', region:'부산', capacity:2, tags:['linux','edge'], projects:['web-console','infra-config'], paused:true},
];
// All pseudo-random generation is local and deterministic across reloads.
function makeRandom(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}
const random = makeRandom(48317);
const integer = (min,max) => min + Math.floor(random() * (max - min + 1));
const pick = list => list[integer(0,list.length - 1)];
const iso = ms => new Date(ms).toISOString();
const kstDate = ms => iso(ms + kst).slice(0,10);
const earliestDay = 62;
const pipelines = [];
const currentStatuses = ['running','pending','success','running','failed','success','running','success','running','success','running','success','success','success','running','pending'];
const latestAgeMinutes = [1,2,5,6,8,10,11,13,14,16,18,20,22,24,25,27];

function makeJobs(item, runnerId) {
  const stages = [ ['validate','구성 검증'], ['test','단위 테스트'], ['build','아티팩트 빌드'] ];
  if (item.environment) stages.push(['deploy',`${item.environment} 배포`]);
  const last = stages.length - 1;
  const stopIndex = item.status === 'success' ? last : integer(0,last);
  let remaining = item.duration;
  let elapsed = 0;
  return stages.map(([name,label], index) => {
    const deferred = item.status === 'pending' || index > stopIndex;
    let status = index < stopIndex ? 'success' : item.status;
    if (deferred) {
      if (item.status === 'pending' && index === 0) status = 'pending';
      else if (item.status === 'running' || item.status === 'pending') status = 'created';
      else status = 'skipped';
    }
    const duration = deferred ? 0 : index === stopIndex ? remaining : Math.max(1,Math.floor(remaining / (stopIndex - index + 1)));
    const startedAt = deferred ? null : iso(Date.parse(item.createdAt) + elapsed * 1000);
    elapsed += duration;
    remaining -= duration;
    return {name,stage:name,label,status,duration,runnerId:deferred ? null : runnerId,startedAt};
  });
}

for (let offset=earliestDay; offset>=0; offset--) {
  const start = midnight - offset * dayMs;
  const weekday = new Date(start + kst).getUTCDay();
  const baseCount = weekday === 0 || weekday === 6 ? 24 : 42;
  const count = baseCount + integer(-5,15) + Math.round(6 * Math.cos(offset / 3));
  const times = [];
  for (let index=0; index<count; index++) {
    if (offset===0 && index<latestAgeMinutes.length) times.push(snapshot - latestAgeMinutes[index] * 60000);
    else times.push(start + integer(0, offset===0 ? snapshot - start - 60 * 60000 : dayMs - 1600 * 1000));
  }
  times.sort((a,b)=>b-a);
  for (let seq=count-1; seq>=0; seq--) {
    const currentDaySample = offset === 0 && seq < currentStatuses.length;
    const project = currentDaySample ? projects[seq % projects.length] : pick(projects);
    const [title, featureRef] = pick(changes[project.id]);
    const chance = random();
    const failureThreshold = offset > 6 ? 0.077 : 0.053;
    const status = currentDaySample ? currentStatuses[seq] : chance < failureThreshold ? 'failed' : chance > 0.988 ? 'canceled' : 'success';
    const ref = pick([featureRef,'main','main','develop',featureRef]);
    const environment = ref === 'main' ? 'production' : ref === 'develop' ? 'staging' : null;
    const source = ref === featureRef ? 'merge_request_event' : pick(['push','push','push','schedule','web']);
    const id = 14280 + pipelines.length;
    const maxDuration = Math.max(1,Math.floor((snapshot - times[seq]) / 1000));
    const duration = status === 'pending' ? 0 : status === 'running' ? maxDuration : Math.min(maxDuration,integer(72,640));
    const sha = Math.floor(random()*0xffffffff).toString(16).padStart(8,'0');
    const runner = pick(pools.filter(r=>!r.paused && r.projects.includes(project.id)));
    const item = { id,projectId:project.id,projectName:project.name,group:project.group,title,ref,sha,author:pick(authors),status,source,environment,createdAt:iso(times[seq]),duration,runnerId:status==='pending' ? null : runner.id };
    item.jobs = makeJobs(item,runner.id);
    item.finishedAt = ['running','pending'].includes(status) ? null : iso(times[seq] + duration * 1000);
    pipelines.push(item);
  }
}
pipelines.reverse();

export const runners = pools.map(r=>({
  ...r,active:pipelines.filter(p=>p.status==='running' && p.runnerId===r.id).length,
  status:r.paused ? 'paused' : 'online',
}));

const mrStates = ['opened','opened','merged','opened','closed','merged'];
export const mergeRequests = Array.from({length:78}, (_,i) => {
  const project = projects[i%projects.length];
  const [title,ref] = pick(changes[project.id]);
  const submitted = snapshot - (i * 0.77 + 0.09) * dayMs;
  const status = i < 12 ? mrStates[i%6] : pick(['merged','merged','merged','closed']);
  const closed = status === 'opened' ? null : Math.min(snapshot - 4*60_000,submitted + integer(2,66) * 3_600_000);
  const author = pick(authors);
  const reviewer = pick(authors.filter(name=>name!==author));
  return {id:923-i,projectId:project.id,projectName:project.name,group:project.group,title,ref,target:'main',author,reviewer,status,createdAt:iso(submitted),closedAt:closed ? iso(closed) : null};
});

const issueTypes = [ ['러너 작업 대기 시간 증가','warning'], ['배포 후 오류율 임계값 초과','critical'], ['이벤트 처리 지연 감지','warning'], ['릴리스 아티팩트 업로드 지연','warning'], ['상태 점검 응답 시간 초과','critical'] ];
export const incidents = Array.from({length:24}, (_,i) => {
  const project = projects[(i+3)%projects.length];
  const [title,severity] = issueTypes[i%issueTypes.length];
  const opened = snapshot - (i * 2.67 + 0.06) * dayMs;
  const status = i === 0 ? 'investigating' : i===1 ? 'monitoring' : 'resolved';
  return {id:170-i,projectId:project.id,projectName:project.name,title,severity,status,owner:pick(authors),createdAt:iso(opened),resolvedAt:status==='resolved' ? iso(opened+integer(34,225)*60_000) : null};
});

function countOpen(items,end,closedField) {
  return items.filter(item=>Date.parse(item.createdAt)<=end && (!item[closedField] || Date.parse(item[closedField])>end)).length;
}
function aggregate(items) {
  const value = {total:items.length,success:0,failed:0,running:0,pending:0,canceled:0,successRate:0,avgDuration:0,deployments:0};
  let finishedTime = 0;
  for (const item of items) {
    value[item.status]++;
    if (item.status==='success' || item.status==='failed') finishedTime += item.duration;
    if (item.status==='success' && item.environment) value.deployments++;
  }
  const completed = value.success + value.failed;
  if (completed) {
    value.successRate = Math.round(value.success * 1000 / completed) / 10;
    value.avgDuration = Math.round(finishedTime / completed);
  }
  return value;
}

export function getData(period=7,project='all') {
  const days = Math.max(1,Math.min(30,Math.round(Number(period)) || 7));
  const start = midnight - (days-1)*dayMs;
  const priorStart = start - days*dayMs;
  const inProject = item=>project==='all' || item.projectId===project;
  const current = [];
  const prior = [];
  for (const item of pipelines) {
    const time = Date.parse(item.createdAt);
    if (time < priorStart) break;
    if (inProject(item)) (time >= start ? current : prior).push(item);
  }
  const mrs = mergeRequests.filter(inProject);
  const alerts = incidents.filter(inProject);
  function totals(list,end) {
    return {...aggregate(list),openMRs:countOpen(mrs,end,'closedAt'),openIncidents:countOpen(alerts,end,'resolvedAt')};
  }
  const step = days===1 ? 3_600_000 : dayMs;
  const series = [];
  for (let time=start; time<=snapshot; time+=step) {
    const date = kstDate(time);
    const label = days===1 ? `${String(new Date(time+kst).getUTCHours()).padStart(2,'0')}:00` : `${Number(date.slice(5,7))}.${Number(date.slice(8,10))}`;
    const slice = current.filter(item=>Date.parse(item.createdAt)>=time && Date.parse(item.createdAt)<time+step);
    series.push({date,label,...aggregate(slice)});
  }
  return {
    period:days,project,asOf,pipelines:current,previousPipelines:prior,metrics:totals(current,snapshot),previousMetrics:totals(prior,start-1),series,
    mergeRequests:mrs.filter(r=>!r.closedAt || Date.parse(r.closedAt)>=start),
    incidents:alerts.filter(i=>!i.resolvedAt || Date.parse(i.resolvedAt)>=start),
    runners:runners.filter(r=>project==='all' || r.projects.includes(project)),
  };
}
