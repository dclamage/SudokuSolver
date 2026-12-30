import { board } from "./board.js";
import { spot, squareName, perimeter } from "./exterior.js";
import { boardSpan, reachableLights, shownCells, sources, targets } from "./fog.js";
import { fog, range, validate, type Puzzle, type ElementSpec } from "./model.js";
import { paintGrid } from "./paint-grid.js";
import { button, heading } from "./ui.js";

interface Link {
  from: number[];
  to: number[];
}
interface Sketch {
  start: number[];
  links: Link[];
  active: number;
  border: boolean;
  trim: boolean;
}
export function applyFog(p: Puzzle, s: Sketch) {
  const q = {
    ...p,
    elements: p.elements.filter((e) => !fog.includes(e.kind)),
    perimeterFog: s.border || undefined,
    trimFog: s.trim ? undefined : false,
  };
  if (s.start.length) q.elements.push({ kind: "light", cells: s.start });
  for (const { from, to } of s.links) {
    if (!from.length || !to.length) continue;
    q.elements.push({
      kind: "reveal",
      cells: [...from, ...to],
      triggers: from.length > 1 ? from.length : undefined,
    });
  }
  return q;
}

export function fogEditor(host: HTMLElement, p: Puzzle, index: number, apply: (p: Puzzle) => void) {
  const n = p.n;
  const get = (k: string) => host.querySelector<HTMLElement>("#fg-" + k)!;
  const btn = (k: string) => get(k) as HTMLButtonElement;
  const input = (k: string) => get(k) as HTMLInputElement;
  const e = p.elements[index] as ElementSpec | undefined;
  const links = p.elements.filter((e) => e.kind === "reveal");
  let s: Sketch = {
    border: !!p.perimeterFog,
    trim: p.trimFog !== false,
    active: e?.kind === "reveal" ? links.indexOf(e) : 0,
    start: [...new Set(p.elements.filter((e) => e.kind === "light").flatMap((e) => e.cells))],
    links: links.map((e) => ({ from: sources(e), to: targets(e) })),
  };
  type Mode = "start" | "from" | "to" | "try" | "reach";
  let mode: Mode = e?.kind === "reveal" ? "to" : "start";
  const history: { sketch: Sketch; mode: Mode }[] = [];
  const push = () => {
    history.push({ sketch: structuredClone(s), mode });
    if (history.length > 100) history.shift();
  };
  const trial = new Set<number>();
  let stage = 0;
  const tip: Record<Mode, string> = {
    start: "Paint cells visible at the start. Drag over a painted cell to erase.",
    from: "Select one or more trigger cells. Every trigger needs a correct entry. Givens and outside cells cannot trigger.",
    to: "Paint cells that light together when every trigger is correct.",
    try: "Tap any empty cell to simulate a correct entry. Tap again to undo it. No solution needed.",
    reach:
      "Step through the reveals possible using only already lit cells. This checks connections, not digit deductions.",
  };
  host.innerHTML =
    heading("Fog of war", "dismiss") +
    `
    <div class="lab-body">
    <section class="lab-board">
      <div class="brushes" id="fg-tools"><button class="btn" id="fg-start">Start</button><button class="btn" id="fg-from">Triggers</button><button class="btn" id="fg-to">Reveal</button><button class="btn" id="fg-try">Test</button></div>
      <div id="fg-grid" class="paint-grid"></div>
      <div class="spread"><b id="fg-read" role="status"></b><button class="link" id="fg-undo">Undo</button><button class="link" id="fg-clear">Clear</button></div>
      <small id="fg-tip"></small>
    </section>
    <section class="lab-controls">
      <h3>Starting lights</h3>
      <div class="lab-actions"><button class="btn" id="fg-inside">Light grid</button><button class="btn" id="fg-center">Center</button><button class="btn" id="fg-invert">Invert</button></div>
      <label class="flex"><input type="checkbox" id="fg-border">Cover outside clues with fog</label>
      <label class="flex"><input type="checkbox" id="fg-trim">Hide diagonal tips in neighboring corners</label>
      <small>A small break at each diagonal crossing keeps thick lines hidden in SudokuPad.</small>
      <div class="spread"><h3>Dynamic reveals</h3><button class="btn" id="fg-add">+ Link</button></div>
      <div id="fg-list"></div>
      <div class="lab-actions"><button class="btn" id="fg-near">3×3 around triggers</button><button class="link" id="fg-drop">Delete link</button></div>
      <small id="fg-links"></small>
      <div class="preview-box"><div class="spread"><b>Reachability</b><button class="link" id="fg-reach">Inspect</button></div>
        <small id="fg-coverage"></small>
        <div class="lab-actions" id="fg-stages"><button class="btn" id="fg-prev">Previous</button><b id="fg-stage"></b><button class="btn" id="fg-next">Next</button></div>
      </div>
      <div class="lab-actions">${button("tool:light", "Quick lights", "", "link")}${button("tool:reveal", "Quick link", "", "link")}${button("fog-preview", "Full preview", "", "link")}</div>
    </section>
    </div>
    <div class="lab-foot"><small id="fg-status" role="status"></small>
    <button id="fg-preview" class="link">Preview</button><button class="primary" id="fg-save">Apply fog</button></div>`;
  let ids: number[] = [],
    buttons: HTMLButtonElement[] = [],
    erase = false;
  const active = () => s.links[s.active];
  function setMode(m: Mode) {
    if ((m === "from" || m === "to") && !active()) {
      push();
      s.links.push({ from: [], to: [] });
      s.active = s.links.length - 1;
    }
    mode = m;
    render();
  }
  const list = () => (mode === "from" ? active().from : mode === "to" ? active().to : s.start);
  function paint(id: number, first: boolean) {
    if (mode === "reach") return;
    if (mode === "try") {
      if (first) erase = trial.has(id);
      if (erase) trial.delete(id);
      else trial.add(id);
    } else {
      const path = list();
      if (first) {
        push();
        erase = path.includes(id);
      }
      if (erase) {
        if (path.includes(id)) path.splice(path.indexOf(id), 1);
      } else if (!path.includes(id)) {
        if (mode === "to" && active().from.includes(id)) return;
        if (mode === "from") active().to = active().to.filter((i) => i !== id);
        path.push(id);
      }
    }
    render();
  }
  function mount() {
    const span = n + 2 * Number(s.border),
      offset = Number(s.border);
    ids = range(span * span).map((i) => spot(n, Math.floor(i / span) - offset, (i % span) - offset));
    let started = false;
    buttons = paintGrid(
      get("grid"),
      { ...p, n: span, givens: ids.map(() => 0) },
      (i, start) => {
        if (start) started = false;
        const id = ids[i];
        if (
          (mode === "from" || mode === "try") &&
          (id >= n * n || (p.givens[id] && !(mode === "from" && active().from.includes(id))))
        )
          return;
        paint(id, !started);
        started = true;
      },
      false,
    );
    buttons.forEach((b, k) => {
      b.dataset.fog = String(ids[k]);
      b.setAttribute("aria-label", squareName(n, ids[k]));
    });
    render();
  }
  function render() {
    const q = applyFog(p, s);
    const span = boardSpan(q),
      border = Number(s.border),
      link = active();
    const levels = reachableLights(q);
    stage = Math.min(stage, levels.length - 1);
    const lit =
      mode === "try"
        ? (shownCells(q, (i) => trial.has(i)) ?? new Set<number>())
        : mode === "reach"
          ? levels[stage]
          : null;
    const grid = get("grid");
    grid.querySelector("svg")?.remove();
    grid.insertAdjacentHTML(
      "beforeend",
      `<svg aria-hidden="true" viewBox="${-border} ${-border} ${span} ${span}">${board(q, { selected: [], hidden: new Set(), visible: lit })}</svg>`,
    );
    buttons.forEach((b, k) => {
      const id = ids[k];
      const color = lit
        ? mode === "try" && trial.has(id)
          ? "tested"
          : ""
        : mode === "start"
          ? s.start.includes(id)
            ? "start"
            : ""
          : link?.from.includes(id)
            ? "from"
            : link?.to.includes(id)
              ? "to"
              : "";
      b.className = color;
      b.setAttribute("aria-pressed", String(!!color));
      b.textContent = color === "tested" ? "✓" : color === "from" ? "T" : "";
    });
    for (const key of ["from", "to", "start", "try", "reach"])
      get(key).setAttribute("aria-pressed", String(mode === key));
    get("tip").textContent = tip[mode];
    get("read").textContent = lit
      ? `${lit.size} of ${ids.length} lit`
      : mode === "start"
        ? s.start.length + " lit at start"
        : `${link.from.length} trigger${link.from.length === 1 ? "" : "s"} · ${link.to.length} target${link.to.length === 1 ? "" : "s"}`;
    btn("undo").disabled = !history.length;
    btn("clear").disabled = mode === "reach" || (mode === "try" ? !trial.size : !list().length);
    input("border").checked = s.border;
    input("trim").checked = s.trim;
    get("list").innerHTML = s.links
      .map(
        ({ from, to }, i) =>
          `<button data-fg-link="${i}" aria-pressed="${i === s.active}"><b>${i + 1}</b> ${
            from.length
              ? from
                  .slice(0, 4)
                  .map((id) => squareName(n, id))
                  .join(" + ") + (from.length > 4 ? "…" : "")
              : "Choose triggers"
          } → ${to.length} cell${to.length === 1 ? "" : "s"}</button>`,
      )
      .join("");
    get("links").textContent = s.links.length
      ? "Only these links lift fog. Purple triggers reveal blue cells."
      : "With no links, each correct digit lights its 3×3 neighborhood.";
    get("drop").hidden = get("near").hidden = !link;
    btn("near").disabled = !link?.from.length;
    const reached = levels.at(-1)!;
    const left = range(n * n).filter((i) => !reached.has(i));
    const outer = s.border ? perimeter(n).filter((i) => !reached.has(i)).length : 0;
    get("coverage").textContent =
      `${n * n - left.length} of ${n * n} inside cells reachable in ${levels.length - 1} round${levels.length === 2 ? "" : "s"}.${outer ? " " + outer + " outside cells stay covered." : ""}${left.length ? " Other cells may need deductions in fog." : ""}`;
    get("stages").hidden = mode !== "reach";
    get("stage").textContent = stage ? "Round " + stage : "Start";
    btn("next").disabled = stage >= levels.length - 1;
    btn("prev").disabled = !stage;
    const bad = s.links.findIndex((l) => !l.from.length || !l.to.length);
    const message =
      bad >= 0
        ? `Choose ${s.links[bad].from.length ? "targets" : "triggers"} for link ${bad + 1}.`
        : s.links.some((l) => l.from.some((i) => p.givens[i]))
          ? "A given cannot trigger a reveal."
          : "";
    btn("save").disabled = btn("preview").disabled = !!message;
    get("status").textContent =
      message ||
      (!s.start.length && !s.links.length
        ? "No fog on this puzzle"
        : !s.start.length
          ? "Every cell starts covered"
          : `${s.start.length} starting light${s.start.length === 1 ? "" : "s"} · ${s.links.length} link${s.links.length === 1 ? "" : "s"}`);
    get("status").className = message ? "danger" : "";
    for (const b of host.querySelectorAll<HTMLButtonElement>("[data-do^='tool:'], [data-do='fog-preview']"))
      b.hidden = !!history.length;
  }
  for (const m of ["start", "from", "to", "try", "reach"] as Mode[])
    get(m).onclick = () => {
      stage = 0;
      setMode(m);
    };
  get("prev").onclick = () => {
    stage--;
    render();
  };
  get("next").onclick = () => {
    stage++;
    render();
  };
  get("undo").onclick = () => {
    const v = history.pop();
    if (!v) return;
    s = v.sketch;
    mode = v.mode;
    mount();
  };
  get("clear").onclick = () => {
    if (mode === "try") trial.clear();
    else {
      push();
      list().length = 0;
    }
    render();
  };
  get("list").onclick = (ev) => {
    const k = (ev.target as HTMLElement).closest("button")?.dataset.fgLink;
    if (k === undefined) return;
    s.active = Number(k);
    setMode(active().from.length ? "to" : "from");
  };
  get("add").onclick = () => {
    push();
    s.active = s.links.length;
    s.links.push({ from: [], to: [] });
    setMode("from");
  };
  get("drop").onclick = () => {
    push();
    s.links.splice(s.active, 1);
    s.active = Math.max(0, s.active - 1);
    setMode(s.links.length ? "to" : "start");
  };
  get("near").onclick = () => {
    push();
    const l = active();
    l.to = ids.filter(
      (i) =>
        !l.from.includes(i) &&
        l.from.some((j) => {
          const a = ids.indexOf(i),
            b = ids.indexOf(j),
            k = n + 2 * Number(s.border);
          return Math.abs((a % k) - (b % k)) <= 1 && Math.abs(Math.floor(a / k) - Math.floor(b / k)) <= 1;
        }),
    );
    setMode("to");
  };
  input("border").onchange = () => {
    push();
    s.border = input("border").checked;
    if (!s.border) {
      s.start = s.start.filter((i) => i < n * n);
      for (const l of s.links) l.to = l.to.filter((i) => i < n * n);
    }
    mount();
  };
  input("trim").onchange = () => {
    push();
    s.trim = input("trim").checked;
    render();
  };
  for (const key of ["inside", "center", "invert"])
    get(key).onclick = () => {
      push();
      s.start =
        key === "invert"
          ? ids.filter((i) => !s.start.includes(i))
          : range(n * n).filter(
              (i) =>
                key === "inside" ||
                (Math.abs((i % n) - (n - 1) / 2) < 1 && Math.abs(Math.floor(i / n) - (n - 1) / 2) < 1),
            );
      setMode("start");
    };
  get("preview").onclick = () => {
    trial.clear();
    setMode("try");
    get("grid").scrollIntoView({ block: "center" });
  };
  get("save").onclick = () => {
    try {
      const q = applyFog(p, s);
      if (!q.elements.some((e) => fog.includes(e.kind))) {
        delete q.perimeterFog;
        delete q.trimFog;
      }
      apply(validate(q));
    } catch (err) {
      get("status").textContent = (err as Error).message;
    }
  };
  mount();
}
