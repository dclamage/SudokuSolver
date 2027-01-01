import { type ElementSpec, type Puzzle, range, rc, validate } from "./model.js";
import { escapeHtml as esc } from "./icons.js";
import { button, heading } from "./ui.js";
import { examples, preset, type Example } from "./recipe-presets.js";
import { recipePreview, type Preview } from "./recipe-preview.js";
import { gridPicker, pickCut } from "./segment-editor.js";
import {
  type Recipe,
  type PairRecipe,
  amounts,
  comparisons,
  calculations,
  shapes,
  splits,
  indexedTests,
  lookups,
  scopes,
  moves,
  edgeKey,
  pairTable,
  describeRecipe,
  isStamp,
  isGlobal,
  isSumLine,
  needsDots,
  needsValue,
  outsideRecipe,
  validateRecipe,
} from "./recipe.js";

function choices(key: string, title: string, options: Record<string, string>, current: string | number) {
  return `<label>${title}<select data-field="${key}">${Object.entries(options)
    .map(([k, v]) => `<option value="${k}" ${String(current) === k ? "selected" : ""}>${esc(v)}</option>`)
    .join("")}</select></label>`;
}
function field(key: string, title: string, val: string | number, max = 80, min = 0) {
  return `<label>${title}<input data-field="${key}" ${typeof val === "number" ? `type="number" min="${min}" max="${max}" required` : `maxlength="${max}"`} value="${esc(val)}" spellcheck="false"></label>`;
}
function check(key: string, title: string, on: boolean) {
  return `<label class="flex"><input type="checkbox" data-field="${key}" ${on ? "checked" : ""}>${title}</label>`;
}
const action = (k: string, title: string, css = "btn") =>
  `<button type="button" class="${css}" data-rb="${k}">${title}</button>`;
const two = (a: string, b: string) => `<div class="rb-two">${a + b}</div>`;
const numList = (n: number) => Object.fromEntries(range(n).map((i) => [i + 1, String(i + 1)]));
function conditions(r: Extract<Recipe, { type: "neighbors" | "pair" }>, n: number) {
  return (
    two(
      choices("trigger", "When the cell is", { 0: "Any digit", ...numList(n) }, r.trigger),
      choices("amount", "Require", amounts, r.amount),
    ) +
    (["exact", "min", "max"].includes(r.amount) ? field("count", "Number of matches", r.count, n * n) : "")
  );
}
function moveFields(r: PairRecipe, n: number) {
  return (
    choices("move", "Related cells", moves, r.move) +
    (r.move === "offset" || r.move === "leap"
      ? two(field("x", "Right", r.x, n - 1, 1 - n), field("y", "Down", r.y, n - 1, 1 - n))
      : r.move === "distance"
        ? field("x", "Distance", r.x, 2 * n - 2, 1)
        : "") +
    conditions(r, n) +
    `<small>Global rules have no grid symbol. ${r.move === "taxi" ? "Distance equals the anchor digit." : r.move === "leap" ? "All rotations and reflections are included." : ""}</small>`
  );
}
function pairFields(e: ElementSpec, r: PairRecipe, n: number, existing: boolean) {
  return (
    (!existing ? choices("scope", "Apply to", scopes, r.scope) : `<b>${scopes[r.scope]}</b>`) +
    (r.scope === "global" ? moveFields(r, n) : "") +
    field("formula", "Pair test · a ≤ b", r.formula, 160) +
    `<div class="flex wrap">${action("diff", "Gap 1")}${action("ratio", "Ratio 2")}${action("sum", "Sum 10")}${action("all", "All")}${action("none", "None")}</div>
 <small>Use a, b, grid size n, integer arithmetic, comparisons, &amp;&amp; and ||.</small>
 <div id="rb-edits"></div>` +
    (r.scope === "edge"
      ? choices(
          "mark",
          "Border symbol",
          { solid: "● Filled dot", hollow: "○ Open dot", square: "■ Square", text: "Custom character" },
          r.mark,
        ) +
        (r.mark === "text" ? field("glyph", "Character", r.glyph, 4) : "") +
        check("negative", "All are given", r.negative) +
        (r.negative
          ? choices(
              "area",
              "Forbid on unmarked edges",
              {
                all: "All orthogonal",
                inside: "Inside each region",
                across: "Across regions",
                ...(n === 9 ? { ring: "3×3 perimeter rings" } : {}),
              },
              r.area,
            )
          : "") +
        field("family", "Shared mark family (optional)", r.family, 40) +
        `<small>${e.marks?.length ?? 0} marks. Give other custom symbols the same family name to let them cover these edges.</small>`
      : "")
  );
}
function settings(e: ElementSpec, n: number, existing: boolean) {
  const r = e.recipe!;
  switch (r.type) {
    case "neighbors": {
      const rows = r.tests.map(
        (t, j) =>
          `<div class="rb-offset">${field(j + ".x", "Right", t.x, n - 1, 1 - n)}${field(j + ".y", "Down", t.y, n - 1, 1 - n)}${choices(j + ".digit", "Equals", numList(n), t.digit)}${r.tests.length > 1 ? action("drop" + j, "×", "btn rb-remove") : ""}</div>`,
      );
      return (
        conditions(r, n) +
        `<small>Use negative offsets for left or above. Off-grid tests fail.</small>` +
        rows.join("") +
        (r.tests.length < Math.min(n * n - 1, 32) ? action("add", "+ Add neighbor") : "")
      );
    }
    case "pair":
      return pairFields(e, r, n, existing);
    case "groups": {
      const own = ["renban", "nabner"].includes(r.calc);
      const draw = isSumLine(r) ? shapes : Object.fromEntries(Object.entries(shapes).filter(([k]) => k !== "loop"));
      return (
        two(choices("shape", "Draw as", draw, r.shape), choices("split", "Group by", splits, r.split)) +
        (r.split === "window" ? field("span", "Cells per window", r.span, n * n, 1) : "") +
        choices("calc", "Calculate", calculations, r.calc) +
        (!own && r.split !== "whole" && r.calc !== "product"
          ? choices("compare", "Require", comparisons, r.compare)
          : "") +
        (r.shape === "loop"
          ? "<small>A segment may cross the join. Test a sequence below to see where the breaks could go.</small>"
          : r.split === "infer"
          ? "<small>Cover the line once with contiguous nonempty groups. Adjacent comparisons need at least two groups.</small>"
          : "") +
        check("distinct", "No repeats across the whole selection", r.distinct)
      );
    }
    case "index":
      return (
        choices("lookup", "For each digit d, read", lookups, r.lookup) +
        choices("test", "Require", indexedTests, r.test) +
        check("sourceSum", "Source sum equals the clue", r.sourceSum) +
        check("distinct", "No repeats in the source cells", r.distinct) +
        "<small>Reading order starts at 1. Referenced values may repeat unless another rule forbids it.</small>"
      );
  }
}

export function recipeEditor(
  root: HTMLElement,
  p: Puzzle,
  initial: ElementSpec,
  index: number,
  save: (next: ElementSpec) => void,
  returnToRule?: () => void,
) {
  const n = p.n;
  let e = structuredClone(initial),
    key = (Object.keys(examples) as Example[]).find((k) => examples[k] === initial.label) ?? "",
    t: Preview;
  const existing = index >= 0 || !!e.cells.length;
  function sample() {
    t = {
      anchor: e.cells[0] ?? Math.floor((n * n) / 2),
      digit: Math.ceil(n / 2),
      first: 2,
      second: 4,
      graph: false,
      sample: needsDots(e.recipe) ? (n >= 9 ? "95|186|3427" : "12|4") : n >= 9 ? "46283791" : "1234",
      neighborDigits: [],
    };
    if (e.recipe?.type === "neighbors") t.neighborDigits = e.recipe.tests.map((v) => v.digit);
  }
  sample();
  const el = (id: string) => root.querySelector<HTMLElement>("#rb-" + id)!;
  function update() {
    const r = e.recipe!;
    const pane = el("preview");
    const focused = root.ownerDocument.activeElement as HTMLInputElement | null;
    const sampleInput = focused?.dataset.test === "sample";
    const start = sampleInput ? focused.selectionStart : 0;
    const end = sampleInput ? focused.selectionEnd : 0;
    try {
      if (r.type === "pair") {
        el("edits").innerHTML = r.overrides.length
          ? `<div class="rb-exceptions">${r.overrides.map((k) => (k < 0 ? "−" : "+") + Math.floor(Math.abs(k) / 256) + "–" + (Math.abs(k) % 256)).join(", ")} ${action("reset", "Clear exceptions", "link")}</div>`
          : "";
      }
      pane.innerHTML = recipePreview(p, e, t);
      el("sentence").textContent = describeRecipe(e);
      el("error").textContent = "";
    } catch (err) {
      pane.innerHTML = "";
      el("error").textContent = (err as Error).message;
    }
    if (sampleInput) {
      const input = pane.querySelector<HTMLInputElement>("input");
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(start, end);
    }
  }
  function render() {
    const r = e.recipe!,
      stamp = isStamp(r),
      global = isGlobal(r);
    if (needsDots(r)) e.cuts ??= [];
    else delete e.cuts;
    if (stamp) e.marks ??= [];
    else delete e.marks;
    if (!needsValue(r)) delete e.value;
    else e.value ??= n;
    const draw = stamp
      ? "Place marks"
      : global
        ? "Apply globally"
        : (r.type === "index" && r.lookup !== "path") || (r.type === "groups" && r.shape === "cage")
          ? "Paint cage"
          : outsideRecipe(r)
            ? "Place clue"
            : "Draw rule";
    const line =
      (r.type === "pair" && r.scope === "line") ||
      (r.type === "groups" && (r.shape === "line" || r.shape === "loop")) ||
      (r.type === "index" && r.lookup === "path");
    root.innerHTML =
      heading("Rule builder", "dismiss").replace(
        "</h2>",
        "</h2>" + action("jump", isStamp(r) ? "Graph ↓" : "Test ↓", "rb-jump link"),
      ) +
      `<div class="rb-body">
 <section class="rb-controls">
 ${existing ? "" : choices("example", "Start from", { "": "Choose a preset…", ...examples }, key)}
 ${field("label", "Rule name", e.label ?? "")}
 ${settings(e, n, existing)}
 ${needsValue(r) ? field("value", r.type === "groups" && r.compare === "gap" ? "Absolute difference" : r.type === "groups" && r.compare === "rise" ? "Increase by" : "Clue", e.value!, n ** 3) : ""}
 ${global ? "" : two(`<label>Color<input type="color" data-field="color" value="${esc(e.color)}"></label>`, line ? field("width", "Width", e.width ?? 11, 48, 1) : "")}
 </section>
 <section class="rb-inspect">
 <div class="spread"><h3>Test rule</h3>${action("top", "Edit ↑", "rb-jump link")}${r.type === "pair" && r.scope === "global" ? action("graph", t.graph ? "View grid" : "Edit graph", "link") : ""}</div>
 <div id="rb-preview"></div>
 <div id="rb-sentence"></div>
 <details ${e.description ? "open" : ""}><summary>Custom rules text</summary><label>Override generated text<textarea data-field="description" maxlength="1600">${esc(e.description ?? "")}</textarea></label></details>
 </section></div>
 ${e.cells.length && needsDots(r) ? `<div class="stack" id="rb-dots">${gridPicker(p, e.cells, e.cuts!, e.color!, true)}</div>` : ""}
 <div class="rb-foot"><p id="rb-error" role="alert" class="danger"></p><div class="spread">
 ${returnToRule ? action("back","Cancel") : index >= 0 ? button("remove:" + index, "Delete", "trash", "btn danger") : button("dismiss", "Cancel")}
 ${action("save", returnToRule ? "Use changes" : index >= 0 ? "Save changes" : e.cells.length ? "Add to grid" : draw, "primary")}</div></div>`;
    update();
  }
  function prepare() {
    const invalid = root.querySelector<HTMLInputElement>("input:invalid");
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    e.label = e.label?.trim();
    e.description = e.description?.trim();
    const r = e.recipe!;
    if (r.type === "pair") r.family = r.family.trim();
    if (isStamp(r) && p.elements.some((o, i) => i !== index && isStamp(o.recipe) && o.label === e.label))
      throw Error("Choose a different rule name for each set of marks.");
    if (existing || isGlobal(r) || isStamp(r)) validate({ ...p, undecided: undefined, elements: [e] });
    else {
      const len =
        r.type === "groups" && r.shape === "loop"
          ? 3
          : r.type === "groups" && r.shape === "ray"
          ? n
          : r.type === "groups" && r.split === "window"
            ? Math.max(2, r.span + (r.compare === "target" ? 0 : 1))
            : 2;
      if (len > n * n) throw Error("Choose a shorter window.");
      validateRecipe({ ...e, cells: range(len), cuts: needsDots(r) ? [1] : undefined }, n);
    }
    save(e);
  }
  root.oninput = (event) => {
    const input = event.target as HTMLInputElement;
    const { field: k, test } = input.dataset;
    const r = e.recipe!;
    if (test) {
      if (test === "sample") t.sample = input.value;
      else if (test.startsWith("neighbor")) t.neighborDigits[+test.slice(8)] = +input.value;
      else if (test === "digit" || test === "first" || test === "second") t[test] = +input.value;
      update();
      return;
    }
    if (!k) return;
    if (k === "example") {
      if (input.value) {
        key = input.value;
        e = preset(key as Example, n);
        sample();
        render();
      }
      return;
    }
    if (k.includes(".") && r.type === "neighbors") {
      const [j, prop] = k.split(".");
      Object.assign(r.tests[+j], { [prop]: +input.value });
      if (prop === "digit") t.neighborDigits[+j] = +input.value;
    } else {
      const target = ["label", "color", "value", "description", "width"].includes(k) ? e : r;
      const v =
        input.type === "checkbox"
          ? input.checked
          : input.type === "number"
            ? input.valueAsNumber
            : k === "trigger"
              ? Number(input.value)
              : input.value;
      Object.assign(target, { [k]: v });
    }
    if (input.tagName === "SELECT" || input.type === "checkbox") {
      if (r.type === "groups") {
        if (r.split === "whole" || ["renban", "nabner", "product"].includes(r.calc)) r.compare = "target";
        if (r.split === "infer" && ["renban", "nabner"].includes(r.calc)) r.split = "window";
        if (r.split === "dots" && r.shape !== "line") {
          if (k === "shape") r.split = "whole";
          else r.shape = "line";
        }
        if (r.shape === "loop" && !isSumLine(r)) r.shape = "line";
        if (k === "split") t.sample = r.split === "dots" ? "12|4" : t.sample.replaceAll("|", "");
      }
      if (r.type === "index" && r.test === "self" && r.lookup !== "path") {
        if (k === "test") r.lookup = "path";
        else r.test = "sum";
      }
      if (r.type === "pair" && k === "scope") {
        t.graph = false;
        t.pending = false;
      }
      if (
        r.type === "pair" &&
        k === "move" &&
        (r.move === "leap" || r.move === "offset" || r.move === "distance")
      )
        r.x = 2;
      render();
      root.querySelector<HTMLElement>('[data-field="' + k + '"]')?.focus({ preventScroll: true });
    } else update();
  };
  root.onclick = (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.dataset.do) return;
    const { rb: cmd, node, anchor, cut } = b.dataset,
      r = e.recipe!;
    try {
      if (cmd === "jump" || cmd === "top") {
        root
          .querySelector(cmd === "jump" ? ".rb-inspect" : ".panel-heading")
          ?.scrollIntoView({ block: "start" });
        return;
      }
      if (cmd === "back" && returnToRule) return returnToRule();
      if (cmd === "save") {
        prepare();
        return;
      }
      if (anchor !== undefined) {
        t.anchor = +anchor;
        update();
        root.querySelector<HTMLElement>('[data-anchor="' + anchor + '"]')?.focus({ preventScroll: true });
        return;
      }
      if (cut) {
        e.cuts = pickCut(cut, e.cuts ?? [], e.cells, p);
        render();
        return;
      }
      if (r.type === "pair") {
        if (node) {
          if (!t.pending) {
            t.first = +node;
            t.pending = true;
          } else {
            t.second = +node;
            const k = edgeKey(t.first, t.second),
              on = pairTable(r, n)[t.first - 1] & (1 << (t.second - 1));
            r.overrides = r.overrides.filter((x) => Math.abs(x) !== k);
            const before = pairTable(r, n, true)[t.first - 1] & (1 << (t.second - 1));
            if (!!before === !!on) r.overrides.push(on ? -k : k);
            t.pending = false;
          }
          update();
          root.querySelector<HTMLElement>('[data-node="' + node + '"]')?.focus({ preventScroll: true });
          return;
        }
        if (cmd === "graph") t.graph = !t.graph;
        else if (cmd === "reset") r.overrides = [];
        else {
          const formulas: Record<string, string> = {
            sum: "a+b == 10",
            diff: "b-a == 1",
            ratio: "b == 2*a",
            all: "1",
            none: "0",
          };
          if (cmd && Object.hasOwn(formulas, cmd)) {
            r.formula = formulas[cmd];
            r.overrides = [];
            t.pending = false;
          }
        }
      } else if (r.type === "neighbors" && cmd) {
        if (cmd === "add") {
          const choices = range((n * 2 - 1) ** 2)
            .map((i) => ({ x: (i % (2 * n - 1)) - n + 1, y: Math.floor(i / (2 * n - 1)) - n + 1 }))
            .sort((a, b) => a.x * a.x + a.y * a.y - b.x * b.x - b.y * b.y);
          const next = choices.find((t) => (t.x || t.y) && !r.tests.some((o) => o.x === t.x && o.y === t.y));
          if (next) {
            r.tests.push({ ...next, digit: 1 });
            t.neighborDigits.push(1);
          }
        } else if (cmd.startsWith("drop")) {
          r.tests.splice(+cmd.slice(4), 1);
          t.neighborDigits.splice(+cmd.slice(4), 1);
        }
      }
      render();
    } catch (err) {
      el("error").textContent = (err as Error).message;
    }
  };
  render();
}

// Repeated placements only need the clue or the break positions.
export function placeRecipe(
  root: HTMLElement,
  p: Puzzle,
  initial: ElementSpec,
  save: (next: ElementSpec) => void,
) {
  const e = structuredClone(initial),
    r = e.recipe!;
  const dots = needsDots(r);
  if (dots) e.cuts = e.cuts?.filter((i) => i < e.cells.length) ?? [];
  const ask = needsValue(r) && !dots;
  root.innerHTML =
    heading(e.label!, "dismiss") +
    `<div class="stack">
 <div id="placed-cells" class="stack"></div>
 ${dots ? "<small>Tap between cells to separate groups.</small>" : ""}
 ${ask ? field("value", "Clue", e.value ?? p.n, p.n ** 3) : ""}
 <div class="spread">${action("reverse", "Reverse order")}${action("place", "Add to grid", "primary")}</div>
 <p role="alert" class="danger"></p></div>`;
  const cells = root.querySelector<HTMLElement>("#placed-cells")!;
  function render() {
    cells.innerHTML = dots
      ? gridPicker(p, e.cells, e.cuts!, e.color!, true)
      : `<small>${e.cells.map((i) => rc(i, p.n)).join(" → ")}</small>`;
  }
  render();
  const input = root.querySelector<HTMLInputElement>("input");
  input?.focus();
  input?.select();
  function apply() {
    try {
      if (input) {
        if (!input.reportValidity()) return;
        e.value = input.valueAsNumber;
      }
      validate({ ...p, undecided: undefined, elements: [e] });
      save(e);
    } catch (err) {
      root.querySelector<HTMLElement>("[role=alert]")!.textContent = (err as Error).message;
    }
  }
  if (input)
    input.onkeydown = (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        apply();
      }
    };
  root.onclick = (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    if (b.dataset.rb === "place") apply();
    else if (b.dataset.rb === "reverse") {
      e.cells.reverse();
      if (e.cuts) e.cuts = e.cuts.map((i) => e.cells.length - i).reverse();
      render();
    } else if (b.dataset.cut) {
      e.cuts = pickCut(b.dataset.cut, e.cuts ?? [], e.cells, p);
      render();
    }
  };
}
