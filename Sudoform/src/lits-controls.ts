import type { Puzzle } from "./model.js";
import { rc } from "./model.js";
import { defaultAreas, type Field } from "./fields.js";
import { rooms, roomMap, tetrominoes } from "./lits.js";
import type { TileSurvey } from "./tile-survey.js";
import { roomOverlay } from "./board.js";
import { Tasks } from "./session.js";

export const roomTools = `<div class="stack lits-controls">
<div class="brushes">
<button class="btn" id="room-new">New room</button><button class="btn" id="room-grow">Extend room</button><button class="btn" id="room-look">Inspect</button></div>
<div class="spread"><small id="room-count"></small><button id="room-reset" class="link">Reset rooms</button></div>
<small id="room-tip"></small>
<div id="room-options" hidden>
<div class="lab-line"><label>Answers per shape<input type="number" value="20" min="1" max="10000" id="room-cap"></label><button id="room-stop" class="link">Stop</button></div>
<small id="room-report" role="status"></small>
<div id="room-list"></div>
<div class="spread"><button class="link" id="room-prev">Previous</button><small id="room-current"></small><button class="link" id="room-next">Next</button></div>
<button id="room-intend" class="btn full">Add shape to Intentions</button>
</div>
</div>`;

export function litsControls(
  host: HTMLElement,
  p: Puzzle,
  f: Extract<Field, { kind: "lits" }>,
  saveStroke: () => void,
  check: () => void,
  paint: () => void,
) {
  const get = (id: string) => host.querySelector<HTMLButtonElement>("#room-" + id)!;
  const grid = host.querySelector<HTMLElement>("#field-grid")!;
  const cap = host.querySelector<HTMLInputElement>("#room-cap")!;
  const tasks = new Tasks();
  const phone = matchMedia("(max-width:720px)");
  if (phone.matches) {
    const tools = host.querySelector(".lits-controls")!;
    host.querySelector(".lab-board")!.append(tools);
  }
  const n = p.n;
  const modes = ["new", "grow", "look"] as const;
  let mode: (typeof modes)[number] | undefined,
    area = -1,
    anchor = 0;
  let report: TileSurvey | undefined,
    index = 0;
  const roomsInfo = () => rooms(n, f.areas);
  function close() {
    tasks.cancel();
    report = undefined;
    mode = undefined;
  }
  function inspect() {
    tasks.cancel();
    report = undefined;
    index = 0;
    paint();
    if (!cap.reportValidity()) return;
    get("report").textContent = "Testing this room…";
    get("stop").hidden = false;
    tasks.run<TileSurvey>(
      p,
      { op: "tiles", cell: anchor, cap: cap.valueAsNumber },
      (s) => {
        get("stop").hidden = true;
        report = s;
        get("report").textContent =
          `${s.supported.length} of ${s.total} shapes work in this room. Counts include the whole puzzle.`;
        paint();
      },
      (err) => {
        get("stop").hidden = true;
        get("report").textContent = err;
      },
    );
  }
  function touch(i: number, start: boolean) {
    if (!mode) return false;
    if (mode === "look") {
      if (start) {
        anchor = i;
        inspect();
      }
      return true;
    }
    if (start) {
      saveStroke();
      f.areas = roomMap(n, f.areas);
      area = mode === "grow" ? f.areas[i] : Math.max(...f.areas) + 1;
      if (area >= n * n) area = f.areas[i];
    }
    f.areas[i] = area;
    check();
    return true;
  }
  function problem() {
    const area = roomsInfo().find((a) => a.length < 4 || (a.length === 4 && !tetrominoes(n, a).length));
    return area
      ? `Room at ${rc(area[0], n)} ${area.length < 4 ? `has just ${area.length} cells` : "is a 2×2 square"}. Extend it or redraw it.`
      : "";
  }
  function draw(tiles: HTMLButtonElement[]) {
    const all = roomsInfo();
    get("count").textContent = all.length + " rooms · " + all.length * 4 + " dark cells";
    for (const k of modes) get(k).setAttribute("aria-pressed", String(mode === k));
    get("tip").textContent =
      problem() ||
      (mode === "new"
        ? "Drag across the grid. Each stroke creates one room."
        : mode === "grow"
          ? "Start in an existing room and drag into cells to add them."
          : mode === "look"
            ? "Select a room on the grid. Choose a shape to preview it."
            : "Draw rooms with the tools above or paint individual shading clues.");
    get("options").hidden = mode !== "look";
    grid.querySelector(".room-edges")?.remove();
    grid.insertAdjacentHTML("beforeend", roomOverlay(n, f.areas));
    const list = report?.supported ?? [];
    const tile = list[index];
    tiles.forEach((b, i) => {
      b.style.backgroundColor = "";
      if (mode === "new" || mode === "grow")
        b.style.backgroundColor = `hsl(${f.areas[i] * 137.5} 66% ${f.clues[i] === 1 ? 65 : 91}%)`;
      if (mode === "look" && f.areas[i] === f.areas[anchor])
        b.style.backgroundColor = tile?.cells.includes(i) ? "#70ceb4" : "#eee9ff";
      if (mode === "look" && tile?.cells.includes(i)) b.classList.add("tile-preview");
    });
    get("list").innerHTML = list
      .map(
        (
          t,
          i,
        ) => `<button data-shape="${i}" class="btn" aria-pressed="${index === i}" title="${t.cells.map((c) => rc(c, n)).join(", ")}">
      ${tileIcon(n, report!.area, t.cells)}${t.kind} · ${t.count}${t.capped ? "+" : ""}</button>`,
      )
      .join("");
    get("current").textContent = tile ? `${index + 1} of ${list.length}` : "";
    get("next").disabled = get("prev").disabled = list.length < 2;
    const exists =
      tile &&
      p.intentions?.some(
        (t) =>
          t.layer === "layout" && t.mode === "every" && t.mask === 1 && t.cells.join() === tile.cells.join(),
      );
    get("intend").disabled = !tile || !!exists || (p.intentions?.length ?? 0) >= 256;
    get("intend").textContent = exists ? "Added to Intentions" : "Add shape to Intentions";
  }
  function choose(i: number) {
    index = i;
    paint();
    get("list").querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  for (const k of modes)
    get(k).onclick = () => {
      close();
      mode = k;
      if (mode === "look") inspect();
      else paint();
    };
  get("reset").onclick = () => {
    close();
    saveStroke();
    f.areas = defaultAreas(n);
    check();
  };
  get("list").onclick = (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>("[data-shape]")?.dataset.shape;
    if (k) choose(+k);
  };
  get("prev").onclick = () => choose((index + report!.supported.length - 1) % report!.supported.length);
  get("next").onclick = () => choose((index + 1) % report!.supported.length);
  get("intend").onclick = () => {
    p.intentions = [
      ...(p.intentions ?? []),
      { layer: "layout", cells: report!.supported[index].cells, mode: "every", count: 0, mask: 1 },
    ];
    paint();
  };
  get("stop").onclick = () => {
    tasks.cancel();
    get("report").textContent = "Stopped";
    get("stop").hidden = true;
  };
  cap.onchange = inspect;
  return {
    touch,
    draw,
    close,
    active: () => !!mode,
    edited: () => {
      if (mode === "look") close();
    },
  };
}
function tileIcon(n: number, area: number[], cells: number[]) {
  const columns = area.map((i) => i % n),
    rows = area.map((i) => Math.floor(i / n));
  const x = Math.min(...columns),
    y = Math.min(...rows),
    w = Math.max(...columns) - x + 1,
    h = Math.max(...rows) - y + 1;
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${area.map((i) => `<rect x="${(i % n) - x}" y="${Math.floor(i / n) - y}" width=".93" height=".93" rx=".1" fill="${cells.includes(i) ? "currentColor" : "#cfd4e6"}"/>`).join("")}</svg>`;
}
