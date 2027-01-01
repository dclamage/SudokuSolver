import { sharesParameters } from "./link-parameters.js";
import { arithmeticLabel } from "./tomtom.js";
import { editedElements } from "./undecided.js";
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
  canSharePath,
  bindPath,
  leaves,
  ambiguousLine,
  groupCells,
  validate,
  minCells,
  defaultGap,
  ruleFor,
  globals,
} from "./model.js";
import { edgeGesture } from "./edge-gesture.js";
import { toggleEdge, edgeKey } from "./recipe.js";
import { latest, readLibrary, instantiate } from "./library.js";
import { type Join, branchLabel, comparisons, joins } from "./blocks.js";
import { groupNotice } from "./branch-truth.js";
import { heading, selectKind, parameterFields, button } from "./ui.js";
import { clueOverlay } from "./board.js";
import type { CombinationReport } from "./branch-analysis.js";
import { paintGrid } from "./paint-grid.js";
import { escapeHtml as esc } from "./icons.js";
import { Tasks } from "./session.js";
import type { Search } from "./engine.js";

const simple: Kind[] = [
  "sum",
  "killer",
  "tomtom",
  "rellik",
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
  "lockout",
  "lunchbox",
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
  if (kind === "killer" || kind === "tomtom" || kind === "rellik" || kind === "sum") e.value = n + 1;
  if (kind === "lunchbox") e.value = 0;
  if (kind === "whispers" || kind === "lockout") e.value = defaultGap(kind, n);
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
  save: (elements: ElementSpec[], repeat?: ElementSpec) => void,
) {
  const root = original.group
    ? structuredClone(original)
    : ruleGroup("any", [fresh("sum", p.n, selection.length > 1 ? [...selection] : [])]);
  let saved: ReturnType<typeof latest> = [];
  try {
    saved = latest(readLibrary(), p.n);
  } catch {
    /* Local storage may be unavailable. */
  }
  const adjustable = new WeakMap<ElementSpec, Map<string, ElementSpec[]>>();
  const moved = new Map<ElementSpec, number>();
  let active = root.group!.children[0],
    parent = root,
    nodes: ElementSpec[] = [];
  let timer = 0;
  const tasks = new Tasks(),
    analysis = new Tasks();
  let report: CombinationReport | undefined;
  let witness: number[] | undefined;
  let showCases = false;
  const get = (id: string) => host.querySelector<HTMLElement>("#" + id)!;
  const fixed = (e: ElementSpec) =>
    !!e.group ||
    !!e.linked ||
    !!e.marks ||
    globals.includes(e.kind) ||
    (["recipe", "shading"].includes(e.kind) && !e.cells.length);
  function summary(e: ElementSpec) {
    if (e.library) return e.library.name + " · v" + e.library.revision;
    if (e.group) return branchLabel(e.group);
    if (e.kind === "tomtom") return nameOf(e) + " · " + arithmeticLabel(e);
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
      : e.marks
        ? e.marks.length + (e.marks.length === 1 ? " marked edge" : " marked edges")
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
      if (e.group.shared) {
        const branches = leaves(e.group.children);
        const path = branches.includes(active) ? active.cells : (branches[0]?.cells ?? []);
        bindPath(e, path);
      }
      e.cells = groupCells(e.group.children);
    }
  }
  function documentElements() {
    const skipped = new Set(nodes.map((e) => moved.get(e)));
    const elements = p.elements.flatMap((e, i) => (i === index ? [root] : skipped.has(i) ? [] : [e]));
    if (index < 0) elements.push(root);
    return validate(editedElements(p, elements)).elements;
  }
  function view() {
    const wrap = get("branch-board");
    wrap.classList.toggle("shared", !!root.group!.shared);
    wrap.querySelector(".paint-context")?.remove();
    const rest = p.elements.filter((_, i) => i !== index && !nodes.some((x) => moved.get(x) === i));
    if (root.group!.shared) rest.push(root);
    else if (active.marks) rest.push(active);
    wrap.insertAdjacentHTML("beforeend", clueOverlay({ ...p, elements: rest }, witness));
    buttons.forEach((b, i) => {
      const pos = active.cells.indexOf(i);
      const value = p.givens[i] || witness?.[i] || 0;
      b.innerHTML =
        symbol(value) + (pos >= 0 && !fixed(active) && !witness ? `<small>${pos + 1}</small>` : "");
      b.classList.toggle("given", !!p.givens[i]);
    });
  }
  function probe(elements: ElementSpec[]) {
    analysis.cancel();
    const host = get("choice-results");
    if (!showCases || root.group!.children.length > 5 || root.group!.children.length < 2) return;
    host.textContent = "Checking combinations…";
    analysis.run<CombinationReport>(
      editedElements(p, elements),
      { op: "branches", index: elements.indexOf(root), cap: 500 },
      (r) => {
        report = r;
        const children = root.group!.children;
        host.innerHTML =
          `<small>${r.capped ? "> " : ""}${r.total} public solution${r.total === 1 && !r.capped ? "" : "s"} · up to 500 per case</small>` +
          (r.shared ? "<small class='case-help'>One grid can appear in several cases under different shared values. The total counts it once.</small>" : "") +
          r.combinations
            .map((row, i) => {
              const names = children.filter((_, j) => row.mask & (1 << j)).map(summary);
              const label = !names.length
                ? "None"
                : children.length === 2
                  ? names.length === 2
                    ? "Both"
                    : names[0] + " only"
                  : names.join(" + ");
              const count = row.incomplete
                ? row.count
                  ? "≥ " + row.count
                  : "Unknown"
                : row.capped
                  ? "> " + row.count
                  : row.count;
              return `<button class="spread" data-case="${i}" ${row.example.length ? "" : "disabled"}><span>${esc(label)}</span><b>${count}</b></button>`;
            })
            .join("") +
          `<small>Choose a case for an example. Unknown means the proof budget ran out.</small>`;
      },
      (msg) => {
        host.textContent = msg;
      },
    );
  }
  function check() {
    clearTimeout(timer);
    tasks.cancel();
    report = undefined;
    analysis.cancel();
    get("choice-results").textContent = "";
    get("case-keys").hidden = true;
    const status = get("choice-status"),
      apply = get("choice-apply") as HTMLButtonElement;
    apply.disabled = true;
    const repeat = host.querySelector<HTMLButtonElement>('[data-action="repeat"]');
    if (repeat) repeat.disabled = true;
    get("cross-warning").textContent = "";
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
      get("cross-warning").textContent = groupNotice(p, root.group!);
      get("rule-copy").textContent = ruleFor(root, p);
      apply.disabled = false;
      if (repeat) repeat.disabled = false;
      if (release) release.disabled = false;
      status.textContent = "Checking puzzle…";
      timer = window.setTimeout(() => {
        probe(elements);
        tasks.run<Search>(
          editedElements(p, elements),
          { op: "check" },
          (r) => {
            status.textContent =
              r.count > 1 ? "Multiple solutions" : r.count ? "Unique solution" : "No solutions";
            status.className = r.count ? "lab-ok" : "danger";
          },
          (message) => {
            status.textContent = message;
          },
        );
      }, 150);
    } catch (err) {
      status.textContent = (err as Error).message;
      status.className = "danger";
      get("rule-copy").textContent = "";
    }
  }
  let buttons: HTMLButtonElement[] = [];
  function refresh() {
    witness = undefined;
    update(root);
    nodes = [];
    const treeHost = get("choice-tree");
    const y = treeHost.scrollTop;
    treeHost.innerHTML = tree(root, root, 0);
    treeHost.scrollTop = y;
    buttons.forEach((b, i) => {
      const j = active.cells.indexOf(i);
      b.className = j >= 0 ? "picked" : root.cells.includes(i) ? "other" : "";

      b.setAttribute("aria-pressed", String(j >= 0));
      b.disabled = fixed(active) && !active.marks;
    });
    view();
    check();
  }
  function draw() {
    const group = active.group;
    const focus = host.closest("dialog")?.scrollTop ?? 0;
    const previousY = host.querySelector("#choice-tree")?.scrollTop ?? 0;
    nodes = [];
    tree(root, root, 0);
    const target = group ? active : parent;
    const shared = root.group!.shared;
    const inputs = [...(adjustable.get(active) ?? [])].filter(([, refs]) =>
      refs.every((e) => nodes.includes(e)),
    );

    const rsl = leaves([root]).filter((e) => e.kind === "regionSum");
    const branches = root.group!.children.length;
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
        ${index < 0 && root.group!.children.length === 1 && !root.group!.children[0].cells.length ? action("ambiguous", "Region Sum or Renban", "btn") : ""}
        <div class="lab-line">${selector(target)}</div>
        <div class="choice-options">
        <label><input id="share-line" type="checkbox" ${shared ? "checked" : ""} ${canSharePath(root) ? "" : "disabled"}> One shared line</label>
        ${shared ? `<label>Color <input id="shared-color" type="color" value="${root.color ?? tools.group[2]}"></label><label>Width <input id="shared-width" type="number" min="1" max="48" value="${root.width ?? 11}"></label>` : ""}
        ${rsl.length ? `<label><input id="cross-regions" type="checkbox" ${rsl.every((e) => e.crossRegions) ? "checked" : ""}> Require a crossing for Region Sum</label>` : ""}
        </div><small id="cross-warning"></small>
        <small>${target.group!.join === "any" ? "One or more rules may hold, including several at once." : target.group!.join === "one" ? "Exactly one rule must hold." : target === root ? "Applies to the outer group." : "Applies to the selected subgroup."}</small>
        ${sharesParameters(root) ? "<small>Branches use the same value for each shared name. Choose a case to see the values that worked.</small>" : ""}
        <div id="choice-tree"></div>
        <div class="lab-actions">${action("add", "+ Rule")}${action("nest", "+ Group")}${active !== root ? action("remove", "Remove", "link") : ""}</div>
        ${branches >= 2 && branches <= 5 ? action("cases", showCases ? "Hide combinations" : "Check combinations", "link") : ""}
        <div id="choice-results"></div>
        ${saved.length ? `<label>Insert a saved rule<select id="insert-rule"><option value="">Choose a definition…</option>${saved.map((d, i) => `<option value="${i}">${esc(d.name)} · v${d.revision}</option>`).join("")}</select></label>` : ""}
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
        ${inputs.map(([name, refs], i) => `<label>${esc(name)}<input type="number" data-linked="${i}" min="0" max="${p.n ** 3}" value="${refs.every((e) => e.value === refs[0].value) ? refs[0].value : ""}" placeholder="Mixed"></label>`).join("")}
        <div class="spread"><small>${active.marks ? "Tap an edge or drag through adjacent cells to place marks." : fixed(active) ? "Select a branch to edit its cells." : "Tap or drag in order. Tap again to remove."}</small>${!fixed(active) || active.marks ? action("reset", "Clear", "link") : ""}</div>
        <small id="case-keys" hidden></small>
        <div class="paint-grid" id="branch-board"></div>
        ${!fixed(active) ? `<div class="lab-actions">${action("reverse", "Reverse", "link")}${action("copy", "Duplicate rule", "link")}</div>` : ""}
      </section>
    </div><div class="lab-foot"><span role="status" id="choice-status"></span>
    ${index >= 0 ? button("remove:" + index, "Delete", "", "link") : ""}${shared ? action("repeat", "Save & draw more", "btn") : ""}<button class="primary" id="choice-apply" data-action="apply">${index < 0 ? "Add group" : "Save group"}</button></div>`;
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
    if (active.marks)
      edgeGesture(
        get("branch-board"),
        p.n,
        () => true,
        () => {},
        ([a, b], start) => {
          const marks = active.marks!;
          const exists = marks.some(([x, y]) => edgeKey(x, y) === edgeKey(a, b));
          if (start) erase = exists;
          if (erase === exists) toggleEdge(marks, [a, b]);
          refresh();
        },
        (i) => buttons.forEach((b, j) => b.classList.toggle("picked", i === j)),
      );
    host.querySelectorAll<HTMLInputElement>("[data-linked]").forEach((el, i) => {
      el.oninput = () => {
        for (const e of inputs[i][1]) e.value = el.valueAsNumber;
        refresh();
      };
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
    if ((moved.has(next) || next.library) && !fixed(active) && !active.cells.length)
      children.splice(children.indexOf(active), 1);
    if (root.group!.shared) {
      if (canSharePath(next)) bindPath(next, root.cells);
      else root.group!.shared = false;
    }
    children.push(next);
    active = next.group && !moved.has(next) && !next.library ? next.group.children[0] : next;
  }
  host.onclick = (ev) => {
    const b = (ev.target as Element).closest("button");
    if (!b) return;
    if (b.dataset.case !== undefined) {
      const row = report?.combinations[+b.dataset.case];
      witness = row?.example === witness ? undefined : row?.example;
      const keys = get("case-keys");
      keys.hidden = !witness || !row?.readings;
      keys.textContent = keys.hidden ? "" : "One matching assignment · " + row?.readings;
      for (const button of host.querySelectorAll("[data-case]"))
        button.setAttribute("aria-pressed", String(b === button && !!witness));
      view();
      if (matchMedia("(max-width:720px)").matches) get("branch-board").scrollIntoView({ block: "center" });
      return;
    }
    if (b.dataset.node !== undefined) active = nodes[Number(b.dataset.node)];
    else
      switch (b.dataset.action) {
        case "cells":
          host.querySelector(".lab-board")!.scrollIntoView({ block: "start" });
          return;
        case "tree":
          host.closest("dialog")!.scrollTop = 0;
          return;
        case "cases":
          showCases = !showCases;
          b.textContent = showCases ? "Hide combinations" : "Check combinations";
          if (showCases) {
            try {
              probe(documentElements());
            } catch {
              check();
            }
          } else {
            analysis.cancel();
            witness = undefined;
            get("case-keys").hidden = true;
            view();
            get("choice-results").textContent = "";
          }
          return;
        case "ambiguous":
          Object.assign(root, ambiguousLine());
          active = root.group!.children[0];
          break;
        case "repeat":
          save(documentElements(), root);
          return;
        case "apply":
          save(documentElements());
          return;
        case "release": {
          const elements = documentElements();
          try {
            save(
              validate(editedElements(p, elements.flatMap((e) => (e === root ? root.group!.children : [e]))))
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
          if (active.marks) {
            active.marks = [];
            break;
          }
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
      case "share-line":
        root.group!.shared = el.checked;
        if (el.checked) bindPath(root, active.group ? (leaves([root])[0]?.cells ?? []) : active.cells);
        draw();
        return;
      case "shared-color":
        root.color = el.value;
        break;
      case "shared-width":
        root.width = el.valueAsNumber;
        break;
      case "cross-regions":
        for (const e of leaves([root])) if (e.kind === "regionSum") e.crossRegions = el.checked;
        break;
      case "insert-rule": {
        if (el.value === "") return;
        const definition = saved[+el.value];
        const next = instantiate(definition);
        if (next.group && definition.parameters.length) {
          const refs = leaves([next]),
            links = new Map<string, ElementSpec[]>();
          for (const { leaf, name } of definition.parameters)
            links.set(name, [...(links.get(name) ?? []), refs[leaf]]);
          adjustable.set(next, links);
        }
        if (
          !fixed(active) &&
          active.cells.length &&
          (next.group?.shared || (!next.group && canSharePath(next)))
        )
          bindPath(next, active.cells);
        insert(next);
        draw();
        return;
      }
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
      case "operation":
        active.operation = (el.value || undefined) as ElementSpec["operation"];
        break;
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
    analysis.cancel();
  };
}
