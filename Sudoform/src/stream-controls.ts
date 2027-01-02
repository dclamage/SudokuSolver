import { range, validate, type Puzzle } from "./model.js";
import { Tasks } from "./session.js";
import { readRuns, missingRuns, runCells, exactRuns, runPreset, type Streams } from "./streams.js";
import type { RunComparison } from "./stream-survey.js";

export function streamBoard(n: number, grid: string) {
  const headers = (start: number) =>
    range(n)
      .map((i) => `<button type="button" data-line="${start + i}"></button>`)
      .join("");
  return `<div class="stream-art">
      <button id="stream-sketch" aria-pressed="false">Draw picture</button>
      <small id="stream-sketch-note"></small>
    </div>
    <div class="stream-entry">
      <label for="stream-input" id="stream-label"></label>
      <input id="stream-input" maxlength="96" autocapitalize="none" spellcheck="false" autocomplete="off" placeholder="1 ? * 2" enterkeyhint="next" aria-describedby="stream-tip">
      <button id="stream-one" aria-label="One unknown run" title="One unknown run">?</button>
      <button id="stream-any" aria-label="Zero or more runs" title="Zero or more runs">*</button>
      <button id="stream-next" title="Enter advances, Shift+Enter goes back">Next</button>
    </div>
    <small id="stream-tip">Tap a margin. Separate runs with spaces. ? one run · * any number.</small>
    <div class="stream-board" style="--size:${n}">
      <button id="stream-blank" title="Clear selected line">Clear<br>line</button>
      <div class="stream-columns">${headers(n)}</div>
      <div class="stream-rows">${headers(0)}</div>
      ${grid}
    </div>
    <div class="spread stream-actions">
      <button id="stream-compare" aria-expanded="false" aria-controls="stream-panel">Compare runs</button>
      <button id="stream-fill" class="link" hidden>Fill missing clues</button>
      <button id="stream-zeros" class="link" hidden>Set blanks to 0</button>
    </div>
    <div id="stream-panel" hidden>
      <div class="spread"><label>Count cap <input id="stream-cap" type="number" min="1" max="10000" value="${n < 8 ? 100 : 5}"></label>
      <button id="stream-stop" class="link" hidden>Stop</button>
      <button id="stream-finish" class="link" hidden>Finish check</button></div>
      <small id="stream-result" role="status"></small>
      <div id="stream-list" role="group" aria-label="Replacement clues and answers left"></div>
    </div>`;
}

export function streamControls(
  host: HTMLElement,
  p: Puzzle,
  f: Streams,
  saveStroke: () => void,
  check: () => void,
) {
  const get = (id: string) => host.querySelector<HTMLElement>("#stream-" + id)!;
  const input = get("input") as HTMLInputElement;
  const cap = get("cap") as HTMLInputElement;
  const list = get("list"),
    panel = get("panel"),
    status = get("result");
  const board = host.querySelector<HTMLElement>(".stream-board")!;
  const lines = Array.from(board.querySelectorAll<HTMLButtonElement>("[data-line]"));
  const tasks = new Tasks(),
    goals = !!p.intentions?.length,
    n = p.n;
  let line = 0,
    timer = 0,
    typing = false,
    canResume = false;
  let sample: number[] | undefined;
  const title = (i: number) => (i < n ? "Row " + (i + 1) : "Col " + (i - n + 1));
  function close() {
    tasks.cancel();
    clearTimeout(timer);
  }
  function show({ choices, pending }: RunComparison, busy = false) {
    get("finish").hidden = busy || !pending;
    get("stop").hidden = !busy;
    status.textContent =
      title(line) +
      (busy
        ? " · Testing replacements…"
        : " · Answers after replacing this line. × impossible." +
          (pending ? " " + pending + " checks unfinished." : "") +
          (goals ? " ★ fits intentions. ! conflicts." : ""));
    const items = document.createDocumentFragment();
    for (const { clue, count, capped, intended } of choices) {
      const button = document.createElement("button");
      const mark = goals && count ? (intended === undefined ? "…" : intended ? "★" : "!") : "";
      const label = count === undefined ? "…" : count ? (capped ? ">" : "") + count + mark : "×";
      button.dataset.run = clue;
      button.setAttribute("aria-pressed", String(clue === f.runs[line]));
      button.classList.toggle("single", count === 1 && !capped);
      button.classList.toggle("never", count === 0);
      const b = document.createElement("b");
      b.textContent = clue || "Blank";
      button.append(b, label);
      button.onclick = () => apply(clue);
      items.append(button);
    }
    list.replaceChildren(items);
  }
  function compare(prove = false) {
    close();
    list.replaceChildren();
    get("stop").hidden = get("finish").hidden = true;
    status.textContent = "";
    if (panel.hidden || !cap.reportValidity()) return;
    const fail = (text: string) => {
      get("stop").hidden = true;
      status.textContent = text;
    };
    try {
      validate(p);
      get("stop").hidden = false;
      status.textContent = "Checking " + title(line) + "…";
      tasks.run<RunComparison>(
        p,
        { op: "stream-compare", line, cap: cap.valueAsNumber, prove },
        (r) => show(r),
        fail,
        (r) => show(r, true),
      );
    } catch (e) {
      fail((e as Error).message);
    }
  }
  function edited() {
    close();
    if (!panel.hidden) {
      get("stop").hidden = get("finish").hidden = true;
      list.replaceChildren();
      status.textContent = "Checking " + title(line) + "…";
      timer = window.setTimeout(() => compare(), 150);
    }
  }
  function draw(tiles: HTMLButtonElement[], sol?: number[], sketch = false, resume = false) {
    sample = sol;
    canResume = resume;
    const plain = runPreset(f) === "nonogram";
    const blanks = f.runs.filter((s) => s === "").length;
    const hasMargins = blanks < 2 * n;
    const fixed = f.clues.some(Boolean);
    const toggle = get("sketch") as HTMLButtonElement;
    toggle.setAttribute("aria-pressed", String(sketch));
    toggle.textContent = sketch ? "Done drawing" : sol ? "Edit example" : resume ? "Resume drawing" : fixed && !hasMargins ? "Paint → runs" : "Draw picture";
    toggle.disabled = !sketch && hasMargins && !sol && !resume;
    get("sketch-note").textContent = sketch ? "Drag to shade or erase. Only run clues are saved."
      : sol ? "Replace margins and fixed cells with this picture’s runs."
      : resume ? "Return to your picture for these clues."
      : hasMargins ? "Choose Example to draw from an answer."
      : fixed ? "Turn dark paint into runs and remove fixed cells."
      : "Generate run clues as you draw.";
    host.classList.toggle("drawing-runs", sketch);
    if (sketch && !panel.hidden) {
      close();
      panel.hidden = true;
    }
    get("tip").textContent = exactRuns(f)
      ? (blanks ? `${blanks} undecided. ` : "") + "Use spaces between runs. 0 means empty."
      : "Tap a margin. Separate runs with spaces. ? one run · * any number.";
    input.placeholder = plain ? "1 2" : "1 ? * 2";
    get("fill").hidden = !sol || !blanks;
    get("zeros").hidden = !plain || !blanks || !!sol;
    (get("blank") as HTMLButtonElement).disabled = sketch;
    get("label").textContent = title(line);
    get("compare").textContent = panel.hidden ? "Compare runs" : "Hide runs";
    get("compare").setAttribute("aria-expanded", String(!panel.hidden));
    if (document.activeElement !== input || !typing) input.value = f.runs[line];
    try {
      readRuns(f.runs[line], n);
      input.setCustomValidity("");
    } catch (e) {
      input.setCustomValidity((e as Error).message);
    }
    // Keep the grid stationary under the pointer throughout a stroke.
    let longest = sketch ? Math.ceil(n / 2) : 2;
    for (const button of lines) {
      const i = +button.dataset.line!;
      const seq = f.runs[i];
      let invalid = false;
      try {
        readRuns(seq, n);
      } catch {
        invalid = true;
      }
      const parts = invalid ? ["!"] : seq ? seq.split(" ") : ["+"];
      longest = Math.max(longest, parts.length);
      button.disabled = sketch;
      button.setAttribute("aria-pressed", String(!sketch && line === i));
      button.setAttribute("aria-label", (button.title = title(i) + " · " + (seq || "Add clue")));
      button.classList.toggle("empty", !seq);
      button.classList.toggle("danger", invalid);
      button.replaceChildren(
        ...parts.map((t) => {
          const span = document.createElement("span");
          span.textContent = t;
          return span;
        }),
      );
    }
    board.style.setProperty("--slots", String(longest));
    for (const tile of tiles) tile.classList.remove("run-focus");
    if (!sketch) for (const i of runCells(n, line)) tiles[i].classList.add("run-focus");
  }
  function choose(next: number, focus = true) {
    if (line !== next) {
      try {
        readRuns(f.runs[line], n);
      } catch {
        input.reportValidity();
        input.focus();
        return;
      }
    }
    typing = false;
    line = next;
    draw(Array.from(board.querySelectorAll<HTMLButtonElement>("[data-cell]")), sample, false, canResume);
    if (focus) {
      input.focus({ preventScroll: true });
      input.select();
    }
    compare();
  }
  function apply(raw: string, continuous = false) {
    let value = raw;
    try {
      value = readRuns(raw, n);
      input.setCustomValidity("");
    } catch (e) {
      input.setCustomValidity((e as Error).message);
    }
    if (!continuous) input.value = value;
    if (value === f.runs[line]) return;
    if (!continuous || !typing) saveStroke();
    typing = continuous;
    f.runs[line] = value;
    check();
  }
  function insert(token: string) {
    const start = input.selectionStart ?? input.value.length,
      end = input.selectionEnd ?? start;
    const before = input.value.slice(0, start).trim(),
      after = input.value.slice(end).trim();
    const text = (before ? before + " " : "") + token;
    apply(text + (after ? " " + after : ""));
    input.setSelectionRange(text.length, text.length);
  }
  for (const b of lines) b.onclick = () => choose(+b.dataset.line!);
  input.oninput = () => apply(input.value, true);
  input.onblur = () => {
    typing = false;
  };
  input.onkeydown = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    e.stopPropagation();
    choose((line + (e.shiftKey ? -1 : 1) + 2 * n) % (2 * n));
  };
  get("next").onclick = () => choose((line + 1) % (2 * n));
  get("one").onclick = () => insert("?");
  get("any").onclick = () => insert("*");
  get("blank").onclick = () => apply("");
  get("compare").onclick = () => {
    panel.hidden = !panel.hidden;
    get("compare").setAttribute("aria-expanded", String(!panel.hidden));
    get("compare").textContent = panel.hidden ? "Compare runs" : "Hide runs";
    compare();
  };
  get("fill").onclick = () => {
    if (!sample) return;
    saveStroke();
    f.runs = missingRuns(n, f, sample);
    check();
  };
  get("zeros").onclick = () => {
    saveStroke();
    f.runs = f.runs.map((s) => s || "0");
    check();
  };
  get("stop").onclick = () => {
    close();
    get("stop").hidden = true;
    get("finish").hidden = false;
    status.textContent = "Check stopped. Results are incomplete.";
  };
  get("finish").onclick = () => compare(true);
  cap.onchange = () => compare();
  return { draw, edited, close };
}
