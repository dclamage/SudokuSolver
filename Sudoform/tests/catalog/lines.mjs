import { define, seq, path, el, machine, table, graph, custom, built, sum, pairs } from "./fixtures.mjs";

const pair = (id, scope, rule, formula) =>
  define(
    id,
    scope,
    ([a, b]) => rule(a, b),
    custom([0, 1], graph(formula, "edge", [], {}, { marks: [[0, 1]] })),
  );
const chain = (id, scope, rule, formula) =>
  define(id, scope, (a) => pairs(a, rule), custom(path(3), graph(formula, "line", path(3))));
const kropki = (a, b) => Math.abs(a - b) === 1 || a === b * 2 || b === a * 2;
const omni = (a, b) => kropki(a, b) || [5, 10].includes(a + b);
const prime = (x) => x >= 2 && !seq(x - 2).some((i) => x % (i + 2) === 0);
pair(2, "Consecutive or double, including 1 and 2.", kropki, "b-a==1 || b==2*a");
pair(3, "Sum of 5 or 10.", (a, b) => [5, 10].includes(a + b), "a+b==5 || a+b==10");
pair(13, "Gray crossed mark excludes both Kropki relations.", (a, b) => !kropki(a, b), "b-a!=1 && b!=2*a");
pair(106, "Ratio 3 to 2, in either order.", (a, b) => a * 3 === b * 2 || b * 3 === a * 2, "a*3==b*2");
pair(147, "Neither Kropki nor XV.", (a, b) => !omni(a, b), "b-a!=1 && b!=2*a && a+b!=5 && a+b!=10");
pair(
  173,
  "Positive digits with a product of 15, 30 or 40.",
  (a, b) => [15, 30, 40].includes(a * b),
  "a*b==15 || a*b==30 || a*b==40",
);
chain(
  32,
  "Knight moves on a 3×3 keypad.",
  (a, b) => Math.abs(((a - 1) % 3) - ((b - 1) % 3)) * Math.abs(Math.ceil(a / 3) - Math.ceil(b / 3)) === 2,
  "((b-1)/3-(a-1)/3)*((b-1)%3-(a-1)%3)==2 || ((b-1)/3-(a-1)/3)*((a-1)%3-(b-1)%3)==2",
);
chain([33, 34], "Each gap is at most 2.", (a, b) => Math.abs(a - b) <= 2, "b-a<=2");
chain(51, "Either digit divides the other.", (a, b) => !(a % b && b % a), "b%a==0");
chain(82, "Kropki on adjacent pairs. Distant repeats allowed.", kropki, "b-a==1 || b==2*a");
chain(114, "Each adjacent pair satisfies XV or Kropki.", omni, "b-a==1 || b==2*a || a+b==5 || a+b==10");
chain(
  123,
  "Each adjacent difference is prime.",
  (a, b) => prime(Math.abs(a - b)),
  "b-a==2 || b-a==3 || b-a==5 || b-a==7",
);
chain(
  124,
  "Each adjacent sum is prime.",
  (a, b) => prime(a + b),
  [2, 3, 5, 7, 11, 13, 17].map((p) => "a+b==" + p).join("||"),
);
chain(144, "All digits have one parity.", (a, b) => a % 2 === b % 2, "(a+b)%2==0");
for (const [id, kind, rule] of [
  [43, "difference", (a, b) => Math.abs(a - b) === 3],
  [130, "ratio", (a, b) => Math.max(a, b) / Math.min(a, b) === 3],
])
  define(id, kind + " with clue 3.", ([a, b]) => rule(a, b), built([0, 1], el(kind, [0, 1], 3)));

const line = (id, scope, oracle, next, accept, start = "0", k = 4, witnesses = []) =>
  define(id, scope, oracle, custom(path(k), machine(path(k), next, accept, start)), witnesses);
const gaps = (a) => a.slice(1).map((x, i) => Math.abs(x - a[i]));
const zip = (id, scope, oracle, start, step, finish = () => true) =>
  define(id, scope, oracle, custom(path(4), table(path(4), start, step, finish)));
const rises = (a) => pairs(a, (x, y) => x < y);
// Both directions share their start, first digit and terminal states.
// A gap of zero cannot shrink. A maximum gap cannot grow.
function increasingGaps() {
  const states = [],
    transitions = [],
    ids = new Map();
  function state(name) {
    if (!ids.has(name)) {
      ids.set(name, states.length);
      states.push({ name, start: name === "start", accept: name !== "start" && !name.startsWith("first") });
    }
    return ids.get(name);
  }
  for (const d of seq(9).map((i) => i + 1)) {
    const first = state("first " + d);
    transitions.push({ from: state("start"), to: first, on: String(d) });
    for (const sign of [1, -1]) {
      const limit = Math.max(9 - d, d - 1);
      function at(last, gap) {
        const terminal = sign === 1 ? gap >= Math.max(9 - last, last - 1) : gap === 0;
        return state(terminal ? "end" : [sign, last, gap].join("/"));
      }
      for (let x = 1; x <= 9; x++) {
        const gap = Math.abs(x - d),
          to = at(x, gap);
        transitions.push({ from: first, to, on: String(x) });
        for (let g = 0; g <= limit; g++)
          if ((gap - g) * sign > 0) transitions.push({ from: at(d, g), to, on: String(x) });
      }
    }
  }
  return { states, transitions, examples: [] };
}
define(
  5,
  "Three absolute gaps strictly increase in one direction.",
  (a) => rises(gaps(a)) || rises(gaps(a).reverse()),
  custom(path(4), el("machine", path(4), undefined, { machine: increasingGaps() })),
);
line(
  8,
  "Length 4. Exclude 2, 4 and 8, then require a multiple of 4.",
  (a) => a.every((d) => d === 1 || !!(4 % d && d % 4)) && sum(a) % 4 === 0,
  "d==2 || d%4==0 ? -1 : (s+d)%4",
  "s==0",
);
line(
  22,
  "Three shaft digits average to the first digit.",
  ([x, ...a]) => sum(a) === 3 * x,
  "s==30 ? d*3 : d>s ? -1 : s-d",
  "s==0",
  "30",
);
line(
  24,
  "Digits 2 and 7 touch in either order.",
  (a) => /27|72/.test(a.join("")),
  "s==3 || s==1 && d==7 || s==2 && d==2 ? 3 : d==2 ? 1 : d==7 ? 2 : 0",
  "s==3",
);
line(45, "Four-digit number divisible by 11.", (a) => Number(a.join("")) % 11 === 0, "(10*s+d)%11", "s==0");
zip(
  47,
  "Gap at least 3 at distances 1 and 2.",
  (a) => a.every((d, i) => a.slice(i + 1, i + 3).every((x) => Math.abs(d - x) >= 3)),
  [],
  (last, d) => (last.some((x) => Math.abs(d - x) < 3) ? null : [...last.slice(-1), d]),
);
line(
  54,
  "First hidden digit is 3. Equal-height cases are excluded by the house in a puzzle.",
  (a) => a.find((x, i) => x <= Math.max(...a.slice(0, i))) === 3,
  "s==10 ? 10 : d>s ? d : d==3 ? 10 : -1",
  "s==10",
);
line(
  55,
  "First odd digit is 5.",
  (a) => a.find((x) => x % 2) === 5,
  "s==1 || d==5 ? 1 : d%2 ? -1 : 0",
  "s==1",
);
line(
  69,
  "First digit counts larger digits in the remaining cells.",
  ([d, ...a]) => a.filter((x) => x > d).length === d,
  "s==0 ? d*11 : d<=s/10 ? s : s%10 ? s-1 : -1",
  "s%10==0",
);
line(
  73,
  "Hot arrow. From the first digit d step d cells forward to a larger digit.",
  (a) => a[a[0]] > a[0],
  "s==0 ? 11*d : s==1 ? 1 : s%10>1 ? s-1 : d>s/10 ? 1 : -1",
  "s==1",
);
line(
  83,
  "White circle on one axis. Endpoints are consecutive.",
  (a) => Math.abs(a[0] - a[2]) === 1,
  "s==0 ? d : s<10 ? s+10 : d+9==s || d+11==s ? 20 : -1",
  "s==20",
  "0",
  3,
);
line(
  84,
  "Center gives the gap of the outer digits on one axis.",
  ([a, b, c]) => Math.abs(a - c) === b,
  "s==0 ? d : s<10 ? s*10+d : s/10-d==s%10 || d-s/10==s%10 ? 100 : -1",
  "s==100",
  "0",
  3,
);
line(
  95,
  "First digit counts its own residue class mod 3, including itself.",
  (a) => a.filter((x) => (x - a[0]) % 3 === 0).length === a[0],
  "s==0 ? 10*(d%3+1)+d-1 : d%3!=s/10-1 ? s : s%10 ? s-1 : -1",
  "s%10==0",
);
line(
  97,
  "Each spoke has a Kropki relationship with the hub.",
  ([h, ...a]) => a.every((d) => kropki(h, d)),
  "s==0 ? d : s==2*d || d==2*s || d-s==1 || s-d==1 ? s : -1",
  "s>0",
);
line(
  112,
  "Odd count includes the first digit.",
  (a) => a.filter((d) => d % 2).length === a[0],
  "s==10 ? d-d%2 : s-d%2",
  "s==0",
  "10",
);
line(
  116,
  "Count the shaft digits matching the bulb parity.",
  ([d, ...a]) => a.filter((x) => x % 2 === d % 2).length === d,
  "s==0 ? (1+d%2)*10+d : d%2!=s/10-1 ? s : s%10 ? s-1 : -1",
  "s%10==0",
);
line(
  118,
  "Sum through the first odd or the first even equals 7.",
  (a) =>
    [0, 1].some((p) => {
      const i = a.findIndex((x) => x % 2 === p);
      return i >= 0 && sum(a.slice(0, i + 1)) === 7;
    }),
  "s==0 ? d==7 ? 30 : d>7 ? -1 : 10*(1+d%2)+d : s==30 ? 30 : d%2!=s/10-1 ? s%10+d==7 ? 30 : -1 : s%10+d>=7 ? -1 : s+d",
  "s==30",
);
line(121, "Four cells total at least 20.", (a) => sum(a) >= 20, "s+d>=20 ? 20 : s+d", "s==20");
line(
  122,
  "Four cells total a power of 2.",
  (a) => Number.isInteger(Math.log2(sum(a))),
  "s+d>32 ? -1 : s+d",
  "s==4 || s==8 || s==16 || s==32",
);
const records = (a) => a.filter((x, i) => x > Math.max(...a.slice(0, i))).length;
line(
  152,
  "Exactly three record highs seen from the first cell.",
  (a) => records(a) === 3,
  "d>s%10 ? s/10*10+10+d : s",
  "s/10==3",
);
line(
  153,
  "First digit counts record highs on the suffix.",
  ([d, ...a]) => records(a) === d,
  "s==0 ? d*10 : d<=s%10 ? s : s<10 ? -1 : (s/10-1)*10+d",
  "s<10",
);
zip(
  170,
  "All absolute differences agree.",
  (a) => new Set(gaps(a)).size === 1,
  [0, -1],
  ([last, g], d) => (!last ? [d, -1] : g < 0 || Math.abs(last - d) === g ? [d, Math.abs(last - d)] : null),
);
line(
  171,
  "Skip d−1 cells after d, then reach 10 including d. Extra suffix digits allowed.",
  (a) => a.slice(a[0]).some((_, i) => a[0] + sum(a.slice(a[0], a[0] + i + 1)) === 10),
  "s==0 ? 10*d+d : s==100 ? 100 : s>=20 ? s-10 : s%10+d>10 ? -1 : s%10+d==10 ? 100 : 10+s%10+d",
  "s==100",
);
line(
  179,
  "Total 7 before the first 3. Require a stop.",
  (a) => a.includes(3) && sum(a.slice(0, a.indexOf(3))) === 7,
  "s==8 ? 8 : d==3 ? s==7 ? 8 : -1 : d+s>7 ? -1 : d+s",
  "s==8",
);
line(
  183,
  "X-Product 12. Multiply the first X digits including X.",
  (a) => a[0] <= a.length && a.slice(0, a[0]).reduce((a, b) => a * b, 1) === 12,
  "s==0 ? 12%d ? -1 : d*20+12/d : s<40 ? s : s%20%d ? -1 : (s/20-1)*20+s%20/d",
  "s==21",
);
line(
  184,
  "Single-cell target. Sum the first X shaft digits including X.",
  ([d, ...a]) => a[0] <= a.length && sum(a.slice(0, a[0])) === d,
  "s==0 ? d : s<10 ? d>s ? -1 : d*10+s-d : s<20 ? s : d>s%10 ? -1 : s-10-d",
  "s==10",
);
define(
  185,
  "Horizontal gap equals the first digit of that row.",
  ([h, a, b]) => Math.abs(a - b) === h,
  custom(
    [0, 2, 3],
    machine([0, 2, 3], "s==0 ? d : s<10 ? s*10+d : s%10-d==s/10 || d-s%10==s/10 ? 100 : -1", "s==100"),
  ),
);
line(
  190,
  "Odd path of three cells. Endpoint gap is the center.",
  ([a, b, c]) => Math.abs(a - c) === b,
  "s==0 ? d : s<10 ? s*10+d : s/10-d==s%10 || d-s/10==s%10 ? 100 : -1",
  "s==100",
  "0",
  3,
);
