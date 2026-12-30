import { blank, type Puzzle } from "./model.js";

export function sample(): Puzzle {
  return {
    ...blank(),
    title: "Ripple Effect",
    givens: Array.from(
      "800004000000070000100000500000030100300009002004006000400500007009000000000900050",
      Number,
    ),
    elements: [
      { kind: "thermo", cells: [8, 16, 25, 24] },
      { kind: "thermo", cells: [72, 64, 65] },
      { kind: "arrow", cells: [46, 38, 30] },
      { kind: "killer", cells: [21, 22], value: 12 },
      { kind: "killer", cells: [42, 43], value: 11 },
      { kind: "renban", cells: [0, 1, 2, 11, 10, 19, 27] },
      { kind: "whispers", cells: [76, 68, 69, 61, 62], value: 5 },
      { kind: "dot", cells: [20, 29], value: 1 },
      { kind: "dot", cells: [50, 59], value: 2 },
      { kind: "dot", cells: [51, 60], value: 1 },
    ],
  };
}
