import { colorFacts, colorGroups, digitList, type Category } from "./color-facts.js";
import { rc, type Puzzle } from "./model.js";
import { escapeHtml as esc } from "./icons.js";
import { heading } from "./ui.js";
import type { CandidateUpdate } from "./worker.js";

export function colorView(
  host: HTMLElement,
  p: Puzzle,
  data: CandidateUpdate | undefined,
  start: number,
  select: (cells: number[]) => void,
  explain: (groups: Category[]) => void,
  compare: (reference: number, groups: Category[]) => void,
) {
  const n = p.n;
  const title = heading("Color facts", "dismiss");
  const error = (text: string) => (host.innerHTML = title + `<p class="ct-result">${esc(text)}</p>`);
  if (!data) return error("Candidate analysis did not finish.");
  let focus = start >= 0 && start < n * n ? start : 0;
  host.innerHTML =
    title +
    `<div class="lab-body">
  <div class="lab-board">
    <div class="cf-grid" style="--n:${n}" id="cf-grid"></div>
    <small>Tap a cell or a group to highlight it. A dot means the group is still open.</small>
  </div>
  <div class="lab-controls">
    <label>Group digits by<select id="cf-mode"><option value="parity">Parity</option>
    <option value="halves">${n%2?"Low, middle, high":"Low and high"}</option>
    ${n % 3 === 0 ? '<option value="thirds">Thirds</option>' : ""}
    ${n!==9 && n!==6 ? '<option value="bands">Bands of three</option>' : ""}
    <option value="mod3">Remainder modulo 3</option><option value="prime">Primality</option>
    <option value="custom">My groups</option></select></label>
    <label id="cf-entry" hidden>Use each digit once, with / between groups
      <input type="text" id="cf-custom" maxlength="64" autocomplete="off" spellcheck="false"></label>
    <div role="alert" class="danger" id="cf-error"></div>
    <div id="cf-summary"></div><div id="cf-key"></div>
    <div id="cf-selected" aria-live="polite"></div>
    <button id="cf-compare" class="btn">Compare cells</button>
    <small>Based on True Candidates across all solutions. Matching clone labels share a digit. Colors show digit groups.</small>
  </div></div>
  <div class="lab-foot"><div><button id="cf-select" class="link"></button></div><button class="primary" id="cf-explain">Explain groups</button></div>`;
  const mode = host.querySelector<HTMLSelectElement>("#cf-mode")!;
  const custom = host.querySelector<HTMLInputElement>("#cf-custom")!;
  const el = (id: string) => host.querySelector<HTMLElement>("#cf-" + id)!;
  const grid = el("grid");
  const show = () => {
    el("entry").hidden = mode.value !== "custom";
    el("error").textContent = "";
    let groups;
    try {
      groups = colorGroups(n, mode.value, custom.value);
    } catch (err) {
      el("error").textContent = (err as Error).message;
      grid.replaceChildren();
      el("select").hidden = true;
      el("explain").hidden = true;
      el("compare").hidden = true;
      for (const k of ["summary", "key", "selected"]) el(k).replaceChildren();
      return;
    }
    let facts;
    try {
      facts = colorFacts(p, data, groups);
    } catch (err) {
      error((err as Error).message);
      return;
    }
    const { members, category, known, fixed } = facts;
    el("explain").hidden = false;
    el("explain").onclick = () => explain(groups);
    el("compare").hidden = false;
    el("compare").onclick = () => compare(focus, groups);
    if (mode.value !== "custom") custom.value = groups.map((g) => digitList(g.mask)).join(" / ");
    const paint = (i: number) => (i < 0 ? "" : `style="--cf-tint:hsl(${(169 + i * 137.5) % 360} 69% 85%)"`);
    el("summary").innerHTML =
      `<b>${known} of ${n * n} cells classified</b> · ${fixed} fixed ${fixed === 1 ? "digit" : "digits"}`;
    el("key").innerHTML = groups
      .map(
        (g, i) =>
          `<button data-group="${i}" ${paint(i)} ${category.includes(i) ? "" : "disabled"}><b>${g.short}</b> ${g.name} · ${digitList(g.mask)}</button>`,
      )
      .join("");
    const names = members.map((id) => id.labels.join(" / "));
    grid.innerHTML = members
      .map((id, i) => {
        const c = category[i],
          letter = id.labels[0];
        const text =
          rc(i, n) + " " + names[i] + " · " + (groups[c]?.name ?? "Open") + " · " + digitList(id.mask);
        const key = mode.value === "parity" && n <= 9 ? groups[c]?.name : groups[c]?.short;
        return `<button ${paint(c)} aria-label="${esc(text)}" title="${esc(text)}" data-fact="${i}">
        ${letter ? `<b>${esc(letter)}</b>` : ""}<span>${key ?? "·"}</span></button>`;
      })
      .join("");
    const highlight = (group?: number) => {
      const id = members[focus];
      const name = names[focus];
      const possible = groups
        .filter((g) => g.mask & id.mask)
        .map((g) => g.name)
        .join(" or ");
      const positions = id.cells.map((i) => rc(i, n)).join(", ");
      const cells = group === undefined ? id.cells : category.flatMap((c, i) => (c === group ? [i] : []));
      el("selected").innerHTML =
        group !== undefined
          ? `<b>${groups[group].name} · ${cells.length} cells</b><p>Every candidate in each outlined cell belongs to this group.</p>`
          : `<b>${esc(name || rc(focus, n))} · ${digitList(id.mask)}</b>
        <p>${esc(possible)}</p>${name ? `<small>${positions}</small>` : ""}`;
      grid
        .querySelectorAll("button")
        .forEach((b, i) =>
          b.setAttribute(
            "aria-pressed",
            String(group === undefined ? id === members[i] : category[i] === group),
          ),
        );
      el("select").hidden = false;
      el("compare").textContent = "Compare with " + rc(focus, n);
      el("select").textContent = "Select " + cells.length + (cells.length === 1 ? " cell" : " cells");
      el("select").onclick = () => select(cells.slice());
    };
    el("key").onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-group]");
      if (b) highlight(+b.dataset.group!);
    };
    grid.onclick = (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-fact]");
      if (cell) {
        focus = +cell.dataset.fact!;
        highlight();
      }
    };
    highlight();
  };
  mode.onchange = show;
  custom.oninput = show;
  show();
}
