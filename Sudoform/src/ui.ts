import { icon, escapeHtml as esc } from "./icons.js";
import {
  type Puzzle,
  type ElementSpec,
  type Kind,
  type Tool,
  cosmetics,
  edges,
  fog,
  globals,
  isKind,
  kinds,
  minCells,
  nameOf,
  outside,
  physical,
  range,
  rc,
  singles,
  symbol,
  tools,
} from "./model.js";
import { stroke } from "./scene.js";
import { describe, type Move } from "./logic.js";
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
  given: ["Given digits", "D"],
  select: ["Select", "V"],
  erase: ["Erase", "E"],
  region: ["Edit regions", ""],
  more: ["All constraints", ""],
  cosmetics: ["Cosmetics", "C"],
  fog: ["Fog of war", "F"],
  grid: ["Grid settings", "G"],
};
export const titleFor = (k: string) => (isKind(k) ? tools[k][0] : defaults[k][0]);
export const shortcut = (k: string) => (isKind(k) ? tools[k][3] : defaults[k][1]);
export const switcher = (label: string, action: string, on: boolean, glyph = "", css = "control") =>
  button(
    action,
    `${label}<span class="toggle ${on ? "on" : ""}"></span>`,
    glyph,
    css + (on ? " on" : ""),
    `role="switch" aria-checked="${on}"`,
  );
export const constraints = kinds.filter(physical);
export const scannable = constraints.filter((k) => !globals.includes(k) && k !== "custom" && k !== "pattern");
export const toolButton = (k: string, tool?: Tool) => {
  const key = shortcut(k);
  return button(
    "tool:" + k,
    `<span>${titleFor(k)}</span>${key ? `<span class="key">${key}</span>` : k === "more" ? icon("right") : ""}`,
    k,
    `tool ${tool === k ? "active" : ""}`,
    `aria-label="${titleFor(k)}" aria-pressed="${tool === k}"`,
  );
};
export function toolList(tool: Tool, query = "") {
  if (query) {
    const results = ["given", "select", "erase", ...kinds, "cosmetics", "fog", "grid", "region"].filter(
      (k) =>
        titleFor(k).toLowerCase().includes(query.toLowerCase()) ||
        (k === "dot" && /black|white|ratio|consec/.test(query.toLowerCase())),
    );
    return results.length
      ? results.map((k) => toolButton(k, tool)).join("")
      : '<p class="help">No matching tools.</p>';
  }
  const rows = (keys: string[]) =>
    `<div class="tool-group">${keys.map((k) => toolButton(k, tool)).join("")}</div>`;
  return (
    rows(["given", "select", "erase"]) +
    '<hr><div class="category spread">Constraints' +
    ib("tool:custom", "Create custom constraint", "plus") +
    "</div>" +
    rows([...constraints.slice(0, 7), "more"]) +
    "<hr>" +
    rows(["cosmetics", "fog", "grid"])
  );
}

export function library(type: string, p: Puzzle) {
  const keys = type === "fog" ? fog : type === "cosmetics" ? cosmetics : constraints;
  const custom = p.elements.filter((e) => e.kind === "custom" || e.kind === "pattern");
  return (
    heading(titleFor(type), "dismiss") +
    (type === "fog"
      ? '<p class="help">Paint initially visible cells. Without links, each correct entry reveals its neighborhood. Adding a link switches to explicit reveals only.</p>'
      : "") +
    `<div class="library">${keys.map((k) => toolButton(k)).join("")}</div>` +
    (type === "more" && custom.length
      ? `<hr><h3>Reuse custom lines</h3>${custom.map((e) => button("reuse:" + p.elements.indexOf(e), esc(e.label), "custom", "tool")).join("")}`
      : "")
  );
}

export function settings(p: Puzzle) {
  return (
    heading("Grid settings", "dismiss") +
    `<div class="stack">
    <div class="pair"><label>Grid size<select id="size">${options(
      range(13).map((i) => i + 4),
      p.n,
    )}</select></label>
    <label>Regions<select id="layout"><option>Standard boxes</option><option>Latin square</option></select></label></div>
    <label>Given string (optional)<textarea id="givens" placeholder="Use . or 0 for empty cells"></textarea></label>
    ${button("new", "Create new puzzle", "plus", "primary")}
    <hr><h3>Current grid</h3><p class="help">Draw each irregular region over ${p.n} cells. Counts resume when every region has the right size.</p>
    ${button("tool:region", "Edit regions", "grid")}${button("clear", "Clear digits and elements", "erase", "btn danger")}
    </div>`
  );
}

export function parameterFields(e: ElementSpec, n: number) {
  const k = e.kind;
  if (outside.includes(k))
    return `<label>Clue<input required id="value" type="number" min="${k === "sandwich" ? 0 : 1}" max="${n * n}" value="${e.value ?? ""}"></label>`;
  if (k === "killer" || k === "sum" || k === "whispers")
    return `<label>${k === "whispers" ? "Minimum difference" : "Sum"}<input required id="value" type="number" min="1" max="${k === "whispers" ? n - 1 : n * n * n}" value="${e.value ?? ""}"></label>`;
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
        "clone",
        "rowIndex",
        "colIndex",
        "boxIndex",
        "min",
        "max",
        "sum",
        "killer",
        "unique",
      ].includes(k);
  const table = e.table ?? range(n).map(() => 0);
  return (
    heading(custom ? "Custom line" : tools[k][0], "dismiss") +
    `<form class="stack" id="properties" data-index="${index}">
    <p class="help">${tools[k][1]} ${e.cells.map((i) => rc(i, n)).join(" → ")}</p>
    ${parameterFields(e, n)}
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
    ${!e.cells.length ? button("tool:pattern", "Match a whole sequence instead", "more", "btn") : ""}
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
      !globals.includes(k) && !fog.includes(k)
        ? `<div class="pair"><label>Color<input id="color" type="color" value="${e.color ?? tools[k][2]}"></label>
      ${useWidth ? `<label>${k === "text" ? "Font size" : "Stroke width"}<input id="width" type="number" min="1" max="48" value="${k === "text" ? (e.width ?? 14) : stroke(e)}"></label>` : ""}</div>`
        : ""
    }
    <div class="pair">${index >= 0 ? button("remove:" + index, "Delete", "trash", "btn danger") : ""}<button class="primary">${index >= 0 ? "Save changes" : e.cells.length || globals.includes(k) ? "Add to grid" : "Use tool"}</button></div>
    </form>`
  );
}

export function layers(p: Puzzle, hidden: Set<string>) {
  const given = p.givens.filter(Boolean).length;
  const kindsUsed = [...new Set(p.elements.map((e) => e.kind))];
  return (
    `<div class="spread"><h2>Elements</h2><span class="badge">${p.elements.length + given}</span></div><div class="layer-list">` +
    ["given", ...kindsUsed]
      .map((k) => {
        const count = k === "given" ? given : p.elements.filter((e) => e.kind === k).length;
        const off = hidden.has(k);
        return `<div class="layer-row">${button("layer:" + k, `<span class="truncate">${titleFor(k)}</span><small>${count}</small>`, k, "layer")}
        ${ib("visibility:" + k, (off ? "Show " : "Hide ") + titleFor(k), off ? "hide" : "eye", off ? "off" : "")}</div>`;
      })
      .join("") +
    "</div>"
  );
}

export function layerDetails(p: Puzzle, k: Kind) {
  return (
    heading(tools[k][0]) +
    `<p class="help">${tools[k][1]}</p>${p.elements
      .map((e, i) =>
        e.kind === k
          ? button(
              "edit:" + i,
              `${esc(nameOf(e))} ${e.value ?? ""}<small>${e.cells.map((j) => rc(j, p.n)).join(" → ")}</small>`,
              "",
              "choice",
            )
          : "",
      )
      .join("")}` +
    (globals.includes(k) ? "" : button("tool:" + k, "Add another", "plus", "btn full"))
  );
}

export function solverCard(
  live: boolean,
  pending: boolean,
  result: Search | undefined,
  ms: number,
  error: string,
  candidates: boolean,
  reveal: boolean,
) {
  const status = error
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
  const good = result?.count === 1;
  return `<div class="spread"><h2>Solver</h2>${switcher("Live", "live", live, "", "live")}</div>
    <div id="stats" class="precise"><div class="stat">Solutions <span class="flex ${good ? "good" : error || result?.count === 0 ? "danger" : ""}">${good ? icon("check") : ""}${status}</span></div>
    <div class="stat">Solve time <span>${result ? (ms < 1 ? "&lt; 1" : Math.round(ms)) + " ms" : "—"}</span></div>
    ${error ? `<p class="help danger">${esc(error)}</p>` : ""}
    ${!live ? button("check", "Check now", "", "btn full") : ""}</div><hr>
    ${switcher("True candidates", "candidates", candidates, "candidates")}
    ${button("solution", reveal ? "Hide solution" : "Show solution", reveal ? "hide" : "eye", "control")}
    <div class="pair" id="solver-actions">${button("logic", "Logical steps", "logic", "outline")}${button("analyze", "Analyze", "analyze", "outline")}</div>`;
}

export const countLabel = (count: number, capped: boolean) =>
  (capped ? "More than " : "") + count.toLocaleString("en-US");
export function analysisPanel(p: Puzzle, play = false) {
  return (
    heading("Analyze") +
    `<div class="stack">
    ${
      play
        ? `<p class="help">Using your playtest entries. Switch to Set to survey placements.</p>`
        : `<div class="stack">
    <h3>Constraint placements</h3>
    <label>Constraint<select id="scan-kind">${selectKind(
      scannable.filter((k) => k !== "entropy" || p.n === 9),
      "arrow",
    )}${p.elements.map((e, i) => (e.kind === "custom" || e.kind === "pattern" ? `<option value="@${i}">${esc(nameOf(e))}</option>` : "")).join("")}</select></label>
    <div id="scan-fields" class="stack">${scanFields("arrow", p.n)}</div>
    <label class="flex"><input type="checkbox" id="anchor">Start at selected cell only</label>
    ${button("scan", "Find placements", "search", "primary")}
    ${button("unique", "Suggest givens for uniqueness", "plus")}</div>`
    }
    <hr><h3>Solution space</h3>
    <label>Count limit<input id="cap" type="number" value="10000" min="1" max="1000000000"></label>
    <div class="pair">${button("count", "Count")}${button("estimate", "Estimate")}</div>
    <label>Per-candidate limit<input id="freq" type="number" value="10" min="2" max="10000"></label>
    ${button("frequency", "Candidate frequencies", "candidates")}
    </div>`
  );
}

export function scanFields(k: Kind, n: number) {
  return (
    parameterFields(
      {
        kind: k,
        cells: [],
        value:
          k === "whispers"
            ? Math.ceil(n / 2)
            : k === "sky"
              ? 2
              : k === "sum" || k === "killer" || outside.includes(k)
                ? n
                : undefined,
      },
      n,
    ) +
    (singles.includes(k) || edges.includes(k) || outside.includes(k) || k === "quad"
      ? ""
      : `<label>Cells including endpoints<select id="length">${options(
          range(n + 1 - Math.max(2, minCells(k))).map((i) => i + Math.max(2, minCells(k))),
          3,
        )}</select></label>
    <label class="flex"><input id="bend" type="checkbox" checked>Include bends</label>
    <p class="help">Straight paths include diagonals. Bends cover every turn for three-cell arrows, and one right angle after the first cell for other paths.</p>`)
  );
}

export function impactResults(r: Impact, n: number, current: number, page: number, anchor?: number) {
  const start = page * 50;
  const end = Math.min(r.placements.length, start + 50);
  const pages =
    r.placements.length > 50
      ? `<div class="spread">${button("page:-1", "Prev", "", "link", page ? "" : "disabled")}<small>${start + 1}–${end} of ${r.placements.length}</small>${button("page:1", "Next", "", "link", end === r.placements.length ? "disabled" : "")}</div>`
      : "";
  return (
    heading("Placements", "analyze") +
    `<p>${anchor === undefined ? `${r.placements.length} valid of ${r.tested} tested` : `${r.placements.length} starting at ${rc(anchor, n)}`}</p><p class="help">${countLabel(r.base, r.capped)} starting solution${r.base === 1 && !r.capped ? "" : "s"}. Ranked by solutions left. ${r.capped ? "Capped counts are lower bounds." : ""}</p>
    ${anchor === undefined ? '<p class="help">Purple numbers count valid starts. Select a cell to filter.</p>' : button("all-starts", "Clear " + rc(anchor, n) + " filter", "", "link")}
    ${r.placements.length ? button("use-placement", "Apply selected placement", "plus", "primary full") : ""}
    ${pages}${r.placements
      .slice(start, end)
      .map((x, i) =>
        button(
          "preview:" + (start + i),
          `${countLabel(x.count, x.capped)} left ${r.capped || x.capped ? "" : `· ${r.base - x.count} removed`}<small>${x.cells.map((j) => rc(j, n)).join(" → ")}</small>`,
          "",
          "choice" + (start + i === current ? " active" : ""),
        ),
      )
      .join("")}${pages}`
  );
}

export function logicalPanel(p: Puzzle, moves: Move[], selected: number, step: number) {
  const m = moves[selected];
  return (
    heading("Logical steps") +
    `<div class="stack"><div class="spread"><b>${moves.length} available</b><small>${step} applied</small></div>
    ${
      m
        ? `<h3>${esc(m.title)}</h3><p class="help">${esc(m.reason)}</p><b class="violet help">${describe(m, p.n)}</b>
    <div class="pair">${button("apply", "Apply step", "", "primary")}${button("bypass", "Check bypass")}</div>`
        : "<p>No further moves found.</p>"
    }
    <div class="pair">${button("path", "Solve path")}${button("reset-logic", "Reset")}</div>
    ${button("technique", "Custom technique", "plus", "btn")}
    </div>${moves.map((move, i) => button("move:" + i, `${esc(move.title)}<small>${describe(move, p.n)}</small>`, "", "choice" + (selected === i ? " active" : ""))).join("")}`
  );
}
