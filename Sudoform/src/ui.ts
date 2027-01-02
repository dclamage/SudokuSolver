import { operators } from "./tomtom.js";
import { canTest } from "./deduction.js";
import { paletteRules } from "./rule-discovery.js";
import { itemKey } from "./library-item.js";
import { openCount } from "./undecided.js";
import { movable, isRigid } from "./impact.js";
import { boardSpan } from "./fog.js";
import { squareName } from "./exterior.js";
import type { BypassOptions } from "./bypass.js";
import { hasDigits } from "./route.js";
import { fieldTitle, fieldTitles } from "./fields.js";
import { isGlobal, isStamp, needsDots, outsideRecipe } from "./recipe.js";
import { icon, escapeHtml as esc } from "./icons.js";
import {
  type Puzzle,
  type ElementSpec,
  type Kind,
  cosmetics,
  edges,
  enabled,
  fog,
  globals,
  isKind,
  isLineDefinition,
  negatives,
  negativeValues,
  kinds,
  minCells,
  defaultGap,
  nameOf,
  ruleFor,
  outside,
  hasValueChoices,
  physical,
  range,
  rc,
  singles,
  symbol,
  tools,
} from "./model.js";
import { categories, isMarker, markers, mainGlobals, markerKeys, matchingTools, toolKey } from "./editing.js";
import { stroke, visibleCells } from "./scene.js";
import { describe, revealedBy, type Move, type Position, type trace } from "./logic.js";
import { inspectLabel, labelList } from "./label-logic.js";
import { digitList } from "./color-facts.js";
import { groupLegend } from "./group-controls.js";
import type { Search } from "./engine.js";
import type { Impact } from "./impact.js";

export const button = (action: string, label: string, glyph = "", css = "btn", attrs = "") =>
  `<button type="button" data-do="${action}" class="${css}" ${attrs}>${glyph ? icon(glyph) : ""}${label}</button>`;
export const ib = (action: string, title: string, glyph = action, css = "", disabled = false) =>
  button(
    action,
    "",
    glyph,
    css,
    `aria-label="${esc(title)}" title="${esc(title)}" ${disabled ? "disabled" : ""}`,
  );
export const heading = (title: string, close = "back") =>
  `<div class="spread panel-heading"><h2>${esc(title)}</h2>${ib(close, "Close", "close")}</div>`;
export const options = (values: (string | number)[], selected: string | number = values[0]) =>
  values.map((v) => `<option ${v === selected ? "selected" : ""}>${esc(v)}</option>`).join("");
export const selectKind = (list: Kind[], chosen?: Kind) =>
  list.map((k) => `<option value="${k}" ${k === chosen ? "selected" : ""}>${tools[k][0]}</option>`).join("");
export const defaults: Record<string, [string, string]> = {
  intentions: ["Intentions", ""],
  ten: ["Ten Lines", ""],
  same: ["Same values", ""],
  broken: ["Broken arrows", ""],
  library: ["Rule library", ""],
  ambiguous: ["Ambiguous line", ""],
  review: ["Review clues", ""],
  suggest: ["Find clues", ""],
  grids: ["Custom grids", ""],
  doppelganger: ["Doppelganger", ""],
  signed: ["Signed sum", ""],
  connect: ["Connected values", ""],
  runs: ["Masked One Up", ""],
  rooms: ["Number rooms", ""],
  kakuro: ["Kakuro", ""],
  kakuru: ["Kakuru", ""],
  loops: ["Paired loops", ""],
  masyu:["Masyu",""],
  yajilin:["Yajilin",""],
  slitherlink:["Slitherlink",""],
  fill: ["Fillomino", ""],
  "one-up": ["One Up", ""],
  "simple-loop": ["Simple Loop", ""],
  escape: ["Escape the Grid", ""],
  chaos: ["Chaos Construction", ""],
  route: ["Paths & loops", ""],
  nonogram: ["Nonogram", ""],
  streams: [fieldTitles.streams, ""],
  aqre: [fieldTitles.aqre, ""],
  lits: [fieldTitles.lits, ""],
  snake: [fieldTitles.snake, ""],
  ships: [fieldTitles.ships, ""],
  park: [fieldTitles.park, ""],
  stars: [fieldTitles.stars, ""],
  cave: [fieldTitles.cave,""],
  kuromasu: [fieldTitles.kuromasu,""],
  mines: [fieldTitles.mines, ""],
  kurotto: [fieldTitles.kurotto, ""],
  nurikabe: [fieldTitles.nurikabe, ""],
  tapa: [fieldTitles.tapa, ""],
  yin: [fieldTitles.yin, ""],
  template: [fieldTitles.template, ""],
  given: ["Digits", "D"],
  select: ["Select", "V"],
  erase: ["Erase", "E"],
  region: ["Edit regions", ""],
  more: ["All constraints", ""],
  cosmetics: ["Cosmetics", ""],
  fog: ["Fog of war", "F"],
  grid: ["Grid settings", "G"],
};
export const titleFor = (k: string) =>
  isMarker(k) ? markers[k].title : isKind(k) ? tools[k][0] : defaults[k][0];
export const shortcut = (k: string) =>
  isMarker(k) ? markers[k].key : isKind(k) ? tools[k][3] : defaults[k][1];
export const switcher = (label: string, action: string, on: boolean, glyph = "", css = "control") =>
  button(
    action,
    `${label}<span class="toggle ${on ? "on" : ""}"></span>`,
    glyph,
    css + (on ? " on" : ""),
    `role="switch" aria-checked="${on}"`,
  );
export const constraints = kinds.filter(physical);
export const scannable = constraints.filter(
  (k) =>
    !["recipe", "linked", "group", "values", "shading"].includes(k) &&
    !globals.includes(k) &&
    !isLineDefinition(k),
);
export const toolButton = (k: string, active?: string, compact = false) => {
  const key = shortcut(k);
  const title = titleFor(k);
  const hint = isMarker(k) ? markers[k].hint : isKind(k) ? tools[k][1] : title;
  return button(
    "tool:" + k,
    compact
      ? ""
      : `<span>${title}</span>${key ? `<span class="key">${key}</span>` : k === "more" ? icon("right") : ""}`,
    k,
    `tool ${active === k ? "active" : ""}`,
    `aria-label="${title}" title="${esc(compact ? title : hint)}${key ? " (" + key + ")" : ""}" aria-pressed="${active === k}"`,
  );
};

function toggleRule(p: Puzzle, k: Kind) {
  const enabled = p.elements.find((e) => e.kind === k);
  const on = !!enabled;
  const label = tools[k][0];
  return button(
    "tool:" + k,
    `<span class="tick">${on ? icon("check") : ""}</span><span>${label}</span>`,
    "",
    "tool toggle-rule" + (on ? " enabled" : ""),
    `role="checkbox" aria-checked="${on}" title="${negatives.includes(k) ? esc(ruleFor(enabled ?? { kind: k, cells: [] }, p)) : tools[k][1]}"`,
  );
}

const fieldSearch: Record<string, string> = {
  grids: "hexagon overlap samurai axial cutout irregular deconstruction rectangle",
  chaos: "unknown regions borders jigsaw construction",
  fill: "",
  "one-up": "walls runs wall pairs",
  runs: "walls runs rectangular cutout",
  rooms: "cojun ripple effect meander suguru regions order paint",
  kakuro: "split cross sums across down totals",
  kakuru: "neighbor sums blocks totals",
  "simple-loop": "blocks pairs repair",
  loops: "border loop center portals",
  masyu: "black white pearls loop center",
  yajilin: "arrows shading loop yajirin",
  slitherlink: "loop edge border counts",
  nonogram: "picture picross nonograms shading runs paint",
  streams: "wildcard nonogram shading runs",
  template: "creek cross count puzzle types custom create discover remix templates",
  ships: "ships fleet submarine",
  park: "shapes polyomino tetromino pentomino",
  route: "flow rat run maze route",
};
function fieldTools(query = "") {
  const match = query.trim().toLowerCase().replace(/[- ]/g, "");
  return [...new Set([...Object.keys(fieldSearch), ...Object.keys(fieldTitles)])].filter((k) =>
    (defaults[k][0] + " layout " + (fieldSearch[k] ?? "")).toLowerCase().replace(/[- ]/g, "").includes(match),
  );
}

function ruleResults(p: Puzzle, query: string) {
  if (!query.trim() || !hasDigits(p) || p.fill) return "";
  return paletteRules(p.n, query)
    .map((d) => button("library-item:" + itemKey(d),
      `<span>${esc(d.name)}<small>${esc(d.creator ?? "Rule library")} · v${d.revision}</small></span>`,
      "library", "tool rule-result"))
    .join("");
}

export function toolList(p: Puzzle, active: string, query = "") {
  if (query.trim()) {
    const results = [
      ...["library", "ambiguous", "review", "suggest", "doppelganger"].filter((k) =>
        (titleFor(k) + " " + k + (k === "library" ? " saved import export custom definitions" : ""))
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
      ...("intentions goals targets".includes(query.trim().toLowerCase()) ? ["intentions"] : []),
      ...("escape the grid numbered rooms outside playable cells exterior renban".includes(
        query.trim().toLowerCase(),
      )
        ? ["escape"]
        : []),
      ...("signed sum weighted sums pill arrow arithmetic balance totals".includes(query.trim().toLowerCase()) ? ["signed"] : []),
      ...("connected values connectivity area odd even shaded visits".includes(query.trim().toLowerCase()) ? ["connect"] : []),
      ...fieldTools(query),
      ...matchingTools(query),
    ];
    const tools = results
      .map((k) => (isKind(k) && globals.includes(k) ? toggleRule(p, k) : toolButton(k, active)))
      .join("");
    return tools + ruleResults(p, query) || '<p class="help">No matching tools.</p>';
  }
  const rows = (keys: string[], css = "") =>
    `<div class="tool-group ${css}">${keys.map((k) => toolButton(k, active)).join("")}</div>`;
  const enabled = p.elements.filter((e) => globals.includes(e.kind) || isGlobal(e.recipe)).length;
  return (
    (p.oneUp ? button("tool:one-up", "Edit One Up walls", "one-up", "btn full") : "") +
    rows(["given", "select", "erase"], "basics") +
    `<div class="category spread">Constraints ${button("tool:more", "All constraints " + icon("right"), "", "link")}</div>` +
    rows(["thermo", "arrow", "killer", "renban", "whispers", "palindrome"]) +
    rows(markerKeys, "marker-tools") +
    `<hr><div class="category spread">Global rules${enabled ? " (" + enabled + ")" : ""}${button("tool:global", "All rules " + icon("right"), "", "link")}</div>` +
    `<div class="tool-group">${mainGlobals.map((k) => toggleRule(p, k)).join("")}</div><hr>` +
    rows([
      "recipe",
      "linked",
      "signed",
      "connect",
      "group",
      "machine",
      "library",
      "escape",
      "shading",
      "intentions",
      "cosmetics",
      "fog",
      "grid",
    ]) +
    '<hr><div class="category">Puzzle layouts</div>' +
    rows(fieldTools())
  );
}

export function quickTools(active: string) {
  return ["given", "thermo", "arrow", "killer", "white", "black", "erase"]
    .map((k) => toolButton(k, active, true))
    .join("");
}

export function catalog(p: Puzzle, query: string) {
  const keys = categories.flatMap(([, keys]) => keys);
  const matches = matchingTools(query, keys);
  const custom = p.elements.flatMap((e, i) =>
    (isLineDefinition(e.kind) || e.kind === "recipe" || e.group?.shared) &&
    nameOf(e).toLowerCase().includes(query.toLowerCase())
      ? [button((isGlobal(e.recipe) ? "edit:" : "reuse:") + i, esc(nameOf(e)), "custom", "tool")]
      : [],
  );
  const rows = (items: string[]) =>
    items
      .map((k) => {
        if (isKind(k) && globals.includes(k)) return toggleRule(p, k);
        const help = k === "broken" ? "Place loose circles, then draw one arrow per circle. The sums match in any order." :
          k === "same" ? "Match digits and repeats in any order. Draw groups or use existing clues." :
          k === "ten" ? "Draw a path or loop in segments summing to 10." :
          isMarker(k) ? markers[k].hint : isKind(k) ? tools[k][1] : "";
        return button(
          "tool:" + k,
          `<span>${titleFor(k)}<small>${help}</small></span>`,
          k,
          "tool",
          `aria-label="${titleFor(k)}"`,
        );
      })
      .join("");
  const layouts = fieldTools(query);
  const rules = ruleResults(p, query);
  const results =
    (custom.length ? `<h3>Reuse from this puzzle</h3><div class="library">${custom.join("")}</div>` : "") +
    (query
      ? `<div class="library">${rows(matches)}</div>`
      : categories
          .map(([group, items]) => `<h3>${group}</h3><div class="library">${rows(items)}</div>`)
          .join("")) +
    (rules ? `<h3>Rule library</h3><div class="library">${rules}</div>` : "") +
    (layouts.length ? `<h3>Puzzle layouts</h3><div class="library">${rows(layouts)}</div>` : "");
  return matches.length || custom.length || layouts.length || rules
    ? results
    : '<p class="help">No matching constraints.</p>';
}

export function library(type: string, p: Puzzle) {
  if (type === "more")
    return `<div class="catalog-head">${heading("All constraints", "dismiss")}${button("tool:group", "Combine clues", "group", "link")}${button("visual", "Visual rule · Combine tests", "machine", "link")}<div class="search">${icon("search")}<input id="catalog-search" type="search" placeholder="Search constraints" aria-label="Search constraints"></div></div><div id="catalog">${catalog(p, "")}</div>`;
  if (type === "global")
    return (
      heading("Global rules", "dismiss") +
      `<div class="spread"><h3>Custom rules</h3>${button("new-recipe:flat", "Build global", "recipe", "btn")}</div>
      ${p.elements.map((e, i) => (isGlobal(e.recipe) || (isStamp(e.recipe) && e.recipe.negative) ? button("edit:" + i, esc(nameOf(e)) + " · Edit", "recipe", "tool") : "")).join("")}
      <div class="spread"><h3>Negative constraints</h3>${hasDigits(p) && !p.fill ? button("draft-markers", "Draft markers", "", "btn") : ""}</div>
      <label class="flex dot-exception"><input type="checkbox" id="either-dot-color" aria-describedby="dot-example" ${p.eitherDotColor !== false ? "checked" : ""}>Either dot color covers ratios and differences</label>
      <p class="help" id="dot-example">${
        p.eitherDotColor !== false
          ? "A 1–2 pair can have just a white or a black dot, even with both negative rules on."
          : "Only black dots cover ratios and only white dots cover differences. With both default rules on, one dot cannot cover 1–2."
      }</p>
      <div class="negative-rules">${negatives
        .map((k) => {
          const i = p.elements.findIndex((e) => e.kind === k);
          return `<div class="spread">${toggleRule(p, k)}${button(i < 0 ? "configure:" + k : "edit:" + i, negativeValues(p.elements[i] ?? { kind: k, cells: [] }).join(", ") + " " + icon("set"), "", "btn", `title="Edit ${tools[k][0]} values"`)}</div>`;
        })
        .join(
          "",
        )}</div><p class="help">Numbered dots follow their color. XV is separate. Nonconsecutive applies on every edge.</p><hr><h3>Other rules</h3><div id="globals">${globals
        .filter((k) => !negatives.includes(k))
        .map((k) => toggleRule(p, k))
        .join("")}</div>`
    );
  const keys = type === "fog" ? fog : cosmetics;
  return (
    heading(titleFor(type), "dismiss") +
    (type === "fog"
      ? '<p class="help">Paint starting lights. Each correct entry clears its neighborhood until you add explicit reveal links.</p>'
      : "") +
    `<div class="library">${keys.map((k) => toolButton(k)).join("")}</div>`
  );
}

export function settings(p: Puzzle) {
  return (
    heading("Grid settings", "dismiss") +
    `<div class="stack">
    ${button("tool:types", "Browse or create puzzle types", "template")}
    <div class="pair"><label id="square-size">Grid size<select id="size">${options(
      range(13).map((i) => i + 4),
      p.n,
    )}</select></label>
    <label>Grid rules<select id="layout"><option>Standard boxes</option><option>Latin square</option><option value="tomtom">TomTom</option><option value="skyscrapers">Skyscrapers</option><option value="partial">Partial jigsaw</option><option>Free digits</option><option value="chaos">Chaos Construction</option><option value="loop">Loop</option><option value="simple-loop">Simple Loop</option><option value="fill">Fillomino</option><option value="one-up">One Up</option><option value="kakuro">Kakuro</option><option value="kakuru">Kakuru</option><option value="rooms">Number rooms (Cojun, Ripple Effect, Meander)</option><option value="runs">Masked One Up</option><option value="masyu">Masyu</option><option value="yajilin">Yajilin</option><option value="slitherlink">Slitherlink</option><option value="loops">Paired loops</option><option value="nonogram">Nonogram</option><option value="streams">Cross the Streams</option><option value="aqre">Aqre</option><option value="lits">LITS</option><option value="snake">Snake Egg</option><option value="stars">Star Battle</option><option value="ships">Battleships</option><option value="park">Statue Park</option><option value="cave">Cave</option><option value="kuromasu">Kuromasu</option><option value="mines">Minesweeper</option><option value="kurotto">Kurotto</option><option value="nurikabe">Nurikabe</option><option value="tapa">Tapa</option><option value="yin">Yin-Yang</option><option value="samurai">Samurai</option><option value="doppelganger">Doppelganger</option><option value="deconstruction">Deconstruction</option><option value="overlap">Two boards</option><option value="hex">Hexagon</option><option value="rectangle">Rectangle</option><option value="square">Cutout</option></select></label></div>
    <div class="pair" id="frame-size" hidden>
      <label>Width<select id="frame-width">${options(range(15).map((i) => i + 2), 6)}</select></label>
      <label>Height<select id="frame-height">${options(range(15).map((i) => i + 2), 4)}</select></label>
    </div>
    <label id="given-string">Given string (optional)<textarea id="givens" placeholder="Use . or 0 for empty cells"></textarea></label>
    ${button("new", "Create new puzzle", "plus", "primary")}
    <hr>${
      p.fill
        ? button("tool:fill", "Fillomino settings", "fill")
        : !hasDigits(p)
          ? `<h3>Current grid</h3>${p.field ? button("tool:" + p.field.kind, "Edit " + fieldTitle(p.field), p.field.kind) : ""}${button("tool:route", p.route ? "Edit route" : "Add route", "route")}`
          : `<h3>Current grid · use each digit once</h3>
    <div class="flex">${(["rows", "columns", "regions"] as const)
      .filter((key) => key !== "regions" || !p.chaos)
      .map(
        (key) =>
          `<label class="flex"><input type="checkbox" id="house-${key}" ${enabled(p)[key] ? "checked" : ""}>${key[0].toUpperCase() + key.slice(1)}</label>`,
      )
      .join("")}</div>
    <p class="help">${p.chaos ? "The solver builds connected regions. Each contains every digit once." : `Uncheck all three to allow repeats. Drawn regions stay available to clues. Region uniqueness requires ${p.n} cells per region.`}</p>
    ${button("apply-houses", "Apply grid rules", "check")}`
    }
    ${p.oneUp ? button("tool:one-up", "Edit One Up walls", "one-up") : ""}
    ${p.chaos || p.fill ? "" : button("tool:region", "Edit regions", "grid")}${hasDigits(p) && !p.fill ? button("tool:grow", "Grow extra region", "unique") : ""}${!hasDigits(p) || p.fill ? "" : button("tool:chaos", p.chaos ? "Edit unknown regions" : "Chaos Construction", "chaos")}${button("clear", p.field && !p.field.digits ? "Clear clues and artwork" : "Clear digits and elements", "erase", "btn danger")}
    </div>`
  );
}

export function parameterFields(e: ElementSpec, n: number) {
  const k = e.kind;
  if (negatives.includes(k))
    return `<label>Forbidden ${k === "negativeXV" ? "sums" : k === "negativeRatio" ? "ratios" : "differences"} on unmarked edges<input id="numbers" required value="${negativeValues(e).join(", ")}"></label><p class="help">Separate multiple values with commas. ${k === "negativeXV" ? "Use 10 for X, 5 for V, or both." : "Choose which dot colors count in Global rules."}</p>`;
  if (k === "sky")
    return `<label>Visible buildings<input required id="value" type="number" min="1" max="${n}" value="${e.value ?? ""}"></label>`;
  if (k === "hiddenSky")
    return `<label>First hidden height<input required id="value" type="number" min="1" max="${n}" value="${e.value ?? ""}"></label>`;
  if (k === "fullRank")
    return `<label>Rank (1–${4 * n})<input required id="value" type="number" min="1" max="${4 * n}" value="${e.value ?? ""}"></label>`;
  if (outside.includes(k))
    return `<label>Clue<input required id="value" type="number" min="${k === "sandwich" ? 0 : 1}" max="${n * n}" value="${e.value ?? ""}"></label>`;
  if (k === "tomtom")
    return `<label>Result<input ${e.value === undefined && (e.label === "?" || e.label === "") ? 'placeholder="' + (e.label || "Blank") + '"' : "required"} id="value" type="number" inputmode="numeric" min="${-n*n*n}" max="${Number.MAX_SAFE_INTEGER}" value="${e.value??""}"></label><label>Operation<select id="operation"><option value="">Hidden</option>${Object.entries(operators).map(([op,label])=>`<option value="${op}" ${e.operation===op?"selected":""}>${label}</option>`).join("")}</select></label>`;
  if (k === "rellik")
    return `<label>Forbidden sum<input required id="value" type="number" min="1" max="${n * n * n}" value="${e.value ?? ""}"></label>`;
  if (k === "lunchbox")
    return `<label>Sum between extremes<input required id="value" type="number" min="0" max="${n * n}" value="${e.value ?? ""}"></label>`;
  if (k === "whispers" || k === "lockout")
    return `<label>${k === "lockout" ? "Minimum difference between diamonds" : "Minimum difference"}<input required id="value" type="number" min="1" max="${n - 1}" value="${e.value ?? defaultGap(k, n)}"></label>`;
  if (k === "killer" || k === "sum")
    return `<label>Sum<input required id="value" type="number" min="1" max="${n * n * n}" value="${e.value ?? ""}"></label>`;
  if (k === "values")
    return `<label>Digits (comma-separated)<input id="numbers" required value="${e.numbers?.join(", ") ?? ""}" placeholder="1, 3, 5"></label>`;
  if (k === "quad" || k === "multi")
    return `<label>${k === "quad" ? "Required digits" : "Allowed totals"} (comma-separated)<input id="numbers" required maxlength="80" value="${e.numbers?.join(", ") ?? ""}" placeholder="${k === "quad" ? "1, 2, 3" : "6, 8"}"></label>`;
  if (k === "distance" || k === "ratio" || k === "difference")
    return `<label>${k === "distance" ? "Distance" : k === "ratio" ? "Ratio" : "Difference"}<input id="value" required type="number" min="${k === "ratio" ? 2 : 1}" max="${k === "distance" ? n * 2 - 2 : k === "ratio" ? n : n - 1}" value="${e.value ?? (k === "distance" ? 3 : 2)}"></label>`;
  if (k === "text")
    return `<label>Label<input required maxlength="48" id="label" value="${esc(e.label ?? "")}"></label>`;
  if (k === "dot" || k === "xv")
    return `<label>Marker<select id="value">${(k === "dot"
      ? [
          [1, "White · consecutive"],
          [2, "Black · double"],
        ]
      : [
          [10, "X · sum 10"],
          [5, "V · sum 5"],
        ]
    )
      .map(([d, label]) => `<option value="${d}" ${e.value === d ? "selected" : ""}>${label}</option>`)
      .join("")}</select></label>`;
  return "";
}

export function editor(e: ElementSpec, n: number, index: number) {
  const k = e.kind,
    custom = k === "custom",
    useWidth =
      !outside.includes(k) &&
      ![
        "shade",
        "square",
        "circle",
        "odd",
        "even",
        "dot",
        "xv",
        "less",
        "difference",
        "ratio",
        "quad",
        "multi",
        "values",
        "clone",
        "rowIndex",
        "colIndex",
        "boxIndex",
        "min",
        "max",
        "sum",
        "killer",
        "tomtom",
        "rellik",
        "unique",
      ].includes(k);
  const table = e.table ?? range(n).map(() => 0);
  const ray = outside.includes(k) && e.cells.length > 0;
  const suggest = hasValueChoices(k) && e.cells.length > 0;
  const path = ray ? [e.cells[0], e.cells.at(-1)!] : e.cells;
  const color = `<label>Color<input id="color" type="color" value="${e.color ?? tools[k][2]}"></label>`;
  const help = ray && k === "fullRank"
    ? "Rank rows and columns from both ends. The smallest is 1. A clued entry cannot tie."
    : negatives.includes(k) ? "Choose which values must be marked." : tools[k][1];
  return (
    heading(custom ? "Custom line" : tools[k][0], "dismiss") +
    `<form class="stack" id="properties" data-index="${index}">
    <p class="help">${help} ${path.map((i) => rc(i, n)).join(" → ")}</p>
    ${suggest ? `<div class="ov-clue">${parameterFields(e, n)}${color}</div><div id="ov-panel"></div>` : parameterFields(e, n)}
    ${
      k === "pattern"
        ? `<label>Rule name<input required id="label" maxlength="60" value="${esc(e.label ?? "One before two")}"></label>
    <label>Digit pattern<input required id="pattern" maxlength="256" autocapitalize="off" spellcheck="false" value="${esc(e.pattern ?? ".*1.*2.*")}"></label>
    <p class="help">A dot matches any digit. [13] matches 1 or 3. Use (12|34) for alternatives. Follow a test or group with * for any number of repeats, + for at least one or ? for optional. Up to 31 tests.</p>
    <label>Rule shown to solvers<textarea required id="description" maxlength="500">${esc(e.description ?? "Reading from the bulb, a 1 appears before a 2.")}</textarea></label>`
        : ""
    }
    ${
      custom
        ? `<label>Rule name<input required id="label" maxlength="60" value="${esc(e.label ?? "")}"></label>
    ${!e.cells.length ? button("tool:pattern", "Match a whole sequence instead", "more", "btn") + button("tool:machine", "Build a state machine", "machine", "btn") : ""}
    <p class="help">Select allowed pairs. Rows are the digit nearer the bulb, columns the next digit.</p>
    <div class="pair">${button("matrix:less", "Increasing")}${button("matrix:parity", "Opposite parity")}${button("matrix:clear", "Clear")}</div>
    <div class="matrix" style="grid-template-columns:repeat(${n + 1},1fr)"><span></span>${range(n)
      .map((i) => `<center>${symbol(i + 1)}</center>`)
      .join("")}
      ${table
        .map(
          (mask, i) =>
            `<center>${symbol(i + 1)}</center>` +
            range(n)
              .map((j) =>
                button(
                  "togglePair",
                  mask & (1 << j) ? "✓" : "",
                  "",
                  mask & (1 << j) ? "active" : "",
                  `data-pair="${i},${j}" aria-label="${i + 1} then ${j + 1}" aria-pressed="${!!(mask & (1 << j))}"`,
                ),
              )
              .join(""),
        )
        .join("")}
    </div>`
        : ""
    }
    ${
      (!suggest || useWidth) && !globals.includes(k) && !fog.includes(k)
        ? `<div class="pair">${suggest ? "" : color}
      ${useWidth ? `<label>${k === "text" ? "Font size" : "Stroke width"}<input id="width" type="number" min="1" max="48" value="${k === "text" ? (e.width ?? 14) : stroke(e)}"></label>` : ""}</div>`
        : ""
    }
    <div class="pair">${index >= 0 ? button("remove:" + index, "Delete", "trash", "btn danger") : ""}<button class="primary">${index >= 0 ? "Save changes" : e.cells.length || globals.includes(k) ? "Add to grid" : "Use tool"}</button></div>
    ${k === "tomtom" && suggest ? `<details><summary>Save without a result</summary>
      <p class="help">These outlines add no arithmetic rule. Choose a result later by tapping the cage.</p>
      <div class="pair"><button class="btn" formnovalidate data-outline="?">Mark with ?</button><button class="btn" formnovalidate data-outline="">Leave blank</button></div></details>` : ""}
    </form>`
  );
}

export function layers(p: Puzzle, hidden: Set<string>, active: string) {
  const pure = !hasDigits(p);
  const given = p.givens.filter(Boolean).length;
  const marked = p.givenMarks?.center.filter((mask, i) => mask || p.givenMarks!.corner[i]).length ?? 0;
  const kindsUsed = [...new Set(p.elements.map((e) => toolKey(e.kind, e)))];
  return (
    `<div class="spread"><h2>Elements <span class="badge">${p.elements.length + given + marked}</span></h2>${button(pure || p.fill ? "tool:cosmetics" : "tool:more", "Add", "plus", "link")}</div><div class="layer-list">` +
    [...(openCount(p) ? ["undecided"] : []), ...(pure ? [] : ["given"]), ...(marked ? ["givenMarks"] : []), ...kindsUsed]
      .map((k) => {
        const matches = p.elements.filter((e) => toolKey(e.kind, e) === k);
        const count = k === "given" ? given : matches.length;
        const kind = matches[0]?.kind ?? "given";
        const off = hidden.has(k);
        const global = isKind(kind) && globals.includes(kind);
        if (k === "undecided")
          return `<div class="layer-row">${button("draft-markers", `<span>Draft markers</span><small>${openCount(p)}</small>`, "set", "layer")}${ib("visibility:undecided", (off ? "Show" : "Hide") + " draft markers", off ? "hide" : "eye", off ? "off" : "")}</div>`;
        if (k === "givenMarks")
          return `<div class="layer-row">${button("resume-marks", `<span>Given marks</span><small>${marked}</small>`, "center", "layer")}${ib("visibility:givenMarks", (off ? "Show" : "Hide") + " given marks", off ? "hide" : "eye", off ? "off" : "")}</div>`;
        const name = k === "given" ? "Given digits" : titleFor(k);
        return `<div class="layer-row${active === k ? " current" : ""}">${button((global || ["recipe", "linked", "group", "shading"].includes(kind) ? "layer:" : "resume:") + k, `<span class="truncate">${name}</span><small>${global ? "On" : count}</small>`, global ? "global" : k, "layer", `title="${global ? "Manage" : "Use"} ${name}"`)}
        ${k !== "given" && !global ? ib("layer:" + k, "Edit " + name, "details") : ""}
        ${!global || kind === "diag" || kind === "antiDiag" ? ib("visibility:" + k, (off ? "Show " : "Hide ") + name, off ? "hide" : "eye", off ? "off" : "") : ""}</div>`;
      })
      .join("") +
    "</div>"
  );
}

export function layerDetails(p: Puzzle, k: string) {
  const kind = isMarker(k) ? markers[k].kind : (k as Kind);
  return (
    heading(titleFor(k)) +
    `<p class="help">${isMarker(k) ? markers[k].hint : negatives.includes(kind) ? esc(ruleFor(p.elements.find((e) => e.kind === kind) ?? { kind, cells: [] }, p)) : tools[kind][1]}</p>${p.elements
      .map((e, i) =>
        toolKey(e.kind, e) === k
          ? button(
              "edit:" + i,
              `${esc(nameOf(e))} ${e.recipe ? (isStamp(e.recipe) ? e.marks!.length + " marks" : isGlobal(e.recipe) ? "Global" : "") : (e.value ?? "")}<small>${e.cells.map((j) => squareName(p.n, j)).join(" → ")}</small>`,
              "",
              "choice",
            ) +
            (physical(e.kind)
              ? button(
                  "save-rule:" + i,
                  e.library ? "Save version" : "Save rule",
                  "library",
                  "link to-intent",
                )
              : "") +
            (movable(e) && hasDigits(p)
              ? button("scan-clue:" + i, "Find placements", "search", "link to-intent")
              : "") +
            (e.group?.shared ? button("reuse:" + i, "Draw another", "group", "link to-intent") : "") +
            (physical(e.kind) && (p.intentions?.length ?? 0) < 256
              ? button("privatize:" + i, "Move to Intentions", "intentions", "link to-intent")
              : "")
          : "",
      )
      .join("")}` +
    (kind === "recipe"
      ? p.elements
          .map((e, i) =>
            e.recipe && !isGlobal(e.recipe)
              ? button("reuse:" + i, "Use " + esc(nameOf(e)), "recipe", "btn full")
              : "",
          )
          .join("")
      : "") +
    (globals.includes(kind) ? "" : button("tool:" + k, "Add another", "plus", "btn full"))
  );
}

export function solverStats(
  live: boolean,
  pending: boolean,
  result: Search | undefined,
  ms: number,
  error: string,
  layers = false,
) {
  const status = statusText(pending, result, error);
  const good = result?.count === 1;
  return `<div id="stats" class="precise"><div class="stat">${layers ? "Full solutions" : "Solutions"} <span class="flex ${good ? "good" : error || result?.count === 0 ? "danger" : ""}">${good ? icon("check") : ""}${status}</span></div>
    <div class="stat">Solve time <span>${result ? (ms < 1 ? "&lt; 1" : Math.round(ms)) + " ms" : "—"}</span></div>
    ${error ? `<p class="help danger">${esc(error)}</p>` : ""}
    ${!live ? button("check", "Check now", "", "btn full") : ""}</div>`;
}

export function solverCard(
  live: boolean,
  pending: boolean,
  result: Search | undefined,
  ms: number,
  error: string,
  candidates: boolean,
  reveal: boolean,
  colorCounts: boolean,
  candidateCap: number,
  pure = false,
  fill = false,
  layoutLabel = "Forced cells",
  picker = "",
  colors = false,
  methods = false,
) {
  return `<div class="spread"><h2>Solver</h2>${methods ? button("technique", "Techniques", "", "link") : ""}${switcher("Live", "live", live, "", "live")}</div>
    ${solverStats(live, pending, result, ms, error, !!picker)}${picker}<hr>
    ${switcher(pure ? layoutLabel : "True candidates", "candidates", candidates, "candidates")}
    ${candidates ? `<div class="count-option"><small class="pending-key" role="status" hidden></small>${switcher("Color by solution count", "color-counts", colorCounts)}${colorCounts ? `<form id="candidate-settings" class="cap-row"><label for="candidate-cap">Count cap</label><input type="number" required min="2" max="10000" id="candidate-cap" value="${candidateCap}"><button class="btn">Apply</button></form><small>Green means exactly one. Blue darkens up to ${candidateCap}+. A + marks a lower bound.</small><div id="cell-counts" class="precise"></div>` : ""}</div>` : ""}
    ${colors ? button(candidates ? "color-facts" : "color-logic", candidates ? "Color facts" : "Color logic", "clone", "control") : ""}
    ${button("solution", reveal ? "Hide solution" : "Show solution", reveal ? "hide" : "eye", "control")}
    <div id="solver-actions">${pure || fill ? "" : button("logic", "Logical steps", "logic", "outline") + button("path", "Solve path", "path", "outline")}${button("count", "Count", "count", "outline")}${button("analyze", "Analyze", "analyze", "outline")}</div>`;
}

export function statusText(pending: boolean, result: Search | undefined, error: string) {
  return error
    ? "Invalid"
    : pending
      ? "Checking…"
      : !result
        ? "Unchecked"
        : result.count === 0
          ? "No solution"
          : result.count === 1
            ? "Unique"
            : "Multiple";
}

export const countLabel = (count: number, capped: boolean) =>
  (capped ? "More than " : "") + count.toLocaleString("en-US");
export function analysisPanel(
  p: Puzzle,
  play = false,
  selected = "arrow",
  template?: ElementSpec,
  candidateCap = 8,
  scope = "",
) {
  return (
    heading("Analyze") +
    `<div class="stack">
    ${
      p.fill
        ? play
          ? ""
          : button("tool:fill", "Region candidates", "fill") +
            button("unique", "Suggest clues for uniqueness", "plus")
        : !hasDigits(p)
          ? "<p class='help'>Count layouts and check the two possibilities in each cell.</p>"
          : play
            ? `<p class="help">Using your playtest entries. Switch to Set to survey placements.</p>`
            : `<div class="stack">
    <h3>Constraint placements</h3>
    ${button("compare-markers", "Compare edge clues", "white")}
    ${button("draft-markers", "Draft markers", "set")}
    <label>Constraint<select id="scan-kind">${selectKind(
      scannable.filter((k) => k !== "entropy" || p.n === 9),
      selected as Kind,
    )}${selected === "@draft" && template ? `<option value="@draft" selected>${esc(nameOf(template))} · current tool</option>` : ""}${p.elements.map((e, i) => (movable(e) || isLineDefinition(e.kind) || (e.recipe && !isGlobal(e.recipe)) ? `<option value="@${i}" ${selected === "@" + i ? "selected" : ""}>${esc(nameOf(e))}</option>` : "")).join("")}</select></label>
    <div id="scan-fields" class="stack">${scanFields(selected.startsWith("@") ? "custom" : (selected as Kind), p.n, selected.startsWith("@") && selected !== "@draft" ? p.elements[Number(selected.slice(1))] : template)}</div>
    <label class="flex"><input type="checkbox" id="anchor">Use selected cell as anchor</label>
    ${p.intentions?.length ? '<label class="flex"><input type="checkbox" id="scan-protect" checked>Keep all intentions possible together</label>' : ""}
    <label>Trial cap for large solution sets<input type="number" min="1" max="10000" required id="trial-cap" value="100"></label>
    ${button("scan", "Find placements", "search", "primary")}
    ${button("unique", "Suggest givens for uniqueness", "plus")}</div>`
    }
    <hr><div class="spread"><h3>Solution space</h3>${play ? "" : button("answer-groups", "Answer groups", "", "link")}</div>${scope ? `<small>${scope} Change layers in Solver.</small>` : ""}
    <label>Count limit<input id="cap" type="number" value="10000" min="1" max="1000000000"></label>
    <div class="pair">${button("count", "Count")}${button("estimate", "Estimate")}</div>
    <label>Per-candidate limit<input id="freq" type="number" value="${candidateCap}" required min="2" max="10000"></label>
    ${button("frequency", "Candidate frequencies", "candidates")}
    </div>`
  );
}

export function scanFields(k: Kind, n: number, template?: ElementSpec) {
  if (k === "custom" && template && isRigid(template))
    return `<p class="help">Move the whole clue. Its first cell is the anchor. Keep the original on the board.</p>
    <label class="flex"><input id="scan-rotate" type="checkbox" checked>Include rotations</label>
    <label class="flex"><input id="scan-mirror" type="checkbox">Include reflections</label>`;
  if (template?.recipe?.type === "groups" && template.recipe.shape === "loop")
    return `<label>Cells on loop<select id="length">${options(range(4 * (n - 1) - 2).map((i) => i + 3), 4)}</select></label>
      <p class="help">Try rectangles and diamonds. For odd lengths, cut one corner diagonally. An anchor can be anywhere on the loop.</p>`;
  const segmented =
    needsDots(template?.recipe) || k === "segmentSum" || (k === "custom" && template?.machine?.boundary);
  const cuts = template?.cuts ?? (k === "segmentSum" ? [2] : []);
  const length = segmented
    ? Math.min(n, Math.max(3, template?.cells.length ?? 0, (cuts.at(-1) ?? 0) + 1))
    : template?.group?.shared
      ? Math.min(n, template.cells.length)
      : 3;
  return (
    parameterFields(
      {
        kind: k,
        cells: [],
        value:
          template?.value ??
          (k === "whispers" || k === "lockout"
            ? defaultGap(k, n)
            : k === "lunchbox"
              ? 0
              : k === "sky" || k === "hiddenSky"
                ? 2
                : k === "sum" || k === "tomtom" || k === "killer" || k === "rellik" || outside.includes(k)
                  ? n
                  : undefined),
        operation: template?.operation,
        numbers: template?.numbers,
      },
      n,
    ) +
    (outsideRecipe(template?.recipe) ||
    (template?.recipe?.type === "groups" && template.recipe.shape === "ray") ||
    isStamp(template?.recipe) ||
    singles.includes(k) ||
    edges.includes(k) ||
    outside.includes(k) ||
    k === "quad"
      ? ""
      : `<label>Cells including endpoints<select id="length">${options(
          range(n + 1 - Math.max(2, minCells(k))).map((i) => i + Math.max(2, minCells(k))),
          length,
        )}</select></label>
    ${segmented ? `<label>Dots after cells<input id="scan-cuts" value="${cuts.join(", ")}" placeholder="2, 4"></label><small>Count from 1 along the path. Separate positions with commas.</small>` : ""}
    <label class="flex"><input id="bend" type="checkbox" checked>Include bends</label>
    <p class="help">Straight paths include diagonals. Bends cover every turn for three-cell arrows, and one right angle after the first cell for other paths.</p>`)
  );
}

export function impactResults(r: Impact, n: number, current: number, page: number, anchor?: number) {
  const best = r.placements[current];
  const change = (x: Impact["placements"][number]) =>
    r.capped || x.capped || x.count === r.base
      ? ""
      : x.count < r.base
        ? ` · ${r.base - x.count} removed`
        : ` · ${x.count - r.base} added`;
  const summary = best
    ? `<b>${countLabel(best.count, best.capped)} left${best.compatible === undefined ? "" : " · " + best.compatible + " intended"}</b>`
    : "";
  const start = page * 50;
  const end = Math.min(r.placements.length, start + 50);
  const pages =
    r.placements.length > 50
      ? `<div class="spread">${button("page:-1", "Prev", "", "link", page ? "" : "disabled")}<small>${start + 1}–${end} of ${r.placements.length}</small>${button("page:1", "Next", "", "link", end === r.placements.length ? "disabled" : "")}</div>`
      : "";
  return (
    heading("Placements", "analyze") +
    `<div class="spread"><small>${anchor === undefined ? `${r.placements.length} valid of ${r.tested} tested` : `${r.placements.length} ${r.closed ? "through" : "starting at"} ${rc(anchor, n)}`}</small>${summary}</div>
    <p class="help">${countLabel(r.base, r.capped)} starting solution${r.base === 1 && !r.capped ? "" : "s"}. Ranked by solutions left. ${r.capped ? "Capped counts are lower bounds." : ""}</p>
    ${r.protected ? `<p class="help">All intentions remain possible together. Excluded ${r.incompatible} otherwise valid across the grid.</p>` : ""}
    ${anchor === undefined ? `<p class="help">Purple numbers count ${r.closed ? "valid loops through each cell" : "valid starts"}. Select a cell to filter.</p>` : button("all-starts", "Clear " + rc(anchor, n) + " filter", "", "link")}
    ${r.placements.length ? button("use-placement", "Apply selected placement", "plus", "primary full") : ""}
    ${pages}${r.placements
      .slice(start, end)
      .map((x, i) =>
        button(
          "preview:" + (start + i),
          `${countLabel(x.count, x.capped)} left${change(x)}${x.compatible === undefined ? "" : " · " + x.compatible + " intended"}<small>${x.turns === undefined ? x.cells.map((j) => rc(j, n)).join(" → ") : rc(x.cells[0], n) + " · " + x.turns * 90 + "°" + (x.mirror ? " · mirrored" : "")}</small>`,
          "",
          "choice" + (start + i === current ? " active" : ""),
        ),
      )
      .join("")}${pages}`
  );
}

function fogStatus(p: Puzzle, s: Position, m?: Move) {
  if (!s.visible) return "";
  const cells = revealedBy(p, s, m);
  return `<small class="fog-status">${s.visible.length} of ${boardSpan(p) ** 2} lit${cells.length ? " · Reveals " + cells.map((i) => squareName(p.n, i)).join(", ") : ""}</small>`;
}

export function pathPanel(
  p: Puzzle,
  s: Position,
  path: ReturnType<typeof trace>,
  index: number,
  quick: boolean,
  skip: Move | undefined,
  options: BypassOptions,
) {
  const { steps, bypass, solved, examined, limited } = path;
  const title = skip
    ? bypass
      ? "Bypass found"
      : "Inconclusive"
    : solved
      ? p.field || p.route || p.chaos
        ? "Digits filled"
        : "Solved"
      : "Stalled";
  const m = steps[index];
  return (
    heading(title, quick ? "back" : "logic") +
    `<div class="stack trace-nav">${skip ? `<small>Withheld ${options.wholeTechnique ? "all steps using " : ""}<b>${esc(skip.title)}${!options.wholeTechnique && skip.house ? " in " + esc(skip.house) : ""}</b> · ${describe(skip, p.n)}<br>${examined} position${examined === 1 ? "" : "s"} examined. ${bypass ? "The same conclusion follows." : (limited ? "Search limit reached. " : "") + "Other routes may exist."}</small>` : ""}
      <div class="spread">${button("frame:" + (index - 1), "Previous", "", "btn", index === 0 ? "disabled" : "")}
      <small>${m ? index + 1 + " / " + steps.length : steps.length + " applied"}</small>
      ${button("frame:" + (index + 1), "Next", "", "btn", !m ? "disabled" : "")}</div>
      ${fogStatus(p, s, m)}
      ${m ? `<div class="trace-current"><b>${esc(m.title)}</b><p class="help">${esc(m.reason)}</p><b class="violet help">${describe(m, p.n)}</b></div>` : `<small>${solved ? "All digits filled." : bypass ? "Reached the intended conclusion." : "No further steps on this route."}</small>`}
      ${m?.partitions ? groupLegend(p.n, s, m) : ""}
      ${button("resume-logic", "Explore from here", "", "link")}
      </div>` +
    steps
      .map((step, i) =>
        button(
          "frame:" + i,
          `${i + 1}. ${esc(step.title)}<small>${describe(step, p.n)}</small>`,
          "",
          "choice" + (i === index ? " active" : ""),
        ),
      )
      .join("")
  );
}

export function trackerPanel(p: Puzzle, s: Position, cell: number) {
  const { name, copies, possible, mask } = inspectLabel(p, s, cell)!;
  const labels = labelList(p, s);
  return heading("Track a label", "browse-steps") +
    `<div class="stack"><div class="flex wrap">
      ${labels.map(([i, title]) => button("watch:" + i, esc(title), "", copies.includes(i) ? "primary" : "btn",
        `aria-pressed="${copies.includes(i)}"`)).join("")}
    </div>
    <b>${esc(name)} · ${copies.length} known · ${possible.length} other possible ${possible.length === 1 ? "cell" : "cells"}</b>
    <div class="help">Shared candidates · ${digitList(mask)}</div>
    <small>Green cells share this digit. A question mark means the current deductions still allow it. Tap a known copy to switch labels.</small>
    ${!visibleCells(p, [], []) ? button("relations:" + cell, "Compare across solutions", "analyze") : ""}
    <div class="pair">${button("label-steps:" + cell, "Steps for " + esc(name), "", "primary")}
    ${button("browse-steps", "All steps")}</div></div>`;
}

export function logicalPanel(
  p: Puzzle,
  moves: Move[],
  selected: number,
  step: number,
  s: Position,
  options: BypassOptions,
  allMoves: Move[],
  mode: string,
  cell: number,
  hints = "",
) {
  const m = moves[selected];
  const types = new Map<string, number>();
  for (const step of allMoves) types.set(step.title, (types.get(step.title) ?? 0) + 1);
  return (
    heading("Logical steps") +
    `<div class="stack move-panel"><div class="move-summary"><div class="spread"><b>${moves.length} available</b><small>${step} applied</small></div>
    ${
      allMoves.length
        ? `<div class="move-filters"><select id="move-mode" aria-label="Filter by technique"><option value="">All techniques (${allMoves.length})</option>${options.grouping && !s.visible?`<option value="@groups" ${mode==="@groups"?"selected":""}>Group steps · ${esc(options.grouping)}</option>`:""}${[...types].map(([t, count]) => `<option value="${esc(t)}" ${mode === t ? "selected" : ""}>${esc(t)} (${count})</option>`).join("")}</select>
    ${cell < 0 ? "<small>Tap a cell to see what changes it.</small>" : button("clear-filter", squareName(p.n, cell) + " ×", "", "link")}</div>`
        : ""
    }
    </div>${fogStatus(p, s, m)}
    ${
      m
        ? `<div class="spread move-title"><h3>${esc(m.title)}</h3>${
            m.justifications
              ? `<select aria-label="Supporting house" title="Supporting house" id="move-house">${m.justifications
                  .map((w, i) => `<option value="${i}" ${w.house === m.house ? "selected" : ""}>${esc(w.house)}</option>`)
                  .join("")}</select>`
              : ""
          }</div><p class="help">${esc(m.reason)}</p><b class="violet help">${describe(m, p.n)}</b>
    <div class="pair move-actions">${button("apply", "Apply step", "", "primary")}${button("bypass", "Check bypass")}${step ? ib("undo-logic", "Undo step", "undo", "btn") : ""}</div>`
        : allMoves.length
          ? button("clear-filter", "No matches · Show all", "", "link")
          : "<p>No further moves found.</p>"
    }
    ${m?.citation ? button("deduction:inspect","Inspect proof","analyze","link") : ""}
    ${!s.visible ? groupLegend(p.n,s,m,options.grouping) : ""}
    <div class="pair">
    ${s.labels ? button("watch:" + (m?.label && inspectLabel(p,s,m.label.source) ? m.label.source : labelList(p,s)[0][0]), "Track a label", "clone") : ""}
    ${!s.visible && !p.fill && !p.oneUp && hasDigits(p) ? button("group-steps","Group steps","group") : ""}
    </div>
    ${hints}
    <div class="pair">${button("path", "Solve path")}${button("reset-logic", "Reset")}</div>
    ${step && !m ? button("undo-logic", "Undo step", "", "link") : ""}
    <details id="logic-options"><summary>Logic &amp; bypass options</summary>
    ${p.elements.some((e) => e.kind === "light" || e.kind === "reveal") ? `<label class="flex"><input id="logic-fog" type="checkbox" ${s.visible ? "checked" : ""}> Respect fog and restart</label>` : ""}
    <label class="flex"><input id="logic-chains" type="checkbox" ${options.chains === false ? "" : "checked"}> Include inference chains</label>
    <label class="flex"><input id="logic-whole" type="checkbox" ${options.wholeTechnique ? "checked" : ""}> Withhold the entire technique</label>
    <label>Bypass search limit<select id="logic-budget">${[24, 96, 512].map((n) => `<option value="${n}" ${n === (options.budget ?? 96) ? "selected" : ""}>${n} positions</option>`).join("")}</select></label>
    <small>A different reason for the same conclusion counts as a bypass. A failed search is inconclusive.</small>
    </details>
    ${canTest(p) ? button("deduction", "Test a deduction", "analyze", "btn") : ""}
    ${button("technique", canTest(p) ? "Techniques" : "Forcing tests", "plus", "btn")}
    </div>${moves.map((move, i) => button("move:" + i, `${esc(move.title)}<small>${describe(move, p.n)}</small>`, "", "choice" + (selected === i ? " active" : ""))).join("")}`
  );
}
