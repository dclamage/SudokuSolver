import type { ElementSpec, Puzzle } from "./model.js";
import type { OutsideValues } from "./outside-values.js";
import { Tasks } from "./session.js";

export function outsideValueEditor(host: HTMLElement, p: Puzzle, e: ElementSpec, index: number) {
  const task = new Tasks();
  const input = host.closest("form")!.querySelector<HTMLInputElement>("#value")!;
  host.innerHTML = `<div class="spread wrap"><strong>Possible values</strong>${p.intentions?.length ? '<label class="ov-intent"><input type="checkbox">Keep all intentions</label>' : ""}</div>
 <p class="help">${index < 0 ? "" : "Without the old clue. "}Below each clue, see how many solutions remain. ≥ means at least.</p>
 <div class="ov-options" role="group" aria-label="Possible clue values"></div>
 <p class="help ov-message" role="status"></p>`;
  const protect = host.querySelector("input");
  const heading = host.querySelector("strong")!;
  const panel = host.querySelector<HTMLElement>(".ov-options")!;
  const status = host.querySelector<HTMLElement>(".ov-message")!;
  let result: OutsideValues | undefined;
  function select() {
    const value = input.valueAsNumber;
    const buttons = panel.querySelectorAll("button");
    let found = false;
    for (const b of buttons) {
      const match = +b.value === value;
      b.setAttribute("aria-pressed", String(match));
      if (match) found = true;
    }
    if (!result) return;
    const impossible = result.complete && (!buttons.length || (Number.isInteger(value) && !found));
    status.classList.toggle("conflict", impossible);
    status.textContent = impossible
      ? buttons.length
        ? "This value leaves no solutions."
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
        b.type = "button";
        b.onclick = () => {
          input.value = b.value;
          select();
        };
        panel.insertBefore(b, prev);
      }
      b.innerHTML = `<strong>${r.value}</strong><small>${r.exact ? "" : "≥"}${r.count}</small>`;
      b.classList.toggle("unique", r.exact && r.count === 1);
      b.setAttribute(
        "aria-label",
        `${r.value}, ${r.exact ? "" : "at least "}${r.count} solution${r.count === 1 ? "" : "s"} left`,
      );
      prev = b.nextElementSibling as HTMLButtonElement | null;
    }
    select();
  }
  function refresh() {
    result = undefined;
    heading.textContent = "Possible values";
    panel.replaceChildren();
    status.classList.remove("conflict");
    status.textContent = "Checking possible values…";
    task.run<OutsideValues>(
      p,
      { op: "outside-values", e, index, protect: protect?.checked ?? false },
      show,
      (msg) => {
        result = undefined;
        status.textContent = msg;
      },
      show,
    );
  }
  input.addEventListener("input", select);
  protect?.addEventListener("change", refresh);
  refresh();
  return () => task.cancel();
}
