import { bit, digit, low, size, type Rule } from "./rules.js";

// A distinct prefix of length k must include k at the start. Each
// feasible set for the remaining k-1 digits also fixes the suffix set.
// The house propagator handles assignments within each set.
export function xSumHouse(cells: number[], target: number): Rule {
  const n = cells.length,
    full = (1 << n) - 1;
  const splits: { head: number; inside: number; outside: number; k: number }[] = [];
  for (let m = 1; m <= full; m++) {
    const k = size[m];
    if (!(m & bit(k))) continue;
    let sum = 0;
    for (let v = m; v; v &= v - 1) sum += digit(low(v));
    if (sum === target) splits.push({ head: bit(k), inside: m ^ bit(k), outside: full ^ m, k });
  }
  const support = new Uint16Array(n);
  return {
    cells,
    filter(b) {
      support.fill(0);
      splits: for (let t = 0; t < splits.length; t++) {
        const { head, inside, outside, k } = splits[t];
        if (!(b[cells[0]] & head)) continue;
        let seen = head;
        for (let i = 1; i < n; i++) {
          const mask = b[cells[i]] & (i < k ? inside : outside);
          if (!mask) continue splits;
          seen |= mask;
        }
        if (seen !== full) continue;
        support[0] |= head;
        for (let i = 1; i < n; i++) support[i] |= i < k ? inside : outside;
      }
      if (!support[0]) return false;
      for (let i = 0; i < n; i++) b[cells[i]] &= support[i];
      return true;
    },
  };
}

// A zero mask has no height against which to compare.
function aboveLowest(mask: number) {
  return -(low(mask) << 1);
}
function belowHighest(mask: number) {
  return mask ? bit(digit(mask)) - 1 : 0;
}

// Track possible skyline heights for each visibility count. A building
// either stays under a reachable height or raises it. Walk back from the
// tallest building to discard prefixes that cannot reach the target.
export function skyHouse(cells: number[], target: number): Rule {
  const n = cells.length;
  if (!Number.isInteger(target) || target < 1 || target > n) return { cells, filter: () => false };
  const width = target + 1;
  const states = new Uint16Array(n * width);
  return {
    cells,
    filter(b) {
      states[1] = b[cells[0]];
      for (let i = 1; i < n; i++) {
        const v = b[cells[i]],
          offset = i * width;
        const hidden = aboveLowest(v);
        let smaller = 0;
        for (let c = 1; c <= target; c++) {
          const previous = states[offset - width + c];
          states[offset + c] = (previous & hidden) | (v & smaller);
          smaller = aboveLowest(previous);
        }
      }
      const last = (n - 1) * width;
      if (!(states[last + target] & bit(n))) return false;
      states.fill(0, last, last + target);
      states[last + target] = bit(n);
      for (let i = n - 1; i > 0; i--) {
        const v = b[cells[i]],
          offset = i * width;
        let support = 0;
        for (let c = 1; c <= target; c++) {
          const previous = states[offset - width + c];
          const equal = previous & states[offset + c];
          const raise = c < target ? v & states[offset + c + 1] : 0;
          support |= v & belowHighest(equal);
          support |= raise & aboveLowest(previous);
          states[offset - width + c] = (equal & aboveLowest(v)) | (previous & belowHighest(raise));
        }
        if (!(b[cells[i]] &= support)) return false;
      }
      return !!(b[cells[0]] &= states[1]);
    },
  };
}

// Before the first hidden building the heights rise strictly. Each
// possible break leaves the rest of the row unrestricted. Track all
// prefixes and breaks in two linear passes, even for a playable clue.
export function hiddenSky(cells: number[], clue: number | { output: number }, unique: boolean): Rule {
  const n = cells.length;
  if (typeof clue === "number" && (!Number.isInteger(clue) || clue < 1 || clue > 16))
    return { cells, filter: () => false };
  const fixed = typeof clue === "number" ? bit(clue) : 0;
  const output = typeof clue === "number" ? -1 : clue.output;
  const prefix = new Uint16Array(n);
  const breaks = new Uint16Array(n);
  return {
    cells: output < 0 ? cells : [output, ...cells],
    filter(b) {
      const target = output < 0 ? fixed : b[output];
      // In a house, a known target must occur exactly at the break.
      const once = unique && size[target] === 1 ? target : 0;
      let first = n, options = 0;
      prefix[0] = b[cells[0]] & ~once;
      for (let i = 1; i < n; i++) {
        const prev = prefix[i - 1];
        const mask = b[cells[i]];
        if (!mask) return false;
        const blocked = unique ? belowHighest(prev) : (1 << digit(prev)) - 1;
        const hidden = mask & target & blocked;
        breaks[i] = hidden;
        prefix[i] = mask & ~once & aboveLowest(prev);
        if (hidden) {
          options |= hidden;
          if (first === n) first = i;
        }
        if (once && mask === once) {
          if (!hidden) return false;
          // Earlier breaks would repeat this fixed target in the suffix.
          breaks.fill(0, 0, i);
          first = i;
        }
      }
      if (!options) return false;
      if (output >= 0) b[output] = options;
      let visible = 0;
      for (let i = n - 1; i >= 0; i--) {
        const hidden = breaks[i];
        const suffix = i > first ? b[cells[i]] & ~once : 0;
        b[cells[i]] = visible | hidden | suffix;
        if (i) {
          const blockers = unique ? aboveLowest(hidden) : -low(hidden);
          visible = prefix[i - 1] & (belowHighest(visible) | blockers);
        }
      }
      return true;
    },
  };
}
