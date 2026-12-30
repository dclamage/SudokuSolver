import { join } from "node:path";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Profile the actual trees. A single mapping tag can stand for many rules.
export async function profile(index, upstream, rows) {
  globalThis.self = globalThis;
  self.VERSION_PARAM = "";
  const load = (file) => import(pathToFileURL(join(upstream, "js", file)));
  const { SudokuParser } = await load("sudoku_parser.js");
  const { NFASerializer } = await load("nfa_builder.js");
  const states = new Map();
  const stats = { encoded: 0, or: 0, wide: 0, nonlocal: 0, andInOr: 0, depth: {}, children: {} };
  for (const row of rows) {
    if (!row.iss_size) continue;
    const raw = readFileSync(join(index, "data", "puzzles", row.puzzle_id, "puzzle.iss"), "utf8");
    const p = SudokuParser.parseText(raw),
      geo = p.getGeometry();
    geo.addVarCellsForConstraints(p.constraints);
    const flags = new Set(),
      children = new Set();
    let deepest = 0;
    function walk(c, depth) {
      if (c.type === "And" || c.type === "Or") deepest = Math.max(deepest, ++depth);
      if (c.type === "Or") {
        flags.add("or");
        if (c.constraints.length > 2) flags.add("wide");
        const ids = new Set();
        for (const child of c.constraints) {
          children.add(child.type);
          if (child.type === "And") flags.add("andInOr");
          for (const id of child.getCells(geo)) ids.add(id);
        }
        if (ids.size > 2) flags.add("nonlocal");
      }
      if (c.type === "NFA" && !states.has(c.encodedNFA))
        states.set(c.encodedNFA, NFASerializer.deserialize(c.encodedNFA).numStates());
      for (const part of c.constraints ?? []) walk(part, depth);
    }
    p.constraints.forEach((c) => walk(c, 0));
    stats.encoded++;
    stats.depth[deepest] = (stats.depth[deepest] ?? 0) + 1;
    for (const name of flags) stats[name]++;
    for (const name of children) stats.children[name] = (stats.children[name] ?? 0) + 1;
  }
  stats.machines = states.size;
  stats.withinStateLimit = [...states.values()].filter((x) => x <= 128).length;
  return stats;
}
