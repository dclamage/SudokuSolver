import { board, type View } from "./board.js";

import { edgeGesture } from "./edge-gesture.js";
import { blank, range, rc, validate, type Puzzle } from "./model.js";
import { paintGrid } from "./paint-grid.js";
import {
  edgeId,
  edgeOffset,
  emptyRoute,
  hasDigits,
  hasEdge,
  markRoute,
  routeDescription,
  routeEdges,
  routeNames,
  routeOffset,
  stepNames,
  wallSet,
  type Route,
  type RouteKind,
  type RouteNotes,
  type RouteRule,
} from "./route.js";
import type { RouteResult } from "./route-analysis.js";
import { routeColors as color } from "./scene.js";
import { Tasks } from "./session.js";
import { heading, options } from "./ui.js";

type Tool = "mark" | "walls" | "links" | "blocked" | "erase" | "clear" | "visit" | "avoid" | "inspect";
const isEdge = (tool: Tool) => ["walls", "links", "blocked", "erase", "inspect"].includes(tool);
const titles: Record<Tool, string> = {
  mark: "Number",
  walls: "Wall",
  links: "Line",
  blocked: "No step",
  erase: "Erase edge",
  clear: "Clear cell",
  visit: "Visit",
  avoid: "Avoid",
  inspect: "Inspect",
};
export function standaloneRoute(n: number, kind: RouteKind = "loop") {
  const draft = blank(n);
  draft.route = emptyRoute(n, kind);
  draft.houses = { rows: false, columns: false, regions: false };
  draft.regions.fill(0);
  draft.title = routeNames[kind];
  return draft;
}

interface Play {
  view: View;
  prior: RouteNotes;
  save: (next: RouteNotes) => void;
}
export function routeEditor(
  host: HTMLElement,
  p: Puzzle,
  save: (p: Puzzle, fresh: boolean) => void,
  play?: Play,
) {
  const get = (id: string) => host.querySelector<HTMLElement>("#rt-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  const input = (id: string) => get(id) as HTMLInputElement;
  const tasks = new Tasks();
  let timer = 0;
  function stop() {
    clearTimeout(timer);
    tasks.cancel();
  }
  const current = structuredClone(p);
  current.route ??= emptyRoute(p.n, "loop", hasDigits(p));
  let fresh = standaloneRoute(6);
  function open(create: boolean) {
    stop();
    const draft = create ? fresh : current;
    const n = draft.n;
    let r = draft.route!,
      notes = structuredClone(play?.prior ?? { links: [], blocked: [] });
    let tool: Tool = play ? "links" : "mark",
      mode: "clues" | "forced" | "sample" = "clues",
      result: RouteResult | undefined;
    let sample = 0,
      cap = 100,
      probe = -1,
      focus = -1,
      erasing = false;
    const history: { route: Route; notes: RouteNotes }[] = [];
    function push() {
      history.push({ route: structuredClone(r), notes: structuredClone(notes) });
      if (history.length > 150) history.shift();
    }
    const tools = (names: Tool[]) =>
      `<div class="brushes">${names.map((k) => `<button class="btn" data-rt-tool="${k}">${titles[k]}</button>`).join("")}</div>`;
    const brushes = tools(
      play ? ["links", "blocked", "erase"] : ["links", "walls", "blocked", "erase", "inspect"],
    );
    const gridHtml = `${brushes}<div id="rt-grid" class="paint-grid"></div>
        <div class="spread"><b id="rt-cursor">Draw steps</b><button class="link" id="rt-undo">Undo stroke</button><button class="link" id="rt-clear">Clear</button></div>
        <small id="rt-hint"></small>`;
    const modes = Object.keys(routeNames) as RouteKind[],
      steps = Object.keys(stepNames) as RouteRule[];
    host.innerHTML = play
      ? heading("Draw route", "dismiss") +
        `${gridHtml}<div class="lab-foot"><small>Private to this attempt</small><button id="rt-done" class="primary">Done</button></div>`
      : heading("Paths & loops", "dismiss") +
        `<div class="lab-body"><section class="lab-board">
      ${tools(["mark", "visit", "avoid", "clear"])}
      ${gridHtml}
      <div class="preview-box">
      <div class="spread"><b role="status" id="rt-status"></b><button class="link" id="rt-stop">Stop</button></div>
      <div class="lab-actions"><button id="rt-clues">Clues</button><button id="rt-forced">Candidates</button><button id="rt-sample">Example</button><button id="rt-next">Next</button></div>
      <small id="rt-reading"></small></div>
      </section><section class="lab-controls">
      <div class="brushes rt-kinds">${modes.map((k) => `<button class="btn" data-rt-kind="${k}">${routeNames[k]}</button>`).join("")}</div>
      <div class="lab-line">
      ${p.route ? "" : `<label>Apply to<select id="rt-target"><option value="new" ${create ? "selected" : ""}>New puzzle</option><option value="this" ${create ? "" : "selected"}>Current ${p.n}×${p.n}</option></select></label>`}
      ${
        create
          ? `<label>Size<select id="rt-size">${options(
              range(13).map((i) => i + 4),
              n,
            )}</select></label>`
          : ""
      }
      <label>Coverage<select id="rt-cover"><option value="all">All cells</option><option value="some">Partial</option>${draft.field ? '<option value="dark">Match layout</option>' : ""}</select></label></div>
      <div class="stack" id="rt-symbols"><b id="rt-tip"></b><small id="rt-labels"></small>
      <div id="rt-palette" class="dark-digits"></div></div>
      <label class="flex"><input type="checkbox" id="rt-diag">Allow diagonals in open 2×2 areas</label>
      ${
        r.digits
          ? `<label>Adjacent digits along the route<select id="rt-step">${steps.map((k) => `<option value="${k}">${stepNames[k]}</option>`).join("")}</select></label>
      ${p.chaos ? "" : '<label class="flex"><input id="rt-prime" type="checkbox">Prime sum of visited digits per visited region</label>'}`
          : ""
      }
      <div class="lab-line"><label>Count up to<input id="rt-cap" type="number" min="1" max="10000" value="100"></label>
      <label class="flex"><input type="checkbox" id="rt-prove">Count each option separately after the cap</label></div>
      <small id="rt-description"></small>
      </section></div><div class="lab-foot"><small id="rt-info"></small>
      ${p.route && (r.digits || p.field) ? '<button id="rt-remove" class="link danger">Remove</button>' : ""}
      <button class="primary" id="rt-save">${create ? "Create puzzle" : p.route ? "Save changes" : "Add to grid"}</button></div>`;
    // Keep the type switch within reach above the drawing tools on phones.
    if (!play && matchMedia("(max-width:720px)").matches)
      host.querySelector(".lab-board")!.prepend(host.querySelector(".rt-kinds")!);
    const grid = get("grid"),
      cells = paintGrid(grid, draft, () => {}, false);
    const flow = () => r.kind === "flow";
    const label = (v: number) => (flow() ? String.fromCharCode(64 + v) : String(v));
    function next() {
      const max = flow() ? 26 : n * n;
      for (let d = 1; d <= max; d++) if (r.marks.filter((v) => v === d).length < (flow() ? 2 : 1)) return d;
      return max;
    }
    let pencil = next();
    function reading() {
      if (!result?.count) return "";
      if (mode === "sample")
        return `Example ${sample + 1} of ${result.examples.length}. ${r.kind === "loop" ? "Reversing the loop counts once." : r.kind === "flow" ? "Each color shows one pair’s path." : "Follow the route from the first to the last checkpoint."}`;
      const incomplete = result.capped && !input("prove").checked;
      if (probe >= 0) {
        const count = (d: number) => {
          const v = result!.frequency[probe * 16 + d - 1];
          return incomplete ? `≥${v}` : result!.capped && v >= cap ? `${cap}+` : String(v);
        };
        return `Used in ${count(1)} · skipped in ${count(2)} ${incomplete ? "· sample only" : ""}`;
      }
      if (mode === "forced")
        return (
          "Green lines are required. Faint lines can go either way." +
          (incomplete ? " Unconfirmed steps are hidden until proved." : " Blank edges are impossible.")
        );
      return "Inspect a step to see how many answers use it. A wall also blocks diagonals at its ends.";
    }
    function draw() {
      const value = result?.examples[sample];
      const v: View = play
        ? { ...play.view, routeNotes: notes }
        : {
            selected: [],
            hidden: new Set(),
            solution: mode === "sample" ? value : undefined,
            mask: mode === "forced" ? result?.masks : undefined,
          };
      grid.querySelector("svg")?.remove();
      grid.insertAdjacentHTML(
        "beforeend",
        `<svg class="paint-context" viewBox="0 0 ${n} ${n}" aria-hidden="true">${board(draft, v)}</svg>`,
      );
      for (const b of host.querySelectorAll<HTMLElement>("[data-rt-tool]")) {
        b.setAttribute("aria-pressed", String(b.dataset.rtTool === tool));
        if (b.dataset.rtTool === "mark") b.textContent = (flow() ? "Pair " : "Mark ") + label(pencil);
      }
      const steps = routeEdges(n, r),
        offset = edgeOffset(draft),
        idx = probe - offset;
      cells.forEach((b, i) => {
        b.classList.toggle("pending", i === focus || !!steps[idx]?.includes(i));
        const info = r.marks[i]
          ? (flow() ? "pair " : "checkpoint ") + label(r.marks[i])
          : r.cells[i] === 1
            ? "visit"
            : r.cells[i] === 2
              ? "skip"
              : "";
        b.setAttribute("aria-label", rc(i, n) + " " + info);
      });
      get("cursor").textContent =
        idx >= 0 && steps[idx]
          ? steps[idx].map((i) => rc(i, n)).join(" – ")
          : focus >= 0
            ? rc(focus, n)
            : tool === "mark"
              ? (flow() ? "Pair " : "Mark ") + label(pencil)
              : titles[tool];
      btn("undo").disabled = !history.length;
      get("hint").textContent =
        tool === "mark"
          ? flow()
            ? "Tap two cells for each matching pair. Letters advance automatically."
            : "Tap cells in order. Each tap advances the number. Tap a number to remove it."
          : isEdge(tool)
            ? tool === "inspect"
              ? "Select a cell or two neighbors to inspect exact usage or a lower bound."
              : "Tap a step, tap two neighbors or drag. Arrow keys draw from the focused cell."
            : "Drag through cells. Existing marks can be cleared with Clear cell.";
      if (play) return;
      for (const b of host.querySelectorAll<HTMLElement>("[data-rt-kind]"))
        b.setAttribute("aria-pressed", String(b.dataset.rtKind === r.kind));
      get("tip").textContent = flow()
        ? "Matching endpoints"
        : r.kind === "path"
          ? "Start, checkpoints and finish"
          : "Ordered checkpoints";
      get("labels").textContent = flow()
        ? "Connect matching letters without sharing cells."
        : r.kind === "path"
          ? "Place at least two numbers. The lowest and highest mark the ends."
          : "One loop through all numbers in order. Numbers are optional.";
      const first = Math.max(1, Math.min(pencil - 4, (flow() ? 26 : n * n) - 7));
      get("palette").innerHTML = range(8)
        .map((i) => i + first)
        .map(
          (d) =>
            `<button data-rt-pen="${d}" style="--pair:${color[(d - 1) % color.length]}" aria-pressed="${tool === "mark" && d === pencil}">${label(d)}</button>`,
        )
        .join("");
      get("palette").classList.toggle("flow", flow());
      for (const key of ["clues", "sample", "forced"])
        btn(key).setAttribute("aria-pressed", String(mode === key));
      btn("next").disabled = (result?.examples.length ?? 0) < 2;
      btn("sample").disabled = btn("forced").disabled = !result?.count;
      get("reading").textContent = reading();
      get("description").textContent = routeDescription(r);
      get("info").textContent = create
        ? "Standalone · no digits"
        : r.digits
          ? "Counts include digits and routes."
          : "Counts include all layers.";
      input("cover").value = r.cover;
      input("diag").checked = r.diagonal;
      if (get("step")) input("step").value = r.rule;
      if (get("prime")) input("prime").checked = r.primeRegions;
    }
    function status(text: string, error = false, busy = false) {
      if (play) return;
      get("status").className = error ? "danger" : busy ? "" : "lab-ok";
      get("status").textContent = text;
      get("stop").hidden = !busy;
    }
    function run() {
      stop();
      result = undefined;
      probe = -1;
      focus = -1;
      if (mode === "sample") mode = "clues";
      draw();
      if (play) return;
      try {
        validate(draft);
        btn("save").disabled = false;
      } catch (error) {
        btn("save").disabled = true;
        return status((error as Error).message, true);
      }
      cap = input("cap").valueAsNumber;
      if (!Number.isInteger(cap) || cap < 1 || cap > 10000)
        return status("Use a cap from 1 to 10,000.", true);
      status("Checking…", false, true);
      timer = window.setTimeout(
        () =>
          tasks.run<RouteResult>(
            draft,
            { op: "route", cap, prove: input("prove").checked },
            (s) => {
              result = s;
              const name = hasDigits(draft) || draft.field ? "solution" : "route";
              status(
                `${s.count}${s.capped ? "+" : ""} ${name}${s.count === 1 && !s.capped ? "" : "s"}`,
                !s.count,
              );
              draw();
            },
            (msg) => status(msg, true),
          ),
        80,
      );
    }
    const cancel = edgeGesture(
      grid,
      n,
      () => isEdge(tool),
      (i, start) => {
        if (start) push();
        if (tool === "mark") {
          if (!start) return;
          if (r.marks[i]) {
            pencil = r.marks[i];
            r.marks[i] = 0;
          } else {
            if (r.marks.filter((k) => k === pencil).length >= (flow() ? 2 : 1)) {
              if (flow()) {
                history.pop();
                status("Clear one end of this pair first.", true);
                return;
              }
              r.marks[r.marks.indexOf(pencil)] = 0;
            }
            r.marks[i] = pencil;
            r.cells[i] = 0;
            pencil = next();
          }
        } else {
          if (r.marks[i]) {
            r.marks[i] = 0;
            pencil = next();
          }
          r.cells[i] = tool === "visit" ? 1 : tool === "avoid" ? 2 : 0;
        }
        run();
      },
      (edge, start) => {
        if (tool === "inspect") {
          const k = routeEdges(n, r).findIndex(([a, b]) => edgeId(a, b) === edgeId(...edge));
          if (k >= 0) probe = edgeOffset(draft) + k;
          focus = -1;
          draw();
          return;
        }
        if (
          play &&
          (hasEdge(r.links, edge) || hasEdge(r.blocked, edge) || wallSet(n, r).has(edgeId(...edge)))
        )
          return;
        if (start) {
          push();
          erasing =
            tool === "erase" ||
            hasEdge(
              play
                ? tool === "links"
                  ? notes.links
                  : notes.blocked
                : r[tool as "links" | "walls" | "blocked"],
              edge,
            );
        }
        const kind = erasing ? "erase" : (tool as "links" | "walls" | "blocked");
        if (play) {
          notes.links = notes.links.filter((e) => !hasEdge([e], edge));
          notes.blocked = notes.blocked.filter((e) => !hasEdge([e], edge));
          if (kind === "links" || kind === "blocked") notes[kind].push(edge);
        } else markRoute(r, edge, kind);
        run();
      },
      (i) => {
        focus = i;
        if (i >= 0 && tool === "inspect") probe = routeOffset(draft) + i;
        draw();
      },
      () => r.diagonal && tool !== "walls",
    );
    for (const b of host.querySelectorAll<HTMLElement>("[data-rt-tool]"))
      b.onclick = () => {
        tool = b.dataset.rtTool as Tool;
        probe = -1;
        if (tool !== "inspect") mode = "clues";
        cancel();
      };
    btn("undo").onclick = () => {
      const old = history.pop()!;
      r = draft.route = old.route;
      notes = old.notes;
      pencil = next();
      cancel();
      run();
    };
    btn("clear").onclick = () => {
      push();
      if (play) notes = { links: [], blocked: [] };
      else {
        r.cells.fill(0);
        r.marks.fill(0);
        r.links = [];
        r.walls = [];
        r.blocked = [];
        pencil = 1;
      }
      cancel();
      run();
    };
    if (play) {
      btn("done").onclick = () => play.save(notes);
      draw();
      return;
    }
    if (!p.route) {
      input("target").onchange = () => open(input("target").value === "new");
      if (create)
        input("size").onchange = () => {
          fresh = standaloneRoute(Number(input("size").value), r.kind);
          open(true);
        };
    }
    for (const b of host.querySelectorAll<HTMLElement>("[data-rt-kind]"))
      b.onclick = () => {
        const kind = b.dataset.rtKind as RouteKind;
        if (kind === r.kind) return;
        push();
        if (kind === "flow" || flow()) r.marks.fill(0);
        r.kind = kind;
        if (r.cover !== "dark") r.cover = kind === "path" ? "some" : "all";
        tool = "mark";
        pencil = next();
        cancel();
        run();
      };
    get("palette").onclick = (e) => {
      const k = (e.target as HTMLElement).closest<HTMLElement>("[data-rt-pen]")?.dataset.rtPen;
      if (k) {
        pencil = +k;
        tool = "mark";
        mode = "clues";
        cancel();
      }
    };
    input("cover").onchange = () => {
      push();
      r.cover = input("cover").value as Route["cover"];
      run();
    };
    input("diag").onchange = () => {
      push();
      r.diagonal = input("diag").checked;
      if (!r.diagonal)
        for (const k of ["links", "blocked"] as const)
          r[k] = r[k].filter(([a, b]) => b - a === 1 || b - a === n);
      run();
    };
    if (get("step"))
      input("step").onchange = () => {
        push();
        r.rule = input("step").value as RouteRule;
        run();
      };
    if (get("prime"))
      input("prime").onchange = () => {
        push();
        r.primeRegions = input("prime").checked;
        run();
      };
    input("cap").oninput = run;
    input("prove").onchange = run;
    btn("stop").onclick = () => {
      stop();
      status("Stopped");
    };
    btn("clues").onclick = () => {
      mode = "clues";
      draw();
    };
    btn("forced").onclick = () => {
      mode = "forced";
      tool = "inspect";
      draw();
    };
    btn("sample").onclick = () => {
      mode = "sample";
      tool = "inspect";
      sample = 0;
      draw();
    };
    btn("next").onclick = () => {
      mode = "sample";
      tool = "inspect";
      sample = (sample + 1) % result!.examples.length;
      draw();
    };
    if (get("remove")) btn("remove").onclick = () => save({ ...draft, route: undefined }, false);
    btn("save").onclick = () => save(draft, create);
    run();
  }
  open(!p.route && !p.field);
  return stop;
}
