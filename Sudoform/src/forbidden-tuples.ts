import { deterministic, deterministicTable } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import { digit, low, size, type Board, type Rule } from "./rules.js";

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

// For long paths an n^(length - 1) table is impractical. Instead run
// the automaton twice. Can two rejected words differ at exactly one
// position? The runs must use the same symbols before and after it.
function separated(a: DFA, n: number, masks: number[]) {
  const states = a.accept.length;
  const memo = new Uint8Array(masks.length * states * (states + 1));
  function collide(pos: number, left: number, right: number): boolean {
    if (pos === masks.length) return right >= 0 && !a.accept[left] && !a.accept[right];
    const at = (pos * states + left) * (states + 1) + right + 1;
    if (memo[at]) return false;
    for (let m = masks[pos]; m; m &= m - 1) {
      const d = digit(low(m)) - 1;
      const next = a.next[left * n + d];
      if (collide(pos + 1, next, right < 0 ? -1 : a.next[right * n + d])) return true;
      if (right < 0)
        for (let rest = m & (m - 1); rest; rest &= rest - 1)
          if (collide(pos + 1, next, a.next[left * n + digit(low(rest)) - 1])) return true;
    }
    memo[at] = 1;
    return false;
  }
  return !collide(0, a.start, -1);
}

function sparseRule(a: DFA, n: number, cells: number[], masks: number[]): Rule {
  const reduced = masks.map((_, i) => i).filter((i) => masks[i] !== (1 << n) - 1);
  function rejectLast(b: Board, open: number) {
    let state = a.start;
    for (let j = 0; j < open; j++) state = a.next[state * n + digit(b[cells[j]]) - 1];
    for (let m = b[cells[open]]; m; m &= m - 1) {
      const v = low(m);
      let next = a.next[state * n + digit(v) - 1];
      for (let j = open + 1; j < cells.length; j++) next = a.next[next * n + digit(b[cells[j]]) - 1];
      if (!a.accept[next]) return v;
    }
    return 0;
  }
  return {
    cells,
    rejectLast,
    filter(b) {
      // Apply permanent unary restrictions as part of the rule. The
      // optimization must hold even before the unary filters run.
      for (let j = 0; j < reduced.length; j++) {
        const k = reduced[j];
        if (!(b[cells[k]] &= masks[k])) return false;
      }
      let open = -1;
      for (let j = 0; j < cells.length; j++) {
        if (size[b[cells[j]]] === 1) continue;
        if (open >= 0) return true;
        open = j;
      }
      if (open < 0) open = 0;
      return !!(b[cells[open]] &= ~rejectLast(b, open));
    },
  };
}

// A negative constraint may instantiate the same machine on hundreds of
// paths. Share tables within a solver and bound setup for unrelated rules.
export class ForbiddenTuples {
  private readonly cache = new Map<string, Uint16Array | null>();
  private budget = 1 << 20;

  private readonly separated = new Map<string, boolean>();
  private readonly limits = new Map<number, number>();
  private work = 1 << 22;

  constructor(
    private readonly n: number,
    rules: Rule[] = [],
  ) {
    for (const r of rules) {
      if (r.source?.kind !== "values" || r.cells.length !== 1) continue;
      let mask = 0;
      for (const d of r.source.numbers!) mask |= 1 << (d - 1);
      const i = r.cells[0];
      this.limits.set(i, (this.limits.get(i) ?? 65535) & mask);
    }
    // A draft may omit explicit domains. Other machines can still prove
    // them, independently of any trial assignment or candidate probe.
    if (!rules.some((r) => r.source?.kind === "machine" && r.cells.length > 5 && r.cells.length <= 16))
      return;
    let length = 0;
    for (const r of rules)
      if (r.source?.kind === "machine") for (const i of r.cells) length = Math.max(length, i + 1);
    if (!length) return;
    const full = (1 << n) - 1;
    const b = new Uint16Array(length).fill(full);
    for (const [i, mask] of this.limits) b[i] = mask;
    for (const r of rules) if (r.source?.kind === "machine" && !r.filter(b)) return;
    for (let i = 0; i < length; i++) if (b[i] !== full) this.limits.set(i, b[i]);
  }

  rule(e: ElementSpec | Rule): Rule | undefined {
    const { cells } = e;
    const { n } = this;
    const len = cells.length;
    if (len < 3 || len > 16 || new Set(cells).size !== len) return;
    const a = "kind" in e ? deterministic(e, n) : e.segment && deterministicTable(e.segment, n);
    if (!a) return;
    const key = [len, a.start, a.accept.join(""), a.next.join()].join("/");
    if (len > 5) {
      const masks = cells.map((i) => this.limits.get(i) ?? (1 << n) - 1);
      const domain = key + ":" + masks.join();
      let ok = this.separated.get(domain);
      if (ok === undefined) {
        const cost = len * a.accept.length * (a.accept.length + 1);
        if (cost > this.work) return;
        this.work -= cost;
        ok = separated(a, n, masks);
        this.separated.set(domain, ok);
      }
      if (ok) return sparseRule(a, n, cells, masks);
      return;
    }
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
