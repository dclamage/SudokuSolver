import { type Puzzle, type ElementSpec, validate, tools, defaultGap, range, nameOf, symbol } from "./model.js";
import {
  type Exterior,
  type ExteriorKind,
  exteriorCell,
  exteriorKinds,
  exteriorLines,
  exteriorRay,
  spot,
  locationOf,
  perimeter,
  arrows,
  squareName,
  variable,
} from "./exterior.js";
import type { OutsideTrial } from "./exterior-survey.js";
import { board } from "./board.js";
import { escapeHtml as esc } from "./icons.js";
import { Tasks } from "./session.js";
import { heading } from "./ui.js";
import type { Engine, Search } from "./engine.js";

type Mode = "clue" | "line" | "erase";
type Candidates = ReturnType<Engine["trueCandidates"]>;

export function exteriorEditor(
  host: HTMLElement,
  p: Puzzle,
  initial: number,
  cap: number,
  save: (x?: Exterior) => void,
) {
  const n = p.n,
    area = n * n;
  let x: Exterior = structuredClone(p.exterior ?? { cells: [], paths: [] });
  const history: Exterior[] = [];
  let heat: OutsideTrial[] | undefined,
    target = 0,
    scanning = false;
  const survey = new Tasks();
  const tasks = new Tasks(),
    proofs = new Tasks();
  let timer = 0,
    active = initial,
    mode: Mode = "clue",
    path: number[] = [],
    kind: ExteriorKind = "room";
  let candidates: Candidates | undefined,
    checking = false,
    live = false;
  const templates: ElementSpec[] = [
    ...exteriorLines
      .filter((k) => !["custom", "pattern", "machine", "segmentSum"].includes(k))
      .map((k) => ({ kind: k, cells: [] })),
    ...p.elements.filter(
      (e) =>
        exteriorLines.includes(e.kind) && ["custom", "pattern", "machine", "segmentSum"].includes(e.kind),
    ),
  ];
  const get = (s: string) => host.querySelector<HTMLElement>("#ex-" + s)!;
  const input = (s: string) => get(s) as HTMLInputElement;
  const btn = (s: string) => get(s) as HTMLButtonElement;
  const name = (id: number) => squareName(n, id);
  const cell = (id: number) => x.cells.find((c) => c.id === id);
  const doc = (): Puzzle => ({ ...p, exterior: x.cells.length ? x : undefined });
  const chosen = cell(active);
  if (chosen) kind = chosen.kind;
  host.innerHTML =
    heading("Escape the Grid", "dismiss") +
    `<div class="lab-body">
    <section class="lab-board">
      <div class="brushes">${["clue", "line", "erase"].map((id, i) => `<button id="ex-${id}" class="btn">${["Outside digit", "Crossing line", "Erase"][i]}</button>`).join("")}</div>
      <div id="ex-grid" class="trial-grid"></div>
      <div class="spread"><button id="ex-undo" class="link">Undo</button><button id="ex-true" class="btn" aria-pressed="false">True Candidates</button></div>
      <small id="ex-count" role="status"></small>
      <div id="ex-draft" class="lab-actions"><button id="ex-clear" class="link">Clear path</button><button id="ex-reverse" class="link">Reverse</button><button id="ex-add" class="btn">Add line</button></div>
    </section>
    <section class="lab-controls">
      <label>Outside digit<select id="ex-kind">${Object.entries(exteriorKinds)
        .map(([id, title]) => `<option value="${id}">${title}</option>`)
        .join("")}</select></label>
      <div id="ex-survey" class="lab-line"><label>Try a fixed digit<select id="ex-target">${range(n)
        .map((i) => `<option value="${i + 1}">${symbol(i + 1)}</option>`)
        .join("")}</select></label><button id="ex-scan" class="btn">Find positions</button></div>
      <small id="ex-tip"></small>
      <div id="ex-cell"></div>
      <div id="ex-drawing">
        <label>Line rule<select id="ex-template">${templates.map((e, i) => `<option value="${i}">${esc(nameOf(e))}</option>`).join("")}</select></label>
        <div class="lab-line"><label>Color<input id="ex-color" type="color"></label><label>Width<input type="number" id="ex-width" min="1" max="48"></label><label id="ex-gap-label">Gap<input type="number" id="ex-gap" min="1" max="${n - 1}"></label></div>
      </div>
      <div id="ex-paths"></div>
      <small>Outside digits use 1–${n}. They share no automatic houses. Use Intentions to set private targets and Playtest to fill these digits or pencilmark them.</small>
    </section>
  </div><div class="lab-foot"><span id="ex-msg" role="status"></span><button id="ex-save" class="primary">Save changes</button></div>`;
  const grid = get("grid");
  function error(err: unknown) {
    get("msg").className = "danger";
    get("msg").textContent = err instanceof Error ? err.message : String(err);
  }
  function message(text: string) {
    get("msg").className = "";
    get("msg").textContent = text;
  }
  function defaults() {
    const e = templates[+input("template").value];
    input("color").value = e.color ?? tools[e.kind][2];
    input("width").value = String(
      e.width ?? (e.kind === "arrow" || e.kind === "between" || e.kind === "lockout" || e.kind === "double" ? 4 : 11),
    );
    const gap = e.kind === "whispers" || e.kind === "lockout" ? defaultGap(e.kind, n) : undefined;
    input("gap").value = String(e.value ?? gap ?? "");
    get("gap-label").hidden = !gap;
  }
  function drawing() {
    const e = templates[+input("template").value];
    return {
      ...e,
      cells: [...path],
      width: input("width").valueAsNumber,
      color: input("color").value,
      ...(e.kind === "whispers" || e.kind === "lockout" ? { value: input("gap").valueAsNumber } : {}),
    };
  }
  function renderGrid() {
    const q = doc();
    const outside = perimeter(n)
      .filter((id) => !cell(id))
      .map((id) => {
        const [y, z] = locationOf(n, id);
        const trial = heat?.find((e) => e.id === id);
        if (trial) {
          const d = trial.count;
          const color = d === undefined ? "#886100" : d === 0 ? "#938fa0" : d === 1 ? "#126447" : "#41248c";
          const background =
            d === undefined ? "#fff6d9" : d === 0 ? "#f3f2f7" : d === 1 ? "#ccf2de" : "#ece6ff";
          return `<rect data-trial="${id}" x="${z + 0.055}" y="${y + 0.055}" rx=".08" width=".89" height=".89" fill="${background}" stroke="${color}" stroke-width=".019"/><text x="${z + 0.5}" y="${y + 0.5}" dy=".34em" font-weight="bold" font-size=".265" text-anchor="middle" fill="${color}">${d === undefined ? "?" : d === 0 ? "×" : trial.capped ? ">100" : d}</text>`;
        }
        return `<rect x="${z + 0.055}" y="${y + 0.055}" rx=".08" width=".89" height=".89" stroke="#b3aace" fill="#f7f6fe" stroke-width=".02" stroke-dasharray=".085 .06" data-cell="${id}"/><text x="${z + 0.5}" y="${y + 0.5}" dy=".34em" font-size=".37" text-anchor="middle" fill="#9e94bb">+</text>`;
      })
      .join("");
    const label = cell(active);
    const focus =
      mode === "clue" && label && label.kind !== "free" ? exteriorRay(n, label.id, label.direction) : [];
    const line = path
      .map((i) => {
        const [r, c] = locationOf(n, i);
        return c + 0.5 + "," + (r + 0.5);
      })
      .join(" ");
    grid.innerHTML = `<svg viewBox="-1.03 -1.03 ${n + 2.06} ${n + 2.06}" aria-label="Digit grid with playable perimeter">${outside}${board(q, { selected: label ? [active] : [], hidden: new Set(), focus, mask: live ? candidates?.masks : undefined })}
      ${path.length ? `<polyline points="${line}" fill="none" stroke="${input("color").value}" stroke-width=".17" stroke-linejoin="round" opacity=".72"/>` : ""}
      ${path
        .map((id, i) => {
          const [r, c] = locationOf(n, id);
          return `<circle cx="${c + 0.5}" cy="${r + 0.5}" r=".21" fill="#593bd4"/><text x="${c + 0.5}" y="${r + 0.5}" dy=".35em" text-anchor="middle" fill="white" font-weight="bold" font-size=".26">${i + 1}</text>`;
        })
        .join("")}</svg>`;
    btn("undo").disabled = !history.length;
    btn("add").disabled = path.length < 2;
    btn("save").disabled = !!path.length;
    if (path.length) message("Add or clear the drawn path before saving.");
  }
  function proof() {
    proofs.cancel();
    candidates = undefined;
    checking = false;
    if (!live || !x.cells.length) return;
    const q = validate(doc());
    checking = true;
    proofs.run<Candidates>(
      q,
      { op: "candidates", cap, exteriorOnly: true },
      (data) => {
        checking = false;
        candidates = data;
        renderGrid();
        details();
      },
      (msg) => {
        checking = false;
        error(msg);
      },
    );
  }
  function stopSurvey() {
    survey.cancel();
    heat = undefined;
    target = 0;
    scanning = false;
    btn("scan").textContent = "Find positions";
  }
  function refresh() {
    stopSurvey();
    clearTimeout(timer);
    tasks.cancel();
    proofs.cancel();
    candidates = undefined;
    checking = false;
    renderGrid();
    details();
    message(path.length ? "Add or clear the drawn path before saving." : "");
    const status = get("count");
    try {
      const q = validate(doc());
      if (!x.cells.length) {
        status.textContent = "Tap a dashed square outside the grid or draw a line through one.";
        return;
      }
      status.textContent = "Checking answers…";
      timer = window.setTimeout(() => {
        tasks.run<Search>(
          q,
          { op: "count", cap: 500 },
          (r) => {
            status.textContent =
              (r.capped ? "> " : "") +
              r.count +
              " joint answer" +
              (r.count === 1 ? "" : "s") +
              " · " +
              x.cells.length +
              " exterior digit" +
              (x.cells.length === 1 ? "" : "s");
            status.className = r.count ? "" : "danger";
          },
          error,
        );
        proof();
        details();
      }, 120);
    } catch (err) {
      status.textContent = "";
      btn("save").disabled = true;
      error(err);
    }
  }
  function remember() {
    history.push(structuredClone(x));
    if (history.length > 100) history.shift();
  }
  function details() {
    const selected = cell(active);
    const label = get("cell");
    get("survey").hidden = mode !== "clue" || kind === "free";
    input("kind").value = kind;
    get("tip").textContent =
      mode === "erase"
        ? "Tap a path or an unused outside digit to remove it."
        : mode === "line"
          ? "Drag a path across the boundary, or tap cells in order and choose Add line. New outside cells use the selected clue type."
          : kind === "hiddenSky"
            ? "Enter the first height blocked by a taller or equal building. An entirely rising line has no hidden height."
          : kind === "room"
            ? "The first digit X points to the Xth digit. The exterior cell takes that value."
            : kind === "free"
              ? "A free exterior digit can connect several paths."
              : "Read from the indicated side. The exterior cell holds the result.";
    get("drawing").hidden = mode !== "line";
    get("draft").hidden = mode !== "line";
    for (const k of ["clue", "line", "erase"]) btn(k).setAttribute("aria-pressed", String(k === mode));
    btn("true").setAttribute("aria-pressed", String(live));
    label.hidden = !selected || mode !== "clue";
    if (selected && mode === "clue") {
      const id = active;
      const list = arrows
        .map((a, i) => ({ i, a, len: exteriorRay(n, id, i).length }))
        .filter(({ len }) => len && (len === n || ["room", "little"].includes(selected.kind)));
      const idx = variable(doc(), id);
      const hint =
        live && candidates
          ? range(n)
              .filter((d) => candidates!.masks[idx] & (1 << d))
              .map((d) => {
                const count = candidates!.frequency[16 * idx + d];
                return `<span><b>${symbol(d + 1)}</b> · ${count}${count === cap ? "+" : ""}</span>`;
              })
              .join("")
          : "";
      label.innerHTML = `<b>${name(id)}</b><div class="lab-line">
      ${selected.kind !== "free" ? `<label>Direction<select id="ex-dir">${list.map(({ a, i, len }) => `<option value="${i}" ${i === selected.direction ? "selected" : ""}>${a} · ${len} cells</option>`).join("")}</select></label>` : ""}
      <label>Value<select id="ex-value">${range(n + 1)
        .map(
          (d) =>
            `<option value="${d}" ${selected.value === d ? "selected" : ""}>${d ? symbol(d) : "Unknown"}</option>`,
        )
        .join("")}</select></label></div>
      ${live ? `<small>${checking ? "Proving exterior digits…" : "Solutions per digit · cap " + cap}</small><div class="ex-counts">${hint}</div>` : ""}
      <button id="ex-delete" class="link danger">Remove outside digit</button>`;
      if (get("dir"))
        input("dir").onchange = () => {
          remember();
          selected.direction = +input("dir").value;
          refresh();
        };
      input("value").onchange = () => {
        remember();
        selected.value = +input("value").value;
        refresh();
      };
      btn("delete").onclick = () => remove(id, true);
    }
    get("paths").innerHTML = x.paths
      .map(
        (e, i) =>
          `<div class="spread"><small>${esc(nameOf(e))} · ${e.cells.map(name).join(" → ")}</small><button data-remove="${i}" class="link danger">Remove</button></div>`,
      )
      .join("");
  }
  function remove(id: number, only = false) {
    const j = x.paths.findLastIndex((e) => e.cells.includes(id));
    if (j >= 0) {
      if (only) {
        error("Remove the crossing line first.");
        return;
      }
      remember();
      x.paths.splice(j, 1);
    } else if (cell(id)) {
      remember();
      x.cells = x.cells.filter((c) => c.id !== id);
      active = -1;
    }
    refresh();
  }
  function add() {
    const before = x;
    try {
      const cells = [...x.cells];
      for (const id of path) if (id >= area && !cell(id)) cells.push(exteriorCell(n, id, kind));
      x = { cells, paths: [...x.paths, drawing()] };
      validate(doc());
      history.push(structuredClone(before));
      active = -1;
      path = [];
      refresh();
    } catch (err) {
      x = before;
      renderGrid();
      error(err);
    }
  }
  let placingTrial = false;
  function visit(id: number, start: boolean) {
    if (start) placingTrial = false;
    if (placingTrial || scanning) return;
    if (heat) {
      const trial = heat.find((t) => t.id === id);
      if (!trial?.count) return;
      placingTrial = true;
      remember();
      active = id;
      x.cells.push({ ...exteriorCell(n, id, kind), value: target });
      refresh();
      return;
    }
    if (mode === "erase") {
      if (start) remove(id);
      return;
    }
    if (mode === "clue") {
      if (id < area) return;
      const selected = cell(id);
      active = id;
      if (selected) {
        kind = selected.kind;
        renderGrid();
        details();
        return;
      }
      remember();
      x.cells.push(exteriorCell(n, id, kind));
      refresh();
      return;
    }
    const machine = templates[+input("template").value].kind === "machine";
    if (path.at(-1) === id) {
      if (start) path.pop();
    } else if (path.at(-2) === id && !(machine && start)) path.pop();
    else if (machine || !path.includes(id)) path.push(id);
    if (!path.length) message("");
    renderGrid();
  }
  function at(ev: PointerEvent) {
    const rect = grid.getBoundingClientRect();
    return spot(
      n,
      Math.floor(((ev.clientY - rect.top) * (n + 2.06)) / rect.height - 1.03),
      Math.floor(((ev.clientX - rect.left) * (n + 2.06)) / rect.width - 1.03),
    );
  }
  let pointer = -1,
    last = -1,
    moved = false;
  grid.onpointerdown = (ev) => {
    if (ev.button !== 0 || !ev.isPrimary) return;
    const id = at(ev);
    if (id < 0) return;
    ev.preventDefault();
    grid.setPointerCapture((pointer = ev.pointerId));
    last = id;
    moved = false;
    visit(id, true);
  };
  grid.onpointermove = (ev) => {
    if (pointer !== ev.pointerId || mode === "erase") return;
    const id = at(ev);
    if (id < 0 || last === id) return;
    moved = true;
    const [r, c] = locationOf(n, last),
      [y, z] = locationOf(n, id);
    const len = Math.max(Math.abs(r - y), Math.abs(c - z));
    if (r === y || c === z || Math.abs(r - y) === Math.abs(c - z))
      for (let j = 1; j < len; j++) visit(spot(n, r + j * Math.sign(y - r), c + j * Math.sign(z - c)), false);
    last = id;
    visit(id, false);
  };
  grid.onpointerup = (ev) => {
    if (pointer !== ev.pointerId) return;
    pointer = -1;
    if (moved && mode === "line" && path.length >= 2) add();
  };
  grid.onpointercancel = grid.onlostpointercapture = () => {
    pointer = -1;
  };
  for (const key of ["line", "clue", "erase"] as Mode[])
    btn(key).onclick = () => {
      if (path.length && mode !== key) {
        error("Add or clear the current path.");
        return;
      }
      stopSurvey();
      message("");
      mode = key;
      active = -1;
      details();
      renderGrid();
    };
  btn("undo").onclick = () => {
    if (history.length) {
      x = history.pop()!;
      active = -1;
      path = [];
      refresh();
    }
  };
  btn("clear").onclick = () => {
    path = [];
    refresh();
  };
  btn("reverse").onclick = () => {
    path.reverse();
    renderGrid();
  };
  btn("add").onclick = add;
  function scan() {
    try {
      const q = validate(doc());
      stopSurvey();
      scanning = true;
      active = -1;
      renderGrid();
      details();
      target = +input("target").value;
      message("Testing each vacant position…");
      btn("scan").textContent = "Stop";
      survey.run<OutsideTrial[]>(
        q,
        { op: "outside-survey", kind, value: target },
        (list) => {
          scanning = false;
          heat = list;
          renderGrid();
          btn("scan").textContent = "Close map";
          if (matchMedia("(max-width:720px)").matches)
            grid.scrollIntoView({ block: "center", behavior: "instant" });
          message(`${symbol(target)} · Tap a count to place. × impossible, ? unfinished.`);
        },
        (err) => {
          stopSurvey();
          error(err);
        },
      );
    } catch (err) {
      stopSurvey();
      error(err);
    }
  }
  btn("scan").onclick = () => {
    if (scanning || heat) {
      stopSurvey();
      message("");
      renderGrid();
    } else scan();
  };
  input("target").onchange = () => {
    if (scanning || heat) scan();
  };
  btn("true").onclick = () => {
    live = !live;
    refresh();
  };
  input("template").onchange = () => {
    defaults();
    renderGrid();
  };
  input("color").oninput = renderGrid;
  input("kind").onchange = () => {
    stopSurvey();
    message("");
    renderGrid();
    kind = input("kind").value as ExteriorKind;
    const selected = cell(active);
    if (selected && mode === "clue") {
      remember();
      selected.kind = kind;
      selected.direction = exteriorCell(n, active, kind).direction;
      refresh();
    } else details();
  };
  get("paths").onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-remove]");
    if (!b) return;
    remember();
    x.paths.splice(+b.dataset.remove!, 1);
    refresh();
  };
  btn("save").onclick = () => {
    try {
      save(validate(doc()).exterior);
    } catch (err) {
      error(err);
    }
  };
  defaults();
  refresh();
  return () => {
    clearTimeout(timer);
    tasks.cancel();
    proofs.cancel();
    survey.cancel();
  };
}
