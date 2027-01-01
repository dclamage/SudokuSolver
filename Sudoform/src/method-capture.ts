import type { Position } from "./logic.js";
import { type Puzzle } from "./model.js";
import type { TestDeduction } from "./deduction.js";
import { clueCaption, conclusion } from "./deduction.js";
import { captureMethod, type MethodReview } from "./method.js";
import { readMethod, type Method } from "./method-model.js";
import { newId } from "./library-item.js";
import { escapeHtml as esc } from "./icons.js";
import { Tasks } from "./session.js";

export function reviewText(r: MethodReview) {
  const counts = [r.matches + " matched", r.proved + " proved", r.ready + " ready"];
  if (r.refuted) counts.push(r.refuted + " refuted");
  if (r.inconsistent) counts.push(r.inconsistent + " inconsistent");
  if (r.unknown) counts.push(r.unknown + " unfinished");
  if (r.limited) counts.push("Limit reached");
  return counts.join(" · ");
}

export function methodCapture(
  host: HTMLElement,
  p: Puzzle,
  s: Position,
  q: TestDeduction,
  tasks: Tasks,
  back: () => void,
  save: (m: Method, pin: boolean) => void,
) {
  const id = newId(),
    creator = p.author.trim().slice(0, 60) || "Me";
  const keep = q.claim.kind === "digits" ? q.claim.keep : 0;
  const full = (1 << p.n) - 1;
  const adjective = keep === (0x5555 & full) ? "Odd" : keep === (0xaaaa & full) ? "Even" : "Restricted";
  const name = (adjective + " on " + q.clues.map((i) => clueCaption(p.elements[i])).join(" + ")).slice(0, 60);
  const m = captureMethod(p, s, q, { id, revision: 1, name, creator });
  if ((p.methods?.length ?? 0) >= 32) throw Error("Remove a technique before adding another.");
  const at = (k: string) => host.querySelector<HTMLButtonElement>("#mc-" + k)!;
  const field = (k: string) => host.querySelector<HTMLInputElement>("#mc-" + k)!;
  host.innerHTML = `<div class="stack">
    <h3>Make a technique</h3>
    <p class="help">${esc(conclusion(p.n, q.claim))} here. The solver will look for this pattern anywhere on the grid and test each target again.</p>
    <label>Name<input id="mc-name" maxlength="60" value="${esc(name)}"></label>
    <label>Creator<input id="mc-creator" maxlength="60" value="${esc(creator)}"></label>
    <label>First nudge for a hint · optional<textarea id="mc-note" rows="2" maxlength="360" placeholder="What should the solver notice first?"></textarea></label>
    <b id="mc-check" role="status">Looking for other matches…</b>
    <small>${m.n}×${m.n} · ${m.clues.length} clues · ${m.houses.length} shared houses · ${m.facts.length} candidate conditions. Each candidate list must have narrowed to the cited digits or fewer. Only a fresh local proof can produce a step.</small>
    <label class="flex"><input type="checkbox" id="mc-pin" checked> Also pin to My library for other puzzles</label>
    <small>Save in this puzzle to use the technique in Logical steps, hints and bypass checks. The public rules stay the same.</small>
    <small id="mc-error" class="danger" role="alert"></small>
  </div><div class="lab-foot"><div><button class="link" id="mc-back">Back to proof</button></div><button id="mc-save" class="primary" disabled>Save technique</button></div>`;
  const error = (message: string) => (at("error").textContent = message);
  at("back").onclick = () => {
    tasks.cancel();
    back();
  };
  at("save").onclick = () => {
    try {
      save(
        readMethod({
          ...m,
          name: field("name").value,
          creator: field("creator").value,
          note: field("note").value,
        }),
        field("pin").checked,
      );
    } catch (e) {
      error((e as Error).message);
    }
  };
  tasks.run<MethodReview[]>(
    { ...p, methods: [...(p.methods ?? []), m] },
    { op: "methods", position: s },
    (reports) => {
      const result = reports.at(-1)!;
      at("check").textContent = reviewText(result);
      at("save").disabled = !result.proved;
      if (!result.proved)
        error("This pattern did not yield a proof within the technique budget. Try trimming the premises.");
    },
    (msg) => {
      at("check").textContent = "Check failed";
      error(msg);
    },
  );
}
