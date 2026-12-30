import {
  type Puzzle,
  type ElementSpec,
  type Kind,
  nameOf,
  physical,
  symbol,
  tools,
  rc,
  ruleGroup,
  groupCells,
  validate,
  minCells,
  ruleFor,
  globals,
} from "./model.js";
import { type Join, branchLabel, comparisons, joins } from "./blocks.js";
import { heading, selectKind, parameterFields, button } from "./ui.js";
import { paintGrid } from "./paint-grid.js";
import { escapeHtml as esc } from "./icons.js";
import { Tasks } from "./session.js";
import type { Search } from "./engine.js";

const simple: Kind[] = [
  "sum",
  "killer",
  "values",
  "thermo",
  "arrow",
  "renban",
  "whispers",
  "palindrome",
  "odd",
  "even",
  "dot",
  "xv",
  "ratio",
  "difference",
  "less",
  "unique",
  "between",
  "slow",
  "zipper",
  "double",
  "regionSum",
  "nabner",
  "modular",
];
const options = (values: Record<string, string>, selected: string) =>
  Object.entries(values)
    .map(([id, label]) => `<option value="${id}" ${id === selected ? "selected" : ""}>${esc(label)}</option>`)
    .join("");
const action = (id: string, title: string, css = "btn") =>
  `<button type="button" class="${css}" data-action="${id}">${title}</button>`;
function fresh(kind: Kind, n: number, cells: number[] = []): ElementSpec {
  const e: ElementSpec = { kind, cells };
  if (kind === "killer" || kind === "sum") e.value = n + 1;
  if (kind === "whispers") e.value = Math.ceil(n / 2);
  if (kind === "values") e.numbers = [1];
  if (kind === "dot" || kind === "difference") e.value = 1;
  if (kind === "ratio") e.value = 2;
  if (kind === "xv") e.value = 10;
  return e;
}

export function choiceEditor(
  host: HTMLElement,
  p: Puzzle,
  original: ElementSpec,
  index: number,
  selection: number[],
  save: (elements: ElementSpec[]) => void,
) {
  const root = original.group
    ? structuredClone(original)
    : ruleGroup("any", [fresh("sum", p.n, selection.length > 1 ? [...selection] : [])]);
  const moved = new Map<ElementSpec, number>();
  let active = root.group!.children[0],
    parent = root,
    nodes: ElementSpec[] = [];
  let timer = 0;
  const tasks = new Tasks();
  const get = (id: string) => host.querySelector<HTMLElement>("#" + id)!;
  const fixed = (e: ElementSpec) =>
    !!e.group ||
    !!e.marks ||
    globals.includes(e.kind) ||
    (["recipe", "shading"].includes(e.kind) && !e.cells.length);
  function summary(e: ElementSpec) {
    if (e.group) return branchLabel(e.group);
    const param =
      e.kind === "values"
        ? e.numbers?.map(symbol).join(", ")
        : e.kind === "dot"
          ? e.value === 2
            ? "black"
            : "white"
          : e.value;
    return [nameOf(e), param].filter((x) => x !== undefined).join(" · ");
  }
  function tree(e: ElementSpec, container: ElementSpec, depth: number): string {
    const number = nodes.push(e) - 1;
    if (e === active) parent = container;
    const detail = e.group
      ? e.group.children.length + (e.group.children.length === 1 ? " rule" : " rules")
      : e.cells.length
        ? e.cells.map((i) => rc(i, p.n)).join(" → ")
        : fixed(e)
          ? "On the grid"
          : "Choose cells";
    return (
      `<button class="node-row ${active === e ? "chosen" : ""}" data-node="${number}" aria-pressed="${active === e}" style="--depth:${Math.min(depth, 5)}">
      <span class="token" style="--tone:${e.color ?? tools[e.kind][2]}">${e.group ? "⋯" : number}</span><span><b>${esc(summary(e))}</b><small>${esc(detail)}</small></span></button>` +
      (e.group?.children.map((child) => tree(child, e, depth + 1)).join("") ?? "")
    );
  }
  function update(e: ElementSpec) {
    if (e.group) {
      for (const child of e.group.children) update(child);
      e.cells = groupCells(e.group.children);
    }
  }
  function documentElements() {
    const skipped = new Set(nodes.map((e) => moved.get(e)));
    const elements = p.elements.flatMap((e, i) => (i === index ? [root] : skipped.has(i) ? [] : [e]));
    if (index < 0) elements.push(root);
    return validate({ ...p, elements }).elements;
  }
  function check() {
    clearTimeout(timer);
    tasks.cancel();
    const status = get("choice-status"),
      apply = get("choice-apply") as HTMLButtonElement;
    apply.disabled = true;
    const release = host.querySelector<HTMLButtonElement>('[data-action="release"]');
    if (release) release.disabled = true;
    status.className = "muted";
    const missing = nodes.find((e) => !e.group && e.cells.length < minCells(e.kind));
    if (missing) {
      status.textContent = `Choose at least ${minCells(missing.kind)} cell${minCells(missing.kind) === 1 ? "" : "s"} for ${nameOf(missing)}.`;
      get("rule-copy").textContent = "";
      return;
    }
    try {
      const elements = documentElements();
      get("rule-copy").textContent = ruleFor(root, p);
      apply.disabled = false;
      if (release) release.disabled = false;
      status.textContent = "Checking puzzle…";
      timer = window.setTimeout(
        () =>
          tasks.run<Search>(
            { ...p, elements },
            { op: "check" },
            (r) => {
              status.textContent =
                r.count > 1 ? "Multiple solutions" : r.count ? "Unique solution" : "No solutions";
              status.className = r.count ? "lab-ok" : "danger";
            },
            (message) => {
              status.textContent = message;
            },
          ),
        150,
      );
    } catch (err) {
      status.textContent = (err as Error).message;
      status.className = "danger";
      get("rule-copy").textContent = "";
    }
  }
  let buttons: HTMLButtonElement[] = [];
  function refresh() {
    update(root);
    nodes = [];
    const treeHost = get("choice-tree");
    const y = treeHost.scrollTop;
    treeHost.innerHTML = tree(root, root, 0);
    treeHost.scrollTop = y;
    buttons.forEach((b, i) => {
      const j = active.cells.indexOf(i);
      b.className = j >= 0 ? "picked" : root.cells.includes(i) ? "other" : "";
      b.innerHTML =
        (p.givens[i] ? symbol(p.givens[i]) : "") +
        (j >= 0 && !fixed(active) ? `<small>${j + 1}</small>` : "");
      b.setAttribute("aria-pressed", String(j >= 0));
      b.disabled = fixed(active);
    });
    check();
  }
  function draw() {
    const group = active.group;
    const focus = host.closest("dialog")?.scrollTop ?? 0;
    const previousY = host.querySelector("#choice-tree")?.scrollTop ?? 0;
    nodes = [];
    tree(root, root, 0);
    const target = group ? active : parent;
    const skip = new Set(nodes.map((e) => moved.get(e)));
    const available = p.elements
      .map((e, i) =>
        i !== index && physical(e.kind) && !skip.has(i)
          ? `<option value="${i}">${esc(summary(e))} ${e.cells.map((c) => rc(c, p.n)).join(" ")}</option>`
          : "",
      )
      .join("");
    const selector = (e: ElementSpec) =>
      `<label>Match<select id="match">${options(joins, e.group!.join)}</select></label>${e.group!.join === "count" ? `<label>Compare<select id="operator">${options(comparisons, e.group!.operator ?? "eq")}</select></label><label>Rules<input type="number" id="threshold" min="0" value="${e.group!.threshold ?? 1}"></label>` : ""}`;
    host.innerHTML =
      heading("Rule group", "dismiss") +
      `<div class="lab-body">
      <section class="lab-controls">
        <div class="lab-line">${selector(target)}</div>
        <small>${target.group!.join === "any" ? "One or more rules may hold, including several at once." : target.group!.join === "one" ? "Exactly one rule must hold." : target === root ? "Applies to the outer group." : "Applies to the selected subgroup."}</small>
        <div id="choice-tree"></div>
        <div class="lab-actions">${action("add", "+ Rule")}${action("nest", "+ Group")}${active !== root ? action("remove", "Remove", "link") : ""}</div>
        ${available ? `<label>Move an existing clue into this group<select id="adopt"><option value="">Choose a drawn clue…</option>${available}</select></label>` : ""}
        <details><summary>Rule text &amp; name</summary>
          <label>Name<input id="group-name" value="${esc(root.label ?? "")}" placeholder="Rule group"></label>
          <label>Optional wording<textarea id="group-text" placeholder="Generate from branches">${esc(root.description ?? "")}</textarea></label>
          <small id="rule-copy"></small>${index >= 0 ? action("release", "Ungroup into separate constraints", "link") : ""}</details>
      </section>
      <section class="lab-board">
        <div class="lab-line">${
          group
            ? `<b>${esc(branchLabel(group))} · ${group.children.length} rule${group.children.length === 1 ? "" : "s"}</b>`
            : simple.includes(active.kind)
              ? `<label>Rule<select id="rule-type">${selectKind(simple, active.kind)}</select></label>${parameterFields(active, p.n)}`
              : `<b>${esc(nameOf(active))}</b>`
        }</div>
        <div class="spread"><small>${fixed(active) ? "Select a branch to edit its cells." : "Tap or drag in order. Tap again to remove."}</small>${!fixed(active) ? action("reset", "Clear", "link") : ""}</div>
        <div class="paint-grid" id="branch-board"></div>
        ${!fixed(active) ? `<div class="lab-actions">${action("reverse", "Reverse", "link")}${action("copy", "Duplicate rule", "link")}</div>` : ""}
      </section>
    </div><div class="lab-foot"><span role="status" id="choice-status"></span>
    ${index >= 0 ? button("remove:" + index, "Delete", "", "link") : ""}<button class="primary" id="choice-apply" data-action="apply">${index < 0 ? "Add group" : "Save group"}</button></div>`;
    host.querySelector("h2")!.insertAdjacentHTML("afterend", action("cells", "Cells ↓", "link lab-jump"));
    get("branch-board")
      .closest("section")!
      .querySelector(".spread")!
      .insertAdjacentHTML("afterbegin", action("tree", "↑ Rules", "link lab-jump"));
    let erase = false;
    buttons = paintGrid(get("branch-board"), p, (i, start) => {
      if (fixed(active)) return;
      const cells = active.cells;
      if (start) erase = cells.includes(i);
      if (erase) active.cells = cells.filter((x) => x !== i);
      else if (!cells.includes(i)) cells.push(i);
      refresh();
    });
    refresh();
    get("choice-tree").scrollTop = previousY;
    const row = host.querySelector<HTMLElement>(".chosen")!;
    const list = get("choice-tree");
    if (
      row.offsetTop < list.scrollTop ||
      row.offsetTop + row.clientHeight > list.scrollTop + list.clientHeight
    )
      list.scrollTop = row.offsetTop;
    host.closest("dialog")!.scrollTop = focus;
  }
  function insert(next: ElementSpec) {
    const into = active.group ? active : parent;
    const children = into.group!.children;
    if (moved.has(next) && !fixed(active) && !active.cells.length)
      children.splice(children.indexOf(active), 1);
    children.push(next);
    active = next.group && !moved.has(next) ? next.group.children[0] : next;
  }
  host.onclick = (ev) => {
    const b = (ev.target as Element).closest("button");
    if (!b) return;
    if (b.dataset.node !== undefined) active = nodes[Number(b.dataset.node)];
    else
      switch (b.dataset.action) {
        case "cells":
          host.querySelector(".lab-board")!.scrollIntoView({ block: "start" });
          return;
        case "tree":
          host.closest("dialog")!.scrollTop = 0;
          return;
        case "apply":
          save(documentElements());
          return;
        case "release": {
          const elements = documentElements();
          try {
            save(
              validate({ ...p, elements: elements.flatMap((e) => (e === root ? root.group!.children : [e])) })
                .elements,
            );
          } catch (err) {
            get("choice-status").textContent = (err as Error).message;
          }
          return;
        }
        case "add":
          insert(fresh("thermo", p.n));
          break;
        case "nest":
          insert(ruleGroup("all", [fresh("sum", p.n)]));
          break;
        case "copy":
          insert(structuredClone(active));
          break;
        case "remove":
          parent.group!.children = parent.group!.children.filter((e) => e !== active);
          active = parent;
          break;
        case "reverse":
          active.cells.reverse();
          refresh();
          return;
        case "reset":
          active.cells = [];
          refresh();
          return;
        default:
          return;
      }
    draw();
  };
  host.oninput = (ev) => {
    const el = ev.target as HTMLInputElement;
    const g = active.group ?? parent.group!;
    switch (el.id) {
      case "adopt": {
        if (!el.value) return;
        const i = Number(el.value);
        const next = structuredClone(p.elements[i]);
        moved.set(next, i);
        insert(next);
        draw();
        return;
      }
      case "match":
        g.join = el.value as Join["join"];
        draw();
        return;
      case "operator":
        g.operator = el.value as Join["operator"];
        break;
      case "threshold":
        g.threshold = el.valueAsNumber;
        break;
      case "group-name":
        root.label = el.value;
        break;
      case "group-text":
        root.description = el.value;
        break;
      case "rule-type": {
        const next = fresh(el.value as Kind, p.n, active.cells);
        parent.group!.children[parent.group!.children.indexOf(active)] = next;
        if (moved.has(active)) moved.set(next, moved.get(active)!);
        active = next;
        draw();
        return;
      }
      case "value":
        active.value = el.value === "" ? NaN : Number(el.value);
        break;
      case "numbers":
        active.numbers = el.value.split(",").map(Number);
        break;
      default:
        return;
    }
    refresh();
  };
  draw();
  return () => {
    clearTimeout(timer);
    tasks.cancel();
  };
}
