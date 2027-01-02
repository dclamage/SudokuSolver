import { edgesOf } from "./chaos.js";
import {
  edgeValue,
  editEdge,
  markerValues,
  type EdgeOption,
  type EdgeReport,
  type EdgeResult,
  type MarkerKind,
} from "./edge-analysis.js";
import { edgeBoard, mapArt, candidateChanges } from "./edge-board.js";
import type { Tally } from "./edit-outcomes.js";
import { icon, escapeHtml as esc } from "./icons.js";
import { leaves, rc, ruleFor, type Puzzle } from "./model.js";
import { canComplete } from "./marker-completion.js";
import { markerEditor } from "./marker-editor.js";
import { Tasks } from "./session.js";
import { heading } from "./ui.js";
import type { CandidateUpdate } from "./worker.js";

const names: Record<number, string> = { 1: "White dot", 2: "Black dot", 5: "V · Sum 5", 10: "X · Sum 10" };
const glyphs: Record<number, string> = { 0: "erase", 1: "white", 2: "black", 5: "v", 10: "x" };
const count = (v?: Tally) => (v ? (v.capped ? ">" : "") + v.count.toLocaleString("en-US") : "?");

export function edgeEditor(
  host: HTMLElement,
  p: Puzzle,
  kind: MarkerKind,
  selected: number[],
  preset: number | undefined,
  candidateCap: number,
  save: (next: Puzzle) => void,
) {
  const tasks = new Tasks(),
    candidates = new Tasks();
  const choices = edgesOf(p.n);
  const joint = !!p.intentions?.length;
  let cells =
    choices.find((e) => selected.length === 2 && e.every((i) => selected.includes(i))) ??
    choices.find((e) => e.includes(selected[0]) && edgeValue(p, kind, e)) ??
    choices.find((e) => edgeValue(p, kind, e)) ??
    choices.find((e) => e.includes(selected[0])) ??
    choices[0];
  let value = preset ?? (Math.max(0, edgeValue(p, kind, cells)) || markerValues(kind)[1]);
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
        <div class="brushes"><button type="button" class="btn" id="ec-dot">Kropki dots</button><button type="button" class="btn" id="ec-xv">XV</button></div>
        <div class="edge-board" id="ec-grid"></div>
        <small>Tap a border or two neighboring cells. Use arrow keys on the grid to pick an edge.</small>
        <div class="brushes" id="ec-view"><button class="btn" id="ec-clues">Clues</button><button class="btn" id="ec-digits">Candidates</button><button class="btn" id="ec-example">Example</button></div>
        <small id="ec-caption"></small>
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
  const limit = get("cap") as HTMLInputElement;
  const protect = get("protect") as HTMLInputElement | null;
  const art = edgeBoard(
    get("grid"),
    p,
    (edge) => {
      cells = edge;
      compare();
    },
    draw,
  );

  function option(v: number) {
    return report?.options.find((x) => x.value === v);
  }
  function name(v: number) {
    if (v === -1) return "Undecided";
    return names[v] ?? (kind === "dot" ? "No dot" : "No XV");
  }
  function trial() {
    return editEdge(p, kind, cells, value);
  }
  function known(v: number) {
    return masks.get(v) ?? option(v)?.masks;
  }
  function draw() {
    const x = option(value);
    const example = mode === "example";
    const intended = example && !!x?.jointAnswer?.length;
    const data = mode === "digits" ? known(value) : undefined;
    const current = edgeValue(p, kind, cells);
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
    const current = edgeValue(p, kind, cells);
    const v = [value, current].find((v) => !known(v) && option(v)?.public?.count !== 0);
    if (v === undefined) return;
    candidates.run<CandidateUpdate>(
      editEdge(p, kind, cells, v),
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
  function render() {
    const prev = edgeValue(p, kind, cells);
    const x = option(value),
      change = x?.change;
    const position = cells.map((i) => rc(i, p.n)).join("–");
    const removing = !value;
    get("context").hidden = get("options").hidden = !!rows;
    for (const k of ["dot", "xv"]) btn(k).setAttribute("aria-pressed", String(kind === k));
    const focus = document.activeElement as HTMLElement | null;
    const prevButton = focus?.dataset.marker;
    get("options").innerHTML =
      `<div class="ec-line"><b id="ec-location">${position}</b><span>Solutions</span>${joint ? "<span>With goals</span>" : ""}</div>` +
      (prev === -1 ? `<div class="ec-line"><span>? Undecided<small>Now</small></span><b>${count(option(-1)?.public)}</b>${joint ? "<b>" + count(option(-1)?.joint) + "</b>" : ""}</div>` : "") +
      markerValues(kind)
        .map((v) => {
          const r = option(v);
          const label = (total?: Tally) => (r ? count(total) : busy ? "…" : "?");
          return `<button type="button" class="ec-line" data-marker="${v}" aria-pressed="${!rows && v === value}">
          <span>${icon(glyphs[v])}${name(v)}${prev === v ? "<small>Now</small>" : ""}</span>
          <b>${label(r?.public)}</b>${joint ? `<b>${label(r?.joint)}</b>` : ""}</button>`;
        })
        .join("");
    if (prevButton)
      host.querySelector<HTMLButtonElement>(`[data-marker="${prevButton}"]`)?.focus({ preventScroll: true });
    get("changes").hidden = !!rows || !change;
    if (change)
      get("changes").innerHTML =
        `<div><b>${count(change.kept)}</b>Kept</div><div><b>${count(change.gained)}</b>Gained</div><div><b>${count(change.lost)}</b>Lost</div>`;
    const uncertain = report && (report.options.length < (prev === -1 ? 4 : 3) || report.options.some(incomplete));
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
    const find = !value
      ? "Find possible removals"
      : kind === "dot"
        ? value === 1
          ? "Find white dots"
          : "Find black dots"
        : value === 5
          ? "Find V clues"
          : "Find X clues";
    btn("find").innerHTML = rows ? "Back to selected edge" : icon("search") + find;
    btn("find").disabled = !rows && removing && !p.elements.some((e) => e.kind === kind) && !p.undecided?.some((d) => d.family === kind);
    get("legend").textContent = rows
      ? "1 unique · + multiple · ? unfinished. Only changed edges are tested."
      : "";
    get("summary").textContent = rows
      ? removing
        ? "Removal preview"
        : name(value) + " map"
      : prev === value
        ? "Current marker"
        : `${name(prev)} → ${name(value)}`;
    btn("apply").disabled = !!rows || prev === value;
    btn("apply").hidden = !!rows;
    btn("apply").textContent = removing && prev === -1 ? "Set blank" : removing && prev !== value ? "Remove" : "Apply";
    const rules = leaves(p.elements).filter((e) =>
      kind === "dot"
        ? e.kind === "negativeRatio" || e.kind === "negativeDifference"
        : e.kind === "negativeXV",
    );
    get("negative").innerHTML = rules.map((e) => esc(ruleFor(e, p))).join(" ");
    get("rules").hidden = !rules.length;
    btn("draft").dataset.do = "draft-markers:" + kind;
    btn("draft").hidden = !rules.some((e) => p.elements.includes(e));
    btn("complete").hidden = !canComplete(p, kind);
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
    const request = { cells, kind, cap: Number(limit.value), prove };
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
      { op: "survey-edges", kind, value, protect: !!protect?.checked },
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
  for (const k of ["dot", "xv"] as const)
    btn(k).onclick = () => {
      if (kind === k) return;
      kind = k;
      value = Math.max(0, edgeValue(p, kind, cells)) || markerValues(kind)[1];
      compare();
    };
  for (const k of ["clues", "digits", "example"]) btn(k).onclick = () => setMode(k);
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
