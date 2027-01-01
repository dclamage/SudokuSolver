import { creek, readType, starterTypes, newTemplate, type PuzzleType } from "./puzzle-types.js";
import { standalone } from "./fields.js";

export const typeKey = (d: PuzzleType) => d.id + "@" + d.revision;
const storageKey = "pencilshire.types.v1";
interface Shelf {
  additions: PuzzleType[];
  pins: string[];
  own: string[];
}

export function typePuzzle(d: PuzzleType, n: number) {
  const q = standalone("template", n);
  q.title = d.name;
  return { ...q, field: { ...q.field!, ...newTemplate(n, d) } };
}

export function creekExample() {
  const q = typePuzzle(creek, 4);
  q.title = "Creek · The shared pair";
  for (const [at, v] of [
    [6, 1],
    [8, 1],
    [11, 1],
    [12, 3],
    [15, 1],
    [17, 1],
    [18, 3],
  ])
    q.field.counts[at] = v;
  return q;
}

export function remix(parent?: PuzzleType): PuzzleType {
  const base = readType(parent ?? creek);
  const { id, revision, name, creator } = base;
  return {
    ...base,
    source: parent ? { id, revision, name, creator } : undefined,
    id: crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
    revision: 1,
    name: parent ? name.slice(0, 52) + " remix" : "",
    creator: "",
  };
}

export class TypeLibrary {
  private data: Shelf = { additions: [], pins: [typeKey(creek)], own: [] };
  private raw: string | null = null;
  warning = "";
  constructor(private storage?: Storage) {
    try {
      this.storage ??= localStorage;
      this.raw = this.storage.getItem(storageKey);
      if (!this.raw) return;
      const { additions, pins, own } = JSON.parse(this.raw);
      if (!Array.isArray(additions) || !Array.isArray(pins) || !Array.isArray(own)) throw Error();
      const clean = additions.map(readType);
      const ids = new Set(starterTypes.map(typeKey));
      for (const d of clean) {
        if (ids.has(typeKey(d))) throw Error();
        ids.add(typeKey(d));
      }
      if (![...pins, ...own].every((k) => ids.has(k))) throw Error();
      this.data = { additions: clean, pins, own };
    } catch {
      this.storage = undefined;
      this.warning = "Library storage unavailable. Download your types before leaving this page.";
    }
  }
  get all() {
    return [...starterTypes, ...this.data.additions];
  }
  pinned(d: PuzzleType) {
    return this.data.pins.includes(typeKey(d));
  }
  created(d: PuzzleType) {
    return this.data.own.includes(typeKey(d));
  }
  private save(next: Shelf) {
    if (this.storage) {
      if (this.storage.getItem(storageKey) !== this.raw)
        throw Error("Library changed in another tab. Reopen Puzzle types before saving.");
      const raw = JSON.stringify(next);
      this.storage.setItem(storageKey, raw);
      this.raw = raw;
    }
    this.data = next;
  }
  add(input: PuzzleType, own = false) {
    const d = readType(input),
      key = typeKey(d);
    const existing = this.all.find((t) => typeKey(t) === key);
    if (existing && JSON.stringify(readType(existing)) !== JSON.stringify(d))
      throw Error("That revision already has different rules. Choose another file.");
    if (existing && this.pinned(existing)) return;
    this.save({
      additions: existing ? this.data.additions : [...this.data.additions, d],
      pins: [...this.data.pins, key],
      own: own && !existing ? [...this.data.own, key] : this.data.own,
    });
  }
  unpin(d: PuzzleType) {
    this.save({ ...this.data, pins: this.data.pins.filter((k) => k !== typeKey(d)) });
  }
}

export function downloadType(d: PuzzleType) {
  const a = document.createElement("a");
  a.download = d.name.replace(/[^\w.-]+/g, "-") + ".pencilshire-type.json";
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(readType(d), null, 2)], { type: "application/json" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
