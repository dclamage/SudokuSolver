import { board } from "./board.js";
import { answerUnit } from "./answer-picker.js";
import { puzzleGroups } from "./answer-groups.js";
import type { Search } from "./engine.js";
import { letter } from "./linked.js";
import { type ElementSpec, type Puzzle, range, rc, validate } from "./model.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import {
  expression,
  formula,
  inks,
  plainSum,
  readingsFor,
  signs,
  subtotals,
  sumClue,
  sumSlots,
  type SumDraft,
} from "./sum-clue.js";
import type { Totals } from "./sum-totals.js";
import { button, heading } from "./ui.js";

export function sumEditor(
  host: HTMLElement,
  p: Puzzle,
  index: number,
  selected: number[],
  save: (e: ElementSpec) => void,
  advanced: (e: ElementSpec) => void,
) {
  const n = p.n,
    old = p.elements[index],
    base = { ...p, elements: p.elements.filter((_, i) => i !== index) };
  const reads = readingsFor(p);
  const first = reads[0];
  let draft: SumDraft = (old && plainSum(p, old)) || {
    terms: [{ cells: selected.slice(), read: first.read, mode: first.mode, weight: 1 }],
    op: "==",
    target: 0,
  };
  let active = 0,
    adding = false,
    group: string | undefined;
  const get = (id: string) => host.querySelector<HTMLElement>("#ss-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  const input = (id: string) => get(id) as HTMLInputElement;
  const groups = puzzleGroups(p);
  const tab = (key: string, text: string) => `<button data-count="${key}">${text}</button>`;
  host.innerHTML =
    heading("Signed sum", "dismiss") +
    `
 <div class="lab-body">
   <section class="lab-board">
     <div class="spread" id="ss-tools">
       <button class="link" id="ss-row">Row</button><button class="link" id="ss-col">Column</button>
       <button class="link" id="ss-all">All</button><button class="link" id="ss-clear">Clear</button>
       <button class="link" id="ss-undo">Undo</button>
     </div>
     <div class="paint-grid" id="ss-grid"></div>
     <small id="ss-hint"></small>
   </section>
   <section class="lab-controls">
     <div class="spread"><div id="ss-tabs" class="lab-actions"></div><button class="link" id="ss-add">+ Group</button></div>
     <div id="ss-term" class="lab-line">
       <label>Read<select id="ss-read">${reads.map((r, i) => `<option value="${i}">${r.label}</option>`).join("")}</select></label>
       <label>Weight<input id="ss-weight" type="number" min="-9999" max="9999" inputmode="numeric"></label>
       <button id="ss-flip" class="btn" aria-label="Flip weight sign">±</button>
       <button id="ss-remove" class="link" aria-label="Remove group">Remove</button>
     </div>
     <div id="ss-equation" class="spread">
       <b id="ss-name"></b>
       <select id="ss-op" aria-label="Comparison">${Object.values(signs)
         .map((s, k) => `<option value="${k}">${s}</option>`)
         .join("")}</select>
       <input id="ss-target" aria-label="Target total" type="number" inputmode="numeric">
       <button class="btn" id="ss-negate" aria-label="Flip target sign">±</button>
     </div>
     <div id="ss-preview" class="preview-box">
       <div class="spread"><strong id="ss-count" role="status"></strong>
         <div id="ss-examples" class="lab-actions"><button class="link" id="ss-clues">Clues</button><button class="link" id="ss-next">Example</button></div>
         <button class="link" id="ss-stop">Stop</button>
       </div>
       <div id="ss-math"></div>
       ${groups.length > 1 ? `<div class="brushes" id="ss-groups">${tab("all", "All") + groups.map((g) => tab(g.id, g.label)).join("")}</div>` : ""}
     </div>
     <button class="btn" id="ss-find">Find totals</button>
     <div id="ss-survey" hidden><button class="link" id="ss-stop-scan">Stop</button><small id="ss-summary" role="status"></small><div id="ss-totals"></div></div>
   </section>
 </div>
 <div class="lab-foot"><div><button class="link" id="ss-advanced">Edit as linked clue</button></div>
 ${old ? button("remove:" + index, "Delete", "", "link") : ""}
 <button id="ss-save" class="primary">${old ? "Save" : "Add rule"}</button></div>`;
  const current = () => draft.terms[active];
  const history: { draft: SumDraft; active: number }[] = [];
  const remember = () => {
    history.push({ draft: structuredClone(draft), active });
    if (history.length > 80) history.shift();
  };
  const grid = get("grid");
  const targets = paintGrid(
    grid,
    p,
    (i, start) => {
      if (start) {
        remember();
        adding = !current().cells.includes(i);
      }
      if (adding) {
        if (current().cells.includes(i)) return;
        current().cells.push(i);
      } else current().cells = current().cells.filter((x) => x !== i);
      update();
    },
    false,
  );
  gridKeys(grid, targets, n, () => false);
  grid.insertAdjacentHTML(
    "beforeend",
    `<svg class="paint-context" aria-hidden="true" viewBox="0 0 ${n} ${n}"></svg>`,
  );
  const worker = new Tasks();
  let timer = 0,
    samples: number[][] = [],
    sample = -1;
  let clue: ElementSpec | undefined;
  const opKeys = Object.keys(signs) as SumDraft["op"][];
  function stop() {
    window.clearTimeout(timer);
    worker.cancel();
    get("stop").hidden = true;
  }
  function draw() {
    const answer = samples[sample];
    const cells = current().cells;
    targets.forEach((el, i) => el.setAttribute("aria-pressed", String(cells.includes(i))));
    const positions = new Map<number, number>();
    let marks = "";
    draft.terms.forEach(({ cells, mode, read }, k) => {
      if (cells.length === n * n && mode !== "number" && read !== "step") return;
      const color = inks[k][1];
      cells.forEach((i, j) => {
        const at = positions.get(i) ?? 0;
        positions.set(i, at + 1);
        const x = i % n,
          y = Math.floor(i / n);
        if (k === active)
          marks += `<rect x="${x}" y="${y}" width="1" height="1" fill="${color}" opacity=".14"/>`;
        const tag = mode === "number" || read === "step" ? letter(k) + (j + 1) : letter(k);
        marks += `<g transform="translate(${x + 0.2 + (at % 3) * 0.3} ${y + (at < 3 ? 0.19 : 0.81)})"><rect x="-.15" y="-.14" rx=".055" width=".30" height=".28" fill="${color}"/><text y=".075" font-size="${tag.length > 1 ? 0.16 : 0.21}" font-weight="700" text-anchor="middle" fill="white">${tag}</text></g>`;
      });
    });
    grid.querySelector("svg")!.innerHTML =
      board(clue ? { ...base, elements: [...base.elements, clue] } : base, {
        selected: [],
        hidden: new Set(),
        solution: answer,
      }) + marks;
    get("examples").hidden = !samples.length;
    btn("clues").disabled = !answer;
    btn("next").disabled = !!answer && samples.length === 1;
    get("next").textContent = answer ? `Next ${sample + 1}/${samples.length}` : "Example";
    get("math").hidden = !answer;
    if (answer)
      get("math").textContent = formula(draft, subtotals(draft.terms, sumSlots(p, draft.terms), answer));
  }
  function controls() {
    const t = current(),
      terms = draft.terms;
    get("tabs").innerHTML = terms
      .map(
        (x, i) =>
          `<button data-term="${i}" aria-pressed="${active === i}" style="--ink-group:${inks[i][1]}">${letter(i)} · ${x.cells.length === n * n && x.mode !== "number" && x.read !== "step" ? "All" : x.cells.length}</button>`,
      )
      .join("");
    input("read").value = String(reads.findIndex((r) => r.read === t.read && r.mode === t.mode));
    input("op").value = String(opKeys.indexOf(draft.op));
    for (const [id, x] of [
      ["weight", t.weight],
      ["target", draft.target],
    ] as const) {
      if (!Object.is(input(id).valueAsNumber, x)) input(id).value = Number.isFinite(x) ? String(x) : "";
    }
    btn("remove").hidden = terms.length === 1;
    btn("add").hidden = terms.length === inks.length;
    btn("undo").disabled = !history.length;
    btn("row").disabled = btn("col").disabled = btn("clear").disabled = !t.cells.length;
    btn("all").disabled = t.read === "step" || t.mode === "number";
    for (const el of host.querySelectorAll<HTMLElement>("[data-count]"))
      el.setAttribute("aria-pressed", String(el.dataset.count === (group ?? "all")));
    get("name").textContent = expression(draft).replaceAll("NaN", "…");
    const same = new Map<number, number>();
    for (const term of terms)
      if (term.mode === "sum") for (const i of term.cells) same.set(i, (same.get(i) ?? 0) + term.weight);
    const gone = [...same]
      .filter(([, w]) => w === 0 && terms.every((t) => t.weight !== 0))
      .map(([i]) => rc(i, n));
    const hint =
      t.read === "step"
        ? "Draw adjacent cells in order."
        : t.mode === "number"
          ? "Choose digits in reading order."
          : "Tap or drag to edit group " + letter(active) + ".";
    get("hint").textContent =
      hint +
      (gone.length
        ? " " +
          (gone.length > 3 ? gone.length + " cells" : gone.join(", ")) +
          (gone.length === 1 ? " cancels out." : " cancel out.")
        : "");
  }
  const status = get("count");
  function error(message: string) {
    get("stop").hidden = true;
    status.className = "danger";
    status.textContent = message;
  }
  function update() {
    stop();
    samples = [];
    sample = -1;
    clue = undefined;
    get("survey").hidden = true;
    get("preview").hidden = false;
    get("find").textContent = "Find totals";
    controls();
    let next: Puzzle;
    try {
      const e = sumClue(p, draft);
      next = validate({ ...base, elements: [...base.elements, e] });
      clue = e;
    } catch (err) {
      error((err as Error).message);
    }
    btn("save").disabled = btn("advanced").disabled = btn("find").disabled = !clue;
    draw();
    if (!clue) return;
    get("stop").hidden = false;
    status.className = "";
    status.textContent = "Counting…";
    const ids = group ? [group] : undefined;
    timer = window.setTimeout(
      () =>
        worker.run<Search>(
          next,
          { op: "count", cap: 100, groups: ids },
          (r) => {
            get("stop").hidden = true;
            status.className = r.count ? "lab-ok" : "danger";
            status.textContent = `${r.count}${r.capped ? "+" : ""} ${answerUnit(groups, ids, r.count !== 1 || r.capped)}`;
            samples = r.samples;
            sample = samples.length ? 0 : -1;
            draw();
          },
          error,
        ),
      90,
    );
  }
  function change(fn: () => void) {
    remember();
    fn();
    update();
  }
  get("find").onclick = () => {
    if (!get("survey").hidden) {
      update();
      return;
    }
    stop();
    get("survey").hidden = false;
    get("preview").hidden = true;
    get("find").textContent = "Close totals";
    get("stop-scan").hidden = false;
    get("summary").textContent = "Checking possible totals…";
    get("totals").replaceChildren();
    if (status.textContent === "Counting…") status.textContent = "Preview paused";
    worker.run<Totals>(
      base,
      { op: "sum-totals", terms: draft.terms },
      (r) => {
        get("stop-scan").hidden = true;
        get("summary").textContent =
          (r.complete
            ? r.rows.length
              ? "All possible totals"
              : "No solutions before this clue."
            : "Partial list · other totals may work") + (r.rows.length ? " · full solutions for =" : "");
        get("totals").innerHTML = r.rows
          .map((t) => {
            const unique = t.exact && t.count === 1;
            const amount = (t.exact ? "" : "≥") + t.count;
            return `<button data-total="${t.total}" aria-pressed="${draft.op === "==" && draft.target === t.total}" class="${unique ? "ss-unique" : ""}" aria-label="Set total to ${t.total}, ${amount} ${unique ? "solution" : "solutions"}"><b>${t.total}</b><span>${unique ? "Unique" : amount}</span></button>`;
          })
          .join("");
      },
      (message) => {
        get("stop-scan").hidden = true;
        get("summary").textContent = message;
      },
    );
  };
  host.onclick = (ev) => {
    const el = (ev.target as HTMLElement).closest("button");
    if (!el) return;
    const { term, count, total } = el.dataset;
    if (term !== undefined) {
      active = +term;
      controls();
      draw();
    } else if (count) {
      group = count === "all" ? undefined : count;
      update();
    } else if (total !== undefined)
      change(() => {
        draft.op = "==";
        draft.target = +total;
      });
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
    status.textContent = "Stopped";
  };
  get("stop-scan").onclick = () => {
    stop();
    get("stop-scan").hidden = true;
    get("summary").textContent = "Stopped";
  };
  get("undo").onclick = () => {
    const h = history.pop()!;
    draft = h.draft;
    active = h.active;
    update();
  };
  get("add").onclick = () =>
    change(() => {
      const { read, mode } = current();
      active = draft.terms.push({ cells: [], weight: -1, read, mode: mode === "number" ? "sum" : mode }) - 1;
    });
  get("remove").onclick = () =>
    change(() => {
      draft.terms.splice(active, 1);
      active = Math.max(0, active - 1);
    });
  get("clear").onclick = () =>
    change(() => {
      current().cells = [];
    });
  get("all").onclick = () =>
    change(() => {
      current().cells = range(n * n);
    });
  for (const id of ["row", "col"])
    get(id).onclick = () =>
      change(() => {
        const i = current().cells[0];
        current().cells = range(n).map((j) => (id === "row" ? i - (i % n) + j : j * n + (i % n)));
      });
  input("read").onchange = () =>
    change(() => {
      const { read, mode } = reads[+input("read").value];
      Object.assign(current(), { read, mode });
    });
  input("op").onchange = () =>
    change(() => {
      draft.op = opKeys[+input("op").value];
    });
  input("weight").oninput = () =>
    change(() => {
      current().weight = input("weight").valueAsNumber;
    });
  input("target").oninput = () =>
    change(() => {
      draft.target = input("target").valueAsNumber;
    });
  get("flip").onclick = () =>
    change(() => {
      current().weight = -current().weight || -1;
    });
  get("negate").onclick = () =>
    change(() => {
      draft.target = -draft.target || 0;
    });
  get("save").onclick = () => save(clue!);
  get("advanced").onclick = () => {
    stop();
    advanced(clue!);
  };
  update();
  return stop;
}
