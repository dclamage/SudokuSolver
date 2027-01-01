import { type Puzzle, range, symbol } from "./model.js";
import type { Position } from "./logic.js";
import { escapeHtml as esc } from "./icons.js";
import { heading } from "./ui.js";
import { type Method, readMethod } from "./method-model.js";
import {
  methodRules,
  methodExample,
  exampleIndex,
  addMethod,
  MethodLibrary,
  reviseMethod,
  role,
} from "./method-library.js";
import { type Citation, type MethodReview } from "./method.js";
import { itemKey } from "./library-item.js";
import { reviewText } from "./method-capture.js";
import { downloadItem } from "./local-library.js";
import { Tasks } from "./session.js";

interface Actions {
  save: (methods: Method[], focus?: Method) => void;
  inspect: (citation?: Citation) => void;
  example: (p: Puzzle, m: Method) => void;
  force: () => void;
}

export function methodBrowser(host: HTMLElement, p: Puzzle, s: Position, actions: Actions) {
  const library = new MethodLibrary();
  const tasks = new Tasks();
  const tabs = ["In puzzle", "My library", "Discover", "My creations"];
  const active = p.methods?.map(readMethod) ?? [];
  const byId = (id: string) => host.querySelector<HTMLButtonElement>("#mb-" + id)!;
  const field = (id: string) => host.querySelector<HTMLInputElement>("#mb-" + id)!;
  let tab = active.length ? 0 : library.all.some((d) => library.pinned(d) && d.n === p.n) ? 1 : 2;
  let query = "",
    otherSizes = false,
    closed = false;
  let reviews: MethodReview[] | undefined;
  const previews = new Map<string, MethodReview>();
  let timer = 0;
  const button = (key: string, name: string, style = "link") =>
    `<button class="${style}" data-action="${key}">${name}</button>`;
  const warn = (text: string) => (byId("message").textContent = text);
  const stop = () => {
    clearTimeout(timer);
    tasks.cancel();
  };
  function check(board: Puzzle, done: (results: MethodReview[]) => void) {
    stop();
    timer = window.setTimeout(
      () => tasks.run<MethodReview[]>(board, { op: "methods", position: s }, done, warn),
      80,
    );
  }
  function reopen(m: Method, r: MethodReview) {
    const citation = r.problem ?? r.example;
    if (!citation) return;
    if (citation.facts.some(([i, mask]) => s.masks[i] & ~mask)) {
      warn("The candidate conditions for " + m.name + " have not been reached in this position.");
      return;
    }
    actions.inspect(citation);
  }
  function browse(message = "") {
    stop();
    host.innerHTML =
      heading("Techniques", "dismiss") +
      `
   <div class="ct-library">
     <div class="ct-tabs">${tabs.map((name, i) => `<button class="link" data-tab="${i}" aria-pressed="${tab === i}">${name}</button>`).join("")}</div>
     <div class="lab-line"><label>Find a technique<input type="search" id="mb-find" value="${esc(query)}" placeholder="Name, creator or clue"></label>
      <label class="flex" ${tab === 0 ? "hidden" : ""}><input id="mb-size" type="checkbox" ${otherSizes ? "checked" : ""}> All sizes</label></div>
     <small id="mb-message" role="status">${esc(library.warning || message || "Letters mark positions in a pattern. Only locally checked matches give steps.")}</small>
     <div id="mb-list"></div>
   </div><div class="lab-foot"><div class="lab-actions"><button class="link" id="mb-import">Import</button>
     <input type="file" hidden accept=".json" id="mb-file"><button class="link" id="mb-force">Forcing tests${p.techniques.length ? " (" + p.techniques.length + ")" : ""}</button></div>
     <button class="primary" id="mb-new">Test a deduction</button></div>`;
    const all = tab === 0 ? active : library.all;
    const list = () => {
      const q = query.trim().toLowerCase().split(/\s+/);
      byId("list").innerHTML =
        all
          .map((d, i) => {
            if (
              (tab !== 0 && !otherSizes && d.n !== p.n) ||
              (tab === 1 && !library.pinned(d)) ||
              (tab === 3 && !library.created(d))
            )
              return "";
            const rules = methodRules(d);
            const searchable = [d.name, d.creator, d.source?.creator, rules, d.note].join(" ").toLowerCase();
            if (!q.every((word) => searchable.includes(word))) return "";
            const pinned = library.pinned(d);
            const loaded = active.find((t) => itemKey(t) === itemKey(d));
            const conflict = loaded && JSON.stringify(loaded) !== JSON.stringify(d);
            const r = tab === 0 ? reviews?.[i] : previews.get(itemKey(d));
            const origin = d.source
              ? " · From " + esc(d.source.name) + " by " + esc(d.source.creator) + " v" + d.source.revision
              : "";
            const sameSize = d.n === p.n;
            const previous = active.find((t) => t.id === d.id);
            return `<article data-index="${i}"><div>
          <b>${esc(d.name)}</b><small>${esc(d.creator)} · v${d.revision} · ${d.n}×${d.n}${origin}</small>
          </div>
          <span>${esc(rules)}</span>
          ${d.note ? `<small>Suggested nudge · ${esc(d.note)}</small>` : ""}
          <small role="status" data-report>${conflict ? "Different rules at this revision. Remix to use both." : r ? reviewText(r) : tab === 0 ? "Checking…" : loaded ? "In this puzzle" : ""}</small>
          <div class="ct-tools">
            ${sameSize && !loaded ? button("add", previous ? "Replace v" + previous.revision + " with v" + d.revision : "Add to puzzle", "primary") : ""}
            ${tab === 0 && r?.ready ? button("steps", "See steps", "primary") : ""}
            ${r && (r.problem || r.example) ? button("inspect", r.problem ? "Inspect issue" : "Inspect proof", "btn") : ""}
            ${sameSize && tab !== 0 ? button("test", "Check here", "btn") : ""}
            ${exampleIndex(d) >= 0 ? button("example", "Try example", "btn") : ""}
            ${button("remix", "Remix")}${library.created(d) && !conflict ? button("revise", "New revision") : ""}
            ${!conflict ? button("pin", pinned ? "Unpin" : "Pin") : ""}
            ${button("export", "Export")}${tab === 0 ? button("remove", "Remove", "link danger") : ""}
          </div></article>`;
          })
          .join("") ||
        `<p class="help">${query ? "No matching techniques." : tab === 0 ? "No techniques added yet." : tab === 3 ? "Save a technique or remix one to keep it here." : "Pin a technique from Discover to keep it here."}
     ${tab !== 2 ? '<button data-tab="2" class="link">Discover techniques</button>' : ""}</p>`;
    };
    const select = (next: number) => {
      tab = next;
      query = "";
      browse();
    };
    host.querySelector<HTMLElement>(".ct-library")!.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!b) return;
      if (b.dataset.tab !== undefined) return select(+b.dataset.tab);
      const card = b.closest("article")!;
      if (!card) return;
      const i = +card.dataset.index!,
        m = all[i];
      try {
        switch (b.dataset.action) {
          case "pin":
            if (library.pinned(m)) library.unpin(m);
            else library.add(m);
            list();
            return;
          case "export":
            return downloadItem(readMethod(m), "technique");
          case "example":
            return actions.example(methodExample(m)!, m);
          case "test":
            const result = card.querySelector<HTMLElement>("[data-report]")!;
            byId("list")
              .querySelectorAll<HTMLElement>("[data-report]")
              .forEach((a) => {
                if (a.textContent === "Checking…") a.textContent = "";
              });
            result.textContent = "Checking…";
            check({ ...p, methods: [m] }, ([r]) => {
              const restore = document.activeElement === b;
              previews.set(itemKey(m), r);
              list();
              if (restore) byId("list")
                .querySelector<HTMLButtonElement>(`[data-index="${i}"] [data-action=test]`)
                ?.focus({ preventScroll: true });
            });
            return;
          case "steps":
            return actions.save(active, m);
          case "inspect":
            return reopen(m, tab === 0 ? reviews![i] : previews.get(itemKey(m))!);
          case "add":
            return actions.save(addMethod(p, m), m);
          case "remove":
            return actions.save(active.filter((_, j) => i !== j));
          case "revise":
            return edit(m, true);
          case "remix":
            return edit(m, false);
        }
      } catch (e) {
        warn((e as Error).message);
      }
    };
    byId("find").oninput = () => {
      query = field("find").value;
      list();
    };
    byId("size").onchange = () => {
      otherSizes = field("size").checked;
      list();
    };
    byId("new").onclick = () => actions.inspect();
    byId("force").onclick = actions.force;
    byId("import").onclick = () => field("file").click();
    byId("file").onchange = async () => {
      const file = field("file"),
        f = file.files?.[0];
      if (!f) return;
      try {
        if (f.size > 65536) throw Error("Choose a technique file under 64 KB.");
        const m = readMethod(JSON.parse(await f.text()));
        if (closed || !file.isConnected) return;
        library.add(m);
        tab = 1;
        query = "";
        otherSizes = m.n !== p.n;
        browse(m.name + " pinned. Check it here before adding it to this puzzle.");
      } catch (e) {
        if (!closed && file.isConnected) {
          warn((e as Error).message);
          file.value = "";
        }
      }
    };
    list();
    if (tab === 0 && active.length && !reviews)
      check(p, (r) => {
        reviews = r;
        list();
      });
  }
  function edit(parent: Method, revision: boolean) {
    stop();
    const d = reviseMethod(parent, revision);
    if (revision)
      d.revision = 1 + Math.max(...library.all.filter((t) => t.id === parent.id).map((t) => t.revision));
    const cells = 1 + Math.max(...d.clues.flatMap((c) => c.slots));
    host.innerHTML =
      heading(revision ? "New revision" : "Remix technique", "dismiss") +
      `<div class="stack">
      <small>From ${esc(parent.name)} by ${esc(parent.creator)} · v${parent.revision}</small>
      <div class="pair"><label>Name<input id="mb-name" maxlength="60" value="${esc(d.name)}"></label>
      <label>Creator<input id="mb-creator" maxlength="60" value="${esc(d.creator || p.author.slice(0, 60) || "Me")}" ${revision ? "readonly" : ""}></label></div>
      <b id="mb-rules"></b>
      <label>Target<select id="mb-slot">${range(cells)
        .map((i) => `<option value="${i}" ${i === d.target ? "selected" : ""}>${role(i)}</option>`)
        .join("")}</select></label>
      <label>Allowed digits</label>
      <div id="mb-digits" class="brushes" style="--digits:${d.n <= 9 ? d.n : Math.ceil(d.n / 2)}">${range(d.n)
        .map((i) => `<button value="${1 << i}">${symbol(i + 1)}</button>`)
        .join("")}</div>
      <label>Suggested nudge<textarea id="mb-note" rows="2" maxlength="360">${esc(d.note)}</textarea></label>
      <b id="mb-result" role="status"></b>
      <small id="mb-message" role="alert">Saving to your library leaves open projects on their current revision.</small>
    </div><div class="lab-foot"><div><button class="link" id="mb-back">Cancel</button></div><button class="primary" id="mb-save">Save to library</button></div>`;
    const preview = () => {
      stop();
      previews.delete(itemKey(d));
      byId("rules").textContent = methodRules(d);
      for (const b of byId("digits").querySelectorAll<HTMLButtonElement>("button"))
        b.setAttribute("aria-pressed", String(!!(d.keep & +b.value)));
      const output = byId("result");
      try {
        const m = readMethod({ ...d, name: "Preview", creator: "Preview" });
        if (d.n !== p.n) {
          output.textContent = "Check on a " + d.n + "×" + d.n + " board.";
          return;
        }
        output.textContent = "Checking…";
        check({ ...p, methods: [m] }, ([r]) => {
          previews.set(itemKey(d), r);
          output.textContent = reviewText(r);
        });
      } catch (e) {
        output.textContent = (e as Error).message;
      }
    };
    byId("slot").onchange = () => {
      d.target = +byId("slot").value;
      preview();
    };
    byId("digits").onclick = (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      d.keep ^= +b.value;
      preview();
    };
    byId("back").onclick = () => browse();
    byId("save").onclick = () => {
      try {
        const updated = readMethod({
          ...d,
          name: field("name").value,
          creator: field("creator").value,
          note: field("note").value,
        });
        library.add(updated, true);
        query = "";
        otherSizes = d.n !== p.n;
        tab = 3;
        browse(updated.name + " v" + updated.revision + " saved. Add it to the puzzle when ready.");
      } catch (e) {
        warn((e as Error).message);
      }
    };
    preview();
    host.closest("dialog")!.scrollTop = 0;
  }
  browse();
  return () => {
    closed = true;
    stop();
  };
}
