import { clueOverlay } from "./board.js";
import {
  canCite,
  clueCaption,
  conclusion,
  proofHouseNames,
  type Claim,
  type Premises,
  type ProofReport,
  type Assessment,
} from "./deduction.js";
import { digitList } from "./color-facts.js";
import { escapeHtml as esc } from "./icons.js";
import type { Position } from "./logic.js";
import { enabled, groups, range, rc, symbol, type Puzzle } from "./model.js";
import { gridKeys, paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import { heading } from "./ui.js";
import { methodCapture } from "./method-capture.js";
import type { Citation } from "./method.js";
import type { Method } from "./method-model.js";

const verdict = {
  proved: "Proved",
  refuted: "Counterexample",
  inconsistent: "Contradiction",
  unknown: "Unfinished",
};

export function deductionEditor(
  host: HTMLElement,
  p: Puzzle,
  s: Position,
  start?: number,
  save?: (m: Method, pin: boolean) => void,
  citation?: Citation,
) {
  const n = p.n,
    full = (1 << n) - 1,
    odd = full & 0x5555;
  const all = range(p.givens.length);
  const conditions = citation?.facts;
  const houses = groups(p),
    titles = proofHouseNames(p);
  const available = {
    clues: p.elements.flatMap((e, i) => (canCite(e) ? [i] : [])),
    houses: range(houses.length),
    facts: all.filter((i) => s.masks[i] && s.masks[i] !== full),
  };
  const cells = (kind: keyof Premises, i: number) =>
    kind === "clues" ? p.elements[i].cells : kind === "houses" ? houses[i] : [i];
  const label = (kind: keyof Premises, i: number) => {
    if (kind === "houses") return titles[i];
    if (kind === "facts") {
      const saved = conditions?.find(([cell]) => cell === i)?.[1];
      return (
        rc(i, n) +
        " · " +
        digitList(saved ?? s.masks[i]) +
        (saved && saved !== s.masks[i] ? " (now " + digitList(s.masks[i]) + ")" : "")
      );
    }
    const e = p.elements[i];
    return (
      clueCaption(e) +
      " · " +
      e.cells
        .slice(0, 4)
        .map((c) => rc(c, n))
        .join(" ") +
      (e.cells.length > 4 ? " …" : "")
    );
  };
  const first = available.clues[0];
  let cell = start ?? p.elements[first]?.cells[0] ?? 0,
    other = -1,
    keep = odd,
    picking = false;
  const near = available.clues.find((i) => p.elements[i].cells.includes(cell));
  let used: Premises = { clues: near === undefined ? [] : [near], houses: [], facts: [] };
  if (citation?.request.claim.kind === "digits") {
    const { claim, clues, houses, facts } = citation.request;
    cell = claim.cell;
    keep = claim.keep;
    used = structuredClone({ clues, houses, facts });
  }
  let report: ProofReport | undefined, sample: "local" | "public" | undefined;
  let timer = 0;
  const tasks = new Tasks();
  const el = (name: string) => host.querySelector<HTMLButtonElement>("#pd-" + name)!;
  const link = (name: string, title: string) => `<button class="link" id="pd-${name}">${title}</button>`;
  host.innerHTML =
    heading("Test a deduction", "dismiss") +
    `
  <div id="pd-capture" hidden></div>
  <div id="pd-check"><div class="lab-body">
    <section class="lab-board">
      <div class="spread"><b id="pd-claim"></b>${link("hide", "Back to clues")}</div>
      <div id="pd-grid" class="paint-grid"></div>
      <small id="pd-caption"></small>
      <div class="pair" aria-live="polite">
        <button class="btn" id="pd-local"></button><button class="btn" id="pd-public"></button>
      </div>
      <small id="pd-note"></small>
      <div id="pd-cases" hidden>
        <div class="spread"><b id="pd-local-count"></b>${link("exact", "Use these digits")}</div>
        <div id="pd-rows" class="lab-actions"></div>
      </div>
      <div class="spread">${link("touch", "Add touching clues")}${link("jump", "Choose premises")}</div>
    </section>
    <section class="lab-controls">
      <div id="pd-targets" class="brushes">
        <button id="pd-first"></button><button id="pd-second"></button>
      </div>
      <select id="pd-mode" aria-label="Conclusion">
        <option value="allowed">Allowed digits</option><option value="same">Same digit</option><option value="different">Different digits</option>
        <option value="same-parity">Same parity</option><option value="different-parity">Opposite parity</option>
      </select>
      <div id="pd-allowed">
        <div id="pd-digits" class="brushes">${range(n)
          .map((i) => `<button data-digit="${1 << i}">${symbol(i + 1)}</button>`)
          .join("")}</div>
        <div class="spread">${link("odd", "Odd")}${link("even", "Even")}${link("flip", "Invert")}${link("clear", "Clear")}</div>
      </div>
      <div class="spread"><b>Cited premises</b>${link("reset", "Clear")}</div>
      <div id="pd-premises"></div>
      <small>Only checked clues, houses and current candidate lists count on the left. The whole puzzle uses every public rule and the current logical position.</small>
      <div class="lab-actions">${link("trim", "Trim premises")}${link("deeper", "Check deeper")}</div>
    </section>
  </div><div class="lab-foot"><small id="pd-status" role="status"></small>
  <button id="pd-done" class="btn">Done</button><button class="primary" id="pd-make" hidden>Make technique</button></div></div>`;
  const mode = host.querySelector<HTMLSelectElement>("#pd-mode")!;
  const pair = () => mode.value !== "allowed";
  const targets = () => (pair() && other >= 0 ? [cell, other] : [cell]);
  const claim = (): Claim | undefined =>
    pair()
      ? other < 0
        ? undefined
        : {
            kind: "relation",
            cell,
            other,
            same: mode.value.startsWith("same"),
            groups: mode.value.endsWith("-parity") ? [odd, full ^ odd] : undefined,
          }
      : keep && keep !== full
        ? { kind: "digits", cell, keep }
        : undefined;
  const grid = el("grid");
  const tiles = paintGrid(
    grid,
    p,
    (i, first) => {
      if (!first) return;
      if (pair() && picking) {
        if (i === cell) return;
        other = i;
      } else {
        if (i === other) other = -1;
        cell = i;
        picking = pair() && other < 0;
      }
      update(true);
    },
    enabled(p).regions,
  );
  gridKeys(grid, tiles, n, () => {
    if (!sample) return false;
    preview();
    return true;
  });
  function preview(side?: typeof sample, row = -1) {
    sample = side;
    const witness = row >= 0 ? report?.local.cases?.[row] : side && report?.[side].example;
    const local = side === "local";
    const points = targets();
    const lit = new Set(
      used.clues
        .flatMap((i) => p.elements[i].cells)
        .concat(
          used.houses.flatMap((i) => houses[i]),
          used.facts,
        ),
    );
    for (const i of all) {
      const b = tiles[i];
      const d = witness ? witness[i] : s.values[i];
      b.classList.toggle("other", lit.has(i));
      b.classList.toggle("pd-target", points.includes(i));
      b.innerHTML = d ? `<span>${symbol(d)}</span>` : "";
      b.setAttribute(
        "aria-label",
        rc(i, n) + (points.includes(i) ? " · Target" : "") + (d ? " · " + symbol(d) : ""),
      );
    }
    grid.querySelectorAll("svg").forEach((x) => x.remove());
    const cited = used.clues.map((i) => p.elements[i]);
    if (!side)
      grid.insertAdjacentHTML(
        "beforeend",
        clueOverlay({ ...p, elements: p.elements.filter((e) => !cited.includes(e)) }),
      );
    grid.insertAdjacentHTML(
      "beforeend",
      clueOverlay({ ...p, elements: side === "public" ? p.elements : cited }),
    );
    grid.classList.toggle("pd-dim", !side && p.elements.length > cited.length);
    el("hide").hidden = !side;
    el("caption").textContent =
      row >= 0
        ? "Local assignment " +
          (row + 1) +
          " of " +
          report?.local.cases?.length +
          ". Only checked premises apply."
        : local
          ? "Only cited premises apply here. Unchecked houses may repeat digits."
          : side
            ? "One completion of the current position."
            : picking
              ? "Tap a second cell to compare."
              : "Tap a target cell. Purple cells belong to the cited premises.";
    for (const id of ["local", "public"] as const) {
      const a = report?.[id];
      el(id).setAttribute("aria-pressed", String(side === id));
      el(id).disabled = !a?.example;
      el(id).innerHTML =
        `<small>${id === "local" ? "Cited premises" : "Whole puzzle"}</small><b class="${a?.status ?? ""}">${a ? verdict[a.status] : claim() ? "Checking…" : "—"}</b>${a?.example ? `<small>${id === side ? "Hide example" : "Show on grid"}</small>` : ""}`;
    }
    el("note").textContent = explain(report?.local, report?.public);
    const cases = report?.local.cases;
    el("cases").hidden = !cases || pair();
    if (cases && !pair()) {
      const digits = cases.reduce((mask, r) => mask | (1 << (r[cell] - 1)), 0);
      el("local-count").textContent =
        `${cases.length} local ${cases.length === 1 ? "case" : "cases"} · ${rc(cell, n)} = ${digitList(digits).split("").join(", ")}`;
      el("exact").hidden = digits === full || digits === keep;
      el("exact").onclick = () => {
        keep = digits;
        update();
      };
      const list = el("rows");
      list.replaceChildren();
      for (const d of new Set(cases.map((r) => r[cell]))) {
        const choices = cases.flatMap((r, i) => (r[cell] === d ? [i] : []));
        const b = document.createElement("button");
        b.className = "btn";
        b.textContent = `${symbol(d)} × ${choices.length}`;
        b.title = "Show the next assignment with " + symbol(d) + " here";
        b.setAttribute("aria-pressed", String(choices.includes(row)));
        b.onclick = (event) => {
          preview("local", choices[(choices.indexOf(row) + 1) % choices.length]);
          if (event.detail === 0)
            list.querySelector<HTMLButtonElement>("[aria-pressed=true]")?.focus({ preventScroll: true });
        };
        list.append(b);
      }
    }
    const proved = report?.local.status === "proved" && report.public.status === "proved";
    if (side) grid.scrollIntoView({ block: "nearest" });
    el("make").hidden = !proved || !save || pair() || !used.clues.length;
    el("trim").hidden = !proved;
    el("deeper").hidden = !(
      report?.local.status === "unknown" ||
      report?.public.status === "unknown" ||
      report?.incomplete
    );
  }
  function explain(a?: Assessment, b?: Assessment) {
    if (!a || !b) return "";
    if (a.status === "inconsistent" || b.status === "inconsistent")
      return "Resolve the contradiction before using this step.";
    if (b.status === "refuted")
      return "A valid completion breaks this claim. Inspect the whole puzzle example.";
    if (a.status === "refuted" && b.status === "proved")
      return "The claim holds in the puzzle. Which missing premise rules out this counterexample?";
    if (a.status === "proved" && b.status === "proved")
      return "The cited premises suffice. Only the conclusion has been checked.";
    return "A search reached its limit. Try fewer premises or check deeper.";
  }
  function list() {
    const open = new Set([...host.querySelectorAll<HTMLDetailsElement>("details[open]")].map((d) => d.id));
    const initial = !el("premises").childElementCount;
    const points = new Set([...targets(), ...used.clues.flatMap((i) => p.elements[i].cells)]);
    el("premises").innerHTML = (["clues", "houses", "facts"] as const)
      .map((kind, j) => {
        const sorted = available[kind]
          .slice()
          .sort(
            (a, b) =>
              Number(cells(kind, b).some((i) => points.has(i))) -
              Number(cells(kind, a).some((i) => points.has(i))),
          );
        const title = ["Clues", "Houses", "Current candidates"][j];
        if (!sorted.length) return "";
        return `<details id="pd-${kind}" ${(initial ? j === 0 || !available.clues.length : open.has("pd-" + kind)) ? "open" : ""}><summary>${title} <span></span></summary><div>${sorted.map((i) => `<label><input type="checkbox" data-kind="${kind}" value="${i}">${esc(label(kind, i))}</label>`).join("")}</div></details>`;
      })
      .join("");
  }
  function checks() {
    for (const box of host.querySelectorAll<HTMLInputElement>("[data-kind]")) {
      const kind = box.dataset.kind as keyof Premises;
      box.checked = used[kind].includes(+box.value);
    }
    for (const k of ["clues", "facts", "houses"] as const) {
      const count = el(k)?.querySelector("span");
      if (count) count.textContent = `${used[k].length} / ${available[k].length}`;
    }
  }
  function update(relist = false, reduce = false, deeper = false) {
    clearTimeout(timer);
    tasks.cancel();
    report = undefined;
    const goal = claim();
    el("claim").textContent = goal
      ? conclusion(n, goal)
      : pair()
        ? "Choose another cell"
        : "Choose a subset of digits";
    el("first").textContent = "Target · " + rc(cell, n);
    el("first").setAttribute("aria-pressed", String(!picking));
    el("second").textContent = other < 0 ? "Compare cells" : "With · " + rc(other, n);
    el("second").setAttribute("aria-pressed", String(picking));
    el("allowed").hidden = pair();
    for (const b of el("digits").querySelectorAll<HTMLElement>("button"))
      b.setAttribute("aria-pressed", String(!!(keep & Number(b.dataset.digit))));
    if (relist) list();
    checks();
    preview();
    el("status").textContent = goal
      ? reduce
        ? "Testing smaller sets…"
        : "Checking…"
      : pair()
        ? "Choose two different cells."
        : "Allow and exclude at least one digit.";
    if (!goal) return;
    timer = window.setTimeout(
      () =>
        tasks.run<ProofReport>(
          p,
          {
            op: "deduction",
            position: s,
            request: { ...used, claim: goal, conditions, reduce, budget: deeper ? 200000 : 12000 },
          },
          (r) => {
            report = r;
            used = r.used;
            checks();
            preview();
            el("status").textContent =
              (r.reduced ? "Trimmed. " : reduce ? "Kept selection. " : "") +
              (r.incomplete ? "Partial check. " : "") +
              `${r.scope.length} cells in local check`;
          },
          (msg) => {
            el("status").textContent = msg;
            el("local").textContent = el("public").textContent = "—";
          },
        ),
      90,
    );
  }
  el("premises").onchange = (e) => {
    const box = e.target as HTMLInputElement;
    const key = box.dataset.kind as keyof Premises;
    if (box.checked) used[key].push(+box.value);
    else used[key] = used[key].filter((i) => i !== +box.value);
    update();
  };
  el("first").onclick = () => {
    picking = false;
    update();
  };
  el("second").onclick = () => {
    if (!pair()) mode.value = "same";
    picking = true;
    update(true);
  };
  mode.onchange = () => {
    picking = pair() && other < 0;
    update(true);
  };
  el("digits").onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-digit]");
    if (b) {
      keep ^= Number(b.dataset.digit);
      update();
    }
  };
  el("odd").onclick = () => {
    keep = odd;
    update();
  };
  el("even").onclick = () => {
    keep = full ^ odd;
    update();
  };
  el("flip").onclick = () => {
    keep ^= full;
    update();
  };
  el("clear").onclick = () => {
    keep = 0;
    update();
  };
  el("reset").onclick = () => {
    used = { clues: [], facts: [], houses: [] };
    update();
  };
  el("jump").onclick = () => el("premises").scrollIntoView({ block: "center" });
  el("touch").onclick = () => {
    const scope = new Set([...targets(), ...used.clues.flatMap((i) => p.elements[i].cells)]);
    used.clues = available.clues.filter((i) => p.elements[i].cells.some((c) => scope.has(c)));
    update(true);
  };
  el("hide").onclick = () => preview();
  for (const id of ["local", "public"] as const)
    el(id).onclick = () => preview(id === sample ? undefined : id);
  el("trim").onclick = () => update(false, true);
  el("deeper").onclick = () => update(false, !!report?.incomplete, true);
  el("make").onclick = () => {
    const goal = claim();
    if (!save || !goal || report?.local.status !== "proved" || report.public.status !== "proved") return;
    const swap = (capture: boolean) => {
      el("capture").hidden = !capture;
      el("check").hidden = capture;
      host.closest("dialog")!.scrollTop = 0;
    };
    try {
      methodCapture(
        el("capture"),
        p,
        s,
        { ...used, claim: goal, conditions },
        tasks,
        () => swap(false),
        save,
      );
      swap(true);
    } catch (e) {
      el("status").textContent = (e as Error).message;
    }
  };
  el("done").onclick = () => host.closest("dialog")?.close();
  update(true);
  return () => {
    clearTimeout(timer);
    tasks.cancel();
  };
}
