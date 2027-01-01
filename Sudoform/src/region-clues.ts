// Compass bits run clockwise from north. Keep all eight even at a
// boundary so the same brush and its artwork work at every position.
export const compass = [
  [-1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
] as const;

export interface RegionBrush {
  kind: "near" | "sight";
  directions: number;
  include: boolean;
}
export interface RegionMark extends RegionBrush {
  at: number;
}

export function checkRegionMarks(n: number, marks: RegionMark[]) {
  if (!Array.isArray(marks) || marks.length > n * n) throw Error("Use one region clue per cell.");
  const seen = new Set<number>();
  for (const m of marks) {
    if (!m || !Number.isInteger(m.at) || m.at < 0 || m.at >= n * n || seen.has(m.at))
      throw Error("Use one region clue per cell.");
    if (
      (m.kind !== "sight" && m.kind !== "near") ||
      !Number.isInteger(m.directions) ||
      m.directions < 1 ||
      m.directions > 255 ||
      typeof m.include !== "boolean"
    )
      throw Error("Choose a region count or sight clue with at least one direction.");
    seen.add(m.at);
  }
}

export function regionRays(n: number, at: number, m: RegionBrush) {
  const rays: number[][] = [];
  for (let k = 0; k < 8; k++) {
    if (!(m.directions & (1 << k))) continue;
    const [dy, dx] = compass[k],
      ray = [at];
    let y = Math.floor(at / n) + dy,
      x = (at % n) + dx;
    while (y >= 0 && y < n && x >= 0 && x < n) {
      ray.push(y * n + x);
      if (m.kind === "near") break;
      x += dx;
      y += dy;
    }
    if (ray.length > 1) rays.push(ray);
  }
  // A stamp aimed off the edge contributes only its own cell.
  if (!rays.length) rays.push([at]);
  return rays;
}

export function markValue(rays: number[][], include: boolean, labels: ArrayLike<number>, offset = 0) {
  const here = labels[offset + rays[0][0]];
  let value = +include;
  for (let k = 0; k < rays.length; k++) {
    const ray = rays[k];
    for (let j = 1; j < ray.length && labels[offset + ray[j]] === here; j++) value++;
  }
  return value;
}

export function markRules(marks: RegionMark[]) {
  const text: string[] = [];
  if (marks.some((m) => m.kind === "near"))
    text.push(
      "A teal ring counts neighboring cells in its own region in the directions marked by dots. A ring without dots uses all eight neighbors.",
    );
  if (marks.some((m) => m.kind === "sight"))
    text.push(
      "A purple ring counts cells seen in its own region along the marked arrows. Each direction stops at the first region border or the edge of the grid.",
    );
  if (marks.length)
    text.push(
      marks.every((m) => m.include)
        ? "Count the ringed cell once."
        : marks.every((m) => !m.include)
          ? "Do not count the ringed cell."
          : "Count a solid ring’s own cell once. A dashed ring excludes its own cell.",
    );
  return text;
}
