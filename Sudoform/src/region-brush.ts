import type { RegionBrush, RegionMark } from "./region-clues.js";

const directions = ["North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"];
const arrows = "↑↗→↘↓↙←↖";

export function brushPanel(host: HTMLElement, change: () => void) {
  const near: RegionBrush = { kind: "near", include: true, directions: 255 };
  const sight: RegionBrush = { kind: "sight", include: true, directions: 85 };
  const toggle = (k: number) =>
    k < 0
      ? '<button class="btn" aria-label="Count the clue cell" data-dir="-1"></button>'
      : `<button class="btn" aria-label="${directions[k]}" data-dir="${k}">${arrows[k]}</button>`;
  host.innerHTML = `<div class="cc-pad" role="group" aria-label="Count directions">${[7, 0, 1, 6, -1, 2, 5, 4, 3].map(toggle).join("")}</div>
    <div class="cc-presets"><div class="brushes">
    <button class="btn" data-rays="255">All 8</button><button class="btn" data-rays="85">+</button>
    <button class="btn" data-rays="170">×</button></div>
    <label class="flex"><input type="checkbox">Include center</label>
    <small></small></div>`;
  const include = host.querySelector("input")!;
  const pad = host.querySelectorAll<HTMLButtonElement>("[data-dir]");
  const presets = host.querySelectorAll<HTMLButtonElement>("[data-rays]");
  const text = host.querySelector("small")!;
  let brush = near;
  function show(current: RegionBrush | undefined) {
    host.hidden = !current;
    if (!current) return;
    brush = current;
    for (const b of pad) {
      const dir = Number(b.dataset.dir);
      const active = dir < 0 ? brush.include : !!(brush.directions & (1 << dir));
      b.setAttribute("aria-pressed", String(active));
      if (dir < 0) b.textContent = active ? "●" : "○";
      b.disabled = dir >= 0 && brush.directions === 1 << dir;
    }
    for (const b of presets)
      b.setAttribute("aria-pressed", String(brush.directions === Number(b.dataset.rays)));
    include.checked = brush.include;
    text.textContent =
      brush.kind === "near"
        ? "Count neighbors in this region in the selected directions."
        : "Count cells along each arrow up to the first region border.";
  }
  for (const b of pad)
    b.onclick = () => {
      const dir = Number(b.dataset.dir);
      if (dir < 0) brush.include = !brush.include;
      else brush.directions ^= 1 << dir;
      change();
    };
  for (const b of presets) {
    b.setAttribute(
      "aria-label",
      b.dataset.rays === "255"
        ? "All directions"
        : b.dataset.rays === "85"
          ? "Orthogonal directions"
          : "Diagonal directions",
    );
    b.onclick = () => {
      brush.directions = Number(b.dataset.rays);
      change();
    };
  }
  include.onchange = () => {
    brush.include = include.checked;
    change();
  };
  return { near, sight, show };
}

export function sameBrush(a: RegionMark, b: RegionBrush) {
  return a.kind === b.kind && a.include === b.include && a.directions === b.directions;
}
export function brushName(m: RegionMark) {
  const names = directions.filter((_, i) => m.directions & (1 << i));
  return (
    (m.kind === "near" ? "Count" : "Sight") +
    " · " +
    (names.length === 8 ? "All directions" : names.join(", ")) +
    (m.include ? " including center" : " excluding center")
  );
}
