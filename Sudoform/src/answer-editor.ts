import { type Puzzle, range, rc } from "./model.js";
import {
  answerOptions,
  resolveScope,
  type ScopeMarks,
  type ScopeKind,
  type AnswerScope,
} from "./answer-scope.js";
import { fieldSymbol } from "./fields.js";
import { valueText } from "./values.js";
import { edgeId, routeEdges, edgeOffset, routeOffset, hasDigits } from "./route.js";
import { board } from "./board.js";
import { squareName, variable } from "./exterior.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { heading } from "./ui.js";
import { escapeHtml as esc } from "./icons.js";
import { Tasks } from "./session.js";
import type { Search } from "./engine.js";

export function answerEditor(
  host: HTMLElement,
  p: Puzzle,
  selected: number[],
  saved: AnswerScope[],
  initial: string | undefined,
  save: (scopes: AnswerScope[], id?: string) => void,
) {
  const n = p.n,
    cells = range(n * n);
  const edges = p.route ? routeEdges(n, p.route) : [];
  const links = edges.map(([a, b]) => edgeId(a, b));
  const outside = p.exterior?.cells.map((c) => c.id) ?? [];
  const layers = answerOptions(p, []);
  const tabs: { key: ScopeKind; label: string; all: number[] }[] = [];
  if (layers.some((g) => g.id === "digits")) tabs.push({ key: "digits", label: "Digits", all: cells });
  const layout = layers.find((g) => g.id === "layout");
  if (layout) tabs.push({ key: "layout", label: layout.label, all: cells });
  if (p.route)
    tabs.push({ key: "visits", label: "Visits", all: cells }, { key: "links", label: "Links", all: links });
  if (outside.length) tabs.push({ key: "exterior", label: "Outside", all: outside });
  const selectedSet = new Set(selected);
  const fromGrid = (kind: ScopeKind) =>
    kind === "links"
      ? edges.filter(([i, j]) => selectedSet.has(i) && selectedSet.has(j)).map(([i, j]) => edgeId(i, j))
      : (kind === "exterior" ? outside : cells).filter((i) => selectedSet.has(i));
  const here = (id: string) => host.querySelector<HTMLElement>("#ag-" + id)!;
  const btn = (id: string) => here(id) as HTMLButtonElement;
  const option = (id: string, label: string) => `<option value="${esc(id)}">${esc(label)}</option>`;
  let current: AnswerScope | undefined,
    marks: ScopeMarks = {},
    tab = tabs[0];
  let samples: number[][] = [],
    sample = -1,
    first = -1,
    adding = false;
  const undo: { marks: ScopeMarks; tab: typeof tab }[] = [];
  const worker = new Tasks();
  let timer = 0;
  const link = (id: string, title: string) => `<button class="link" id="ag-${id}">${title}</button>`;
  host.innerHTML =
    heading("Answer groups", "dismiss") +
    `
    <div class="lab-body">
      <section class="lab-board">
        <div class="spread"><b id="ag-total"></b><div class="lab-actions">${link("all", "All")}${link("clear", "Clear")}${link("undo", "Undo")}</div></div>
        <div class="paint-grid" id="ag-grid"></div>
        <div id="ag-outside" class="brushes"></div>
        <small id="ag-hint"></small>
        <div class="lab-actions" id="ag-toolbar">${link("selection", "Use selection")}${link("row", "Row")}${link("col", "Column")}${link("box", "Region")}</div>
      </section>
      <section class="lab-controls">
        <div id="ag-tabs" class="brushes" aria-label="Layer">${tabs.map((_, i) => `<button data-layer="${i}"></button>`).join("")}</div>
        <div id="ag-results" class="stack">
          <div class="spread"><b id="ag-count" role="status"></b>${link("stop", "Stop")}</div>
          <small>Count a pattern once if it can be completed. The rest of the puzzle can vary.</small>
          <small id="ag-pattern"></small>
          <div id="ag-examples" class="lab-actions">${link("example", "Show example")}${link("next", "Next")}</div>
        </div>
        <label id="ag-choices">Group<select id="ag-list">${option("", "New group")}${saved.map((s) => option(s.id, s.label + (resolveScope(p, s) ? "" : " (unavailable)"))).join("")}</select></label>
        <label>Group name<input id="ag-name" maxlength="32" autocomplete="off"></label>
        <small>Saved in this browser for this puzzle. Group counts stay private and leave the rules unchanged.</small>
        <small id="ag-error" class="danger" role="alert"></small>
      </section>
    </div>
    <div class="lab-foot"><div class="lab-actions">${link("remove", "Delete group")}${link("copy", "Make a copy")}</div>
      <button class="primary" id="ag-save">Save &amp; use</button></div>`;
  const list = here("list") as HTMLSelectElement,
    name = here("name") as HTMLInputElement;
  here("choices").hidden = !saved.length;
  here("tabs").hidden = tabs.length < 2;
  const grid = here("grid");
  const targets = paintGrid(grid, p, (i, start) => {
    if (tab.key === "exterior") return;
    if (tab.key === "links") {
      if (first === i) first = -1;
      else if (first < 0) first = i;
      else {
        const id = edgeId(first, i);
        if (!links.includes(id)) {
          first = i;
          draw();
          here("hint").textContent = "Those cells have no route link. Choose a neighbor of " + rc(i, n) + ".";
          return;
        }
        remember();
        toggle(id, !active().includes(id));
        first = -1;
        update();
        return;
      }
      draw();
      return;
    }
    if (start) {
      remember();
      adding = !active().includes(i);
    }
    toggle(i, adding);
    update();
  });
  gridKeys(grid, targets, n, () => {
    if (first < 0) return false;
    first = -1;
    draw();
    return true;
  });
  grid.insertAdjacentHTML(
    "beforeend",
    `<svg class="paint-context" aria-hidden="true" viewBox="0 0 ${n} ${n}"></svg>`,
  );
  function active() {
    return marks[tab.key] ?? [];
  }
  function toggle(id: number, set: boolean) {
    const previous = active().filter((j) => j !== id);
    if (set) previous.push(id);
    marks[tab.key] = previous;
  }
  function remember() {
    undo.push({ marks: structuredClone(marks), tab });
    if (undo.length > 100) undo.shift();
  }
  function title() {
    let i = 1;
    while (saved.some((s) => s.label === "Group " + i)) i++;
    return "Group " + i;
  }
  function load(id: string) {
    current = saved.find((s) => s.id === id);
    list.value = current?.id ?? "";
    const available = !current || !!resolveScope(p, current);
    name.value = current?.label ?? title();
    marks = {};
    if (available && current) marks = structuredClone(current.marks);
    tab = tabs.find((t) => marks[t.key]?.length) ?? tabs[0];
    if (!current) {
      tab = tabs.find((t) => t.key === id) ?? tabs[0];
      if (selected.length && selected.every((i) => outside.includes(i)))
        tab = tabs.find((t) => t.key === "exterior") ?? tab;
      marks[tab.key] = fromGrid(tab.key);
      if (tab.key !== "exterior" && outside.some((i) => selectedSet.has(i)))
        marks.exterior = fromGrid("exterior");
    }
    first = -1;
    undo.length = 0;
    btn("copy").hidden = !current || !available;
    btn("remove").hidden = !current;
    btn("remove").textContent = "Delete group";
    btn("save").textContent = current ? "Update & use" : "Save & use";
    update();
    if (!available)
      here("error").textContent =
        "The puzzle no longer has all these positions. Choose new ones to replace this group, or restore the missing layer and reopen it.";
  }
  function draft(): AnswerScope {
    let i = 1;
    while (saved.some((s) => s.id === "scope-" + i)) i++;
    return { id: current?.id ?? "scope-" + i, label: name.value.trim(), n, marks };
  }
  function exampleSummary(example: number[]) {
    return tabs
      .flatMap(({ key, label }) => {
        const slots = marks[key];
        if (!slots?.length) return [];
        const text = slots
          .slice()
          .sort((a, b) => a - b)
          .slice(0, 16)
          .map((i) => {
            if (key === "digits") return valueText(p, example[i]);
            if (key === "exterior") return valueText(p, example[variable(p, i)]);
            if (key === "layout")
              return fieldSymbol(p.field!, example[(hasDigits(p) ? cells.length : 0) + i]);
            if (key === "visits") return example[routeOffset(p) + i] === 1 ? "Visit" : "Skip";
            return example[edgeOffset(p) + links.indexOf(i)] === 1 ? "On" : "Off";
          })
          .join(" ");
        return [label + "  " + text + (slots.length > 16 ? " …" : "")];
      })
      .join("   ·   ");
  }
  function draw() {
    const set = new Set(active());
    const example = samples[sample];
    here("pattern").textContent = example ? exampleSummary(example) : "";
    const context = board(p, { selected: [], hidden: new Set(), solution: example });
    const points = (i: number) => `${(i % n) + 0.5},${Math.floor(i / n) + 0.5}`;
    const overlay =
      tab.key === "links"
        ? edges
            .map(([a, b], i) => {
              if (!set.has(links[i])) return "";
              const off = example && example[edgeOffset(p) + i] !== 1;
              return `<polyline points="${points(a)} ${points(b)}" stroke="#552adc" stroke-width=".12" stroke-linecap="round" ${off ? 'stroke-dasharray=".06 .20"' : ""} opacity=".85" />`;
            })
            .join("")
        : tab.key === "exterior"
          ? ""
          : active()
              .map(
                (i) =>
                  `<rect x="${(i % n) + 0.05}" y="${Math.floor(i / n) + 0.05}" width=".9" height=".9" rx=".1" stroke="#552adc" stroke-width=".07" fill="#8356f6" fill-opacity=".20"/>`,
              )
              .join("");
    const pick =
      first < 0
        ? ""
        : `<circle cx="${(first % n) + 0.5}" cy="${Math.floor(first / n) + 0.5}" r=".32" fill="#5126d4" />`;
    grid.querySelector("svg")!.innerHTML = context + overlay + pick;
    for (const [i, b] of targets.entries()) {
      b.disabled = tab.key === "exterior";
      b.setAttribute("aria-pressed", String(tab.key === "links" ? i === first : set.has(i)));
    }
    here("outside").hidden = tab.key !== "exterior";
    if (tab.key === "exterior")
      here("outside").innerHTML = outside
        .map(
          (i) =>
            `<button data-spot="${i}" aria-pressed="${set.has(i)}">${squareName(n, i)}${example ? " · " + example[variable(p, i)] : ""}</button>`,
        )
        .join("");
    const count = active().length;
    here("total").textContent =
      count + " " + (tab.key === "links" ? (count === 1 ? "link" : "links") : count === 1 ? "cell" : "cells");
    here("hint").textContent =
      tab.key === "links"
        ? first < 0
          ? "Tap both ends of a link to include or remove it."
          : "From " + rc(first, n) + " · Choose the other end or tap again to cancel."
        : tab.key === "exterior"
          ? "Choose outside clues by position."
          : "Tap or drag to include or remove cells.";
    const anchor = active().at(-1);
    const byCell = tab.key !== "links" && tab.key !== "exterior";
    btn("selection").hidden = !fromGrid(tab.key).length;
    for (const id of ["row", "col", "box"]) {
      btn(id).hidden =
        !byCell || (id === "box" && (!!p.chaos || anchor === undefined || p.regions[anchor] < 0));
      btn(id).disabled = anchor === undefined;
    }
    btn("all").disabled = count === tab.all.length;
    btn("clear").disabled = !count;
    btn("undo").disabled = !undo.length;
    here("examples").hidden = !samples.length;
    btn("example").textContent = example ? "Hide example" : "Show example";
    btn("next").hidden = !example || samples.length <= 1;
    btn("next").textContent = "Next " + (sample + 1) + "/" + samples.length;
    for (const [i, b] of here("tabs").querySelectorAll("button").entries()) {
      const t = tabs[i],
        k = marks[t.key]?.length;
      b.textContent = t.label + (k ? " · " + k : "");
      b.setAttribute("aria-pressed", String(tab === t));
    }
  }
  function stop() {
    clearTimeout(timer);
    worker.cancel();
    btn("stop").hidden = true;
  }
  function update() {
    stop();
    here("error").textContent = "";
    samples = [];
    sample = -1;
    first = -1;
    btn("remove").textContent = "Delete group";
    draw();
    const item = resolveScope(p, draft());
    btn("save").disabled = !item;
    const status = here("count");
    status.className = "";
    if (!item) {
      status.textContent = "Choose positions to count";
      return;
    }
    status.textContent = "Counting…";
    btn("stop").hidden = false;
    timer = window.setTimeout(
      () =>
        worker.run<Search>(
          p,
          { op: "count", cap: 100, groups: item.parts },
          (r) => {
            btn("stop").hidden = true;
            status.textContent = r.capped
              ? "More than 100 patterns"
              : r.count === 0
                ? "No solution"
                : r.count === 1
                  ? "Unique pattern"
                  : r.count + " patterns";
            status.className = r.count ? "lab-ok" : "danger";
            samples = r.samples;
            draw();
          },
          (message) => {
            status.textContent = message;
            btn("stop").hidden = true;
          },
        ),
      110,
    );
  }
  list.onchange = () => load(list.value);
  name.oninput = () => {
    here("error").textContent = "";
    btn("remove").textContent = "Delete group";
  };
  host.onclick = (ev) => {
    const el = (ev.target as HTMLElement).closest("button");
    if (!el || el.dataset.cell !== undefined) return;
    if (el.dataset.layer !== undefined) {
      tab = tabs[+el.dataset.layer];
      first = -1;
      draw();
      return;
    }
    if (el.dataset.spot !== undefined) {
      const i = +el.dataset.spot;
      remember();
      toggle(i, !active().includes(i));
      update();
      here("outside").querySelector<HTMLButtonElement>(`[data-spot="${i}"]`)?.focus({ preventScroll: true });
      return;
    }
    const key = el.id.slice(3);
    if (key === "stop") {
      stop();
      here("count").textContent = "Count stopped";
      return;
    }
    if (key === "save") {
      const group = draft();
      if (
        !group.label ||
        saved.some((s) => s.id !== group.id && s.label.toLowerCase() === group.label.toLowerCase()) ||
        [...layers.map((g) => g.label), "All"].some((s) => s.toLowerCase() === group.label.toLowerCase())
      ) {
        here("error").textContent = "Give this group a distinct name.";
        name.focus();
        return;
      }
      if (!resolveScope(p, group)) return;
      const next = current ? saved.map((s) => (s.id === group.id ? group : s)) : [...saved, group];
      save(next, group.id);
      return;
    }
    if (key === "remove" && current) {
      if (el.textContent !== "Confirm delete") {
        el.textContent = "Confirm delete";
        return;
      }
      save(
        saved.filter((s) => s.id !== current?.id),
        initial === current.id ? undefined : initial,
      );
      return;
    }
    if (key === "copy") {
      current = undefined;
      list.value = "";
      name.value = title();
      btn("remove").hidden = btn("copy").hidden = true;
      btn("save").textContent = "Save & use";
      name.select();
      return;
    }
    if (key === "example" || key === "next") {
      sample = key === "next" ? (sample + 1) % samples.length : sample < 0 ? 0 : -1;
      draw();
      return;
    }
    if (key === "undo" && undo.length) {
      const prev = undo.pop()!;
      tab = prev.tab;
      marks = prev.marks;
      update();
      return;
    }
    if (["all", "clear", "selection", "row", "col", "box"].includes(key)) {
      const anchor = active().at(-1)!;
      remember();
      marks[tab.key] =
        key === "all"
          ? [...tab.all]
          : key === "clear"
            ? []
            : key === "selection"
              ? fromGrid(tab.key)
              : cells.filter((i) =>
                  key === "row"
                    ? Math.floor(i / n) === Math.floor(anchor / n)
                    : key === "col"
                      ? i % n === anchor % n
                      : p.regions[i] === p.regions[anchor],
                );
      update();
    }
  };
  load(initial ?? "");
  return stop;
}
