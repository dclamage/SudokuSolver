import { type Puzzle, type ElementSpec, type Shading, range, symbol, rc } from "./model.js";
import { heading, button } from "./ui.js";
import { paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import type { Search } from "./engine.js";

type Result = Search & { masks: Uint16Array };
export function shadeEditor(
  host: HTMLElement,
  p: Puzzle,
  index: number,
  save: (shading: Shading, linked: boolean) => void,
) {
  const digits = range(p.n).map((i) => i + 1);
  const odd = digits.filter((d) => d % 2);
  const s: Shading = structuredClone(
    (index >= 0 ? p.elements[index].shading : p.shadeSketch) ?? {
      clues: p.givens.map(() => 0),
      dark: odd,
      connected: 3,
      noSquare: 3,
    },
  );
  const tasks = new Tasks();
  const get = (id: string) => host.querySelector<HTMLElement>("#" + id)!;
  let linked = index >= 0,
    brush = 1,
    stroke = 1,
    preview = "clues",
    timer = 0;
  let result: Result | undefined;
  const history: number[][] = [];
  const colors = ["Blank", "Dark", "Light"];
  const modes = (id: string, title: string, value: number) =>
    `<label>${title}<select id="${id}">${[3, 1, 2, 0].map((i) => `<option value="${i}" ${i === value ? "selected" : ""}>${["Off", "Dark only", "Light only", "Both colors"][i]}</option>`).join("")}</select></label>`;
  const rule = (): ElementSpec => ({ kind: "shading", cells: [], shading: s });
  function render() {
    host.innerHTML =
      heading("Shading · Yin-Yang", "dismiss") +
      `<div class="lab-body">
    <section class="lab-board">
      <div class="brushes">${[1, 2, 0].map((i) => `<button class="btn" data-brush="${i}" aria-pressed="${brush === i}"><span class="swatch shade-${i}"></span>${i ? colors[i] : "Erase"}</button>`).join("")}</div>
      <div class="paint-grid" id="shade-board"></div>
      <div class="spread"><small id="clue-count"></small><button class="link" id="undo-stroke">Undo stroke</button><button class="link" id="reset-clues">Clear</button></div>
    </section>
    <section class="lab-controls">
      <div class="brushes">
        <button class="btn" data-link="0" aria-pressed="${!linked}">Shading only</button>
        <button class="btn" data-link="1" aria-pressed="${linked}">Link to digits</button>
      </div>
      <small class="shade-hint">${linked ? "Dark cells contain the selected digits. All other digits are light. Check the whole Sudoku as you paint." : "Drag to paint clues. Tap a painted cell again to erase. This sketch is checked independently of the Sudoku."}</small>
      <div class="lab-line">${modes("connect", "Orthogonal connectivity", s.connected)}${modes("square", "No solid 2×2", s.noSquare)}</div>
      ${
        linked
          ? `<div class="spread"><b>Dark digits</b><button class="link" id="odd-dark">Odd</button><button class="link" id="invert">Invert</button></div>
        <div class="dark-digits">${digits.map((d) => `<button data-dark="${d}" aria-pressed="${s.dark.includes(d)}">${symbol(d)}</button>`).join("")}</div>`
          : ""
      }
      <div class="preview-box">
        <div id="shade-count" role="status"></div>
        <div class="lab-actions">
          <button data-preview="clues">Clues</button>
          ${linked ? "" : '<button data-preview="forced">Forced</button>'}
          <button data-preview="sample">Example</button>
        </div>
        <small id="preview-note"></small>
      </div>
      <small class="shade-export">${linked ? "Only the painted clues and rule text go to SudokuPad." : index >= 0 ? "Saving a sketch leaves the linked rule unchanged." : "Save the sketch with this project. Reopen Shading to continue or link it to digits."}</small>
    </section>
    </div>
    <div class="lab-foot"><small>${linked ? "Sudoku constraint" : "Independent sketch"}</small>${index >= 0 ? button("remove:" + index, "Delete rule", "", "link") : ""}
    <button class="primary" id="save-shading">${linked ? (index >= 0 ? "Save rule" : "Add rule") : "Save sketch"}</button></div>`;
    const buttons = paintGrid(
      get("shade-board"),
      p,
      (i, start) => {
        if (start) {
          history.push(s.clues.slice());
          stroke = s.clues[i] === brush ? 0 : brush;
        }
        s.clues[i] = stroke;
        check();
      },
      linked,
    );
    function paint() {
      const canPreview = !!result?.count;
      for (const b of host.querySelectorAll<HTMLButtonElement>("[data-preview]")) {
        b.disabled = b.dataset.preview !== "clues" && !canPreview;
        b.setAttribute("aria-pressed", String(preview === b.dataset.preview));
      }
      (get("undo-stroke") as HTMLButtonElement).disabled = !history.length;
      (get("reset-clues") as HTMLButtonElement).disabled = !s.clues.some(Boolean);
      get("clue-count").textContent = `${s.clues.filter(Boolean).length} clues`;
      get("preview-note").textContent =
        preview === "sample"
          ? "One possible completion. Only painted clues are saved."
          : preview === "forced"
            ? result?.capped
              ? "Shows colors forced by local deductions. Some forced cells may be missing."
              : "Shows colors shared by every solution."
            : "Filled circles are dark clues. Hollow circles are light clues.";
      buttons.forEach((b, i) => {
        let color = s.clues[i];
        if (result?.count && preview === "sample")
          color = linked ? (s.dark.includes(result.solution[i]) ? 1 : 2) : result.solution[i];
        if (result?.count && preview === "forced" && result.masks[i] !== 3) color = result.masks[i];
        b.className = "shade-" + color;
        b.setAttribute("aria-label", rc(i, p.n) + " " + colors[color] + (s.clues[i] ? " clue" : ""));
        b.innerHTML =
          (s.clues[i] ? `<i class="swatch shade-${s.clues[i]}"></i>` : "") +
          (linked ? symbol(result?.count && preview === "sample" ? result.solution[i] : p.givens[i]) : "");
      });
    }
    function check() {
      tasks.cancel();
      clearTimeout(timer);
      result = undefined;
      preview = "clues";
      paint();
      const count = get("shade-count");
      count.className = "";
      const allowed = s.dark.length > 0 && s.dark.length < p.n;
      (get("save-shading") as HTMLButtonElement).disabled = linked && !allowed;
      if (linked && !allowed) {
        count.textContent = "Choose at least one digit of each color.";
        return;
      }
      count.textContent = "Checking…";
      const elements = p.elements.slice();
      elements[index >= 0 ? index : elements.length] = rule();
      timer = window.setTimeout(
        () =>
          tasks.run<Result>(
            linked ? { ...p, elements } : { ...p, shadeSketch: { ...s, dark: odd } },
            linked ? { op: "count", cap: 100 } : { op: "sketch" },
            (r) => {
              result = r;
              count.className = r.count ? "lab-ok" : "danger";
              count.textContent = r.count
                ? `${r.count}${r.capped ? "+" : ""} ${linked ? "Sudoku solution" : "shading"}${r.count === 1 ? "" : "s"}`
                : linked
                  ? "No Sudoku solution"
                  : "No valid shading";
              paint();
            },
            (error) => (count.textContent = error),
          ),
        130,
      );
    }
    host.onchange = (ev) => {
      const el = ev.target as HTMLSelectElement;
      if (el.id === "connect") s.connected = Number(el.value);
      if (el.id === "square") s.noSquare = Number(el.value);
      check();
    };
    host.onclick = (ev) => {
      const b = (ev.target as Element).closest("button");
      if (!b) return;
      const { brush: ink, preview: view, link, dark } = b.dataset;
      if (ink !== undefined) {
        brush = Number(ink);
        for (const btn of host.querySelectorAll<HTMLElement>("[data-brush]"))
          btn.setAttribute("aria-pressed", String(btn === b));
      } else if (view) {
        preview = view;
        paint();
        if (matchMedia("(max-width:720px)").matches) host.closest("dialog")!.scrollTop = 0;
      } else if (link !== undefined) {
        linked = link === "1";
        render();
      } else if (dark) {
        const d = Number(dark);
        s.dark = digits.filter((i) => s.dark.includes(i) !== (d === i));
        b.setAttribute("aria-pressed", String(s.dark.includes(d)));
        check();
      } else
        switch (b.id) {
          case "reset-clues":
            history.push(s.clues.slice());
            s.clues.fill(0);
            check();
            break;
          case "undo-stroke":
            s.clues = history.pop()!;
            check();
            break;
          case "odd-dark":
            s.dark = odd;
            render();
            break;
          case "invert":
            s.dark = digits.filter((i) => !s.dark.includes(i));
            render();
            break;
          case "save-shading":
            save({ ...s, dark: linked ? s.dark : odd }, linked);
            break;
        }
    };
    check();
  }
  render();
  return () => {
    clearTimeout(timer);
    tasks.cancel();
  };
}
