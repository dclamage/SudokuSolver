import { type Puzzle, type ElementSpec, nameOf, ruleFor, physical, blank, validate, rc } from "./model.js";
import { isStamp, isGlobal } from "./recipe.js";
import { recipePreview, type Preview } from "./recipe-preview.js";
import {
  type Pack,
  type Definition,
  packLimit,
  emptyPack,
  parsePack,
  mergePack,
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
import { recipeEditor } from "./recipe-editor.js";
import { itemKey } from "./library-item.js";
import {
  createRule,
  discoverRules,
  isOwnRule,
  pinnedRule,
  removeRule,
  ruleMatches,
  saveRule,
  unpinRule,
} from "./rule-discovery.js";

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
  focus?: string,
) {
  let saved = readLibrary(),
    source = from;
  const tabs = ["My library", "Discover", "My creations"];
  let tab = saved.rules.some(
    (d) => pinnedRule(saved, d) && d.size === p.n && (!focus || itemKey(d) === focus),
  )
    ? 0
    : 1;
  function available() {
    const all =
      tab === 1
        ? discoverRules(saved, p.n)
        : saved.rules.filter((d) => (tab === 0 ? pinnedRule(saved, d) : isOwnRule(saved, d)));
    return all.slice().sort((a, b) => Number(b.size === p.n) - Number(a.size === p.n));
  }
  let rules = available();
  let active = focus ? rules.findIndex((d) => itemKey(d) === focus) : 0;
  let copy: ElementSpec | undefined;
  let version = false;
  let query = "",
    draft: ElementSpec | undefined,
    undo: { d: Definition; own: boolean; pinned: boolean } | undefined;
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
    saved = writeLibrary(saved, next);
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
    copy = undefined;
    turns = 0;
    mirrored = false;
    anchor = -1;
    draw();
  }
  function reset(which: number, focus?: Definition) {
    tab = which;
    query = "";
    rules = available();
    const at = focus ? rules.findIndex((d) => itemKey(d) === itemKey(focus)) : 0;
    pick(Math.max(0, at));
  }
  function list() {
    get("list").innerHTML =
      rules
        .map((d, i) => {
          if (!ruleMatches(d, query)) return "";
          return `<button class="choice ${i === active && source < 0 && !copy ? "active" : ""}" data-definition="${i}"><strong>${esc(d.name)}</strong><small>${esc(d.creator ?? "Unknown creator")} · v${d.revision} · ${d.size}×${d.size} · ${placementNames[placement(d.rule)]}</small></button>`;
        })
        .join("") ||
      `<small>${query ? "No matching definitions." : tab === 2 ? "Save or remix a rule to keep it here." : "Pin a rule from Discover or save a clue."}</small>`;
  }
  function draw() {
    const editing = !!copy || source >= 0;
    const d = editing ? undefined : rules[active];
    const e = copy ?? d?.rule ?? p.elements[source];
    const slots = e && editing ? parameterSlots(e) : [];
    const how = e ? placement(e) : undefined;
    const canUse = !!d && d.size === p.n;
    const versions = e?.library ? discoverRules(saved, p.n).filter((x) => x.id === e.library!.id) : [];
    const canRevise =
      e?.library && (!e.library.creator || isOwnRule(saved, e.library)) && versions.length > 0;
    const stored = d && saved.rules.some((x) => itemKey(x) === itemKey(d));
    const author = p.author.trim().slice(0, 60) || "Me";
    const title = d?.name ?? e?.library?.name ?? (e ? nameOf(e) : "");
    const params = d ? parameters(d) : [];
    host.classList.add("lab");
    host.innerHTML =
      heading("Rule library", "dismiss") +
      `<div class="lab-body">
      <section class="lab-controls">
        <div id="lib-tabs" class="ct-tabs">${tabs.map((label, i) => `<button class="link" data-tab="${i}" aria-pressed="${i === tab}">${label}</button>`).join("")}</div>
        <input value="${esc(query)}" type="search" id="lib-filter" aria-label="Search rules" placeholder="Name, creator or rule">
        <div id="lib-list"></div>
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
        <small>Stored in this browser. Rule packs include the selected definitions, example cells and nested rules. Puzzle givens and private intentions stay here.</small>
        ${undo ? '<button class="link" id="lib-undo">Undo deletion</button>' : ""}
      </section>
      <section class="lab-board" id="lib-detail">
      ${
        e
          ? `<div class="spread"><b>${esc(title)}${d ? " · v" + d.revision : ""}</b>
          ${d ? '<button id="lib-single" class="link">Export rule</button>' : '<button id="lib-cancel" class="link">Cancel</button>'}</div>
          ${
            d
              ? `<small>${esc(d.creator ?? "Unknown creator")} · ${d.size}×${d.size}${d.source ? " · From " + esc(d.source.name) + " v" + d.source.revision + " by " + esc(d.source.creator ?? "unknown creator") : ""}</small>
            <div class="lab-actions"><button class="link" id="lib-pin">${pinnedRule(saved, d) ? "Unpin" : "Pin"}</button>
            ${canUse ? '<button class="btn" id="lib-remix">Remix</button>' : ""}
            ${canUse && isOwnRule(saved, d) ? '<button class="btn" id="lib-next">New version</button>' : ""}</div>`
              : ""
          }
        ${
          editing
            ? `<label>Library name<input maxlength="80" id="lib-name" value="${esc(copy && !version ? title.slice(0, 74) + " remix" : title.slice(0, 80))}"></label>
          <label>Creator<input maxlength="60" id="lib-creator" value="${esc(author)}"></label>
          ${canRevise ? `<label><input type="checkbox" id="lib-revise" ${!copy || version ? "checked" : ""}> Save a new version of this rule</label>` : ""}
          ${e.library ? `<small>From ${esc(e.library.name)} v${e.library.revision} · ${esc(e.library.creator ?? "Unknown creator")}</small>` : ""}
          ${e.kind === "recipe" ? '<button class="btn" id="lib-customize">Edit and test rule</button>' : ""}
          ${e.color && how !== "global" ? `<label class="flex">Ink <input id="lib-color" type="color" value="${esc(e.color)}"></label>` : ""}
          ${
            slots.length
              ? `<details open><summary>Adjustable values</summary><small>Name an input to edit it when using this rule. Repeat a name to link values. Leave blank to keep it fixed.</small>
          ${slots.map((x) => `<label>${x.leaf + 1} · ${esc(x.label)} · ${x.value}<input data-param="${x.leaf}" value="${esc(versions.find((v) => v.revision === e.library?.revision)?.parameters.find((y) => y.leaf === x.leaf)?.name ?? "")}" maxlength="40" placeholder="Fixed"></label>`).join("")}</details>`
              : ""
          }`
            : `${params.map((x, i) => `<label>${esc(x.name)}<input type="number" min="0" max="${p.n ** 3}" id="lib-arg-${i}" value="${x.value}"></label>`).join("")}`
        }
        ${how === "stamp" && canUse && e.cells.length ? `<div class="lab-actions"><button class="btn" id="lib-rotate">Rotate 90°</button><button class="btn" id="lib-flip">Mirror</button><button class="link" id="lib-reset">Reset</button></div><small>Tap to move the first cell of the stamp.</small>` : ""}
        <small id="lib-description"></small>
        <div id="lib-preview" class="trial-grid"></div>
        ${stored ? '<button class="link danger" id="lib-delete">Delete this version</button>' : ""}`
          : `<h3>Reusable rules</h3><p class="help">A saved rule includes its drawing, parameters and nested branches. Placed copies keep working after a library update.</p>`
      }
      </section></div>
      <div class="lab-foot"><small role="status" id="lib-msg"></small>
      ${e ? `<button class="primary" id="lib-use" ${!editing && !canUse ? "disabled" : ""}>${editing ? "Save to library" : placementNames[how!]}</button>` : ""}</div>`;
    list();
    const order = d?.size ?? p.n;
    const sample: Preview = {
      anchor: Math.floor(order / 2) * (order + 1),
      digit: Math.ceil(order / 2),
      graph: false,
      first: 1,
      second: 2,
      sample: "",
      neighborDigits: [],
    };
    function refresh() {
      draft = undefined;
      if (!e) return;
      button("use").disabled = true;
      try {
        const size = d?.size ?? p.n;
        let element = e;
        if (editing && get("color")) element = { ...e, color: input("color").value };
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
        const global = isGlobal(element.recipe);
        get("preview").classList.toggle("neighborhood", global);
        get("preview").innerHTML = global
          ? recipePreview(board, element, sample)
          : previewGrid(
              { ...board, elements: [...board.elements, show(element)] },
              how === "stamp" ? element.cells : [],
            );
        get("description").textContent = ruleFor(element, board);
        message(
          editing
            ? "Save the rule without changing this puzzle."
            : !canUse
              ? "Use a " + size + "×" + size + " puzzle for this version."
              : title + " · v" + d!.revision,
        );
        button("use").disabled = !editing && !canUse;
        draft = element;
      } catch (err) {
        get("preview").innerHTML = previewGrid(p, []);
        error(err);
      }
    }
    refresh();
    if (e && isGlobal(e.recipe)) {
      get("preview").onclick = (ev) => {
        const cell = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-anchor]");
        if (!cell) return;
        sample.anchor = +cell.dataset.anchor!;
        refresh();
        get("preview")
          .querySelector<HTMLButtonElement>(`[data-anchor="${sample.anchor}"]`)
          ?.focus({ preventScroll: true });
      };
      get("preview").onchange = (ev) => {
        const el = ev.target as HTMLSelectElement;
        const key = el.dataset.test;
        if (key === "digit") sample.digit = +el.value;
        if (key?.startsWith("neighbor")) sample.neighborDigits[+key.slice(8)] = +el.value;
        refresh();
        get("preview")
          .querySelector<HTMLSelectElement>(`[data-test="${key}"]`)
          ?.focus({ preventScroll: true });
      };
    }
    get("tabs").onclick = (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-tab]");
      if (b) reset(+b.dataset.tab!);
    };
    get("source").onchange = () => {
      copy = undefined;
      source = Number(input("source").value);
      active = source < 0 ? 0 : -1;
      draw();
      showDetail();
    };
    if (get("filter"))
      get("filter").oninput = () => {
        query = input("filter").value;
        list();
        if (!editing) {
          const mismatch = !!d && !ruleMatches(d, query);
          get("detail").hidden = mismatch;
          if (get("use")) button("use").hidden = mismatch;
          if (mismatch) message("Choose a matching rule.");
          else if (d) refresh();
        }
      };
    input("filter").onkeydown = (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        get("list").querySelector<HTMLButtonElement>("button")?.click();
      }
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
        reset(1, pack.rules[0]);
        message("Imported " + (saved.rules.length - old) + " new versions. Exact duplicates were skipped.");
      } catch (err) {
        if (host.isConnected) error(err);
      }
    };
    if (undo)
      button("undo").onclick = () => {
        try {
          const { d, own, pinned } = undo!;
          const restored = saveRule(saved, d, own);
          commit(pinned ? restored : unpinRule(restored, d));
          undo = undefined;
          reset(pinned ? 0 : 1, d);
        } catch (err) {
          error(err);
        }
      };
    if (!e) return;
    if (editing) {
      button("cancel").onclick = () => pick(Math.max(0, active));
      if (get("color")) input("color").oninput = refresh;
      if (get("revise")) {
        const sync = () => {
          input("creator").readOnly = !!(input("revise").checked && e.library?.creator);
          input("creator").value = input("creator").readOnly ? e.library!.creator! : author;
        };
        sync();
        input("revise").onchange = sync;
      }
      if (get("customize"))
        button("customize").onclick = () => {
          const name = input("name").value,
            creator = input("creator").value;
          const links = Array.from(host.querySelectorAll<HTMLInputElement>("[data-param]"), (b) => b.value);
          const nextVersion = !!input("revise")?.checked;
          const back = (next?: ElementSpec) => {
            if (next) copy = next;
            version = nextVersion;
            draw();
            input("name").value = next?.label !== e.label && next?.label ? next.label : name;
            input("creator").value = creator;
            if (input("revise")) {
              input("revise").checked = nextVersion;
              input("creator").readOnly = nextVersion && !!e.library?.creator;
            }
            host.querySelectorAll<HTMLInputElement>("[data-param]").forEach((b, j) => {
              if (j < links.length) b.value = links[j];
            });
            showDetail();
          };
          host.classList.remove("lab");
          host.innerHTML = '<div id="recipe-editor"></div>';
          host.closest("dialog")!.scrollTop = 0;
          recipeEditor(host.firstElementChild as HTMLElement, blank(p.n), draft ?? e, -1, back, () => back());
        };
    }
    if (d) {
      button("single").onclick = () => saveFile([d], d.name + " v" + d.revision);
      button("pin").onclick = () => {
        try {
          const pinned = pinnedRule(saved, d);
          commit(pinned ? unpinRule(saved, d) : saveRule(saved, d));
          reset(pinned && tab === 0 ? 1 : tab, d);
          message(
            pinned ? "Removed from My library. The rule remains in Discover." : "Pinned to My library.",
          );
        } catch (err) {
          error(err);
        }
      };
      function begin(revise: boolean) {
        if (!draft || !d) return;
        copy = instantiate(d, new Map(params.map(({ name }, i) => [name, input("arg-" + i).valueAsNumber])));
        version = revise;
        draw();
        showDetail();
      }
      if (get("remix")) button("remix").onclick = () => begin(false);
      if (get("next")) button("next").onclick = () => begin(true);
      if (stored)
        button("delete").onclick = () => {
          try {
            const old = saved;
            commit(removeRule(saved, d));
            undo = { d, own: isOwnRule(old, d), pinned: pinnedRule(old, d) };
            reset(tab);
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
        if (editing && draft) {
          const links = [...host.querySelectorAll<HTMLInputElement>("[data-param]")].flatMap((el) =>
            el.value.trim() ? [{ name: el.value.trim(), leaf: Number(el.dataset.param) }] : [],
          );
          const name = input("name").value.trim();
          const rule = draft.kind === "recipe" ? { ...draft, label: name } : draft;
          const next = createRule(
            p,
            rule,
            name,
            input("creator").value,
            links,
            saved,
            !!input("revise")?.checked,
          );
          commit(saveRule(saved, next, true));
          reset(0, next);
          message("Saved " + next.name + " · v" + next.revision);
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
  if (from >= 0 || focus) showDetail();
}
