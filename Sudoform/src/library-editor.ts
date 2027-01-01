import { type Puzzle, type ElementSpec, nameOf, ruleFor, physical, blank, validate, rc } from "./model.js";
import { isStamp } from "./recipe.js";
import {
  type Pack,
  type Definition,
  packLimit,
  emptyPack,
  parsePack,
  mergePack,
  makeDefinition,
  parameterSlots,
  parameters,
  instantiate,
  placement,
  stampAt,
  readLibrary,
  writeLibrary,
} from "./library.js";
import { heading } from "./ui.js";
import { escapeHtml as esc } from "./icons.js";
import { previewGrid } from "./suggestion-editor.js";

function identifier() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join(
    "",
  );
}
const placementNames = {
  draw: "Draw on grid",
  line: "Draw shared line",
  outside: "Place outside clue",
  edges: "Place marks",
  stamp: "Place stamp",
  global: "Add rule",
};
function show(e: ElementSpec) {
  if (!isStamp(e.recipe) || e.marks?.length) return e;
  return { ...e, marks: [[0, 1]] as [number, number][] };
}

export function libraryEditor(
  host: HTMLElement,
  p: Puzzle,
  selected: number[],
  apply: (e: ElementSpec, fixed: boolean) => void,
  from = -1,
) {
  let saved = readLibrary(),
    active = saved.rules.findIndex((d) => d.size === p.n),
    source = from;
  let query = "",
    draft: ElementSpec | undefined,
    undo: Pack | undefined;
  let turns = 0,
    mirrored = false,
    anchor = -1;
  const get = (id: string) => host.querySelector<HTMLElement>("#lib-" + id)!;
  const input = (id: string) => get(id) as HTMLInputElement;
  const button = (id: string) => get(id) as HTMLButtonElement;
  function error(err: unknown) {
    get("msg").className = "danger";
    get("msg").textContent = err instanceof Error ? err.message : String(err);
  }
  function message(text: string) {
    get("msg").className = "";
    get("msg").textContent = text;
  }
  function commit(next: Pack) {
    writeLibrary(saved, next);
    saved = next;
  }
  function saveFile(list: Definition[], name: string) {
    const a = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ ...emptyPack(), rules: list })], { type: "application/json" }),
    );
    a.href = url;
    a.download = (name.replace(/[^a-zA-Z0-9 _-]+/g, "").trim() || "Rules") + ".pencilshire-rules.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function pick(i: number) {
    active = i;
    source = -1;
    turns = 0;
    mirrored = false;
    anchor = -1;
    draw();
  }
  function list() {
    get("list").innerHTML =
      saved.rules
        .map((d, i) => {
          if (!d.name.toLowerCase().includes(query.toLowerCase())) return "";
          return `<button class="choice ${i === active && source < 0 ? "active" : ""}" data-definition="${i}"><strong>${esc(d.name)}</strong><small>v${d.revision} · ${d.size}×${d.size} · ${placementNames[placement(d.rule)]}</small></button>`;
        })
        .join("") ||
      `<small>${query ? "No matching definitions." : "Save a clue from this puzzle or import a rule pack."}</small>`;
  }
  function draw() {
    const d = source < 0 ? saved.rules[active] : undefined;
    const e = d?.rule ?? p.elements[source];
    const slots = e && source >= 0 ? parameterSlots(e) : [];
    const how = e ? placement(e) : undefined;
    const canUse = !!d && d.size === p.n;
    const versions = e?.library ? saved.rules.filter((x) => x.id === e.library!.id) : [];
    const title = d?.name ?? e?.library?.name ?? (e ? nameOf(e) : "");
    const params = d ? parameters(d) : [];
    host.innerHTML =
      heading("Rule library", "dismiss") +
      `<div class="lab-body">
      <section class="lab-controls">
        <label>Save a clue from this puzzle<select id="lib-source"><option value="-1">Choose a clue…</option>${p.elements
          .map((r, i) =>
            physical(r.kind)
              ? `<option value="${i}" ${i === source ? "selected" : ""}>${esc(nameOf(r))} · ${
                  r.cells.length
                    ? r.cells
                        .slice(0, 4)
                        .map((j) => rc(j, p.n))
                        .join(" ")
                    : "Board"
                }</option>`
              : "",
          )
          .join("")}</select></label>
        <div class="spread"><b>Saved versions · ${saved.rules.length}</b><button class="link" id="lib-import">Import</button><button class="link" id="lib-export" ${saved.rules.length ? "" : "disabled"}>Export all</button></div>
        <input id="lib-file" type="file" accept=".json,.sfrules" hidden>
        ${saved.rules.length > 4 ? `<input value="${esc(query)}" type="search" id="lib-filter" aria-label="Search saved rules" placeholder="Search saved rules">` : ""}
        <div id="lib-list"></div>
        <small>Stored in this browser. Rule packs include the selected definitions, example cells and nested rules. Puzzle givens and private intentions stay here.</small>
        ${undo ? '<button class="link" id="lib-undo">Undo deletion</button>' : ""}
      </section>
      <section class="lab-board" id="lib-detail">
      ${
        e
          ? `<div class="spread"><b>${esc(title)}${d ? " · v" + d.revision : ""}</b>
          ${d ? '<button id="lib-single" class="link">Export rule</button>' : ""}</div>
        ${
          source >= 0
            ? `<label>Library name<input maxlength="80" id="lib-name" value="${esc(title.slice(0, 80))}"></label>
          ${versions.length ? '<label><input type="checkbox" id="lib-revise" checked> Save a new version of this rule</label>' : ""}
          ${
            slots.length
              ? `<details open><summary>Adjustable values</summary><small>Name an input to edit it when using this rule. Repeat a name to link values. Leave blank to keep it fixed.</small>
          ${slots.map((x) => `<label>${x.leaf + 1} · ${esc(x.label)} · ${x.value}<input data-param="${x.leaf}" value="${esc(versions.find((v) => v.revision === e.library?.revision)?.parameters.find((y) => y.leaf === x.leaf)?.name ?? "")}" maxlength="40" placeholder="Fixed"></label>`).join("")}</details>`
              : ""
          }`
            : `${params.map((x, i) => `<label>${esc(x.name)}<input type="number" min="0" max="${p.n ** 3}" id="lib-arg-${i}" value="${x.value}"></label>`).join("")}`
        }
        ${how === "stamp" && canUse && e.cells.length ? `<div class="lab-actions"><button class="btn" id="lib-rotate">Rotate 90°</button><button class="btn" id="lib-flip">Mirror</button><button class="link" id="lib-reset">Reset</button></div><small>Tap to move the first cell of the stamp.</small>` : ""}
        <div id="lib-preview" class="trial-grid"></div>
        <small id="lib-description"></small>
        ${d ? '<button class="link danger" id="lib-delete">Delete this version</button>' : ""}`
          : `<h3>Reusable rules</h3><p class="help">A saved rule includes its drawing, parameters and nested branches. Placed copies keep working after a library update.</p>`
      }
      </section></div>
      <div class="lab-foot"><small role="status" id="lib-msg"></small>
      ${e ? `<button class="primary" id="lib-use" ${source < 0 && !canUse ? "disabled" : ""}>${source >= 0 ? "Save to library" : placementNames[how!]}</button>` : ""}</div>`;
    list();
    function refresh() {
      draft = undefined;
      if (!e) return;
      button("use").disabled = true;
      try {
        const size = d?.size ?? p.n;
        let element = e;
        if (d && canUse) {
          const args = new Map<string, number>();
          params.forEach(({ name }, i) => args.set(name, input("arg-" + i).valueAsNumber));
          element = instantiate(d, args);
          if (how === "stamp" && e.cells.length) {
            if (anchor < 0) anchor = selected[0] ?? e.cells[0];
            element = stampAt(element, p.n, anchor, turns, mirrored);
          }
        }
        const board = how === "stamp" && canUse ? p : blank(size);
        get("preview").innerHTML = previewGrid(
          { ...board, elements: [...board.elements, show(element)] },
          how === "stamp" ? element.cells : [],
        );
        get("description").textContent = ruleFor(element, board);
        message(
          source >= 0
            ? "Save the rule without changing this puzzle."
            : !canUse
              ? "Use a " + size + "×" + size + " puzzle for this version."
              : "Placed copies stay on this version.",
        );
        button("use").disabled = source < 0 && !canUse;
        draft = element;
      } catch (err) {
        get("preview").innerHTML = previewGrid(p, []);
        error(err);
      }
    }
    refresh();
    get("source").onchange = () => {
      source = Number(input("source").value);
      active = source < 0 ? 0 : -1;
      draw();
      showDetail();
    };
    if (get("filter"))
      get("filter").oninput = () => {
        query = input("filter").value;
        list();
      };
    get("list").onclick = (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-definition]");
      if (b) {
        pick(Number(b.dataset.definition));
        showDetail();
      }
    };
    button("export").onclick = () => saveFile(saved.rules, "Pencilshire library");
    button("import").onclick = () => input("file").click();
    input("file").onchange = async () => {
      const file = input("file").files?.[0];
      if (!file) return;
      try {
        if (file.size > packLimit) throw Error("Choose a file no larger than 2 MB.");
        const pack = parsePack(await file.text());
        if (!host.isConnected) return;
        const old = saved.rules.length;
        commit(mergePack(saved, pack.rules));
        query = "";
        pick(0);
        message("Imported " + (saved.rules.length - old) + " new versions. Exact duplicates were skipped.");
      } catch (err) {
        if (host.isConnected) error(err);
      }
    };
    if (undo)
      button("undo").onclick = () => {
        try {
          commit(mergePack(saved, undo!.rules));
          undo = undefined;
          pick(0);
        } catch (err) {
          error(err);
        }
      };
    if (!e) return;
    if (d) {
      button("single").onclick = () => saveFile([d], d.name + " v" + d.revision);
      button("delete").onclick = () => {
        try {
          const old = saved;
          commit({ ...saved, rules: saved.rules.filter((x) => x !== d) });
          undo = old;
          pick(0);
          message("Version deleted from this library. Placed copies are unchanged.");
        } catch (err) {
          error(err);
        }
      };
    }
    params.forEach((_, i) => (input("arg-" + i).oninput = refresh));
    if (get("rotate")) {
      button("rotate").onclick = () => {
        turns = (turns + 1) % 4;
        refresh();
      };
      button("flip").onclick = () => {
        mirrored = !mirrored;
        refresh();
      };
      button("reset").onclick = () => {
        anchor = e.cells[0];
        mirrored = false;
        turns = 0;
        refresh();
      };
      get("preview").onclick = (ev) => {
        const cell = (ev.target as HTMLElement).closest<SVGElement>("[data-cell]");
        if (cell) {
          anchor = Number(cell.dataset.cell);
          refresh();
        }
      };
    }
    button("use").onclick = () => {
      try {
        if (source >= 0) {
          const links = [...host.querySelectorAll<HTMLInputElement>("[data-param]")].flatMap((el) =>
            el.value.trim() ? [{ name: el.value.trim(), leaf: Number(el.dataset.param) }] : [],
          );
          const revise = input("revise")?.checked;
          const id = revise ? e.library!.id : identifier();
          const revision = revise ? Math.max(...versions.map((x) => x.revision)) + 1 : 1;
          const next = makeDefinition(p, e, input("name").value, id, revision, links);
          commit(mergePack(saved, [next]));
          query = "";
          pick(0);
          message("Saved " + next.name + " · v" + revision);
        } else if (draft) {
          const fixed = how === "stamp" || how === "global" || how === "edges";
          if (how === "edges") {
            const existing = p.elements.find((e) => isStamp(e.recipe) && e.label === draft!.label);
            if (
              existing &&
              JSON.stringify(existing.recipe) === JSON.stringify(draft.recipe) &&
              existing.color === draft.color
            ) {
              apply(existing, false);
              return;
            }
          }
          if (fixed) validate({ ...p, elements: [...p.elements, draft] });
          apply(draft, fixed);
        }
      } catch (err) {
        error(err);
      }
    };
  }
  function showDetail() {
    if (matchMedia("(max-width:720px)").matches) get("detail").scrollIntoView({ block: "start" });
  }
  draw();
  if (from >= 0) showDetail();
}
