import type { Board } from "./rules.js";

// Every solution with the same selected positions describes one pattern.
// Its row keeps the union of values seen at each other position. Prefer
// unseen values when completing that pattern in another candidate probe.
export class PatternPool {
  private readonly index = new Uint16Array(512);
  private readonly rows: Board[];
  private used = 0;
  constructor(
    private readonly positions: Uint32Array,
    length: number,
  ) {
    const data = new Uint16Array(256 * length);
    this.rows = Array.from({ length: 256 }, (_, i) => data.subarray(i * length, (i + 1) * length));
  }

  get(b: Board, add = false) {
    const { positions, index, rows } = this;
    let hash = 0;
    for (let k = 0; k < positions.length; k++) hash = Math.imul(hash, 31) + b[positions[k]];
    let i = (hash ^ (hash >>> 16)) & (index.length - 1);
    while (index[i]) {
      const row = rows[index[i] - 1];
      let j = 0;
      while (j < positions.length && row[positions[j]] === b[positions[j]]) j++;
      if (j === positions.length) return row;
      i = (i + 1) & (index.length - 1);
    }
    if (add && this.used < rows.length) {
      index[i] = ++this.used;
      return rows[this.used - 1];
    }
  }
}
