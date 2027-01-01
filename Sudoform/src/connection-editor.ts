import type { AreaSizes } from "./area-sizes.js";
import { connectionClue, plainConnection, states, type Source } from "./connection-clue.js";
import { type ElementSpec, type Puzzle, range, symbol, validate } from "./model.js";
import { puzzleGroups } from "./answer-groups.js";
import { answerUnit } from "./answer-picker.js";
import { board } from "./board.js";
import type { Search } from "./engine.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { hasDigits } from "./route.js";
import { Tasks } from "./session.js";
import { button, heading } from "./ui.js";

export function connectionEditor(
  host: HTMLElement,
  p: Puzzle,
  index: number,
  selected: number[],
  save: (e: ElementSpec) => void,
  advanced: (e: ElementSpec) => void,
) {
  const n = p.n,
    all = range(n * n),
    old = p.elements[index];
  const initial = old && plainConnection(p, old);
  const types: Source[] = [];
  if (hasDigits(p)) types.push("digit");
  if (p.field) types.push("field");
  if (p.route) types.push("visit");
  let read = initial?.read ?? types[0];
  const choices = {
    digit: all
      .slice(0, n)
      .filter((i) => i % 2 === 0)
      .map((i) => i + 1),
    field: [1],
    visit: [1],
  };
  if (initial) choices[read] = initial.values;
  let area = new Set(old?.cells ?? (selected.length > 1 ? selected : all));
  const undo: Set<number>[] = [];
  const groups = puzzleGroups(p);
  const sourceNames = {
    digit: "Digits",
    field: groups.find((g) => g.id === "layout")?.label,
    visit: "Visits",
  };
  const tab = (key: string, id: string, text: string) => `<button data-${key}="${id}">${text}</button>`;
  const get = (id: string) => host.querySelector<HTMLElement>("#cv-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  host.innerHTML =
    heading("Connected values", "dismiss") +
    `
    <div class="lab-body">
      <section class="lab-board">
        <div class="spread"><b id="cv-area"></b><button class="link" id="cv-all">All cells</button><button class="link" id="cv-clear">Clear</button><button class="link" id="cv-undo">Undo</button></div>
        <div class="paint-grid" id="cv-grid"></div>
        <small>Tap or drag to include or exclude cells.</small>
      </section>
      <section class="lab-controls">
        ${types.length > 1 ? `<div class="brushes">${types.map((t) => tab("source", t, sourceNames[t]!)).join("")}</div>` : ""}
        <div class="spread"><b>Connect</b><div class="lab-actions" id="cv-sets"><button class="link" id="cv-odd">Odd</button><button class="link" id="cv-even">Even</button></div></div>
        <div class="brushes" id="cv-values"></div>
        <div class="spread"><label for="cv-size">Exact size</label>
          <div class="lab-actions"><button class="btn" id="cv-less" aria-label="Decrease size">−</button>
          <input id="cv-size" aria-label="Exact size" type="number" min="1" max="${n * n}" inputmode="numeric" placeholder="Any">
          <button class="btn" id="cv-more" aria-label="Increase size">+</button><button class="link" id="cv-any">Any</button></div>
        </div>
        <div class="spread wrap cv-survey">
          <button class="link" id="cv-survey" aria-expanded="false" aria-controls="cv-sizes">Find sizes</button>
          ${p.intentions?.length ? '<label class="ov-intent"><input type="checkbox" id="cv-protect">Keep intentions</label>' : ""}
        </div>
        <div id="cv-sizes" hidden>
          <small id="cv-status" role="status"></small>
          <div class="ov-options" role="group" id="cv-choices" aria-label="Possible sizes"></div>
        </div>
        <small id="cv-description"></small>
        <div class="preview-box">
          <div class="spread"><strong id="cv-count" role="status" title="Preview counts up to 100"></strong><div class="lab-actions" id="cv-examples"><button class="link" id="cv-clues">Clues</button><button class="link" id="cv-next">Example</button></div><button id="cv-stop" class="link">Stop</button></div>
          ${groups.length > 1 ? `<div class="brushes" aria-label="Count distinct">${tab("group", "all", "All") + groups.map((g) => tab("group", g.id, g.label)).join("")}</div>` : ""}
        </div>

      </section>
    </div>
    <div class="lab-foot"><div><button class="link" id="cv-advanced">Edit as linked clue</button></div>
    ${old ? button("remove:" + index, "Delete", "", "link") : ""}
    <button id="cv-save" class="primary">${old ? "Save" : "Add rule"}</button></div>`;

  const size = get("size") as HTMLInputElement;
  size.value = String(initial?.target ?? "");
  const worker = new Tasks();
  let timer = 0,
    group: string | undefined,
    samples: number[][] = [],
    sample = -1,
    adding = false;
  const grid = get("grid");
  const targets = paintGrid(
    grid,
    p,
    (i, start) => {
      if (start) {
        remember();
        adding = !area.has(i);
      }
      if (adding) area.add(i);
      else area.delete(i);
      update();
    },
    false,
  );
  gridKeys(grid, targets, n, () => false);
  grid.insertAdjacentHTML(
    "beforeend",
    `<svg class="paint-context" aria-hidden="true" viewBox="0 0 ${n} ${n}"></svg>`,
  );
  const others = p.elements.filter((_, i) => i !== index);
  const base = { ...p, elements: others };
  function remember() {
    undo.push(new Set(area));
    if (undo.length > 80) undo.shift();
  }
  const survey = new Tasks();
  const protect = get("protect") as HTMLInputElement | null;
  const panel = get("sizes"),
    options = get("choices"),
    status = get("status");
  let previous = "",
    surveyTimer = 0,
    latest: AreaSizes | undefined;
  function cancelSurvey() {
    clearTimeout(surveyTimer);
    survey.cancel();
    latest = undefined;
    previous = "";
  }
  function markSize() {
    if (!latest) return;
    const ids = group ? [group] : undefined;
    const unit = answerUnit(groups, ids);
    const value = size.valueAsNumber;
    const { complete, rows } = latest;
    const impossible = complete && Number.isInteger(value) && rows.every((row) => row.size !== value);
    status.className = complete && (!rows.length || impossible) ? "danger" : "";
    status.textContent = !complete
      ? rows.length
        ? `Partial list. Counts show ${unit}. More sizes may work.`
        : "No size confirmed yet. Enter one to test it."
      : !rows.length
        ? "No size leaves a solution."
        : impossible
          ? `Size ${value} leaves no solution. Try one below.`
          : `Choose a size. Counts show ${unit}.${rows.some((row) => !row.exact) ? " ≥ means at least." : ""}`;
    for (const el of options.querySelectorAll("button"))
      el.setAttribute("aria-pressed", String(+el.value === value));
  }
  function showSizes(result: AreaSizes) {
    latest = result;
    const ids = group ? [group] : undefined;
    const rows = result.rows;
    // Keep a focused button alive if a later batch fills in other sizes.
    let next = options.firstElementChild as HTMLButtonElement | null;
    for (const row of rows) {
      const el: HTMLButtonElement = next && +next.value === row.size ? next : document.createElement("button");
      if (el !== next) {
        options.insertBefore(el, next);
        el.value = String(row.size);
        el.onclick = () => {
          size.value = el.value;
          update();
        };
      }
      el.className = row.count === 1 && row.exact ? "unique" : "";
      el.innerHTML = `<strong>${row.size}</strong><small>${row.exact ? "" : "≥"}${row.count}</small>`;
      el.setAttribute("aria-label", `Size ${row.size}, ${row.exact ? "" : "at least "}${row.count} ${answerUnit(groups, ids, row.count !== 1 || !row.exact)}`);
      next = el.nextElementSibling as HTMLButtonElement | null;
    }
    markSize();
  }
  function refreshSurvey() {
    const possible = area.size > 0 && choices[read].length > 0;
    btn("survey").disabled = !possible && !!panel.hidden;
    if (panel.hidden) return;
    const request = {
      cells: Array.from(area).sort((a, b) => a - b),
      read,
      values: choices[read],
      groups: group ? [group] : undefined,
      protect: !!protect?.checked,
    };
    const key = JSON.stringify(request);
    if (previous === key) return markSize();
    cancelSurvey();
    previous = key;
    options.replaceChildren();
    status.className = "";
    status.textContent = possible ? "Checking sizes…" : "Select cells and values to find sizes.";
    if (!possible) return;
    surveyTimer = window.setTimeout(() =>
      survey.run<AreaSizes>(base, { op: "area-sizes", request }, showSizes, (message) => {
        status.textContent = message;
      }, showSizes), 140);
  }
  get("survey").onclick = () => {
    panel.hidden = !panel.hidden;
    btn("survey").setAttribute("aria-expanded", String(!panel.hidden));
    btn("survey").textContent = panel.hidden ? "Find sizes" : "Hide sizes";
    if (panel.hidden) cancelSurvey();
    else refreshSurvey();
  };
  if (protect) protect.onchange = () => update();

  function stop() {
    clearTimeout(timer);
    worker.cancel();
    get("stop").hidden = true;
  }
  function draw() {
    const answer = samples[sample];
    targets.forEach((el, i) => el.setAttribute("aria-pressed", String(area.has(i))));
    const tint = all
      .filter((i) => !area.has(i))
      .map(
        (i) =>
          `<rect x="${i % n}" y="${Math.floor(i / n)}" width="1" height="1" fill="#a7a4bf" opacity=".52"/>`,
      )
      .join("");
    const highlight =
      read === "digit"
        ? all.filter((i) => area.has(i) && choices.digit.includes(answer?.[i] || p.givens[i]))
        : [];
    grid.querySelector("svg")!.innerHTML =
      board(base, { selected: [], hidden: new Set(), solution: answer, highlight }) + tint;
    get("examples").hidden = !samples.length;
    btn("clues").disabled = !answer;
    get("next").textContent = answer ? `Next ${sample + 1}/${samples.length}` : "Example";
    btn("next").disabled = !!answer && samples.length === 1;
  }
  function clue() {
    return connectionClue(
      p,
      read,
      choices[read],
      Array.from(area).sort((a, b) => a - b),
      size.value ? size.valueAsNumber : undefined,
    );
  }
  function update() {
    stop();
    samples = [];
    sample = -1;
    draw();
    get("area").textContent =
      area.size === all.length ? "Whole grid" : area.size + (area.size === 1 ? " cell" : " cells");
    btn("undo").disabled = !undo.length;
    btn("clear").disabled = !area.size;
    btn("all").disabled = area.size === all.length;
    btn("any").disabled = !size.value;
    btn("less").disabled = !size.value;
    btn("more").disabled = size.valueAsNumber >= area.size;
    get("sets").hidden = read !== "digit";
    const values = get("values");
    if (values.dataset.layer !== read) {
      values.dataset.layer = read;
      values.style.setProperty("--cols", String(read === "digit" ? (n > 7 ? Math.ceil(n / 2) : n) : 2));
      values.innerHTML = (read === "digit" ? range(n).map((i) => symbol(i + 1)) : states(p, read))
        .map((label, i) => tab("value", String(i + 1), label))
        .join("");
    }
    for (const el of host.querySelectorAll<HTMLElement>("[data-group],[data-source],[data-value]")) {
      const d = el.dataset;
      el.setAttribute(
        "aria-pressed",
        String(d.group === (group ?? "all") || d.source === read || choices[read].includes(Number(d.value))),
      );
    }
    refreshSurvey();
    const label = get("count");
    label.className = "";
    get("description").textContent = "";
    btn("save").disabled = btn("advanced").disabled = true;
    let draft: Puzzle;
    try {
      if (!area.size) throw Error("Choose cells on the grid.");
      if (!choices[read].length) throw Error("Choose at least one digit.");
      if (!size.validity.valid || size.valueAsNumber > area.size)
        throw Error("Use a whole number from 1 to " + area.size + ".");
      const e = clue();
      draft = validate({ ...base, elements: [...others, e] });
      get("description").textContent = e.description!;
    } catch (err) {
      label.textContent = (err as Error).message;
      label.className = "danger";
      return;
    }
    btn("save").disabled = btn("advanced").disabled = false;
    label.textContent = "Counting…";
    get("stop").hidden = false;
    const ids = group ? [group] : undefined;
    timer = window.setTimeout(
      () =>
        worker.run<Search>(
          draft,
          { op: "area-preview", protect: !!protect?.checked, groups: ids },
          (r) => {
            get("stop").hidden = true;
            label.textContent = `${r.count}${r.capped ? "+" : ""} ${answerUnit(groups, ids, r.count !== 1 || r.capped)}`;
            label.className = !r.count ? "danger" : "lab-ok";
            samples = r.samples;
            sample = samples.length ? 0 : -1;
            draw();
          },
          (message) => {
            label.textContent = message;
            label.className = "danger";
            get("stop").hidden = true;
          },
        ),
      90,
    );
  }
  host.onclick = (ev) => {
    const el = (ev.target as HTMLElement).closest("button");
    if (!el) return;
    const d = el.dataset;
    if (d.group) group = d.group === "all" ? undefined : d.group;
    else if (d.source) read = d.source as Source;
    else if (d.value) {
      const x = +d.value,
        v = choices[read];
      choices[read] =
        read !== "digit" ? [x] : v.includes(x) ? v.filter((i) => i !== x) : [...v, x].sort((a, b) => a - b);
    } else return;
    update();
  };

  get("next").onclick = () => {
    sample = (sample + 1) % samples.length;
    draw();
  };
  get("clues").onclick = () => {
    sample = -1;
    draw();
  };
  get("stop").onclick = () => {
    stop();
    get("count").textContent = "Stopped";
  };
  for (const key of ["odd", "even"])
    get(key).onclick = () => {
      choices.digit = range(n)
        .map((i) => i + 1)
        .filter((d) => d % 2 === +(key === "odd"));
      update();
    };
  for (const key of ["all", "clear"])
    get(key).onclick = () => {
      remember();
      area = new Set(key === "all" ? all : []);
      update();
    };
  get("undo").onclick = () => {
    area = undo.pop()!;
    update();
  };
  get("more").onclick = () => {
    size.value = String(Number(size.value) + 1);
    update();
  };
  get("less").onclick = () => {
    size.value = String(Number(size.value) - 1 || "");
    update();
  };
  get("any").onclick = () => {
    size.value = "";
    update();
  };
  size.oninput = update;
  get("save").onclick = () => save(clue());
  get("advanced").onclick = () => {
    stop();
    cancelSurvey();
    advanced(clue());
  };
  update();
  return () => {
    cancelSurvey();
    stop();
  };
}
