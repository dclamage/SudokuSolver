import { bit, digit, low, type Board, type Rule } from "./rules.js";

export type Comparison = "==" | "!=" | ">=" | "<=" | ">" | "<";

// A linear expression carries a conservative bound on every intermediate
// so that simplifying it cannot bypass the linked language's safe integers.
export interface Linear {
  terms: [number, number][];
  offset: number;
  bound: number;
}
export const constant = (offset: number): Linear => ({ terms: [], offset, bound: Math.abs(offset) });
export function linearInput(ids: number[], decimal = false): Linear | undefined {
  if (decimal && ids.length > 13) return;
  const terms: [number, number][] = [];
  let bound = 0;
  for (let i = 0; i < ids.length; i++) {
    const w = decimal ? 10 ** (ids.length - i - 1) : 1;
    terms.push([ids[i], w]);
    bound += 16 * w;
  }
  return { terms, offset: 0, bound };
}

export function combine(a: Linear, b: Linear, op: string): Linear | undefined {
  if (op === "*" && a.terms.length && b.terms.length) return;
  if (op === "*" && b.terms.length) [a, b] = [b, a];
  const factor = op === "*" ? b.offset : op === "-" ? -1 : 1;
  const bound = op === "*" ? a.bound * b.bound : a.bound + b.bound;
  if (bound > 2 ** 49) return;
  if (op === "*")
    return { terms: a.terms.map(([i, w]) => [i, w * factor]), offset: a.offset * factor, bound };
  const terms = a.terms.slice();
  for (const [i, w] of b.terms) terms.push([i, w * factor]);
  return { terms, offset: a.offset + b.offset * factor, bound };
}

function gcd(a: number, b: number) {
  while (b) {
    const r = a % b;
    a = b;
    b = r;
  }
  return a;
}

// Resolve all aliases before computing bounds. One slot receives one
// coefficient, even when several input letters or positions refer to it.
export function signedSum(
  slots: number[],
  weights: number[],
  target: number,
  comparison: Comparison = "==",
): Rule {
  if (slots.length !== weights.length || !Number.isSafeInteger(target))
    throw Error("Check the signed sum and its weights.");
  const combined = new Map<number, number>();
  let bound = Math.abs(target);
  for (let j = 0; j < slots.length; j++) {
    const w = weights[j];
    if (!Number.isSafeInteger(w)) throw Error("Use whole numbers as weights.");
    bound += 16 * Math.abs(w);
    combined.set(slots[j], (combined.get(slots[j]) ?? 0) + w);
  }
  if (bound > 2 ** 50) throw Error("Use smaller numbers in the signed sum.");
  const cells: number[] = [],
    coeffs: number[] = [];
  let divisor = 0;
  for (const [i, w] of combined)
    if (w) {
      cells.push(i);
      coeffs.push(w);
      divisor = gcd(divisor, Math.abs(w));
    }
  if (comparison === "<") {
    comparison = "<=";
    target--;
  }
  if (comparison === ">") {
    comparison = ">=";
    target++;
  }
  const eq = comparison === "==",
    ne = comparison === "!=";
  const upper = eq || comparison === "<=",
    lower = eq || comparison === ">=";
  if (divisor > 1) {
    if ((eq || ne) && target % divisor) return { cells: [], filter: () => ne };
    target = upper ? Math.floor(target / divisor) : Math.ceil(target / divisor);
    for (let i = 0; i < coeffs.length; i++) coeffs[i] /= divisor;
  }
  const length = cells.length;
  // With two free cells one pass over a single mask gives exact support
  // for both. On wider inputs spend only linear time tightening bounds.
  function pair(b: Board, a: number, c: number, rest: number) {
    const x = cells[a],
      y = cells[c],
      m = b[y],
      u = coeffs[a],
      v = coeffs[c];
    let left = 0,
      right = 0;
    for (let bits = b[x]; bits; bits &= bits - 1) {
      const d = low(bits),
        other = (rest - u * digit(d)) / v;
      if (other >= 1 && other <= 16 && Number.isInteger(other) && m & bit(other)) {
        left |= d;
        right |= bit(other);
      }
    }
    if (!left) return false;
    b[x] = left;
    b[y] = right;
    return true;
  }
  return {
    cells,
    signed: eq ? { weights: coeffs, target } : undefined,
    filter(b) {
      let min = 0,
        max = 0,
        rest = target,
        free = 0,
        a = -1,
        c = -1;
      for (let k = 0; k < length; k++) {
        const m = b[cells[k]],
          w = coeffs[k];
        if (!m) return false;
        if (!(m & (m - 1))) {
          rest -= w * digit(m);
          continue;
        }
        c = a;
        a = k;
        free++;
        const lo = digit(low(m)),
          hi = digit(m);
        min += w * (w > 0 ? lo : hi);
        max += w * (w > 0 ? hi : lo);
      }
      if (ne) {
        if (!free) return rest !== 0;
        if (free === 1) {
          const d = rest / coeffs[a];
          if (Number.isInteger(d) && d >= 1 && d <= 16) b[cells[a]] &= ~bit(d);
        }
        return true;
      }
      if ((upper && rest < min) || (lower && rest > max)) return false;
      if (!free) return true;
      if (eq && free === 2) return pair(b, a, c, rest);
      const up = upper ? rest - min : Infinity,
        down = lower ? max - rest : Infinity;
      for (let k = 0; k < length; k++) {
        const i = cells[k],
          m = b[i];
        if (!(m & (m - 1))) continue;
        const w = coeffs[k],
          abs = Math.abs(w),
          lo = digit(low(m)),
          hi = digit(m);
        const highSlack = w > 0 ? up : down,
          lowSlack = w > 0 ? down : up;
        let keep = m;
        if (abs * (hi - lo) > highSlack) keep &= (1 << (lo + Math.floor(highSlack / abs))) - 1;
        if (abs * (hi - lo) > lowSlack) keep &= ~((1 << (hi - 1 - Math.floor(lowSlack / abs))) - 1);
        if (!keep) return false;
        b[i] = keep;
      }
      return true;
    },
  };
}
