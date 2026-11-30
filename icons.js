const paths = {
  overview:'<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
  pipeline:'<rect x="2.5" y="9" width="5" height="6" rx="1.3"/><rect x="16.5" y="2.5" width="5" height="6" rx="1.3"/><rect x="16.5" y="15.5" width="5" height="6" rx="1.3"/><path d="M8 12h1.5a3 3 0 0 0 3-3V8a2.5 2.5 0 0 1 2.5-2.5h1.5M9.5 12a3 3 0 0 1 3 3v1a2.5 2.5 0 0 0 2.5 2.5h1.5"/>',
  runner:'<rect x="3" y="3.5" width="18" height="7" rx="2"/><rect x="3" y="13.5" width="18" height="7" rx="2"/><path d="M7 7h.01M7 17h.01M15 7h3M15 17h3"/>',
  merge:'<circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><path d="M6 7.5v9m12-10v4c0 5-9 3-12 7m9-11 3-3 3 3"/>',
  incident:'<path d="m10 4-8 14a2 2 0 0 0 1.75 3h16.5a2 2 0 0 0 1.75-3L14 4a2.3 2.3 0 0 0-4 0Z"/><path d="M12 9v4m0 3v.4"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l4 2.5"/>',
  calendar:'<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4m9-4v4M4 10h16"/>',
  success:'<path d="m3 13 4 4L19 5m-6 12 3 3 6-7"/>',
  deploy:'<path d="m12 3 7.5 4.5v9L12 21l-7.5-4.5v-9L12 3Z"/><path d="m5 7.7 7 4.3 7-4.3m-7 4.3v8"/>',
  bell:'<path d="M19 10a7 7 0 0 0-14 0c0 6-2 7-2 7h18s-2-1-2-7Zm-10 10a3.4 3.4 0 0 0 6 0"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  arrow:'<path d="M4 12h15m-5-5 5 5-5 5"/>',chev:'<path d="m8 10 4 4 4-4"/>',right:'<path d="m9 6 6 6-6 6"/>',
  menu:'<path d="M3 5h18M3 12h18M3 19h18"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.2"/>',
  activity:'<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  terminal:'<path d="m5 6 5 6-5 6m8 0h6"/>',
  panel:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
  up:'<path d="m7 16 9-9m-7 0h7v7"/>',down:'<path d="m7 8 9 9m-7 0h7v-7"/>',
  check:'<path d="m4 12 5 5L20 6"/>',chevrons:'<path d="m8 8 4-4 4 4m-8 8 4 4 4-4"/>',
  gitlab:'<path d="M12 21 2 14l3-11 3.5 8h7L19 3l3 11-10 7Z"/><path d="m8.5 11 3.5 10 3.5-10"/>',
};
export function icon(name,size=18) {
  return '<svg aria-hidden="true" class="icon" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(paths[name] || paths.layers)+'</svg>';
}
