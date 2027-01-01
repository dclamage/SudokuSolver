import { keyControls, keyPanel } from "./key-controls.js";
import { declarations, sharesParameters } from "./link-parameters.js";
import { clueOverlay } from "./board.js";
import type { Search } from "./engine.js";
import { leaves, type ElementSpec, type Puzzle, nameOf, range, rc, symbol, validate } from "./model.js";
import { hasDigits } from "./route.js";
import { Tasks } from "./session.js";
import { arrowSample, matchingArrows, resizeArrows } from "./broken-inputs.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { heading, button } from "./ui.js";
import {
  type LinkInput,
  valueCheck,
  letter,
  appearances,
  readings,
  resolveInputs,
  bindInputs,
  digitSelection,
  linkProgram,
  type testLinked,
} from "./linked.js";
import { linkNames, tones, type LinkExample, linkExample } from "./link-presets.js";

export function linkedEditor(
  host: HTMLElement,
  p: Puzzle,
  initial: ElementSpec,
  index: number,
  selected: number[],
  save: (e: ElementSpec) => void,
  start?: "same" | "broken",
) {
  const n = p.n;
  const digits = hasDigits(p);
  const gaps = (read: LinkInput["read"]) => read === "step" || read === "border";
  const layer = digits ? "digit" : p.field ? "field" : "visit";
  const get = (id: string) => host.querySelector<HTMLElement>("#lk-" + id)!;
  const input = (id: string) => get(id) as HTMLInputElement;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  const examples = (Object.keys(linkNames) as LinkExample[]).filter((k) => {
    if (k === "custom" || k === "same") return true;
    if (k === "occupied") return !!(p.field || p.route);
    if (k === "occupiedSet") return digits && !!p.field;
    if (k === "visitSet") return digits && !!p.route;
    if (!digits || (k === "layers" && !p.field) || ((k === "visits" || k === "steps") && !p.route))
      return false;
    if (k === "chameleon" && p.chaos) return false;
    return linkExample(k, p).sample.every((s) => [...s].every((x) => Number(x) <= n));
  });
  host.innerHTML =
    heading(start ? linkNames[start] : "Linked clues", "dismiss") +
    `
    <div class="lab-body">
      <section class="lab-board">
        <div class="spread"><label class="lk-preset">Start from<select id="lk-preset">
        ${initial.linked ? '<option value="original">Saved clue</option>' : ""}
        ${examples.map((k) => `<option value="${k}">${linkNames[k]}</option>`).join("")}
        </select></label><button class="link" id="lk-back" disabled>Undo</button></div>
        <div class="lab-actions" id="lk-inputs"></div>
        <div id="lk-broken" hidden>
          <button type="button" id="lk-circles" class="btn"></button>
          <select id="lk-shaft" aria-label="Choose an arrow"></select>
          <button type="button" id="lk-next" class="btn">Next</button>
        </div>
        <label id="lk-reuse" hidden><span>Use cells from</span>
          <select id="lk-source"><option value="">Choose a clue…</option></select>
        </label>
        <div id="lk-grid" class="paint-grid"></div>
        <div class="lab-actions" id="lk-actions">
         <button id="lk-row">Row</button><button id="lk-col">Column</button>
         <button id="lk-all">All</button><button id="lk-reverse">Reverse</button><button id="lk-clear">Clear</button>
         <button id="lk-remove" class="link">Remove</button>
        </div>
        <small id="lk-hint"></small>
        <label class="flex" id="lk-paired"><input type="checkbox" id="lk-together">Draw A and B together</label>
        <label class="flex" ${digits ? "" : "hidden"}><input type="checkbox" id="lk-preview">Show sample on grid</label>
        <div class="lab-line"><label>Read<select id="lk-read">
        ${(Object.keys(readings) as LinkInput["read"][])
          .filter((k) =>
            k === "digit"
              ? digits
              : k === "field"
                ? p.field
                : k === "region" || k === "border"
                  ? !p.fill
                  : p.route,
          )
          .map((k) => `<option value="${k}">${readings[k]}</option>`)
          .join("")}
        </select></label>
        <label>Draw<select id="lk-shape">${Object.entries(appearances)
          .map(([k, v]) => `<option value="${k}">${v}</option>`)
          .join("")}</select></label>
        <label>Color<input id="lk-color" type="color"></label></div>
      </section>
      <section class="lab-controls">
        <label>Rule name<input id="lk-name" maxlength="80" placeholder="Name this clue"></label>
        <label>Rules for solvers<textarea id="lk-description" maxlength="2000" rows="3" placeholder="Explain what the markings mean"></textarea></label>
        <label>Unknowns · optional<textarea id="lk-unknowns" rows="1" maxlength="500" spellcheck="false" autocapitalize="off" placeholder="target = 1..9"></textarea></label>
        <div id="lk-sharing" hidden>
          <b>Share across clues</b>
          <div id="lk-shared"></div>
          <div id="lk-available" class="lab-actions"></div>
          <small>Checked names have one value across the puzzle, including stamped copies. Check values to see which ones work across all clues.</small>
          ${keyPanel}
        </div>
        <label>Checks · one per line<textarea id="lk-checks" rows="3" maxlength="4096" spellcheck="false" autocapitalize="off" placeholder="sum(A) == target"></textarea></label>
        <details id="lk-help"><summary>Insert a check or look up syntax</summary>
        <div class="lab-actions" id="lk-snippets"></div>
        <p class="help">A or A1 reads the first value. A2 reads the second. at(A,i) gives 0 outside the input. Use len(A), sum(A), unique(A) or number(A) for a decimal number.</p>
        <p class="help">In all(A,…), any(A,…), count(A,…) or sum(A,…), d is the value and i is its position from 1. row, col and fixed box also start at 1. n is the size. For layers, 1 means present and 2 absent. Steps read consecutive edges.</p>
        <p class="help">Same region starts with 1. Each following cell reads 1 if it shares the first cell’s region, otherwise 2. Region changes reads 1 when crossing a border and 2 when staying in a region. Both work with hidden regions. In a sample, the small badges show the selected input’s readings.</p>
        <p class="help">Use sum(A) - 2 * sum(B) == 5 for a signed sum or number(A) == sum(B) for a pill arrow. Shared cells contribute in each group. Use count(B,d==1) to count present cells or edges.</p>
        <p class="help">matchSums(A,B,C) matches the two digits in A to the sum of B and the sum of C in either order. Add more inputs for more sums.</p>
        <p class="help">sameValues(A,B) matches the values in any order, including repeats. Use sameValues(A,B,C) to match three groups.</p>
        <p class="help">Use countDistinct(A) == B to count different values in A, or at(A,B) == C to read position B on A and match C. Positions start at 1.</p>
        <p class="help">Use everyDigit(B,A,1) to put 1 through ${symbol(n)} exactly once in B where A is 1. Pair inputs in the same order. Use everyDigit(B,A,2) for absent cells or everyDigit(B,A,1) == 2 for two of each digit.</p>
        <p class="help">Use connected(A,1,3) on its own line to join all 1s and 3s in A into one nonempty area. Add == 5 for exactly five cells. Use digits, layout or visits. Only shared sides inside A connect cells.</p>
        <p class="help">Use ==, !=, &lt;, &gt;, &lt;=, &gt;=, +, − (type -), *, / (integer), %, &amp;&amp;, ||, ! and test ? yes : no. Also abs, min, max, different, hits (count true tests) and inversions(A,9) to ignore 9.</p>
        <p class="help">pair(A,key) uses 1 for consecutive, 2 for double, 3 for sum 5 and 4 for sum 10. Write up to eight unknowns like key = 1..4 on separate lines. Each value is local unless marked shared, as in shared red = 1..4. Clues using the same shared name must agree. Limit 4,096 combinations per clue or connected set of shared names.</p></details>
        <div class="preview-box">
          <div class="spread"><b>Try inputs</b><button id="lk-answer" class="link" hidden>Load solution</button><button id="lk-blank" class="link">Use blanks</button></div>
          <label id="lk-format" for="lk-sample"></label>
          <textarea rows="1" id="lk-sample" aria-label="Sample values" spellcheck="false" autocapitalize="characters" maxlength="6750"></textarea>
          <button id="lk-selection" hidden></button>
          <small id="lk-result" role="status"></small>
          <small>Tests only this clue. Separate inputs with spaces. Use . for blanks.</small>
        </div>
      </section>
    </div>
    <div class="lab-foot"><small id="lk-status" role="status"></small>
    <button id="lk-count" class="link">Count puzzle</button>
    ${index >= 0 ? button("remove:" + index, "Delete", "", "link") : ""}
    <button id="lk-save" class="primary">${index < 0 ? "Add clue" : "Save"}</button></div>`;

  const otherNames = new Map<string, { lo: number; hi: number; count: number }>();
  for (const clue of leaves(p.elements.filter((_, i) => i !== index))) {
    if (!sharesParameters(clue)) continue;
    for (const { shared, name, lo, hi } of declarations(clue.linked!.unknowns)) {
      if (!shared) continue;
      const current = otherNames.get(name) ?? { lo, hi, count: 0 };
      current.count++;
      current.lo = Math.max(current.lo, lo);
      current.hi = Math.min(current.hi, hi);
      otherNames.set(name, current);
    }
  }
  function sharing() {
    const group = get("sharing");
    const used = get("shared");
    const available = get("available");
    used.replaceChildren();
    available.replaceChildren();
    group.hidden = true;
    let params: ReturnType<typeof declarations>;
    try {
      params = declarations(input("unknowns").value);
    } catch {
      return; // Validation shows the syntax error while typing.
    }
    const updateNames = () => {
      push();
      input("unknowns").value = params
        .map(({ name, shared, lo, hi }) => `${shared ? "shared " : ""}${name} = ${lo}..${hi}`)
        .join("\n");
      formula();
    };
    for (const item of params) {
      const row = document.createElement("label");
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.checked = item.shared;
      toggle.onchange = () => {
        item.shared = toggle.checked;
        updateNames();
      };
      const other = otherNames.get(item.name);
      const info = document.createElement("small");
      info.textContent = !other
        ? item.shared
          ? "First use"
          : "Local"
        : `${other.count} other clue${other.count === 1 ? "" : "s"}`;
      if (item.shared && other) {
        const lo = Math.max(other.lo, item.lo),
          hi = Math.min(other.hi, item.hi);
        info.textContent += lo > hi ? " · No overlap" : ` · ${lo}–${hi}`;
        if (lo > hi) info.className = "danger";
      }
      row.append(toggle, item.name, info);
      used.append(row);
    }
    for (const [name, { lo, hi }] of otherNames) {
      if (params.some((p) => p.name === name) || hi < lo) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "link";
      b.textContent = `+ Use ${name} (${lo}–${hi})`;
      b.onclick = () => {
        params.push({ name, lo, hi, shared: true });
        updateNames();
      };
      available.append(b);
    }
    group.hidden = !used.childElementCount && !available.childElementCount;
  }
  const source = get("source") as HTMLSelectElement;
  const sources = new Map<string, string>();
  for (let i = p.elements.length - 1; i >= 0; i--) {
    const clue = p.elements[i];
    if (i === index || !clue.cells.length || clue.cells.length > 256 || clue.cells.some((id) => id >= n * n))
      continue;
    const title = nameOf(clue) + " · " + rc(clue.cells[0], n) + " · " + clue.cells.length;
    if (sources.has(clue.cells.join())) continue;
    sources.set(clue.cells.join(), String(i));
    source.add(new Option(title, String(i)));
  }
  get("reuse").hidden = source.length < 2;
  const tester = new Tasks(),
    count = new Tasks();
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    tester.cancel();
    count.cancel();
    keys.close();
  };
  let e: ElementSpec,
    paths: number[][],
    active = 0,
    erasing = false;
  type Snapshot = { e: ElementSpec; active: number; sample: string; preset: string; together: boolean };
  const history: Snapshot[] = [];
  let preset = "";
  let together = false;
  const push = () => {
    history.push({ e: structuredClone(e), active, sample: input("sample").value, preset, together });
    if (history.length > 100) history.shift();
    btn("back").disabled = false;
  };
  let newShaft = false;
  const boards = paintGrid(get("grid"), p, (id, start) => {
    const cells = paths[active];
    if (start) {
      push();
      erasing = cells.includes(id);
      newShaft = active > 0 && !cells.length && matchingArrows(e.linked!);
    }
    if (erasing) paths[active] = cells.filter((x) => x !== id);
    else if (!cells.includes(id)) cells.push(id);
    update();
  });
  function nextShaft() {
    const empty = paths.findIndex((path, k) => k > 0 && !path.length && k !== active);
    if (empty > 0) return empty;
    return active + 1 < paths.length ? active + 1 : 0;
  }
  function switchInput(k: number) {
    active = k;
    newShaft = false;
    draw();
  }
  gridKeys(get("grid"), boards, n, () => false);
  get("grid").addEventListener("pointerup", () => {
    if (newShaft && paths[active].length >= 2) {
      const next = nextShaft();
      if (next && !paths[next].length) switchInput(next);
    }
    newShaft = false;
  });
  get("circles").onclick = () => switchInput(0);
  get("next").onclick = () => {
    const k = nextShaft();
    if (k) switchInput(k);
    else {
      get("sample").scrollIntoView({ block: "center" });
      get("sample").focus({ preventScroll: true });
    }
  };
  input("shaft").onchange = () => switchInput(Number(input("shaft").value));
  const current = () => e.linked!.inputs[active];
  function placeholders() {
    return paths
      .map((cells, i) => ".".repeat(Math.max(0, cells.length - (gaps(e.linked!.inputs[i].read) ? 1 : 0))))
      .join(" ");
  }
  function showExample(key: string, fresh = false) {
    preset = key;
    if (key === "original") {
      e = structuredClone(initial);
      input("sample").value = "";
    } else {
      const { rule, sample } = linkExample(key as LinkExample, p, selected.length > 1 ? selected : []);
      e = rule;
      if (key === "custom") {
        e.label = "";
        e.linked!.inputs[0].read = layer;
        bindInputs(e, [selected.length > 1 ? [...selected] : []]);
      }
      if (key === "same" && !digits) {
        for (const a of e.linked!.inputs) a.read = layer;
        sample.splice(0, 2, "112", "211");
      }
      if (key === "broken" && fresh) {
        e.linked!.inputs.pop();
        const paths = [selected.slice(), []];
        resizeArrows(e.linked!, paths);
        bindInputs(e, paths);
        input("sample").value = "";
      } else if (key === "same" && fresh) {
        bindInputs(e, [selected.slice(), []]);
        input("sample").value = "";
      } else input("sample").value = sample.join(" ");
    }
    active = fresh && selected.length ? 1 : 0;
    const [a, b] = e.linked!.inputs;
    together = !!b && a.read !== b.read && a.indices.join() === b.indices.join();
    populate();
  }
  function populate() {
    paths = resolveInputs(e);
    input("preset").value = preset;
    input("name").value = e.label!;
    input("description").value = e.description!;
    input("checks").value = e.linked!.checks;
    input("unknowns").value = e.linked!.unknowns;
    rows();
    update();
  }
  function rows() {
    sharing();
    for (const id of ["checks", "unknowns"]) {
      const area = get(id) as HTMLTextAreaElement;
      area.rows = Math.min(7, Math.max(id === "checks" ? 3 : 1, area.value.split("\n").length));
    }
  }
  function draw() {
    const a = current();
    const broken = matchingArrows(e.linked!);
    get("inputs").hidden = broken;
    get("broken").hidden = !broken;
    if (broken) {
      const count = paths.length - 1;
      get("circles").textContent = "Circles " + paths[0].length;
      get("circles").setAttribute("aria-pressed", String(active === 0));
      const done = paths.slice(1).filter((s) => s.length).length;
      const shaft = get("shaft") as HTMLSelectElement;
      shaft.replaceChildren(new Option(`Arrows ${done}/${count}`, "0"));
      for (let k = 1; k <= count; k++) {
        const path = paths[k];
        const label = path.length ? path.length + (path.length === 1 ? " cell" : " cells") : "empty";
        shaft.add(new Option(`${letter(k)} · ${label}`, String(k)));
      }
      shaft.value = String(active);
      get("next").textContent = active ? (nextShaft() ? "Next" : "Test") : "Draw";
    }
    get("paired").hidden = broken || active > 1 || paths.length < 2 ||
      (compareAll() && e.linked!.inputs[0].read === e.linked!.inputs[1].read && !together);
    input("together").checked = together;
    source.value = sources.get(paths[active].join()) ?? "";
    source.options[0].text = "Choose a clue for " + letter(active) + "…";
    input("shape").value = a.shape;
    input("read").value = a.read;
    input("color").value = a.color;
    input("color").disabled = a.shape === "none";
    get("inputs").innerHTML =
      paths
        .map(
          (path, i) =>
            `<button style="--tone:${e.linked!.inputs[i].color}" data-lk="${i}" aria-pressed="${i === active}">${letter(i)} <small>${path.length}</small></button>`,
        )
        .join("") + (paths.length < 26 ? '<button data-lk="add" class="link">+ Input</button>' : "");
    get("remove").hidden = broken
      ? !active || paths.length <= 2 || paths[0].length >= paths.length - 1
      : paths.length <= (compareAll() ? 2 : 1) || active !== paths.length - 1;
    get("all").hidden = broken;
    for (const id of ["row", "col", "clear", "reverse"]) btn(id).disabled = !paths[active].length;
    const matchLength = paths[active === 0 ? 1 : 0]?.length;
    get("hint").textContent =
      compareAll() && e.linked!.inputs.every((item) => !gaps(item.read))
        ? `Match every value, including repeats. Draw ${letter(active)}${matchLength ? " with " + matchLength + (matchLength === 1 ? " cell" : " cells") : ""}${source.length > 1 ? " or copy cells from a clue" : ""}.`
        : together && active < 2
          ? "Edit either input to change both paths. Tap a selected cell to erase it."
          : `Tap or drag in order for ${letter(active)}. Tap again to erase. Row and Column use the first cell.`;
    if (broken) {
      get("hint").textContent = active
        ? nextShaft()
          ? `Arrow ${letter(active)} · Drag from tail to tip to advance, or tap cells and choose Next.`
          : `Arrow ${letter(active)} · Draw the last arrow from tail to tip. Test jumps to the sample values.`
        : "Tap the loose circles, then choose Draw. Each arrow sum uses one circle in any order.";
    }
    if (a.read === "region")
      get("hint").textContent =
        "Compare every cell with the first. 1 means same region, 2 means outside. The first cell is always 1.";
    if (a.read === "border")
      get("hint").textContent =
        "Read one value per step. 1 means a border crossing, 2 means no change. Badges appear on the arrival cell.";
    const format = paths
      .map((g, i) => letter(i) + " · " + Math.max(0, g.length - (gaps(e.linked!.inputs[i].read) ? 1 : 0)))
      .join("     ");
    get("format").textContent = format;
    input("sample").placeholder = placeholders();
    const grid = get("grid");
    grid.querySelector(".paint-context")?.remove();
    grid.insertAdjacentHTML(
      "beforeend",
      clueOverlay({ ...p, elements: [...p.elements.filter((_, i) => i !== index), e] }),
    );
    boards.forEach((b, i) => {
      const at = paths[active].indexOf(i);
      b.classList.toggle("lk-chosen", at >= 0);
      b.setAttribute("aria-pressed", String(at >= 0));
      b.innerHTML = `<span>${symbol(p.givens[i])}</span>` + (at < 0 ? "" : `<small>${at + 1}</small>`);
    });
    showValues();
    const id = letter(active);
    const snippets = [
      `sum(${id}) == 10`,
      ...(paths.length > 1 && digits ? [valueCheck(paths.length, "matchSums")] : []),
      ...(paths.length > 1 ? [valueCheck(paths.length), "sum(A) - sum(B) == 0", "number(A) == sum(B)"] : []),
      `unique(${id})`,
      ...(e.linked!.inputs[1]?.read === "digit" ? ["everyDigit(B,A,1)"] : []),
      ...(gaps(a.read) ? [] : [`connected(${id},1)`]),
      `count(${id}, d == 1) == 2`,
      `all(${id}, i == 1 || d > at(${id},i-1))`,
      `any(${id}, d % 2 == 0)`,
    ];
    get("snippets").replaceChildren(
      ...snippets.map((text) => {
        const b = document.createElement("button");
        b.textContent = text;
        b.onclick = () => {
          push();
          const area = get("checks") as HTMLTextAreaElement;
          area.value = (area.value.trim() ? area.value.trimEnd() + "\n" : "") + text;
          area.focus();
          formula();
        };
        return b;
      }),
    );
  }
  const draft = () => ({ ...p, elements: [...p.elements.filter((_, i) => i !== index), e] });
  const keys = keyControls(host, draft, loadSample);
  function update() {
    if (!active && matchingArrows(e.linked!)) {
      resizeArrows(e.linked!, paths);
      input("checks").value = e.linked!.checks;
    }
    if (paths.length < 2) together = false;
    if (together && active < 2) {
      paths[1 - active] = paths[active].slice();
      const [a, b] = e.linked!.inputs;
      if (b.read === "digit" && (a.read === "field" || a.read === "visit") && paths[0].length) {
        // Follow a resized preset while preserving hand-edited checks,
        // sample text, descriptions and visuals. Clearing starts a new area.
        const kind = a.read === "field" ? "occupiedSet" : "visitSet";
        const oldPath = resolveInputs(e)[0];
        if (oldPath.length !== paths[0].length) {
          const before = linkExample(kind, p, oldPath);
          const after = linkExample(kind, p, paths[0]);
          if (e.linked!.checks === before.rule.linked!.checks && e.description === before.rule.description) {
            e.description = input("description").value = after.rule.description!;
            e.linked!.checks = input("checks").value = after.rule.linked!.checks;
            if (b.shape === before.rule.linked!.inputs[1].shape) b.shape = after.rule.linked!.inputs[1].shape;
            if (input("sample").value === before.sample.join(" ")) input("sample").value = after.sample.join(" ");
          }
        }
      }
    }
    bindInputs(e, paths);
    draw();
    changed();
  }
  function changed() {
    stop();
    get("answer").hidden = true;
    get("count").textContent = "Count puzzle";
    const status = get("status");
    const result = get("result");
    status.className = result.className = "";
    result.textContent = "";
    btn("count").disabled = btn("save").disabled = true;
    try {
      const empty = paths.findIndex((path) => !path.length);
      if (matchingArrows(e.linked!)) {
        if (paths[0].length > 25) throw Error("Use up to 25 circles in one clue.");
        if (!paths[0].length) throw Error("Place the loose circles.");
        if (empty === -1 && paths[0].length < paths.length - 1)
          throw Error("Add a circle or remove an extra arrow.");
        if (empty > 0) throw Error("Draw arrow " + letter(empty) + ".");
      }
      if (empty >= 0) throw Error("Draw input " + letter(empty) + " on the grid.");
      if (!e.label?.trim()) throw Error("Name this clue.");
      validate(draft());
      keys.update(e.linked!.unknowns);
      const copies = compareAll() && paths.every((path, i) =>
        e.linked!.inputs[i].read === "digit" && path.toSorted().join() === paths[0].toSorted().join());
      status.textContent = copies ? "All groups use the same cells and always match." : "Ready to test on the puzzle";
      btn("count").disabled = btn("save").disabled = false;
      test();
    } catch (err) {
      status.textContent = (err as Error).message;
      status.className = "danger";
    }
  }
  function showValues() {
    const sample = get("sample") as HTMLTextAreaElement;
    sample.rows = Math.min(4, Math.max(1, Math.ceil(sample.value.length / 26)));
    const words = sample.value.trim()
      .toUpperCase()
      .split(/[\s|,]+/);
    const spec = e.linked!.checks.split(/[;\n]/).map(digitSelection).find((s) => !!s);
    const chosen = new Set<number>();
    const values: string[] = [];
    const button = get("selection");
    if (spec && paths[spec.digits] && words[spec.labels] && words[spec.digits]) {
      paths[spec.digits].forEach((cell, i) => {
        if (!spec.tags.includes(parseInt(words[spec.labels][i], 17))) return;
        chosen.add(cell);
        values.push(words[spec.digits][i] || ".");
      });
      button.textContent = `Show ${values.length} of ${spec.copies * n} on grid · ${values.join(" ")}`;
    }
    button.hidden = !values.length;
    get("grid").classList.toggle("lk-highlight", !!values.length && input("preview").checked);
    const example = new Map<number, string>();
    if (input("preview").checked)
      paths.forEach((cells, k) => {
        if (e.linked!.inputs[k].read !== "digit") return;
        cells.forEach((i, j) => {
          const d = parseInt(words[k]?.[j], 17);
          if (d > 0 && d <= n) example.set(i, symbol(d));
        });
      });
    boards.forEach((b, i) => {
      const text = b.querySelector("span")!;
      text.textContent = input("preview").checked ? (example.get(i) ?? "") : symbol(p.givens[i]);
      text.classList.toggle("lab-ok", example.has(i));
      b.classList.toggle("lk-member", example.has(i) && chosen.has(i));
      const read = e.linked!.inputs[active]?.read;
      const at = paths[active]?.indexOf(i) ?? -1;
      const value = words[active]?.[at - (read === "border" ? 1 : 0)];
      if (
        input("preview").checked &&
        (read === "region" || read === "border") &&
        (value === "1" || value === "2")
      )
        b.dataset.region = value;
      else delete b.dataset.region;
    });
  }
  input("preview").onchange = showValues;
  get("selection").onclick = () => {
    input("preview").checked = true;
    showValues();
    get("grid").scrollIntoView({ block: "center" });
  };
  function mismatch(sample: string) {
    const words = sample.toUpperCase().split(/[\s|,]+/).filter(Boolean);
    const counts = words.map((word) => {
      const row = new Map<string, number>();
      for (const d of word) row.set(d, (row.get(d) ?? 0) + 1);
      return row;
    });
    for (const [i, row] of counts.entries()) {
      for (const [d, amount] of row) {
        if (d === ".") continue;
        const j = counts.findIndex((other) => (other.get(d) ?? 0) + (other.get(".") ?? 0) < amount);
        if (j < 0) continue;
        const other = counts[j];
        const max = (other.get(d) ?? 0) + (other.get(".") ?? 0);
        return ` · ${d} appears ${amount}× in ${letter(i)} and at most ${max}× in ${letter(j)}.`;
      }
    }
    return "";
  }
  function test() {
    keys.clearExample();
    showValues();
    clearTimeout(timer);
    tester.cancel();
    const result = get("result");
    result.className = "";
    const sample = input("sample").value;
    if (!sample.trim() || btn("save").disabled) {
      result.textContent = "";
      return;
    }
    result.textContent = "Testing…";
    timer = window.setTimeout(() => {
      const q = draft();
      tester.run<ReturnType<typeof testLinked>>(
        q,
        { op: "test-link", index: q.elements.length - 1, sample },
        (r) => {
          const detail = matchingArrows(e.linked!) ? "\n" + arrowSample(sample, n) : "";
          if (!r.valid) {
            result.className = "danger";
            result.textContent = "Fails at check " + r.failure + (compareAll() ? mismatch(sample) : "") + detail;
            return;
          }
          result.className = r.complete ? "lab-ok" : "";
          result.textContent =
            (r.complete ? "Pass" : "Partial · not ruled out") +
            (r.values.length
              ? ` · ${r.complete ? "" : "up to "}${r.combinations} mapping${r.combinations === 1 ? "" : "s"}\n` +
                r.values
                  .map(
                    (x) =>
                      x.name +
                      " = " +
                      (x.values.length > 10 ? x.values.length + " options" : x.values.join("/")),
                  )
                  .join(" · ")
              : "") + detail;
        },
        (message) => (result.textContent = message),
      );
    }, 100);
  }
  function formula() {
    e.label = input("name").value;
    e.description = input("description").value;
    e.linked!.checks = input("checks").value;
    e.linked!.unknowns = input("unknowns").value;
    rows();
    draw();
    changed();
  }
  for (const key of ["name", "description", "checks", "unknowns"]) {
    input(key).onfocus = push;
    input(key).oninput = formula;
  }
  input("preset").onchange = () => {
    push();
    showExample(input("preset").value);
  };
  get("back").onclick = () => {
    const old = history.pop();
    if (!old) return;
    ({ e, active, preset, together } = old);
    input("sample").value = old.sample;
    btn("back").disabled = !history.length;
    populate();
  };
  function compareAll() {
    return paths.length >= 2 && e.linked!.checks === valueCheck(paths.length);
  }
  function updateCheck() {
    e.linked!.checks = input("checks").value = valueCheck(paths.length);
  }
  source.onchange = () => {
    if (!source.value) return;
    push();
    const cells = p.elements[Number(source.value)].cells;
    source.value = "";
    paths[active] = cells.slice();
    if (!matchingArrows(e.linked!)) current().shape = "none";
    else if (active && nextShaft() && !paths[nextShaft()].length) active = nextShaft();
    if (compareAll() && !together) {
      const empty = paths.findIndex((path) => !path.length);
      if (empty >= 0) active = empty;
    }
    update();
  };
  get("inputs").onclick = (ev) => {
    const k = (ev.target as HTMLElement).closest("button")?.dataset.lk;
    if (k === "add") {
      push();
      const same = compareAll();
      active = paths.length;
      paths.push([]);
      e.linked!.inputs.push({
        shape: same ? "cage" : "line", indices: [], color: tones[active % tones.length],
        read: same ? e.linked!.inputs[0].read : layer,
      });
      if (same) updateCheck();
      update();
    } else if (k !== undefined) {
      active = Number(k);
      draw();
    }
  };
  get("remove").onclick = () => {
    push();
    if (active && matchingArrows(e.linked!)) {
      paths.splice(active, 1);
      e.linked!.inputs.splice(active, 1);
      active = Math.min(paths.length - 1, active);
      e.linked!.checks = input("checks").value = valueCheck(paths.length, "matchSums");
      update();
      return;
    }
    const same = compareAll();
    paths.pop();
    e.linked!.inputs.pop();
    if (same) updateCheck();
    active--;
    update();
  };
  get("clear").onclick = () => {
    push();
    paths[active] = [];
    if (compareAll() && current().shape === "none") current().shape = "cage";
    update();
  };
  input("together").onchange = () => {
    push();
    together = input("together").checked;
    update();
  };
  get("all").onclick = () => {
    push();
    paths[active] = range(n * n);
    update();
  };
  get("reverse").onclick = () => {
    push();
    paths[active].reverse();
    update();
  };
  for (const key of ["row", "col"])
    get(key).onclick = () => {
      push();
      const id = paths[active][0];
      paths[active] = range(n).map((i) => (key === "row" ? id - (id % n) + i : i * n + (id % n)));
      update();
    };
  input("shape").onchange = () => {
    push();
    current().shape = input("shape").value as LinkInput["shape"];
    update();
  };
  input("read").onchange = () => {
    push();
    current().read = input("read").value as LinkInput["read"];
    update();
  };
  input("color").onchange = () => {
    push();
    current().color = input("color").value;
    update();
  };
  input("sample").oninput = test;
  get("blank").onclick = () => {
    input("sample").value = placeholders();
    test();
    input("sample").focus();
  };
  function loadSample(answer: number[]) {
    input("sample").value = linkProgram(p, e)
      .read(answer)
      .map((group) => group.map(symbol).join(""))
      .join(" ");
    if (
      e.linked!.checks.split(/[;\n]/).some(digitSelection) ||
      e.linked!.inputs.some((a) => a.read === "region" || a.read === "border")
    )
      input("preview").checked = true;
    test();
    return input("sample").value;
  }
  get("count").onclick = () => {
    if (count.pending) {
      count.cancel();
      get("status").textContent = "Count stopped";
      get("count").textContent = "Count puzzle";
      return;
    }
    get("status").textContent = "Counting with all clues…";
    get("count").textContent = "Stop";
    count.run<Search>(
      draft(),
      { op: "count", cap: 100 },
      (r) => {
        get("status").textContent =
          `${r.count}${r.capped ? "+" : ""} solution${r.count === 1 ? "" : "s"} with all clues`;
        get("status").className = !r.count ? "danger" : r.count === 1 ? "lab-ok" : "";
        get("answer").hidden = !r.count;
        let next = 0;
        get("answer").textContent = "Load solution";
        get("answer").onclick = () => {
          const answer = r.samples[next++ % r.samples.length];
          loadSample(answer);
          if (r.samples.length > 1) get("answer").textContent = "Next solution";
        };
        get("count").textContent = "Count puzzle";
      },
      (err) => {
        get("status").textContent = err;
        get("count").textContent = "Count puzzle";
      },
    );
  };
  get("save").onclick = () => save(e);
  if (start) showExample(start, true);
  else showExample(initial.linked ? "original" : selected.length > 1 ? "custom" : digits ? "match" : "occupied");
  return stop;
}
