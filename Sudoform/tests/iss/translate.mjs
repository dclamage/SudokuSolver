// Developer-only adapter. translate() returns ordinary editable puzzles.
// translateForSearch() can also compile a solver-only digit layout.
// Unknown constructs stop translation of the entire puzzle.
import { ruleGroup, blank, checkExpandedRules, validate, range, symbol } from "../../dist/model.js";
import { reduceVotes } from "../../dist/branch-truth.js";
import { compileMachine, testMachine, maxMachineStates, maxMachineArcs } from "../../dist/machine.js";
import { preset } from "../../dist/recipe-presets.js";
import { connectionClue } from "../../dist/connection-clue.js";
import { generateMachine } from "../../dist/formula.js";
import { sameValueRule } from "../../dist/linked.js";
import { linkedClue } from "../../dist/link-presets.js";
import { connectedValues } from "../../dist/connected.js";
import { namedDigits } from "../../dist/named-digits.js";
import { regionCount, regionArrow } from "../../dist/region-measure.js";
import { chaosLabels } from "../../dist/chaos-labels.js";
import { doppelganger, zeroOmissions } from "../../dist/doppelganger.js";
import { sharedDigits } from "../../dist/shared-digits.js";
import { distinct, whisperTriangle } from "../../dist/rules.js";
import { hiddenSky } from "../../dist/outside-house.js";
import { rellik } from "../../dist/rellik.js";
import { sumLine } from "../../dist/sum-line.js";
import { lunchbox } from "../../dist/lunchbox.js";
import { shadeArea } from "../../dist/shading.js";
import { boardEdges, boardHouses, boardProblem } from "./board.mjs";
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
  return adapt(parsed, api, false);
}

export function translateForSearch(parsed, api) {
  return adapt(parsed, api, true);
}

function adapt(parsed, api, search) {
  const geo = parsed.getGeometry(),
    n = geo.numValues,
    width = geo.numCols,
    height = geo.numRows,
    offset = geo.valueOffset ?? 0,
    gridLength = width * height;
  const size = parsed.constraints.find((c) => c.type === "RegionSize")?.size;
  const chaos = parsed.constraints.some((c) => c.type === "ChaosConstruction");
  if (chaos && !search) gap("ChaosConstruction");
  const board =
    chaos ||
    geo.gridType !== "Sudoku" ||
    width !== n ||
    height !== n ||
    offset !== 0 ||
    n < 4 ||
    (size !== undefined && size !== n);
  if (
    !Number.isInteger(n) ||
    n < 2 ||
    n > 16 ||
    (board &&
      (!search ||
        !["Raw", "Sudoku", "YinYang"].includes(geo.gridType) ||
        ![-1, 0].includes(offset) ||
        ![width, height].every((d) => Number.isInteger(d) && d > 0) ||
        gridLength > 4096))
  )
    gap("Board or alphabet");
  const slot = (d) => Number(d) - offset;
  const p = blank(n);
  const has = (name) => parsed.constraints.some((c) => c.type === name);
  if (!search && has("YinYang")) gap("YinYang");

  const groups = [],
    additional = [];
  let length = gridLength;
  if (chaos || has("Var") || has("YinYang") || has("Doppelganger")) {
    if (!search || !geo.addVarCellsForConstraints) gap("Auxiliary variables");
    geo.addVarCellsForConstraints(parsed.constraints);
    for (const { prefix, cells } of geo.varCellGroups()) {
      if (cells.some((cell, j) => cell !== length + j)) gap("Variable order");
      groups.push({ id: prefix, role: "answer", length: cells.length });
      length += cells.length;
    }
    if (!groups.length || length !== geo.totalCells()) gap("Variable count");
  }
  const yin = (cells) => {
    if (!cells || cells.length !== gridLength) gap("Yin-Yang layer shape");
    additional.push(shadeArea(width, Array.from(cells), { clues: [], connected: 3, noSquare: 3 }));
  };
  if (geo.gridType === "YinYang") yin(range(gridLength));
  const index = (id) => {
    const i = geo.parseCellId(id).cellIndex;
    if (!Number.isInteger(i) || i < 0 || i >= length) gap("Cell address");
    return i;
  };
  const domains = board ? new Uint16Array(length).fill((1 << n) - 1) : null;
  const boxes = geo.gridType !== "Sudoku" || has("NoBoxes") ? [] : geo.constructor.boxRegions(geo, size);
  const jigsaw = parsed.constraints.filter((c) => c.type === "Jigsaw").map((c) => c.cells.map(index));
  const regions = boxes.length ? boxes : jigsaw;
  const houses = board ? boardHouses(geo, boxes, jigsaw) : [];
  const area = size ?? Math.max(width, height);
  const footprints = [];
  const labels = chaos ? Array.from(geo.varCellsForGroup("CC") ?? []) : [];
  if (chaos) {
    if (geo.gridType !== "Sudoku" || labels.length !== gridLength || !api?.chaosAnchors)
      gap("Chaos region geometry");
    const anchors = api.chaosAnchors(parsed);
    if (!anchors?.length) gap("Chaos region numbering");
    // Only unconditional, top-level inequalities can act as walls.
    const exclusions = parsed.constraints
      .filter((t) => t.type === "AllDifferent")
      .map((t) => t.cells.map((id) => labels.indexOf(index(id))).filter((i) => i >= 0))
      .filter((group) => group.length > 1);
    additional.push(...chaosLabels(width, n, area, labels, anchors, exclusions));
    const mask = (1 << (gridLength / area)) - 1;
    for (const i of labels) domains[i] &= mask;
  }
  if (has("Doppelganger")) {
    if (!board || geo.gridType !== "Sudoku" || width !== height || width !== n-1 || offset !== -1)
      gap("Doppelganger geometry");
    const vars = name => Array.from(geo.varCellsForGroup(name) ?? []);
    const zero = vars("DGZ"), boxSlots = vars("DGB");
    if (zero.length !== 1) gap("Doppelganger variables");
    domains[zero[0]] = 1;
    if (!boxes.length) for (const i of boxSlots) domains[i] = 1;
    // ISS names variables after their display strip. DGC runs down
    // the side of the grid and holds the missing digits of the rows.
    const missing = {
      rows: vars("DGC"),
      columns: vars("DGR"),
      boxes: boxes.length ? boxSlots : [],
    };
    for (const i of [...missing.rows, ...missing.columns, ...missing.boxes]) domains[i] &= ~1;
    const layout = doppelganger(width, range(gridLength), boxes, missing);
    houses.splice(0, houses.length, ...layout.houses, ...jigsaw);
    additional.push(...layout.zeroes.map(zeroOmissions));
  }
  p.regions = range(gridLength).map((i) => Math.floor(i / width));
  // Only a complete partition can serve as the editor's regular houses.
  // Uncovered cells do not belong to an implicit all-different group.
  const partition = !board && regions.length === n && regions.every((g) => g.length === n) &&
    new Set(regions.flat()).size === n * n;
  if (!board) {
    if (regions.some((g) => g.length !== n || g.some((i) => i >= gridLength))) gap("Irregular units");
    if (partition) {
      regions.forEach((g, r) => g.forEach((i) => (p.regions[i] = r)));
    } else {
      p.houses = { rows: true, columns: true, regions: false };
      p.regions.fill(0);
      // The empty background is one area for region-sum lines only.
      if (regions.length < n)
        regions.forEach((g, r) => g.forEach((i) => (p.regions[i] = r + 1)));
      for (const cells of regions) add("unique", cells);
    }
  }
  function lunch(cells, target) {
    if (cells.length < 2 || new Set(cells).size !== cells.length) gap("Lunchbox path");
    if (!Number.isInteger(target) || target < 0 || target > n * n || cells.length > n) return false;
    if (offset) {
      if (conditional) gap("Conditional zero-based Lunchbox");
      additional.push(distinct(cells, n), lunchbox(cells, n, target, 0));
    } else add("lunchbox", cells, target);
  }
  function add(kind, cells = [], value, extra = {}) {
    if (kind !== "machine" && new Set(cells).size !== cells.length) gap("Repeated cell · " + kind);
    if (p.elements.length >= (search ? 20000 : 2000)) gap("Element limit");
    p.elements.push({ kind, cells, value, ...extra });
  }
  if (!board && boxes.length) for (const cells of jigsaw) add("unique", cells);
  const edges = board ? boardEdges(geo, add) : undefined;
  let conditional = 0;
  function fix(i, values) {
    values = [...new Set(values)];
    if (!values.length || values.some((d) => !Number.isInteger(d) || d < 1 || d > n)) gap("Digit domain");
    if (domains && !conditional) {
      domains[i] &= values.reduce((m, d) => m | (1 << (d - 1)), 0);
      if (!domains[i]) gap("Conflicting domains");
      return;
    }
    if (conditional || i >= gridLength) return add("values", [i], undefined, { numbers: values });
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
    // Internal values start at 1. Shift the right side once per
    // occurrence, including repeated reads and negative coefficients.
    if (offset) target -= offset * weights.reduce((a, b) => a + b, 0);
    if (!Number.isSafeInteger(target)) gap("Signed sum target");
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
    if (board) return false;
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
      if (!t.constraints.length) return false;
      if (++conditional > 16) gap("Deeply nested choice");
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
    if (
      conditional &&
      ["Shape", "RegionSize", "Var", "NoBoxes", "Jigsaw", "StrictKropki", "StrictXV"].includes(type)
    )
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
    if (edges?.handle(type)) return;
    if (type === "DisjointSets" && !board && !boxes.length) {
      // These groups use rectangular box positions even on a jigsaw.
      const standard = geo.constructor.boxRegions(geo, size);
      if (!standard.length) return true;
      for (let i = 0; i < n; i++) add("unique", standard.map((g) => g[i]));
      return;
    }
    if (Object.hasOwn(global, type)) {
      add(global[type]);
      return;
    }
    if (type === "ChaosCount" || type === "ChaosArrow") {
      if (conditional || !chaos) gap("Conditional region measure");
      const control = index(t.cells[0]);
      const arms =
        type === "ChaosCount"
          ? [t.expandedRegionCells(geo).map(index)]
          : t.expandedArms(geo).map((arm) => arm.map(index));
      const path = [arms[0][0], ...arms.flatMap((arm) => arm.slice(1))];
      if (path.some((i) => !labels.includes(i)) || new Set(path).size !== path.length) gap("Region path");
      const neighbors = geo.cellGraph().cellEdges(labels.indexOf(path[0]));
      const starts = type === "ChaosCount" ? path : arms.map((arm) => arm[1]);
      const enclosed = Array.from(neighbors).every((i) => i == null || starts.includes(labels[i]));
      const shift = +t.offset + offset;
      if (!offset && labels[control] === path[0])
        footprints.push({ at: control, cells: path.map((i) => labels.indexOf(i)), shift, enclosed });
      additional.push(
        type === "ChaosCount"
          ? regionCount(control, path, area, shift, enclosed)
          : regionArrow(control, arms, area, shift, enclosed),
      );
      return;
    }
    if (type === "ChaosConstruction") {
      if (conditional || !chaos) gap("Conditional Chaos Construction");
      return;
    }
    if (type === "Doppelganger") {
      if (conditional || !has("Doppelganger")) gap("Conditional Doppelganger");
      return;
    }
    if (type === "Var") {
      if (!groups.length) gap("Nested variable declaration");
      return;
    }
    if (type === "YinYang") {
      if (conditional || !groups.length) gap("Conditional shading layer");
      yin(geo.varCellsForGroup("YY"));
      return;
    }
    if (type === "RegionSameValues") {
      if (conditional || geo.gridType !== "Sudoku") gap("Conditional house sets");
      if (!board) gap("RegionSameValues");
      const length = Math.max(...houses.map((h) => h.length));
      const largest = houses.filter((h) => h.length === length);
      if (length !== n && largest.length >= 2) additional.push(sharedDigits(largest));
      return;
    }
    if (type === "Given") {
      fix(index(t.cell), t.values.map(slot));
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
        const a =
          type === "NFA" ? api.NFASerializer.deserialize(t.encodedNFA) : api.regexToNFA(t.pattern, n, offset);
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
    const loop = t.cells?.includes("LOOP");
    if (loop && (type !== "SumLine" || t.cells.at(-1) !== "LOOP")) gap(type + " loop");
    const cells = (loop ? t.cells.slice(0, -1) : t.cells)?.map(index) ?? [];
    if ((type === "Arrow" || type === "DoubleArrow") && (offset || new Set(cells).size !== cells.length)) {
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
      if (type === "Thermo" && cells.length < 2) return true;
      if (type === "Zipper" && cells.length < 3) return true;
      if (type === "Zipper" && (offset || new Set(cells).size < cells.length)) {
        const mid = Math.floor(cells.length / 2);
        const center = cells.length % 2 ? [cells[mid]] : [cells[0], cells.at(-1)];
        for (let j = cells.length % 2 ? 0 : 1; j < mid; j++)
          linear([cells[j], cells.at(-1 - j), ...center], [1, 1, ...center.map(() => -1)], 0);
        return;
      }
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
      case "CountDistinct":
      case "ValueIndexing": {
        const count = type === "CountDistinct";
        const positions = cells.slice(count ? 1 : 2);
        if (!positions.length) gap("Empty sequence");
        const paths = count ? [positions, [cells[0]]] : [positions, [cells[1]], [cells[0]]];
        const check = count
          ? offset
            ? "countDistinct(A) == B-1"
            : "countDistinct(A) == B"
          : offset
            ? "at(A,B-1) == C"
            : "at(A,B) == C";
        p.elements.push(linkedClue(type, check, paths, check));
        return;
      }
      case "ConnectedValues": {
        const values = t.values.split("_").map(slot);
        if (t.groupPrefix || board) {
          if (conditional || (t.groupPrefix && !groups.length)) gap("Group connectivity inside a choice");
          const group = t.groupPrefix ? geo.varCellsForGroup(t.groupPrefix) : range(gridLength);
          if (!group?.length || values.some((d) => !Number.isInteger(d) || d < 1 || d > n))
            gap("Connected group");
          const graph = geo.cellGraph();
          const mask = values.reduce((m, d) => m | (1 << (d - 1)), 0);
          const neighbors = (i) => Array.from(graph.cellEdges(i)).filter((j) => j !== null);
          const rule = connectedValues(group, group, neighbors, mask, t.size || undefined);
          // Grid-only house quotas do not apply to this separate layer.
          rule.connection.separateLayer = true;
          additional.push(rule);
          return;
        }
        p.elements.push(connectionClue(p, "digit", values, range(n * n), t.size ?? undefined));
        return;
      }
      case "RegionSize":
      case "Shape":
      case "Jigsaw":
      case "NoBoxes":
        return;
      case "Diagonal":
        if (board) {
          if (width !== height) gap("Rectangular diagonal");
          add(
            "unique",
            range(width).map((r) => r * width + (t.direction > 0 ? width - 1 - r : r)),
          );
        } else add(t.direction === 1 ? "antiDiag" : "diag");
        return;
      case "StrictKropki":
        add("negativeRatio");
        add("negativeDifference");
        return;
      case "Cage":
        add(t.sum ? "killer" : "unique", cells, t.sum - offset * cells.length);
        return;
      case "RellikCage": {
        const sum = +t.sum;
        if (!cells.length || !Number.isSafeInteger(sum) || sum < 0) gap("Rellik target");
        if (cells.length > n) return false;
        if (offset) {
          if (conditional) gap("Conditional zero-based Rellik");
          additional.push(distinct(cells, n), rellik(cells, n, sum, 0));
        } else if (sum === 0 || sum > (n * (n + 1)) / 2) {
          if (cells.length === 1) return true;
          add("unique", cells);
        } else add("rellik", cells, sum);
        return;
      }
      case "Sum":
        if (!cells.length && !t.coeffs?.length && Number.isSafeInteger(t.sum)) return t.sum === 0;
        if (t.coeffs) {
          if (!conditional && segmentComparison(t)) return;
          linear(cells, t.coeffs, t.sum);
          return;
        }
        if (
          new Set(cells).size !== cells.length ||
          t.sum - offset * cells.length <= 0 ||
          t.sum - offset * cells.length > n * cells.length
        )
          return linear(
            cells,
            cells.map(() => 1),
            t.sum,
          );
        add("sum", cells, t.sum - offset * cells.length);
        return;
      case "LookAndSay": {
        const clue = String(t.clue);
        if (offset || !/^(?:\d[1-9])+$/.test(clue)) gap("Look-and-say clue");
        const values = [],
          seen = new Set();
        let allowed = (1 << n) - 1;
        for (let j = 0; j < clue.length; j += 2) {
          const count = Number(clue[j]),
            d = Number(clue[j + 1]);
          if (seen.has(d) || d > n) gap("Look-and-say digit");
          seen.add(d);
          if (count) values.push(...Array(count).fill(d));
          else allowed &= ~(1 << (d - 1));
        }
        for (const i of cells) if (!allowed || domain(i, allowed) === false) return false;
        if (values.length) return convert({ type: "ContainExact", cells: t.cells, values: values.join("_") });
        return;
      }
      case "ContainAtLeast":
      case "ContainExact": {
        const values = t.values.split("_").map(slot);
        if (values.length > cells.length || values.some((d) => !Number.isInteger(d) || d < 1 || d > n))
          return false;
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
          edges?.mark(type, cells);
          if (offset || cells.some((i) => i >= gridLength)) {
            const table = range(n).map((i) =>
              range(n).reduce((m, j) => {
                const a = i + 1 + offset,
                  b = j + 1 + offset;
                const ok =
                  type === "GreaterThan"
                    ? a > b
                    : type === "V"
                      ? a + b === 5
                      : type === "X"
                        ? a + b === 10
                        : type === "WhiteDot"
                          ? Math.abs(a - b) === 1
                          : a === 2 * b || b === 2 * a;
                return ok ? m | (1 << j) : m;
              }, 0),
            );
            add("custom", cells, undefined, { table });
            continue;
          }
          if (type === "GreaterThan") add("less", cells.toReversed());
          else if (type === "V" || type === "X") add("xv", cells, type === "V" ? 5 : 10);
          else add("dot", cells, type === "WhiteDot" ? 1 : 2);
        }
        return;
      case "Lockout":
        if (cells.length < 2 || !Number.isInteger(+t.minDiff) || t.minDiff < 1 || t.minDiff >= n)
          gap("Lockout difference");
        add("lockout", cells, +t.minDiff);
        return;
      case "Whisper":
        if (board && !conditional && cells.length === 4 && cells[0] === cells[3])
          additional.push(whisperTriangle(cells, n, t.difference));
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
        if (n !== 9 || offset) gap("Entropy size");
        if (cells.length < 2) return true;
        if (cells.length < 3) add("entropy", cells);
        else for (let i = 2; i < cells.length; i++) add("entropy", cells.slice(i - 2, i + 1));
        return;
      case "GlobalEntropy":
      case "GlobalMod":
        if (board || n !== 9) gap("Band size");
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
        if (board || (!partition && regions.length >= n)) {
          const part = new Map();
          for (const g of regions) for (const i of g) part.set(i, g);
          const segments = [];
          for (const [j, i] of cells.entries()) {
            if (!j || part.get(i) !== part.get(cells[j - 1])) segments.push([]);
            segments.at(-1).push(t.cells[j]);
          }
          if (segments.length === 1) return true;
          return convert({ type: "EqualSum", segments });
        }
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
            if (left.length && right.length && (!offset || left.length === right.length)) {
              add("segmentSum", [...left, ...right], undefined, { cuts: [left.length] });
              continue;
            }
          }
          linear([...a, ...b], [...a.map(() => 1), ...b.map(() => -1)], 0);
        }
        return;
      }
      case "FullRankTies":
        if (conditional || !["none", "only-unclued"].includes(t.ties)) gap("Full Rank tie policy");
        if (t.ties === "none") add("noRankTies");
        return;
      case "FullRank":
        if (t.value < 1 || t.value > 4 * n) return false;
        add("fullRank", t.getCells(geo).map(index), t.value);
        return;
      case "Lunchbox":
        return lunch(cells, +t.sum);
      case "Sandwich":
      case "HiddenSkyscraper":
      case "Skyscraper":
      case "LittleKiller":
      case "XSum":
        if (type === "HiddenSkyscraper") {
          const value = slot(t.value);
          if (!Number.isInteger(value) || value < 1 || value > n) return false;
          const ray = t.getCells(geo).map(index);
          if (board) {
            if (conditional) gap("Conditional board hidden skyscraper");
            additional.push(hiddenSky(ray, value, false));
          } else add("hiddenSky", ray, value);
          return;
        }
        if (board && type === "XSum") {
          const ray = t.getCells(geo);
          if (t.value === 1) return fix(index(ray[0]), [slot(1)]);
          const choices = [];
          for (let d = 2; d <= Math.min(n + offset, ray.length, t.value); d++)
            choices.push({
              type: "And",
              constraints: [
                { type: "Given", cell: ray[0], values: [d] },
                { type: "Sum", cells: ray.slice(1, d), sum: t.value - d },
              ],
            });
          return convert({ type: "Or", constraints: choices });
        }
        if (board && type === "Skyscraper") {
          if (t.value <= 0 || t.value > n) return false;
          // State = highest symbol so far, then the visible count.
          return named(
            t.getCells(geo).map(index),
            generateMachine(
              {
                start: "0",
                next: `d<=s/20?s:s%20>=${t.value}?-1:d*20+s%20+1`,
                accept: `s%20==${t.value}`,
              },
              n,
            ),
          );
        }
        if (board && type === "Sandwich") return lunch(t.getCells(geo).map(index), +t.value);
        if (type === "Sandwich" && t.value > (n * (n + 1)) / 2 - 1 - n) return false;
        if (type === "XSum" && t.value > n * n) return false;
        add(
          { Sandwich: "sandwich", Skyscraper: "sky", LittleKiller: "little", XSum: "xsum" }[type],
          t.getCells(geo).map(index),
          t.value - offset * t.getCells(geo).length,
        );
        return;
      case "NumberedRoom": {
        if (board) gap("Board ray · NumberedRoom");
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
        if (t.values.some((d) => slot(d) < 1 || slot(d) > n)) return false;
        if (i % width === width - 1 || i + width + 1 >= gridLength) gap("Quad location");
        add("quad", [i, i + 1, i + width, i + width + 1], undefined, { numbers: t.values.map(slot) });
        return;
      }
      case "Indexing":
        if (board) {
          if (geo.gridType !== "Sudoku" || cells.some((i) => i >= gridLength)) gap("Board indexing");
          const vertical = t.indexType === "R";
          for (const i of cells) {
            const count = vertical ? height : width;
            const target = vertical ? Math.floor(i / width) : i % width;
            const step = vertical ? width : 1;
            if (target + 1 - offset > n) return false;
            const reachable = Math.min(n + offset, count);
            fix(
              i,
              range(reachable).map((j) => slot(j + 1)),
            );
            for (let j = 0; j < count; j++) {
              if (j === target) continue;
              const table = range(n).map((a) =>
                range(n).reduce(
                  (m, b) => ((a + offset === j) === (b + offset === target) ? m | (1 << b) : m),
                  0,
                ),
              );
              add("custom", [i, i + (j - target) * step], undefined, { table });
            }
          }
          return;
        }
        add(t.indexType === "R" ? "rowIndex" : "colIndex", cells);
        return;
      case "SameValues": {
        if (!Number.isInteger(+t.numSets) || +t.numSets < 1 || !cells.length || cells.length % +t.numSets)
          gap("Unequal SameValues sets");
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
            if (len !== right.length || len > 256) gap("Multiset size");
            if (!len) continue;
            if (len === 1) {
              add("palindrome", [index(left[0]), index(right[0])]);
              continue;
            }
            p.elements.push(
              linkedClue(
                "Same values",
                sameValueRule,
                [left.map(index), right.map(index)],
                "sameValues(A,B)",
                "",
                ["none", "none"],
              ),
            );
          }
        }
        if (start === p.elements.length) return true;
        return;
      }
      case "CountingCircles":
        if (cells.length === 1) return domain(cells[0], 1 << -offset);
        if (offset) for (const i of cells) domain(i, (1 << n) - 2);
        for (let d = 1; d <= n + offset; d++)
          named(
            cells,
            generateMachine(
              { start: "0", next: `d==${slot(d)}?s==${d}?-1:s+1:s`, accept: `s==0||s==${d}` },
              n,
            ),
          );
        return;
      case "SumLine": {
        if (new Set(cells).size !== cells.length || cells.length < (loop ? 3 : 2)) gap("Sum line path");
        if (!Number.isSafeInteger(+t.sum) || t.sum < 1) gap("Sum line total");
        if (board) {
          if (conditional) gap("Conditional board sum line");
          additional.push(sumLine(cells, +t.sum, !!loop, offset === -1));
          return;
        }
        const e = preset("ten", n);
        if (loop) e.recipe.shape = "loop";
        p.elements.push({ ...e, cells, value: +t.sum });
        return;
      }
      case "DutchFlatmates":
        if (n !== 9) gap("Flatmates size");
        p.elements.push(preset("flat", n));
        return;
      case "Windoku":
        if (board || n !== 9) gap("Windoku size");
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
  edges?.finish();
  try {
    if (board) return boardProblem(p, gridLength, houses, groups, additional, domains, footprints);
    if (groups.length) return namedDigits(p, groups, additional);
    return search ? checkExpandedRules(p) : validate(p);
  } catch (e) {
    gap("Document · " + e.message);
  }
}
