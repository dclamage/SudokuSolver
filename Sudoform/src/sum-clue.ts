import { states } from "./connection-clue.js";
import { letter, resolveInputs, type LinkInput } from "./linked.js";
import { linkedClue } from "./link-presets.js";
import { type ElementSpec, type Puzzle } from "./model.js";
import { hasDigits, routeOffset, stepVariables } from "./route.js";
import type { Comparison } from "./signed-sum.js";

export const inks = [
  ["Purple", "#7042ce"],
  ["Teal", "#087d75"],
  ["Orange", "#c15f09"],
  ["Blue", "#2064b5"],
  ["Rose", "#c13265"],
  ["Olive", "#6d781b"],
];
export const signs: Record<Comparison, string> = {
  "==": "=",
  "!=": "≠",
  ">": ">",
  ">=": "≥",
  "<": "<",
  "<=": "≤",
};
export interface Term {
  cells: number[];
  weight: number;
  read: LinkInput["read"];
  mode: "sum" | "number" | "first" | "second";
}
export interface SumDraft {
  terms: Term[];
  op: Comparison;
  target: number;
}

export function readingsFor(p: Puzzle) {
  const options: Array<{ read: Term["read"]; mode: Term["mode"]; label: string }> = [];
  if (hasDigits(p)) {
    options.push({ read: "digit", mode: "sum", label: "Digit sum" });
    if (p.n <= 9) options.push({ read: "digit", mode: "number", label: "Number" });
  }
  function binary(read: Term["read"], labels: string[]) {
    options.push({ read, mode: "first", label: labels[0] }, { read, mode: "second", label: labels[1] });
  }
  if (p.field)
    binary(
      "field",
      states(p, "field").map((s) => s + (s === "Star" ? "s" : " cells")),
    );
  if (p.route) {
    binary("visit", ["Visited cells", "Unvisited cells"]);
    binary("step", ["Used edges", "Unused edges"]);
  }
  return options;
}

export function expression(draft: SumDraft, values?: number[]) {
  const terms = draft.terms.map(({ weight }, i) => {
    const w = Math.abs(weight);
    return (
      (weight < 0 ? (i ? " − " : "−") : i ? " + " : "") +
      (w === 1 ? "" : w + " × ") +
      (values ? values[i] : letter(i))
    );
  });
  return terms.join("");
}
export function formula(draft: SumDraft, values?: number[]) {
  return expression(draft, values) + " " + signs[draft.op] + " " + draft.target;
}

export function sumClue(p: Puzzle, draft: SumDraft): ElementSpec {
  const { terms, target, op } = draft;
  if (!Number.isSafeInteger(target) || Math.abs(target) > 2 ** 48)
    throw Error("Choose a whole-number total within the supported range.");
  const options = readingsFor(p);
  const labels: string[] = [];
  const checks =
    terms
      .map(({ cells, weight, mode, read }, i) => {
        const id = letter(i);
        if (!cells.length) throw Error("Draw group " + id + " on the grid.");
        if (!Number.isSafeInteger(weight) || !weight || Math.abs(weight) > 9999)
          throw Error("Use a nonzero whole-number weight up to 9,999 for " + id + ".");
        if (mode === "number" && cells.length > 9) throw Error("Choose up to nine digits for a number.");
        if (read === "step" && cells.length < 2) throw Error("Choose adjacent cells to draw an edge.");
        const key = options.find((t) => t.read === read && t.mode === mode);
        if (!key) throw Error("Choose a layer for " + id + ".");
        const value =
          mode === "sum"
            ? "the sum of the digits"
            : mode === "number"
              ? "the number read in order"
              : "the count of " + key.label.toLowerCase();
        const where =
          mode === "number"
            ? " along the " + inks[i][0].toLowerCase() + " line from the circled end"
            : read !== "step" && cells.length === p.n * p.n
              ? " on the whole grid"
              : " in " + inks[i][0].toLowerCase();
        labels.push(id + " is " + value + where + ".");
        const expr =
          mode === "sum" || mode === "number"
            ? mode + "(" + id + ")"
            : "count(" + id + ",d==" + (mode === "first" ? 1 : 2) + ")";
        return (
          (weight < 0 ? (i ? " - " : "-") : i ? " + " : "") +
          (Math.abs(weight) === 1 ? "" : Math.abs(weight) + " * ") +
          expr
        );
      })
      .join("") +
    " " +
    op +
    " " +
    target;
  return linkedClue(
    "Signed sum",
    formula(draft) + ". " + labels.join(" "),
    terms.map((t) => t.cells),
    checks,
    "",
    terms.map((t) =>
      t.mode === "number"
        ? "start"
        : t.read === "step"
          ? "line"
          : t.cells.length === p.n * p.n
            ? "none"
            : "cage",
    ),
    terms.map((_, i) => inks[i][1]),
    terms.map((t) => t.read),
  );
}

// Only reopen unchanged quick-editor rules. Preserve custom prose, colors,
// additional checks, library links and repeated paths in the full editor.
export function plainSum(p: Puzzle, e: ElementSpec): SumDraft | undefined {
  const l = e.linked;
  if (!l || e.library || l.unknowns || e.label !== "Signed sum" || l.inputs.length > inks.length) return;
  const match = /^(.+) (==|!=|<=|>=|<|>) (-?\d+)$/.exec(l.checks);
  if (!match) return;
  const expressions = match[1].replaceAll(" - ", " + -").split(" + ");
  if (expressions.length !== l.inputs.length) return;
  const paths = resolveInputs(e);
  const terms: Term[] = [];
  for (const [i, { read }] of l.inputs.entries()) {
    const expr = expressions[i],
      cells = paths[i];
    const weight = (expr.startsWith("-") ? -1 : 1) * Number(/^-?(\d+) \* /.exec(expr)?.[1] ?? 1);
    if (new Set(cells).size !== cells.length) return;
    const mode =
      read === "digit"
        ? expr.includes("number(")
          ? "number"
          : "sum"
        : expr.includes("d==1")
          ? "first"
          : "second";
    terms.push({ cells, read, weight, mode });
  }
  const draft = { terms, op: match[2] as Comparison, target: Number(match[3]) };
  try {
    const copy = sumClue(p, draft);
    const spec = copy.linked!;
    if (
      e.description === copy.description &&
      l.checks === spec.checks &&
      l.inputs.every(
        ({ shape, color }, i) => shape === spec.inputs[i].shape && color === spec.inputs[i].color,
      ) &&
      e.width === undefined
    )
      return draft;
  } catch {
    /* The general editor accepts a wider range. */
  }
}

export function sumSlots(p: Puzzle, terms: Term[]) {
  return terms.map((t) => {
    if (t.read === "step") return stepVariables(p, t.cells);
    const offset =
      t.read === "digit" ? 0 : t.read === "visit" ? routeOffset(p) : hasDigits(p) ? p.n * p.n : 0;
    return t.cells.map((i) => offset + i);
  });
}
export function subtotals(terms: Term[], slots: number[][], answer: number[]) {
  return terms.map(({ mode }, k) => {
    let value = 0;
    for (const i of slots[k]) {
      const x = answer[i];
      if (mode === "number") value = value * 10 + x;
      else if (mode === "sum") value += x;
      else value += +(x === (mode === "first" ? 1 : 2));
    }
    return value;
  });
}
