import {
  type ElementSpec,
  type Puzzle,
  blank,
  validate,
  physical,
  globals,
  groupCells,
  leaves,
  range,
  nameOf,
  outside,
} from "./model.js";
import { newField } from "./fields.js";
import { emptyRoute } from "./route.js";
import { type Edge, isStamp, isGlobal, needsValue, outsideRecipe } from "./recipe.js";

export interface Parameter {
  leaf: number;
  name: string;
}
export interface Definition {
  id: string;
  revision: number;
  name: string;
  size: number;
  rule: ElementSpec;
  parameters: Parameter[];
}
export interface Pack {
  format: "sudoform-rules";
  version: 1;
  rules: Definition[];
}
export const libraryKey = "sudoform.rule-library.v1";
export const packLimit = 2_000_000;
export const emptyPack = (): Pack => ({ format: "sudoform-rules", version: 1, rules: [] });

export function placement(e: ElementSpec) {
  if (e.linked) return "stamp";
  if (e.group) return e.group.shared ? "line" : "stamp";
  if (isStamp(e.recipe)) return "edges";
  if (globals.includes(e.kind) || isGlobal(e.recipe) || e.shading) return "global";
  if (outside.includes(e.kind) || outsideRecipe(e.recipe)) return "outside";
  return "draw";
}
export function parameterSlots(rule: ElementSpec) {
  return leaves([rule]).flatMap((e, leaf) =>
    e.value !== undefined &&
    ([
      "sum",
      "killer",
      "tomtom",
      "rellik",
      "difference",
      "ratio",
      "whispers",
      "lockout",
      "lunchbox",
      "sandwich",
      "hiddenSky",
      "sky",
      "fullRank",
      "xsum",
      "little",
      "distance",
    ].includes(e.kind) ||
      (e.recipe && needsValue(e.recipe)))
      ? [{ leaf, label: nameOf(e), value: e.value }]
      : [],
  );
}

export function parameters(d: Definition) {
  const values = leaves([d.rule]);
  return [...new Set(d.parameters.map((x) => x.name))].map((name) => ({
    name,
    value: values[d.parameters.find((x) => x.name === name)!.leaf].value!,
  }));
}

// A portable definition carries its input types, not a copy of the source puzzle.
// Supply temporary domains while checking the pack, then check actual layers on placement.
function validateRule(n: number, e: ElementSpec) {
  const p = blank(n);
  const inputs = leaves([e]).flatMap((r) => r.linked?.inputs ?? []);
  if (inputs.some((i) => i.read === "field")) p.field = newField(n, "yin", true);
  if (inputs.some((i) => i.read === "visit" || i.read === "step"))
    p.route = { ...emptyRoute(n, "loop", true), diagonal: true };
  return validate({ ...p, elements: [e] }).elements[0];
}

export function instantiate(d: Definition, args = new Map<string, number>()) {
  const rule = structuredClone(d.rule);
  const children = leaves([rule]);
  for (const { name, leaf } of d.parameters) if (args.has(name)) children[leaf].value = args.get(name);
  rule.library = { id: d.id, revision: d.revision, name: d.name };
  if (isStamp(rule.recipe)) rule.marks = [];
  return validateRule(d.size, rule);
}

export function makeDefinition(
  p: Puzzle,
  e: ElementSpec,
  name: string,
  id: string,
  revision = 1,
  parameters: Parameter[] = [],
): Definition {
  const rule = structuredClone(e);
  delete rule.library;
  if (isStamp(rule.recipe)) rule.marks = [];
  const d = { id, revision, name: name.trim(), size: p.n, rule, parameters };
  validateDefinition(d);
  return d;
}

function validateDefinition(d: Definition) {
  if (
    !d ||
    typeof d.id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(d.id) ||
    !Number.isSafeInteger(d.revision) ||
    d.revision < 1 ||
    typeof d.name !== "string" ||
    !d.name.trim() ||
    d.name.length > 80 ||
    !Number.isInteger(d.size) ||
    d.size < 4 ||
    d.size > 16 ||
    !d.rule ||
    !physical(d.rule.kind) ||
    !Array.isArray(d.parameters) ||
    d.parameters.length > 64
  )
    throw Error("Invalid rule definition. Check its name, version and grid size.");
  validateRule(d.size, d.rule);
  const slots = parameterSlots(d.rule);
  const used = new Set<number>();
  const defaults = new Map<string, number>();
  for (const x of d.parameters) {
    const slot = slots.find((s) => s.leaf === x?.leaf);
    if (!slot || used.has(x.leaf) || typeof x.name !== "string" || !x.name.trim() || x.name.length > 40)
      throw Error("Choose one name per adjustable value.");
    if (defaults.has(x.name) && defaults.get(x.name) !== slot.value)
      throw Error("Linked values need the same initial number.");
    used.add(x.leaf);
    defaults.set(x.name, slot.value);
  }
}
export function parsePack(text: string): Pack {
  if (text.length > packLimit || new TextEncoder().encode(text).length > packLimit)
    throw Error("A rule pack can be at most 2 MB.");
  const pack = JSON.parse(text);
  if (
    pack?.format !== "sudoform-rules" ||
    pack.version !== 1 ||
    !Array.isArray(pack.rules) ||
    pack.rules.length > 256
  )
    throw Error("Choose a Pencilshire rule pack with at most 256 versions.");
  const seen = new Set<string>();
  for (const d of pack.rules) {
    validateDefinition(d);
    const key = d.id + ":" + d.revision;
    if (seen.has(key)) throw Error("Duplicate rule version in this file.");
    seen.add(key);
  }
  return { ...emptyPack(), rules: pack.rules };
}

export function mergePack(old: Pack, add: Definition[]): Pack {
  const rules = old.rules.slice();
  for (const d of add) {
    const same = rules.find((x) => x.id === d.id && x.revision === d.revision);
    if (!same) rules.unshift(d);
    else if (JSON.stringify(same) !== JSON.stringify(d))
      throw Error("Different contents for the same version of " + d.name + ". Existing rules are unchanged.");
  }
  return parsePack(JSON.stringify({ ...emptyPack(), rules }));
}
export function latest(pack: Pack, size: number) {
  const newest = new Map<string, Definition>();
  for (const d of pack.rules)
    if (d.size === size && (newest.get(d.id)?.revision ?? 0) < d.revision) newest.set(d.id, d);
  return [...newest.values()];
}
export function readLibrary() {
  const text = localStorage.getItem(libraryKey);
  return text ? parsePack(text) : emptyPack();
}
export function writeLibrary(previous: Pack, next: Pack) {
  if (JSON.stringify(previous) !== JSON.stringify(readLibrary()))
    throw Error("This library changed in another tab. Reopen it to refresh.");
  const data = JSON.stringify(next);
  parsePack(data);
  localStorage.setItem(libraryKey, data);
}

// Independent paths keep their relative shape when used as one stamp.
// Transform geometry only. Digits, orientation along paths and formulas
// stay attached to the corresponding cells.
export function stampAt(
  rule: ElementSpec,
  n: number,
  anchor: number,
  turns = 0,
  mirror = false,
): ElementSpec {
  if (!rule.cells.length) return structuredClone(rule);
  const first = rule.cells[0];
  function move(i: number) {
    let x = ((i % n) - (first % n)) * (mirror ? -1 : 1),
      y = Math.floor(i / n) - Math.floor(first / n);
    for (let j = 0; j < turns; j++) [x, y] = [-y, x];
    x += anchor % n;
    y += Math.floor(anchor / n);
    if (x < 0 || y < 0 || x >= n || y >= n)
      throw Error("This stamp crosses the edge. Pick a different anchor or rotate it.");
    return y * n + x;
  }
  function shift(e: ElementSpec) {
    if (e.group) {
      e.group.children.forEach(shift);
      e.cells = groupCells(e.group.children);
      return;
    }
    e.cells = e.cells.map(move);
    if (e.marks) e.marks = e.marks.map((pair) => pair.map(move).sort((a, b) => a - b) as Edge);
    if (e.shading) {
      const clues = range(n * n).map(() => 0);
      e.shading.clues.forEach((v, i) => {
        if (v) clues[move(i)] = v;
      });
      e.shading.clues = clues;
    }
  }
  const copy = structuredClone(rule);
  shift(copy);
  return validateRule(n, copy);
}
