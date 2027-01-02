import type { ElementSpec } from "./model.js";
import { bit, size, type Rule } from "./rules.js";

// A label selects either A = B, or A != B with optional copies of A
// and B into two other cells. Compile only the complete two-branch form.
function branch(element: ElementSpec) {
  if (element.kind !== "group" || element.group?.join !== "all") return;
  const children = element.group.children;
  const label = children.find((e) => e.kind === "values");
  if (!label || label.cells.length !== 1 || label.numbers?.length !== 1) return;
  const tests = children.filter((e) => e.kind !== "values");
  if (tests.length !== children.length - 1 || tests.some((e) => e.cells.length !== 2)) return;
  return { cell: label.cells[0], value: bit(label.numbers[0]), tests };
}

export function equalitySelector(group: NonNullable<ElementSpec["group"]>): Rule | undefined {
  if (group.join !== "any" || group.children.length !== 2) return;
  let same = branch(group.children[0]), different = branch(group.children[1]);
  if (!same || !different || same.cell !== different.cell || same.value === different.value) return;
  if (same.tests.some((e) => e.kind === "unique")) [same, different] = [different, same];
  if (same.tests.length !== 1 || same.tests[0].kind !== "palindrome") return;
  const [a, b] = same.tests[0].cells;
  const label = same.cell, yes = same.value, no = different.value;
  if (a === b || label === a || label === b) return;
  let unequal = false, x = -1, y = -1;
  for (const { kind, cells } of different.tests) {
    if (kind === "unique") {
      if (unequal || !cells.includes(a) || !cells.includes(b)) return;
      unequal = true;
      continue;
    }
    if (kind !== "palindrome") return;
    const [i, j] = cells;
    if (cells.includes(a) && x < 0) x = i === a ? j : i;
    else if (cells.includes(b) && y < 0) y = i === b ? j : i;
    else return;
  }
  if (!unequal) return;
  const cells = [label, a, b];
  if (x >= 0) cells.push(x);
  if (y >= 0) cells.push(y);
  if (new Set(cells).size !== cells.length) return;
  return {
    cells,
    equalitySelector: label,
    filter(board) {
      const allowed = board[label];
      const equal = allowed & yes ? board[a] & board[b] : 0;
      let left = allowed & no ? board[a] : 0, right = board[b];
      if (x >= 0) left &= board[x];
      if (y >= 0) right &= board[y];
      if (size[left] === 1) right &= ~left;
      if (size[right] === 1) left &= ~right;
      if (!left || !right) {
        if (!equal) return false;
        board[label] = yes;
        board[a] = board[b] = equal;
      } else if (!equal) {
        board[label] = no;
        board[a] = left;
        board[b] = right;
        if (x >= 0) board[x] = left;
        if (y >= 0) board[y] = right;
      } else {
        // The equality branch leaves both optional copies unrestricted.
        board[label] = yes | no;
        board[a] = equal | left;
        board[b] = equal | right;
      }
      return true;
    },
  };
}
