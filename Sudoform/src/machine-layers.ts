import { separator, type CompiledMachine } from "./machine.js";

// A state number in the compiled view only has meaning at one position.
// Keep the original table for editing, diagnostics and example traces.
export interface MachineLayers {
  machine: CompiledMachine;
  edges: number[][];
}

const arcBudget = 4000000;
const layerBudget = 262144;
function ascending(a: number, b: number) {
  return a - b;
}

// Forward reachability removes states that cannot occur at this position.
// Working backwards then discards dead ends and merges identical suffixes,
// including accepting states after the last symbol. No determinization.
export function machineLayers(a: CompiledMachine, stream: number[]): MachineLayers | null | undefined {
  const { count, from, to, on } = a;
  const reach = new Uint8Array(count * (stream.length + 1));
  const head = new Int32Array(count).fill(-1);
  const next = new Int32Array(on.length);
  for (let k = 0; k < on.length; k++) {
    next[k] = head[from[k]];
    head[from[k]] = k;
  }
  let budget = arcBudget;
  reach.set(a.start);
  for (let j = 0; j < stream.length; j++) {
    const pos = j * count,
      mask = stream[j] < 0 ? separator : 65535;
    let any = false;
    for (let s = 0; s < count; s++)
      if (reach[pos + s]) {
        for (let k = head[s]; k >= 0; k = next[k]) {
          if (--budget < 0) return;
          if (on[k] & mask) {
            any = true;
            reach[pos + count + to[k]] = 1;
          }
        }
      }
    if (!any) return null;
  }

  let dest = Int32Array.from(a.accept, (ok) => (ok ? 0 : -1)),
    source = new Int32Array(count);
  const masks = new Uint32Array(count),
    keys: number[] = [];
  const origins: number[] = [],
    targets: number[] = [],
    symbols: number[] = [];
  const edges: number[][] = new Array(stream.length);
  let width = 1;
  for (let j = stream.length - 1; j >= 0; j--) {
    const pos = j * count,
      mask = stream[j] < 0 ? separator : 65535;
    const layer: number[] = (edges[j] = []);
    const equivalent = new Map<string | number, number>();
    source.fill(-1);
    for (let s = 0; s < count; s++) {
      if (!reach[pos + s]) continue;
      keys.length = 0;
      for (let k = head[s]; k >= 0; k = next[k]) {
        const t = dest[to[k]];
        if (t < 0 || !(on[k] & mask)) continue;
        if (!masks[t]) keys.push(t);
        masks[t] |= on[k];
      }
      if (!keys.length) continue;
      // Seventeen bits distinguish a separator from all sixteen digits.
      for (let i = 0; i < keys.length; i++) {
        const t = keys[i];
        keys[i] = (t << 17) | masks[t];
        masks[t] = 0;
      }
      const signature = keys.length === 1 ? keys[0] : keys.sort(ascending).join(",");
      const same = equivalent.get(signature);
      if (same !== undefined) {
        source[s] = same;
        continue;
      }
      const id = (source[s] = equivalent.size);
      equivalent.set(signature, id);
      if (origins.length + keys.length > layerBudget) return;
      for (const key of keys) {
        layer.push(origins.length);
        origins.push(id);
        targets.push(key >>> 17);
        symbols.push(key & 0x1ffff);
      }
    }
    if (!equivalent.size) return null;
    width = Math.max(width, equivalent.size);
    const temp = source;
    source = dest;
    dest = temp;
  }
  const start = new Uint8Array(width),
    accept = new Uint8Array(width);
  for (let s = 0; s < count; s++) if (a.start[s] && dest[s] >= 0) start[dest[s]] = 1;
  accept[0] = 1;
  return {
    machine: {
      count: width,
      start,
      accept,
      from: Uint16Array.from(origins),
      to: Uint16Array.from(targets),
      on: Uint32Array.from(symbols),
      boundary: a.boundary,
    },
    edges,
  };
}
