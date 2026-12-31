import { digit, type Board } from "./rules.js";

// A complete board proves one occurrence in every cell. Probes for different
// candidates can find the same board, so compare the digits on a hash hit.
// Once the pool is full, each probe still counts its own subtree exactly.
export class SolutionPool {
  private readonly slots: Uint16Array;
  private readonly boards: Board;
  private used = 0;

  constructor(
    private readonly length: number,
    private readonly capacity: 1024 | 4096 = 1024,
  ) {
    this.slots = new Uint16Array(capacity * 2);
    this.boards = new Uint16Array(length * capacity);
  }

  // The callback may apply additional filters to the borrowed scratch
  // board. Failed constraints cannot mutate the stored assignments.
  forEachMatch(domains: Board, visit: (b: Board) => void) {
    const { length, boards } = this;
    const b = new Uint16Array(length);
    next: for (let offset = 0; offset < this.used * length; offset += length) {
      for (let i = 0; i < length; i++) {
        const d = boards[offset + i];
        if (!(domains[i] & d)) continue next;
        b[i] = d;
      }
      visit(b);
    }
  }

  add(b: Board) {
    if (this.used === this.capacity) return false;
    const { length, boards, slots } = this;
    let hash = 0;
    for (let i = 0; i < length; i++) hash = Math.imul(hash, 31) + digit(b[i]);
    let slot = (hash ^ (hash >>> 16)) & (slots.length - 1);
    while (slots[slot]) {
      const from = (slots[slot] - 1) * length;
      let i = 0;
      while (i < length && boards[from + i] === b[i]) i++;
      if (i === length) return false;
      slot = (slot + 1) & (slots.length - 1);
    }
    // Auxiliary sums are determined by the digits and are not part of the key.
    const start = this.used * length;
    for (let i = 0; i < length; i++) boards[start + i] = b[i];
    slots[slot] = ++this.used;
    return true;
  }
}
