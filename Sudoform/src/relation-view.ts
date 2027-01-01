import { cloneIndex, digitList, type Category } from "./color-facts.js";
import { type Puzzle, rc, range, symbol } from "./model.js";
import type { Intention } from "./intention-model.js";
import { escapeHtml as esc } from "./icons.js";
import { heading } from "./ui.js";
import { Tasks } from "./session.js";
import { relationGoal, type RelationReport, type RelationRequest } from "./relation-survey.js";

export function relationView(
  host: HTMLElement,
  p: Puzzle,
  start: number,
  categories: Category[],
  intend?: (goal: Intention) => void,
  back?: () => void,
) {
  const n = p.n,
    all = range(n * n),
    ids = cloneIndex(p);
  const tasks = new Tasks();
  let reference = start,
    selected = -1,
    sample = -1;
  let data: RelationReport | undefined;
  const el = (name: string) => host.querySelector<HTMLButtonElement>("#rel-" + name)!;
  const names = ids.map((id, i) => rc(i, n) + (id.labels.length ? " · " + id.labels.join("/") : ""));
  const masks = categories.map((g) => g.mask);
  const groupName = masks.length === 2 && masks.includes(((1 << n) - 1) & 0x5555) ? "Parity" : "Digit group";
  host.innerHTML =
    heading("Compare cells", "dismiss") +
    `<div class="lab-body">
    <div class="lab-board">
      <div id="rel-grid" class="cf-grid" style="--n:${n}"></div>
      <small id="rel-key"></small>
    </div>
    <div class="lab-controls">
      <label>Compare by<select id="rel-mode"><option value="digit">Digit</option><option value="group">${groupName} · ${masks.map(digitList).join(" / ")}</option></select></label>
      <div id="rel-summary" aria-live="polite"></div>
      <div class="spread" id="rel-box">
        <div id="rel-info" aria-live="polite"></div>
        <button id="rel-pin" class="link" hidden>Use as reference</button>
      </div>
      <div id="rel-examples" class="pair"></div>
      <button id="rel-deeper" class="btn" hidden>Check deeper</button>
      <small>Based on public clues${intend ? ". Review private intentions before saving." : " and playtest entries."}</small>
    </div>
    </div><div class="lab-foot"><div><button id="rel-return" class="link">${back ? "Color facts" : "Close"}</button></div>
    <div id="rel-goals" class="flex" hidden><button class="btn" id="rel-same">Intend same</button><button class="btn" id="rel-different">Intend different</button></div>
    <button id="rel-done" class="primary">Done</button></div>`;
  const mode = host.querySelector<HTMLSelectElement>("#rel-mode")!;
  const request = (): RelationRequest => ({
    reference,
    groups: mode.value === "group" ? masks : undefined,
    priority: selected,
  });
  const label = (cell: number) => {
    if (!data || data.pending[cell] || data.impossible) return "…";
    return data.same[cell] === -1 ? "≠" : data.different[cell] === -1 ? "=" : "±";
  };
  const colors: Record<string, string> = { "=": "#cff3e3", "≠": "#fde1df", "±": "white", "…": "#eeeef5" };
  const meaning: Record<string, string> = {
    "=": "Always the same",
    "≠": "Always different",
    "±": "Both possible",
    "…": "Unfinished",
  };
  el("grid").innerHTML = all.map((i) => `<button data-rel="${i}"></button>`).join("");
  const buttons = Array.from(el("grid").querySelectorAll("button"));
  function draw() {
    const values = sample < 0 ? undefined : data?.examples[sample];
    const counts = { "=": 0, "≠": 0, "±": 0, "…": 0 };
    for (const i of all) {
      const code = label(i);
      const b = buttons[i];
      if (i !== reference) counts[code]++;
      const title = i === reference ? "Reference" : meaning[code];
      b.setAttribute("aria-label", names[i] + " · " + title + (values ? " · " + symbol(values[i]) : ""));
      b.setAttribute("aria-pressed", String(i === selected));
      b.classList.toggle("rel-anchor", i === reference);
      b.style.setProperty("--cf-tint", values ? "white" : colors[code]);
      const letter = ids[i].labels[0];
      const text = values ? symbol(values[i]) : i === reference ? "◎" : code;
      b.innerHTML = `${letter ? `<b>${esc(letter)}</b>` : ""}<span>${text}</span>`;
    }
    el("key").textContent = values
      ? "One public solution. Tap the example again to return."
      : "◎ Reference · = Same · ≠ Different · ± Both · … Unfinished";
    const summary =
      `${counts["="]} same · ${counts["≠"]} different · ${counts["±"]} both` +
      (counts["…"] ? ` · ${counts["…"]} pending` : "");
    el("summary").innerHTML =
      `<b>${esc(names[reference])} · Reference</b><small>${!data ? "Checking…" : data.impossible ? "No public solution." : summary}</small>`;
    el("deeper").hidden = tasks.pending || !data || !counts["…"];
    const choose = selected >= 0 && reference !== selected;
    el("pin").hidden = !choose;
    el("goals").hidden = !intend || !choose || !data || data.impossible;
    el("done").hidden = !el("goals").hidden || !back;
    el("examples").replaceChildren();
    if (!choose || !data || data.impossible) {
      el("info").textContent = data?.impossible
        ? "Resolve the contradiction before comparing cells."
        : "Tap another cell to compare it with the reference.";
      return;
    }
    const r = data;
    el("info").innerHTML =
      `<b>${esc(names[selected])} · ${meaning[label(selected)]}</b>` +
      (r.counts && r.counts.total > 1 ? `<small>Same in ${r.counts.same[selected]} of ${r.counts.total} solutions.</small>` : "");
    const example = (index: number, title: string) => {
      if (index === -1) return;
      const row = r.examples[index];
      const b = document.createElement("button");
      b.className = sample === index ? "primary" : "btn";
      b.setAttribute("aria-pressed", String(sample === index));
      b.textContent = sample === index ? "Hide example" : `${title} · ${symbol(row[reference])}, ${symbol(row[selected])}`;
      b.title = "Show an example solution";
      b.onclick = () => {
        sample = sample === index ? -1 : index;
        draw();
      };
      el("examples").append(b);
    };
    example(r.same[selected], "Same");
    example(r.different[selected], "Different");
  }

  function run(deeper = false) {
    tasks.cancel();
    if (!deeper) data = undefined;
    sample = -1;
    tasks.run<RelationReport>(
      p,
      { op: "relations", request: { ...request(), budget: deeper ? 400000 : 40000 } },
      (r) => {
        data = r;
        draw();
      },
      (message) => {
        el("summary").textContent = message;
        el("deeper").hidden = false;
      },
      (r) => {
        data = r;
        draw();
      },
    );
    draw();
  }
  el("grid").onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-rel]");
    if (!b) return;
    selected = +b.dataset.rel!;
    sample = -1;
    draw();
  };
  el("pin").onclick = () => {
    [reference, selected] = [selected, reference];
    run();
  };
  el("same").onclick = () => intend?.(relationGoal(n, request(), selected, true));
  el("different").onclick = () => intend?.(relationGoal(n, request(), selected, false));
  mode.onchange = () => run();
  el("deeper").onclick = () => run(true);
  el("done").onclick = () => host.closest("dialog")?.close();
  el("return").onclick = back ?? el("done").onclick;
  run();
  return () => tasks.cancel();
}
