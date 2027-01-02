import type { CountMove } from "./count-logic.js";
import { range, rc } from "./model.js";
import { shadeArea } from "./shading.js";
import { rectangularNeighbors } from "./connected.js";

const name = (v: number) => (v === 1 ? "dark" : "light");

// Take only visible marks and the public color rules. No completed
// layouts or true candidates are used to supply a premise.
export function shadeSteps(width: number, marks: number[], connected: number, noSquare: number) {
  const height = marks.length / width;
  const moves: CountMove[] = [];
  if (!connected && !noSquare) return moves;
  const key = `${width}x${height}`;
  function add(
    kind: string,
    technique: string,
    label: string,
    focus: number[],
    take: number[],
    color: number,
    nudge: string,
    reason: string,
    whole = false,
  ) {
    // A bridge can depend on a distant blocked path. Bind that nudge to
    // all visible marks. A local square depends only on its four corners.
    const basis = `${kind}/${key}/${color}/${take.join(",")}/${whole ? marks.join("") : focus.join(",")}`;
    moves.push({
      anchors: [],
      premises: whole ? "0" : focus.map((i) => marks[i]).join(""),
      focus,
      shared: [],
      dark: color === 1 ? take : [],
      light: color === 2 ? take : [],
      reason,
      derived: { basis, name: technique, label, nudge, cells: focus },
    });
  }
  if (noSquare || connected === 3)
    for (let i = 0; i < marks.length - width; i++) {
      if ((i + 1) % width === 0) continue;
      const cells = [i, i + 1, i + width + 1, i + width];
      const k = cells.findIndex((j) => !marks[j]);
      if (k < 0) continue;
      const target = cells[k],
        across = marks[cells[(k + 2) % 4]],
        color = marks[cells[(k + 1) % 4]];
      if (!across || !color || color !== marks[cells[(k + 3) % 4]]) continue;
      const tone = name(color),
        at = rc(target, width);
      if (across === color && noSquare & color)
        add(
          "solid",
          "Avoid a solid square",
          "2×2 at " + rc(i, width),
          cells,
          [target],
          3 - color,
          "Can the last cell match its three neighbors?",
          `Three cells in this 2×2 are already ${tone}. ${at} has to be the other color to avoid a solid ${tone} square.`,
        );
      if (across !== color && connected === 3)
        add(
          "diagonal",
          "Avoid a checkerboard",
          "Diagonal at " + at,
          cells,
          [target],
          color,
          "If both colors sat on opposite diagonals, could they both connect?",
          `The two ${tone} cells need a path between them. If ${at} were ${name(across)}, its path to the opposite corner would have to cross that connection. The last corner must be ${tone}.`,
        );
    }

  if (connected === 3 && width > 1 && height > 1) {
    const rim = [
      ...range(width - 1),
      ...range(height - 1).map((r) => (r + 1) * width - 1),
      ...range(width - 1).map((c) => marks.length - 1 - c),
      ...range(height - 1).map((r) => (height - 1 - r) * width),
    ];
    const known = rim.filter((i) => marks[i]);
    if (known.some((i) => marks[i] === 1) && known.some((i) => marks[i] === 2)) {
      for (let j = 0; j < known.length; j++) {
        const a = known[j],
          b = known[(j + 1) % known.length],
          color = marks[a];
        if (color !== marks[b]) continue;
        const take: number[] = [];
        for (let pos = (rim.indexOf(a) + 1) % rim.length; rim[pos] !== b; pos = (pos + 1) % rim.length)
          take.push(rim[pos]);
        if (!take.length) continue;
        const other = known.find((i) => marks[i] !== color)!;
        add(
          "rim",
          "Follow the outside edge",
          rc(a, width) + " – " + rc(b, width),
          [a, ...take, b, other],
          take,
          color,
          "Trace the edge between the two matching marks. Which color already appears on the other side?",
          `The ${name(color)} marks at ${rc(a, width)} and ${rc(b, width)} must connect. Putting a ${name(3 - color)} cell on the outlined edge would separate it from ${rc(other, width)}. The two paths cannot cross.`,
          true,
        );
      }
    }
  }
  const cells = range(marks.length);
  const adjacent = rectangularNeighbors(width);
  for (const color of [1, 2]) {
    const start = marks.indexOf(color);
    if (!(color & connected) || start < 0) continue;
    // Isolate one rule at a time. Its articulation scan finds mandatory
    // bridges and rules out all cells outside the reachable component.
    const rule = shadeArea(width, cells, { clues: marks, connected: color, noSquare: 0 });
    const domains = new Uint16Array(marks.length).fill(3);
    if (!rule.filter(domains)) continue;
    const bridges = cells.filter((i) => !marks[i] && domains[i] === color);
    const closed = cells.filter((i) => !marks[i] && domains[i] === 3 - color);
    const tone = name(color);
    if (closed.length) {
      const boundary = cells.filter(
        (i) => marks[i] === 3 - color && adjacent(i).some((j) => closed.includes(j)),
      );
      add(
        "pocket",
        "Unreachable cells",
        `Isolated from ${rc(start, width)}`,
        [start, ...boundary, ...closed],
        closed,
        3 - color,
        `Can a ${tone} path reach the outlined area from ${rc(start, width)}?`,
        `Even using every undecided cell, no side-connected ${tone} path from ${rc(start, width)} reaches the outlined area. All ${tone} cells must connect, so these open cells have to be ${name(3 - color)}.`,
        true,
      );
    }
    if (bridges.length) {
      // One concrete pair of separated marks explains the first cut.
      const cut = bridges[0],
        seen = new Set([start]);
      for (const i of seen)
        for (const j of adjacent(i))
          if (j >= 0 && j < marks.length && j !== cut && marks[j] !== 3 - color) seen.add(j);
      const end = cells.find((i) => marks[i] === color && !seen.has(i));
      if (end === undefined) continue;
      const focus = [start, end, ...bridges];
      const extra =
        bridges.length === 1
          ? ""
          : ` Each of the ${bridges.length} outlined gaps would split the required ${tone} cells if blocked.`;
      add(
        "bridge",
        "Required connection",
        `Connect ${tone} cells`,
        focus,
        bridges,
        color,
        `Which gaps must stay open for all the ${tone} cells to connect?`,
        `Without ${rc(cut, width)}, ${rc(start, width)} cannot reach ${rc(end, width)} even using every other open cell. That makes ${rc(cut, width)} ${tone}.${extra}`,
        true,
      );
    }
  }
  return moves;
}
