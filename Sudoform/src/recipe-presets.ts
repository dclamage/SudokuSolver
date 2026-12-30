import type { ElementSpec } from "./model.js";
import type { Recipe, PairRecipe, GroupRecipe } from "./recipe.js";

export const examples = {
  dots: "Ratio dots",
  ambiguous: "Ambiguous Kropki",
  forbidden: "Forbidden pairs",
  knight: "Knight Whispers",
  taxicab: "Anti-taxicab",
  touch: "Touchy Sudoku",
  flat: "Dutch Flatmates",
  ten: "Ten Lines",
  steps: "Consecutive segment sums",
  run: "Run-on Renban",
  product: "Product cage",
  little: "Little Killer",
  psycho: "Psycho Killer",
  index: "Index line",
};
export type Example = keyof typeof examples;

export function preset(key: Example, n: number): ElementSpec {
  const pairs: PairRecipe = {
    type: "pair",
    scope: "edge",
    formula: "b == 2*a",
    overrides: [],
    move: "orthogonal",
    x: 2,
    y: 1,
    mark: "solid",
    glyph: "?",
    negative: false,
    family: "",
    area: "all",
    trigger: 0,
    amount: "every",
    count: 1,
  };
  const group: GroupRecipe = {
    type: "groups",
    shape: "line",
    split: "infer",
    calc: "sum",
    span: Math.min(5, n),
    compare: "target",
    distinct: false,
  };
  const middle = Math.ceil(n / 2);
  const recipe = (): Recipe => {
    switch (key) {
      case "dots":
        return pairs;
      case "ambiguous":
        return { ...pairs, formula: "b-a == 1 || b == 2*a", mark: "text" };
      case "forbidden":
        return { ...pairs, scope: "global", formula: "a+b != 7" };
      case "knight":
        return { ...pairs, scope: "global", move: "knight", formula: "b-a >= " + middle };
      case "taxicab":
        return { ...pairs, scope: "global", move: "taxi", formula: "a != b" };
      case "touch":
        return { ...pairs, scope: "global", amount: "any", formula: "b-a == 1" };
      case "flat":
        return {
          type: "neighbors",
          trigger: middle,
          tests: [
            { x: 0, y: -1, digit: 1 },
            { x: 0, y: 1, digit: n },
          ],
          amount: "any",
          count: 1,
        };
      case "ten":
        return group;
      case "steps":
        return { ...group, compare: "gap", split: "dots" };
      case "run":
        return { ...group, split: "window", calc: "renban" };
      case "product":
        return { ...group, split: "whole", shape: "cage", calc: "product" };
      case "little":
        return { ...group, split: "whole", shape: "little" };
      case "psycho":
        return { type: "index", lookup: "psycho", test: "sum", sourceSum: true, distinct: true };
      case "index":
        return { type: "index", lookup: "path", test: "self", sourceSum: false, distinct: false };
    }
  };
  return {
    kind: "recipe",
    cells: [],
    label: examples[key],
    recipe: recipe(),
    color: key === "psycho" ? "#bb3151" : key === "dots" ? "#262330" : "#6546cd",
    value: key === "steps" ? 1 : key === "psycho" ? n : key === "product" ? 12 : 10,
  };
}
