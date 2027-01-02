import { arrowGlyph, yajilinRules, type Direction, type Paint } from "./yajilin.js";
import { pairKey } from "./grid-geometry.js";
import { changeBlocks, crossRules, scopeAtCell, setCrossTotal } from "./cross-sums.js";
import { defaultSumKey, drawTotalPanel, totalPanel } from "./cross-sum-controls.js";
import { setWall } from "./grid-wall-map.js";
import { startStroke, type StrokePath } from "./grid-stroke.js";
import { ordering, paintNumberRoom, roomDescription, roomName, roomStyle, roomStyles, separation, type RoomStyle } from "./number-rooms.js";
import { loopClue, writeLoopClue, type LoopClue, type LoopSurvey } from "./loop-survey.js";
import { canApply, loopChoices, loopClueName, loopCount, optionText } from "./loop-options.js";
import { setLink, pearlRules, borderRules, loopNames, type Layer, type Link } from "./grid-loops.js";
import {
  checkClue,
  checkGrid,
  coordKey,
  rowOf,
  colOf,
  box,
  gridSymbol,
  gridField,
  includeZero,
  largestHouses,
  shareDigits,
  newGrid,
  usesFrame,
  presets,
  publicGrid,
  strokes,
  type CustomGrid,
  type GridClue,
  type Preset,
  type Stroke,
} from "./custom-grid.js";
import { gridBox, gridSVG } from "./grid-svg.js";
import { GridWorkspace } from "./grid-workspace.js";
import { countMarks, templateRules } from "./puzzle-types.js";
import { gridCountPanel } from "./grid-count-panel.js";
import { playerExportControls } from "./puzzlink-editor.js";
import type { GridResult, GridRequest } from "./grid-analysis.js";
import { defaultGap, range } from "./model.js";
import { bit, digits } from "./rules.js";
import { Tasks } from "./session.js";
import { escapeHtml as esc } from "./icons.js";
import { heading, options } from "./ui.js";

const modes = { given: "Digit", intention: "Intention", clue: "Draw", hole: "Cutout", play: "Playtest" };
const loopModes = {
  track: "Segments",
  number: "Counts",
  portal: "Portals",
  hole: "Cutout",
  play: "Playtest",
};
const singleModes = { track: "Segments", hole: "Cutout", play: "Playtest" };
const pearlModes = { white: "○ White", black: "● Black", ...singleModes };
const yajilinModes = { arrow: "Arrows", ...singleModes, track: "Loop & shade" };
const countModes = { number: "Counts", ...singleModes };
type Mode = keyof typeof modes | keyof typeof loopModes | keyof typeof pearlModes | "arrow" | "wall" | "rooms" | "totals";
function defaultMode(q: CustomGrid): Mode {
  if (q.sums) return "totals";
  if (q.rooms) return "rooms";
  if (q.loops?.yajilin) return "arrow";
  if (q.loops?.only === "cells") return "white";
  if (q.loops?.only === "borders") return "number";
  return q.runs ? "wall" : q.loops ? "track" : "given";
}
function loopPreset(q: CustomGrid): Preset {
  if (q.loops?.yajilin) return "yajilin";
  return q.loops?.only === "cells" ? "masyu" : q.loops?.only === "borders" ? "slitherlink" : "loops";
}
function select(values: Record<string, string>, chosen: string) {
  return Object.entries(values)
    .map(([k, v]) => `<option value="${k}" ${chosen === k ? "selected" : ""}>${v}</option>`)
    .join("");
}
const buttons = (values: Record<string, string>) =>
  Object.entries(values)
    .map(([k, v]) => `<button class="btn" data-mode="${k}">${v}</button>`)
    .join("");
function file(p: CustomGrid, data: string, ext: string, mime = "application/json") {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = (p.title.replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "Grid") + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function customGridEditor(
  host: HTMLElement,
  preset?: Preset,
  size?: number,
  height?: number,
  imported?: CustomGrid,
) {
  const workspace = new GridWorkspace(preset, size, height, imported),
    tasks = new Tasks();
  let p = workspace.puzzle,
    g = checkGrid(p);
  const symbol = (d: number) => p.template ? ["", "Dark", "Light"][d] : gridSymbol(p, d);
  let countPanel: (() => void) | undefined;
  let growing = false;
  let comparingRooms = false;
  let sumKey: number | undefined;
  let allTotals = false;
  let shadeBrush = -1;
  const printing = () => !!p.template && shadeBrush >= 0 && !candidates && !answer;
  const fixedMarks = () => countMarks(g.width, gridField(p));
  let timer = 0,
    selected = g.active[0],
    mode: Mode = defaultMode(p),
    kind: Stroke = "thermo";
  let connectedDigits = [1],
    editingArea = -1;
  let path: number[] = [],
    entries: Record<number, number> = {},
    attempts: Record<number, number>[] = [];
  let result: GridResult | undefined, answer: number[] | undefined, preview: GridClue | undefined;
  let sample = -1,
    cap = p.loops && g.active.length <= 9 ? 250 : 100,
    inspect = 0,
    zoom = 0,
    candidates = false;
  let countPen = 2;
  let arrowPen: Direction | "block" | "erase" = "right",
    arrowCount = 1;
  let surveyMode: "cell" | "map" | undefined,
    survey: LoopSurvey | undefined,
    surveyBusy = false;
  let layer: Layer = p.loops?.only ?? "cells",
    scope: Layer | undefined,
    pen: "line" | "block" | "inspect" | "shade" | "visit" = "line";
  let privatePen = false,
    portalStart: number | undefined,
    chosen: Omit<Link, "value"> | undefined;
  let playLinks: Link[] = [],
    playPaint: Paint = {},
    playPast: [Link[], Paint][] = [];
  let mapWalls = !!p.runs && g.active.length <= 36;
  const get = (id: string) => host.querySelector<HTMLElement>("#cg-" + id)!;
  const input = (id: string) => get(id) as HTMLInputElement;
  const button = (id: string) => get(id) as HTMLButtonElement;
  const on = (id: string, f: () => void) => (get(id).onclick = () => guard(f));
  const pressed = (id: string, value: boolean) => get(id).setAttribute("aria-pressed", String(value));
  const active = () => mode === "play";
  const say = (s = "") => {
    get("warning").textContent = s;
  };
  function guard(f: () => void) {
    try {
      say();
      f();
    } catch (e) {
      say((e as Error).message);
    }
  }
  function cancel() {
    clearTimeout(timer);
    tasks.cancel();
  }
  host.innerHTML =
    heading("Custom grids", "dismiss") +
    `
 <div class="lab-body"><section class="lab-board">
 <div id="cg-tools" class="brushes">${buttons(modes)}</div>
 <div id="cg-room-tools" hidden>
 <div class="spread"><select aria-label="Room rules" id="cg-room-style">${Object.entries(roomStyles).map(([k,s])=>`<option value="${k}">${s.name}</option>`).join("")}<option value="custom">Custom rules</option></select>
 <button class="link" id="cg-room-options" aria-expanded="false">Edit rules</button></div>
 <div id="cg-room-config" hidden>
 <label>Equal digits<select id="cg-apart">${select(separation,"sides")}</select></label>
 <label>Inside a room<select id="cg-order">${select(ordering,"down")}</select></label>
 </div>
 <div class="brushes"><button class="btn" id="cg-grow" aria-pressed="false">Extend</button><button class="btn" id="cg-split">Split cell</button><button class="btn" id="cg-moves" aria-pressed="false">Compare</button></div>
 </div>
 <div id="cg-shades" class="brushes" hidden>
 <button data-shade="1">● Dark</button><button data-shade="2">○ Light</button>
 <button data-shade="0">Erase</button><button data-shade="-1">Inspect</button>
 </div>
 <div id="cg-wallbar" class="spread"><small id="cg-runs"></small><button class="btn" id="cg-map">Find pairs</button></div>
 <div class="brushes" id="cg-arrow">
 <select aria-label="Arrow count" id="cg-arrow-count">${options(range(16), 1)}</select>
 ${Object.entries(arrowGlyph)
   .map(([k, v]) => `<button data-aim="${k}" aria-label="Point ${k}">${v}</button>`)
   .join("")}
 <button data-aim="block" title="Blocked cell without an arrow">Block</button><button data-aim="erase" aria-label="Erase arrow or block">⌫</button></div>
 <div id="cg-loopbar" class="stack">
 <div class="brushes" id="cg-layers" role="group" aria-label="Draw on"><button data-layer="cells">Centers</button><button data-layer="borders">Borders</button></div>
 <div class="brushes" id="cg-pens"><button data-pen="line">Line</button><button data-pen="block">× Block</button><button data-pen="shade">Shade</button><button data-pen="visit">Visit</button><button data-pen="inspect">Inspect</button><button id="cg-intend">Intend</button></div>
 </div>
 <div class="lab-actions" id="cg-box-tools"><select id="cg-box-tool" aria-label="Box tool"><option value="inspect">Inspect box</option><option value="fixed">Require box</option><option value="excluded">Exclude box</option><option value="goals">Intend privately</option></select><button class="btn" id="cg-other-boxes">Different boxes</button></div>
 <div id="cg-clue" class="lab-line">
   <label>Draw<select id="cg-kind">${select(strokes, kind)}</select></label>
   <label id="cg-parameter"><span>Sum</span><input type="number" id="cg-value" min="1" max="512" value="10"></label>
   <button class="btn" id="cg-cancel">Clear</button>
   <button class="btn" id="cg-apply">Apply</button>
 </div>
 <div id="cg-connect" class="stack">
   <div class="spread"><strong id="cg-area"></strong><label class="flex">Exact size<input type="number" id="cg-size-limit" min="1" placeholder="Any"></label></div>
   <div class="brushes" id="cg-values"></div>
 </div>
 <div class="lab-actions" id="cg-group"><button class="btn" id="cg-row-group">Row</button><button class="btn" id="cg-col-group">Column</button><button class="btn" id="cg-rect">Rectangle</button></div>
 <div class="spread cg-strip"><strong id="cg-cell"></strong><label><select id="cg-view" aria-label="Zoom"></select></label>
 <button id="cg-undo" class="link">Undo</button><button id="cg-redo" class="link">Redo</button></div>
 <div id="cg-scroll"><svg id="cg-grid" tabindex="0" role="group" aria-label="Puzzle grid. Use arrow keys to select and type a digit."></svg></div>
 <div id="cg-room-results" hidden></div>
 ${totalPanel}
 <div id="cg-numbers" class="dark-digits">${[0, 1, 2, 3, 4].map((i) => `<button data-count="${i}">${i}</button>`).join("")}<button data-count="-1" aria-label="Clear count">⌫</button></div>
 <div id="cg-loop-checks" class="stack" hidden>
 <div class="brushes"><button class="btn" id="cg-compare">Compare cell</button><button class="btn" id="cg-clue-map">Map clue</button></div>
 <div id="cg-compare-rows" hidden></div>
 <button class="link" id="cg-complete" hidden>Finish check</button>
 </div>
 <div id="cg-pad" class="dark-digits"></div>
 <div class="lab-actions" id="cg-occupancy"><button class="btn" id="cg-empty">× Empty</button><button class="btn" id="cg-filled">● Contains a digit</button></div>
 <small id="cg-help"></small><small role="alert" class="danger" id="cg-warning"></small>
 <div class="preview-box">
 <div class="spread"><strong id="cg-status" role="status"></strong><button class="link" id="cg-stop">Stop</button></div>
 <div class="lab-actions" id="cg-views"><button id="cg-public">Clues</button><button id="cg-candidates">Candidates</button><button id="cg-example">Example</button><button id="cg-next">Next</button></div>
 <div id="cg-scope"><small>Count distinct</small><div class="brushes"><button data-scope="all">All</button><button data-scope="cells">Centers</button><button data-scope="borders">Borders</button></div></div>
 <div id="cg-frequency"></div>
 </div>
 </section><section class="lab-controls">
 <div class="spread"><strong id="cg-title"></strong><small id="cg-saved"></small></div>
 <div id="cg-info">
 <div class="spread"><span id="cg-summary"></span><button class="link" id="cg-edit-digits" aria-expanded="false" aria-controls="cg-alphabet">Edit digits</button></div>
 <div id="cg-alphabet" hidden>
 <div class="lab-line"><label>Highest digit<select id="cg-symbols"></select></label>
 <label class="flex"><input id="cg-zero" type="checkbox">Include zero</label></div>
 <small>Existing digits keep their values. Backspace or Delete clears a cell.</small>
 </div>
 </div>
 <div id="cg-loop-rules" class="stack"><label class="flex"><input type="checkbox" id="cg-separate">Loops cannot cross</label>
 <label class="flex"><input type="checkbox" id="cg-gray">Gray clue cells</label>
 <small></small></div>
 <div id="cg-setup" class="stack">
 <div class="lab-line">
 <label>Saved grids<select id="cg-docs"></select></label>
 <button class="btn" id="cg-copy">Duplicate</button>
 </div>
 <div class="lab-line"><label>New grid<select id="cg-shape">${select(presets, preset ?? (p.sums ? p.sums.kind : p.rooms ? "rooms" : p.doppelganger ? "doppelganger" : p.runs ? "runs" : p.loops ? loopPreset(p) : p.frame ? "rectangle" : p.hex ? "hex" : "samurai"))}</select></label><label><span id="cg-width">Order</span><select id="cg-size"></select></label><label id="cg-height-label">Height<select id="cg-height"></select></label><button class="primary" id="cg-create">Create</button></div>
 <details id="cg-details"><summary>Title, rules and board positions</summary>
 <div class="stack">
 <label>Title<input id="cg-name" maxlength="100"></label>
 <label>Author<input id="cg-author" maxlength="100"></label>
 <label>Original puzz.link puzzle<input id="cg-source" readonly></label>
 <div class="lab-actions" id="cg-houses">${["rows", "columns", "regions"].map((k) => `<label class="flex"><input type="checkbox" id="cg-${k}"><span></span></label>`).join("")}</div>
 <div id="cg-range" class="stack">
 <div id="cg-common">
 <label class="flex"><input type="checkbox" id="cg-shared" aria-describedby="cg-sharednote"><span id="cg-sharedlabel">Same digits in the largest groups</span></label>
 <small id="cg-sharednote"></small>
 </div>
 <label>Equal counts per board<select id="cg-quota"></select></label>
 <small id="cg-quotanote"></small>
 <label class="flex"><input type="checkbox" id="cg-king">Anti-king</label>
 <label class="flex"><input type="checkbox" id="cg-paired">Different digits at corresponding cells on each board</label>
 </div>
 <small id="cg-rules"></small>
 <div id="cg-overlap"><div id="cg-positions"></div>
 <div class="lab-line"><label>Top row<input id="cg-row" type="number" value="1" min="1"></label>
 <label>Left column<input id="cg-col" type="number" value="1" min="1"></label>
 <button id="cg-add" class="btn">Add board</button></div></div></div>
 </details>
 </div>
 <div class="lab-line" id="cg-limit"><label>Count up to<input type="number" id="cg-cap" min="1" max="10000" value="${cap}"></label>
 <small>Applies to total solutions, each candidate and line trials.</small></div>
 <div id="cg-trial"><div class="lab-line"><label>Length<input id="cg-length" type="number" min="2" max="32" value="3"></label>
 <button class="btn" id="cg-find">Test from here</button></div><div id="cg-options"></div></div>
 <div id="cg-goal"></div>
 <div id="cg-placed"></div>
 <div id="cg-files" class="stack">
 <h3>Save and share</h3>
 <div class="lab-actions"><button class="btn" id="cg-private">Editable file</button><button class="btn" id="cg-import">Open file</button><input type="file" hidden id="cg-file" accept=".json"></div>
 <div class="lab-actions"><button id="cg-share" class="btn">Public puzzle</button><button class="btn" id="cg-svg">Artwork (SVG)</button></div>
 <details id="cg-player"><summary>Copy or open puzz.link</summary><div id="cg-link"></div></details>
 <small>Only editable files include intentions. Open custom grid files here. SudokuPad export is unavailable for these layouts.</small>
 </div>
 <div id="cg-play" class="stack"><button class="primary" id="cg-check">Check entries</button><button class="btn" id="cg-clear">Reset playtest</button><small>Entries are separate from givens. Leave Playtest to edit the puzzle.</small></div>
 </section></div>`;
  const svg = host.querySelector<SVGSVGElement>("#cg-grid")!,
    scroll = get("scroll");
  const selectSizes = () => {
    const shape = input("shape").value;
    const hex = shape === "hex";
    const framed = usesFrame(shape);
    get("width").textContent = framed ? "Width" : "Order";
    get("height-label").hidden = !framed;
    if (framed) {
      const sizes = range(15).map((i) => i + 2);
      const size =
        shape === "loops" ? 3 : shape === "yajilin" || shape === "masyu" || shape === "slitherlink" ? 10 : 4;
      input("size").innerHTML = options(sizes, p.frame?.width ?? size);
      input("height").innerHTML = options(sizes, p.frame?.height ?? size);
      return;
    }
    if (shape === "doppelganger") {
      input("size").innerHTML = options(range(12).map(i => i+4), p.n >= 4 && p.n < 16 ? p.n : 9);
      return;
    }
    if (input("shape").value === "deconstruction") {
      input("size").innerHTML = options([4, 6, 9], [4, 6, 9].includes(p.n) ? p.n : 9);
      return;
    }
    input("size").innerHTML = options(
      range(14)
        .map((i) => i + 3)
        .filter((n) => !hex || n % 2 === 1),
      hex ? (p.n % 2 ? p.n : 7) : p.n,
    );
  };
  input("shape").onchange = selectSizes;
  selectSizes();
  function updatePlayer() {
    const target = get("link");
    target.innerHTML = "";
    if ((!p.loops?.only && !p.template && !p.rooms && !p.sums) || !(get("player") as HTMLDetailsElement).open) return;
    target.innerHTML = playerExportControls(p);
    const url = target.querySelector<HTMLInputElement>("#pl-url");
    if (!url) return;
    url.onclick = () => url.select();
    const copy = button("copy-player");
    copy.onclick = async () => {
      url.select();
      try {
        await navigator.clipboard.writeText(url.value);
        copy.textContent = "Copied";
      } catch {
        copy.textContent = "Copy manually";
      }
    };
  }
  get("player").ontoggle = () => {
    updatePlayer();
    if ((get("player") as HTMLDetailsElement).open) get("player").scrollIntoView({ block: "nearest" });
  };
  function lists() {
    host.querySelector(".panel-heading h2")!.textContent = p.sums ? presets[p.sums.kind] : p.rooms ? roomName(p.rooms) : p.template ? p.template.definition.name : p.loops?.only
      ? presets[loopPreset(p)]
      : "Custom grids";
    const tools = p.loops?.yajilin
      ? yajilinModes
      : p.loops?.only === "cells"
        ? pearlModes
        : p.loops?.only === "borders"
          ? countModes
          : loopModes;
    get("tools").innerHTML = p.sums
      ? buttons({totals:"Sums",hole:"Blocks",given:"Digit",intention:"Intention",clue:"Draw",play:"Playtest"})
      : p.rooms
      ? buttons({rooms:"Rooms",given:"Digit",intention:"Intention",clue:"Draw",play:"Playtest"})
      : p.template
      ? '<button class="btn" id="cg-count">Counts</button>' + buttons({ given: "Marks", intention: "Intention", play: "Playtest" })
      : buttons(p.loops ? tools : p.runs ? { wall: "Walls", ...modes } : modes);
    if (p.template) on("count", openCounts);
    get("shades").hidden = !p.template;
    get("layers").hidden = !!p.loops?.only;
    input("separate").parentElement!.hidden = !!p.loops?.only;
    input("gray").parentElement!.hidden = !p.loops?.yajilin;
    input("gray").checked = !p.loops?.yajilin?.plainArrows;
    get("player").hidden = !p.loops?.only && !p.template && !p.rooms && !p.sums;
    updatePlayer();
    get("loop-rules").querySelector("small")!.textContent = p.loops?.yajilin
      ? yajilinRules
      : p.loops?.only === "cells"
        ? pearlRules
        : p.loops?.only === "borders"
          ? borderRules
          : "Draw one closed loop through purple centers and another along teal borders. Each loop may skip points. Numbers count the four borders around a square. Matching letters allow a jump between centers.";
    input("separate").checked = !!p.loops?.separate;
    get("houses").hidden = !!p.loops || !!p.template || !!p.rooms || !!p.sums;
    if (p.rooms) {
      input("room-style").value = roomStyle(p.rooms) ?? "custom";
      input("apart").value = p.rooms.apart;
      input("order").value = p.rooms.order;
    }
    get("docs").innerHTML = workspace.documents
      .map(
        (q, i) => `<option value="${i}" ${i === workspace.index ? "selected" : ""}>${esc(q.title)}</option>`,
      )
      .join("");
    input("name").value = p.title;
    input("author").value = p.author ?? "";
    input("source").value = p.puzzLinkSource ?? "";
    input("source").parentElement!.hidden = !p.puzzLinkSource;
    get("title").textContent = p.title;
    get("saved").textContent = workspace.status;
    const shared = g.active.filter((i) => g.sets.get(i)!.length > 1).length;
    const alphabet = p.template ? `${p.template.counts.filter(v=>v>=0).length} counts` : symbol(1) + "–" + symbol(g.symbols);
    get("summary").textContent = p.doppelganger
      ? `Doppelganger · ${p.n}×${p.n} · ${alphabet}`
      : p.frame
        ? `${p.frame.width}×${p.frame.height} · ${g.active.length} cells · ${p.loops ? presets[loopPreset(p)] : p.runs ? "One Up · " + p.runs.walls.length + (p.runs.walls.length === 1 ? " wall" : " walls") : alphabet}`
        : g.packing
          ? `${g.width}×${g.height} · place ${p.n} boxes of ${g.packing.height}×${g.packing.width} · 1–${p.n}`
          : `${p.hex ? "Hexagon" : p.boards.length === 1 ? "Square" : p.boards.length + " boards"} · ${g.active.length} cells${shared ? " · " + shared + " shared" : ""} · ${alphabet}`;
    const largest = largestHouses(g.houses);
    const length = largest[0]?.length ?? 0;
    const useful = largest.length > 1 && length < g.symbols;
    const sharedSet = !!p.sharedSet;
    input("shared").checked = sharedSet;
    get("common").hidden = !useful && !sharedSet;
    const unit = !p.hex && largest.length && largest.every((h) => h.every((i) => rowOf(i) === rowOf(h[0])))
      ? "row"
      : !p.hex && largest.length && largest.every((h) => h.every((i) => colOf(i) === colOf(h[0])))
        ? "column"
        : "group";
    const all = largest.length === g.houses.length && !p.holes.length;
    get("sharedlabel").textContent = !useful || unit === "group"
      ? "Same digits in the largest groups"
      : all ? `Same digits in every ${unit}` : `Same digits in the longest ${unit}s`;
    get("sharednote").textContent = useful
      ? `${all ? "All" : "The"} ${largest.length} ${all ? "" : "longest "}${unit}s use the same ${length} of ${g.symbols} digits.` +
        (all ? "" : ` Shorter ${unit}s can use any digits.`)
      : largest.length < 2
        ? "This rule takes effect when at least two groups tie for longest."
        : length === g.symbols
          ? "The largest groups already use every digit."
          : "The largest groups need more digits. Increase the highest digit or add cutouts.";
    if (sharedSet) get("summary").textContent += useful ? ` · Same ${length} digits` : " · Shared set";
    for (const k of ["rows", "columns", "regions"] as const) input(k).checked = p[k];
    const axis = p.hex ? ["Horizontal", "↘ lines", "↙ lines"] : ["Rows", "Columns", "Boxes"];
    ["rows", "columns", "regions"].forEach((k, i) => (input(k).nextElementSibling!.textContent = axis[i]));
    const cutout = host.querySelector<HTMLElement>('[data-mode="hole"]');
    if (cutout) {
      cutout.textContent = p.sums ? "Blocks" : g.packing ? "Boxes" : "Cutout";
      cutout.hidden = !!p.doppelganger;
    }
    get("range").hidden = !!p.sums || !!p.rooms || !!p.template || !!p.doppelganger || !!g.packing || !!p.runs || !!p.loops;
    get("row-group").textContent = p.runs ? "Across run" : "Row";
    get("col-group").textContent = p.runs ? "Down run" : "Column";
    input("king").checked = !!p.antiKing;
    input("king").parentElement!.hidden = p.hex || !!p.doppelganger;
    input("paired").checked = !!p.paired;
    input("paired").parentElement!.hidden = p.hex || p.boards.length < 2;
    input("zero").checked = p.firstDigit === 0;
    get("symbols").innerHTML = range(15)
      .map((i) => {
        const count = i + 2,
          high = count - Number(p.firstDigit === 0);
        const label = high > 9 ? symbol(count) + " (" + high + ")" : String(high);
        return `<option value="${count}" ${count === g.symbols ? "selected" : ""}>${label}</option>`;
      })
      .join("");
    const amounts = p.boards.map((_, k) => g.active.filter((id) => g.sets.get(id)!.includes(k)).length);
    get("quota").innerHTML =
      '<option value="0">Off</option>' +
      range(g.symbols)
        .map((i) => i + 1)
        .filter((d) => amounts.every((c) => c % d === 0))
        .map(
          (d) =>
            `<option value="${d}" ${d === p.boardTypes ? "selected" : ""}>${d} different digits</option>`,
        )
        .join("");
    get("quotanote").textContent = p.boardTypes
      ? `Use ${p.boardTypes} of the ${g.symbols} digits, ${amounts.map((c) => c / p.boardTypes!).join(" / ")} times each.`
      : "Use equal counts to choose a smaller set of digits independently for each board.";
    for (const k of ["quota", "variety", "room", "connected", "lunchbox"])
      host.querySelector<HTMLOptionElement>(`#cg-kind option[value="${k}"]`)!.hidden = !!g.packing;
    if (g.packing && ["quota", "variety", "room", "connected", "lunchbox"].includes(kind)) {
      kind = "thermo";
      input("kind").value = kind;
    }
    input("rows").disabled = input("columns").disabled = !!p.doppelganger;
    input("regions").disabled = !!g.packing || (!!p.doppelganger && box(p.n)[0] === 1);
    input("regions").parentElement!.hidden = !!p.frame;
    get("rules").textContent = p.sums ? crossRules[p.sums.kind] : p.rooms ? roomDescription(p.rooms) : p.template ? templateRules(p.template.definition) : p.doppelganger
      ? `Each row, column${p.regions ? " and box" : ""} contains 0 and all but one of 1–${symbol(g.symbols)}. Rows all miss different digits, as do columns${p.regions ? " and boxes" : ""}. At each zero the missing digits must differ.`
      : p.loops
        ? p.loops.yajilin
          ? yajilinRules
          : p.loops.only === "cells"
            ? pearlRules
            : p.loops.only === "borders"
              ? borderRules
              : "Numbered squares are clues. Leave other squares unnumbered."
        : p.runs
          ? "Each horizontal and vertical run uses 1 through its length once each. Walls, holes and the outside edge end a run. Row and column rules are optional extras."
          : g.packing
            ? "Each box contains every digit. Other cells stay empty. Lines skip empty cells. Empty cells count as zero on arrows and in cages. Dots and Lockout diamonds need digits. Box clues mark upper left corners."
            : p.hex
              ? "Checked axes cannot repeat a digit, even along short lines."
              : "Each checked group must have distinct digits on each board. Teal cells belong to multiple boards.";
    get("overlap").hidden = !!p.doppelganger || p.hex || !!g.packing || !!p.frame;
    get("positions").innerHTML = p.boards
      .map(
        (i, k) =>
          `<div class="spread"><span>Board ${k + 1} · ${g.name(i)}</span>${p.boards.length > 1 ? `<button class="link" data-del-board="${k}">Remove</button>` : ""}</div>`,
      )
      .join("");
    get("view").innerHTML =
      `<option value="0">Fit grid</option><option value="-1">Zoom 2×</option><option value="-2">Zoom 3×</option>` +
      (p.boards.length > 1
        ? p.boards.map((_, i) => `<option value="${i + 1}">Board ${i + 1}</option>`).join("")
        : "");
    if (zoom > p.boards.length || (zoom === 1 && p.boards.length === 1)) zoom = 0;
    input("view").value = String(zoom);
    get("pad").innerHTML = range(g.symbols + 1)
      .map(
        (i) =>
          `<button data-grid-digit="${(i + 1) % (g.symbols + 1)}" aria-label="${i === g.symbols ? "Clear" : symbol(i + 1)}">${i === g.symbols ? "⌫" : symbol(i + 1)}</button>`,
      )
      .join("");
    get("pad").style.gridTemplateColumns =
      `repeat(${g.symbols < 10 ? g.symbols + 1 : Math.ceil((g.symbols + 1) / 2)},minmax(0,1fr))`;
    connectedDigits = connectedDigits.filter((d) => d <= g.symbols);
    if (!connectedDigits.length) connectedDigits = [1];
    get("values").innerHTML = range(g.symbols)
      .map((i) => `<button data-connect="${i + 1}">${symbol(i + 1)}</button>`)
      .join("");
    get("placed").innerHTML = p.clues.length
      ? `<h3>Clues · ${p.clues.length}</h3>` +
        p.clues
          .map(
            (e, k) =>
              `<div class="spread"><button class="link" data-focus-clue="${k}">${strokes[e.kind]}${e.values ? " " + e.values.map(symbol).join(", ") : ""}${e.value !== undefined ? (e.values ? " · size " : " ") + e.value : ""} · ${e.cells.length ? g.name(e.cells[0]) : "Whole grid"}</button><button class="link" data-remove-clue="${k}">Remove</button></div>`,
          )
          .join("")
      : "";
  }
  function view() {
    let box = gridBox(g);
    if (zoom > 0) {
      const [x, y] = g.point(p.boards[zoom - 1]);
      box = [x - 0.57, y - 0.57, p.n + 0.14, p.n + 0.14].join(" ");
    }
    svg.setAttribute("viewBox", box);
    svg.style.width = (zoom < 0 ? 100 * (1 - zoom) : 100) + "%";
    svg.style.aspectRatio = zoom > 0 ? "1" : g.width + g.lead + 2 * g.margin + "/" + (g.height + g.lead + 2 * g.margin);
    scroll.classList.toggle("zoom", zoom < 0);
    scroll.style.setProperty("--cg-ratio", String(zoom > 0 ? 1 : (g.width + g.lead + 2 * g.margin) / (g.height + g.lead + 2 * g.margin)));
  }

  function status(message: string, error = false, busy = false) {
    get("status").textContent = message;
    get("status").className = error ? "danger" : busy ? "" : "lab-ok";
    get("stop").hidden = !busy;
  }
  function draw() {
    get("room-results").hidden = true;
    get("sum-panel").hidden = mode !== "totals";
    if (p.sums && mode === "totals") {
      sumKey ??= defaultSumKey(p,g,selected);
      drawTotalPanel(host, p, g, sumKey!, allTotals, result?.sums);
    }
    get("room-tools").hidden = mode !== "rooms";
    view();
    svg.style.touchAction =
      printing() ||
      mode === "rooms" ||
      mode === "clue" ||
      mode === "arrow" ||
      mode === "wall" ||
      (!!p.frame && mode === "hole") ||
      (!!p.loops && (active() || mode === "track"))
        ? "none"
        : "pan-x pan-y";
    svg.innerHTML = gridSVG(p, g, {
      selected:
        p.loops &&
        mode !== "arrow" &&
        !(p.loops.yajilin && !chosen) &&
        mode !== "number" &&
        mode !== "hole" &&
        mode !== "white" &&
        mode !== "black"
          ? portalStart
          : selected,
      showWalls: mode === "wall",
      sumKey: mode === "totals" ? sumKey : undefined,
      inspectLayer: layer,
      links: active() ? playLinks : undefined,
      paint: active() ? playPaint : undefined,
      loopSurvey: surveyMode === "map" ? survey : undefined,
      loopSlot: g.loops && chosen ? g.loops.slots[chosen.layer].get(pairKey(...chosen.edge)) : undefined,
      path,
      area: kind === "connected",
      preview,
      analysis: result,
      answer,
      entries: active() ? entries : undefined,
      candidates,
      inspect,
      showHoles: mode === "hole" && !g.packing,
      showBoxes: mode === "hole" && !!g.packing,
      private: !active(),
    });
    const where = g.sets.get(selected) ?? [];
    get("cell").textContent =
      g.name(selected) + (where.length > 1 ? " · " + where.map((i) => i + 1).join("+") : "");
    get("help").textContent = active()
      ? "Enter digits. Use Check to test whether your entries can still work."
      : mode === "clue"
        ? kind === "dot" || kind === "ratio"
          ? "Tap the border between two cells or tap both centers. Repeat to remove."
          : kind === "whispers"
          ? `${path.length ? path.length + " selected. " : ""}Drag or tap in order. Return to the first cell to close a loop.`
          : `${path.length ? path.length + " selected. " : ""}Drag to place a clue, or tap cells in order and Apply. Test from here checks straight lines.`
        : mode === "intention"
          ? "Tap digits to allow one or more privately. Gold is still open, green is forced, red is impossible."
          : mode === "hole"
            ? "Tap to remove or restore a cell. Clear its givens, goals and clues before cutting it out."
            : candidates
              ? "Select a cell for its counts. Choose a number below to see where it can go."
              : g.omissions
                ? "The cells at right show missing row digits. Below are missing column digits." +
                  (p.regions ? " The mini grid follows the boxes." : "") + " Select any of them to add clues."
              : "Select a cell and type or tap a digit. Use arrow keys to move. Repeating a digit clears it.";
    get("box-tools").hidden = mode !== "hole" || !g.packing;
    get("occupancy").hidden = !g.packing || mode === "clue" || mode === "hole";
    get("filled").hidden = active();
    if (g.packing) {
      button("other-boxes").disabled = !result?.otherPacking?.length;
      button("other-boxes").textContent =
        result?.otherPacking?.length === 0 ? "Unique layout" : "Different boxes";
      if (mode === "hole")
        get("help").textContent =
          "Tap the upper left corner of a box. Candidate dots are green for forced, purple for possible and gray for impossible.";
      if (mode === "clue") get("help").textContent += " Lines skip empty cells. Dots need two digits.";
      if (mode === "given")
        get("help").textContent =
          "Use × for an empty cell, or ● to require any digit. Unmarked cells can be either.";
      pressed(
        "empty",
        mode === "intention"
          ? p.intentions[selected] === bit(p.n + 1)
          : (active() ? entries : p.givens)[selected] === p.n + 1,
      );
      pressed(
        "filled",
        mode === "intention" ? p.intentions[selected] === bit(p.n + 1) - 1 : p.givens[selected] === p.n + 2,
      );
    }
    for (const b of host.querySelectorAll<HTMLElement>("[data-mode]"))
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    for (const b of host.querySelectorAll<HTMLElement>("[data-grid-digit]")) {
      const d = Number(b.dataset.gridDigit);
      b.toggleAttribute("disabled", d === 1 && g.isOmission(selected));
      const state =
        !!d &&
        (mode === "intention"
          ? !!(p.intentions[selected] & bit(d))
          : (active() ? entries : p.givens)[selected] === d);
      b.setAttribute("aria-pressed", String(state));
    }
    const connected = kind === "connected";
    button("apply").textContent = editingArea >= 0 ? "Save" : "Apply";
    button("apply").disabled = connected
      ? !connectedDigits.length
      : path.length < (["room", "quota", "variety", "rellik"].includes(kind) ? 1 : 2);
    button("cancel").disabled = !path.length && !preview;
    button("undo").disabled = active() ? !attempts.length : !workspace.canUndo;
    button("redo").hidden = active();
    button("redo").disabled = !workspace.canRedo;
    for (const k of ["setup", "limit", "files", "placed", "views", "goal"]) get(k).hidden = active();
    get("edit-digits").hidden = !!p.sums || !!p.rooms || !!p.template || active() || !!p.doppelganger || !!g.packing || !!p.runs || !!p.loops;
    if (get("edit-digits").hidden) showAlphabet(false);
    input("value").max = kind === "rellik" ? "4096" : "512";
    input("value").min =
      kind === "lunchbox" || (p.firstDigit === 0 && (kind === "killer" || kind === "rellik" || kind === "sum")) ? "0" : "1";
    get("play").hidden = !active();
    get("clue").hidden = mode !== "clue";
    get("trial").hidden = mode !== "clue" || connected;
    get("connect").hidden = mode !== "clue" || !connected;
    if (mode === "clue" && kind === "lunchbox")
      get("help").textContent = "Draw from the clue cell. Use distinct digits. Sum the cells between the smallest and largest, or use 0 for neighbors.";
    if (mode === "clue" && connected) {
      get("area").textContent = path.length ? path.length + " selected" : "Whole grid";
      input("size-limit").max = String(path.length || g.active.length);
      for (const el of host.querySelectorAll<HTMLElement>("[data-connect]"))
        el.setAttribute("aria-pressed", String(connectedDigits.includes(Number(el.dataset.connect))));
      get("help").textContent =
        "Choose digits to form one connected area. Tap or drag to restrict the rule. Clear uses the whole grid.";
    }
    get("pad").hidden = mode === "clue" || mode === "hole";
    const group = connected || ["quota", "variety", "room", "unique", "killer", "rellik", "sum"].includes(kind);
    get("group").hidden = mode !== "clue" || !group || p.hex;
    if (mode === "clue" && group && !connected) {
      const label =
        kind === "quota"
          ? "Use this many digits equally often."
          : kind === "rellik"
            ? "No repeats. No nonempty subset of digits may total the clue."
          : kind === "variety"
            ? "Use this many different digits."
            : kind === "room"
              ? "Use 1 through the room size once each."
              : "";
      get("help").textContent = [
        label,
        path.length + " cells selected.",
        p.hex ? "Drag or tap, then Apply." : "Drag to place, or tap opposite corners, Rectangle and Apply.",
      ]
        .filter(Boolean)
        .join(" ");
    }
    get("parameter").hidden = !["killer", "rellik", "sum", "lunchbox", "whispers", "lockout", "quota", "variety"].includes(kind);
    get("parameter").querySelector("span")!.textContent =
      kind === "rellik" ? "Avoid" : kind === "lockout" ? "Gap" : kind === "whispers" ? "Gap" : kind === "quota" || kind === "variety" ? "Types" : "Sum";
    input("length").disabled = kind === "dot" || kind === "ratio";
    button("next").disabled = (result?.examples.length ?? 0) < 2;
    button("example").disabled = !result?.count;
    pressed("public", !surveyMode && !answer && !candidates);
    pressed("candidates", candidates);
    pressed("example", !!answer);
    get("wallbar").hidden = mode !== "wall";
    get("arrow").hidden = mode !== "arrow" || surveyMode === "cell";
    get("loopbar").hidden = !p.loops || (mode !== "track" && !active());
    get("loop-rules").hidden = !p.loops || active();
    get("play").querySelector("small")!.textContent = p.loops?.only
      ? p.loops.yajilin
        ? yajilinRules + " Draw the loop and shade the remaining cells to finish."
        : (p.loops.only === "cells" ? pearlRules : borderRules) + " Check entries tests your lines."
      : p.loops
        ? "Draw both complete loops. Click Check entries to test the current lines. Playtest marks stay separate."
        : "Entries are separate from givens. Leave Playtest to edit the puzzle.";
    get("limit").querySelector("small")!.textContent = p.loops
      ? p.loops.yajilin
        ? "Applies to loop counts, shading and segment frequencies."
        : "Applies to loop counts and segment frequencies."
      : "Applies to total solutions, each candidate and line trials.";
    get("numbers").hidden = mode !== "number" || surveyMode === "cell";
    get("scope").hidden = !p.loops || !!p.loops.only || active();
    if (mode === "wall" || p.loops) get("pad").hidden = true;
    get("loop-checks").hidden = true;
    if (p.loops) {
      drawLoops();
      drawClueChecks();
      return;
    }
    if (p.frame && mode === "hole")
      get("help").textContent = "Tap or drag to remove or restore cells. One stroke is one undo.";
    if (g.runs && mode === "clue" && group && !connected)
      get("help").textContent =
        "Select a cell, then Across run or Down run to follow its walls. Choose Apply to place the clue.";
    if (g.runs && mode === "wall") drawRuns();
    if (p.sums) {
      get("play").querySelector("small")!.textContent = crossRules[p.sums.kind];
      if (mode === "totals") {
        get("pad").hidden = true;
        get("help").textContent = p.sums.kind === "kakuro"
          ? "Tap a triangle or any cell in its run. Choose a total below the grid."
          : "Tap any cell to compare sums around it. Choose a total to turn the cell into a clue.";
      }
      if (mode === "hole") get("help").textContent = "Drag to add or remove blocks. Removing a clue removes its totals. Undo restores the stroke.";
    }
    if (p.rooms && g.rooms) {
      get("play").querySelector("small")!.textContent = roomDescription(p.rooms);
      if (mode === "rooms") {
        get("pad").hidden = true;
        const k = g.rooms.labels[g.index.get(selected)!];
        const size = g.rooms.groups[k].length;
        const roomSize = size === 1 ? "1 cell" : `Digits 1–${size}`;
        button("split").disabled = size === 1;
        button("grow").setAttribute("aria-pressed",String(growing));
        button("grow").textContent = growing ? "Done" : "Extend";
        button("moves").setAttribute("aria-pressed",String(comparingRooms));
        button("moves").textContent = comparingRooms ? "Done" : "Compare";
        if (comparingRooms) drawRoomMoves();
        get("help").textContent = roomSize + " · " + (comparingRooms
          ? "Tap a cell to compare moves, then tap a result to apply it. … means unproved."
          : growing
          ? "Tap or drag to add neighbors to the highlighted room. Choose Done to finish."
          : "Drag to paint a new room. Tap an existing room to extend it or split off a cell.");
      }
    }
    if (p.template) {
      get("pad").hidden = true;
      get("count").textContent = active() ? "Hint" : "Counts";
      get("play").querySelector("small")!.textContent = templateRules(p.template.definition);
      get("limit").querySelector("small")!.textContent = "Applies to shading counts and candidate frequencies.";
      for (const b of get("shades").querySelectorAll<HTMLButtonElement>("[data-shade]"))
        b.setAttribute("aria-pressed", String(+b.dataset.shade! === (printing() ? shadeBrush : -1)));
      get("help").textContent = candidates
        ? inspect ? "Green is forced, purple is possible, pink is impossible." : "Tap a square for frequencies. Two dots mean either color is possible."
        : active() ? "Mark each cell dark or light. Hint checks your progress."
        : mode === "intention" ? "Private marks guide examples and clue checks. Orange dots show your goals."
        : "Open Counts to edit numbers. Choose a color to paint fixed marks or Inspect to select a cell.";
    }
    const i = g.index.get(selected),
      m = i === undefined ? 0 : result?.masks?.[i];
    get("frequency").innerHTML = active()
      ? ""
      : candidates && m && i !== undefined
        ? `<small>${g.name(selected)} · solutions per ${p.template ? "color" : "digit"}</small><div class="lab-actions">${digits(m)
            .map((d) => {
              const n = result!.frequency![i * 16 + d - 1];
              return `<button data-probe="${d}" aria-pressed="${inspect === d}">${g.packing && d === p.n + 1 ? "×" : symbol(d)} · ${n >= cap ? "≥" : ""}${n}</button>`;
            })
            .join("")}</div>`
        : sample >= 0 && answer
          ? `<small>Example ${sample + 1} of ${result?.examples.length}</small>`
          : "";
    if (g.packing && mode === "hole" && candidates) {
      const box = g.packing.byStart.get(selected);
      const value = box ? result?.frequency?.[box.index * 16 + Math.log2(box.mask)] : undefined;
      get("frequency").textContent = !box
        ? "A box cannot start here."
        : value === undefined
          ? ""
          : `${g.name(selected)} · ${value >= cap ? "≥" : ""}${value} solutions use this box${result?.masks?.[box.index] === box.mask ? " · forced" : ""}`;
    }
  }
  let stroke: ReturnType<typeof startStroke> | undefined;
  function drawRoomMoves() {
    const panel = get("room-results");
    panel.hidden = false;
    const moves = result?.moves;
    if (!moves?.length || moves[0].cell !== selected) {
      panel.textContent = moves?.length === 0 ? "No neighboring room has space." : "Checking room changes…";
      return;
    }
    const count = (t?: { count:number; capped:boolean }) =>
      !t ? "…" : t.capped ? `≥${t.count + 1}` : String(t.count);
    panel.innerHTML = moves.map((m, k) => {
      const direction = m.to === undefined ? "Split cell" :
        (m.to < selected ? m.to === selected - 1 ? "← Left" : "↑ Above" : m.to === selected + 1 ? "Right →" : "Below ↓") + ` · 1–${m.size}`;
      const joint = !Object.keys(p.intentions).length ? "" :
        m.intended === undefined ? " · goals …" : m.intended ? " · fits goals" : " · conflicts";
      const one = m.answers?.count === 1 && !m.answers.capped;
      return `<button class="btn" data-room-move="${k}">
        <span class="spread"><b>${direction}</b><b class="${one ? "lab-ok" : m.answers?.count === 0 ? "danger" : ""}">${one ? "Unique" : count(m.answers) + " answers"}</b></span>
        <small>${count(m.kept)} kept · ${count(m.gained)} gained · ${count(m.lost)} lost${joint}</small>
      </button>`;
    }).join("");
  }
  function drawRuns() {
    const runs = g.runs!,
      pos = g.index.get(selected);
    const h = runs.horizontal,
      v = runs.vertical;
    const mismatch = h.lengths.findIndex((c, i) => c !== v.lengths[i]);
    get("runs").textContent =
      mismatch >= 0
        ? `Length ${mismatch} · ${h.lengths[mismatch]} across, ${v.lengths[mismatch]} down`
        : pos === undefined
          ? "Choose a cell"
          : `${h.member[pos].length} across · ${v.member[pos].length} down`;
    get("runs").className = mismatch >= 0 ? "danger" : "";
    button("map").textContent = runs.balanced ? "Find pairs" : "Find fixes";
    pressed("map", mapWalls);
    const m = mapWalls && result?.walls;
    let text = "Tap a border or drag along it. ";
    if (m) {
      if (!m.options.length) text += m.pairs ? "No pairs found." : "No single wall repair found.";
      else
        text += m.pairs
          ? "Purple dots start a valid pair. Choose one to see its partners."
          : "Numbers show solutions after a wall change. Green leaves one.";
      if (m.options.some((o) => o.intended === false)) text += " Amber breaks an intention.";
      if (!m.complete) text += " Partial check. Other walls or intentions may still work.";
    } else text += "Shift + arrow toggles a wall beside the selected cell.";
    get("help").textContent = text;
  }
  function linkText(m: Omit<Link, "value">) {
    return m.edge
      .map((i) => (m.layer === "cells" ? g.name(i) : "V" + (rowOf(i) + 1) + "." + (colOf(i) + 1)))
      .join("–");
  }
  function brushClue(): LoopClue | undefined {
    if (!p.loops?.only) return;
    if (mode === "arrow")
      return arrowPen === "erase" || arrowPen === "block"
        ? arrowPen
        : { direction: arrowPen, count: arrowCount };
    if (mode === "white" || mode === "black") return mode;
    if (mode === "number") return countPen < 0 ? "erase" : countPen;
  }

  function drawClueChecks() {
    const brush = brushClue();
    get("loop-checks").hidden = brush === undefined;
    if (brush === undefined) return;
    pressed("compare", surveyMode === "cell");
    pressed("clue-map", surveyMode === "map");
    button("clue-map").textContent = "Map " + loopClueName(brush);
    get("compare-rows").hidden = surveyMode !== "cell";
    const missing =
      !survey?.current ||
      survey.options.length !== survey.size ||
      survey.options.some((o) => !o.total || (survey!.goals && o.intended === undefined));
    button("complete").hidden = !surveyMode || !missing || surveyBusy;
    if (!surveyMode) return;
    const y = p.loops!.yajilin;
    const goals = p.loops!.intentions.length + Object.keys(y?.intentions ?? {}).length;
    if (surveyMode === "cell") {
      const current = loopClue(p.loops!, selected);
      const content = survey ? loopChoices(survey, current) : "";
      const row = get("compare-rows");
      if (row.dataset.content !== content) {
        row.innerHTML = content;
        row.dataset.content = content;
      }
      if (y && (y.marks[selected] || y.intentions[selected])) {
        get("help").textContent = "Clear this cell’s shade or visit mark before comparing arrows.";
        return;
      }
      get("help").textContent =
        `Tap a cell to compare. Choose a clue to apply it at ${g.name(selected)}. Counts are after the edit.` +
        (goals ? " × conflicts with intentions." : "");
      if (y)
        get("help").textContent +=
          current === "erase" ? " Every answer here is new." : " Erasing makes the cell playable again.";
    } else {
      get("help").textContent =
        "Tap 1 (unique) or + (multiple) to apply. Tap other cells to compare. " +
        (brush === "erase" ? "" : "Matching clues erase. ") +
        (goals ? "× conflicts. " : "") +
        "… unfinished.";
      const item = survey?.options.find((o) => o.cell === selected);
      get("frequency").textContent = item ? g.name(selected) + " · " + optionText(item, !!goals) : "";
    }
  }

  function checkClues(prove: boolean) {
    const checking = surveyMode === "cell" ? { cell: selected } : { brush: brushClue() };
    const request = { grid: p, cap, prove, ...checking };
    function display(data: LoopSurvey, busy: boolean) {
      survey = data;
      surveyBusy = busy;
      const n = data.current?.count;
      const label =
        n === undefined
          ? "Count incomplete"
          : loopCount(data.current) + (n === 1 && !data.current?.capped ? " solution" : " solutions");
      status(label + (busy ? ` · ${data.options.length}/${data.size}` : ""), n === 0, busy);
      draw();
    }
    surveyBusy = true;
    status("Checking clues…", false, true);
    drawClueChecks();
    timer = window.setTimeout(
      () =>
        tasks.run<LoopSurvey>(
          undefined,
          { op: "loop-survey", request },
          (data) => display(data, false),
          (message) => {
            surveyBusy = false;
            status(message, true);
            drawClueChecks();
          },
          (data) => display(data, true),
        ),
      65,
    );
  }

  function toggleSurvey(next: "cell" | "map") {
    surveyMode = surveyMode === next ? undefined : next;
    candidates = false;
    run();
  }

  function applyOption(k: number) {
    const o = survey?.options[k];
    if (!o || !survey || !canApply(o, survey.goals)) return;
    selected = o.cell;
    edit((q) => writeLoopClue(q.loops!, o.cell, o.clue));
  }

  function drawLoops() {
    const game = p.loops!,
      graph = g.loops!;
    pressed("intend", privatePen);
    get("intend").hidden = active();
    button("undo").disabled = active() ? !playPast.length : !workspace.canUndo;
    for (const b of host.querySelectorAll<HTMLElement>("[data-layer],[data-pen],[data-scope],[data-count]")) {
      const d = b.dataset;
      if (d.pen === "inspect") b.hidden = active();
      if (d.pen === "shade" || d.pen === "visit") b.hidden = !game.yajilin;
      b.setAttribute(
        "aria-pressed",
        String(
          d.layer === layer ||
            d.pen === pen ||
            d.scope === (scope ?? "all") ||
            (d.count !== undefined &&
              +d.count === (game.only === "borders" ? countPen : game.numbers[selected])),
        ),
      );
    }
    for (const b of host.querySelectorAll<HTMLElement>("[data-aim]"))
      b.setAttribute("aria-pressed", String(b.dataset.aim === arrowPen));
    input("arrow-count").value = String(arrowCount);
    const link = chosen ? graph.slots[chosen.layer].get(pairKey(...chosen.edge)) : undefined;
    if ((mode === "track" || active()) && (!game.yajilin || chosen))
      get("cell").textContent = chosen ? linkText(chosen) : loopNames[layer];
    if (mode === "portal")
      get("cell").textContent = portalStart === undefined ? "Choose a pair" : g.name(portalStart);
    get("help").textContent = answer
      ? game.only
        ? "Choose Clues to return to setting."
        : "Each example shows both complete loops. Choose Clues to return to setting."
      : mode === "white" || mode === "black"
        ? "Tap to place a " + mode + " pearl. Tap again to erase. W and B place pearls at the cursor."
        : mode === "number" && game.only === "borders"
          ? "Choose a number, then tap squares to place it. Tap again to erase, or type 0–4."
          : mode === "number"
            ? "Tap a square, then 0–4 to count its borders. Use ⌫ to remove the clue."
            : mode === "portal"
              ? "Tap two nonadjacent centers. Tap a paired center to remove its portal."
              : mode === "hole"
                ? "Drag to cut or restore squares. Clear attached marks first."
                : pen === "inspect"
                  ? "Tap a segment for counts with and without it."
                  : (privatePen ? "Private intention. " : "") +
                    (layer === "cells"
                      ? game.only
                        ? "Draw between centers."
                        : "Draw between centers. Tap a letter for a portal."
                      : "Draw along the edges between teal dots.") +
                    (candidates
                      ? " Dashed lines are possible. Faint × means impossible."
                      : " Tap again to erase.");
    if (game.yajilin && !answer) {
      if (mode === "arrow")
        get("help").textContent =
          "Tap to place. Tap again to erase. Drag to aim or use Shift + arrow. Type a count at the cursor.";
      else if (mode !== "hole") {
        if (pen === "shade" || pen === "visit")
          get("help").textContent =
            (privatePen ? "Private intention. " : "") +
            "Drag to mark " +
            (pen === "shade" ? "shaded cells." : "cells the loop visits.") +
            " Repeat to erase.";
        if (pen === "inspect")
          get("help").textContent =
            "Tap a cell or segment for counts. Solid squares must be shaded, dashed may be shaded. Rings must be visited.";
      }
    }
    get("frequency").textContent = "";
    if (link !== undefined && result?.frequency && candidates) {
      const freq = result.frequency;
      const count = (i: number) => (freq[link * 16 + i] >= cap ? "≥" + cap : String(freq[link * 16 + i]));
      get("frequency").textContent =
        `With ${count(0)} · Without ${count(1)} · ${scope ? loopNames[scope].toLowerCase() : "full solutions"}`;
    } else if (
      game.yajilin &&
      result?.frequency &&
      candidates &&
      !game.yajilin.arrows[selected] &&
      g.index.has(selected)
    ) {
      const at = 16 * (graph.cells.length + g.index.get(selected)!);
      const count = (v: number) => (v >= cap ? "≥" + cap : String(v));
      get("frequency").textContent =
        `${g.name(selected)} · Shaded ${count(result.frequency[at])} · Visited ${count(result.frequency[at + 1])}`;
    } else if (sample >= 0 && answer)
      get("frequency").textContent = `Example ${sample + 1} of ${result?.examples.length}`;
  }
  function stampArrow(toggle = true) {
    const y = p.loops!.yajilin!;
    if (!g.index.has(selected)) return;
    if (y.intentions[selected] || y.marks[selected])
      return say("Clear this cell’s shading or visit mark first.");
    const old = y.arrows[selected];
    const next =
      arrowPen === "erase"
        ? undefined
        : arrowPen === "block"
          ? "block"
          : { direction: arrowPen, count: arrowCount };
    const same =
      next === "block"
        ? old === "block"
        : old && old !== "block" && next && next.direction === old.direction && next.count === old.count;
    edit((q) => {
      const arrows = q.loops!.yajilin!.arrows;
      if (!next || (toggle && same)) delete arrows[selected];
      else arrows[selected] = next;
    });
  }
  function paintCells(ids: Set<number>) {
    const y = p.loops!.yajilin!;
    const key = privatePen ? "intentions" : "marks";
    const marks = { ...(active() ? playPaint : y[key]) };
    const value = pen === "shade" ? 1 : 2;
    let remove: boolean | undefined;
    chosen = undefined;
    for (const id of ids) {
      if (!g.index.has(id) || y.arrows[id] || (active() && y.marks[id])) continue;
      if (remove === undefined) {
        selected = id;
        remove = marks[id] === value;
      }
      if (remove) delete marks[id];
      else marks[id] = value;
    }
    if (remove === undefined) return draw();
    if (active()) {
      playPast.push([playLinks, playPaint]);
      playPaint = marks;
      run();
    } else edit((q) => (q.loops!.yajilin![key] = marks));
  }
  function setPearl(color?: "white" | "black") {
    if (!g.index.has(selected)) return;
    edit((q) => {
      const pearls = q.loops!.pearls!;
      if (!color || pearls[selected] === color) delete pearls[selected];
      else pearls[selected] = color;
    });
  }
  function countClue(n: number) {
    if (n > 4 || !g.index.has(selected)) return;
    edit((q) => {
      const values = q.loops!.numbers;
      if (n < 0 || values[selected] === n) delete values[selected];
      else values[selected] = n;
    });
  }
  function portal(i: number) {
    const paired = p.loops!.portals.findIndex((e) => e.includes(i));
    if (paired >= 0) {
      const game = p.loops!;
      const key = pairKey(...game.portals[paired]);
      const attached = (m: Link) => m.layer === "cells" && pairKey(...m.edge) === key;
      if (game.marks.some(attached) || game.intentions.some(attached)) {
        say("Clear the portal’s line, block or intention before removing it.");
        return;
      }
      edit((q) => q.loops!.portals.splice(paired, 1));
    } else if (portalStart === undefined || portalStart === i) {
      portalStart = portalStart === i ? undefined : i;
      draw();
    } else {
      const start = portalStart;
      edit((q) => q.loops!.portals.push([Math.min(start, i), Math.max(start, i)]));
    }
  }
  function openCounts() {
    if (!p.template || countPanel) return;
    cancel();
    countPanel = gridCountPanel(host, workspace, cap, active() ? entries : undefined, (dark, light) => {
      attempts.push({ ...entries });
      for (const i of dark) entries[g.active[i]] = 1;
      for (const i of light) entries[g.active[i]] = 2;
    }, () => {
      countPanel = undefined;
      if (!active() && p !== workspace.puzzle) return edited();
      p = workspace.puzzle;
      lists();
      run();
    });
  }
  function paintCountCells(ids: Set<number>, tone: number) {
    const fixed = fixedMarks();
    const free = Array.from(ids).filter(id => {
      const i = g.index.get(id)!;
      if (active()) return !fixed[i];
      return mode === "intention" || !fixed[i] || !!p.givens[id];
    });
    if (!free.length) return say("A printed clue sets this color. Change the clue in Counts.");
    selected = free[0];
    const key = mode === "intention" ? "intentions" : "givens";
    const source = active() ? entries : p[key];
    const next = { ...source };
    const erase = !tone || source[selected] === tone;
    for (const id of free) {
      if (erase) delete next[id];
      else next[id] = tone;
    }
    if (!free.some(id => next[id] !== source[id])) return draw();
    if (active()) {
      attempts.push({ ...entries });
      entries = next;
      run();
    } else edit(q => { q[key] = next; });
  }
  function applyStroke({ brush, positions, segments }: StrokePath) {
    if (brush === "paint" && p.rooms) {
      const cells = Array.from(positions, id => g.index.get(id)!);
      if (comparingRooms) {
        selected = g.active[cells[0]];
        return run();
      }
      const target = growing ? g.index.get(selected) : undefined;
      if (!growing) selected = g.active[cells[0]];
      if (cells.length === 1 && !growing) return draw();
      edit(q => paintNumberRoom(q.rooms!, g.width, cells, target));
      return;
    }
    if (brush === "paint" && p.template) return paintCountCells(positions, shadeBrush);
    if (brush === "paint") return paintCells(positions);
    if (brush === "hole") {
      const holes = new Set(p.holes);
      const removing = !holes.has(positions.values().next().value!);
      for (const id of positions)
        if (removing) holes.add(id);
        else holes.delete(id);
      try {
        edit(q => { if(q.sums) changeBlocks(q,[...holes].sort((a,b) => a-b)); else q.holes = [...holes]; });
      } catch {
        say("Keep a playable area. Clear attached clues, walls, marks and intentions before cutting.");
      }
      return;
    }
    const first = segments.values().next().value!;
    if (brush === "wall") {
      const add = !g.runs!.blocked.has(pairKey(...first));
      edit((q) => {
        for (const key of segments.keys()) setWall(q.runs!.walls, g.mesh!.sides.get(key)!, add);
      });
      return;
    }
    const game = p.loops!,
      graph = g.loops!;
    chosen = { edge: first, layer: brush };
    if (pen === "inspect") {
      if (!active() && !candidates) {
        candidates = true;
        run();
      } else draw();
      return;
    }
    const list = active() ? playLinks : privatePen ? game.intentions : game.marks;
    const current = list.find((m) => graph.slot(m) === graph.slot({ ...chosen!, value: 1 }));
    const next = pen === "line" ? 1 : 2;
    const marks = list.slice();
    for (const edge of segments.values()) {
      const link = { edge, layer: brush };
      if (active() && game.marks.some((m) => m.layer === brush && pairKey(...m.edge) === pairKey(...edge)))
        continue;
      setLink(marks, link, current?.value === next ? undefined : next);
    }
    if (active()) {
      playPast.push([playLinks, playPaint]);
      playLinks = marks;
      run();
    } else
      edit((q) => {
        q.loops![privatePen ? "intentions" : "marks"] = marks;
      });
  }

  function findings() {
    get("goal").innerHTML = "";
    get("options").innerHTML = "";
    if (active() || !result) return;
    if (p.loops) {
      if (result.goals.length) {
        get("goal").innerHTML =
          `<strong>${p.loops.yajilin ? "Intentions" : "Intended segments"} · ${result.goals.filter((t) => t.status === "forced").length}/${result.goals.length} forced</strong>` +
          (result.privateAnswer?.length
            ? ' <button class="link" id="cg-want">Intended answer</button>'
            : " · No joint answer") +
          result.goals
            .map((t, i) => {
              if (t.shade)
                return `<div class="spread"><button class="link" data-shading="${t.id}">${g.name(t.id)} · ${p.loops!.yajilin!.intentions[t.id] === 1 ? "Shade" : "Visit"}</button><span>${t.status}</span>${t.witness ? `<button class="link" data-other="${i}">Show why</button>` : ""}</div>`;
              const m = p.loops!.intentions[t.id];
              return `<div class="spread"><button class="link" data-link="${i}">${loopNames[m.layer]} · ${linkText(m)}</button><span>${t.status}</span>${t.witness ? `<button class="link" data-other="${i}">Show why</button>` : ""}</div>`;
            })
            .join("");
        if (get("want")) on("want", () => show(result!.privateAnswer));
      }
      return;
    }
    const goals = result.goals;
    if (goals.length) {
      get("goal").innerHTML =
        `<div class="spread"><strong>Intentions · ${goals.filter((t) => t.status === "forced").length}/${goals.length} forced</strong>${result.privateAnswer?.length ? '<button id="cg-want" class="link">Intended answer</button>' : '<span class="danger">No joint answer</span>'}</div>` +
        goals
          .map(
            (t, k) =>
              `<div class="spread"><button class="link" data-goal="${k}">${t.box ? "Box at " : ""}${g.name(t.id)}${
                t.box
                  ? ""
                  : " ∈ " +
                    digits(p.intentions[t.id])
                      .map((d) => (g.packing && d === p.n + 1 ? "×" : symbol(d)))
                      .join("")
              }</button><span>${t.status}</span>${t.witness ? `<button class="link" data-other="${k}">Show why</button>` : ""}</div>`,
          )
          .join("");
      if (get("want")) on("want", () => show(result!.privateAnswer));
    }
    if (result.trials.length) {
      get("options").innerHTML =
        `<small>Solutions with this clue. Preview any direction before placing it.</small>` +
        result.trials
          .map(
            (t, k) =>
              `<div class="spread"><button class="link" data-preview="${k}">To ${g.name(t.clue.cells.at(-1)!)}</button><span>${t.count ?? "Unknown"}${t.capped ? "+" : ""}${goals.length ? (t.intended === true ? " · fits" : t.intended === false ? " · conflicts" : " · untested") : ""}</span><button class="link" data-add-clue="${k}" ${!t.count ? "disabled" : ""}>Place</button></div>`,
          )
          .join("");
    }
  }
  function show(a?: number[], index = -1) {
    answer = a;
    sample = index;
    inspect = 0;
    candidates = false;
    preview = undefined;
    path = [];
    draw();
  }
  function run(trial?: GridRequest["trial"], checking = false, prove = false) {
    cancel();
    survey = undefined;
    surveyBusy = false;
    answer = undefined;
    sample = -1;
    result = undefined;
    preview = undefined;
    draw();
    findings();
    if (active() && !checking) {
      status("Playtest");
      return;
    }
    cap = input("cap").valueAsNumber;
    if (!Number.isInteger(cap) || cap < 1 || cap > 10000) return status("Use a cap from 1 to 10,000.", true);
    if (surveyMode) return checkClues(prove);
    const grid = active() ? { ...publicGrid(p), givens: { ...p.givens, ...entries } } : p;
    if (active() && grid.loops) {
      grid.loops.marks.push(...playLinks);
      if (grid.loops.yajilin) Object.assign(grid.loops.yajilin.marks, playPaint);
    }
    const request = {
      grid,
      layer: !active() && p.loops ? scope : undefined,
      wallMap: !!p.runs && mode === "wall" && mapWalls,
      roomCell: comparingRooms && mode === "rooms" ? selected : undefined,
      sum: mode === "totals" && sumKey !== undefined ? { key: sumKey, prove } : undefined,
      cap: checking ? 1 : cap,
      candidates,
      trial,
      boxesOnly: mode === "hole" && !!g.packing,
    };
    status("Checking…", false, true);
    timer = window.setTimeout(
      () =>
        tasks.run<GridResult>(
          undefined,
          { op: "custom-grid", request },
          (data, ms) => {
            result = data;
            const { count: n, capped } = result;
            if (checking) {
              const done = g.loops
                ? !!data.examples[0] &&
                  data.examples[0].every(
                    (d, i) =>
                      d !== 1 ||
                      (grid.loops!.yajilin && i >= g.loops!.cells.length
                        ? grid.loops!.yajilin.marks[g.active[i - g.loops!.cells.length]] === 1
                        : grid.loops!.marks.some((m) => g.loops!.slot(m) === i && m.value === 1)),
                  )
                : g.packing
                  ? g.active.filter((i) => grid.givens[i] && grid.givens[i] <= p.n).length === p.n * p.n
                  : g.active.every((i) => grid.givens[i]);
              const complete = p.template ? !countMarks(g.width, gridField(grid)).includes(0) : done;
              status(!n ? "These entries conflict." : complete ? "Solved" : "Still possible", !n);
            } else {
              status(
                `${n}${capped ? "+" : ""} ${scope && p.loops ? (scope === "cells" ? "center loop" : "border loop") : "solution"}${n === 1 && !capped ? "" : "s"} · ${Math.round(ms)} ms`,
                !n,
              );
              if (trial && !result.trials.length) say("No straight lines of this length fit here.");
            }
            findings();
            draw();
          },
          (message) => status(message, true),
        ),
      65,
    );
  }
  function edited(reset = false) {
    const changedRange = p.firstDigit !== workspace.puzzle.firstDigit;
    p = workspace.puzzle;
    if (changedRange) {
      const offset = p.firstDigit === 0 ? 1 : -1;
      connectedDigits = connectedDigits.map((d) => d + offset).filter((d) => d > 0);
    }
    editingArea = -1;
    g = checkGrid(p);
    path = [];
    preview = undefined;
    inspect = 0;
    entries = {};
    attempts = [];
    playLinks = [];
    playPaint = {};
    playPast = [];
    portalStart = undefined;
    if (chosen && !g.loops?.slots[chosen.layer].has(pairKey(...chosen.edge))) chosen = undefined;
    if (reset) {
      surveyMode = undefined;
      mode = defaultMode(p);
      sumKey = undefined;
      allTotals = false;
      comparingRooms = false;
      growing = false;
      shadeBrush = -1;
      chosen = undefined;
      scope = undefined;
      layer = p.loops?.only ?? "cells";
      countPen = 2;
      pen = "line";
      privatePen = false;
      mapWalls = !!p.runs && g.active.length <= 36;
      if (p.doppelganger) input("shape").value = "doppelganger";
      else if (p.frame) input("shape").value = p.sums ? p.sums.kind : p.rooms ? "rooms" : p.loops ? loopPreset(p) : p.runs ? "runs" : "rectangle";
      else if (usesFrame(input("shape").value) || input("shape").value === "doppelganger")
        input("shape").value = p.hex ? "hex" : p.deconstruction ? "deconstruction" : "square";
      zoom = 0;
      selected = g.active[0];
      candidates = false;
      selectSizes();
    }
    if (!g.sets.has(selected) || (mode !== "hole" && g.holes.has(selected))) selected = g.active[0];
    if (p.sums && sumKey !== undefined && !g.sums?.has(sumKey)) sumKey = undefined;
    lists();
    run();
  }
  function edit(fn: (q: CustomGrid) => void) {
    workspace.edit(fn);
    edited();
  }
  function selectTotal(key: number, cell?:number) {
    sumKey = key;
    const scope = g.sums!.get(key);
    selected = cell ?? scope?.cells[0] ?? g.active[0];
    run();
  }
  function sumAt(id:number, down = g.sums?.get(sumKey!)?.axis === "down") {
    const key = scopeAtCell(g.sums!,id,p.sums!.kind === "kakuru" ? "around" : down ? "down" : "across");
    if (key !== undefined) selectTotal(key,id);
  }
  function applyTotal(value?:number) {
    if (sumKey === undefined || !p.sums) return;
    edit(q => setCrossTotal(q,sumKey!,value));
  }
  on("across", () => sumAt(selected,false));
  on("down", () => sumAt(selected,true));
  on("sum-clear", () => applyTotal());
  on("unknown", () => applyTotal(-1));
  on("block", () => applyTotal());
  on("sum-more", () => { allTotals = !allTotals; draw(); });
  on("sum-finish", () => run(undefined,false,true));
  on("total-set", () => {
    const v = input("total").valueAsNumber;
    if(!Number.isInteger(v) || v<1 || v>45) throw Error("Enter a sum from 1 to 45.");
    applyTotal(v);
  });
  input("total").onfocus = () => input("total").select();
  input("total").onkeydown = e => {
    if(e.key === "Enter") {
      e.preventDefault();
      input("total").blur();
      button("total-set").click();
    }
  };
  function roomConfig(open: boolean) {
    get("room-config").hidden = !open;
    get("room-options").setAttribute("aria-expanded", String(open));
    get("room-options").textContent = open ? "Hide rules" : "Edit rules";
  }
  on("room-options", () => roomConfig(!!get("room-config").hidden));
  input("room-style").onchange = () => guard(() => {
    const id = input("room-style").value;
    if (id === "custom") return roomConfig(true);
    const style = roomStyles[id as RoomStyle];
    edit(q => {
      q.rooms!.apart = style.apart;
      q.rooms!.order = style.order;
    });
  });
  input("apart").onchange = input("order").onchange = () => guard(() => edit(q => {
    q.rooms!.apart = input("apart").value as keyof typeof separation;
    q.rooms!.order = input("order").value as keyof typeof ordering;
  }));
  on("grow", () => { comparingRooms = false; growing = !growing; draw(); });
  on("moves", () => {
    growing = false;
    comparingRooms = !comparingRooms;
    if (comparingRooms) run(); else draw();
  });
  on("split", () => {
    growing = false;
    edit(q => paintNumberRoom(q.rooms!, g.width, [g.index.get(selected)!]));
  });
  function choose(next: Mode) {
    comparingRooms = false;
    growing = false;
    say();
    if (p.template) shadeBrush = next === "play" ? 1 : -1;
    const boxes = !!g.packing && next === "hole";
    const changed =
      next === "totals" || !!surveyMode ||
      (!!p.runs && mapWalls && next === "wall" && !result?.walls) ||
      active() !== (next === "play") ||
      boxes ||
      (!!g.packing && mode === "hole");
    mode = next;
    if (brushClue() === undefined || surveyMode === "cell") surveyMode = undefined;
    editingArea = -1;
    if (p.loops) {
      answer = undefined;
      sample = -1;
    }
    portalStart = undefined;
    chosen = undefined;
    if (mode === "play") {
      pen = "line";
      privatePen = false;
    }
    path = [];
    preview = undefined;
    if (mode !== "hole" && g.holes.has(selected)) selected = g.active[0];
    if (changed) {
      candidates = boxes;
      inspect = 0;
      run();
    } else draw();
  }
  function enter(d: number) {
    if (mode === "totals") return;
    if (mode === "rooms") choose("given");
    if (p.loops) {
      if (mode === "number") {
        if (p.loops.only === "borders" && d <= 4) countPen = d;
        countClue(d);
      }
      return;
    }
    if (p.template) {
      if (d >= 0 && d <= 2) paintCountCells(new Set([selected]), d);
      return;
    }
    if (d === 1 && g.isOmission(selected)) {
      say("The missing digit cannot be zero.");
      return;
    }
    if (d > g.symbols + (g.packing ? 2 : 0) || !g.index.has(selected) || mode === "clue" || mode === "hole")
      return;
    if (active()) {
      if (
        (p.givens[selected] && (!g.packing || p.givens[selected] !== p.n + 2)) ||
        (g.packing && d === p.n + 2)
      )
        return;
      if (g.packing && p.givens[selected] === p.n + 2 && d === p.n + 1)
        throw Error("This cell must have a digit.");
      attempts.push({ ...entries });
      if (!d || entries[selected] === d) delete entries[selected];
      else entries[selected] = d;
      run();
    } else
      edit((q) => {
        if (mode === "intention") {
          const mask =
            g.packing && d === p.n + 2
              ? q.intentions[selected] === bit(p.n + 1) - 1
                ? 0
                : bit(p.n + 1) - 1
              : d
                ? (q.intentions[selected] ?? 0) ^ bit(d)
                : 0;
          if (mask) q.intentions[selected] = mask;
          else delete q.intentions[selected];
        } else if (!d || q.givens[selected] === d) delete q.givens[selected];
        else q.givens[selected] = d;
      });
  }
  const parameter = () =>
    ["killer", "rellik", "sum", "lunchbox", "whispers", "lockout", "quota", "variety"].includes(kind)
      ? input("value").valueAsNumber
      : undefined;
  function place(e: GridClue = { kind, cells: path, value: parameter() }) {
    if (e.kind === "connected") {
      const limit = input("size-limit");
      if (!limit.validity.valid) throw Error("Enter a whole number that fits the area.");
      e = {
        kind: "connected",
        cells: [...path].sort((a, b) => a - b),
        values: connectedDigits.slice(),
        value: limit.value ? limit.valueAsNumber : undefined,
      };
      checkClue(p, g, e);
      edit((q) => {
        if (editingArea >= 0) q.clues[editingArea] = e;
        else {
          const duplicate = q.clues.some(
            (c) =>
              c.kind === "connected" &&
              c.value === e.value &&
              c.cells.length === e.cells.length &&
              c.cells.every((i) => e.cells.includes(i)) &&
              c.values!.length === e.values!.length &&
              c.values!.every((d) => e.values!.includes(d)),
          );
          if (duplicate) throw Error("That connection is already placed.");
          q.clues.push(e);
        }
      });
      return;
    }
    checkClue(p, g, e);
    const exists = p.clues.findIndex(
      (c) =>
        c.kind === e.kind &&
        c.value === e.value &&
        c.cells.length === e.cells.length &&
        (c.cells.every((i, k) => i === e.cells[k]) ||
          (!["thermo", "arrow"].includes(c.kind) &&
            c.cells.every((i, k) => i === e.cells[e.cells.length - 1 - k]))),
    );
    edit((q) => {
      if (exists < 0) q.clues.push(e);
      else q.clues.splice(exists, 1);
    });
  }
  function undo(redo = false) {
    if (active()) {
      if (p.loops) {
        if (playPast.length && !redo) {
          [playLinks, playPaint] = playPast.pop()!;
          run();
        }
        return;
      }
      if (attempts.length && !redo) {
        entries = attempts.pop()!;
        run();
      }
    } else {
      workspace.undo(redo);
      edited();
    }
  }
  function focus(id: number) {
    if (mode === "totals") return sumAt(id);
    selected = id;
    if (zoom > 0 && !g.sets.get(id)?.includes(zoom - 1)) {
      zoom = 0;
      input("view").value = "0";
    }
    if (surveyMode === "cell" || comparingRooms) run();
    else draw();
    if (zoom < 0)
      svg.querySelector(`[data-grid-cell="${id}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function selectCell(i: number) {
    if (mode === "totals") return sumAt(i);
    selected = i;
    if (surveyMode) {
      if (surveyMode === "map" && survey) {
        const k = survey.options.findIndex((o) => o.cell === i);
        if (k >= 0 && canApply(survey.options[k], survey.goals)) return applyOption(k);
      }
      surveyMode = "cell";
      return run();
    }
    if (mode === "arrow") return stampArrow();
    if (p.loops?.yajilin && (mode === "track" || active())) {
      chosen = undefined;
      if (pen === "shade" || pen === "visit") return paintCells(new Set([i]));
      return draw();
    }
    if (mode === "white" || mode === "black") return setPearl(mode);
    if (mode === "number" && p.loops?.only === "borders") return countClue(countPen);
    if (mode === "portal") {
      portal(i);
      return;
    }
    if (mode === "hole" && g.packing) {
      const k = input("box-tool").value as "inspect" | "fixed" | "excluded" | "goals";
      if (k === "inspect") {
        draw();
        return;
      }
      if (!g.packing.byStart.has(i)) {
        draw();
        throw Error("A box cannot start here.");
      }
      edit((q) => {
        const d = q.deconstruction!;
        if (k === "fixed") d.excluded = d.excluded.filter((id) => id !== i);
        if (k === "excluded") d.fixed = d.fixed.filter((id) => id !== i);
        d[k] = d[k].includes(i) ? d[k].filter((id) => id !== i) : [...d[k], i];
      });
      return;
    }
    if (mode === "hole") {
      try {
        edit((q) => {
          q.holes = q.holes.includes(i) ? q.holes.filter((x) => x !== i) : [...q.holes, i];
        });
      } catch {
        say("Keep at least one cell. Remove any clues, digits and intentions here first.");
        draw();
      }
      return;
    }
    if (mode === "clue") {
      preview = undefined;
      if (kind === "connected") {
        path = path.includes(i) ? path.filter((j) => j !== i) : [...path, i];
        draw();
        return;
      }
      if (kind === "whispers" && path.length >= 3 && i === path[0]) {
        place({ kind, cells: [...path, i], value: parameter() });
        return;
      }
      path =
        path.at(-1) === i
          ? path.slice(0, -1)
          : path.includes(i)
            ? path.slice(0, path.indexOf(i) + 1)
            : [...path, i];
      if (path.length === 2 && (kind === "dot" || kind === "ratio")) {
        draw();
        place();
        return;
      }
    }
    draw();
  }
  let pointer = -1,
    moved = false,
    first = -1;
  const hit = (e: PointerEvent) => {
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-grid-cell]");
    return cell && svg.contains(cell) ? Number(cell.getAttribute("data-grid-cell")) : -1;
  };
  svg.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    if (mode === "totals") {
      // Touch adjustment can retarget either triangle to the block behind it.
      const clue = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-sum-key]");
      if (clue && svg.contains(clue)) {
        e.preventDefault();
        guard(() => selectTotal(Number(clue.getAttribute("data-sum-key"))));
        return;
      }
    }
    const i = hit(e);
    const brush = printing() || mode === "rooms" ? "paint" :
      mode === "wall"
        ? "wall"
        : mode === "hole" && p.frame
          ? "hole"
          : p.loops && (mode === "track" || active())
            ? pen === "shade" || pen === "visit"
              ? "paint"
              : layer
            : undefined;
    if (i < 0 && !brush) return;
    e.preventDefault();
    if (brush) stroke = startStroke(svg, g, brush, e);
    say();
    pointer = e.pointerId;
    moved = false;
    first = i;
    svg.setPointerCapture(pointer);
    svg.focus({ preventScroll: true });
  };
  let paintLast = -1,
    paintAdd = false;
  function paintArea(i: number) {
    const at = path.indexOf(i);
    if (paintAdd && at < 0) path.push(i);
    if (!paintAdd && at >= 0) path.splice(at, 1);
    paintLast = i;
  }
  svg.onpointermove = (e) => {
    if (e.pointerId === pointer && stroke) {
      stroke.move(e);
      return;
    }
    if (e.pointerId !== pointer || mode !== "clue") return;
    const i = hit(e);
    const painting = kind === "connected";
    if (i < 0 || i === (moved ? (painting ? paintLast : path.at(-1)) : first)) return;
    if (!moved) {
      if (painting) {
        paintAdd = !path.includes(first);
        paintArea(first);
      } else path = [first];
      selected = first;
      moved = true;
      preview = undefined;
    }
    const last = painting ? paintLast : path.at(-1)!;
    if (!painting && i === path.at(-2)) path.pop();
    else if (kind === "whispers" && i === path[0] && path.length >= 3) path.push(i);
    else if (kind === "whispers" && path.length >= 4 && path[0] === last) return;
    else if (painting || !path.includes(i)) {
      const steps = Math.max(Math.abs(rowOf(i) - rowOf(last)), Math.abs(colOf(i) - colOf(last)));
      const delta = (i - last) / steps;
      if (steps > 1 && (p.hex ? g.directions : [1, -1, 64, -64, 63, -63, 65, -65]).includes(delta)) {
        for (let k = 1; k < steps; k++) {
          const mid = last + k * delta;
          if (!g.index.has(mid)) continue;
          if (painting) paintArea(mid);
          else if (!path.includes(mid)) path.push(mid);
        }
      }
      if (painting) paintArea(i);
      else path.push(i);
    }
    draw();
  };
  svg.onpointerup = (e) => {
    if (e.pointerId !== pointer) return;
    pointer = -1;
    guard(() => {
      if (stroke) {
        const current = stroke;
        stroke = undefined;
        current.finish(e);
        if (current.path.segments.size || current.path.positions.size) {
          applyStroke(current.path);
          return;
        }
        if (first < 0) return;
      }
      if (mode === "arrow" && !surveyMode && first >= 0 && hit(e) >= 0 && hit(e) !== first) {
        const id = hit(e),
          dx = colOf(id) - colOf(first),
          dy = rowOf(id) - rowOf(first);
        selected = first;
        arrowPen = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
        return stampArrow(false);
      }
      if (moved) {
        if (path.length > 1 && kind !== "connected") place();
      } else if (hit(e) === first) {
        if (mode === "clue" && !path.length && (kind === "dot" || kind === "ratio")) {
          const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
          const [x, y] = g.point(first);
          for (const other of g.neighbors(first)) {
            const [u, v] = g.point(other);
            if (Math.hypot((x + u) / 2 - point.x, (y + v) / 2 - point.y) < 0.23) {
              selected = first;
              place({ kind, cells: [first, other] });
              return;
            }
          }
        }
        selectCell(first);
      }
    });
  };
  svg.onlostpointercapture = svg.onpointercancel = () => {
    stroke?.remove();
    stroke = undefined;
    pointer = -1;
  };

  host.onkeydown = (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z") {
      e.preventDefault();
      e.stopPropagation();
      undo(e.shiftKey);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (mode === "totals" && (/^[1-9]$/.test(k) || k === "delete" || k === "backspace")) {
      e.preventDefault();
      e.stopPropagation();
      if (k.length === 1) {
        const field = input("total");
        field.focus();
        field.value = k;
      } else if (sumKey !== undefined && p.sums?.totals[sumKey] !== undefined)
        guard(() => applyTotal());
      return;
    }
    if (
      mode === "arrow" &&
      !surveyMode &&
      (/^[0-9]$/.test(k) || k === "delete" || k === "backspace" || (e.shiftKey && k.startsWith("arrow")))
    ) {
      e.preventDefault();
      e.stopPropagation();
      guard(() => {
        const old = p.loops!.yajilin!.arrows[selected];
        if (k === "delete" || k === "backspace")
          return edit((q) => delete q.loops!.yajilin!.arrows[selected]);
        if (k.startsWith("arrow")) {
          arrowPen = k.slice(5) as Direction;
          if (old && old !== "block") arrowCount = old.count;
        } else {
          arrowCount = +k;
          if (old && old !== "block") arrowPen = old.direction;
          else if (arrowPen === "block" || arrowPen === "erase") arrowPen = "right";
        }
        stampArrow(false);
      });
      return;
    }
    if ((mode === "white" || mode === "black") && ["w", "b", "delete", "backspace"].includes(k)) {
      e.preventDefault();
      e.stopPropagation();
      guard(() => setPearl(k === "w" ? "white" : k === "b" ? "black" : undefined));
      return;
    }
    if (k === "escape" && surveyMode) {
      e.preventDefault();
      e.stopPropagation();
      toggleSurvey(surveyMode);
      return;
    }
    if (k === "escape" && (path.length || preview)) {
      e.preventDefault();
      e.stopPropagation();
      path = [];
      preview = undefined;
      draw();
      return;
    }
    const d = ({ arrowleft: -1, arrowright: 1, arrowup: -64, arrowdown: 64 } as Record<string, number>)[k];
    if (d) {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey && mode === "wall") {
        const side = g.mesh!.around.get(selected)?.[[-64, 1, 64, -1].indexOf(d)];
        if (side?.cells.length === 2)
          guard(() => edit((q) => setWall(q.runs!.walls, side, !g.runs!.blocked.has(side.key))));
        return;
      }
      for (let i = selected + d; i >= 0 && i < 64 * 48; i += d) {
        if (Math.abs(d) === 1 && Math.floor(i / 64) !== Math.floor(selected / 64)) break;
        if (g.index.has(i) || (mode === "hole" && g.holes.has(i))) {
          focus(i);
          break;
        }
      }
    } else if (k === "enter" && mode === "clue" && (path.length > 1 || (kind === "rellik" && path.length))) {
      e.preventDefault();
      guard(() => place());
    } else if (k === " " && e.target === svg) {
      e.preventDefault();
      guard(() => selectCell(selected));
    } else if (/^[0-9a-g]$/.test(k) || k === "delete" || k === "backspace") {
      e.preventDefault();
      e.stopPropagation();
      const slot = parseInt(k, 17) + Number(p.firstDigit === 0);
      guard(() => enter(k.length === 1 ? slot : mode === "number" ? -1 : 0));
    }
  };
  host.onclick = (e) => {
    const b = (e.target as Element).closest("button");
    if (!b || b.disabled || !Object.keys(b.dataset).some((k) => k !== "do")) return;
    const a = b.dataset;
    guard(() => {
      if (a.crossTotal !== undefined) return applyTotal(+a.crossTotal);
      if (a.roomMove !== undefined) {
        const move = result?.moves?.[+a.roomMove];
        if (!move || move.cell !== selected) return;
        const target = move.to === undefined ? undefined : g.index.get(move.to);
        edit(q => paintNumberRoom(q.rooms!, g.width, [g.index.get(selected)!], target));
        return;
      }
      if (a.shade !== undefined) {
        shadeBrush = +a.shade;
        if (shadeBrush >= 0) show();
        else draw();
      }
      if (a.connect) {
        const d = +a.connect;
        connectedDigits = connectedDigits.includes(d)
          ? connectedDigits.filter((i) => i !== d)
          : [...connectedDigits, d].sort((a, b) => a - b);
        draw();
      }
      if (a.loopChoice !== undefined) applyOption(+a.loopChoice);
      if (a.mode) choose(a.mode as Mode);
      if (a.layer) {
        layer = a.layer as Layer;
        chosen = undefined;
        draw();
      }
      if (a.aim) {
        arrowPen = a.aim as typeof arrowPen;
        if (surveyMode === "map") run();
        else draw();
      }
      if (a.pen) {
        chosen = undefined;
        pen = a.pen as typeof pen;
        if (pen === "inspect" && !active() && !candidates) {
          candidates = true;
          run();
        } else draw();
      }
      if (a.count !== undefined) {
        if (p.loops?.only === "borders") {
          countPen = +a.count;
          if (surveyMode === "map") run();
          else draw();
        } else countClue(+a.count);
      }
      if (a.scope) {
        scope = a.scope === "all" ? undefined : (a.scope as Layer);
        run();
      }
      if (a.shading !== undefined) {
        pen = "inspect";
        choose("track");
        focus(+a.shading);
      }
      if (a.link !== undefined) {
        layer = p.loops!.intentions[+a.link].layer;
        pen = "inspect";
        choose("track");
        chosen = p.loops!.intentions[+a.link];
        draw();
      }
      if (a.gridDigit) enter(+a.gridDigit);
      if (a.probe) {
        inspect = inspect === +a.probe ? 0 : +a.probe;
        draw();
      }
      if (a.goal) {
        const t = result!.goals[+a.goal];
        choose(t.box ? "hole" : "intention");
        focus(t.id);
      }
      if (a.other) {
        const t = result!.goals[+a.other];
        if (t.shade) {
          chosen = undefined;
          focus(t.id);
        } else if (p.loops) {
          chosen = p.loops.intentions[t.id];
          layer = chosen.layer;
        } else focus(t.id);
        show(t.witness);
      }
      if (a.delBoard) {
        const id = +a.delBoard;
        edit((q) => {
          q.boards.splice(id, 1);
          const remaining = checkGrid({ ...q, holes: [] });
          q.holes = q.holes.filter((i) => remaining.sets.has(i));
        });
      }
      if (a.removeClue) edit((q) => q.clues.splice(+a.removeClue!, 1));
      if (a.focusClue) {
        const c = p.clues[+a.focusClue];
        if (kind === "connected" && c.kind !== "connected") {
          editingArea = -1;
          kind = c.kind;
          input("kind").value = kind;
          if (c.value !== undefined) input("value").value = String(c.value);
        }
        if (c.kind === "connected") {
          choose("clue");
          kind = "connected";
          input("kind").value = kind;
          editingArea = +a.focusClue;
          connectedDigits = c.values!.slice();
          input("size-limit").value = String(c.value ?? "");
        }
        focus(c.cells[0] ?? g.active[0]);
        path = [...c.cells];
        draw();
      }
      if (a.preview) {
        const c = result!.trials[+a.preview].clue;
        path = [];
        focus(c.cells[0]);
        preview = c;
        draw();
      }
      if (a.addClue) place(result!.trials[+a.addClue].clue);
    });
  };
  function showAlphabet(open: boolean) {
    get("alphabet").hidden = !open;
    get("edit-digits").setAttribute("aria-expanded", String(open));
    get("edit-digits").textContent = open ? "Done" : "Edit digits";
  }
  on("edit-digits", () => {
    const open = !!get("alphabet").hidden;
    showAlphabet(open);
    if (open) get("info").scrollIntoView({ block: "nearest" });
  });
  for (const id of ["zero", "symbols", "quota", "king", "paired", "shared"])
    input(id).onchange = () =>
      guard(() => {
        try {
          edit((q) => {
            if (id === "shared") shareDigits(q, input(id).checked);
            if (id === "zero") includeZero(q, input(id).checked);
            if (id === "symbols") q.symbols = Number(input(id).value);
            if (id === "quota") q.boardTypes = Number(input(id).value) || undefined;
            if (id === "king") q.antiKing = input(id).checked;
            if (id === "paired") q.paired = input(id).checked;
          });
        } catch (error) {
          lists();
          draw();
          throw error;
        }
      });
  input("kind").onchange = () => {
    kind = input("kind").value as Stroke;
    editingArea = -1;
    if (kind === "connected") input("size-limit").value = "";
    if (kind === "quota" || kind === "variety") input("value").value = String(Math.min(3, g.symbols));
    else if (kind === "lunchbox") input("value").value = "0";
    else if (kind === "lockout") input("value").value = String(defaultGap(kind, g.symbols));
    else if (kind === "whispers") input("value").value = String(Math.min(5, g.symbols - 1));
    else if (kind === "killer" || kind === "rellik" || kind === "sum") input("value").value = "10";
    if (kind === "dot" || kind === "ratio") input("length").value = "2";
    preview = undefined;
    path = [];
    run();
  };
  input("value").oninput = input("length").oninput = () => {
    preview = undefined;
    get("options").innerHTML = "";
  };
  input("view").onchange = () => {
    zoom = +input("view").value;
    if (zoom > 0 && !g.sets.get(selected)?.includes(zoom - 1))
      selected = g.active.find((i) => g.sets.get(i)?.includes(zoom - 1)) ?? selected;
    focus(selected);
  };
  input("docs").onchange = () => {
    workspace.open(+input("docs").value);
    edited(true);
  };
  input("name").onchange = () =>
    guard(() => edit((q) => (q.title = input("name").value.trim() || "Untitled grid")));
  input("author").onchange = () => guard(() => edit((q) => (q.author = input("author").value.trim())));
  input("gray").onchange = () => guard(() => edit((q) => {
    const y = q.loops!.yajilin!;
    if (input("gray").checked) delete y.plainArrows;
    else y.plainArrows = true;
  }));
  for (const k of ["rows", "columns", "regions"] as const)
    input(k).onchange = () => guard(() => edit((q) => (q[k] = input(k).checked)));
  input("cap").oninput = () => run();
  on("create", () => {
    const shape = input("shape").value as Preset;
    workspace.add(newGrid(shape, +input("size").value, +input("height").value));
    edited(true);
  });
  on("copy", () => {
    workspace.add({ ...structuredClone(p), title: p.title.slice(0, 93) + " copy" });
    edited(true);
  });
  on("add", () => {
    const [r, c] = [input("row").valueAsNumber, input("col").valueAsNumber];
    if (![r, c].every((x) => Number.isInteger(x) && x > 0 && x + p.n <= 49))
      throw Error("Choose a top left corner within the 48×48 canvas.");
    const start = coordKey(r - 1, c - 1);
    if (p.boards.includes(start)) throw Error("A board already starts here.");
    edit((q) => q.boards.push(start));
  });
  for (const id of ["row-group", "col-group", "rect"])
    on(id, () => {
      const a = path[0] ?? selected,
        z = path.at(-1) ?? selected;
      if (id === "rect" && path.length < 2) throw Error("Tap opposite corners first.");
      if (g.runs && id !== "rect") {
        const axis = id === "row-group" ? g.runs.horizontal : g.runs.vertical;
        path = axis.member[g.index.get(a)!].map((slot) => g.active[slot]);
        preview = undefined;
        draw();
        return;
      }
      const board = zoom > 0 ? zoom - 1 : g.sets.get(a)![0];
      const between = (i: number, x: number, y: number) => i >= Math.min(x, y) && i <= Math.max(x, y);
      path = g.active.filter((i) =>
        id === "rect"
          ? between(rowOf(i), rowOf(a), rowOf(z)) && between(colOf(i), colOf(a), colOf(z))
          : g.sets.get(i)!.includes(board) && g.isOmission(i) === g.isOmission(a) &&
            (id === "row-group" ? rowOf(i) === rowOf(a) : colOf(i) === colOf(a)),
      );
      preview = undefined;
      draw();
    });
  on("empty", () => enter(p.n + 1));
  on("filled", () => enter(p.n + 2));
  on("other-boxes", () => show(result?.otherPacking));
  on("compare", () => toggleSurvey("cell"));
  on("clue-map", () => toggleSurvey("map"));
  on("complete", () => run(undefined, false, true));
  on("stop", () => {
    cancel();
    surveyBusy = false;
    drawClueChecks();
    status("Stopped");
  });
  on("undo", () => undo());
  on("redo", () => undo(true));
  on("public", () => {
    if (surveyMode || (tasks.pending && candidates)) {
      surveyMode = undefined;
      candidates = false;
      run();
    } else show();
  });
  on("candidates", () => {
    surveyMode = undefined;
    candidates = true;
    inspect = 0;
    run();
  });
  on("example", () => show(result?.examples[0], 0));
  on("next", () => {
    const i = (sample + 1) % result!.examples.length;
    show(result!.examples[i], i);
  });
  on("apply", () => place());
  on("cancel", () => {
    path = [];
    preview = undefined;
    draw();
  });
  on("find", () => {
    const start = path[0] ?? selected;
    path = [];
    selected = start;
    run({ kind, start, length: input("length").valueAsNumber, value: parameter() });
  });
  input("arrow-count").onchange = () => {
    arrowCount = +input("arrow-count").value;
    if (arrowPen === "block" || arrowPen === "erase") arrowPen = "right";
    if (surveyMode === "map") run();
    else draw();
  };
  on("clear", () => {
    if (p.loops) {
      playPast.push([playLinks, playPaint]);
      playLinks = [];
      playPaint = {};
    } else attempts.push({ ...entries });
    entries = {};
    run();
  });
  on("check", () => run(undefined, true));
  on("private", () => file(p, JSON.stringify(p), ".pencilshire-grid.json"));
  on("share", () => file(p, JSON.stringify(publicGrid(p)), ".public.pencilshire-grid.json"));
  on("svg", () =>
    file(
      p,
      `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="${Math.round((1400 * (g.height + g.lead + 2 * g.margin)) / (g.width + g.lead + 2 * g.margin))}" viewBox="${gridBox(g)}" font-family="Arial,sans-serif">${gridSVG(publicGrid(p), g)}</svg>`,
      ".svg",
      "image/svg+xml",
    ),
  );
  on("import", () => input("file").click());
  input("file").onchange = async () => {
    const source = input("file").files?.[0];
    input("file").value = "";
    if (!source) return;
    try {
      if (source.size > 2000000) throw Error("Use a grid file smaller than 2 MB.");
      const doc = JSON.parse(await source.text());
      if (!host.isConnected) return;
      workspace.add(doc);
      edited(true);
    } catch (e) {
      say((e as Error).message);
    }
  };
  on("map", () => {
    mapWalls = !mapWalls;
    run();
  });
  on("intend", () => {
    privatePen = !privatePen;
    if (pen === "inspect") pen = "line";
    draw();
  });
  input("separate").onchange = () =>
    guard(() => edit((q) => (q.loops!.separate = input("separate").checked)));
  lists();
  run();
  if (imported?.template && imported.puzzLinkSource) openCounts();
  return () => {
    countPanel?.();
    cancel();
  };
}
