import type { CustomGrid, GridGeometry } from "./custom-grid.js";
import type { SumSurvey } from "./cross-sum-survey.js";
import { rowOf, colOf, coordKey } from "./grid-geometry.js";
import { scopeAtCell, totalRange } from "./cross-sums.js";

export const totalPanel = `<section id="cg-sum-panel" hidden>
 <div class="spread"><b id="cg-sum-name"></b><button class="link" id="cg-sum-clear">Clear total</button></div>
 <div id="cg-sum-inputs">
 <div id="cg-sum-axis"><button class="btn" id="cg-across">→ Across</button><button class="btn" id="cg-down">↓ Down</button></div>
 <div id="cg-sum-blocks"><button class="btn" id="cg-block">Block</button><button class="btn" id="cg-unknown">?</button></div>
 <input type="number" inputmode="numeric" id="cg-total" min="1" max="45" aria-label="Total" placeholder="Sum">
 <button class="btn" id="cg-total-set">Set</button>
 </div>
 <small id="cg-sum-info"></small><div id="cg-total-choices"></div>
 <div class="spread"><button class="link" id="cg-sum-more">Show impossible</button>
 <button class="link" id="cg-sum-finish">Finish checks</button></div>
 </section>`;

export function defaultSumKey(p: CustomGrid, g: GridGeometry, selected: number) {
  const scopes = g.sums!;
  if (p.sums!.kind === "kakuru") {
    for (const scope of scopes.values()) if (p.sums!.totals[scope.key] > 0) return scope.key;
    return scopes.values().next().value?.key ?? scopeAtCell(scopes, selected, "around");
  }
  return scopeAtCell(scopes, selected, "across");
}

export function drawTotalPanel(
  host: HTMLElement,
  p: CustomGrid,
  g: GridGeometry,
  key: number,
  showAll: boolean,
  result?: SumSurvey,
) {
  const el = (name: string) => host.querySelector<HTMLElement>("#cg-" + name)!;
  const input = el("total") as HTMLInputElement;
  const total = p.sums!.totals[key];
  const kakuro = p.sums!.kind === "kakuro";
  const scope = g.sums!.get(key);
  const anchor = key >> 1,
    row = rowOf(anchor) - 1,
    col = colOf(anchor) - 1;
  const cells =
    scope?.cells ??
    g.active.filter((i) => Math.max(Math.abs(rowOf(i) - row), Math.abs(colOf(i) - col)) === 1);
  const n = cells.length;
  const { min, max } = totalRange(n);
  const label =
    scope?.axis === "across"
      ? "Across"
      : scope?.axis === "down"
        ? "Down"
        : "Around R" + (row + 1) + "C" + (col + 1);
  el("sum-name").textContent = `${label} · ${n} ${n === 1 ? "cell" : "cells"}`;
  el("sum-axis").hidden = !kakuro;
  el("sum-blocks").hidden = kakuro;
  for (const axis of ["across", "down"]) el(axis).setAttribute("aria-pressed", String(scope?.axis === axis));
  el("unknown").setAttribute("aria-pressed", String(total === -1));
  el("block").setAttribute(
    "aria-pressed",
    String(!kakuro && total === undefined && g.holes.has(coordKey(row, col))),
  );
  el("sum-clear").hidden = total === undefined;
  if (document.activeElement !== input || input.dataset.key !== String(key))
    input.value = total > 0 ? String(total) : "";
  input.dataset.key = String(key);
  const survey = result?.key === key ? result : undefined;
  const choices = survey?.options ?? [];
  const missing = choices.some(
    (r) => !r.answers || (Object.keys(p.intentions).length && r.intended === undefined),
  );
  const impossible = choices.filter((o) => o.total && o.answers?.count === 0).length;
  const count = (v?: { count: number; capped: boolean }) =>
    !v ? "…" : v.capped ? `≥${v.count + 1}` : String(v.count);
  const info = el("sum-info");
  const blank = choices[0];
  const range =
    n > 9 ? "Run longer than 9" : !n ? "No neighbors" : min === max ? `Only ${min}` : `Totals ${min}–${max}`;
  const goals = Object.keys(p.intentions).length > 0;
  info.textContent =
    survey?.reason ??
    range +
      (!survey
        ? " · Checking…"
        : ` · ${kakuro ? "Blank" : "Plain block"} ${count(blank?.answers)} · ${goals ? "★ fits goals · ! conflicts" : "Answers per total"}`);
  el("sum-more").hidden = !impossible;
  el("sum-more").textContent = showAll ? "Hide impossible" : `Show ${impossible} impossible`;
  el("sum-finish").hidden = !missing;
  el("total-choices").innerHTML = choices
    .filter((r) => r.total && (showAll || r.answers?.count !== 0 || r.total === total))
    .map((r) => {
      const unique = r.answers?.count === 1 && !r.answers.capped;
      const amount = unique ? "Unique" : count(r.answers);
      const badge = !goals ? "" : r.intended === undefined ? " …" : r.intended ? " ★" : " !";
      return `<button class="btn" data-cross-total="${r.total}" aria-pressed="${r.total === total}" aria-label="Total ${r.total}, ${amount}${unique ? "" : " answers"}${badge}" data-count-state="${unique ? "unique" : r.answers?.count === 0 ? "none" : "open"}"><b>${r.total}</b><small>${amount}${badge}</small></button>`;
    })
    .join("");
}
