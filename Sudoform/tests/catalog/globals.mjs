import {
  define,
  seq,
  el,
  recipe,
  graph,
  machine,
  table,
  built,
  custom,
  combined,
  restrict,
  distinct,
} from "./fixtures.mjs";
const grid = (n) => seq(n * n);
const square = grid(4);
const map = (n, f) => grid(n).map((i) => f(Math.floor(i / n), i % n));
const rows = map(9, (r, c) => r + 1);
const constant = (n, d) => Array(n * n).fill(d);
const four = constant(4, 1);
const nine = constant(9, 1);
const move = (formula, move, options = {}) => graph(formula, "global", [], { move, ...options });
const coords = (i, n) => [Math.floor(i / n), i % n];
function edges(n, include) {
  const pairs = [];
  for (let i = 0; i < n * n; i++)
    for (let j = i + 1; j < n * n; j++) {
      const [r, c] = coords(i, n),
        [y, x] = coords(j, n);
      const dx = Math.abs(c - x),
        dy = y - r;
      if (include(dx, dy, i, j)) pairs.push([i, j, dx + dy]);
    }
  return pairs;
}
function relation(n, include, ok) {
  const pairs = edges(n, include);
  return (a) => pairs.every(([i, j, len]) => ok(a[i], a[j], len));
}
const knight = (x, y) => x + y === 3 && x > 0 && y > 0;
const different = (a, b) => a !== b;
const bishop = (x, y) => x === y;
const orthogonal = (x, y) => x + y === 1;
define(
  6,
  "All nontrivial diagonals in both directions.",
  relation(9, bishop, different),
  custom(grid(9), move("a!=b", "bishop")),
  [rows, rows.with(0, 2)],
);
define(
  12,
  "All sign changes and rotations of the 4 by 1 leaper.",
  relation(9, (x, y) => x * y === 4 && x !== y, different),
  custom(grid(9), move("a!=b", "leap", { x: 4, y: 1 })),
  [rows, rows.with(0, 5)],
);
const taxi = "164352352146531624426531645213213465";
define(
  18,
  "No equal digits d at exactly d orthogonal steps.",
  relation(
    6,
    () => true,
    (a, b, k) => a !== b || a !== k,
  ),
  { ...built(grid(6), el("taxicab", [])), n: 6 },
  [taxi, "11" + taxi.slice(2)],
);
define(
  81,
  "Knight pairs cannot sum to 5 or 15.",
  relation(9, knight, (a, b) => ![5, 15].includes(a + b)),
  built(grid(9), el("knightmare", [])),
  [nine, nine.with(11, 4)],
);
const oddKnight = relation(9, knight, (a, b) => a !== b || a % 2 === 0);
const evenBishop = relation(9, bishop, (a, b) => a !== b || a % 2 === 1);
define(
  111,
  "The linked implementation and title use odd anti-knight and even anti-bishop. The note reverses these.",
  (a) => oddKnight(a) && evenBishop(a),
  combined(grid(9), move("a!=b || a%2==0", "knight"), move("a!=b || a%2==1", "bishop")),
  [rows, rows.with(11, 1)],
);
for (const [id, formula, ok, bad] of [
  [57, "a!=1 || b!=3", (a, b) => a * b !== 3, 3],
  [100, "a+b!=7", (a, b) => a + b !== 7, 6],
])
  define(
    id,
    id === 57 ? "Forbid 1 next to 3 orthogonally." : "No orthogonal sum of 7.",
    relation(9, orthogonal, ok),
    custom(grid(9), move(formula, "orthogonal")),
    [nine, nine.with(1, bad)],
  );
for (const id of [26, 27]) {
  const cells = [0, 10, 20, 12, 4];
  define(
    id,
    "Bishops among five shaded cells only.",
    ([a, b, c, d, e]) => distinct([a, b, c]) && distinct([c, d, e]),
    combined(cells, el("unique", [0, 10, 20]), el("unique", [4, 12, 20])),
    ["12321", "12331"],
  );
}
for (const [id, n, trigger, upper, lower, negative] of [
  [9, 9, 5, 1, 9, true],
  [10, 9, 5, 2, 7, true],
  [46, 9, 5, 1, 9, false],
  [63, 6, 3, 1, 6, false],
]) {
  const good = constant(n, 4)
    .with(0, trigger)
    .with(n, negative ? 4 : lower);
  const bad = good.with(n, negative ? lower : 4);
  define(
    id,
    `A ${trigger} ${negative ? "forbids" : "requires"} a ${upper} above or a ${lower} below. Off-grid tests fail.`,
    (a) => a.every((d, i) => d !== trigger || (a[i - n] === upper || a[i + n] === lower) !== negative),
    {
      ...custom(
        grid(n),
        recipe(
          "flat",
          [],
          {
            trigger,
            amount: negative ? "none" : "any",
            tests: [
              { x: 0, y: -1, digit: upper },
              { x: 0, y: 1, digit: lower },
            ],
          },
          {},
          n,
        ),
      ),
      n,
    },
    [good, bad],
  );
}
for (const [id, fn, expr, mirror, scope] of [
  [
    41,
    (d) => Math.ceil(d / 3),
    "(a-1)/3==(b-1)/3",
    "mirror",
    "Match low, middle and high bands across the main diagonal.",
  ],
  [
    42,
    (d) => d % 3,
    "a%3==b%3",
    "otherMirror",
    "Match residues across the other diagonal as named. The linked sample uses bands.",
  ],
  [117, (d) => d % 2, "a%2==b%2", "mirror", "Match parity across the main diagonal."],
]) {
  define(
    id,
    scope,
    (a) =>
      a.every((d, i) => {
        const [r, c] = coords(i, 9);
        return fn(d) === fn(a[id === 42 ? 80 - 9 * c - r : 9 * c + r]);
      }),
    custom(grid(9), move(expr, mirror)),
    [nine, nine.with(1, 6)],
  );
}
define(
  137,
  "Opposite cells total 10. The center is 5.",
  (a) => a.every((d, i) => d + a[80 - i] === 10),
  restrict(grid(9), { 40: [5] }, move("a+b==10", "rotate")),
  [constant(9, 5), constant(9, 5).with(40, 6)],
);
for (const id of [77, 174]) {
  const wrap = id === 77;
  const good = map(9, (_, x) => (x % 2) + 1);
  define(
    id,
    wrap
      ? "One king neighbor is consecutive, including 1 with 9."
      : "One orthogonal neighbor is consecutive.",
    (a) =>
      a.every((v, i) => {
        const [r, c] = coords(i, 9);
        return [-1, 0, 1].some((dx) =>
          [-1, 0, 1].some((dy) => {
            if (Math.abs(dx) + Math.abs(dy) > (wrap ? 2 : 1) || c + dx < 0 || c + dx > 8) return false;
            const gap = Math.abs(a[(r + dy) * 9 + c + dx] - v);
            return gap === 1 || (wrap && gap === 8);
          }),
        );
      }),
    custom(
      grid(9),
      move(wrap ? "b-a==1 || b-a==8" : "b-a==1", wrap ? "king" : "orthogonal", { amount: "any" }),
    ),
    [good, nine],
  );
}
const houses = [
  ...seq(4).map((i) => seq(4).map((j) => i * 4 + j)),
  ...seq(4).map((i) => seq(4).map((j) => i + 4 * j)),
];
const triples = houses.flatMap((h) => [h.slice(0, 3), h.slice(1)]);
const setup4 = (...elements) => ({ ...combined(square, ...elements), n: 4 });
const striped = map(4, (y, x) => 1 + ((x + y) % 2));
define(
  14,
  "No middle cell equals the sum of opposite orthogonal neighbors.",
  (a) =>
    a.every((v, i) => !(i % 4 > 0 && i % 4 < 3 && v === a[i - 1] + a[i + 1]) && v !== a[i - 4] + a[i + 4]),
  setup4(
    ...houses.map((h) =>
      table(
        h,
        [],
        (s, d) => (s.length < 2 ? [...s, d] : s[1] === s[0] + d ? null : [s[1], d]),
        () => true,
        4,
      ),
    ),
  ),
  [four, four.with(1, 2)],
);
define(
  [67, 113],
  "No run of three equal parities horizontally or vertically.",
  (a) => triples.every((t) => new Set(t.map((i) => a[i] % 2)).size === 2),
  setup4(...houses.map((h) => machine(h, "s%2!=d%2 || s==0 ? 2+d%2 : s>=4 ? -1 : s+2", "1", "0", 4))),
  [striped, four],
);
define(
  50,
  "Precisely one digit equals its column number per row.",
  (a) => seq(4).every((r) => a.slice(r * 4, r * 4 + 4).filter((v, i) => v === i + 1).length === 1),
  setup4(
    ...houses
      .slice(0, 4)
      .map((h) => machine(h, "s%10>=4 || s>=10 && d==s%10+1 ? -1 : s+1+(d==s%10+1?10:0)", "s==14", "0", 4)),
  ),
  [four, four.with(1, 2)],
);
const box = (i) => Math.floor(i / 8) * 2 + Math.floor((i % 4) / 2) + 1;
for (const id of [20, 21]) {
  const include = (i) => id === 21 || box(i) === 1;
  const good = square.map((i) => (box(i) % 4) + 1);
  const limits = {};
  for (const i of square)
    if (include(i) && (i % 4) + 1 !== box(i) && Math.floor(i / 4) + 1 !== box(i))
      limits[i] = [1, 2, 3, 4].filter((d) => d !== box(i));
  define(
    id,
    id === 20 ? "Autophilic in box 1." : "Autophilic in every box.",
    (a) => a.every((v, i) => !include(i) || v !== box(i) || coords(i, 4).includes(v - 1)),
    { ...restrict(square, limits), n: 4 },
    [good, good.with(5, 1)],
  );
}
const boxes = [0, 2, 8, 10].map((i) => [i, i + 1, i + 4, i + 5]);
for (const id of [66, 148]) {
  const selected = id === 66 ? square : [0, 10];
  const good = map(4, (y, x) => (y % 2) * 2 + (x % 2) + 1);
  define(
    id,
    "Region indexing within 2×2 boxes. Include ordinary box uniqueness.",
    (a) =>
      boxes.every((b) => distinct(b.map((i) => a[i]))) &&
      selected.every((i) => {
        const b = boxes[box(i) - 1];
        return a[b[a[i] - 1]] === b.indexOf(i) + 1;
      }),
    setup4(el("boxIndex", selected), ...boxes.map((c) => el("unique", c))),
    [good, good.with(0, 2)],
  );
}
const ring = map(9, (y, x) => x % 3 !== 1 || y % 3 !== 1);
const regional = edges(
  9,
  (x, y, i, j) =>
    x + y === 1 &&
    ring[i] &&
    ring[j] &&
    Math.floor(i / 27) === Math.floor(j / 27) &&
    Math.floor((i % 9) / 3) === Math.floor((j % 9) / 3),
);
define(
  85,
  "All Kropki and XV marks on all nine box rings, sharing coverage. One marked consecutive pair.",
  (a) =>
    Math.abs(a[0] - a[1]) === 1 &&
    regional
      .slice(1)
      .every(
        ([i, j]) =>
          !(
            [5, 10].includes(a[i] + a[j]) ||
            Math.abs(a[i] - a[j]) === 1 ||
            a[i] === 2 * a[j] ||
            a[j] === 2 * a[i]
          ),
      ),
  combined(
    grid(9),
    ...["b-a==1", "b==2*a", "a+b==5", "a+b==10"].map((f, i) =>
      graph(
        f,
        "edge",
        [],
        { negative: true, area: "ring", family: "Sprinkles" },
        { marks: i ? [] : [[0, 1]] },
      ),
    ),
  ),
  [constant(9, 9).with(0, 1).with(1, 2).with(9, 7), nine],
);
const diag = edges(4, (x, y) => x === 1 && y === 1).flatMap(([i, j]) => {
  const k = j + j - i;
  return k < 16 && Math.abs((k % 4) - (j % 4)) === 1 ? [[i, j, k]] : [];
});
define(
  176,
  "No strict monotone triple along either diagonal.",
  (a) => diag.every(([i, j, k]) => (a[i] - a[j]) * (a[j] - a[k]) <= 0),
  setup4(
    ...diag.map((t) =>
      machine(
        t,
        "s==0?d:s<10?d+(s<d?10:s>d?20:30):s/10==1 && d>s%10 || s/10==2 && d<s%10 ? -1 : 40",
        "s==40",
        "0",
        4,
      ),
    ),
  ),
  [four, four.with(5, 2).with(10, 3)],
);
const windows = [10, 14, 46, 50].map((i) => [0, 1, 2, 9, 10, 11, 18, 19, 20].map((j) => i + j));
define(
  182,
  "All four extra Windoku regions.",
  (a) =>
    [1, 5].every((r) =>
      [1, 5].every((c) => distinct(seq(3).flatMap((d) => a.slice((r + d) * 9 + c, (r + d) * 9 + c + 3)))),
    ),
  combined(grid(9), ...windows.map((w) => el("unique", w))),
  [map(9, (y, x) => (y % 3) * 3 + (x % 3) + 1), nine],
);
