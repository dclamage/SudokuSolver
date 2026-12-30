import { locationOf, spot } from "./exterior.js";
import type { ElementSpec, Puzzle } from "./model.js";
import type { Path, Point, Scene } from "./scene.js";

export const sources = (e: ElementSpec) => e.cells.slice(0, e.triggers ?? 1);
export const targets = (e: ElementSpec) => e.cells.slice(e.triggers ?? 1);
export const boardSpan = (p: Puzzle) => p.n + (p.perimeterFog ? 2 : 0);

export function shownCells(p: Puzzle, entered: (id: number) => boolean) {
  const n = p.n;
  const links = p.elements.filter((e) => e.kind === "reveal");
  const lit = new Set(p.elements.filter((e) => e.kind === "light").flatMap((e) => e.cells));
  if (!lit.size && !links.length) return null;
  if (links.length) {
    for (const e of links) if (sources(e).every(entered)) for (const id of targets(e)) lit.add(id);
  } else {
    const border = Number(!!p.perimeterFog);
    for (let i = 0; i < n * n; i++)
      if (entered(i)) {
        const [y, x] = locationOf(n, i);
        for (let r = Math.max(-border, y - 1); r <= Math.min(n - 1 + border, y + 1); r++)
          for (let c = Math.max(-border, x - 1); c <= Math.min(n - 1 + border, x + 1); c++)
            lit.add(spot(n, r, c));
      }
  }
  return lit;
}

// A geometric check only. Solvers might also deduce covered digits.
export function reachableLights(p: Puzzle) {
  let lit = shownCells(p, () => false) ?? new Set<number>();
  const stages = [lit];
  for (;;) {
    const next = shownCells(p, (i) => lit.has(i) && !p.givens[i]);
    if (!next || next.size === lit.size) return stages;
    stages.push(next);
    lit = next;
  }
}

export function outerClue(n: number, e: ElementSpec) {
  const [[y, x], [r, c]] = e.cells.slice(0, 2).map((i) => locationOf(n, i));
  return spot(n, y + Math.sign(y - r), x + Math.sign(x - c));
}

// A thick diagonal can expose a wedge in a third cell even while both
// endpoint cells are hidden. Leave room for each round cap on its own side
// of the vertex. Use the same geometry in SVG and SudokuPad.
export function cornerSafe(path: Path): Path[] {
  const pts = path.wayPoints;
  const parts: Point[][] = [];
  let run: Point[] = [pts[0]];
  for (let j = 1; j < pts.length; j++) {
    const a = pts[j - 1],
      z = pts[j];
    const dy = z[0] - a[0],
      dx = z[1] - a[1];
    if (Math.abs(dy) < 1e-7 || Math.abs(dx) < 1e-7) {
      run.push(z);
      continue;
    }
    const gap = (path.thickness / 128 + 0.008) / Math.min(Math.abs(dy), Math.abs(dx));
    const at = (t: number): Point => [a[0] + dy * t, a[1] + dx * t];
    let last = 0;
    for (
      let y = dy > 0 ? Math.floor(a[0]) + 1 : Math.ceil(a[0]) - 1;
      dy > 0 ? y < z[0] : y > z[0];
      y += Math.sign(dy)
    ) {
      const t = (y - a[0]) / dy,
        x = a[1] + dx * t;
      if (Math.abs(x - Math.round(x)) > 1e-6 || t <= last + gap || t >= 1 - gap) continue;
      run.push(at(t - gap));
      parts.push(run);
      run = [at(t + gap)];
      last = t + gap;
    }
    run.push(z);
  }
  if (!parts.length) return [path];
  parts.push(run);
  return parts.map((wayPoints, i) => ({
    ...path,
    wayPoints,
    headLength: i === parts.length - 1 ? path.headLength : undefined,
  }));
}
export function trimCorners(s: Scene) {
  s.lines = s.lines.flatMap(cornerSafe);
  const arrows = s.arrows;
  s.arrows = [];
  for (const a of arrows) {
    const parts = cornerSafe(a);
    s.arrows.push(parts.pop()!);
    s.lines.push(...parts);
  }
}

export function padScene(s: Scene, p: Puzzle) {
  const shift = ([y, x]: Point): Point => [y + 1, x + 1];
  for (const shape of [...s.overlays, ...s.underlays]) shape.center = shift(shape.center);
  for (const path of [...s.lines, ...s.arrows]) path.wayPoints = path.wayPoints.map(shift);
  for (const cage of s.cages) cage.cells = cage.cells.map(shift);
  const n = p.n;
  for (let k = 0; k <= n; k++) {
    const thickness = k === 0 || k === n ? 3.5 : 1;
    s.lines.push(
      {
        color: "#222134",
        thickness,
        target: "cell-grids",
        wayPoints: [
          [k + 1, 1],
          [k + 1, n + 1],
        ],
      },
      {
        color: "#222134",
        thickness,
        target: "cell-grids",
        wayPoints: [
          [1, k + 1],
          [n + 1, k + 1],
        ],
      },
    );
  }
  s.lines.push({
    color: "#00000000",
    thickness: 0,
    target: "overlay",
    wayPoints: [
      [0, 0],
      [n + 2, n + 2],
    ],
  });
}
