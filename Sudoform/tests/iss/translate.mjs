// Developer-only adapter. Every output is an ordinary Sudoform puzzle.
// Unknown constructs stop translation of the entire puzzle.
import { ruleGroup, blank, validate, range, symbol } from "../../dist/model.js";
import { reduceVotes } from "../../dist/branch-truth.js";
import { compileMachine, testMachine, maxMachineStates, maxMachineArcs } from "../../dist/machine.js";
import { preset } from "../../dist/recipe-presets.js";
import { connectionClue } from "../../dist/connection-clue.js";
import { generateMachine } from "../../dist/formula.js";
import { linkedClue } from "../../dist/link-presets.js";
import { emptySegments } from "./empty-segments.mjs";
import { Unsupported } from "./weighted.mjs";
export { Unsupported };
function gap(reason) {
  throw new Unsupported(reason);
}
export function pairTable(key, n, codec) {
  const bytes = codec.decodeTo6BitArray(key);
  return range(n).map((i) =>
    range(n).reduce((mask, j) => {
      const k = i * n + j;
      return mask | ((((bytes[Math.floor(k / 6)] ?? 0) >> (k % 6)) & 1) << j);
    }, 0),
  );
}
export function convertNFA(a, n, segmented) {
  if (a.numStates() > maxMachineStates) gap("NFA state limit");
  if (a.numStates() && (!a.getStartIds || !a.getTransitions || !a.isAccepting)) gap("Incomplete NFA");
  const states = range(a.numStates()).map((i) => ({
    name: String(i),
    start: a.getStartIds().has(i),
    accept: a.isAccepting(i),
  }));
  const transitions = [];
  for (const from of range(states.length)) {
    const arcs = new Map();
    for (const { symbol: s, state: to } of a.getTransitions(from)) {
      if (s.value === n + 1 && segmented) transitions.push({ from, to, on: "|" });
      else if (s.value <= n) arcs.set(to, (arcs.get(to) ?? "") + symbol(s.value));
    }
    for (const [to, on] of arcs) transitions.push({ from, to, on });
  }
  if (transitions.length > maxMachineArcs) gap("NFA transition limit");
  return {
    states,
    transitions,
    ...(states.length > 128 || transitions.length > 2048 ? { wide: true } : {}),
    examples: [],
    boundary: segmented ? "symbol" : undefined,
  };
}

export function translate(parsed, api) {
  const geo = parsed.getGeometry(),
    n = geo.numRows;
  if (
    geo.gridType !== "Sudoku" ||
    geo.numCols !== n ||
    geo.numValues !== n ||
    geo.valueOffset ||
    n < 4 ||
    n > 16
  )
    gap("Board or alphabet");
  const index = (id) => geo.parseCellId(id).cellIndex;
  const p = blank(n);
  const has = (name) => parsed.constraints.some((c) => c.type === name);
  if (has("YinYang")) gap("YinYang");
  if (has("ChaosConstruction")) gap("ChaosConstruction");
  if (has("Var")) gap("Auxiliary variables");
  const boxes = has("NoBoxes") ? [] : geo.constructor.boxRegions(geo);
  const jigsaw = parsed.constraints.filter((c) => c.type === "Jigsaw").map((c) => c.cells.map(index));
  const regions = boxes.length ? boxes : jigsaw;
  p.regions = range(n * n).map((i) => Math.floor(i / n));
  if (regions.length) {
    if (regions.length !== n || regions.some((g) => g.length !== n) || new Set(regions.flat()).size !== n * n)
      gap("Irregular units");
    regions.forEach((g, r) => g.forEach((i) => (p.regions[i] = r)));
  }
  function add(kind, cells = [], value, extra = {}) {
    if (kind !== "machine" && new Set(cells).size !== cells.length) gap("Repeated cell · " + kind);
    if (p.elements.length >= 2000) gap("Element limit");
    p.elements.push({ kind, cells, value, ...extra });
  }
  if (boxes.length) for (const cells of jigsaw) add("unique", cells);
  let conditional = 0;
  function fix(i, values) {
    if (!values.length || values.some((d) => d < 1 || d > n)) gap("Digit domain");
    if (conditional) return add("values", [i], undefined, { numbers: values });
    p.givenMarks ??= { center: Array(n * n).fill(0), corner: Array(n * n).fill(0) };
    const prev = p.givenMarks.center[i] || (1 << n) - 1;
    const mask = prev & values.reduce((m, d) => m | (1 << (d - 1)), 0);
    if (!mask) gap("Conflicting domains");
    p.givenMarks.center[i] = mask;
    if (!(mask & (mask - 1))) p.givens[i] = 32 - Math.clz32(mask);
  }
  const chain = (cells, fn) => {
    for (let j = 1; j < cells.length; j++) fn([cells[j - 1], cells[j]]);
  };
  // A single visit can restrict a digit without being a removable given.
  // In an alternative the restriction belongs to that branch only.
  function domain(i, mask) {
    if (!mask) return false;
    if (mask === (1 << n) - 1) return true;
    const numbers = range(n)
      .filter((j) => mask & (1 << j))
      .map((j) => j + 1);
    add("values", [i], undefined, { numbers });
  }
  function line(cells, table, distance = 1) {
    if (cells.length < 2) return true;
    if (distance === 1 && new Set(cells).size === cells.length)
      return add("custom", cells, undefined, { table });
    const start = p.elements.length;
    let diagonal = 0;
    for (let j = 0; j < n; j++) diagonal |= table[j] & (1 << j);
    for (let i = 1; i <= distance && i < cells.length; i++) {
      for (let j = i; j < cells.length; j++) {
        const a = cells[j - i],
          b = cells[j];
        if (a !== b) add("custom", [a, b], undefined, { table });
        else if (domain(a, diagonal) === false) return false;
      }
    }
    if (start === p.elements.length) return true;
  }
  function modulo(cells, m) {
    if (!Number.isInteger(m) || m < 2 || m > n) gap("Modulus");
    const table = range(n).map((x) => range(n).reduce((mask, y) => mask | (x % m === y % m ? 0 : 1 << y), 0));
    return line(cells, table, m - 1);
  }
  function named(cells, machine, cuts) {
    if (!cuts && cells.length === 1) {
      const result = testMachine(compileMachine(machine, n), [(1 << n) - 1]);
      return domain(cells[0], result.support[0] ?? 0);
    }
    add("machine", cells, undefined, {
      label: "ISS automaton",
      description: "Accept the encoded sequence.",
      machine,
      cuts,
    });
  }
  // Each coefficient names a set of occurrences. bindInputs shares the
  // variable of a repeated cell without discarding its multiplicity.
  function linear(cells, weights, target) {
    if (
      !cells.length ||
      !Number.isSafeInteger(target) ||
      cells.length !== weights.length ||
      weights.some((w) => !Number.isSafeInteger(w))
    )
      gap("Invalid signed sum");
    const terms = new Map();
    for (const [i, w] of weights.entries()) {
      if (!terms.has(w)) terms.set(w, []);
      terms.get(w).push(cells[i]);
    }
    if (terms.size > 26) gap("Signed sum inputs");
    const checks =
      [...terms.keys()].map((w, i) => w + "*sum(" + String.fromCharCode(65 + i) + ")").join(" + ") +
      " == " +
      target;
    p.elements.push(
      linkedClue("Signed sum", checks, [...terms.values()], checks, "", Array(terms.size).fill("cage")),
    );
  }
  // A unit-weight equation is a comparison between two segment sums.
  // Negating the target swaps the segments. An OR of both orientations
  // is the same absolute gap that setters can build with a segment dot.
  function signedSegments(t) {
    if (t.type !== "Sum" || !t.coeffs || Math.abs(t.sum) > n ** 3) return;
    if (t.cells.includes("LOOP") || !t.coeffs.every((w) => Math.abs(w) === 1)) return;
    const first = t.sum < 0 ? 1 : -1;
    const left = t.cells.filter((_, i) => t.coeffs[i] === first).map(index);
    const right = t.cells.filter((_, i) => t.coeffs[i] !== first).map(index);
    if (!left.length || !right.length || new Set([...left, ...right]).size !== t.cells.length) return;
    return { left, right };
  }
  function segmentComparison(t, other) {
    const parts = signedSegments(t);
    if (!parts) return false;
    const { left, right } = parts;
    if (other) {
      const reversed = signedSegments(other);
      if (!reversed || Math.abs(t.sum) !== Math.abs(other.sum)) return false;
      const same = (a, b) => a.length === b.length && a.every((i) => b.includes(i));
      if (!same(left, reversed.right) || !same(right, reversed.left)) return false;
    }
    const e = preset("steps", n);
    e.value = Math.abs(t.sum);
    e.label = other ? "Segment sum gap" : "Segment sum increase";
    e.recipe.compare = other ? "gap" : "rise";
    e.cells = [...left, ...right];
    e.cuts = [left.length];
    p.elements.push(e);
    return true;
  }
  // Propagate fixed votes through choices while still validating every sibling.
  // Nonconstant conversions append rules and return undefined.
  const machines = new Map();
  function convert(t) {
    const type = t.type;
    if (type === "Or") {
      if (t.constraints.length === 2 && segmentComparison(...t.constraints)) return;
      if (!t.constraints.length || ++conditional > 16) gap("Empty or deeply nested choice");
      const votes = [];
      for (const child of t.constraints) {
        const start = p.elements.length;
        const constant = convert(child);
        const rules = p.elements.splice(start);
        if (constant !== undefined) {
          votes.push(constant);
          continue;
        }
        if (!rules.length) gap("Empty branch");
        votes.push(rules.length === 1 ? rules[0] : ruleGroup("all", rules));
      }
      conditional--;
      const result = reduceVotes({ join: "any" }, votes);
      if (typeof result === "boolean") return result;
      p.elements.push(ruleGroup(result.join, result.children));
      return;
    }
    if (conditional && ["Shape", "NoBoxes", "Jigsaw", "StrictKropki", "StrictXV"].includes(type))
      gap("Conditional geometry or negative");
    if (type === "And") {
      let impossible = false,
        allTrue = t.constraints.length > 0;
      for (const child of t.constraints) {
        const constant = convert(child);
        if (constant === false) impossible = true;
        if (constant !== true) allTrue = false;
      }
      if (impossible || allTrue) return !impossible;
      return;
    }
    if (type === "Replicate") {
      const origin = index(t.origin);
      let impossible = false;
      const start = p.elements.length;
      for (const id of t.getCells(geo)) {
        const delta = index(id) - origin;
        for (const c of t.constraints)
          if (convert(c.makeShifted((cell) => geo.makeCellIdFromIndex(index(cell) + delta))) === false)
            impossible = true;
      }
      if (impossible || start === p.elements.length) return !impossible;
      return;
    }
    const global = {
      AntiKnight: "knight",
      AntiKing: "king",
      AntiConsecutive: "nc",
      AntiTaxicab: "taxicab",
      DisjointSets: "disjoint",
      StrictXV: "negativeXV",
    };
    if (Object.hasOwn(global, type)) {
      add(global[type]);
      return;
    }
    if (type === "Given") {
      fix(index(t.cell), t.values);
      return;
    }
    if (type === "NFA" || type === "Regex") {
      const parts = type === "NFA" ? t.segments : [t.cells];
      const cuts = [];
      let length = 0;
      for (const part of parts.slice(0, -1)) cuts.push((length += part.length));
      const cells = parts.flat().map(index);
      const key = type + "/" + !!cuts.length + "/" + (t.encodedNFA ?? t.pattern);
      if (!machines.has(key)) {
        const a = type === "NFA" ? api.NFASerializer.deserialize(t.encodedNFA) : api.regexToNFA(t.pattern, n);
        machines.set(key, convertNFA(a, n, cuts.length > 0));
      }
      const machine = machines.get(key);
      if (!machine.states.some((s) => s.start) || !machine.states.some((s) => s.accept)) return false;
      if (!cells.length || parts.some((part) => !part.length)) {
        const reduced = emptySegments(
          machine,
          parts.map((part) => part.length),
        );
        if (typeof reduced === "boolean") return reduced;
        return named(cells, reduced.machine, reduced.cuts);
      }
      if (!machine.transitions.length) return false;
      return named(cells, machine, cuts.length ? cuts : undefined);
    }
    if (t.cells?.includes("LOOP")) gap(type + " loop");
    const cells = t.cells?.map(index) ?? [];
    if ((type === "Arrow" || type === "DoubleArrow") && new Set(cells).size !== cells.length) {
      const weights = cells.map((_, i) =>
        !i || (type === "DoubleArrow" && i === cells.length - 1) ? -1 : 1,
      );
      return linear(cells, weights, 0);
    }
    const direct = {
      AllDifferent: "unique",
      Arrow: "arrow",
      DoubleArrow: "double",
      Between: "between",
      Renban: "renban",
      Palindrome: "palindrome",
      Zipper: "zipper",
      Thermo: "thermo",
    };
    if (Object.hasOwn(direct, type)) {
      if (type === "Zipper" && cells.length < 3) return true;
      if (type === "Renban" && cells.length < 2) return true;
      if (type === "Palindrome" && (cells.length < 2 || new Set(cells).size !== cells.length)) {
        const start = p.elements.length;
        for (let i = 0, j = cells.length - 1; i < j; i++, j--)
          if (cells[i] !== cells[j]) add("palindrome", [cells[i], cells[j]]);
        if (start === p.elements.length) return true;
        return;
      }
      add(direct[type], cells);
      return;
    }
    switch (type) {
      case "ConnectedValues": {
        if (t.groupPrefix) gap("Auxiliary variables");
        const values = t.values.split("_").map(Number);
        p.elements.push(connectionClue(p, "digit", values, range(n * n), t.size ?? undefined));
        return;
      }
      case "Shape":
      case "Jigsaw":
      case "NoBoxes":
        return;
      case "Diagonal":
        add(t.direction === 1 ? "antiDiag" : "diag");
        return;
      case "StrictKropki":
        add("negativeRatio");
        add("negativeDifference");
        return;
      case "Cage":
        add(t.sum ? "killer" : "unique", cells, t.sum);
        return;
      case "Sum":
        if (!cells.length && !t.coeffs?.length && Number.isSafeInteger(t.sum)) return t.sum === 0;
        if (t.coeffs) {
          if (!conditional && segmentComparison(t)) return;
          linear(cells, t.coeffs, t.sum);
          return;
        }
        if (new Set(cells).size !== cells.length || t.sum <= 0 || t.sum > n * cells.length)
          return linear(
            cells,
            cells.map(() => 1),
            t.sum,
          );
        add("sum", cells, t.sum);
        return;
      case "ContainAtLeast":
      case "ContainExact": {
        const values = t.values.split("_").map(Number);
        if (values.length > cells.length || values.some((d) => d < 1 || d > n)) return false;
        if (cells.length === 1) return domain(cells[0], 1 << (values[0] - 1));
        for (const d of new Set(values)) {
          const count = values.filter((x) => x === d).length;
          const exact = type === "ContainExact";
          if (count > 126) gap("Frequency limit");
          named(
            cells,
            generateMachine(
              { start: "0", next: `d!=${d}?s:s==${count}?${exact ? "-1" : "s"}:s+1`, accept: `s==${count}` },
              n,
            ),
          );
        }
        return;
      }
      case "PillArrow": {
        const size = t.pillSize;
        const pill = cells.slice(0, size).sort((a, b) => a - b);
        if (n > 9)
          for (const i of pill.slice(1))
            fix(
              i,
              range(9).map((j) => j + 1),
            );
        p.elements.push(
          linkedClue(
            "Pill arrow",
            "The pill number equals the sum along the arrow.",
            [pill, cells.slice(size)],
            "number(A) == sum(B)",
            "",
            ["cage", "line"],
          ),
        );
        return;
      }
      case "WhiteDot":
      case "BlackDot":
      case "X":
      case "V":
      case "GreaterThan":
        const adjacencies = t.adjacentPairs(geo);
        if (!adjacencies.length) gap(type + " adjacency");
        for (const cells of adjacencies) {
          if (type === "GreaterThan") add("less", cells.toReversed());
          else if (type === "V" || type === "X") add("xv", cells, type === "V" ? 5 : 10);
          else add("dot", cells, type === "WhiteDot" ? 1 : 2);
        }
        return;
      case "Whisper":
        if (t.difference === 1) chain(cells, (pair) => add("unique", pair));
        else if (new Set(cells).size < cells.length)
          chain(cells, (pair) => add("whispers", pair, t.difference));
        else add("whispers", cells, t.difference);
        return;
      case "Pair":
      case "PairX": {
        const table = pairTable(t.key, n, api.Base64Codec);
        return line(cells, table, type === "Pair" ? 1 : cells.length - 1);
      }
      case "Modular":
        return modulo(cells, t.mod);
      case "Entropic":
        if (n !== 9) gap("Entropy size");
        if (cells.length < 2) return true;
        if (cells.length < 3) add("entropy", cells);
        else for (let i = 2; i < cells.length; i++) add("entropy", cells.slice(i - 2, i + 1));
        return;
      case "GlobalEntropy":
      case "GlobalMod":
        if (n !== 9) gap("Band size");
        // Keep a 3-bit set of the bands occurring in each 2x2.
        const band = type === "GlobalEntropy" ? "(d-1)/3" : "d%3";
        const mask = generateMachine(
          { start: "0", next: `${band}==0?s+1-s%2:${band}==1?s+2-2*(s/2%2):s<4?s+4:s`, accept: "s==7" },
          9,
        );
        for (let i = 0; i < 72; i++) if (i % 9 < 8) named([i, i + 1, i + 9, i + 10], mask);
        return;
      case "RegionSumLine":
        if (!regions.length || cells.length < 2) return true;
        add("regionSum", cells);
        return;
      case "EqualSum": {
        const parts = t.segments.map((g) => g.map(index));
        for (const b of parts.slice(1)) {
          const a = parts[0];
          // Keep ordinary equal runs eligible for the house-bundle filter.
          // Dropping shared cells is safe only for nonrepeating segments.
          if (new Set(a).size === a.length && new Set(b).size === b.length) {
            const left = a.filter((i) => !b.includes(i));
            const right = b.filter((i) => !a.includes(i));
            if (left.length && right.length) {
              add("segmentSum", [...left, ...right], undefined, { cuts: [left.length] });
              continue;
            }
          }
          linear([...a, ...b], [...a.map(() => 1), ...b.map(() => -1)], 0);
        }
        return;
      }
      case "Sandwich":
      case "Skyscraper":
      case "LittleKiller":
      case "XSum":
        if (type === "XSum" && t.value > n * n) return false;
        add(
          { Sandwich: "sandwich", Skyscraper: "sky", LittleKiller: "little", XSum: "xsum" }[type],
          t.getCells(geo).map(index),
          t.value,
        );
        return;
      case "NumberedRoom": {
        const ray = t.getCells(geo).map(index);
        const target = t.value;
        named(
          ray,
          generateMachine(
            {
              start: "0",
              next: `s==0?d==1?d==${target}?20:-1:d:s==20?20:s==2?d==${target}?20:-1:s-1`,
              accept: "s==20",
            },
            n,
          ),
        );
        return;
      }
      case "Quad": {
        const i = index(t.topLeftCell);
        if (t.values.some((d) => +d < 1 || +d > n)) return false;
        add("quad", [i, i + 1, i + n, i + n + 1], undefined, { numbers: t.values.map(Number) });
        return;
      }
      case "Indexing":
        add(t.indexType === "R" ? "rowIndex" : "colIndex", cells);
        return;
      case "SameValues": {
        const start = p.elements.length;
        if (+t.numSets === cells.length) {
          chain([...new Set(cells)], (pair) => add("palindrome", pair));
        } else {
          const [first, ...rest] = t.splitCells();
          for (const other of rest) {
            // Cancel matching occurrences one at a time, including repeats.
            const left = [],
              right = other.slice();
            for (const id of first) {
              const match = right.indexOf(id);
              if (match < 0) left.push(id);
              else right.splice(match, 1);
            }
            const len = left.length;
            if (len !== right.length || len > 6) gap("Multiset size");
            if (!len) continue;
            if (len === 1) {
              add("palindrome", [index(left[0]), index(right[0])]);
              continue;
            }
            // Track the frequency difference for each digit, offset by len.
            for (let d = 1; d <= n; d++)
              named(
                [...left, ...right].map(index),
                generateMachine(
                  {
                    start: String(len),
                    next: `s/20==${2 * len}?-1:s+20+(d!=${d}?0:s/20<${len}?1:-1)`,
                    accept: `s==${41 * len}`,
                  },
                  n,
                ),
              );
          }
        }
        if (start === p.elements.length) return true;
        return;
      }
      case "CountingCircles":
        if (cells.length === 1) return domain(cells[0], 1);
        for (let d = 1; d <= n; d++)
          named(
            cells,
            generateMachine({ start: "0", next: `d==${d}?s==${d}?-1:s+1:s`, accept: `s==0||s==${d}` }, n),
          );
        return;
      case "SumLine":
        p.elements.push({ ...preset("ten", n), cells, value: +t.sum });
        return;
      case "DutchFlatmates":
        if (n !== 9) gap("Flatmates size");
        p.elements.push(preset("flat", n));
        return;
      case "Windoku":
        if (n !== 9) gap("Windoku size");
        for (const i of [10, 14, 46, 50])
          add(
            "unique",
            [0, 1, 2, 9, 10, 11, 18, 19, 20].map((j) => i + j),
          );
        return;
      default:
        gap(type);
    }
  }
  for (const t of parsed.constraints) if (convert(t) === false) gap("Impossible constant rule");
  try {
    return validate(p);
  } catch (e) {
    gap("Document · " + e.message);
  }
}
