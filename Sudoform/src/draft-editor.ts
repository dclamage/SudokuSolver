import type { Edge } from "./chaos.js";
import type { Tally, Outcome } from "./edit-outcomes.js";
import type { DraftReport } from "./draft-analysis.js";
import { limits, type MarkerBudgets } from "./marker-target.js";
import { budgetControls, draftBudget, quantity, zero } from "./draft-budget.js";
import { brushes, paintMarkers, type Decision } from "./draft-markers.js";
import { edgeBoard, midpoint } from "./edge-board.js";
import { escapeHtml as esc, icon } from "./icons.js";
import { rc, type Puzzle } from "./model.js";
import { edgeKey } from "./recipe.js";
import { Tasks } from "./session.js";
import { heading } from "./ui.js";
import {
  blankEdges,
  draftFamilies,
  familyEdges,
  isUndecided,
  openCount,
  undecidedEdges,
  withUndecided,
} from "./undecided.js";

export function draftEditor(
  host: HTMLElement,
  original: Puzzle,
  initial: string,
  selected: number[],
  budgets: MarkerBudgets,
  save: (next: Puzzle, budgets?: MarkerBudgets) => void,
) {
  const families = draftFamilies(original);
  let family = initial;
  let p = original;
  let focus: Edge | undefined;
  let brush = "blank";
  let painting = false;
  let brushFamily: string | undefined;
  let report: DraftReport | undefined;
  let preview:
    | { puzzle: Puzzle; decisions: Decision[]; fromAnswer: boolean; clear?: boolean; after?: Outcome }
    | undefined;
  const previewTasks = new Tasks();
  const tasks = new Tasks();
  let timer: ReturnType<typeof setTimeout>;
  const edgeCounts = new Map<number, (Tally | undefined)[]>();
  let counting = -1;
  interface Snapshot {
    p: Puzzle;
    family: string;
    focus?: Edge;
  }
  const past: Snapshot[] = [],
    future: Snapshot[] = [];
  let stroke = false;
  const get = (id: string) => host.querySelector<HTMLElement>("#dm-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  host.innerHTML =
    heading("Draft markers", "dismiss") +
    `
    <div class="lab-body">
      <section class="lab-board">
        <div class="spread dm-head">
          <select aria-label="Marker family" id="dm-family"></select>
          <button id="dm-undo" type="button" aria-label="Undo edit">${icon("undo")}</button>
          <button id="dm-redo" type="button" aria-label="Redo edit">${icon("redo")}</button>
        </div>
        <div class="edge-board" id="dm-grid"></div>
        <div class="spread dm-progress"><b id="dm-progress"></b><span id="dm-count" role="status"></span></div>
        ${budgetControls}
      </section>
      <section class="lab-controls">
        <div class="brushes" id="dm-modes"><button class="btn" id="dm-decide">Decide one</button><button class="btn" id="dm-paint">Paint edges</button></div>
        <div id="dm-context" class="spread"><b id="dm-position"></b><button class="link" id="dm-next">Next ? →</button></div>
        <div class="brushes" id="dm-tools"></div>
        <small id="dm-hint"></small>
        <div id="dm-actions">
          <button class="btn" id="dm-forced">Review forced</button>
          <button class="btn" id="dm-answer">Use an answer</button>
          <button class="btn" id="dm-fill">Reopen all blanks</button>
          <button class="btn" id="dm-clear">Set remaining blank</button>
        </div>
        <label id="dm-goals" class="flex" ${p.intentions?.length ? "" : "hidden"}><input type="checkbox" id="dm-protect" checked>Use an answer that meets all intentions</label>
        <small id="dm-explain"></small>
        <details class="dm-keys"><summary>Keyboard shortcuts</summary>
          <small>O for white, B for black, X or V for sums. Delete confirms a blank, ? reopens it, and N jumps to the next question mark. Use the arrow keys on the grid to pick an edge.</small>
        </details>
        <div id="dm-preview" hidden>
          <b id="dm-headline"></b><p id="dm-summary"></p>
          <p class="help" id="dm-caution"></p>
          <p class="danger" id="dm-warning" role="status"></p>
          <div class="brushes"><button class="btn" id="dm-back">Back</button><button class="primary" id="dm-accept">Apply</button></div>
        </div>
      </section>
    </div>
    <div class="lab-foot"><small id="dm-status" role="status"></small><button class="btn" id="dm-cancel">Cancel</button><button class="primary" id="dm-save">Save draft</button></div>`;
  const picker = get("family") as HTMLSelectElement;
  const target = draftBudget(host, budgets, check);
  const protect = get("protect") as HTMLInputElement;
  const open = () => undecidedEdges(p, family);
  const match = (a: Edge, b: Edge) => edgeKey(...a) === edgeKey(...b);
  const eligible = () => familyEdges(p, family);
  const art = edgeBoard(
    get("grid"),
    original,
    (edge, start) => {
      if (preview) return;
      if (start) stroke = false;
      if (!eligible().some((e) => match(edge, e))) {
        get("status").textContent = "Outside this rule’s area.";
        return;
      }
      focus = edge;
      if (start) target.focusGrid();
      if (painting) decide(brush, !stroke);
      else render();
    },
    draw,
  );

  function draw() {
    const q = preview?.puzzle ?? p;
    let overlay =
      preview?.decisions
        .map(({ cells, brush }) => {
          const [x, y] = midpoint(cells, q.n);
          if (brush === "blank")
            return `<path transform="translate(${x} ${y})" d="M-.095 0l.06 .066 .132 -.15" stroke="white" stroke-width=".096" fill="none"/><path transform="translate(${x} ${y})" d="M-.095 0l.06 .066 .132 -.15" stroke="#6845d9" stroke-width=".046" fill="none"/>`;
          return `<circle cx="${x}" cy="${y}" r=".21" fill="none" stroke="#6845d9" stroke-width=".035"/>`;
        })
        .join("") ?? "";
    if (!preview && report?.blocked.length) {
      for (const edge of report.blocked) {
        const [x, y] = midpoint(edge, q.n);
        overlay += `<circle cx="${x}" cy="${y}" r=".19" fill="none" stroke="#bd2445" stroke-width=".05"/>`;
      }
    }
    art(q, preview ? undefined : focus, overlay, {
      draftFamily: family,
      solution: preview?.fromAnswer ? report?.answer : undefined,
    });
  }

  function next(from?: Edge) {
    const edges = eligible();
    const i = from ? edges.findIndex((e) => match(from, e)) : -1;
    return edges
      .slice(i + 1)
      .concat(edges.slice(0, i + 1))
      .find((e) => isUndecided(p, family, e));
  }

  function render() {
    target.render(p, family, !!preview, report);
    const budget = target.current();
    const result = report?.budget;
    const pending = open();
    const n = pending.length;
    const total = openCount(p);
    const current = focus;
    const index = current ? pending.findIndex((e) => match(e, current)) : -1;
    const show = !painting && !preview && index >= 0;
    if (
      show &&
      current &&
      report &&
      !report.counts &&
      !result?.reason &&
      !zero(result?.answers) &&
      report.total?.count !== 0 &&
      !edgeCounts.has(index) &&
      counting !== index
    ) {
      counting = index;
      tasks.run<(Tally | undefined)[]>(
        p,
        { op: "draft-edge", family, cells: current, budget },
        (data) => {
          edgeCounts.set(index, data);
          counting = -1;
          render();
        },
        () => {
          edgeCounts.set(index, []);
          counting = -1;
          render();
        },
      );
    }
    picker.replaceChildren(
      ...Array.from(
        families,
        ([key, name]) =>
          new Option(
            name + (families.size > 1 ? " · " + undecidedEdges(p, key).length + " open" : ""),
            key,
            false,
            key === family,
          ),
      ),
    );
    picker.disabled = !!preview || !target.valid() || families.size === 1;
    btn("undo").disabled = !!preview || !past.length;
    btn("redo").disabled = !!preview || !future.length;
    const amount = report?.total;
    get("count").textContent = amount
      ? amount.capped
        ? "512+ solutions"
        : amount.count === 1
          ? "Unique solution"
          : amount.count.toLocaleString() + " solutions"
      : report
        ? "Count unknown"
        : "Checking…";
    get("count").classList.toggle("danger", amount?.count === 0);
    if (budget && amount) get("count").textContent = "Public · " + get("count").textContent;
    if (preview) {
      const short = (t?: Tally) => (t ? (t.capped ? ">" : "") + t.count : "?");
      const after = preview.after?.public;
      get("count").textContent =
        short(amount) +
        " → " +
        (preview.after ? short(after) : "…") +
        (after?.count === 1 ? " solution" : " solutions");
      get("count").classList.toggle("danger", after?.count === 0);
    }
    get("progress").textContent = preview
      ? preview.decisions.length + (preview.decisions.length === 1 ? " change" : " changes")
      : n
        ? n + " undecided"
        : "All decided";
    get("progress").classList.toggle("dm-open", n > 0);
    get("status").textContent = preview
      ? "Preview only"
      : total
        ? total + " left before export"
        : "No undecided markers";
    btn("save").disabled = !!preview || !target.valid() || (p === original && !target.changed());
    btn("save").textContent = total ? "Save draft" : "Save changes";
    get("preview").hidden = !preview;
    for (const id of ["modes", "context", "tools", "hint", "actions", "explain"]) get(id).hidden = !!preview;
    host.querySelector<HTMLElement>(".dm-keys")!.hidden = !!preview;
    get("goals").hidden = !!preview || !p.intentions?.length;
    get("grid").inert = !!preview;
    const tools = brushes(p, family);
    if (preview) {
      const list = preview.decisions;
      get("headline").textContent = preview.clear
        ? "Confirm remaining blanks"
        : preview.fromAnswer
          ? "Complete from this answer"
          : budget
            ? "Forced within budget"
            : "Forced decisions";
      get("summary").textContent = tools
        .map((t) => {
          const count = list.filter((d) => d.brush === t.id).length;
          return count ? t.label + " × " + count : "";
        })
        .filter(Boolean)
        .join(" · ");
      get("caution").textContent = preview.clear
        ? "Checkmarks confirm blanks. The negative rule will apply on these edges."
        : "Rings mark new clues. Checkmarks confirm blanks. " +
          (preview.fromAnswer
            ? "The displayed answer will still work. Its digits stay out of the givens."
            : budget
              ? "Every completion within budget needs these choices. Other answers may be lost."
              : "Every current solution requires these choices. Remaining question marks stay open.");
      let warning =
        preview.after?.public?.count === 0
          ? "This leaves no solution."
          : preview.after?.joint?.count === 0
            ? "No remaining answer meets all intentions."
            : preview.after && !preview.after.public
              ? "The count is unfinished."
              : "";
      if (budget && preview.clear) {
        const { min, max } = limits(preview.puzzle, family, budget);
        if (min > max) warning = ("This misses your marker budget. " + warning).trim();
      }
      get("warning").hidden = !warning;
      get("warning").textContent = warning;
      btn("accept").textContent = "Apply " + list.length;
      draw();
      return;
    }
    btn("decide").setAttribute("aria-pressed", String(!painting));
    btn("paint").setAttribute("aria-pressed", String(painting));
    btn("next").disabled = !n;
    get("position").textContent = current
      ? current.map((i) => rc(i, p.n)).join("–") + (index >= 0 ? " · ?" : "")
      : "Choose an edge";
    // Keep buttons in place while an asynchronous count is arriving.
    // Replacing a pressed button between pointerdown and pointerup loses the tap.
    const palette = get("tools");
    if (brushFamily !== family) {
      brushFamily = family;
      palette.innerHTML = [{ id: "open", label: "Undecided" }, ...tools]
        .map(({ id, label }) => {
          const glyph =
            id === "open"
              ? '<span class="dm-symbol">?</span>'
              : ["white", "black"].includes(id)
                ? icon(id)
                : "";
          return `<button class="btn" data-brush="${id}"><span>${glyph}${esc(label)}</span><small hidden></small></button>`;
        })
        .join("");
    }
    palette.querySelectorAll("button").forEach((button, i) => {
      const id = button.dataset.brush!;
      button.setAttribute("aria-pressed", String(painting && brush === id));
      button.disabled = !painting && (!current || (id === "open" && index >= 0));
      const count = button.querySelector("small")!;
      count.hidden = !show || !i;
      if (count.hidden) return;
      let trial = edgeCounts.get(index)?.[i - 1];
      if (budget) {
        const seen = result?.observed?.[index]?.[i - 1] ?? 0;
        const exact = zero(result?.answers) ? 0 : report?.counts?.[index]?.[i - 1];
        if (exact !== undefined) trial = { count: exact, capped: false };
        else if (seen && (!trial || (trial.capped && trial.count < seen)))
          trial = { count: seen - 1, capped: true };
        count.classList.toggle("danger", zero(trial));
        count.textContent = trial
          ? quantity(trial, "answer")
          : edgeCounts.has(index) || result?.reason
            ? "Unknown"
            : "…";
        return;
      }
      const left = report?.counts?.[index]?.[i - 1] ?? trial?.count ?? (amount?.count === 0 ? 0 : undefined);
      count.classList.toggle("danger", left === 0);
      count.textContent =
        left === undefined
          ? edgeCounts.has(index)
            ? "Unknown"
            : "…"
          : (trial?.capped ? ">" : "") + left + (left === 1 ? " solution" : " solutions");
    });
    get("hint").textContent = painting
      ? "Choose a brush, then tap a border or drag through cells. One stroke is one undo."
      : index >= 0
        ? budget
          ? "Counts show answers that still fit the budget after each choice."
          : "Choose a result to advance. A blank enforces the negative rule."
        : "Tap a border or two neighbors. A ? allows any pair for this family.";
    const count = report?.forced.length ?? 0;
    btn("fill").textContent = n ? "Reopen all blanks" : "Mark blanks undecided";
    btn("fill").disabled = blankEdges(p, family).length === n;
    btn("clear").disabled = !n;
    btn("forced").disabled = !count;
    btn("forced").textContent = count ? "Review " + count + " forced" : "Review forced";
    btn("answer").disabled = !report?.proposal;
    get("actions").classList.toggle("dm-start", !n);
    get("explain").textContent = explanation(n);
    draw();
  }

  function explanation(n: number) {
    if (!n) return "Start with every blank undecided, or reopen a single edge with ?.";
    if (!report) return "";
    if (report.budget) {
      if (report.budget.reason) return "Turn off the budget to check individual changes.";
      if (zero(report.total)) return "The public clues conflict. Reopen an edge with ?.";
      if (zero(report.budget.answers)) return "Try another total or reopen an edge with ?.";
      if (!report.proposal) return "No example found yet. You can keep editing.";
      return "The grid count ignores your budget. Forced choices and examples use it.";
    }
    if (report.manual) return "Choose edges manually for Chaos Construction or conditional rules.";
    if (report.blocked.length) return "No available choice works at the red rings. Check the negative rules.";
    if (!report.total) return "Check unfinished. You can keep editing.";
    if (!report.total.count) return "No solution. Reopen a blank or a marker with ?.";
    if (!report.proposal) return "No complete set found among the answers checked.";
    if (report.total.capped)
      return "Only proven decisions are called forced. The answer preview is one possible completion.";
    return "Counts are solutions left after each choice. A ? suspends this family’s negative rule.";
  }

  function check() {
    clearTimeout(timer);
    tasks.cancel();
    previewTasks.cancel();
    edgeCounts.clear();
    counting = -1;
    preview = undefined;
    report = undefined;
    render();
    timer = setTimeout(() => {
      tasks.run<DraftReport>(
        p,
        { op: "draft-markers", family, protect: protect.checked, budget: target.current() },
        (r) => {
          report = r;
          render();
        },
        (message) => {
          get("count").textContent = "Check failed";
          get("status").textContent = message;
        },
      );
    }, 90);
  }
  function change(q: Puzzle, start = true, advance = false) {
    if (q.elements.length > 2000) throw Error("This would exceed the 2,000-clue limit.");
    if (q === p) return;
    if (start) past.push({ p, family, focus });
    stroke = true;
    future.length = 0;
    p = q;
    if (advance) focus = next(focus) ?? focus;
    check();
  }
  function decide(id: string, start = true) {
    if (!focus) return;
    try {
      change(paintMarkers(p, family, [{ cells: focus, brush: id }]), start, !painting && id !== "open");
    } catch (err) {
      get("status").textContent = (err as Error).message;
    }
  }
  function history(redo: boolean) {
    const q = (redo ? future : past).pop();
    if (!q) return;
    (redo ? past : future).push({ p, family, focus });
    p = q.p;
    if (family !== q.family) brush = "blank";
    family = q.family;
    focus = q.focus;
    art.clear();
    check();
  }
  function showPreview(batch: NonNullable<typeof preview>) {
    preview = batch;
    render();
    const done = (result: Outcome) => {
      if (preview !== batch) return;
      batch.after = result;
      render();
    };
    previewTasks.run<Outcome>(batch.puzzle, { op: "draft-preview" }, done, () => done({}));
  }
  function review(fromAnswer: boolean) {
    const decisions = fromAnswer ? report?.proposal : report?.forced;
    if (!decisions?.length) return;
    showPreview({ puzzle: paintMarkers(p, family, decisions), decisions, fromAnswer });
  }
  picker.onchange = () => {
    family = picker.value;
    brush = "blank";
    focus = open()[0] ?? eligible()[0];
    art.clear();
    check();
  };
  btn("fill").onclick = () => {
    const edges = blankEdges(p, family);
    focus = edges[0];
    change(withUndecided(p, family, edges));
  };
  btn("clear").onclick = () => {
    showPreview({
      puzzle: withUndecided(p, family, []),
      decisions: open().map((cells) => ({ cells, brush: "blank" })),
      fromAnswer: false,
      clear: true,
    });
  };
  btn("forced").onclick = () => review(false);
  btn("answer").onclick = () => review(true);
  btn("back").onclick = () => {
    previewTasks.cancel();
    preview = undefined;
    render();
  };
  btn("accept").onclick = () => {
    if (preview) {
      try {
        change(preview.puzzle, true, true);
      } catch (err) {
        get("status").textContent = (err as Error).message;
      }
    }
  };
  btn("decide").onclick = () => {
    painting = false;
    render();
  };
  btn("paint").onclick = () => {
    painting = true;
    render();
  };
  btn("next").onclick = () => {
    painting = false;
    focus = next(focus);
    art.clear();
    render();
  };
  btn("undo").onclick = () => history(false);
  btn("redo").onclick = () => history(true);
  get("tools").onclick = (e) => {
    const id = (e.target as Element).closest<HTMLButtonElement>("[data-brush]")?.dataset.brush;
    if (!id) return;
    if (!painting) decide(id);
    else {
      brush = id;
      render();
    }
  };
  protect.onchange = check;
  const dialog = host.closest("dialog")!;
  function shortcut(e: KeyboardEvent) {
    if (
      preview ||
      e.isComposing ||
      e.altKey ||
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLInputElement
    )
      return;
    const key = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    const brush: Record<string, string> = {
      o: "white",
      b: "black",
      x: "x",
      v: "v",
      "?": "open",
      backspace: "blank",
      delete: "blank",
    };
    const target = mod
      ? key === "z"
        ? btn(e.shiftKey ? "redo" : "undo")
        : null
      : key === "n"
        ? btn("next")
        : brush[key] && get("tools").querySelector<HTMLButtonElement>(`[data-brush="${brush[key]}"]`);
    if (target) {
      e.preventDefault();
      if (!e.repeat) target.click();
    }
  }
  dialog.addEventListener("keydown", shortcut);
  btn("save").onclick = () => save(p, target.changed());
  btn("cancel").onclick = () => host.closest("dialog")!.close();
  focus =
    eligible().find((e) => selected.length === 2 && e.every((i) => selected.includes(i))) ??
    open()[0] ??
    eligible()[0];
  check();
  return () => {
    dialog.removeEventListener("keydown", shortcut);
    clearTimeout(timer);
    tasks.cancel();
    previewTasks.cancel();
  };
}
