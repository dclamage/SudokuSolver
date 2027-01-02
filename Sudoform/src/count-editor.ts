import { islandLabel, unfinished } from "./island-options.js";
import type { IslandOption } from "./island-survey.js";
import type { Puzzle } from "./model.js";
import { gridField, type CustomGrid } from "./custom-grid.js";
import {
  countLayers,
  countTools,
  editCount,
  layerFor,
  scopeAt,
  templateRules,
  type CountTip,
} from "./puzzle-types.js";
import { countBoard, placeName, countTasks as tasks, toolTabs } from "./count-board.js";
import { heading } from "./ui.js";
import { escapeHtml as esc } from "./icons.js";
import { downloadType } from "./type-library.js";
import { colorControls } from "./count-colors.js";
import { countPainter } from "./count-painter.js";
import { countMap } from "./count-map.js";
import type { CountIdentity } from "./room-survey.js";

export function countEditor(
  host: HTMLElement,
  q: Puzzle | CustomGrid,
  fresh: boolean,
  cap: number,
  save: () => void,
  browse: () => void,
  add: () => void,
  remove?: () => void,
) {
  const framed = "format" in q;
  const field = framed ? gridField(q) : q.field;
  if (field?.kind !== "template") throw Error("Choose a counted puzzle.");
  const f = field,
    n = framed ? q.frame!.width : q.n,
    height = f.clues.length / n,
    d = f.definition,
    tools = countTools(d),
    layers = countLayers(n, d, height),
    width = Math.max(...layers.map((l) => l.side));
  const goals = framed ? !!Object.keys(q.intentions).length : !!q.intentions?.length;
  const canZoom = Math.max(width, height + width - n) >= 8;
  const undo: ({ anchor: number; counts: number[]; tips: CountTip[] } | { allowed: typeof f.allowed })[] = [];
  let identity: CountIdentity = "all";
  const positions = layers.map(({ start, end, side, rows, tool }) => {
    const first = f.counts.slice(start, end).findIndex((v) => v >= 0);
    if (first >= 0) return start + first;
    const center = Math.floor(rows / 2) * side + Math.floor(side / 2);
    if (scopeAt(n, tool, center, height).length) return start + center;
    for (let i = start; i < end; i++) if (scopeAt(n, tool, i - start, height).length) return i;
    throw Error("This tool needs a larger board.");
  });
  const brushes: (number | undefined)[] = [];
  let anchor = positions.find((i) => f.counts[i] >= 0) ?? positions[0],
    layer = layerFor(layers, anchor);
  const lengthHere = () => scopeAt(n, layer.tool, anchor - layer.start, height).length;
  let timer = 0;
  let rows: IslandOption[] = [];
  host.innerHTML =
    heading(d.name, "dismiss") +
    `
  <div class="lab-body">
    <div class="lab-board">
      ${layers.length > 1 ? `<div class="ct-palette" id="ct-palette" role="group" aria-label="Count tool">${toolTabs(tools, layer.index)}</div>` : ""}
      <div class="spread"><b id="ct-where"></b>${canZoom ? '<button class="link" aria-pressed="false" id="ct-zoom">Zoom</button>' : ""}<button class="link" id="ct-undo">Undo</button></div>
      <div id="ct-window"><div id="ct-grid"></div></div>
      <div id="ct-paint"></div>
      <small id="ct-gesture"></small>
      <div id="ct-map" hidden></div>
    </div>
    <div class="lab-controls">
      <div class="spread"><h3>Clue impact</h3><label class="ct-repeat"><input type="checkbox" id="ct-repeat"> Repeat</label></div>
      ${f.digits ? `<label class="ct-identity">Count distinct<select id="ct-identity"><option value="all">Full answers</option><option value="layout">Shadings</option><option value="digits">Digit grids</option></select></label>` : ""}
      <small id="ct-instruction"></small>
      <div id="ct-options"></div>
      <div class="spread"><small id="ct-status" role="status"></small><button class="link" id="ct-finish" hidden>Finish</button>
      <label class="ct-repeat">Limit <input id="ct-cap" type="number" inputmode="numeric" min="1" max="10000" value="${cap}"></label></div>
      ${goals ? "<small>★ Fits intentions · ! Conflicts · … Unchecked</small>" : ""}
      ${f.digits ? `<div id="ct-colors"></div>` : ""}
      <p class="help" id="ct-rules">${esc(templateRules(d))}</p>
      <details><summary>Type by ${esc(d.creator)} · v${d.revision}</summary>
      <div class="lab-actions"><button class="btn" id="ct-add">Pin type</button><button class="btn" id="ct-download">Export type</button></div></details>
      <small id="ct-tips"></small>
      ${remove ? `<details><summary>Remove shading layer</summary><small>Keep the digit puzzle and discard this layer, including its counts and hints.</small><button id="ct-remove" class="btn danger">Remove layer</button><small id="ct-remove-warning" role="alert"></small></details>` : ""}
    </div>
  </div>
  <div class="lab-foot"><div><button class="link" id="ct-browse">${framed && !fresh ? "Cancel" : "Puzzle types"}</button></div>
    <button class="primary" id="ct-save">${fresh ? "Create puzzle" : "Save clues"}</button></div>`;
  const el = (id: string) => host.querySelector<HTMLElement>("#ct-" + id)!;
  const button = (id: string) => host.querySelector<HTMLButtonElement>("#ct-" + id)!;
  const repeat = host.querySelector<HTMLInputElement>("#ct-repeat")!;
  const limit = host.querySelector<HTMLInputElement>("#ct-cap")!;
  const grid = el("grid"),
    options = el("options"),
    status = el("status"),
    finish = el("finish");
  const painter = countPainter(el("paint"), grid, q, f, goals, draw, (at, counts, tips) => {
    undo.push({ anchor: at, counts, tips });
    choose(at);
    focusPosition();
  });
  const map = countMap(host, q, f, () => ({ guide: painter.current(), layer, identity, cap }), (at) => {
    painter.paint([at]);
    scrollToClue();
  });
  function focusPosition() {
    grid.querySelector<HTMLButtonElement>(`[data-at="${anchor}"]`)?.focus({ preventScroll: true });
  }
  function gesture(warning?: string) {
    const brush = brushes[layer.index];
    const painting = !!painter.current();
    repeat.disabled = painting;
    grid.classList.toggle("ct-painting", painting || repeat.checked);
    for (const b of grid.querySelectorAll<HTMLButtonElement>("[data-switch]")) b.disabled = painting || repeat.checked;
    el("gesture").textContent =
      warning ??
      (painting
        ? el("window").classList.contains("ct-zoom")
          ? "Tap a blue count to add it or a printed clue to erase it. Swipe to scroll."
          : "Drag over blue counts to add them. Start on a printed clue to erase."
        : repeat.checked && brush !== undefined
          ? brush === -1
            ? "Tap to erase counts."
            : "Painting " + brush + ". Tap a matching count to erase it."
          : layers.length > 1
            ? "Blue cells count. Tap a clue to edit it or press Space to switch tools."
            : "Blue squares are counted. Use 0–9 or Delete, or turn on Repeat to paint.");
  }
  function display() {
    const current = f.counts[anchor];
    for (const b of options.querySelectorAll<HTMLButtonElement>("button")) {
      const v = +b.dataset.value!,
        row = rows[v + 1];
      const label = row ? islandLabel(row, goals) : "…";
      b.lastElementChild!.textContent = label;
      b.className = row?.count === 0 ? "never" : row?.count === 1 && !row.capped ? "single" : "";
      b.setAttribute("aria-pressed", String(current === v));
      b.setAttribute(
        "aria-label",
        (v === -1 ? "Blank" : v) + " · " + (row?.count === 0 ? "impossible" : label + " answers"),
      );
    }
  }
  function survey(prove = false) {
    if (framed) q.template!.tips = f.tips;
    status.textContent = prove ? "Finishing counts…" : "Checking options…";
    finish.hidden = true;
    tasks.run<IslandOption[]>(
      framed ? undefined : q,
      framed
        ? { op: "grid-counts", grid: q, cell: anchor, cap, prove }
        : { op: "room-compare", cell: anchor, cap, prove, identity },
      (data) => {
        rows = data;
        display();
        finish.hidden = !data.some((row) => unfinished(row, goals));
        const unit = identity === "layout" ? "shading" : identity === "digits" ? "digit grid" : "answer";
        status.textContent = finish.hidden
          ? "× Impossible · 1 " + (f.digits ? unit : "Unique")
          : "… Still undecided";
      },
      (message) => {
        status.textContent = message;
      },
      (data) => {
        rows = data;
        display();
      },
    );
  }
  function draw(message?: string) {
    painter.refresh();
    grid.innerHTML = countBoard(n, f, [anchor], undefined, false, !framed && f.digits ? q.givens : undefined, painter.current());
    const length = lengthHere();
    for (const b of host.querySelectorAll<HTMLElement>("[data-ct-tool]"))
      b.setAttribute("aria-pressed", String(+b.dataset.ctTool! === layer.index));
    el("where").textContent = placeName(layer, anchor) + " · " + length + (length === 1 ? " cell" : " cells");
    el("instruction").textContent =
      `Choose a ${layer.tool.anchor}, then its ${layer.tool.tone === 1 ? "dark" : "light"} count. Each option shows how many answers it allows.`;
    button("undo").disabled = !undo.length;
    button("browse").disabled = !!undo.length && (!framed || fresh);
    const tips = f.tips.length;
    el("tips").textContent = tips
      ? tips +
        " saved " +
        (tips === 1 ? "nudge" : "nudges") +
        ". Replacing a count clears nudges that use it."
      : "Use Hint during playtest to write a nudge.";
    gesture(message);
    display();
    map.refresh();
  }
  function choose(at: number) {
    anchor = at;
    layer = layerFor(layers, at);
    positions[layer.index] = at;
    tasks.cancel();
    clearTimeout(timer);
    rows = [];
    options.innerHTML = Array.from(
      { length: lengthHere() + 2 },
      (_, i) => `<button data-value="${i - 1}"><b>${i ? i - 1 : "Blank"}</b><small>…</small></button>`,
    ).join("");
    status.textContent = "Checking options…";
    finish.hidden = true;
    draw();
    timer = window.setTimeout(() => survey(), 8);
  }
  const updateColors = f.digits
    ? colorControls(el("colors"), n, f, (next) => {
        painter.reset();
        undo.push({ allowed: f.allowed });
        f.allowed = next;
        choose(anchor);
      })
    : undefined;
  if (f.digits)
    el("identity").onchange = (e) => {
      identity = (e.target as HTMLSelectElement).value as CountIdentity;
      choose(anchor);
    };
  if (remove)
    el("remove").onclick = () => {
      try {
        remove();
      } catch (e) {
        el("remove-warning").textContent = (e as Error).message;
      }
    };
  limit.onchange = () => {
    if (limit.valueAsNumber === cap) return;
    if (!limit.value || !limit.validity.valid) {
      limit.value = String(cap);
      return;
    }
    cap = limit.valueAsNumber;
    choose(anchor);
  };
  function scrollToClue() {
    if (el("window").classList.contains("ct-zoom"))
      grid.querySelector(`[data-at="${anchor}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  if (layers.length > 1)
    el("palette").onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-ct-tool]");
      if (!b || +b.dataset.ctTool! === layer.index) return;
      choose(positions[+b.dataset.ctTool!]);
      scrollToClue();
    };
  if (canZoom)
    el("zoom").onclick = () => {
      const view = el("window"),
        zoomed = view.classList.toggle("ct-zoom");
      gesture();
      el("zoom").textContent = zoomed ? "Fit" : "Zoom";
      el("zoom").setAttribute("aria-pressed", String(zoomed));
      if (zoomed) {
        grid.style.width = 42 * width + "px";
        const { side, start } = layer,
          local = anchor - start,
          shift = (width - side + 1) / 2;
        view.scrollLeft = ((local % side) + shift) * 42 - view.clientWidth / 2;
        view.scrollTop = (Math.floor(local / side) + shift) * 42 - view.clientHeight / 2;
      } else grid.style.width = "";
    };
  function put(v: number) {
    if (v > lengthHere()) {
      gesture("This location counts too few cells for " + v + ".");
      return;
    }
    const value = f.counts[anchor];
    if (v !== value) {
      undo.push({ anchor, counts: f.counts.slice(), tips: f.tips });
      editCount(f, anchor, v);
      painter.changed();
    }
    // Every option replaces this same clue. Its survey stays valid.
    draw();
  }
  function select(v: number) {
    brushes[layer.index] = v;
    put(v);
  }
  grid.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-at],[data-switch]");
    if (!b || b.disabled) return;
    const i = +(b.dataset.at ?? b.dataset.switch!);
    if (painter.current()) {
      if (!e.detail || grid.closest(".ct-zoom")) painter.paint([i]);
      return;
    }
    if (i !== anchor) choose(i);
    const brush = brushes[layer.index];
    if (repeat.checked && brush !== undefined) put(f.counts[i] === brush ? -1 : brush);
    focusPosition();
  };
  options.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-value]");
    if (b) select(+b.dataset.value!);
  };
  repeat.onchange = () => {
    if (repeat.checked && brushes[layer.index] === undefined && f.counts[anchor] >= 0)
      brushes[layer.index] = f.counts[anchor];
    gesture();
  };
  el("undo").onclick = () => {
    const prev = undo.pop();
    if (!prev) return;
    if ("allowed" in prev) {
      painter.reset();
      f.allowed = prev.allowed;
      updateColors?.();
      return choose(anchor);
    }
    f.counts.splice(0, f.counts.length, ...prev.counts);
    f.tips = prev.tips;
    painter.changed();
    choose(prev.anchor);
    scrollToClue();
  };
  const key = (e: KeyboardEvent) => {
    if (
      !host.isConnected ||
      e.isComposing ||
      e.altKey ||
      e.target === limit ||
      (e.target as HTMLElement)?.tagName === "SELECT"
    )
      return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() !== "z") return;
      el("undo").click();
    } else if (/^[0-9]$/.test(e.key)) select(+e.key);
    else if (e.key === "Backspace" || e.key === "Delete") select(-1);
    else if (
      e.key === " " &&
      layers.length > 1 &&
      (grid.contains(e.target as Node) || e.target === document.body || options.contains(e.target as Node))
    ) {
      choose(positions[(layer.index + 1) % layers.length]);
      scrollToClue();
    } else if (e.key.startsWith("Arrow")) {
      const { tool, side, start, end } = layer;
      const delta: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -side, ArrowDown: side };
      const edge = delta[e.key] === 1 ? side - 1 : delta[e.key] === -1 ? 0 : -1;
      let i = anchor;
      while ((i - start) % side !== edge) {
        i += delta[e.key];
        if (i < start || i >= end || !Number.isInteger(i)) break;
        const guide = painter.current();
        if (guide ? guide.counts[i] >= 0 : scopeAt(n, tool, i - start, height).length) {
          choose(i);
          focusPosition();
          grid.querySelector(`[data-at="${i}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
          break;
        }
      }
    } else return;
    e.preventDefault();
  };
  document.addEventListener("keydown", key);
  finish.onclick = () => survey(true);
  el("save").onclick = () => {
    if (framed) q.template!.tips = f.tips;
    save();
  };
  el("download").onclick = () => downloadType(d);
  el("add").onclick = () => {
    try {
      add();
      el("add").textContent = "Pinned";
    } catch (e) {
      status.textContent = (e as Error).message;
    }
  };
  el("browse").onclick = browse;
  choose(anchor);
  return () => {
    map.reset();
    painter.reset();
    document.removeEventListener("keydown", key);
    clearTimeout(timer);
    tasks.cancel();
  };
}
