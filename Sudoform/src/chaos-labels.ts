import { connectedValues, rectangularNeighbors } from "./connected.js";
import { bit, digit, low, size, type Board, type Rule } from "./rules.js";

// The region layer shares the digit alphabet's bit representation. Its
// labels identify membership only. Number new regions in reading order,
// after any permanent anchors known to occupy different regions.
export function chaosLabels(
  width: number,
  n: number,
  area: number,
  labels: number[],
  anchors: number[] = [0],
  exclusions: number[][] = [],
): Rule[] {
  const length = labels.length,
    count = length / area;
  if (
    !Number.isInteger(width) ||
    width < 1 ||
    length % width ||
    !Number.isInteger(n) ||
    n < 2 ||
    n > 16 ||
    !Number.isInteger(area) ||
    area < 2 ||
    area > n ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > n ||
    new Set(labels).size !== length ||
    labels.some((i) => !Number.isInteger(i) || i < length)
  )
    throw Error("Choose equal-sized regions that fit the grid and its alphabet.");
  if (
    !anchors.length ||
    anchors.length > count ||
    anchors.some((i) => !Number.isInteger(i) || i < 0 || i >= length)
  )
    throw Error("Choose region anchors on the grid.");
  for (let i = 0; i < anchors.length; i++)
    for (let j = 0; j < i; j++) {
      const a = anchors[i],
        b = anchors[j];
      if (
        Math.abs((a % width) - (b % width)) + Math.abs(Math.floor(a / width) - Math.floor(b / width)) <
        area
      )
        throw Error("Anchors for automatic numbering must be far enough apart to force distinct regions.");
    }
  const all = (1 << count) - 1,
    seed = (1 << anchors.length) - 1;
  const slots = Array.from({ length }, (_, i) => i);
  const order: Rule = {
    cells: labels,
    decisionCells: [],
    filter(b) {
      for (let k = 0; k < anchors.length; k++) if (!(b[labels[anchors[k]]] &= bit(k + 1))) return false;
      let seen = seed;
      for (let i = 0; i < length; i++) {
        const m = (b[labels[i]] &= ((seen << 1) | 1) & all);
        if (!m) return false;
        seen |= m;
      }
      return seen === all;
    },
  };
  // An explicit inequality already prevents these cells from sharing
  // a region. Connectivity must also route around their common edge.
  const adjacent = rectangularNeighbors(width);
  const links = slots.map((i) => adjacent(i).filter((j) => j >= 0 && j < length));
  for (const group of exclusions) {
    for (const i of group) links[i] = links[i].filter((j) => !group.includes(j));
  }
  const neighbors = (i: number) => links[i];
  const rules = [order, regionDigits(n, area, slots, labels)];
  for (let k = 1; k <= count; k++) {
    const r = connectedValues(labels, slots, neighbors, bit(k), area);
    r.connection!.separateLayer = true;
    r.decisionCells = [];
    rules.push(r);
  }
  return rules;
}

// Each (region, digit) pair can occur at most once. When the region
// fills the alphabet, every such pair also needs a possible home.
function regionDigits(n: number, area: number, grid: number[], labels: number[]): Rule {
  const count = labels.length / area;
  const fixed = new Uint16Array(count + 1);
  const assigned = new Uint16Array(n + 1);
  const union = new Uint16Array(count + 1);
  const repeated = new Uint16Array(count + 1);
  const all = (1 << n) - 1;
  return {
    cells: grid.concat(labels),
    decisionCells: [],
    filter(b: Board) {
      fixed.fill(0);
      assigned.fill(0);
      for (let i = 0; i < labels.length; i++) {
        const r = b[labels[i]],
          d = b[i];
        if (size[r] !== 1 || size[d] !== 1) continue;
        const k = digit(r);
        if (fixed[k] & d) return false;
        fixed[k] |= d;
        assigned[digit(d)] |= r;
      }
      union.fill(0);
      repeated.fill(0);
      for (let i = 0; i < labels.length; i++) {
        const pos = labels[i];
        let r = b[pos],
          d = b[i];
        const known = size[r] === 1 && size[d] === 1;
        if (!known && size[d] === 1) r = b[pos] &= ~assigned[digit(d)];
        if (!known && size[r] === 1) d = b[i] &= ~fixed[digit(r)];
        if (!d || !r) return false;
        for (let m = r; m; m &= m - 1) {
          const k = digit(low(m));
          const possible = known ? d : d & ~fixed[k];
          if (!possible) {
            if (!(b[pos] &= ~low(m))) return false;
            continue;
          }
          repeated[k] |= union[k] & possible;
          union[k] |= possible;
        }
      }
      for (let k = 1; k <= count; k++) {
        if (size[union[k]] < area) return false;
        if (size[union[k]] !== area) continue;
        const required = (area === n ? all : union[k]) & ~(repeated[k] | fixed[k]);
        if (!required) continue;
        const label = bit(k);
        for (let i = 0; i < labels.length; i++) {
          if (!(b[labels[i]] & label)) continue;
          const only = b[i] & required;
          if (!only) continue;
          if (size[only] !== 1) return false;
          b[i] = only;
          b[labels[i]] = label;
        }
      }
      return true;
    },
  };
}
