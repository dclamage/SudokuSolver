import type { Field } from "./fields.js";
import { writeSparse } from "./puzzlink-codec.js";
import { loneQuestion, parseTapa, printedTapa, tapaBase, tapaDigits } from "./tapa.js";

// Single digits are literal. Multi-run groups use a two-character base-36
// code. Zero inside a group is a question mark, unlike a standalone zero.
const groups = [
  { length: 2, base: 6, start: 360, end: 396 },
  { length: 3, base: 4, start: 396, end: 460 },
  { length: 4, base: 2, start: 460, end: 476 },
];

export function readTapa(body: string, size: number) {
  const clues = new Array<number>(size).fill(0);
  const order = new Array<string>(size).fill("");
  let i = 0;
  for (let k = 0; k < body.length; k++) {
    const c = body[k];
    if (i >= size) throw Error("Extra data after the last Tapa clue.");
    if (c >= "g" && c <= "z") {
      i += parseInt(c, 36) - 15;
      if (i > size) throw Error("A Tapa blank run goes past the last cell.");
      continue;
    }
    let text = c === "." ? "?" : c === "9" ? "1111" : c;
    if (c >= "a" && c <= "f") {
      const pair = body.slice(k, k + 2);
      if (!/^[a-f][0-9a-z]$/.test(pair)) throw Error("Incomplete Tapa group.");
      k++;
      const code = parseInt(pair, 36);
      const group = groups.find((g) => code >= g.start && code < g.end);
      if (!group) throw Error("Unknown Tapa group.");
      text = (code - group.start).toString(group.base).padStart(group.length, "0").replaceAll("0", "?");
    }
    const v = parseTapa(text);
    if (v === undefined) throw Error(`The Tapa group at cell ${i + 1} cannot fit in eight neighbors.`);
    clues[i] = v;
    if (tapaDigits(v) !== text) order[i] = text;
    i++;
  }
  if (i !== size) throw Error(`The link ends after ${i} of ${size} cells.`);
  return { clues, emptyWildcard: true, ...(order.some(Boolean) ? { printOrder: order } : {}) };
}

export function writeTapa(f: Field & { kind: "tapa" }) {
  if (!f.emptyWildcard && f.clues.includes(loneQuestion))
    throw Error("A lone ? can mean zero on puzz.link. Enable that option in the Tapa editor first.");
  return writeSparse(
    f.clues.length,
    20,
    (i) => {
      if (!f.clues[i]) return "";
      if (f.clues[i] < tapaBase) throw Error("The player would omit fixed Tapa shading.");
      const text = printedTapa(f, i);
      if (text.length === 1) return text === "?" ? "." : text;
      if (text === "1111") return "9";
      const group = groups[text.length - 2];
      return (group.start + parseInt(text.replaceAll("?", "0"), group.base)).toString(36);
    },
    () => 0,
  );
}
