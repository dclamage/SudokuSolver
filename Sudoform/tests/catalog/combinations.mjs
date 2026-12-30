import {
  define,
  seq,
  path,
  el,
  graph,
  machine,
  table,
  combined,
  custom,
  restrict,
  sum,
  distinct,
} from "./fixtures.mjs";
const grid = seq(16),
  ones = grid.map(() => 1),
  c = path(4);
const four = (...elements) => ({ ...combined(grid, ...elements), n: 4 });
const all = [1, 2, 3, 4];
const quads = [0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => [i, i + 1, i + 4, i + 5]);
const lines = [
  [0, 5, 10, 15],
  [3, 6, 9, 12],
];
const code = (cells, step, accept) => table(cells, 0, step, accept, 4);
const bits = (s, d) => s | (1 << d);
const three = (s) => [14, 22, 26, 28].includes(s);
define(
  7,
  "Both diagonals have precisely three distinct digits on 4×4.",
  (a) => lines.every((l) => new Set(l.map((i) => a[i])).size === 3),
  four(...lines.map((l) => code(l, bits, three))),
  ["1111222233333333", ones],
);
const batten = (a) => a[0] % 2 === a[3] % 2 && a[1] % 2 === a[2] % 2 && a[0] % 2 !== a[1] % 2;
define(
  23,
  "Only the first intersection is a parity checkerboard.",
  (a) => quads.every((q, i) => batten(q.map((j) => a[j])) === (i === 0)),
  four(
    ...quads.map((q, i) => machine(q, "s>=16?-1:2*s+d%2", i ? "s!=22 && s!=25" : "s==22 || s==25", "1", 4)),
  ),
  [ones.with(1, 2).with(4, 2), ones],
);
for (const id of [40, 94]) {
  const cells = [10, 0, 1, 2, 9, 11, 18, 19, 20];
  define(
    id,
    id === 40
      ? "Center counts matching parity including itself."
      : "Center counts odd digits including itself.",
    (a) => a[0] === a.filter((x) => x % 2 === (id === 40 ? a[0] % 2 : 1)).length,
    custom(
      cells,
      id === 40
        ? machine(cells, "s==0?(1+d%2)*10+d-1:d%2!=s/10-1?s:s%10?s-1:-1", "s%10==0")
        : machine(cells, "s==10?d-d%2:s-d%2", "s==0", "10"),
    ),
    ["911315779", "511315779"],
  );
}
const gap = (a, b) => Math.abs(a - b);
define(
  44,
  "Each observed gap d occurs d times, including overlapping pairs.",
  (a) => {
    const gs = a.slice(1).map((v, i) => gap(v, a[i]));
    return gs.every((d) => gs.filter((x) => x === d).length === d);
  },
  combined(
    c,
    ...seq(9).map((g) =>
      table(
        c,
        [0, 0],
        ([prev, hits], d) => {
          const k = hits + Number(prev !== 0 && Math.abs(prev - d) === g);
          return k > g ? null : [d, k];
        },
        ([, hits]) => hits === 0 || hits === g,
      ),
    ),
  ),
);
define(
  65,
  "Every 2 and 3 on 4×4 sees both a lower and a higher orthogonal neighbor.",
  (a) =>
    a.every((d, i) => {
      if (d === 1 || d === 4) return true;
      const near = [a[i - 4], a[i + 4], i % 4 ? a[i - 1] : null, i % 4 < 3 ? a[i + 1] : null].filter(Boolean);
      return Math.min(...near) < d && d < Math.max(...near);
    }),
  four(
    ...[2, 3].flatMap((d) =>
      ["a<" + d, "b>" + d].map((f) => graph(f, "global", [], { trigger: d, amount: "any" })),
    ),
  ),
  ["1234123412341234", ones.with(0, 2)],
);

const uncaged = [0, 1, 2, 5];
define(
  99,
  "Only a T of four cells remains uncaged. Forbid a connected distinct subset totaling 6.",
  (a) => {
    for (let mask = 1; mask < 16; mask++) {
      const b = a.filter((_, i) => mask & (1 << i));
      if ((mask & 2 || b.length === 1) && distinct(b) && sum(b) === 6) return false;
    }
    return true;
  },
  combined(
    uncaged,
    ...[0, 1, 2, 5].map((i) => machine([i, uncaged.find((j) => j !== i)], "s==0 && d==6 ? -1 : 1", "1")),
    ...[0, 2, 5].map((j) => graph("a==b || a+b!=6", "line", [1, j])),
    ...[
      [0, 1, 2],
      [0, 1, 5],
      [1, 2, 5],
    ].map((t) =>
      table(
        t,
        [],
        (s, d) =>
          s.length < 2
            ? [...s, d]
            : s[0] !== s[1] && d !== s[0] && d !== s[1] && d + s[0] + s[1] === 6
              ? null
              : "pass",
        (s) => s === "pass",
      ),
    ),
  ),
);
const unequal = (t) => machine(t, "s<20?s+d+20:s<40?s+d+20:s<60?s+24-d:s==64+d?-1:90", "s==90", "0", 4);
const opposite = (q) => [
  [q[0], q[1], q[2], q[3]],
  [q[0], q[2], q[1], q[3]],
];
const strips = quads.flatMap(([i]) => [
  ...(i % 4 < 2 ? [[i, i + 4, i + 2, i + 6]] : []),
  ...(i < 8 ? [[i, i + 1, i + 8, i + 9]] : []),
]);
define(
  101,
  "Neighboring 2×2 sums must differ across the entire 4×4.",
  (a) => {
    const sums = quads.map((q) => sum(q.map((i) => a[i])));
    return sums.every((s, i) => (i % 3 === 2 || s !== sums[i + 1]) && s !== sums[i + 3]);
  },
  four(...strips.map(unequal)),
  ["1122112222332233", ones],
);
define(
  102,
  "Opposite domino sums differ in each 2×2 on 4×4.",
  (a) => quads.every(([i, j, k, l]) => a[i] + a[j] !== a[k] + a[l] && a[i] + a[k] !== a[j] + a[l]),
  four(...quads.flatMap(opposite).map(unequal)),
  ["1212232312122323", ones],
);
const rectangles = [];
for (let r = 0; r < 4; r++)
  for (let y = r + 1; y < 4; y++)
    for (let x = 0; x < 4; x++)
      for (let z = x + 1; z < 4; z++) rectangles.push([4 * r + x, 4 * r + z, 4 * y + x, 4 * y + z]);
const box = (i) => Math.floor(i / 8) * 2 + Math.floor((i % 4) / 2);
for (const id of [103, 104]) {
  const rects = rectangles.filter((t) => id === 104 || new Set(t.map(box)).size === 2);
  define(
    id,
    id === 103 ? "No two-symbol rectangles in exactly two boxes." : "No two-symbol rectangles anywhere.",
    (a) => rects.every((t) => new Set(t.map((i) => a[i])).size > 2),
    four(...rects.map((t) => code(t, bits, (s) => three(s) || s === 30))),
    ["1123233434124241", ones],
  );
}
const xsum = (cells) => machine(cells, "s==70?d*10+7:s<10?s:d>s%10?-1:s-10-d", "s==0", "70", 4);
define(115, "Sum the last X digits to 7, reading X at the near end.", (a) => sum(a.slice(-a[0])) === 7, {
  ...custom(
    [0, 1, 2, 3],
    machine([0, 3, 2, 1], "s==70 ? d==4 ? 33 : d*10+7 : s<10 ? s : d>s%10 ? -1 : s-10-d", "s==0", "70", 4),
  ),
  n: 4,
});
const edges = [];
for (const i of grid)
  for (const j of grid)
    if (i < j) {
      const dx = Math.abs((i % 4) - (j % 4)),
        dy = Math.floor(j / 4) - Math.floor(i / 4);
      if (dx + dy === 1 || (dx === 1 && dy === 1 && box(i) === box(j))) edges.push([i, j]);
    }
define(
  119,
  "Orthogonal neighbors and in-box diagonal neighbors avoid both endpoint box sums.",
  (a) => edges.every(([i, j]) => ![box(i) + 1, box(j) + 1].includes(a[i] + a[j])),
  four(...edges.map(([i, j]) => graph(`a+b!=${box(i) + 1} && a+b!=${box(j) + 1}`, "line", [i, j]))),
  [grid.map(() => 4), ones],
);
define(
  120,
  "Two-digit pill in base 6. The three shaft digits sum to its value.",
  ([a, b, x, y, z]) => a < 6 && b < 6 && 6 * a + b === x + y + z,
  custom(path(5), machine(path(5), "s==0 ? d>=6?-1:40+6*d : s>40 ? d>=6?-1:s-40+d : d>s?-1:s-d", "s==0")),
  ["12323", "12324"],
);
define(
  128,
  "One marked 2×2 and all remaining intersections negative.",
  (a) =>
    quads.every(
      (q, i) => q.some((k) => sum(q.filter((j) => j !== k).map((j) => a[j])) === a[k]) === (i === 0),
    ),
  four(
    ...quads.map((q, i) =>
      table(
        q,
        [0, 0],
        ([s, m], d) => (s + d > 8 ? [9, 0] : [s + d, Math.max(m, d)]),
        ([s, m]) => (s === 2 * m) === (i === 0),
        4,
      ),
    ),
  ),
  [ones.with(0, 3), ones],
);
for (const [id, target] of [
  [132, 5],
  [133, 6],
]) {
  define(
    id,
    `All distinct. Forbid any nonempty subset totaling ${target}.`,
    (a) => distinct(a) && !seq(16).some((mask) => sum(a.filter((_, i) => mask & (1 << i))) === target),
    combined(
      c,
      el("unique", c),
      table(
        c,
        1,
        (mask, d) => {
          const next = mask | (mask << d);
          return next & (1 << target) ? null : next % (1 << target);
        },
        () => true,
      ),
    ),
  );
}
const mirror = grid.slice(0, 8);
function samePartner(t) {
  return table(
    t,
    [],
    (s, d) =>
      s.length < 2
        ? [...s, d]
        : s.length === 2
          ? s[0] === d
            ? [s[1], 1, 1]
            : [s[1], 0, 1]
          : s.length === 3
            ? (d === s[0]) === !!s[1]
              ? [0, 0, 0, 0]
              : null
            : null,
    (s) => s.length === 4,
    4,
  );
}
define(
  136,
  "Learn a reciprocal mapping from all half-turn partners on 4×4.",
  (a) => {
    const partner = new Map();
    for (let i = 0; i < a.length; i++) {
      if (partner.has(a[i]) && partner.get(a[i]) !== a[15 - i]) return false;
      partner.set(a[i], a[15 - i]);
    }
    return true;
  },
  four(
    ...mirror.flatMap((i) =>
      mirror
        .filter((j) => j > i)
        .flatMap((j) => [samePartner([i, 15 - i, j, 15 - j]), samePartner([i, 15 - i, 15 - j, j])]),
    ),
  ),
  ["1234123412341234", ones.with(1, 2)],
);
const classes = ["13", "24", "68", "79"];
define(
  151,
  "Two cells in each of two boxes. Change class at the border.",
  ([a, b, d, e]) =>
    classes.some((s) => s.includes(a) && s.includes(b)) &&
    classes.some((s) => s.includes(d) && s.includes(e)) &&
    "1368".includes(b) !== "1368".includes(d),
  combined(
    [1, 2, 3, 4],
    ...[1, 3].map((i) => graph("a!=5 && (a==b || b-a==2 && a!=3 && a!=4 && b!=5)", "line", [i, i + 1])),
    graph("((a>5 ? a+1 : a)%2)!=((b>5 ? b+1 : b)%2)", "line", [2, 3]),
  ),
);
define(
  158,
  "Value cell, index, then three destinations along the ray.",
  ([x, d, ...ray]) => ray[d - 1] === x,
  custom(
    [0, 1, 2, 3, 4],
    machine([0, 1, 2, 3, 4], "s==0?d:s<10?d>3?-1:d*10+s:s==40?40:s>=20?s-10:d==s%10?40:-1", "s==40"),
  ),
  ["22324", "22354"],
);
define(
  161,
  "Either ordering of the endpoints gives the two-digit interior sum.",
  ([a, b, d, e]) => b + d === 10 * a + e || b + d === 10 * e + a,
  custom(
    c,
    machine(
      [c[1], c[2], c[0], c[3]],
      "s==0?d:s<10?s+10+d:s<30?s<21?-1:d==1?30+s-20:d==s-20?31:-1:d==s-30?50:-1",
      "s==50",
    ),
  ),
);
const suguru = [0, 1, 2, 4, 5, 6, 7];
define(
  168,
  "Three-cell top-left line contains 1–3 and cannot match any diagonal neighbor.",
  ([a, b, c, d, e, f, g]) =>
    distinct([a, b, c]) && Math.max(a, b, c) === 3 && a !== e && b !== d && b !== f && c !== e && c !== g,
  {
    ...restrict(
      suguru,
      { 0: [1, 2, 3], 1: [1, 2, 3], 2: [1, 2, 3] },
      el("unique", [0, 1, 2]),
      ...[
        [0, 5],
        [1, 4],
        [1, 6],
        [2, 5],
        [2, 7],
      ].map((t) => el("unique", t)),
    ),
    n: 4,
  },
  ["1234444", "1234144"],
);
define(
  180,
  "A two-cell corner vault shares no digits with the three orthogonally adjacent cells.",
  ([a, b, ...outside]) => outside.every((d) => d !== a && d !== b),
  combined([0, 1, 2, 4, 5], ...[0, 1].flatMap((i) => [2, 4, 5].map((j) => el("unique", [i, j])))),
  ["12345", "12341"],
);
define(
  181,
  "A triangle points right. Count at the flat end, sum 7 from the next cell.",
  ([d, ...a]) => d <= a.length && sum(a.slice(0, d)) === 7,
  { ...custom([0, 1, 2, 3], xsum([0, 1, 2, 3])), n: 4 },
);
define(
  186,
  "Two horizontal edges. A marked match and an unmarked non-match with the row header.",
  ([h, a, b, d]) => Math.abs(a - b) === h && Math.abs(b - d) !== h,
  combined(
    [0, 1, 2, 3],
    ...[1, 2].map((i) =>
      machine(
        [0, i, i + 1],
        `s==0 ? d : s<10 ? s*10+d : (s%10-d==s/10 || d-s%10==s/10)==${i === 1 ? 1 : 0}?100:-1`,
        "s==100",
      ),
    ),
  ),
);
