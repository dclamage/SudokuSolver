import { type Puzzle, rc } from "./model.js";

// Keep the hit targets mounted during a stroke, even when the preview changes.
export function paintGrid(
  host: HTMLElement,
  p: Puzzle,
  paint: (cell: number, start: boolean) => void,
  regions = !p.chaos,
) {
  const n = p.n;
  host.style.setProperty("--n", String(n));
  host.innerHTML = p.givens
    .map((_, i) => {
      const top = regions && i >= n && p.regions[i - n] !== p.regions[i];
      const left = regions && i % n && p.regions[i - 1] !== p.regions[i];
      return `<button type="button" data-cell="${i}" aria-label="${rc(i, n)}" style="${top ? "border-top:2px solid var(--ink);" : ""}${left ? "border-left:2px solid var(--ink);" : ""}"></button>`;
    })
    .join("");
  const buttons = Array.from(host.querySelectorAll("button"));
  let pointer = -1;
  const visited = new Set<number>();
  function touch(ev: PointerEvent, first: boolean) {
    const b = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLButtonElement>("[data-cell]");
    if (!b || !host.contains(b)) return;
    const i = Number(b.dataset.cell);
    if (visited.has(i)) return;
    visited.add(i);
    paint(i, first);
  }
  host.onpointerdown = (ev) => {
    if (!ev.isPrimary || ev.button !== 0) return;
    ev.preventDefault();
    pointer = ev.pointerId;
    visited.clear();
    host.setPointerCapture(pointer);
    touch(ev, true);
  };
  host.onpointermove = (ev) => {
    if (pointer === ev.pointerId) touch(ev, false);
  };
  host.onlostpointercapture =
    host.onpointercancel =
    host.onpointerup =
      () => {
        pointer = -1;
      };
  host.onclick = (ev) => {
    if (ev.detail !== 0) return;
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-cell]");
    if (b) paint(Number(b.dataset.cell), true);
  };
  return buttons;
}

export function gridKeys(grid: HTMLElement, buttons: HTMLButtonElement[], n: number, cancel: () => boolean) {
  buttons.forEach((b, i) => {
    b.tabIndex = i ? -1 : 0;
    b.onfocus = () => {
      const prior = grid.querySelector<HTMLButtonElement>('[tabindex="0"]');
      if (prior) prior.tabIndex = -1;
      b.tabIndex = 0;
    };
  });
  grid.onkeydown = (ev) => {
    const i = buttons.indexOf(ev.target as HTMLButtonElement);
    if (i < 0) return;
    if (ev.key === "Escape" && cancel()) {
      ev.preventDefault();
      return;
    }
    const offset =
      ev.key === "ArrowUp"
        ? -n
        : ev.key === "ArrowDown"
          ? n
          : ev.key === "ArrowLeft" && i % n
            ? -1
            : ev.key === "ArrowRight" && i % n < n - 1
              ? 1
              : 0;
    if (offset) {
      ev.preventDefault();
      buttons[i + offset]?.focus();
    }
  };
}
