import {
  countLayers,
  countMarks,
  layerFor,
  scopeAt,
  type CountTool,
  type CountLayer,
  type CountField,
} from "./puzzle-types.js";
import type { CountMove } from "./count-logic.js";
import type { CountGuide } from "./count-guide.js";
import { Tasks } from "./session.js";
import { symbol } from "./model.js";

// Editing and hint dialogs are mutually exclusive. Reuse the worker across
// steps, while canceling unfinished jobs whenever either dialog closes.
export const countTasks = new Tasks();

export function placeName(layer: CountLayer, at: number) {
  const { tool, side, start } = layer,
    i = at - start;
  const r = Math.floor(i / side),
    c = i % side;
  return tool.anchor === "vertex" ? `Vertex ${r + 1}, ${c + 1}` : `R${r + 1}C${c + 1}`;
}

export function toolTabs(tools: CountTool[], current: number) {
  return tools
    .map(
      (t, i) => `<button type="button" data-ct-tool="${i}" aria-pressed="${i === current}">
  <i class="${t.shape}" style="color:${t.ink}" aria-hidden="true">${t.tone === 1 ? "●" : "○"}</i>
  ${t.anchor === "vertex" ? "Vertex" : "Cell"} · ${t.tone === 1 ? "dark" : "light"}</button>`,
    )
    .join("");
}

// Give the active brush the entire grid. The other layer is transparent to
// taps except for existing badges, which switch tools when not painting.
export function countBoard(
  n: number,
  f: CountField,
  active: number[],
  move?: CountMove,
  reveal = false,
  digits?: number[],
  guide?: CountGuide,
) {
  const height = f.clues.length / n;
  const layers = countLayers(n, f.definition, height);
  const mixed = layers.length > 1;
  const side = Math.max(...layers.map((l) => l.side));
  const rows = Math.max(...layers.map((l) => l.rows));
  const editing = !move && layerFor(layers, active[0]);
  const cellLayer = layers.find((l) => l.side === n);
  const affected = new Set(
    active.flatMap((i) => {
      const { tool, start } = layerFor(layers, i);
      return scopeAt(n, tool, i - start, height);
    }),
  );
  const inset = side > n ? `${50 / rows}% ${50 / side}%` : "0";
  for (const i of move?.derived?.cells ?? []) affected.add(i);
  const cells = countMarks(n, f)
    .map((v, i) => {
      const added = reveal && move ? (move.dark.includes(i) ? 1 : move.light.includes(i) ? 2 : 0) : 0;
      const placed = reveal && move?.place?.cell === i ? move.place.digit : undefined;
      const state = v || added;
      const highlight = move?.shared.includes(i) ? "shared" : affected.has(i) ? "focus" : "";
      const under = cellLayer && (guide || f.counts[cellLayer.start + i] >= 0 || active.includes(cellLayer.start + i));
      const mark = state === 2 ? "○" : state === 1 ? "●" : "";
      return `<div class="ct-cell ct-${guide?.layout[i] ?? state} ${highlight} ${added || placed ? "ct-add" : ""} ${under ? "ct-under" : ""}">${digits ? `<b>${symbol(placed ?? digits[i])}</b><span>${mark}</span>` : mark}</div>`;
    })
    .join("");
  const anchors = layers
    .map((layer) => {
      const { tool: t, side, start, end } = layer,
        vertex = side > n;
      const items = Array.from({ length: end - start }, (_, local) => {
        const i = start + local,
          v = f.counts[i];
        const selected = active.includes(i);
        const classes = `ct-token ${selected ? "picked" : ""} ${v < 0 ? "empty" : ""}`;
        const token = `<span class="${classes}">${v < 0 ? (selected ? "+" : "") : v}</span>`;
        if (move) return `<div class="ct-at">${v < 0 ? "" : token}</div>`;
        const name = placeName(layer, i) + ", " + (v < 0 ? "blank" : v);
        if (editing !== layer)
          return `<div class="ct-at">${v < 0 ? "" : `<button type="button" class="${classes}" data-switch="${i}" aria-label="Edit ${name}">${v}</button>`}</div>`;
        if (guide) {
          const next = guide.counts[i];
          const label = placeName(layer, i) + (v >= 0 ? ", erase " + v : next < 0 ? ", unavailable" : ", paint " + next);
          const display = v >= 0 ? token : next < 0 ? "" :
            `<span class="ct-token suggested ${selected ? "picked" : ""}">${next}</span>`;
          return `<button type="button" class="ct-at" data-at="${i}" aria-pressed="${selected}" aria-label="${label}" ${next < 0 ? "disabled" : ""}>${display}</button>`;
        }
        return `<button type="button" class="ct-at" data-at="${i}" aria-pressed="${selected}" aria-label="${name}" ${scopeAt(n, t, local, height).length ? "" : "disabled"}>${token}</button>`;
      }).join("");
      return `<div class="ct-anchors ${t.shape} ${vertex ? "vertex" : "centered"} ${editing && editing !== layer ? "ct-passive" : ""}" style="--ct-ink:${t.ink};--ct-grid:${side};--ct-rows:${layer.rows};inset:${vertex ? 0 : inset}">${items}</div>`;
    })
    .join("");
  return `<div class="ct-board ${mixed ? "ct-mixed" : ""} ${digits ? "ct-digits" : ""}" style="--ct-side:${side};--ct-size:${n};--ct-height:${height};--ct-ratio:${side / rows};aspect-ratio:${side}/${rows}">
    <div class="ct-cells" style="inset:${inset}">${cells}</div>${anchors}
  </div>`;
}
