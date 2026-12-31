import { tapaEditor } from "./tapa-editor.js";
import { litsControls, roomTools } from "./lits-controls.js";
import { blank, type Puzzle, range, rc, symbol, validate } from "./model.js";
import {
  fieldDescription,
  fieldName,
  fieldSymbol,
  fieldTitles,
  type Genre,
  newField,
  type Field,
} from "./fields.js";
import { heading, options, countLabel } from "./ui.js";
import { clueOverlay } from "./board.js";
import { paintGrid } from "./paint-grid.js";
import { Tasks } from "./session.js";
import type { Survey } from "./layout-analysis.js";
import type { Search } from "./engine.js";

// A layout-only draft always creates a separate document. Attaching one
// to a digit grid preserves the existing constraints and region geometry.
export function standalone(kind: Genre, n: number): Puzzle {
  const q = blank(n);
  q.title = fieldTitles[kind];
  q.houses = { rows: false, columns: false, regions: false };
  if (kind !== "stars") q.regions.fill(0);
  q.field = newField(n, kind);
  return q;
}
type Draft = Puzzle & { field: Field };
export function fieldEditor(
  host: HTMLElement,
  p: Puzzle,
  kind: Genre,
  save: (puzzle: Puzzle, create: boolean) => void,
) {
  if (kind === "tapa") return tapaEditor(host, p, save, (n) => standalone(kind, n));
  const title = fieldTitles[kind],
    editing = p.field?.kind === kind;
  const tasks = new Tasks();
  const drafts = new Map<string, Draft>();
  const get = (id: string) => host.querySelector<HTMLElement>("#" + id)!;
  const button = (id: string) => get(id) as HTMLButtonElement;
  let timer = 0,
    brush = 1,
    stroke = 1;
  let draft: Draft;
  const history: { clues: number[]; areas?: number[] }[] = [];
  let roomEditor: ReturnType<typeof litsControls> | undefined;
  function stop() {
    tasks.cancel();
    clearTimeout(timer);
  }
  function open(key: string) {
    roomEditor?.close();
    roomEditor = undefined;
    stop();
    const existing = drafts.get(key);
    draft =
      existing ??
      ((editing
        ? structuredClone(p)
        : key === "digits"
          ? { ...p, field: newField(p.n, kind, true) }
          : standalone(kind, +key)) as Draft);
    if (
      !existing &&
      !editing &&
      key === "digits" &&
      !p.chaos &&
      draft.field.kind === "stars" &&
      new Set(draft.regions).size !== p.n
    )
      draft.field.regions = false;
    drafts.set(key, draft);
    history.length = 0;
    brush = 1;
    render();
  }
  function render() {
    const { n, field: f } = draft;
    const digits = range(n).map((i) => i + 1);
    const create = !editing && !f.digits;
    const tags = (v: number) =>
      `<button class="btn" data-paint="${v}" aria-pressed="${brush === v}">${v ? fieldName(f, v) : "Erase"}</button>`;
    const modes = (id: string, label: string, selected: number) =>
      `<label>${label}<select id="${id}">${[3, 1, 2, 0].map((i) => `<option value="${i}" ${i === selected ? "selected" : ""}>${["Off", "Dark only", "Light only", "Both colors"][i]}</option>`).join("")}</select></label>`;
    const rules =
      f.kind === "snake"
        ? `<div class="lab-line"><label>Egg sizes · one per egg<input id="egg-sizes" value="${f.sizes.join(", ")}" autocomplete="off"></label><label>Size clue<select id="egg-brush"></select></label></div>
      <small id="egg-summary"></small>`
        : f.kind === "stars"
          ? `<div class="lab-line"><label>Stars per row and column<select id="star-count">${options(digits.slice(0, Math.ceil(n / 2)), f.count)}</select></label></div><label class="flex"><input type="checkbox" id="star-areas" ${f.regions ? "checked" : ""}>Same count in each region</label>`
          : f.kind === "lits"
            ? roomTools
            : f.kind === "yin"
              ? `<div class="lab-line">${modes("yin-connected", "Connectivity", f.connected)}${modes("yin-square", "No solid 2×2", f.noSquare)}</div>`
              : "";
    host.innerHTML =
      heading(title, "dismiss") +
      `<div class="lab-body">
      <section class="lab-board">
      <div class="brushes field-brushes">${tags(1)}${tags(2)}${kind === "snake" ? tags(3) + '<button class="btn" id="size-tool">Size</button>' : ""}${tags(0)}</div>
      <div class="paint-grid" id="field-grid"></div>
      <div class="spread"><small id="field-total"></small><button class="link" id="field-undo">Undo stroke</button><button class="link" id="field-clear">Clear</button></div>
      </section>
      <section class="lab-controls">
      ${
        editing
          ? ""
          : `<div class="lab-line"><label>Apply to<select id="field-mode"><option value="new">New puzzle</option>${p.field ? "" : `<option value="digits" ${f.digits ? "selected" : ""}>Current ${p.n}×${p.n} digits</option>`}</select></label>${
              create
                ? `<label>Size<select id="field-order">${options(
                    range(13).map((i) => i + 4),
                    n,
                  )}</select></label>`
                : ""
            }</div>`
      }
      ${rules}
      ${f.digits && f.kind !== "snake" ? `<div class="spread"><b>Allowed on ${kind === "stars" ? "stars" : "dark cells"}</b><button class="link" id="field-odd">Odd</button><button class="link" id="field-any">Any</button></div><div class="dark-digits">${digits.map((d) => `<button data-allow="${d}">${symbol(d)}</button>`).join("")}</div>` : ""}
      <div class="preview-box">
        <div class="spread"><b role="status" id="field-status"></b><button class="link" id="field-cancel">Stop</button></div>
        <div class="lab-actions"><button id="field-clues">Clues</button><button id="field-forced">Forced</button><button id="field-example">Example</button><button id="field-impact">Impact</button></div>
        <div id="impact-tools" hidden><label>Count cap <input type="number" id="impact-cap" min="1" max="10000" value="${n < 8 ? 100 : 5}"></label><span id="impact-key"></span></div>
        <small id="field-note"></small>
      </div>
      <small id="field-description"></small>
      </section></div>
      <div class="lab-foot"><small>${f.digits ? "Counts include digits and layouts." : "Only layout choices count."}</small>
        ${editing && f.digits ? '<button id="field-delete" class="link danger">Remove</button>' : ""}
        <button id="field-save" class="primary">${create ? "Create puzzle" : editing ? "Save changes" : "Add to grid"}</button></div>`;
    let result: Search | undefined,
      forced: number[] | undefined,
      sample = 0;
    let mode: "clues" | "forced" | "example" | "impact" = "clues";
    let survey: Survey | undefined;
    const capInput = get("impact-cap") as HTMLInputElement;
    const countLabelFor = (k: number) => (k ? String(k) + (k === +capInput.value ? "+" : "") : "×");
    const status = get("field-status");
    const offset = f.digits ? n * n : 0;
    const saveStroke = () =>
      history.push({ clues: f.clues.slice(), areas: f.kind === "lits" ? f.areas.slice() : undefined });
    const tiles = paintGrid(
      get("field-grid"),
      draft,
      (i, start) => {
        if (roomEditor?.touch(i, start)) return;
        if (start) {
          saveStroke();
          stroke = f.clues[i] === brush ? 0 : brush;
        }
        if (stroke === 3 && f.clues[i] !== 3 && f.clues.filter((v) => v === 3).length >= 2) {
          get("field-note").textContent = "Both ends are placed. Erase one before moving it.";
          return;
        }
        f.clues[i] = stroke;
        check();
      },
      (f.digits && !draft.chaos) || kind === "stars",
    );
    get("field-grid").insertAdjacentHTML(
      "beforeend",
      clueOverlay(f.kind === "lits" ? { ...draft, field: undefined } : draft),
    );
    if (f.kind === "lits")
      roomEditor = litsControls(host, draft, f, saveStroke, check, () => {
        mode = "clues";
        paint();
      });
    const sizes = get("egg-brush") as HTMLSelectElement;
    function paint() {
      for (const b of host.querySelectorAll<HTMLButtonElement>("[data-paint]"))
        b.setAttribute("aria-pressed", String(!roomEditor?.active() && brush === Number(b.dataset.paint)));
      if (sizes) {
        button("size-tool").setAttribute("aria-pressed", String(brush > 3));
        button("size-tool").textContent = "Size " + sizes.value;
        button("size-tool").disabled = !sizes.value;
      }
      if (f.kind !== "snake")
        for (const b of host.querySelectorAll<HTMLButtonElement>("[data-allow]"))
          b.setAttribute("aria-pressed", String(f.allowed.includes(+b.dataset.allow!)));
      for (const id of ["clues", "forced", "example", "impact"])
        button("field-" + id).setAttribute("aria-pressed", String(mode === id));
      button("field-undo").disabled = !history.length;
      button("field-clear").disabled = !f.clues.some(Boolean);
      get("impact-tools").hidden = mode !== "impact";
      button("field-impact").disabled = !result?.count || !brush;
      button("field-example").disabled = !result?.count;
      button("field-forced").disabled = !result?.count;
      const clueCount = f.clues.filter(Boolean).length;
      get("field-total").textContent = clueCount + (clueCount === 1 ? " clue" : " clues");
      const sol = mode === "example" ? result?.samples[sample] : undefined;
      get("field-note").textContent = sol
        ? `Example ${sample + 1} of ${result!.samples.length}. ${result!.samples.length > 1 ? "Tap Example again to cycle. " : ""}Only clues are saved.`
        : mode === "forced"
          ? forced
            ? "Colored cells agree in every completion. Blank cells can go either way."
            : "Testing both states against complete solutions…"
          : "Drag to paint. Tap a matching clue to erase.";
      const impact = mode === "impact" ? survey : undefined;
      if (mode === "impact") {
        get("impact-key").textContent = fieldName(f, brush) + " · × impossible";
        get("field-note").textContent = impact
          ? "Tap to place. " +
            (impact.edges.length ? "Solid links are forced. Dashes are possible. " : "") +
            "Numbers show answers left after adding this clue."
          : "Checking placements…";
      }
      tiles.forEach((b, i) => {
        const preview = sol?.[i + offset] ?? (mode === "forced" ? forced?.[i + offset] : 0);
        const v = f.clues[i] || (preview === 3 ? 0 : (preview ?? 0));
        const digit = f.digits ? symbol(sol?.[i] ?? draft.givens[i]) : "";
        b.className =
          (v === 1 || v === 3 ? "on" : v ? "off" : "") +
          (f.clues[i] ? " clue" : "") +
          (f.digits ? " hybrid" : "");
        b.innerHTML = (v ? `<b>${fieldSymbol(f, v)}</b>` : "") + (digit ? `<strong>${digit}</strong>` : "");
        b.title = "";
        if (impact) {
          const k = impact.cells[i];
          if (digit) b.innerHTML = `<b>${fieldSymbol(f, v)}</b><em>${digit}</em>`;
          b.classList.add(
            "survey",
            k === 0 ? "never" : k === 1 && +capInput.value > 1 ? "single" : "possible",
          );
          b.innerHTML += `<span>${countLabelFor(k)}</span>`;
          b.title = fieldName(f, brush) + " · " + countLabelFor(k);
        }
        b.setAttribute(
          "aria-label",
          rc(i, n) +
            " " +
            fieldName(f, v) +
            (f.clues[i] ? " clue" : "") +
            (digit ? " digit " + digit : "") +
            " " +
            b.title,
        );
      });
      const link = (a: number, b: number, style: string) => {
        tiles[a].insertAdjacentHTML(
          "beforeend",
          `<i class="route ${b === a + 1 ? "across" : "down"} ${style}"></i>`,
        );
      };
      if (impact)
        for (const e of impact.edges) {
          if (e.count) link(e.a, e.b, e.forced ? "required" : "possible");
          tiles[e.a].title += ` · ${rc(e.b, n)} link ${countLabelFor(e.count)}`;
        }
      else if (kind === "snake") {
        for (let i = 0; i < tiles.length; i++)
          if (tiles[i].classList.contains("on")) {
            for (const j of [i + 1, i + n])
              if ((j === i + n || j % n) && tiles[j]?.classList.contains("on")) link(i, j, "body");
          }
      }
      roomEditor?.draw(tiles);
    }
    function message(text: string, css = "", busy = false) {
      status.textContent = text;
      status.className = css;
      get("field-cancel").hidden = !busy;
    }
    function describe() {
      if (result)
        message(
          result.count
            ? `${countLabel(result.count, result.capped)} ${f.digits ? "joint answer" : "layout"}${result.count === 1 ? "" : "s"}`
            : "No solution",
          result.count ? "lab-ok" : "danger",
        );
    }
    function check() {
      roomEditor?.edited();
      stop();
      result = undefined;
      forced = undefined;
      sample = 0;
      survey = undefined;
      if (mode !== "impact") mode = "clues";
      if (f.kind === "snake") {
        const available = Array.from(new Set(f.sizes)).filter((k) => Number.isInteger(k) && k > 0 && k <= n);
        sizes.innerHTML = options(available, brush > 3 ? brush - 3 : +sizes.value);
        if (brush > 3) brush = sizes.value ? +sizes.value + 3 : 1;
        const length = n * n - f.sizes.reduce((a, b) => a + b, 0);
        get("egg-summary").textContent =
          `${f.sizes.length} egg${f.sizes.length === 1 ? "" : "s"} · ${length} snake cells · ${f.clues.filter((v) => v === 3).length} of 2 ends marked`;
      }
      paint();
      button("field-save").disabled = true;
      get("field-description").textContent = "";
      try {
        validate(draft);
      } catch (err) {
        message((err as Error).message, "danger");
        return;
      }
      button("field-save").disabled = false;
      get("field-description").textContent = fieldDescription(f, n);
      message("Checking…", "", true);
      timer = window.setTimeout(
        () =>
          tasks.run<Search>(
            draft,
            { op: "count", cap: n >= 8 ? 3 : 100 },
            (r) => {
              result = r;
              describe();
              if (mode === "impact" && r.count) inspect();
              else {
                mode = "clues";
                paint();
              }
            },
            (err) => message(err, "danger"),
          ),
        110,
      );
    }
    function inspect() {
      roomEditor?.close();
      if (!result || !brush || !capInput.reportValidity()) return;
      mode = "impact";
      survey = undefined;
      paint();
      message("Testing " + fieldName(f, brush).toLowerCase() + "…", "", true);
      tasks.run<Survey>(
        draft,
        { op: "survey", brush, cap: +capInput.value },
        (answer) => {
          survey = answer;
          describe();
          paint();
        },
        (err) => {
          mode = "clues";
          message(err, "danger");
          paint();
        },
      );
    }
    button("field-impact").onclick = inspect;
    capInput.onchange = inspect;
    function changeBrush() {
      if (mode === "impact" && brush && result) inspect();
      else {
        if (mode === "impact" && !brush) {
          if (result) {
            stop();
            describe();
          }
          mode = "clues";
        }
        paint();
      }
    }
    for (const b of host.querySelectorAll<HTMLButtonElement>("[data-paint]"))
      b.onclick = () => {
        roomEditor?.close();
        brush = +b.dataset.paint!;
        changeBrush();
      };
    if (sizes) {
      button("size-tool").onclick = sizes.onchange = () => {
        brush = +sizes.value + 3;
        changeBrush();
      };
    }
    if (f.kind === "snake") {
      const input = get("egg-sizes") as HTMLInputElement;
      input.oninput = () => {
        f.sizes = input.value
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number);
        check();
      };
    }
    if (f.kind === "stars") {
      const areas = get("star-areas") as HTMLInputElement,
        count = get("star-count") as HTMLSelectElement;
      areas.onchange = count.onchange = () => {
        f.count = +count.value;
        f.regions = areas.checked;
        check();
      };
    }
    if (f.kind === "yin") {
      const connected = get("yin-connected") as HTMLSelectElement,
        square = get("yin-square") as HTMLSelectElement;
      connected.onchange = square.onchange = () => {
        f.connected = +connected.value;
        f.noSquare = +square.value;
        check();
      };
    }
    if (f.kind !== "snake" && f.digits) {
      button("field-any").onclick = () => {
        f.allowed = digits.slice();
        check();
      };
      button("field-odd").onclick = () => {
        f.allowed = digits.filter((d) => d % 2);
        check();
      };
      for (const b of host.querySelectorAll<HTMLButtonElement>("[data-allow]"))
        b.onclick = () => {
          const d = +b.dataset.allow!;
          f.allowed = digits.filter((v) => f.allowed.includes(v) !== (v === d));
          check();
        };
    }
    if (!editing) {
      const target = get("field-mode") as HTMLSelectElement,
        order = get("field-order") as HTMLSelectElement;
      if (order) order.onchange = () => open(order.value);
      if (create) lastOrder = n;
      target.onchange = () => open(target.value === "new" ? String(lastOrder) : "digits");
    }
    button("field-clear").onclick = () => {
      roomEditor?.close();
      saveStroke();
      f.clues.fill(0);
      check();
    };
    button("field-undo").onclick = () => {
      roomEditor?.close();
      const prev = history.pop()!;
      f.clues = prev.clues;
      if (f.kind === "lits") f.areas = prev.areas!;
      check();
    };
    button("field-cancel").onclick = () => {
      stop();
      mode = "clues";
      message("Check stopped");
      describe();
      paint();
    };
    button("field-clues").onclick = () => {
      roomEditor?.close();
      if (result) {
        stop();
        describe();
      }
      mode = "clues";
      paint();
    };
    button("field-example").onclick = () => {
      roomEditor?.close();
      stop();
      describe();
      sample = mode === "example" ? (sample + 1) % result!.samples.length : 0;
      mode = "example";
      paint();
    };
    button("field-forced").onclick = () => {
      roomEditor?.close();
      if (!result) return;
      stop();
      describe();
      mode = "forced";
      if (!forced && !result.capped && result.samples.length === result.count) {
        forced = result.solution.map((_, i) => result!.samples.reduce((mask, s) => mask | s[i], 0));
      }
      if (!forced) {
        message("Checking all layouts…", "", true);
        tasks.run<{ masks: number[] }>(
          draft,
          { op: "candidates", cap: 1, layoutOnly: true },
          (r) => {
            forced = r.masks;
            describe();
            paint();
          },
          (err) => {
            mode = "clues";
            message(err, "danger");
            paint();
          },
        );
      }
      paint();
    };
    if (editing && f.digits) button("field-delete").onclick = () => save({ ...p, field: undefined }, false);
    button("field-save").onclick = () => save(draft, create);
    check();
  }
  let lastOrder = kind === "lits" ? 6 : kind === "snake" ? 5 : 4;
  open(String(lastOrder));
  return () => {
    roomEditor?.close();
    stop();
  };
}
