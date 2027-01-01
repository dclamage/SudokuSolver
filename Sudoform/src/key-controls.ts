import { declarations } from "./link-parameters.js";
import type { Puzzle } from "./model.js";
import type { KeyOption } from "./key-survey.js";
import { Tasks } from "./session.js";

export const keyPanel = `<div id="lk-keys" hidden>
  <div class="lab-line"><label>Shared value<select id="lk-key"></select></label>
  <label>Count cap<input id="lk-key-cap" type="number" value="5" min="1" max="10000"></label></div>
  <div class="lab-actions"><button type="button" id="lk-key-test" class="btn">Check values</button>
  <button type="button" id="lk-key-finish" class="link" hidden>Finish check</button></div>
  <small id="lk-key-status" role="status"></small>
  <div id="lk-key-list"></div>
  <small id="lk-key-sample" role="status"></small>
</div>`;

export function keyControls(host: HTMLElement, draft: () => Puzzle, load: (a: number[]) => string) {
  const get = (id: string) => host.querySelector<HTMLElement>("#lk-" + id)!;
  const panel = get("keys"),
    select = get("key") as HTMLSelectElement,
    cap = get("key-cap") as HTMLInputElement;
  const status = get("key-status"),
    list = get("key-list"),
    sample = get("key-sample");
  const check = get("key-test"),
    finish = get("key-finish");
  const tasks = new Tasks();
  function reset() {
    tasks.cancel();
    finish.hidden = true;
    list.replaceChildren();
    check.textContent = "Check values";
    sample.textContent = status.textContent = "";
  }
  function update(source: string) {
    reset();
    const previous = select.value;
    const names = declarations(source)
      .filter((f) => f.shared)
      .map((f) => f.name);
    select.replaceChildren(...names.map((name) => new Option(name, name)));
    if (names.includes(previous)) select.value = previous;
    panel.hidden = !names.length;
  }
  function run(prove: boolean) {
    if (tasks.pending) {
      tasks.cancel();
      check.textContent = "Check values";
      finish.hidden = false;
      status.textContent = "Stopped. Only the values checked so far are shown.";
      return;
    }
    reset();
    if (!cap.reportValidity()) return;
    const p = draft(),
      goals = !!p.intentions?.length;
    const name = select.value;
    check.textContent = "Stop";
    status.textContent = "Checking all public clues…";
    function show(rows: KeyOption[], busy: boolean) {
      for (let i = list.childElementCount; i < rows.length; i++) {
        const row = rows[i],
          b = document.createElement("button");
        const value = document.createElement("b");
        value.textContent = String(row.value);
        const count = row.count === undefined ? "…" : row.count ? (row.capped ? ">" : "") + row.count : "×";
        const marker =
          goals && row.count ? (row.intended === undefined ? "…" : row.intended ? "★" : "!") : "";
        b.append(value, count + marker);
        b.dataset.keyValue = String(row.value);
        b.disabled = !row.example;
        b.title = name + " = " + row.value + (row.example ? " · Load example" : "");
        b.onclick = () => {
          if (!row.example) return;
          const inputs = load(row.example);
          for (const button of list.querySelectorAll("button"))
            button.setAttribute("aria-pressed", String(button === b));
          sample.textContent = `${name} = ${row.value} · ${row.intended ? "Intended example" : "Example"} in Try inputs · ${inputs.length <= 36 ? inputs : inputs.slice(0, 35) + "…"}`;
        };
        list.append(b);
      }
      if (busy) {
        status.textContent = rows.length + " values checked…";
        return;
      }
      const pending = rows.some(
        (r) => r.count === undefined || (goals && r.count && r.intended === undefined),
      );
      status.textContent =
        "Answers per value. One answer may fit several values. × impossible." +
        (pending ? " … unfinished." : "") +
        (goals ? " ★ fits intentions. ! conflicts." : "") +
        " Tap to load an example.";
      finish.hidden = !pending;
      check.textContent = "Check values";
    }
    tasks.run<KeyOption[]>(
      p,
      { op: "key-survey", index: p.elements.length - 1, name, cap: cap.valueAsNumber, finish: prove },
      (rows) => show(rows, false),
      (msg) => {
        check.textContent = "Check values";
        status.textContent = msg;
      },
      (rows) => show(rows, true),
    );
  }
  select.onchange = cap.oninput = reset;
  check.onclick = () => run(false);
  finish.onclick = () => run(true);
  return {
    update,
    clearExample() {
      sample.textContent = "";
      for (const b of list.querySelectorAll("[aria-pressed=true]")) b.setAttribute("aria-pressed", "false");
    },
    close() {
      reset();
      panel.hidden = true;
    },
  };
}
