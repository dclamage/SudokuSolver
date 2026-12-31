import type { DigitQueue } from "./digit-queue.js";
import type { Board } from "./rules.js";

// During an initial traversal every new solution counts once, up to the
// cap at each position. Once multiplicity is known, a subtree only matters
// if some assignment in it could still increase a count.
export class CandidateTargets {
  private readonly cells: Uint16Array;
  private count = -1;
  pruned = false;

  constructor(
    private readonly root: Board,
    private readonly saturated: Board,
  ) {
    this.cells = new Uint16Array(root.length);
  }

  refresh() {
    this.count = 0;
    for (let i = 0; i < this.root.length; i++)
      if (this.root[i] & ~this.saturated[i]) this.cells[this.count++] = i;
  }

  // Mutate only a child board. With one remaining target cell, require
  // that it actually supplies an unsaturated value before recursing.
  restrict(b: Board, queue: DigitQueue) {
    if (this.count < 0) return true;
    let cell = -1;
    for (let j = 0; j < this.count; j++) {
      const i = this.cells[j];
      if (!(b[i] & ~this.saturated[i])) continue;
      if (cell >= 0) return true;
      cell = i;
    }
    if (cell < 0) {
      this.pruned = true;
      return false;
    }
    const lost = b[cell] & this.saturated[cell];
    if (!lost) return true;
    this.pruned = true;
    b[cell] ^= lost;
    return queue.propagate(b, cell, lost);
  }
}
