import { clueOverlay } from "./board.js";
import type { Tally } from "./edit-outcomes.js";
import { fieldDescription, fieldName, fieldSymbol, newField, type Field } from "./fields.js";
import { type Puzzle, range, rc, symbol } from "./model.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import {
  parseTapa,
  loneQuestion,
  tapaBase,
  printedTapa,
  nextTapaOrder,
  tapaLabel,
  tapaRing,
  tapaValue,
  tapaMatches,
  tapaValues,
  tapaWildcards,
} from "./tapa.js";
import { setTapa, type TapaReport, type TapaOption } from "./tapa-analysis.js";
import { heading, options } from "./ui.js";
import type { CandidateUpdate } from "./worker.js";

const label = (a?: Tally) => (a ? (a.capped ? ">" : "") + a.count.toLocaleString("en-US") : "…");
const markers = { unique: "1", multiple: "+", none: "", conflict: "×", unknown: "…" };
type TapaPuzzle = Puzzle & { field: Field & { kind: "tapa" } };
type History = { p: TapaPuzzle; note: string };

function clueArt(digits: string, hybrid: boolean) {
  return hybrid
    ? '<span class="tp-top">' + [...digits].join("·") + "</span>"
    : '<span class="tp-digits tp-n' +
        digits.length +
        '">' +
        Array.from(digits, (d) => "<b>" + d + "</b>").join("") +
        "</span>";
}

export function tapaEditor(
  host: HTMLElement,
  p: Puzzle,
  save: (q: Puzzle, create: boolean) => void,
  fresh: (n: number) => Puzzle,
) {
  const editing = p.field?.kind === "tapa";
  const tasks = new Tasks();
  const drafts = new Map<string, TapaPuzzle>();
  const get = (id: string) => host.querySelector<HTMLElement>("#tp-" + id)!;
  const input = (id: string) => get(id) as HTMLInputElement;
  const button = (id: string) => get(id) as HTMLButtonElement;
  const undo: History[] = [],
    redo: History[] = [];
  let draft: History;
  let wildcards = false;
  let stamp = tapaBase + 1,
    cap = 8,
    protect = true;
  function open(key: string) {
    tasks.cancel();
    if (draft) drafts.set(!editing && draft.p.field.digits ? "digits" : String(draft.p.n), draft.p);
    const q =
      drafts.get(key) ??
      ((editing
        ? p
        : key === "digits"
          ? { ...p, field: newField(p.n, "tapa", true) }
          : fresh(+key)) as TapaPuzzle);
    drafts.set(key, q);
    undo.length = redo.length = 0;
    draft = { p: q, note: "" };
    render();
  }
  function render() {
    const { n, field: f } = draft.p;
    const create = !editing && !f.digits;
    const goals = !!draft.p.intentions?.length;
    const digits = range(n).map((i) => i + 1);
    let cell: number | undefined, report: TapaReport | undefined;
    let view: "cell" | "map" | "forced" | "example" = "cell";
    let queued: { value: number; order: string } | undefined;
    let message = "",
      typed = "",
      busy = false,
      stopped = false;
    const active = () => (cell !== undefined ? draft.p.field.clues[cell] : 0);
    const name = (i: number) => rc(i, n);
    const markName = (v: number, i: number) =>
      v >= tapaBase ? "Tapa " + [...printedTapa(draft.p.field, i)].join("·") : fieldName(draft.p.field, v);
    host.innerHTML =
      heading("Tapa", "dismiss") +
      `
      <div class="lab-body">
      <section class="lab-board">
        <div class="brushes"><button class="btn" id="tp-cell">Pick cell</button><button class="btn" id="tp-map">Place clue</button><button class="btn" id="tp-erase">Erase</button></div>
        <div class="paint-grid" id="tp-grid"></div>
        <div class="spread"><b id="tp-selection"></b><button class="link" id="tp-undo">Undo</button><button class="link" id="tp-redo">Redo</button></div>
        <small id="tp-hint"></small>
        <div class="brushes" id="tp-tools"><button class="btn" id="tp-forced">Candidates</button><button class="btn" id="tp-example">Example</button></div>
      </section>
      <section class="lab-controls">
        ${
          editing
            ? ""
            : `<div class="lab-line"><label>Apply to<select id="tp-mode"><option value="new">New puzzle</option>${p.field ? "" : `<option value="digits" ${f.digits ? "selected" : ""}>Current ${p.n}×${p.n} digits</option>`}</select></label>${
                create
                  ? `<label>Size<select id="tp-order">${options(
                      range(13).map((i) => i + 4),
                      n,
                    )}</select></label>`
                  : ""
              }</div>`
        }
        <div class="spread"><strong role="status" id="tp-status"></strong><button class="link" id="tp-more">Stop</button></div>
        <small id="tp-joint"></small>
        <section id="tp-palette"><div class="spread"><b id="tp-title"></b><small id="tp-progress"></small></div>
        <button class="link" id="tp-print" hidden></button>
        <div class="brushes" role="group" aria-label="Clue type"><button id="tp-plain">Numbers</button><button id="tp-wild">? Wildcards</button></div>
        <label class="flex" id="tp-empty-option"><input type="checkbox" id="tp-empty">A lone ? can mean zero (puzz.link)</label>
        <small id="tp-positive">Each ? in a group represents one positive run. Lengths can repeat.</small>
        <div id="tp-values"></div><small id="tp-key"></small></section>
        <small id="tp-note"></small>
        ${goals ? '<label class="flex"><input type="checkbox" id="tp-protect">Only show edits that fit all intentions</label>' : ""}
        ${f.digits ? `<div class="spread"><b>Allowed in dark cells</b><button class="link" id="tp-odd">Odd</button><button class="link" id="tp-any">Any</button></div><div class="dark-digits">${digits.map((d) => `<button data-allow="${d}">${symbol(d)}</button>`).join("")}</div>` : ""}
        <label>Count limit<input type="number" id="tp-cap" min="1" max="1000" value="${cap}"></label>
        <details><summary>Rules and shortcuts</summary><p id="tp-rules" class="help"></p><p class="help">Pick a cell to compare clues, or place the same clue in several cells. With focus on the board, type digits and question marks in any order and press Enter. Delete clears a clue.</p></details>
      </section></div>
      <div class="lab-foot"><small>${n}×${n} · ${f.digits ? "Joint answers" : "Shading only"}</small>
        ${editing && f.digits ? '<button class="link danger" id="tp-remove">Remove</button>' : ""}
        <button class="primary" id="tp-save">${create ? "Create puzzle" : editing ? "Save changes" : "Add to grid"}</button></div>`;
    let erase = false;
    const grid = get("grid");
    const tiles = paintGrid(
      grid,
      draft.p,
      (i, start) => {
        if (start) choose(i);
      },
      f.digits && !draft.p.chaos,
    );
    grid.insertAdjacentHTML("beforeend", clueOverlay(draft.p));
    function draw() {
      const { field, givens } = draft.p;
      const ring = cell === undefined ? [] : tapaRing(n, cell);
      const current = report?.current;
      const example =
        view === "example"
          ? current?.jointAnswer?.length
            ? current.jointAnswer
            : current?.answer
          : undefined;
      const map = view === "map" ? new Map(report?.options.map((o) => [o.cell, o])) : undefined;
      tiles.forEach((b, i) => {
        const j = i + (field.digits ? n * n : 0);
        const mask = view === "forced" ? current?.masks?.[j] : undefined;
        const clue = field.clues[i];
        const v = clue || example?.[j] || (mask === 1 || mask === 2 ? mask : 0);
        const option = map?.get(i);
        const marker = option ? markers[option.status] : "";
        const digit = field.digits ? symbol(example?.[i] ?? givens[i]) : "";
        b.className =
          (v === 1 ? "tp-dark" : v === 2 ? "tp-light" : "") +
          (i === cell ? " pending" : ring.includes(i) ? " tp-ring" : "") +
          (clue ? " clue" : "");
        b.innerHTML =
          (digit ? "<strong>" + digit + "</strong>" : "") +
          (v >= tapaBase
            ? clueArt(printedTapa(field, i), field.digits)
            : v
              ? `<span class="${field.digits ? "tp-top" : ""}">${fieldSymbol(field, v)}</span>`
              : "") +
          (marker ? `<b class="tp-pin ${option!.status}${digit ? " shifted" : ""}">${marker}</b>` : "");
        b.title =
          name(i) +
          (v ? " · " + markName(v, i) : "") +
          (option ? " · " + label(option.total) + " after placing " + tapaLabel(stamp) : "");
        b.setAttribute("aria-label", b.title);
      });
    }
    const visible = (row: TapaOption) =>
      row.status !== "conflict" && row.status !== "none" && row.value !== active();
    function palette() {
      const compare = view === "cell" && cell !== undefined;
      const order = compare && active() >= tapaBase ? printedTapa(draft.p.field, cell!) : "";
      const next = nextTapaOrder(order);
      button("print").hidden = order === next;
      button("print").textContent = "Reorder to " + [...next].join("·");
      get("palette").hidden = erase || view === "forced" || view === "example";
      const rows = report?.options ?? [];
      button("plain").setAttribute("aria-pressed", String(!wildcards));
      button("wild").setAttribute("aria-pressed", String(wildcards));
      get("positive").hidden = !wildcards;
      get("empty-option").hidden = !wildcards && !draft.p.field.clues.includes(loneQuestion);
      const choices = compare
        ? rows.filter(visible)
        : (wildcards ? tapaWildcards : tapaValues).map((value) => ({ value }) as TapaOption);
      const count = choices.filter((c) => c.status === "unique").length;
      get("title").textContent = compare
        ? active()
          ? "Replace clue"
          : "Add a clue"
        : "Choose a clue to map";
      get("progress").textContent =
        busy && report?.total ? `${rows.length} / ${report.total}` : count ? `${count} unique` : "";
      const buttons = choices
        .map((row) => {
          const v = row.value;
          const qty = compare
            ? `<small>${row.status === "unique" ? "Unique" : label(row.total)}</small>`
            : "";
          return `<button data-tapa="${v}" class="btn ${row.status === "unique" ? "tp-single" : ""}" aria-pressed="${!compare && view === "map" && v === stamp}">${v ? tapaLabel(v) : "Erase"}${qty}</button>`;
        })
        .join("");
      const values = get("values");
      if (values.dataset.content !== buttons) {
        values.dataset.content = buttons;
        values.innerHTML = buttons;
      }
      get("key").textContent = compare
        ? (choices.length
            ? "Counts show solutions after this edit."
            : busy
              ? "Checking clues…"
              : "No viable changes at this cell.") +
          (rows.some((o) => o.status === "conflict") ? " Hidden clues conflict with intentions." : "")
        : view === "map"
          ? "1 unique · + multiple · … unfinished · × conflicts with intentions"
          : "Or tap a cell to compare its possible clues.";
    }
    function paint() {
      const current = report?.current,
        total = current?.public;
      for (const k of ["cell", "map", "forced", "example"])
        button(k).setAttribute("aria-pressed", String(!erase && view === k));
      button("erase").setAttribute("aria-pressed", String(erase));
      button("undo").disabled = !undo.length;
      input("empty").checked = !!draft.p.field.emptyWildcard;
      button("redo").disabled = !redo.length;
      button("more").hidden =
        !busy &&
        !stopped &&
        !!total &&
        (!goals || !!current?.joint) &&
        !report?.options.some((o) => o.status === "unknown");
      button("more").textContent = busy ? "Stop" : "Finish check";
      button("example").disabled = !total?.count;
      button("forced").disabled = !total?.count;
      get("selection").textContent = erase
        ? "Erase clues"
        : view === "map"
          ? "Place " + tapaLabel(stamp)
          : view === "forced"
            ? "Forced shading"
            : view === "example"
              ? current?.jointAnswer?.length
                ? "Intended example"
                : "Example"
              : cell !== undefined
                ? name(cell) + (active() ? " · " + markName(active(), cell) : "")
                : "Choose a cell";
      get("hint").classList.toggle("priority", !!message || view !== "cell" || erase);
      get("hint").textContent =
        message ||
        (erase
          ? "Tap a clue to remove it."
          : view === "map"
            ? "Tap a marker to place this clue. Tap an existing clue to replace it."
            : view === "forced"
              ? busy
                ? "Testing both colors…"
                : "Dots mark forced colors. Blank cells allow either."
              : view === "example"
                ? "Tap a cell to return to editing."
                : cell === undefined
                  ? "Tap a cell to compare its possible clues."
                  : total?.count === 0
                    ? "Try one of these changes to restore a solution."
                    : active() >= tapaBase
                      ? wildcards || tapaWildcards.includes(active())
                        ? "A wildcard can keep an existing answer. Counts include all answers after replacement."
                        : "Changing the run lengths replaces every current solution. Reordering keeps the same answers."
                      : "A clue leaves its cell light. Its numbers describe shaded runs around it.");
      get("status").className = total?.count === 0 ? "danger" : total?.count ? "lab-ok" : "";
      get("status").textContent = !total
        ? busy
          ? "Checking…"
          : "Check incomplete"
        : !total.count
          ? "No solution"
          : total.count === 1 && !total.capped
            ? "Unique solution"
            : label(total) + (f.digits ? " joint solutions" : " layouts");
      get("joint").textContent =
        goals && current
          ? current.joint
            ? label(current.joint) + " meet all intentions"
            : "Intentions unchecked"
          : "";
      get("note").textContent = draft.note;
      get("rules").textContent = fieldDescription(draft.p.field, n);
      for (const b of host.querySelectorAll<HTMLButtonElement>("[data-allow]"))
        b.setAttribute("aria-pressed", String(draft.p.field.allowed.includes(+b.dataset.allow!)));
      palette();
      draw();
    }
    function fail(e: string) {
      busy = false;
      stopped = true;
      message = e;
      paint();
    }
    function run(prove = false) {
      queued = undefined;
      typed = message = "";
      stopped = false;
      busy = true;
      report = undefined;
      paint();
      tasks.run<TapaReport>(
        draft.p,
        {
          op: "tapa",
          request: { cell, value: view === "map" ? stamp : undefined, cap, protect, prove, wildcards },
        },
        (r) => {
          busy = false;
          report = r;
          if (queued !== undefined && cell !== undefined) {
            const v = queued;
            queued = undefined;
            accept(cell, v.value, v.order);
          } else paint();
        },
        fail,
        (r) => {
          report = r;
          paint();
        },
      );
    }
    function start(mode: typeof view, clear = false) {
      view = mode;
      cell = undefined;
      erase = clear;
      if (mode === "cell" || mode === "map") run();
      else {
        tasks.cancel();
        message = typed = "";
        busy = stopped = false;
        if (mode === "forced" && !report?.current.masks) {
          busy = true;
          tasks.run<CandidateUpdate>(
            draft.p,
            { op: "candidates", cap: 1, layoutOnly: true },
            (r) => {
              busy = false;
              if (report) report.current.masks = r.masks;
              paint();
            },
            fail,
          );
        }
        paint();
      }
    }
    function change(q: Puzzle, note: string, cosmetic = false) {
      undo.push(draft);
      if (undo.length > 150) undo.shift();
      redo.length = 0;
      draft = { p: q as TapaPuzzle, note };
      if (cosmetic) {
        queued = undefined;
        typed = message = "";
        paint();
      } else run();
    }
    function reorder(i: number, order: string) {
      change(setTapa(draft.p, i, active(), order), name(i) + " · Changed printed order", true);
    }
    button("print").onclick = () => {
      if (cell !== undefined && active() >= tapaBase)
        reorder(cell, nextTapaOrder(printedTapa(draft.p.field, cell)));
    };
    function place(i: number, v: number, order?: string) {
      const old = draft.p.field.clues[i];
      if (v === old) return;
      const result = report?.options.find((o) => o.cell === i && o.value === v);
      const text = v ? tapaLabel(v) : "Erased";
      const answer = report?.current.answer;
      const changed =
        old >= tapaBase &&
        v >= tapaBase &&
        report?.current.public?.count === 1 &&
        !report.current.public.capped &&
        result?.status === "unique" &&
        answer &&
        !tapaMatches(
          tapaValue(answer, i, tapaRing(n, i), draft.p.field.digits ? n * n : 0),
          v,
          draft.p.field.emptyWildcard,
        );
      const note = changed
        ? " · Unique solution changed"
        : result?.status === "unique"
          ? " · Unique"
          : result?.status === "multiple"
            ? " · " + label(result.total) + " solutions"
            : "";
      change(setTapa(draft.p, i, v, order), name(i) + " · " + text + note);
    }
    function accept(i: number, v: number, order?: string) {
      const option = report?.options.find((o) => o.cell === i && o.value === v);
      if (!option || !visible(option) || option.status === "unknown") {
        message = busy
          ? "Still checking this clue."
          : option?.status === "unknown"
            ? "Choose Finish check to resolve this clue."
            : option?.status === "conflict"
              ? "That clue conflicts with an intention."
              : "No solution with that clue.";
        paint();
        return;
      }
      place(i, v, order);
    }
    function choose(i: number) {
      if (erase) {
        place(i, 0);
        return;
      }
      if (view === "map" && !draft.p.field.clues[i]) {
        accept(i, stamp);
        return;
      }
      view = "cell";
      cell = i;
      run();
      grid.scrollIntoView({ block: "nearest" });
    }
    gridKeys(grid, tiles, n, () => {
      if (cell === undefined && !erase && view === "cell") return false;
      start("cell");
      return true;
    });
    grid.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const i = tiles.indexOf(e.target as HTMLButtonElement);
      if (i < 0) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        queued = undefined;
        message = typed = "";
        if (draft.p.field.clues[i]) place(i, 0);
        else paint();
      } else if (/^[0-8?]$/.test(e.key)) {
        if (cell !== i || erase) {
          erase = false;
          view = "cell";
          cell = i;
          run();
        }
        queued = undefined;
        typed = (typed + e.key).slice(-4);
        message = typed.split("").join(" ") + " · Enter to place";
        paint();
      } else if (e.key === "Enter" && typed) {
        const digits = typed;
        const value = parseTapa(digits);
        typed = "";
        if (i === cell && value !== undefined) {
          if (wildcards !== digits.includes("?")) {
            wildcards = !wildcards;
            stamp = value;
            run();
          }
          if (draft.p.field.clues[i] === value) {
            if (printedTapa(draft.p.field, i) === digits) run();
            else reorder(i, digits);
          } else if (busy) {
            queued = { value, order: digits };
            message = "Checking " + tapaLabel(value) + "…";
            paint();
          } else accept(i, value, digits);
        } else {
          message = "Use a valid group of run lengths.";
          paint();
        }
      } else {
        if (e.key.startsWith("Arrow") && typed) {
          typed = message = "";
          paint();
        }
        return;
      }
      e.preventDefault();
    });
    get("values").onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-tapa]");
      if (!b) return;
      const v = Number(b.dataset.tapa);
      if (cell === undefined) {
        stamp = v;
        start("map");
      } else accept(cell, v);
      grid.scrollIntoView({ block: "nearest" });
    };
    for (const k of ["cell", "map", "forced", "example"] as const)
      button(k).onclick = () => {
        start(k);
        grid.scrollIntoView({ block: "nearest" });
      };
    button("plain").onclick = () => {
      if (!wildcards) return;
      wildcards = false;
      stamp = tapaBase + 1;
      run();
    };
    button("wild").onclick = () => {
      if (wildcards) return;
      wildcards = true;
      stamp = tapaWildcards[0];
      run();
    };
    button("erase").onclick = () => start("cell", true);
    button("more").onclick = () => {
      if (!busy) {
        if (view === "forced" || view === "example") view = "cell";
        return run(true);
      }
      tasks.cancel();
      fail("Stopped. Choose Finish check to try again.");
    };
    function history(from: History[], to: History[]) {
      const next = from.pop();
      if (!next) return;
      to.push(draft);
      draft = next;
      if (view === "forced" || view === "example") view = "cell";
      run();
    }
    button("undo").onclick = () => history(undo, redo);
    button("redo").onclick = () => history(redo, undo);
    input("empty").onchange = () => {
      const emptyWildcard = input("empty").checked;
      if (view === "forced" || view === "example") view = "cell";
      change(
        { ...draft.p, field: { ...draft.p.field, emptyWildcard } },
        emptyWildcard ? "A lone ? allows zero or one run." : "A lone ? needs one positive run.",
      );
    };
    input("cap").onchange = () => {
      const v = input("cap").valueAsNumber;
      if (!Number.isInteger(v) || v < 1 || v > 1000) {
        input("cap").value = String(cap);
        return;
      }
      cap = v;
      if (view === "forced" || view === "example") view = "cell";
      run();
    };
    if (goals) {
      input("protect").checked = protect;
      input("protect").onchange = () => {
        protect = input("protect").checked;
        if (view === "forced" || view === "example") view = "cell";
        run();
      };
    }
    if (!editing) {
      const select = (name: string) => get(name) as HTMLSelectElement;
      if (create) select("order").onchange = () => open(select("order").value);
      select("mode").onchange = () => open(select("mode").value === "digits" ? "digits" : String(p.n));
    }
    if (f.digits) {
      function allow(allowed: number[]) {
        if (!allowed.length) {
          message = "Allow at least one digit.";
          paint();
          return;
        }
        view = "cell";
        change({ ...draft.p, field: { ...draft.p.field, allowed } }, "Updated dark digits.");
      }
      for (const b of host.querySelectorAll<HTMLButtonElement>("[data-allow]"))
        b.onclick = () => {
          const value = +b.dataset.allow!;
          allow(digits.filter((d) => draft.p.field.allowed.includes(d) !== (value === d)));
        };
      button("any").onclick = () => allow(digits);
      button("odd").onclick = () => allow(digits.filter((d) => d % 2));
      if (editing) button("remove").onclick = () => save({ ...draft.p, field: undefined }, false);
    }
    button("save").onclick = () => save(draft.p, create);
    run();
  }
  open(String(p.n));
  return () => tasks.cancel();
}
