// Penpa+ square solve links. Only the question, active mask and optional
// answer check are read. A link is never fetched or stored on a puzzle.
// Format reference: https://github.com/opt-pan/penpa-edit/blob/72bb5d75c6e9c2deb4281ca20dc321b6e130204b/docs/js/class_p.js
const tokens: Record<string, string> = {
  "9": "qa",
  Q: "pu_q",
  A: "pu_a",
  G: "grid",
  M: "edit_mode",
  S: "surface",
  L: "line",
  E: "lineE",
  W: "wall",
  C: "cage",
  N: "number",
  Y: "symbol",
  P: "special",
  B: "board",
  R: "command_redo",
  U: "command_undo",
  "8": "command_replay",
  "1": "numberS",
  F: "freeline",
  "2": "freelineE",
  T: "thermo",
  "3": "arrows",
  D: "direction",
  "0": "squareframe",
  "5": "polygon",
  "4": "deletelineE",
  "6": "killercages",
  "7": "nobulbthermo",
  _: "__a",
};

export const penpaLimit = 512 * 1024;
async function unpack(value: string) {
  if (typeof DecompressionStream === "undefined")
    throw Error("This browser cannot open compressed Penpa links.");
  try {
    const bytes = Uint8Array.from(atob(value.replace(/ /g, "+")), (s) => s.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const reader = stream.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let length = 0,
      result = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return result + decoder.decode();
      length += value.length;
      if (length > 1024 * 1024) {
        await reader.cancel();
        throw Error();
      }
      result += decoder.decode(value, { stream: true });
    }
  } catch {
    throw Error("Could not unpack this Penpa link. Paste the full URL from the browser address bar.");
  }
}

function drawing(line: string) {
  // Only decode tokens outside quoted text, so a literal label stays intact.
  return json(
    line.replace(/"(?:[^"\\]|\\.)*"|z[0-9A-Z_]/g, (part) => {
      if (part[0] !== "z") return part;
      if (part === "zO") return "null";
      return Object.hasOwn(tokens, part[1]) ? JSON.stringify(tokens[part[1]]) : part;
    }),
  );
}
function json(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw Error("Unrecognized Penpa data. Use a direct Penpa+ solve link.");
  }
}
export function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
function mask(header: string[], line: string) {
  const width = Number(header[1]),
    height = Number(header[2]);
  const stride = width + 4,
    plane = stride * (height + 4);
  if (header[0] !== "square" || ![width, height].every((v) => Number.isInteger(v) && v >= 4 && v <= 64))
    throw Error("Use a square Penpa board with an active area from 4×4 through 16×16.");
  const deltas = json(line);
  if (
    !Array.isArray(deltas) ||
    deltas.length < 16 ||
    deltas.length > 256 ||
    !deltas.every(Number.isSafeInteger)
  )
    throw Error("The link needs a complete 4×4 through 16×16 grid.");
  const n = Math.sqrt(deltas.length);
  const ids = new Set<number>();
  let index = 0,
    left = width + 2,
    top = height + 2;
  for (const step of deltas) {
    index += step;
    const x = index % stride,
      y = Math.floor(index / stride);
    if (x < 2 || x >= width + 2 || y < 2 || y >= height + 2)
      throw Error("A cell is outside the Penpa canvas.");
    ids.add(index);
    left = Math.min(x, left);
    top = Math.min(y, top);
  }
  const origin = top * stride + left;
  function cell(id: number) {
    const x = (id % stride) - left,
      y = Math.floor(id / stride) - top;
    return Number.isInteger(id) && x >= 0 && y >= 0 && x < n && y < n ? y * n + x : -1;
  }
  if (!Number.isInteger(n) || ids.size !== deltas.length || [...ids].some((id) => cell(id) < 0))
    throw Error("This importer needs a complete square grid with no holes or duplicate cells.");
  if (Number(header[4]) !== 0 || header[5] !== "1" || header[6] !== "1")
    throw Error("Use an unrotated, unreflected Penpa link.");
  return { n, cell, stride, plane, origin };
}
export async function penpaData(source: string) {
  if (!source.trim() || source.length > penpaLimit)
    throw Error("Paste one direct Penpa+ solve link up to 512 KB.");
  let url: URL;
  try {
    url = new URL(source.trim());
  } catch {
    throw Error("Paste the full Penpa+ link, including https://.");
  }
  const fragment = new URLSearchParams(url.hash.slice(1).replace(/^\?/, ""));
  const params = fragment.has("p") ? fragment : url.searchParams;
  const p = params.get("p");
  if (
    !/^https?:$/.test(url.protocol) ||
    !p ||
    params.getAll("p").length !== 1 ||
    params.getAll("a").length > 1
  )
    throw Error("Paste a direct Penpa+ link containing the puzzle. Open short links first.");
  const lines = (await unpack(p)).split(/\r?\n/);
  const header = lines[0].split(",");
  const grid = mask(header, lines[5]);
  const q = drawing(lines[3]);
  if (!record(q)) throw Error("No question layer found in this link.");
  const text = (key: string) =>
    header
      .find((s) => s.startsWith(key + ":"))
      ?.slice(key.length + 1)
      .trim()
      .replaceAll("%2C", ",") ?? "";
  const instructions = header[15]?.startsWith("Title:")
    ? (header[18] ?? "")
        .replaceAll("%2D", "\n")
        .replaceAll("%2C", ",")
        .replaceAll("%2E", "&")
        .replaceAll("%2F", "=")
    : "";
  const a = params.get("a");
  return {
    ...grid,
    q,
    instructions,
    title: text("Title"),
    author: text("Author"),
    answer: a ? json(await unpack(a)) : undefined,
  };
}
export type PenpaData = Awaited<ReturnType<typeof penpaData>>;
