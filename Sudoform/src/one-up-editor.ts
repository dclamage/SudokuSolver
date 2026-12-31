import type { Edge } from "./chaos.js";
import { edgeBoard, mapArt, candidateChanges } from "./edge-board.js";
import type { Tally } from "./edit-outcomes.js";
import { range, rc, type Puzzle } from "./model.js";
import { hasWall, newOneUp, oneUpRules, runLayout, toggleWall } from "./one-up.js";
import { Tasks } from "./session.js";
import { heading, options } from "./ui.js";
import type { WallOption, WallReport, WallRequest } from "./wall-analysis.js";
import type { CandidateUpdate } from "./worker.js";

const count = (s?: Tally) => (s ? (s.capped ? ">" : "") + s.count.toLocaleString("en-US") : "?");
const viable = (r: WallOption) => r.status === "unique" || r.status === "multiple";

export function oneUpEditor(
  host: HTMLElement,
  p: Puzzle,
  cap: number,
  save: (p: Puzzle, fresh: boolean) => void,
) {
  const tasks = new Tasks(),
    digits = new Tasks();
  const fresh = !p.oneUp;
  const drafts = new Map<number, Puzzle>();
  const get = (id: string) => host.querySelector<HTMLElement>("#ou-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  const input = (id: string) => get(id) as HTMLInputElement;
  let timer = 0;
  function stop() {
    clearTimeout(timer);
    tasks.cancel();
    digits.cancel();
  }
  function open(source: Puzzle) {
    stop();
    let draft = source;
    const { n } = draft;
    const undo: Puzzle[] = [],
      redo: Puzzle[] = [];
    const intentions = !!source.intentions?.length;
    const layout = () => runLayout(n, draft.oneUp!.walls);
    type Tool = "pair" | "draw" | "repair";
    let tool: Tool = layout().balanced ? "pair" : "repair";
    let first: Edge | undefined,
      report: WallReport | undefined,
      stroke = false;
    let busy = false,
      starts = false,
      view = "walls",
      message = "";
    const proven = new WeakMap<Puzzle, number[]>();
    const location = (edge: Edge) => edge.map((i) => rc(i, n)).join("–");
    host.innerHTML =
      heading("One Up walls", "dismiss") +
      `<div class="lab-body">
 <section class="lab-board">
 <div class="brushes"><button class="btn" id="ou-pair">Wall pairs</button><button class="btn" id="ou-draw">Free draw</button><button class="btn" id="ou-repair">Repair</button></div>
 <div class="edge-board" id="ou-grid"></div>
 <div class="spread"><b id="ou-label"></b><button class="link" id="ou-undo">Undo</button><button class="link" id="ou-redo">Redo</button><button class="link" id="ou-clear">Clear</button></div>
 <small id="ou-hint"></small>
 <div class="brushes" id="ou-view"><button class="btn" id="ou-walls">Walls</button><button class="btn" id="ou-digits">Candidates</button><button class="btn" id="ou-example">Example</button></div>
 <small id="ou-caption"></small>
 </section>
 <section class="lab-controls">
 <div class="spread"><strong id="ou-status" role="status"></strong><button class="link" id="ou-more"></button></div>
 <small id="ou-private"></small>
 <div class="spread" id="ou-action"><button class="outline" id="ou-scan">Map first walls</button><button class="link" id="ou-reset">Cancel pair</button></div>
 <div id="ou-legend"><span><b>1</b> Unique</span><span><b>+</b> Multiple</span><span><b>?</b> Unchecked</span></div>
 <small id="ou-progress" role="status"></small>
 <div id="ou-list"></div>
 <div id="ou-balance"></div>
 <div class="lab-line">
 ${
   fresh
     ? `<label>New grid size<select id="ou-size">${options(
         range(13).map((i) => i + 4),
         n,
       )}</select></label>`
     : ""
 }
 <label>Count limit<input type="number" id="ou-cap" min="1" max="1000" value="${Math.min(cap, 1000)}"></label>
 </div>
 ${intentions ? '<label class="flex"><input id="ou-protect" type="checkbox" checked>Only map edits that fit all intentions</label>' : ""}
 <details><summary>How wall pairs work</summary>
 <small>${oneUpRules}</small>
 <p class="help">For each digit, count the runs long enough to hold it. The totals must match across and down. A single wall changes just one direction. Wall pairs can add two walls, erase two or move one.</p>
 <small>Tap a border, select two cells, or focus a cell and press an arrow key. Shift + arrow moves focus only.</small>
 </details>
 </section>
 </div><div class="lab-foot"><small id="ou-summary"></small><button class="btn" id="ou-close">Cancel</button><button class="primary" id="ou-save">${fresh ? "Create puzzle" : "Save walls"}</button></div>`;
    const art = edgeBoard(get("grid"), draft, choose, draw);
    function draw() {
      const trial = first ? toggleWall(draft, first) : draft;
      const current = report?.current;
      const example = view === "example" && !first;
      const intended = !!current?.jointAnswer?.length;
      const before = undo.at(-1);
      const masks = view === "digits" ? proven.get(draft) : undefined;
      const baseline = masks && before ? proven.get(before) : undefined;
      const { highlight, summary } = candidateChanges(n, baseline, masks);
      art(trial, first, view === "walls" ? mapArt(report?.options ?? [], n) : "", {
        mask: masks,
        highlight,
        solution: example ? (intended ? current?.jointAnswer : current?.answer) : undefined,
      });
      get("caption").textContent = example
        ? intended
          ? "This solution meets every intention."
          : "One public solution."
        : view === "digits"
          ? masks
            ? "True candidates for the public clues."
            : "Checking candidates…"
          : "";
      if (masks) {
        if (!masks[0]) get("caption").textContent = "No solution for these walls.";
        else if (before)
          get("caption").textContent = !baseline
            ? "Checking the previous draft…"
            : !baseline[0]
              ? "This edit restores a solution."
              : highlight.length
                ? summary
                : "Same possible digits as before the last edit.";
      }
      for (const k of ["walls", "digits", "example"]) btn(k).setAttribute("aria-pressed", String(k === view));
      btn("digits").disabled = !report || current?.public?.count === 0;
      btn("example").disabled = !current?.answer?.length;
      get("view").hidden = !!first;
    }
    function render() {
      const rows = report?.options ?? [];
      const current = report?.current;
      const { balanced, horizontal, vertical } = layout();
      const map = !!first || tool === "repair" || starts;
      const size = draft.oneUp!.walls.length;
      const unique = current?.public?.count === 1 && !current.public.capped;
      const unknown =
        !current?.public ||
        (intentions && !current.joint) ||
        (report && report.done < report.total) ||
        rows.some((r) => r.status === "unknown");
      const known = rows
        .filter(viable)
        .sort(
          (a, b) => a.total!.count - b.total!.count || Number(!!a.total?.capped) - Number(!!b.total?.capped),
        );
      const goalMiss = rows.filter((r) => r.status === "conflict").length;
      const runChange = first
        ? (hasWall(draft.oneUp!.walls, first) ? "Remove" : "Add") + " " + location(first)
        : "";
      const walls = size + " wall" + (size === 1 ? "" : "s");
      get("label").textContent = first ? runChange : walls;
      for (const k of ["pair", "draw", "repair"]) btn(k).setAttribute("aria-pressed", String(tool === k));
      btn("undo").disabled = !undo.length && !first;
      btn("redo").disabled = !redo.length || !!first;
      btn("clear").disabled = !size || !!first;
      btn("save").disabled = !!first;
      get("status").textContent = !balanced
        ? "Run lengths differ"
        : !report && busy
          ? "Checking solutions…"
          : !current?.public
            ? "Check incomplete"
            : unique
              ? "Unique solution"
              : !current.public.count
                ? "No solution"
                : count(current.public) + " solutions";
      if (first) get("status").textContent += " before this pair";
      get("private").textContent = intentions && current ? "With intentions · " + count(current.joint) : "";
      get("hint").textContent = first
        ? "Tap a marked partner to change both walls. Tap the ring to cancel."
        : tool === "draw"
          ? "Tap to add or erase. Drag across cells to repeat the first edit."
          : tool === "repair"
            ? balanced
              ? "A single edit would unbalance these runs. Try Wall pairs."
              : "Tap a marked edge to restore a solution with one change."
            : starts
              ? "Choose a marked start to see its partners."
              : "Tap a border or two neighboring cells to find a matching wall.";
      get("legend").hidden = !map || view !== "walls";
      get("progress").textContent =
        message ||
        (map
          ? busy
            ? `Checking ${report?.done ?? 0} of ${report?.total ?? "…"} edits…`
            : (starts
                ? `${known.length} possible start${known.length === 1 ? "" : "s"}`
                : known.length
                  ? `${known.length} viable ${first ? "partner" : "repair"}${known.length === 1 ? "" : "s"}`
                  : `No verified ${first ? "partner" : "repair"}`) +
              (goalMiss ? ` · ${goalMiss} ${goalMiss === 1 ? "misses" : "miss"} intentions` : "") +
              (rows.some((r) => r.status === "unknown") ? " · Some checks unfinished" : "")
          : "");
      btn("more").hidden = !busy && !unknown;
      btn("more").textContent = busy ? "Stop" : "Finish check";
      btn("scan").hidden = tool !== "pair" || !!first;
      btn("scan").textContent = starts ? "Hide map" : "Map first walls";
      btn("reset").hidden = !first;
      get("action").hidden = tool !== "pair";
      get("list").innerHTML =
        starts || !map || busy || !known.length
          ? ""
          : `<small><span>${known.length > 4 ? "First 4 edits" : "Edit"}</span><span>Solutions</span></small>` +
            known
              .slice(0, 4)
              .map((row) => {
                const [a, b] = row.cells;
                return `<button class="btn" data-wall="${a},${b}"><span>${hasWall(draft.oneUp!.walls, row.cells) ? "Erase" : "Add"} ${location(row.cells)}</span><b>${count(row.total)}</b></button>`;
              })
              .join("");
      get("balance").hidden = !!first;
      get("balance").innerHTML = balanced
        ? "<small>Across and down runs match in length.</small>"
        : "<strong>Runs by length</strong><div><span>Length</span><span>Across</span><span>Down</span></div>" +
          horizontal
            .map((c, i) =>
              c === vertical[i] ? "" : `<div><b>${i}</b><b>${c}</b><b>${vertical[i]}</b></div>`,
            )
            .join("");
      get("summary").textContent = first
        ? "Choose a partner"
        : fresh
          ? "New puzzle · " + n + " × " + n
          : "Changes stay here until saved";
      draw();
    }
    function check(prove = false, delay = 0) {
      stop();
      view = "walls";
      message = "";
      busy = true;
      report = undefined;
      if (!input("cap").value || !input("cap").checkValidity())
        input("cap").value = String(Math.min(cap, 1000));
      const request: WallRequest = {
        cap: input("cap").valueAsNumber,
        mode: tool === "repair" ? "repair" : first || starts ? "pair" : "check",
        first,
        protect: intentions && input("protect").checked,
        prove,
      };
      render();
      timer = window.setTimeout(
        () =>
          tasks.run<WallReport>(
            draft,
            { op: "walls", request },
            (data) => {
              report = data;
              busy = false;
              message = "";
              if (data.current.masks) proven.set(draft, data.current.masks);
              else if (data.current.public?.count === 0) proven.set(draft, new Array(n * n).fill(0));
              render();
            },
            fail,
            (data) => {
              report = data;
              render();
            },
          ),
        delay,
      );
    }
    function fail(text: string) {
      busy = false;
      message = text;
      render();
    }
    function reset() {
      first = undefined;
      starts = false;
      art.clear();
    }
    function change(next: Puzzle, snapshot = true) {
      if (snapshot) {
        undo.push(draft);
        if (undo.length > 150) undo.shift();
        redo.length = 0;
      }
      draft = next;
      reset();
      if (tool === "repair" && layout().balanced) tool = "pair";
      check(false, tool === "draw" ? 72 : 0);
    }
    function choose(pair: Edge, start: boolean) {
      if (tool === "draw") {
        const exists = hasWall(draft.oneUp!.walls, pair);
        if (start) stroke = !exists;
        if (stroke !== exists) change(toggleWall(draft, pair), start);
        return;
      }
      if (!start) return;
      if (first && String(first) === String(pair)) {
        reset();
        check();
        return;
      }
      const row = report?.options.find((r) => String(r.cells) === String(pair));
      if (first || tool === "repair") {
        if (row && viable(row)) {
          change(toggleWall(first ? toggleWall(draft, first) : draft, pair));
          return;
        }
        message = busy
          ? "Still checking this edge."
          : row?.status === "unknown"
            ? "Finish the check to verify this edit."
            : row?.status === "conflict"
              ? "No solution here fits all intentions."
              : "Choose a marked edge, or use Free draw.";
        render();
        return;
      }
      first = pair;
      starts = false;
      check();
    }
    for (const k of ["pair", "repair", "draw"] as const)
      btn(k).onclick = () => {
        tool = k;
        reset();
        check();
      };
    btn("undo").onclick = () => {
      if (first) {
        reset();
        check();
        return;
      }
      if (!undo.length) return;
      redo.push(draft);
      draft = undo.pop()!;
      reset();
      check();
    };
    btn("redo").onclick = () => {
      if (!redo.length) return;
      undo.push(draft);
      draft = redo.pop()!;
      reset();
      check();
    };
    btn("clear").onclick = () => change({ ...draft, oneUp: { walls: [] } });
    btn("reset").onclick = () => {
      reset();
      check();
    };
    btn("scan").onclick = () => {
      starts = !starts;
      check();
    };
    btn("more").onclick = () => {
      if (busy) {
        view = "walls";
        stop();
        fail("Stopped. Only checked edits are shown.");
      } else check(true);
    };
    btn("save").onclick = () => save(draft, fresh);
    btn("close").onclick = () => host.closest("dialog")!.close();
    get("list").onclick = (ev) => {
      const str = (ev.target as Element).closest<HTMLButtonElement>("[data-wall]")?.dataset.wall;
      if (str) choose(str.split(",").map(Number) as Edge, true);
    };
    function showCandidates() {
      draw();
      if (view !== "digits") return;
      const before = undo.at(-1);
      const target = !proven.has(draft) ? draft : before;
      if (!target || proven.has(target)) return;
      digits.run<CandidateUpdate>(
        target,
        { op: "candidates", cap: 1 },
        (data) => {
          proven.set(target, data.masks);
          showCandidates();
        },
        (text) => {
          view = "walls";
          fail(text);
        },
      );
    }
    for (const k of ["walls", "example", "digits"])
      btn(k).onclick = () => {
        view = k;
        digits.cancel();
        showCandidates();
      };
    input("cap").onchange = () => {
      if (input("cap").checkValidity() && input("cap").value) cap = input("cap").valueAsNumber;
      check();
    };
    if (intentions) input("protect").onchange = () => check();
    if (fresh)
      input("size").onchange = () => {
        drafts.set(n, draft);
        const next = Number(input("size").value);
        open(drafts.get(next) ?? newOneUp(next));
      };
    check();
  }
  open(fresh ? newOneUp(p.n) : p);
  return stop;
}
