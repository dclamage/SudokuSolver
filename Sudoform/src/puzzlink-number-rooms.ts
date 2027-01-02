import { checkGrid, framedGrid, type CustomGrid } from "./custom-grid.js";
import { roomStyle, roomStyles } from "./number-rooms.js";
import { readBorders, writeBorders } from "./puzzlink-rooms.js";
import { absent, readNumbers, writeNumbers, writeLink, type PlayerLink } from "./puzzlink-codec.js";

export function readNumberRooms(input: PlayerLink, id: "cojun" | "ripple" | "meander") {
  const { width, height, body, flag } = input;
  if (flag) throw Error("Unsupported number room option.");
  const { labels, groups, cursor } = readBorders(body, width, height);
  const digits = readNumbers(body.slice(cursor), width * height);
  if (cursor + digits.cursor !== body.length) throw Error("Unexpected data after the room digits.");
  const grid = framedGrid("rooms", width, height);
  const { apart, order, name } = roomStyles[id];
  grid.rooms = { apart, order, areas: labels };
  grid.title = `${name} · ${width}×${height}`;
  grid.puzzLinkSource = writeLink(input);
  const g = checkGrid(grid);
  for (const [i, v] of digits.values.entries()) {
    if (v === absent) continue;
    if (v < 1 || v > groups[labels[i]].length)
      throw Error(`Choose a digit from 1 to ${groups[labels[i]].length} at ${g.name(g.active[i])}.`);
    grid.givens[g.active[i]] = v;
  }
  return { kind: "grid" as const, name, width, height, clues: Object.keys(grid.givens).length, grid };
}
export function writeNumberRooms(grid: CustomGrid) {
  const g = checkGrid(grid);
  const id = roomStyle(grid.rooms!);
  if (!id || id === "suguru")
    throw Error("Choose the Cojun, Ripple Effect or Meander rules to make a player link.");
  if (grid.clues.length) throw Error("The player cannot include additional drawn clues.");
  const { width, height, rooms } = g;
  const digits = g.active.map((key, i) => {
    const d = grid.givens[key];
    if (d > rooms!.groups[rooms!.labels[i]].length)
      throw Error(`The digit at ${g.name(key)} exceeds the room size.`);
    return d || absent;
  });
  return writeLink({
    id,
    width,
    height,
    body: writeBorders(width, height, rooms!.labels) + writeNumbers(digits),
    flag: "",
  });
}
