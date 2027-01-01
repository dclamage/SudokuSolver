import { board } from "./board.js";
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

export function puzzlePaste(host: HTMLElement, open: (p: Puzzle) => void, penpa: (value: string) => void) {
  const tasks = new Tasks();
  host.innerHTML =
    heading("Paste puzzle link", "dismiss") +
    `<div class="stack">
    <label>puzz.link or Penpa+<textarea rows="2" id="pl-link" spellcheck="false" autocapitalize="none" autocomplete="off" placeholder="https://puzz.link/p?…"></textarea></label>
    <div id="pl-help"><small>Paste a direct link to preview it on this device. Nothing is sent to the player. Sudoku, Minesweeper and Nurikabe are supported from puzz.link.</small>
    <div class="pl-examples">${["Sudoku", "Minesweeper", "Nurikabe"].map((name, i) => `<button type="button" class="link" data-pl-example="${i}">${name}</button>`).join("")}</div></div>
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
  let next: Puzzle | undefined;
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
      const { puzzle, name, width, height, clues } = readPuzzLink(value);
      const q = puzzle,
        n = q.n;
      el("help").hidden = true;
      el("summary").textContent = `${name} · ${width}×${height} · ${clues} ${clues === 1 ? "clue" : "clues"}`;
      el("grid").innerHTML =
        `<svg viewBox="-.05 -.05 ${n + 0.1} ${n + 0.1}" role="img" aria-label="Puzzle preview">${board(q, { selected: [], hidden: new Set() })}</svg>`;
      el("note").textContent =
        q.field?.kind === "nurikabe"
          ? "The player allows an empty sea. This option stays on when you edit the puzzle."
          : q.field?.kind === "mines"
            ? "Numbered cells are safe. There is no global mine total."
            : "Standard rows, columns and boxes. Only the givens come from the link.";
      el("rules").textContent = rulesText(q);
      el("preview").hidden = false;
      next = q;
    } catch (e) {
      el("error").textContent = (e as Error).message;
    }
  }
  const examples = ["sudoku/4/4/1h4g4l3h1", "mines/4/4/h10g32g4k20", "nurikabe/4/4/1h1k2k2"];
  for (const b of host.querySelectorAll<HTMLButtonElement>("[data-pl-example]")) {
    b.onclick = () => {
      input.value = "https://puzz.link/p?" + examples[+b.dataset.plExample!];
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
      next,
      { op: "count", cap: 2 },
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
    if (next) open({ ...next, author: author.value.trim() });
  };
  input.focus();
  return () => tasks.cancel();
}

export function playerExportControls(p: Puzzle) {
  const option = playerExport(p);
  if (!option.url)
    return `<details class="pl-blocker"><summary>Why is puzz.link unavailable?</summary><small>${esc(option.reason ?? "This puzzle has no exact player format.")}</small></details>`;
  return `<div class="pl-export">
    <label>puzz.link<input id="pl-url" readonly value="${esc(option.url)}"></label>
    <div class="pair">${button("copy-player", "Copy puzz.link")}<a class="btn" href="${esc(option.url)}" target="_blank" rel="noopener noreferrer">Open player</a></div>
    <small>Only public clues are encoded. Keep the editable file for credit and private notes.</small></div>`;
}
