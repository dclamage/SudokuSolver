import { board } from "./board.js";
import { edgesOf } from "./chaos.js";
import type { Tally } from "./edit-outcomes.js";
import { newLoop, toggleBlock, type BlockOption, type LoopReport } from "./loop-analysis.js";
import { range, rc, type Puzzle } from "./model.js";
import { paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import { balance, simpleLoop } from "./simple-loop.js";
import { heading, options } from "./ui.js";

const count = (v?: Tally) => (v ? (v.capped ? ">" : "") + v.count.toLocaleString("en-US") : "?");
const valid = (v: BlockOption) => v.status === "unique" || v.status === "multiple";
const marker = { unique: "1", multiple: "+", unknown: "?", conflict: "", none: "" };

export function loopEditor(
  host: HTMLElement,
  p: Puzzle,
  cap: number,
  save: (q: Puzzle, fresh: boolean) => void,
) {
  const tasks = new Tasks();
  const fresh = !simpleLoop(p);
  const drafts = new Map<number, Puzzle>();
  const get = (k: string) => host.querySelector<HTMLElement>("#sl-" + k)!;
  const btn = (k: string) => get(k) as HTMLButtonElement;
  const input = (k: string) => get(k) as HTMLInputElement;
  let timer = 0;
  function stop() {
    clearTimeout(timer);
    tasks.cancel();
  }
  function open(start: Puzzle) {
    stop();
    let draft = start;
    const { n } = draft,
      m = n * n,
      edges = edgesOf(n);
    const undo: Puzzle[] = [],
      redo: Puzzle[] = [];
    const history = new WeakMap<Puzzle, LoopReport>();
    const privateGoals = !!draft.intentions?.length;
    type Tool = "pairs" | "paint" | "repair";
    let tool: Tool = Math.abs(balance(draft)) === 1 ? "repair" : "pairs";
    let view: "blocks" | "edges" | "example" = "blocks";
    let busy = false,
      scan = false,
      paintBlock = true;
    let first: number | undefined, report: LoopReport | undefined;
    let sample = 0,
      probe = -1,
      edge = -1,
      message = "";
    host.innerHTML =
      heading("Simple Loop", "dismiss") +
      `
    <div class="lab-body"><section class="lab-board">
     <div class="brushes"><button class="btn" id="sl-pairs">Block pairs</button><button class="btn" id="sl-paint">Paint</button><button class="btn" id="sl-repair">Repair</button></div>
     <div class="paint-grid" id="sl-grid"></div>
     <div class="spread"><b id="sl-label"></b><button class="link" id="sl-undo">Undo</button><button class="link" id="sl-redo">Redo</button><button class="link" id="sl-clear">Clear</button></div>
     <small id="sl-hint"></small>
     <div class="brushes" id="sl-view"><button class="btn" id="sl-blocks">Blocks</button><button class="btn" id="sl-edges">Edges</button><button class="btn" id="sl-example">Example</button></div>
     <label class="flex" id="sl-changes"><input type="checkbox" id="sl-overlay"><span></span></label>
     <div class="spread" id="sl-example-line"><small id="sl-caption"></small><button class="link" id="sl-next">Next</button></div>
    </section><section class="lab-controls">
     <div class="spread"><strong role="status" id="sl-status"></strong><button id="sl-more" class="link"></button></div>
     <small id="sl-joint"></small>
     <div id="sl-map" class="spread"><button id="sl-scan" class="outline">Map first blocks</button><button class="link" id="sl-cancel">Cancel pair</button></div>
     <div id="sl-legend"><span><b>1</b> Unique</span><span><b>+</b> Multiple</span><span><b>?</b> Unchecked</span></div>
     <small id="sl-matches" role="status"></small>
     <div id="sl-list"></div>
     <div id="sl-balance"></div>
     <div class="lab-line">
      ${
        fresh
          ? `<label>New grid size<select id="sl-size">${options(
              range(13).map((i) => i + 4),
              n,
            )}</select></label>`
          : ""
      }
      <label>Count limit<input id="sl-cap" type="number" min="1" max="1000" value="${Math.min(cap, 1000)}"></label>
     </div>
     ${privateGoals ? '<label class="flex"><input type="checkbox" id="sl-protect" checked>Only map edits that fit all intentions</label>' : ""}
     <details><summary>How block pairs work</summary>
      <p class="help">Draw one orthogonal loop through every open cell. On a checkerboard, the loop alternates colors. Both colors need the same number of open cells.</p>
      <p class="help">Add or erase two blocks on opposite colors, or move a block to its own color. Each numbered marker has a verified loop. A first block shows the best result among its partners.</p>
      <small>Use Paint to make any edit, even when there is no loop yet. Repair checks every single change. Use arrow keys to move and Enter to select.</small>
     </details>
    </section></div>
    <div class="lab-foot"><small id="sl-summary"></small><button class="btn" id="sl-close">Cancel</button><button class="primary" id="sl-save">${fresh ? "Create puzzle" : "Save blocks"}</button></div>`;
    const grid = get("grid"),
      buttons = paintGrid(grid, draft, choose, false);
    const protecting = () => privateGoals && input("protect").checked;
    const locked = (i: number) => draft.route!.cells[i] === 1;
    const blocked = (i: number) => draft.route!.cells[i] === 2;
    const name = (i: number) => rc(i, n);
    function describe(i: number) {
      const verb = blocked(i) ? "Remove" : "Add";
      if (first === undefined) return verb + " " + name(i);
      return blocked(first) === blocked(i)
        ? verb + " " + name(first) + " + " + name(i)
        : "Move " + (blocked(first) ? name(first) + " → " + name(i) : name(i) + " → " + name(first));
    }
    function draw() {
      const trial = first === undefined ? draft : toggleBlock(draft, first);
      const examples = report?.examples ?? [],
        current = report?.current;
      const intended = current?.jointAnswer?.length && sample === 0;
      const mask = view === "edges" ? current?.masks : undefined;
      const solution = view === "example" ? (intended ? current?.jointAnswer : examples[sample]) : undefined;
      const baseline = undo.length ? history.get(undo.at(-1)!)?.current.masks : undefined;
      const changed =
        mask?.[0] && baseline?.[0] ? edges.filter((_, j) => mask[m + j] !== baseline[m + j]) : [];
      const marks = new Map(report?.options.map((v) => [v.cell, v]));
      const selected = edge >= 0 ? edges[edge] : probe >= 0 ? [probe] : [];
      const svg = board(trial, { selected, hidden: new Set(), mask, solution });
      get("changes").hidden = !changed.length;
      get("changes").querySelector("span")!.textContent = "Highlight " + changed.length + " changed steps";
      const circles = (input("overlay").checked ? changed : [])
        .map(([a, b]) => {
          const x = (a % n) + 0.5,
            y = Math.floor(a / n) + 0.5;
          return `<circle cx="${x + (b === a + 1 ? 0.5 : 0)}" cy="${y + (b === a + 1 ? 0 : 0.5)}" r=".081" stroke="#a24e00" stroke-width=".034" fill="#ffdda6"/>`;
        })
        .join("");
      grid.querySelector("svg")?.remove();
      grid.insertAdjacentHTML(
        "beforeend",
        `<svg class="paint-context" viewBox="0 0 ${n} ${n}" aria-hidden="true">${svg}${circles}</svg>`,
      );
      for (let i = 0; i < m; i++) {
        const row = view === "blocks" ? marks.get(i) : undefined;
        const text = row ? marker[row.status] : "";
        const b = buttons[i];
        b.classList.toggle("pending", i === first);
        b.innerHTML = text ? `<b class="${row!.status}">${text}</b>` : "";
        const info = name(i) + (locked(i) ? " required" : blocked(i) ? " block" : " open");
        b.title =
          i === first
            ? "Cancel first block"
            : row
              ? `${describe(i)} · ${row.status}${!scan && row.total ? " · " + count(row.total) + " loops" : ""}`
              : info;
        b.setAttribute("aria-label", info + (row || i === first ? " · " + b.title : ""));
      }
      get("view").hidden = first !== undefined;
      for (const k of ["blocks", "edges", "example"]) btn(k).setAttribute("aria-pressed", String(view === k));
      btn("edges").disabled = !current?.masks?.[0];
      btn("example").disabled = !examples.length;
      const extra =
        input("overlay").checked && changed.length
          ? ` Amber marks ${changed.length} changed step${changed.length === 1 ? "" : "s"}.`
          : "";
      get("example-line").hidden = view === "blocks";
      btn("next").hidden = view !== "example" || examples.length < 2;
      get("caption").textContent =
        view === "example"
          ? intended
            ? "This loop meets every intention."
            : `Loop ${sample + 1} of ${examples.length}`
          : "Solid steps are forced. Faint steps are optional. Blank steps are impossible." + extra;
    }
    function edgeInfo() {
      if (edge < 0) return "Select two neighbors to inspect their step.";
      const freq = report!.frequency;
      const value = (d: number) => {
        const k = freq[(m + edge) * 16 + d];
        return k === cap && report!.current.public?.capped ? k + "+" : k;
      };
      return `${edges[edge].map(name).join(" – ")} · Used in ${value(0)} · Skipped in ${value(1)}`;
    }
    function render() {
      const rows = report?.options ?? [],
        current = report?.current,
        total = current?.public;
      const trial = first === undefined ? draft : toggleBlock(draft, first);
      const delta = balance(trial),
        blocks = trial.route!.cells.filter((v) => v === 2).length;
      const mapping = view === "blocks" && (first !== undefined || tool === "repair" || scan);
      const known = rows
        .filter(valid)
        .sort(
          (a, b) =>
            Number(a.total?.capped) - Number(b.total?.capped) ||
            a.total!.count - b.total!.count ||
            a.cell - b.cell,
        );
      const unknown = rows.some((v) => v.status === "unknown");
      const conflicts = rows.filter((v) => v.status === "conflict").length;
      for (const k of ["pairs", "paint", "repair"])
        btn(k).setAttribute("aria-pressed", String(k === tool && view === "blocks"));
      btn("undo").disabled = !undo.length && first === undefined;
      btn("redo").disabled = !redo.length || first !== undefined;
      btn("clear").disabled = !draft.route!.cells.includes(2);
      btn("save").disabled = first !== undefined;
      get("label").textContent =
        first !== undefined ? "First · " + name(first) : blocks + " block" + (blocks === 1 ? "" : "s");
      const hint =
        view === "edges"
          ? edgeInfo()
          : view === "example"
            ? "Reversing a loop counts once."
            : tool === "paint"
              ? "Drag to add or erase blocks. Each stroke undoes together."
              : tool === "repair"
                ? Math.abs(delta) === 1
                  ? "Pick a marker to restore a loop with one change."
                  : "No single change can balance this board. Try Block pairs or Paint."
                : first !== undefined
                  ? "Pick a partner or tap the first cell again to cancel."
                  : Math.abs(delta) === 1
                    ? "A pair cannot balance this board. Choose Repair to test single changes."
                    : scan
                      ? "Select a marked cell to see its partners."
                      : "Pick an open cell or a block to find matching edits.";
      get("hint").textContent = message || hint;
      get("status").className = total?.count === 0 ? "danger" : total?.count ? "lab-ok" : "";
      get("status").textContent = !total
        ? busy
          ? "Checking loops…"
          : "Check incomplete"
        : total.count === 0
          ? "No loop"
          : !total.capped && total.count === 1
            ? "Unique loop"
            : count(total) + " loops";
      if (first !== undefined && total)
        get("status").textContent = "Before pair · " + get("status").textContent;
      get("joint").textContent = privateGoals && current ? count(current.joint) + " meet all intentions" : "";
      btn("more").hidden =
        !busy &&
        !unknown &&
        !!total &&
        (!total.count || !!current?.masks) &&
        (!privateGoals || !!current?.joint);
      btn("more").textContent = busy ? "Stop" : "Finish check";
      get("map").hidden = tool !== "pairs" || view !== "blocks";
      btn("scan").hidden = first !== undefined;
      btn("scan").textContent = scan ? "Hide map" : "Map first blocks";
      btn("cancel").hidden = first === undefined;
      get("legend").hidden = !mapping;
      get("matches").textContent = !mapping
        ? ""
        : busy
          ? `Checking edits… ${report?.done ?? 0} / ${report?.total ?? 0}`
          : `${known.length} ${scan ? "starting cells" : "viable edits"}${conflicts ? " · " + conflicts + " conflict with intentions" : ""}${unknown ? " · Some checks unfinished" : ""}`;
      const list = get("list");
      list.innerHTML =
        !mapping || scan || busy
          ? ""
          : known
              .map(
                (v) =>
                  `<button class="btn" data-block="${v.cell}">${describe(v.cell)} <strong>${v.status === "unique" ? "Unique" : count(v.total) + " loops"}</strong></button>`,
              )
              .join("");
      list
        .querySelectorAll<HTMLButtonElement>("[data-block]")
        .forEach((b) => (b.onclick = () => choose(Number(b.dataset.block), true)));
      const light = (m - blocks + delta) / 2,
        dark = m - blocks - light;
      const guidance =
        first !== undefined
          ? "The highlighted cell is a preview. Choose a partner to apply both changes."
          : Math.abs(delta) > 2
            ? "Use Paint to bring the colors closer."
            : Math.abs(delta) === 1
              ? "Try Repair for single changes."
              : Math.abs(delta) === 2
                ? "Try a pair on the larger color."
                : total?.count === 0
                  ? "The colors balance, but no loop fits. Try moving a block."
                  : "Add or remove opposite colors. Move a block within one color.";
      get("balance").innerHTML =
        `<b>Open cells</b> <span>${light} light · ${dark} dark</span><small>${guidance}</small>`;
      get("summary").textContent = `${n}×${n} · ${m - blocks} open`;
      draw();
    }
    function run(prove = false) {
      stop();
      busy = true;
      report = undefined;
      view = "blocks";
      probe = edge = -1;
      sample = 0;
      cap = input("cap").valueAsNumber;
      message = "";
      render();
      const update = (r: LoopReport) => {
        report = r;
        history.set(draft, r);
        render();
      };
      timer = window.setTimeout(
        () =>
          tasks.run<LoopReport>(
            draft,
            {
              op: "loop-blocks",
              request: {
                cap,
                protect: protecting(),
                first,
                prove,
                map: tool === "repair" ? "repair" : first !== undefined || scan ? "pairs" : undefined,
              },
            },
            (r) => {
              busy = false;
              update(r);
            },
            (reason) => {
              busy = false;
              message = reason;
              render();
            },
            update,
          ),
        tool === "paint" ? 96 : 12,
      );
    }
    function set(next: Puzzle, push = true) {
      if (push) {
        undo.push(draft);
        if (undo.length > 150) undo.shift();
        redo.length = 0;
      }
      draft = next;
      drafts.set(n, draft);
      first = undefined;
      scan = false;
      if (tool !== "paint") tool = Math.abs(balance(draft)) === 1 ? "repair" : "pairs";
      run();
    }
    function choose(i: number, start: boolean) {
      if (view === "edges") {
        if (!start) return;
        edge = edges.findIndex(([a, b]) => (a === i && b === probe) || (a === probe && b === i));
        probe = edge < 0 ? i : -1;
        render();
        return;
      }
      if (view !== "blocks") return;
      if (locked(i)) {
        message = "Clear this visit clue in Paths & loops first.";
        render();
        return;
      }
      if (tool === "paint") {
        if (start) paintBlock = !blocked(i);
        if (paintBlock !== blocked(i)) set(toggleBlock(draft, i), start);
        return;
      }
      if (!start) return;
      if (i === first) {
        first = undefined;
        run();
        return;
      }
      if (tool === "pairs" && first === undefined && !scan) {
        first = i;
        run();
        return;
      }
      const row = report?.options.find((v) => v.cell === i);
      if (!row || !valid(row)) {
        message = busy
          ? "Still checking this edit."
          : row?.status === "conflict"
            ? "No loop meets every intention after that edit."
            : row?.status === "unknown"
              ? "Use Finish check before choosing this edit."
              : "No verified loop here. Use Paint to edit freely.";
        render();
        return;
      }
      if (scan) {
        first = i;
        scan = false;
        run();
        return;
      }
      set(toggleBlock(first === undefined ? draft : toggleBlock(draft, first), i));
    }
    for (const k of ["pairs", "repair", "paint"] as const)
      btn(k).onclick = () => {
        first = undefined;
        scan = false;
        tool = k;
        run();
      };
    for (const k of ["blocks", "edges", "example"] as const)
      btn(k).onclick = () => {
        view = k;
        message = "";
        edge = probe = -1;
        render();
      };
    input("overlay").onchange = draw;
    btn("next").onclick = () => {
      sample = (sample + 1) % report!.examples.length;
      draw();
    };
    btn("scan").onclick = () => {
      scan = !scan;
      run();
    };
    btn("cancel").onclick = () => {
      first = undefined;
      run();
    };
    btn("undo").onclick = () => {
      if (first !== undefined) {
        first = undefined;
        run();
        return;
      }
      const before = undo.pop();
      if (before) {
        redo.push(draft);
        set(before, false);
      }
    };
    btn("redo").onclick = () => {
      const after = redo.pop();
      if (after) {
        undo.push(draft);
        set(after, false);
      }
    };
    btn("clear").onclick = () =>
      set({ ...draft, route: { ...draft.route!, cells: draft.route!.cells.map((v) => (v === 2 ? 0 : v)) } });
    btn("more").onclick = () => {
      if (!busy) {
        run(true);
        return;
      }
      stop();
      busy = false;
      message = "Stopped. Choose Finish check to continue.";
      report = undefined;
      render();
    };
    btn("close").onclick = () => host.closest("dialog")?.close();
    btn("save").onclick = () => save(draft, fresh);
    if (fresh)
      input("size").onchange = () => {
        const k = Number(input("size").value);
        open(drafts.get(k) ?? newLoop(k));
      };
    input("cap").onchange = () => run();
    if (privateGoals) input("protect").onchange = () => run();
    buttons.forEach((b, i) => {
      b.tabIndex = i ? -1 : 0;
      b.onfocus = () => {
        const prior = grid.querySelector<HTMLButtonElement>('[tabindex="0"]');
        if (prior) prior.tabIndex = -1;
        b.tabIndex = 0;
      };
    });
    grid.onkeydown = (ev) => {
      const i = buttons.indexOf(ev.target as HTMLButtonElement);
      if (i < 0) return;
      if (ev.key === "Escape" && first !== undefined) {
        ev.preventDefault();
        btn("cancel").click();
        return;
      }
      const offset =
        ev.key === "ArrowUp"
          ? -n
          : ev.key === "ArrowDown"
            ? n
            : ev.key === "ArrowLeft" && i % n
              ? -1
              : ev.key === "ArrowRight" && i % n < n - 1
                ? 1
                : 0;
      if (offset) {
        ev.preventDefault();
        buttons[i + offset]?.focus();
      }
    };
    run();
  }
  open(fresh ? newLoop(6) : p);
  return stop;
}
