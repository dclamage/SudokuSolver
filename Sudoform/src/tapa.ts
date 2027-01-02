import type { Rule } from "./rules.js";

// Field entries 0, 1 and 2 are blank, dark and light. The remaining
// values encode a light cell with its sorted digits, including "0".
export const tapaBase = 4;
// Keep wildcards separate from existing numeric codes, even invalid
// codes such as a length nine. In the new range only, 9 encodes ?.
const wildcardBase = 10000;
export const tapaDigits = (v: number) =>
  v >= wildcardBase ? String(v - wildcardBase).replaceAll("9", "?") : String(v - tapaBase);
export const tapaLabel = (v: number) => [...tapaDigits(v)].join("·");

function clue(bits: number) {
  if (bits === 255) return tapaBase + 8;
  const lengths: number[] = [];
  let start = 0;
  while (bits & (1 << start)) start++;
  let length = 0;
  for (let k = 1; k <= 8; k++) {
    if (bits & (1 << ((start + k) & 7))) length++;
    else if (length) {
      lengths.push(length);
      length = 0;
    }
  }
  return tapaBase + Number(lengths.sort().join(""));
}

export const tapaClues = Array.from({ length: 256 }, (_, i) => clue(i));
export const tapaValues = [...new Set(tapaClues)].sort((a, b) => a - b);

// Generate the positive runs. The optional player interpretation of
// a lone ? adds the empty ring without changing any multi-run clue.
const wild = new Map<number, Set<number>>();
for (const actual of tapaValues) {
  if (actual === tapaBase) continue;
  const digits = [...tapaDigits(actual)];
  for (let mask = 1; mask < 1 << digits.length; mask++) {
    const pattern = digits
      .map((d, i) => (mask & (1 << i) ? "9" : d))
      .sort()
      .join("");
    const value = wildcardBase + Number(pattern);
    if (!wild.has(value)) wild.set(value, new Set());
    wild.get(value)!.add(actual);
  }
}
export const tapaWildcards = [...wild.keys()].sort((a, b) => a - b);
export const allTapaValues = tapaValues.concat(tapaWildcards);
export function parseTapa(text: string) {
  if (!/^(0|[1-8?]{1,4})$/.test(text)) return;
  const value =
    (text.includes("?") ? wildcardBase : tapaBase) + Number([...text.replaceAll("?", "9")].sort().join(""));
  if (allTapaValues.includes(value)) return value;
}
export const loneQuestion = wildcardBase + 9;
export function tapaMatches(actual: number, pattern: number, emptyWildcard = false) {
  return (
    actual === pattern ||
    (emptyWildcard && pattern === loneQuestion && actual === tapaBase) ||
    !!wild.get(pattern)?.has(actual)
  );
}

// Run order affects the printed clue only. Keep the solver's canonical
// value even when a link or a setter chooses a different arrangement.
export function printedTapa(f: { clues: number[]; printOrder?: string[] }, i: number) {
  const text = f.printOrder?.[i];
  return text && parseTapa(text) === f.clues[i] ? text : tapaDigits(f.clues[i]);
}

// Next distinct permutation, wrapping to the sorted arrangement.
export function nextTapaOrder(text: string) {
  const a = [...text];
  let pivot = a.length - 2;
  while (pivot >= 0 && a[pivot] >= a[pivot + 1]) pivot--;
  if (pivot < 0) return a.reverse().join("");
  let j = a.length - 1;
  while (a[j] <= a[pivot]) j--;
  [a[pivot], a[j]] = [a[j], a[pivot]];
  return a
    .slice(0, pivot + 1)
    .concat(a.slice(pivot + 1).reverse())
    .join("");
}

// Keep gaps in the circle even at a corner. Outside cells are always light.
export function tapaRing(n: number, i: number) {
  const x = i % n,
    y = Math.floor(i / n);
  return [-n, 1 - n, 1, n + 1, n, n - 1, -1, -n - 1].map((step, k) => {
    if (
      (!x && k >= 5) ||
      (x === n - 1 && k >= 1 && k <= 3) ||
      (!y && (k === 7 || k <= 1)) ||
      (y === n - 1 && k >= 3 && k <= 5)
    )
      return -1;
    return i + step;
  });
}

// A dark center can never bear a number. A light center has exactly
// one label, including when its entire neighborhood is empty.
export function tapaValue(a: number[], center: number, ring: number[], offset: number) {
  if (a[center + offset] !== 2) return 0;
  let bits = 0;
  for (let j = 0; j < 8; j++) if (ring[j] >= 0 && a[ring[j] + offset] === 1) bits |= 1 << j;
  return tapaClues[bits];
}

// A ternary index describes the eight neighbors (light, dark or either).
// One lookup returns the supported dark and light positions together.
// Each full pattern contributes to all 256 ways to forget some positions.
const tables = new Map<number, Uint16Array>();
function supports(value: number, negate: boolean, emptyWildcard: boolean) {
  const code = emptyWildcard && value === loneQuestion ? -1 : value;
  const key = 2 * code + Number(negate);
  const table = tables.get(key);
  if (table) return table;
  const result = new Uint16Array(3 ** 8);
  function add(bits: number, k: number, index: number, mask: number) {
    if (k === 8) {
      result[index] |= mask;
      return;
    }
    add(bits >> 1, k + 1, index * 3 + (bits & 1), mask);
    add(bits >> 1, k + 1, index * 3 + 2, mask);
  }
  for (let bits = 0; bits < 256; bits++)
    if (tapaMatches(tapaClues[bits], value, emptyWildcard) !== negate)
      add(bits, 0, 0, bits | ((255 ^ bits) << 8));
  tables.set(key, result);
  return result;
}

export function tapaRule(
  n: number,
  i: number,
  value: number,
  offset = 0,
  negate = false,
  emptyWildcard = false,
): Rule {
  const center = i + offset;
  const ring = tapaRing(n, i);
  const table = supports(value, negate, emptyWildcard);
  const cells = [center],
    powers = [0],
    positions = [0];
  for (let j = 0; j < 8; j++)
    if (ring[j] >= 0) {
      cells.push(ring[j] + offset);
      powers.push(3 ** (7 - j));
      positions.push(j);
    }
  return {
    cells,
    filter(b) {
      if (!negate && !(b[center] &= 2)) return false;
      let code = 0;
      for (let j = 1; j < cells.length; j++) {
        const v = b[cells[j]];
        if (!v) return false;
        if (v !== 2) code += powers[j] * (v === 1 ? 1 : 2);
      }
      const ok = table[code];
      // Review can disprove the original clue with any dark center.
      // When dark is still possible, all neighbor values have support.
      if (negate && b[center] & 1) {
        if (!ok) b[center] = 1;
        return true;
      }
      if (!ok || !b[center]) return false;
      for (let j = 1; j < cells.length; j++) {
        const t = ok >>> positions[j];
        b[cells[j]] &= (t & 1) | ((t >>> 7) & 2);
      }
      return true;
    },
  };
}
