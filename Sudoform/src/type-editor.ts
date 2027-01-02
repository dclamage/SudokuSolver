import { validate, type Puzzle } from "./model.js";
import { countGrid, type CustomGrid } from "./custom-grid.js";
import { escapeHtml as esc } from "./icons.js";
import { heading } from "./ui.js";
import { countEditor } from "./count-editor.js";
import { toolTabs } from "./count-board.js";
import {
  creek,
  crossCount,
  crossCreek,
  countTools,
  readType,
  starterTypes,
  stencilWidth,
  templateRules,
  typeFormat,
  type CountTool,
  type PuzzleType,
} from "./puzzle-types.js";
import {
  canAttachCounts,
  creekExample,
  crossCreekExample,
  hybridCreekExample,
  downloadType,
  remix,
  TypeLibrary,
  typeKey,
  typePuzzle,
} from "./type-library.js";

function stencil(t: CountTool, interactive = false) {
  const w = stencilWidth(t);
  const cells = Array.from({ length: w * w }, (_, i) => {
    const on = t.spots.includes(i);
    return interactive
      ? `<button type="button" data-spot="${i}" aria-label="Row ${Math.floor(i / w) + 1}, column ${1 + (i % w)}" aria-pressed="${on}">${on ? "✓" : ""}</button>`
      : `<i class="${on ? "filled" : ""}"></i>`;
  }).join("");
  return `<div class="ct-stencil ${t.shape} ${w === 3 ? "centered" : "vertex"}" style="--ct-w:${w};--ct-ink:${t.ink}">${cells}<span class="ct-token">${Math.min(2, t.spots.length)}</span></div>`;
}
function credit(d: PuzzleType) {
  const by = (v: typeof d.source) => (v ? esc(v.creator) + " · v" + v.revision : "");
  return `<small>By ${by(d)}${d.source ? " · From " + esc(d.source.name) + " by " + by(d.source) : ""}</small>`;
}

export function typeStudio(
  host: HTMLElement,
  p: Puzzle,
  start: string,
  cap: number,
  save: (next: Puzzle, fresh: boolean) => void,
  openGrid: (grid: CustomGrid) => void,
) {
  const library = new TypeLibrary();
  const tabs = ["My Library", "Discover", "My Creations"];
  let tab = 0,
    size = 6,
    query = "",
    closed = false;
  let cleanup: (() => void) | undefined;
  let target = "layout";
  let width = 6, height = 10;
  const order = () => (target === "current" ? p.n : size);
  const use = (d: PuzzleType) => {
    if (target === "rectangle") {
      const grid = countGrid(d, width, height);
      begin();
      cleanup = countEditor(host, grid, true, cap, () => openGrid(grid), () => browse(), () => {
        library.add(d);
        if (library.warning) throw Error(library.warning);
      });
      return;
    }
    edit(
      typePuzzle(d, order(), target === "current" ? p : target === "sudoku" ? "sudoku" : undefined),
      target !== "current",
    );
  };
  const byId = (id: string) => host.querySelector<HTMLInputElement>("#ct-" + id)!;
  function begin() {
    cleanup?.();
    cleanup = undefined;
    host.parentElement!.scrollTop = 0;
  }
  function edit(q: Puzzle, fresh = true) {
    begin();
    const f = q.field;
    if (f?.kind !== "template") return;
    cleanup = countEditor(
      host,
      q,
      fresh,
      cap,
      () => save(q, fresh),
      () => browse(),
      () => {
        library.add(f.definition);
        if (library.warning) throw Error(library.warning);
      },
      !fresh && p.field?.kind === "template" && f.digits
        ? () => {
            const detached = { ...q, field: undefined };
            if (q.intentions?.some((t) => t.layer === "layout"))
              throw Error("Remove shading intentions before removing this layout.");
            if (q.route?.cover === "dark") throw Error("Change route coverage before removing this layout.");
            save(validate(detached), false);
          }
        : undefined,
    );
  }
  function design(parent?: PuzzleType) {
    begin();
    const d = remix(parent);
    let t = d.tool;
    const picker = (label: string, id: string, values: string[], idx: number) =>
      `<label>${label}<select id="ct-${id}">${values.map((v, i) => `<option value="${i}" ${idx === i ? "selected" : ""}>${v}</option>`).join("")}</select></label>`;
    const colors = ["Neither", "Dark", "Light", "Both"];
    host.innerHTML =
      heading(parent ? "Remix a type" : "Create a type", "dismiss") +
      `<form id="ct-form">
      <div class="lab-body">
        <div class="lab-controls">
          <div class="lab-line"><label>Type name<input id="ct-name" required maxlength="60" value="${esc(d.name)}" placeholder="Name your type"></label>
          <label>Creator<input id="ct-creator" required maxlength="60" placeholder="Display name"></label></div>
          ${parent ? `<small>Based on ${esc(parent.name)} by ${esc(parent.creator)} · v${parent.revision}</small>` : ""}
          <div id="ct-config"></div>
          <div class="lab-line">${picker("Numbers on", "anchor", ["Vertices", "Cells"], Number(t.anchor === "cell"))}
          ${picker("Count", "tone", ["Dark cells", "Light cells"], t.tone - 1)}</div>
          ${picker("Numbered cell must be", "fixed", ["Either color", "Dark", "Light"], t.fixed ?? 0)}
          <div class="lab-line">${picker("Badge", "shape", ["Circle", "Square"], Number(t.shape === "square"))}
          <label>Ink<input id="ct-ink" type="color" value="${t.ink}"></label></div>
          <button type="button" id="ct-alter" class="btn"></button>
          <div class="lab-line">${picker("Connected color", "connected", colors, d.connected)}
          ${picker("Must appear", "required", ["Same as connected", ...colors], d.requiredColors === undefined ? 0 : d.requiredColors + 1)}</div>
          ${picker("Forbid solid 2×2", "square", colors, d.noSquare)}
        </div>
        <div class="lab-board"><b>Which cells does a number count?</b><small>Tap squares around the sample clue to include or remove them.</small>
        <div id="ct-preview"></div>
        <small id="ct-description"></small></div>
      </div>
      <div id="ct-warning" class="danger" role="alert"></div>
      <div class="lab-foot"><div><button class="link" type="button" id="ct-cancel">Back</button></div><button type="submit" class="primary">Save & use · ${target === "rectangle" ? width : order()}×${target === "rectangle" ? height : order()}</button></div></form>`;
    const preview = () => {
      d.format = typeFormat(d);
      byId("fixed").parentElement!.hidden = t.anchor !== "cell";
      const tools = countTools(d);
      byId("config").innerHTML = d.extra
        ? `<div class="ct-palette" role="group" aria-label="Edit tool">${toolTabs(tools, tools.indexOf(t))}</div>`
        : "";
      byId("alter").textContent = d.extra
        ? `Remove ${t.anchor} tool`
        : `+ Add ${t.anchor === "cell" ? "vertex" : "cell"} tool`;
      byId("preview").innerHTML = stencil(t, true);
      const empty = tools.find((tool) => !tool.spots.length);
      byId("description").textContent = empty
        ? `Pick at least one square for the ${empty.anchor} tool.`
        : templateRules(d);
      byId("warning").textContent = "";
    };
    const selectTool = (next: CountTool) => {
      t = next;
      byId("anchor").value = String(Number(t.anchor === "cell"));
      byId("anchor").disabled = !!d.extra;
      byId("tone").value = String(t.tone - 1);
      byId("fixed").value = String(t.fixed ?? 0);
      byId("shape").value = String(Number(t.shape === "square"));
      byId("ink").value = t.ink;
      preview();
    };
    byId("config").onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-ct-tool]");
      if (b) selectTool(countTools(d)[+b.dataset.ctTool!]);
    };
    byId("alter").onclick = () => {
      if (d.extra) {
        if (t === d.tool) d.tool = d.extra[0];
        delete d.extra;
        selectTool(d.tool);
      } else {
        d.extra = [structuredClone(t.anchor === "cell" ? creek.tool : crossCount.tool)];
        selectTool(d.extra[0]);
      }
    };
    byId("form").oninput = (e) => {
      const anchor = +byId("anchor").value;
      if ((e.target as HTMLElement).id === "ct-anchor") {
        const sample = starterTypes[anchor].tool;
        t.anchor = sample.anchor;
        t.spots = sample.spots.slice();
      }
      t.shape = +byId("shape").value ? "square" : "circle";
      t.tone = +byId("tone").value ? 2 : 1;
      const fixed = +byId("fixed").value;
      if (t.anchor === "cell" && (fixed === 1 || fixed === 2)) t.fixed = fixed;
      else delete t.fixed;
      t.ink = byId("ink").value;
      d.connected = +byId("connected").value;
      const required = +byId("required").value;
      if (required) d.requiredColors = required - 1;
      else delete d.requiredColors;
      d.noSquare = +byId("square").value;
      preview();
    };
    byId("preview").onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-spot]");
      if (!b) return;
      const i = +b.dataset.spot!;
      t.spots = t.spots.includes(i) ? t.spots.filter((v) => v !== i) : [...t.spots, i].sort((a, b) => a - b);
      preview();
      byId("preview").querySelector<HTMLButtonElement>(`[data-spot="${i}"]`)?.focus({ preventScroll: true });
    };
    byId("cancel").onclick = () => browse();
    byId("form").onsubmit = (e) => {
      e.preventDefault();
      e.stopPropagation();
      d.name = byId("name").value.trim();
      d.creator = byId("creator").value.trim();
      try {
        library.add(d, true);
        use(d);
      } catch (err) {
        byId("warning").textContent = (err as Error).message;
      }
    };
    selectTool(d.tool);
  }
  function browse(message = "") {
    begin();
    const sizes = Array.from({ length: 15 }, (_, i) => `<option>${i + 2}</option>`).join("");
    host.innerHTML =
      heading("Puzzle types", "dismiss") +
      `
    <div class="ct-library">
    <div class="ct-tabs">${tabs.map((v, i) => `<button class="link" data-tab="${i}" aria-pressed="${tab === i}">${v}</button>`).join("")}</div>
    <label>Find a type<input id="ct-find" type="search" placeholder="Name, creator or rule" value="${esc(query)}"></label>
    <div class="lab-line"><label>Use on<select id="ct-target"><option value="layout">New shading puzzle</option>
      <option value="rectangle">Rectangle</option>
      <option value="sudoku">New Sudoku + shading</option>${canAttachCounts(p) ? `<option value="current">Current ${p.n}×${p.n} digits</option>` : ""}</select></label>
      <label>Size<select id="ct-size">${Array.from({ length: 13 }, (_, i) => `<option value="${i + 4}">${i + 4} × ${i + 4}</option>`).join("")}</select></label>
      <label hidden>Width<select id="ct-width">${sizes}</select></label>
      <label hidden>Height<select id="ct-height">${sizes}</select></label></div>
    <small id="ct-warning" role="status">${esc(library.warning || message)}</small>
    <div id="ct-cards"></div>
    </div><div class="lab-foot"><div><button class="link" id="ct-import">Import type</button>
    <input type="file" accept=".json" id="ct-file" hidden></div>
    <button class="primary" id="ct-design">Create type</button></div>`;
    const cards = byId("cards");
    const all = library.all;
    const current = p.field?.kind === "template" ? p.field.definition : undefined;
    if (current && !all.some((d) => typeKey(d) === typeKey(current))) all.push(readType(current));
    const list = () => {
      cards.innerHTML =
        all
          .map((d, i) => {
            const pinned = library.pinned(d);
            if ((tab === 0 && !pinned) || (tab === 2 && !library.created(d))) return "";
            const search = [
              d.name,
              d.creator,
              ...countTools(d).flatMap((t) => [t.anchor, t.shape]),
              d.extra ? "mixed" : "",
              d.source?.name,
              "shading",
              templateRules(d),
            ]
              .join(" ")
              .toLowerCase();
            if (
              !query
                .toLowerCase()
                .trim()
                .split(/\s+/)
                .every((s) =>
                  s === "cell" || s === "vertex"
                    ? countTools(d).some((t) => t.anchor === s)
                    : search.includes(s),
                )
            )
              return "";
            return `<article data-index="${i}">
        <div class="ct-summary">${countTools(d)
          .map((t) => stencil(t))
          .join("")}
          <div><h3>${esc(d.name)}</h3>${credit(d)}</div></div>
        <small>${esc(templateRules(d))}</small>
        <div class="ct-tools"><button class="primary" data-kind="use">Use</button>${[creek, crossCreek].some((t) => typeKey(d) === typeKey(t)) ? '<button class="btn" data-kind="example">Try example</button>' : ""}
        ${typeKey(d) === typeKey(crossCreek) ? '<button class="btn" data-kind="hybrid">Try with Sudoku</button>' : ""}
        <button class="btn" data-kind="remix">Remix</button>
        <button class="link" data-kind="pin">${pinned ? "Unpin" : "Pin"}</button>
        <button class="link" data-kind="export">Export</button></div></article>`;
          })
          .join("") ||
        `<p class="help">${query ? "No matches." : tab === 2 ? "Create a type or remix an existing one." : "Pin types from Discover to keep them here."} ${tab === 1 ? "" : '<button class="link" data-tab="1">Discover types</button>'}</p>`;
    };
    host.querySelector<HTMLElement>(".ct-library")!.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!b) return;
      if (b.dataset.tab !== undefined) {
        tab = +b.dataset.tab;
        return browse();
      }
      const d = all[+b.closest("article")!.dataset.index!];
      try {
        switch (b.dataset.kind) {
          case "use":
            return use(d);
          case "example":
            return edit(typeKey(d) === typeKey(crossCreek) ? crossCreekExample() : creekExample());
          case "hybrid":
            return edit(hybridCreekExample());
          case "remix":
            return design(d);
          case "export":
            return downloadType(d);
          case "pin":
            if (library.pinned(d)) library.unpin(d);
            else library.add(d);
            list();
        }
      } catch (err) {
        byId("warning").textContent = (err as Error).message;
      }
    };
    byId("design").onclick = () => design();
    byId("find").oninput = (e) => {
      query = (e.target as HTMLInputElement).value;
      list();
    };
    byId("target").value = target;
    function updateTarget() {
      target = byId("target").value;
      byId("size").parentElement!.hidden = target === "rectangle";
      byId("width").parentElement!.hidden = byId("height").parentElement!.hidden = target !== "rectangle";
      byId("size").disabled = target === "current";
      byId("size").value = String(order());
    }
    byId("target").onchange = updateTarget;
    byId("width").value = String(width);
    byId("height").value = String(height);
    byId("width").onchange = () => { width = +byId("width").value; };
    byId("height").onchange = () => { height = +byId("height").value; };
    updateTarget();
    byId("size").onchange = () => {
      size = +byId("size").value;
    };
    const file = byId("file");
    byId("import").onclick = () => file.click();
    file.onchange = async () => {
      const upload = file.files?.[0];
      if (!upload) return;
      try {
        if (upload.size > 16384) throw Error("Type files must be under 16 KB.");
        const d = readType(JSON.parse(await upload.text()));
        if (closed || !file.isConnected) return;
        library.add(d);
        query = "";
        tab = 0;
        browse(d.name + " added to My Library.");
      } catch (err) {
        if (file.isConnected) byId("warning").textContent = (err as Error).message;
        file.value = "";
      }
    };
    list();
  }
  if (start === "creek") edit(creekExample());
  else if (start === "cross-creek") edit(crossCreekExample());
  else if (start === "hybrid-creek") edit(hybridCreekExample());
  else if (start === "template" && p.field?.kind === "template") edit(structuredClone(p), false);
  else browse();
  return () => {
    closed = true;
    cleanup?.();
  };
}
