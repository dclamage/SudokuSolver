import { board } from "./board.js";
import type { Tally, Turnover } from "./edit-outcomes.js";
import { previewIntentions } from "./intention-editor.js";
import { enabled, rc, type Puzzle } from "./model.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import { changeRegion, type StarOption, type StarReport } from "./star-analysis.js";
import { heading } from "./ui.js";
import type { CandidateUpdate } from "./worker.js";

const label = (v: Tally) => (v.capped ? ">" : "") + v.count.toLocaleString("en-US");
const marker = { unique: "1", multiple: "+", conflict: "!", unknown: "?", none: "" };
const candidate = (mask: number) => mask === 1 ? "Forced star" : mask === 2 ? "No star" : "Either";
function difference(t?: Turnover) {
  if (!t?.kept || !t.gained || !t.lost) return "Overlap unknown at this limit";
  const { kept, gained, lost } = t;
  if (!kept.count && lost.count === 1 && gained.count === 1 && !lost.capped && !gained.capped)
    return "Unique solution changed";
  if (!gained.count && !lost.count) return "Same solutions";
  if (!kept.count && !lost.count) return "Restored · " + label(gained) + " new";
  return label(kept) + " kept · " + label(lost) + " lost · " + label(gained) + " new";
}

export function starEditor(host: HTMLElement, p: Puzzle, cap: number, save: (q: Puzzle) => void) {
  const { n } = p,
    fixed = enabled(p).regions;
  const hybrid = p.field!.digits;
  const tasks = new Tasks();
  const candidates = new Tasks();
  const get = (k: string) => host.querySelector<HTMLElement>("#sr-" + k)!;
  const btn = (k: string) => get(k) as HTMLButtonElement;
  const input = (k: string) => get(k) as HTMLInputElement;
  type History = { p: Puzzle; change?: string; before?: Puzzle };
  const undo: History[] = [],
    redo: History[] = [];
  let closeIntentions: (() => void) | undefined;
  let draft: History = { p },
    report: StarReport | undefined;
  let tool: "grow" | "swap" = fixed ? "swap" : "grow";
  let view: "map" | "stars" | "example" = "map";
  let region: number | undefined, anchor: number | undefined;
  const prior = new WeakMap<Puzzle, number[]>();
  let active = -1,
    message = "",
    busy = false,
    loading = false;
  const mapped = () => region !== undefined || anchor !== undefined;
  const rcOf = (i: number) => rc(i, n);
  const index = (v: StarOption) => v.swap ?? v.cell;
  const good = (v: StarOption) => v.status === "unique" || v.status === "multiple";
  const identity = (v: StarOption) =>
    v.swap === undefined ? `${rcOf(v.cell)} → Region ${v.region + 1}` : `${rcOf(v.cell)} ↔ ${rcOf(v.swap)}`;
  const impact = (v: StarOption) =>
    difference(v.turnover) + (v.joint?.count === 0 ? " · Conflicts with intentions" : "");
  const preview = (v: StarOption) =>
    `${identity(v)} · ${v.total?.count === 1 && !v.total.capped ? "Unique" : v.total ? label(v.total) + " solutions" : "Unchecked"} · ${impact(v)}`;
  host.innerHTML =
    heading("Star Battle regions", "dismiss") +
    `
 <div class="lab-body"><section class="lab-board">
   <div class="brushes">
    <button id="sr-grow" class="btn" ${fixed ? "disabled" : ""}>Grow</button>
    <button id="sr-swap" class="btn">Swap</button>
    <button id="sr-reset" class="btn">Reselect</button>
   </div>
   <div class="paint-grid" id="sr-grid"></div>
   <div class="spread"><b id="sr-title"></b><button id="sr-undo" class="link">Undo</button><button id="sr-redo" class="link">Redo</button></div>
   <small id="sr-hint"></small>
   <div class="spread"><button class="btn" id="sr-goals">Intentions</button>
     <label class="flex" id="sr-guard"><input type="checkbox" id="sr-protect" checked>Protect intentions</label>
   </div>
   <div class="brushes"><button class="btn" id="sr-map">Borders</button><button class="btn" id="sr-stars">Candidates</button><button class="btn" id="sr-example">Example</button></div>
   <small id="sr-caption"></small>
   <label class="flex" id="sr-changes"><input type="checkbox" id="sr-overlay" checked><span></span></label>
 </section>
 <section class="lab-controls">
  <div class="spread"><strong role="status" id="sr-status"></strong><button class="link" id="sr-more"></button></div>
  <small id="sr-joint"></small>
  <div id="sr-change"></div>
  <div id="sr-legend"><span><b>1</b> Unique</span><span><b>+</b> Multiple</span><span><b>?</b> Unchecked</span></div>
  <small id="sr-matches" role="status"></small>
  <div id="sr-list"></div>
  <label class="flex"><input type="checkbox" id="sr-connected" checked>Keep both regions connected</label>
  <label>Count limit<input type="number" id="sr-cap" min="1" max="1000" value="${Math.min(cap, 1000)}"></label>
  <details><summary>What can change?</summary><p class="help">Moving a single cell between regions keeps every star layout where that cell is empty. It can also bring back placements that put a star there. Swapping two cells keeps a layout when both have the same state.</p>
   <small>${hybrid ? "In a hybrid, digit rules can change too. Counts include digits and stars together. " : ""}The map tests the edited puzzle. A question mark means the proof is incomplete. Arrow keys move focus. Press Enter to choose.</small>
  </details>
 </section></div><div class="lab-foot"><small>${n}×${n}<span> · ${n} regions</span></small><button class="btn" id="sr-close">Cancel</button><button class="primary" id="sr-save">Save regions</button></div>`;
  const grid = get("grid"),
    buttons = paintGrid(
      grid,
      p,
      (i, start) => {
        if (start) choose(i);
      },
      false,
    );
  function draw() {
    const current = report?.current;
    const trial = draft.p;
    const map = view === "map";
    const mask = view === "stars" ? current?.masks : undefined;
    const answer =
      view === "example" ? (current?.jointAnswer?.length ? current.jointAnswer : current?.answer) : undefined;
    const selected = map && anchor !== undefined ? [anchor] : [];
    const svg = board(trial, { selected, hidden: new Set(), regions: map, mask, solution: answer });
    const previous = draft.before && prior.get(draft.before);
    const offset = hybrid ? n * n : 0;
    let overlay = "",
      changed = 0;
    for (let i = 0; i < n * n; i++) {
      const x = i % n,
        y = Math.floor(i / n);
      if (map && region !== undefined && trial.regions[i] === region) {
        const border = (at: number) => trial.regions[at] !== region;
        let line = "";
        if (!x || border(i - 1)) line += `M${x} ${y}v1`;
        if (x === n - 1 || border(i + 1)) line += `M${x + 1} ${y}v1`;
        if (border(i - n)) line += `M${x} ${y}h1`;
        if (border(i + n)) line += `M${x} ${y + 1}h1`;
        overlay += `<path d="${line}" stroke="#603add" stroke-width=".108" stroke-linecap="square"/>`;
      }
      if (mask && previous?.[offset] && previous[offset + i] !== mask[offset + i]) {
        changed++;
        if (input("overlay").checked)
          overlay += `<path d="M${x + 0.66} ${y + 0.05}h.29v.29z" fill="#b95902"/>`;
      }
    }
    get("changes").hidden = !changed;
    get("changes").querySelector("span")!.textContent =
      "Highlight " + changed + " changed cell" + (changed === 1 ? "" : "s");
    grid.querySelector("svg")?.remove();
    grid.insertAdjacentHTML(
      "beforeend",
      `<svg class="paint-context" viewBox="0 0 ${n} ${n}" aria-hidden="true">${svg}${overlay}</svg>`,
    );
    const choices = new Map(report?.options.map((v) => [index(v), v]));
    buttons.forEach((b, i) => {
      const row = map ? choices.get(i) : undefined;
      const tag = row ? marker[row.status] : "";
      const note = trial.field!.clues[i] || trial.givens[i];
      const id = trial.regions[i];
      b.innerHTML = tag ? `<b class="${row!.status}${note ? " offset" : ""}">${tag}</b>` : "";
      b.classList.toggle("anchor", map && i === anchor);
      b.classList.toggle("grow", map && region !== undefined && id === region);
      const before = previous?.[offset + i], after = mask?.[offset + i];
      const state = after ? (before && before !== after ? candidate(before) + " → " : "") + candidate(after) : "";
      const detail = row ? (good(row) || row.status === "conflict" ? preview(row) : row.status) : state;
      b.title = rcOf(i) + " · Region " + (id + 1) + (detail ? " · " + detail : "");
      b.setAttribute("aria-label", b.title);
    });
    for (const k of ["map", "stars", "example"]) btn(k).setAttribute("aria-pressed", String(k === view));
    btn("stars").disabled = !current?.public?.count;
    btn("example").disabled = !current?.answer?.length;
    get("caption").textContent = loading
      ? "Checking candidates…"
      : view === "example"
        ? current?.jointAnswer?.length
          ? "Example meeting every intention."
          : "One public solution."
        : mask
          ? "Stars and crosses are forced. Blank cells allow either."
          : "";
  }
  function render() {
    const goals = draft.p.intentions?.length ?? 0;
    const privateGoals = goals > 0;
    get("guard").hidden = !privateGoals;
    btn("goals").textContent = privateGoals ? "Intentions · " + goals : "Intentions";
    btn("save").textContent = privateGoals || p.intentions?.length ? "Save changes" : "Save regions";
    const rows = report?.options ?? [],
      current = report?.current,
      total = current?.public;
    const known = rows
      .filter(good)
      .sort(
        (a, b) =>
          Number(a.total!.capped) - Number(b.total!.capped) ||
          a.total!.count - b.total!.count ||
          index(a) - index(b),
      );
    const unknown = rows.some((v) => v.status === "unknown");
    const conflicts = rows.filter((v) => v.status === "conflict").length;
    const map = view === "map" && mapped();
    for (const k of ["grow", "swap"])
      btn(k).setAttribute("aria-pressed", String(view === "map" && tool === k));
    btn("reset").disabled = !mapped() && view === "map";
    btn("undo").disabled = !undo.length;
    btn("redo").disabled = !redo.length;
    get("title").textContent =
      view === "stars"
        ? "Star candidates"
        : view === "example"
          ? "Example"
          : region !== undefined
            ? "Grow region " + (region + 1)
            : anchor !== undefined
              ? "Swap " + rcOf(anchor)
              : tool === "grow"
                ? "Choose a region"
                : "Choose a cell";
    const hint =
      view !== "map"
        ? "Return to Borders to edit."
        : map
          ? tool === "grow"
            ? "Pick a marker to add its cell to this region."
            : "Pick a marker to exchange the two cells."
          : tool === "grow"
            ? "Tap a region to find cells it can take."
            : fixed
              ? "Swap two cells to keep Sudoku regions the same size."
              : "Pick the first cell to find swaps.";
    const hovered = rows.find((v) => index(v) === active);
    const guide = map && conflicts ? "An exclamation point marks an edit blocked by your intentions." : hint;
    get("hint").textContent = message || (hovered && map && (good(hovered) || hovered.status === "conflict") ? preview(hovered) : guide);
    get("status").className = total?.count === 0 ? "danger" : total?.count ? "lab-ok" : "";
    get("status").textContent = !total
      ? busy
        ? "Checking…"
        : "Check incomplete"
      : !total.count
        ? "No solution"
        : !total.capped && total.count === 1
          ? "Unique solution"
          : label(total) + (hybrid ? " joint solutions" : " layouts");
    get("joint").textContent =
      privateGoals && current
        ? current.joint
          ? label(current.joint) + (current.joint.count === 1 && !current.joint.capped ? " answer meets" : " answers meet") + " all intentions"
          : "Intentions unchecked"
        : "";
    btn("more").hidden = !busy && !loading && !unknown && !!total && (!privateGoals || !!current?.joint);
    btn("more").textContent = busy || loading ? "Stop" : "Finish check";
    get("change").textContent = draft.change ?? "";
    get("legend").hidden = !map;
    get("matches").textContent = !map
      ? ""
      : busy
        ? "Checking edits… " + (report?.done ?? 0) + " / " + (report?.total ?? 0)
        : known.length +
          " viable edits" +
          (conflicts ? " · " + conflicts + " conflict with intentions" : "") +
          (unknown ? " · Some checks unfinished" : "");
    const list = get("list");
    list.innerHTML =
      !map || busy
        ? ""
        : known
            .map(
              (v) =>
                `<button class="btn" data-target="${index(v)}"><span>${identity(v)}<small>${impact(v)}</small></span><strong>${v.status === "unique" ? "Unique" : label(v.total!)}</strong></button>`,
            )
            .join("");
    list
      .querySelectorAll<HTMLButtonElement>("[data-target]")
      .forEach((b) => (b.onclick = () => choose(Number(b.dataset.target))));
    draw();
  }
  function stop() {
    tasks.cancel();
    candidates.cancel();
    busy = loading = false;
  }
  function run(prove = false, resume: typeof view = "map") {
    stop();
    busy = true;
    message = "";
    active = -1;
    view = "map";
    report = undefined;
    cap = input("cap").valueAsNumber;
    render();
    const update = (r: StarReport) => {
      report = r;
      if (r.current.masks) prior.set(draft.p, r.current.masks);
      else r.current.masks = prior.get(draft.p);
      render();
    };
    tasks.run<StarReport>(
      draft.p,
      {
        op: "star-regions",
        request: {
          cap,
          region,
          anchor,
          connected: input("connected").checked,
          protect: !!draft.p.intentions?.length && input("protect").checked,
          prove,
        },
      },
      (r) => {
        busy = false;
        update(r);
        if (resume !== "map" && view === "map" && !btn(resume).disabled) showView(resume);
      },
      (err) => {
        busy = false;
        message = err;
        render();
      },
      update,
    );
  }
  function reset() {
    region = anchor = undefined;
    run();
  }
  function record(next: History) {
    undo.push(draft);
    if (undo.length > 150) undo.shift();
    redo.length = 0;
    draft = next;
  }
  function choose(i: number) {
    if (view !== "map") return;
    if (!mapped()) {
      if (tool === "grow") region = draft.p.regions[i];
      else anchor = i;
      run();
      return;
    }
    if (i === anchor || region === draft.p.regions[i]) {
      reset();
      return;
    }
    const row = report?.options.find((v) => index(v) === i);
    if (!row || !good(row)) {
      active = i;
      message = busy
        ? "Still checking this edit."
        : row?.status === "conflict"
          ? "This edit conflicts with your intentions. Turn off Protect intentions to try it."
          : row?.status === "unknown"
            ? "Use Finish check to resolve this edit."
            : row?.status === "none"
              ? "No solution after that edit."
              : "Choose a marker or tap Reselect.";
      render();
      return;
    }
    record({ p: changeRegion(draft.p, row), before: draft.p, change: identity(row) + " · " + difference(row.turnover) });
    anchor = undefined;
    run();
  }
  function inspect(i: number) {
    if (view !== "map" || !mapped()) return;
    // Pointer capture can fire another enter on release over a blocked cell.
    if (active === i && message) return;
    active = i;
    const row = report?.options.find((v) => index(v) === i);
    if (row && (good(row) || row.status === "conflict")) get("hint").textContent = preview(row);
  }
  gridKeys(grid, buttons, n, () => {
    if (!mapped()) return false;
    reset();
    return true;
  });
  buttons.forEach((b, i) => {
    b.addEventListener("focus", () => inspect(i));
    b.onpointerenter = (e) => {
      if (e.pointerType === "mouse") inspect(i);
    };
  });
  grid.onpointerleave = () => {
    if (active >= 0) {
      active = -1;
      render();
    }
  };
  for (const k of ["grow", "swap"] as const)
    btn(k).onclick = () => {
      tool = k;
      reset();
    };
  btn("reset").onclick = reset;
  for (const k of ["map", "stars", "example"] as const) btn(k).onclick = () => showView(k);
  function showView(k: typeof view) {
    view = k;
    active = -1;
    message = "";
    candidates.cancel();
    loading = false;
    const current = report?.current;
    if (view === "stars" && current && !current.masks) {
      loading = true;
      candidates.run<CandidateUpdate>(
        draft.p,
        { op: "candidates", cap: 1, layoutOnly: true },
        (result) => {
          loading = false;
          prior.set(draft.p, result.masks);
          if (report) report.current.masks = result.masks;
          render();
        },
        (err) => {
          loading = false;
          message = err;
          render();
        },
      );
    }
    render();
  }
  input("overlay").onchange = draw;
  btn("undo").onclick = () => {
    const entry = undo.pop();
    if (entry) {
      redo.push(draft);
      draft = entry;
      reset();
    }
  };
  btn("redo").onclick = () => {
    const entry = redo.pop();
    if (entry) {
      undo.push(draft);
      draft = entry;
      reset();
    }
  };
  input("connected").onchange = () => run();
  input("protect").onchange = () => run();
  btn("goals").onclick = () => {
    closeIntentions = previewIntentions(host, btn("goals"), draft.p, (next, sameClues) => {
      // Only a public clue change invalidates the last region comparison.
      if (sameClues) {
        const masks = prior.get(draft.p);
        if (masks) prior.set(next, masks);
        record({ ...draft, p: next });
      } else record({ p: next });
      run(false, view);
    });
  };
  input("cap").onchange = () => run();
  btn("more").onclick = () => {
    if (!busy && !loading) {
      run(true);
      return;
    }
    stop();
    message = "Stopped. Choose Finish check to continue.";
    report = undefined;
    view = "map";
    render();
  };
  btn("close").onclick = () => host.closest("dialog")?.close();
  btn("save").onclick = () => save(draft.p);
  run();
  return () => {
    closeIntentions?.();
    stop();
  };
}
