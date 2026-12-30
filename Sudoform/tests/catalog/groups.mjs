import {
  define,
  path,
  seq,
  el,
  machine,
  table,
  recipe,
  graph,
  built,
  custom,
  combined,
  restrict,
  distinct,
  sum,
} from "./fixtures.mjs";
const c = path(4),
  quad = [0, 1, 9, 10],
  three = path(3);
const allowed = (digits, cells) => Object.fromEntries(cells.map((i) => [i, digits]));
const digits = seq(9).map((i) => i + 1);
const mask = (ids, cells, scope, test, values) =>
  define(ids, scope, (a) => a.every(test), restrict(cells, allowed(values, cells)));
mask(11, [14], "Anti-friendly r2c6 excludes 2 and 6.", (d) => d !== 2 && d !== 6, [1, 3, 4, 5, 7, 8, 9]);
mask([16, 17], quad, "No 3 or 8 in the marked 2×2.", (d) => d !== 3 && d !== 8, [1, 2, 4, 5, 6, 7, 9]);
mask(
  59,
  [15],
  "Friendly r2c7 adds position 4 to row 2, column 7 and box 3.",
  (d) => [2, 3, 4, 7].includes(d),
  [2, 3, 4, 7],
);
mask(60, [14], "Friendly r2c6 allows row, column or box number.", (d) => [2, 6].includes(d), [2, 6]);
mask(61, [15], "Custom friendly code RC at r2c7.", (d) => d === 2 || d === 7, [2, 7]);
define(64, "Restrictive given center marks 1, 4 and 9.", ([a]) => [1, 4, 9].includes(a), {
  ...restrict([0], { 0: [1, 4, 9] }),
  mode: "native",
});
define(
  37,
  "r2c5 is marked and r2c6 unmarked. Use row, column and within-box position.",
  ([a, b]) => [2, 5].includes(a) && ![2, 6].includes(b),
  restrict([13, 14], { 13: [2, 5], 14: [1, 3, 4, 5, 7, 8, 9] }),
);

define(
  4,
  "Both 2 and 5 occur or neither occurs in the quad.",
  (a) => a.includes(2) === a.includes(5),
  custom(quad, machine(quad, "d==2 && s%2==0 ? s+1 : d==5 && s<2 ? s+2 : s", "s==0 || s==3")),
);
define(
  19,
  "One-cell bulb and three disconnected shaft cells.",
  ([d, ...shaft]) => sum(shaft) === d,
  built(c, el("arrow", c)),
);
define(25, "Extra region with four different digits.", distinct, built(c, el("unique", c)));
define(
  28,
  "Center then clockwise neighbors from north. Least significant bit first.",
  ([d, ...a]) => a.every((x, i) => x % 2 === ((d >> i) & 1)),
  combined(
    [10, 1, 11, 19, 9],
    ...[1, 11, 19, 9].map((i, k) => machine([10, i], `s==0 ? d/${2 ** k}%2+1 : (s-1)==d%2 ? 3 : -1`, "s==3")),
  ),
  ["51234", "51235"],
);
define(
  35,
  "Four cells. Both ends give the number of distinct digits.",
  (a) => a[0] === a[3] && new Set(a).size === a[0],
  combined(
    c,
    el("palindrome", [c[0], c[3]]),
    table(
      c.slice(0, 3),
      [],
      (s, d) => {
        if (!s.length) return d <= 3 ? [d] : null;
        if (s.length === 1) return [s[0], d];
        if (s.length === 2)
          return s[0] === 1
            ? d === 1 && s[1] === 1
              ? "ok"
              : null
            : s[0] === 2
              ? (s[1] === 2 ? d !== 2 : d === 2 || d === s[1])
                ? "ok"
                : null
              : s[1] !== 3 && d !== 3 && d !== s[1]
                ? "ok"
                : null;
        return null;
      },
      (s) => s === "ok",
    ),
  ),
);
define(
  36,
  "Clockwise positive 2×2, starting at any corner.",
  (a) => distinct(a) && a.filter((x, i) => x > a[(i + 1) % 4]).length === 1,
  combined(
    [0, 1, 10, 9],
    el("unique", quad),
    ...[
      [0, 1, 10],
      [1, 10, 9],
      [10, 9, 0],
      [9, 0, 1],
    ].map((triple) =>
      table(
        triple,
        [],
        (s, d) =>
          s.length < 2
            ? [...s, d]
            : (s[0] < s[1] ? d > s[1] || d < s[0] : d > s[1] && d < s[0])
              ? "ok"
              : null,
        (s) => s === "ok",
      ),
    ),
  ),
);

function countSet(ids, cells, scope, good, bad) {
  define(
    ids,
    scope,
    (a) => a.every((x) => a.filter((y) => x === y).length === x),
    combined(
      cells,
      ...digits.map((d) => machine(cells, `d==${d} ? s==${d} ? -1 : s+1 : s`, `s==0 || s==${d}`)),
    ),
    good ? [good, bad] : [],
  );
}
countSet(38, c, "Four circles in one set.");
const setB = [2, 14, 26, 27];
define(
  39,
  "Two independent sets of four circles.",
  (a) => [a.slice(0, 4), a.slice(4)].every((b) => b.every((x) => b.filter((y) => x === y).length === x)),
  combined(
    [...c, ...setB],
    ...[c, setB].flatMap((set) =>
      digits.map((d) => machine(set, `d==${d} ? s==${d} ? -1 : s+1 : s`, `s==0 || s==${d}`)),
    ),
  ),
  ["13334444", "13334344"],
);
countSet(
  125,
  [1, 2, 4, 6, 10, 12, 16, 18, 22, 28, 30, 36, 40, 42, 46, 52, 58, 60, 66, 70, 72, 78],
  "Prime one-based positions on a 9×9 board.",
  "9999999998888888855555",
  "9999999998888888855554",
);
define(
  48,
  "One explicit break after the second digit.",
  ([a, b, x, y]) => a + b === x + y,
  built(c, el("segmentSum", c, undefined, { cuts: [2] })),
);
define(
  49,
  "Four distinct digits, no 5, two low and two odd.",
  (a) =>
    distinct(a) &&
    !a.includes(5) &&
    a.filter((x) => x < 5).length === 2 &&
    a.filter((x) => x % 2).length === 2,
  combined(
    c,
    el("unique", c),
    machine(c, "d==5 ? -1 : d>5 ? s : s==2 ? -1 : s+1", "s==2"),
    recipe("product", c, { calc: "odd" }, { value: 2 }),
  ),
);
define(
  58,
  "No orthogonal domino within the square totals 7.",
  ([a, b, d, e]) => ![a + b, a + d, b + e, d + e].includes(7),
  combined(
    quad,
    ...[
      [0, 1],
      [9, 10],
      [0, 9],
      [1, 10],
    ].map((cells) => graph("a+b!=7", "line", cells)),
  ),
);
define(
  68,
  "Within the cage increase right and down.",
  ([a, b, x, y]) => a < Math.min(b, x) && y > Math.max(b, x),
  combined(
    quad,
    ...[
      [0, 1, 10],
      [0, 9, 10],
    ].map((p) => el("thermo", p)),
  ),
);
define(
  71,
  "Four distinct digits sum to the first two as a decimal number.",
  ([a, b, x, y]) => distinct([a, b, x, y]) && a + b + x + y === 10 * a + b,
  combined(
    quad,
    el("unique", quad),
    machine([0, 9, 10], "s==19 ? d>2 ? -1 : d*9 : d>s ? -1 : s-d", "s==0", "19"),
  ),
);
define(
  74,
  "Every digit indexes the position of its own ordinal.",
  (a) => a.every((d, i) => a[d - 1] === i + 1),
  custom(c, recipe("index", c)),
);
define([78, 79], "Sum 15 with no uniqueness constraint.", (a) => sum(a) === 15, built(c, el("sum", c, 15)));
define(
  80,
  "Distinct digits on the line total 15.",
  (a) => distinct(a) && sum(a) === 15,
  built(c, el("killer", c, 15)),
);
const box = [0, 1, 2, 9, 10, 11, 18, 19, 20];
const lines = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];
define(
  86,
  "Magic square of 1 through 9.",
  (a) =>
    distinct(a) &&
    a[4] === 5 &&
    [0, 1, 2, 3].every((i) => a[i] + a[8 - i] === 10) &&
    a[0] + a[1] + a[2] === 15 &&
    a[0] + a[3] + a[6] === 15,
  combined(
    box,
    el("unique", box),
    ...lines.map((triple) =>
      el(
        "sum",
        triple.map((i) => box[i]),
        15,
      ),
    ),
  ),
  ["816357492", "186357492"],
);
define(93, "Latin board with one inequality and a gap of 2.", ([a, b, d]) => a < b && Math.abs(b - d) === 2, {
  ...combined([0, 1, 2], el("less", [0, 1]), el("difference", [1, 2], 2)),
  boxHeight: 1,
});
define(
  96,
  "Two mirrored zipper sums agree modulo 3.",
  ([a, b, x, y]) => (a + y) % 3 === (b + x) % 3,
  custom(c, machine([c[0], c[3], c[1], c[2]], "s/3==4 ? -1 : (s/3+1)*3+(s%3+(s<6 ? d : 2*d))%3", "s==12")),
);
const nab = (a) => a.every((x, i) => a.slice(i + 1, i + 4).every((y) => Math.abs(x - y) > 1));
define(98, "Every pair on a four-cell line has gap above 1.", nab, built(c, el("nabner", c)));
define(
  126,
  "Repeat-allowed product cage totaling 12.",
  (a) => a.reduce((p, x) => p * x, 1) === 12,
  custom(c, recipe("product", c)),
);
define(
  127,
  "Endpoint product equals the interior sum.",
  ([a, b, x, y]) => a * y === b + x,
  custom(c, machine([c[0], c[3], c[1], c[2]], "s==0 ? 90+d : s>90 ? (s-90)*d : d>s ? -1 : s-d", "s==0")),
);
define(
  134,
  "Shaft is a consecutive set and totals the bulb.",
  ([d, ...a]) => sum(a) === d && distinct(a) && Math.max(...a) - Math.min(...a) === 2,
  combined(c, el("arrow", c), el("renban", c.slice(1))),
);
define(
  135,
  "One marked rising side and one uncovered opposite side. No monotone run on the latter.",
  ([a, b, c, x, y, z]) => a < b && b < c && (x - y) * (y - z) <= 0,
  combined(
    [0, 1, 2, 8, 7, 6],
    el("thermo", [0, 1, 2]),
    machine(
      [8, 7, 6],
      "s==0 ? d : s<10 ? d+(s<d?10:s>d?20:30) : s/10==1 && d>s%10 || s/10==2 && d<s%10 ? -1 : 40",
      "s==40",
    ),
  ),
  ["123576", "123567"],
);
define(
  142,
  "No close digits within three steps.",
  nab,
  custom(path(5), recipe("run", path(5), { span: 4, calc: "nabner" })),
  ["13571", "13572"],
);
define(
  143,
  "Overlapping Renban windows of five.",
  (a) => [a.slice(0, 5), a.slice(1)].every((b) => distinct(b) && Math.max(...b) - Math.min(...b) === 4),
  custom(path(6), recipe("run", path(6))),
  ["123456", "123457"],
);
define(
  149,
  "Distinct digits. Three of four total 10.",
  (a) => distinct(a) && a.some((_, i) => sum(a.filter((_, j) => i !== j)) === 10),
  combined(c, el("unique", c), el("machine", c, undefined, { machine: omitOne() })),
);
function omitOne() {
  const states = seq(22).map((i) => ({ name: String(i), start: i === 0, accept: i === 21 })),
    transitions = [];
  for (let i = 0; i < 22; i++) {
    if (i < 11) transitions.push({ from: i, to: i + 11, on: "*" });
    for (let d = 1; d <= 9 && (i % 11) + d <= 10; d++)
      transitions.push({ from: i, to: i + d, on: String(d) });
  }
  return { states, transitions, examples: [] };
}
define(
  150,
  "Two groups of two have identical digit frequencies.",
  ([a, b, x, y]) => (a === x && b === y) || (a === y && b === x),
  combined(
    c,
    ...digits.map((d) => machine(c, `s/10==4 ? -1 : s+10+(d!=${d} ? 0 : s<20 ? 1 : -1)`, "s==42", "2")),
  ),
);
define(
  165,
  "Clue 15. Exclude 1 and 5, reduce the remaining total to 9.",
  (a) => distinct([1, 5, ...a]) && sum([1, 5, ...a]) === 15,
  restrict(three, allowed([2, 3, 4, 6, 7, 8, 9], three), el("killer", three, 9)),
);
define(
  169,
  "Four cells meeting at a point sum to 16.",
  (a) => sum(a) === 16,
  built(quad, el("sum", quad, 16)),
);
define(
  172,
  "Partition into one or more contiguous segments each totaling 10.",
  (a) =>
    seq(8).some((mask) => {
      let start = 0;
      for (let i = 0; i < 4; i++)
        if (i === 3 || mask & (1 << i)) {
          if (sum(a.slice(start, i + 1)) !== 10) return false;
          start = i + 1;
        }
      return true;
    }),
  custom(c, recipe("ten", c)),
);
define(
  177,
  "Two unordered domino pairs must differ.",
  ([a, b, x, y]) => !((a === x && b === y) || (a === y && b === x)),
  combined(
    quad,
    ...digits.map((d) =>
      machine(
        quad,
        `s==0 ? d==${d}?1:2 : s<3 ? s*10+d : s<30 ? d==${d}&&s/10==1 ? 30+s%10 : 40 : s!=40&&d==s%10 ? -1 : 40`,
        "s==40",
      ),
    ),
    ...digits.map((d) =>
      machine(
        [0, 1, 10, 9],
        `s==0 ? d==${d}?1:2 : s<3 ? s*10+d : s<30 ? d==${d}&&s/10==1 ? 30+s%10 : 40 : s!=40&&d==s%10 ? -1 : 40`,
        "s==40",
      ),
    ),
  ),
);
define(
  191,
  "Odd length zipper with a central digit.",
  ([a, b, d, x, y]) => a + y === d && b + x === d,
  built(path(5), el("zipper", path(5))),
  ["12534", "12544"],
);
