import { fieldName, fieldSymbol, type Field } from "./fields.js";
import type { IslandOption } from "./island-survey.js";
import { rc } from "./model.js";

export function unfinished(row: IslandOption, goals: boolean) {
  return row.count === undefined || !!(goals && row.count && row.intended === undefined);
}

export function islandLabel(row: IslandOption, goals: boolean) {
  if (row.count === undefined) return "…";
  if (!row.count) return "×";
  const match = goals ? (row.intended === undefined ? "…" : row.intended ? "★" : "!") : "";
  return (row.capped ? ">" : "") + row.count + match;
}

// Reuse the same buttons as the worker refines counts. This keeps
// focus and scroll position stable while choosing a number.
export function islandOptions(
  panel: HTMLElement,
  f: Field,
  n: number,
  goals: boolean,
  select: (v: number) => void,
) {
  const buttons = new Map<number, HTMLButtonElement>();
  const pager = panel.previousElementSibling!;
  const [previous, next] = pager.querySelectorAll("button");
  const counter = pager.querySelector("span")!;
  const position = pager.querySelector("strong")!;
  let last = -1,
    visible = 0;
  // The grid shows two rows of five at every width.
  const step = () => (panel.clientHeight + 4) / 2;
  function update() {
    const first = 5 * Math.max(0, Math.round(panel.scrollTop / step()));
    counter.textContent = visible
      ? Math.min(visible, first + 1) + "–" + Math.min(first + 10, visible) + " of " + visible
      : "Checking…";
    previous.disabled = !first;
    next.disabled = first + 10 >= visible;
  }
  panel.onscroll = update;
  previous.onclick = () => {
    panel.scrollTop -= 2 * step();
  };
  next.onclick = () => {
    panel.scrollTop += 2 * step();
  };
  panel.onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-option]");
    if (b) select(+b.dataset.option!);
  };
  return (cell: number, rows: IslandOption[], all: boolean) => {
    const place = rc(cell, n);
    position.textContent = place + " · Clues";
    visible = 0;
    let active = 0;
    for (const row of rows) {
      const v = row.after,
        current = v === f.clues[cell];
      const name = v ? fieldName(f, v) : current ? "Empty" : "Erase";
      const label = islandLabel(row, goals);
      let button = buttons.get(v);
      if (!button) {
        button = document.createElement("button");
        button.dataset.option = String(v);
        const text = v === 0 ? "Erase" : v <= 2 ? name : fieldSymbol(f, v) || "Blank";
        button.innerHTML = `<b>${text}</b><span></span>`;
        panel.append(button);
        buttons.set(v, button);
      }
      if (v === 0) button.firstElementChild!.textContent = name;
      button.hidden = !all && !current && v !== 0 && row.count === 0;
      if (current) active = visible;
      if (!button.hidden) visible++;
      button.className = row.count === 0 ? "never" : row.count === 1 && !row.capped ? "single" : "";
      button.setAttribute("aria-pressed", String(current));
      button.lastElementChild!.textContent = label;
      const count =
        row.count === undefined
          ? "unfinished"
          : row.count === 0
            ? "impossible"
            : (row.capped ? "more than " : "") +
              row.count +
              " answer" +
              (row.count === 1 && !row.capped ? "" : "s");
      const intention =
        goals && row.count
          ? row.intended === undefined
            ? " · checking intentions"
            : row.intended
              ? " · fits intentions"
              : " · conflicts with intentions"
          : "";
      button.title = place + " · " + name + " · " + count + intention;
      button.setAttribute("aria-label", button.title);
    }
    if (rows.length && last !== cell) {
      panel.scrollTop = Math.floor(active / 10) * step() * 2;
      last = cell;
    }
    update();
  };
}
