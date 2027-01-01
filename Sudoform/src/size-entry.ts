import { range, type Puzzle } from "./model.js";

// Keep the single digits and leave room for frequently used large sizes.
export function sizeKeys(p: Puzzle, pinned: number[] = [], limit = 14) {
  const max = p.fill!.max;
  if (max <= 16) return range(max).map((i) => i + 1);
  const common = [...new Set(p.givens.filter((v) => v > 9))].sort((a, b) => a - b);
  const sizes = new Set(range(9).map((i) => i + 1));
  for (const d of pinned) if (d > 0 && d <= max) sizes.add(d);
  for (const d of [...common, 10, 11, 12]) {
    if (sizes.size >= limit) break;
    sizes.add(d);
  }
  return [...sizes];
}

export function sizeBox(id: string, action: string) {
  return `<form class="size-entry" id="${id}"><input type="number" required step="1" min="1" aria-label="Region size" inputmode="numeric"><button class="btn">${action}</button></form>`;
}

export function bindSize(form: HTMLFormElement, max: number, choose: (d: number) => void) {
  const field = form.querySelector("input")!;
  field.max = String(max);
  field.placeholder = `Size 1–${max}`;
  form.onsubmit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (field.reportValidity()) {
      choose(field.valueAsNumber);
      field.value = "";
      field.blur();
    }
  };
  return field;
}
