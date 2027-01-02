import { checkGrid, framedGrid, newGrid, type CustomGrid, type Preset } from "./custom-grid.js";

// These small starting positions are editable. Create always starts blank.
export function gridExample(preset?: Preset) {
  if (preset === "rectangle") return framedGrid("rectangle", 6, 4);
  if (preset === "runs") {
    const p = framedGrid("runs", 6, 4);
    p.title = "One Up with cutouts";
    p.holes = [2, 65, 132, 195];
    return p;
  }
  if (preset === "loops") {
    const p = newGrid("loops", 3);
    p.title = "Two loops";
    p.loops!.numbers = { 65: 0, 0: 2 };
    return p;
  }
  return newGrid(preset);
}

// Keep geometry documents separate from version 1 square puzzle files.
// An unsupported or externally modified collection must not be overwritten.
export const gridKey = "sudoform.grids.v1";
export class GridWorkspace {
  documents: CustomGrid[] = [];
  index = 0;
  status = "Saved locally";
  private pinned: string | null = null;
  private locked = false;
  private past: CustomGrid[] = [];
  private future: CustomGrid[] = [];
  constructor(preset?: Preset, size?: number, height?: number, imported?: CustomGrid) {
    try {
      const raw = (this.pinned = localStorage.getItem(gridKey));
      if (raw) {
        const { documents, index } = JSON.parse(raw);
        if (!Array.isArray(documents) || !Number.isInteger(index) || !documents[index]) throw Error();
        documents.forEach(checkGrid);
        this.documents = documents;
        this.index = index;
      }
    } catch {
      this.locked = true;
      this.status = "Storage unavailable · download a copy";
    }
    if (imported) this.add(imported);
    else if (size !== undefined || !this.documents.length)
      this.add(size === undefined ? gridExample(preset) : newGrid(preset, size, height));
    else if (preset) {
      const id = this.documents.findIndex((d) => {
        switch (preset) {
          case "rectangle":
            return !!d.frame && !d.runs && !d.loops && !d.template && !d.rooms && !d.sums;
          case "kakuro":
          case "kakuru":
            return d.sums?.kind === preset;
          case "rooms":
            return !!d.rooms;
          case "runs":
            return !!d.runs;
          case "yajilin":
            return !!d.loops?.yajilin;
          case "masyu":
            return !!d.loops?.pearls;
          case "slitherlink":
            return d.loops?.only==="borders";
          case "loops":
            return !!d.loops && !d.loops.only;
          case "doppelganger":
            return !!d.doppelganger;
          case "deconstruction":
            return !!d.deconstruction;
          case "hex":
            return d.hex;
          case "samurai":
            return !d.hex && d.boards.length === 5;
          case "overlap":
            return d.boards.length === 2;
          case "square":
            return !d.hex && !d.deconstruction && !d.doppelganger && !d.frame && d.boards.length === 1;
        }
      });
      if (id < 0) this.add(gridExample(preset));
      else this.open(id);
    }
  }
  get puzzle() {
    return this.documents[this.index];
  }
  get canUndo() {
    return !!this.past.length;
  }
  get canRedo() {
    return !!this.future.length;
  }
  private save() {
    if (this.locked) return;
    try {
      if (localStorage.getItem(gridKey) !== this.pinned) {
        this.locked = true;
        this.status = "Save conflict · download a copy";
        return;
      }
      const data = JSON.stringify({ documents: this.documents, index: this.index });
      localStorage.setItem(gridKey, data);
      this.pinned = data;
      this.status = "Saved locally";
    } catch {
      this.status = "Not saved · download a copy";
    }
  }
  open(index: number) {
    this.index = index;
    this.past = [];
    this.future = [];
    this.save();
  }
  add(doc: CustomGrid) {
    checkGrid(doc);
    this.documents.unshift(doc);
    this.open(0);
  }
  edit(change: (doc: CustomGrid) => void) {
    const next = structuredClone(this.puzzle);
    change(next);
    checkGrid(next);
    this.past.push(this.puzzle);
    if (this.past.length > 150) this.past.shift();
    this.future = [];
    this.documents[this.index] = next;
    this.save();
  }
  undo(redo = false) {
    const [from, to] = redo ? [this.future, this.past] : [this.past, this.future];
    if (!from.length) return;
    to.push(this.puzzle);
    this.documents[this.index] = from.pop()!;
    this.save();
  }
}
