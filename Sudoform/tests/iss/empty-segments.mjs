import { maxMachineArcs, maxMachineStates, maxVisits } from "../../dist/machine.js";
import { Unsupported } from "./weighted.mjs";

// An ISS segment can be empty. The corresponding separator still changes
// the automaton, but has no gap of its own in a setter's drawing. Compile
// fixed runs into the starts, ends and one real dot per internal gap.
export function emptySegments(machine, lengths) {
  const count = lengths.reduce((a, b) => a + b, 0);
  if (count > maxVisits || lengths.length > maxVisits * 2) throw new Unsupported("Segmented machine length");
  const breaks = new Uint16Array(count + 1);
  for (let i = 1, pos = 0; i < lengths.length; i++) breaks[(pos += lengths[i - 1])]++;
  const dots = machine.states.map(() => []),
    digits = machine.states.map(() => []);
  for (const t of machine.transitions) {
    if (t.on === "|") dots[t.from].push(t.to);
    else digits[t.from].push(t);
  }
  let budget = 4000000;
  function advance(sources, steps) {
    for (let i = 0; i < steps && sources.size; i++) {
      const next = new Set();
      for (const q of sources)
        for (const dest of dots[q]) {
          if (--budget < 0) throw new Unsupported("Segmented machine size");
          next.add(dest);
        }
      sources = next;
    }
    return sources;
  }
  const accepting = (ids) => [...ids].some((q) => machine.states[q].accept);
  const initial = new Set(machine.states.flatMap((s, i) => (s.start ? [i] : [])));
  const start = advance(initial, breaks[0]);
  if (!count) return accepting(start);
  const states = [],
    transitions = [],
    cuts = [];
  function put(layer, id, start = false) {
    if (!layer.has(id)) {
      if (states.length === maxMachineStates) throw new Unsupported("Segmented machine states");
      layer.set(id, states.length);
      states.push({ name: String(states.length), start, accept: false });
    }
    return layer.get(id);
  }
  function arc(from, to, on) {
    if (transitions.length === maxMachineArcs) throw new Unsupported("Segmented machine transitions");
    transitions.push({ from, to, on });
  }
  let layer = new Map();
  for (const id of start) put(layer, id, true);
  for (let pos = 0; pos < count; pos++) {
    if (pos && breaks[pos]) {
      const next = new Map();
      cuts.push(pos);
      for (const [id, from] of layer)
        for (const q of advance(new Set([id]), breaks[pos])) arc(from, put(next, q), "|");
      layer = next;
    }
    const next = new Map();
    for (const [id, from] of layer) for (const t of digits[id]) arc(from, put(next, t.to), t.on);
    layer = next;
    if (!layer.size) return false;
  }
  for (const [id, end] of layer) states[end].accept = accepting(advance(new Set([id]), breaks[count]));
  if (!states.some((s) => s.accept)) return false;
  return {
    machine: {
      states,
      transitions,
      boundary: cuts.length ? "symbol" : undefined,
      examples: [],
      ...(states.length > 128 || transitions.length > 2048 ? { wide: true } : {}),
    },
    cuts: cuts.length ? cuts : undefined,
  };
}
