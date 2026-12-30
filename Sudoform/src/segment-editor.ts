import { type ElementSpec, type Puzzle, tools, nameOf, rc } from "./model.js";
import { escapeHtml as esc } from "./icons.js";
import { regionCuts, splitAt, toggleCut, validateCuts } from "./segments.js";
import { button, heading } from "./ui.js";
import { stroke } from "./scene.js";

function gap(i: number, on: boolean, style = "") {
  return `<button type="button" class="cut-gap" data-cut="${i}" aria-label="Dot after cell ${i}" aria-pressed="${on}" style="${style}">${on ? "●" : "+"}</button>`;
}

// Shared by both live testers and the grid picker. Only the separators are
// editable here, so changing a test digit never changes the line geometry.
export function strip(labels: string[], cuts: number[], color = "#6442eb") {
  return `<div class="cut-strip" style="--tone:${esc(color)}">${labels.map((label, i) => `${i ? gap(i, cuts.includes(i)) : ""}<b>${esc(label)}</b>`).join("")}</div>`;
}

export function gridPicker(p: Puzzle, cells: number[], cuts: number[], color: string, diagram = false) {
  const points = cells.map((c) => [c % p.n, Math.floor(c / p.n)]);
  let map = "";
  if (diagram) {
    const min = points[0].map((_, axis) => Math.min(...points.map((t) => t[axis])));
    const size = min.map((m, axis) => Math.max(...points.map((t) => t[axis])) - m + 1);
    const [w, h] = size;
    const coords = points.map((t) => t.map((x, i) => x - min[i] + 0.5));
    const labels = coords
      .map(
        ([x, y]) =>
          `<rect x="${x - 0.49}" y="${y - 0.49}" width=".98" height=".98" rx=".07" fill="white" stroke="#dcdce7" stroke-width=".02"/>`,
      )
      .join("");
    map = `<div class="cut-map" style="--tone:${esc(color)};aspect-ratio:${w}/${h};width:min(100%,${w * 4.6}em,${(36 * w) / h}dvh)">
      <svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${labels}
      <polyline points="${coords.map((t) => t.join(",")).join(" ")}" fill="none" stroke="currentColor" stroke-width=".15" stroke-linecap="round" stroke-linejoin="round" />
      ${coords.map(([x, y], i) => `<text x="${x}" y="${y}" dy=".34em" text-anchor="middle" font-weight="650" font-size=".32" stroke="white" stroke-width=".12" paint-order="stroke">${i + 1}</text>`).join("")}</svg>
      ${coords.map(([x, y], i) => (i ? gap(i, cuts.includes(i), `left:${(50 * (x + coords[i - 1][0])) / w}%;top:${(50 * (y + coords[i - 1][1])) / h}%`) : "")).join("")}</div>`;
  }
  const groups = splitAt(cells, cuts);
  return `${map}${strip(
    cells.map((i) => rc(i, p.n)),
    cuts,
    color,
  )}
    <div class="spread wrap"><b>${groups.length} segment${groups.length === 1 ? "" : "s"} · ${groups.map((g) => g.length).join(" + ")} cells</b>
    <div class="flex"><button type="button" class="link" data-cut="regions">Use region borders</button><button type="button" class="link" data-cut="clear">Clear dots</button></div></div>`;
}

export function pickCut(key: string, cuts: number[], cells: number[], p: Puzzle) {
  if (key === "regions") return regionCuts(cells, p.regions);
  if (key === "clear") return [];
  return toggleCut(cuts, +key);
}

export function segmentEditor(
  root: HTMLElement,
  p: Puzzle,
  e: ElementSpec,
  index: number,
  save: (next: ElementSpec) => void,
) {
  let cuts = e.cuts?.filter((i) => i < e.cells.length) ?? [];
  const sum = e.kind === "segmentSum";
  root.innerHTML =
    heading(nameOf(e), "dismiss") +
    `<div class="stack">
    <p class="help">Tap a gap to add or remove a dot. Numbers show the order you drew the line. ${sum ? "Each segment must have the same sum." : "Dots mark the breaks for this machine."}</p>
    <div id="line-cuts" class="stack"></div>
    <div class="pair"><label>Line color<input type="color" id="cut-color" value="${e.color ?? tools[e.kind][2]}"></label><label>Width<input type="number" id="cut-width" min="1" max="48" value="${stroke(e)}"></label></div>
    <p class="danger" role="alert" id="cut-error"></p>
    <div class="spread">${index >= 0 ? button("remove:" + index, "Delete", "trash", "btn danger") : button("dismiss", "Cancel")}
    <button type="button" class="primary" id="cut-save">${index >= 0 ? "Save changes" : "Apply line"}</button></div></div>`;
  const panel = root.querySelector<HTMLElement>("#line-cuts")!;
  const color = root.querySelector<HTMLInputElement>("#cut-color")!;
  const error = root.querySelector<HTMLElement>("#cut-error")!;
  function render() {
    const x = panel.querySelector(".cut-strip")?.scrollLeft ?? 0;
    panel.innerHTML = gridPicker(p, e.cells, cuts, color.value, true);
    panel.querySelector(".cut-strip")!.scrollLeft = x;
    error.textContent = "";
  }
  color.oninput = render;
  panel.onclick = (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-cut]");
    if (!target) return;
    const selector = target.closest(".cut-map")
      ? ".cut-map "
      : target.closest(".cut-strip")
        ? ".cut-strip "
        : "";
    const key = target.dataset.cut!;
    cuts = pickCut(key, cuts, e.cells, p);
    render();
    panel.querySelector<HTMLElement>(selector + `[data-cut="${key}"]`)?.focus({ preventScroll: true });
  };
  root.querySelector<HTMLButtonElement>("#cut-save")!.onclick = () => {
    const width = root.querySelector<HTMLInputElement>("#cut-width")!.valueAsNumber;
    try {
      validateCuts(cuts, e.cells.length, sum);
      if (!Number.isInteger(width) || width < 1 || width > 48) throw Error("Choose a width from 1 to 48.");
      save({ ...e, cuts, color: color.value, width });
    } catch (err) {
      error.textContent = (err as Error).message;
    }
  };
  render();
}
