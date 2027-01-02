// puzz.link uses the query itself as positional data. A form parser would
// translate '+' to a space and could unescape literal % markers in numbers.
export const linkLimit = 16384;
export function validPlayerSource(value: unknown) {
  return (
    typeof value === "string" &&
    value.length <= linkLimit &&
    /^https:\/\/puzz\.link\/p\?[a-z0-9_-]+\/[a-zA-Z0-9.\/+@$=*%_-]+$/.test(value)
  );
}
export interface PlayerLink {
  id: string;
  width: number;
  height: number;
  body: string;
  flag: string;
}

export function playerLink(input: string): PlayerLink {
  if (typeof input !== "string" || input.length > linkLimit)
    throw Error("Paste one direct player link of at most 16,384 characters.");
  const raw = input.trim();
  if (/^(?:[^?]*\?)?(?:type=\w+&)?pzprv[\d.]*[/%]/i.test(raw))
    throw Error("This is a saved player file. Use its puzzle URL without play progress.");
  const prefix = /^(?:https?:\/\/)?(?:puzz\.link\/p(?:\.html)?|pzv\.jp\/p\.html)\?/i.exec(raw);
  if (!prefix) throw Error("Paste a direct puzz.link player URL beginning with https://puzz.link/p?");
  const query = raw.slice(prefix[0].length);
  if (/[^!-~]|[&#?]/.test(query))
    throw Error("Paste only the player URL, without extra parameters or a fragment.");
  const parts = query.split("/");
  const id = parts.shift()!.replace(/_(edit|play)$/, "");
  if (!/^[a-z0-9_-]{1,48}$/.test(id)) throw Error("The link needs a puzzle type.");
  if (parts[0]?.startsWith("v:")) throw Error("This link uses a rule variant that is not supported.");
  const flag = parts[0] && !/^\d+$/.test(parts[0]) ? parts.shift()! : "";
  if (flag && !/^[a-zA-Z]+$/.test(flag)) throw Error("Invalid player flags or dimensions.");
  const dimension = () => {
    const raw = parts.shift();
    if (!raw || !/^\d{1,3}$/.test(raw) || Number(raw) < 1) throw Error("Use a positive width and height.");
    return Number(raw);
  };
  const width = dimension(),
    height = dimension();
  if (parts.at(-1) === "") parts.pop();
  return { id, width, height, flag, body: parts.join("/") };
}

export function writeLink({ id, width, height, body, flag }: PlayerLink) {
  return (
    "https://puzz.link/p?" +
    [id, ...(flag ? [flag] : []), width, height, body].join("/") +
    (/[^a-z0-9]$/i.test(body) ? "/" : "")
  );
}

export const absent = -1,
  question = -2;
const formats = [
  ["-", 2, 0],
  ["+", 3, 0],
  ["=", 3, 4096],
  ["@", 3, 8192],
  ["*", 4, 12240],
  ["$", 5, 77776],
] as const;
const validLength = (n: number) => {
  if (!Number.isSafeInteger(n) || n < 1 || n > 4096) throw Error("This number list is too large.");
};

// Return the next position for genres that follow their numbers with
// another encoded section. Only the outer codec may accept trailing data.
export function readNumbers(body: string, length: number) {
  validLength(length);
  const values: number[] = [];
  let cursor = 0;
  while (values.length < length) {
    const c = body[cursor++];
    if (!c) throw Error(`The link ends after ${values.length} of ${length} positions.`);
    if (c >= "g" && c <= "z") {
      const skip = c.charCodeAt(0) - 102;
      if (values.length + skip > length) throw Error("A blank run goes past the last position.");
      for (let i = 0; i < skip; i++) values.push(absent);
    } else if (c === ".") values.push(question);
    else if (/^[0-9a-f]$/.test(c)) values.push(parseInt(c, 16));
    else {
      const format = formats.find(([prefix]) => prefix === (c === "%" ? "@" : c));
      if (!format) throw Error(`Unexpected number code at character ${cursor}.`);
      const [, digits, base] = format;
      const hex = body.slice(cursor, cursor + digits);
      if (hex.length !== digits || !/^[0-9a-f]+$/i.test(hex))
        throw Error(`Invalid extended number at character ${cursor}.`);
      values.push(base + parseInt(hex, 16));
      cursor += digits;
    }
  }
  return { values, cursor };
}
export function writeNumbers(values: number[]) {
  validLength(values.length);
  let result = "",
    run = 0;
  function flush() {
    if (run) result += String.fromCharCode(102 + run);
    run = 0;
  }
  for (const v of values) {
    if (v === absent) {
      if (++run === 20) flush();
      continue;
    }
    flush();
    if (v === question) {
      result += ".";
      continue;
    }
    if (!Number.isInteger(v) || v < 0 || v > 1126351) throw Error("Number outside the player range.");
    if (v < 16) result += v.toString(16);
    else {
      const [prefix, width, base] =
        formats[v < 256 ? 0 : v < 4096 ? 1 : v < 8192 ? 2 : v < 12240 ? 3 : v < 77776 ? 4 : 5];
      result += prefix + (v - base).toString(16).padStart(width, "0");
    }
  }
  flush();
  return result;
}

// Slitherlink cells and Creek vertices use the same run format. A clue
// may absorb two implicit blanks, including after the final position.
export function readCounts(body: string, size: number) {
  validLength(size);
  const values = new Array<number>(size).fill(absent);
  let i = 0;
  for (const c of body) {
    if (i >= size) throw Error("Extra data after the last count.");
    if (c >= "g" && c <= "z") {
      i += parseInt(c, 36) - 15;
      if (i > size) throw Error("A blank run goes past the last position.");
    } else if (c === ".") {
      throw Error(`The question mark at position ${i + 1} needs an unnumbered clue.`);
    } else {
      if (!/^[0-9a-e]$/.test(c)) throw Error("Invalid count code.");
      const n = parseInt(c, 16);
      values[i] = n % 5;
      i += 1 + Math.floor(n / 5);
    }
  }
  if (i < size) throw Error(`The link ends after ${i} of ${size} positions.`);
  return values;
}

export function writeSparse(
  size: number,
  maxRun: number,
  clue: (i: number) => string,
  skip: (i: number) => number,
) {
  let run = 0,
    result = "";
  for (let i = 0; i < size; i++) {
    const text = clue(i);
    if (!text) run++;
    if (run && (text || run === maxRun || i === size - 1)) {
      result += String.fromCharCode(122 - maxRun + run);
      run = 0;
    }
    if (text) {
      result += text;
      i += skip(i);
    }
  }
  return result;
}

export function writeCounts(values: number[]) {
  validLength(values.length);
  if (!values.every((v) => Number.isInteger(v) && v >= absent && v <= 4))
    throw Error("Use a count from 0 to 4.");
  const step = (i: number) => (values[i + 1] >= 0 ? 0 : values[i + 2] >= 0 ? 1 : 2);
  return writeSparse(
    values.length,
    20,
    (i) => (values[i] === absent ? "" : (values[i] + step(i) * 5).toString(16)),
    step,
  );
}

// Three marks per base-27 character. Masyu and Yin-Yang use cells,
// Kropki uses the same format over interior edges.
export function readCircles(body: string, size: number, what: string) {
  validLength(size);
  if (!/^[0-9a-q]+$/.test(body) || body.length !== Math.ceil(size / 3))
    throw Error(`The ${what} data does not match the grid size.`);
  const values = new Array<number>(size);
  let i = 0;
  for (const c of body) {
    const group = parseInt(c, 27);
    for (const weight of [9, 3, 1]) {
      const v = Math.floor(group / weight) % 3;
      if (i < size) values[i++] = v;
      else if (v) throw Error(`There is a ${what} mark past the last position.`);
    }
  }
  return values;
}
export function writeCircles(values: number[]) {
  validLength(values.length);
  if (!values.every((v) => v === 0 || v === 1 || v === 2))
    throw Error("Use only blank, white or black circles.");
  let body = "";
  for (let i = 0; i < values.length; i += 3)
    body += (values[i] * 9 + (values[i + 1] ?? 0) * 3 + (values[i + 2] ?? 0)).toString(27);
  return body;
}

// Maps and polyominoes pack five cells per digit. Piece encodings may
// drop all-zero trailing digits, while full board maps require them.
export function readBits(body: string, length: number, what: string, trim = false) {
  validLength(length);
  const limit = Math.ceil(length / 5);
  if (body.length > limit || (!trim && body.length !== limit) || !/^[0-9a-v]+$/.test(body))
    throw Error(`The ${what} map is incomplete or invalid.`);
  const cells = new Array<number>(length).fill(0);
  let index = 0;
  for (const code of body) {
    const bits = parseInt(code, 32);
    for (let mask = 16; mask; mask >>= 1, index++) {
      if (!(bits & mask)) continue;
      if (index >= length) throw Error(`Unexpected marks beyond the ${what} map.`);
      cells[index] = 1;
    }
  }
  return cells;
}
export function writeBits(cells: number[], trim = false) {
  validLength(cells.length);
  let body = "";
  for (let i = 0; i < cells.length; i += 5) {
    let bits = 0;
    for (let j = 0; j < 5; j++) if (cells[i + j]) bits |= 16 >> j;
    body += bits.toString(32);
  }
  return trim ? body.replace(/0+$/, "") : body;
}
