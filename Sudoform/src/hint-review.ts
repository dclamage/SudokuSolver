import type { Puzzle } from "./model.js";
import { type Move, type Position, type trace, describe, applyMove, startLogic } from "./logic.js";
import { escapeHtml as esc } from "./icons.js";
import type { BypassOptions } from "./bypass.js";
import { Tasks } from "./session.js";
import type { Rehearsal } from "./hint-rehearsal.js";
import { heading } from "./ui.js";

const endings = {
  solved: "All digits placed.",
  stalled: "No further logical step found.",
  limit: "Step limit reached. Later hints are still unchecked.",
  gap: "The next available step has no setter hint.",
};
const tasks = new Tasks();

export function hintReview(
  host: HTMLElement,
  p: Puzzle,
  position: Position | undefined,
  options: BypassOptions,
  jump: (fromHere: boolean, steps: Move[], next: Move, alternate?: ReturnType<typeof trace>) => void,
  back?: () => void,
) {
  const hints = p.hints ?? [];
  const el = (key: string) => host.querySelector<HTMLElement>("#hr-" + key)!;
  let limit = 32;
  host.innerHTML =
    heading("Rehearse hints", "dismiss") +
    `<div class="stack">
    ${position ? `<div class="pair"><button class="btn" id="hr-start" aria-pressed="true">From start</button><button class="btn" id="hr-here" aria-pressed="false">From here</button></div>` : ""}
    <label class="flex"><input id="hr-fallback" type="checkbox"> Use solver steps between hints</label>
    <div id="hr-report" class="stack" aria-live="polite"></div>
    <small>One path in Playtest priority order. Other paths may use different hints. Opening a step moves the walkthrough to just before it and leaves the puzzle unchanged.</small>
    ${back ? '<button type="button" class="link" id="hr-back">Back to setter hints</button>' : ""}
  </div>`;
  let here = false;
  const fallback = el("fallback") as HTMLInputElement;
  const report = el("report");
  function run() {
    if (position) {
      el("start").setAttribute("aria-pressed", String(!here));
      el("here").setAttribute("aria-pressed", String(here));
    }
    report.innerHTML = '<div class="gh-basis" id="hr-working">Checking the starting position…</div>';
    tasks.run<Rehearsal | number>(
      p,
      {
        op: "rehearse",
        request: {
          position: here ? position : undefined,
          options,
          fallback: fallback.checked,
          limit,
        },
      },
      (data) => {
        if (typeof data !== "number") show(data);
      },
      (message) => {
        report.innerHTML = `<p class="danger" role="alert">${esc(message)}</p>`;
      },
      (count) => {
        el("working").textContent = `Checked ${count} steps…`;
      },
    );
  }
  function show(r: Rehearsal) {
    const used = r.steps.filter((s) => s.hint !== undefined).length;
    const solver = r.steps.length - used;
    const missing = r.outcomes.flatMap(({ status, step, firstReady }, i) => {
      if (status === "used") return [];
      const note =
        status === "known"
          ? "Already known at the start"
          : status === "covered"
            ? `Reached another way at step ${step! + 1}`
            : status === "review"
              ? "The proof changed. Review the hint."
              : firstReady !== undefined
                ? `Available at step ${firstReady + 1}, but lower in priority`
                : r.stop === "limit"
                  ? "Not reached yet"
                  : "Not reached on this path";
      return [`<li><b>${i + 1}. ${esc(hints[i].title)}</b><small>${note}</small></li>`];
    });
    const firstGap = r.steps.findIndex((s) => s.hint === undefined);
    const at = r.gap ? r.steps.length : firstGap;
    const gap = r.gap ?? r.steps[firstGap]?.move;
    const rows = r.steps.map(({ move, hint }, i) => {
      const title = hint === undefined ? "Solver" : `Hint ${hint + 1}`;
      const info = hint === undefined ? describe(move, p.n) : hints[hint].nudge;
      const covered = r.outcomes.flatMap((o, j) => (o.status === "covered" && o.step === i ? [j + 1] : []));
      return `<button type="button" class="choice hr-step" data-hr-step="${i}">
        <span>${i + 1}</span>
        <span><b>${esc(move.title)}${move.house ? " · " + esc(move.house) : ""}</b><small>${esc(info)}</small>
        ${covered.length ? `<small>Also covers hint ${covered.join(", ")}</small>` : ""}</span>
        <strong class="${hint === undefined ? "hr-solver" : ""}">${title}</strong></button>
        ${hint !== undefined ? `<div id="hr-alt${i}" class="hr-result" hidden></div>` : ""}`;
    });
    report.innerHTML = `<div class="gh-basis"><b id="hr-summary">${used} of ${hints.length} hints used</b>${solver ? ` · ${solver} solver step${solver === 1 ? "" : "s"}` : ""}
      <small>${endings[r.stop]}</small>
      ${gap ? `<button class="primary full" id="hr-gap">Open step ${at + 1} · ${esc(gap.title)}</button>` : ""}
      ${r.stop === "limit" && limit < 256 ? '<button class="btn full" id="hr-more">Check more steps</button>' : ""}</div>
      ${
        used
          ? `<div><button type="button" class="btn full" id="hr-bypasses">Check hint bypasses</button>
        <small id="hr-count">Withhold ${options.wholeTechnique ? "the entire technique" : "each hinted step"} in turn · up to ${options.budget ?? 96} positions per hint.</small></div>`
          : ""
      }
      ${missing.length ? `<details id="hr-unused" ${r.stop === "stalled" ? "open" : ""}><summary>Unused hints (${missing.length})</summary><ul>${missing.join("")}</ul></details>` : ""}
      ${rows.length ? `<div class="hr-steps"><b>Open a step</b>${rows.join("")}</div>` : ""}`;
    function open(i: number, move: Move, alternate?: ReturnType<typeof trace>) {
      tasks.cancel();
      jump(
        here,
        r.steps.slice(0, i).map((s) => s.move),
        move,
        alternate,
      );
    }
    if (used) {
      const check = el("bypasses"),
        summary = el("count");
      let index = 0,
        tested = 0,
        found = 0,
        failed = 0;
      let state = here ? position! : startLogic(p);
      // Check each hint against its own board state. Stepping along one
      // bypass must never change the premises of a subsequent test.
      function next() {
        while (index < r.steps.length && r.steps[index].hint === undefined)
          state = applyMove(p, state, r.steps[index++].move);
        if (index === r.steps.length) {
          check.hidden = true;
          summary.textContent = `${found} of ${used} hints bypassed · ${tested - found} inconclusive${failed ? " · " + failed + " unchecked" : ""}`;
          return;
        }
        const i = index;
        const { move } = r.steps[i];
        const result = el("alt" + i);
        check.textContent = "Stop checks";
        summary.textContent = `Checked ${tested + failed} of ${used} · ${found} bypassed`;
        result.hidden = false;
        result.textContent = "Checking bypass…";
        check.onclick = () => {
          tasks.cancel();
          check.textContent = "Continue checks";
          result.textContent = "Unchecked";
          check.onclick = next;
        };
        function advance() {
          state = applyMove(p, state, move);
          index++;
          next();
        }
        tasks.run<ReturnType<typeof trace>>(
          p,
          { op: "path", position: state, skip: move, options },
          (route) => {
            tested++;
            if (route.bypass) {
              found++;
              const link = document.createElement("button");
              link.type = "button";
              link.className = "link";
              link.textContent = `View bypass · ${route.steps.length} ${route.steps.length === 1 ? "step" : "steps"}`;
              link.onclick = () => open(i, move, route);
              result.replaceChildren(link);
            } else
              result.textContent = `Inconclusive · ${route.examined} ${route.examined === 1 ? "position" : "positions"}${route.limited ? " · search limited" : ""}`;
            advance();
          },
          (message) => {
            failed++;
            result.textContent = "Unchecked · " + message;
            advance();
          },
        );
      }
      check.onclick = next;
    }
    report
      .querySelectorAll<HTMLElement>("[data-hr-step]")
      .forEach((row, i) => (row.onclick = () => open(i, r.steps[i].move)));
    if (gap) el("gap").onclick = () => open(at, gap);
    if (el("more"))
      el("more").onclick = () => {
        limit = Math.min(256, limit * 4);
        run();
      };
  }
  if (position) {
    el("start").onclick = () => {
      here = false;
      run();
    };
    el("here").onclick = () => {
      here = true;
      run();
    };
  }
  fallback.onchange = run;
  if (back)
    el("back").onclick = () => {
      tasks.cancel();
      back();
    };
  run();
  return () => tasks.cancel();
}
