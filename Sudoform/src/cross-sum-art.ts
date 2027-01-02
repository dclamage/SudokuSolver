import { colOf, rowOf, coordKey } from "./grid-geometry.js";
import { sumKey, type CrossSums } from "./cross-sums.js";
import type { GridGeometry } from "./custom-grid.js";

const ink = "#34304a";
const text = (x: number, y: number, value: string, color: string, size: number) =>
  `<text x="${x}" y="${y}" dy=".34em" fill="${color}" font-weight="650" font-size="${size}" text-anchor="middle">${value}</text>`;

// Draw only the clue cells, leaving answers, candidate positions and
// intentions on the common grid. All printed and interactive geometry
// derives from the very same run anchors.
export function sumArt(s: CrossSums, g: GridGeometry, focus?: number) {
  const split = s.kind === "kakuro";
  const selecting = focus !== undefined;
  let art = "";
  function block(y: number, x: number) {
    const here = g.holes.has(coordKey(y, x));
    if (!here && x >= 0 && y >= 0) return;
    const before = sumKey(y, x, split ? "across" : "around");
    const selected = focus === before || (split && focus === before + 1);
    const box = `x="${x}" y="${y}" width="1" height="1"`;
    art += `<rect ${box} fill="${selected ? "#453189" : ink}" stroke="#756f86" stroke-width=".018"/>`;
    if (!split) {
      const value = s.totals[before];
      if (value !== undefined || selected)
        art +=
          `<circle cx="${x + 0.5}" cy="${y + 0.5}" r=".417" fill="${selected ? "#fff0be" : "white"}"/>` +
          text(x + 0.5, y + 0.5, value === -1 ? "?" : value === undefined ? "+" : String(value), ink, 0.47);
      if (selecting)
        art += `<rect ${box} data-sum-key="${before}" fill="transparent" aria-label="Surrounding sum at R${y + 1}C${x + 1}"/>`;
      return;
    }
    const across = g.sums!.has(before),
      down = g.sums!.has(before + 1);
    if (!across && !down) return;
    art += `<path d="M${x} ${y}l1 1" stroke="#b9b5cb" stroke-width=".032"/>`;
    for (const k of [0, 1]) {
      const key = before + k,
        scope = g.sums!.get(key);
      if (!scope) continue;
      const active = focus === key,
        v = s.totals[key];
      const points = k
        ? `${x},${y} ${x},${y + 1} ${x + 1},${y + 1}`
        : `${x},${y} ${x + 1},${y} ${x + 1},${y + 1}`;
      if (active) art += `<polygon points="${points}" fill="#ffe5a4"/>`;
      if (v > 0 || selecting)
        art += text(
          x + (k ? 0.285 : 0.715),
          y + (k ? 0.715 : 0.285),
          v > 0 ? String(v) : "+",
          active ? ink : v > 0 ? "white" : "#c4c0de",
          v >= 10 ? 0.313 : 0.37,
        );
      if (selecting) {
        const hit = across && down ? `polygon points="${points}"` : `rect ${box}`;
        art += `<${hit} data-sum-key="${key}" aria-label="${k ? "Down" : "Across"} sum starting at ${g.name(scope.cells[0])}" fill="transparent"/>`;
      }
    }
  }
  if (split) {
    for (let x = -1; x < g.width; x++) block(-1, x);
    for (let y = 0; y < g.height; y++) block(y, -1);
  }
  for (const id of g.holes) block(rowOf(id), colOf(id));
  return `<g pointer-events="${selecting ? "auto" : "none"}">${art}</g>`;
}
