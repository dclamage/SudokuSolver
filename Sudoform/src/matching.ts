import { type Rule, digit, low, type Board, size } from "./rules.js";

// A full house has a perfect matching between cells and symbols. Given
// one matching, another possible edge must lie on an alternating cycle.
// Contract the matched edges and close reachability on n bit masks.
export function matching(cells: number[]): Rule {
  const n = cells.length,
    owner = new Int16Array(n),
    reach = new Uint16Array(n);
  let seen = 0;
  function augment(b: Board, i: number): boolean {
    for (let m = b[i] & ~seen; m; m &= m - 1) {
      const d = low(m);
      if (seen & d) continue;
      seen |= d;
      const j = digit(d) - 1;
      if (owner[j] < 0 || augment(b, owner[j])) {
        owner[j] = i;
        return true;
      }
    }
    return false;
  }
  return {
    cells,
    house: true,
    distinct: true,
    filter(b) {
      let fixed = 0,
        open = 0;
      for (const i of cells) {
        const m = b[i];
        if (!m) return false;
        if (size[m] === 1) {
          if (fixed & m) return false;
          fixed |= m;
        } else open |= m;
      }
      if (size[fixed | open] < n) return false;
      let uniform = true;
      for (const i of cells)
        if (size[b[i]] > 1) {
          if (!(b[i] &= ~fixed)) return false;
          if (b[i] !== (open & ~fixed)) uniform = false;
        }
      if (uniform) return true;
      owner.fill(-1);
      let used = 0;
      for (const i of cells) {
        const d = low(b[i] & ~used);
        if (!d) {
          seen = 0;
          if (!augment(b, i)) return false;
          used = 0;
          for (let j = 0; j < n; j++) if (owner[j] >= 0) used |= 1 << j;
        } else {
          owner[digit(d) - 1] = i;
          used |= d;
        }
      }
      for (let j = 0; j < n; j++) reach[j] = b[owner[j]];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (reach[i] & (1 << j)) reach[i] |= reach[j];
      for (let j = 0; j < n; j++) {
        const i = owner[j];
        for (let m = b[i]; m; m &= m - 1) {
          const d = low(m);
          if (!(reach[digit(d) - 1] & (1 << j))) b[i] &= ~d;
        }
      }
      return true;
    },
  };
}
