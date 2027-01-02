import { colorGroups } from "./color-facts.js";
import { groupKey, type Sides } from "./group-options.js";
import { type Puzzle, range, groups, rc } from "./model.js";
import { type LabelState, initialLabels, different } from "./label-state.js";
import { labelList } from "./label-logic.js";
import type { Move, Position } from "./logic.js";
import { bit } from "./rules.js";

interface Partition {
  key: string;
  // For digit d, which other digits would share its group?
  peers: number[];
}

// Matching partitions prove equality only if no two different digits
// still look alike. Drop redundant premises before presenting the proof.
function separating(facts: Partition[], n: number) {
  const used: Partition[] = [];
  const peers = range(n).map((i) => ((1 << n) - 1) ^ bit(i + 1));
  let remaining = 1;
  for (const fact of facts) {
    remaining = 0;
    let changed = false;
    for (let i = 0; i < n; i++) {
      const v = peers[i] & fact.peers[i];
      if (v !== peers[i]) changed = true;
      peers[i] = v;
      remaining |= v;
    }
    if (changed) used.push(fact);
    if (!remaining) break;
  }
  if (remaining) return;
  for (let j = used.length - 2; j >= 0; j--) {
    let essential = false;
    for (let i = 0; i < n && !essential; i++) {
      let mask = ((1 << n) - 1) ^ bit(i + 1);
      for (let k = 0; k < used.length && mask; k++) if (k !== j) mask &= used[k].peers[i];
      if (mask) essential = true;
    }
    if (!essential) used.splice(j, 1);
  }
  return used.map((f) => f.key);
}

function freshName(p: Puzzle, state?: LabelState) {
  const taken = new Set(p.elements.filter((e) => e.kind === "clone").map((e) => e.label));
  for (const name of Object.values(state?.aliases ?? {})) taken.add(name);
  for (let k = 0; ; k++) {
    const name = k < 26 ? String.fromCharCode(65 + k) : "L" + (k - 25).toString(36).toUpperCase();
    if (!taken.has(name)) return name;
  }
}

export function identityMoves(p: Puzzle, s: Position): Move[] {
  if (!s.groupLinks || s.visible) return [];
  const keys = Object.keys(s.groupLinks);
  if (s.parity?.length) keys.push(groupKey(colorGroups(p.n, "parity")));
  const n = p.n,
    count = n * n;
  const reasons = new Map<number, Partition[]>();
  // A side of a learned link is an equivalence class. A singleton
  // in another class proves nothing about this pair.
  for (const key of keys.sort()) {
    const masks = colorGroups(n, "custom", key).map((g) => g.mask);
    if (keys.length === 1 && masks.length < n) continue;
    const fact = { key, peers: range(n).map((i) => masks.find((m) => m & bit(i + 1))!) };
    const links: Sides[] | undefined = s.groupLinks[key] ?? s.parity;
    for (const sides of links ?? [])
      for (const side of sides) {
        for (let i = 0; i < side.length; i++)
          for (let j = 0; j < i; j++) {
            const a = side[i],
              b = side[j];
            if (s.labels && s.labels.root[a] === s.labels.root[b]) continue;
            const pair = Math.min(a, b) * count + Math.max(a, b);
            const existing = reasons.get(pair);
            if (existing) existing.push(fact);
            else reasons.set(pair, [fact]);
          }
      }
  }
  if (!reasons.size) return [];
  const moves: Move[] = [];
  const proofs = new Map<string, string[] | undefined>();
  let labels = s.labels,
    names: Map<number, string> | undefined,
    fresh: string | undefined;
  for (const [pair, facts] of reasons) {
    const code = facts.map((f) => f.key).join("|");
    if (!proofs.has(code)) proofs.set(code, separating(facts, n));
    const partitions = proofs.get(code);
    if (!partitions) continue;
    let source = Math.floor(pair / count),
      target = pair % count;
    labels ??= initialLabels(range(count), groups(p));
    const a = labels.root[source],
      b = labels.root[target];
    if (different(labels, a, b) || !(s.masks[source] & s.masks[target]))
      throw Error(
        `${rc(source, n)} and ${rc(target, n)} must be the same digit by their groups, but cannot match.`,
      );
    if (s.masks[source] === s.masks[target] && !(s.masks[source] & (s.masks[source] - 1))) continue;
    names ??= new Map(labelList(p, s));
    if (!names.has(a) && names.has(b)) [source, target] = [target, source];
    const known = names.get(labels.root[source]);
    const name = known ?? (fresh ??= freshName(p, s.labels));
    const here = rc(source, n),
      there = rc(target, n);
    const why =
      partitions.length === 1
        ? "Each group holds a single digit."
        : "No two digits are together in every grouping.";
    moves.push({
      title: "Combine groups",
      partitions,
      byColor: true,
      label: { source, targets: [target], same: true, name },
      focus: [source, target],
      remove: [],
      reason:
        `${here} and ${there} match in ${partitions.join(" and ")}. ${why} ` +
        (known ? `${there} must also be ${name}.` : `Call their shared digit ${name}.`),
    });
  }
  return moves;
}
