import { pitch, scopeAt, type Template } from "./puzzle-types.js";
import type { CountMove } from "./count-logic.js";
import { Tasks } from "./session.js";

// Editing and hint dialogs are mutually exclusive. Reuse the worker across
// steps, while canceling unfinished jobs whenever either dialog closes.
export const countTasks = new Tasks();

export type CountField = Template & { clues: number[]; digits: boolean };

export function placeName(n: number, f: Template, i: number) {
  const t = f.definition.tool,
    side = pitch(n, t);
  const r = Math.floor(i / side),
    c = i % side;
  return t.anchor === "vertex" ? `Vertex ${r + 1}, ${c + 1}` : `R${r + 1}C${c + 1}`;
}

// One board for selecting a count, explaining its footprint and showing a move.
// Vertex hit areas extend half a cell beyond the edges, even at corners.
export function countBoard(n: number, f: CountField, active: number[], move?: CountMove, reveal = false) {
  const t = f.definition.tool,
    side = pitch(n, t),
    vertex = side !== n;
  const affected = new Set(active.flatMap((i) => scopeAt(n, t, i)));
  const inset = vertex ? 50 / side : 0;
  const ink = t.ink;
  const cells = f.clues
    .map((v, i) => {
      const added = reveal && move ? (move.dark.includes(i) ? 1 : move.light.includes(i) ? 2 : 0) : 0;
      const state = v || added;
      const highlight = move?.shared.includes(i) ? "shared" : affected.has(i) ? "focus" : "";
      return `<div class="ct-cell ct-${state} ${highlight} ${added ? "ct-add" : ""}">${state === 2 ? "○" : state === 1 ? "●" : ""}</div>`;
    })
    .join("");
  const anchors = f.counts
    .map((v, i) => {
      const selected = active.includes(i);
      const token = `<span class="ct-token ${selected ? "picked" : ""} ${v < 0 ? "empty" : ""}">${v < 0 ? (selected ? "+" : "") : v}</span>`;
      if (move) return `<div class="ct-at">${v < 0 ? "" : token}</div>`;
      const name = placeName(n, f, i) + ", " + (v < 0 ? "blank" : v);
      return `<button type="button" class="ct-at" data-at="${i}" aria-pressed="${selected}" aria-label="${name}" ${scopeAt(n, t, i).length ? "" : "disabled"}>${token}</button>`;
    })
    .join("");
  return `<div class="ct-board ${t.shape} ${vertex ? "vertex" : "centered"}" style="--ct-ink:${ink};--ct-side:${side};--ct-size:${n}">
    <div class="ct-cells" style="inset:${inset}%">${cells}</div>
    <div class="ct-anchors">${anchors}</div>
  </div>`;
}
