import { machineLayers } from "./machine-layers.js";
import { compileMachine } from "./machine.js";
import { sparseLine } from "./sparse-line.js";
import type { Rule } from "./rules.js";
import type { ElementSpec } from "./model.js";

// Partition a long path into runs of distinct digits. Favor long runs
// since a complete house leaves only one possible set at its endpoint.
function boundaries(n: number, cells: number[], units: Rule[]) {
  const length = cells.length;
  const scores = new Int32Array(length + 1),
    prev = new Int32Array(length + 1);
  for (let i = 1; i <= length; i++) {
    scores[i] = scores[i - 1] + 1;
    prev[i] = i - 1;
    for (let k = Math.max(i - n, 0); k < i - 1; k++) {
      const score = scores[k] + (i - k) ** 2;
      if (score <= scores[i]) continue;
      const group = cells.slice(k, i);
      if (!units.some((u) => group.every((cell) => u.cells.includes(cell)))) continue;
      scores[i] = score;
      prev[i] = k;
    }
  }
  const reset = new Uint8Array(length + 1);
  for (let j = length; j > 0; j = prev[j]) reset[j] = 1;
  return reset;
}

// Track the extra digit masks only during compilation. Then project
// their supported transitions back onto the ordinary layer graph.
export function houseEdges(n: number, e: ElementSpec, units: Rule[]): Rule | undefined {
  const cells = e.cells;
  const layers = machineLayers(compileMachine(e.machine!, n), cells);
  if (!layers) return;
  const { machine: a, edges } = layers;
  const reset = boundaries(n, cells, units);
  const full = (1 << n) - 1;
  let reach = new Uint8Array(a.count << n),
    prior = reach.slice();
  const active: number[][] = [[...a.start.keys()].filter((s) => a.start[s]).map((s) => s << n)];
  const first = new Int32Array(a.count),
    end = first.slice();
  let budget = 2000000;
  function index(j: number) {
    const layer = edges[j];
    for (let i = 0; i < layer.length; i++) end[a.from[layer[i]]] = i + 1;
    for (let i = layer.length - 1; i >= 0; i--) first[a.from[layer[i]]] = i;
  }
  for (let j = 0; j < cells.length; j++) {
    index(j);
    const layer = edges[j];
    const next: number[] = (active[j + 1] = []);
    for (const key of active[j]) {
      const s = key >>> n,
        mask = key & full;
      for (let i = first[s]; i < end[s]; i++) {
        if (--budget < 0) return;
        const k = layer[i];
        for (let m = a.on[k] & ~mask; m; m &= m - 1) {
          const target = (a.to[k] << n) | (reset[j + 1] ? 0 : mask | (m & -m));
          if (!reach[target]) {
            reach[target] = 1;
            next.push(target);
          }
        }
      }
    }
    if (!next.length) return { cells, filter: () => false };
    if (j + 1 < cells.length) for (const key of next) reach[key] = 0;
  }
  const supported = new Uint32Array(a.on.length);
  for (let j = cells.length - 1; j >= 0; j--) {
    const layer = edges[j];
    index(j);
    for (const key of active[j]) {
      const s = key >>> n,
        mask = key & full;
      for (let i = first[s]; i < end[s]; i++) {
        const k = layer[i];
        for (let m = a.on[k] & ~mask; m; m &= m - 1) {
          const target = (a.to[k] << n) | (reset[j + 1] ? 0 : mask | (m & -m));
          if (reach[target]) {
            supported[k] |= m & -m;
            prior[key] = 1;
          }
        }
      }
    }
    for (const key of active[j + 1]) reach[key] = 0;
    const old = reach;
    reach = prior;
    prior = old;
  }
  return sparseLine({ machine: { ...a, on: supported }, edges }, cells, cells);
}
