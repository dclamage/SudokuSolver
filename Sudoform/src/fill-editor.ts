import { sizeKeys, sizeBox, bindSize } from "./size-entry.js";
import { blank, range, rc, validate, type Puzzle } from "./model.js";
import { edgesOf, setRegionEdge, type Edge, type Relation } from "./chaos.js";
import { clueOverlay, regionOverlay } from "./board.js";
import { edgeGesture } from "./edge-gesture.js";
import { paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import { heading, options } from "./ui.js";
import type { RegionResult } from "./region-analysis.js";
import type { FillSurvey, FillOption } from "./fill-survey.js";
import type { Tally } from "./edit-outcomes.js";
import { fillDescription } from "./fillomino.js";

function countText(t?: Tally) {
  return t ? String(t.count) + (t.capped ? "+" : "") : "?";
}

export function newFill(n: number, max = n * n) {
  const p = blank(n);
  p.houses = { rows: false, columns: false, regions: false };
  p.regions.fill(0);
  p.title = "Fillomino";
  p.fill = { max, joins: [], borders: [] };
  return p;
}

export function fillEditor(
  host: HTMLElement,
  p: Puzzle,
  selected: number[],
  save: (p: Puzzle, fresh: boolean) => void,
) {
  const tasks = new Tasks();
  const get = (k: string) => host.querySelector<HTMLElement>("#fi-" + k)!;
  const btn = (k: string) => get(k) as HTMLButtonElement;
  const input = (k: string) => get(k) as HTMLInputElement;
  let timer = 0;
  function stop() {
    tasks.cancel();
    clearTimeout(timer);
  }
  function open(source: Puzzle, fresh: boolean) {
    stop();
    let draft = structuredClone(source);
    const n = draft.n;
    const history: Puzzle[] = [];
    type Tool = Relation | "numbers" | "inspect";
    let tool: Tool = "inspect",
      anchor = fresh ? 0 : (selected[0] ?? 0),
      pen = 1,
      stroke = 0,
      pending = -1;
    let result: RegionResult | undefined;
    let survey: FillSurvey | undefined;
    let mode: "map" | "sample" | "impact" | "compare" = "map",
      sample = 0;
    const tools: Record<Tool, string> = {
      inspect: "Inspect",
      numbers: "Size",
      join: "Join",
      border: "Border",
      off: "Erase edge",
    };
    const edges = edgesOf(n);
    host.innerHTML =
      heading("Fillomino", "dismiss") +
      `<div class="lab-body">
    <section class="lab-board">
      <div class="brushes">${Object.entries(tools)
        .map(([k, s]) => `<button class="btn" data-fi-tool="${k}">${s}</button>`)
        .join("")}</div>
      <div id="fi-grid" class="paint-grid"></div>
      <div class="spread"><b id="fi-reference"></b><button id="fi-undo" class="link">Undo stroke</button><button id="fi-clear" class="link">Clear edges</button></div>
      <small id="fi-hint"></small>
      <div id="fi-pen" class="dark-digits"></div>
      ${sizeBox("fi-large", "Use size")}
      <div class="preview-box">
        <div class="spread"><b id="fi-status" role="status"></b><button class="link" id="fi-stop">Stop</button></div>
        <div class="lab-actions"><button id="fi-map">Regions</button><button id="fi-impact">Impact</button><button id="fi-compare">Compare</button><button id="fi-sample">Example</button><button id="fi-next">Next</button></div>
        <small id="fi-info"></small>
        <div id="fi-options" hidden></div>
        <button class="link" id="fi-finish" hidden>Finish pending checks</button>
      </div>
    </section>
    <section class="lab-controls">
      <div class="lab-line">
        ${
          fresh
            ? `<label>Board size<select id="fi-size">${options(
                range(13).map((i) => i + 4),
                n,
              )}</select></label>`
            : ""
        }
        <label>Largest region<select id="fi-max"><option value="${n * n}">No limit (${n * n})</option>${options(
          range(n * n - 1).map((i) => i + 1),
          draft.fill!.max,
        )}</select></label>
      </div>
      <div class="lab-line"><label>Count up to<input id="fi-cap" type="number" min="1" max="10000" value="100"></label>
      <label class="flex"><input id="fi-prove" type="checkbox">Prove remaining borders and membership after the cap</label></div>
      <div class="cc-key"><span class="cc-must">Same</span><span class="cc-may">Either</span><span class="cc-never">Apart</span><span class="cc-unknown">Unknown</span></div>
      <small>Inspect a cell to see where its region can go. Purple borders and green bars are forced. Dark borders and teal bars are public clues.</small>
      <small>Impact maps the next stroke, including replacements and erasures. Compare checks every size in one cell.</small>
      <small id="fi-rules"></small>
    </section>
    </div><div class="lab-foot"><small>${fresh ? "A new puzzle with no Sudoku houses." : "A region may have multiple clues or none."}</small>
      <button id="fi-save" class="primary">${fresh ? "Create puzzle" : "Save changes"}</button></div>`;
    const grid = get("grid");
    const cells = paintGrid(grid, draft, () => {}, false);
    grid.insertAdjacentHTML("beforeend", clueOverlay({ ...draft, fill: undefined }));
    const snapshot = () => {
      history.push(structuredClone(draft));
      if (history.length > 100) history.shift();
    };
    const clearPending = edgeGesture(
      grid,
      n,
      () => tool !== "inspect" && tool !== "numbers",
      (i, start) => {
        if (tool === "inspect") {
          if (!start) return;
          anchor = i;
          if (mode !== "compare") mode = "map";
          run();
          return;
        }
        if (start) {
          snapshot();
          anchor = i;
          stroke = draft.givens[i] === pen ? 0 : pen;
        }
        draft.givens[i] = stroke;
        run();
      },
      (pair, start) => {
        if (start) snapshot();
        setRegionEdge(draft.fill!, pair, tool as Relation);
        run();
      },
      (i) => {
        if (pending >= 0) cells[pending].classList.remove("cc-pending");
        pending = i;
        if (i >= 0) cells[i].classList.add("cc-pending");
      },
    );
    function goalBadge(o: FillOption) {
      if (!survey?.goals || o.total?.count === 0) return "";
      const label =
        o.intended === undefined
          ? "Intentions pending"
          : o.intended
            ? "All intentions possible"
            : "Conflicts with intentions";
      return `<span class="fi-goal" aria-label="${label}" title="${label}">${o.intended === undefined ? "?" : o.intended ? "★" : "!"}</span>`;
    }
    function draw() {
      const f = draft.fill!;
      for (const b of host.querySelectorAll<HTMLElement>("[data-fi-tool]"))
        b.setAttribute("aria-pressed", String(b.dataset.fiTool === tool));
      const example = mode === "sample" ? result?.examples[sample] : undefined;
      input("max").value = String(f.max);
      btn("sample").hidden = btn("next").hidden = mode === "compare" || mode === "impact";
      btn("sample").disabled = !result?.count;
      btn("next").disabled = (result?.examples.length ?? 0) < 2;
      btn("undo").disabled = !history.length;
      btn("clear").disabled = !(f.joins.length + f.borders.length);
      const comparing = mode === "compare";
      const options = get("options");
      options.hidden = !comparing;
      get("pen").hidden = comparing;
      get("large").hidden = comparing || f.max <= 16;
      const inputSize = get("large").querySelector("input")!;
      inputSize.max = String(f.max);
      inputSize.placeholder = "Size 1–" + f.max;
      if (comparing)
        options.innerHTML = (survey?.options ?? [])
          .slice()
          .sort((a, b) => (f.max > 16 ? Number(a.total?.count === 0) - Number(b.total?.count === 0) : 0))
          .map((o) => {
            const { size, total } = o;
            const active = size === draft.givens[anchor];
            return `<button class="btn" data-fi-set="${size}" aria-pressed="${active}" ${active ? "disabled" : ""}><b>${size || "Erase"}</b><small>${countText(total)}</small>${goalBadge(o)}</button>`;
          })
          .join("");
      const impact = mode === "impact";
      const edits = impact ? new Map(survey?.options.map((o) => [o.cell, o])) : undefined;
      for (const k of ["map", "sample", "impact", "compare"])
        btn(k).setAttribute("aria-pressed", String(mode === k));
      get("pen").innerHTML = [...sizeKeys(draft, [pen]), 0]
        .map(
          (d) =>
            `<button data-fi-pen="${d}" aria-pressed="${d === pen && tool === "numbers"}">${d || "×"}</button>`,
        )
        .join("");
      get("reference").textContent = impact ? (pen ? "Size " + pen : "Erase") : rc(anchor, n);
      get("hint").textContent = comparing
        ? "Choose a cell, then tap a size below to apply it."
        : tool === "inspect"
          ? "Select a reference or choose a number to place."
          : tool === "numbers"
            ? pen
              ? "Drag to place " + pen + ". Tap a matching clue to erase."
              : "Drag to erase numbers."
            : "Tap two cells, tap an edge or drag across neighbors.";
      get("rules").textContent = fillDescription(f);
      const joins: Edge[] = [],
        borders: Edge[] = [];
      if (example?.regions)
        for (const [a, b] of edges) {
          if (example.regions[a] !== example.regions[b]) borders.push([a, b]);
        }
      else if (mode === "map") {
        const fixed = result?.edges.every((e) => e.state === 1 || e.state === 2);
        for (const { pair, state } of result?.edges ?? []) {
          if (state === 1 && !fixed) joins.push(pair);
          if (state === 2) borders.push(pair);
        }
      }
      grid.querySelector(".region-edges")?.remove();
      grid.insertAdjacentHTML("beforeend", regionOverlay(draft, joins, borders));
      cells.forEach((b, i) => {
        const d = draft.givens[i];
        const state = example ? (example.area.includes(i) ? 1 : 2) : (result?.states[i] ?? 0);
        b.className =
          (result?.count && mode !== "impact" ? ["cc-unknown", "cc-must", "cc-never", "cc-may"][state] : "") +
          (mode !== "impact" && i === anchor ? " cc-reference" : "") +
          (pending === i ? " cc-pending" : "");
        const edit = edits?.get(i);
        const display = edit
          ? edit.total?.count === 0
            ? "×"
            : countText(edit.total)
          : d || example?.digits?.[i] || "";
        const corner = impact && d ? `<span class="fi-old">${d}</span>` : "";
        b.innerHTML =
          corner + `<strong style="color:${d && !edit ? "#181623" : "#47329b"}">${display}</strong>`;
        if (edit) b.insertAdjacentHTML("beforeend", goalBadge(edit));
        if (edit) b.classList.add(!edit.total ? "cc-unknown" : edit.total.count ? "cc-must" : "cc-never");
        const font = String(display).length > 3 ? 23 : String(display).length > 1 ? 34 : 49;
        b.style.fontSize = `calc(${corner ? Math.min(font, 34) : font}cqw / var(--n))`;
        b.title =
          rc(i, n) +
          " " +
          (edit
            ? (edit.size ? "Place " + edit.size : "Erase") +
              " · " +
              (edit.total
                ? countText(edit.total) +
                  (edit.total.count === 1 && !edit.total.capped ? " solution" : " solutions")
                : "pending")
            : display);
        const label = b.querySelector(".fi-goal")?.getAttribute("aria-label");
        if (label) b.title += " · " + label;
        b.setAttribute("aria-label", b.title);
      });
      const info = get("info");
      info.textContent = example
        ? `Example ${sample + 1} of ${result!.examples.length}`
        : comparing
          ? "Solutions after each edit. + means more than the cap. ? means pending."
          : impact
            ? "Counts after one tap. Corners show existing clues. × means impossible, + means more than the cap and ? means pending."
            : !result
              ? ""
              : !result.count
                ? "A region cannot be completed. Try undoing the last stroke."
                : result.capped && !input("prove").checked
                  ? "The count is capped. Unknowns are unproved."
                  : "All region relationships to this cell and all neighboring pairs checked.";
      if (survey?.goals)
        info.textContent += " ★ keeps all intentions possible. ! conflicts with at least one.";
    }
    function message(text: string, busy = false, error = false) {
      get("status").textContent = text;
      get("status").className = error ? "danger" : busy ? "" : "lab-ok";
      btn("stop").hidden = !busy;
    }
    function run(prove = false) {
      stop();
      result = undefined;
      survey = undefined;
      btn("finish").hidden = true;
      if (mode === "sample") mode = "map";
      draw();
      try {
        validate(draft);
        btn("save").disabled = false;
      } catch (error) {
        btn("save").disabled = true;
        return message((error as Error).message, false, true);
      }
      const cap = input("cap").valueAsNumber;
      if (!Number.isInteger(cap) || cap < 1 || cap > 10000)
        return message("Choose a cap from 1 to 10,000.", false, true);
      message("Checking…", true);
      timer = window.setTimeout(() => {
        if (mode === "impact" || mode === "compare") {
          function show(s: FillSurvey, busy: boolean) {
            survey = s;
            const pending = s.options.filter((o) => !o.total || (s.goals && o.intended === undefined)).length;
            btn("finish").hidden = busy || !pending;
            const base = s.current ? countText(s.current) + " now" : "Current count pending";
            message(
              base +
                " · " +
                (busy
                  ? `${s.options.length}/${s.size}`
                  : pending
                    ? `${pending} pending`
                    : s.size
                      ? `${s.size} checked`
                      : "No clues to erase"),
              busy,
            );
            draw();
          }
          tasks.run<FillSurvey>(
            draft,
            {
              op: "fill-survey",
              request: mode === "compare" ? { cap, cell: anchor, prove } : { cap, brush: pen, prove },
            },
            (s) => show(s, false),
            (err) => message(err, false, true),
            (s) => show(s, true),
          );
          return;
        }
        tasks.run<RegionResult>(
          draft,
          {
            op: "regions",
            request: {
              anchor,
              include: [],
              exclude: [],
              pockets: true,
              cap,
              level: "joint",
              prove: input("prove").checked,
            },
          },
          (s) => {
            result = s;
            message(
              `${s.count}${s.capped ? "+" : ""} solution${s.count === 1 && !s.capped ? "" : "s"}`,
              false,
              !s.count,
            );
            draw();
          },
          (err) => message(err, false, true),
        );
      }, 90);
    }
    for (const b of host.querySelectorAll<HTMLElement>("[data-fi-tool]"))
      b.onclick = () => {
        tool = b.dataset.fiTool as Tool;
        clearPending();
        if ((mode === "impact" && tool !== "numbers") || mode === "compare") {
          mode = "map";
          run();
        } else {
          if (mode === "sample") mode = "map";
          draw();
        }
      };
    get("pen").onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-fi-pen]");
      if (!b) return;
      chooseSize(Number(b.dataset.fiPen));
    };
    bindSize(get("large") as HTMLFormElement, draft.fill!.max, chooseSize);
    function chooseSize(value: number) {
      pen = value;
      tool = "numbers";
      clearPending();
      if (mode === "impact") run();
      else if (mode === "compare") {
        mode = "map";
        run();
      } else {
        if (mode === "sample") mode = "map";
        draw();
      }
    }
    if (fresh)
      input("size").onchange = () => {
        const next = +input("size").value;
        open(
          newFill(next, draft.fill!.max === n * n ? next * next : Math.min(next * next, draft.fill!.max)),
          true,
        );
      };
    input("max").onchange = () => {
      snapshot();
      draft.fill!.max = +input("max").value;
      try {
        validate(draft);
      } catch {
        draft = history.pop()!;
        draw();
        return message("Clear larger clues, notes or intentions first.", false, true);
      }
      pen = Math.min(draft.fill!.max, pen);
      run();
    };
    input("cap").oninput = input("prove").onchange = () => run();
    btn("compare").onclick = () => {
      clearPending();
      tool = "inspect";
      mode = "compare";
      run();
    };
    btn("finish").onclick = () => run(true);
    get("options").onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-fi-set]");
      if (!b || b.disabled) return;
      snapshot();
      draft.givens[anchor] = Number(b.dataset.fiSet);
      run();
    };
    btn("map").onclick = () => {
      clearPending();
      tool = "inspect";
      mode = "map";
      run();
    };
    btn("sample").onclick = () => {
      mode = "sample";
      sample = 0;
      draw();
    };
    btn("next").onclick = () => {
      mode = "sample";
      sample = (sample + 1) % result!.examples.length;
      draw();
    };
    btn("impact").onclick = () => {
      clearPending();
      mode = "impact";
      tool = "numbers";
      run();
    };
    btn("stop").onclick = () => {
      stop();
      message("Stopped");
    };
    btn("undo").onclick = () => {
      draft = history.pop()!;
      pen = Math.min(draft.fill!.max, pen);
      clearPending();
      run();
    };
    btn("clear").onclick = () => {
      snapshot();
      draft.fill!.joins = [];
      draft.fill!.borders = [];
      clearPending();
      run();
    };
    btn("save").onclick = () => save(draft, fresh);
    run();
  }
  open(p.fill ? p : newFill(5), !p.fill);
  return stop;
}
