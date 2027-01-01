import {
  type Blocks,
  type Branch,
  branchCount,
  branchLabel,
  joins,
  type Condition,
  amounts,
  buildMachine,
  comparisons,
  digitMeasures,
  matches,
  measure,
  pairMeasures,
  passes,
  ruleText,
} from "./blocks.js";
import { marked, parseLine, splitAt, toggleCut } from "./segments.js";
import { strip } from "./segment-editor.js";
import { icon } from "./icons.js";
import { compileMachine, readSequence, testMachine } from "./machine.js";
import { type ElementSpec, range, symbol, tools } from "./model.js";
import { ib } from "./ui.js";

interface Draft {
  rule: Blocks;
  run?: "line" | "each" | "sums";
  sample: string;
  selected: number;
}
// Keep the blocks around while the setter tries the generated line in the editor.
const drafts = new Map<number, Draft>();
function example(n: number, key = "two"): Draft {
  const gap: Condition = { measure: "gap", comparison: "ge", value: Math.ceil(n / 2) };
  const rule: Blocks = { scope: "pairs", join: "any", tests: [gap], amount: "all", count: 1 };
  if (key === "nested")
    return {
      rule: {
        ...rule,
        join: "count",
        operator: "ge",
        threshold: 2,
        tests: [
          { measure: "gap", comparison: "eq", value: 1 },
          {
            join: "any",
            tests: [
              { measure: "sum", comparison: "eq", value: 5 },
              { measure: "sum", comparison: "eq", value: 10 },
            ],
          },
          { measure: "rise", comparison: "gt", value: 0 },
        ],
      },
      sample: "2341",
      selected: 0,
    };
  if (key === "sums") return { rule, run: "sums", sample: n >= 5 ? "14|5|23" : "13|4|31", selected: 0 };
  if (key === "each") return { ...example(n, "odd"), sample: "12|43|1", run: "each" };
  if (key === "whispers") return { rule, sample: "1" + symbol(n) + "2" + symbol(n - 1), selected: 0 };
  if (key === "odd")
    return {
      rule: {
        ...rule,
        scope: "digits",
        amount: "exact",
        tests: [{ measure: "parity", comparison: "eq", value: 1 }],
      },
      sample: "214",
      selected: 1,
    };
  const large = n >= 8;
  return {
    rule: {
      ...rule,
      tests: [
        { measure: "sum", comparison: "eq", value: large ? 10 : n + 1 },
        { ...gap, value: large ? 5 : n - 1 },
      ],
      amount: "exact",
      count: 2,
    },
    sample: large ? "18253" : "1" + n + "2" + (n - 1),
    selected: 1,
  };
}

export function visualPreview(root: HTMLElement, n: number, open: (e: ElementSpec) => void) {
  const draft = drafts.get(n) ?? example(n);
  drafts.set(n, draft);
  const { rule } = draft;
  const el = (id: string) => root.querySelector<HTMLElement>("#vr-" + id)!;
  const action = (op: string, label: string, attrs = "") =>
    `<button type="button" data-vr="${op}" ${attrs}>${label}</button>`;
  const select = (name: string, label: string, options: Record<string, string>, value: string) =>
    `<select data-vr="${name}" aria-label="${label}">${Object.entries(options)
      .map(([key, text]) => `<option value="${key}" ${value === key ? "selected" : ""}>${text}</option>`)
      .join("")}</select>`;
  const number = (name: string, label: string, value: number) =>
    `<input data-vr="${name}" aria-label="${label}" type="number" value="${Number.isFinite(value) ? value : ""}" ${name === "count" ? 'min="0" inputmode="numeric"' : ""}>`;
  root.innerHTML = `<div class="spread machine-top"><h2>Visual rule <small>Preview</small></h2>
    <div class="flex"><select id="vr-preset" aria-label="Load example"><option value="" disabled selected>Examples</option>
    <option value="nested">Two of three tests</option><option value="sums">Equal segment sums</option><option value="each">One odd per segment</option><option value="two">Two matching pairs</option><option value="whispers">German whispers</option><option value="odd">One odd digit</option></select>${ib("dismiss", "Close", "close")}</div></div>
    <div class="vr-body"><section id="vr-blocks" class="stack" aria-label="Rule blocks"></section>
    <section class="stack vr-lab"><div class="spread"><label for="vr-sample">Try a line</label><b id="vr-outcome" aria-live="polite"></b></div>
    <input id="vr-sample" spellcheck="false" autocapitalize="characters" maxlength="512" ${n <= 9 ? 'inputmode="numeric"' : ""}>
    <div id="vr-gaps"></div><div id="vr-trace" class="stack"></div></section></div>
    <div class="vr-bottom"><div class="grow"><b>Rule for solvers</b><p id="vr-rule" class="help"></p></div>
    <div class="vr-convert">${action("open", "Open as state machine" + icon("right"), 'class="primary" id="vr-open"')}<small>Blocks reset on reload.</small></div></div>`;
  const sample = el("sample") as HTMLInputElement;
  let generated: ElementSpec | undefined;
  let sequence: number[] = [];
  let replacement = 0;
  function testFields(t: Condition, i: number) {
    if (t.measure === "parity")
      return select("parity:" + i, "Parity " + (i + 1), { 0: "Even", 1: "Odd" }, String(t.value));
    return (
      select("comparison:" + i, "Comparison " + (i + 1), comparisons, t.comparison) +
      number("value:" + i, "Value " + (i + 1), t.value)
    );
  }
  function explain(t: Condition, a: number, b: number) {
    const ok = passes(t, a, b);
    const value = measure(t.measure, a, b);
    const result =
      t.measure === "parity" ? (value ? "Odd" : "Even") : `${value} ${comparisons[t.comparison]} ${t.value}`;
    return `<div class="spread"><span>${{ ...pairMeasures, ...digitMeasures }[t.measure]}</span><b class="${ok ? "good" : "muted"}">${result} ${ok ? "✓" : "×"}</b></div>`;
  }
  const branches: Branch[] = [];
  const leaves: Condition[] = [];
  const fresh = (): Condition => ({
    measure: rule.scope === "pairs" ? "gap" : "digit",
    comparison: "eq",
    value: 1,
  });
  function branchFields(branch: Branch, remove = "", depth = 0): string {
    const id = branches.push(branch) - 1;
    const prefix = id ? "Group " + id : "Match";
    const head = `<div class="flex vr-heading"><b>${prefix}</b>${select("join:" + id, prefix, joins, branch.join)}${remove}</div>`;
    const threshold =
      branch.join === "count"
        ? `<div class="flex vr-threshold"><span>True branches</span>${select("operator:" + id, "Compare " + prefix, comparisons, branch.operator ?? "eq")}${number("threshold:" + id, "Threshold " + prefix, branch.threshold ?? 1)}</div>`
        : "";
    const rows = branch.tests
      .map((t, i) => {
        const label = "join" in t ? "group" : "test";
        const del =
          branch.tests.length > 1
            ? action(
                "remove:" + id + ":" + i,
                icon("close"),
                `aria-label="Remove ${label} ${i + 1} from ${prefix}"`,
              )
            : "";
        if ("join" in t) return branchFields(t, del, depth + 1);
        const index = leaves.push(t) - 1;
        return `<div class="vr-test">${select("measure:" + index, "Measure " + (index + 1), rule.scope === "pairs" ? pairMeasures : digitMeasures, t.measure)}${testFields(t, index)}${del}</div>`;
      })
      .join("");
    const tools =
      action("add:" + id, icon("plus") + "Test", 'class="link" aria-label="Add test to ' + prefix + '"') +
      action("group:" + id, icon("plus") + "Group", 'class="link" aria-label="Add group to ' + prefix + '"');
    return `<div class="vr-branch ${depth ? "vr-child" : ""} ${depth > 2 ? "vr-deep" : ""}">${head}${threshold}${rows}<div class="vr-add">${tools}</div></div>`;
  }
  function explainBranch(branch: Branch, a: number, b: number): string {
    const hit = matches(branch, a, b),
      count = branchCount(branch, a, b);
    return `<div class="vr-result"><div class="spread"><b>${branchLabel(branch)}</b><b class="${hit ? "good" : "danger"}">${count} of ${branch.tests.length} pass ${hit ? "✓" : "×"}</b></div>${branch.tests.map((t) => ("join" in t ? explainBranch(t, a, b) : explain(t, a, b))).join("")}</div>`;
  }
  function render() {
    const pairs = rule.scope === "pairs";
    leaves.length = branches.length = 0;
    const count = rule.amount !== "all" && rule.amount !== "none";
    const sums = draft.run === "sums";
    el("open").innerHTML = (sums ? "Use segment sum line" : "Open as state machine") + icon("right");
    el("blocks").innerHTML =
      `<div class="vr-block flex"><b>Run</b>${select("run", "Run rule on", { line: "Whole line", each: "Each segment", sums: "Compare segment sums" }, draft.run ?? "line")}</div>` +
      (sums
        ? `<div class="vr-block vr-match"><b>Split at dots</b><p>Each dot falls between two cells. Region borders have no effect.</p></div>
      <div class="vr-block vr-target"><b>Require equal sums</b><p>The segments can have different lengths and may contain just one digit.</p></div>`
        : `<div class="vr-block flex"><b>Read</b>${select("scope", "Read", { pairs: "Each adjacent pair", digits: "Each digit" }, rule.scope)}</div>
      <div class="vr-block vr-match">${branchFields(rule)}</div>
      <div class="vr-block vr-target flex"><b>Require</b>${select("amount", "Require", amounts, rule.amount)}${count ? number("count", "Match count", rule.count) : ""} <span id="vr-unit">${count ? "matches" : pairs ? "of the pairs" : "of the digits"}</span></div>`);
    sample.value = draft.sample;
    update();
  }

  // Use the compiled solver for both the verdict and replacement candidates.
  // The block interpreter explains how each individual match was counted.
  function update() {
    generated = undefined;
    if (draft.run !== "sums" && rule.amount !== "all" && rule.amount !== "none")
      el("unit").textContent = rule.count === 1 ? "match" : "matches";
    const trace = el("trace"),
      verdict = el("outcome"),
      text = el("rule");
    const next = el("open") as HTMLButtonElement;
    verdict.textContent = "";
    next.disabled = true;
    trace.innerHTML = "";
    const gaps = el("gaps");
    gaps.innerHTML = "";
    trace.classList.remove("danger");
    text.textContent = "";
    const pairs = rule.scope === "pairs";
    try {
      const segmented = draft.run === "each" || draft.run === "sums";
      const { cells, cuts, text: sampleText } = parseLine(draft.sample);
      if (segmented && /^[1-9A-G?]+$/.test(cells))
        gaps.innerHTML = strip([...cells], cuts) + '<p class="help">Tap a gap or type | to toggle a dot.</p>';
      if (draft.run === "sums") {
        text.textContent = tools.segmentSum[1];
        readSequence(draft.sample, n, true);
        if (cells.includes("?") || cells.length < 2) throw Error("Enter at least two filled digits.");
        if (!cuts.length) throw Error("Tap a gap to split the line into segments.");
        const groups = splitAt([...cells], cuts);
        const totals = groups.map((g) => g.reduce((sum, c) => sum + parseInt(c, 17), 0));
        const ok = totals.every((sum) => sum === totals[0]);
        verdict.className = ok ? "good" : "danger";
        verdict.textContent = ok ? "✓ Passes" : "× Fails";
        trace.innerHTML = `<div class="vr-inspect"><b>${totals.length} segments</b>${groups.map((g, i) => `<div class="spread"><span>${g.join(" + ")}</span><b class="${totals[i] === totals[0] ? "good" : "danger"}">${totals[i]}</b></div>`).join("")}</div><p class="help">Draw a line and adjust the dots on its path.</p>`;
        generated = { kind: "segmentSum", cells: [], cuts };
        next.disabled = false;
        return;
      }
      const machine = buildMachine(rule, n, segmented);
      const compiled = compileMachine(machine, n);
      const description = ruleText(rule);
      text.textContent = segmented
        ? description.replace("Read from the bulb.", "Start fresh at each dot.")
        : description;
      generated = {
        kind: "machine",
        cells: [],
        label: pairs ? "Pair rule" : "Digit rule",
        description: segmented ? description.replace("Read from the bulb. ", "") : description,
        cuts: segmented ? cuts : undefined,
        machine,
      };
      next.disabled = false;
      const masks = readSequence(draft.sample, n, segmented);
      if (cells.length < 2 || draft.sample.includes("?"))
        throw Error("Use at least two filled digits. Try blanks in the state machine editor.");
      sequence = [...cells].map((c) => parseInt(c, 17));
      const accepted = testMachine(compiled, masks).accepted === true;
      machine.examples.push({ input: sampleText, accept: accepted });
      verdict.textContent = accepted ? "✓ Passes" : "× Fails";
      verdict.className = accepted ? "good" : "danger";
      const groups = splitAt(sequence, cuts).map((group, j) => {
        const offset = cuts[j - 1] ?? 0;
        const items = group.slice(+pairs).map((b, i) => ({
          a: group[i],
          b,
          hit: matches(rule, group[i], b),
          position: offset + i + Number(pairs),
          segment: j,
        }));
        const ok = cuts.length
          ? testMachine(compiled, readSequence(group.map(symbol).join(""), n)).accepted
          : accepted;
        return { items, ok };
      });
      const items = groups.flatMap((g) => g.items);
      const summary = segmented
        ? `<div class="vr-segments">${groups.map(({ items, ok }, j) => `<b class="${ok ? "good" : "danger"}">Segment ${j + 1} · ${items.filter((t) => t.hit).length}/${items.length} ${ok ? "✓" : "×"}</b>`).join("")}</div>`
        : "";
      if (!items.length) {
        trace.innerHTML = summary + "<p>No adjacent pairs inside these segments.</p>";
        return;
      }
      const index = Math.min(draft.selected, items.length - 1);
      draft.selected = index;
      const { a, b, hit, position, segment } = items[index];
      const name = (a: number, b: number) => (pairs ? symbol(a) + "–" + symbol(b) : symbol(b));
      const total = items.filter((item) => item.hit).length;
      replacement = position;
      const pos = position;
      masks[pos + segment] = (1 << n) - 1;
      const allowed = testMachine(compiled, masks).support[pos + segment] ?? 0;
      trace.innerHTML = `${summary}<div class="spread"><b>${total} of ${items.length} ${pairs ? "pair" : "digit"}${items.length === 1 ? " matches" : "s match"}</b><small>Tap to inspect</small></div>
        <div class="vr-items">${items.map(({ a, b, hit }, i) => action("item:" + i, name(a, b) + (hit ? " ✓" : " ×"), `aria-pressed="${i === index}" class="${hit ? "hit" : ""}"`)).join("")}</div>
        <div class="vr-inspect"><b>${segmented ? "Segment " + (segment + 1) + " · " : ""}${name(a, b)} ${hit ? "counts once" : "doesn’t count"}</b>
        ${explainBranch(rule, a, b)}</div>
        <div><b>Replace digit ${pos + 1}</b><p class="help">Green choices pass the line rule alone.</p></div>
        <div class="vr-items vr-digits">${range(n)
          .map((i) =>
            action(
              "replace:" + (i + 1),
              symbol(i + 1),
              `class="${allowed & (1 << i) ? "hit" : ""}" aria-pressed="${i + 1 === b}" aria-label="${symbol(i + 1)} ${allowed & (1 << i) ? "passes" : "fails"}"`,
            ),
          )
          .join("")}</div>`;
    } catch (error) {
      trace.classList.add("danger");
      const message = (error as Error).message;
      trace.textContent = message;
      if (
        /^(No line|These tests cannot)/.test(message) &&
        /^[1-9A-G]+$/i.test(draft.sample) &&
        draft.sample.length >= 2
      ) {
        const values = Array.from(draft.sample, (c) => parseInt(c, 17));
        if (values.every((d) => d <= n)) {
          const i = Math.min(draft.selected, values.length - 1 - Number(pairs));
          verdict.textContent = "× Fails";
          verdict.className = "danger";
          const detail = document.createElement("div");
          detail.className = "vr-inspect";
          detail.innerHTML = explainBranch(rule, values[i], values[i + Number(pairs)]);
          trace.append(detail);
        }
      }
      if (!generated && !text.textContent) text.textContent = "Complete the blocks to generate a rule.";
    }
  }
  root.addEventListener("input", (event) => {
    const field = event.target as HTMLInputElement;
    if (field === sample) draft.sample = field.value;
    else if (field.type === "number") {
      const [op, i] = field.dataset.vr!.split(":");
      if (op === "count") rule.count = field.valueAsNumber;
      else if (op === "threshold") branches[+i].threshold = field.valueAsNumber;
      else leaves[+i].value = field.valueAsNumber;
    } else return;
    update();
  });
  root.addEventListener("change", (event) => {
    const field = event.target as HTMLSelectElement;
    if (field === el("preset")) {
      const next = example(n, field.value);
      delete rule.operator;
      delete rule.threshold;
      Object.assign(rule, next.rule);
      draft.sample = next.sample;
      draft.run = next.run;
      draft.selected = next.selected;
      field.value = "";
    } else {
      if (field.tagName !== "SELECT") return;
      const [op, i] = field.dataset.vr!.split(":");
      if (op === "run") {
        draft.run = field.value as Draft["run"];
        if (draft.run === "line") draft.sample = draft.sample.replaceAll("|", "");
      } else if (op === "scope") {
        rule.scope = field.value as Blocks["scope"];
        for (const t of leaves) t.measure = rule.scope === "pairs" ? "sum" : "digit";
      } else if (op === "measure") {
        const test = leaves[+i];
        test.measure = field.value as Condition["measure"];
        if (test.measure === "parity") {
          test.comparison = "eq";
          test.value = test.value === 0 ? 0 : 1;
        }
      } else if (op === "parity") leaves[+i].value = Number(field.value);
      else if (op === "comparison") leaves[+i].comparison = field.value as Condition["comparison"];
      else if (op === "join") branches[+i].join = field.value as Branch["join"];
      else if (op === "operator") branches[+i].operator = field.value as Branch["operator"];
      else if (op === "amount") {
        rule.amount = field.value as Blocks["amount"];
        if (!Number.isInteger(rule.count) || rule.count < 0) rule.count = 1;
      }
    }
    render();
    root.querySelector<HTMLElement>(`[data-vr="${field.dataset.vr}"]`)?.focus({ preventScroll: true });
  });
  root.addEventListener("click", (event) => {
    const gap = (event.target as Element).closest<HTMLButtonElement>("[data-cut]");
    if (gap) {
      const left = el("gaps").querySelector(".cut-strip")!.scrollLeft;
      const { cells, cuts } = parseLine(draft.sample);
      const i = Number(gap.dataset.cut);
      sample.value = draft.sample = marked(cells, toggleCut(cuts, i));
      update();
      el("gaps").querySelector(".cut-strip")!.scrollLeft = left;
      el("gaps").querySelector<HTMLButtonElement>(`[data-cut="${i}"]`)?.focus({ preventScroll: true });
      return;
    }
    const key = (event.target as Element).closest<HTMLButtonElement>("button[data-vr]")?.dataset.vr;
    if (!key) return;
    const [op, value, at] = key.split(":");
    if (op === "open" && generated) open(generated);
    if (["add", "group", "remove"].includes(op)) {
      const parent = branches[+value];
      const child: Branch = { join: "all", tests: [fresh(), fresh()] };
      const leaf = fresh();
      if (op === "remove") parent.tests.splice(+at, 1);
      else parent.tests.push(op === "add" ? leaf : child);
      render();
      const focus =
        op === "group"
          ? "join:" + branches.indexOf(child)
          : op === "add"
            ? "measure:" + leaves.indexOf(leaf)
            : "join:" + branches.indexOf(parent);
      el("blocks").querySelector<HTMLElement>(`[data-vr="${focus}"]`)?.focus();
    }
    if (op === "item" || op === "replace") {
      if (op === "item") draft.selected = +value;
      else {
        sequence[replacement] = +value;
        sample.value = draft.sample = marked(sequence.map(symbol).join(""), parseLine(draft.sample).cuts);
      }
      update();
      root.querySelector<HTMLElement>(`[data-vr="${key}"]`)?.focus({ preventScroll: true });
    }
  });
  render();
}
