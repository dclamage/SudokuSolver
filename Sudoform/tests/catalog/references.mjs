// Independent specifications with labeled examples. Only cases backed
// by a Sudoform project earn solver credit.
import { fogCase } from "./fog-cases.mjs";
import { linkedCase } from "./linked-cases.mjs";
import { gridCase } from "./grid-cases.mjs";
import { exteriorCell, spot } from "../../dist/exterior.js";
import { define, built, missing, seq, sum, distinct } from "./fixtures.mjs";
function contract(id, scope, reason, predicate, ...samples) {
  const setup = gridCase(id) ?? linkedCase(id) ?? fogCase(id) ?? missing(reason);
  if (id === 157) {
    // The strip oracle numbers positions 0–3. The editable grid uses 1–4.
    return define(
      id,
      scope + " Grid positions use 1–4.",
      (a) => predicate(a.map((d) => d - 1)),
      setup,
      samples.map((a) => Array.from(a, (d) => Number(d) + 1)),
    );
  }
  define(id, scope, predicate, setup, samples);
}
const layout = "Board topology or digit alphabet";
const links = "Shared variables across clues";
const windows = "Selectors and comparisons across groups";
const changes = "Conditional digit values";
const geometry = "Connectivity or occupancy";
const fog = "Export clipping";
const slots = (a, k) => seq(a.length / k).map((i) => a.slice(i * k, i * k + k));
const asc = (a) => a.every((x, i) => !i || x > a[i - 1]);
function permutations(a) {
  return a.length
    ? a.flatMap((x, i) => permutations(a.filter((_, j) => i !== j)).map((b) => [x, ...b]))
    : [[]];
}
const keys = permutations([0, 1, 2, 3]);
export function candyDots(a) {
  const marks = slots(a, 2);
  // The first two marks share red. The other three have distinct colors.
  return keys.some((key) =>
    marks.every(
      ([x, y], i) =>
        [Math.abs(x - y) === 1, x === 2 * y || y === 2 * x, x + y === 5, x + y === 10][
          key[[0, 0, 1, 2, 3][i]]
        ],
    ),
  );
}
contract(
  30,
  "Five dominoes in order red, red, green, blue, yellow. One unknown bijection to consecutive, double, V and X.",
  links,
  candyDots,
  "1223241437",
  "2324241437",
  "1224231437",
  "2345561437",
);
contract(
  29,
  "A digit d needs a consecutive partner d positions forward or back.",
  windows,
  (a) => a.every((d, i) => [a[i + d], a[i - d]].some((x) => Math.abs(d - x) === 1)),
  "1221",
  "1231",
);
contract(
  [31, 131],
  "Modified sum 12 at r1c1, r1c2 and r1c4. Substitute row for 7, column for 8 and box for 9.",
  changes,
  (a) => sum(a.map((d, i) => (d < 7 ? d : [1, [1, 2, 4][i], [1, 1, 2][i]][d - 7]))) === 12,
  "567",
  "569",
  "684",
  "685",
);
contract(
  52,
  "One 3×3 sliding puzzle with 9 as blank. Inversion parity decides reachability.",
  windows,
  (a) => {
    const b = a.filter((d) => d !== 9);
    return b.reduce((acc, d, i) => acc + b.slice(i + 1).filter((x) => x < d).length, 0) % 2 === 0;
  },
  "123456798",
  "213456798",
);
contract(
  62,
  "Three rays of length 3. The first ranks second by increasing decimal value.",
  windows,
  (a) =>
    slots(a, 3)
      .slice(1)
      .filter((b) => Number(b.join("")) < Number(a.slice(0, 3).join(""))).length === 1,
  "321123456",
  "123321456",
);
contract(
  70,
  "First two cells are the two cage totals in either order, each used once.",
  links,
  ([a, b, x, y, z, w]) => [a, b].sort().join() === [x + y, z + w].sort().join(),
  "752334",
  "752335",
);
contract(
  75,
  "The first digits are target row and column. Translate a horizontal domino on a 3×3 board.",
  windows,
  ([r, c, ...a]) => c < 3 && a[0] === a[(r - 1) * 3 + c - 1] && a[1] === a[(r - 1) * 3 + c],
  "22123412567",
  "23123412567",
);
contract(
  141,
  "Rule 2 activates an increasing line when either triangle contains 2.",
  links,
  ([x, y, ...a]) => (x !== 2 && y !== 2) || asc(a),
  "12345",
  "12543",
  "13543",
  "21543",
);
contract(
  159,
  "Each reflection orbit admits one common shade. Low digits force dark and high digits force light.",
  links,
  (a) => Math.min(...a) > 3 || Math.max(...a) < 7,
  "2456",
  "2458",
  "4568",
  "1469",
);
contract(
  175,
  "Two coordinate triples (row, column, distance) share one unknown treasure in 4×4.",
  links,
  (a) =>
    seq(16).some((i) =>
      slots(a, 3).every(([r, c, d]) => Math.abs(r - 1 - Math.floor(i / 4)) + Math.abs(c - 1 - (i % 4)) === d),
    ),
  "111133",
  "111441",
);
contract(
  178,
  "Each arrow indexes one of nine cells by two coordinates. First requires their sum, second their gap. Targets differ.",
  links,
  ([r, c, y, x, ...a]) =>
    (r !== y || c !== x) && a[3 * r + c - 4] === r + c && a[3 * y + x - 4] === Math.abs(y - x),
  "1113222345678",
  "1113231345678",
);
contract(
  187,
  "First two digits index positions. Values strictly between them total 6.",
  windows,
  ([x, y, ...rest]) => sum([x, y, ...rest].slice(Math.min(x, y), Math.max(x, y) - 1)) === 6,
  "14235",
  "15234",
);

for (const [index, n] of [4, 6, 9].entries()) {
  const a = seq(n).map((i) => i + 1);
  [a[0], a[1]] = [2, 1];
  const ray = (id, scope, read, answer) => {
    const kind = id === 107 + index ? "room" : id === 138 + index ? "running" : "sky";
    const exterior = { cells: [exteriorCell(n, spot(n, 0, -1), kind)], paths: [] };
    define(
      id,
      scope + " Final entry is the playable outside cell.",
      (x) => read(x.slice(0, -1)) === x.at(-1),
      { ...built([...seq(n), n * n]), n, exterior },
      [
        [...a, answer],
        [...a, answer + 1],
      ],
    );
  };
  ray(107 + index, "First digit indexes the visible value.", (v) => v[v[0] - 1], 1);
  ray(
    138 + index,
    "Count the initial increasing run.",
    (v) => {
      let k = 1;
      while (k < v.length && v[k] > v[k - 1]) k++;
      return k;
    },
    1,
  );
  ray(
    154 + index,
    "Count record highs in order.",
    (v) => v.filter((d, i) => d > Math.max(...v.slice(0, i))).length,
    n - 1,
  );
}

function quotas(a, types, count) {
  return new Set(a).size === types && a.every((d) => a.filter((x) => x === d).length === count);
}
function latin(a, n) {
  return slots(a, n).every(distinct) && seq(n).every((c) => distinct(a.filter((_, i) => i % n === c)));
}
const smallBoard = (n) =>
  seq(n * n).map(
    (i) => [1, 3, 6, 9, 7, 5][((i % n) + Math.floor(i / n) * 2 + Math.floor(i / ((n * n) / 2))) % n],
  );
const six = smallBoard(6);
contract(
  15,
  "Two complete 6×6 boards disagree at every corresponding cell.",
  layout,
  (a) => a.slice(0, 36).every((x, i) => x !== a[36 + i]),
  [...six, ...six.map((x) => (x === 9 ? 1 : x + 1))],
  [...six, ...six],
);
for (const [id, n] of [
  [87, 4],
  [88, 6],
  [89, 4],
  [90, 4],
  [91, 6],
]) {
  const b = smallBoard(n);
  contract(
    id,
    `${id >= 89 ? "One component of the overlapping layout. " : ""}Choose ${n} digits from 1–9, ${n} occurrences each, respecting rows and columns.`,
    layout,
    (a) => a.every((d) => d >= 1 && d <= 9) && latin(a, n) && quotas(a, n, n),
    b,
    b.with(0, 2),
  );
}
contract(
  92,
  "Four 4×4 quadrants each using four digits four times. No repeats in the full 8×8 rows or columns.",
  layout,
  (a) =>
    latin(a, 8) &&
    [0, 4, 32, 36].every((i) =>
      quotas(
        seq(4).flatMap((r) => a.slice(i + r * 8, i + r * 8 + 4)),
        4,
        4,
      ),
    ),
  ...[0, 1].map((f) =>
    seq(64).map((i) => {
      const r = Math.floor(i / 8),
        c = i % 8;
      // Translate the original zero-based symbols to the same equality classes on 1–8.
      return 1 + ((r + c) % 4) + (Math.floor(r / 4) === Math.floor(c / 4) || f ? 0 : 4);
    }),
  ),
);
for (const id of [105, 110]) {
  const good = "1234567834127856";
  contract(
    id,
    "Eight different symbols, two occurrences each in a 4×4.",
    layout,
    (a) => quotas(a, 8, 2) && latin(a, 4),
    good,
    "9234567834127856",
  );
}
const sixBySix = seq(36).map((i) => {
  const r = Math.floor(i / 6),
    c = i % 6;
  return ((r * 3 + Math.floor(r / 3) + c) % 9) + 1;
});
contract(
  129,
  "6×6 with four complete 3×3 boxes using 1–9.",
  layout,
  (a) =>
    latin(a, 6) && [0, 3, 18, 21].every((i) => distinct([0, 1, 2, 6, 7, 8, 12, 13, 14].map((x) => a[i + x]))),
  sixBySix,
  sixBySix.with(0, 2),
);
for (const [id, k] of [
  [145, 4],
  [146, 9],
  [162, 9],
  [76, 4],
]) {
  const x = seq(k).map((i) => i + 1);
  contract(
    id,
    `${id === 76 ? "At a ring seam" : "At an overlap"} two independently unique units of length ${k} agree on their shared cell. Left last equals right first.`,
    layout,
    (a) => distinct(a.slice(0, k)) && distinct(a.slice(k)) && a[k - 1] === a[k],
    [...x, ...x.toReversed()],
    [...x, ...x],
  );
}
contract(
  160,
  "In a 3×3, row i and column i each have i distinct digits.",
  layout,
  (a) =>
    seq(3).every(
      (i) =>
        new Set(a.slice(3 * i, 3 * i + 3)).size === i + 1 &&
        new Set([a[i], a[i + 3], a[i + 6]]).size === i + 1,
    ),
  "111122123",
  "111122122",
);
contract(
  166,
  "Center 3×3 has three different digits appearing three times each.",
  layout,
  (a) => quotas(a, 3, 3),
  "123231312",
  "123231412",
);

function neighbors(i, n, length) {
  return [i - n, i + n, ...(i % n ? [i - 1] : []), ...(i % n < n - 1 ? [i + 1] : [])].filter(
    (j) => j >= 0 && j < length,
  );
}
function component(a, n, i) {
  const group = new Set([i]);
  for (const j of group) for (const k of neighbors(j, n, a.length)) if (a[k] === a[i]) group.add(k);
  return group;
}
contract(
  53,
  "Every orthogonally connected equal-digit component on 3×3 has the stated size. A fixed region of sixteen surrounds the test patch.",
  geometry,
  (a) => a.every((v, i) => component(a, 3, i).size === v),
  "333122333",
  "333222333",
);
contract(
  163,
  "One star per row and column and no king contact, 4×4 with row regions.",
  geometry,
  (a) =>
    slots(a, 4).every((row) => sum(row) === 1) &&
    seq(4).every((i) => sum(a.filter((_, j) => j % 4 === i)) === 1) &&
    a.every((v, i) => !v || [-1, 1].every((d) => (i % 4) + d < 0 || (i % 4) + d >= 4 || !a[i + 4 + d])),
  "0100000110000010",
  "1000010000100001",
);
contract(
  167,
  "Suguru on 3×3. First row and the six remaining cells. Kings cannot repeat.",
  layout,
  (a) =>
    [a.slice(0, 3), a.slice(3)].every((b) => distinct(b) && Math.max(...b) === b.length) &&
    a.every(
      (v, i) =>
        !a.some(
          (x, j) =>
            i !== j &&
            Math.abs((i % 3) - (j % 3)) <= 1 &&
            Math.abs(Math.floor(i / 3) - Math.floor(j / 3)) <= 1 &&
            v === x,
        ),
    ),
  "123456123",
  "123415623",
);
export function yinYang(a, n) {
  return (
    [0, 1].every(
      (v) => a.includes(v) && component(a, n, a.indexOf(v)).size === a.filter((x) => x === v).length,
    ) &&
    a.every(
      (x, i) =>
        i % n === n - 1 || i + n >= a.length || x !== a[i + 1] || x !== a[i + n] || x !== a[i + n + 1],
    )
  );
}
define(
  189,
  "Odd digits are dark on 4×4. Both colors are orthogonally connected, with no solid 2×2.",
  (a) =>
    yinYang(
      a.map((x) => x % 2),
      4,
    ),
  {
    ...built(seq(16), {
      kind: "shading",
      cells: [],
      shading: { clues: Array(16).fill(0), dark: [1, 3], connected: 3, noSquare: 3 },
    }),
    n: 4,
  },
  ["1111212121212222", "1111222211112222"],
);
contract(
  188,
  "Yajilin loop occupancy in a 3×3 patch. One connected cycle and exactly two neighbors per loop cell.",
  geometry,
  (a) =>
    a.includes(1) &&
    component(a, 3, a.indexOf(1)).size === sum(a) &&
    a.every((v, i) => !v || neighbors(i, 3, 9).filter((j) => a[j]).length === 2),
  "111101111",
  "111111111",
);
contract(
  157,
  "Straight horizontal slides. Two moving squares on a four-cell strip cover all cells without crossing.",
  geometry,
  ([a, b, c, d]) =>
    seq(4).every(
      (i) =>
        Number(i >= Math.min(a, b) && i <= Math.max(a, b)) +
          Number(i >= Math.min(c, d) && i <= Math.max(c, d)) ===
        1,
    ),
  "0132",
  "0231",
);
contract(
  164,
  "Four solid, independent horizontal stones in a 4×4 must fill exactly the lower half after falling.",
  geometry,
  (a) =>
    slots(a, 4).every((r) => /^0*1+0*$/.test(r.join(""))) &&
    seq(4).every((c) => sum(a.filter((_, i) => i % 4 === c)) === 2),
  "1100001111000011",
  "1100001111001100",
);
contract(
  56,
  "Visibility of an outer ring around a lit 2×2 interior. The 4×4 bitmap describes the interior grid. A separate covered frame holds an outside clue that needs two triggers.",
  fog,
  (a) => a.every((v, i) => v === Number([5, 6, 9, 10].includes(i))),
  "0000011001100000",
  "1000011001100000",
);
contract(
  72,
  "A hidden corner must not show a diagonal stroke. Input is visibility, original stroke and exported stroke.",
  fog,
  ([lit, line, drawn]) => drawn === (lit & line),
  "010",
  "011",
  "111",
  "110",
);
