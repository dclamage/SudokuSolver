import type { Puzzle } from "./model.js";
import { escapeHtml as esc } from "./icons.js";
import { heading } from "./ui.js";
import { countEditor } from "./count-editor.js";
import {
  creek,
  readType,
  starterTypes,
  stencilWidth,
  templateRules,
  type PuzzleType,
} from "./puzzle-types.js";
import { creekExample, downloadType, remix, TypeLibrary, typeKey, typePuzzle } from "./type-library.js";

function stencil(d: PuzzleType, interactive = false) {
  const t = d.tool,
    w = stencilWidth(t);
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
) {
  const library = new TypeLibrary();
  const tabs = ["My Library", "Discover", "My Creations"];
  let tab = 0,
    size = 6,
    query = "",
    closed = false;
  let cleanup: (() => void) | undefined;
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
    );
  }
  function design(parent?: PuzzleType) {
    begin();
    const d = remix(parent),
      t = d.tool;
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
          <div class="lab-line">${picker("Numbers on", "anchor", ["Vertices", "Cells"], Number(t.anchor === "cell"))}
          ${picker("Count", "tone", ["Dark cells", "Light cells"], t.tone - 1)}</div>
          <div class="lab-line">${picker("Connected color", "connected", colors, d.connected)}
          ${picker("Forbid solid 2×2", "square", colors, d.noSquare)}</div>
          <div class="lab-line">${picker("Badge", "shape", ["Circle", "Square"], Number(t.shape === "square"))}
          <label>Ink<input id="ct-ink" type="color" value="${t.ink}"></label></div>
        </div>
        <div class="lab-board"><b>Which cells does a number count?</b><small>Tap squares around the sample clue to include or remove them.</small>
        <div id="ct-preview"></div>
        <small id="ct-description"></small></div>
      </div>
      <div id="ct-warning" class="danger" role="alert"></div>
      <div class="lab-foot"><div><button class="link" type="button" id="ct-cancel">Back</button></div><button type="submit" class="primary">Save & use · ${size}×${size}</button></div></form>`;
    const preview = () => {
      byId("preview").innerHTML = stencil(d, true);
      byId("description").textContent = t.spots.length ? templateRules(d) : "Pick at least one square.";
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
      t.ink = byId("ink").value;
      d.connected = +byId("connected").value;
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
        edit(typePuzzle(d, size));
      } catch (err) {
        byId("warning").textContent = (err as Error).message;
      }
    };
    preview();
  }
  function browse(message = "") {
    begin();
    host.innerHTML =
      heading("Puzzle types", "dismiss") +
      `
    <div class="ct-library">
    <div class="ct-tabs">${tabs.map((v, i) => `<button class="link" data-tab="${i}" aria-pressed="${tab === i}">${v}</button>`).join("")}</div>
    <div class="lab-line"><label>Find a type<input id="ct-find" type="search" placeholder="Name, creator or rule" value="${esc(query)}"></label>
      <label>New grid<select id="ct-size">${Array.from({ length: 13 }, (_, i) => `<option value="${i + 4}" ${size === i + 4 ? "selected" : ""}>${i + 4} × ${i + 4}</option>`).join("")}</select></label></div>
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
            const search = [d.name, d.creator, d.tool.anchor, d.source?.name, "shading", templateRules(d)]
              .join(" ")
              .toLowerCase();
            if (
              !query
                .toLowerCase()
                .trim()
                .split(/\s+/)
                .every((s) => search.includes(s))
            )
              return "";
            return `<article data-index="${i}">
        <div class="ct-summary">${stencil(d)}
          <div><h3>${esc(d.name)}</h3>${credit(d)}</div></div>
        <small>${esc(templateRules(d))}</small>
        <div class="ct-tools"><button class="primary" data-kind="use">Use</button>${typeKey(d) === typeKey(creek) ? '<button class="btn" data-kind="example">Try example</button>' : ""}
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
            return edit(typePuzzle(d, size));
          case "example":
            return edit(creekExample());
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
  else if (start === "template" && p.field?.kind === "template") edit(structuredClone(p), false);
  else browse();
  return () => {
    closed = true;
    cleanup?.();
  };
}
