import { digit, type Board } from "./rules.js";

// A complete board proves one occurrence in every cell. Probes for different
// candidates can find the same board, so compare the digits on a hash hit.
// Once the pool is full, each probe still counts its own subtree exactly.
export class SolutionPool {
  private readonly slots: Uint16Array;
  private readonly boards: Uint32Array;
  private readonly key: Uint32Array;
  private used = 0;

  constructor(
    private readonly length: number,
    private readonly capacity: 1024 | 4096 | 16384 = 1024,
  ) {
    // A solved cell holds exactly one symbol. Its zero-based index fits
    // in four bits, even on a 16x16 board. Ignore auxiliary sum slots.
    this.slots = new Uint16Array(capacity * 2);
    this.key = new Uint32Array(Math.ceil(length / 8));
    this.boards = new Uint32Array(this.key.length * capacity);
  }

  // The callback may apply additional filters to the borrowed scratch
  // board. Failed constraints cannot mutate the stored assignments.
  forEachMatch(domains: Board, visit: (b: Board) => void) {
    const { length, boards } = this;
    const b = new Uint16Array(length);
    const stride = this.key.length;
    next: for (let offset = 0; offset < this.used * stride; offset += stride) {
      for (let i = 0; i < length; i++) {
        const d = 1 << ((boards[offset + (i >>> 3)] >>> ((i & 7) * 4)) & 15);
        if (!(domains[i] & d)) continue next;
        b[i] = d;
      }
      visit(b);
    }
  }

  add(b: Board) {
    if (this.used === this.capacity) return false;
    const { length, boards, slots, key } = this;
    key.fill(0);
    let hash = 0;
    for (let i = 0; i < length; i++) {
      const d = digit(b[i]) - 1;
      hash = Math.imul(hash, 31) + d;
      key[i >>> 3] |= d << ((i & 7) * 4);
    }
    let slot = (hash ^ (hash >>> 16)) & (slots.length - 1);
    while (slots[slot]) {
      const from = (slots[slot] - 1) * key.length;
      let i = 0;
      while (i < key.length && boards[from + i] === key[i]) i++;
      if (i === key.length) return false;
      slot = (slot + 1) & (slots.length - 1);
    }
    boards.set(key, this.used * key.length);
    slots[slot] = ++this.used;
    return true;
  }
}
