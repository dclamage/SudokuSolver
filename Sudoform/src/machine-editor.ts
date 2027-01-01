import { marked, parseLine, toggleCut } from "./segments.js";
import { gridPicker, pickCut, strip } from "./segment-editor.js";
import {
  compileMachine,
  diagnostics,
  maxVisits,
  readSequence,
  separator,
  testMachine,
  visitOrder,
  type Machine,
} from "./machine.js";
import { generateMachine, type Formula } from "./formula.js";
import { acceptedTrace, pagedTable, stateId, statePage, statePageSize } from "./state-page.js";
import { type Puzzle, type ElementSpec, rc, symbol, validate } from "./model.js";
import { escapeHtml as esc, icon } from "./icons.js";
import { digits } from "./rules.js";
import { button, ib } from "./ui.js";
import { Tasks } from "./session.js";
import type { Search } from "./engine.js";

type Definition = { label: string; description: string; machine: Machine; color: string; width: number };
function starter(
  label: string,
  description: string,
  names: string[],
  end: number[],
  arcs: [number, string, number][],
  pass: string,
  fail: string,
  formula?: Formula,
): Definition {
  return {
    label,
    description,
    color: "#229c96",
    width: 10,
    machine: {
      states: names.map((name, i) => ({ name, start: i === 0, accept: end.includes(i) })),
      transitions: arcs.map(([from, on, to]) => ({ from, on, to })),
      examples: pass
        ? [
            { input: pass, accept: true },
            { input: fail, accept: false },
          ]
        : [],
      formula,
    },
  };
}
function starters(n: number) {
  const sum = starter(
    "Sum divisible by 3",
    "The sum of digits on the line is divisible by 3.",
    [],
    [],
    [],
    "123",
    "124",
    { start: "0", next: "(s + d) % 3", accept: "s == 0" },
  );
  Object.assign(sum.machine, { ...generateMachine(sum.machine.formula!, n), examples: sum.machine.examples });
  const each = starter(
    "One 1 per segment",
    "Each segment contains exactly one 1.",
    ["No 1", "One 1"],
    [1],
    [
      [0, "!1", 0],
      [0, "1", 1],
      [1, "!1", 1],
    ],
    "12|31|1",
    "12|34|1",
  );
  each.machine.boundary = "restart";
  const alternating = starter(
    "Alternating segments",
    "The first segment contains only odd digits, the next only even digits, and so on.",
    [],
    [],
    [],
    "13|24|3",
    "13|24|2",
    { start: "1", next: "d == 0 ? 1 - s : (d % 2 == s ? s : -1)", accept: "1" },
  );
  Object.assign(alternating.machine, {
    ...generateMachine(alternating.machine.formula!, n, "symbol"),
    examples: alternating.machine.examples,
  });
  return [
    starter(
      "Alternating parity",
      "Along the line, neighboring digits alternate between odd and even.",
      ["Start", "Odd", "Even"],
      [1, 2],
      [
        [0, "odd", 1],
        [0, "even", 2],
        [1, "even", 2],
        [2, "odd", 1],
      ],
      "1234",
      "1324",
    ),
    starter(
      "Exactly one 1",
      "The line contains exactly one 1.",
      ["Waiting", "Seen 1"],
      [1],
      [
        [0, "!1", 0],
        [0, "1", 1],
        [1, "!1", 1],
      ],
      "213",
      "211",
    ),
    starter(
      "Ends in 12",
      "Reading from the bulb, the last two digits are 1 then 2.",
      ["Start", "Saw 1", "Ends 12"],
      [2],
      [
        [0, "*", 0],
        [0, "1", 1],
        [1, "2", 2],
      ],
      "312",
      "321",
    ),
    sum,
    starter("", "", ["Start", "Finish"], [1], [[0, "*", 1]], "", ""),
    each,
    alternating,
    starter(
      "Multiple of 137",
      "Reading from the bulb, the digits form a decimal number divisible by 137.",
      [],
      [],
      [],
      n >= 7 ? "137" : "411",
      "412",
      { start: "0", next: "(10 * s + d) % 137", accept: "s == 0" },
    ),
  ];
}
const savedKey = (n: number) => "sudoform.machines.v1." + n;
function savedMachines(n: number): Definition[] {
  try {
    const defs: Definition[] = JSON.parse(localStorage.getItem(savedKey(n)) ?? "[]");
    return defs.filter((d) => {
      try {
        compileMachine(d.machine, n);
        return (
          typeof d.label === "string" &&
          typeof d.description === "string" &&
          /^#[a-f0-9]{6}$/i.test(d.color) &&
          Number.isInteger(d.width)
        );
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

const templateNames = [
  "Alternating parity",
  "Exactly one 1",
  "Ends in 12 · branching",
  "Sum divisible by 3",
  "Blank machine",
  "One 1 per segment · restart",
  "Alternating segments · read dots",
  "Multiple of 137 · large formula",
];

export function machineEditor(
  root: HTMLElement,
  p: Puzzle,
  e: ElementSpec,
  index: number,
  selection: number[],
  save: (e: ElementSpec) => void,
) {
  const n = p.n;
  const built = starters(n);
  const saved = savedMachines(n);
  const cells = e.cells.length ? e.cells : selection.length >= 2 ? selection : [];
  const tasks = new Tasks();
  const element = (id: string) => root.querySelector<HTMLElement>("#" + id)!;
  const field = (id: string) => element(id) as HTMLInputElement;
  let def: Definition = e.machine
    ? {
        label: e.label!,
        description: e.description!,
        machine: structuredClone(e.machine),
        color: e.color ?? "#229c96",
        width: e.width ?? 10,
      }
    : structuredClone(built[0]);
  let m = def.machine;
  let previous: Definition | undefined;
  let cuts = (e.cuts ?? []).filter((i) => i < cells.length);
  const gridVisits = new Set(cells).size < cells.length ? visitOrder(cells) : undefined;
  const readGrid = () =>
    marked(cells.map((i) => symbol(p.givens[i]) || "?").join(""), m.boundary ? cuts : []);
  let visits = gridVisits ?? m.examples[0]?.visits;
  let input = gridVisits ? readGrid() : (m.examples[0]?.input ?? "12");
  function sampleCuts() {
    try {
      readSequence(input, n, true);
      return parseLine(input).cuts;
    } catch {
      return [];
    }
  }
  let formula = m.formula;
  let currentState = 0,
    transitionPage = 0;
  let valid = false;
  let generated:
    | {
        source: string;
        machine: Machine;
        compiled: ReturnType<typeof compileMachine>;
        info: ReturnType<typeof diagnostics>;
      }
    | undefined;
  const activeRows = new Set<number>();
  function markRows() {
    for (const row of root.querySelectorAll<HTMLElement>("[data-row]"))
      row.classList.toggle("inspecting", activeRows.has(Number(row.dataset.row)));
  }
  function showState() {
    const host = element(formula ? "state-view" : "machine-fields");
    host.innerHTML = statePage(m, currentState, transitionPage);
    markRows();
    return host;
  }
  let inspect: (index: number) => void = () => {};
  let otherMode: Definition | undefined;
  const action = (cmd: string, label: string, css = "btn", title = "") =>
    `<button type="button" class="${css}" data-machine="${cmd}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ""}>${label}</button>`;
  const remove = (cmd: string, title: string) => action(cmd, icon("close"), "remove", title);
  const opt = (name: string, i: number, selected: number) =>
    `<option value="${i}" ${i === selected ? "selected" : ""}>${esc(name)}</option>`;
  const getDefinition = (): Definition => ({
    label: field("machine-name").value.trim(),
    description: field("machine-description").value.trim(),
    color: field("machine-color").value,
    width: Number(field("machine-width").value),
    machine: m,
  });
  const trial = (useCells: boolean): ElementSpec => ({
    kind: "machine",
    ...getDefinition(),
    cells: useCells ? cells : [],
    cuts: m.boundary ? (useCells ? cuts : sampleCuts()) : undefined,
  });
  const setError = (message: string) => {
    element("machine-error").textContent = message;
  };
  const saveChoices = () => {
    element("machine-preset").innerHTML =
      `<option value="">Load…</option><optgroup label="Examples">${templateNames.map((s, i) => (n > 9 && i === built.length - 1 ? "" : opt(s, i, -1))).join("")}</optgroup>${saved.length ? `<optgroup label="Saved on this device">${saved.map((s, i) => opt(s.label, i + built.length, -1)).join("")}</optgroup>` : ""}`;
  };
  function render() {
    root.innerHTML = `<div class="machine-top spread"><h2>${icon("machine")} State machine</h2>
      <div class="flex"><select aria-label="Load example or saved rule" id="machine-preset"></select>${previous ? action("undo", icon("undo"), "link", "Restore previous draft") : ""}${ib("dismiss", "Close", "close")}</div></div>
      <div class="machine-nav">${action("build", "Build", "link")}${action("jump", "Test line", "link")}</div><div class="machine-body"><div class="machine-build stack">
      <div class="machine-identity">
      <label>Name<input id="machine-name" maxlength="60" placeholder="Name your line" value="${esc(def.label)}"></label>
      <label>Color<input id="machine-color" type="color" value="${esc(def.color)}"></label>
      <label>Width<input id="machine-width" type="number" min="1" max="48" value="${def.width}"></label>
      </div>
      <label>Rule for solvers<textarea id="machine-description" rows="2" maxlength="600" placeholder="Explain how to read this line from the bulb.">${esc(def.description)}</textarea></label>
      <label>Segment dots<select id="machine-boundary">
      <option value="">Whole line</option>
      <option value="restart" ${m.boundary === "restart" ? "selected" : ""}>Restart at each dot</option>
      <option value="symbol" ${m.boundary === "symbol" ? "selected" : ""}>Read dots as |</option></select></label>
      <p class="help" id="machine-dot-help"></p>
      <div class="spread"><div class="segment">${action("table", "State table", !formula ? "active" : "")}${action("formula", "Formula", formula ? "active" : "")}</div></div>
      <div id="machine-fields" class="stack"></div>
      <div id="machine-check" class="help" role="status"></div>
      </div>
      <div class="machine-test stack">
      <div class="spread"><h3>Test a line</h3><b id="machine-verdict" aria-live="polite"></b></div>
      <div class="sequence-input"><input id="machine-input" aria-label="Test sequence" maxlength="${maxVisits * 2}" autocapitalize="characters" spellcheck="false" value="${esc(input)}" placeholder="1234 or 1?34">${action("clear", "Clear", "link")}</div>
      <div id="machine-visits" class="help"></div>
      <div id="machine-preview"></div><div id="sample-gaps"></div>
      <p class="help">Use ? for a blank. Select a step to inspect the matching transitions. This test checks the line alone.</p>
      <div id="machine-trace"></div><div class="step-detail" id="machine-step"></div>
      <div class="spread"><h3>Test cases</h3><small id="machine-score"></small></div>
      <div id="machine-cases"></div>
      <div class="pair">${action("pass", "+ Should pass")}${action("fail", "+ Should fail")}</div>
      ${
        cells.length
          ? `<hr><h3>On the grid</h3><div id="machine-grid-cuts"></div>
        <p class="help" id="machine-grid-result" role="status"></p>
        <div class="pair">${action("read", "Read givens")}${action("check", "Test on grid")}</div>`
          : ""
      }
      </div></div>
      <div class="machine-footer"><div role="alert" id="machine-error" class="danger"></div>
      <div class="spread"><div class="flex">${index >= 0 ? button("remove:" + index, "Delete", "trash", "btn danger") : action("store", "Save preset", "btn")}</div><div class="flex">
      ${index < 0 && cells.length ? action("apply", gridVisits ? "Apply to path" : "Apply to " + cells.length + " cells") : ""}
      ${action("save", index >= 0 ? "Save changes" : "Draw line", "primary")}</div></div></div>`;
    root.parentElement!.scrollTop = 0;
    saveChoices();
    fields();
    update();
  }
  function fields() {
    if (formula) {
      element("machine-fields").innerHTML =
        `<p class="help">Use <b>s</b> for the current state, <b>d</b> for the next digit and <b>n</b> for grid size. Return -1 to reject a digit.</p>
      <label>Starting number<input id="formula-start" value="${esc(formula.start)}"></label>
      <label>Next state<input id="formula-next" spellcheck="false" value="${esc(formula.next)}"></label>
      <label>Accept at the end if<input id="formula-accept" spellcheck="false" value="${esc(formula.accept)}"></label>
      <details><summary>Operators and examples</summary><p class="help">Integer arithmetic + − * / %, comparisons == != &lt; &lt;= &gt; &gt;=, logic ! &amp;&amp; || and condition ? yes : no. Start at 0 and use <code>s + d &lt;= 10 ? s + d : -1</code> with <code>s == 10</code> for a sum of 10. States must be nonnegative whole numbers, up to 4,096 distinct states and 65,536 transitions.</p></details>
      <div class="spread"><div id="machine-generated"></div>${action("convert", "Edit as table", "link")}</div>
      <details id="state-preview" hidden><summary>Inspect transitions</summary><div class="stack" id="state-view"></div></details>`;
      element("state-preview").ontoggle = () => {
        if (
          (element("state-preview") as HTMLDetailsElement)?.open &&
          !element("state-view").childElementCount
        )
          showState();
      };
      return;
    }
    if (pagedTable(m)) {
      currentState = Math.min(currentState, m.states.length - 1);
      element("machine-fields").innerHTML = statePage(m, currentState, transitionPage);
      return;
    }
    const select = (state: number, i: number, key: string) =>
      `<select aria-label="Transition ${i + 1} ${key}" data-arc="${i}" data-key="${key}">${m.states.map((s, j) => opt(s.name, j, state)).join("")}</select>`;
    element("machine-fields").innerHTML =
      `<div class="spread"><h3>States</h3>${action("state", "+ State", "link")}</div>
    <p class="help">Start at the bulb. Read one digit per step. Any path ending in an Accept state passes.</p><div class="machine-rows"><div class="states muted"><span>Name</span><span>Start</span><span>Accept</span></div>
    ${m.states
      .map(
        (
          s,
          i,
        ) => `<div class="states"><input data-state="${i}" data-key="name" aria-label="State ${i + 1} name" maxlength="32" value="${esc(s.name)}">
      ${(["start", "accept"] as const).map((k) => `<label><input type="checkbox" data-state="${i}" data-key="${k}" aria-label="State ${i + 1} ${k}" ${s[k] ? "checked" : ""}></label>`).join("")}
      ${remove("state-remove:" + i, "Remove state " + (i + 1) + " and its transitions")}</div>`,
      )
      .join("")}</div>
    <div class="spread"><h3>Transitions</h3>${action("arc", "+ Transition", "link")}</div>
    <p class="help">Each digit takes one step. Use <b>odd</b>, <b>even</b>, <b>1-3</b>, <b>!2</b> (except 2) or <b>*</b> (any). Matching rows can branch. No match stops that path.</p>
    <div class="machine-rows"><div class="arcs muted"><span>From</span><span>Read</span><span>Go to</span></div>
    ${m.transitions.map((t, i) => `<div class="arcs" data-row="${i}">${select(t.from, i, "from")}<input data-arc="${i}" data-key="on" aria-label="Transition ${i + 1} digits" maxlength="80" spellcheck="false" value="${esc(t.on)}">${select(t.to, i, "to")}${remove("arc-remove:" + i, "Remove transition " + (i + 1))}</div>`).join("")}</div>`;
  }
  function update() {
    tasks.cancel();
    if (cells.length) {
      const result = element("machine-grid-result");
      result.className = "help";
      result.textContent = "Include givens and all other clues.";
    }
    setError("");
    valid = false;
    activeRows.clear();
    inspect = () => {};
    for (const row of root.querySelectorAll(".inspecting")) row.classList.remove("inspecting");
    element("machine-step").textContent = "";
    const verdict = element("machine-verdict"),
      check = element("machine-check");
    verdict.textContent = "";
    check.textContent = "";
    for (const id of [
      "machine-trace",
      "machine-preview",
      "sample-gaps",
      "machine-score",
      "machine-cases",
      "machine-generated",
    ]) {
      if (element(id)) element(id).replaceChildren();
    }
    try {
      const mode = m.boundary;
      if (root.querySelector('[data-destination][aria-invalid="true"]'))
        throw Error("Choose an existing state as the destination.");
      if (visits) {
        const onGrid = visits.join() === gridVisits?.join();
        const returns = visits.flatMap((first, i) =>
          first === i ? [] : [`${first + 1} = ${i + 1}${onGrid ? " (" + rc(cells[i], n) + ")" : ""}`],
        );
        element("machine-visits").innerHTML =
          `Linked visits · ${returns.slice(0, 5).join(", ")}${returns.length > 5 ? " …" : ""}. ${action("free", "Test freely", "link")}`;
      } else element("machine-visits").innerHTML = gridVisits ? action("read", "Test this path", "link") : "";
      element("machine-dot-help").textContent =
        mode === "restart"
          ? "Each segment must finish in an Accept state. The next starts fresh."
          : mode === "symbol"
            ? "Read | between segments. In a table use | alone in a transition. In a formula d = 0 marks a dot. * matches digits only."
            : "Read every digit in order without breaks.";
      if (cells.length) {
        element("machine-grid-cuts").innerHTML = mode
          ? `<div class="stack"><p class="help">Tap grid gaps below to edit this line. Test dots are independent.</p>
        ${gridPicker(p, cells, cuts, field("machine-color").value)}
        ${action("copy-dots", "Use test dots", "link")}</div>`
          : `<p class="help">${cells.map((i) => rc(i, n)).join(" → ")}</p>`;
      }
      if (formula) {
        const source = JSON.stringify([formula, mode]);
        if (generated?.machine !== m || generated.source !== source) {
          m = { ...generateMachine(formula, n, mode), examples: m.examples, formula };
          const compiled = compileMachine(m, n);
          generated = { source, machine: m, compiled, info: diagnostics(compiled) };
          element("state-view").replaceChildren();
          transitionPage = 0;
        }
        element("machine-generated").textContent =
          `${m.states.length} states · ${m.transitions.length} transitions`;
        currentState = Math.min(currentState, m.states.length - 1);
        const preview = element("state-preview") as HTMLDetailsElement;
        preview.hidden = false;
        if (preview.open && !element("state-view").childElementCount) showState();
      }
      const cached = formula && generated?.machine === m ? generated : undefined;
      const a = cached?.compiled ?? compileMachine(m, n);
      const info = cached?.info ?? diagnostics(a);
      const names = (ids: number[]) =>
        ids
          .slice(0, 6)
          .map((i) => m.states[i].name)
          .join(" / ") + (ids.length > 6 ? ` and ${ids.length - 6} more` : "");
      if (!info.possible) throw Error("No nonempty line can reach an accepting state.");
      check.textContent = [
        mode === "symbol" && !a.on.includes(separator) ? "Add a | transition to allow a dot." : "",
        info.unreachable.length ? `Unreachable · ${names(info.unreachable)}` : "",
        info.dead.length ? `No path to acceptance · ${names(info.dead)}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      valid = true;
      let passed = 0;
      element("machine-cases").innerHTML =
        m.examples
          .map((ex, i) => {
            const actual = testMachine(a, readSequence(ex.input, n, true), ex.visits).accepted;
            const ok = !!(mode || !ex.input.includes("|")) && actual === ex.accept;
            if (ok) passed++;
            const status =
              actual === undefined
                ? "Open"
                : `<span class="${ok ? "good" : "danger"}">${icon(ok ? "check" : "close")}</span>`;
            return `<div class="test-case">${action("load:" + i, `${status}<b>${esc(ex.input)}${ex.visits ? " ↩" : ""}</b><span>Expect ${ex.accept ? "pass" : "fail"}</span>`, "choice")}${remove("remove:" + i, "Remove test " + (i + 1))}</div>`;
          })
          .join("") || "<small>Save a sequence and its expected result to recheck it as you edit.</small>";
      element("machine-score").textContent = m.examples.length
        ? `${passed} of ${m.examples.length} passed`
        : "";
      element("machine-score").className = passed === m.examples.length ? "good" : "danger";
      if (!input.trim()) return;
      const masks = readSequence(input, n, !!mode);
      const sample = input.toUpperCase().replace(/[\s,]/g, "");
      const result = testMachine(a, masks, visits);
      const trace = acceptedTrace(a, masks, result);
      const { color, width } = getDefinition();
      const last = result.steps.at(-1)!;
      verdict.textContent =
        result.accepted === undefined ? "Open" : result.accepted ? "Accepted" : "Rejected";
      verdict.className = result.accepted === undefined ? "" : result.accepted ? "good" : "danger";
      if (mode) {
        const line = parseLine(input);
        element("sample-gaps").innerHTML =
          strip([...line.cells], line.cuts, color) +
          `<p class="help">Tap a gap or type | for a dot. ${line.cuts.length + 1} segment${line.cuts.length ? "s" : ""}.</p>`;
      } else
        element("machine-preview").innerHTML =
          `<div style="--stroke:${Math.max(2, width * 0.7)}px;--tone:${color}">${[...sample].map((digit, j) => `<span class="${j === result.steps.length - 2 && !last.length ? "failed" : ""}">${digit}</span>`).join("")}</div>`;
      const why =
        result.accepted === undefined
          ? "Too many shared blanks to check live. Fill in more digits or test the placed line on the grid."
          : result.accepted
            ? ""
            : visits && last.some((id) => a.accept[id])
              ? "No accepting path uses the same digit on every visit to a cell."
              : !last.length
                ? mode === "restart" && sample[result.steps.length - 2] === "|"
                  ? "The segment before this dot did not end in an Accept state."
                  : `No transition for ${sample[result.steps.length - 2]} at position ${result.steps.length - 1} from ${names(result.steps.at(-2)!)}.`
                : `Ended at ${names(last)}. Mark an ending state Accept or change the sequence.`;
      element("machine-trace").innerHTML =
        `${why ? `<p class="${result.accepted === undefined ? "help" : "danger"}">${esc(why)}</p>` : ""}
      <div class="trace-rows">${trace
        .map((ids, j) => {
          const d = j === 0 ? "Start" : masks[j - 1] === separator ? "Dot" : sample[j - 1];
          const supported =
            d === "?" && result.accepted
              ? digits(result.support[j - 1])
                  .map(symbol)
                  .join("")
              : "";
          return `<button type="button" data-machine="step:${j}"><small>${j || "•"}</small><b>${d}</b><span>${esc(names(ids)) || "Stopped"}${supported ? `<small>Fits ${supported}</small>` : ""}</span></button>`;
        })
        .join("")}</div>`;
      inspect = (j) => {
        const live = trace[j - 1];
        const states = new Set(live);
        const next = new Set(trace[j]);
        const mask = result.accepted && masks[j - 1] !== separator ? result.support[j - 1] : masks[j - 1];
        activeRows.clear();
        for (let k = 0; k < a.on.length; k++)
          if (a.on[k] & mask && states.has(a.from[k]) && next.has(a.to[k])) activeRows.add(k);
        const active = [...activeRows];
        markRows();
        element("machine-preview")
          .querySelectorAll("span")
          .forEach((span, i) => span.classList.toggle("inspecting", i === j - 1));
        element("machine-trace")
          .querySelectorAll("button")
          .forEach((b, i) => b.setAttribute("aria-pressed", String(i === j)));
        let cell = 0;
        for (const node of element("sample-gaps").querySelectorAll("b")) {
          while (sample[cell] === "|") cell++;
          node.classList.toggle("inspecting", cell++ === j - 1);
        }
        element("machine-step").textContent =
          j === 0
            ? "Starting in " + names(trace[0])
            : masks[j - 1] === separator && mode === "restart"
              ? result.steps[j].length
                ? "The previous segment passed. Restart in " + names(trace[j]) + "."
                : "This segment must end in an Accept state."
              : active.length
                ? active
                    .slice(0, 12)
                    .map(
                      (k) =>
                        `${m.states[a.from[k]].name} → ${m.states[a.to[k]].name} (${m.transitions[k].on})`,
                    )
                    .join(" · ") + (active.length > 12 ? ` and ${active.length - 12} more` : "")
                : "No transition matched this input.";
        if (formula || pagedTable(m)) {
          const state = active.length ? a.from[active[0]] : (live?.[0] ?? trace[j][0]);
          if (state !== undefined)
            element("machine-step").insertAdjacentHTML(
              "beforeend",
              action("inspect-state:" + state, "Inspect state " + esc(m.states[state].name), "link"),
            );
        }
      };
    } catch (err) {
      if (valid) element("machine-trace").textContent = (err as Error).message;
      else {
        if (formula) element("state-preview").hidden = true;
        setError((err as Error).message);
      }
    }
  }
  root.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement;
    const { state, key, arc } = el.dataset;
    if (el.id === "machine-preset" || el.id === "find-state") return;
    if (el.dataset.destination !== undefined) {
      const to = stateId(m, el.value);
      el.setAttribute("aria-invalid", String(to < 0));
      if (to >= 0) m.transitions[+el.dataset.destination].to = to;
    }
    if (el.id === "machine-input") input = el.value;
    if (el.id === "machine-boundary") {
      m.boundary = (el.value || undefined) as Machine["boundary"];
      if (!m.boundary) input = field("machine-input").value = input.replaceAll("|", "");
    }
    if (state !== undefined) {
      if (key === "name") {
        m.states[+state].name = el.value;
        const option = root.querySelector<HTMLOptionElement>(`[data-option="${state}"]`);
        if (option) option.value = el.value;
        for (const target of root.querySelectorAll<HTMLInputElement>("[data-destination]"))
          if (m.transitions[+target.dataset.destination!].to === +state) {
            target.value = el.value;
            target.removeAttribute("aria-invalid");
          }
        root
          .querySelectorAll<HTMLSelectElement>("select[data-arc]")
          .forEach((select) => (select.options[+state].textContent = el.value));
      } else m.states[+state][key as "start" | "accept"] = el.checked;
    }
    if (arc !== undefined) {
      if (key === "on") m.transitions[+arc].on = el.value;
      else m.transitions[+arc][key as "from" | "to"] = Number(el.value);
    }
    if (formula && el.id.startsWith("formula-")) formula[el.id.slice(8) as keyof Formula] = el.value;
    update();
  });
  function load(config: Definition, remember = true) {
    currentState = transitionPage = 0;
    otherMode = undefined;
    previous = remember ? structuredClone(getDefinition()) : undefined;
    def = structuredClone(config);
    m = def.machine;
    formula = m.formula;
    input = m.examples[0]?.input ?? "12";
    visits = m.examples[0]?.visits;
    render();
  }
  root.addEventListener("keydown", (event) => {
    if ((event.target as HTMLElement).id === "find-state" && event.key === "Enter") {
      event.preventDefault();
      root.querySelector<HTMLButtonElement>('[data-machine="find-state"]')!.click();
    }
  });
  root.addEventListener("change", (event) => {
    const el = event.target as HTMLSelectElement;
    if (el.id === "machine-preset" && el.value !== "") load([...built, ...saved][+el.value]);
  });
  root.addEventListener("click", (event) => {
    const cmd = (event.target as HTMLElement).closest<HTMLElement>("[data-machine]")?.dataset.machine;
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-cut]");
    if (target) {
      const key = target.dataset.cut!;
      const id = target.closest("#sample-gaps") ? "sample-gaps" : "machine-grid-cuts";
      const left = element(id).querySelector(".cut-strip")!.scrollLeft;
      if (id === "sample-gaps") {
        const line = parseLine(input);
        input = field("machine-input").value = marked(line.cells, toggleCut(line.cuts, +key));
      } else cuts = pickCut(key, cuts, cells, p);
      update();
      element(id).querySelector(".cut-strip")!.scrollLeft = left;
      element(id).querySelector<HTMLElement>(`[data-cut="${key}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (!cmd) return;
    const [op, indexString] = cmd.split(":"),
      i = Number(indexString);
    try {
      if (op === "jump" || op === "build") {
        const section = root.querySelector(op === "jump" ? ".machine-test" : ".machine-build")!;
        section.scrollIntoView({ block: "start" });
        return;
      }
      if (op === "step") {
        inspect(i);
        return;
      }
      if (["inspect-state", "show-state", "find-state", "state-page", "follow"].includes(op)) {
        if (root.querySelector('[data-destination][aria-invalid="true"]'))
          throw Error("Choose an existing state as the destination.");
        const state =
          op === "find-state"
            ? stateId(m, field("find-state").value)
            : op === "follow"
              ? m.transitions[i].to
              : op === "state-page"
                ? currentState
                : i;
        if (!m.states[state]) throw Error("Enter an existing state name.");
        currentState = state;
        transitionPage = op === "state-page" ? i : 0;
        if (op === "inspect-state") {
          const firstActive = m.transitions.findIndex((t, k) => t.from === currentState && activeRows.has(k));
          if (firstActive >= 0)
            transitionPage = Math.floor(
              m.transitions.slice(0, firstActive).filter((t) => t.from === currentState).length /
                statePageSize,
            );
        }
        if (formula) (element("state-preview") as HTMLDetailsElement).open = true;
        const host = showState();
        if (valid) setError("");
        if (op === "inspect-state") host.scrollIntoView({ block: "start" });
        return;
      }
      if (op === "undo" && previous) {
        load(previous, false);
        return;
      }
      if (op === "formula" || op === "table") {
        if ((op === "formula") === !!formula) return;
        const next = otherMode ?? structuredClone(op === "formula" ? built[3] : built[0]);
        if (!otherMode) next.machine.boundary = m.boundary;
        otherMode = structuredClone(getDefinition());
        def = next;
        m = def.machine;
        currentState = transitionPage = 0;
        formula = m.formula;
        input = m.examples[0]?.input ?? "12";
        visits = m.examples[0]?.visits;
        render();
        return;
      }
      if (op === "convert") {
        if (!valid) throw Error("Correct the formula before converting to a table.");
        previous = otherMode;
        otherMode = structuredClone(getDefinition());
        def = getDefinition();
        formula = undefined;
        delete m.formula;
        generated = undefined;
        render();
        element("machine-fields").scrollIntoView({ block: "start" });
        return;
      }
      if (op === "save" || op === "store" || op === "apply" || op === "check") {
        update();
        if (!valid) return;
        const candidate = trial(index >= 0 || op === "apply" || op === "check");
        if (!candidate.label || !candidate.description) throw Error("Add a name and a rule for solvers.");
        if (!Number.isInteger(candidate.width) || candidate.width! < 1 || candidate.width! > 48)
          throw Error("Use a stroke width of 1 to 48.");
        if (op === "store") {
          const list = [
            structuredClone(getDefinition()),
            ...saved.filter((s) => s.label !== candidate.label),
          ];
          localStorage.setItem(savedKey(n), JSON.stringify(list));
          saved.splice(0, saved.length, ...list);
          saveChoices();
          element("machine-check").textContent = "Saved on this device for " + n + " × " + n + " grids.";
          return;
        }
        if (op === "check") {
          const grid = element("machine-grid-result");
          const trialPuzzle = { ...p, elements: [...p.elements] };
          if (index < 0) trialPuzzle.elements.push(candidate);
          else trialPuzzle.elements[index] = candidate;
          grid.textContent = "Checking solutions…";
          tasks.run<Search>(
            validate(trialPuzzle),
            { op: "count", cap: 100 },
            (r) => {
              grid.className = r.count === 0 ? "danger" : r.count === 1 ? "good" : "help";
              grid.textContent = `${r.count}${r.capped ? "+" : ""} solution${r.count === 1 ? "" : "s"} with this line.`;
            },
            (message) => (grid.textContent = message),
          );
          return;
        }
        save(candidate);
        return;
      }
      switch (op) {
        case "load":
          input = m.examples[i].input;
          visits = m.examples[i].visits;
          break;
        case "free":
          visits = undefined;
          break;
        case "clear":
          input = "";
          visits = undefined;
          break;
        case "copy-dots": {
          readSequence(input, n, true);
          const line = parseLine(input);
          if (line.cells.length !== cells.length)
            throw Error(`Use a test with ${cells.length} digits to copy dots.`);
          cuts = line.cuts;
          break;
        }
        case "read":
          input = readGrid();
          visits = gridVisits;
          break;
        case "remove":
          m.examples.splice(i, 1);
          break;
        case "pass":
        case "fail": {
          readSequence(input, n, !!m.boundary);
          const text = input.toUpperCase().replace(/[\s,]/g, "");
          if (visits && parseLine(input).cells.length !== visits.length)
            throw Error(`Use ${visits.length} digits to test this path.`);
          const old = m.examples.find((x) => x.input === text && x.visits?.join() === visits?.join());
          if (old) old.accept = op === "pass";
          else if (m.examples.length >= 64) throw Error("Remove a test to add another.");
          else m.examples.push({ input: text, accept: op === "pass", visits });
          break;
        }
        case "state":
          if (m.states.length >= (m.wide ? 4096 : 128)) throw Error("This table is at its state limit.");
          currentState = m.states.length;
          transitionPage = 0;
          m.states.push({ name: "State " + (m.states.length + 1), start: false, accept: false });
          break;
        case "state-remove":
          if (m.states.length === 1) throw Error("Keep at least one state.");
          previous = structuredClone(getDefinition());
          m.states.splice(i, 1);
          currentState = Math.min(i, m.states.length - 1);
          transitionPage = 0;
          m.transitions = m.transitions.filter((t) => t.from !== i && t.to !== i);
          for (const t of m.transitions) {
            if (t.from > i) t.from--;
            if (t.to > i) t.to--;
          }
          def = getDefinition();
          render();
          return;
        case "arc": {
          if (m.transitions.length >= (m.wide ? 65536 : 2048))
            throw Error("This table is at its transition limit.");
          const from = pagedTable(m) ? currentState : (m.transitions.at(-1)?.to ?? 0);
          currentState = from;
          transitionPage = Math.floor(m.transitions.filter((t) => t.from === from).length / statePageSize);
          m.transitions.push({ from, on: "*", to: m.states.length - 1 });
          break;
        }
        case "arc-remove":
          m.transitions.splice(i, 1);
          break;
      }
      if (op.startsWith("arc") || op === "state") fields();
      field("machine-input").value = input;
      update();
      if (op === "state" || op === "arc") {
        const next = root.querySelector<HTMLInputElement>(
          op === "state"
            ? `input[data-state="${m.states.length - 1}"]`
            : `input[data-arc="${m.transitions.length - 1}"]`,
        );
        next?.focus();
        next?.select();
      } else if (op === "load" || op === "clear" || op === "read") {
        field("machine-input").focus();
        field("machine-input").select();
      }
    } catch (err) {
      setError((err as Error).message);
    }
  });
  render();
  return () => tasks.cancel();
}
