import { isKind, tools } from "./model.js";

const paths: Record<string, string> = {
  kakuro:'<path fill="#434154" d="M3 3H21V21H3z"/><path stroke="white" d="M4 4L20 20M12 7h5l-2 4M8 13v4M6 15h4"/>',
  kakuru:'<circle cx="12" cy="12" r="9" fill="#e5ddfe" stroke="#5944b0"/><path d="M7 9l2-1v8M12 10q0-4 4-2t-4 8h5" stroke="#5944b0"/>',
  rooms:'<path d="M3 3h18v18H3z" stroke="#245d72"/><path d="M3 3h12v6H9v6H3z" fill="#c3ede9" stroke="#15837b"/><path d="M9 21v-6h6V9h6" stroke="#6746c3"/>',
  signed:'<path d="M3 7h10M8 2v10" stroke="#7042ce" stroke-width="2.4" stroke-linecap="round"/><path d="M11 17h10" stroke="#087d75" stroke-width="2.4" stroke-linecap="round"/>',
  connect:'<path d="M3 3h11v6h7v12H10v-6H3z" fill="#d8cffb" stroke="#6247bf" stroke-width="1.4"/><path d="M8 8v3h7v5" stroke="#6541c1" stroke-width="2"/><circle cx="8" cy="8" r="2" fill="#6541c1"/><circle cx="15" cy="16" r="2" fill="#6541c1"/>',
  linked:'<path d="M5 6h7l6 12M5 18h7l6-12" stroke="#6045cb" stroke-width="2"/><circle cx="5" cy="6" r="3" fill="#c56192"/><circle cx="5" cy="18" r="3" fill="#329473"/><circle cx="18" cy="6" r="3" fill="#329473"/><circle cx="18" cy="18" r="3" fill="#c56192"/>',
  doppelganger:'<path d="M2 2h14v14H2zM9 2v14M2 9h14" fill="#eae6fb" stroke="#6645ca"/><path d="M18 2h4v14h-4z" fill="#fcc983"/><path d="M2 18h14v4H2z" fill="#77b3f4"/><path d="M18 18h4v4h-4z" fill="#4cbaa4"/>',
  grids:'<path d="M2 2h8v8H2zM14 2h8v8h-8zM2 14h8v8H2zM14 14h8v8h-8z" fill="#cdc4fa" stroke="#6147c9"/><path d="M8 8h8v8H8z" stroke="#155e60" fill="#93e2d5"/>',
  escape:'<g stroke="#6045cb" fill="none"><rect x="3" y="7" width="18" height="15" rx="2"/><rect x="10" y="1" width="5" height="5" rx="1"/><path d="m6 13 6-9 5 12" stroke-width="2.5" stroke-linejoin="round"/></g>',
  library:'<g stroke="#6045cb"><rect x="3" y="3" width="4" height="18" rx="1"/><rect x="8" y="3" width="4" height="18" rx="1"/><path d="m14 5 4-1 4 15-4 1zM3 8h9"/></g>',
  ambiguous:'<path d="M4 18 12 6 20 18" stroke="#6b7e99" stroke-width="5" stroke-linecap="round"/>',
  intentions:'<g stroke="#7557c8"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill="#7557c8"/></g>',
  route:'<path d="M4 5h12a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h12" stroke="#087970" stroke-width="2.5"/><circle cx="4" cy="5" r="3" fill="#5741bb"/><circle cx="20" cy="19" r="3" fill="#5741bb"/>',
  'simple-loop':'<path d="M3 3h18v18H3z" stroke="#9893b8"/><path d="M4 4h15v7h-8v8H4Z" stroke="#087970" stroke-width="2.6"/><rect x="15" y="15" width="7" height="7" fill="#30374a" stroke="none"/>',
  masyu:'<path d="M5 19V6h14v13Z" stroke="#6a43dc" stroke-width="2.4"/><circle cx="5" cy="6" r="3.7" fill="#27253b"/><circle cx="12" cy="19" r="3.7" fill="white" stroke="#27253b" stroke-width="1.9"/>',
  yajilin:'<rect x="2" y="2" width="10" height="10" fill="#c5cbd4"/><path d="M4 7h6M7 4l3 3-3 3" stroke="#192131"/><rect x="15" y="3" width="7" height="8" fill="#243044"/><path d="M6 14v5h13v-5" stroke="#7043d1" stroke-width="2.5"/>',
  slitherlink:'<path d="M4 20V4h16v16" stroke="#017b74" stroke-width="2.6"/><text x="12" y="16" text-anchor="middle" font-weight="700" font-size="12" fill="#182c32" stroke="none">3</text>',
  loops:'<path d="M3 3h18v18H3z" stroke="#017b74" stroke-width="2.3"/><path d="M7 7h10v10H7z" stroke="#6940dc" stroke-width="2.3"/>',
  runs:'<path d="M2 4h20v16H2zM2 12h20M9 4v16M16 4v16" stroke="#9693b5"/><path d="M9 4v8H2m14 0v8" stroke="#4c34ad" stroke-width="2.7"/><path fill="#383452" d="M16 4h6v8h-6z"/>',
  'one-up':'<path d="M2 2h20v20H2zM2 8h20M2 15h20M9 2v20M16 2v20" stroke="#9693b5"/><path d="M9 2v6H2m7 14v-7h13M16 2v6" stroke="#4c34ad" stroke-width="2.8"/>',
  fill:'<path d="M2 2h20v20H2zM10 2v9h12M2 16h8v6" stroke="#5b42c2"/><path d="M14 5h4l-4 3h4M14 14h4v3h-3h3v3h-4" stroke="#087970" stroke-width="1.55"/>',
  chaos:'<path d="M2 2h20v20H2zM9 2v6h6v7h7M2 15h7v7M9 15v-4" stroke="#5441b1"/><path d="M5 9h7M17 19v-7" stroke="#008979" stroke-width="3"/>',
  lits:'<path d="M3 3h18v6h-6v12H9V9H3Z" stroke="#315b92" fill="#bad9ff"/><path d="M9 3v6h6V3M9 15h6" stroke="#315b92"/>',
  snake:'<g stroke="#137d75"><path d="M5 19h12a3.5 3.5 0 0 0 0-7H7a3.5 3.5 0 0 1 0-7h10" stroke-width="3"/><circle cx="18" cy="5" r="3" fill="#137d75"/></g>',
  stars:'<path d="m12 2 3 6.5 7 .9-5.2 5.1 1.4 7L12 18l-6.2 3.5 1.4-7L2 9.4l7-.9z" stroke="#b27910" fill="#f9cf70"/>',
  cave:'<path d="M2 2h13v6H8v8H2zm14 13h6v7H9v-6z" fill="#43776e" stroke="none"/><path d="M12 11h9M12 11v3" stroke="#6e44df" stroke-width="2"/>',
  ships:'<path d="M6 3h9l6 4-6 4H6a4 4 0 0 1 0-8" stroke="none" fill="#5142b0"/><path d="M8 3v8m6-8v8" stroke="#fff"/><path d="M2 16q3-3 6 0t6 0 7 0M2 21q3-3 6 0t6 0 7 0" stroke="#218678"/>',
  park:'<path d="M2 2h6v14h7v6H2z" stroke="none" fill="#5142b0"/><path d="M10 2h12v6h-5v6h-6z" fill="#218678" stroke="none"/><circle cx="19" cy="19" r="2.4" stroke="#403b65"/>',
  kuromasu:'<path d="M2 2h6v6H2zm14 14h6v6h-6z" fill="#403b65" stroke="none"/><path d="M3 12h18M12 3v18" stroke="#218678"/><circle cx="12" cy="12" r="4" fill="#fcfbff" stroke="#6e44df"/>',
  nonogram:'<path d="M7 7h15v15H7zM7 12h15M7 17h15M12 7v15M17 7v15" stroke="#17685f"/><path d="M12 7h5v15h-5zM7 12h15v5H7z" fill="#17685f" stroke="none"/><text x="1" y="17" font-size="8" fill="#56378d" stroke="none">3</text><text x="12" y="6" font-size="8" fill="#56378d" stroke="none">3</text>',
  streams:'<path d="M8 8h14v14H8zM8 15h14M15 8v14" stroke="#17685f"/><path d="M8 8h14v7h-7v7H8z" stroke="none" fill="#17685f"/><text x="1" y="15" font-size="10" fill="#56378d" stroke="none">?</text><text x="9" y="10" font-size="12" fill="#56378d" stroke="none">*</text>',
  aqre:'<path d="M2 2h20v20H2zM2 16h8V9h12" stroke="#6940aa"/><path d="M11 10h10v5H11zM3 17h12v4H3z" fill="#17685f" stroke="none"/><text x="4" y="10" font-size="9" font-weight="700" fill="#56378d" stroke="none">2</text>',
  mines:'<circle cx="12" cy="12" r="6" fill="#17685f" stroke="none"/><path d="M12 2v20M2 12h20M5 5l14 14M5 19L19 5" stroke="#17685f"/><circle cx="10" cy="10" r="1.5" fill="#fff" stroke="none"/>',
  kurotto:'<circle cx="10" cy="10" r="8" fill="white" stroke="#29294c"/><text x="10" y="14" stroke="none" font-size="11" font-weight="700" text-anchor="middle" fill="#29294c">4</text><path d="M18 14h5v9h-9v-5h4z" fill="#379890" stroke="none"/>',
  nurikabe:'<path d="M2 3h6v6h7V3h7v12H9v7H2z" fill="#479795" stroke="none"/><text x="17" y="23" stroke="none" font-size="10" font-weight="700" text-anchor="middle" fill="#31295a">3</text>',
  tapa:'<path d="M3 3h18v18H3z" stroke="#605287"/><path d="M3 3h7v7H3zM14 14h7v7h-7z" fill="#379890" stroke="none"/><path d="M14 6h3l-3 4h3M6 14l1-1v5" stroke="#6045cb" stroke-width="1.65"/>',
  yin:'<circle cx="12" cy="12" r="10"/><path fill="currentColor" d="M12 2a10 10 0 0 0 0 20c-7-3 7-14 0-20"/>',
  template:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h5m8 0h5M12 3v5m0 8v5"/><circle cx="12" cy="12" r="4"/>',
  group:'<g stroke="#6546cd"><rect x="2" y="3" width="7" height="7" rx="2"/><rect x="2" y="14" width="7" height="7" rx="2"/><path d="M9 6.5h4v11H9m4-5.5h4"/><circle cx="20" cy="12" r="2.8" fill="#6546cd"/></g>',
  values:'<rect x="2" y="2" width="20" height="20" rx="3"/><path d="M6 10l2-2v8m5-8h4l-3 4q6 5-1 4"/>',
  shading:'<circle cx="12" cy="12" r="10"/><path fill="currentColor" d="M12 2a10 10 0 0 0 0 20c-7-3 7-14 0-20"/>',
  down: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  close: "M6 6l12 12M6 18L18 6",
  segmentSum:
    '<g stroke="#3786cc"><path d="M3 19 21 5" stroke-width="4"/><circle cx="12" cy="12" r="4" fill="#3786cc" stroke="white"/></g>',
  machine:
    '<g stroke="#167b7b"><circle cx="5" cy="12" r="3.5"/><circle cx="18" cy="12" r="4.8"/><circle cx="18" cy="12" r="2"/><path d="M8 12h5M4 8C4 1 18 1 18 7m-3-2 3 2 2-3"/></g>',
  center:
    '<rect x="2" y="2" width="20" height="20" rx="4"/><path d="M6 10l2-1v6m-1 0h2m3-5q4-3 4 0l-4 5h5"/>',
  corner: '<rect x="2" y="2" width="20" height="20" rx="4"/><path d="M5 7l2-1v5m8-4q3-3 3 0l-3 4h4"/>',
  search: "M20.5 20.5L16 16M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0",
  save: "M7 18H6a4.5 4.5 0 0 1-.2-9A6.5 6.5 0 0 1 18.5 8a5 5 0 0 1-.5 10H7m2-6 2 2 4-4",
  set: "M3 21l1-5L17 3a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20zM15 5l4 4",
  play: "M6 3l14 9-14 9z",
  undo: "M9 4l-6 6 6 6M3 10h11a6 6 0 0 1 0 12h-2",
  redo: "M15 4l6 6-6 6m6-6H10a6 6 0 0 0 0 12h2",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12 12 14M12 17v.25",
  export: "M12 15V2M7 7l5-5 5 5M3 11v8q0 2 2 2h14q2 0 2-2v-8",
  given:
    '<rect x="2" y="2" width="20" height="20" rx="4"/><path stroke-width="2.4" d="M9 9l3.5-2v10M9 17h7"/>',
  select: "M3 2l17 10-8 1.5-4 7zM12 14l5 7",
  erase: "M3 13l10-10q1-1 2 0l6 6q1 1 0 2L11 21H8l-5-5q-1-1 0-3M8 9l8 8M11 21h10",
  thermo:
    '<path stroke="#a0a0a8" stroke-width="4" d="M6 18L20 4"/><circle fill="#a0a0a8" stroke="none" r="5" cx="6" cy="18"/>',
  sky: '<path d="M2 21h20M4 20v-8h5v8m0 0V4h6v16m0 0V9h5v11"/><path d="M2 9 9 3l11-1" stroke="#6546cd"/>',
  hiddenSky: '<path d="M2 21h20M4 20V5h6v15m6 0V2h5v18"/><path d="M10 20v-9h6v9M2 8h14" stroke="#6546cd" stroke-dasharray="2 2"/>',
  broken: '<circle cx="6.5" cy="6.5" r="4"/><path d="m5 20 15-15m-8 0h8v8" stroke="#715b98" stroke-width="2.5" stroke-linecap="round"/>',
  same: '<path d="M3 3h8v8H3zM13 13h8v8h-8z" stroke="#683fc5" stroke-dasharray="2 2"/><path d="M14 5h7M14 8h7M3 16h7M3 19h7" stroke-linecap="round"/>',
  ten: '<path d="M4 5H19V18H11" stroke="#7452d9" stroke-width="4"/><path d="M1.5 13 3 12v7 M6 13q0-2 2-2t2 2v4q0 2-2 2t-2-2Z" stroke-width="1.5"/>',
  lunchbox: '<path d="M5 8V18H19V6" stroke="#e9a65f" stroke-width="4"/><path d="M2 3h4L3 9" stroke-width="2"/>',
  lockout: '<path d="M2 17 7 12 12 17 7 22 2 17ZM12 7 17 2 22 7 17 12 12 7ZM9.5 14.5 14.5 9.5" stroke="#9679cd" stroke-width="2.2"/>',
  arrow: "M12 17a5.3 5.3 0 1 1-10.6 0 5.3 5.3 0 1 1 10.6 0M11 13L22 3m-6 1 6-1-1 6",
  counting: '<g stroke-width="1.7" stroke="#a5540c" fill="none"><circle cx="7" cy="7" r="5"/><circle cx="17" cy="17" r="5"/></g><path d="M5.5 6a1.6 1.6 0 1 1 2.9 1L5.6 9.4H9m6.5 6.6a1.6 1.6 0 1 1 2.9 1l-2.8 2.4H19" stroke-width="1.25" fill="none"/>',
  rellik: '<rect x="2" y="2" width="20" height="20" rx="3" stroke-dasharray="3 2"/><path d="M7 10h10M7 14h10M15 6l-6 12" stroke="#5842c2" stroke-width="2.2"/>',
  tomtom: '<rect x="1.5" y="1.5" width="21" height="21" rx="3"/><path d="M5 8h6M8 5v6m6-3h5M6 14l4 5m0-5-4 5m8-2.5h5"/><path stroke-width="2.3" d="M16.5 14v.1m0 4.9v.1"/>',
  killer: '<rect x="1.5" y="2" width="21" height="20" rx="4" stroke-dasharray="3 3"/>',
  palindrome: '<path stroke-width="3.6" stroke="#9898a0" d="M2 15l6-6 5 5 7-7"/>',
  white: '<circle cx="12" cy="12" r="7.2" stroke="#181820" fill="white"/>',
  black: '<circle cx="12" cy="12" r="7.2" stroke="#181820" fill="#181820"/>',
  x: "M6 5L18 19M6 19L18 5",
  v: "M5 5l7 14 7-14",
  xv: "M2 7l8 10M2 17l8-10m3 0 4 10 5-10",
  count: '<path d="M9 3 6 21M18 3l-3 18M4 9h17M3 15h17"/>',
  path: '<circle cx="5" cy="6" r="2.6"/><path d="M8 6h9a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h13m-4-4 4 4-4 4"/>',
  global: '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M3 12h18"/>',
  details:
    '<circle cx="4" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="20" cy="12" r="1.4" fill="currentColor"/>',
  difference: '<circle cx="12" cy="12" r="8"/><path d="M9 10a3 3 0 1 1 5 2l-5 4h6"/>',
  ratio:
    '<circle cx="12" cy="12" r="8" fill="currentColor"/><path d="M9 10a3 3 0 1 1 5 2l-5 4h6" stroke="white"/>',
  less: "M17 4 6 12l11 8",
  odd: '<circle cx="12" cy="12" r="8" fill="#d3d4dc"/>',
  even: '<rect x="4" y="4" width="16" height="16" fill="#d3d4dc"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  square: '<rect x="3" y="4" width="18" height="16"/>',
  text: "M4 8V4h16v4M12 4v16m-4 0h8",
  shade: '<rect x="3" y="3" width="18" height="18" fill="#ffe395" stroke="none"/>',
  light: '<circle cx="12" cy="12" r="8" fill="#ffd86d" stroke="none"/>',
  reveal: "M3 12h18m-7-7 7 7-7 7",
  dot: '<circle r="4.5" cx="5.5" cy="12"/><circle fill="currentColor" r="4.5" cx="18.5" cy="12"/>',
  more: Array.from(
    { length: 9 },
    (_, i) =>
      `<circle fill="currentColor" stroke="none" r="1.65" cx="${5 + 7 * (i % 3)}" cy="${5 + 7 * Math.floor(i / 3)}"/>`,
  ).join(""),
  cosmetics:
    '<path d="M12 22A10 10 0 1 1 22 12c0 5-4 4-7 4-5 0 1 6-3 6Z"/><path stroke-width="3" d="M6.5 12h.1M9 7.5h.1M14.5 7h.1M18 11h.1"/>',
  fog: "M7 19H6a4.5 4.5 0 0 1-.2-9A6.5 6.5 0 0 1 18.5 9a5 5 0 0 1-.5 10H7Z",
  grid: '<rect x="2" y="2" width="20" height="20" rx="2"/><path d="M2 11h20M11 2v20"/>',
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  fit: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  delete: "M2 12l6-8h12q2 0 2 2v12q0 2-2 2H8zM11 9l6 6m-6 0 6-6",
  check: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7.5 12l3 3 6-6",
  candidates:
    '<rect x="3" y="3" width="18" height="18" rx="3"/><path stroke-width="2.6" d="M8 8h.1M16 8h.1M8 16h.1M16 16h.1"/>',
  eye: "M1 12Q12-3 23 12Q12 27 1 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  hide: "M2 2l20 20M9 5q8-2 14 7l-3 4M5 7l-4 5q7 10 16 6",
  logic: "M4 6h.5M4 12h.5M4 18h.5M9 6h12M9 12h12M9 18h12",
  analyze: '<path stroke-width="3.5" d="M5 20v-6m7 6V8m7 12V3"/>',
  recipe:
    '<circle cx="5" cy="6" r="3"/><circle cx="19" cy="6" r="3"/><circle cx="12" cy="19" r="3"/><path d="M8 6h8M6.5 9l4 7m7-7-4 7"/>',
  trash: "M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7",
};
export function icon(name: string) {
  const data =
    paths[name] ?? (isKind(name) ? `<path d="M3 19 21 5" stroke="${tools[name][2]}" stroke-width="5"/>` : "");
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${data.startsWith("<") ? data : `<path d="${data}"/>`}</svg>`;
}

export function escapeHtml(value: unknown) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
