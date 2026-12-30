import { type Puzzle } from "./model.js";
import { location } from "./proposals.js";
import { heading } from "./ui.js";
import { escapeHtml as esc } from "./icons.js";
import { Tasks } from "./session.js";
import { goalOptions, previewGrid } from "./suggestion-editor.js";
import type { Audit } from "./review.js";
import { without } from "./removals.js";

export function reviewEditor(host: HTMLElement, p: Puzzle, selected: number[], save: (next: Puzzle) => void) {
  const tasks = new Tasks();
  host.innerHTML =
    heading("Review clues", "dismiss") +
    `<div class="lab-body">
  <section class="lab-board">
    <div id="audit-grid" class="trial-grid"></div>
    <div class="lab-actions trial-tabs" id="audit-tabs">
      <button id="audit-clue">Clue</button><button id="audit-before">Original</button><button id="audit-after">Without clue</button>
    </div>
    <small id="audit-note"></small>
  </section>
  <section class="lab-controls">
    <label>What to preserve<select id="audit-goal"><option value="-1">All public solutions</option>${goalOptions(p).join("")}</select></label>
    ${selected.length ? `<label><input type="checkbox" id="audit-area"> Only clues touching the selection (${selected.length})</label>` : ""}
    <div class="spread"><b role="status" id="audit-status"></b><button class="link" id="audit-stop">Stop</button></div>
    <div id="audit-list"></div>
    <small id="audit-scope"></small>
    <details><summary>How to use this check</summary>
    <small>Each result tests a single removal from the current puzzle. Two individually redundant clues might be needed together. Recheck after each change. An unresolved result means the proof exceeded its budget. Numbered route checkpoints and structural settings stay fixed. Removing a logically useful clue can change the solve path even if every complete answer stays the same.</small></details>
  </section></div><div class="lab-foot"><small id="audit-choice"></small><button class="primary" id="audit-remove" disabled>Remove clue</button></div>`;
  const get = (id: string) => host.querySelector<HTMLElement>("#audit-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  const goal = () => Number((get("goal") as HTMLSelectElement).value);
  const area = get("area") as HTMLInputElement | null;
  let pinned: Audit["rows"][number]["item"] | undefined;
  let report: Audit | undefined,
    index = 0,
    mode = "clue";
  const status = () => ({
    same: goal() < 0 ? "Redundant" : "Still forced",
    needed: goal() < 0 ? "Needed" : "Goal opens",
    changed: "Changes rules",
    unresolved: "Unresolved",
  });
  function preview() {
    const row = report?.rows[index];
    const after = mode === "after" && row?.witness.length;
    const q = after ? without(p, row!.item) : p;
    get("grid").innerHTML = previewGrid(
      q,
      row?.item.cells ?? [],
      after ? row!.witness : mode === "before" ? report?.answer : undefined,
      after ? report?.answer : undefined,
    );
    get("tabs").hidden = !row;
    btn("after").hidden = !row?.witness.length;
    for (const k of ["clue", "before", "after"]) btn(k).setAttribute("aria-pressed", String(mode === k));
    get("note").textContent = after
      ? "This alternative becomes possible without the clue. Gold cells differ from the original example."
      : mode === "before"
        ? "One complete answer to the original puzzle."
        : !row
          ? "Select a clue to inspect its effect."
          : row.verdict === "same"
            ? goal() < 0
              ? "Removing just this clue preserves every public answer."
              : "The goal stays forced. Removing this clue may change other answers."
            : row.verdict === "changed"
              ? "Removal changes the rule context and eliminates answers."
              : row.verdict === "unresolved"
                ? "The comparison could not be completed."
                : "Without this clue, a new alternative is possible. Compare the two answers.";
    get("choice").textContent = row
      ? row.item.label + " · " + (location(p, row.item.cells) || "Global") + " · " + status()[row.verdict]
      : "";
    btn("remove").disabled = row?.verdict !== "same";
  }
  function display(r: Audit, done: boolean) {
    report = r;
    const n = r.rows.length,
      kept = r.rows.filter((x) => x.verdict === "same").length;
    get("status").textContent = r.total
      ? `${n} of ${r.total} checked · ${kept} ${goal() < 0 ? "redundant" : "keep goal"}`
      : "No removable clues in this search.";
    btn("stop").hidden = done;
    if (!done) return;
    get("list").innerHTML = r.rows
      .map(
        ({ item, verdict }, i) =>
          `<button class="choice" data-audit="${i}"><span class="spread"><strong>${esc(item.label)}</strong><b class="${verdict === "same" ? "lab-ok" : ""}">${status()[verdict]}</b></span><small>${location(p, item.cells) || "Global"}</small></button>`,
      )
      .join("");
    get("list").scrollTop = 0;
    const previous = r.rows.findIndex(
      (x) => pinned && pinned.kind === x.item.kind && pinned.index === x.item.index,
    );
    select(Math.max(previous, 0));
    if (previous > 0) {
      const list = get("list"),
        item = list.querySelector<HTMLElement>(".active")!;
      list.scrollTop = Math.max(0, item.getBoundingClientRect().top - list.getBoundingClientRect().top);
    }
  }
  function select(i: number) {
    index = i;
    mode = "clue";
    get("list").querySelector(".active")?.classList.remove("active");
    get("list").querySelector(`[data-audit="${i}"]`)?.classList.add("active");
    preview();
  }
  function run() {
    report = undefined;
    index = 0;
    mode = "clue";
    preview();
    get("scope").textContent =
      goal() < 0
        ? "Remove one clue at a time. Recheck before removing the next one."
        : "Only the selected goal is protected. Uniqueness and other goals can change.";
    btn("stop").hidden = false;
    get("list").innerHTML = "";
    get("status").textContent = "Checking each clue…";
    tasks.run<Audit>(
      p,
      { op: "review", target: goal(), area: area?.checked ? selected : [] },
      (r) => display(r, true),
      (err) => {
        get("status").textContent = err;
        btn("stop").hidden = true;
      },
      (r) => display(r, false),
    );
  }
  btn("stop").onclick = () => {
    tasks.cancel();
    if (report) display(report, true);
    else {
      get("status").textContent = "Stopped.";
      btn("stop").hidden = true;
    }
  };
  get("goal").onchange = run;
  if (area) area.onchange = run;
  btn("remove").onclick = () => {
    const row = report?.rows[index];
    if (row?.verdict === "same") save(without(p, row.item));
  };
  function top() {
    if (matchMedia("(max-width:720px)").matches) host.closest("dialog")?.scrollTo({ top: 0 });
  }
  get("list").onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-audit]");
    if (b) {
      select(Number(b.dataset.audit));
      pinned = report?.rows[index].item;
      top();
    }
  };
  for (const key of ["clue", "before", "after"])
    btn(key).onclick = () => {
      mode = key;
      preview();
      top();
    };
  run();
  return () => tasks.cancel();
}
