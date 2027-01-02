import { board } from "./board.js";
import { checkGrid, type CustomGrid } from "./custom-grid.js";
import { gridSVG, gridBox } from "./grid-svg.js";
import { pearlRules, borderRules } from "./grid-loops.js";
import { yajilinRules } from "./yajilin.js";
import { templateRules } from "./puzzle-types.js";
import { heading, button } from "./ui.js";
import { escapeHtml as esc } from "./icons.js";
import type { Puzzle } from "./model.js";
import { rulesText } from "./scene.js";
import { Tasks } from "./session.js";
import { readPuzzLink, playerExport } from "./puzzlink.js";
import { penpaLimit } from "./penpa-data.js";

export function isPenpaLink(raw: string) {
  return (
    /^https?:\/\//i.test(raw) && /[?#&]p=[^&]+/.test(raw) && !/^https?:\/\/(puzz\.link|pzv\.jp)\//i.test(raw)
  );
}

const previewNotes: Partial<Record<NonNullable<Puzzle["field"]>["kind"], string>> = {
  template:
    "Count dark cells touching each vertex. At least one cell must be dark. Light cells must connect if present.",
  nurikabe: "The player allows an empty sea. This option stays on when you edit the puzzle.",
  mines: "Numbered cells are safe. There is no global mine total.",
  kuromasu:
    "Circled numbers count visible light cells, including themselves. Dark cells cannot share a side.",
  cave: "Numbers count visible cave cells, including themselves. Every wall must reach the edge.",
  tapa: "Numbers describe shaded runs around each clue. A lone ? allows zero or one run.",
  kurotto:
    "Circles stay light. Count each dark group touching a circle by a side once. A blank circle has no count.",
};

export function puzzlePaste(
  host: HTMLElement,
  open: (p: Puzzle) => void,
  penpa: (value: string) => void,
  openGrid: (p: CustomGrid) => void,
) {
  const tasks = new Tasks();
  const examples = {
    Sudoku: "sudoku/4/4/1h4g4l3h1",
    Minesweeper: "mines/4/4/h10g32g4k20",
    Nurikabe: "nurikabe/4/4/4g2q4g",
    Slitherlink: "slither/5/4/gdg6635bh8d",
    Masyu: "mashu/5/4/0130050",
    Yajilin: "yajilin/b/5/4/k4111f30",
    Creek: "creek/4/4/l6b1d61dj",
    "5×3 Mines": "mines/5/3/g3g3h314g1102g",
    "3×5 Creek": "creek/3/5/6ci522ai372c",
    Kuromasu: "kurodoko/5/5/i7g5l2l2g4i",
    Cave: "cave/6/6/g3q2h3jbj3i3i2g",
    Kurotto: "kurotto/5/5/30m4h6h4m02",
    Tapa: "tapa/5/5/3n5hchhajn2",
  };
  host.innerHTML =
    heading("Paste puzzle link", "dismiss") +
    `<div class="stack">
    <label>puzz.link or Penpa+<textarea rows="2" id="pl-link" spellcheck="false" autocapitalize="none" autocomplete="off" placeholder="https://puzz.link/p?…"></textarea></label>
    <div id="pl-help"><small>Paste a direct link to preview it on this device. Nothing is sent to the player.</small>
    <div class="pl-examples">${Object.keys(examples)
      .map((name, i) => `<button type="button" class="link" data-pl-example="${i}">${name}</button>`)
      .join("")}</div></div>
    <small id="pl-error" role="alert" class="danger"></small>
    <section id="pl-preview" hidden><div class="pp-summary">
      <h3 id="pl-summary"></h3>
      <div id="pl-grid"></div>
      <div class="pp-details"><small id="pl-note"></small>
        <details><summary>Rules and credit</summary><p class="help" id="pl-rules"></p>
        <label>Author (optional)<input id="pl-author" maxlength="100"></label></details>
      </div></div>
      <div role="status" id="pl-result"></div>
      <div class="pp-actions"><button type="button" class="btn" id="pl-check">Check uniqueness</button><button type="button" class="primary" id="pl-open">Open a copy</button></div>
    </section></div>`;
  const el = (id: string) => host.querySelector<HTMLElement>("#pl-" + id)!;
  const input = el("link") as HTMLTextAreaElement,
    author = el("author") as HTMLInputElement;
  const check = el("check"),
    result = el("result");
  let next: ReturnType<typeof readPuzzLink> | undefined;
  const finish = (message: string) => {
    result.textContent = message;
    check.textContent = "Check uniqueness";
  };
  function show() {
    tasks.cancel();
    next = undefined;
    el("preview").hidden = true;
    el("help").hidden = false;
    el("error").textContent = "";
    author.value = "";
    finish("");
    if (!input.value.trim()) return;
    try {
      if (input.value.length > penpaLimit) throw Error("Paste one direct link of at most 512 KB.");
      const value = input.value.trim();
      if (isPenpaLink(value)) return penpa(value);
      const parsed = readPuzzLink(value);
      const { name, width, height, clues } = parsed;
      el("help").hidden = true;
      el("summary").textContent = `${name} · ${width}×${height} · ${clues} ${clues === 1 ? "clue" : "clues"}`;
      if (parsed.kind === "grid") {
        const { grid } = parsed,
          g = checkGrid(grid),
          game = grid.loops!;
        el("grid").innerHTML =
          `<svg viewBox="${gridBox(g)}" role="img" aria-label="Puzzle preview">${gridSVG(grid, g)}</svg>`;
        el("note").textContent = grid.template
          ? "Choose a number to compare replacements. The grid is saved under Saved grids."
          : game.yajilin
            ? "Edit arrows, then test loop segments or shading."
            : game.pearls
              ? "Tap cells to set white or black pearls."
              : "Choose a count and tap squares to set clues.";
        el("rules").textContent = grid.template
          ? templateRules(grid.template.definition)
          : game.yajilin
            ? yajilinRules
            : game.pearls
              ? pearlRules
              : borderRules;
      } else {
        const q = parsed.puzzle,
          n = q.n;
        const margin = q.field?.kind === "template" ? 0.33 : 0.05;
        el("grid").innerHTML =
          `<svg viewBox="${-margin} ${-margin} ${n + 2 * margin} ${n + 2 * margin}" role="img" aria-label="Puzzle preview">${board(q, { selected: [], hidden: new Set() })}</svg>`;
        el("note").textContent = q.field
          ? (previewNotes[q.field.kind] ?? "Open a copy to edit the clues.")
          : "Standard rows, columns and boxes. Only the givens come from the link.";
        el("rules").textContent = rulesText(q);
      }
      el("preview").hidden = false;
      next = parsed;
    } catch (e) {
      el("error").textContent = (e as Error).message;
    }
  }
  for (const b of host.querySelectorAll<HTMLButtonElement>("[data-pl-example]")) {
    b.onclick = () => {
      input.value = "https://puzz.link/p?" + Object.values(examples)[+b.dataset.plExample!];
      show();
    };
  }
  input.oninput = show;
  input.onfocus = () => input.select();
  check.onclick = () => {
    if (!next) return;
    if (tasks.pending) {
      tasks.cancel();
      return finish("Check stopped.");
    }
    check.textContent = "Stop checking";
    result.textContent = "Checking…";
    tasks.run<{ count: number }>(
      next.kind === "puzzle" ? next.puzzle : undefined,
      next.kind === "grid"
        ? { op: "custom-grid", request: { grid: next.grid, cap: 2 } }
        : { op: "count", cap: 2 },
      (s) =>
        finish(
          s.count === 0
            ? "No solution. Open a copy to edit the clues."
            : s.count === 1
              ? "Unique solution"
              : "Multiple solutions",
        ),
      finish,
    );
  };
  el("open").onclick = () => {
    if (next?.kind === "grid") openGrid({ ...next.grid, author: author.value.trim() });
    else if (next) open({ ...next.puzzle, author: author.value.trim() });
  };
  input.focus();
  return () => tasks.cancel();
}

export function playerExportControls(p: Puzzle | CustomGrid) {
  const option = playerExport(p);
  if (!option.url)
    return `<details class="pl-blocker"><summary>Why is puzz.link unavailable?</summary><small>${esc(option.reason ?? "This puzzle has no exact player format.")}</small></details>`;
  return `<div class="pl-export">
    <label>puzz.link<input id="pl-url" readonly value="${esc(option.url)}"></label>
    <div class="pair">${"format" in p ? '<button id="cg-copy-player" class="btn" type="button">Copy puzz.link</button>' : button("copy-player", "Copy puzz.link")}<a class="btn" href="${esc(option.url)}" target="_blank" rel="noopener noreferrer">Open player</a></div>
    <small>Only public clues are encoded. Keep the editable file for credit and private notes.</small></div>`;
}
