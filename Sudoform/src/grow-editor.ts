import { clueOverlay } from "./board.js";
import type { Growth, RegionCount } from "./grow-region.js";
import { rc, symbol, tools, type ElementSpec, type Puzzle } from "./model.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import { button, heading } from "./ui.js";

export function growEditor(
  host: HTMLElement,
  p: Puzzle,
  e: ElementSpec,
  index: number,
  save: (e: ElementSpec, again: boolean) => void,
  cap = 100,
  protect = !!p.intentions?.length,
) {
  const n = p.n;
  const others = p.elements.filter((_, i) => i !== index);
  const prior = others.filter((x) => x.kind === "unique");
  const task = new Tasks();
  const undo: number[][] = [];
  let cells = e.cells.slice(),
    erasing = false,
    timer = 0;
  const get = (id: string) => host.querySelector<HTMLElement>("#gr-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  const input = (id: string) => get(id) as HTMLInputElement;
  host.innerHTML =
    heading("Extra region", "dismiss") +
    `
  <div class="lab-body">
    <section class="lab-board">
      <div class="spread"><b id="gr-size"></b><button class="link" id="gr-undo">Undo</button><button class="link" id="gr-clear">Clear</button></div>
      <div class="paint-grid" id="gr-grid"></div>
      <div class="spread"><b id="gr-total" role="status"></b><button id="gr-stop" class="link">Stop</button></div>
      <small id="gr-tip"></small>
    </section>
    <section class="lab-controls">
      <b>Where can this region grow?</b>
      <small>Tap or drag to add cells. Start on a selected cell to erase. Digits in this region cannot repeat.</small>
      <div class="gr-key"><div><span class="gr-ok">12</span> solutions left if added</div>
      <div><span class="gr-no">×</span> impossible</div><div><span>?</span> checking</div></div>
      <div class="pair">
        <label>Count cap<input type="number" required min="1" max="10000" id="gr-cap"></label>
        <label>Border color<input type="color" id="gr-color"></label>
      </div>
      <label class="flex" ${p.intentions?.length ? "" : "hidden"}><input type="checkbox" id="gr-goals">Count only solutions that fit all intentions</label>
      <label class="flex"><input type="checkbox" id="gr-marks" checked>Show other clues</label>
      <small id="gr-help">${prior.length ? prior.length + " other extra region" + (prior.length === 1 ? "" : "s") + ". " : ""}Extra regions can overlap or leave cells out. They do not change the borders used by region sum lines.</small>
      ${index >= 0 ? button("remove:" + index, "Delete region", "trash", "btn danger") : ""}
    </section>
  </div>
  <div class="lab-foot">
    <small id="gr-note"></small>
    ${index < 0 ? '<button id="gr-next" class="btn">Add &amp; next</button>' : ""}
    <button id="gr-save" class="primary">${index >= 0 ? "Save changes" : "Add"}</button>
  </div>`;
  input("color").value = e.color ?? tools.unique[2];
  input("goals").checked = protect;
  input("cap").value = String(cap);
  const grid = get("grid");
  const boards = paintGrid(grid, p, (i, first) => {
    if (first) erasing = cells.includes(i);
    if (erasing !== cells.includes(i)) return;
    if (!erasing && cells.length >= n) {
      get("note").textContent = "Remove a cell first.";
      return;
    }
    if (first) undo.push(cells.slice());
    if (erasing) cells = cells.filter((c) => c !== i);
    else cells.push(i);
    changed();
  });
  gridKeys(grid, boards, n, () => false);
  grid.insertAdjacentHTML("beforeend", clueOverlay({ ...p, elements: others }));
  input("marks").onchange = () => grid.classList.toggle("gr-hide", !input("marks").checked);
  const label = (v: RegionCount) => (v.exact ? String(v.count) : v.count ? v.count + "+" : "?");
  function render(data?: Growth) {
    get("size").textContent = cells.length + " of " + n + " cells";
    const ready = cells.length > 0 && cells.length <= n;
    btn("save").disabled = !ready;
    if (index < 0) btn("next").disabled = !ready;
    btn("clear").disabled = !cells.length;
    btn("undo").disabled = !undo.length;
    const overall = data?.current;
    const unit = input("goals").checked ? " intended solution" : " solution";
    get("total").textContent = overall
      ? label(overall) + unit + (overall.exact && overall.count === 1 ? "" : "s")
      : "Checking…";
    get("tip").textContent =
      cells.length === 0
        ? "Choose the first cell."
        : cells.length >= n
          ? "Full region. Each digit appears once."
          : "Numbers show how many solutions remain after adding just that cell. + means at least.";
    get("note").textContent =
      overall?.exact && !overall.count
        ? input("goals").checked
          ? "Conflicts with intentions or clues."
          : "No solution."
        : !cells.length
          ? "Draw a region"
          : cells.length > n
            ? "Remove excess cells."
            : cells.length === 1
              ? "One cell has no effect."
              : cells.length === n
                ? "Full region"
                : "Partial region";
    boards.forEach((b, i) => {
      const picked = cells.includes(i);
      const trial = data?.trials[i];
      const text = trial ? (trial.count ? label(trial) : trial.exact ? "×" : "?") : "";
      const digit = symbol(p.givens[i]);
      b.className = picked ? "picked" : trial?.count ? "gr-ok" : trial?.exact ? "gr-no" : "";
      b.setAttribute("aria-pressed", String(picked));
      const desc =
        rc(i, n) +
        (digit ? ", given " + digit : "") +
        (picked
          ? ", selected"
          : trial
            ? ", " + (text === "?" ? "checking" : label(trial) + " solutions if added")
            : "");
      b.title = desc;
      b.setAttribute("aria-label", desc);
      b.innerHTML =
        (digit ? "<b>" + digit + "</b>" : "") +
        (text && cells.length
          ? `<span class="${digit ? "with-digit" : ""}${text.length > 4 ? " gr-small" : ""}">${text}</span>`
          : "");
    });
  }
  function cancel() {
    window.clearTimeout(timer);
    task.cancel();
    btn("stop").hidden = true;
  }
  function changed() {
    cancel();
    render();
    if (cells.length > n) {
      get("total").textContent = "Too many cells";
      return;
    }
    if (!input("cap").value || !input("cap").validity.valid) {
      get("total").textContent = "Set a cap of 1 to 10,000.";
      return;
    }
    cap = input("cap").valueAsNumber;
    protect = input("goals").checked;
    btn("stop").hidden = false;
    timer = window.setTimeout(() => {
      task.run<Growth>(
        p,
        { op: "grow-region", request: { index, cells, cap, protect } },
        (r) => {
          render(r);
          btn("stop").hidden = true;
        },
        (message) => {
          btn("stop").hidden = true;
          get("total").textContent = message;
        },
        render,
      );
    }, 95);
  }
  btn("stop").onclick = () => {
    cancel();
    get("tip").textContent = "Stopped. ? means unchecked.";
    get("total").textContent = "Check stopped";
  };
  btn("undo").onclick = () => {
    cells = undo.pop()!;
    changed();
  };
  btn("clear").onclick = () => {
    undo.push(cells);
    cells = [];
    changed();
  };
  input("cap").oninput = changed;
  input("goals").onchange = changed;
  function finish(again: boolean) {
    if (!input("cap").reportValidity()) return;
    cancel();
    save({ ...e, cells, color: input("color").value }, again);
  }
  btn("save").onclick = () => finish(false);
  if (index < 0) btn("next").onclick = () => finish(true);
  changed();
  return cancel;
}
