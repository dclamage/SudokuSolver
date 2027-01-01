import { repetition } from "./machine-search.js";
import { bit, digit, size, type Rule } from "./rules.js";

// A single marked cell contributes a value. All the others have a
// known default. For instance, with 0..9 encoded as 1..10, the
// total of nine entries minus eight is exactly the selected entry.
export function selectedDigits(n: number, rules: Rule[]) {
  const sums = rules.filter((r) => r.signed && r.cells.length >= 3);
  if (!sums.length) return rules;
  const links = new Map<number, Rule[]>();
  for (const rule of rules)
    if (rule.allowed && rule.allowed.length > n && rule.cells.length === 2) {
      const i = rule.cells[0];
      if (!links.has(i)) links.set(i, []);
      links.get(i)!.push(rule);
    }
  if (!links.size) return rules;
  const derived: Rule[] = [];
  for (const r of rules) {
    const e = r.source;
    if (r.segment || e?.kind !== "machine" || e.cells.length < 2 || e.cells.length > 30) continue;
    const flags = e.cells;
    const choices = sums.filter((s) => s.cells.length === flags.length + 1);
    if (!choices.length || !flags.every((i) => links.has(i))) continue;
    const counter = repetition(e, n);
    if (counter?.mask !== 2) continue;
    const active = counter.d;
    // Only a singleton support across every unmarked symbol is a default.
    const gates = flags.map((i) =>
      links.get(i)!.flatMap((edge) => {
        let mask = 0;
        for (let d = 1; d <= n; d++) if (bit(d) !== active) mask |= edge.allowed![d];
        return size[mask] === 1 ? [{ cell: edge.cells[1], mask }] : [];
      }),
    );
    if (gates.some((options) => !options.length)) continue;
    for (const sum of choices) {
      const { weights, target } = sum.signed!;
      const out = weights.findIndex((w) => w === 1);
      if (out < 0 || weights.some((w, k) => k !== out && w !== -1)) continue;
      const values = sum.cells.filter((_, k) => k !== out);
      const total = sum.cells[out];
      const slots = gates.map((options) => options.find((g) => values.includes(g.cell)));
      if (slots.some((g) => !g) || new Set(slots.map((g) => g!.cell)).size !== flags.length) continue;
      const base = slots[0]!.mask;
      if (!slots.every((g) => g!.mask === base) || target !== -(flags.length - 1) * digit(base)) continue;
      const cells = slots.map((g) => g!.cell);
      derived.push({
        cells: [...flags, ...cells, total],
        filter(b) {
          let possible = 0;
          for (let j = 0; j < flags.length; j++) {
            const i = flags[j],
              v = cells[j];
            if (!(b[i] & active)) continue;
            const shared = b[v] & b[total];
            if (!shared && !(b[i] &= ~active)) return false;
            possible |= shared;
            if (!(b[v] &= b[i] === active ? shared : shared | base)) return false;
          }
          return !!(b[total] &= possible);
        },
      });
    }
  }
  return derived.length ? rules.concat(derived) : rules;
}
