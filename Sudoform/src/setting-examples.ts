import { sumClue } from "./sum-clue.js";
import { connectionClue } from "./connection-clue.js";
import { emptyRoute } from "./route.js";
import { newField } from "./fields.js";
import { standalone } from "./field-editor.js";
import { newLoop } from "./loop-analysis.js";
import { blank, type Puzzle, range } from "./model.js";
import { newOneUp } from "./one-up.js";
import { sample } from "./sample.js";
import { tapaBase } from "./tapa.js";

interface SettingExample {
  name: string;
  prompt: string;
  tool?:
    | "compare-markers"
    | "one-up"
    | "simple-loop"
    | "tapa"
    | "star-regions"
    | "answers"
    | "connected"
    | "balance";
  make: () => Puzzle;
}

// Each draft starts before the edit. The ordinary editor computes the
// comparison from its clues, including any change to the unique solution.
export const settingExamples: SettingExample[] = [
  {
    name: "Negative Kropki",
    prompt: "Try a black dot on the selected edge. Does the unique answer change?",
    tool: "compare-markers",
    make() {
      const p = blank(4);
      p.title = "One more black dot";
      p.elements.push({ kind: "negativeRatio", cells: [] });
      for (const cells of [
        [0, 4],
        [3, 7],
        [8, 9],
        [9, 10],
        [9, 13],
        [10, 14],
        [13, 14],
        [14, 15],
      ])
        p.elements.push({ kind: "dot", cells, value: 2 });
      for (const cells of [
        [5, 9],
        [6, 7],
      ])
        p.elements.push({ kind: "dot", cells, value: 1 });
      return p;
    },
  },
  {
    name: "One Up",
    prompt: "Repair the draft, then try keeping all three walls.",
    tool: "one-up",
    make() {
      const p = newOneUp(4);
      p.title = "Keep the left walls";
      p.oneUp!.walls = [
        [0, 1],
        [4, 5],
        [8, 9],
      ];
      return p;
    },
  },
  {
    name: "Simple Loop",
    prompt: "Block the top left corner. Find a second block that forces one loop.",
    tool: "simple-loop",
    make: () => newLoop(4),
  },
  {
    name: "Tapa",
    prompt: "Replace 1·5 with 5. Which shaded cells move?",
    tool: "tapa",
    make() {
      const p = standalone("tapa", 4);
      p.title = "Two ways to shade";
      p.field!.clues[0] = tapaBase + 11;
      p.field!.clues[6] = tapaBase + 15;
      return p;
    },
  },
  {
    name: "Star Battle",
    prompt: "Grow the top left region into r2c2. Which stars move?",
    tool: "star-regions",
    make() {
      const p = standalone("stars", 5);
      p.title = "Move a border";
      p.regions = [..."0000101111033332223322433"].map(Number);
      return p;
    },
  },
  {
    name: "One grid, two star patterns",
    prompt: "Stars must be on odd digits. In Count, switch between Digits and Stars. Which part is unique?",
    tool: "answers",
    make() {
      const p = blank(4);
      p.title = "Stars on odd digits";
      p.field = newField(4, "stars", true);
      if (p.field.kind === "stars") p.field.allowed = [1, 3];
      p.givens = Array.from("0000300102400000", Number);
      return p;
    },
  },
  {
    name: "One shading, two loops",
    prompt:
      "The loop visits every dark cell and no light cells. Keep four light cells connected. Compare Shading and Route, then try six light cells.",
    tool: "connected",
    make() {
      const p = standalone("yin", 4);
      p.title = "One shading, two loops";
      const f = p.field!;
      if (f.kind === "yin") f.connected = f.noSquare = 0;
      f.clues[0] = f.clues[3] = 2;
      p.route = emptyRoute(4);
      p.route.cover = "dark";
      p.elements.push(connectionClue(p, "field", [2], range(p.n * p.n), 4));
      return p;
    },
  },
  {
    name: "Overlapping sums",
    prompt:
      "Subtract the teal sum from the purple sum. The shared cell cancels out. Try Find totals, then choose a total with just one solution.",
    tool: "balance",
    make() {
      const p = blank(4);
      p.title = "Overlapping sums";
      p.givens[0] = 1;
      p.givens[15] = 2;
      p.elements.push(
        sumClue(p, {
          op: "==",
          target: 0,
          terms: [
            { cells: [4, 5, 9], read: "digit", mode: "sum", weight: 1 },
            { cells: [5, 6, 10], read: "digit", mode: "sum", weight: -1 },
          ],
        }),
      );
      return p;
    },
  },
  {
    name: "Ripple Effect",
    prompt: "Try True Candidates on the original Sudoku.",
    make: sample,
  },
];
