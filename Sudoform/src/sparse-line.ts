import type { Rule } from "./rules.js";
import type { MachineLayers } from "./machine-layers.js";

// Separate state numbers per position. The layer compiler writes all
// outgoing arcs of one state together, in order of the source state.
export function sparseLine({ machine: a, edges }: MachineLayers, cells: number[], stream: number[]): Rule {
  const length = stream.length;
  const base = new Uint32Array(length + 2);
  for (let j = 0; j < length; j++) base[j + 1] = base[j] + a.from[edges[j].at(-1)!] + 1;
  const total = base[length] + 1;
  base[length + 1] = total;
  const offset = new Uint32Array(total + 1),
    arcs = new Uint32Array(a.on.length);
  let p = 0;
  for (let j = 0; j < length; j++)
    for (const k of edges[j]) {
      const id = base[j] + a.from[k];
      offset[id + 1] = p + 1;
      arcs[p++] = (a.to[k] << 16) | (stream[j] < 0 ? 65535 : a.on[k]);
    }
  const initialFlags = a.start.subarray(0, base[1]);
  const initial = Uint16Array.from([...initialFlags.keys()].filter((i) => initialFlags[i]));
  const list = new Uint16Array(total),
    live = new Uint8Array(total),
    sizes = new Uint16Array(length + 1);
  const previous = new Uint16Array(length),
    seen = new Uint32Array(a.count);
  let stamp = 0,
    saved = false;
  return {
    cells,
    filter(b) {
      // The last successful layers are upper bounds only when domains shrink.
      // A restored digit or a failed trial invalidates the entire memo.
      let start = 0,
        end = length;
      if (saved) {
        start = length;
        end = 0;
        for (let j = 0; j < length; j++) {
          const i = stream[j];
          if (i < 0 || b[i] === previous[j]) continue;
          if (b[i] & ~previous[j]) {
            saved = false;
            start = 0;
            end = length;
            break;
          }
          if (start === length) start = j;
          end = j + 1;
        }
        if (start === length) return true;
      }
      const reuse = saved;
      saved = false;
      if (!reuse) {
        list.set(initial);
        live.set(initialFlags);
        sizes[0] = initial.length;
      }
      let stop = length;
      for (let j = start; j < length; j++) {
        const mask = stream[j] < 0 ? 65535 : b[stream[j]];
        const first = base[j],
          next = base[j + 1],
          finish = first + sizes[j];
        let count = 0;
        if (++stamp === 0xffffffff) {
          seen.fill(0);
          stamp = 1;
        }
        for (let k = first; k < finish; k++) {
          const source = first + list[k];
          const limit = offset[source + 1];
          for (let t = offset[source]; t < limit; t++) {
            const arc = arcs[t];
            if (!(mask & arc)) continue;
            const dest = arc >>> 16;
            if (seen[dest] === stamp || (reuse && !live[next + dest])) continue;
            seen[dest] = stamp;
            list[next + count++] = dest;
          }
        }
        if (!count) return false;
        // On reuse every next state came from the old layer. Equal sizes
        // prove equality, so an unchanged suffix is already supported.
        if (reuse && count === sizes[j + 1]) {
          if (j + 1 >= end) {
            stop = j + 1;
            break;
          }
        } else {
          live.fill(0, next, base[j + 2]);
          for (let r = next; r < next + count; r++) live[next + list[r]] = 1;
          sizes[j + 1] = count;
        }
      }
      for (let j = stop - 1; j >= 0; j--) {
        const cell = stream[j],
          mask = cell < 0 ? 65535 : b[cell];
        const first = base[j],
          next = base[j + 1],
          finish = first + sizes[j];
        let out = 0,
          support = 0;
        for (let k = first; k < finish; k++) {
          const state = list[k],
            source = first + state;
          const limit = offset[source + 1];
          let viable = false;
          for (let t = offset[source]; t < limit; t++) {
            const arc = arcs[t];
            if (mask & arc && live[next + (arc >>> 16)]) {
              support |= mask & arc;
              viable = true;
              if (support === mask) break;
            }
          }
          if (viable) list[first + out++] = state;
          else live[source] = 0;
        }
        if (!out) return false;
        if (cell >= 0) b[cell] = previous[j] = support;
        // The incoming edges before the first edit have not changed.
        if (reuse && out === sizes[j] && j <= start) break;
        sizes[j] = out;
      }
      saved = true;
      return true;
    },
  };
}
