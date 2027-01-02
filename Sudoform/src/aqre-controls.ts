import { replaceCount, type Aqre } from "./aqre.js";
import { alignedAqre } from "./puzzlink-rooms.js";
import { defaultAreas } from "./fields.js";
import { rooms, roomMap } from "./lits.js";
import { roomOverlay } from "./board.js";
import { islandLabel, unfinished } from "./island-options.js";
import type { IslandOption } from "./island-survey.js";
import { rc, range, validate, type Puzzle } from "./model.js";
import { gridKeys } from "./paint-grid.js";
import { Tasks } from "./session.js";

export const aqreTools = `<div class="stack aqre-controls">
<div class="brushes"><button id="aq-new">New room</button><button id="aq-grow">Extend room</button><button id="aq-count">Count</button></div>
<div class="spread"><small id="aq-summary"></small><button class="link" id="aq-reset" title="Reset rooms and counts">Reset rooms</button></div>
<small id="aq-tip"></small>
<button class="link" id="aq-align" hidden>Align counts for puzz.link</button>
<div id="aq-options" hidden>
<div class="spread"><label>Answer cap <input id="aq-cap" type="number" inputmode="numeric" min="1" max="10000" value="5"></label>
<button id="aq-finish" hidden>Finish check</button><button id="aq-stop" hidden>Stop</button></div>
<div id="aq-list" role="group" aria-label="Room totals and answers left"></div>
<small id="aq-status" role="status"></small>
</div></div>`;

export function aqreControls(
  host: HTMLElement,
  p: Puzzle,
  f: Aqre,
  saveStroke: () => void,
  check: () => void,
  paint: () => void,
) {
  const get = (id: string) => host.querySelector<HTMLButtonElement>("#aq-" + id)!;
  const grid = host.querySelector<HTMLElement>("#field-grid")!;
  const cap = host.querySelector<HTMLInputElement>("#aq-cap")!;
  const list = get("list"),
    tasks = new Tasks(),
    n = p.n;
  const modes = ["new", "grow", "count"] as const;
  const goals = !!p.intentions?.length;
  let mode: (typeof modes)[number] | undefined,
    anchor = 0,
    area = -1;
  const group = () => rooms(n, f.areas).find((g) => g.includes(anchor))!;
  function close() {
    tasks.cancel();
    mode = undefined;
  }
  function display(rows: IslandOption[], busy: boolean) {
    const pending = rows.some((r) => unfinished(r, goals));
    for (const row of rows) {
      const target = list.querySelector<HTMLButtonElement>(`[data-count="${row.after}"]`)!;
      const label = islandLabel(row, goals);
      target.lastElementChild!.textContent = label;
      target.classList.toggle("single", row.count === 1 && !row.capped);
      target.classList.toggle("never", row.count === 0);
    }
    get("stop").hidden = !busy;
    get("finish").hidden = busy || !pending;
    get("status").textContent = busy
      ? "Testing room totals…"
      : "Answers after editing. × impossible." +
        (pending ? " … unfinished." : "") +
        (goals ? " ★ fits intentions. ! conflicts." : "");
  }
  function compare(prove = false) {
    tasks.cancel();
    const cells = group();
    const value = cells.find((i) => f.counts[i] >= 0);
    list.innerHTML = range(cells.length + 2)
      .map(
        (k) =>
          `<button data-count="${k - 1}" aria-pressed="${(value === undefined ? -1 : f.counts[value]) === k - 1}"><b>${k ? k - 1 : "Blank"}</b><span>…</span></button>`,
      )
      .join("");
    get("stop").hidden = get("finish").hidden = true;
    get("status").textContent = "";
    paint();
    if (!cap.reportValidity()) return;
    const fail = (msg: string) => {
      get("status").textContent = msg;
      get("stop").hidden = true;
    };
    try {
      // Clearing a conflicting count here must allow recovery after merging rooms.
      const draft = { ...p, field: { ...f, counts: replaceCount(f.counts, cells, anchor, -1) } };
      validate(draft);
      display([], true);
      tasks.run<IslandOption[]>(
        draft,
        { op: "room-compare", cell: anchor, cap: cap.valueAsNumber, prove },
        (rows) => display(rows, false),
        fail,
        (rows) => display(rows, true),
      );
    } catch (e) {
      fail((e as Error).message);
    }
  }
  function touch(i: number, start: boolean) {
    if (!mode) return false;
    if (mode === "count") {
      if (start) {
        anchor = i;
        compare();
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
  function draw(tiles: HTMLButtonElement[]) {
    const all = rooms(n, f.areas);
    get("align").hidden = !alignedAqre(n, f, all).moved;
    const cells = mode === "count" ? all.find((a) => a.includes(anchor)) : undefined;
    for (const k of modes) get(k).setAttribute("aria-pressed", String(mode === k));
    const counts = f.counts.filter((v) => v >= 0).length;
    get("summary").textContent = `${counts} count${counts === 1 ? "" : "s"} · ${all.length} room${all.length === 1 ? "" : "s"}`;
    get("reset").hidden = !!cells;
    get("tip").textContent = cells
      ? rc(anchor, n) + ` · ${cells.length} cell${cells.length === 1 ? "" : "s"}. Tap a room, then a total.`
      : mode === "new"
        ? "Drag to draw a new room."
        : mode === "grow"
          ? "Drag from inside a room to extend it."
          : "Use Count to label a room or compare totals.";
    get("options").hidden = !cells;
    grid.querySelector(".room-edges")?.remove();
    grid.insertAdjacentHTML("beforeend", roomOverlay(n, f.areas, f.counts));
    if (cells) for (const i of cells) tiles[i].classList.add("sight");
  }
  for (const k of modes)
    get(k).onclick = () => {
      const same = mode === k;
      close();
      if (!same) mode = k;
      if (mode === "count") compare();
      else paint();
    };
  get("align").onclick = () => {
    const next = alignedAqre(n, f);
    if (!next.moved) return;
    saveStroke();
    f.counts = next.counts;
    check();
    if (mode === "count") compare();
  };
  get("reset").onclick = () => {
    close();
    saveStroke();
    f.areas = defaultAreas(n);
    f.counts.fill(-1);
    check();
  };
  function setCount(value: number) {
    const cells = group();
    if (value > cells.length) {
      get("status").textContent = "The count cannot exceed the room size.";
      return;
    }
    saveStroke();
    f.counts = replaceCount(f.counts, cells, anchor, value);
    check();
    mode = "count";
    compare();
  }
  const tiles = Array.from(grid.querySelectorAll<HTMLButtonElement>("button[data-cell]"));
  gridKeys(grid, tiles, n, () => false);
  grid.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const i = tiles.indexOf(event.target as HTMLButtonElement);
    if (i < 0) return;
    const clear = event.key === "Delete" || event.key === "Backspace";
    if (!clear && !/^[0-9]$/.test(event.key)) return;
    event.preventDefault();
    anchor = i;
    setCount(clear ? -1 : Number(event.key));
  });
  list.onclick = (ev) => {
    const target = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-count]");
    if (target) setCount(Number(target.dataset.count));
  };
  get("stop").onclick = () => {
    tasks.cancel();
    get("stop").hidden = true;
    get("finish").hidden = false;
    get("status").textContent = "Stopped.";
  };
  get("finish").onclick = () => compare(true);
  cap.onchange = () => compare();
  return {
    touch,
    draw,
    close,
    active: () => !!mode,
    edited: () => {
      tasks.cancel();
      if (mode === "count") close();
    },
  };
}
