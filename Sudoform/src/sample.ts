import { chaosSettings } from "./chaos.js";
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

// Rangsk's gdc is chaos, Logic Masters Deutschland 000LAV.
// This is the public clue diagram, without an answer grid or hidden partition.
export function gdc(): Puzzle {
  const p = blank(9);
  p.title = "gdc is chaos";
  p.author = "Rangsk";
  p.chaos = chaosSettings(true);
  for (const cells of [
    [0, 10, 1, 11, 21, 12, 3],
    [19, 20, 30, 29, 38],
    [31, 23, 24],
    [56, 65, 57],
  ])
    p.elements.push({ kind: "zipper", cells, width: 5, color: "#c6a6e9" });
  for (const cells of [
    [14, 15, 16],
    [33, 41, 49],
    [61, 52, 53],
    [59, 68, 78],
  ])
    p.elements.push({ kind: "entropy", cells, width: 10, color: "#ffc6a2" });
  for (const cells of [
    [5, 14],
    [15, 24],
    [34, 43],
    [40, 41],
    [41, 50],
    [42, 51],
    [58, 67],
    [70, 79],
  ])
    p.elements.push({ kind: "dot", cells, value: 1 });
  for (const cells of [
    [24, 33],
    [32, 41],
    [41, 42],
  ])
    p.elements.push({ kind: "dot", cells, value: 2 });
  return p;
}
