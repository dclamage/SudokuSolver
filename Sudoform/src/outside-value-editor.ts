import { equation } from "./tomtom-values.js";
import { symbol, type ElementSpec, type Puzzle } from "./model.js";
import { largestSubset } from "./rellik.js";
import type { OutsideValues, ValueRow } from "./outside-values.js";
import { Tasks } from "./session.js";

function skyline(row: ValueRow, hidden: boolean) {
  const line = row.view!;
  let peak = 0, first = -1;
  const records: number[] = [];
  const bars = line.map((height, i) => {
    const seen = height > peak;
    if (seen) {
      peak = height;
      records.push(height);
    } else if (first < 0) first = i;
    const color = seen ? "seen" : hidden && i === first ? "blocked" : "";
    return `<span class="${color}" style="--height:${100 * height / line.length}%">${symbol(height)}</span>`;
  });
  const detail = hidden
    ? `${line[first - 1]} blocks ${row.value}, the first hidden height.`
    : `${row.value} visible (${records.join(", ")}).`;
  return `<div class="ov-buildings" role="img" aria-label="Heights from the clue, ${line.join(", ")}">${bars.join("")}</div>
    <small>Example from the clue side. ${detail}</small>`;
}

export function outsideValueEditor(host: HTMLElement, p: Puzzle, e: ElementSpec, index: number, cap = 512) {
  const task = new Tasks();
  const form = host.closest("form")!;
  const input = form.querySelector<HTMLInputElement>("#value")!;
  const operation = form.querySelector<HTMLSelectElement>("#operation");
  const placeSum = index < 0 && (e.kind === "killer" || e.kind === "sum" || e.kind === "lunchbox");
  form.classList.toggle("new-sum", placeSum);
  const op = () => (operation?.value || undefined) as ElementSpec["operation"];
  const hint = placeSum
    ? 'Choose a sum to place it. <span class="wide">Or type it and draw the next clue. </span>Counts show remaining solutions.'
    : e.kind === "rellik"
      ? "Each choice forbids a subset sum. A solution may work for several choices."
      : "Below each clue, see how many solutions remain.";
  host.innerHTML = `<div class="spread wrap"><strong>Possible values</strong>${p.intentions?.length ? '<label class="ov-intent"><input type="checkbox">Keep all intentions</label>' : ""}</div>
 <p class="help">${index < 0 ? "" : "Without the old clue. "}${hint} ≥ means at least.</p>
 <div class="ov-options" role="group" aria-label="Possible clue values"></div>
 <div class="ov-skyline"></div>
 <p class="help ov-message" role="status"></p>`;
  const protect = host.querySelector("input");
  const heading = host.querySelector("strong")!;
  const panel = host.querySelector<HTMLElement>(".ov-options")!;
  const view = host.querySelector<HTMLElement>(".ov-skyline")!;
  const status = host.querySelector<HTMLElement>(".ov-message")!;
  let result: OutsideValues | undefined;
  function select() {
    const value = input.valueAsNumber;
    const buttons = panel.querySelectorAll("button");
    let found = false;
    for (const b of buttons) {
      const match = +b.value === value;
      b.setAttribute(placeSum ? "aria-current" : "aria-pressed", String(match));
      if (match) found = true;
    }
    const row = result?.rows.find((r) => !input.value || r.value === value);
    if (e.kind === "tomtom") view.textContent = row?.view ? "Example: " + equation(row, op()) : "";
    else view.innerHTML = row?.view ? skyline(row, e.kind === "hiddenSky") : "";
    if (!result) return;
    if (e.kind === "rellik" && value > largestSubset(p.n, e.cells.length)) {
      status.classList.remove("conflict");
      status.textContent = "Above the largest possible sum. Only the no-repeat rule applies.";
      return;
    }
    const impossible = result.complete && (!buttons.length || (Number.isInteger(value) && !found));
    status.classList.toggle("conflict", impossible);
    status.textContent = impossible
      ? buttons.length
        ? "This value leaves no solutions."
        : e.kind === "rellik"
          ? `No forbidden sum from 1 to ${largestSubset(p.n, e.cells.length)} leaves a solution.`
          : "No clue value leaves a solution."
      : task.pending
        ? "Checking more values…"
        : result.complete
          ? ""
          : "Partial list. Other values may work.";
  }
  function show(update: OutsideValues) {
    result = update;
    heading.textContent = update.complete
      ? `Possible values (${update.rows.length})`
      : `Found so far (${update.rows.length})`;
    // Keep existing buttons alive when a later batch fills gaps so taps
    // and keyboard focus survive the update.
    let prev = panel.firstElementChild as HTMLButtonElement | null;
    for (const r of update.rows) {
      const b = prev && +prev.value === r.value ? prev : document.createElement("button");
      if (b !== prev) {
        b.value = String(r.value);
        b.style.gridColumn = Math.abs(r.value) >= 100000 ? "span 2" : "";
        b.type = "button";
        b.onclick = () => {
          input.value = b.value;
          if (placeSum) return form.requestSubmit();
          select();
        };
        panel.insertBefore(b, prev);
      }
      b.title = e.kind === "tomtom" && r.view ? equation(r, op()) : "";
      b.innerHTML = `<strong>${r.value}</strong><small>${r.exact ? "" : "≥"}${r.count}</small>`;
      b.classList.toggle("unique", r.exact && r.count === 1);
      b.setAttribute(
        "aria-label",
        `${placeSum ? "Place sum " : ""}${r.value}, ${r.exact ? "" : "at least "}${r.count} solution${r.count === 1 ? "" : "s"} left`,
      );
      prev = b.nextElementSibling as HTMLButtonElement | null;
    }
    select();
  }
  function refresh() {
    result = undefined;
    heading.textContent = "Possible values";
    panel.replaceChildren();
    view.replaceChildren();
    status.classList.remove("conflict");
    status.textContent = "Checking possible values…";
    const clue = operation ? { ...e, operation: op() } : e;
    task.run<OutsideValues>(
      p,
      { op: "outside-values", e: clue, index, cap, protect: protect?.checked ?? false },
      show,
      (msg) => {
        result = undefined;
        status.textContent = msg;
      },
      show,
    );
  }
  input.addEventListener("input", select);
  operation?.addEventListener("change", refresh);
  protect?.addEventListener("change", refresh);
  refresh();
  return () => task.cancel();
}
