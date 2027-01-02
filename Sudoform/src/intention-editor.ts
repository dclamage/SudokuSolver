import { sizeBox, bindSize, sizeKeys } from "./size-entry.js";
import { sharesParameters } from "./link-parameters.js";
import { editedElements } from "./undecided.js";
import { squareName, variable } from "./exterior.js";
import { afterExterior, hasDigits } from "./route.js";
import { valueCount, valueText } from "./values.js";
import { escapeHtml as esc } from "./icons.js";
import { type Puzzle, type ElementSpec, range, rc, physical, nameOf, validate } from "./model.js";
import { type Intention, validIntentions, clueGoal } from "./intention-model.js";
import type { IntentionCheck } from "./intentions.js";
import { fieldName, fieldSymbol, fieldTitle } from "./fields.js";
import { heading } from "./ui.js";
import { clueOverlay } from "./board.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";

const modes = {
  every: "Every cell",
  some: "At least one",
  none: "None",
  exactly: "Exactly",
  least: "At least",
  most: "At most",
};
const numeric = (mode: Intention["mode"]) => ["exactly", "least", "most"].includes(mode);

export function intentionEditor(
  host: HTMLElement,
  p: Puzzle,
  selected: number[],
  save: (list: Intention[], elements: ElementSpec[], find?: number) => void,
  { privateIndex = -1, initialGoal, preview }: {
    privateIndex?: number;
    initialGoal?: Intention;
    preview?: { cancel: () => void; startOnLayout: boolean };
  } = {},
) {
  p = { ...p, elements: p.elements.slice() };
  const tasks = new Tasks(),
    list = structuredClone(p.intentions ?? []);
  const get = (id: string) => host.querySelector<HTMLElement>("#" + id)!;
  const button = (id: string) => get(id) as HTMLButtonElement;
  const pure = !hasDigits(p);
  const symbol = (d: number) => valueText(p, d);
  const targets = range(Math.min(valueCount(p), 16)).map((i) => i + 1);
  let largeSizes = new Set<number>();
  const layout = pure || preview?.startOnLayout;
  let cells = new Set(selected),
    mask = layout ? 1 : 0,
    layer: Intention["layer"] = layout ? (p.field ? "layout" : "route") : "digits";
  let anchor = selected[0] ?? 0,
    choosing = false;
  const layers = [
    ...(pure ? [] : ["digits"]),
    ...(p.field ? ["layout"] : []),
    ...(p.route ? ["route", "steps"] : []),
    ...(p.chaos || p.fill ? ["region"] : []),
  ] as Intention["layer"][];
  let editing = -1,
    dirty = false,
    adding = true,
    answer: number[] | undefined,
    check: IntentionCheck | undefined;
  host.innerHTML =
    (preview
      ? '<div class="spread panel-heading"><h2>Intentions</h2><button id="intent-cancel" class="btn">Cancel</button></div>'
      : heading("Intentions", "dismiss")) +
    `<div class="lab-body">
    <section class="lab-board">
      <div class="spread"><b id="intent-area"></b><button class="link" id="intent-all">All cells</button><button class="link" id="intent-clear">Clear area</button></div>
      <div id="intent-grid" class="paint-grid"></div>
      <div id="intent-exterior" class="lab-actions"></div>
      <small id="intent-note">Select an area on the grid. Drag to add or remove cells.</small>
      <div class="preview-box">
        <div class="spread"><b id="intent-status" role="status"></b><button class="link" id="intent-stop">Stop</button></div>
        <div class="lab-actions"><button id="intent-clues">Clues</button><button id="intent-solution">Intended solution</button></div>
      </div>
    </section>
    <section class="lab-controls">
      <label id="intent-move" hidden>Move a public clue to Intentions<select id="intent-public"></select></label>
      <div class="lab-actions" id="intent-relation" hidden><button id="intent-change">Invert goal</button><button id="intent-restore">Make public</button><button id="intent-back">New area</button></div>
      <div id="intent-form">
      ${layers.length > 1 ? `<div class="brushes">${layers.map((k) => `<button class="btn" id="want-${k}">${k === "layout" ? fieldTitle(p.field!) : k === "region" ? "Regions" : k === "route" ? "Visits" : k === "steps" ? "Steps" : p.fill ? "Sizes" : "Digits"}</button>`).join("")}</div>` : ""}
      <button class="btn" id="intent-anchor" hidden></button>
      <b id="intent-want"></b><div id="intent-values" class="dark-digits"></div>
      ${sizeBox("intent-size", "Toggle size")}
      <div class="lab-line"><label>Matches in this area<select id="intent-mode">${Object.entries(modes)
        .map(([key, label]) => `<option value="${key}">${label}</option>`)
        .join("")}</select></label>
      <label id="intent-amount">Count<input type="number" min="0" value="1" max="${p.n * p.n}" id="intent-count"></label></div>
      <div class="brushes"><button id="intent-new" class="btn">New area</button><button id="intent-add" class="primary">Add intention</button></div>
      </div><div id="intent-list"></div>
    </section>
    </div><div class="lab-foot"><small>${preview ? "Private. Save the preview to keep your changes." : "Private to this editable file. Counts and exports to SudokuPad use public clues only."}</small><button class="primary" id="intent-save">Save intentions</button></div>`;
  if (preview) button("intent-cancel").onclick = preview.cancel;
  const mode = get("intent-mode") as HTMLSelectElement,
    qty = get("intent-count") as HTMLInputElement;
  const message = get("intent-status");
  const grid = paintGrid(get("intent-grid"), p, (i, start) => {
    if (layer === "constraint") return;
    dirty = true;
    if (choosing) {
      anchor = i;
      choosing = false;
      paint();
      return;
    }
    if (start) adding = !cells.has(i);
    if (adding) cells.add(i);
    else cells.delete(i);
    paint();
  });
  gridKeys(get("intent-grid"), grid, p.n, () => false);
  get("intent-grid").insertAdjacentHTML("beforeend", clueOverlay(p));
  function choose(d: number) {
    dirty = true;
    if (d > 16) {
      if (largeSizes.has(d)) largeSizes.delete(d);
      else largeSizes.add(d);
    } else {
      const v = 1 << (d - 1);
      mask = layer === "digits" ? mask ^ v : v;
    }
    paint();
  }
  bindSize(get("intent-size") as HTMLFormElement, valueCount(p), choose);
  function target(): Intention {
    if (layer === "constraint") return list[editing];
    const how = mode.value as Intention["mode"];
    return {
      ...(layer === "region" ? { anchor } : {}),
      cells: Array.from(cells),
      mask,
      ...(layer === "digits" && largeSizes.size ? { largeSizes: [...largeSizes] } : {}),
      layer,
      mode: how,
      count: numeric(how) ? qty.valueAsNumber : 0,
    };
  }
  function stateLabel(layer: Intention["layer"], d: number) {
    return layer === "steps"
      ? d === 1
        ? "Use steps"
        : "Avoid steps"
      : layer === "route"
        ? d === 1
          ? "Visit"
          : "Skip"
        : layer === "region"
          ? d === 1
            ? "Same region"
            : "Different region"
          : layer === "layout"
            ? fieldName(p.field!, d)
            : symbol(d);
  }
  function clueName(e: ElementSpec) {
    return esc(
      nameOf(e) +
        (e.kind === "dot"
          ? e.value === 2
            ? " · Black"
            : " · White"
          : e.value != null
            ? " · " + e.value
            : ""),
    );
  }
  function label(t: Intention) {
    if (t.constraint) return (t.mask === 1 ? "Satisfy · " : "Violate · ") + clueName(t.constraint);
    const values =
      t.layer === "digits"
        ? targets
            .filter((d) => t.mask & (1 << (d - 1)))
            .concat(t.largeSizes ?? [])
            .map(symbol)
            .join(", ")
        : t.layer === "region"
          ? (t.mask === 1 ? "Same region as " : "Different region from ") + rc(t.anchor!, p.n)
          : stateLabel(t.layer, t.mask);
    return modes[t.mode] + (numeric(t.mode) ? " " + t.count : "") + " · " + values;
  }
  function paintSolution() {
    button("intent-solution").disabled = !check?.possible.length;
    button("intent-clues").setAttribute("aria-pressed", String(!answer));
    button("intent-solution").setAttribute("aria-pressed", String(!!answer && answer === check?.possible));
  }
  function paint() {
    const t = target();
    get("intent-area").textContent =
      layer === "steps"
        ? `${Math.max(0, cells.size - 1)} steps`
        : `${cells.size} cell${cells.size === 1 ? "" : "s"} selected`;
    const relation = t.constraint;
    get("intent-form").hidden = !!relation;
    get("intent-relation").hidden = !relation;
    button("intent-change").textContent = t.mask === 1 ? "Require violation" : "Require match";
    button("intent-restore").disabled = t.mask !== 1;
    get("intent-clear").hidden = !!relation;
    if (relation) get("intent-area").textContent = "Private clue preview";
    if (layer === "steps" && !answer)
      get("intent-note").textContent =
        cells.size > 1 && !validIntentions(p, [t])
          ? "Use neighbors or paired teleports. Check that the count fits the path."
          : p.route?.portals?.length
            ? "Tap in order, including both ends of each teleport."
            : "Drag through neighboring cells in order. Select at least two.";
    get("intent-amount").hidden = !numeric(t.mode);
    button("intent-all").hidden = layer === "steps" || !!relation;
    {
      const g = get("intent-grid");
      g.querySelector(".paint-context")?.remove();
      const links =
        layer === "steps" ? t.cells.slice(1).map((i, k) => [t.cells[k], i] as [number, number]) : [];
      g.insertAdjacentHTML(
        "beforeend",
        clueOverlay(relation ? { ...p, elements: [...p.elements, relation] } : p, answer, {
          links,
          blocked: [],
        }),
      );
    }
    button("intent-add").disabled = !validIntentions(p, [t]) || (editing === -1 && list.length >= 256);
    button("intent-add").textContent = editing < 0 ? "Add intention" : "Update intention";
    const pending = dirty && cells.size > 0;
    button("intent-save").textContent = pending
      ? (editing < 0 ? "Add" : "Update") + (preview ? " & return" : " & save")
      : preview ? "Apply & return" : "Save intentions";
    button("intent-save").disabled = pending && button("intent-add").disabled;
    button("intent-anchor").hidden = layer !== "region";
    button("intent-anchor").textContent = choosing
      ? "Pick a reference cell on the grid"
      : "Reference · " + rc(anchor, p.n) + " · Change";
    get("intent-want").textContent =
      layer === "region"
        ? "Relative to " + rc(anchor, p.n)
        : layer === "steps"
          ? "Trace neighboring cells in order"
          : layer === "route"
            ? "Route through the selected cells"
            : layer === "layout"
              ? "Desired state"
              : p.fill
                ? "Match any selected size"
                : "Match any selected digit";
    paintSolution();
    if (layers.length > 1)
      for (const key of layers) button("want-" + key).setAttribute("aria-pressed", String(layer === key));
    const wide = layer === "digits" && valueCount(p) > 16;
    const values =
      layer === "digits"
        ? wide
          ? sizeKeys(p, [...targets.filter((d) => mask & (1 << (d - 1))), ...largeSizes])
          : targets
        : [1, 2];
    get("intent-size").hidden = !wide;
    get("intent-values").classList.toggle("fi-sizes", wide);
    get("intent-values").innerHTML = values
      .map(
        (d) =>
          `<button data-ival="${d}" aria-pressed="${d > 16 ? largeSizes.has(d) : !!(mask & (1 << (d - 1)))}">${stateLabel(layer, d)}</button>`,
      )
      .join("");
    for (const b of host.querySelectorAll<HTMLButtonElement>("[data-ival]"))
      b.onclick = () => choose(Number(b.dataset.ival));
    const outer = get("intent-exterior");
    outer.hidden = layer !== "digits" || !p.exterior;
    if (!outer.hidden) {
      outer.innerHTML = p
        .exterior!.cells.map((c) => {
          const value = c.value || answer?.[variable(p, c.id)];
          return `<button class="btn" data-outer="${c.id}" aria-pressed="${cells.has(c.id)}">${squareName(p.n, c.id)}${value ? " · " + symbol(value) : ""}</button>`;
        })
        .join("");
      outer.onclick = (ev) => {
        const b = (ev.target as Element).closest<HTMLButtonElement>("[data-outer]");
        if (!b) return;
        const id = Number(b.dataset.outer);
        dirty = true;
        if (cells.has(id)) cells.delete(id);
        else cells.add(id);
        paint();
      };
    }
    grid.forEach((b, i) => {
      const value = pure ? "" : symbol(answer?.[i] || p.givens[i]);
      const state = p.field ? p.field.clues[i] || answer?.[i + (pure ? 0 : p.n * p.n)] || 0 : 0;
      if (p.chaos || p.fill) {
        const k = i + (p.fill ? 0 : afterExterior(p));
        b.style.borderTop = answer && i >= p.n && answer[k] !== answer[k - p.n] ? "2px solid var(--ink)" : "";
        b.style.borderLeft = answer && i % p.n && answer[k] !== answer[k - 1] ? "2px solid var(--ink)" : "";
        b.style.boxShadow = layer === "region" && i === anchor ? "inset 0 0 0 3px #057568" : "";
      }
      b.innerHTML = `<span>${value}</span>` + (state ? `<b>${fieldSymbol(p.field!, state)}</b>` : "");
      b.className = (cells.has(i) ? "picked " : "") + (p.givens[i] ? "given " : "") + (pure ? "" : "hybrid");
      b.setAttribute("aria-pressed", String(cells.has(i)));
      b.setAttribute(
        "aria-label",
        rc(i, p.n) + " " + value + (state ? " " + fieldName(p.field!, state) : ""),
      );
    });
  }
  function reset() {
    dirty = false;
    choosing = false;
    if (layer === "constraint") {
      layer = "digits";
      mask = 0;
      mode.value = "every";
    }
    cells.clear();
    editing = -1;
    answer = undefined;
    get("intent-note").textContent = p.fill
      ? "Drag to choose cells, then select sizes or a region."
      : "Drag to add or remove cells. Choose the digits or state you want.";
    paint();
    renderList();
  }
  function renderList() {
    const opts = p.elements
      .map((e, i) =>
        physical(e.kind)
          ? `<option value="${i}">${clueName(e)} · ${
              clueGoal(e)
                .cells.map((c) => rc(c, p.n))
                .join(" → ") || "Global"
            }</option>`
          : "",
      )
      .join("");
    get("intent-move").hidden = !opts || list.length >= 256;
    get("intent-public").innerHTML = '<option value="">Choose a clue…</option>' + opts;
    get("intent-list").innerHTML =
      list
        .map((t, i) => {
          const area = t.cells.map((c) => squareName(p.n, c)).join(", ");
          return `<div class="intent-row"><button class="choice ${editing === i ? "active" : ""}" data-intent="${i}" title="${area}">${label(t)}<small>${area || "Global"}</small></button>
        <button class="link danger" data-drop="${i}" aria-label="Remove intention ${i + 1}">Remove</button>
        <div class="spread" data-result></div></div>`;
        })
        .join("") || "<small>No intentions yet. Add one to test it against the public puzzle.</small>";
    renderResults();
  }
  function renderResults() {
    if (!check) return;
    const { tests, possible } = check;
    get("intent-list").querySelectorAll<HTMLElement>("[data-result]").forEach((row, i) => {
      const test = tests[i];
      if (!test) return;
      const style = test.verdict === "forced" ? "lab-ok" : test.verdict === "impossible" ? "danger" : "";
      const text = { open: "Still open", forced: "Forced", impossible: "Impossible" }[test.verdict];
      const find = !preview && test.verdict === "open" && possible.length;
      row.innerHTML = `<b class="${style}">${text}</b>
        ${find ? `<button class="link" data-find="${i}">Save & find clues</button>` : ""}
        ${test.counterexample.length ? `<button class="link" data-counter="${i}">Counterexample</button>` : ""}`;
    });
  }
  function analyze() {
    tasks.cancel();
    check = undefined;
    reset();
    button("intent-stop").hidden = !list.length;
    message.className = "";
    message.textContent = list.length ? "Checking public clues and intentions…" : "No intentions yet";
    if (!list.length) return;
    tasks.run<IntentionCheck>(
      { ...editedElements(p, p.elements), intentions: list },
      { op: "intentions" },
      (r) => {
        check = r;
        button("intent-stop").hidden = true;
        const forced = r.tests.filter((t) => t.verdict === "forced").length;
        message.className = r.possible.length ? "lab-ok" : "danger";
        message.textContent = !r.publicAnswer.length
          ? "Public clues have no solution"
          : !r.possible.length
            ? r.tests.some((t) => t.verdict === "impossible")
              ? "An intention is impossible"
              : "Individually possible, incompatible together"
            : `Compatible · ${forced} of ${list.length} forced`;
        // Replacing a control between pointer down and up loses the click.
        // Only the solution toggle and verdicts depend on this response.
        paintSolution();
        renderResults();
      },
      (err) => {
        button("intent-stop").hidden = true;
        message.textContent = err;
      },
    );
  }
  get("intent-list").onclick = (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    if (b.dataset.find !== undefined) {
      save(list, p.elements, +b.dataset.find);
      return;
    }
    if (b.dataset.drop !== undefined) {
      list.splice(+b.dataset.drop, 1);
      analyze();
      return;
    }
    select(Number(b.dataset.intent ?? b.dataset.counter), b.dataset.counter !== undefined);
  };
  function select(index: number, counter = false) {
    dirty = false;
    editing = index;
    const t = list[editing];
    cells = new Set(t.cells);
    mask = t.mask;
    largeSizes = new Set(t.largeSizes);
    layer = t.layer;
    anchor = t.anchor ?? anchor;
    choosing = false;
    mode.value = t.mode;
    qty.value = String(t.count || 1);
    if (numeric(t.mode)) qty.value = String(t.count);
    answer = counter ? check?.tests[editing].counterexample : undefined;
    const shared = t.constraint && sharesParameters(t.constraint);
    const readings = check?.tests[editing]?.readings;
    get("intent-note").textContent = answer
      ? shared
        ? (readings ? "Counterexample · " + readings + ". " : "") +
          "This choice violates the intention. Another value may fit the same grid."
        : `This public solution violates intention ${editing + 1}. Other intentions were ignored.`
      : shared
        ? "Shared names must agree with public clues and with each other. Forced means every compatible value works."
        : t.constraint
          ? "The highlighted clue is private. Public solutions ignore it."
          : "Edit this area or start a new one.";
    renderList();
    paint();
    if (matchMedia("(max-width:720px)").matches) host.closest("dialog")?.scrollTo({ top: 0 });
  }
  function privatize(i: number) {
    if (list.length >= 256 || !p.elements[i] || !physical(p.elements[i].kind)) return;
    list.push(clueGoal(p.elements.splice(i, 1)[0]));
    analyze();
    select(list.length - 1);
  }
  get("intent-public").onchange = (ev) => {
    const v = (ev.target as HTMLSelectElement).value;
    if (v !== "") privatize(+v);
  };
  button("intent-change").onclick = () => {
    const i = editing;
    list[i].mask = 3 - list[i].mask;
    analyze();
    select(i);
  };
  button("intent-restore").onclick = () => {
    const elements = [...p.elements, list[editing].constraint!];
    try {
      validate(editedElements({ ...p, intentions: undefined }, elements));
    } catch (error) {
      message.textContent = String(error);
      return;
    }
    p.elements = elements;
    list.splice(editing, 1);
    analyze();
  };
  button("intent-back").onclick = reset;
  button("intent-all").onclick = () => {
    dirty = true;
    cells = new Set(range(p.n * p.n));
    paint();
  };
  button("intent-clear").onclick = () => {
    cells.clear();
    paint();
  };
  button("intent-new").onclick = reset;
  if (layers.length > 1)
    for (const k of layers)
      button("want-" + k).onclick = () => {
        if (layer === k) return;
        if (k !== "digits") for (const id of cells) if (id >= p.n * p.n) cells.delete(id);
        choosing = false;
        if (k === "steps" && editing < 0) cells.clear();
        layer = k;
        dirty = true;
        mask = k === "digits" ? 0 : 1;
        largeSizes.clear();
        paint();
      };
  button("intent-anchor").onclick = () => {
    choosing = !choosing;
    paint();
  };
  mode.onchange = qty.oninput = () => {
    dirty = true;
    paint();
  };
  button("intent-add").onclick = () => {
    list[editing < 0 ? list.length : editing] = target();
    analyze();
  };
  button("intent-stop").onclick = () => {
    tasks.cancel();
    button("intent-stop").hidden = true;
    message.textContent = "Check stopped.";
  };
  button("intent-solution").onclick = () => {
    answer = check?.possible;
    get("intent-note").textContent =
      "One complete answer satisfying every intention together." +
      (check?.readings ? " Shared values · " + check.readings : "");
    paint();
  };
  button("intent-clues").onclick = () => {
    answer = undefined;
    get("intent-note").textContent = "Showing public givens and layout clues.";
    paint();
  };
  button("intent-save").onclick = () => {
    if (dirty && cells.size) list[editing < 0 ? list.length : editing] = target();
    save(list, p.elements);
  };
  if (privateIndex >= 0) privatize(privateIndex);
  else if (initialGoal) {
    let index = list.findIndex(t => t.constraint?.kind === "custom" &&
      t.constraint.label === initialGoal.constraint?.label && t.constraint.cells.join() === initialGoal.cells.join() &&
      t.constraint.table!.join() === initialGoal.constraint?.table?.join() && t.mask === initialGoal.mask);
    if (index < 0) index = list.push(initialGoal) - 1;
    analyze();
    select(index);
  }
  else {
    analyze();
    cells = new Set(selected);
    paint();
  }
  return () => tasks.cancel();
}

// A layout preview owns its own undo stack. Keep that editor mounted while
// testing goals on its unsaved puzzle, and return a single edit on Apply.
export function previewIntentions(
  host: HTMLElement,
  trigger: HTMLButtonElement,
  p: Puzzle,
  apply: (next: Puzzle, sameClues: boolean) => void,
) {
  const dialog = host.closest("dialog")!;
  const top = dialog.scrollTop;
  const panel = document.createElement("div");
  panel.id = "intentions";
  panel.className = "lab";
  function close() {
    if (!panel.parentNode) return;
    dispose();
    dialog.removeEventListener("cancel", cancel);
    panel.remove();
    host.hidden = false;
    trigger.focus({ preventScroll: true });
    dialog.scrollTop = top;
  }
  function cancel(ev?: Event) {
    ev?.preventDefault();
    close();
  }
  const dispose = intentionEditor(
    panel,
    p,
    [],
    (list, elements) => {
      close();
      const sameClues = elements.length === p.elements.length && elements.every((e, i) => e === p.elements[i]);
      if (sameClues && JSON.stringify(list) === JSON.stringify(p.intentions ?? [])) return;
      const next = editedElements(p, elements);
      if (list.length) next.intentions = list;
      else delete next.intentions;
      apply(next, sameClues);
    },
    { preview: { cancel, startOnLayout: !!p.field } },
  );
  dialog.addEventListener("cancel", cancel);
  host.hidden = true;
  host.after(panel);
  dialog.scrollTop = 0;
  panel.querySelector<HTMLElement>("#intent-cancel")!.focus({ preventScroll: true });
  return close;
}
