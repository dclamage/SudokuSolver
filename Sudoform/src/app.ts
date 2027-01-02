import { arithmeticControls } from "./tomtom-editor.js";
import { answerOptions, answerParts } from "./answer-scope.js";
import { answerEditor } from "./answer-editor.js";
import {
  answerPicker,
  countNote,
  groupStatusLabel,
  answerUnit,
  knownMultiplicity,
  selection,
  toggleGroup,
} from "./answer-picker.js";
import {
  blank,
  block,
  ambiguousLine,
  onPath,
  cosmetics,
  edges,
  enabled,
  fog,
  globals,
  isLineDefinition,
  negatives,
  type Marks,
  isKind,
  minCells,
  defaultGap,
  nameOf,
  leaves,
  outside,
  hasValueChoices,
  range,
  ray,
  singles,
  validate,
  type ElementSpec,
  type Kind,
  type Puzzle,
  type Tool,
} from "./model.js";
import type { IntentionCheck } from "./intentions.js";
import { fogEditor } from "./fog-editor.js";
import { sumEditor } from "./sum-editor.js";
import { plainSum } from "./sum-clue.js";
import { connectionEditor } from "./connection-editor.js";
import { plainConnection } from "./connection-clue.js";
import { penpaEditor } from "./penpa-editor.js";
import { isPenpaLink, puzzlePaste, playerExportControls } from "./puzzlink-editor.js";
import { linkedEditor } from "./linked-editor.js";
import { libraryEditor } from "./library-editor.js";
import { reviewEditor } from "./review-editor.js";
import { suggestionEditor } from "./suggestion-editor.js";
import { edgeEditor } from "./edge-editor.js";
import { edgeValue, editEdge, onEdge, stampKey } from "./edge-analysis.js";
import { draftEditor } from "./draft-editor.js";
import { draftFamilies, editedElements, isUndecided, markerFamily, openCount, settleEdge } from "./undecided.js";
import { intentionEditor } from "./intention-editor.js";
import type { Intention } from "./intention-model.js";
import { customGridEditor } from "./grid-editor.js";
import { presets, usesFrame, type Preset, type CustomGrid } from "./custom-grid.js";
import { routeEditor, standaloneRoute } from "./route-editor.js";
import {
  routeNames,
  hasDigits,
  afterExterior,
  routeEdges,
  edgeOffset,
  routeEntries,
  routeComplete,
  type RouteNotes,
} from "./route.js";
import { exteriorEditor } from "./exterior-editor.js";
import { spot, locationOf, squareName, variable } from "./exterior.js";
import { starEditor } from "./star-editor.js";
import { starBorders } from "./star-analysis.js";
import { loopEditor } from "./loop-editor.js";
import { newLoop } from "./loop-analysis.js";
import { simpleLoop } from "./simple-loop.js";
import { oneUpEditor } from "./one-up-editor.js";
import { newOneUp } from "./one-up.js";
import { fillEditor, newFill } from "./fill-editor.js";
import { bindSize, sizeBox, sizeKeys } from "./size-entry.js";
import { valueCount, valueText, wideFill } from "./values.js";
import { edgeNotes } from "./edge-notes.js";
import { emptyChaos, boundariesComplete, withBoundaries, type Boundaries } from "./chaos.js";
import { growEditor } from "./grow-editor.js";
import { regionEditor } from "./region-editor.js";
import { fieldEditor, standalone } from "./field-editor.js";
import { typeStudio } from "./type-editor.js";
import { countMarks, countTools } from "./puzzle-types.js";
import { countHint, rehearseLayout } from "./count-hint.js";
import { hasLayoutHints } from "./layout-rehearsal.js";
import { setTip, type CountMove } from "./count-logic.js";
import { colorView } from "./color-view.js";
import { colorGroups, type Category } from "./color-facts.js";
import { relationView } from "./relation-view.js";
import { colorWalk } from "./color-walk.js";
import { deductionEditor } from "./deduction-editor.js";
import { itemKey } from "./library-item.js";
import type { Method } from "./method-model.js";
import { canTest } from "./deduction.js";
import { methodBrowser } from "./method-browser.js";
import { MethodLibrary } from "./method-library.js";
import type { Citation } from "./method.js";
import { combineHouseMoves } from "./color-logic.js";
import { groupKey, groupLinks, readGroups, viewedGrouping } from "./group-options.js";
import { groupPicker } from "./group-controls.js";
import { matchHints, suggestHint } from "./logical-hints.js";
import { addedLabels, inspectLabel } from "./label-logic.js";
import { hintEditor, hintTools, hintPanel, type Guidance } from "./hint-panel.js";
import { hintReview } from "./hint-review.js";
import { findRehearsedStep } from "./hint-rehearsal.js";
import { bankSummary } from "./inventory-controls.js";
import { pieceSize } from "./pieces.js";
import { fieldName, fieldTitle, fieldTitles, type Genre } from "./fields.js";
import { shadeEditor } from "./shade-editor.js";
import { choiceEditor } from "./choice-editor.js";
import { recipeEditor, placeRecipe } from "./recipe-editor.js";
import { preset, examples, type Example } from "./recipe-presets.js";
import {
  arrowRay,
  isStamp,
  isSumLine,
  isGlobal,
  needsDots,
  needsValue,
  outsideRecipe,
  toggleEdge,
  type Edge,
} from "./recipe.js";
import { segmentEditor } from "./segment-editor.js";
import { validateCuts } from "./segments.js";
import { machineEditor } from "./machine-editor.js";
import { maxVisits } from "./machine.js";
import { visualPreview } from "./visual-preview.js";
import { patternRule } from "./pattern.js";
import {
  edgeAt,
  isMarker,
  markerIndex,
  markers,
  markerKeys,
  toggleMarker,
  toolHint,
  toolKey,
} from "./editing.js";
import { settingExamples } from "./setting-examples.js";
import { board, type View } from "./board.js";
import { streamMargin } from "./streams.js";
import { inventoryArt, totalMargin, padExport, rulesText, visibleCells } from "./scene.js";
import { Workspace, Tasks, candidatesFromCheck } from "./session.js";
import { outsideValueEditor } from "./outside-value-editor.js";
import { signature, wordmark } from "./brand.js";
import { icon, escapeHtml as esc } from "./icons.js";
import {
  button,
  ib,
  heading,
  options,
  toolList,
  quickTools,
  catalog,
  scannable,
  library,
  settings,
  editor,
  layers,
  layerDetails,
  solverCard,
  trackerPanel,
  solverStats,
  analysisPanel,
  scanFields,
  impactResults,
  logicalPanel,
  pathPanel,
  titleFor,
  shortcut,
  selectKind,
  constraints,
  countLabel,
  statusText,
} from "./ui.js";
import type { BypassOptions } from "./bypass.js";
import { startLogic, applyMove, type Move, type Position, type trace } from "./logic.js";
import type { alternatives } from "./layout-analysis.js";
import type { Engine, Search } from "./engine.js";
import { type Impact, type Placement, movedClue } from "./impact.js";
import type { CandidateUpdate, Job } from "./worker.js";
import { clearMarks, hasNotes, enterValue, initialNotes, type Ink } from "./marks.js";
import { bit, digits } from "./rules.js";

const get = (id: string) => document.getElementById(id)!;
const input = (id: string) => get(id) as HTMLInputElement;
const value = (id: string) => input(id).value;
const svg = get("board") as unknown as SVGSVGElement;
const modal = get("modal") as HTMLDialogElement;
const workspace = new Workspace(),
  checker = new Tasks(),
  groupChecker = new Tasks(),
  tasks = new Tasks();
const hidden = new Set<string>();
let p = workspace.puzzle;
let savedGroups = workspace.answerScopes;
let groups = answerOptions(p, savedGroups);
const countedPositions = () => answerParts(groups, countGroups);
let preferredGroups = workspace.countGroups;
let countGroups = selection(groups, preferredGroups);
let groupStatus = "";
let tool: Tool = "given",
  selected = [Math.floor((p.n * p.n) / 2)],
  zoom = 1,
  region = 0;
let play = false,
  entries = p.givens.map(() => 0),
  ink: Ink = "digit",
  givenInk = false;
let notes = initialNotes(p);
let layoutEntries = p.givens.map(() => 0),
  brush = 1,
  layoutInk = false;
const pure = () => !hasDigits(p);
const canGroupDigits = () => !pure() && !p.fill && !p.oneUp && !visibleCells(p, [], []);
const canGuide = () => !pure() && !p.fill && !visibleCells(p, [], []);
const painting = () => p.field && (play ? pure() || layoutInk : pure() && tool === "given");
let boundaries: Boundaries = { joins: [], borders: [] };
let routeNotes: RouteNotes = { links: [], blocked: [] };
type Attempt = {
  entries: number[];
  notes: Marks;
  layoutEntries: number[];
  boundaries: Boundaries;
  routeNotes: RouteNotes;
};
let past: Attempt[] = [],
  future: Attempt[] = [];
let edit: ElementSpec | undefined, template: ElementSpec | undefined;
let live = true,
  showSolution = false,
  intended: number[] | undefined,
  intentionStatus = "",
  showCandidates = false,
  waiting = false;
let result: Search | undefined,
  ms = 0,
  error = "",
  timer = 0,
  toastTimer = 0;
let candidateData: CandidateUpdate | undefined;
let panel = "home",
  details = "",
  preview: ElementSpec | undefined,
  layer = "thermo";
let scan: Impact | undefined,
  fullScan: Impact,
  scanAnchor: number | undefined,
  scanTemplate: ElementSpec,
  scanIndex = 0,
  scanPage = 0;
const logicOptions: BypassOptions = {};
let respectFog = true;
const logicHistory: Position[] = [];
let guide: Guidance | undefined;
let tracking: number | undefined;
// A player can close the sheet to inspect the grid or add notes. Entry
// changes invalidate the walkthrough. It never goes in project storage.
let resumeHints: {
  puzzle: Puzzle;
  digits: string;
  layoutEntries: number[];
  boundaries: Boundaries;
  routeNotes: RouteNotes;
  history: Position[];
  position: Position;
} | undefined;
let allMoves: Move[] = [],
  moveMode = "",
  moveCell = -1;
function filterMoves(mode: string, cell: number) {
  moveCell = cell;
  moveMode = mode;
  const group = logicOptions.grouping;
  const parity = mode==="@groups" && group===groupKey(colorGroups(p.n,"parity"));
  moves = allMoves.filter(
    (m) =>
      (!mode || (mode === "@groups"
        ? m.partitions ? m.partitions.includes(group!) : m.byColor && (parity ? !m.grouping : m.grouping === group)
        : m.title === mode)) &&
      (cell < 0 ||
        m.place?.[0] === cell ||
        m.sides?.some((part) => part.includes(cell)) ||
        (m.label && (m.label.targets.includes(cell) || m.label.source===cell || logic?.labels?.root[cell] === m.label.source)) ||
        m.remove.some(([i]) => i === cell)),
  );
  moveIndex = 0;
}
function showMoves(mode = "", cell = -1) {
  guide = undefined;
  tracking = undefined;
  filterMoves(mode, cell);
  renderRight(true);
  renderBoard();
}
function firstPosition() {
  return startLogic(p, play ? entries : [], play ? activeSolution() : [], respectFog);
}
function framePosition() {
  let position = logic!;
  if (panel === "path" && path)
    for (const m of path.steps.slice(0, pathIndex)) position = applyMove(p, position, m);
  return position;
}
let logic: Position | undefined,
  moves: Move[] = [],
  moveIndex = 0,
  applied = 0;
let path: ReturnType<typeof trace> | undefined,
  pathIndex = 0,
  skipping = false;
let sampleLabels: string[] = [];
let countLimit = 10000;
let samples: number[][] = [],
  sampleIndex = 0,
  suggested: number[] = [];
let pointer: number | undefined,
  drag: number[] = [],
  added = false;
let fogPreview = false;
let hoverEdge: number[] | undefined, pressedEdge: number[] | undefined;
let quickAnalysis = false,
  stickyCandidates = false,
  colorCounts = false;
const preferences = {
  wasd: false,
  space: false,
  blue: false,
  clean: false,
  discard: false,
  individual: false,
  compact: false,
};
let candidateCap = 8;
function savePreferences() {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({ ...preferences, candidateCap, colorCounts }));
  } catch {
    warn("This preference will last until you reload.");
  }
}
const preferenceKey = "sudoform.shortcuts.v1";
try {
  const saved = JSON.parse(localStorage.getItem(preferenceKey) ?? "{}");
  for (const key of Object.keys(preferences) as (keyof typeof preferences)[])
    preferences[key] = saved[key] === true;
  if (Number.isInteger(saved.candidateCap) && saved.candidateCap >= 2 && saved.candidateCap <= 10000)
    candidateCap = saved.candidateCap;
  colorCounts = saved.colorCounts === true;
} catch {
  /* Settings are optional when site storage is disabled. */
}
const activeKey = () => toolKey(tool, template);
function activeScan() {
  if (!isKind(tool)) return "arrow";
  if (scannable.includes(tool)) return tool;
  if (tool === "recipe" && template?.recipe && !isGlobal(template.recipe)) return "@draft";
  const i = p.elements.findIndex(
    (e) =>
      e.kind === tool &&
      e.label === template?.label &&
      isLineDefinition(tool) &&
      (tool !== "machine" ||
        (JSON.stringify(e.machine) === JSON.stringify(template?.machine) &&
          String(e.cuts) === String(template?.cuts))),
  );
  return i < 0 ? (template && isLineDefinition(tool) ? "@draft" : "arrow") : "@" + i;
}

const playBoard = (): Puzzle => ({
  ...p,
  chaos: withBoundaries(p, boundaries),
  fill: p.fill
    ? {
        ...p.fill,
        joins: p.fill.joins.concat(boundaries.joins),
        borders: p.fill.borders.concat(boundaries.borders),
      }
    : undefined,
  route: routeEntries(p.route, routeNotes),
  exterior: p.exterior && {
    ...p.exterior,
    cells: p.exterior.cells.map((c) => ({ ...c, value: c.value || entries[c.id] || 0 })),
  },
  givens: p.givens.map((d, i) => d || entries[i]),
  field: p.field ? { ...p.field, clues: p.field.clues.map((v, i) => v || layoutEntries[i]) } : undefined,
});
const activeSolution = () =>
  result?.count === 1 && !pure() ? result.solution.slice(0, p.n * p.n) : undefined;
const at = (i: number) => squareName(p.n, i);
const isPhone = () => matchMedia("(max-width:950px)").matches;

function notify(text: string) {
  const el = get("message");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), 3300);
}
function dialog(html: string) {
  modal.innerHTML = html + '<p role="alert" class="danger" id="form-error"></p>';
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function warn(text: string) {
  if (modal.open) get("form-error").textContent = text;
  else notify(text);
}
function drawer(which = "") {
  for (const id of ["left", "right"]) get(id).classList.toggle("open", id === which);
  renderDock();
}
function renderDock() {
  const active = (id: string) => (get(id).classList.contains("open") ? "active" : "");
  get("dock").innerHTML =
    button("drawer:left", play ? "Rules" : "Tools", play ? "logic" : "more", active("left")) +
    button("set", "Set", "set", play ? "" : "active") +
    button("play", "Playtest", "play", play ? "active" : "") +
    button("drawer:right", "Solver", "analyze", active("right")) +
    button("help", "Help", "help");
}
function renderHeader() {
  const pending = openCount(p);
  get("header").innerHTML =
    `<div class="flex grow">${wordmark}<div class="divider"></div>
    ${button("document", `<span><small aria-hidden="true">${signature}</small>${esc(p.title)}</span>${icon("down")}`, "", "", 'id="title" title="Puzzle menu"')}
    ${pending ? button("draft-markers", "? " + pending, "", "draft-count", `aria-label="Review ${pending} undecided markers" title="Draft markers"`) : ""}
    <div id="save" title="Browser storage">${icon("save")}${workspace.status}</div></div>
    <div id="mode" class="segment">${button("set", "Set", "set", !play ? "active" : "")}${button("play", "Playtest", "play", play ? "active" : "")}</div>
    <div class="flex actions">${ib("undo", "Undo", "undo", "", play ? !past.length : !workspace.canUndo)}
    ${ib("redo", "Redo", "redo", "", play ? !future.length : !workspace.canRedo)}
    <div class="divider"></div>${ib("help", "Help", "help", "wide")}
    ${button("export", "<span>Export</span>" + icon("down"), "export", "primary", 'aria-label="Export"')}</div>`;
  renderDock();
  document.title = `${p.title} · Pencilshire`;
}
function renderToolList(query = "") {
  get("tools").innerHTML = toolList(p, activeKey(), query);
  for (const el of get("tools").querySelectorAll<HTMLButtonElement>("button.tool")) {
    const key = el.title.match(/\(([A-Z])\)$/)?.[1];
    if (key && ((preferences.wasd && "WAD".includes(key)) || parseInt(key, 17) <= p.n)) {
      el.querySelector(".key")?.remove();
      el.title = el.title.slice(0, -4);
    }
  }
}
function layerLinks() {
  return (
    button("tool:signed", "Signed sum", "signed") +
    button("tool:connect", "Connected values", "connect") +
    button("tool:linked", "Linked clues", "linked") +
    p.elements.map((e, i) => (e.linked ? button("edit:" + i, esc(nameOf(e)), "linked", "link") : "")).join("")
  );
}
function renderLeft() {
  if (p.fill && !play) {
    get("left").innerHTML =
      `<div class="spread"><h2>Fillomino</h2>${button("tool:grid", "New grid", "plus", "link")}${ib("close-drawer", "Close tools", "close", "mobile")}</div>
    <div class="stack">${button("tool:given", "Sizes", "given")}${button("tool:fill", "Regions and size impact", "fill", "primary")}${button("tool:cosmetics", "Cosmetics", "cosmetics")}
    ${button("tool:intentions", "Intentions", "intentions")}<h3>Rules</h3><p class="help">${esc(rulesText(p))}</p></div>`;
    return;
  }
  if (p.route && pure() && !p.field && !play) {
    get("left").innerHTML =
      `<div class="spread"><h2>${simpleLoop(p) ? "Simple Loop" : routeNames[p.route.kind]}</h2>${button("tool:grid", "New grid", "plus", "link")}${ib("close-drawer", "Close tools", "close", "mobile")}</div>
    <div class="stack">${simpleLoop(p) ? button("tool:simple-loop", "Edit blocks and find pairs", "simple-loop", "primary") + button("tool:route", "Paths & loops", "route") : button("tool:route", "Edit clues and route", "route", "primary")}${layerLinks()}${button("tool:cosmetics", "Cosmetics", "cosmetics")}
    ${button("tool:intentions", "Intentions", "intentions")}<h3>Rules</h3><p class="help">${esc(rulesText(p))}</p></div>`;
    return;
  }
  if (p.field && pure() && !play) {
    get("left").innerHTML =
      `<div class="spread"><h2>${p.field.kind === "template" ? esc(p.field.definition.name) : fieldTitle(p.field)}</h2>${button("tool:grid", "New grid", "plus", "link")}${ib("close-drawer", "Close tools", "close", "mobile")}</div>
    <div class="stack">${button("tool:" + p.field.kind, p.field.kind === "tapa" ? "Edit Tapa clues" : "Edit clues and rules", p.field.kind, "primary")}
    ${starBorders(p) ? button("tool:star-regions", "Region impact", "stars") : ""}
    ${p.field.kind === "stars" ? button("tool:region", "Paint regions", "grid") : ""}
    ${button("tool:route", p.route ? "Edit route" : "Add a path or loop", "route")}${layerLinks()}
    ${button("tool:cosmetics", "Cosmetics", "cosmetics")}
    <h3>Rules</h3><p class="help">${esc(rulesText(p))}</p>
    <h3>New layout</h3>${p.field.kind === "template" ? button("tool:types", "Puzzle types", "template") : (Object.keys(fieldTitles) as Genre[])
      .filter((k) => k !== p.field?.kind)
      .map((k) => (k === "streams" ? button("tool:nonogram", "Nonogram", "nonogram") : "") + button("tool:" + k, fieldTitles[k], k))
      .join("")}</div>`;
    return;
  }
  const title = play ? "Puzzle rules" : "Tools";
  get("left").innerHTML =
    `<div class="spread"><h2>${title}</h2>${play ? "" : button("tool:grid", "New grid", "plus", "link")}${ib("close-drawer", "Close tools", "close", "mobile")}</div>` +
    (play
      ? `<div class="stack"><hr><h3>${esc(p.title)}</h3><p class="help">${esc(rulesText(p))}</p>${button("restart", "Restart playtest")}</div>`
      : `<div class="search">${icon("search")}<input id="find" type="search" placeholder="Find a tool" aria-label="Find a tool"><kbd>/</kbd></div>${location.hash === "#visual" ? button("visual", "Visual rule · Preview", "machine", "btn full") : ""}<div id="tools"></div>`);
  if (!play) renderToolList();
}
function renderStatus() {
  const bar = get("phone-status");
  if (!bar) return;
  const state = result?.count === 1 ? "good" : error || result?.count === 0 ? "danger" : "";
  bar.innerHTML =
    (play
      ? button("play-check", "Check", "check", "")
      : button("drawer:right", statusText(waiting, result, error), "", state)) +
    '<small class="pending-key" role="status" hidden></small>' +
    button(
      "candidates",
      simpleLoop(p) ? "Edges" : pure() ? "Forced" : "Candidates",
      "candidates",
      showCandidates ? "enabled" : "",
      `aria-label="True candidates" aria-pressed="${showCandidates}"`,
    );
}
function sumPath() {
  const r = template?.recipe;
  return tool === "recipe" && isSumLine(r) && (r.shape === "line" || r.shape === "loop") ? r : undefined;
}
function gapControl() {
  if (tool !== "lockout" && tool !== "whispers") return "";
  const gap = template?.value ?? defaultGap(tool, p.n);
  const where = tool === "lockout" ? "diamonds" : "neighbors";
  const choices = range(p.n - 1)
    .map((i) => `<option value="${i + 1}"${i + 1 === gap ? " selected" : ""}>≥ ${i + 1}</option>`)
    .join("");
  return `<select id="line-gap" aria-label="Minimum difference between ${where}">${choices}</select>`;
}
function toolbar() {
  get("toolbar").innerHTML =
    `<div class="flex">${button(play ? "drawer:left" : "tool:grid", `${p.n} × ${p.n} ${icon("down")}`, "grid", "btn")}
    ${!play && tool !== "given" ? `<b class="active-tool wide">${esc(template?.label && (isLineDefinition(tool) || tool === "recipe" || tool === "group") ? template.label : titleFor(activeKey()))}</b>` : ""}</div>
    <div id="phone-status" class="mobile"></div>
    <div class="flex"><div class="group">${ib("minus", "Zoom out")}${button("fit", Math.round(zoom * 100) + "%", "", "")}${ib("plus", "Zoom in")}</div>
    ${ib("fit", "Fit grid", "fit", "btn")}</div>`;
  renderStatus();
  const drawing = !play && tool !== "given" && !fogPreview;
  get("below").classList.toggle("drawing", drawing);
  const wide = wideFill(p);
  const keys = wide ? sizeKeys(p, [lastSize], 10) : range(valueCount(p)).map((i) => i + 1);
  const symbols = keys.length + Number(wide);
  get("keypad").classList.toggle("many", symbols > 10);
  get("keypad").style.setProperty(
    "--keys",
    String(symbols > 10 ? Math.ceil((symbols + 1) / 2) : symbols + 1),
  );
  get("keypad").innerHTML =
    keys.map((d) => button("digit:" + d, valueText(p, d), "", "")).join("") +
    (wide
      ? button("fill-number", "10+", "", "", 'aria-label="Enter region size" title="Enter a size (+)"')
      : "") +
    ib("zero", "Delete digit", "delete");
  if (p.route && pure() && !p.field && (play || tool === "given")) {
    get("below").classList.add("drawing");
    get("keypad").innerHTML =
      `<div class="context-actions">${play ? button("route-notes", "Draw route", "route", "primary") + button("play-check", "Check", "check") + button("restart", "Reset") : (simpleLoop(p) ? button("tool:simple-loop", "Edit blocks", "simple-loop", "primary") : button("tool:route", "Edit route", "route", "primary")) + button("tool:intentions", "Intentions", "intentions")}</div>`;
    get("hint").innerHTML = "";
    return;
  }
  if (p.field && painting()) {
    const f = p.field;
    const toggle = (v: number, label: string) =>
      button("field-brush:" + v, label, "", brush === v ? "primary" : "btn", `aria-pressed="${v === brush}"`);
    get("below").classList.add("drawing");
    get("keypad").innerHTML =
      `${"pieces" in f ? `<div class="bank-strip">${bankSummary(f)}</div>` : ""}<div class="context-actions">${toggle(1, fieldName(f, 1))}${toggle(2, fieldName(f, 2))}${!play && f.kind === "snake" ? toggle(3, "End") : ""}${toggle(0, "Erase")}${toggle(-1, "Inspect")}</div>`;
    get("hint").innerHTML = play
      ? (f.digits ? button("layout-ink", "Digits", "given") : "") +
        (hasLayoutHints(f) && !visibleCells(p, [], []) ? button("count-hint", "Hint") : "") +
        button("play-check", "Check") +
        (p.route ? button("route-notes", "Route") : button("restart", "Reset"))
      : button("tool:" + f.kind, f.kind === "tapa" ? "Edit Tapa clues" : "Clues & rules", f.kind) +
        (starBorders(p) ? button("tool:star-regions", "Region impact", "stars") : f.kind === "stars" ? button("tool:region", "Regions", "grid") : "");
    return;
  }
  let hint = "";
  if (fogPreview) hint = button("fog-preview", "Exit fog preview", "eye", "primary");
  else if (play || tool === "given") {
    const mode = (id: Ink, label: string, glyph: string) =>
      button("ink:" + id, label, glyph, ink === id ? "primary" : "btn", `aria-pressed="${ink === id}"`);
    hint =
      `<div class="ink-bar">${mode("digit", p.fill ? "Size" : "Digit", "given")}${mode("corner", "Corner", "corner")}${mode("center", "Center", "center")}${
        play
          ? button("play-check", "Check") +
            (p.route
              ? button("route-notes", "Route")
              : p.chaos || p.fill
                ? button("region-notes", "Regions")
                : p.field
                  ? button("layout-ink", "Layout") + (hasLayoutHints(p.field) && !visibleCells(p, [], []) ? button("count-hint", "Hint") : "")
                  : canGuide() ? button("guide", "Hint") : button("restart", "Reset"))
          : button(
              "given-ink",
              "Given marks",
              "",
              givenInk ? "primary" : "btn",
              `aria-pressed="${givenInk}" title="Include these pencilmarks in the puzzle. Given center marks limit the allowed digits."`,
            )
      }
       ${ib("mark-settings", "Pencilmark settings", "help")}</div>` +
      (play
        ? ""
        : `<div class="mobile quick-tools">${
          p.oneUp
            ? button("tool:one-up", "Edit walls", "one-up") + button("tool:intentions", "Intentions", "intentions")
            : p.fill
              ? button("tool:fill", "Edit regions", "fill") + button("tool:intentions", "Intentions", "intentions")
              : quickTools(activeKey())
        }</div>`);
  } else if (tool === "region")
    hint = `<label class="flex">Region <select id="region">${options(
      range(p.n).map((i) => i + 1),
      region + 1,
    )}</select></label>${button("tool:given", "Done")}`;
  else if (isKind(tool)) {
    const gap = gapControl();
    const sum = sumPath();
    hint =
      (tool === "dot" || tool === "xv"
        ? `<div class="flex marker-switch">${markerKeys
            .filter((key) => markers[key].kind === tool)
            .map((key) => button("tool:" + key, `<span>${markers[key].title}</span>`, key,
              key === activeKey() ? "picked" : "", `aria-label="${markers[key].title}"`))
            .join("")}</div>` + button("compare-markers", "Compare", "", "btn")
        : tool === "less" || tool === "difference" || tool === "ratio"
          ? `<div class="flex marker-switch">${["less", "difference", "ratio"]
              .map((k) => button("tool:" + k, `<span>${titleFor(k)}</span>`, k,
                k === tool ? "picked" : "", `aria-label="${titleFor(k)}" title="${titleFor(k)}"`))
              .join("")}</div>` + button("compare-markers", "Compare", "", "btn")
        : tool === "recipe" && template && isStamp(template.recipe)
          ? `<b class="mark-title" title="${esc(template.label!)}">${esc(template.label!)}</b>` + button("compare-markers", "Compare", "", "btn")
        : tool === "machine"
          ? `<b class="machine-title">State machine</b>` + ib("undo-visit", "Undo last visit (Backspace)", "undo")
          : `<b>${tool === "recipe" || tool === "group" ? esc(template?.label || titleFor(tool)) : titleFor(tool)}</b>`) +
      gap +
      (tool === "unique" ? button("tool:grow", "Grow", "", "btn", 'title="Check possible extensions"') : "") +
      (sum ? button("toggle-loop", "Loop", "", sum.shape === "loop" ? "picked" : "btn",
        `aria-pressed="${sum.shape === "loop"}" title="Connect the last cell to the first"`) : "") +
      ([
        "dot",
        "xv",
        "thermo",
        "arrow",
        "renban",
        "palindrome",
        "slow",
        "between",
        "lockout",
        "double",
        "regionSum",
        "segmentSum",
        "zipper",
        "modular",
        "entropy",
        "nabner",
        "whispers",
        "text",
        "recipe",
        "custom",
        "pattern",
        "machine",
        ...cosmetics,
      ].includes(tool)
        ? button(
            "style",
            sum ? "Edit" : gap || tool === "dot" || tool === "xv" ? "Style" : tool === "machine" ? "Edit & test" : "Style & rule",
            "",
            "link",
          )
        : "") +
      (!isStamp(template?.recipe) &&
      !edges.includes(tool) &&
      !singles.includes(tool) &&
      !outside.includes(tool) &&
      tool !== "quad"
        ? button("finish", "Apply", "", "primary")
        : "") +
      button("tool:given", "Done");
  } else if (drawing) hint = `<b>${titleFor(tool)}</b>` + button("tool:given", "Done");
  if (drawing) {
    get("keypad").innerHTML =
      `<div class="context-actions">${hint}</div><div class="instruction"${tool === "machine" ? ' id="visit-order"' : ""}>${esc(toolHint(tool, template))}</div>`;
    const gap = get("keypad").querySelector<HTMLSelectElement>("#line-gap");
    if (gap) gap.onchange = () => {
      if (tool !== "lockout" && tool !== "whispers") return;
      template = { ...template, kind: tool, cells: [], value: Number(gap.value) };
      renderBoard();
    };
    hint = "";
  }
  get("hint").innerHTML = hint || `<div class="mobile quick-tools">${quickTools(activeKey())}</div>`;
  get("below").classList.toggle("can-place", selected.length > 0);
}
function drawingMachine() {
  return panel === "home" && !play && !fogPreview && tool === "machine";
}
function outsideTool() {
  return (
    panel === "home" && !play && isKind(tool) && (outside.includes(tool) || outsideRecipe(template?.recipe))
  );
}
function rayTool() {
  return tool === "recipe" && template?.recipe?.type === "groups" && template.recipe.shape === "ray";
}
function outsideIndex(a: number, b: number) {
  return p.elements.findIndex(
    (el) =>
      el.cells[0] === a &&
      el.cells[1] === b &&
      ((outside.includes(el.kind) && el.kind !== "little") ||
        (el.recipe?.type === "groups" && el.recipe.shape === "outside")),
  );
}
function diagonalTool() {
  return tool === "little" || (template?.recipe?.type === "groups" && template.recipe.shape === "little");
}
function selectedRay(cells: number[]) {
  const a = cells[0],
    diag = diagonalTool();
  // A diagonal stroke can cross the horizontal grid line a frame before
  // the vertical one. Wait until the gesture disambiguates both axes.
  const b = diag
    ? cells.find((i) => i % p.n !== a % p.n && Math.floor(i / p.n) !== Math.floor(a / p.n))
    : cells[1];
  return b === undefined ? [] : ray(p.n, a, b, diag);
}
function placed(e: ElementSpec, cells: number[]): ElementSpec {
  if (e.group?.shared) return onPath(e, cells);
  return isStamp(e.recipe)
    ? { ...e, cells: [], marks: cells.length === 2 ? [cells as Edge] : [] }
    : { ...e, cells };
}
function extent() {
  let padding =
    p.field?.kind === "ships" && p.field.totals.some((t) => t >= 0)
      ? 0.8 + totalMargin(p)
      : p.exterior || p.perimeterFog
        ? 1.04
        : outsideTool() ||
            leaves(p.elements).some((e) => outside.includes(e.kind) || outsideRecipe(e.recipe)) ||
            (preview && (outside.includes(preview.kind) || outsideRecipe(preview.recipe)))
          ? 0.8
          : 0;
  if (p.field?.kind === "template" && countTools(p.field.definition).some(t => t.anchor === "vertex"))
    padding = Math.max(padding, 0.35);
  const extra = p.field?.kind === "streams" ? streamMargin(p.field) : 0;
  return { padding: padding + extra, scale: p.n + padding * 2 + extra };
}
function renderBoard() {
  const v: View = {
    selected,
    hidden,
    play,
    preview,
    blue: preferences.blue,
    compact: preferences.compact,
    cap: candidateCap,
    notes: play ? notes : fogPreview ? undefined : p.notes,
    regions: tool === "region" && !play,
  };
  v.fogEdit =
    !play &&
    ((isKind(tool) && fog.includes(tool)) || (panel === "layer" && isKind(layer) && fog.includes(layer)));
  if (play) {
    v.values = entries;
    v.layoutEntries = layoutEntries;
    v.boundaries = boundaries;
    v.routeNotes = routeNotes;
  }
  if (play || fogPreview) v.visible = visibleCells(p, play ? entries : [], activeSolution() ?? []);
  if (showSolution && !fogPreview) v.solution = intended ?? result?.solution;
  if (showCandidates && candidateData && !fogPreview) {
    v.mask = candidateData.masks;
    v.pending = candidateData.pending;
    v.fillSizes = candidateData.fillSizes;
    v.fillPending = candidateData.fillPending;
    if (panel === "frequency" || colorCounts) {
      v.frequency = candidateData.frequency;
      v.counting = candidateData.counting;
    }
  }
  if (panel === "placements" && scanAnchor === undefined) {
    const starts = p.givens.map(() => 0);
    for (const placement of fullScan.placements) {
      if (fullScan.closed) for (const i of placement.cells) starts[i]++;
      else starts[placement.cells[0]]++;
    }
    v.starts = starts;
  }
  if (panel === "count") {
    v.solution = samples[sampleIndex];
    if (sampleIndex > 0 && v.solution) {
      const total = p.n * p.n,
        all = range(total),
        off = afterExterior(p),
        first = samples[0],
        next = v.solution;
      const steps = p.route
        ? routeEdges(p.n, p.route)
            .filter((_, k) => first[k + edgeOffset(p)] !== next[k + edgeOffset(p)])
            .flat()
        : [];
      v.highlight = all.filter(
        (i) =>
          first[i] !== next[i] ||
          steps.includes(i) ||
          (p.field?.digits && first[total + i] !== next[total + i]) ||
          (p.chaos &&
            all.some((j) => (first[off + i] === first[off + j]) !== (next[off + i] === next[off + j]))),
      );
      for (const { id } of p.exterior?.cells ?? []) {
        const j = variable(p, id);
        if (first[j] !== next[j]) v.highlight.push(id);
      }
    }
  }
  if (panel === "unique") {
    v.solution = suggested;
    v.highlight = range(p.n * p.n).filter((i) => suggested[i] && !p.givens[i]);
  }
  if (panel === "frequency" && candidateData) {
    v.mask = candidateData.masks;
    v.frequency = candidateData.frequency;
  }
  if ((panel === "logic" || panel === "path") && logic) {
    const s = framePosition();
    v.visible = s.visible ? new Set(s.visible) : null;
    v.logical = true;
    v.hidden = new Set();
    v.selected = panel === "logic" && moveCell >= 0 ? [moveCell] : [];
    const preview = panel === "path" ? path?.steps[pathIndex] : moves[moveIndex];
    const move = tracking !== undefined || (guide && guide.stage < 2) ? undefined : preview;
    v.values = s.values;
    v.mask = !guide || guide.stage === 2 || applied ? s.masks : undefined;
    v.focus = guide?.stage === 1 ? preview?.focus : move?.focus;
    v.highlight = move?.place ? [move.place[0]] : move?.remove.map(([i]) => i);
    v.eliminate = move?.remove;
    v.chain = move?.chain;
    v.sides = move?.sides;
    const grouping=viewedGrouping(p.n,s,move,guide ? undefined : logicOptions.grouping);
    v.learned = groupLinks(s, grouping);
    if(grouping && !s.visible && tracking===undefined && v.mask)
      v.classGroups=readGroups(p.n,grouping).groups;
    v.addedLabels = addedLabels(p, s);
    if (tracking !== undefined) {
      v.identity = inspectLabel(p, s, tracking);
      v.selected = [];
    } else if (move?.label) {
      const identity = inspectLabel(p, s, move.label.source);
      if (identity) v.identity = { ...identity, claim: move.label };
      else if (move.partitions) v.identity = {
        name:move.label.name, copies:[move.label.source], possible:[],
        mask:s.masks[move.label.source], claim:move.label,
      };
    }
  }
  if (drag.length) v.selected = drag;
  if (drawingMachine() && get("visit-order")) {
    const path = v.selected;
    const end = path.slice(-4).map((i) => squareName(p.n, i)).join(" → ");
    get("visit-order").textContent = path.length
      ? `${path.length} visit${path.length === 1 ? "" : "s"} · ${path.length > 4 ? "… → " : ""}${end}`
      : toolHint(tool, template);
  }
  if (
    hoverEdge &&
    !play &&
    panel === "home" &&
    (tool === "dot" || tool === "xv" || (tool === "recipe" && isStamp(template?.recipe)))
  ) {
    v.preview = placed({ ...template, kind: tool, cells: [] }, hoverEdge);
    v.selected = [];
  }
  get("below").classList.toggle("can-place", selected.length > 0);
  if (
    panel === "home" &&
    !play &&
    isKind(tool) &&
    !v.preview &&
    !fog.includes(tool) &&
    v.selected.length >= Math.max(1, minCells(tool))
  ) {
    let cells = v.selected;
    if ((outsideTool() || rayTool()) && cells.length >= 2) {
      const path = rayTool() ? arrowRay(p.n, cells[0], cells.at(-1)!) : selectedRay(cells);
      if (path.length > 1) {
        cells = path;
        v.selected = cells;
      }
    }
    v.preview = placed({ ...template, kind: tool, cells: [] }, cells);
  }
  const { padding, scale } = extent();
  svg.setAttribute("viewBox", `${-padding} ${-padding} ${scale} ${scale}`);
  svg.style.width = zoom === 1 ? "" : `calc(min(100cqw - 1.6rem,100cqh - 1.6rem) * ${zoom})`;
  svg.innerHTML = board(p, v);
  if (outsideTool() && !diagonalTool() && !v.preview) {
    const n = p.n;
    svg.insertAdjacentHTML(
      "beforeend",
      range(n)
        .flatMap((i) =>
          [
            [-0.4, i + 0.5, "→", i * n, 1],
            [n + 0.4, i + 0.5, "←", i * n + n - 1, -1],
            [i + 0.5, -0.4, "↓", i, n],
            [i + 0.5, n + 0.4, "↑", i + n * (n - 1), -n],
          ].map(([x, y, glyph, first, step]) =>
            outsideIndex(+first, +first + +step) >= 0
              ? ""
              : `<text x="${x}" y="${y}" text-anchor="middle" dy=".33em" font-size=".36" fill="#6442eb">${glyph}</text>`,
          ),
        )
        .join(""),
    );
  }
  renderCounts();
}
function renderRight(reset = false) {
  renderStatus();
  const right = get("right");
  const top = reset ? 0 : right.scrollTop;
  right.classList.toggle(
    "short",
    ["placements", "logic", "path", "count", "frequency", "unique"].includes(panel),
  );
  const cancel = button("cancel", "Cancel", "", "btn full");
  switch (panel) {
    case "home":
      right.innerHTML =
        solverCard(
          live,
          waiting,
          result,
          ms,
          error,
          showCandidates,
          showSolution,
          colorCounts,
          candidateCap,
          pure(),
          !!p.fill,
          simpleLoop(p) ? "Loop edges" : "Forced cells",
          answerPicker(groups, countGroups, play ? "" : groupStatus, !play),
          canGroupDigits(),
          canTest(p),
        ) +
        (canGuide() && (play || p.hints?.length)
          ? button("guide", play ? "Hint" : "Try guided hints", "logic", "control full")
          : "") +
        (!play && hasLayoutHints(p.field) && !visibleCells(p, [], []) ? button("layout-rehearse","Rehearse layout hints","path","control full") : "") +
        (!play && canGuide() && p.hints?.length ? button("rehearse","Rehearse hints","path","control full") : "") +
        (wideFill(p) && showCandidates && !colorCounts
          ? '<div id="cell-counts" class="precise"></div>'
          : "") +
        (play ? "" : '<button class="link" data-do="count-selection" hidden>Count selected cells</button>') +
        (play
          ? ""
          : button(
              "tool:intentions",
              "Intentions" + (p.intentions?.length ? " (" + p.intentions.length + ")" : ""),
              "intentions",
              "control full",
            ) +
            `<div class="clue-tools">${button("tool:suggest", "Find clues", "search", "control")}${button("tool:review", "Review clues", "check", "control")}</div>` +
            (p.intentions?.length
              ? `<small id="live-intentions" role="status">${esc(intentionStatus)}</small>`
              : "") +
            (showSolution && intended ? "<small>This solution satisfies all intentions.</small>" : "")) +
        (p.exterior
          ? `<div class="stack field-card">${play ? "" : button("tool:escape", "Edit outside digits", "escape")}${!p.chaos && !p.route && !p.field ? button("compare", "Compare inside and outside", "analyze") : ""}</div>`
          : "") +
        (p.oneUp && !play ? button("tool:one-up", "Edit walls and find pairs", "one-up") : "") +
        (p.fill
          ? play
            ? button("region-notes", "Draw borders", "fill")
            : button("tool:fill", "Region candidates", "fill")
          : "") +
        (p.route
          ? `<div class="stack field-card">${play ? button("route-notes", "Draw route", "route") : simpleLoop(p) ? button("tool:simple-loop", "Blocks and edge candidates", "simple-loop") : button("tool:route", "Route candidates", "route")}${!p.chaos && (p.field || !pure()) ? button("compare", "Compare layers", "analyze") : ""}<small>Faint steps allow both options.</small></div>`
          : "") +
        (p.chaos
          ? `<div class="stack field-card">${play ? button("region-notes", "Draw regions", "chaos") : button("tool:chaos", "Region candidates", "chaos") + (p.chaos.marks?.length ? button("tool:counting", "Counting circles", "counting") : "")}${button("compare", "Compare digits and regions", "analyze")}<small>Logical moves cover digits.</small></div>`
          : "") +
        (p.field
          ? `<div class="stack field-card">${"pieces" in p.field ? `<div class="bank-strip">${bankSummary(p.field)}</div>` : ""}${play ? "" : button("tool:" + p.field.kind, "Edit " + fieldTitle(p.field), p.field.kind)}${!play && starBorders(p) ? button("tool:star-regions", "Region impact", "stars") : ""}${p.field.digits && !p.chaos && !p.route ? button("compare", "Check digits and layout", "analyze") : ""}<small>${p.field.digits ? "Logical steps cover digits only." : p.route ? "Different routes may share a layout." : "Each solution is one layout."}${showCandidates ? " Forced states are marked. Blank cells allow both." : ""}</small></div>`
          : "") +
        (tasks.pending ? cancel : "") +
        '<hr style="margin-bottom:1.2rem">' +
        (play
          ? (p.chaos
              ? (p.field ? button("layout-ink", layoutInk ? "Digits" : "Layout") : "") +
                button("restart", "Reset playtest")
              : "") +
            `<h2>Playtest</h2><p class="help">${esc(p.title)} · ${entries.filter(Boolean).length + layoutEntries.filter(Boolean).length} entries</p>`
          : layers(p, hidden, activeKey()));
      break;
    case "layer":
      right.innerHTML = layerDetails(p, layer);
      break;
    case "analyze":
      right.innerHTML = analysisPanel(
        p,
        play,
        activeScan(),
        template?.kind === tool ? template : undefined,
        candidateCap,
        countNote(groups, countGroups),
      );
      break;
    case "busy":
      right.innerHTML = heading("Working…") + cancel;
      break;
    case "placements":
      right.innerHTML = impactResults(scan!, p.n, scanIndex, scanPage, scanAnchor);
      break;
    case "logic":
      if (tracking !== undefined) {
        right.innerHTML = trackerPanel(p, logic!, tracking);
        break;
      }
      if (guide) {
        right.innerHTML = hintPanel(p, logic!, moves[moveIndex], guide, applied);
        break;
      }
      right.innerHTML = logicalPanel(
        p,
        moves,
        moveIndex,
        applied,
        logic!,
        logicOptions,
        allMoves,
        moveMode,
        moveCell,
        canGuide() ? hintTools(p, moves[moveIndex], logic!) : "",
      );
      break;
    case "path": {
      right.innerHTML = pathPanel(
        p,
        framePosition(),
        path!,
        pathIndex,
        quickAnalysis,
        skipping ? moves[moveIndex] : undefined,
        logicOptions,
      );
      break;
    }
    case "frequency": {
      const i = selected[0] ?? 0;
      right.innerHTML =
        heading("Frequencies", "analyze") +
        `<p class="help">${details}</p><h3>${at(i)}</h3>` +
        candidateSizes(variable(p, i))
          .map(
            (d) =>
              `<div class="stat">${pure() ? (p.field ? fieldName(p.field, d) : d === 1 ? "Visit" : "Skip") : valueText(p, d)}<span>${cellCount(variable(p, i), d)}</span></div>`,
          )
          .join("");
      break;
    }
    case "count":
      right.innerHTML =
        heading("Solutions", quickAnalysis ? "back" : "analyze") +
        (!sampleLabels.length ? answerPicker(groups, countGroups, "", !play, true) : "") +
        details +
        samples
          .map((_, i) =>
            button(
              "sample:" + i,
              sampleLabels[i] ?? `Solution ${i + 1}`,
              "",
              "choice" + (sampleIndex === i ? " active" : ""),
            ),
          )
          .join("");
      break;
    default:
      right.innerHTML = heading("Analysis", "analyze") + details;
  }
  renderCounts();
  right.scrollTop = top;
}
function render() {
  renderHeader();
  renderLeft();
  toolbar();
  renderBoard();
  renderRight();
}
function clearAnalysis() {
  tasks.cancel();
  intended = undefined;
  showSolution = showCandidates = fogPreview = false;
  candidateData = undefined;
  preview = undefined;
  logic = undefined;
  delete logicOptions.grouping;
  moveMode="";
  guide = undefined;
  tracking = undefined;
  path = undefined;
  applied = moveIndex = 0;
  logicHistory.length = 0;
  respectFog = true;
  panel = "home";
}
function checkPrivateGoals() {
  if (!p.intentions?.length) return;
  function status(text: string) {
    intentionStatus = text;
    const el = get("live-intentions");
    if (el) el.textContent = text;
  }
  if (!result?.count) {
    status("No public solution");
    return;
  }
  status("Checking intentions…");
  checker.run<IntentionCheck>(
    p,
    { op: "intentions" },
    (r) => {
      const k = r.tests.filter((t) => t.verdict === "forced").length;
      status(
        r.possible.length
          ? `${k} of ${r.tests.length} forced · All compatible`
          : r.tests.some((t) => t.verdict === "impossible")
            ? "An intention is impossible"
            : "Intentions conflict",
      );
    },
    status,
  );
}
// Keep the full-puzzle proof for fog export, intentions and playtest.
// A different layer count can never promote a sample to a unique solution.
function checkGroups() {
  groupChecker.cancel();
  function status(text: string) {
    groupStatus = text;
    const el = get("group-status");
    if (el && !play) el.textContent = groupStatusLabel(groups, countGroups, text);
  }
  if (!countGroups || !result) return status(waiting && countGroups ? "Checking…" : "");
  const known = knownMultiplicity(groups, countGroups, result);
  if (known) return status(known);
  status("Checking…");
  groupChecker.run<Search>(
    p,
    { op: "count", cap: 1, groups: countedPositions() },
    (r) => status(r.capped ? "Multiple" : r.count ? "Unique" : "No solution"),
    () => status("Unknown"),
  );
}
function checked(data: Search, time: number) {
  result = data;
  ms = time;
  waiting = false;
  checkGroups();
  checkPrivateGoals();
  if (modal.open && get("export-wait")) renderPadExport();
  if (panel === "home") {
    // A concurrent live check must not replace the cap field mid-edit.
    const stats = get("stats");
    if (!stats) renderRight();
    else {
      stats.outerHTML = solverStats(live, waiting, result, ms, error, groups.length > 1);
      renderStatus();
    }
  }
}
function check(delay = 0) {
  intentionStatus = "";
  clearTimeout(timer);
  checker.cancel();
  waiting = true;
  error = "";
  result = undefined;
  checkGroups();
  renderRight();
  timer = window.setTimeout(() => {
    const puzzle = p;
    checker.run<Search>(
      puzzle,
      { op: "check" },
      (data, time) => {
        checked(data, time);
        if (!tasks.finishCandidates(puzzle, data, time)) renderBoard();
      },
      (message) => {
        waiting = false;
        error = message;
        checkGroups();
        if (modal.open && get("export-wait")) renderPadExport();
        if (panel === "home") renderRight();
      },
    );
  }, delay);
}
function changed(reset = false) {
  const refresh = !reset && stickyCandidates;
  if (reset) stickyCandidates = false;
  pressedEdge = hoverEdge = undefined;
  p = workspace.puzzle;
  if (reset) savedGroups = workspace.answerScopes;
  groups = answerOptions(p, savedGroups);
  if (reset) preferredGroups = workspace.countGroups;
  countGroups = selection(groups, preferredGroups);
  groupChecker.cancel();
  groupStatus = "";
  intentionStatus = "";
  if (isStamp(template?.recipe)) {
    const current = p.elements.find((e) => isStamp(e.recipe) && e.label === template?.label);
    template = current;
    if (!current) tool = "given";
  }
  clearAnalysis();
  clearTimeout(timer);
  checker.cancel();
  waiting = false;
  result = undefined;
  error = "";
  entries = p.givens.map(() => 0);
  layoutEntries = entries.slice();
  routeNotes = { links: [], blocked: [] };
  boundaries = { joins: [], borders: [] };
  if (reset) brush = 1;
  layoutInk = false;
  notes = initialNotes(p);
  past = [];
  future = [];
  if (reset) {
    selected = [Math.floor((p.n * p.n) / 2)];
    play = false;
    zoom = 1;
    tool = "given";
    ink = "digit";
    givenInk = false;
    region = 0;
    hidden.clear();
    template = undefined;
  }
  if (live) check(75);
  if (refresh) candidates();
  render();
}
function commit(change: (q: Puzzle) => void) {
  const next = structuredClone(p);
  change(next);
  workspace.commit(next);
  changed();
  if (workspace.status !== "Saved")
    notify("Local save failed. Export an editable file before leaving this tab.");
}
function create(q: Puzzle) {
  workspace.create(q);
  modal.close();
  drawer();
  changed(true);
}
function command<T>(
  job: Job,
  success: (data: T, time: number) => void,
  inline = false,
  override?: Puzzle,
  progress?: (data: T) => void,
) {
  if (!inline) {
    panel = "busy";
    drawer("right");
  }
  const target =
    override ??
    (play && ["path", "moves", "candidates", "count", "estimate", "alternatives"].includes(job.op)
      ? playBoard()
      : p);
  tasks.run<T>(
    target,
    job,
    (data, time) => {
      success(data, time);
      // The board refresh also updates cell counts. Leave the active cap
      // field intact if the worker finishes while the setter is typing.
      if (inline && job.op === "candidates" && panel === "home")
        get("right").querySelector('[data-do="cancel"]')?.remove();
      else renderRight(true);
      renderBoard();
    },
    (message) => {
      clearAnalysis();
      notify(message);
      renderRight();
      renderBoard();
    },
    progress,
  );
  renderRight(true);
}
function back() {
  clearAnalysis();
  drawer();
  if (stickyCandidates) candidates();
  toolbar();
  renderRight(true);
  renderBoard();
}
function changeTool(k: Tool, settings?: ElementSpec) {
  if (!showCandidates || panel !== "home") {
    clearAnalysis();
    if (stickyCandidates) candidates();
  }
  hoverEdge = pressedEdge = undefined;
  fogPreview = false;
  get("message").hidden = true;
  template = settings;
  if (k === "given") {
    ink = "digit";
    givenInk = false;
  }
  tool = k;
  modal.close();
  drawer();
  selected = [];
  if (isKind(k)) hidden.delete(activeKey());
  else if (k === "given") hidden.delete("given");
  render();
  svg.focus({ preventScroll: true });
}
function openVisual() {
  if (play || modal.open) return;
  drawer();
  dialog('<div id="visual-preview"></div>');
  visualPreview(get("visual-preview"), p.n, (e) => {
    if (e.kind === "segmentSum") {
      if (selected.length >= minCells("segmentSum")) editElement({ ...e, cells: [...selected] });
      else changeTool(e.kind, e);
    } else editElement(e);
  });
}
let closeEditor: (() => void) | undefined;
function openLibrary(from = -1, focus?: string) {
  if (play || pure() || p.fill) {
    notify("Switch to a digit puzzle in Set to use the rule library.");
    return;
  }
  dialog('<div id="rule-library" class="lab"></div>');
  try {
    libraryEditor(
      get("rule-library"),
      p,
      selected,
      (e, fixed) => {
        if (fixed) {
          addElement(e);
          if (!isStamp(e.recipe)) return;
        }
        changeTool(e.kind, { ...e, cells: [] });
      },
      from,
      focus,
    );
  } catch (err) {
    warn(String(err));
  }
}
function editDrafts(start?: string, preferred?: string) {
  if (play) return notify("Switch to Set to change draft markers.");
  if (pure() || p.fill) return notify("Choose a grid with digits to draft markers.");
  closeEditor?.();
  closeEditor = undefined;
  const q = { ...p, elements: p.elements.slice() };
  if (start === "dot") q.elements.push({ kind: "negativeDifference", cells: [] }, { kind: "negativeRatio", cells: [] });
  if (start === "xv") q.elements.push({ kind: "negativeXV", cells: [] });
  const families = draftFamilies(q);
  if (!families.size) {
    dialog(heading("Draft markers", "dismiss") + `<div class="stack">
      <p>Start with a ? on every unmarked edge. A ? allows any digit pair. Replace it with a marker or confirm the blank to enforce the negative rule.</p>
      ${button("start-draft:dot", "All Kropki dots given", "white")}
      ${button("start-draft:xv", "All X and V clues given", "x")}
      <p class="help">The rule is added when you save. For a single color, numbered dots or custom markers, choose the negative rule first.</p>
      ${button("tool:global", "Global rules")}</div>`);
    return;
  }
  const active = template && markerFamily(template);
  const family = start ?? (preferred && families.has(preferred) ? preferred : p.undecided?.[0]?.family) ??
    (active && families.has(active) ? active : [...families.keys()][0]);
  dialog('<div class="lab" id="draft-editor"></div>');
  closeEditor = draftEditor(get("draft-editor"), q, family, selected, workspace.markerBudgets, (next, budgets) => {
    if (next !== q || start) {
      selected = [];
      hidden.delete("undecided");
      for (const e of next.elements) if (markerFamily(e)) hidden.delete(toolKey(e.kind, e));
      commit((doc) => {
        doc.elements = next.elements;
        doc.undecided = next.undecided;
      });
    }
    if (budgets && !workspace.saveBudgets(budgets)) notify("Could not save marker budgets on this device.");
    modal.close();
    drawer();
  });
  if (start) get("dm-fill").click();
}
function compareMarkers(cells = selected) {
  const xvOnly = p.elements.some((e) => e.kind === "negativeXV") &&
    !p.elements.some((e) => e.kind === "negativeRatio" || e.kind === "negativeDifference");
  const kind = tool === "recipe" && template && isStamp(template.recipe) ? stampKey(template) :
    tool === "less" || tool === "difference" || tool === "ratio" ? tool :
    tool === "xv" || (tool !== "dot" && xvOnly) ? "xv" : "dot";
  const choice = tool === kind && (kind === "dot" || kind === "xv")
    ? template?.value ?? (kind === "dot" ? 1 : 10) : undefined;
  closeEditor?.();
  dialog('<div class="lab" id="edge-editor"></div>');
  closeEditor = edgeEditor(get("edge-editor"), p, kind, cells, choice, candidateCap, (next) => {
    selected = [];
    for (const e of next.elements)
      if (!p.elements.includes(e)) hidden.delete(toolKey(e.kind, e));
    commit((q) => { q.elements = next.elements; q.undecided = next.undecided; });
    modal.close();
    drawer();
  });
}
function findClues(index?: number, review = false) {
  closeEditor?.();
  dialog('<div class="lab" id="suggestions"></div>');
  closeEditor = (review ? reviewEditor : suggestionEditor)(
    get("suggestions"),
    p,
    selected,
    (next) => {
      selected = [];
      commit((q) => Object.assign(q, next));
      modal.close();
      drawer();
    },
    index,
  );
}
function editIntentions(privateIndex = -1, initialGoal?: Intention) {
  dialog('<div class="lab" id="intentions"></div>');
  closeEditor = intentionEditor(
    get("intentions"),
    p,
    selected,
    (list, elements, find) => {
      commit((q) => {
        q.elements = elements;
        if (list.length) q.intentions = list;
        else delete q.intentions;
      });
      if (find !== undefined) return findClues(find);
      modal.close();
      drawer();
    },
    { privateIndex, initialGoal },
  );
}
function openQuickRule(kind: "connect" | "signed", index = -1) {
  const id = kind === "signed" ? "sum-editor" : "connection-editor";
  const editor = kind === "signed" ? sumEditor : connectionEditor;
  dialog(`<div id="${id}" class="lab"></div>`);
  const save = (next: ElementSpec) => addElement(next, index);
  closeEditor = editor(get(id), p, index, selected, save, (next) => {
    dialog('<div id="linked-editor" class="lab"></div>');
    closeEditor = linkedEditor(get("linked-editor"), p, next, index, selected, save);
  });
}
function openGrowth(e: ElementSpec, index = -1, cap?: number, protect?: boolean) {
  if (play || !hasDigits(p) || p.fill) return;
  dialog('<div id="grow-editor" class="lab"></div>');
  closeEditor = growEditor(get("grow-editor"), p, e, index, (next, again) => {
    if (!again) return addElement(next, index);
    const limit = input("gr-cap").valueAsNumber;
    const goals = input("gr-goals").checked;
    hidden.delete(e.kind);
    selected = [];
    commit(q => q.elements.push(next));
    openGrowth({ kind: e.kind, cells: [], color: next.color }, -1, limit, goals);
  }, cap, protect);
}
function editElement(e: ElementSpec, index = -1) {
  edit = e;
  if (fog.includes(e.kind)) return openFog(index);
  if (e.kind === "counting" && !p.fill) return openGrowth(e, index);
  if (e.kind === "unique" && index >= 0 && !p.fill) return openGrowth(e, index);
  if (e.kind === "linked") {
    if (index >= 0 && plainConnection(p, e)) return openQuickRule("connect", index);
    if (index >= 0 && plainSum(p, e)) return openQuickRule("signed", index);
    dialog('<div id="linked-editor" class="lab"></div>');
    closeEditor = linkedEditor(get("linked-editor"), p, e, index, selected, (next) =>
      addElement(next, index),
    );
    return;
  }
  if (e.kind === "shading") {
    dialog('<div id="shade-editor" class="lab"></div>');
    closeEditor = shadeEditor(get("shade-editor"), p, index, (shading, linked) => {
      if (linked) addElement({ kind: "shading", cells: [], shading }, index);
      else {
        commit((q) => (q.shadeSketch = shading));
        modal.close();
        drawer();
      }
    });
    return;
  }
  if (e.kind === "group") {
    dialog('<div id="choice-editor" class="lab"></div>');
    closeEditor = choiceEditor(get("choice-editor"), p, e, index, selected, (elements, repeat) => {
      hidden.delete("group");
      selected = [];
      commit((q) => (q.elements = elements));
      if (repeat) return changeTool("group", repeat);
      modal.close();
      drawer();
    });
    return;
  }
  if (e.kind === "recipe") {
    dialog('<div id="recipe-editor"></div>');
    recipeEditor(get("recipe-editor"), p, e, index, (next) => {
      if (isGlobal(next.recipe) || isStamp(next.recipe) || next.cells.length) {
        const active = tool === "recipe" && template?.label === e.label;
        addElement(next, index);
        if (isStamp(next.recipe) && (index < 0 || active)) changeTool("recipe", next);
        else if (active && isGlobal(next.recipe)) changeTool("given");
      } else changeTool("recipe", next);
    });
    return;
  }
  if (
    e.cells.length &&
    (e.kind === "segmentSum" || (index < 0 && e.kind === "machine" && e.machine?.boundary))
  ) {
    dialog('<div id="segment-editor"></div>');
    segmentEditor(get("segment-editor"), p, e, index, (next) => {
      if (tool === e.kind && index < 0) template = { ...next, cells: [] };
      addElement(next, index);
    });
    return;
  }
  if (e.kind === "machine") {
    dialog('<div id="machine-editor"></div>');
    closeEditor = machineEditor(get("machine-editor"), p, e, index, selected, (next) => {
      if (!next.cells.length) changeTool("machine", next);
      else {
        addElement(next, index);
        if (tool === "machine") template = { ...next, cells: [] };
        render();
      }
    });
    return;
  }
  dialog(editor(e, p.n, index));
  if (e.kind === "tomtom") arithmeticControls(get("properties"));
  if (hasValueChoices(e.kind) && e.cells.length) {
    closeEditor = outsideValueEditor(get("ov-panel"), p, e, index, candidateCap);
    // Leave suggestions visible above the soft keyboard until the setter wants to type.
    if (matchMedia("(pointer: coarse)").matches) return;
  }
  const first = modal.querySelector<HTMLInputElement | HTMLSelectElement>(
    "#properties input:not([type=color]), #properties select",
  );
  first?.focus();
  if (first instanceof HTMLInputElement) first.select();
}
function addElement(e: ElementSpec, index = -1) {
  hidden.delete(toolKey(e.kind, e));
  selected = [];
  commit((q) => {
    if (index >= 0) q.elements[index] = e;
    else q.elements.push(e);
  });
  modal.close();
  drawer();
}
function openFog(index = -1) {
  dialog('<div id="fog-editor" class="lab"></div>');
  fogEditor(get("fog-editor"), p, index, (q) => {
    hidden.delete("reveal");
    hidden.delete("light");
    selected = [];
    commit((next) => {
      next.perimeterFog = q.perimeterFog;
      next.trimFog = q.trimFog;
      next.elements = q.elements;
    });
    modal.close();
    drawer();
  });
}
function openExterior(id = -1) {
  if (play || pure() || p.fill) {
    notify("Use Escape the Grid in Set on a digit puzzle.");
    return;
  }
  dialog('<div class="lab" id="exterior-editor"></div>');
  closeEditor = exteriorEditor(get("exterior-editor"), p, id, candidateCap, (x) => {
    selected = [];
    tool = "given";
    commit((q) => {
      q.exterior = x;
    });
    modal.close();
    drawer();
  });
}
function openCustomGrid(preset?: Preset, size?: number, height?: number, imported?: CustomGrid) {
  closeEditor?.();
  dialog('<div id="custom-grid" class="lab"></div>');
  closeEditor = customGridEditor(get("custom-grid"), preset, size, height, imported);
}
function selectTool(k: string) {
  if (k === "types" || k === "template" || k === "creek" || k === "cross-creek" || k === "hybrid-creek") {
    closeEditor?.();
    dialog('<div id="type-studio" class="lab"></div>');
    closeEditor = typeStudio(get("type-studio"), p, k, candidateCap, (next, fresh) => {
      if (fresh) return create(next);
      commit((q) => (q.field = next.field));
      modal.close();
      drawer();
    }, (grid) => openCustomGrid(undefined, undefined, undefined, grid));
    return;
  }
  if (k === "grids" || k === "doppelganger" || k === "deconstruction" || k === "samurai" || k === "hex" || k === "overlap" || usesFrame(k))
    return openCustomGrid(k === "grids" ? undefined : k);
  if (k === "escape") return openExterior();
  if (k === "library") return openLibrary();
  if (k === "suggest") return findClues();
  if (k === "review") return findClues(undefined, true);
  if (k === "star-regions" && starBorders(p)) {
    dialog('<div id="star-editor" class="lab"></div>');
    closeEditor = starEditor(get("star-editor"), p, candidateCap, (next) => {
      if (p !== next) commit((q) => {
        q.regions = next.regions;
        q.elements = next.elements;
        if (next.intentions?.length) q.intentions = next.intentions;
        else delete q.intentions;
      });
      modal.close();
      drawer();
    });
    return;
  }
  if (k === "simple-loop") {
    dialog('<div id="loop-editor" class="lab"></div>');
    closeEditor = loopEditor(get("loop-editor"), p, candidateCap, (next, fresh) => {
      if (fresh) return create(next);
      if (p !== next) commit((q) => (q.route = next.route));
      modal.close();
      drawer();
    });
    return;
  }
  if (k === "one-up") {
    dialog('<div id="one-up-editor" class="lab"></div>');
    closeEditor = oneUpEditor(get("one-up-editor"), p, candidateCap, (next, fresh) => {
      if (fresh) return create(next);
      if (p !== next) commit((q) => (q.oneUp = next.oneUp));
      modal.close();
      drawer();
    });
    return;
  }
  if (k === "fill") {
    dialog('<div id="fill-editor" class="lab"></div>');
    closeEditor = fillEditor(get("fill-editor"), p, selected, (next, fresh) => {
      if (fresh) return create(next);
      selected = [];
      tool = "given";
      commit((q) => {
        q.fill = next.fill;
        q.givens = next.givens;
      });
      modal.close();
      drawer();
    });
    return;
  }
  if (p.fill && !["intentions", "grid", "given", "cosmetics", "select", "erase", ...cosmetics].includes(k))
    return;
  if (k === "connect" || k === "signed") return openQuickRule(k);
  if (k === "same" || k === "broken") {
    if (k === "broken" && pure()) return notify("Broken arrows need a digit layer.");
    dialog('<div id="linked-editor" class="lab"></div>');
    closeEditor = linkedEditor(
      get("linked-editor"),
      p,
      { kind: "linked", cells: [] },
      -1,
      selected.length > 1 ? selected : [],
      (next) => addElement(next),
      k,
    );
    return;
  }
  if (k === "linked") return editElement({ kind: k, cells: [] });
  if (k === "route") {
    dialog('<div class="lab" id="route-editor"></div>');
    closeEditor = routeEditor(get("route-editor"), p, (next, fresh) => {
      if (fresh) return create(next);
      if (!next.route && p.intentions?.some((t) => t.layer === "steps" || t.layer === "route")) {
        warn("Remove the route intentions before removing this layer.");
        return;
      }
      selected = [];
      tool = "given";
      commit((q) => (q.route = next.route));
      modal.close();
      drawer();
    });
    return;
  }
  if (k === "chaos" || (p.chaos && k === "region")) {
    dialog('<div id="region-editor" class="lab"></div>');
    closeEditor = regionEditor(get("region-editor"), p, selected, (next, fresh) => {
      if (fresh) create(next);
      else {
        if (!next.chaos && p.intentions?.some((t) => t.layer === "region")) {
          warn("Remove the region intentions before switching to fixed regions.");
          return;
        }
        selected = [];
        tool = "given";
        commit((q) => (q.chaos = next.chaos));
        modal.close();
        drawer();
      }
    });
    return;
  }
  if (k === "intentions") return editIntentions();
  if (k === "nonogram" || Object.hasOwn(fieldTitles, k)) {
    dialog('<div id="field-editor" class="lab"></div>');
    closeEditor = fieldEditor(get("field-editor"), p, k as Genre | "nonogram", (next, fresh) => {
      if (fresh) create(next);
      else {
        if (!next.field && p.route?.cover === "dark") {
          warn("Change the route coverage before removing this layout.");
          return;
        }
        if (!next.field && p.intentions?.some((t) => t.layer === "layout")) {
          warn("Remove layout intentions before removing this layout.");
          return;
        }
        selected = [];
        tool = "given";
        brush = 1;
        commit((q) => {
          q.field = next.field;
          if (next.field?.kind === "lits") q.intentions = next.intentions;
        });
        modal.close();
        drawer();
      }
    });
    return;
  }
  if (pure() && !["grid", "region", "given", "cosmetics", "select", "erase", ...cosmetics].includes(k))
    return;
  if (k === "counting") return openGrowth({ kind: k, cells: selected.length > 1 ? selected.slice() : [] });
  if (k === "grow")
    return openGrowth({ kind: "unique", cells: selected.length > 1 ? selected.slice() : [] });
  if (k === "shading") return editElement({ kind: k, cells: [] });
  if (k === "ambiguous") return editElement(ambiguousLine(selected.length > 1 ? selected : []));
  if (k === "group") return editElement({ kind: k, cells: [] });
  if (k === "ten") return changeTool("recipe", preset("ten", p.n));
  if (k === "recipe") {
    const query = (input("catalog-search")?.value || input("find")?.value || "").toLowerCase().trim();
    const key = (Object.keys(examples) as Example[]).find(
      (k) => query && query !== "pair" && query !== "pairs" && examples[k].toLowerCase().includes(query),
    );
    editElement(preset(key ?? "dots", p.n));
    return;
  }
  if (isMarker(k)) {
    const { kind, value } = markers[k];
    changeTool(kind, { ...(template?.kind === kind ? template : {}), kind, value, cells: [] });
    return;
  }
  if (k === "fog") return openFog();
  if (k === "more" || k === "global" || k === "cosmetics") {
    dialog(library(k, p));
    if (k === "more" && !isPhone()) input("catalog-search").focus();
    return;
  }
  if (k === "grid") {
    dialog(settings(p));
    input("layout").onchange = () => {
      const name = value("layout");
      const frame = usesFrame(name);
      get("square-size").hidden = frame;
      get("frame-size").hidden = !frame;
      get("given-string").hidden = frame;
      if (frame) {
        const single = name === "yajilin" || name === "masyu" || name === "slitherlink";
        input("frame-width").value = single ? "10" : name === "loops" ? "3" : name === "runs" ? "4" : "6";
        input("frame-height").value = single ? "10" : name === "loops" ? "3" : "4";
      }
    };
    return;
  }
  if (isKind(k) && globals.includes(k)) {
    const i = p.elements.findIndex((e) => e.kind === k);
    if (i < 0 && k === "distance") editElement({ kind: k, cells: [] });
    else {
      hidden.delete(k);
      commit((q) => {
        if (i >= 0) q.elements = q.elements.filter((e) => e.kind !== k);
        else q.elements.push({ kind: k, cells: [] });
      });
      if (modal.open && get("globals")) {
        dialog(library("global", p));
        return;
      }
      const toggle = modal.querySelector<HTMLButtonElement>(`[data-do="tool:${k}"]`);
      if (modal.open && toggle) {
        toggle.classList.toggle("enabled", i < 0);
        toggle.setAttribute("aria-checked", String(i < 0));
        toggle.querySelector(".tick")!.innerHTML = i < 0 ? icon("check") : "";
      }
    }
    return;
  }
  if (isKind(k) && (isLineDefinition(k) || k === "text")) {
    editElement({ kind: k, cells: [] });
    return;
  }
  if (k === "entropy" && p.n !== 9) {
    warn("Entropic lines use a 9×9 grid.");
    return;
  }
  changeTool(k as Tool);
}
function cloneLabel() {
  const used = new Set(p.elements.filter((e) => e.kind === "clone").map((e) => e.label));
  let i = 1;
  while (used.has(String(i))) i++;
  return String(i);
}
function numbersFor(k: Kind, raw = value("numbers")) {
  const numbers = raw.split(",").map(Number);
  if (negatives.includes(k)) return numbers;
  const max = k === "quad" || k === "values" ? p.n : (p.n * (p.n + 1)) / 2;
  const limit = k === "quad" ? 4 : 16;
  if (numbers.length > limit || !numbers.every((d) => Number.isInteger(d) && d >= 1 && d <= max))
    throw Error(`Enter up to ${limit} comma-separated numbers from 1 to ${max}.`);
  return numbers;
}
function finish(cells = selected) {
  if (!isKind(tool) || play || panel !== "home") return;
  if (tool === "quad" && cells.length) {
    cells = block(p.n, cells[0]);
    if (!cells.length) {
      notify("Choose the top left cell of a 2×2 block.");
      return;
    }
  }
  if (cells.length < minCells(tool)) {
    notify(`Choose at least ${minCells(tool)} cells.`);
    return;
  }
  if (tool === "group" && template?.group?.shared) {
    const group = onPath(template, cells);
    try {
      validate(editedElements(p, [...p.elements, group]));
    } catch (err) {
      notify((err as Error).message);
      return;
    }
    addElement(group);
    return;
  }
  if (tool === "recipe" && (!cells.length || (outsideTool() && cells.length < 2))) return;
  if (rayTool() && cells.length >= 2) cells = arrowRay(p.n, cells[0], cells.at(-1)!);
  if (outsideTool()) {
    cells = selectedRay(cells);
    if (cells.length < 2) {
      notify("Start on an outer edge and draw into the grid.");
      selected = [];
      renderBoard();
      return;
    }
  }
  if (edges.includes(tool) || isStamp(template?.recipe)) {
    const [a, b] = cells;
    if (
      cells.length !== 2 ||
      Math.abs((a % p.n) - (b % p.n)) + Math.abs(Math.floor(a / p.n) - Math.floor(b / p.n)) !== 1
    ) {
      selected = [];
      renderBoard();
      notify("Choose two orthogonally adjacent cells.");
      return;
    }
  }
  const e = { ...template, kind: tool, cells: [...cells] };
  if (!e.library && (tool === "less" || tool === "difference" || tool === "ratio")) {
    const index = markerIndex(p.elements, tool, cells);
    if (index >= 0) {
      const old = p.elements[index];
      if (tool === "less") return addElement({ ...old, cells: e.cells }, index);
      return editElement(old, index);
    }
  }
  const sum = sumPath();
  if (sum) {
    if (cells.length >= 4 && cells[0] === cells.at(-1)) {
      e.cells.pop();
      e.recipe = { ...sum, shape: "loop" };
    } else if (sum.shape === "loop" && cells.length < 3) {
      notify("Choose at least three cells for a loop.");
      return;
    }
    if (e.cells.length > 64) {
      notify("Use up to 64 cells on a sum line.");
      return;
    }
  }
  if (e.kind === "recipe" && e.recipe) {
    if (isStamp(e.recipe)) {
      stamp(e, cells);
      return;
    }
    const r = e.recipe;
    if (
      needsDots(r) ||
      outsideRecipe(r) ||
      (needsValue(r) && (r.type === "index" || (r.type === "groups" && r.shape === "cage")))
    ) {
      dialog('<div id="recipe-placement"></div>');
      placeRecipe(get("recipe-placement"), p, e, (next) => {
        addElement(next);
        template = { ...next, cells: [] };
      });
    } else addElement(e);
    return;
  }
  if ((e.kind === "lunchbox" || e.kind === "rellik" || e.kind === "unique") && cells.length > p.n) {
    notify(`Use at most ${p.n} cells. This rule requires distinct digits.`);
    return;
  }
  if (e.library && ["killer", "tomtom", "rellik", "sum", "lunchbox", "values", "multi", "difference", "ratio", "quad"].includes(e.kind))
    return addElement(e);
  if (e.kind === "whispers" || e.kind === "lockout") e.value ??= defaultGap(e.kind, p.n);
  if (e.kind === "clone") e.label = cloneLabel();
  if (tool === "dot" || tool === "xv") {
    selected = [];
    hidden.delete(activeKey());
    commit((q) => toggleMarker(q, e));
    return;
  }
  if (
    ["killer", "tomtom", "rellik", "sum", "lunchbox", "ratio", "difference", "multi", "values", "quad", "segmentSum"].includes(tool) ||
    (tool === "machine" && e.machine?.boundary) ||
    outside.includes(tool)
  )
    editElement(e);
  else addElement(e);
}

let lastSize = 0;
function enterSize() {
  if (!p.fill || !selected.length) return notify("Choose a cell first.");
  const common = new Set([...sizeKeys(p, [lastSize]), ...p.givens]);
  const possible = candidateData?.fillSizes?.[selected[0]];
  const choices = (
    possible?.length && possible.length <= 24 ? possible.slice() : [...common].filter((d) => d >= 10)
  ).sort((a, b) => a - b);
  dialog(
    heading("Region size · " + at(selected[0]), "dismiss") +
      sizeBox("size-entry", "Enter") +
      (choices.length
        ? `<p class="help">${possible?.length && possible.length <= 24 ? "Possible sizes" : "Common sizes"}</p><div class="size-shortcuts">${choices.map((d) => `<button class="btn" data-size="${d}">${d}</button>`).join("")}</div>`
        : ""),
  );
  function place(d: number) {
    modal.close();
    enter(d);
  }
  const field = bindSize(get("size-entry") as HTMLFormElement, p.fill.max, place);
  for (const b of modal.querySelectorAll<HTMLButtonElement>("[data-size]"))
    b.onclick = () => place(Number(b.dataset.size));
  field.focus();
}
function enter(d: number, mode: Ink = ink) {
  if (p.fill && d > 9 && d <= p.fill.max) lastSize = d;
  if (fogPreview) return;
  if (selected.some((i) => i >= p.n * p.n) && !play) {
    if (mode === "digit" && selected.length === 1 && panel === "home") {
      const i = selected[0];
      commit((q) => {
        const cell = q.exterior?.cells.find((c) => c.id === i);
        if (cell) cell.value = cell.value === d ? 0 : d;
      });
    }
    return;
  }
  if (painting()) {
    if (selected.length && (d === 0 || d <= 2 || (!play && p.field?.kind === "snake" && d === 3)))
      paintCells(selected, d);
    return;
  }
  if (pure()) return;
  get("message").hidden = true;
  if (!selected.length) {
    notify("Choose a cell first.");
    return;
  }
  if (play) {
    const next = structuredClone({ entries, notes });
    if (!enterValue(p, selected, mode, d, preferences, next)) return;
    past.push({ entries, notes, layoutEntries, boundaries, routeNotes });
    future = [];
    ({ entries, notes } = next);
    if (mode !== "digit" && showCandidates) stickyCandidates = false;
    clearAnalysis();
    if (stickyCandidates) candidates();
    render();
    return;
  }
  if (["logic", "path", "placements", "unique"].includes(panel)) {
    notify("Close analysis to edit givens.");
    return;
  }
  if (tool !== "given" && tool !== "select") {
    if (!d) {
      selected = [];
      renderBoard();
    } else notify("Choose Digits to enter a given.");
    return;
  }
  const q = structuredClone(p);
  if (!enterValue(q, selected, mode, d, preferences, undefined, givenInk)) return;
  if (givenInk) hidden.delete("givenMarks");
  if (mode !== "digit" && showCandidates) {
    stickyCandidates = false;
    notify("Pencilmarks shown. Turn true candidates back on to compare.");
  }
  hidden.delete("given");
  workspace.commit(q);
  changed();
  if (workspace.status !== "Saved")
    notify("Local save failed. Export an editable file before leaving this tab.");
}
function history(redo: boolean) {
  if (play) {
    const previous = (redo ? future : past).pop();
    if (!previous) return;
    (redo ? past : future).push({ entries, notes, layoutEntries, boundaries, routeNotes });
    ({ entries, notes, layoutEntries, boundaries, routeNotes } = previous);
    clearAnalysis();
    if (stickyCandidates) candidates();
    render();
    return;
  }
  if (workspace.history(redo)) changed();
}
function stamp(spec: ElementSpec, cells: number[]) {
  const index = p.elements.findIndex((e) => isStamp(e.recipe) && e.label === spec.label);
  if (index < 0) throw Error("Choose an existing mark rule.");
  hidden.delete("recipe");
  selected = [];
  commit((q) => toggleEdge(q.elements[index].marks!, cells as Edge));
}
function layoutComplete(q: Puzzle) {
  const f = q.field;
  if (!f || !(f.kind === "template" ? countMarks(q.n, f) : f.clues).includes(0)) return true;
  // Drawing all positive positions is sufficient in a fixed-count puzzle.
  if (f.kind === "ships" || f.kind === "park")
    return f.clues.filter((v) => v && v !== 2).length === f.pieces.reduce((s, x) => s + pieceSize(x), 0);
  if (f.kind === "stars") return f.clues.filter((v) => v === 1).length === q.n * f.count;
  if (f.kind === "snake")
    return (
      f.clues.filter((v) => v === 1 || v === 3).length === q.n * q.n - f.sizes.reduce((a, b) => a + b, 0)
    );
  return false;
}
function paintCells(cells: number[], value: number) {
  const f = p.field!;
  const fixed = play && f.kind === "template" ? countMarks(p.n, f) : f.clues;
  const editable = play ? cells.filter((i) => !fixed[i]) : cells;
  if (!editable.length) return;
  const prior = play ? layoutEntries : f.clues;
  const next = prior.slice(),
    ink = prior[editable[0]] === value ? 0 : value;
  for (const i of editable) next[i] = ink;
  if (f.kind === "snake" && next.filter((v) => v === 3).length > 2) {
    notify("A snake has two ends. Erase an end before moving it.");
    return;
  }
  if (!editable.some((i) => next[i] !== prior[i])) return;
  selected = [];
  if (play) {
    past.push({ entries, notes, layoutEntries, boundaries, routeNotes });
    future = [];
    layoutEntries = next;
    clearAnalysis();
    if (stickyCandidates) candidates();
    render();
  } else commit((q) => {
    q.field!.clues = next;
    if (q.field?.kind === "tapa" && q.field.printOrder)
      for (const i of editable) q.field.printOrder[i] = "";
  });
}
function pick(cells: number[], edge?: number[]) {
  get("message").hidden = true;
  if (!cells.length || fogPreview) return;
  const i = cells[0];
  if (painting() && panel === "home" && brush >= 0) {
    paintCells(cells, brush);
    renderBoard();
    return;
  }
  if (panel === "placements") {
    filterScan(i);
    renderRight(true);
    renderBoard();
    return;
  }
  if (panel === "logic" && cells.length === 1) {
    if (guide) return;
    if (tracking !== undefined) {
      act("watch:" + cells[0]);
      return;
    }
    showMoves(moveMode, moveCell === cells[0] ? -1 : cells[0]);
    return;
  }
  if (play || ["frequency", "analyze", "logic", "path", "count", "unique"].includes(panel)) {
    selected = cells;
    renderBoard();
    if (panel === "frequency") renderRight();
    return;
  }
  if (tool === "region") {
    if (cells.every((i) => p.regions[i] === region)) return;
    commit((q) => {
      for (const j of cells) q.regions[j] = region;
    });
    return;
  }
  if ((tool === "erase" || tool === "select") && edge && cells.length === 1) {
    const idx = p.elements.findLastIndex(
      (e) =>
        !hidden.has(toolKey(e.kind, e)) &&
        (onEdge(e, edge) || (edges.includes(e.kind) && edge.every((i) => e.cells.includes(i)))),
    );
    if (idx >= 0) {
      if (tool === "erase" && onEdge(p.elements[idx], edge)) stamp(p.elements[idx], edge);
      else if (tool === "erase") commit((q) => q.elements.splice(idx, 1));
      else editElement(p.elements[idx], idx);
      return;
    }
  }
  if (tool === "erase") {
    if (
      !cells.some(
        (j) =>
          p.givens[j] ||
          hasNotes(p.notes, j) ||
          hasNotes(p.givenMarks, j) ||
          p.elements.some((e) => e.cells.includes(j) && !hidden.has(toolKey(e.kind, e))),
      )
    )
      return;
    commit((q) => {
      const removed = new Set<number>();
      for (const j of cells) {
        if (q.givens[j]) q.givens[j] = 0;
        else if (hasNotes(q.notes, j)) clearMarks(q.notes!, j);
        else if (hasNotes(q.givenMarks, j)) clearMarks(q.givenMarks!, j);
        else
          removed.add(
            q.elements.findLastIndex((e) => e.cells.includes(j) && !hidden.has(toolKey(e.kind, e))),
          );
      }
      q.elements = q.elements.filter((_, index) => !removed.has(index));
    });
    return;
  }
  if (tool === "select" && cells.length === 1) {
    const matching = p.elements.filter((e) => e.cells.includes(i) && !hidden.has(toolKey(e.kind, e)));
    if (matching.length === 1) {
      editElement(matching[0], p.elements.indexOf(matching[0]));
      return;
    }
    if (matching.length > 1) {
      dialog(
        heading(at(i), "dismiss") +
          matching
            .map((e) => button("edit:" + p.elements.indexOf(e), e.linked ? esc(nameOf(e)) : titleFor(e.kind), e.kind, "tool"))
            .join(""),
      );
      return;
    }
  }
  if ((tool === "killer" || tool === "tomtom" || tool === "rellik" || tool === "sum" || tool === "unique") && cells.length === 1 && !selected.length) {
    const index = p.elements.findLastIndex((e) => e.kind === tool && e.cells.includes(i));
    if (index >= 0) {
      editElement(p.elements[index], index);
      return;
    }
  }
  if (cells.length === 1 && selected.length >= 3 && selected[0] === i && sumPath()) {
    finish([...selected, i]);
    return;
  }
  if (isKind(tool)) {
    if (cells.length > 1 || singles.includes(tool) || tool === "quad") {
      selected = cells;
      finish(cells);
    } else {
      if (tool === "machine") {
        if (selected.length === maxVisits) notify(`A line can have up to ${maxVisits} visits.`);
        else selected = [...selected, i];
      } else selected = selected.includes(i) ? selected.filter((j) => j !== i) : [...selected, i];
      if (
        (isStamp(template?.recipe) || edges.includes(tool) || outsideTool() || rayTool()) &&
        selected.length === 2
      )
        finish();
    }
  } else selected = cells;
  renderBoard();
}

function exampleDialog() {
  const rows = settingExamples.map(({ name, prompt, make }, index) => {
    const draft = make();
    const cells = board(draft, { selected: [], hidden: new Set(), regions: draft.field?.kind === "stars" });
    return button(
      "example:" + index,
      `<svg aria-hidden="true" viewBox="0 0 ${draft.n} ${draft.n}">${cells}</svg>
       <span><b>${esc(name)}</b><small>${esc(prompt)}</small></span>`,
      "",
      "choice setting-example",
    );
  });
  dialog(
    heading("Setting examples", "dismiss") +
      '<p class="help">Each example opens a new copy. Find your previous work under Local puzzles.</p>' +
      rows.join(""),
  );
  modal.querySelector<HTMLButtonElement>(".setting-example")?.focus({ preventScroll: true });
}

function importPenpa(value = "") {
  closeEditor?.();
  dialog('<div id="penpa-editor"></div>');
  closeEditor = penpaEditor(
    get("penpa-editor"),
    (q) => {
      create(q);
      if (q.elements.some((e) => e.kind === "sky")) changeTool("sky");
      if (q.elements.some((e) => e.kind === "tomtom")) changeTool("tomtom");
    },
    (grid) => openCustomGrid(undefined, undefined, undefined, grid),
  );
  if (value) {
    input("pp-link").value = value;
    input("pp-link").dispatchEvent(new Event("input"));
  }
}

function pastePuzzle(value = "") {
  closeEditor?.();
  dialog('<div id="puzzlink-editor"></div>');
  closeEditor = puzzlePaste(get("puzzlink-editor"), (q) => {
    create(q);
    if (starBorders(q)) selectTool("star-regions");
    else if (q.fill) selectTool("fill");
    else if (q.route) selectTool(simpleLoop(q) ? "simple-loop" : "route");
    else if (q.field) selectTool(q.field.kind);
    else if (q.elements[0]?.kind === "tomtom") selectTool("tomtom");
    else if (q.puzzLinkSource?.includes("?skyscrapers/")) changeTool("sky");
    else if (q.puzzLinkSource?.includes("?kropki/")) selectTool("white");
    else if (q.puzzLinkSource?.includes("?minarism/")) changeTool("less");
    else changeTool("given");
  }, importPenpa, (grid) => openCustomGrid(undefined, undefined, undefined, grid));
  if (value) {
    input("pl-link").value = value;
    input("pl-link").dispatchEvent(new Event("input"));
  }
}

document.addEventListener("paste", (e) => {
  if (modal.open || play || (e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable]")) return;
  const text = e.clipboardData?.getData("text/plain")?.trim();
  if (!text || (!/^(?:https?:\/\/)?(?:puzz\.link\/p(?:\.html)?|pzv\.jp\/p\.html)\?/i.test(text) && !isPenpaLink(text))) return;
  e.preventDefault();
  pastePuzzle(text);
});

function documentDialog() {
  dialog(
    heading("Puzzle menu", "dismiss") +
      `<div class="stack">
    ${workspace.status !== "Saved" ? '<p class="danger">Unsaved changes. Export an editable file before closing this page.</p>' : ""}
    <label>Title<input id="name" maxlength="100" value="${esc(p.title)}"></label>
    <label>Author<input id="author" maxlength="100" value="${esc(p.author)}"></label>
    <label>Additional rules<textarea id="rules">${esc(p.rules)}</textarea></label>
    ${button("metadata", "Save details", "", "primary")}
    <div class="pair">${button("tool:grid", "New grid", "plus")}${button("open", "Open file")}</div>
    <div class="pair">${button("copy", "Duplicate")}${button("examples", "Examples")}</div>
    ${button("puzzlink", "Paste puzzle link")}
    ${button("penpa", "Import from Penpa+")}
    ${p.puzzLinkSource ? `<details><summary>Original puzz.link puzzle</summary><label>Source before edits<input readonly value="${esc(p.puzzLinkSource)}"></label></details>` : ""}
    <hr><h3>Local puzzles</h3><div>${workspace
      .recent()
      .map((doc) =>
        button(
          "recent:" + doc.index,
          esc(doc.title) + `<small>${doc.n} × ${doc.n}${doc.current ? " · Current" : ""}</small>`,
          "",
          "choice",
        ),
      )
      .join("")}</div></div>`,
  );
}
function exportDialog() {
  const pending = openCount(p);
  if (pending) {
    dialog(heading("Finish the draft", "dismiss") + `<div class="stack">
      <p>${pending} undecided marker${pending === 1 ? "" : "s"} left. Resolve each ? before exporting artwork or a SudokuPad puzzle.</p>
      ${button("draft-markers", "Review undecided markers", "", "primary")}
      ${button("file", "Save editable puzzle", "export")}
      <small>Editable files keep undecided markers and private intentions.</small></div>`);
    return;
  }
  dialog(
    heading("Export", "dismiss") +
      `<div class="stack"><div class="stack" id="pad-export"></div>${playerExportControls(p)}<hr>${button("file", "Save editable puzzle", "export")}${button("svg", "Download artwork (SVG)")}${visibleCells(p, [], []) ? button("svg-fog", "Starting fog (SVG)") : ""}<p class="help">Export includes hidden layers. ${p.intentions?.length ? "Editable files include private intentions. " : ""}${p.hints?.length ? "Only editable files include setter hints. " : ""}Given marks go to SudokuPad. Working notes, solver annotations and playtest entries stay here.</p></div>`,
  );
  renderPadExport();
}

function renderPadExport(cluesOnly = false) {
  const host = get("pad-export");
  if (waiting && !cluesOnly && !pure() && p.n <= 9) {
    const fog = visibleCells(p, [], []);
    host.innerHTML = `<p id="export-wait" role="status">Checking uniqueness before exporting${fog ? " fog" : " to SudokuPad"}…</p>
      ${fog ? "" : button("clues-only", "Export clues without an answer")}`;
    return;
  }
  try {
    // Keep both formats on the same snapshot even if a live proof finishes later.
    const { data, url } = padExport(p, cluesOnly ? undefined : activeSolution());
    const answer = data.metadata.solution ? "Includes the verified unique solution."
      : !cluesOnly && result?.count === 0 ? "This puzzle has no solution. Only clues and rules are included."
      : "Includes clues and rules without an answer.";
    host.innerHTML = `<p class="help">${answer} ${!enabled(p).rows || !enabled(p).columns ? "Only enabled houses are included. Use Pencilshire to verify nonstandard rules." : "SudokuPad may not enforce every variant."}</p>
      ${p.elements.some((e) => e.group) ? '<p class="help">SudokuPad shows rule groups as artwork and text. Use Pencilshire to check which branches hold.</p>' : ""}
      ${p.perimeterFog ? '<p class="help">Perimeter fog adds a one-cell frame and hides the default grid. For a JSON import, turn off the default grid in SudokuPad.</p>' : ""}
      ${p.exterior ? '<p class="help">Outside digits export as artwork and rules. Use Pencilshire to enter and check exterior values.</p>' : ""}
      ${p.chaos ? '<p class="help">The link includes region clues and rules. The hidden partition stays in Pencilshire.</p>' : ""}
      ${p.field ? '<p class="help">SudokuPad displays layout clues and rules. Use Playtest in Pencilshire to check the layout answer.</p>' : ""}
      <label>SudokuPad link<input readonly id="url" value="${esc(url)}"></label>
      <div class="pair">${button("copy-url", "Copy link")}<a class="primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open SudokuPad</a></div>
      <button class="btn" id="scl-json">Download SudokuPad JSON</button>`;
    get("scl-json").onclick = () => download(JSON.stringify(data, null, 2), "application/json", ".scl.json");
  } catch (err) {
    host.innerHTML = `<p class="danger">${esc((err as Error).message)}</p>`;
  }
}
function download(data: string, type: string, ext: string) {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = (p.title.replace(/[^\p{L}\p{N}_ -]+/gu, "").trim() || "Puzzle") + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function analyze() {
  clearAnalysis();
  panel = "analyze";
  drawer("right");
  renderBoard();
  renderRight(true);
}
function previewPlacement(x: Placement) {
  return scanTemplate.group || scanTemplate.linked
    ? movedClue(scanTemplate, p.n, x)
    : placed(scanTemplate, x.cells);
}
function doScan() {
  const key = value("scan-kind"),
    k = key.startsWith("@") ? "custom" : (key as Kind);
  const param = get("scan-fields").querySelector<HTMLInputElement>("#value");
  const v = param ? Number(param.value) : undefined;
  if (param && !param.reportValidity()) return;
  const length = get("length") ? Number(value("length")) : 2;
  const anchor = input("anchor").checked ? selected[0] : undefined;
  if (input("anchor").checked && anchor === undefined) {
    notify("Select a starting cell first.");
    return;
  }
  scanTemplate =
    k === "custom"
      ? key === "@draft"
        ? template!
        : p.elements[Number(key.slice(1))]
      : { ...(template?.kind === k ? template : {}), kind: k, cells: [], value: v };
  if (k === "tomtom") scanTemplate.operation = (value("operation") || undefined) as ElementSpec["operation"];
  if (get("scan-cuts")) {
    const text = value("scan-cuts").trim();
    const cuts = text ? text.split(/[,\s]+/).map(Number) : [];
    validateCuts(cuts, length, k === "segmentSum" || needsDots(scanTemplate.recipe));
    scanTemplate = { ...scanTemplate, cuts };
  }
  if (k === "clone") scanTemplate.label = cloneLabel();
  if (get("scan-fields").querySelector("#numbers")) scanTemplate.numbers = numbersFor(k);
  if (!input("trial-cap").reportValidity()) return;
  const options = {
    rotate: input("scan-rotate")?.checked,
    mirror: input("scan-mirror")?.checked,
    intentions: input("scan-protect")?.checked,
    trialCap: Number(value("trial-cap")),
  };
  command<Impact>(
    { op: "impact", template: scanTemplate, length, bend: !!input("bend")?.checked, anchor, options },
    (data) => {
      fullScan = data;
      panel = "placements";
      filterScan();
    },
  );
}
function filterScan(anchor?: number) {
  scanAnchor = anchor;
  scanIndex = scanPage = 0;
  scan =
    anchor === undefined
      ? fullScan
      : { ...fullScan, placements: fullScan.placements.filter((x) => fullScan.closed ? x.cells.includes(anchor) : x.cells[0] === anchor) };
  preview = scan.placements.length ? previewPlacement(scan.placements[0]) : undefined;
}
function candidateSizes(i: number) {
  const data = candidateData!;
  return data.fillSizes?.[i] ?? digits(data.masks[i]);
}
function cellCount(i: number, d: number) {
  const data = candidateData!;
  if ((data.pending?.[i] ?? 0) & bit(d)) return "…";
  const count = data.frequency[i * Math.max(16, valueCount(p)) + d - 1];
  if (data.fillPending?.[i]) return count + "+";
  const counting = (data.counting?.[i] ?? 0) & bit(d);
  return count === candidateCap || counting ? count + "+" : String(count);
}
function compareCells(reference: number, categories: Category[], back?: () => void) {
  if (!back) dialog('<div class="lab" id="color-view"></div>');
  closeEditor = relationView(
    get("color-view"), play ? playBoard() : p, reference, categories,
    play ? undefined : (goal) => {
      if ((p.intentions?.length ?? 0) >= 256) return warn("Remove an intention before adding another.");
      closeEditor?.();
      editIntentions(-1, goal);
    },
    back,
  );
}

function showColorFacts() {
  const host = get("color-view");
  colorView(host, p, candidateData, selected[0], (cells) => {
    modal.close();
    drawer();
    selected = cells;
    render();
  }, (categories) => {
    const saved = Array.from(host.childNodes);
    closeEditor = colorWalk(host, play ? playBoard() : p, categories, play, () => {
      closeEditor?.();
      closeEditor = undefined;
      host.replaceChildren(...saved);
    });
  }, (reference, categories) => {
    const saved = Array.from(host.childNodes);
    compareCells(reference, categories, () => {
      closeEditor?.();
      closeEditor = undefined;
      host.replaceChildren(...saved);
    });
  });
}
function renderCounts() {
  if (modal.open && get("color-wait") && !tasks.pending)
    showColorFacts();
  const shortcut = get("right").querySelector<HTMLButtonElement>('[data-do="count-selection"]');
  if (shortcut) shortcut.hidden = selected.length < 2;
  const pending = showCandidates && candidateData?.pending;
  svg.setAttribute("aria-busy", String(showCandidates && tasks.pending));
  let key = "";
  if (candidateData?.fillPending) key = "Checking sizes…";
  else if (pending) {
    const digits = pure() ? 0 : p.n * p.n;
    const outside = pending.length - (p.exterior?.cells.length ?? 0);
    key = pending.some((m, i) => m && (i < digits || i >= outside))
      ? "Gray = pending"
      : pending.some(Boolean) ? "Checking layout…" : "Counting…";
  }
  for (const label of document.querySelectorAll<HTMLElement>(".pending-key")) {
    if (label.textContent !== key) label.textContent = key;
    label.hidden = !key;
  }
  const el = get("cell-counts"),
    i = selected[0];
  if (!el || !candidateData || (!colorCounts && !wideFill(p))) return;
  if (wideFill(p)) {
    const remaining = candidateData.fillPending?.[i] ?? 0;
    el.innerHTML =
      i === undefined
        ? "<small>Select a cell for possible sizes.</small>"
        : `<small>${at(i)} · Possible sizes${remaining ? " · " + remaining + " pending" : ""}</small><div class="fi-counts">${
            candidateSizes(i)
              .map((d) => `<span><b>${d}</b> ${colorCounts ? cellCount(i, d) : ""}</span>`)
              .join("") || (remaining ? "Checking…" : "No solution")
          }</div>`;
    return;
  }
  el.innerHTML =
    i === undefined
      ? "<small>Select a cell for counts.</small>"
      : `<small>${at(i)} · ${countGroups ? answerUnit(groups, countGroups) : "Solutions"} by ${pure() ? "layout" : "digit"}</small><div>${
          digits(candidateData.masks[variable(p, i)])
            .map(
              (d) =>
                `<span><b>${pure() ? (p.field ? fieldName(p.field, d) : d === 1 ? "Visit" : "Skip") : valueText(p, d)}</b> ${cellCount(variable(p, i), d)}</span>`,
            )
            .join("") || "No solution"
        }</div>`;
  if (p.field?.digits && i !== undefined && i < p.n * p.n)
    el.innerHTML += `<div>${[1, 2].map((d) => `<span><b>${fieldName(p.field!, d)}</b> ${cellCount(i + p.n * p.n, d)}</span>`).join("")}</div>`;
}
get("right").addEventListener("submit", (event) => {
  if ((event.target as HTMLElement).id !== "candidate-settings") return;
  event.preventDefault();
  candidateCap = Number(value("candidate-cap"));
  savePreferences();
  candidates();
  renderBoard();
});
function candidates(cap = 1) {
  const freq = cap > 1;
  clearAnalysis();
  showCandidates = true;
  const limit = !freq && colorCounts ? candidateCap : cap;
  if (!freq && live && !play && result) {
    const answer = candidatesFromCheck(p, result, limit, countedPositions());
    if (answer) {
      candidateData = answer;
      renderRight(true);
      renderBoard();
      return;
    }
  }
  function receive(data: CandidateUpdate) {
    candidateData = data;
    if (data.check && waiting && live && !play) {
      clearTimeout(timer);
      checker.cancel();
      checked(data.check.result, data.check.ms);
    }
  }
  command<CandidateUpdate>(
    {
      op: "candidates",
      groups: limit > 1 ? countedPositions() : undefined,
      priority: selected[0],
      cap: limit,
      preview: !freq,
      check: live && !play,
    },
    (data) => {
      receive(data);
      if (freq) {
        panel = "frequency";
        details = `${countNote(groups, countGroups)} Counts per ${pure() ? "layout state" : "digit"} in the selected cell, capped at ${cap}. Green means exactly one.`;
      } else if ((play || !live) && !data.masks.some(Boolean) && !data.fillSizes?.some((row) => row.length)) {
        notify("No solution.");
      }
    },
    !freq,
    undefined,
    (data) => {
      receive(data);
      renderBoard();
    },
  );
}
function inspectDeduction(start?: number, citation?: Citation) {
  closeEditor?.();
  dialog('<div class="lab" id="proof-editor"></div>');
  closeEditor = deductionEditor(
    get("proof-editor"), play ? playBoard() : p, logic ?? firstPosition(),
    start ?? (moveCell >= 0 ? moveCell : moves[moveIndex]?.remove[0]?.[0] ?? moves[moveIndex]?.place?.[0]),
    (m, pin) => {
      updateMethods([...(p.methods ?? []), m], m);
      if (!pin) return;
      try {
        const library = new MethodLibrary();
        library.add(m, true);
        if (library.warning) notify(library.warning);
      } catch {
        notify("Could not pin the technique. Export it from Techniques → In puzzle.");
      }
    },
    citation,
  );
}
function updateMethods(methods: Method[], focus?: Method) {
  if (JSON.stringify(methods) === JSON.stringify(p.methods ?? [])) {
    modal.close();
    logical(false, false, focus);
    return;
  }
  const next = structuredClone(p);
  if (methods.length) next.methods = methods;
  else delete next.methods;
  workspace.commit(next);
  p = workspace.puzzle;
  modal.close();
  logical(false, false, focus);
  if (workspace.status !== "Saved") notify("Technique changed in memory. Check save status.");
}
function rehearse() {
  if(play || !canGuide() || !p.hints?.length) return;
  const reviewing=panel==="logic" && !!logic;
  dialog('<div id="hint-review"></div>');
  closeEditor=hintReview(get("hint-review"),p,reviewing && applied ? logic : undefined,logicOptions,
    (here,steps,next,alternate)=>{
      modal.close();
      if(!here) {
        logic=firstPosition();
        logicHistory.length=0;
      }
      for(const step of steps) {
        logicHistory.push(logic!);
        logic=applyMove(p,logic!,step);
      }
      applied=logicHistory.length;
      moveMode="";
      logical(false,false,undefined,{next,alternate});
    },reviewing ? ()=>act("review-hints") : undefined);
}

function logical(keepMove = false, guided = false, focus?: Method,
  rehearsed?: {next:Move; alternate?:ReturnType<typeof trace>}) {
  get("message").hidden = true;
  quickAnalysis = false;
  if (result?.count === 0 && !(respectFog && p.elements.some((e) => fog.includes(e.kind)))) {
    notify("Resolve the contradiction before exploring steps.");
    return;
  }
  showCandidates = showSolution = false;
  logic ??= firstPosition();
  command<Move[]>({ op: "moves", position: logic, options: logicOptions, guided }, (data) => {
    const old = moveIndex;
    allMoves = combineHouseMoves(data);
    guide = undefined;
    tracking = undefined;
    const keepColors=!guided && moveMode==="@groups" && logicOptions.grouping && !logic!.visible;
    filterMoves(keepMove || keepColors ? moveMode : "", keepMove ? moveCell : -1);
    if (focus && allMoves.some((m) => m.citation?.key === itemKey(focus))) {
      filterMoves(focus.name, -1);
      moveIndex = moves.findIndex((m) => m.citation?.key === itemKey(focus));
    }
    if (keepMove && old < moves.length) moveIndex = old;
    if(rehearsed) {
      const hit=findRehearsedStep(moves,rehearsed.next);
      if(hit) {
        moveIndex=hit.index;
        moves[moveIndex]=hit.move;
        if(rehearsed.alternate) {
          skipping=true;
          path=rehearsed.alternate;
          pathIndex=0;
          panel="path";
          return;
        }
      } else notify("The rehearsed step changed. Review the available steps.");
    }
    if (guided) {
      const { hint, move } = suggestHint(matchHints(p.n, p.hints, logic!, allMoves), allMoves);
      moves = move ? [move] : [];
      guide = { stage: 0, hint };
      if (play)
        resumeHints = applied
          ? { puzzle: p, digits: entries.join(), layoutEntries, boundaries, routeNotes,
              history: logicHistory.slice(), position: logic! }
          : undefined;
    }
    panel = "logic";
  });
}
function countSolutions(cap: number) {
  countLimit = cap;
  command<Search>({ op: "count", cap, groups: countedPositions() }, (r, time) => {
    panel = "count";
    samples = r.samples;
    sampleIndex = 0;
    const unit = answerUnit(groups, countGroups, r.count !== 1);
    const hint = countGroups ? "Each example shows one full solution per answer." : "Up to ten examples shown.";
    details = `<h3>${countLabel(r.count, r.capped)} ${unit}</h3><p class="help">${r.visits.toLocaleString()} nodes · ${r.workers ?? 1} worker${r.workers ? "s" : ""} · ${time.toFixed(2)} ms. ${hint}</p>`;
  });
}
function act(action: string) {
  const [cmd, arg] = action.split(":"),
    i = Number(arg);
  switch (cmd) {
    case "drawer":
      drawer(get(arg).classList.contains("open") ? "" : arg);
      break;
    case "close-drawer":
      drawer();
      break;
    case "new-recipe":
      if (Object.hasOwn(examples, arg)) editElement(preset(arg as Example, p.n));
      break;
    case "visual":
      if (modal.querySelector("#catalog")) modal.close();
      openVisual();
      break;
    case "dismiss":
      modal.close();
      break;
    case "back":
    case "cancel":
      if (cmd === "cancel") stickyCandidates = false;
      back();
      break;
    case "document":
      documentDialog();
      break;
    case "metadata": {
      const metadata = {
        title: value("name").trim() || "Untitled puzzle",
        author: value("author"),
        rules: value("rules"),
      };
      commit((q) => Object.assign(q, metadata));
      modal.close();
      break;
    }
    case "copy":
      create({ ...structuredClone(p), title: p.title + " copy" });
      break;
    case "penpa":
      importPenpa();
      break;
    case "puzzlink":
      pastePuzzle();
      break;
    case "open":
      input("import").click();
      break;
    case "recent":
      workspace.open(i);
      modal.close();
      drawer();
      changed(true);
      break;
    case "examples":
      exampleDialog();
      break;
    case "example": {
      const example = settingExamples[i];
      if (!example) break;
      create(example.make());
      if (example.tool === "compare-markers") compareMarkers([0, 1]);
      else if (example.tool === "identity" || example.tool==="bands" || example.tool==="intersections") {
        if(example.tool==="bands") {
          logicOptions.grouping=groupKey(colorGroups(p.n,"bands"));
          moveMode="@groups";
        }
        logical();
      }
      else if (example.tool === "deduction") act("deduction:2");
      else if (example.tool === "hints") {
        act("play");
        act("guide");
      }
      else if (example.tool === "connected") openQuickRule("connect", 0);
      else if (example.tool === "balance") openQuickRule("signed", 0);
      else if (example.tool === "coloring") {
        selected = [4];
        act("candidates");
        act("color-facts");
      }
      else if (example.tool === "return-line" || example.tool === "star-digits") editElement(p.elements[0], 0);
      else if (example.tool === "answers") {
        act("count-group:digits");
        drawer("right");
      } else if (example.tool) selectTool(example.tool);
      break;
    }
    case "export":
      exportDialog();
      break;
    case "copy-player":
    case "copy-url": {
      const player = cmd === "copy-player";
      const url = input(player ? "pl-url" : "url");
      url.select();
      if (!navigator.clipboard?.writeText) {
        warn("Select the link and copy it manually.");
        break;
      }
      void navigator.clipboard.writeText(url.value).then(
        () => {
          if (url.isConnected) modal.close();
          notify((player ? "puzz.link" : "SudokuPad") + " link copied.");
        },
        () => warn("Select the link and copy it manually."),
      );
      break;
    }
    case "file":
      download(JSON.stringify(p, null, 2), "application/json", ".pencilshire.json");
      break;
    case "clues-only":
      renderPadExport(true);
      break;
    case "svg-fog":
    case "svg": {
      const { marks, height } = inventoryArt(p);
      download(
        `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="${-extent().padding - 0.06} ${-extent().padding - 0.06} ${extent().scale + 0.12} ${extent().scale + 0.12 + height}" font-family="Arial,sans-serif">${board(p, { inventory: marks, selected: [], hidden: new Set(), visible: cmd === "svg-fog" ? visibleCells(p, [], []) : null })}</svg>`,
        "image/svg+xml",
        cmd === "svg-fog" ? ".fog.svg" : ".svg",
      );
      break;
    }
    case "apply-houses":
      commit((q) => {
        q.houses = {
          rows: input("house-rows").checked,
          columns: input("house-columns").checked,
          regions: p.chaos ? (p.houses?.regions ?? true) : input("house-regions").checked,
        };
      });
      modal.close();
      break;
    case "new": {
      const n = Number(value("size")),
        layout = value("layout"),
        q = layout === "one-up" ? newOneUp(n) : blank(n);
      if (usesFrame(layout)) {
        openCustomGrid(layout, +value("frame-width"), +value("frame-height"));
        break;
      }
      if (Object.hasOwn(presets, layout)) {
        if (value("givens").trim()) throw Error("Add givens directly to the custom grid.");
        if (layout === "hex" && n % 2 === 0) throw Error("Choose an odd order for a hexagon.");
        if (layout === "doppelganger" && n > 15) throw Error("Use order 4 to 15 for Doppelganger.");
        if (layout === "deconstruction" && ![4, 6, 9].includes(n))
          throw Error("Use order 4, 6 or 9 for deconstruction.");
        openCustomGrid(layout as Preset, n);
        break;
      }
      if (layout === "nonogram" || Object.hasOwn(fieldTitles, layout)) {
        if (value("givens").trim())
          throw Error("For a hybrid, start with a digit grid and add a layout from Tools.");
        create(standalone(layout as Genre | "nonogram", n));
        break;
      }
      if (layout === "fill") {
        const q = newFill(n);
        const data = value("givens").replace(/\s/g, "");
        if (data) {
          if (data.length !== n * n || !/^[.0-9]+$/.test(data))
            throw Error("Provide one digit or blank per cell.");
          q.givens = Array.from(data, (d) => Number(d) || 0);
        }
        create(q);
        break;
      }
      if (layout === "loop" || layout === "simple-loop") {
        if (value("givens").trim()) throw Error("Add a route to a digit grid to use givens.");
        create(layout === "simple-loop" ? newLoop(n) : standaloneRoute(n));
        break;
      }
      if (layout === "chaos") q.chaos = emptyChaos();
      else if (layout !== "Standard boxes") {
        const latin = layout === "Latin square" || layout === "tomtom" || layout === "partial" || layout === "skyscrapers";
        q.houses = { rows: latin, columns: latin, regions: false };
        q.regions.fill(0);
      }
      const raw = value("givens").replace(/\s/g, "").toUpperCase();
      if (raw) {
        if (raw.length !== n * n || !/^[.0-9A-G]+$/.test(raw))
          throw Error(`Enter ${n * n} digits, using 0 or . for blanks.`);
        q.givens = Array.from(raw, (d) => (d === "." ? 0 : parseInt(d, 17)));
      }
      create(q);
      if (layout === "tomtom") changeTool("tomtom");
      if (layout === "skyscrapers") changeTool("sky");
      if (layout === "partial") {
        changeTool("unique");
        openGrowth({ kind: "unique", cells: [] });
      }
      break;
    }
    case "clear":
      commit((q) => {
        q.elements = [];
        if (q.field && !q.field.digits) {
          q.field.clues.fill(0);
          if (q.field.kind === "tapa") delete q.field.printOrder;
        }
        q.givens.fill(0);
        delete q.notes;
        delete q.givenMarks;
      });
      modal.close();
      drawer();
      break;
    case "set":
    case "play":
      hoverEdge = pressedEdge = undefined;
      play = cmd === "play";
      layoutInk = false;
      brush = 1;
      ink = "digit";
      givenInk = false;
      stickyCandidates = false;
      clearAnalysis();
      drawer();
      selected = [];
      render();
      if (play && !result) check();
      break;
    case "resume-marks":
    case "given-ink":
      if (cmd === "resume-marks") changeTool("given");
      givenInk = !givenInk;
      if (givenInk) {
        hidden.delete("givenMarks");
        renderBoard();
      }
      if (ink === "digit") ink = "center";
      if (givenInk)
        notify(
          ink === "center" && !p.centerHints
            ? "Given center marks restrict possible digits."
            : "These marks are starting hints.",
        );
      toolbar();
      break;
    case "ink":
      if (!play && tool !== "given") {
        const keep = tool === "select" ? selected : [];
        changeTool("given");
        selected = keep;
        renderBoard();
      }
      ink = arg as Ink;
      if (ink === "digit") givenInk = false;
      toolbar();
      break;
    case "mark-settings":
      dialog(
        heading("Pencilmarks", "dismiss") +
          `<div class="stack">
        <p>Center and corner notes are private to your draft. Turn on <b>Given marks</b> to include them in Playtest and SudokuPad.</p>
        <p>Given corner marks are hints. Playtest edits never change the puzzle.</p>
        <label class="flex"><input type="checkbox" id="center-restriction" ${p.centerHints ? "" : "checked"} ${play ? "disabled" : ""}>Restrict each cell with given center marks to those digits</label>
        <small>Saved with this puzzle. Turn off to use starting center marks as hints only.${play ? " Change this in Set mode." : ""}</small>
        <p class="help">Z Digit · X Corner · C Center · Shift + number for corner · Ctrl or ⌘ + number for center. Delete clears the active marks. Select several cells to mark them together.</p>
        <h3>Entry preferences</h3>
        ${(
          [
            ["clean", "Remove matching notes from row, column and region when entering a digit"],
            ["discard", "Erase notes under a digit instead of restoring them when it's cleared"],
            ["individual", "Toggle each selected cell independently"],
            ["compact", "Fit up to nine center digits on one row"],
            ["space", "Cycle modes with Space or numpad Enter"],
          ] as const
        )
          .map(
            ([key, text]) =>
              `<label class="flex"><input type="checkbox" data-pref="${key}" ${preferences[key] ? "checked" : ""}>${text}</label>`,
          )
          .join("")}
        ${button("dismiss", "Done", "", "primary")}</div>`,
      );
      break;
    case "route-notes": {
      dialog('<div class="lab rt-play" id="route-editor"></div>');
      closeEditor = routeEditor(get("route-editor"), p, () => {}, {
        view: {
          selected: [],
          hidden: new Set(),
          play: true,
          values: entries,
          notes,
          layoutEntries,
          boundaries,
          visible: visibleCells(p, entries, activeSolution() ?? []),
        },
        prior: routeNotes,
        save: (next) => {
          past.push({ entries, notes, layoutEntries, boundaries, routeNotes });
          future = [];
          routeNotes = next;
          modal.close();
          drawer();
          clearAnalysis();
          if (stickyCandidates) candidates();
          render();
        },
      });
      break;
    }
    case "region-notes": {
      dialog('<div class="lab" id="edge-notes"></div>');
      edgeNotes(
        get("edge-notes"),
        p,
        {
          selected: [],
          hidden: new Set(),
          play: true,
          values: entries,
          notes,
          layoutEntries,
          routeNotes,
          visible: visibleCells(p, entries, activeSolution() ?? []),
        },
        boundaries,
        (next) => {
          past.push({ entries, notes, layoutEntries, boundaries, routeNotes });
          future = [];
          boundaries = next;
          modal.close();
          drawer();
          clearAnalysis();
          if (stickyCandidates) candidates();
          render();
        },
      );
      break;
    }
    case "restart":
      resumeHints = undefined;
      clearAnalysis();
      past.push({ entries, notes, layoutEntries, boundaries, routeNotes });
      layoutEntries = layoutEntries.map(() => 0);
      routeNotes = { links: [], blocked: [] };
      boundaries = { joins: [], borders: [] };
      future = [];
      entries = entries.map(() => 0);
      notes = initialNotes(p);
      render();
      break;
    case "layout-rehearse":
    case "count-hint": {
      if (play !== (cmd === "count-hint") || !hasLayoutHints(p.field) || visibleCells(p, [], [])) break;
      dialog('<div id="type-studio" class="lab"></div>');
      const saveTip = (move: CountMove, text: string) => {
        // Only the nudge belongs to the puzzle. Preserve the playtest and its undo stack.
        const next = structuredClone(p);
        if (!hasLayoutHints(next.field)) return false;
        setTip(next.field, move, text);
        workspace.commit(next);
        p = workspace.puzzle;
        return workspace.status === "Saved";
      };
      if (!play) {
        closeEditor = rehearseLayout(get("type-studio"), p, saveTip);
        break;
      }
      closeEditor = countHint(get("type-studio"), playBoard(), (move) => {
        if (move.place) {
          const next = structuredClone({ entries, notes });
          if (!enterValue(p, [move.place.cell], "digit", move.place.digit, preferences, next)) return;
          past.push({ entries, notes, layoutEntries, boundaries, routeNotes });
          ({ entries, notes } = next);
        } else {
          past.push({ entries, notes, layoutEntries, boundaries, routeNotes });
          layoutEntries = layoutEntries.slice();
          for (const i of move.dark) layoutEntries[i] = 1;
          for (const i of move.light) layoutEntries[i] = 2;
        }
        future = [];
        modal.close();
        clearAnalysis();
        if (stickyCandidates) candidates();
        render();
      }, saveTip);
      break;
    }
    case "play-check": {
      const trial = playBoard();
      command<Search & { shadingComplete?: boolean }>(
        { op: "check", submitShading: true },
        (data) =>
          notify(
            !data.count
              ? "These entries admit no solution."
              : (!pure() && trial.givens.includes(0)) ||
                  trial.exterior?.cells.some((c) => !c.value) ||
                  (!data.shadingComplete && !layoutComplete(trial))
                ? "The entries still allow a solution."
                : !boundariesComplete(trial, data.solution)
                  ? "Digits fit. Finish drawing the regions."
                  : !routeComplete(trial, data.solution)
                    ? "Entries fit. Finish drawing the route."
                    : "Puzzle solved!",
          ),
        true,
        trial,
      );
      break;
    }
    case "undo":
    case "redo":
      history(cmd === "redo");
      break;
    case "minus":
    case "plus":
    case "fit":
      zoom = cmd === "fit" ? 1 : Math.max(0.5, Math.min(3, zoom + (cmd === "plus" ? 0.25 : -0.25)));
      toolbar();
      renderBoard();
      break;
    case "configure":
      if (isKind(arg) && negatives.includes(arg)) editElement({ kind: arg, cells: [] });
      break;
    case "field-brush":
      brush = i;
      toolbar();
      break;
    case "layout-ink":
      layoutInk = !layoutInk;
      brush = 1;
      selected = [];
      render();
      break;
    case "tool":
      selectTool(arg);
      break;
    case "finish":
      finish();
      break;
    case "undo-visit":
      selected = selected.slice(0, -1);
      renderBoard();
      break;
    case "toggle-loop": {
      const r = sumPath();
      if (!template || !r) break;
      template = { ...template, recipe: { ...r, shape: r.shape === "loop" ? "line" : "loop" } };
      toolbar();
      renderBoard();
      break;
    }
    case "style":
      if (isKind(tool)) {
        const e = template ?? { kind: tool, cells: [] };
        if (tool === "recipe" && isStamp(e.recipe)) {
          const idx = p.elements.findIndex((o) => isStamp(o.recipe) && o.label === e.label);
          if (idx >= 0) editElement(p.elements[idx], idx);
          break;
        }
        editElement(
          tool === "whispers" || tool === "lockout"
            ? { ...e, value: e.value ?? defaultGap(tool, p.n) }
            : e,
        );
      }
      break;
    case "fill-number":
      enterSize();
      break;
    case "digit":
    case "zero":
      enter(i || 0);
      break;
    case "visibility":
      if (hidden.has(arg)) hidden.delete(arg);
      else hidden.add(arg);
      renderBoard();
      renderRight();
      break;
    case "resume": {
      const e = p.elements.findLast((e) => toolKey(e.kind, e) === arg);
      if (!e) changeTool("given");
      else changeTool(e.kind, { ...e, cells: [] });
      break;
    }
    case "layer":
      if (arg === "given") {
        changeTool("given");
        break;
      }
      layer = arg;
      panel = "layer";
      renderRight(true);
      renderBoard();
      break;
    case "library-item":
      openLibrary(-1, arg);
      break;
    case "save-rule":
      openLibrary(i);
      break;
    case "privatize":
      editIntentions(i);
      break;
    case "edit":
      editElement(p.elements[i], i);
      break;
    case "reuse":
      changeTool(p.elements[i].kind, { ...p.elements[i], cells: [] });
      break;
    case "remove":
      commit((q) => q.elements.splice(i, 1));
      modal.close();
      drawer();
      break;
    case "fog-preview":
      fogPreview = !fogPreview;
      modal.close();
      drawer();
      toolbar();
      renderBoard();
      if (fogPreview) notify("Starting fog preview · Escape to exit");
      break;
    case "matrix":
      modal.querySelectorAll<HTMLButtonElement>("[data-pair]").forEach((b) => {
        const [a, z] = b.dataset.pair!.split(",").map(Number);
        setPair(b, arg === "less" ? a < z : arg === "parity" ? a % 2 !== z % 2 : false);
      });
      break;
    case "count-selection":
    case "answer-groups": {
      if (play) break;
      closeEditor?.();
      dialog('<div class="lab" id="answer-editor"></div>');
      const editing = cmd === "answer-groups" && countGroups?.length === 1 ? countGroups[0] : undefined;
      closeEditor = answerEditor(get("answer-editor"), p, selected, savedGroups, editing, (next, id) => {
        modal.close();
        savedGroups = next;
        if (!workspace.saveScopes(next))
          notify("Answer groups are available only for this session. Browser storage is full or disabled.");
        groups = answerOptions(p, savedGroups);
        countGroups = selection(groups, id ? [id] : undefined);
        preferredGroups = countGroups;
        workspace.countGroups = countGroups;
        checkGroups();
        if (panel === "count") countSolutions(countLimit);
        else if (showCandidates && colorCounts) candidates();
        else {
          if (panel !== "home") clearAnalysis();
          renderRight(true);
          renderBoard();
        }
      });
      break;
    }
    case "count-group": {
      countGroups = toggleGroup(groups, countGroups, arg);
      preferredGroups = countGroups;
      workspace.countGroups = countGroups;
      checkGroups();
      if (panel === "count") {
        countSolutions(countLimit);
        break;
      }
      if (showCandidates && colorCounts) candidates();
      else renderRight();
      get("right")
        .querySelector<HTMLButtonElement>(`[data-do="count-group:${arg}"]`)
        ?.focus({ preventScroll: true });
      break;
    }
    case "live":
      live = !live;
      if (live) check();
      else {
        checker.cancel();
        groupChecker.cancel();
        if (groupStatus === "Checking…") groupStatus = "";
        intentionStatus = "";
        clearTimeout(timer);
        waiting = false;
        renderRight();
      }
      break;
    case "check":
      check();
      break;
    case "solution":
      if (showSolution) {
        showSolution = false;
        if (stickyCandidates) candidates();
        renderBoard();
        renderRight();
        break;
      }
      clearAnalysis();
      if (!play && p.intentions?.length) {
        command<number[]>(
          { op: "intended" },
          (answer) => {
            if (!answer.length) {
              notify("No joint answer. Open Intentions to check each goal.");
              return;
            }
            intended = answer;
            showSolution = true;
            drawer();
          },
          true,
        );
      } else if (play) {
        command<Search>(
          { op: "check" },
          (data) => {
            if (!data.count) {
              notify("These entries admit no solution.");
              return;
            }
            intended = data.solution;
            showSolution = true;
            drawer();
          },
          true,
          playBoard(),
        );
      } else if (result?.solution.length) {
        showSolution = true;
        drawer();
        renderBoard();
        renderRight();
      } else
        command<Search>(
          { op: "check" },
          (data, time) => {
            result = data;
            ms = time;
            showSolution = !!data.count;
            drawer();
          },
          true,
        );
      break;
    case "color-counts":
      colorCounts = !colorCounts;
      savePreferences();
      candidates();
      renderBoard();
      break;
    case "color-logic":
      if (canGroupDigits()) {
        dialog('<div class="lab" id="color-view"></div>');
        closeEditor = colorWalk(get("color-view"), play ? playBoard() : p, colorGroups(p.n, "parity"), play);
      }
      break;
    case "relations":
      if (canGroupDigits()) compareCells(i, colorGroups(p.n, "parity"));
      break;
    case "color-facts":
      if (showCandidates && canGroupDigits()) {
        dialog('<div class="lab" id="color-view"></div>');
        if (tasks.pending)
          get("color-view").innerHTML = heading("Color facts", "dismiss") +
            '<p id="color-wait" class="ct-result" role="status">Checking True Candidates…</p>';
        else showColorFacts();
      }
      break;
    case "candidates":
      stickyCandidates = !showCandidates;
      if (showCandidates) back();
      else {
        drawer();
        candidates();
        toolbar();
      }
      break;
    case "rehearse":
      rehearse();
      break;
    case "edit-hint":
    case "review-hints":
      if (!logic || !canGuide()) break;
      dialog('<div id="hint-editor"></div>');
      hintEditor(get("hint-editor"), p, logic, moves[moveIndex], allMoves, cmd === "review-hints", (hints) => {
        const next = structuredClone(p);
        if (hints.length) next.hints = hints;
        else delete next.hints;
        workspace.commit(next);
        p = workspace.puzzle;
        modal.close();
        renderRight();
        notify(workspace.status === "Saved" ? "Hints updated." : "Hints changed in memory. Check save status.");
      }, play ? undefined : (order)=>{
        if (order) {
          workspace.commit({...p,hints:order});
          p=workspace.puzzle;
          if(workspace.status!=="Saved") notify("Order changed in memory. Check save status.");
        }
        rehearse();
      });
      break;
    case "guide":
      if (!canGuide()) break;
      if (play && !logic && resumeHints?.puzzle === p && resumeHints.digits === entries.join() &&
          resumeHints.layoutEntries === layoutEntries && resumeHints.boundaries === boundaries &&
          resumeHints.routeNotes === routeNotes) {
        logic = resumeHints.position;
        logicHistory.splice(0, logicHistory.length, ...resumeHints.history);
        applied = logicHistory.length;
      }
      logical(false, true);
      break;
    case "guide-reset":
      clearAnalysis();
      resumeHints = undefined;
      logical(false, true);
      break;
    case "reveal-hint":
      if (guide && guide.stage < 2) {
        guide.stage = guide.stage === 0 ? 1 : 2;
        renderRight(true);
        renderBoard();
      }
      break;
    case "browse-steps":
      showMoves();
      break;
    case "group-steps":
      if(!logic || logic.visible || pure() || p.fill || p.oneUp) break;
      dialog(heading("Group steps","dismiss")+groupPicker(p,logic,logicOptions.grouping));
      input("logical-groups").onkeydown=e=>{
        if(e.key==="Enter") { e.preventDefault(); get("use-groups").click(); }
      };
      break;
    case "use-groups": {
      const key=arg??input("logical-groups").value;
      if(key==="auto") delete logicOptions.grouping;
      else logicOptions.grouping=readGroups(p.n,key).key;
      moveMode=logicOptions.grouping?"@groups":"";
      modal.close();
      logical();
      break;
    }
    case "watch":
      if (logic && inspectLabel(p, logic, i)) {
        tracking = i;
        renderRight(true);
        renderBoard();
      }
      break;
    case "label-steps":
      showMoves("", i);
      break;
    case "logic":
      logical(panel === "path", false, undefined,
        panel==="path" && skipping && moves[moveIndex] ? {next:moves[moveIndex]} : undefined);
      break;
    case "resume-logic":
      for (const m of path!.steps.slice(0, pathIndex)) {
        logicHistory.push(logic!);
        logic = applyMove(p, logic!, m);
      }
      applied = logicHistory.length;
      logical();
      break;
    case "undo-logic":
      logic = logicHistory.pop();
      applied = logicHistory.length;
      logical(false, !!guide);
      break;
    case "reset-logic":
      logicHistory.length = 0;
      logic = undefined;
      applied = 0;
      logical();
      break;
    case "clear-filter":
      showMoves();
      break;
    case "move":
      moveIndex = i;
      renderRight(true);
      renderBoard();
      break;
    case "apply":
      logicHistory.push(logic!);
      logic = applyMove(p, logic!, moves[moveIndex]);
      applied++;
      logical(false, !!guide);
      break;
    case "bypass":
    case "path":
      quickAnalysis = panel === "home";
      if (quickAnalysis) {
        clearAnalysis();
        logic = firstPosition();
      }
      skipping = cmd === "bypass";
      command<ReturnType<typeof trace>>(
        { op: "path", position: logic, skip: skipping ? moves[moveIndex] : undefined, options: logicOptions },
        (data) => {
          path = data;
          panel = "path";
          pathIndex = 0;
        },
      );
      break;
    case "frame":
      pathIndex = i;
      renderRight(true);
      renderBoard();
      break;
    case "deduction":
      inspectDeduction(Number.isInteger(i) ? i : undefined, arg === "inspect" ? moves[moveIndex]?.citation : undefined);
      break;
    case "technique":
      if (canTest(p)) {
        dialog('<div class="lab" id="method-browser"></div>');
        closeEditor = methodBrowser(get("method-browser"), play ? playBoard() : p, logic ?? firstPosition(), {
          save: updateMethods,
          inspect: (c) => inspectDeduction(undefined, c),
          example: (q, m) => {
            create(q);
            logical(false, false, m);
          },
          force: () => act("forcing"),
        });
        break;
      }
      act("forcing");
      break;
    case "forcing":
      closeEditor?.();
      closeEditor = undefined;
      dialog(
        heading("Forcing tests", "dismiss") +
          `<div class="stack">
          <p class="help">Define a forcing test. Assume each candidate on the selected constraint. If the rules contradict it within your pass limit, the solver offers an elimination.</p>
      <label>Name<input maxlength="60" id="tech-name" value="Arrow forcing"></label>
      <label>Constraint<select id="tech-kind">${selectKind(constraints, "arrow")}</select></label>
      <label>Propagation passes<select id="depth">${options([1, 2, 3, 4], 2)}</select></label>${button("add-tech", "Save technique", "plus", "primary")}
      ${p.techniques.map((t, j) => button("remove-tech:" + j, esc(t.name), "trash", "btn danger")).join("")}</div>`,
      );
      break;
    case "add-tech":
    case "remove-tech":
      play = false;
      commit((q) => {
        if (cmd === "remove-tech") q.techniques.splice(i, 1);
        else
          q.techniques.push({
            name: value("tech-name").trim() || "Forcing",
            kind: value("tech-kind") as Kind,
            depth: Number(value("depth")),
          });
      });
      modal.close();
      logical();
      break;
    case "scan-clue": {
      analyze();
      const picker = input("scan-kind");
      picker.value = "@" + i;
      picker.dispatchEvent(new Event("change", { bubbles: true }));
      break;
    }
    case "analyze":
      analyze();
      break;
    case "compare-markers":
      compareMarkers();
      break;
    case "draft-markers":
      editDrafts(undefined, action.slice("draft-markers:".length));
      break;
    case "start-draft":
      editDrafts(arg);
      break;
    case "scan":
      doScan();
      break;
    case "all-starts":
      filterScan();
      renderRight(true);
      renderBoard();
      break;
    case "page":
      scanPage += i;
      scanIndex = scanPage * 50;
      preview = previewPlacement(scan!.placements[scanIndex]);
      renderRight(true);
      renderBoard();
      break;
    case "preview":
      scanIndex = i;
      preview = previewPlacement(scan!.placements[i]);
      renderRight();
      renderBoard();
      break;
    case "use-placement":
      if (preview) {
        play = false;
        if (isStamp(preview.recipe)) stamp(preview, preview.marks![0]);
        else addElement(preview);
      }
      break;
    case "unique":
      command<number[]>({ op: "unique" }, (digits) => {
        suggested = digits;
        panel = "unique";
        const positions = range(p.n * p.n).filter((j) => digits[j] && !p.givens[j]);
        details = positions.length
          ? `<div class="stack"><h3>${positions.length} additional given${positions.length === 1 ? "" : "s"}</h3><p class="help">Each proposed digit is needed for uniqueness in this set. Other sets may be smaller.</p><p>${positions.map((j) => at(j) + " = " + valueText(p, digits[j])).join(" · ")}</p>
          ${button("use-givens", "Apply givens", "plus", "primary")}</div>`
          : "This puzzle is already unique.";
      });
      break;
    case "use-givens":
      play = false;
      commit((q) => {
        q.givens = suggested;
      });
      drawer();
      break;
    case "compare":
      quickAnalysis = true;
      clearAnalysis();
      command<ReturnType<typeof alternatives>>(
        { op: "alternatives" },
        ({ first, digits, layout, regions, route, exterior }) => {
          panel = "count";
          samples = [first];
          sampleIndex = 0;
          sampleLabels = ["First solution"];
          if (digits.length) {
            samples.push(digits);
            sampleLabels.push("Different digits");
          }
          if (exterior?.length) {
            samples.push(exterior);
            sampleLabels.push("Different outside digits");
          }
          if (layout.length) {
            samples.push(layout);
            sampleLabels.push("Different layout");
          }
          if (regions.length) {
            samples.push(regions);
            sampleLabels.push("Different regions");
          }
          if (route.length) {
            samples.push(route);
            sampleLabels.push("Different route");
          }
          const part = (title: string, other: number[]) =>
            `<div class="stat">${title}<span>${other.length ? "Multiple" : "Unique"}</span></div>`;
          details =
            (!pure() ? part("Digits", digits) : "") +
            (exterior ? part("Outside digits", exterior) : "") +
            (p.route ? part("Route", route) : "") +
            (p.field ? part("Layout", layout) : "") +
            (p.chaos ? part("Regions", regions) : "") +
            `<p class="help">${samples.length > 1 ? "Choose an alternative to highlight changes from the first solution." : "All parts are forced."}</p>`;
        },
      );
      break;
    case "count": {
      sampleLabels = [];
      quickAnalysis = panel === "home";
      if (quickAnalysis) clearAnalysis();
      else if (!input("cap").reportValidity()) break;
      const cap = quickAnalysis ? 10000 : Math.min(1e9, Math.max(1, Number(value("cap"))));
      countSolutions(cap);
      break;
    }
    case "sample":
      sampleIndex = i;
      renderBoard();
      renderRight();
      break;
    case "estimate":
      command<ReturnType<Engine["estimate"]>>({ op: "estimate", groups: countedPositions() }, (r) => {
        panel = "estimate";
        details = `${countGroups ? `<small>${countNote(groups, countGroups)}</small>` : ""}<h3>${r.hits ? "≈ " + r.estimate.toLocaleString("en-US", { maximumSignificantDigits: 4 }) : "Inconclusive"}</h3><p class="help">${r.hits} completed paths in ${r.trials} random trials. This estimate can vary widely.</p>`;
      });
      break;
    case "frequency":
      if (input("freq").reportValidity()) {
        candidateCap = Number(value("freq"));
        savePreferences();
        candidates(candidateCap);
      }
      break;
    case "help":
      dialog(
        `<div class="spread panel-heading"><h2>${wordmark}</h2>${ib("dismiss", "Close", "close")}</div>` +
          `<div class="stack">
      <p>Open the puzzle title to start a new grid, save details, import a project or return to a local puzzle. Changes save in this browser.</p>
      <p>Choose a tool and drag, or tap cells in order and choose Apply. For dots and XV, tap a border. Repeat to remove it. Right-click a mark with its tool to erase it.</p>
      <p>Click a name in Elements to draw more of the same kind. Use its ••• menu or Select to edit individual clues. The eye hides artwork while keeping the rule active.</p>
      <p>Analyze tests placements, counts solutions, and measures candidate frequencies. Logical steps lists available deductions. Playtest keeps entries separate from givens.</p>
      <p class="help">/ Find a tool · Arrows Move · Shift Extend · O White dot · B Black dot · Z Digit · X Corner · C Center · E Erase · V Select · Enter Apply · Esc Cancel · ⌘/Ctrl Z Undo · Shift Z Redo</p>
      ${button("mark-settings", "Pencilmark settings", "center")}<h3>Optional f-puzzles preferences</h3>
      <label class="flex"><input type="checkbox" data-pref="wasd" ${preferences.wasd ? "checked" : ""}>Move with WASD and Shift+WASD</label>
      <small>This replaces W, A and D tool shortcuts.</small>
      <label class="flex"><input type="checkbox" data-pref="space" ${preferences.space ? "checked" : ""}>Space or numpad Enter cycles entry modes</label>
      <label class="flex"><input type="checkbox" data-pref="blue" ${preferences.blue ? "checked" : ""}>Show entered digits in blue</label>
      ${button("tool:grid", "Create a grid", "grid", "primary")}</div>`,
      );
      break;
  }
}

function setPair(b: HTMLButtonElement, on: boolean) {
  b.classList.toggle("active", on);
  b.textContent = on ? "✓" : "";
  b.setAttribute("aria-pressed", String(on));
}
document.addEventListener("click", (event) => {
  const b = (event.target as Element).closest<HTMLButtonElement>("[data-do]");
  if (!b) return;
  if (b.dataset.pair) {
    setPair(b, !b.classList.contains("active"));
    return;
  }
  try {
    act(b.dataset.do!);
  } catch (err) {
    warn((err as Error).message);
  }
});
modal.addEventListener("close", () => {
  if (modal.open) return;
  closeEditor?.();
  closeEditor = undefined;
  modal.replaceChildren();
  if (edit?.cells.length && panel === "home") {
    selected = [];
    renderBoard();
  }
  edit = undefined;
});
modal.addEventListener("submit", (event) => {
  event.preventDefault();
  const index = Number((event.target as HTMLFormElement).dataset.index);
  const e = { ...edit! };
  const field = (id: string) => modal.querySelector<HTMLInputElement>("#" + id)?.value;
  if (field("value") !== undefined) e.value = Number(field("value"));
  if (e.kind === "tomtom") {
    const action = (event.submitter as HTMLButtonElement | null)?.dataset.outline;
    if (action !== undefined || (!field("value") && (e.label === "" || e.label === "?"))) {
      e.label = action ?? e.label;
      delete e.value;
      delete e.operation;
    } else {
      delete e.label;
      e.operation = (field("operation") || undefined) as ElementSpec["operation"];
    }
  }
  if (field("color")) e.color = field("color");
  if (field("width")) e.width = Number(field("width"));
  if (field("label")) e.label = field("label");
  if (e.kind === "custom") {
    const table = range(p.n).map(() => 0);
    modal.querySelectorAll<HTMLButtonElement>(".active[data-pair]").forEach((el) => {
      const [a, b] = el.dataset.pair!.split(",").map(Number);
      table[a] |= 1 << b;
    });
    if (!table.some(Boolean)) {
      warn("Choose at least one allowed pair.");
      return;
    }
    e.table = table;
  }
  try {
    if (e.kind === "pattern") {
      e.pattern = value("pattern");
      e.description = value("description");
      patternRule(e.pattern, p.n, e.cells);
    }
    if (field("numbers") !== undefined) e.numbers = numbersFor(e.kind, field("numbers"));
    if (index < 0 && !e.cells.length && !globals.includes(e.kind)) changeTool(e.kind, e);
    else addElement(e, index);
  } catch (err) {
    warn((err as Error).message);
  }
});
document.addEventListener("input", (event) => {
  const el = event.target as HTMLInputElement;
  if (el.id === "find") renderToolList(el.value);
  if (el.id === "catalog-search") {
    get("catalog").innerHTML = catalog(p, el.value.trim());
    modal.scrollTop = 0;
  }
});
document.addEventListener("change", (event) => {
  const el = event.target as HTMLInputElement;
  if (el.id === "move-mode") showMoves(el.value, moveCell);
  if (el.id === "move-house") {
    const m = moves[moveIndex];
    const witness = m?.justifications?.[+el.value];
    if (witness) {
      Object.assign(m, witness);
      renderRight();
      renderBoard();
    }
  }
  if (el.id === "logic-fog") {
    respectFog = el.checked;
    act("reset-logic");
  }
  if (el.id === "logic-whole") logicOptions.wholeTechnique = el.checked;
  if (el.id === "logic-chains") {
    logicOptions.chains = el.checked;
    logical();
  }
  if (el.id === "logic-budget") logicOptions.budget = Number(el.value);
  if (el.dataset.pref && Object.hasOwn(preferences, el.dataset.pref)) {
    preferences[el.dataset.pref as keyof typeof preferences] = el.checked;
    savePreferences();
    renderLeft();
    renderBoard();
  }
  if (el.id === "either-dot-color" && !play) {
    commit((q) => {
      q.eitherDotColor = el.checked;
    });
    const scroll = modal.scrollTop;
    dialog(library("global", p));
    input("either-dot-color").focus({ preventScroll: true });
    modal.scrollTop = scroll;
  }
  if (el.id === "center-restriction" && !play)
    commit((q) => {
      q.centerHints = !el.checked;
    });
  if (el.id === "region") region = Number(el.value) - 1;
  if (el.id === "scan-kind")
    get("scan-fields").innerHTML = scanFields(
      el.value.startsWith("@") ? "custom" : (el.value as Kind),
      p.n,
      el.value === "@draft"
        ? template
        : el.value.startsWith("@")
          ? p.elements[Number(el.value.slice(1))]
          : template?.kind === el.value
            ? template
            : undefined,
    );
  if (el.id === "import" && el.files?.[0]) {
    void el.files[0]
      .text()
      .then((raw) => create(validate(JSON.parse(raw))))
      .catch(() => warn("Could not read this Pencilshire file."));
    el.value = "";
  }
});
function gridPoint(event: PointerEvent) {
  const r = svg.getBoundingClientRect();
  const { padding, scale } = extent();
  const x = ((event.clientX - r.left) / r.width) * scale - padding;
  const y = ((event.clientY - r.top) / r.height) * scale - padding;
  return { x, y, i: x >= 0 && x < p.n && y >= 0 && y < p.n ? Math.floor(y) * p.n + Math.floor(x) : -1 };
}
function markerTool() {
  return (
    !play &&
    !fogPreview &&
    panel === "home" &&
    (isStamp(template?.recipe) ||
      tool === "dot" ||
      tool === "xv" ||
      tool === "less" ||
      tool === "difference" ||
      tool === "ratio")
  );
}

function eraseAt(event: PointerEvent) {
  const { x, y, i } = gridPoint(event);
  if (i < 0 || play || fogPreview || panel !== "home") return;
  if (painting()) {
    paintCells([i], 0);
    return;
  }
  const edge = edgeAt(p.n, x, y);
  const family = template && markerFamily(template);
  if (edge && family && markerTool() && !hidden.has("undecided") && isUndecided(p, family, edge)) {
    selected = [];
    commit((q) => { q.undecided = settleEdge(q, family, edge).undecided; });
    return;
  }
  if (edge && template && isStamp(template.recipe) && onEdge(template, edge) && !hidden.has("recipe")) {
    stamp(template, edge);
    return;
  }
  const index =
    isKind(tool) && !hidden.has(activeKey())
      ? edges.includes(tool) && edge
        ? markerIndex(p.elements, tool, edge)
        : p.elements.findLastIndex((e) => e.kind === tool && e.cells.includes(i))
      : -1;
  if (index >= 0 && !hidden.has(toolKey(p.elements[index].kind, p.elements[index]))) {
    selected = [];
    commit((q) => q.elements.splice(index, 1));
  } else if (tool === "given" && p.givens[i])
    commit((q) => {
      q.givens[i] = 0;
    });
}
svg.addEventListener("contextmenu", (e) => {
  if (!play && panel === "home") e.preventDefault();
});
svg.addEventListener("pointerleave", () => {
  if (!hoverEdge || pointer !== undefined) return;
  hoverEdge = undefined;
  renderBoard();
});
// Chromium can retarget a touch click to a control in the dialog opened
// by that same board gesture. A new press or a keyboard click is valid.
let boardTouch = false;
document.addEventListener("pointerdown", (event) => {
  boardTouch = event.pointerType === "touch" && svg.contains(event.target as Node);
}, true);
modal.addEventListener("click", (event) => {
  if (!boardTouch || !event.detail) return;
  boardTouch = false;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
// A modal receives pointer presses on its backdrop. While entering a new
// sum beside the board, the next stroke also accepts the typed value.
modal.addEventListener("pointerdown", (e) => {
  if (e.target !== modal || !e.isPrimary || e.button !== 0 || isPhone()) return;
  const form = modal.querySelector<HTMLFormElement>("form.new-sum");
  if (!form || gridPoint(e).i < 0) return;
  const view = get("viewport").getBoundingClientRect();
  if (e.clientX < view.left || e.clientX >= view.right || e.clientY < view.top || e.clientY >= view.bottom)
    return;
  e.preventDefault();
  form.requestSubmit();
  if (modal.open) return;
  closeEditor?.();
  closeEditor = undefined;
  edit = undefined;
  beginStroke(e);
});
svg.addEventListener("pointerdown", beginStroke);
function beginStroke(e: PointerEvent) {
  if (pointer !== undefined) return;
  if (e.button === 2) {
    eraseAt(e);
    return;
  }
  if (e.button !== 0) return;
  const { x, y, i } = gridPoint(e);
  if (i < 0 && p.exterior && !outsideTool()) {
    const id = spot(p.n, Math.floor(y), Math.floor(x));
    if (!p.exterior.cells.some((c) => c.id === id)) return;
    e.preventDefault();
    if (panel === "logic") {
      if (guide) return;
      showMoves(moveMode, moveCell === id ? -1 : id);
      return;
    }
    if (play || showCandidates || panel === "frequency") {
      if (painting()) {
        layoutInk = false;
        toolbar();
      }
      selected = [id];
      svg.focus({ preventScroll: true });
      renderBoard();
      if (panel === "frequency") renderRight();
    } else if (panel === "home") openExterior(id);
    return;
  }
  if (i < 0 && outsideTool() && !diagonalTool()) {
    const n = p.n,
      c = Math.floor(x),
      r = Math.floor(y);
    const cell =
      c >= 0 && c < n ? (r < 0 ? c : (n - 1) * n + c) : r >= 0 && r < n ? r * n + (c < 0 ? 0 : n - 1) : -1;
    if (cell >= 0) {
      e.preventDefault();
      const second = cell + (r < 0 ? n : r >= n ? -n : c < 0 ? 1 : -1);
      const existing = outsideIndex(cell, second);
      if (existing >= 0) editElement(p.elements[existing], existing);
      else finish([cell, second]);
    }
    return;
  }
  if (i < 0) return;
  if (isPhone() && get("left").classList.contains("open")) {
    drawer();
    return;
  }
  // Suppress the synthetic mouse down after a tap. It can move focus from
  // a newly opened clue input to the dialog backdrop.
  e.preventDefault();
  svg.focus({ preventScroll: true });
  pointer = e.pointerId;
  svg.setPointerCapture(pointer);
  added = e.shiftKey || e.ctrlKey || e.metaKey;
  pressedEdge = hoverEdge = markerTool() && !added && !selected.length ? edgeAt(p.n, x, y) : undefined;
  drag = [i];
  if (added) drag = drawingMachine() ? [...selected, i].slice(0, maxVisits) : [...new Set([...selected, i])];
  renderBoard();
}
svg.addEventListener("pointermove", (e) => {
  const { x, y, i } = gridPoint(e);
  if (pointer === undefined && e.pointerType === "mouse" && markerTool() && !selected.length) {
    const edge = edgeAt(p.n, x, y);
    if (hoverEdge?.[0] !== edge?.[0] || hoverEdge?.[1] !== edge?.[1]) {
      hoverEdge = edge;
      renderBoard();
    }
    return;
  }
  if (e.pointerId !== pointer) return;
  if (pressedEdge && (i < 0 || !pressedEdge.includes(i))) pressedEdge = hoverEdge = undefined;
  if (i < 0 || drag.at(-1) === i) return;
  const revisit = drawingMachine();
  const sum = sumPath();
  if (sum && drag.length >= 4 && drag.at(-1) === drag[0]) drag.pop();
  if (sum && drag.length >= 3 && drag[0] === i) drag.push(i);
  else if (drag.at(-2) === i) drag.pop();
  else if (revisit || !drag.includes(i)) {
    const extend = (cell: number) => {
      if (revisit && drag.at(-2) === cell) drag.pop();
      else if (revisit ? drag.length < maxVisits : !drag.includes(cell)) drag.push(cell);
    };
    // Fast pointer movement can skip several cells between input events.
    const from = drag.at(-1)!;
    const dy = Math.floor(i / p.n) - Math.floor(from / p.n),
      dx = (i % p.n) - (from % p.n);
    if (!dx || !dy || Math.abs(dy) === Math.abs(dx)) {
      const step = Math.sign(dy) * p.n + Math.sign(dx);
      for (let j = from + step; j !== i; j += step) extend(j);
    }
    extend(i);
  }
  renderBoard();
});
svg.addEventListener("pointerup", (e) => {
  if (e.pointerId !== pointer) return;
  const cells = pressedEdge ?? drag;
  const cycle = pressedEdge && tool === "less" && !template?.library;
  pressedEdge = hoverEdge = undefined;
  pointer = undefined;
  drag = [];
  if (added) {
    selected = cells;
    renderBoard();
    return;
  }
  try {
    if (cycle) {
      const edge: Edge = [cells[0], cells[1]];
      const next = (edgeValue(p, "less", edge) + 1) % 3;
      commit((q) => { q.elements = editEdge(q, "less", edge, next).elements; });
      return;
    }
    const { x, y } = gridPoint(e);
    pick(cells, edgeAt(p.n, x, y));
  } catch (err) {
    warn((err as Error).message);
  }
});
svg.addEventListener("lostpointercapture", (e) => {
  if (e.pointerId === pointer) {
    pointer = undefined;
    pressedEdge = hoverEdge = undefined;
    drag = [];
    renderBoard();
  }
});

document.addEventListener("keydown", (e) => {
  let key = e.key.toLowerCase();
  if (e.isComposing) return;
  if (
    e.target instanceof HTMLInputElement &&
    ["find", "catalog-search"].includes(e.target.id) &&
    (key === "arrowdown" || key === "arrowup" || key === "enter")
  ) {
    const list = get(e.target.id === "find" ? "tools" : "catalog");
    const options = Array.from(list.querySelectorAll("button"));
    if (!options.length) return;
    e.preventDefault();
    const current = options.findIndex((b) => b.classList.contains("matched"));
    if (key === "enter") {
      options[Math.max(current, 0)].click();
      return;
    }
    const next =
      current < 0
        ? key === "arrowdown"
          ? 0
          : options.length - 1
        : (current + (key === "arrowdown" ? 1 : -1) + options.length) % options.length;
    for (const b of options) b.classList.toggle("matched", b === options[next]);
    options[next].scrollIntoView({ block: "nearest" });
    return;
  }
  if (modal.open) return;
  if (
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLSelectElement ||
    e.target instanceof HTMLTextAreaElement
  ) {
    if (e.target.id === "find") {
      if (key === "escape") {
        renderLeft();
        drawer();
        svg.focus();
      }
    }
    return;
  }
  const writing = play || tool === "given";
  const mod = e.ctrlKey || e.metaKey;
  if (
    pure() &&
    !mod &&
    !e.altKey &&
    !key.startsWith("arrow") &&
    !["escape", "backspace", "delete", "0", "1", "2", "3", "g"].includes(key)
  )
    return;
  if (wideFill(p) && writing && !e.altKey && !mod && (key === "+" || key === "=")) {
    e.preventDefault();
    enterSize();
    return;
  }
  if (writing && !e.altKey) {
    const numeric = e.code.match(/^(?:Numpad|Digit)([0-9])$/)?.[1] ?? (/^[0-9]$/.test(key) ? key : undefined);
    if ((mod || e.shiftKey) && (numeric !== undefined || key === "delete" || key === "backspace")) {
      e.preventDefault();
      const d = Number(numeric ?? 0);
      if (d <= valueCount(p)) enter(d, mod ? "center" : "corner");
      return;
    }
    if (mod && key === "a") {
      e.preventDefault();
      selected = e.shiftKey ? [] : range(p.n * p.n);
      renderBoard();
      return;
    }
  }
  if (mod) {
    if (key === "z" || key === "y") {
      e.preventDefault();
      history(e.shiftKey || key === "y");
    }
    if (!writing || (!key.startsWith("arrow") && key !== " ")) return;
  }
  if (!mod && !e.altKey && (key === "z" || key === "x" || (key === "c" && p.n < 12))) {
    e.preventDefault();
    act("ink:" + (key === "z" ? "digit" : key === "x" ? "corner" : "center"));
    return;
  }
  if (e.altKey) return;
  if (preferences.wasd && (key === "w" || key === "a" || key === "s" || key === "d")) {
    key = { w: "arrowup", a: "arrowleft", s: "arrowdown", d: "arrowright" }[key];
  }
  if (
    writing &&
    (key === "pageup" ||
      key === "pagedown" ||
      (preferences.space && (key === " " || e.code === "NumpadEnter"))) &&
    !(e.target instanceof HTMLButtonElement)
  ) {
    e.preventDefault();
    const modes = ["digit", "corner", "center"];
    if (!e.repeat) act("ink:" + modes[(modes.indexOf(ink) + (key === "pageup" || mod ? 2 : 1)) % 3]);
    return;
  }
  if (key === "escape") {
    if (pointer !== undefined) {
      if (svg.hasPointerCapture(pointer)) svg.releasePointerCapture(pointer);
      pointer = undefined;
      drag = [];
      pressedEdge = hoverEdge = undefined;
      renderBoard();
      return;
    }
    if (panel !== "home" || fogPreview) back();
    else if (get("left").classList.contains("open") || get("right").classList.contains("open")) drawer();
    else if (selected.length) {
      selected = [];
      renderBoard();
    } else if (!play) changeTool("given");
    return;
  }
  if (key === "/" && !play) {
    e.preventDefault();
    drawer("left");
    input("find").focus();
    return;
  }
  if (key === "enter" && e.target instanceof HTMLButtonElement) return;
  if (key === "enter" && !play) {
    finish();
    return;
  }
  if (key.startsWith("arrow")) {
    e.preventDefault();
    const i = selected.at(-1) ?? 0,
      n = p.n;
    if (play && p.exterior && !painting()) {
      const [r, c] = locationOf(n, i);
      const id = spot(
        n,
        r + Number(key === "arrowdown") - Number(key === "arrowup"),
        c + Number(key === "arrowright") - Number(key === "arrowleft"),
      );
      if (i >= n * n || p.exterior.cells.some((cell) => cell.id === id)) {
        if (id >= 0 && (id < n * n || p.exterior.cells.some((cell) => cell.id === id))) selected = [id];
        renderBoard();
        return;
      }
    }
    const next =
      key === "arrowup"
        ? (i + n * n - n) % (n * n)
        : key === "arrowdown"
          ? (i + n) % (n * n)
          : i - (i % n) + (((i % n) + (key === "arrowright" ? 1 : n - 1)) % n);
    selected = !selected.length
      ? [0]
      : e.shiftKey || mod
        ? drawingMachine()
          ? [...selected, next].slice(0, maxVisits)
          : [...selected.filter((i) => i !== next), next]
        : [next];
    renderBoard();
    if (panel === "frequency") renderRight();
    return;
  }
  if (key === "backspace" || key === "delete" || key === "0") {
    e.preventDefault();
    if (key === "backspace" && drawingMachine() && selected.length) {
      act("undo-visit");
      return;
    }
    enter(0);
    return;
  }
  if (/^[1-9a-g]$/.test(key) && parseInt(key, 17) <= valueCount(p)) {
    enter(parseInt(key, 17));
    return;
  }
  if (!play) {
    const k = ["given", "erase", "select", ...markerKeys, ...constraints, "cosmetics", "fog", "grid"].find(
      (k) => shortcut(k)?.toLowerCase() === key,
    );
    if (k) selectTool(k);
  }
});
function openLayout() {
  const kind = location.hash.slice(1);
  if (["types", "creek", "cross-creek", "hybrid-creek"].includes(kind) && !modal.open && !play) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    return selectTool(kind);
  }
  if ((kind === "skyscrapers" || kind === "tomtom") && !modal.open && !play) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    selectTool("grid");
    input("layout").value = kind;
    input("size").value = "6";
    return;
  }
  if (kind === "puzzlink" && !modal.open && !play) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    return pastePuzzle();
  }
  if (kind === "penpa" && !modal.open && !play) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    return importPenpa();
  }
  if (kind === "full-rank" && !modal.open && !play && !pure() && !p.fill) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    selectTool("fullRank");
    return;
  }
  if (kind === "answer-groups" && !modal.open && !play) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    act("answer-groups");
    return;
  }
  if (kind === "draft-markers" && !modal.open && !play) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    editDrafts();
    return;
  }
  if (["answers", "connected", "balance", "return-line", "star-digits", "coloring", "bands", "intersections", "hints", "identity", "deduction"].includes(kind) && !modal.open && !play) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    const index = settingExamples.findIndex((e) => e.tool === kind);
    const example = settingExamples[index];
    dialog(heading(example.name, "dismiss") + `<p class="help">${example.prompt}</p>` +
      button("example:" + index, "Open editable example", "plus", "primary full"));
    return;
  }
  if (kind === "examples" && !modal.open && !play) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    exampleDialog();
    return;
  }
  if (kind === "techniques" && !modal.open && canTest(p)) {
    window.history.replaceState(window.history.state, "", location.href.split("#")[0]);
    act("technique");
    return;
  }
  if (kind === "logic" && !modal.open && !pure() && !p.fill) {
    logical();
    return;
  }
  if (
    (kind === "intentions" ||
      kind === "suggest" ||
      kind === "review" ||
      kind === "ambiguous" ||
      kind === "fog" ||
      kind === "counting" ||
      kind === "grow" ||
      kind === "broken" ||
      kind === "same" ||
      kind === "signed" ||
      kind === "connect" ||
      kind === "linked" ||
      kind === "library" ||
      ["grids", "samurai", "hex", "overlap", "deconstruction", "doppelganger"].includes(kind) ||
      usesFrame(kind) ||
      kind === "escape" ||
      kind === "chaos" ||
      kind === "fill" ||
      kind === "one-up" ||
      kind === "simple-loop" ||
      kind === "route" ||
      kind === "nonogram" || Object.hasOwn(fieldTitles, kind)) &&
    !modal.open &&
    !play
  )
    selectTool(kind);
}
window.addEventListener("hashchange", () => {
  openLayout();
  renderLeft();
  if (location.hash === "#shading" && !modal.open && !play) selectTool("shading");
  if (location.hash === "#groups" && !modal.open && !play) selectTool("group");
  if (location.hash === "#visual") openVisual();
  if (location.hash === "#builder" && !modal.open && !play) selectTool("recipe");
});
render();
check();
openLayout();
if (location.hash === "#visual") openVisual();
if (location.hash === "#shading") selectTool("shading");
if (location.hash === "#groups") selectTool("group");
if (location.hash === "#builder") selectTool("recipe");
