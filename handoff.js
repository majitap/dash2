const prefix = 'relay.dash2.handoff.v1.';
const limit = 2000;
const overrides = new Map();
let activeTab = 'open';
let expanded = false;
let panelScope = '';
let teardown;

const escape = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const drawings = {
  check:'<path d="m3.4 8 3 3 6.2-6.3"/>',
  down:'<path d="m4.4 6.4 3.6 3.6 3.6-3.6"/>',
  up:'<path d="m4.4 9.6 3.6-3.6 3.6 3.6"/>',
  note:'<path d="M3 2.5h10v8.1l-2.9 2.9H3zM9.8 13.4v-3h3M5.4 5.5h5.2M5.4 7.9h3.8"/>',
  incident:'<path d="m8 2.2 6.2 10.7H1.8zM8 6v3.2m0 1.8v.4"/>',
  failed:'<circle cx="8" cy="8" r="5.8"/><path d="m5.8 5.8 4.4 4.4m0-4.4-4.4 4.4"/>',
};
const icon=(name,size=14)=>`<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${drawings[name]}</svg>`;
const signature=(kind,id)=>`${kind}:${id}`;
function valueFor(id,field) {
  const key=prefix+id+'.'+field;
  const fallback=field==='checked'?false:'';
  if(overrides.has(key)) return overrides.get(key);
  try {
    const raw=globalThis.localStorage.getItem(key);
    if(raw===null)return fallback;
    const value=JSON.parse(raw);
    if(field==='checked')return value===true;
    return typeof value==='string'?value.slice(0,limit):'';
  } catch { return fallback; }
}
function storeValue(id,field,value) {
  // Separate keys let two tabs edit the note and acknowledge the same item independently.
  const key=prefix+id+'.'+field;
  try {
    if(value)globalThis.localStorage.setItem(key,JSON.stringify(value));
    else globalThis.localStorage.removeItem(key);
    overrides.delete(key);
    return true;
  } catch {
    overrides.set(key,value);
    return false;
  }
}
export function handoffNotes(data) {
  const readable = (kind,item) => {
    const key=signature(kind,item.id);
    return {kind,id:item.id,title:item.title,projectName:item.projectName,checked:valueFor(key,'checked'),note:valueFor(key,'note')};
  };
  return [...data.incidents.map(i=>readable('incident',i)),...data.pipelines.filter(p=>p.status==='failed').map(p=>readable('pipeline',p))].filter(i=>i.note);
}
export function handoffEntries(data) {
  const records = [];
  const seen = new Set();
  function add(kind,item) {
    const key=signature(kind,item.id);
    if(seen.has(key))return;
    seen.add(key);
    records.push({kind,id:item.id,title:item.title,projectName:item.projectName,projectId:item.projectId,severity:item.severity??null,status:item.status,createdAt:item.createdAt,checked:valueFor(key,'checked'),note:valueFor(key,'note')});
  }
  data.incidents.filter(i=>i.status!=='resolved').forEach(i=>add('incident',i));
  data.pipelines.filter(p=>p.status==='failed').forEach(p=>add('pipeline',p));
  const priority=item=>item.kind==='pipeline'?2:item.severity==='critical'?0:1;
  return records.sort((a,b)=>priority(a)-priority(b)||b.createdAt.localeCompare(a.createdAt)||Number(b.id)-Number(a.id));
}
function itemRow(item) {
  const incident=item.kind==='incident';
  const key=signature(item.kind,item.id);
  const mark=incident?'INC-':'#';
  const label=incident?(item.severity==='critical'?'높음 · 인시던트':'인시던트'):'파이프라인 실패';
  return `<li class="hf-item"><button class="hf-record" type="button" data-detail="${escape(key)}" data-hf-focus="record:${escape(key)}"><span class="hf-context"><span class="hf-kind ${incident?'hf-alert':'hf-failed'}">${icon(incident?'incident':'failed',12)}${label}</span><span>${mark}${escape(item.id)}</span></span><b>${escape(item.title)}</b><span class="hf-project">${escape(item.projectName)}${item.note?`<span class="hf-note-mark" title="저장된 인계 메모" aria-label="저장된 인계 메모">${icon('note',12)}</span>`:''}</span></button>
    <button type="button" class="hf-check ${item.checked?'hf-on':''}" data-hf-toggle="${escape(key)}" data-hf-focus="check:${escape(key)}" role="checkbox" aria-checked="${item.checked}" aria-label="${escape(item.title)} 확인함" title="${item.checked?'미확인으로 변경':'확인함으로 표시'}"><span>${item.checked?icon('check',13):''}</span></button></li>`;
}
function panelBody(data) {
  const scope=JSON.stringify([data.project,data.period]);
  if(scope!==panelScope){panelScope=scope;expanded=false;}
  const all=handoffEntries(data);
  const open=all.filter(item=>!item.checked);
  const checked=all.filter(item=>item.checked);
  const shown=activeTab==='open'?open:checked;
  const compactCount=window.matchMedia('(max-width: 900px)').matches ? 3 : 4;
  const list=expanded?shown:shown.slice(0,compactCount);
  function tab(key,name,count) {
    const selected=activeTab===key;
    return `<button id="hf-tab-${key}" type="button" data-hf-tab="${key}" data-hf-focus="tab:${key}" role="tab" aria-controls="hf-tab-content" aria-selected="${selected}" tabindex="${selected?0:-1}">${name}<span>${count}</span></button>`;
  }
  return `<header class="hf-heading"><h2>확인할 항목</h2></header><div class="hf-tabs" role="tablist" aria-label="항목 확인 여부">${tab('open','미확인',open.length)}${tab('checked','확인함',checked.length)}</div>
    <div id="hf-tab-content" aria-labelledby="hf-tab-${activeTab}" role="tabpanel">${list.length?`<ul class="hf-list ${expanded?'hf-expanded':''}">${list.map(itemRow).join('')}</ul>`:`<div class="hf-empty">${activeTab==='open'?'미확인 항목이 없습니다.':'확인한 항목이 없습니다.'}</div>`}
    ${shown.length>compactCount?`<button type="button" class="hf-more" data-hf-more data-hf-focus="more" aria-expanded="${expanded}">${expanded?'접기':(shown.length-compactCount)+'건 더 보기'}${icon(expanded?'up':'down',13)}</button>`:''}</div>`;
}
export function triagePanel(data) {
  return `<section class="hf-panel" data-triage-panel>${panelBody(data)}</section>`;
}
const supports=(kind,item)=>item && (kind==='incident' || (kind==='pipeline' && item.status==='failed'));
export function handoffDetail(kind,item) {
  if(!supports(kind,item))return '';
  const key=signature(kind,item.id);
  const checked=valueFor(key,'checked');
  const note=valueFor(key,'note');
  return `<section class="hf-detail" data-handoff-detail="${escape(key)}"><div class="hf-detail-head"><h3><label for="hf-note-text">인계 메모</label></h3><button type="button" class="hf-detail-toggle" data-hf-toggle="${escape(key)}" aria-pressed="${checked}">${checked?icon('check') : ''}<span>${checked?'확인함':'확인함으로 표시'}</span></button></div>
    <textarea id="hf-note-text" data-hf-note maxlength="${limit}" rows="4" placeholder="다음 담당자에게 공유할 점검 내용이나 조치 사항을 적으세요.">${escape(note)}</textarea>
    <div class="hf-save-row"><small>이 브라우저에 저장됩니다.</small><button type="button" class="hf-save" data-hf-save>메모 저장</button></div><p class="hf-feedback" role="status" data-hf-feedback></p></section>`;
}
function replacePanel(panel,data) {
  // Keep the cursor in its prior row or move it to the next visible control after acknowledgment.
  const active=document.activeElement;
  const hadFocus=panel.contains(active);
  const previous=hadFocus?active.closest('[data-hf-focus]')?.dataset.hfFocus:null;
  const index=[...panel.querySelectorAll('.hf-item')].indexOf(active?.closest('.hf-item'));
  const scroll=panel.querySelector('.hf-list')?.scrollTop||0;
  panel.innerHTML=panelBody(data);
  const list=panel.querySelector('.hf-list');
  if(list)list.scrollTop=scroll;
  if(!hadFocus)return;
  let next=[...panel.querySelectorAll('[data-hf-focus]')].find(el=>el.dataset.hfFocus===previous);
  if(!next && index>=0){
    const rows=panel.querySelectorAll('.hf-item');
    const target=rows[Math.min(index,rows.length-1)];
    next=target?.querySelector(previous?.startsWith('check:')?'[data-hf-toggle]':'[data-detail]');
  }
  (next || panel.querySelector('[aria-selected="true"]'))?.focus({preventScroll:true});
}
export function initHandoff({getData,notify}={}) {
  teardown?.();
  const events=new AbortController();
  let drawerOrigin;
  function refresh() {
    const panel=document.querySelector('[data-triage-panel]');
    if(panel)replacePanel(panel,getData());
  }
  function detailStatus(detail,message) {
    if(detail)detail.querySelector('[data-hf-feedback]').textContent=message;
    else notify?.(message);
  }
  function syncToggle(detail,id) {
    if(!detail || detail.dataset.handoffDetail!==id)return;
    const next=valueFor(id,'checked');
    const button=detail.querySelector('[data-hf-toggle]');
    button.setAttribute('aria-pressed',String(next));
    button.innerHTML=(next?icon('check'):'')+`<span>${next?'확인함':'확인함으로 표시'}</span>`;
  }
  document.addEventListener('click',event=>{
    const record=event.target.closest('[data-triage-panel] [data-detail]');
    if(record)drawerOrigin=record;
  },{capture:true,signal:events.signal});
  document.addEventListener('close',event=>{
    if(event.target.tagName!=='DIALOG' || !drawerOrigin)return;
    const origin=drawerOrigin;
    drawerOrigin=null;
    if(origin.isConnected)return;
    queueMicrotask(()=>{
      const panel=document.querySelector('[data-triage-panel]');
      if(!panel || document.querySelector('dialog[open]'))return;
      const same=[...panel.querySelectorAll('[data-detail]')].find(node=>node.dataset.detail===origin.dataset.detail);
      (same || panel.querySelector('[aria-selected="true"]'))?.focus({preventScroll:true});
    });
  },{capture:true,signal:events.signal});
  document.addEventListener('click',event=>{
    const el=event.target.closest('[data-hf-tab],[data-hf-more],[data-hf-toggle],[data-hf-save]');
    if(!el)return;
    if(el.hasAttribute('data-hf-tab')){
      activeTab=el.dataset.hfTab;
      expanded=false;
      refresh();
      document.querySelector('[data-hf-tab][aria-selected="true"]')?.focus({preventScroll:true});
    } else if(el.hasAttribute('data-hf-more')){
      expanded=!expanded;
      refresh();
    } else if(el.hasAttribute('data-hf-toggle')){
      const id=el.dataset.hfToggle;
      const next=!valueFor(id,'checked');
      const stored=storeValue(id,'checked',next);
      const detail=el.closest('[data-handoff-detail]');
      syncToggle(detail,id);
      refresh();
      const message=next?'확인함으로 표시했습니다.':'미확인으로 변경했습니다.';
      detailStatus(detail,message+(stored?'':' 브라우저 저장소를 사용할 수 있어야 새로고침 후에도 유지됩니다.'));
    } else {
      const detail=el.closest('[data-handoff-detail]');
      if(!detail)return;
      const id=detail.dataset.handoffDetail;
      const note=detail.querySelector('[data-hf-note]').value.slice(0,limit);
      const stored=storeValue(id,'note',note);
      delete detail.dataset.dirty;
      refresh();
      detailStatus(detail,stored?(note?'인계 메모를 저장했습니다.':'저장된 인계 메모를 지웠습니다.'):'메모를 현재 탭에 보관했습니다. 브라우저 저장소를 사용할 수 없어 새로고침하면 지워집니다.');
    }
  },{signal:events.signal});
  document.addEventListener('keydown',event=>{
    const button=event.target.closest('[data-hf-tab]');
    if(!button || !['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
    event.preventDefault();
    const target=event.key==='Home'?'open':event.key==='End'?'checked':button.dataset.hfTab==='open'?'checked':'open';
    document.querySelector(`[data-hf-tab="${target}"]`)?.click();
  },{signal:events.signal});
  document.addEventListener('input',event=>{
    if(!event.target.matches('[data-hf-note]'))return;
    const detail=event.target.closest('[data-handoff-detail]');
    detail.dataset.dirty='true';
    detailStatus(detail,'');
  },{signal:events.signal});
  globalThis.addEventListener('storage',event=>{
    if(event.key!==null && !event.key.startsWith(prefix))return;
    if(event.key===null)overrides.clear();
    else overrides.delete(event.key);
    refresh();
    const detail=document.querySelector('[data-handoff-detail]');
    if(!detail)return;
    const id=detail.dataset.handoffDetail;
    syncToggle(detail,id);
    if(!detail.dataset.dirty)detail.querySelector('[data-hf-note]').value=valueFor(id,'note');
  },{signal:events.signal});
  const destroy=()=>events.abort();
  teardown=destroy;
  return {refresh,destroy};
}
