import { deterministic, deterministicTable } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import { digit, size, type Rule } from "./rules.js";

type DFA = NonNullable<ReturnType<typeof deterministic>>;

// If fixing all positions except one can forbid at most one digit there,
// two open cells guarantee support for every candidate. We can prove this
// at compile time and index each rejection by the remaining digits.
function build(a: DFA, n: number, length: number) {
  const places = Uint32Array.from({ length }, (_, i) => n ** i);
  const stride = places[length - 1];
  const excluded = new Uint16Array(length * stride);
  const values = new Uint8Array(length);
  function visit(pos: number, state: number, code: number): boolean {
    if (pos < length) {
      for (let d = 0; d < n; d++) {
        values[pos] = d;
        if (!visit(pos + 1, a.next[state * n + d], code + places[pos] * d)) return false;
      }
      return true;
    }
    if (a.accept[state]) return true;
    for (let i = 0; i < length; i++) {
      // Remove position i from the base-n code, keeping both sides.
      const place = places[i];
      const index = i * stride + (code % place) + Math.floor(code / (place * n)) * place;
      if (excluded[index]) return false;
      excluded[index] = 1 << values[i];
    }
    return true;
  }
  return visit(0, a.start, 0) ? excluded : null;
}

// A negative constraint may instantiate the same machine on hundreds of
// paths. Share tables within a solver and bound setup for unrelated rules.
export class ForbiddenTuples {
  private readonly cache = new Map<string, Uint16Array | null>();
  private budget = 1 << 20;

  constructor(private readonly n: number) {}

  rule(e: ElementSpec | Rule): Rule | undefined {
    const { cells } = e;
    const { n } = this;
    const len = cells.length;
    if (len < 3 || len > 5 || new Set(cells).size !== len) return;
    const a = "kind" in e ? deterministic(e, n) : e.segment && deterministicTable(e.segment, n);
    if (!a) return;
    const key = [len, a.start, a.accept.join(""), a.next.join()].join("/");
    let excluded = this.cache.get(key);
    if (excluded === undefined) {
      const words = n ** len;
      if (words > this.budget) return;
      this.budget -= words;
      excluded = build(a, n, len);
      this.cache.set(key, excluded);
    }
    if (!excluded) return;
    const table = excluded;
    const stride = table.length / len;
    return {
      cells,
      filter(b) {
        let open = -1;
        for (let j = 0; j < len; j++) {
          if (size[b[cells[j]]] === 1) continue;
          if (open >= 0) return true;
          open = j;
        }
        // A fully fixed word still needs validation. Test its first digit.
        if (open < 0) open = 0;
        let code = 0;
        for (let j = len - 1; j >= 0; j--)
          if (j !== open) code = code * n + digit(b[cells[j]]) - 1;
        return !!(b[cells[open]] &= ~table[open * stride + code]);
      },
    };
  }
}
