import { checkGrid, newGrid, type CustomGrid, type Preset } from "./custom-grid.js";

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
  constructor(preset?: Preset, size?: number) {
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
    if (size !== undefined || !this.documents.length) this.add(newGrid(preset, size));
    else if (preset) {
      const id = this.documents.findIndex((d) =>
        preset === "deconstruction"
          ? !!d.deconstruction
          : preset === "hex"
            ? d.hex
            : preset === "samurai"
              ? !d.hex && d.boards.length === 5
              : preset === "overlap"
                ? d.boards.length === 2
                : !d.hex && !d.deconstruction && d.boards.length === 1,
      );
      if (id < 0) this.add(newGrid(preset));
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
