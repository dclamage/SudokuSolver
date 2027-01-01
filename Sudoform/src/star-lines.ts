import { type Rule, size } from "./rules.js";

// Taking the leftmost available position can never reduce the maximum
// for a line. With a surplus of one, any position can still be a star.
const capacity = new Uint8Array(65536);
const possible = new Uint16Array(65536),
  required = new Uint16Array(65536),
  blocked = new Uint16Array(65536),
  extra = new Uint16Array(65536),
  ready = new Uint8Array(65536);
let extent = 1;
function prepare(mask: number) {
  if (ready[mask]) return;
  ready[mask] = 1;
  const max = capacity[mask];
  for (let m = mask | ((mask << 1) & 65535) | (mask >>> 1); m; m &= m - 1) {
    const d = m & -m;
    const rest = capacity[mask & ~(d | (d << 1) | (d >>> 1))];
    if (d & mask) {
      if (rest + 1 >= max) possible[mask] |= d;
      if (capacity[mask ^ d] < max) required[mask] |= d;
    }
    if (rest < max) blocked[mask] |= d;
    if (rest + 1 < max) extra[mask] |= d;
  }
}
function near(v: number) {
  return v | (v << 1) | (v >>> 1);
}

// Across two adjacent rows (or columns) each star occupies a different
// position, with a gap between any two, regardless of the row it is in.
export function starStrip(a: number[], b: number[], quota: number, offset: number): Rule {
  const n = a.length;
  for (; extent < 1 << n; extent++) {
    const d = extent & -extent;
    capacity[extent] = 1 + capacity[extent & ~(d | (d << 1))];
  }
  const cells = a.concat(b).map((i) => i + offset);
  return {
    cells,
    filter(board) {
      let top = 0,
        bottom = 0,
        x = 0,
        y = 0;
      for (let i = 0; i < n; i++) {
        const u = board[cells[i]],
          v = board[cells[i + n]];
        if (u === 3) top |= 1 << i;
        else if (u === 1) x |= 1 << i;
        else if (!u) return false;
        if (v === 3) bottom |= 1 << i;
        else if (v === 1) y |= 1 << i;
        else if (!v) return false;
      }
      const fixed = x | y;
      if (x & y || fixed & (fixed << 1)) return false;
      const open = ~near(fixed);
      const rx = quota - size[x],
        ry = quota - size[y];
      let u = rx ? top & open : 0,
        v = ry ? bottom & open : 0;
      const sx = capacity[u] - rx,
        sy = capacity[v] - ry;
      if (rx < 0 || ry < 0 || sx < 0 || sy < 0) return false;
      let mustX = 0,
        mustY = 0;
      if (sx < 2 && rx) {
        prepare(u);
        if (sx === 0) {
          v &= ~blocked[u];
          mustX = required[u];
          u = possible[u];
        } else v &= ~extra[u];
      }
      const remaining = capacity[v] - ry;
      if (remaining < 0) return false;
      if (remaining < 2 && ry) {
        prepare(v);
        if (remaining === 0) {
          u &= ~blocked[v];
          mustY = required[v];
          v = possible[v];
        } else u &= ~extra[v];
      }
      const together = u | v;
      const spare = capacity[together] - rx - ry;
      if (spare < 0 || mustX & ~u) return false;
      if (!spare && together) {
        prepare(together);
        const mask = possible[together],
          must = required[together];
        mustX |= must & ~v;
        mustY |= must & ~u;
        u &= mask;
        v &= mask;
        if (mustX & ~u || mustY & ~v) return false;
      }
      for (let m = (top & ~u) | mustX; m; m &= m - 1) {
        const d = m & -m;
        board[cells[31 - Math.clz32(d)]] = mustX & d ? 1 : 2;
      }
      for (let m = (bottom & ~v) | mustY; m; m &= m - 1) {
        const d = m & -m;
        board[cells[n + 31 - Math.clz32(d)]] = mustY & d ? 1 : 2;
      }
      return true;
    },
  };
}
