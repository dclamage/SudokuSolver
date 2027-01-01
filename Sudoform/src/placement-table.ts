import { type ElementSpec, type Kind, type Puzzle, range } from "./model.js";
import { isSumLine } from "./recipe.js";
import { bit, compileElement, digit, low, size } from "./rules.js";

// Only the ordered values on the footprint matter for these clues. Rules
// that read other cells or depend on the marks around them cannot use this.
const local = new Set<Kind>([
  "arrow",
  "thermo",
  "slow",
  "killer",
  "tomtom",
  "rellik",
  "sum",
  "double",
  "multi",
  "unique",
  "renban",
  "whispers",
  "palindrome",
  "dot",
  "xv",
  "ratio",
  "difference",
  "less",
  "nabner",
  "even",
  "odd",
  "between",
  "lockout",
  "lunchbox",
  "quad",
  "entropy",
  "modular",
  "custom",
]);

// Index short placements by their digit tuple. Compile the actual clue
// once, without the houses at the temporary location.
export function placementTable(p: Puzzle, template: ElementSpec, length: number, free: number) {
  const n = p.n;
  if ((!local.has(template.kind) && !isSumLine(template.recipe)) || n > 9 || length < 1 || length > 4) return;
  const cells = range(length);
  const rules = compileElement(p, { ...template, cells });
  const board = new Uint16Array(n * n);
  const legal = new Uint8Array(n ** length);
  const classes = new Uint16Array(legal.length);
  const copies = new Uint32Array(legal.length);
  const counts = new Uint32Array(legal.length);
  const labels = new Uint8Array(n + 1);
  for (let code = 0; code < legal.length; code++) {
    let value = code;
    for (let j = length - 1; j >= 0; j--) {
      board[j] = 1 << (value % n);
      value = Math.floor(value / n);
    }
    let remaining = free,
      key = 0;
    if (free) {
      // Give free labels canonical names in first-occurrence order. Fixed
      // digits, equality and inequality must survive every renaming.
      labels.fill(0);
      for (let j = 0; j < length; j++) {
        let d = digit(board[j]);
        if (free & bit(d)) {
          if (!labels[d]) {
            labels[d] = digit(low(remaining));
            remaining &= remaining - 1;
          }
          d = labels[d];
        }
        key = key * n + d - 1;
      }
      classes[code] = key;
    }
    if (!rules.every((r) => r.filter(board))) continue;
    legal[code] = 1;
    if (!free) continue;
    // Each legal tuple fixes the names of the free labels on the clue.
    // Permuting the remaining labels gives that many distinct grids when
    // the puzzle has a complete house. Use one witness at a time.
    let permutations = 1;
    for (let k = 2; k <= size[remaining]; k++) permutations *= k;
    counts[key] += permutations;
  }
  if (free) for (let i = 0; i < copies.length; i++) copies[i] = counts[classes[i]];
  return {
    legal,
    copies,
    code(sample: number[], path: number[]) {
      let index = 0;
      for (let j = 0; j < path.length; j++) index = index * n + sample[path[j]] - 1;
      return index;
    },
  };
}
