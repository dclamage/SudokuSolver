import { type Credit, itemKey } from "./library-item.js";

interface Shelf<T> {
  additions: T[];
  pins: string[];
  own: string[];
}

export class LocalLibrary<T extends Credit> {
  private data: Shelf<T>;
  private raw: string | null = null;
  warning = "";
  constructor(
    private storage: Storage | undefined,
    private storageKey: string,
    private starters: readonly T[],
    private read: (input: T) => T,
    defaults: T[] = [],
  ) {
    this.data = { additions: [], pins: defaults.map(itemKey), own: [] };
    try {
      this.storage ??= localStorage;
      this.raw = this.storage.getItem(this.storageKey);
      if (!this.raw) return;
      const { additions, pins, own } = JSON.parse(this.raw);
      if (!Array.isArray(additions) || !Array.isArray(pins) || !Array.isArray(own)) throw Error();
      const clean = additions.map(this.read);
      const ids = new Set(this.starters.map(itemKey));
      for (const d of clean) {
        if (ids.has(itemKey(d))) throw Error();
        ids.add(itemKey(d));
      }
      if (![...pins, ...own].every((k) => ids.has(k))) throw Error();
      this.data = { additions: clean, pins, own };
    } catch {
      this.storage = undefined;
      this.warning = "Library storage unavailable. Download your files before leaving this page.";
    }
  }
  get all() {
    return [...this.starters, ...this.data.additions];
  }
  pinned(d: T) {
    return this.data.pins.includes(itemKey(d));
  }
  created(d: T) {
    return this.data.own.includes(itemKey(d));
  }
  private save(next: Shelf<T>) {
    if (this.storage) {
      if (this.storage.getItem(this.storageKey) !== this.raw)
        throw Error("Library changed in another tab. Reopen the library before saving.");
      const raw = JSON.stringify(next);
      this.storage.setItem(this.storageKey, raw);
      this.raw = raw;
    }
    this.data = next;
  }
  add(input: T, own = false) {
    const d = this.read(input),
      key = itemKey(d);
    const existing = this.all.find((t) => itemKey(t) === key);
    if (existing && JSON.stringify(this.read(existing)) !== JSON.stringify(d))
      throw Error("That revision already has different rules. Choose another file.");
    if (existing && this.pinned(existing)) return;
    this.save({
      additions: existing ? this.data.additions : [...this.data.additions, d],
      pins: [...this.data.pins, key],
      own: own && !existing ? [...this.data.own, key] : this.data.own,
    });
  }
  unpin(d: T) {
    this.save({ ...this.data, pins: this.data.pins.filter((k) => k !== itemKey(d)) });
  }
}

export function downloadItem(d: Credit, suffix: string) {
  const a = document.createElement("a");
  a.download = d.name.replace(/[^\w.-]+/g, "-") + ".pencilshire-" + suffix + ".json";
  a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
