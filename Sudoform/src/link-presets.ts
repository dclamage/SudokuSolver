import { range, symbol, type ElementSpec, type Puzzle } from "./model.js";
import { arrowInk } from "./broken-inputs.js";
import { bindInputs, brokenRule, sameValueRule, valueCheck, type LinkInput } from "./linked.js";

export const linkNames = {
  match: "Matching sums",
  mystery: "Mystery cages",
  same: "Same values",
  broken: "Broken arrows",
  distinct: "Count different values",
  index: "Indexed value",
  candy: "Candy Dots",
  cages: "Hidden cage sums",
  trigger: "Rule activation",
  treasure: "Hidden treasure",
  ranks: "Ranked numbers",
  bounce: "Bounce line",
  chameleon: "Row, column or box values",
  sandwich: "Indexed sandwich",
  slider: "Sliding puzzle parity",
  shade: "Shared shade",
  occupied: "One occupied cell",
  layers: "Layout and digits",
  occupiedSet: "Every digit on occupied cells",
  visitSet: "Every digit on visited cells",
  nearRegion: "Same region count",
  changes: "Borders crossed",
  visits: "Visited digits",
  steps: "Steps and digits",
  custom: "Start blank",
};
export type LinkExample = keyof typeof linkNames;
export const tones = ["#a27cd9", "#d3697e", "#388cce", "#529876", "#d89147", "#8470ac"];
export function linkedClue(
  label: string,
  description: string,
  paths: number[][],
  checks: string,
  unknowns = "",
  shapes: LinkInput["shape"][] = [],
  colors: string[] = [],
  reads: LinkInput["read"][] = [],
): ElementSpec {
  const inputs = paths.map((_, i) => ({
    indices: [],
    read: reads[i] ?? "digit",
    shape: shapes[i] ?? "line",
    color: colors[i] ?? tones[i % tones.length],
  }));
  const e: ElementSpec = {
    kind: "linked",
    label,
    description,
    cells: [],
    linked: { checks, unknowns, inputs },
  };
  bindInputs(e, paths);
  return e;
}
export function linkExample(
  key: LinkExample,
  p: Puzzle,
  selected: number[] = [],
): { rule: ElementSpec; sample: string[] } {
  const n = p.n,
    name = linkNames[key];
  const row = (i: number, k = 3) => Array.from({ length: k }, (_, j) => n * i + j);
  const a = row(0),
    b = row(1),
    c = row(2);
  const example = (
    sample: string[],
    ...args: Parameters<typeof linkedClue> extends [string, ...infer T] ? T : never
  ) => ({ rule: linkedClue(name, ...args), sample });
  switch (key) {
    case "mystery":
      return example(
        ["12"],
        "The rose cages all have the same sum. Digits cannot repeat within a cage.",
        [selected.length ? selected.slice() : row(0, 2)],
        "unique(A)\nsum(A) == rose",
        `shared rose = 1..${(n * (n + 1)) / 2}`,
        ["cage"],
        ["#c3476c"],
      );
    case "distinct": {
      // Span a box boundary so the two 1s can coexist.
      const start = Math.max(0, (p.regions.indexOf(1) % n) - 2);
      return example(
        ["1231", "3"],
        "The circled digit counts the different digits in the marked area. Repeats count once.",
        [[start, start + 1, start + 2, n + start + 2], [2 * n]],
        "countDistinct(A) == B",
        "",
        ["cage", "ring"],
      );
    }
    case "index":
      return example(
        ["3142", "2", "1"],
        "Use the first circled digit as a position on the line. The digit at that position equals the second circled digit. Count from the marked start as position 1.",
        [row(0, 4), [n * (n - 1)], [n * n - 1]],
        "at(A,B) == C",
        "",
        ["start", "ring", "ring"],
      );
    case "broken":
      return example(
        ["43", "12", "13"],
        brokenRule,
        [[2 * n + 2, n], [0, 1], [n + 2, 2 * n + 3]],
        valueCheck(3, "matchSums"),
        "",
        ["ring", "arrow", "arrow"],
        [arrowInk, arrowInk, arrowInk],
      );
    case "same":
      return example(
        ["123", "312"],
        sameValueRule,
        [a, n === 4 ? b.map((i) => i + 1) : b],
        valueCheck(2),
        "",
        ["cage", "cage"],
      );
    case "match":
      return example(
        ["123", "321"],
        "Both groups have the same total.",
        [a, n === 4 ? b.map((i) => i + 1) : b],
        "sum(A) == sum(B)",
      );
    case "candy":
      return example(
        ["12", "23", "24", "14", "37"],
        "Each color always means the same thing. Use each meaning once across the four colors. The possible meanings are consecutive, a 1 to 2 ratio, sum 5 and sum 10.",
        [row(0, 2), [2, 3], row(1, 2), row(2, 2), row(3, 2)],
        "different(red, green, blue, gold)\npair(A, red)\npair(B, red)\npair(C, green)\npair(D, blue)\npair(E, gold)",
        "red = 1..4\ngreen = 1..4\nblue = 1..4\ngold = 1..4",
        ["dot", "dot", "dot", "dot", "dot"],
        ["#d65264", "#d65264", "#5ca261", "#588bd9", "#e5b042"],
      );
    case "cages":
      return example(
        ["75", "23", "34"],
        "The circles give the totals of the two outlined cages in either order.",
        [row(0, 2), row(1, 2), row(2, 2)],
        "(A1 == sum(B) && A2 == sum(C)) || (A2 == sum(B) && A1 == sum(C))",
        "",
        ["ring", "cage", "cage"],
      );
    case "trigger":
      return example(
        ["12", "134"],
        "If either circle contains 2, the line increases from its first cell.",
        [row(0, 2), b],
        "!any(A, d == 2) || all(B, i == 1 || d > at(B, i-1))",
        "",
        ["ring", "line"],
      );
    case "treasure":
      return example(
        ["111", "133"],
        "Each line gives a row, a column and the taxicab distance from that cell to the same hidden treasure.",
        [a, b],
        "abs(A1-y) + abs(A2-x) == A3\nabs(B1-y) + abs(B2-x) == B3",
        `x = 1..${n}\ny = 1..${n}`,
      );
    case "ranks":
      return example(
        ["321", "123", "456"],
        "The first number ranks second by increasing value.",
        [a, b, c],
        "hits(number(B) < number(A), number(C) < number(A)) == 1",
      );
    case "bounce":
      return example(
        ["1221"],
        "Every digit d has a consecutive partner exactly d places ahead or behind.",
        [row(0, 4)],
        "all(A, (i > d && abs(at(A, i-d)-d) == 1) || (i+d <= len(A) && abs(at(A, i+d)-d) == 1))",
      );
    case "chameleon":
      return example(
        ["567"],
        "The marked cells total 12 after replacing 7 with its row, 8 with its column and 9 with its box.",
        [[0, 1, 3]],
        "sum(A, d == 7 ? row : d == 8 ? col : d == 9 ? box : d) == 12",
        "",
        ["cage"],
      );
    case "sandwich":
      return example(
        ["14235"],
        "The first two digits index the ends. Digits strictly between those positions sum to 6.",
        [row(0, Math.min(n, 5))],
        "sum(A, i > min(A1,A2) && i < max(A1,A2) ? d : 0) == 6",
      );
    case "slider":
      return example(
        ["123456798"],
        "Ignoring the blank (9), the number of inversions in reading order is even.",
        [[...a, ...b, ...c]],
        "inversions(A,9) % 2 == 0",
        "",
        ["cage"],
      );
    case "shade":
      return example(
        ["2456"],
        "All circles admit a common color. Digits 1–3 force dark, 7–9 force light.",
        [row(0, 4)],
        "all(A, shade == 1 ? d < 7 : d > 3)",
        "shade = 1..2",
        ["ring"],
      );
    case "occupied":
      return example(
        ["212"],
        "Exactly one circled cell is occupied.",
        [a],
        "count(A, d == 1) == 1",
        "",
        ["ring"],
        [],
        [p.field ? "field" : "visit"],
      );
    case "occupiedSet":
    case "visitSet": {
      const route = key === "visitSet";
      const layer = route
        ? "visited"
        : p.field?.kind === "stars"
          ? "star"
          : p.field?.kind === "snake"
            ? "snake"
            : "shaded";
      // A covering route visits every cell. An orthogonal loop also
      // visits an even number of cells on an otherwise open square.
      const area = selected.length
        ? selected
        : route && p.route?.cover === "all"
          ? range(n).map((i) => i * (n + 1))
          : route && p.route?.kind === "loop" && n % 2
            ? range(2 * n)
            : range(n * n);
      const local = area.length < n * n;
      const copies = local || route || p.field?.kind !== "stars" ? 1 : p.field.count;
      const amount = copies === 1 ? "once" : copies === 2 ? "twice" : copies + " times";
      return example(
        [
          "1".repeat(Math.min(n * copies, area.length)) + "2".repeat(Math.max(0, area.length - n * copies)),
          area.map((_, i) => symbol((i % n) + 1)).join(""),
        ],
        `The ${layer} cells${local ? " in the outlined area" : ""} contain every digit from 1 to ${symbol(n)} exactly ${amount}.`,
        [area, area],
        "everyDigit(B,A,1)" + (copies > 1 ? " == " + copies : ""),
        "",
        ["none", local ? "cage" : "none"],
        [],
        [route ? "visit" : "field", "digit"],
      );
    }
    case "layers":
      return example(
        ["121", "132"],
        "Digits in occupied cells on the line sum to three.",
        [a, a],
        "sum(B, at(A,i)==1 ? d : 0) == 3",
        "",
        ["none", "line"],
        [],
        ["field", "digit"],
      );
    case "nearRegion":
    case "changes": {
      const change = key === "changes";
      const path = selected.length > 1 ? selected.slice() : row(0, 4);
      const sample =
        path.length === 4
          ? change
            ? ["212", "1234"]
            : ["1122", "2134"]
          : [
              change ? "1" + "2".repeat(path.length - 2) : "11" + "2".repeat(path.length - 2),
              (change ? "1" : "2") + ".".repeat(path.length - 1),
            ];
      return example(
        sample,
        change
          ? "The circled digit counts how many times this line changes region. A return to an earlier region counts again."
          : "The circled digit counts all cells on this line in its own region, including itself and any returns.",
        [path, path],
        "count(A, d == 1) == at(B,1)",
        "",
        ["start", "none"],
        [],
        [change ? "border" : "region", "digit"],
      );
    }
    case "visits":
      return example(
        ["112", "123"],
        "Exactly two cells on the line are visited. Each visited digit is at most four.",
        [a, a],
        "count(A, d == 1) == 2\nall(B, at(A,i) == 2 || d <= 4)",
        "",
        ["none", "line"],
        [],
        ["visit", "digit"],
      );
    case "steps":
      return example(
        ["12", "124"],
        "A step joins two neighboring cells along the line exactly when their digits are consecutive.",
        [a, a],
        "all(A, (d == 1) == (abs(at(B,i) - at(B,i+1)) == 1))",
        "",
        ["none", "line"],
        [],
        ["step", "digit"],
      );
    case "custom":
      return example([], "", [[]], "");
  }
}
