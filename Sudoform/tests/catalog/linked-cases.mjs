import { linkExample, linkedClue } from "../../dist/link-presets.js";
import { blank, range } from "../../dist/model.js";
import { newField } from "../../dist/fields.js";
const fromExample = {
  29: "bounce",
  30: "candy",
  31: "chameleon",
  131: "chameleon",
  52: "slider",
  62: "ranks",
  70: "cages",
  141: "trigger",
  159: "shade",
  175: "treasure",
  187: "sandwich",
};
export function linkedCase(id) {
  const row = Array.isArray(id) ? id[0] : id;
  const n = [175, 164, 157].includes(row) ? 4 : 9;
  let e;
  if (fromExample[row]) e = linkExample(fromExample[row], blank(n)).rule;
  const box = [0, 1, 2, 9, 10, 11, 18, 19, 20];
  if (row === 75)
    e = linkedClue(
      "Indexed domino",
      "The two circles index the start of a matching domino in the 3×3.",
      [[27, 28], box],
      "A1<=3 && A2<3\nB1==at(B,3*A1+A2-3) && B2==at(B,3*A1+A2-2)",
      "",
      ["ring", "cage"],
    );
  if (row === 178)
    e = linkedClue(
      "Different targets",
      "Two coordinates point at a sum and a difference on the same 3×3.",
      [[27, 28], [36, 37], box],
      "A1!=B1 || A2!=B2\n3*A1+A2-3<=9 && at(C,3*A1+A2-3)==A1+A2\n3*B1+B2-3<=9 && at(C,3*B1+B2-3)==abs(B1-B2)",
      "",
      ["line", "line", "cage"],
    );
  if (row === 157)
    e = linkedClue(
      "Sliding squares",
      "Positions 1–4. The two inclusive intervals cover the whole strip once.",
      [range(4)],
      "all(A, hits(i>=min(A1,A2) && i<=max(A1,A2), i>=min(A3,A4) && i<=max(A3,A4)) == 1)",
    );
  if (row === 164) {
    const layout = blank(4);
    layout.houses = { rows: false, columns: false, regions: false };
    layout.regions.fill(0);
    layout.field = { ...newField(4, "yin"), connected: 0, noSquare: 0 };
    const letters = ["A", "B", "C", "D"];
    const checks = letters
      .map((a) => `count(${a}, d==1 && (i==1 || at(${a},i-1)==2)) == 1`)
      .concat(range(4).map((i) => `hits(${letters.map((a) => a + (i + 1) + "==1").join(",")}) == 2`));
    e = linkedClue(
      "Settled stones",
      "One contiguous dark run per row. After falling each column is exactly two cells tall.",
      range(4).map((r) => range(4).map((c) => r * 4 + c)),
      checks.join("\n"),
      "",
      letters.map(() => "none"),
      [],
      letters.map(() => "field"),
    );
    layout.elements = [e];
    return { layout, cells: e.cells, mode: "custom" };
  }
  if (e) return { n, mode: "custom", cells: e.cells, elements: [e] };
}
