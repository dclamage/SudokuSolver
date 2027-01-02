import { streamBoard, streamControls } from "./stream-controls.js";
import { pictureRuns, runPreset, setRunPreset } from "./streams.js";
import { fleetBoard, inventoryControls, inventoryPanel } from "./inventory-controls.js";
import { partMarks, partNames } from "./pieces.js";
import { aqreTools, aqreControls } from "./aqre-controls.js";
import { missingCounts } from "./aqre.js";
import { applyClueEdit, exampleClues } from "./example-clues.js";
import type { ClueImpact } from "./example-survey.js";
import { clueMineSketch, clueSafeCells, mineBase, mineRing } from "./mines.js";
import { hasSight } from "./sight-lines.js";
import { islandOptions, islandLabel, unfinished } from "./island-options.js";
import type { IslandOption } from "./island-survey.js";
import { blankCircle, circleBase } from "./kurotto.js";
import { tapaEditor } from "./tapa-editor.js";
import { litsControls, roomTools } from "./lits-controls.js";
import { type Puzzle, range, rc, symbol, validate } from "./model.js";
import {
  standalone,
  fieldDescription,
  numberColors,
  fieldName,
  fieldSymbol,
  fieldTitle,
  type Genre,
  newField,
  type Field,
} from "./fields.js";
import { heading, options, countLabel } from "./ui.js";
import { clueOverlay } from "./board.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import type { Survey } from "./layout-analysis.js";
import type { Search } from "./engine.js";

export { standalone } from "./fields.js";
type Draft = Puzzle & { field: Field };
export function fieldEditor(
  host: HTMLElement,
  p: Puzzle,
  layout: Genre | "nonogram",
  save: (puzzle: Puzzle, create: boolean) => void,
) {
  const kind = layout === "nonogram" ? "streams" : layout;
  if (kind === "tapa") return tapaEditor(host, p, save, (n) => standalone(kind, n));
  const editing = p.field?.kind === kind;
  const tasks = new Tasks();
  const drafts = new Map<string, Draft>();
  const get = (id: string) => host.querySelector<HTMLElement>("#" + id)!;
  const button = (id: string) => get(id) as HTMLButtonElement;
  let timer = 0,
    brush = 1,
    stroke = 1;
  let draft: Draft;
  const history: {
    clues: number[];
    areas?: number[];
    counts?: number[];
    runs?: string[];
    picture?: number[];
    connected?: number;
    noSquare?: number;
    pieces?: string[];
    totals?: number[];
    total?: number;
    requiredColors?: number;
    allowEmpty?: boolean;
    circled?: boolean;
  }[] = [];
  let runEditor: ReturnType<typeof streamControls> | undefined;
  let roomEditor: ReturnType<typeof litsControls> | undefined;
  function stop() {
    tasks.cancel();
    clearTimeout(timer);
  }
  function open(key: string) {
    roomEditor?.close();
    roomEditor = undefined;
    runEditor?.close();
    runEditor = undefined;
    stop();
    const existing = drafts.get(key);
    draft =
      existing ??
      ((editing
        ? structuredClone(p)
        : key === "digits"
          ? { ...p, field: newField(p.n, kind, true) }
          : standalone(layout, +key)) as Draft);
    if (!existing && !editing && key === "digits" && layout === "nonogram" && draft.field.kind === "streams")
      setRunPreset(draft.field, layout);
    if (
      !existing &&
      !editing &&
      key === "digits" &&
      !p.chaos &&
      draft.field.kind === "stars" &&
      new Set(draft.regions).size !== p.n
    )
      draft.field.regions = false;
    drafts.set(key, draft);
    history.length = 0;
    brush =
      kind === "mines"
        ? mineBase + 1
        : kind === "kurotto"
          ? circleBase + 1
          : kind === "nurikabe" || hasSight(kind)
            ? 4
            : 1;
    render();
  }
  function render() {
    const { n, field: f } = draft;
    const digits = range(n).map((i) => i + 1);
    const create = !editing && !f.digits;
    const bank = f.kind === "ships" || f.kind === "park";
    const mines = f.kind === "mines",
      rings = f.kind === "kurotto",
      sight = hasSight(f.kind),
      numbered = mines || bank || sight || f.kind === "nurikabe" || rings;
    const sizeBase = mines ? mineBase : rings ? circleBase : 3;
    const first = mines || rings ? 0 : 1;
    const lastQuick = sizeBase + first + (mines ? 8 : 4);
    const grid = `<div class="paint-grid${bank ? " piece-grid" : ""}" id="field-grid"></div>`;
    const parts =
      kind === "ships"
        ? `<div class="ship-parts">${[3, 8, 4, 5, 6, 7].map((v) => `<button data-paint="${v}" title="${partNames[v]}" aria-label="${partNames[v]}">${partMarks[v]}</button>`).join("")}</div>`
        : "";
    const tags = (v: number) =>
      `<button class="btn" data-paint="${v}" aria-pressed="${brush === v}">${v ? fieldName(f, v) : "Erase"}</button>`;
    const modes = (id: string, label: string, selected: number) =>
      `<label>${label}<select id="${id}">${[3, 1, 2, 0].map((i) => `<option value="${i}" ${i === selected ? "selected" : ""}>${["Off", "Dark only", "Light only", "Both colors"][i]}</option>`).join("")}</select></label>`;
    const colorField = f.kind === "cave" || f.kind === "kuromasu" || f.kind === "kurotto" ? f : undefined;
    const canGuide = numbered;
    const guideLabel = f.kind === "nurikabe" ? "Move island numbers"
      : f.kind === "ships" ? "Paint parts from example"
      : f.kind === "park" ? "Paint circles from example" : "Paint counts from example";
    const goals = !!draft.intentions?.length;
    const rules =
      f.kind === "snake"
        ? `<div class="lab-line"><label>Egg sizes · one per egg<input id="egg-sizes" value="${f.sizes.join(", ")}" autocomplete="off"></label><label>Size clue<select id="egg-brush"></select></label></div>
      <small id="egg-summary"></small>`
        : f.kind === "stars"
          ? `<div class="lab-line"><label>Stars per row and column<select id="star-count">${options(digits.slice(0, Math.ceil(n / 2)), f.count)}</select></label></div><label class="flex"><input type="checkbox" id="star-areas" ${f.regions ? "checked" : ""}>Same count in each region</label>`
          : f.kind === "lits"
            ? roomTools
            : f.kind === "streams"
              ? `<label>Run rules<select id="run-rules"><option value="nonogram">Nonogram</option><option value="streams">Cross the Streams</option><option value="custom" disabled>Custom</option></select></label>
              <div class="lab-line">${modes("run-connected", "Connectivity", f.connected ?? 1)}${modes("run-square", "No solid 2×2", f.noSquare ?? 1)}</div>`
            : f.kind === "yin"
              ? `<div class="lab-line">${modes("yin-connected", "Connectivity", f.connected)}${modes("yin-square", "No solid 2×2", f.noSquare)}</div>`
              : "";
    host.innerHTML =
      heading(fieldTitle(f), "dismiss") +
      `<div class="lab-body">
      <section class="lab-board">
      ${canGuide ? `<div id="guide-tools" hidden><b id="guide-source"></b><button class="btn" id="guide-exit">Done</button><small id="guide-tip"></small></div>` : ""}
      ${
        numbered
          ? `<div id="island-pager" hidden><strong></strong>
          <button class="btn" aria-label="Previous choices">‹</button><span></span><button class="btn" aria-label="Next choices">›</button>
        </div><div id="island-list" role="group" aria-label="Clue choices and answers left" hidden></div><div class="island-sizes${mines ? " mine-counts" : ""}" role="group" aria-label="${mines ? "Nearby mines" : sight ? "Sight count" : rings ? "Circle count" : "Island size"}">
        ${range(bank ? 0 : mines ? 9 : 5)
          .map(
            (k) =>
              `<button class="btn" data-paint="${sizeBase + first + k}" aria-label="${mines ? "Nearby mines" : sight ? "Sees" : rings ? "Circle" : "Island of"} ${k + first}">${k + first}</button>`,
          )
          .join("")}
        <input ${mines ? "hidden" : ""} type="number" inputmode="numeric" min="${first}" max="${sight ? 2 * n - 1 : n * n - Number(rings)}" id="island-size" aria-label="${sight ? "Other sight count" : rings ? "Other circle count" : "Other island size"}" placeholder="${first + 5}+">
      </div>`
          : ""
      }
      <div class="brushes field-brushes">${rings ? `<button class="btn" data-paint="${blankCircle}" aria-pressed="false" aria-label="Blank circle">○ Blank</button>` : ""}${tags(1)}${tags(2)}${kind === "snake" ? tags(3) + '<button class="btn" id="size-tool">Size</button>' : ""}${tags(0)}</div>
      ${kind === "aqre" ? aqreTools : ""}
      ${parts}${kind === "ships" ? fleetBoard(n, grid) : kind === "streams" ? streamBoard(n, grid) : grid}
      <div class="spread"><small id="field-total"></small><button class="link" id="field-undo">Undo stroke</button><button class="link" id="field-clear">Clear</button></div>
      </section>
      <section class="lab-controls">
      ${
        editing
          ? ""
          : `<div class="lab-line"><label>Apply to<select id="field-mode"><option value="new">New puzzle</option>${p.field ? "" : `<option value="digits" ${f.digits ? "selected" : ""}>Current ${p.n}×${p.n} digits</option>`}</select></label>${
              create
                ? `<label>Size<select id="field-order">${options(
                    range(13).map((i) => i + 4),
                    n,
                  )}</select></label>`
                : ""
            }</div>`
      }
      ${rules}
      ${colorField ? `<label>Must appear<select id="field-required">${["Neither required", "Dark (puzz.link)", "Light", "Both colors"].map((text, k) => `<option value="${k}" ${numberColors(colorField) === k ? "selected" : ""}>${text}</option>`).join("")}</select></label>` : ""}
      ${f.kind==="nurikabe" ? `<label class="flex"><input type="checkbox" id="empty-sea" ${f.emptySea ? "checked" : ""}>Allow an empty sea (puzz.link)</label>` : ""}
      ${f.kind==="streams" ? `<label class="flex"><input type="checkbox" id="empty-streams" ${f.allowEmpty ? "checked" : ""}>Allow all light (puzz.link)</label>` : ""}
      ${f.kind==="park" && n === 4 ? `<label class="flex"><input type="checkbox" id="full-park" ${f.allowFull ? "checked" : ""}>Allow a piece to cover the whole grid</label>` : ""}
      ${mines ? `<label class="flex">Total mines<input type="number" id="mine-total" inputmode="numeric" min="0" max="${n * n}" placeholder="Optional" value="${f.total ?? ""}"></label>` : ""}
      ${f.kind === "cave" || f.kind === "kuromasu" ? `<label class="flex"><input type="checkbox" id="field-circled" ${f.circled ? "checked" : ""}>Circle the numbers</label>` : ""}
      ${f.digits && f.kind !== "snake" ? `<div class="spread"><b>Allowed on ${mines ? "mines" : kind === "stars" ? "stars" : "dark cells"}</b><button class="link" id="field-odd">Odd</button><button class="link" id="field-any">Any</button></div><div class="dark-digits">${digits.map((d) => `<button data-allow="${d}">${symbol(d)}</button>`).join("")}</div>` : ""}
      <div class="preview-box">
        <div class="spread"><b role="status" id="field-status"></b>${numbered ? '<button id="field-compare">Compare cell</button>' : ""}<button class="link" id="field-cancel">Stop</button></div>
        <div class="lab-actions"><button id="field-clues">Clues</button><button id="field-forced">Forced</button><button id="field-example">Example</button><button id="field-impact">Impact</button></div>
        <div id="impact-tools" hidden><label>Count cap <input type="number" id="impact-cap" min="1" max="10000" value="${n < 8 ? 100 : 5}"></label><span id="impact-key"></span>${numbered ? '<label id="island-filter" hidden><input type="checkbox" id="island-all"> Show ×</label>' : ""}</div>
        <small id="field-note"></small>
        ${canGuide ? `<button id="guide-start" hidden>${guideLabel}</button>${goals ? '<button id="guide-intended">Use intended answer</button>' : ""}` : ""}
        ${kind === "aqre" ? '<button id="aq-fill" hidden>Fill missing room counts</button>' : ""}
        ${mines ? '<button id="mine-example" hidden>Clue empty safe cells from example</button><button id="mine-sketch" hidden>Hide marked mines and fill counts</button>' : ""}
        ${numbered ? '<button class="link" id="island-finish" hidden>Finish check</button>' : ""}
      </div>
      ${f.kind === "ships" || f.kind === "park" ? inventoryPanel(f) : ""}
      <small id="field-description"></small>
      </section></div>
      <div class="lab-foot"><small>${f.digits ? "Counts include digits and layouts." : "Only layout choices count."}</small>
        ${editing && f.digits ? '<button id="field-delete" class="link danger">Remove</button>' : ""}
        <button id="field-save" class="primary">${create ? "Create puzzle" : editing ? "Save changes" : "Add to grid"}</button></div>`;
    let result: Search | undefined,
      forced: number[] | undefined,
      sample = 0;
    let mode: "clues" | "forced" | "example" | "impact" | "compare" | "guide" = "clues";
    let guide: ReturnType<typeof exampleClues> | undefined;
    let guideCounts: ClueImpact[] | undefined;
    let examples: number[][] | undefined;
    let picture: number[] | undefined;
    let lastPicture: { pixels: number[]; runs: string[] } | undefined;
    let guideStart = 0;
    let anchor = Math.max(0, f.clues.findIndex(Boolean)),
      rows: IslandOption[] = [];
    const showAll = get("island-all") as HTMLInputElement;
    const panel = get("island-list");
    const choices = numbered
      ? islandOptions(panel, f, n, goals, (v) => {
          if (v === f.clues[anchor]) return;
          saveStroke();
          f.clues[anchor] = v;
          // Every option replaces this same cell. Counts for all of them
          // stay valid when one is applied, even during a running check.
          result = undefined;
          forced = undefined;
          paint();
        })
      : undefined;
    let survey: Survey | undefined;
    const capInput = get("impact-cap") as HTMLInputElement;
    const countLabelFor = (k: number) => (k ? String(k) + (k === +capInput.value ? "+" : "") : "×");
    const status = get("field-status");
    const offset = f.digits ? n * n : 0;
    const saveStroke = () =>
      history.push({
        clues: f.clues.slice(),
        requiredColors: colorField?.requiredColors,
        circled: "circled" in f ? f.circled : undefined,
        areas: "areas" in f ? f.areas.slice() : undefined,
        runs: f.kind === "streams" ? f.runs.slice() : undefined,
        picture: picture?.slice(),
        connected: f.kind === "streams" ? f.connected : undefined,
        noSquare: f.kind === "streams" ? f.noSquare : undefined,
        allowEmpty: f.kind === "streams" ? f.allowEmpty : f.kind === "nurikabe" ? f.emptySea : f.kind === "park" ? f.allowFull : undefined,
        counts: f.kind === "aqre" ? f.counts.slice() : undefined,
        pieces: "pieces" in f ? f.pieces.slice() : undefined,
        total: mines ? f.total : undefined,
        totals: f.kind === "ships" ? f.totals.slice() : undefined,
      });
    if (f.kind === "streams") runEditor = streamControls(host, draft, f, saveStroke, check);
    const pieces =
      f.kind === "ships" || f.kind === "park" ? inventoryControls(host, n, f, saveStroke, check) : undefined;
    const tiles = paintGrid(
      get("field-grid"),
      draft,
      (i, start) => {
        if (picture && f.kind === "streams") {
          if (start) {
            saveStroke();
            stroke = picture[i] === 1 ? 2 : 1;
          }
          if (picture[i] === stroke) return;
          picture[i] = stroke;
          pictureRuns(n, f, picture, i);
          check();
          return;
        }
        if (roomEditor?.touch(i, start)) return;
        if (mode === "compare" && !capInput.reportValidity()) return;
        if (numbered && start) anchor = i;
        if (mode === "guide" && guide) {
          if (guideCounts && start && !capInput.reportValidity()) return;
          const change = guide.edit(f.clues, i);
          if (start) stroke = change ? Number(!!change.after) : -1;
          if (!change || stroke !== Number(!!change.after) || (!start && guide.islands)) return;
          if (start) saveStroke();
          applyClueEdit(f.clues, i, change);
          check(true);
          return;
        }
        if (mode === "compare") {
          if (start) compare();
          return;
        }
        if (numbered && !start && mode === "impact") return;
        if (numbered && !bank && !inputSize.reportValidity()) return;
        if (start) {
          saveStroke();
          stroke = f.clues[i] === brush ? 0 : brush;
        }
        if (
          f.kind === "snake" &&
          stroke === 3 &&
          f.clues[i] !== 3 &&
          f.clues.filter((v) => v === 3).length >= 2
        ) {
          get("field-note").textContent = "Both ends are placed. Erase one before moving it.";
          return;
        }
        f.clues[i] = stroke;
        check();
      },
      (f.digits && !draft.chaos) || kind === "stars",
    );
    get("field-grid").insertAdjacentHTML(
      "beforeend",
      clueOverlay("areas" in f ? { ...draft, field: undefined } : draft),
    );
    if ("areas" in f) {
      const repaint = () => {
        mode = "clues";
        paint();
      };
      roomEditor =
        f.kind === "aqre"
          ? aqreControls(host, draft, f, saveStroke, check, repaint)
          : litsControls(host, draft, f, saveStroke, check, repaint);
    }
    const sizes = get("egg-brush") as HTMLSelectElement;
    const inputSize = get("island-size") as HTMLInputElement;
    function paint() {
      for (const b of host.querySelectorAll<HTMLButtonElement>("[data-paint]"))
        b.setAttribute("aria-pressed", String(!roomEditor?.active() && brush === Number(b.dataset.paint)));
      if (sizes) {
        button("size-tool").setAttribute("aria-pressed", String(brush > 3));
        button("size-tool").textContent = "Size " + sizes.value;
        button("size-tool").disabled = !sizes.value;
      }
      if (f.kind !== "snake" && f.kind !== "template")
        for (const b of host.querySelectorAll<HTMLButtonElement>("[data-allow]"))
          b.setAttribute("aria-pressed", String(f.allowed.includes(+b.dataset.allow!)));
      for (const id of ["clues", "forced", "example", "impact"])
        button("field-" + id).setAttribute("aria-pressed", String(mode === id));
      button("field-undo").disabled = !history.length;
      const hasLabels = (f.kind === "streams" && f.runs.some(Boolean)) ||
        (f.kind === "aqre" && f.counts.some((v) => v >= 0));
      button("field-clear").disabled = !f.clues.some(Boolean) && !hasLabels;
      const comparing = mode === "compare";
      const active = mode === "guide" ? guide : undefined;
      const impacts = active && guideCounts;
      if (canGuide) {
        get("guide-tools").hidden = !active;
        get("guide-start").hidden = mode !== "example";
        if (goals) get("guide-intended").hidden = !!active || comparing;
      }
      get("impact-tools").hidden = mode !== "impact" && !comparing && !impacts;
      button("field-impact").setAttribute("aria-pressed", String(mode === "impact" || !!impacts));
      button("field-impact").disabled = numbered ? !result && !comparing && !active : !result?.count || !brush;
      if (numbered) {
        button("field-compare").setAttribute("aria-pressed", String(comparing));
        panel.hidden = !comparing;
        get("island-pager").hidden = !comparing;
        host.querySelector<HTMLElement>(".island-sizes")!.hidden = comparing || bank || !!active;
        if (kind === "ships") host.querySelector<HTMLElement>(".ship-parts")!.hidden = comparing || !!active;
        host.querySelector<HTMLElement>(".field-brushes")!.hidden = comparing || !!active;
        get("island-filter").hidden = !comparing;
        get("impact-key").hidden = comparing || !!active;
        const pending = impacts ? impacts.some(row => row && row.count === undefined) : comparing
          ? rows.some((t) => unfinished(t, goals))
          : mode === "impact" &&
            survey?.edits?.some((t, i) => (t.after || f.clues[i]) && unfinished(t, goals));
        get("island-finish").hidden = !pending;
        inputSize.setAttribute("data-selected", String(brush > lastQuick));
        if (brush <= lastQuick && document.activeElement !== inputSize) inputSize.value = "";
      }
      button("field-example").disabled = !result?.count;
      button("field-forced").disabled = !result?.count;
      const clueCount =
        f.clues.filter(Boolean).length +
        (f.kind === "streams" ? f.runs.filter(Boolean).length : 0) +
        (f.kind === "aqre" ? f.counts.filter((v) => v >= 0).length : 0);
      get("field-total").textContent = clueCount + (clueCount === 1 ? " clue" : " clues");
      if (f.kind === "nurikabe") {
        const sizes = f.clues.filter((v) => v > 3);
        const area = sizes.reduce((a, v) => a + v - 3, 0);
        get("field-total").textContent = area
          ? `${sizes.length} island${sizes.length === 1 ? "" : "s"} · ${area} land · ${area > n * n ? `${area - n * n} over` : `${n * n - area} sea`}`
          : "Choose a size and tap a cell";
      }
      const shown = examples ?? result?.samples;
      const sol = mode === "example" ? shown?.[sample] : active?.answer;
      if (f.kind === "aqre") button("aq-fill").hidden = !sol;
      if (mines) {
        button("mine-example").hidden = !sol || !!active;
        button("mine-sketch").hidden = mode !== "clues" || !f.clues.includes(1);
      }
      get("field-note").textContent = picture
        ? "Counts use public clues and rules. The picture stays private."
        : impacts
        ? "Center numbers show public answers after a tap. Green means unique. … means unfinished."
        : active
        ? "Impact counts public answers after each tap. Only placed clues are saved."
        : sol
        ? `Example ${sample + 1} of ${shown!.length}. ${shown!.length > 1 ? "Tap Example again to cycle. " : ""}Only clues are saved.`
        : mode === "forced"
          ? forced
            ? "Colored cells agree in every completion. Blank cells can go either way."
            : "Testing both states against complete solutions…"
          : f.kind === "ships"
            ? fieldName(f, brush) + " · Tap a matching clue to erase."
            : "Drag to paint. Tap a matching clue to erase.";
      pieces?.(sol);
      if (bank) get("field-grid").classList.toggle("layout-preview", mode === "example" || mode === "forced");
      const impact = mode === "impact" ? survey : undefined;
      if (mode === "impact") {
        get("impact-key").textContent = (brush ? fieldName(f, brush) : "Erase") + " · × impossible";
        get("field-note").textContent = impact
          ? "Tap to place. " +
            (impact.edges.length ? "Solid links are forced. Dashes are possible. " : "") +
            (bank
              ? "Counts after editing. Tap a matching clue to erase it. … unfinished."
              : "Numbers show answers left after adding this clue.")
          : "Checking placements…";
        if (impact?.edits)
          get("field-note").textContent =
            "Counts after a tap. A matching clue erases. … unfinished." +
            (draft.intentions?.length ? " ★ fits intentions. ! conflicts." : "");
      }
      if (comparing) {
        choices!(anchor, rows, showAll.checked);
        get("field-note").textContent =
          (sight
            ? "Tap a cell, then a clue. Teal shows one possible view. Counts after editing. × impossible. … unfinished."
            : "Tap a cell, then a choice above the grid. Counts after editing. × impossible. … unfinished.") +
          (goals ? " ★ fits intentions. ! conflicts." : "");
      }
      tiles.forEach((b, i) => {
        const preview = picture?.[i] ?? sol?.[i + offset] ?? (mode === "forced" ? forced?.[i + offset] : 0);
        const change = active?.edit(f.clues, i);
        const v = change?.after || f.clues[i] || (preview === 3 ? 0 : (preview ?? 0));
        const digit = f.digits ? symbol(sol?.[i] ?? draft.givens[i]) : "";
        b.className =
          (v === 1 || v === 3 || (f.kind === "ships" && v > 3) ? "on" : v ? "off" : "") +
          (f.clues[i] ? " clue" : "") +
          (active && !change ? " guide-fixed" : change?.after ? " guide-option" : "") +
          ((rings || ("circled" in f && f.circled)) && v >= blankCircle ? " ring" : "") +
          (rings && v >= circleBase + 100 ? " long-count" : "") +
          (comparing && i === anchor ? " comparing" : "") +
          (f.digits ? " hybrid" : "");
        const mark = fieldSymbol(f, v, !!f.clues[i]);
        b.innerHTML = (v ? `<b>${mark}</b>` : "") + (digit ? `<strong>${digit}</strong>` : "");
        b.title = comparing && i === anchor ? "Comparing" : "";
        if (active) b.title = !change ? "Fixed in this example"
          : change.remove !== undefined ? "Move here from " + rc(change.remove, n)
          : change.after ? "Tap to place" : "Tap to erase";
        if (impacts && change) {
          const row = impacts[i] ?? {};
          const label = islandLabel({ ...row, after: change.after }, false);
          const unique = row.count === 1 && !row.capped;
          if (digit) b.innerHTML = `<b>${mark}</b><em>${digit}</em>`;
          b.classList.add("survey", unique ? "single" : "possible");
          b.innerHTML += `<span>${label}</span>`;
          b.title += " · " + (row.count === undefined ? "Pending" : unique ? "Unique" : label + " answers left");
        }
        if (impact) {
          const k = impact.cells[i];
          const edit = impact.edits?.[i];
          if (edit && !edit.after && !f.clues[i]) {
            b.setAttribute("aria-label", rc(i, n) + " · No clue to erase");
            return;
          }
          if (digit) b.innerHTML = `<b>${mark}</b><em>${digit}</em>`;
          b.classList.add(
            "survey",
            k === 0
              ? "never"
              : k === 1 && (edit ? !edit.capped : +capInput.value > 1)
                ? "single"
                : "possible",
          );
          const label = edit ? islandLabel(edit, goals) : countLabelFor(k);
          b.innerHTML += `<span>${label}</span>`;
          b.title = (edit && !edit.after ? "Erase" : fieldName(f, brush)) + " · " + label;
        }
        b.setAttribute(
          "aria-label",
          rc(i, n) +
            " " +
            fieldName(f, v) +
            (f.clues[i] ? " clue" : "") +
            (digit ? " digit " + digit : "") +
            " " +
            b.title,
        );
      });
      const link = (a: number, b: number, style: string) => {
        tiles[a].insertAdjacentHTML(
          "beforeend",
          `<i class="route ${b === a + 1 ? "across" : "down"} ${style}"></i>`,
        );
      };
      if (impact)
        for (const e of impact.edges) {
          if (e.count) link(e.a, e.b, e.forced ? "required" : "possible");
          tiles[e.a].title += ` · ${rc(e.b, n)} link ${countLabelFor(e.count)}`;
        }
      else if (kind === "snake") {
        for (let i = 0; i < tiles.length; i++)
          if (tiles[i].classList.contains("on")) {
            for (const j of [i + 1, i + n])
              if ((j === i + n || j % n) && tiles[j]?.classList.contains("on")) link(i, j, "body");
          }
      }
      if (f.kind === "streams") {
        const title = fieldTitle(f);
        if (create) draft.title = title;
        host.querySelector("h2")!.textContent = title;
        (get("run-rules") as HTMLSelectElement).value = runPreset(f);
        (get("run-connected") as HTMLSelectElement).value = String(f.connected ?? 1);
        (get("run-square") as HTMLSelectElement).value = String(f.noSquare ?? 1);
        (get("empty-streams") as HTMLInputElement).checked = !!f.allowEmpty;
        if (lastPicture && (f.clues.some(Boolean) || f.runs.some((s, i) => lastPicture!.runs[i] !== s)))
          lastPicture = undefined;
        runEditor?.draw(tiles, sol, !!picture, !!lastPicture);
      }
      roomEditor?.draw(tiles);
      if (comparing && sight) previewSight();
      if (comparing && mines) for (const i of mineRing(n, anchor)) tiles[i].classList.add("sight");
    }
    function previewSight(target?: EventTarget | null) {
      const option =
        target instanceof Element ? target.closest<HTMLButtonElement>("button[data-option]") : undefined;
      const value = option ? Number(option.dataset.option) : f.clues[anchor];
      const view = rows.find((r) => r.after === value)?.view;
      for (const tile of tiles) tile.classList.remove("sight");
      if (mode !== "compare") return;
      const label = get("island-pager").querySelector("strong")!;
      label.textContent = rc(anchor, n) + (view ? " · View " + (view.length + 1) : " · Clues");
      if (view) for (const i of view) tiles[i].classList.add("sight");
    }
    function message(text: string, css = "", busy = false) {
      status.textContent = text;
      status.className = css;
      get("field-cancel").hidden = !busy;
    }
    function describe() {
      if (result)
        message(
          result.count
            ? `${countLabel(result.count, result.capped)} ${f.digits ? "joint answer" : "layout"}${result.count === 1 ? "" : "s"}`
            : f.kind === "nurikabe" && !f.clues.some((v) => v > 3)
              ? "Place the first island"
              : numbered
                ? mode === "impact"
                  ? "No layout before editing"
                  : "No layout yet · try Impact"
                : "No solution",
          result.count || (f.kind === "nurikabe" && !f.clues.some((v) => v > 3)) ? "lab-ok" : "danger",
        );
    }
    function check(keepGuide = false) {
      examples = undefined;
      runEditor?.edited();
      roomEditor?.edited();
      stop();
      result = undefined;
      forced = undefined;
      sample = 0;
      survey = undefined;
      if (mode !== "impact" && mode !== "compare" && !(keepGuide && mode === "guide")) mode = "clues";
      if (mode === "guide" && guideCounts) guideCounts = [];
      if (mines && (get("mine-total") as HTMLInputElement).validity.badInput) {
        paint();
        button("field-save").disabled = true;
        message("Enter a whole number of mines or leave the total blank.", "danger");
        return;
      }
      if (f.kind === "snake") {
        const available = Array.from(new Set(f.sizes)).filter((k) => Number.isInteger(k) && k > 0 && k <= n);
        sizes.innerHTML = options(available, brush > 3 ? brush - 3 : +sizes.value);
        if (brush > 3) brush = sizes.value ? +sizes.value + 3 : 1;
        const length = n * n - f.sizes.reduce((a, b) => a + b, 0);
        get("egg-summary").textContent =
          `${f.sizes.length} egg${f.sizes.length === 1 ? "" : "s"} · ${length} snake cells · ${f.clues.filter((v) => v === 3).length} of 2 ends marked`;
      }
      paint();
      button("field-save").disabled = true;
      get("field-description").textContent = "";
      try {
        validate(draft);
      } catch (err) {
        message((err as Error).message, "danger");
        return;
      }
      button("field-save").disabled = false;
      get("field-description").textContent = fieldDescription(f, n);
      if (mode === "compare") {
        compare();
        return;
      }
      if (mode === "guide" && guideCounts) {
        message("Checking edits…", "", true);
        timer = window.setTimeout(() => inspectGuide(), 110);
        return;
      }
      message("Checking…", "", true);
      timer = window.setTimeout(
        () =>
          tasks.run<Search>(
            draft,
            { op: "count", cap: n >= 8 ? 3 : 100, near: guide?.answer },
            (r) => {
              result = r;
              describe();
              if (mode === "impact" && (numbered || r.count)) inspect();
              else {
                if (mode !== "guide") mode = "clues";
                paint();
              }
            },
            (err) => message(err, "danger"),
          ),
        110,
      );
    }
    function compare(prove = false) {
      if (!capInput.reportValidity()) return;
      stop();
      if (!prove) {
        rows = [];
        for (const item of panel.querySelectorAll("button")) item.hidden = true;
      }
      mode = "compare";
      paint();
      const location = rc(anchor, n);
      message(location + " · Checking…", "", true);
      const display = (answer: IslandOption[], busy: boolean) => {
        rows = answer;
        const possible = rows.filter((t) => t.count).length;
        const pending = rows.filter((t) => unfinished(t, goals)).length;
        message(
          location + " · " + possible + " fit" + (pending ? " · " + pending + " pending" : ""),
          "",
          busy,
        );
        paint();
        if (busy) get("island-finish").hidden = true;
      };
      tasks.run<IslandOption[]>(
        draft,
        { op: "island-compare", cell: anchor, cap: +capInput.value, prove },
        (answer) => display(answer, false),
        (err) => {
          message(err, "danger");
          paint();
        },
        (answer) => display(answer, true),
      );
    }
    function inspect(prove = false) {
      roomEditor?.close();
      if ((!numbered && (!result || !brush)) || !capInput.reportValidity()) return;
      mode = "impact";
      survey = undefined;
      paint();
      message(brush ? "Testing " + fieldName(f, brush).toLowerCase() + "…" : "Testing removals…", "", true);
      tasks.run<Survey>(
        draft,
        { op: "survey", brush, cap: +capInput.value, prove },
        (answer) => {
          survey = answer;
          if (result) describe();
          else message("Counts after editing");
          paint();
        },
        (err) => {
          mode = "clues";
          message(err, "danger");
          paint();
        },
      );
    }
    function inspectGuide(prove = false) {
      if (mode !== "guide" || !guide || !capInput.reportValidity()) return;
      stop();
      if (!prove) guideCounts = [];
      paint();
      message("Checking edits…", "", true);
      const display = (answer: ClueImpact[], busy = false) => {
        guideCounts = answer;
        paint();
        if (busy) {
          get("island-finish").hidden = true;
          return;
        }
        const unique = answer.filter(row => row?.count === 1 && !row.capped).length;
        const pending = answer.filter(row => row && row.count === undefined).length;
        message(`${unique} unique${pending ? ` · ${pending} pending` : ""}`);
      };
      tasks.run<ClueImpact[]>(draft, {op:"example-survey",answer:guide.answer,cap:+capInput.value,prove},
        rows => display(rows), err => message(err, "danger"), rows => display(rows,true));
    }
    button("field-impact").onclick = () => {
      if (mode !== "guide") return inspect();
      if (!guideCounts) return inspectGuide();
      guideCounts = undefined;
      check(true);
    };
    capInput.onchange = () => (mode === "guide" ? inspectGuide() : mode === "compare" ? compare() : inspect());
    if (numbered) {
      button("field-compare").onclick = () => {
        if (mode === "compare") return button("field-clues").click();
        compare();
        if (!panel.hidden) get("island-pager").scrollIntoView({ block: "nearest" });
      };
      showAll.onchange = paint;
      if (sight) {
        panel.onpointerover = (e) => {
          if (e.pointerType === "mouse") previewSight(e.target);
        };
        panel.onpointerleave = () => previewSight();
        panel.addEventListener("focusin", (e) => previewSight(e.target));
        panel.addEventListener("focusout", () => previewSight());
      }
      button("island-finish").onclick = () => (mode === "guide" ? inspectGuide(true) : mode === "compare" ? compare(true) : inspect(true));
      inputSize.oninput = () => {
        if (!inputSize.value || !inputSize.validity.valid) return;
        brush = sizeBase + inputSize.valueAsNumber;
        changeBrush();
      };
      inputSize.onfocus = () => inputSize.select();
      inputSize.onblur = () => {
        if (!inputSize.value || !inputSize.validity.valid)
          inputSize.value = brush > lastQuick ? String(brush - sizeBase) : "";
      };
      const grid = get("field-grid");
      gridKeys(grid, tiles, n, () => {
        if (mode !== "guide") return false;
        button("guide-exit").click();
        return true;
      });
      grid.addEventListener("keydown", (ev) => {
        if (mode === "guide") return;
        const i = tiles.indexOf(ev.target as HTMLButtonElement);
        if (i < 0 || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const value =
          ev.key === "Backspace" || ev.key === "Delete"
            ? 0
            : bank
              ? (kind === "ships" ? /^[1-8]$/ : /^[1-2]$/).test(ev.key)
                ? Number(ev.key)
                : -1
              : (mines ? /^[0-8]$/ : rings ? /^[0-9]$/ : /^[1-9]$/).test(ev.key)
                ? sizeBase + Number(ev.key)
                : -1;
        if (value < 0 || (sight && value > 2 * n + 2) || (mode === "compare" && !capInput.reportValidity()))
          return;
        ev.preventDefault();
        ev.stopPropagation();
        if (value) {
          brush = value;
          inputSize.value = value > lastQuick ? ev.key : "";
        }
        anchor = i;
        if (f.clues[i] !== value) {
          saveStroke();
          f.clues[i] = value;
          check();
        } else if (mode === "compare") compare();
        else paint();
      });
    }
    function changeBrush() {
      if (mode === "impact" && (numbered || (brush && result))) inspect();
      else {
        if (mode === "impact" && !brush) {
          if (result) {
            stop();
            describe();
          }
          mode = "clues";
        }
        paint();
      }
    }
    for (const b of host.querySelectorAll<HTMLButtonElement>("[data-paint]"))
      b.onclick = () => {
        roomEditor?.close();
        if (numbered) inputSize.value = "";
        brush = +b.dataset.paint!;
        changeBrush();
      };
    if (sizes) {
      button("size-tool").onclick = sizes.onchange = () => {
        brush = +sizes.value + 3;
        changeBrush();
      };
    }
    if (f.kind === "snake") {
      const input = get("egg-sizes") as HTMLInputElement;
      input.oninput = () => {
        f.sizes = input.value
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number);
        check();
      };
    }
    if (colorField) {
      const required = get("field-required") as HTMLSelectElement;
      required.onchange = () => {
        saveStroke();
        colorField.requiredColors = +required.value;
        check();
      };
    }
    if (f.kind === "cave" || f.kind === "kuromasu") {
      const circles = get("field-circled") as HTMLInputElement;
      circles.onchange = () => {
        saveStroke();
        f.circled = circles.checked;
        paint();
      };
    }
    if (f.kind === "stars") {
      const areas = get("star-areas") as HTMLInputElement,
        count = get("star-count") as HTMLSelectElement;
      areas.onchange = count.onchange = () => {
        f.count = +count.value;
        f.regions = areas.checked;
        check();
      };
    }
    if (f.kind === "streams") {
      const empty = get("empty-streams") as HTMLInputElement;
      const preset = get("run-rules") as HTMLSelectElement;
      const connected = get("run-connected") as HTMLSelectElement;
      const square = get("run-square") as HTMLSelectElement;
      preset.onchange = () => {
        saveStroke();
        setRunPreset(f, preset.value === "nonogram" ? "nonogram" : "streams");
        check();
      };
      connected.onchange = square.onchange = () => {
        saveStroke();
        f.connected = +connected.value;
        f.noSquare = +square.value;
        check();
      };
      button("stream-sketch").onclick = () => {
        if (picture) {
          lastPicture = { pixels: picture, runs: f.runs.slice() };
          picture = undefined;
          paint();
          return;
        }
        const answer = mode === "example" ? (examples ?? result?.samples)?.[sample] : undefined;
        if (!answer && lastPicture) {
          mode = "clues";
          picture = lastPicture.pixels;
          lastPicture = undefined;
          check();
          return;
        }
        if (!answer && f.runs.some(Boolean)) return;
        saveStroke();
        mode = "clues";
        picture = answer ? answer.slice(offset, offset + n * n) : f.clues.map((v) => v === 1 ? 1 : 2);
        pictureRuns(n, f, picture);
        check();
      };
      empty.onchange = () => {
        saveStroke();
        f.allowEmpty = empty.checked;
        check();
      };
    }
    if (f.kind === "nurikabe") {
      const empty = get("empty-sea") as HTMLInputElement;
      empty.onchange = () => {
        saveStroke();
        f.emptySea = empty.checked;
        check();
      };
    }
    if (f.kind === "park" && n === 4) {
      const full = get("full-park") as HTMLInputElement;
      full.onchange = () => {
        saveStroke();
        f.allowFull = full.checked;
        check();
      };
    }
    if (f.kind === "yin") {
      const connected = get("yin-connected") as HTMLSelectElement,
        square = get("yin-square") as HTMLSelectElement;
      connected.onchange = square.onchange = () => {
        f.connected = +connected.value;
        f.noSquare = +square.value;
        check();
      };
    }
    if (f.kind !== "snake" && f.kind !== "template" && f.digits) {
      button("field-any").onclick = () => {
        f.allowed = digits.slice();
        check();
      };
      button("field-odd").onclick = () => {
        f.allowed = digits.filter((d) => d % 2);
        check();
      };
      for (const b of host.querySelectorAll<HTMLButtonElement>("[data-allow]"))
        b.onclick = () => {
          const d = +b.dataset.allow!;
          f.allowed = digits.filter((v) => f.allowed.includes(v) !== (v === d));
          check();
        };
    }
    if (!editing) {
      const target = get("field-mode") as HTMLSelectElement,
        order = get("field-order") as HTMLSelectElement;
      if (order) order.onchange = () => open(order.value);
      if (create) lastOrder = n;
      target.onchange = () => open(target.value === "new" ? String(lastOrder) : "digits");
    }
    button("field-clear").onclick = () => {
      roomEditor?.close();
      saveStroke();
      picture = undefined;
      f.clues.fill(0);
      if (f.kind === "streams") f.runs.fill("");
      if (f.kind === "aqre") f.counts.fill(-1);
      check();
    };
    if (f.kind === "aqre")
      button("aq-fill").onclick = () => {
        const board = result?.samples[sample];
        if (!board || mode !== "example") return;
        saveStroke();
        f.counts = missingCounts(n, f, board);
        check();
      };
    if (mines) {
      const total = get("mine-total") as HTMLInputElement;
      total.oninput = () => {
        saveStroke();
        if (total.value === "") delete f.total;
        else f.total = total.valueAsNumber;
        check();
      };
      button("mine-sketch").onclick = () => {
        try {
          const clues = clueMineSketch(n, f.clues, f.total);
          saveStroke();
          f.clues = clues;
          check();
        } catch (error) {
          get("field-note").textContent = (error as Error).message;
        }
      };
      button("mine-example").onclick = () => {
        const sampleBoard = (examples ?? result?.samples)?.[sample];
        if (!sampleBoard || mode !== "example") return;
        saveStroke();
        f.clues = clueSafeCells(n, f.clues, sampleBoard, offset);
        check();
      };
    }
    button("field-undo").onclick = () => {
      roomEditor?.close();
      const prev = history.pop()!;
      if (prev.picture) mode = "clues";
      f.clues = prev.clues;
      if (colorField) {
        if (prev.requiredColors === undefined) delete colorField.requiredColors;
        else colorField.requiredColors = prev.requiredColors;
        (get("field-required") as HTMLSelectElement).value = String(numberColors(colorField));
        if (colorField.kind !== "kurotto") {
          if (prev.circled === undefined) delete colorField.circled;
          else colorField.circled = prev.circled;
          (get("field-circled") as HTMLInputElement).checked = !!colorField.circled;
        }
      }
      if (mines) {
        if (prev.total === undefined) delete f.total;
        else f.total = prev.total;
        (get("mine-total") as HTMLInputElement).value = String(f.total ?? "");
      }
      if ("areas" in f) f.areas = prev.areas!;
      if (f.kind === "streams") {
        f.runs = prev.runs!;
        picture = prev.picture;
        for (const key of ["connected", "noSquare"] as const) {
          if (prev[key] === undefined) delete f[key];
          else f[key] = prev[key];
        }
        if (prev.allowEmpty === undefined) delete f.allowEmpty;
        else f.allowEmpty = prev.allowEmpty;
      }
      if (f.kind === "nurikabe") {
        if (prev.allowEmpty === undefined) delete f.emptySea;
        else f.emptySea = prev.allowEmpty;
        (get("empty-sea") as HTMLInputElement).checked = !!f.emptySea;
      }
      if (f.kind === "park" && n === 4) {
        if (prev.allowEmpty === undefined) delete f.allowFull;
        else f.allowFull = prev.allowEmpty;
        (get("full-park") as HTMLInputElement).checked = !!f.allowFull;
      }
      if (f.kind === "aqre") f.counts = prev.counts!;
      if ("pieces" in f) f.pieces = prev.pieces!;
      if (f.kind === "ships") f.totals = prev.totals!;
      check(mode === "guide" && history.length >= guideStart);
    };
    if (canGuide) {
      const start = (answer: number[], label: string) => {
        guide = exampleClues(n, f, answer);
        guideCounts = undefined;
        guideStart = history.length;
        mode = "guide";
        get("guide-source").textContent = label;
        get("guide-tip").textContent = guide.islands
          ? "Tap a blue number to move the clue within its island."
          : bank
          ? `Drag over blue ${kind === "ships" ? "parts or water" : "circles"} to place clues. Start on a placed clue to erase.`
          : "Drag over blue numbers to place them. Start on a black number to erase.";
        paint();
        get("guide-tools").scrollIntoView({ block: "nearest" });
      };
      button("guide-start").onclick = () => {
        if (mode === "example" && result) start((examples ?? result.samples)[sample], `Example ${sample+1}`);
      };
      button("guide-exit").onclick = () => button("field-clues").click();
      if (goals) button("guide-intended").onclick = () => {
        stop();
        message("Checking intentions…", "", true);
        tasks.run<number[][]>(draft, { op: "guide-examples" }, (answers) => {
          if (!answers.length) return message("No answer fits every intention.", "danger");
          message("Intended answer");
          if (result) describe();
          start(answers[0], "Intended answer");
        }, err => message(err,"danger"));
      };
    }
    button("field-cancel").onclick = () => {
      stop();
      mode = "clues";
      message("Check stopped");
      describe();
      paint();
    };
    button("field-clues").onclick = () => {
      roomEditor?.close();
      if (!result && numbered) {
        mode = "clues";
        check();
        return;
      }
      if (result) {
        stop();
        describe();
      }
      mode = "clues";
      paint();
    };
    button("field-example").onclick = () => {
      roomEditor?.close();
      stop();
      if (canGuide && !examples && result && (result.capped || result.count > result.samples.length)) {
        message("Finding examples…", "", true);
        tasks.run<number[][]>(draft, { op: "guide-examples", publicSamples: result.samples }, (answers) => {
          examples = answers;
          sample = 0;
          mode = "example";
          describe();
          paint();
        }, err => message(err,"danger"));
        return;
      }
      describe();
      sample = mode === "example" ? (sample + 1) % (examples ?? result!.samples).length : 0;
      mode = "example";
      paint();
    };
    button("field-forced").onclick = () => {
      roomEditor?.close();
      if (!result) return;
      stop();
      describe();
      mode = "forced";
      if (!forced && !result.capped && result.samples.length === result.count) {
        forced = result.solution.map((_, i) => result!.samples.reduce((mask, s) => mask | s[i], 0));
      }
      if (!forced) {
        message("Checking all layouts…", "", true);
        tasks.run<{ masks: number[] }>(
          draft,
          { op: "candidates", cap: 1, layoutOnly: true },
          (r) => {
            forced = r.masks;
            describe();
            paint();
          },
          (err) => {
            mode = "clues";
            message(err, "danger");
            paint();
          },
        );
      }
      paint();
    };
    if (editing && f.digits) button("field-delete").onclick = () => save({ ...p, field: undefined }, false);
    button("field-save").onclick = () => save(draft, create);
    check();
  }
  let lastOrder =
    kind === "ships" || kind === "streams"
      ? 10
      : kind === "park"
        ? 7
        : hasSight(kind) || kind === "mines" || kind === "kurotto" || kind === "nurikabe"
          ? 8
          : kind === "aqre" || kind === "lits"
            ? 6
            : kind === "snake"
              ? 5
              : 4;
  open(String(lastOrder));
  return () => {
    runEditor?.close();
    roomEditor?.close();
    stop();
  };
}
