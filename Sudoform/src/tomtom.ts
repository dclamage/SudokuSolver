import type { ElementSpec } from "./model.js";
import { binary, bit, digit, low, type Rule } from "./rules.js";

export const operators = { "+": "+", "-": "−", "*": "×", "/": "÷" };
export type Operator = keyof typeof operators;

export function arithmeticLabel(e: ElementSpec) {
  if (e.value === undefined) return e.label === "?" ? "?" : "";
  return e.value.toString() + (e.operation ? operators[e.operation] : "");
}

// The largest digit is the first operand. Multiplying both sides by
// the product of all digits avoids division and handles tied maxima.
export function fitsArithmetic(
  value: number,
  operation: Operator | undefined,
  sum: number,
  product: number,
  max: number,
) {
  return (
    ((!operation || operation === "+") && sum === value) ||
    ((!operation || operation === "-") && 2 * max - sum === value) ||
    ((!operation || operation === "*") && product === value) ||
    ((!operation || operation === "/") && value > 0 && max * max === value * product)
  );
}

export function arithmeticRule(n: number, e: ElementSpec, houses: number[][] = []): Rule {
  const { cells, operation } = e,
    target = e.value!,
    length = cells.length;
  if (length === 1) {
    const mask = target >= 1 && target <= n ? bit(target) : 0;
    return { cells, filter: (b) => !!(b[cells[0]] &= mask) };
  }
  if (length === 2) {
    const same = houses.some((h) => h.includes(cells[0]) && h.includes(cells[1]));
    return binary(
      n,
      (a, b) => (!same || a !== b) && fitsArithmetic(target, operation, a + b, a * b, Math.max(a, b)),
    )(cells[0], cells[1]);
  }

  // Prefix bounds are cheap even for a cage too large to tabulate. They
  // become exact on a complete assignment. All digits are positive.
  const plus = !operation || operation === "+",
    minus = !operation || operation === "-",
    times = (!operation || operation === "*") && target > 0,
    divide = (!operation || operation === "/") && target > 0 && target <= n;
  function possible(
    minSum: number,
    maxSum: number,
    minProduct: number,
    maxProduct: number,
    lo: number,
    hi: number,
  ) {
    return (
      (plus && minSum <= target && target <= maxSum) ||
      (minus && 2 * lo - maxSum <= target && target <= 2 * hi - minSum) ||
      (times && minProduct <= target && target <= maxProduct) ||
      (divide && lo * lo <= target * maxProduct && target * minProduct <= hi * hi)
    );
  }
  function table(): Rule | undefined {
    if (length > 8) return;
    const conflicts = cells.map((i, j) =>
      cells
        .slice(0, j)
        .map((_, k) => k)
        .filter((k) => houses.some((h) => h.includes(i) && h.includes(cells[k]))),
    );
    const values = new Uint16Array(length),
      rows: number[] = [];
    let budget = 32000;
    function build(j: number, sum: number, product: number, max: number): boolean {
      if (--budget < 0) return false;
      const left = length - j;
      if (!left) {
        if (fitsArithmetic(target, operation, sum, product, max)) {
          if (rows.length >= 2048 * length) return false;
          for (let k = 0; k < length; k++) rows.push(values[k]);
        }
        return true;
      }
      if (!possible(sum + left, sum + left * n, product, product * n ** left, max, n)) return true;
      let mask = (1 << n) - 1;
      for (const k of conflicts[j]) mask &= ~values[k];
      for (; mask; mask &= mask - 1) {
        values[j] = low(mask);
        const d = digit(values[j]);
        if (!build(j + 1, sum + d, product * d, Math.max(max, d))) return false;
      }
      return true;
    }
    if (!build(0, 0, 1, 0)) return;
    const tuples = Uint16Array.from(rows),
      support = new Uint16Array(length);
    return {
      cells,
      filter(b) {
        support.fill(0);
        // Each ordered tuple is represented once, even if more than one
        // operation reaches the target.
        next: for (let i = 0; i < tuples.length; i += length) {
          for (let j = 0; j < length; j++) if (!(b[cells[j]] & tuples[i + j])) continue next;
          let done = true;
          for (let j = 0; j < length; j++) {
            support[j] |= tuples[i + j];
            if (support[j] !== b[cells[j]]) done = false;
          }
          if (done) return true;
        }
        if (!support[0]) return false;
        for (let j = 0; j < length; j++) b[cells[j]] = support[j];
        return true;
      },
    };
  }
  const small = table();
  if (small) return small;
  let factors = 0;
  for (let d = 1; d <= n; d++) if (target % d === 0) factors |= bit(d);
  return {
    cells,
    filter(b) {
      let minSum = 0,
        maxSum = 0,
        minProduct = 1,
        maxProduct = 1,
        lo = 0,
        hi = 0;
      for (let j = 0; j < length; j++) {
        const m = b[cells[j]],
          a = digit(low(m)),
          z = digit(m);
        if (!m) return false;
        minSum += a;
        maxSum += z;
        minProduct *= a;
        maxProduct *= z;
        lo = Math.max(lo, a);
        hi = Math.max(hi, z);
      }
      if (!possible(minSum, maxSum, minProduct, maxProduct, lo, hi)) return false;
      // Tighten a candidate by replacing only this cell's bounds.
      // An inexact product above the safe integer range stays an upper
      // bound, never a reason to discard a potentially viable candidate.
      for (let j = 0; j < length; j++) {
        const slot = cells[j],
          m = b[slot];
        if (!(m & (m - 1))) continue;
        const a = digit(low(m)),
          z = digit(m);
        const small = minProduct / a,
          large = Number.isSafeInteger(maxProduct) ? maxProduct / z : Infinity;
        let keep = 0;
        for (let mask = m; mask; mask &= mask - 1) {
          const flag = low(mask),
            d = digit(flag);
          const totalLow = minSum - a + d,
            totalHigh = maxSum - z + d,
            maxLow = Math.max(lo, d);
          if (
            (plus && totalLow <= target && target <= totalHigh) ||
            (minus && 2 * maxLow - totalHigh <= target && target <= 2 * hi - totalLow) ||
            (times && factors & flag && small * d <= target && target <= large * d) ||
            (divide && maxLow * maxLow <= target * large * d && target * small * d <= hi * hi)
          )
            keep |= flag;
        }
        if (!keep) return false;
        b[slot] = keep;
      }
      return true;
    },
  };
}
