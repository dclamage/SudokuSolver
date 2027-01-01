import { canBeStreams, penpaStreams } from "./penpa-streams.js";
import { streamMargin } from "./streams.js";
import { canBeAqre, penpaAqre } from "./penpa-aqre.js";
import { inventoryKind, penpaPieces } from "./penpa-pieces.js";
import { bankSummary } from "./inventory-controls.js";
import { hasArithmeticCages, penpaTomTom } from "./penpa-tomtom.js";
import { rulesText } from "./scene.js";
import {
  canBeMines,
  penpaMines,
  penpaSight,
  sightStyle,
  penpaKurotto,
  hasKurottoCircles,
  penpaNurikabe,
} from "./penpa-islands.js";
import { plainNumbers } from "./penpa-numbers.js";
import { yajilinRules } from "./yajilin.js";
import { canBeFill, penpaFill } from "./penpa-fill.js";
import { fillDescription } from "./fillomino.js";
import { board } from "./board.js";
import { checkGrid, presets, type CustomGrid } from "./custom-grid.js";
import { pearlRules, borderRules } from "./grid-loops.js";
import { gridSVG, gridBox } from "./grid-svg.js";
import { hasSkyMargin, penpaSky, skyRules } from "./penpa-sky.js";
import { grayOnly, penpaLoop, penpaLoopKind } from "./penpa-loops.js";
import { fieldDescription, fieldTitles } from "./fields.js";
import type { Puzzle } from "./model.js";
import { penpaData, penpaLimit, type PenpaData } from "./penpa-data.js";
import { hasTapaWildcards, penpaSettings, penpaLayout } from "./penpa-layout.js";
import { Tasks } from "./session.js";
import { heading } from "./ui.js";

export function penpaEditor(host: HTMLElement, open: (p: Puzzle) => void, openGrid: (p: CustomGrid) => void) {
  host.innerHTML =
    heading("Import from Penpa+", "dismiss") +
    `
    <div class="stack">
    <label>Direct link<textarea id="pp-link" maxlength="${penpaLimit}" rows="2" spellcheck="false" autocapitalize="none" autocomplete="off" placeholder="Paste a Penpa+ solve link"></textarea></label>
    <small id="pp-help">For Cross the Streams, Aqre, Minesweeper, Battleships, Statue Park, Tapa, Star Battle, LITS, Masyu, Slitherlink, Yajilin, Nurikabe, Kurotto, Cave, Kuromasu, Fillomino, TomTom and Skyscrapers. The link is read on this device. Only the editable puzzle is saved.</small>
    <label id="pp-park" hidden>Gray cells in Statue Park<select id="pp-surface">
    <option value="">Choose their meaning…</option><option value="clear">Must be clear</option><option value="art">Artwork only</option></select></label>
    <label id="pp-blocks" class="flex" hidden><input type="checkbox" id="pp-gray">Treat gray cells without arrows as Yajilin blocks.</label>
    <label id="pp-wildcard" class="flex" hidden><input type="checkbox" id="pp-positive">Each ? means one shaded run of positive length. Zero is excluded.</label>
    <label id="pp-plain" hidden>Read these numbers as<select id="pp-numbers">
      <option value="">Choose a puzzle type…</option>
      <option value="mines">Minesweeper counts</option>
      <option value="cave">Cave sight lines</option>
      <option value="kuromasu">Kuromasu sight lines</option>
      <option value="kurotto">Kurotto group sizes</option>
      <option value="nurikabe">Nurikabe islands</option>
      <option value="fill">Fillomino sizes</option>
      <option value="slitherlink">Slitherlink counts</option>
    </select></label>
    <label id="pp-cages" hidden>Read these room numbers as<select id="pp-cage-game">
      <option value="">Choose a puzzle type…</option>
      <option value="aqre">Aqre dark counts</option><option value="tomtom">TomTom results</option>
    </select></label>
    <label id="pp-rooms" hidden>Use the outlined rooms for<select id="pp-type">
      <option value="stars">Star Battle</option><option value="lits">LITS</option><option value="aqre">Aqre</option>
    </select></label>
    <label id="pp-choice" hidden>Stars per row, column and region<select id="pp-stars"></select></label>
    <div id="pp-message" role="status"></div>
    <div id="pp-preview" hidden>
      <div class="pp-summary">
        <div><b id="pp-size"></b><small id="pp-title"></small></div>
        <div id="pp-grid"></div>
        <div class="pp-details">
          <span id="pp-match"></span>
          <div id="pp-omitted" class="danger"></div>
          <details><summary>Compare rules</summary><p class="help" id="pp-rules"></p><b>From the link</b><p id="pp-original" class="help"></p></details>
        </div>
      </div>
      <div id="pp-result" role="status"></div>
      <div class="pp-actions">
       <button id="pp-check" class="link">Check uniqueness</button>
       <button id="pp-open" class="primary">Open a copy</button>
      </div>
    </div>
   </div>`;
  const get = (id: string) => host.querySelector<HTMLElement>("#pp-" + id)!;
  const link = get("link") as HTMLTextAreaElement;
  const cages = get("cage-game") as HTMLSelectElement;
  const numbers = get("numbers") as HTMLSelectElement;
  const type = get("type") as HTMLSelectElement;
  const stars = get("stars") as HTMLSelectElement;
  const preview = get("preview"),
    status = get("message"),
    result = get("result"),
    check = get("check");
  const surface = get("surface") as HTMLSelectElement;
  const gray = get("gray") as HTMLInputElement;
  const positive = get("positive") as HTMLInputElement;
  let data: PenpaData | undefined,
    puzzle: Puzzle | undefined,
    grid: CustomGrid | undefined,
    version = 0;
  const tasks = new Tasks();
  function cancel() {
    tasks.cancel();
    check.textContent = "Check uniqueness";
    result.textContent = "";
    preview.hidden = true;
    puzzle = undefined;
    grid = undefined;
    status.textContent = status.className = "";
  }
  function error(e: unknown) {
    status.className = "danger";
    status.textContent = (e as Error).message;
  }
  function show() {
    cancel();
    if (!data) return;
    try {
      const bank = inventoryKind(data);
      if (bank) {
        if (bank === "park" && data.q.surface && Object.keys(data.q.surface).length) {
          get("park").hidden = false;
          if (!surface.value) throw Error("Choose whether gray cells must stay clear.");
        }
        const { p, checked } = penpaPieces(
          data,
          bank,
          surface.value === "art" ? "art" : surface.value === "clear" ? "clear" : undefined,
        );
        puzzle = p;
        const f = p.field!;
        if (f.kind !== "ships" && f.kind !== "park") throw Error("Choose an inventory puzzle.");
        const title = fieldTitles[bank],
          size = p.n + (bank === "ships" ? 0.9 : 0.1);
        get("size").textContent = `${title} · ${p.n}×${p.n} · ${f.pieces.length} piece${f.pieces.length === 1 ? "" : "s"}`;
        get("title").textContent = [p.title, p.author].filter(Boolean).join(" · ");
        get("rules").textContent = rulesText(p);
        get("grid").innerHTML =
          `<svg viewBox="-.05 -.05 ${size} ${size}" role="img" aria-label="Puzzle preview">${board(p, { selected: [], hidden: new Set() })}</svg><div class="bank-strip">${bankSummary(f)}</div>`;
        finishPreview(title, checked, "Check the piece inventory and rules below.");
        get("omitted").className = "help";
        return;
      }
      if (canBeStreams(data)) {
        const { p, checked, formatting } = penpaStreams(data);
        puzzle = p;
        const f = p.field!;
        if (f.kind !== "streams") throw Error("Choose Cross the Streams.");
        const margin = streamMargin(f) + 0.05, size = p.n + margin + 0.05;
        get("size").textContent = `Cross the Streams · ${p.n}×${p.n} · ${f.runs.filter(Boolean).length} lines`;
        get("title").textContent = [p.title, p.author].filter(Boolean).join(" · ");
        get("rules").textContent = rulesText(p);
        get("grid").innerHTML =
          `<svg viewBox="${-margin} ${-margin} ${size} ${size}" role="img" aria-label="Puzzle preview">${board(p, { selected: [], hidden: new Set() })}</svg>`;
        finishPreview("Cross the Streams", checked, formatting ? "Grid and margin strokes are omitted. Check that they are decorative." : "");
        return;
      }
      const aqre = canBeAqre(data);
      if (aqre && hasArithmeticCages(data)) {
        get("cages").hidden = false;
        if (!cages.value) {
          status.textContent = "Choose what the room numbers mean before checking the answer.";
          return;
        }
      }
      if ((aqre && cages.value !== "tomtom") || (!get("rooms").hidden && type.value === "aqre")) {
        get("choice").hidden = true;
        const { p, checked } = penpaAqre(data);
        puzzle = p;
        const f = p.field!;
        if (f.kind !== "aqre") throw Error("Choose Aqre.");
        get("size").textContent =
          `Aqre · ${p.n}×${p.n} · ${f.counts.filter((v) => v >= 0).length} numbered rooms`;
        get("title").textContent = [p.title, p.author].filter(Boolean).join(" · ");
        get("rules").textContent = rulesText(p);
        get("grid").innerHTML =
          `<svg viewBox="-.05 -.05 ${p.n + 0.1} ${p.n + 0.1}" role="img" aria-label="Puzzle preview">${board(p, { selected: [], hidden: new Set() })}</svg>`;
        finishPreview("Aqre", checked, "");
        return;
      }
      if (hasArithmeticCages(data)) {
        const { p, checked, notes, numeric } = penpaTomTom(data);
        puzzle = p;
        get("size").textContent = `TomTom · ${p.n}×${p.n} · ${numeric} numbered cage${numeric === 1 ? "" : "s"}`;
        get("title").textContent = [p.title, p.author].filter(Boolean).join(" · ");
        get("rules").textContent = rulesText(p);
        get("grid").innerHTML =
          `<svg viewBox="-.05 -.05 ${p.n + 0.1} ${p.n + 0.1}" role="img" aria-label="Puzzle preview">${board(p, { selected: [], hidden: new Set() })}</svg>`;
        finishPreview("TomTom", checked, notes || "Check the arithmetic rules below.");
        return;
      }
      if (hasSkyMargin(data)) {
        const { p, checked } = penpaSky(data);
        puzzle = p;
        get("size").textContent = `Skyscrapers · ${p.n}×${p.n} · ${p.elements.length} views`;
        get("title").textContent = [p.title, p.author].filter(Boolean).join(" · ");
        get("rules").textContent = skyRules;
        get("grid").innerHTML =
          `<svg viewBox="-1 -1 ${p.n + 2} ${p.n + 2}" role="img" aria-label="Puzzle preview">${board(p, { selected: [], hidden: new Set() })}</svg>`;
        finishPreview(
          "Skyscrapers",
          checked,
          "Outside numbers count visible buildings. Check the rules below.",
        );
        return;
      }
      const style = sightStyle(data);
      const circles = hasKurottoCircles(data);
      const mines = canBeMines(data),
        fill = canBeFill(data);
      if (mines || circles || fill) {
        const types: string[] = [];
        if (mines) types.push("mines");
        if (style) types.push("cave", "kuromasu");
        if (circles) types.push("kurotto");
        else if (fill) {
          types.push("fill");
          // A valid island layout leaves room for a nonempty sea.
          if (plainNumbers(data, data.n * data.n).reduce((sum, [, size]) => sum + size, 0) < data.n * data.n)
            types.push("nurikabe");
        }
        if (!circles && penpaLoopKind(data) === "slitherlink") types.push("slitherlink");
        const ambiguous = types.length > 1;
        for (const option of numbers.options)
          option.hidden = option.disabled = !!option.value && !types.includes(option.value);
        get("plain").hidden = !ambiguous;
        if (ambiguous && !numbers.value) {
          status.textContent =
            "Choose what the numbers mean before checking the answer." +
            (data.instructions ? " From the link — " + data.instructions : "");
          return;
        }
        const type = ambiguous ? numbers.value : types[0];
        if (type !== "slitherlink") {
          const { p, checked } =
            type === "mines"
              ? penpaMines(data)
              : type === "cave" || type === "kuromasu"
                ? penpaSight(data, type)
                : type === "kurotto"
                  ? penpaKurotto(data)
                  : type === "nurikabe"
                    ? penpaNurikabe(data)
                    : penpaFill(data);
          puzzle = p;
          const title = p.field ? fieldTitles[p.field.kind] : "Fillomino";
          const unit =
            type === "mines"
              ? "counts"
              : type === "kurotto"
                ? "circles"
                : type === "cave" || type === "kuromasu"
                  ? "sight clues"
                  : "sizes";
          get("size").textContent =
            `${title} · ${p.n}×${p.n} · ${(p.field?.clues ?? p.givens).filter(Boolean).length} ${unit}`;
          get("title").textContent = [p.title, p.author].filter(Boolean).join(" · ");
          get("rules").textContent = p.field ? fieldDescription(p.field, p.n) : fillDescription(p.fill!);
          get("grid").innerHTML =
            `<svg viewBox="-.05 -.05 ${p.n + 0.1} ${p.n + 0.1}" role="img" aria-label="Puzzle preview">${board(p, { selected: [], hidden: new Set() })}</svg>`;
          finishPreview(
            title,
            checked,
            type === "mines"
              ? "No mine total assumed. Set one in Minesweeper if needed."
              : type === "kurotto"
                ? "Blank circles stay light and have no count."
                : p.field
                  ? ""
                  : "Numbers give region sizes. Confirm the rules below.",
          );
          return;
        }
      }
      if (grayOnly(data) && !gray.checked) {
        get("blocks").hidden = false;
        status.textContent =
          "The drawing has gray cells but no arrows. Confirm the rule above to continue." +
          (data.instructions ? " From the link — " + data.instructions : "");
        return;
      }
      if (penpaLoopKind(data) || gray.checked) {
        const { kind, p, count, checked } = penpaLoop(data, gray.checked);
        const g = checkGrid(p);
        grid = p;
        get("size").textContent =
          `${presets[kind]} · ${p.n}×${p.n} · ${count} ${kind === "yajilin" ? "clue cells" : kind === "masyu" ? "pearls" : "counts"}`;
        get("title").textContent = p.title;
        get("rules").textContent =
          kind === "yajilin" ? yajilinRules : kind === "masyu" ? pearlRules : borderRules;
        get("grid").innerHTML =
          `<svg viewBox="${gridBox(g)}" role="img" aria-label="Puzzle preview">${gridSVG(p, g)}</svg>`;
        finishPreview(
          presets[kind],
          checked,
          kind === "yajilin"
            ? "Gray cells are blocked. Cell outlines are redrawn. Check the rules below."
            : kind === "slitherlink"
              ? "Numbers are read as border counts. Confirm the rules below."
              : "",
        );
        return;
      }
      const settings = penpaSettings(data);
      const { quota } = settings;
      if (settings.kind === "tapa" && hasTapaWildcards(data) && !positive.checked) {
        status.textContent = "The drawing does not specify what ? means. Confirm the rule above to continue.";
        get("original").textContent = "";
        if (data.instructions) status.textContent += " From the link — " + data.instructions;
        return;
      }
      const use = type.value === "lits" ? "lits" : "stars";
      const kind = settings.roomsOnly ? use : settings.kind;
      get("choice").hidden = kind !== "stars" || !!quota;
      if (kind === "stars" && !quota && !stars.value) return;
      const { p, checked, ignored } = penpaLayout(data, Number(stars.value), use, positive.checked);
      const f = p.field!;
      puzzle = p;
      const info =
        f.kind === "stars"
          ? `${f.count} per region`
          : f.kind === "lits"
            ? `${new Set(f.areas).size} rooms`
            : `${f.clues.filter(Boolean).length} clues`;
      get("size").textContent = `${fieldTitles[kind]} · ${p.n}×${p.n} · ${info}`;
      get("title").textContent = [data.title, p.author].filter(Boolean).join(" · ");
      get("rules").textContent = fieldDescription(f, p.n);
      get("grid").innerHTML =
        `<svg viewBox="-.05 -.05 ${p.n + 0.1} ${p.n + 0.1}" role="img" aria-label="Puzzle preview">${board(p, { selected: [], hidden: new Set() })}</svg>`;
      finishPreview(
        fieldTitles[kind],
        checked,
        ignored.length ? "Left out " + ignored.join(", ") + ". Check that these marks are decorative." : "",
      );
    } catch (e) {
      error(e);
    }
  }
  function finishPreview(title: string, checked: boolean, note: string) {
    get("match").textContent = checked ? "The supplied answer fits these rules." : "No answer key supplied.";
    get("match").className = checked ? "lab-ok" : "";
    get("omitted").className = grid || !puzzle?.field || puzzle.field.kind === "kurotto" ? "help" : "danger";
    get("omitted").textContent = note;
    get("original").textContent = data!.instructions || "No instructions supplied.";
    get("open").textContent = "Open as " + title;
    preview.hidden = false;
  }
  cages.onchange =
    surface.onchange =
    gray.onchange =
    numbers.onchange =
    positive.onchange =
    type.onchange =
    stars.onchange =
      show;
  link.oninput = async () => {
    const current = ++version;
    data = undefined;
    cancel();
    get("park").hidden = true;
    cages.value = "";
    get("cages").hidden = true;
    surface.value = "";
    gray.checked = positive.checked = false;
    get("blocks").hidden = true;
    numbers.value = "";
    get("plain").hidden = true;
    get("wildcard").hidden = get("rooms").hidden = get("choice").hidden = true;
    get("help").hidden = !!link.value;
    if (!link.value.trim()) return;
    status.textContent = "Reading the drawing…";
    try {
      const next = await penpaData(link.value);
      if (current !== version) return;
      data = next;
      link.blur();
      if (
        inventoryKind(next) ||
        canBeStreams(next) ||
        canBeAqre(next) ||
        hasArithmeticCages(next) ||
        hasSkyMargin(next) ||
        hasKurottoCircles(next) ||
        canBeMines(next) ||
        canBeFill(next) ||
        penpaLoopKind(next) ||
        grayOnly(next)
      )
        return show();
      const settings = penpaSettings(next);
      get("wildcard").hidden = settings.kind !== "tapa" || !hasTapaWildcards(next);
      get("rooms").hidden = !settings.roomsOnly;
      type.value = settings.kind;
      stars.replaceChildren(new Option("Choose the star count…", ""));
      for (let d = 1; d <= Math.ceil(data.n / 2); d++) stars.add(new Option(String(d), String(d)));
      show();
    } catch (e) {
      if (current === version) error(e);
    }
  };
  check.onclick = () => {
    if (!puzzle && !grid) return;
    if (tasks.pending) {
      tasks.cancel();
      result.textContent = "Check stopped.";
      check.textContent = "Check uniqueness";
      return;
    }
    result.textContent = "Counting solutions…";
    check.textContent = "Stop checking";
    const finish = (text: string) => {
      result.textContent = text;
      check.textContent = "Check uniqueness";
    };
    tasks.run<{ count: number }>(
      puzzle,
      grid ? { op: "custom-grid", request: { grid, cap: 2 } } : { op: "count", cap: 2 },
      (s) => finish(s.count === 0 ? "No solution" : s.count === 1 ? "Unique solution" : "Multiple solutions"),
      finish,
    );
  };
  get("open").onclick = () => {
    if (grid) openGrid(grid);
    else if (puzzle) open(puzzle);
  };
  link.focus();
  return () => {
    version++;
    tasks.cancel();
  };
}
