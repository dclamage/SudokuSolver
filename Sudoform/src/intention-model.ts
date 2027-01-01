import { markLimit, validLargeSizes } from "./values.js";
import { hasDigits, stepVariables } from "./route.js";
import type { Puzzle, ElementSpec } from "./model.js";
export interface Intention {
  cells: number[];
  layer: "digits" | "layout" | "region" | "route" | "steps" | "constraint";
  constraint?: ElementSpec;
  anchor?: number;
  mask: number;
  largeSizes?: number[];
  mode: "every" | "some" | "none" | "exactly" | "least" | "most";
  count: number;
}
export function clueGoal(constraint: ElementSpec, positive = true): Intention {
  return {
    layer: "constraint",
    cells: [...new Set(constraint.marks?.flat() ?? constraint.cells)],
    mask: positive ? 1 : 2,
    mode: "every",
    count: 0,
    constraint,
  };
}
export function validIntentions(p: Puzzle, list: Intention[]) {
  if (!Array.isArray(list) || list.length > 256) return false;
  return list.every(
    (t) =>
      t &&
      Array.isArray(t.cells) &&
      (t.cells.length > 0 || t.layer === "constraint") &&
      (t.layer === "constraint" || t.constraint === undefined) &&
      t.cells.length <= p.n * p.n + (p.exterior?.cells.length ?? 0) &&
      new Set(t.cells).size === t.cells.length &&
      t.cells.every(
        (i) =>
          Number.isInteger(i) &&
          i >= 0 &&
          (i < p.n * p.n || (t.layer === "digits" && p.exterior?.cells.some((c) => c.id === i))),
      ) &&
      Number.isInteger(t.mask) &&
      t.mask >= 0 &&
      (t.largeSizes === undefined || (t.layer === "digits" && validLargeSizes(t.largeSizes, p))) &&
      (t.mask > 0 || !!t.largeSizes?.length) &&
      (t.layer === "constraint"
        ? hasDigits(p) &&
          !p.fill &&
          t.mask <= 2 &&
          t.mode === "every" &&
          t.count === 0 &&
          !!t.constraint &&
          t.cells.join() === clueGoal(t.constraint).cells.join()
        : t.layer === "route"
          ? !!p.route && t.mask <= 2
          : t.layer === "steps"
            ? !!p.route &&
              t.mask <= 2 &&
              t.cells.length >= 2 &&
              t.count < t.cells.length &&
              stepVariables(p, t.cells).every((i) => i >= 0)
            : t.layer === "region"
              ? !!(p.chaos || p.fill) &&
                Number.isInteger(t.anchor) &&
                t.anchor! >= 0 &&
                t.anchor! < p.n * p.n &&
                t.mask <= 2
              : t.layer === "layout"
                ? !!p.field && t.mask <= 2
                : t.layer === "digits" && hasDigits(p) && t.mask <= markLimit(p)) &&
      ["every", "some", "none", "exactly", "least", "most"].includes(t.mode) &&
      Number.isInteger(t.count) &&
      t.count >= 0 &&
      t.count <= t.cells.length,
  );
}
