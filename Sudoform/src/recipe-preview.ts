import { isUndecided, markerFamily } from "./undecided.js";
import { type Puzzle, type ElementSpec, range, rc, symbol } from "./model.js";
import {
  type PairRecipe,
  type NeighborRecipe,
  offset,
  neighbors,
  pairTable,
  edgeKey,
  eligible,
} from "./recipe.js";
import { lookupCells } from "./recipe-rules.js";
import { testGroups } from "./group-rules.js";
import { escapeHtml as esc } from "./icons.js";
import { parseLine, marked } from "./segments.js";

export interface Preview {
  anchor: number;
  digit: number;
  first: number;
  second: number;
  sample: string;
  neighborDigits: number[];
  graph: boolean;
  pending?: boolean;
}
const display = (ok: boolean) => (ok ? '<b class="good">✓ Allowed</b>' : '<b class="danger">× Forbidden</b>');
function digitField(key: string, title: string, n: number, v: number) {
  return `<label>${title}<select data-test="${key}">${range(n)
    .map((i) => `<option value="${i + 1}" ${v === i + 1 ? "selected" : ""}>${symbol(i + 1)}</option>`)
    .join("")}</select></label>`;
}
function map(p: Puzzle, i: number, anchor: string, targets: number[], labels: string[]) {
  const n = p.n;
  return `<div class="rb-map" style="--side:${n}">${range(n * n)
    .map((j) => {
      const t = targets.indexOf(j);
      const c = j === i ? "anchor" : t >= 0 ? "neighbor" : "";
      const border = (k: number) => (p.regions[j] !== p.regions[k] ? 2 : 0);
      return `<button type="button" data-anchor="${j}" aria-label="Inspect ${rc(j, n)}" class="${c}" style="border-top-width:${border(j - n)}px;border-left-width:${j % n ? border(j - 1) : 2}px">${j === i ? anchor : t >= 0 ? labels[t] : ""}</button>`;
    })
    .join("")}</div>`;
}
function graph(r: PairRecipe, n: number, t: Preview) {
  const table = pairTable(r, n);
  const pt = (d: number) => {
    const angle = ((d - 1) * 2 * Math.PI) / n;
    return [50 + 40 * Math.sin(angle), 50 - 40 * Math.cos(angle)];
  };
  let lines = "",
    nodes = "",
    links = 0;
  for (let a = 1; a <= n; a++) {
    const [x, y] = pt(a),
      on = a === t.first,
      linked = table[t.first - 1] & (1 << (a - 1));
    nodes += `<button type="button" data-node="${a}" style="left:${x}%;top:${y}%" aria-label="Digit ${a}${linked ? ", allowed partner" : ""}" aria-pressed="${on}" class="${linked ? "linked" : ""}">${symbol(a)}</button>`;
    for (let b = a; b <= n; b++)
      if (table[a - 1] & (1 << (b - 1))) {
        links++;
        const [u, v] = pt(b),
          active = on || b === t.first;
        const attrs = `stroke="${active ? "#6842eb" : "#8e83be"}" opacity="${active ? 1 : 0.42}" stroke-width="${active ? 3 : 1.8}" fill="none"`;
        lines +=
          a === b
            ? `<circle cx="${50 + (x - 50) * 0.8}%" cy="${50 + (y - 50) * 0.8}%" r="5%" ${attrs}/>`
            : `<line x1="${x}%" y1="${y}%" x2="${u}%" y2="${v}%" ${attrs}/>`;
      }
  }
  const partners = range(n)
    .filter((i) => table[t.first - 1] & (1 << i))
    .map((i) => symbol(i + 1));
  const a = t.first,
    b = t.second,
    pass = !!(table[a - 1] & (1 << (b - 1)));
  return `<div class="rb-graph" style="--node:${Math.min(16, 221 / n)}%"><svg aria-hidden="true">${lines}</svg>${nodes}</div>
 <p><b>${symbol(a)} connects to ${partners.join(", ") || "no digits"}</b></p>
 <small>${t.pending ? "Choose a second digit to toggle a link." : "Tap two digits to toggle a link. Tap one twice to change a loop."} ${links} links.</small>
 <div class="pair">${digitField("first", "Test A", n, a)}${digitField("second", "Test B", n, b)}</div>
 <div class="spread"><b>${symbol(a)} ${r.scope === "edge" ? esc({ solid: "●", hollow: "○", square: "■", text: r.glyph }[r.mark]) : "↔"} ${symbol(b)}</b>${display(pass)}</div>
 ${r.scope === "edge" ? `<div class="spread">Unmarked in scope ${display(!r.negative || !pass)}</div>${a === b ? "<small>House rules still exclude equal neighbors.</small>" : ""}` : ""}`;
}

function neighborhood(p: Puzzle, t: Preview, r: NeighborRecipe | PairRecipe) {
  const i = t.anchor,
    n = p.n,
    d = r.trigger || t.digit;
  const cells = r.type === "neighbors" ? r.tests.map((z) => offset(n, i, z.x, z.y)) : neighbors(n, i, r, d);
  const labels = cells.map((_, j) =>
    r.type === "neighbors" ? symbol(t.neighborDigits[j] ?? r.tests[j].digit) : "•",
  );
  let result = "";
  if (r.type === "neighbors") {
    const matches = r.tests.filter(
      (v, j) => cells[j] >= 0 && (t.neighborDigits[j] ?? v.digit) === v.digit,
    ).length;
    const valid = {
      every: matches === cells.length,
      any: matches > 0,
      none: matches === 0,
      exact: matches === r.count,
      min: matches >= r.count,
      max: matches <= r.count,
    }[r.amount];
    result = `<div class="spread">${matches} of ${cells.length} match ${display(valid)}</div><div class="rb-two">${cells.map((v, j) => (v < 0 ? "<small>Off grid · fails</small>" : digitField("neighbor" + j, rc(v, n), n, t.neighborDigits[j] ?? r.tests[j].digit))).join("")}</div>`;
  } else {
    const table = pairTable(r, n);
    const ds = range(n)
      .filter((j) => table[d - 1] & (1 << j))
      .map((j) => symbol(j + 1));
    const lost = range(n).filter((j) => !table[j] && (!r.trigger || r.trigger === j + 1));
    const impossible = lost.filter((j) => range(n * n).every((c) => neighbors(n, c, r, j + 1).length));
    result = `<div class="spread"><b>${cells.length} neighbors</b>${r.trigger ? "" : digitField("digit", "Anchor", n, d)}</div>
 <small>Matching partners for ${symbol(d)} · ${ds.join(" ") || "none"}</small>
 ${impossible.length && ["every", "any"].includes(r.amount) ? `<p class="danger">No solution. ${impossible.map((j) => symbol(j + 1)).join(", ")} cannot go anywhere.</p>` : ""}`;
  }
  return `<div class="spread"><b>${rc(i, n)} · ${symbol(d)}</b><small>Preview only</small></div>${map(p, i, symbol(d), cells, labels)}<small>Tap a cell to move the anchor.</small>${result}`;
}

export function recipePreview(p: Puzzle, e: ElementSpec, t: Preview) {
  const r = e.recipe!,
    n = p.n;
  if (r.type === "neighbors") return neighborhood(p, t, r);
  if (r.type === "pair") {
    if (r.scope === "global" && !t.graph) return neighborhood(p, t, r);
    const count =
      r.scope === "edge" && r.negative
        ? range(n * n).reduce(
            (total, i) =>
              total +
              neighbors(n, i, { move: "orthogonal", x: 0, y: 0 }).filter(
                (j) =>
                  j > i &&
                  eligible(r.area, p.regions, n, i, j) &&
                  !isUndecided(p, markerFamily(e)!, [i, j]) &&
                  !e.marks?.some(([a, b]) => edgeKey(a, b) === edgeKey(i, j)) &&
                  !p.elements.some(
                    (o) =>
                      o.label !== e.label &&
                      r.family &&
                      o.recipe?.type === "pair" &&
                      o.recipe.scope === "edge" &&
                      o.recipe.family === r.family &&
                      o.marks?.some(([a, b]) => a === i && b === j),
                  ),
              ).length,
            0,
          )
        : 0;
    return (
      graph(r, n, t) +
      (r.scope === "edge" && r.negative
        ? `<small>${count} uncovered edges forbid this relation.</small>`
        : "")
    );
  }
  if (r.type === "index") {
    const cells = e.cells.length ? e.cells : range(n);
    const index = r.lookup === "path" && !cells.includes(t.anchor) ? cells[0] : t.anchor;
    const source = r.lookup === "path" ? cells : [index];
    const target = lookupCells(p, source, r)[source.indexOf(index)][t.digit - 1];
    return `<div class="spread"><b>${rc(index, n)} → ${target < 0 ? "off path" : rc(target, n)}</b></div>
 ${map(p, index, symbol(t.digit), [target], ["?"])}${digitField("digit", "Source digit d", n, t.digit)}
 <small>Tap a source to inspect its destination. ${r.lookup === "path" && !e.cells.length ? "The example path is row 1." : ""} The solver tracks every possible target.</small>`;
  }
  const input = `<label>Test a sequence<input data-test="sample" maxlength="129" value="${esc(t.sample)}" autocomplete="off" spellcheck="false"></label>`;
  try {
    const { cells, cuts } = parseLine(t.sample),
      ds = [...cells].map((c) => parseInt(c, 17));
    if (!ds.length || ds.length > Math.min(64, n * n) || ds.some((v) => !v || v > n))
      throw Error("Use digits 1–" + symbol(n) + " on up to " + Math.min(64, n * n) + " cells.");
    if (r.split === "dots" && !cuts.length) throw Error("Type | between segments.");
    if (!["dots", "regions"].includes(r.split) && cuts.length) throw Error("Remove | for automatic groups.");
    if (r.split === "window" && r.span > ds.length) throw Error("Enter at least " + r.span + " digits.");
    const trial = { ...e, cuts: r.split === "dots" ? cuts : undefined };
    const res = testGroups(p, trial, ds);
    const sequence = cells.slice(res.start) + cells.slice(0, res.start);
    const note = res.start
      ? `Starting at position ${res.start + 1} and wrapping back to the first digit.`
      : "A valid split is shown when one exists. Breaks stay hidden on the puzzle.";
    return (
      input +
      `<div class="rb-result"><b>${marked(sequence, res.cuts ?? [])}</b> ${display(res.ok)}</div>
 ${res.totals.length ? `<div class="rb-totals">${res.totals.map((v) => (Number.isSafeInteger(v) ? v : "overflow")).join(" → ")}</div>` : ""}
 <small>${r.split === "infer" ? note : r.split === "dots" ? "Use | to mark a break." : r.split === "regions" ? (e.cells.length === ds.length ? "Using the placed path’s regions." : "Example uses cells in reading order.") : "Tests only this rule, before other grid constraints."}</small>`
    );
  } catch (err) {
    return input + `<small class="danger">${esc((err as Error).message)}</small>`;
  }
}
