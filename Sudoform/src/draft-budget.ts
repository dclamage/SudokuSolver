import type { Tally } from "./edit-outcomes.js";
import type { DraftReport } from "./draft-analysis.js";
import type { Puzzle } from "./model.js";
import { markedEdges, undecidedEdges } from "./undecided.js";
import { validBudget, type MarkerBudget, type MarkerBudgets } from "./marker-target.js";

export const budgetControls = `<div id="dm-budget">
  <div class="spread">
    <label class="flex"><input id="dm-enable" type="checkbox">Marker budget</label>
    <small id="dm-placed"></small>
    <button class="link" type="button" aria-controls="dm-target" id="dm-adjust" hidden></button>
  </div>
  <b id="dm-feasible" role="status" hidden></b>
  <div id="dm-target" hidden>
    <div class="flex">
      <select id="dm-op" aria-label="Budget comparison"><option value="exact">Exactly</option><option value="most">At most</option><option value="least">At least</option></select>
      <input id="dm-number" type="number" aria-label="Total marked edges" inputmode="numeric" min="0" max="480" step="1">
      <span>marked edges</span>
    </div>
    <div id="dm-totals"></div>
    <small>Private to this puzzle on this device. Each marked edge counts once.</small>
  </div>
</div>`;

export function zero(t?: Tally) {
  return !!t && !t.capped && !t.count;
}

export function quantity(t: Tally | undefined, unit: string) {
  if (!t) return "Unknown " + unit + "s";
  const n = t.count + Number(t.capped);
  return (t.capped ? "≥" : "") + n + " " + unit + (n === 1 ? "" : "s");
}

export function draftBudget(host: HTMLElement, saved: MarkerBudgets, recheck: () => void) {
  const panel = host.querySelector<HTMLElement>("#dm-budget")!;
  const toggle = panel.querySelector<HTMLInputElement>("#dm-enable")!;
  const op = panel.querySelector<HTMLSelectElement>("#dm-op")!;
  const amount = panel.querySelector<HTMLInputElement>("#dm-number")!;
  const status = panel.querySelector<HTMLElement>("#dm-feasible")!;
  const totals = panel.querySelector<HTMLElement>("#dm-totals")!;
  const edit = panel.querySelector<HTMLButtonElement>("#dm-adjust")!;
  const fields = panel.querySelector<HTMLElement>("#dm-target")!;
  let expanded = true;
  const staged = new Map(saved);
  const defaults = new Map<string, MarkerBudget>();
  let key: string | undefined;
  let suggested = 0;

  const current = () => (key ? staged.get(key) : undefined);
  function resize(show: boolean) {
    expanded = show;
    const target = current();
    edit.hidden = status.hidden = !target;
    fields.hidden = !target || !expanded;
    edit.setAttribute("aria-expanded", String(!fields.hidden));
    if (target) {
      const prefix = target.op === "least" ? "≥" : target.op === "most" ? "≤" : "=";
      edit.textContent = expanded ? "Done ↑" : prefix + target.count + " · Edit";
      edit.disabled = !validBudget(target);
    }
  }
  edit.onclick = () => resize(!expanded);
  const dirty = () =>
    saved.size !== staged.size ||
    [...staged].some(([k, v]) => {
      const old = saved.get(k);
      return old?.op !== v.op || old.count !== v.count;
    });
  function change() {
    if (!key) return;
    const value: MarkerBudget = { op: op.value as MarkerBudget["op"], count: amount.valueAsNumber };
    if (toggle.checked) {
      staged.set(key, value);
      if (validBudget(value)) defaults.set(key, value);
    } else staged.delete(key);
    recheck();
  }
  toggle.onchange = () => {
    expanded = true;
    if (toggle.checked) {
      amount.value = String(defaults.get(key!)?.count ?? suggested);
      op.value = defaults.get(key!)?.op ?? "exact";
    }
    change();
    if (toggle.checked) {
      amount.focus();
      amount.select();
      panel.scrollIntoView({ block: "nearest" });
    }
  };
  amount.oninput = change;
  op.onchange = change;
  totals.onclick = (e) => {
    const target = (e.target as Element).closest<HTMLButtonElement>("[data-total]");
    if (!target) return;
    amount.value = target.dataset.total!;
    op.value = "exact";
    change();
  };

  function render(p: Puzzle, family: string, preview: boolean, report?: DraftReport) {
    if (key !== family) {
      key = family;
      expanded = true;
      const target = current();
      toggle.checked = !!target;
      if (target) {
        op.value = target.op;
        amount.value = String(target.count);
        defaults.set(family, target);
      }
    }
    panel.hidden = preview;
    if (preview) return;
    const placed = markedEdges(p.elements, family).size;
    const left = undecidedEdges(p, family).length;
    const sample = report?.proposal;
    suggested = placed + (sample ? sample.filter((d) => d.brush !== "blank").length : Math.round(left / 3));
    panel.querySelector("#dm-placed")!.textContent = placed + " placed";
    resize(expanded);
    if (!toggle.checked) return;
    const result = report?.budget;
    const invalid = !validBudget(current()!);
    const reason = invalid ? "Enter a whole number from 0 to 480." : result?.reason;
    status.classList.toggle("danger", !!reason || zero(result?.answers));
    status.textContent =
      reason ??
      (!result
        ? "Checking budget…"
        : zero(result.answers)
          ? "No completion fits this budget."
          : quantity(result.answers, "answer") + " · " + quantity(result.designs, "layout"));
    const list = result?.totals ?? [];
    const near =
      list.length <= 8
        ? list
        : [...list]
            .sort((a, b) => Math.abs(a - amount.valueAsNumber) - Math.abs(b - amount.valueAsNumber))
            .slice(0, 6)
            .concat(list[0], list.at(-1)!)
            .sort((a, b) => a - b);
    totals.hidden = !list.length;
    if (!list.length) return;
    const html =
      "<small>" +
      (result?.exhaustive && list.length <= 8 ? "Possible" : "Seen") +
      "</small>" +
      [...new Set(near)]
        .map(
          (n) =>
            `<button type="button" class="btn" data-total="${n}" aria-label="Exactly ${n} marked edges" aria-pressed="${op.value === "exact" && amount.valueAsNumber === n}">${n}</button>`,
        )
        .join("");
    if (totals.innerHTML !== html) totals.innerHTML = html;
  }
  function focusGrid() {
    if (current() && validBudget(current()!) && window.matchMedia("(max-width: 720px)").matches)
      resize(false);
  }
  return {
    render,
    current,
    focusGrid,
    changed: () => (dirty() ? staged : undefined),
    valid: () => [...staged.values()].every(validBudget),
  };
}
