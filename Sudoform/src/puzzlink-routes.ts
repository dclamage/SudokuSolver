import { blank, validate, type Puzzle } from "./model.js";
import { emptyRoute, pairLimit } from "./route.js";
import { absent, readNumbers, writeNumbers, writeLink, type PlayerLink } from "./puzzlink-codec.js";

const routeNames = { simpleloop: "Simple Loop", numlin: "Numberlink", arukone: "Arukone" };
type RouteGenre = keyof typeof routeNames;

function blocks(body: string, length: number) {
  const cells = new Array<number>(length).fill(0);
  if (!body || body === "/") return cells;
  if (body.length !== Math.ceil(length / 5) || !/^[0-9a-v]+$/.test(body))
    throw Error("This Simple Loop block map is incomplete or invalid.");
  let index = 0;
  for (const code of body) {
    const bits = parseInt(code, 32);
    for (let mask = 16; mask; mask >>= 1, index++) {
      if (!(bits & mask)) continue;
      if (index >= length) throw Error("Unexpected blocks beyond the grid.");
      cells[index] = 2;
    }
  }
  return cells;
}

function checkOpen(cells: number[]) {
  // The player accepts an empty drawing when every cell is blocked.
  if (cells.every((v) => v === 2)) throw Error("Leave at least one unblocked cell in Simple Loop.");
}

export function readRouteLink(input: PlayerLink, id: RouteGenre) {
  const { width: n, height, flag, body } = input;
  if (flag && !(id === "arukone" && flag === "e")) throw Error("Unsupported route option.");
  if (n !== height || n < 4 || n > 16) throw Error("Choose a square grid with 4 to 16 cells per side.");
  const name = routeNames[id];
  const q = blank(n);
  q.title = `${name} · ${n}×${n}`;
  q.houses = { rows: false, columns: false, regions: false };
  q.regions.fill(0);
  const r = (q.route = emptyRoute(n, id === "simpleloop" ? "loop" : "flow"));
  let clues = 0;
  if (id === "simpleloop") {
    r.cover = "open";
    r.cells = blocks(body, n * n);
    checkOpen(r.cells);
    clues = r.cells.filter(Boolean).length;
  } else {
    const { values, cursor } = readNumbers(body, n * n);
    if (cursor !== body.length) throw Error("Unexpected data after the endpoints.");
    r.cover = id === "numlin" || flag === "e" ? "some" : "all";
    if (id === "numlin") r.numbered = true;
    r.marks = values.map((v) => {
      if (v === absent) return 0;
      if (v < 1 || v > pairLimit(r))
        throw Error(r.numbered ? "Use paired numbers from 1 to 999." : "Use paired letters A–Z or a–z.");
      clues++;
      return v;
    });
  }
  q.puzzLinkSource = body === "/" ? writeLink({ ...input, body: "" }) + "/" : writeLink(input);
  return { kind: "puzzle" as const, puzzle: validate(q), name, width: n, height: n, clues };
}

export function writeRouteLink(q: Puzzle) {
  const { n } = q,
    r = q.route!;
  if (q.field || r.digits || q.fill || new Set(q.regions).size !== 1)
    throw Error("The player needs a standalone route without digits, extra regions or shading.");
  if (
    r.diagonal ||
    r.induced ||
    r.flexible ||
    r.portals?.length ||
    r.doors?.length ||
    r.stops?.length ||
    r.walls.length ||
    r.links.length ||
    r.blocked.length ||
    r.grapes?.length
  )
    throw Error("The link would omit extra route rules or fixed steps.");
  const link = (id: RouteGenre, body: string, flag = "") =>
    writeLink({ id, width: n, height: n, flag, body });
  if (r.kind === "loop" && (r.cover === "open" || r.cover === "all")) {
    if (r.marks.some(Boolean) || r.cells.includes(1) || (r.cover === "all" && r.cells.includes(2)))
      throw Error("Simple Loop needs only blocks and coverage of all unblocked cells.");
    checkOpen(r.cells);
    if (!r.cells.includes(2)) return link("simpleloop", "") + "/";
    let body = "";
    for (let i = 0; i < r.cells.length; i += 5) {
      let bits = 0;
      for (let j = 0; j < 5; j++) if (r.cells[i + j] === 2) bits |= 16 >> j;
      body += bits.toString(32);
    }
    return link("simpleloop", body);
  }
  if (r.kind !== "flow" || r.cells.some(Boolean))
    throw Error("Choose Simple Loop or Flow with paired endpoints only.");
  if (r.numbered && r.cover !== "some")
    throw Error("Choose Partial coverage for Numberlink or use letters for Arukone.");
  const body = writeNumbers(r.marks.map((v) => v || absent));
  return r.numbered ? link("numlin", body) : link("arukone", body, r.cover === "some" ? "e" : "");
}
