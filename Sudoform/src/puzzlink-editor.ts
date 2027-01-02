import { board } from "./board.js";
import { bankSummary } from "./inventory-controls.js";
import { roomDescription } from "./number-rooms.js";
import { crossRules } from "./cross-sums.js";
import { streamMargin } from "./streams.js";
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
import { playerLink } from "./puzzlink-codec.js";
import { alignedAqre } from "./puzzlink-rooms.js";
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
  ships: "Ships cannot touch, even diagonally. Totals give the number of occupied cells in each row or column.",
  park: "Cover filled circles and leave hollow ones clear. Pieces can turn and flip. Keep all clear cells connected.",
  yin: "Connect each color through sides. No 2×2 block can be all one color.",
  streams: "Tap a margin to compare run clues. ? means one run. * means any number of runs, including none.",
  kuromasu:
    "Circled numbers count visible light cells, including themselves. Dark cells cannot share a side.",
  cave: "Numbers count visible cave cells, including themselves. Every wall must reach the edge.",
  tapa: "Numbers describe shaded runs around each clue. A lone ? allows zero or one run.",
  stars: "Use Region impact to move a cell or swap two cells and compare the surviving star placements.",
  lits: "Place one tetromino per room. Use the room tools to check shapes and edit boundaries.",
  aqre: "Tap Count to compare totals in a room. A zero is a real clue.",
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
  const examples = [
    ["Sudoku", "sudoku/4/4/1h4g4l3h1", "digits numbers classic latin boxes"],
    ["Minesweeper", "mines/4/4/h10g32g4k20", "shading adjacent numbers safe cells counts"],
    ["Nurikabe", "nurikabe/4/4/4g2q4g", "shading sea islands connected size"],
    ["Slitherlink", "slither/5/4/gdg6635bh8d", "loop edges borders counts"],
    ["Masyu", "mashu/5/4/0130050", "loop circles pearls black white"],
    ["Yajilin", "yajilin/b/5/4/k4111f30", "loop arrows shading gray"],
    ["Creek", "creek/4/4/l6b1d61dj", "shading corners vertices counts connected"],
    ["Minesweeper", "mines/5/3/g3g3h314g1102g", "shading adjacent numbers safe cells counts rectangle"],
    ["Creek", "creek/3/5/6ci522ai372c", "shading corners vertices counts connected rectangle"],
    ["Kuromasu", "kurodoko/5/5/i7g5l2l2g4i", "shading visibility sight circles light connected"],
    ["Cave", "cave/6/6/g3q2h3jbj3i3i2g", "shading visibility sight walls connected"],
    ["Kurotto", "kurotto/5/5/30m4h6h4m02", "shading circles groups sum"],
    ["Tapa", "tapa/5/5/3n5hchhajn2", "shading runs neighbors connected"],
    ["LITS", "lits/4/4/9q02jg", "shading rooms regions tetrominoes shapes"],
    ["Aqre", "aqre/6/6/444400vvo3u0012345g", "shading rooms regions counts consecutive"],
    ["Star Battle", "starbattle/6/6/1/4ilbhgdnmhou", "stars rooms regions placement"],
    [
      "Rooms of Factors",
      "factors/5/5/rvvcm9jf54653-28ca2833-14",
      "latin rooms products multiplication cages tomtom digits",
    ],
    [
      "Kropki",
      "kropki/4/4/aa7fioco",
      "latin dots white black ratio difference negative all given edges consecutive",
    ],
    ["Minarism", "minarism/4/4/hhhq21pgi", "latin inequality inequalities difference edges greater less"],
    ["Skyscrapers", "skyscrapers/4/4/k13h4j3g", "latin outside margins visibility heights building sight"],
    ["Yin-Yang", "yinyang/5/5/016612300", "yin yang shading circles black white connected"],
    [
      "Cross the Streams",
      "cts/5/5/03g21g.2g1h4h3h01g12g.h1h",
      "shading runs nonogram margins wildcards connected",
    ],
    ["Fillomino", "fillomino/6/6/h4j53g2k5233k2g14j3h", "regions walls borders sizes digits numbers"],
    ["Simple Loop", "simpleloop/5/5/sg020", "blocks unblocked cells visits route cycle"],
    ["Numberlink", "numlin/5/5/1j2h3m1h2j3", "flow numlin number pairs paths endpoints partial"],
    ["Arukone", "arukone/4/4/12l3123j", "flow letters pairs paths endpoints all cells"],
    ["Battleships", "battleship/6/6/g12h2g30g3gk0r3w//c", "fleet inventory ships water totals"],
    ["Statue Park", "statuepark/7/7/078ii6000000290f0//t", "pieces shape bank inventory tetrominoes"],
    ["Cojun", "cojun/4/4/pd0hsoh3p3h", "rooms digits region order decreasing vertical"],
    ["Ripple Effect", "ripple/4/4/9n8rigk14h32k", "rooms digits region distance spacing"],
    ["Meander", "meander/4/4/94g0f0i2n2h4", "rooms digits region path consecutive"],
    ["Kakuro", "kakuro/5/5/48la0.na0lh3l0Bn.0cl.c4a3", "cross sums run totals split clues digits"],
    ["Kakuru", "kakuru/5/5/3.a+4+mD.S.bm+g+A.3", "neighbor sums blocks circle totals digits"],
    ["Nonogram", "nonogram/6/6/12g1111h11112j12g11g21j11g3h", "picture picross shading exact runs margins"],
  ];
  const samples = examples.map(([name, code, tags]) => {
    const url = "https://puzz.link/p?" + code;
    const { id, width, height } = playerLink(url);
    const search = `${name} ${id} ${tags} ${width}x${height}`.toLowerCase();
    return { name, url, search, size: `${width}×${height}` };
  });
  host.innerHTML =
    heading("Paste puzzle link", "dismiss") +
    `<div class="stack">
    <label>puzz.link or Penpa+<textarea rows="2" id="pl-link" spellcheck="false" autocapitalize="none" autocomplete="off" placeholder="https://puzz.link/p?…"></textarea></label>
    <small id="pl-error" role="alert" class="danger"></small>
    <div id="pl-help"><small>Preview a direct link on this device. Nothing is sent to the player.</small>
    <div class="pl-find"><label for="pl-find">Try an example</label><small id="pl-total" role="status"></small></div>
    <input id="pl-find" type="search" enterkeyhint="go" placeholder="Search by name, rule or size" autocomplete="off" autocapitalize="none">
    <div class="pl-examples">${samples
      .map(
        ({ name, size }, i) =>
          `<button type="button" class="btn" data-pl-example="${i}">${esc(name)} <small>${size}</small></button>`,
      )
      .join("")}</div></div>
    <section id="pl-preview" hidden><div class="pp-summary">
      <div class="pl-line"><h3 id="pl-summary"></h3><button type="button" class="link" id="pl-back">Examples</button></div>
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
      if (parsed.kind === "puzzle" && parsed.rooms !== undefined) {
        const stars = parsed.puzzle.field?.kind === "stars" ? parsed.puzzle.field.count : 0;
        el("summary").textContent =
          `${name} · ${width}×${height} · ${parsed.rooms} ${parsed.rooms === 1 ? "room" : "rooms"}` +
          (stars ? ` · ${stars} ${stars === 1 ? "star" : "stars"} per room` : "");
      }
      if (parsed.kind === "grid") {
        const { grid } = parsed,
          g = checkGrid(grid),
          game = grid.loops!;
        el("grid").innerHTML =
          `<svg viewBox="${gridBox(g)}" role="img" aria-label="Puzzle preview">${gridSVG(grid, g)}</svg>`;
        el("note").textContent = grid.sums ? grid.sums.kind === "kakuro"
          ? "Tap a triangle or a cell in its run to compare possible totals."
          : "Tap a clue to compare sums, or choose a blank cell to preview a new clue."
          : grid.rooms ? "Drag to paint a new room, or tap one to resize it. Find the copy under Saved grids." : grid.template
          ? "Choose a number to compare replacements. The grid is saved under Saved grids."
          : game.yajilin
            ? "Edit arrows, then test loop segments or shading."
            : game.pearls
              ? "Tap cells to set white or black pearls."
              : "Choose a count and tap squares to set clues.";
        el("rules").textContent = grid.sums ? crossRules[grid.sums.kind] : grid.rooms ? roomDescription(grid.rooms) : grid.template
          ? templateRules(grid.template.definition)
          : game.yajilin
            ? yajilinRules
            : game.pearls
              ? pearlRules
              : borderRules;
      } else {
        const q = parsed.puzzle,
          n = q.n;
        const margin =
          "latin" in parsed && parsed.latin === "skyscrapers"
            ? 0.83
            : q.field?.kind === "template"
              ? 0.33
              : 0.05;
        const extra = q.field?.kind === "streams" ? streamMargin(q.field) : 0;
        const size = n + 2 * margin + extra + (q.field?.kind === "ships" ? 0.8 : 0);
        el("grid").innerHTML =
          `<svg viewBox="${-margin - extra} ${-margin - extra} ${size} ${size}" role="img" aria-label="Puzzle preview">${board(q, { selected: [], hidden: new Set() })}</svg>`;
        if (q.field?.kind === "ships" || q.field?.kind === "park")
          el("grid").insertAdjacentHTML("beforeend", `<div class="bank-strip">${bankSummary(q.field)}</div>`);
        el("note").textContent = parsed.name === "Nonogram"
          ? "A 0 marks an empty line. Tap a margin in the editor to compare replacements."
          : q.field
          ? (previewNotes[q.field.kind] ?? "Open a copy to edit the clues.")
          : q.fill
            ? "Each number gives the size of its region. Tap a cell to explore sizes and borders."
            : q.route
              ? q.route.kind === "loop"
                ? "Draw one loop through every unblocked cell. Open a copy to compare block placements."
                : q.route.cover === "some"
                  ? "Connect each pair without crossing. Cells may be left unused."
                  : "Connect matching letters without crossing. Every cell must be used."
            : parsed.latin
              ? {
                  kropki:
                    "All dots are given. Either color is legal on 1–2. Use Draft markers to reopen blank edges.",
                  minarism:
                    "Numbers show differences. The narrow end of each inequality points to the smaller digit.",
                  skyscrapers:
                    "Each clue counts buildings visible from that side. Tap a margin to compare heights.",
                }[parsed.latin]
              : q.elements.length
                ? "Rows and columns use each digit once. Products open as editable multiplication cages."
                : "Standard rows, columns and boxes. Only the givens come from the link.";
        el("rules").textContent = rulesText(q);
      }
      el("preview").hidden = false;
      next = parsed;
    } catch (e) {
      el("error").textContent = (e as Error).message;
    }
  }
  const find = el("find") as HTMLInputElement;
  const buttons = [...host.querySelectorAll<HTMLButtonElement>("[data-pl-example]")];
  const filter = () => {
    const terms = find.value.trim().toLowerCase().replaceAll("×", "x").split(/\s+/);
    let count = 0;
    buttons.forEach((b, i) => {
      b.hidden = !terms.every((word) => samples[i].search.includes(word));
      if (!b.hidden) count++;
    });
    el("total").textContent = count ? `${count} of ${samples.length}` : "No matches";
  };
  filter();
  find.oninput = filter;
  find.onkeydown = (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    buttons.find((b) => !b.hidden)?.click();
  };
  el("back").onclick = () => {
    input.value = "";
    show();
    find.focus();
    find.select();
  };
  for (const b of buttons) {
    b.onclick = () => {
      input.value = samples[+b.dataset.plExample!].url;
      show();
      check.focus({ preventScroll: true });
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
  let detail = "";
  if (!("format" in p) && p.field?.kind === "aqre") {
    const { moved } = alignedAqre(p.n, p.field);
    if (moved)
      detail = `The player moves ${moved} ${moved === 1 ? "count" : "counts"} to the top of each room’s leftmost column. `;
  }
  if (!("format" in p) && p.elements[0]?.kind === "tomtom")
    detail = "The player shows the cages as room walls and omits the multiplication signs. ";
  if (option.url.includes("?kropki/")) detail = "All dots are given. Either color is legal on 1–2. ";
  return `<div class="pl-export">
    <label>puzz.link<input id="pl-url" readonly value="${esc(option.url)}"></label>
    <div class="pair">${"format" in p ? '<button id="cg-copy-player" class="btn" type="button">Copy puzz.link</button>' : button("copy-player", "Copy puzz.link")}<a class="btn" href="${esc(option.url)}" target="_blank" rel="noopener noreferrer">Open player</a></div>
    <small>${detail}Only public clues are encoded. Keep the editable file for credit and private notes.</small></div>`;
}
