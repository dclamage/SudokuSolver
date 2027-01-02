import { edgesOf } from "./chaos.js";
import {
  customEdge,
  edgeClues,
  edgeValue,
  editEdge,
  edgeValues,
  edgeFamily,
  otherClue,
  replacing,
  stampKey,
  type EdgeOption,
  type EdgeReport,
  type EdgeResult,
  type EdgeClue,
} from "./edge-analysis.js";
import { edgeBoard, mapArt, candidateChanges } from "./edge-board.js";
import type { Tally } from "./edit-outcomes.js";
import { icon, escapeHtml as esc } from "./icons.js";
import { leaves, rc, ruleFor, tools, type Puzzle } from "./model.js";
import { isStamp } from "./recipe.js";
import { negativeFamily } from "./undecided.js";
import { canComplete } from "./marker-completion.js";
import { markerEditor } from "./marker-editor.js";
import { Tasks } from "./session.js";
import { heading } from "./ui.js";
import type { CandidateUpdate } from "./worker.js";

const names: Record<number, string> = { 1: "White dot", 2: "Black dot", 5: "V · Sum 5", 10: "X · Sum 10" };
const glyphs: Record<number, string> = { 0: "erase", 1: "white", 2: "black", 5: "v", 10: "x" };
const kinds = ["dot", "xv", "less", "difference", "ratio"] as const;
const labels: Record<typeof kinds[number], string> = {
  dot: "Dots",
  xv: "XV",
  less: "< >",
  difference: "Diff.",
  ratio: "Ratio",
};
const count = (v?: Tally) => (v ? (v.capped ? ">" : "") + v.count.toLocaleString("en-US") : "?");

export function edgeEditor(
  host: HTMLElement,
  p: Puzzle,
  kind: EdgeClue,
  selected: number[],
  preset: number | undefined,
  candidateCap: number,
  save: (next: Puzzle) => void,
) {
  const tasks = new Tasks(),
    candidates = new Tasks();
  const choices = edgesOf(p.n);
  const marks = p.elements.flatMap((e) => {
    const r = e.recipe;
    if (!isStamp(r)) return [];
    const symbol = { solid: "●", hollow: "○", square: "■", text: r.glyph }[r.mark];
    return [{ key: stampKey(e), label: e.label!, symbol, placed: !!e.marks?.length }];
  });
  const custom = (k: EdgeClue) => marks.find((m) => m.key === k);
  const joint = !!p.intentions?.length;
  let cells =
    choices.find((e) => selected.length === 2 && e.every((i) => selected.includes(i))) ??
    choices.find((e) => e.includes(selected[0]) && edgeValue(p, kind, e)) ??
    choices.find((e) => edgeValue(p, kind, e)) ??
    choices.find((e) => e.includes(selected[0])) ??
    choices[0];
  const choice = () => Math.max(0, edgeValue(p, kind, cells)) || edgeValues(kind, p.n)[1];
  let value = preset ?? choice();
  let replace: EdgeClue | undefined;
  const currentValue = () => edgeValue(p, kind, cells, replace);
  let report: EdgeReport | undefined;
  let rows: EdgeResult[] | undefined;
  let mode = "clues";
  let busy = false;
  const masks = new Map<number, number[]>();
  let closeSets: (() => void) | undefined;
  const get = (id: string) => host.querySelector<HTMLElement>("#ec-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  host.innerHTML =
    heading("Compare markers", "dismiss") +
    `<div id="ec-single"><div class="lab-body">
      <section class="lab-board">
        <div class="brushes" id="ec-types">${kinds.map((k) => `<button type="button" id="ec-${k}" class="btn" title="${esc(tools[k][0])}" aria-label="${esc(tools[k][0])}">${esc(labels[k])}</button>`).join("")}</div>
        ${marks.length ? `<select id="ec-custom" aria-label="Custom mark"><option value="" disabled>Custom marks</option>${marks.map((m, i) => `<option value="${i}">${esc(m.symbol)} · ${esc(m.label)}</option>`).join("")}</select>` : ""}
        <div class="edge-board" id="ec-grid"></div>
        <small>Tap a border or two neighboring cells. Use arrow keys on the grid to pick an edge.</small>
        <div class="brushes" id="ec-view"><button class="btn" id="ec-clues">Clues</button><button class="btn" id="ec-digits">Candidates</button><button class="btn" id="ec-example">Example</button></div>
        <small id="ec-caption"></small>
        <label id="ec-swap" class="flex"><input id="ec-replace" type="checkbox"><span></span></label>
        <small id="ec-kept"></small>
      </section>
      <section class="lab-controls">
        <div id="ec-options" class="${joint ? "with-goals" : ""}"></div>
        <div id="ec-changes"></div>
        <div class="spread"><small id="ec-status" role="status"></small><button id="ec-more" class="link">Finish check</button></div>
        <div class="stack">
          <div class="spread"><label class="flex" id="ec-context">Count limit<input id="ec-cap" type="number" min="1" max="1000" value="${Math.min(1000, candidateCap)}"></label><button class="link" id="ec-complete"></button></div>
          ${joint ? '<label class="flex"><input type="checkbox" id="ec-protect" checked>Map only edits compatible with all intentions</label>' : ""}
          <small id="ec-legend"></small>
        </div>
        <div class="spread ec-rules"><details id="ec-rules"><summary>Negative rules</summary><small id="ec-negative"></small></details><button id="ec-draft" data-do="draft-markers" class="link">Draft markers</button></div>
      </section>
    </div>
    <div class="lab-foot"><small id="ec-summary"></small><button class="outline" id="ec-find"></button><button class="btn" id="ec-cancel">Cancel</button><button class="primary" id="ec-apply">Apply</button></div></div>
    <div id="ec-sets" hidden></div>`;
  const swap = get("replace") as HTMLInputElement;
  const limit = get("cap") as HTMLInputElement;
  const protect = get("protect") as HTMLInputElement | null;
  const art = edgeBoard(
    get("grid"),
    p,
    (edge) => {
      cells = edge;
      if (replace !== otherClue(p, kind, cells)) replace = undefined;
      compare();
    },
    draw,
  );

  function option(v: number) {
    return report?.options.find((x) => x.value === v);
  }
  function name(v: number, k: EdgeClue = kind): string {
    if (v === replacing && replace) return name(edgeValue(p, replace, cells), replace);
    if (v === -1) return "Undecided";
    if (customEdge(k)) return v ? custom(k)!.label : "No mark";
    if (k === "less")
      return v ? `${rc(cells[0], p.n)} ${v === 1 ? "<" : ">"} ${rc(cells[1], p.n)}` : "No inequality";
    if (k === "difference") return v ? `Difference ${v}` : "No difference";
    if (k === "ratio") return v ? `Ratio 1:${v}` : "No ratio";
    return names[v] ?? (k === "dot" ? "No dot" : "No XV");
  }
  function findLabel() {
    if (!value) return "Find possible removals";
    if (customEdge(kind)) return "Find placements";
    if (kind === "less") return value === 1 ? "Left or top smaller" : "Right or bottom smaller";
    if (kind === "ratio") return `Find ratio 1:${value}`;
    if (kind === "difference") return `Find difference ${value}`;
    if (kind === "dot") return value === 1 ? "Find white dots" : "Find black dots";
    return value === 5 ? "Find V clues" : "Find X clues";
  }
  function trial() {
    return editEdge(p, kind, cells, value, replace);
  }
  function known(v: number) {
    return masks.get(v) ?? option(v)?.masks;
  }
  function draw() {
    const x = option(value);
    const example = mode === "example";
    const intended = example && !!x?.jointAnswer?.length;
    const data = mode === "digits" ? known(value) : undefined;
    const current = currentValue();
    const baseline = current !== value ? known(current) : undefined;
    const { highlight, summary } = candidateChanges(p.n, baseline, data);
    art(rows ? p : trial(), rows ? undefined : cells, rows ? mapArt(rows, p.n) : "", {
      mask: data,
      highlight,
      solution: example ? (intended ? x?.jointAnswer : x?.answer) : undefined,
    });
    get("caption").textContent = rows
      ? "Tap an edge to compare its options."
      : example
        ? intended
          ? "This answer meets every intention."
          : "One public solution."
        : highlight.length
          ? summary
          : data && !data[0]
            ? "No solution for this option."
            : data
              ? "True candidates for this option, using public clues."
              : mode === "digits"
                ? "Checking every candidate…"
                : "";
    for (const key of ["clues", "digits", "example"])
      btn(key).setAttribute("aria-pressed", String(key === mode));
    btn("example").disabled = !x?.answer?.length;
    btn("digits").disabled = !x || x.public?.count === 0;
    get("view").hidden = !!rows;
  }
  function setMode(next: string) {
    mode = next;
    candidates.cancel();
    draw();
    if (mode !== "digits") return;
    const current = currentValue();
    const v = [value, current].find((v) => !known(v) && option(v)?.public?.count !== 0);
    if (v === undefined) return;
    candidates.run<CandidateUpdate>(
      editEdge(p, kind, cells, v, replace),
      { op: "candidates", cap: 1 },
      (x) => {
        masks.set(v, x.masks);
        draw();
        if (v !== current) setMode("digits");
      },
      (message) => {
        get("caption").textContent = message;
      },
    );
  }
  function incomplete(x: EdgeOption) {
    return !x.public || (joint && !x.joint) || (x.change && Object.values(x.change).includes(undefined));
  }
  function message(prev: number, x?: EdgeOption) {
    if (busy) return "Comparing solutions…";
    if (!x?.public || incomplete(x)) return "A question mark means the check is incomplete.";
    if (prev === value) return "Choose another marker to compare answers.";
    if (!x.public.count) return "No solution after this edit.";
    if (x.joint?.count === 0) return "No answer meets all intentions.";
    if (option(prev)?.public?.count === 0) return "This edit restores a solution.";
    if (x.change && !Object.keys(x.change).length) return "Raise the limit to compare these answer sets.";
    if (x.change?.kept?.count === 0) return "Every solution after this edit is new.";
    return "Compared with the current puzzle.";
  }
  // Update counts in place. Slow trials can report between pointerdown
  // and pointerup. Replacing the button in that interval loses the tap.
  let optionsKey = "";
  function renderOptions(prev: number, position: string) {
    const panel = get("options");
    const numbers = kind === "difference" || kind === "ratio";
    const key = `${kind}-${position}-${prev}`;
    const values = edgeValues(kind, p.n);
    if (prev < 0) values.unshift(prev);
    if (key !== optionsKey) {
      optionsKey = key;
      panel.classList.toggle("ec-numbers", numbers);
      panel.style.setProperty("--columns", p.n > 9 ? "4" : "3");
      panel.innerHTML =
        `<div class="ec-line"><b id="ec-location">${position}</b><span>Solutions</span>${joint ? "<span>With goals</span>" : ""}</div>` +
        values
          .map((v) => {
            const tag = v < 0 ? "div" : "button";
            const label =
              !numbers || v < 0 ? esc(name(v)) : !v ? "None" : kind === "ratio" ? `1:${v}` : String(v);
            const glyph = numbers || kind === "less" || v < 0 ? ""
              : customEdge(kind) && v ? `<span aria-hidden="true">${esc(custom(kind)!.symbol)}</span>` : icon(glyphs[v]);
            return `<${tag} ${v < 0 ? "" : 'type="button" data-marker="' + v + '"'} class="ec-line" data-row="${v}">
            <span>${glyph}${label}${prev === v ? "<small>Now</small>" : ""}</span>
            <b></b>${joint ? "<b></b>" : ""}</${tag}>`;
          })
          .join("");
      const parallel = edgeClues(p, cells).filter(
        (e) => (isStamp(e.recipe) ? stampKey(e) : e.kind) !== kind,
      );
      const other = otherClue(p, kind, cells);
      get("swap").hidden = !other;
      swap.checked = !!replace;
      if (other)
        get("swap").querySelector("span")!.textContent =
          "Replace " + name(edgeValue(p, other, cells), other) + " on this edge";
      get("kept").textContent =
        parallel.length && !other
          ? `Also kept on this edge · ${parallel.map((e) => isStamp(e.recipe) ? e.label : tools[e.kind][0]).join(", ")}`
          : "";
    }
    for (const line of panel.querySelectorAll<HTMLElement>("[data-row]")) {
      const v = Number(line.dataset.row),
        r = option(v);
      const label = (total?: Tally) => (r ? count(total) : busy ? "…" : "?");
      const [total, goals] = line.querySelectorAll("b");
      total.textContent = label(r?.public);
      if (goals) goals.textContent = label(r?.joint);
      if (v < 0) continue;
      line.setAttribute("aria-pressed", String(!rows && v === value));
      line.setAttribute(
        "aria-label",
        `${name(v)}${prev === v ? ", current" : ""}, ${total.textContent} solutions${goals ? ", " + goals.textContent + " with goals" : ""}`,
      );
    }
    return report && (report.options.length < values.length || report.options.some(incomplete));
  }
  function render() {
    const prev = currentValue();
    const x = option(value),
      change = x?.change;
    const position = cells.map((i) => rc(i, p.n)).join("–");
    const removing = !value;
    get("context").hidden = get("options").hidden = !!rows;
    for (const k of kinds) btn(k).setAttribute("aria-pressed", String(kind === k));
    if (marks.length) {
      const picker = get("custom") as HTMLSelectElement;
      picker.selectedIndex = marks.findIndex((m) => m.key === kind) + 1;
    }
    const uncertain = renderOptions(prev, position);
    get("kept").hidden = !!rows;
    get("swap").hidden = !!rows || !otherClue(p, kind, cells);
    get("changes").hidden = !!rows || !change;
    if (change)
      get("changes").innerHTML =
        `<div><b>${count(change.kept)}</b>Kept</div><div><b>${count(change.gained)}</b>Gained</div><div><b>${count(change.lost)}</b>Lost</div>`;
    const status = get("status");
    if (rows) {
      const ok = rows.filter((r) => r.status === "unique" || r.status === "multiple").length;
      const unknown = rows.filter((r) => r.status === "unknown").length;
      const conflicts = rows.filter((r) => r.status === "conflict").length;
      status.textContent =
        `${busy ? "Checking · " : ""}${ok} viable edits of ${rows.length} tested` +
        (unknown ? ` · ${unknown} unfinished` : "") +
        (conflicts ? ` · ${conflicts} incompatible` : "");
    } else status.textContent = message(prev, x);
    btn("more").hidden = !busy && (!!rows || (!!report && !uncertain));
    btn("more").textContent = busy ? "Stop" : "Finish check";
    btn("find").innerHTML = rows ? "Back to selected edge" : icon("search") + esc(findLabel());
    const family = edgeFamily(kind, p);
    btn("find").disabled =
      !rows &&
      !replace &&
      removing &&
      !(customEdge(kind) ? custom(kind)!.placed : p.elements.some((e) => e.kind === kind)) &&
      !p.undecided?.some((d) => d.family === family);
    get("legend").textContent = rows
      ? "1 unique · + multiple · ? unfinished. " +
        (replace
          ? `Only edges with a single ${customEdge(replace) ? custom(replace)!.label : tools[replace][0]} clue are tested.`
          : "Only changed edges are tested.")
      : "";
    get("summary").textContent = rows
      ? removing
        ? "Removal preview"
        : name(value) + " map"
      : prev === value
        ? "Current marker"
        : `${name(prev)} → ${name(value)}`;
    get("summary").title = get("summary").textContent!;
    btn("apply").disabled = !!rows || prev === value;
    btn("apply").hidden = !!rows;
    btn("apply").textContent =
      removing && prev === -1 ? "Set blank" : removing && prev !== value ? "Remove" : "Apply";
    const rules = leaves(p.elements).filter((e) => negativeFamily(e) === family);
    get("negative").innerHTML = rules.map((e) => esc(ruleFor(e, p))).join(" ");
    get("rules").hidden = !rules.length;
    btn("draft").dataset.do = "draft-markers:" + family;
    btn("draft").hidden = !rules.some((e) => p.elements.includes(e));
    btn("complete").hidden = (kind !== "dot" && kind !== "xv") || !canComplete(p, kind);
    btn("complete").textContent = kind === "dot" ? "Complete dots" : "Complete XV";
    draw();
  }
  function error(message: string) {
    busy = false;
    render();
    get("status").textContent = message;
  }
  function reset() {
    mode = "clues";
    candidates.cancel();
    masks.clear();
  }
  function compare(prove = false) {
    if (!limit.value || !limit.checkValidity()) limit.value = String(Math.min(1000, candidateCap));
    reset();
    rows = undefined;
    report = undefined;
    busy = true;
    render();
    const request = { cells, kind, cap: Number(limit.value), prove, replace };
    tasks.run<EdgeReport>(
      p,
      { op: "edge", request },
      (data) => {
        report = data;
        busy = false;
        render();
      },
      error,
      (data) => {
        report = data;
        render();
      },
    );
  }
  function survey() {
    reset();
    busy = true;
    rows = [];
    host.closest("dialog")!.scrollTop = 0;
    render();
    tasks.run<EdgeResult[]>(
      p,
      { op: "survey-edges", kind, value, replace, protect: !!protect?.checked },
      (data) => {
        rows = data;
        busy = false;
        render();
      },
      error,
      (data) => {
        rows = data;
        render();
      },
    );
  }
  get("options").onclick = (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("[data-marker]");
    if (!b) return;
    value = Number(b.dataset.marker);
    if (rows) return compare();
    const x = option(value);
    setMode((mode === "example" && !x?.answer?.length) || x?.public?.count === 0 ? "clues" : mode);
    render();
  };
  function select(k: EdgeClue) {
    if (kind === k) return;
    kind = k;
    replace = undefined;
    value = choice();
    compare();
  }
  for (const k of kinds) btn(k).onclick = () => select(k);
  if (marks.length) {
    const picker = get("custom") as HTMLSelectElement;
    picker.onchange = () => select(marks[+picker.value].key);
  }
  for (const k of ["clues", "digits", "example"]) btn(k).onclick = () => setMode(k);
  swap.onchange = () => {
    replace = swap.checked ? otherClue(p, kind, cells) : undefined;
    compare();
  };
  limit.onchange = () => compare();
  if (protect)
    protect.onchange = () => {
      if (rows) survey();
    };
  btn("more").onclick = () => {
    if (!busy) return compare(true);
    tasks.cancel();
    busy = false;
    render();
    get("status").textContent = "Stopped. Only completed checks are shown.";
  };
  btn("find").onclick = () => (rows ? compare() : survey());
  btn("complete").onclick = () => {
    if (kind !== "dot" && kind !== "xv") return;
    tasks.cancel();
    candidates.cancel();
    const title = host.querySelector("h2")!;
    title.textContent = btn("complete").textContent;
    get("single").hidden = true;
    get("sets").hidden = false;
    const cap = limit.value && limit.checkValidity() ? Number(limit.value) : Math.min(1000, candidateCap);
    closeSets = markerEditor(get("sets"), p, kind, cap, value === 2, !!protect?.checked, save, () => {
      closeSets?.();
      closeSets = undefined;
      get("sets").replaceChildren();
      get("sets").hidden = true;
      get("single").hidden = false;
      title.textContent = "Compare markers";
      compare();
      btn("complete").focus();
    });
  };
  btn("cancel").onclick = () => host.closest("dialog")?.close();
  btn("apply").onclick = () => save(trial());
  compare();
  return () => {
    closeSets?.();
    tasks.cancel();
    candidates.cancel();
  };
}
