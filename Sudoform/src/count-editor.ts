import { islandLabel, unfinished } from "./island-options.js";
import type { IslandOption } from "./island-survey.js";
import type { Puzzle } from "./model.js";
import { editCount, pitch, scopeAt, templateRules, type CountTip } from "./puzzle-types.js";
import { countBoard, placeName, countTasks as tasks } from "./count-board.js";
import { heading } from "./ui.js";
import { escapeHtml as esc } from "./icons.js";
import { downloadType } from "./type-library.js";

export function countEditor(
  host: HTMLElement,
  q: Puzzle,
  fresh: boolean,
  cap: number,
  save: () => void,
  browse: () => void,
  add: () => void,
) {
  if (q.field?.kind !== "template") throw Error("Choose a counted puzzle.");
  const f = q.field,
    n = q.n,
    d = f.definition,
    tool = d.tool,
    side = pitch(n, tool);
  const goals = !!q.intentions?.length;
  const undo: { anchor: number; value: number; tips: CountTip[] }[] = [];
  const first = f.counts.findIndex((v) => v >= 0);
  let anchor = first < 0 ? Math.floor(side / 2) * (side + 1) : first;
  let timer = 0,
    brush: number | undefined;
  let rows: IslandOption[] = [];
  host.innerHTML =
    heading(d.name, "dismiss") +
    `
  <div class="lab-body">
    <div class="lab-board">
      <div class="spread"><b id="ct-where"></b>${side >= 8 ? '<button class="link" aria-pressed="false" id="ct-zoom">Zoom</button>' : ""}<button class="link" id="ct-undo">Undo</button></div>
      <div id="ct-window"><div id="ct-grid"></div></div>
      <small id="ct-gesture"></small>
    </div>
    <div class="lab-controls">
      <div class="spread"><h3>Clue impact</h3><label class="ct-repeat"><input type="checkbox" id="ct-repeat"> Repeat</label></div>
      <small>Choose a ${tool.anchor === "vertex" ? "vertex" : "cell"}, then its ${tool.tone === 1 ? "dark" : "light"} count. Each option shows how many answers it allows.</small>
      <div id="ct-options"></div>
      <div class="spread"><small id="ct-status" role="status"></small><button class="link" id="ct-finish" hidden>Finish</button>
      <label class="ct-repeat">Limit <input id="ct-cap" type="number" inputmode="numeric" min="1" max="10000" value="${cap}"></label></div>
      ${goals ? "<small>★ Fits intentions · ! Conflicts · … Unchecked</small>" : ""}
      <p class="help" id="ct-rules">${esc(templateRules(d))}</p>
      <details><summary>Type by ${esc(d.creator)} · v${d.revision}</summary>
      <div class="lab-actions"><button class="btn" id="ct-add">Pin type</button><button class="btn" id="ct-download">Export type</button></div></details>
      <small id="ct-tips"></small>
    </div>
  </div>
  <div class="lab-foot"><div><button class="link" id="ct-browse">Puzzle types</button></div>
    <button class="primary" id="ct-save">${fresh ? "Create puzzle" : "Save clues"}</button></div>`;
  const el = (id: string) => host.querySelector<HTMLElement>("#ct-" + id)!;
  const button = (id: string) => host.querySelector<HTMLButtonElement>("#ct-" + id)!;
  const repeat = host.querySelector<HTMLInputElement>("#ct-repeat")!;
  const limit = host.querySelector<HTMLInputElement>("#ct-cap")!;
  const grid = el("grid"),
    options = el("options"),
    status = el("status"),
    finish = el("finish");
  function gesture(warning?: string) {
    el("gesture").textContent =
      warning ??
      (repeat.checked && brush !== undefined
        ? brush === -1
          ? "Tap to erase counts."
          : "Painting " + brush + ". Tap a matching count to erase it."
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
    status.textContent = prove ? "Finishing counts…" : "Checking options…";
    finish.hidden = true;
    tasks.run<IslandOption[]>(
      q,
      { op: "room-compare", cell: anchor, cap, prove },
      (data) => {
        rows = data;
        display();
        finish.hidden = !data.some((row) => unfinished(row, goals));
        status.textContent = finish.hidden ? "× Impossible · 1 Unique" : "… Still undecided";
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
  function draw() {
    grid.innerHTML = countBoard(n, f, [anchor]);
    const length = scopeAt(n, tool, anchor).length;
    el("where").textContent = placeName(n, f, anchor) + " · " + length + (length === 1 ? " cell" : " cells");
    button("undo").disabled = !undo.length;
    button("browse").disabled = !!undo.length;
    const tips = f.tips.length;
    el("tips").textContent = tips
      ? tips +
        " saved " +
        (tips === 1 ? "nudge" : "nudges") +
        ". Replacing a count clears nudges that use it."
      : "Use Hint during playtest to write a nudge.";
    gesture();
    display();
  }
  function choose(at: number) {
    anchor = at;
    tasks.cancel();
    clearTimeout(timer);
    rows = [];
    options.innerHTML = Array.from(
      { length: scopeAt(n, tool, anchor).length + 2 },
      (_, i) => `<button data-value="${i - 1}"><b>${i ? i - 1 : "Blank"}</b><small>…</small></button>`,
    ).join("");
    status.textContent = "Checking options…";
    finish.hidden = true;
    draw();
    timer = window.setTimeout(() => survey(), 8);
  }
  limit.onchange = () => {
    if (limit.valueAsNumber === cap) return;
    if (!limit.value || !limit.validity.valid) {
      limit.value = String(cap);
      return;
    }
    cap = limit.valueAsNumber;
    choose(anchor);
  };
  if (side >= 8)
    el("zoom").onclick = () => {
      const view = el("window"),
        zoomed = view.classList.toggle("ct-zoom");
      el("zoom").textContent = zoomed ? "Fit" : "Zoom";
      el("zoom").setAttribute("aria-pressed", String(zoomed));
      if (zoomed) {
        grid.style.width = 42 * side + "px";
        view.scrollLeft = ((anchor % side) + 0.5) * 42 - view.clientWidth / 2;
        view.scrollTop = (Math.floor(anchor / side) + 0.5) * 42 - view.clientHeight / 2;
      } else grid.style.width = "";
    };
  function put(v: number) {
    if (v > scopeAt(n, tool, anchor).length) {
      gesture("This location counts too few cells for " + v + ".");
      return;
    }
    const value = f.counts[anchor];
    if (v !== value) {
      undo.push({ anchor, value, tips: f.tips });
      editCount(f, anchor, v);
    }
    // Every option replaces this same clue. Its survey stays valid.
    draw();
  }
  function select(v: number) {
    brush = v;
    put(v);
  }
  grid.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-at]");
    if (!b || b.disabled) return;
    const i = +b.dataset.at!;
    if (i !== anchor) choose(i);
    if (repeat.checked && brush !== undefined) put(f.counts[i] === brush ? -1 : brush);
    grid.querySelector<HTMLButtonElement>(`[data-at="${anchor}"]`)?.focus({ preventScroll: true });
  };
  options.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-value]");
    if (b) select(+b.dataset.value!);
  };
  repeat.onchange = () => {
    if (repeat.checked && brush === undefined && f.counts[anchor] >= 0) brush = f.counts[anchor];
    gesture();
  };
  el("undo").onclick = () => {
    const prev = undo.pop();
    if (!prev) return;
    f.counts[prev.anchor] = prev.value;
    f.tips = prev.tips;
    choose(prev.anchor);
  };
  const key = (e: KeyboardEvent) => {
    if (!host.isConnected || e.isComposing || e.altKey || e.target === limit) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() !== "z") return;
      el("undo").click();
    } else if (/^[0-9]$/.test(e.key)) select(+e.key);
    else if (e.key === "Backspace" || e.key === "Delete") select(-1);
    else if (e.key.startsWith("Arrow")) {
      const delta: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -side, ArrowDown: side };
      const edge = delta[e.key] === 1 ? side - 1 : delta[e.key] === -1 ? 0 : -1;
      let i = anchor;
      while (i % side !== edge) {
        i += delta[e.key];
        if (i < 0 || i >= side * side || !Number.isInteger(i)) break;
        if (scopeAt(n, tool, i).length) {
          choose(i);
          grid.querySelector(`[data-at="${i}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
          break;
        }
      }
    } else return;
    e.preventDefault();
  };
  document.addEventListener("keydown", key);
  finish.onclick = () => survey(true);
  el("save").onclick = save;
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
    document.removeEventListener("keydown", key);
    clearTimeout(timer);
    tasks.cancel();
  };
}
