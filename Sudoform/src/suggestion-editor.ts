import { variable } from "./exterior.js";
import { leaves, outside, range, type Puzzle, nameOf } from "./model.js";
import { fieldName } from "./fields.js";
import { type Family, describeProposal, families, location, propose } from "./proposals.js";
import { Tasks } from "./session.js";
import { heading } from "./ui.js";
import { escapeHtml as esc } from "./icons.js";
import { outsideRecipe } from "./recipe.js";
import { board } from "./board.js";
import { afterExterior, edgeOffset, routeOffset, routeEdges, hasDigits } from "./route.js";
import type { Suggestions } from "./suggest.js";
import { valueCount, valueText } from "./values.js";

export function differences(p: Puzzle, a: number[], b: number[]) {
  if (!a.length || !b.length) return [];
  const diff = new Set<number>();
  const all = range(p.n * p.n);
  for (const i of all) {
    if (hasDigits(p) && a[i] !== b[i]) diff.add(i);
    const k = i + (p.field?.digits ? all.length : 0);
    if (p.field && a[k] !== b[k]) diff.add(i);
    const r = i + routeOffset(p);
    if (p.route && a[r] !== b[r]) diff.add(i);
    if (p.chaos) {
      const s = afterExterior(p);
      if (all.some((j) => (a[i + s] === a[j + s]) !== (b[i + s] === b[j + s]))) diff.add(i);
    }
  }
  if (p.route)
    routeEdges(p.n, p.route).forEach(([i, j], k) => {
      if (a[k + edgeOffset(p)] !== b[k + edgeOffset(p)]) {
        diff.add(i);
        diff.add(j);
      }
    });
  for (const cell of p.exterior?.cells ?? []) {
    const i = variable(p, cell.id);
    if (a[i] !== b[i]) diff.add(cell.id);
  }
  return [...diff];
}

export function previewGrid(p: Puzzle, selected: number[], solution?: number[], other?: number[]) {
  const pad = p.exterior
    ? 1.04
    : leaves(p.elements).some((e) => outside.includes(e.kind) || outsideRecipe(e.recipe))
      ? 0.85
      : 0.04;
  const span = p.n + pad * 2;
  return `<svg role="img" aria-label="Puzzle preview" viewBox="-${pad} -${pad} ${span} ${span}">${board(p, { selected, hidden: new Set(), solution, highlight: solution && other ? differences(p, solution, other) : [] })}</svg>`;
}

export function goalOptions(p: Puzzle) {
  return (p.intentions ?? []).map((t, i) => {
    const values = t.constraint
      ? (t.mask === 2 ? "Violate " : "") + nameOf(t.constraint)
      : t.layer === "digits"
        ? range(Math.min(16, valueCount(p)))
            .filter((d) => t.mask & (1 << d))
            .map((d) => valueText(p, d + 1))
            .concat((t.largeSizes ?? []).map(String))
            .join(", ")
        : t.layer === "layout"
          ? fieldName(p.field!, t.mask)
          : t.layer === "region"
            ? t.mask === 1
              ? "Together"
              : "Apart"
            : t.layer === "steps"
              ? t.mask === 1
                ? "Use steps"
                : "Avoid steps"
              : t.mask === 1
                ? "Visit"
                : "Skip";
    return `<option value="${i}">${i + 1} · ${t.constraint ? "" : t.mode + (["exactly", "least", "most"].includes(t.mode) ? " " + t.count : "") + " "}${esc(values)} · ${location(p, t.cells) || "Global"}</option>`;
  });
}
export function suggestionEditor(
  host: HTMLElement,
  p: Puzzle,
  selected: number[],
  save: (next: Puzzle) => void,
  initial = p.intentions?.length ? 0 : -1,
) {
  const tasks = new Tasks();
  const get = (id: string) => host.querySelector<HTMLElement>("#sf-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  const input = (id: string) => get(id) as HTMLInputElement;
  let data: Suggestions | undefined,
    index = 0,
    mode = "clue",
    page = 0;
  const labels = families(p);
  const targets = goalOptions(p);
  host.innerHTML =
    heading("Find clues", "dismiss") +
    `<div class="lab-body">
  <section class="lab-board">
    <div id="sf-view" class="trial-grid"></div>
    <div class="lab-actions trial-tabs" id="sf-tabs">
      <button id="sf-clue">Clue</button><button id="sf-keep">Intended</button><button id="sf-drop">Ruled out</button><button id="sf-left">Survives</button>
    </div>
    <small id="sf-note"></small>
  </section>
  <section class="lab-controls">
    <div class="lab-line"><label>Goal<select id="sf-goal"><option value="-1">One solution</option>${targets.join("")}</select></label>
    <label>Count cap<select id="sf-cap"><option>50</option><option selected>500</option><option>2000</option></select></label></div>
    <div class="brushes">${Object.entries(labels)
      .map(([k, v]) => `<button class="btn" data-family="${k}" aria-pressed="true">${v}</button>`)
      .join("")}</div>
    <div class="lab-actions">
    <label id="sf-protect"><input type="checkbox" id="sf-avoid" checked> Keep clues off goal cells</label>
    ${selected.length ? `<label><input type="checkbox" id="sf-area"> Only in selection (${selected.length})</label>` : ""}
    </div>
    <div class="spread"><button id="sf-run" class="primary">Find clues</button><button class="link" id="sf-stop" hidden>Stop</button><button class="link" id="sf-all">All types</button></div>
    <b id="sf-status" role="status"></b>
    <div id="sf-list"></div><div class="spread" id="sf-more" hidden><button class="link" id="sf-prev">Previous</button><small id="sf-page"></small><button class="link" id="sf-next">Next</button></div>
    <small id="sf-scope"></small>
    <details><summary>What gets tested?</summary>
    <small>Each suggestion preserves the same complete answer with all intentions. A forced goal holds in every public solution after adding the clue. A capped search ranks clues by the alternatives they rule out in a sample and tests up to 48. An unfinished proof stays unresolved. Short lines use three cells, cages use two. Markers that would change an all-given rule are skipped.</small></details>
  </section></div><div class="lab-foot"><small id="sf-choice">Preview a clue before adding it.</small><button id="sf-add" class="primary" disabled>Add clue</button></div>`;
  input("goal").value = String(initial);
  const options = () => [...host.querySelectorAll<HTMLButtonElement>("[data-family]")];
  const types = () =>
    options()
      .filter((b) => b.getAttribute("aria-pressed") === "true")
      .map((b) => b.dataset.family as Family);
  const count = (v: number | undefined, cap: boolean) =>
    v === undefined
      ? "Count unfinished"
      : (cap ? "> " : "") + v.toLocaleString() + " solution" + (v === 1 ? "" : "s");
  const chosen = () => data?.rows[index];
  function preview() {
    const row = chosen(),
      goal = p.intentions?.[+input("goal").value];
    const e = row?.clue;
    const q = e && mode !== "drop" ? propose(p, e) : p;
    const solution =
      mode === "keep"
        ? data?.answer
        : mode === "drop"
          ? row?.removed
          : mode === "left"
            ? row?.example
            : undefined;
    const other = mode === "drop" || mode === "left" ? data?.answer : undefined;
    get("view").innerHTML = previewGrid(q, e?.cells ?? goal?.cells ?? selected, solution, other);
    get("tabs").hidden = !row;
    btn("left").hidden = !row?.example.length;
    for (const key of ["clue", "keep", "drop", "left"])
      btn(key).setAttribute("aria-pressed", String(mode === key));
    get("note").textContent = !row
      ? "Choose the kinds of clues to try. All suggestions keep an answer satisfying every intention."
      : mode === "drop"
        ? "Before adding the clue, this alternative worked. Gold cells differ from the intended answer."
        : mode === "left"
          ? "Even with this clue, this alternative survives. Gold cells differ from the intended answer."
          : mode === "keep"
            ? "The same intended answer still works with this clue."
            : "Purple marks the proposed clue. Compare the answers before adding it.";
    btn("add").disabled = !row;
    get("choice").textContent = e
      ? describeProposal(p, e) +
        " · " +
        location(p, e.cells) +
        " · " +
        (row!.status === "forced"
          ? +input("goal").value < 0
            ? "Unique"
            : "Forces goal"
          : row!.status === "open"
            ? "Still open"
            : "Unresolved")
      : "No changes until you add a clue.";
  }
  function list() {
    const rows = data?.rows ?? [];
    const start = page * 10;
    get("list").innerHTML = rows
      .slice(start, start + 10)
      .map((r, j) => {
        const k = start + j;
        const label =
          r.status === "forced"
            ? +input("goal").value < 0
              ? "Unique"
              : "Forces goal"
            : r.status === "open"
              ? "Still open"
              : "Unresolved";
        return `<button class="choice ${index === k ? "active" : ""}" data-sf="${k}"><span class="spread"><strong>${describeProposal(p, r.clue)}</strong><b class="${r.status === "forced" ? "lab-ok" : ""}">${label}</b></span><small>${location(p, r.clue.cells)} · ${count(r.count, r.capped)}</small><small>Removes ${r.excluded} of ${data!.eliminatedFrom} ${data!.capped ? "sampled " : ""}alternatives</small></button>`;
      })
      .join("");
    get("more").hidden = rows.length <= 10;
    get("page").textContent = `${start + 1}–${Math.min(rows.length, start + 10)} of ${rows.length}`;
    btn("prev").disabled = !page;
    btn("next").disabled = start + 10 >= rows.length;
  }
  function reset() {
    tasks.cancel();
    data = undefined;
    index = page = 0;
    mode = "clue";
    const t = p.intentions?.[+input("goal").value];
    get("protect").hidden = !t?.cells.length;
    btn("all").textContent = types().length === options().length ? "Clear types" : "All types";
    btn("run").disabled = !types().length;
    btn("stop").hidden = true;
    get("scope").textContent = "";
    get("status").textContent = types().length ? "" : "Select a clue type.";
    list();
    preview();
  }
  function finish(r: Suggestions) {
    data = r;
    btn("stop").hidden = true;
    btn("run").disabled = false;
    const forced = r.rows.filter((x) => x.status === "forced").length;
    get("status").textContent =
      r.message ??
      `${count(r.count, r.capped)} before · ${forced} ${+input("goal").value < 0 ? "unique" : "force the goal"}`;
    get("scope").textContent =
      (r.rows.length < r.found ? `Showing ${r.rows.length} of ${r.found} ranked clues. ` : "") +
      (r.skipped ? `Skipped ${r.skipped} markers that could change all-given rules.` : "");
    list();
    preview();
  }
  function run() {
    reset();
    const request = {
      target: +input("goal").value,
      cap: +input("cap").value,
      area: input("area")?.checked ? selected : [],
      avoid: input("avoid").checked,
      types: types(),
    };
    get("status").textContent = "Comparing answers…";
    btn("stop").hidden = false;
    btn("run").disabled = true;
    tasks.run<Suggestions>(
      p,
      { op: "suggest", request },
      finish,
      (err) => {
        reset();
        get("status").textContent = err;
      },
      (r) => {
        data = r;
        get("status").textContent = `Checking clue ${r.rows.length} of ${Math.min(r.found, 48)}…`;
      },
    );
  }
  btn("stop").onclick = () => {
    tasks.cancel();
    if (data) finish(data);
    else {
      reset();
      get("status").textContent = "Stopped.";
    }
  };
  for (const b of options())
    b.onclick = () => {
      b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      reset();
    };
  btn("all").onclick = () => {
    const value = types().length < options().length;
    for (const b of options()) b.setAttribute("aria-pressed", String(value));
    reset();
  };
  for (const b of host.querySelectorAll("input,select")) (b as HTMLInputElement).onchange = reset;
  btn("run").onclick = run;
  get("list").onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-sf]");
    if (!b) return;
    index = Number(b.dataset.sf);
    mode = "clue";
    list();
    preview();
    if (matchMedia("(max-width:720px)").matches) host.closest("dialog")?.scrollTo({ top: 0 });
  };
  for (const key of ["clue", "keep", "drop", "left"])
    btn(key).onclick = () => {
      mode = key;
      preview();
      if (matchMedia("(max-width:720px)").matches) host.closest("dialog")?.scrollTo({ top: 0 });
    };
  for (const key of ["prev", "next"])
    btn(key).onclick = () => {
      page += key === "prev" ? -1 : 1;
      index = 10 * page;
      mode = "clue";
      list();
      get("list").scrollTop = 0;
      preview();
    };
  btn("add").onclick = () => {
    const r = chosen();
    if (r) save(propose(p, r.clue));
  };
  run();
  return () => tasks.cancel();
}
