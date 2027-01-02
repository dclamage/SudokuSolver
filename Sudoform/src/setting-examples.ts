import { colorMoves, parityMoves } from "./color-logic.js";
import { makeHint } from "./logical-hints.js";
import { startLogic, applyMove, movesFor, type Move } from "./logic.js";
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
import { linkExample } from "./link-presets.js";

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
    | "star-digits"
    | "connected"
    | "return-line"
    | "coloring"
    | "bands"
    | "intersections"
    | "hints"
    | "identity"
    | "deduction"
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
    name: "One of each digit on stars",
    prompt: "Twelve grids fit the givens. Count with the star rule, then load the solution to test its two inputs.",
    tool: "star-digits",
    make() {
      const p = blank(4);
      p.title = "Digits on stars";
      p.givens.splice(0, 3, 1, 2, 3);
      p.field = newField(4, "stars", true);
      p.field.clues[1] = 1;
      p.elements.push(linkExample("occupiedSet", p).rule);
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
    name: "Return to the bulb",
    prompt: "The bulb counts twice. Try 12342 on the loop, then choose Test freely. Which digit can never go in the bulb?",
    tool: "return-line",
    make() {
      const p = blank(4);
      p.title = "Return to the bulb";
      p.givens = Array.from("0030002003022000", Number);
      const visits = [0, 1, 2, 3, 0];
      p.elements.push({
        kind: "machine",
        cells: [0, 1, 5, 4, 0],
        label: "One visit to 1",
        description: "Go clockwise around the loop from the bulb and read the bulb again at the end. Read a 1 exactly once.",
        machine: {
          states: [
            { name: "Waiting", start: true, accept: false },
            { name: "Seen 1", start: false, accept: true },
          ],
          transitions: [
            { from: 0, to: 0, on: "!1" },
            { from: 0, to: 1, on: "1" },
            { from: 1, to: 1, on: "!1" },
          ],
          examples: [
            { input: "42134", visits, accept: true },
            { input: "12342", visits, accept: false },
            { input: "12342", accept: true },
          ],
        },
      });
      return p;
    },
  },
  {
    name: "Color before digits",
    prompt: "Matching letters share a digit. Which letters already have known parity? Try a Little Killer of 28 from R1C5 toward R5C1.",
    tool: "coloring",
    make: colorExample,
  },
  {
    name: "One digit, two labels",
    tool: "identity",
    prompt: "Can you prove two letters stand for the same digit before placing a single number? Try the bottom row.",
    make() {
      const p = blank(6);
      p.title = "One digit, two labels";
      p.elements = [[17, 31], [0, 9, 28], [12, 21, 29]].map((cells, i) => ({
        kind: "clone", cells, label: "ABC"[i],
      }));
      return p;
    },
  },
  {
    name: "Why is the bulb odd?",
    tool: "deduction",
    prompt: "The arrow alone allows an even bulb. Inspect the counterexample, then cite the white dot. Does the same argument work around a corner?",
    make() {
      const p = blank(9);
      p.title = "Why is the bulb odd?";
      p.elements = [
        { kind: "arrow", cells: [2, 1, 0] },
        { kind: "dot", cells: [1, 0], value: 1 },
        { kind: "arrow", cells: [48, 57, 58] },
        { kind: "dot", cells: [58, 57], value: 1 },
      ];
      return p;
    },
  },
  {
    name: "A guided solve",
    tool: "hints",
    prompt: "Try the setter’s four hints. Can you use the 28 before counting the odds? Switch to Logical steps to explore another route.",
    make: guidedExample,
  },
  {
    name: "Four cells, three bands",
    tool: "bands",
    prompt: "Both ends of the entropic line see the same middle pair. What does that tell you before you use the pencilmarks? Apply the first step and try the next.",
    make() {
      const p=blank(9);
      p.title="Four cells, three bands";
      p.elements=[{kind:"entropy",cells:[0,1,2,3]}];
      p.givenMarks={center:Array(81).fill(0),corner:Array(81).fill(0)};
      p.givenMarks.center[0]=0b000001111;
      p.givenMarks.center[3]=0b111111000;
      let s=startLogic(p);
      for(const [title,nudge,direction] of [
        ["Same group", "What stays the same when a group of three slides along the line?", "Compare the two triples. Which two cells do they share?"],
        ["Shared group", "Which band is possible at both ends?", "Compare the given candidates in R1C1 and R1C4 by band, ignoring individual digits for now."],
      ]) {
        const move=colorMoves(p,s).find(m=>m.title===title);
        if(!move) continue;
        (p.hints??=[]).push(makeHint(p.n,move,nudge,direction));
        s=applyMove(p,s,move);
      }
      return p;
    },
  },
  {
    name: "Two lines, one digit",
    tool: "intersections",
    prompt: "An entropic line and a modular line share both ends. Can you show the ends are equal while seven digits still fit? Try the four hints or apply the steps in either order.",
    make: intersectionExample,
  },
  {
    name: "Ripple Effect",
    prompt: "Try True Candidates on the original Sudoku.",
    make: sample,
  },
];

function colorExample() {
  const p = blank(9);
  p.title = "Color before digits";
  for (const i of range(9)) {
    const cells = range(81).filter((j) => {
      const row = Math.floor(j / 9);
      return (j % 9 + 3 * (row % 3) + Math.floor(row / 3)) % 9 === i;
    });
    p.elements.push({ kind: "clone", cells, label: "ABCDEFGHI"[i] });
  }
  for (const i of [0, 1, 2, 4, 5, 6, 7])
    p.elements.push({ kind: "dot", cells: [i, i + 1], value: 1 });
  return p;
}

function guidedExample() {
  const p = colorExample();
  p.title = "Two chains and a 28";
  p.elements.push({ kind: "little", cells: [4, 12, 20, 28, 36], value: 28 });
  let s = startLogic(p);
  // Use the same proof capture as Write hint. A player can follow the
  // other chain first, or use the diagonal before visiting the column.
  function offer(find: (m: Move) => boolean, nudge: string, direction: string) {
    const move = parityMoves(p, s).find(find);
    if (!move) return;
    (p.hints ??= []).push(makeHint(p.n, move, nudge, direction));
    s = applyMove(p, s, move);
  }
  offer(
    (m) => m.sides?.[0][0] === 4,
    "Can you split five letters into two groups before knowing any of their digits?",
    "Follow the white dots from E to I. Think about what changes with each step.",
  );
  offer(
    (m) => m.sides?.[0][0] === 0,
    "Can you use the same idea on the four remaining letters?",
    "Look at A through D. Keep the signs on this chain independent of the first.",
  );
  offer(
    (m) => m.house === "Column 2",
    "How many odds does the shorter chain contribute, whichever way it goes?",
    "Count in column 2. Compare what the longer chain can supply with what the column still needs.",
  );
  offer(
    (m) => m.title === "Little killer parity",
    "What can the total tell you without knowing the actual digits?",
    "Read the diagonal from E. Two copies of a letter contribute an even amount.",
  );
  return p;
}

function intersectionExample() {
  const p = blank(9);
  p.title = "Two lines, one digit";
  p.elements = [
    {kind:"entropy",cells:[0,1,2,12]},
    {kind:"modular",cells:[0,10,11,12]},
  ];
  p.givenMarks = { center: Array(81).fill(0), corner: Array(81).fill(0) };
  p.givenMarks.center[0] = 0b011111111;
  p.givenMarks.center[12] = 0b111111110;
  let s = startLogic(p);
  for (const [title, nudge, direction] of [
    ["Same group","Compare both triples on the entropic line. What stays the same?", "Look at the end cells, R1C1 and R2C4."],
    ["Same group","Can you repeat the argument with a different grouping?", "Follow the modular line between the same two cells."],
    ["Combine groups","How many digits fit both a band and a remainder?", "Compare the ends using both relationships at once."],
    ["Shared candidates","What can the two sets of pencilmarks tell each other?", "Check the smallest and largest digits."],
  ]) {
    const m = movesFor(p,s,false).find(m=>m.title===title);
    if (!m) continue;
    (p.hints ??= []).push(makeHint(9,m,nudge,direction));
    s = applyMove(p,s,m);
  }
  return p;
}
