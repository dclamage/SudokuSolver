import { bit, digit, size, type Board } from "./rules.js";

// In a cyclic 9×9 Latin square, the symbol is a row offset plus a column
// offset modulo 9. In each band choose the three offsets of one residue
// modulo 3. In each stack use all three residues. Each box now sees all 9.
function offsets(sameResidue: boolean, gap: number) {
  const path = new Uint8Array(9);
  const list: Uint8Array[] = [];
  function extend(i: number, used: number) {
    if (i === 9) {
      list.push(path.slice());
      return;
    }
    for (let v = 0; v < 9; v++) {
      if (used & (1 << v)) continue;
      const step = Math.abs(path[i - 1] - v);
      if (step <= gap || 9 - step <= gap) continue;
      if (i % 3 && (path[i - 1] % 3 === v % 3) !== sameResidue) continue;
      if (i % 3 === 2 && (path[i - 2] % 3 === v % 3) !== sameResidue) continue;
      path[i] = v;
      extend(i + 1, used | (1 << v));
    }
  }
  extend(1, 1);
  return list;
}

// Consecutive digits must occupy nearby positions on the symbol cycle.
// Neighboring grid cells use offsets farther apart than this, so they
// cannot be consecutive, even when the offsets wrap around.
function family(gap: number) {
  const rows = offsets(true, gap);
  const columns = offsets(false, gap);
  const orders: Uint8Array[] = [];
  const path = new Uint8Array(9);
  function place(d: number, previous: number) {
    if (d === 10) {
      orders.push(path.slice());
      return;
    }
    for (let step = -gap; step <= gap; step++) {
      const next = (9 + previous + step) % 9;
      if (path[next]) continue;
      path[next] = d;
      place(d + 1, next);
      path[next] = 0;
    }
  }
  path[0] = 1;
  place(2, 0);
  return { rows, columns, orders };
}

let families: ReturnType<typeof family>[] | undefined;

// These are suggestions only. The caller checks each one against the full
// puzzle. Failing to find a witness says nothing about the missing digits.
export function cyclicWitnesses(b: Board, saturated: Board, accept: (sol: Board) => boolean, limit = 16384) {
  let anchor = -1;
  const fixed: number[] = [];
  for (let i = 0; i < b.length; i++) {
    if (size[b[i]] !== 1) continue;
    if (anchor < 0) anchor = i;
    else fixed.push(i);
  }
  if (fixed.length > 2) return;
  families ??= [family(1), family(2)];
  const sol = new Uint16Array(81);
  for (let t = 0; t < limit; t++) {
    const { rows, columns, orders } = families[(t >> 1) & 1];
    // Visit different permutations early. The stride is coprime to the
    // family sizes. Try both orientations and alternate the two gaps.
    const k = (t >> 2) * 65537;
    const order = orders[k % orders.length];
    const index = Math.floor(k / orders.length);
    const x = rows[index % rows.length];
    const y = columns[Math.floor(index / rows.length) % columns.length];
    const r = t & 1 ? x : y;
    const c = t & 1 ? y : x;
    let start = 0;
    if (anchor >= 0)
      start = (18 + order.indexOf(digit(b[anchor])) - r[Math.floor(anchor / 9)] - c[anchor % 9]) % 9;
    shifts: for (let shift = start; shift < (anchor < 0 ? 9 : start + 1); shift++) {
      for (let j = 0; j < fixed.length; j++) {
        const i = fixed[j];
        if (digit(b[i]) !== order[(r[Math.floor(i / 9)] + c[i % 9] + shift) % 9]) continue shifts;
      }
      let useful = false;
      for (let i = 0; i < 81; i++) {
        const d = bit(order[(r[Math.floor(i / 9)] + c[i % 9] + shift) % 9]);
        if (!(b[i] & d)) continue shifts;
        if (!(saturated[i] & d)) useful = true;
        sol[i] = d;
      }
      if (useful && accept(sol)) return;
    }
  }
}
