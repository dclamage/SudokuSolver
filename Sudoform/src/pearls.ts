import { pairKey } from "./grid-geometry.js";
import type { Rule } from "./rules.js";

export type Pearl = "white" | "black";

// A pearl reads its four incident edges and the next straight step in
// each direction. A missing continuation counts as a turn if the loop
// can reach that neighbor. Vertex degree then selects the other edge.
export function pearlRule(slots: Map<number, number>, center: number, color: Pearl): Rule {
  const cells: number[] = [],
    steps = [-64, 1, 64, -1];
  const flags: number[] = [];
  for (const scale of [0, 1])
    for (const step of steps) {
      const a = center + scale * step,
        b = a + step;
      const id = Math.min(a, b) < 0 ? undefined : slots.get(pairKey(a, b));
      flags.push(id === undefined ? 0 : 1 << (cells.push(id) - 1));
    }
  const on: number[] = [],
    off: number[] = [];
  const incident = flags[0] | flags[1] | flags[2] | flags[3];
  for (let d = 0; d < (color === "black" ? 4 : 2); d++) {
    const e = (d + (color === "black" ? 1 : 2)) % 4;
    if (!flags[d] || !flags[e]) continue;
    const pass = flags[d] | flags[e],
      unused = incident ^ pass;
    if (color === "black") {
      if (!flags[4 + d] || !flags[4 + e]) continue;
      on.push(pass | flags[4 + d] | flags[4 + e]);
      off.push(unused);
    } else {
      // At least one adjacent turn, including the case where both turn.
      on.push(pass, pass);
      off.push(unused | flags[4 + d], unused | flags[4 + e]);
    }
  }
  return {
    cells,
    filter(board) {
      let used = 0,
        blocked = 0;
      for (let i = 0; i < cells.length; i++) {
        const v = board[cells[i]];
        if (v === 1) used |= 1 << i;
        else if (v === 2) blocked |= 1 << i;
        else if (!v) return false;
      }
      let must = 255,
        never = 255,
        found = false;
      for (let k = 0; k < on.length; k++) {
        if (on[k] & blocked || off[k] & used) continue;
        found = true;
        must &= on[k];
        never &= off[k];
      }
      if (!found) return false;
      for (let m = (must & ~used) | (never & ~blocked); m; m &= m - 1) {
        const bit = m & -m;
        board[cells[31 - Math.clz32(bit)]] = must & bit ? 1 : 2;
      }
      return true;
    },
  };
}
