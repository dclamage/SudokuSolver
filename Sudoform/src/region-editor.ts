import { blank, rc, validate, type Puzzle } from "./model.js";
import {
  chaosSettings,
  emptyChaos,
  edgesOf,
  setRegionEdge,
  type Chaos,
  type Edge,
  type Relation,
} from "./chaos.js";
import { clueOverlay, regionOverlay } from "./board.js";
import { paintGrid } from "./paint-grid.js";
import { edgeGesture } from "./edge-gesture.js";
import type { RegionRequest, RegionResult } from "./region-analysis.js";
import { Tasks } from "./session.js";
import { gdc } from "./sample.js";
import { brushPanel, sameBrush, brushName } from "./region-brush.js";
import { heading } from "./ui.js";

type Tool = "near" | "sight" | "inspect" | "include" | "exclude" | Relation;
type Snapshot = { chaos: Chaos; include: number[]; exclude: number[] };
const checks = {
  entropy: "Entropic cells are all in different regions",
  zipperSeparate: "A zipper center is separate from its other cells",
  zipperCount: "A zipper center counts its region in the surrounding 3×3, including itself",
};
const trial = (k: Tool) => k === "include" || k === "exclude";
const levels = { local: "Local shapes", tiling: "Full partitions", joint: "With digits" };

export function regionEditor(
  host: HTMLElement,
  p: Puzzle,
  selected: number[],
  save: (p: Puzzle, fresh: boolean) => void,
) {
  const tasks = new Tasks();
  const get = (id: string) => host.querySelector<HTMLElement>("#cc-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  const input = (id: string) => get(id) as HTMLInputElement;
  const canUse = p.n <= 9 && p.field?.digits !== false;
  let timer = 0;
  function stop() {
    clearTimeout(timer);
    tasks.cancel();
  }
  function open(source: Puzzle, fresh: boolean, example = false) {
    stop();
    const draft = structuredClone(source);
    const { n } = draft;
    draft.chaos ??= emptyChaos();
    let c = draft.chaos;
    const history: Snapshot[] = [];
    const q: RegionRequest = {
      anchor: example ? 11 : fresh ? 0 : (selected[0] ?? 0),
      include: [],
      exclude: [],
      pockets: true,
      level: example || source.chaos ? "joint" : "local",
      cap: 100,
      prove: false,
    };
    let tool: Tool = "inspect",
      sample = -1,
      pending = -1,
      adding = true;
    let result: RegionResult | undefined;
    const boxes = Object.keys(checks) as (keyof typeof checks)[];
    const colors = ["white", "black"] as const;
    const tools = (list: [Tool, string][]) =>
      list.map(([k, label]) => `<button class="btn" data-cc-tool="${k}">${label}</button>`).join("");
    host.innerHTML =
      heading("Chaos Construction", "dismiss") +
      `
      <div class="lab-body">
      <section class="lab-board">
        <div class="brushes cc-tools">${tools([
          ["inspect", "Inspect"],
          ["join", "Join"],
          ["border", "Border"],
          ["off", "Erase"],
          ["near", "Count"],
          ["sight", "Sight"],
        ])}</div>
        <div id="cc-brush" hidden></div>
        <div class="paint-grid" id="cc-grid"></div>
        <div class="spread"><b id="cc-anchor"></b><button class="link" id="cc-undo">Undo stroke</button><button class="link" id="cc-clear">Clear edges</button></div>
        <small id="cc-hint"></small>
        <div class="cc-key" id="cc-key"></div>
        <div class="preview-box">
          <div class="spread"><b role="status" id="cc-count"></b><button class="link" id="cc-stop">Stop</button></div>
          <div class="lab-actions"><button id="cc-map">Candidates</button><button id="cc-sample">Example</button><button id="cc-next">Next</button></div>
          <small id="cc-proof"></small>
        </div>
      </section>
      <section class="lab-controls">
        <div class="spread"><b>Test regions</b>${example ? '<button class="link" id="cc-back">Back to my grid</button>' : '<button class="link" id="cc-example">Try gdc is chaos</button>'}</div>
        <div class="brushes">${Object.entries(levels)
          .map(([k, label]) => `<button class="btn" data-cc-level="${k}">${label}</button>`)
          .join("")}</div>
        <small id="cc-level-text"></small>
        <div class="stack" id="cc-local">
          <div class="brushes">${tools([
            ["include", "Include"],
            ["exclude", "Exclude"],
          ])}<button class="btn" id="cc-reset">Clear trial</button></div>
          <label class="flex"><input type="checkbox" checked id="cc-pockets">Reject leftover areas that cannot divide evenly</label>
          <small>Include and exclude cells to test a shape privately. These marks disappear when you close the editor.</small>
        </div>
        <div id="cc-full" class="stack">
          <div class="lab-line"><label>Count up to<input id="cc-cap" type="number" min="1" max="10000" value="100"></label>
          <label class="flex"><input id="cc-prove" type="checkbox"><span id="cc-prove-label">Prove missing options after the cap</span></label></div>
          <small>Purple lines show forced borders. Green bars show forced joins in undecided areas. Select a cell to inspect its region.</small>
        </div>
        <hr>
        <div class="spread"><b>Connect clues to regions</b><button class="link" id="cc-preset">Use gdc rules</button></div>
        <div class="cc-dots">${colors.map((k) => `<label>${k === "white" ? "White" : "Black"} dots<select id="cc-${k}"><option value="off">No effect</option><option value="join">Same region</option><option value="border">Different regions</option></select></label>`).join("")}</div>
        ${boxes.map((k) => `<label class="flex"><input type="checkbox" id="cc-${k}">${checks[k]}</label>`).join("")}
        <small>Only clues placed directly on the grid add these rules. Groups can have conditional branches.</small>
      </section>
      </div><div class="lab-foot">
        <small>${example ? "New copy of Rangsk’s gdc is chaos" : fresh ? "New 9×9 digit puzzle" : `${n} connected regions, each with digits 1–${n} once.`}</small>
        ${!fresh && p.chaos ? '<button class="link danger" id="cc-remove">Remove</button>' : ""}
        <button class="primary" id="cc-save">${fresh ? "Create puzzle" : p.chaos ? "Save changes" : "Use unknown regions"}</button>
      </div>`;
    const grid = get("grid");
    const cells = paintGrid(grid, draft, () => {}, false);
    grid.insertAdjacentHTML("beforeend", clueOverlay({ ...draft, chaos: undefined }));
    const allEdges = edgesOf(n);
    const brushes = brushPanel(get("brush"), run);
    let proveRings = false,
      proveRegions = false;
    function push() {
      history.push(structuredClone({ chaos: c, include: q.include, exclude: q.exclude }));
      if (history.length > 100) history.shift();
    }
    const deselect = edgeGesture(
      grid,
      n,
      () => !trial(tool) && tool !== "inspect" && !q.brush,
      (i, start) => {
        if (q.brush) {
          const brush = q.brush;
          const prior = c.marks?.find((m) => m.at === i);
          if (start) {
            push();
            q.anchor = i;
            adding = !prior || !sameBrush(prior, brush);
          }
          if (!adding && !prior) return;
          c.marks = (c.marks ?? []).filter((m) => m.at !== i);
          if (adding) c.marks.push({ ...brush, at: i });
          if (!c.marks.length) delete c.marks;
          run();
        } else if (tool === "inspect") {
          if (!start) return;
          q.anchor = i;
          run();
        } else if (tool === "include" || tool === "exclude") {
          if (start) {
            push();
            adding = !q[tool].includes(i);
          }
          q.include = q.include.filter((j) => j !== i);
          q.exclude = q.exclude.filter((j) => j !== i);
          if (adding) q[tool].push(i);
          run();
        }
      },
      (edge, start) => {
        if (start) push();
        setRegionEdge(c, edge, tool as Relation);
        run();
      },
      (i) => {
        if (pending >= 0) cells[pending].classList.remove("cc-pending");
        pending = i;
        if (i >= 0) cells[i].classList.add("cc-pending");
      },
    );
    function syncRules() {
      for (const k of colors) input(k).value = c[k];
      for (const k of boxes) input(k).checked = c[k];
    }
    function draw() {
      const local = q.level === "local";
      brushes.show(q.brush);
      input("prove").checked = q.prove;
      get("prove-label").textContent = q.brush
        ? "Prove missing ring placements after the cap"
        : "Prove missing options after the cap";
      for (const b of host.querySelectorAll<HTMLElement>("[data-cc-tool]"))
        b.setAttribute("aria-pressed", String(b.dataset.ccTool === tool));
      for (const b of host.querySelectorAll<HTMLElement>("[data-cc-level]"))
        b.setAttribute("aria-pressed", String(b.dataset.ccLevel === q.level));
      const sol = sample >= 0 ? result?.examples[sample] : undefined;
      get("local").hidden = !local;
      get("full").hidden = local;
      get("level-text").textContent = local
        ? `Connected ${n}-cell shapes through the reference cell, using the region clues alone.`
        : q.level === "tiling"
          ? "Build every region together. Ignore all digit clues, including counts and sight lines."
          : "Solve the public puzzle, including digits and all layouts. Each complete answer counts once.";
      btn("undo").disabled = !history.length;
      btn("clear").disabled = q.brush ? !c.marks?.length : !(c.joins.length + c.borders.length);
      btn("clear").textContent = q.brush ? "Clear rings" : "Clear edges";
      btn("reset").disabled = !(q.include.length + q.exclude.length);
      btn("map").setAttribute("aria-pressed", String(!sol));
      btn("sample").setAttribute("aria-pressed", String(!!sol));
      btn("next").disabled = (result?.examples.length ?? 0) < 2;
      btn("sample").disabled = !result?.count;
      btn("sample").textContent = sol ? `Example ${sample + 1} / ${result!.examples.length}` : "Example";
      get("anchor").textContent =
        rc(q.anchor, n) +
        " · " +
        (result && !sol ? result.states.filter((s) => s === 1).length + " forced" : "Reference");
      get("hint").textContent = q.brush
        ? "Tap or drag to place rings. Tap a matching ring to erase it, or use different settings to replace it."
        : tool === "inspect"
          ? "Select a reference cell. Joins and borders become public clues when saved."
          : trial(tool)
            ? "Paint a private trial. Drag over a marked cell to clear that kind of mark."
            : "Tap a shared edge or two adjacent cells. Drag through cells or use an arrow key to mark each crossing.";
      get("key").innerHTML = sol
        ? ""
        : '<span class="cc-must">Same</span><span class="cc-may">Either</span><span class="cc-never">Apart</span><span class="cc-unknown">Unknown</span>';
      const preview = !sol && q.brush && result?.count ? result.retained : undefined;
      if (q.brush && !sol) {
        get("anchor").textContent = (c.marks?.length ?? 0) + (c.marks?.length === 1 ? " ring" : " rings");
        get("key").textContent = preview
          ? result!.capped
            ? "Matches among the first " +
              result!.count +
              (result!.possibleMarks
                ? " solutions. ✓ found later, 0 impossible."
                : " solutions. ? means untested beyond this sample.")
            : "Each number shows how many of " + result!.count + " solutions a new ring would keep."
          : "";
      }
      const joins: Edge[] = [],
        borders: Edge[] = [];
      let unresolved = 0;
      const decided = !!result?.edges.length && result.edges.every((e) => e.state === 1 || e.state === 2);
      if (sol?.regions)
        for (const e of allEdges) {
          if (sol.regions[e[0]] !== sol.regions[e[1]]) borders.push(e);
        }
      else if (!sol)
        for (const { pair, state } of result?.edges ?? []) {
          if (state === 1 && !decided) joins.push(pair);
          if (state === 2) borders.push(pair);
          if (!state) unresolved++;
        }
      grid.querySelector(".region-edges")?.remove();
      grid.insertAdjacentHTML("beforeend", regionOverlay(draft, joins, borders));
      cells.forEach((b, i) => {
        const state = sol ? (sol.area.includes(i) ? 1 : 2) : (result?.states[i] ?? 0);
        const info = ["Unknown", "Same region", "Either", "Different region"];
        const status = state === 1 ? 1 : state === 3 ? 2 : state === 2 ? 3 : 0;
        const v = sol?.digits?.[i] || draft.givens[i] || "";
        const m = result?.masks[i] ?? 0;
        const fixed = m && !(m & (m - 1)) ? String(32 - Math.clz32(m)) : "";
        const mark = local ? (q.include.includes(i) ? "+" : q.exclude.includes(i) ? "−" : "") : "";
        const prior = c.marks?.find((m) => m.at === i);
        const kept = preview?.[i] ?? -1;
        const extra = kept === 0 && result!.capped;
        const proof = extra ? result!.possibleMarks?.[i] : undefined;
        const badge = extra && proof !== false ? (proof ? "✓" : "?") : kept;
        b.className =
          kept >= 0
            ? !kept
              ? proof
                ? "cc-some"
                : result!.capped && proof !== false
                  ? "cc-unseen"
                  : "cc-zero"
              : kept === result!.count
                ? "cc-all"
                : "cc-some"
            : q.brush && !sol
              ? ""
              : (result?.count ? ["cc-unknown", "cc-must", "cc-may", "cc-never"][status] : "") +
                (i === q.anchor ? " cc-reference" : "") +
                (i === pending ? " cc-pending" : "");
        b.innerHTML = `<strong>${v}</strong>${kept >= 0 ? `<span class="cc-impact">${badge}</span>` : ""}${mark ? `<em>${mark}</em>` : ""}`;
        b.title =
          rc(i, n) +
          (fixed ? " = " + fixed : "") +
          " · " +
          info[status] +
          (result?.count && !result.capped ? ` · ${result.freq[i]} of ${result.count} together` : "");
        if (prior) b.title += " · " + brushName(prior);
        if (kept >= 0)
          b.title =
            rc(i, n) +
            " · " +
            kept +
            " of " +
            result!.count +
            (result!.capped ? " sampled" : "") +
            " solutions match";
        if (extra)
          b.title +=
            proof === undefined
              ? " · Unproven"
              : proof
                ? " · Another solution matches"
                : " · Proven impossible";
        b.setAttribute("aria-label", b.title + (mark === "+" ? " included" : mark ? " excluded" : ""));
      });
      get("proof").textContent = !result
        ? ""
        : !result.count
          ? local
            ? (result.reason ?? "Change the trial or undo a stroke.")
            : q.level === "tiling"
              ? "The region clues alone prevent a full partition."
              : "Check full partitions to separate region conflicts from digit conflicts."
          : sol
            ? "One compatible example. Return to Candidates for all possibilities."
            : unresolved
              ? `${unresolved} edges unresolved. Increase the cap or enable proof to test both sides.`
              : result.capped
                ? q.prove
                  ? "All relations checked independently. Total count capped."
                  : "Count capped. Unconfirmed relations are unknown."
                : "All possibilities checked at this level.";
      if (preview)
        get("proof").textContent = result!.capped
          ? result!.possibleMarks
            ? "Every open cell checked for this brush."
            : "Enable proof to check unsampled placements."
          : "All placements counted for this brush.";
      const mask = result?.masks[q.anchor] ?? 0;
      if (!sol && result?.count && mask && !(mask & (mask - 1)))
        get("proof").textContent +=
          " Public digit rules force " + rc(q.anchor, n) + " = " + (32 - Math.clz32(mask)) + ".";
    }
    function message(text: string, error = false, busy = false) {
      get("count").className = error ? "danger" : busy ? "" : "lab-ok";
      get("count").textContent = text;
      get("stop").hidden = !busy;
    }
    function run() {
      stop();
      q.prove = q.brush ? proveRings : proveRegions;
      sample = -1;
      result = undefined;
      draw();
      if (q.level !== "local" && !input("cap").checkValidity())
        return message("Choose a cap from 1 to 10,000.", true);
      message("Checking…", false, true);
      timer = window.setTimeout(
        () =>
          tasks.run<RegionResult>(
            draft,
            { op: "regions", request: q },
            (r) => {
              result = r;
              const unit = q.level === "local" ? "shape" : q.level === "tiling" ? "partition" : "solution";
              message(
                `${r.count.toLocaleString("en-US")}${r.capped ? "+" : ""} ${unit}${r.count === 1 && !r.capped ? "" : "s"}`,
                !r.count,
              );
              draw();
            },
            (err) => message(err, true),
          ),
        75,
      );
    }
    for (const b of host.querySelectorAll<HTMLElement>("[data-cc-tool]"))
      b.onclick = () => {
        deselect();
        const previous = q.brush;
        tool = b.dataset.ccTool as Tool;
        q.brush = tool === "near" || tool === "sight" ? brushes[tool] : undefined;
        if (q.brush) q.level = "joint";
        sample = -1;
        if (q.brush || (previous && (!result || proveRings || proveRegions))) run();
        else draw();
      };
    for (const b of host.querySelectorAll<HTMLElement>("[data-cc-level]"))
      b.onclick = () => {
        q.level = b.dataset.ccLevel as RegionRequest["level"];
        if (trial(tool) || (q.level !== "joint" && q.brush)) {
          tool = "inspect";
          q.brush = undefined;
        }
        deselect();
        run();
      };
    for (const k of colors)
      input(k).onchange = () => {
        push();
        c[k] = input(k).value as Relation;
        run();
      };
    for (const k of boxes)
      input(k).onchange = () => {
        push();
        c[k] = input(k).checked;
        run();
      };
    input("pockets").onchange = () => {
      q.pockets = input("pockets").checked;
      run();
    };
    input("cap").oninput = () => {
      q.cap = input("cap").valueAsNumber;
      run();
    };
    input("prove").onchange = () => {
      if (q.brush) proveRings = input("prove").checked;
      else proveRegions = input("prove").checked;
      run();
    };
    btn("stop").onclick = () => {
      stop();
      message("Stopped");
    };
    btn("reset").onclick = () => {
      push();
      q.include = [];
      q.exclude = [];
      run();
    };
    btn("undo").onclick = () => {
      const prev = history.pop()!;
      c = draft.chaos = prev.chaos;
      q.include = prev.include;
      q.exclude = prev.exclude;
      syncRules();
      deselect();
      run();
    };
    btn("clear").onclick = () => {
      push();
      if (q.brush) delete c.marks;
      else {
        c.joins = [];
        c.borders = [];
      }
      deselect();
      run();
    };
    btn("map").onclick = () => {
      sample = -1;
      draw();
    };
    btn("sample").onclick = () => {
      sample = 0;
      draw();
    };
    btn("next").onclick = () => {
      sample = (sample + 1) % result!.examples.length;
      draw();
    };
    btn("preset").onclick = () => {
      push();
      Object.assign(c, chaosSettings(true), { joins: c.joins, borders: c.borders });
      syncRules();
      run();
    };
    if (example) btn("back").onclick = () => open(sourcePrior, wasFresh);
    else
      btn("example").onclick = () => {
        sourcePrior = draft;
        wasFresh = fresh;
        open(gdc(), true, true);
      };
    if (!fresh && p.chaos) btn("remove").onclick = () => save({ ...p, chaos: undefined }, false);
    btn("save").onclick = () => {
      try {
        save(validate(draft), fresh);
      } catch (err) {
        message((err as Error).message, true);
      }
    };
    syncRules();
    run();
  }
  let sourcePrior = p,
    wasFresh = false;
  open(canUse ? p : blank(9), !canUse);
  return stop;
}
