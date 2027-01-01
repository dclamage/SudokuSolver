import { board } from "./board.js";
import type { Search } from "./engine.js";
import { fieldDescription, fieldTitles } from "./fields.js";
import type { Puzzle } from "./model.js";
import { penpaData, penpaLimit, type PenpaData } from "./penpa-data.js";
import { penpaSettings, penpaLayout } from "./penpa-layout.js";
import { Tasks } from "./session.js";
import { heading } from "./ui.js";

export function penpaEditor(host: HTMLElement, open: (p: Puzzle) => void) {
  host.innerHTML =
    heading("Import from Penpa+", "dismiss") +
    `
    <div class="stack">
    <label>Direct link<textarea id="pp-link" maxlength="${penpaLimit}" rows="2" spellcheck="false" autocapitalize="none" autocomplete="off" placeholder="Paste a Penpa+ solve link"></textarea></label>
    <small id="pp-help">For standard Tapa, Star Battle and LITS. The link is read on this device. Only the editable puzzle is saved.</small>
    <label id="pp-rooms" hidden>Use the outlined rooms for<select id="pp-type">
      <option value="stars">Star Battle</option><option value="lits">LITS</option>
    </select></label>
    <label id="pp-choice" hidden>Stars per row, column and region<select id="pp-stars"></select></label>
    <div id="pp-message" role="status"></div>
    <div id="pp-preview" hidden>
      <div class="pp-summary">
        <div><b id="pp-size"></b><small id="pp-title"></small></div>
        <div id="pp-grid"></div>
        <div class="pp-details">
          <span id="pp-match"></span>
          <div id="pp-omitted" class="danger"></div>
          <details><summary>Compare rules</summary><p class="help" id="pp-rules"></p><b>From the link</b><p id="pp-original" class="help"></p></details>
        </div>
      </div>
      <div id="pp-result" role="status"></div>
      <div class="pp-actions">
       <button id="pp-check" class="link">Check uniqueness</button>
       <button id="pp-open" class="primary">Open a copy</button>
      </div>
    </div>
   </div>`;
  const get = (id: string) => host.querySelector<HTMLElement>("#pp-" + id)!;
  const link = get("link") as HTMLTextAreaElement;
  const type = get("type") as HTMLSelectElement;
  const stars = get("stars") as HTMLSelectElement;
  const preview = get("preview"),
    status = get("message"),
    result = get("result"),
    check = get("check");
  let data: PenpaData | undefined,
    puzzle: Puzzle | undefined,
    version = 0;
  const tasks = new Tasks();
  function cancel() {
    tasks.cancel();
    check.textContent = "Check uniqueness";
    result.textContent = "";
    preview.hidden = true;
    puzzle = undefined;
    status.textContent = status.className = "";
  }
  function error(e: unknown) {
    status.className = "danger";
    status.textContent = (e as Error).message;
  }
  function show() {
    cancel();
    if (!data) return;
    try {
      const settings = penpaSettings(data);
      const { quota } = settings;
      const use = type.value === "lits" ? "lits" : "stars";
      const kind = settings.roomsOnly ? use : settings.kind;
      get("choice").hidden = kind !== "stars" || !!quota;
      if (kind === "stars" && !quota && !stars.value) return;
      const { p, checked, ignored } = penpaLayout(data, Number(stars.value), use);
      const f = p.field!;
      puzzle = p;
      const info =
        f.kind === "stars"
          ? `${f.count} per region`
          : f.kind === "lits"
            ? `${new Set(f.areas).size} rooms`
            : `${f.clues.filter(Boolean).length} clues`;
      get("size").textContent = `${fieldTitles[kind]} · ${p.n}×${p.n} · ${info}`;
      get("title").textContent = [data.title, p.author].filter(Boolean).join(" · ");
      get("match").textContent = checked
        ? "The supplied answer fits these rules."
        : "No answer key supplied.";
      get("match").className = checked ? "lab-ok" : "";
      get("omitted").textContent = ignored.length
        ? "Left out " + ignored.join(", ") + ". Check that these marks are decorative."
        : "";
      get("rules").textContent = fieldDescription(f, p.n);
      get("original").textContent = data.instructions || "No instructions supplied.";
      get("grid").innerHTML =
        `<svg viewBox="-.05 -.05 ${p.n + 0.1} ${p.n + 0.1}" role="img" aria-label="Puzzle preview">${board(p, { selected: [], hidden: new Set() })}</svg>`;
      get("open").textContent = "Open as " + fieldTitles[kind];
      preview.hidden = false;
    } catch (e) {
      error(e);
    }
  }
  type.onchange = stars.onchange = show;
  link.oninput = async () => {
    const current = ++version;
    data = undefined;
    cancel();
    get("rooms").hidden = get("choice").hidden = true;
    get("help").hidden = !!link.value;
    if (!link.value.trim()) return;
    status.textContent = "Reading the drawing…";
    try {
      const next = await penpaData(link.value);
      if (current !== version) return;
      data = next;
      link.blur();
      const settings = penpaSettings(next);
      get("rooms").hidden = !settings.roomsOnly;
      type.value = settings.kind;
      stars.replaceChildren(new Option("Choose the star count…", ""));
      for (let d = 1; d <= Math.ceil(data.n / 2); d++) stars.add(new Option(String(d), String(d)));
      show();
    } catch (e) {
      if (current === version) error(e);
    }
  };
  check.onclick = () => {
    if (!puzzle) return;
    if (tasks.pending) {
      tasks.cancel();
      result.textContent = "Check stopped.";
      check.textContent = "Check uniqueness";
      return;
    }
    result.textContent = "Counting solutions…";
    check.textContent = "Stop checking";
    const finish = (text: string) => {
      result.textContent = text;
      check.textContent = "Check uniqueness";
    };
    tasks.run<Search>(
      puzzle,
      { op: "count", cap: 2 },
      (s) => finish(s.count === 0 ? "No solution" : s.count === 1 ? "Unique solution" : "Multiple solutions"),
      finish,
    );
  };
  get("open").onclick = () => {
    if (puzzle) open(puzzle);
  };
  link.focus();
  return () => {
    version++;
    tasks.cancel();
  };
}
