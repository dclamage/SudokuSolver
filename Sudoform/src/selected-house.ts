import type { CompiledMachine } from "./machine.js";
import { digit, low, type Rule } from "./rules.js";

// Positions with a selected label must contain 1 to n with equal,
// specified multiplicity. Unselected positions may take any digit.
export function selectedHouse(
  n: number,
  labels: number[],
  values: number[],
  selected: number,
  copies = 1,
): Rule {
  if (labels.length !== values.length || n < 1 || n > 16) throw Error("Pair each label with one digit.");
  const count = labels.length,
    skip = 1 << n,
    full = skip - 1;
  const cells = [...new Set(labels.concat(values))];
  if (!Number.isInteger(copies) || copies < 1 || n * copies > count) return { cells, filter: () => false };
  const needed = copies * n;
  const owner = new Int32Array(needed),
    used = new Uint16Array(n);
  const choice = new Uint32Array(count),
    options = new Uint32Array(count);
  const reach = new Uint32Array(n + 1);
  let seen = 0;
  // Cover mandatory positions first. Augmenting can move a previously
  // covered position to a different digit, never leave it uncovered.
  function match(i: number): boolean {
    for (let m = options[i] & full & ~seen; m; m &= ~seen) {
      const d = low(m),
        k = digit(d) - 1;
      seen |= d;
      const base = k * copies;
      if (used[k] < copies) {
        owner[base + used[k]++] = i;
        choice[i] = d;
        return true;
      }
      for (let j = base; j < base + copies; j++)
        if (match(owner[j])) {
          owner[j] = i;
          choice[i] = d;
          return true;
        }
    }
    return false;
  }
  return {
    cells,
    filter(b) {
      used.fill(0);
      choice.fill(skip);
      let matched = 0,
        possible = 0;
      for (let i = 0; i < count; i++) {
        const tag = b[labels[i]];
        const allow = (tag & selected ? b[values[i]] & full : 0) | (tag & ~selected ? skip : 0);
        options[i] = allow;
        possible |= allow;
        if (!(allow & skip)) {
          seen = 0;
          if (!match(i)) return false;
          matched++;
        }
      }
      if ((possible & full) !== full) return false;
      for (let i = 0; i < count && matched < needed; i++) {
        if (choice[i] !== skip || options[i] === skip) continue;
        seen = 0;
        if (match(i)) matched++;
      }
      if (matched !== needed) return false;

      // Contract a matching to one vertex per digit. Unchosen positions
      // all share one extra vertex with capacity count-needed. A changed edge
      // is supported exactly when an alternating cycle can restore quotas.
      reach.fill(0);
      for (let i = 0; i < count; i++) reach[digit(choice[i]) - 1] |= options[i];
      for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) if (reach[j] & (1 << k)) reach[j] |= reach[k];
      for (let i = 0; i < count; i++) {
        if (options[i] === skip) continue;
        const d = choice[i];
        const canSkip = !!(options[i] & skip && reach[n] & d);
        let supported = 0;
        for (let m = options[i] & full; m; m &= m - 1) {
          const x = low(m);
          if (reach[digit(x) - 1] & d) {
            supported |= x;
            if (canSkip) break;
          }
        }
        if (!supported) {
          if (!(b[labels[i]] &= ~selected)) return false;
        } else if (!canSkip) {
          if (!(b[labels[i]] &= selected) || !(b[values[i]] &= supported)) return false;
        }
      }
      return true;
    },
  };
}

// Prove equivalence over all words of label/digit pairs. The state
// after a complete pair must be a function of the used-digit mask.
// The first pair identifies labels that skip a digit. Check every
// transition, including implicit rejection and repeated digits.
export function selectedMachine(a: CompiledMachine, n: number, stream: number[]) {
  if (n < 4 || n > 9 || stream.length % 2 || stream.length < 2 * n || a.count < 1 << n) return;
  const start = a.start.indexOf(1);
  if (start < 0 || start !== a.start.lastIndexOf(1)) return;
  const next = new Uint16Array((a.count + 1) * n).fill(a.count);
  for (let k = 0; k < a.on.length; k++) {
    for (let m = a.on[k] & 65535; m; m &= m - 1) {
      const i = a.from[k] * n + digit(low(m)) - 1;
      if (next[i] !== a.count && next[i] !== a.to[k]) return;
      next[i] = a.to[k];
    }
  }
  const full = (1 << n) - 1;
  let selected = 0;
  for (let j = 0; j < n; j++) if (next[next[start * n + j] * n] !== start) selected |= 1 << j;
  if (!selected || selected === full) return;
  const states = new Int32Array(full + 1).fill(-1);
  states[0] = start;
  for (let mask = 0; mask <= full; mask++) {
    const at = states[mask];
    if (at < 0 || !!a.accept[at] !== (mask === full)) return;
    for (let j = 0; j < n; j++) {
      const mid = next[at * n + j] * n;
      for (let k = 0; k < n; k++) {
        const to = next[mid + k],
          flag = selected & (1 << j) ? 1 << k : 0;
        if (flag & mask) {
          if (to !== a.count) return;
        } else {
          const key = mask | flag;
          if (to === a.count || (states[key] !== -1 && states[key] !== to)) return;
          states[key] = to;
        }
      }
    }
  }
  return selectedHouse(
    n,
    stream.filter((_, i) => !(i & 1)),
    stream.filter((_, i) => i & 1),
    selected,
  );
}
