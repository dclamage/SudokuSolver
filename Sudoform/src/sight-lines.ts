import type { Rule } from "./rules.js";

export function hasSight(kind: string) {
  return kind === "cave" || kind === "kuromasu";
}

// Up, right, down, left. Each ray lists the nearest cell first.
export function sightRays(n: number, center: number) {
  const column = center % n,
    row = Math.floor(center / n);
  const ray = (count: number, delta: number) =>
    Array.from({ length: count }, (_, i) => center + (i + 1) * delta);
  return [ray(row, -n), ray(n - column - 1, 1), ray(n - row - 1, n), ray(column, -1)];
}

export function visibleCells(rays: number[][], sample: number[], offset: number) {
  const visible = [];
  for (const ray of rays)
    for (const i of ray) {
      if (sample[i + offset] === 1) break;
      visible.push(i);
    }
  return visible;
}

// Each bit represents a possible length before the first dark cell.
// Opposite rays have at most n-1 cells in total, so each sum fits
// in a 16-bit mask even on the largest supported square.
function pairs(a: number, b: number) {
  let values = 0;
  for (; a; a &= a - 1) values |= b << (31 - Math.clz32(a & -a));
  return values;
}

export function sightRule(n: number, center: number, count: number, offset = 0): Rule {
  const rays = sightRays(n, center).map((ray) => ray.map((i) => i + offset));
  const target = count - 1;
  const lengths = new Uint16Array(4);
  return {
    cells: [offset + center, ...rays.flat()],
    filter(b) {
      if (!(b[offset + center] &= 2)) return false;
      for (let k = 0; k < 4; k++) {
        const ray = rays[k];
        let i = 0,
          mask = 0;
        for (; i < ray.length; i++) {
          const v = b[ray[i]];
          if (v & 1) mask |= 1 << i;
          if (!(v & 2)) break;
        }
        if (i === ray.length) mask |= 1 << i;
        lengths[k] = mask;
      }
      const vertical = pairs(lengths[0], lengths[2]),
        horizontal = pairs(lengths[1], lengths[3]);
      let rows = 0,
        columns = 0;
      for (let m = vertical; m; m &= m - 1) {
        const v = 31 - Math.clz32(m & -m),
          h = target - v;
        if (h >= 0 && h < n && horizontal & (1 << h)) {
          rows |= 1 << h;
          columns |= 1 << v;
        }
      }
      if (!rows) return false;
      for (let k = 0; k < 4; k++) {
        const allowed = k & 1 ? rows : columns,
          other = lengths[k ^ 2];
        let support = 0;
        for (let m = lengths[k]; m; m &= m - 1) {
          const d = 31 - Math.clz32(m & -m);
          if ((allowed >>> d) & other) support |= 1 << d;
        }
        if (!support) return false;
        const ray = rays[k],
          prefix = 31 - Math.clz32(support & -support);
        for (let i = 0; i < prefix; i++) b[ray[i]] = 2;
        if (!(support & (support - 1)) && prefix < ray.length) b[ray[prefix]] = 1;
      }
      return true;
    },
  };
}

export function separateDark(n: number, offset = 0): Rule {
  const cells = Array.from({ length: n * n }, (_, i) => i + offset);
  return {
    cells,
    filter(b) {
      for (let i = 0; i < cells.length; i++) {
        const j = cells[i];
        if (b[j] !== 1) continue;
        if (i % n && !(b[j - 1] &= 2)) return false;
        if ((i + 1) % n && !(b[j + 1] &= 2)) return false;
        if (i >= n && !(b[j - n] &= 2)) return false;
        if (i + n < cells.length && !(b[j + n] &= 2)) return false;
      }
      return true;
    },
  };
}
