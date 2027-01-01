// A rotation or reflection of a piece uses the same inventory entry.
export const tetrominoes = ["I4", "L4", "O4", "S4", "T4"];
export const pentominoes = [..."FILNPTUVWXYZ"].map((letter) => letter + "5");
const patterns = new Map(
  Object.entries({
    L3: "##/#.",
    L4: "#./#./##",
    O4: "##/##",
    S4: ".##/##.",
    T4: "###/.#.",
    F5: ".##/##./.#.",
    L5: "#./#./#./##",
    N5: "##../.###",
    P5: "##/##/#.",
    T5: "###/.#./.#.",
    U5: "#.#/###",
    V5: "#../#../###",
    W5: "#../##./.##",
    X5: ".#./###/.#.",
    Y5: ".#../####",
    Z5: "##./.#./.##",
  }),
);
for (let i = 1; i <= 16; i++) patterns.set("I" + i, "#".repeat(i));

export function piecePattern(name: string) {
  if (name.startsWith("@") && identifyPiece(name.slice(1)) === name) return name.slice(1);
  return patterns.get(name);
}
export function pieceSize(name: string) {
  return name.startsWith("@") ? name.split("#").length - 1 : Number(name.slice(1));
}
export function defaultFleet(n: number) {
  const max = n >= 9 ? 4 : n >= 6 ? 3 : 2;
  const ships: string[] = [];
  for (let k = max; k > 0; k--) for (let j = max; j >= k; j--) ships.push("I" + k);
  return ships;
}
export const partNames = [
  "Erase",
  "Ship",
  "Water",
  "Submarine",
  "Left end",
  "Top end",
  "Right end",
  "Bottom end",
  "Middle",
];
export const partMarks = ["", "●", "≈", "⬤", "◀", "▲", "▶", "▼", "■"];
export function shipPart(n: number, i: number, occupied: (j: number) => boolean) {
  const left = i % n > 0 && occupied(i - 1),
    up = i >= n && occupied(i - n),
    right = i % n < n - 1 && occupied(i + 1),
    down = i + n < n * n && occupied(i + n);
  if ((left && right) || (up && down)) return 8;
  return right ? 4 : down ? 5 : left ? 6 : up ? 7 : 3;
}

function orientations(design: string) {
  const cells: number[][] = [];

  design.split("/").forEach((row, y) =>
    [...row].forEach((v, x) => {
      if (v === "#") cells.push([x, y]);
    }),
  );
  const result = new Map<string, number[][]>();
  for (let flip = 0; flip < 2; flip++) {
    for (let t = 0; t < 4; t++) {
      const x = Math.min(...cells.map((c) => c[0])),
        y = Math.min(...cells.map((c) => c[1]));
      const points = cells.map(([u, v]) => [u - x, v - y]).sort(([a, b], [c, d]) => b - d || a - c);
      result.set(points.join(), points);
      for (const c of cells) [c[0], c[1]] = [c[1], -c[0]];
    }
    for (const c of cells) c[0] = -c[0];
  }
  return result.values();
}

function signature(design: string) {
  let key = "";
  for (const points of orientations(design)) {
    const rows = Array.from({ length: 1 + Math.max(...points.map((c) => c[1])) }, () => "");
    for (const [x, y] of points) rows[y] = rows[y].padEnd(x, ".") + "#";
    const id = rows.join("/");
    if (!key || id < key) key = id;
  }
  return key;
}
let names: Map<string, string> | undefined;
export function identifyPiece(design: string) {
  if (design.length > 271 || !/^[.#]+(\/[.#]+)*$/.test(design)) return;
  const rows = design.split("/");
  if (rows.length > 16 || rows.some((r) => r.length > 16)) return;
  const occupied = new Set<number>();
  rows.forEach((row, j) =>
    [...row].forEach((v, i) => {
      if (v === "#") occupied.add(j * 18 + i);
    }),
  );
  if (!occupied.size || occupied.size > 16) return;
  const reached = new Set([occupied.values().next().value!]);
  for (const i of reached)
    for (const k of [i - 1, i + 1, i - 18, i + 18]) if (occupied.has(k)) reached.add(k);
  if (reached.size !== occupied.size) return;
  names ??= new Map([...patterns].map(([name, form]) => [signature(form), name]));
  const key = signature(design);
  return names.get(key) ?? "@" + key;
}

export interface Placement {
  body: number[];
  border: number[];
}

export function placements(n: number, name: string, sea: boolean, clues: number[], offset = 0) {
  const result: Placement[] = [];
  for (const form of orientations(piecePattern(name)!)) {
    const width = 1 + Math.max(...form.map((c) => c[0])),
      height = 1 + Math.max(...form.map((c) => c[1]));
    const parts = sea
      ? form.map(([x, y]) => shipPart(n, y * n + x, (i) => form.some(([a, b]) => i === b * n + a)))
      : [];
    for (let y = 0; y <= n - height; y++)
      next: for (let x = 0; x <= n - width; x++) {
        const body = form.map(([u, v]) => (v + y) * n + u + x);
        for (let k = 0; k < body.length; k++) {
          const clue = clues[body[k]];
          if (clue === 2 || (clue > 2 && clue !== parts[k])) continue next;
        }
        const border = new Set<number>();
        for (const i of body) {
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              if (!sea && dr && dc) continue;
              const j = i + dr * n + dc;
              if (j < 0 || j >= n * n || (i % n) + dc < 0 || (i % n) + dc >= n || body.includes(j)) continue;
              if (clues[j] && clues[j] !== 2) continue next;
              border.add(j + offset);
            }
        }
        result.push({ body: body.map((i) => i + offset), border: [...border] });
      }
  }
  return result;
}
