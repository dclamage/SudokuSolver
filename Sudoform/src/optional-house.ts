import type { CompiledMachine } from "./machine.js";
import { matching } from "./matching.js";
import { low, size, type Rule } from "./rules.js";

// A state records which symbols are unavailable. A repeatable symbol
// leaves that set unchanged. Every other transition must add precisely
// its own symbol. Check all arcs, including alternative destinations.
export function optionalHouse(a: CompiledMachine, n: number, cells: number[]): Rule | undefined {
  if (!n || a.accept.includes(0) || new Set(cells).size !== cells.length) return;
  const start = a.start.indexOf(1);
  if (start < 0 || start !== a.start.lastIndexOf(1)) return;
  const full = (1 << n) - 1;
  let repeat = 0;
  const missing = new Uint16Array(a.count).fill(full);
  for (let k = 0; k < a.on.length; k++) {
    missing[a.from[k]] &= ~a.on[k];
    if (a.from[k] === start && a.to[k] === start) repeat |= a.on[k] & full;
  }
  if (!repeat || repeat === full || missing[start]) return;
  for (let k = 0; k < a.on.length; k++) {
    const on = a.on[k] & full;
    if (!on) continue;
    if (on & ~repeat && size[on] !== 1) return;
    if (missing[a.to[k]] !== (missing[a.from[k]] | (on & ~repeat))) return;
  }
  const available = full ^ repeat;
  const slots = size[available];
  const board = new Uint16Array(n);
  const match = matching(Array.from({ length: n }, (_, i) => i));
  let j = slots;
  for (let m = repeat; m; m &= m - 1) board[j++] = low(m);
  return {
    cells,
    filter(b) {
      let required = 0;
      for (let k = 0; k < cells.length; k++) {
        const mask = b[cells[k]];
        if (mask & repeat) continue;
        if (required === slots || !(mask & available)) return false;
        board[required++] = mask & available;
      }
      // Match only the positions that cannot be blank. Interchangeable
      // padding cells receive every digit the optional positions can use.
      board.fill(available, required, slots);
      if (required && !match.filter(board)) return false;
      const optional = repeat | (required < slots ? board[required] : 0);
      let next = 0;
      for (let k = 0; k < cells.length; k++) {
        const i = cells[k];
        b[i] &= b[i] & repeat ? optional : board[next++];
      }
      return true;
    },
  };
}
