import { escapeHtml as esc } from "./icons.js";
import { itemKey } from "./library-item.js";
import { describe, type Move, type Position } from "./logic.js";
import { makeHint, matchHints, type LogicalHint, type HintMatch } from "./logical-hints.js";
import { type Puzzle } from "./model.js";
import { button, heading, ib } from "./ui.js";
import { groupLegend } from "./group-controls.js";

export interface Guidance {
  stage: 0 | 1 | 2;
  hint?: LogicalHint;
}

function question(m: Move) {
  if (m.partitions) return "Could two different digits match in all these groups?";
  if (m.grouping) return m.sides
    ? "Can any cells be linked before you know their groups?"
    : m.house ? "How many places does each group need in this house?" : "Which groups still fit the highlighted cells?";
  if (m.label)
    return m.label.same
      ? "Where must the missing label go, even if its digit is unknown?"
      : "Are all the possible places for this label confined to another house?";
  if (m.sides) return "Can you link the parities without deciding which digits are odd?";
  if (m.house) return "How many odds and evens does one house need? Count the linked cells together.";
  if (m.title === "Shared candidates") return "Which digits can go in every copy of a label?";
  if (m.title.endsWith(" parity")) return "Try pairing terms in the sum. Which parities cancel?";
  if (m.chain) return "Look for a candidate that would force a sequence of choices.";
  if (m.place) return "Look for a cell with one choice or a digit with just one home.";
  return "Which candidates cannot satisfy all the clues in one part of the grid?";
}

export function hintPanel(p: Puzzle, s: Position, m: Move | undefined, guidance: Guidance, applied: number) {
  const { hint, stage } = guidance;
  const prompt = hint?.nudge ?? (m && question(m));
  const undo = applied ? ib("undo-logic", "Undo step", "undo", "btn") : "";
  const actions = m
    ? button(
        stage === 2 ? "apply" : "reveal-hint",
        ["Where to look", "Explain", "Apply step"][stage],
        "",
        "primary",
      )
    : "";
  return (
    heading("Guided hints") +
    `<div class="stack move-panel">
    <div class="spread"><b>${m ? (hint ? "Setter hint" : "Solver hint") : "End of path"}</b><small>${applied} applied</small></div>
    ${
      !m
        ? `<p class="help">${s.values.includes(0) ? "No more deductions found with the selected techniques." : "All digits filled."}</p>`
        : `<p id="guide-nudge">${esc(prompt!)}</p>
      ${stage > 0 ? `<p class="help" id="guide-focus">${esc(hint?.direction || m.house || "Look at the highlighted cells.")}</p>` : ""}
      ${stage === 2 ? `<div class="trace-current"><b>${esc(m.title)}</b><p class="help">${esc(m.reason)}</p><b class="violet help">${esc(describe(m, p.n))}</b></div>` : ""}`
    }
    <div class="pair move-actions">${actions}${undo}</div>
    ${groupLegend(p.n,s,stage===2?m:undefined)}
    <small>Steps stay in this walkthrough. Your grid and pencilmarks are unchanged.</small>
    <div class="pair">${button("browse-steps", "Explore all steps", "", "link")}
    ${applied ? button("guide-reset", "Start over", "", "link") : ""}</div>
    </div>`
  );
}

function selectedIndex(matches: HintMatch[], m: Move) {
  return matches.findIndex(
    ({ move }) =>
      move === m ||
      (move?.house &&
        move.house === m.house &&
        move.justifications === m.justifications &&
        move.remove === m.remove),
  );
}

export function hintTools(p: Puzzle, m: Move | undefined, s: Position) {
  const matched = m && selectedIndex(matchHints(p.n, p.hints, s, [m]), m) >= 0;
  const count = p.hints?.length;
  return `<div class="pair hint-tools">
    ${m ? button("edit-hint", matched ? "Edit hint" : "Write hint", "", "link") : ""}
    ${count ? button("review-hints", "Hints (" + count + ")", "", "link") : ""}
    ${m ? button("guide", "Try hints", "", "link") : ""}
  </div>`;
}

const states = {
  ready: "Available now",
  known: "Already known",
  waiting: "Waiting for a matching step",
  review: "Review after changes",
};

export function hintEditor(
  host: HTMLElement,
  p: Puzzle,
  s: Position,
  current: Move | undefined,
  moves: Move[],
  review: boolean,
  save: (hints: LogicalHint[]) => void,
  rehearse?: (order?:LogicalHint[])=>void,
) {
  const hints = p.hints?.slice() ?? [];
  const matches = matchHints(p.n, hints, s, moves);
  const el = (id: string) => host.querySelector<HTMLButtonElement>("#gh-" + id)!;
  const field = (id: string) => host.querySelector<HTMLTextAreaElement>("#gh-" + id)!;

  function list() {
    const reordered=hints.some((h,i)=>p.hints?.[i]!==h);
    host.innerHTML =
      heading("Setter hints", "dismiss") +
      `<div class="stack"><small>Playtest uses the first available hint. Each hint needs its original proof and an outstanding conclusion.</small>
      ${rehearse ? `<button type="button" id="gh-test" class="btn">${reordered?"Save order and rehearse":"Rehearse hints"}</button>` : ""}
      ${matches
        .map(
          ({ hint, status }, i) => `<div class="gh-card">
        <button type="button" class="choice" id="gh-edit${i}"><b>${i + 1}. ${esc(hint.title)}${hint.house ? " · " + esc(hint.house) : ""}</b>
        <small>${states[status]}</small><span>${esc(hint.nudge)}</span></button>
        ${i ? `<button type="button" id="gh-up${i}" class="btn" aria-label="Give hint ${i + 1} higher priority">↑</button>` : ""}
      </div>`,
        )
        .join("")}</div>`;
    if(rehearse) el("test").onclick=()=>rehearse(reordered?hints:undefined);
    matches.forEach((_, i) => {
      el("edit" + i).onclick = () => edit(i);
      if (i)
        el("up" + i).onclick = () => {
          [hints[i - 1], hints[i]] = [hints[i], hints[i - 1]];
          [matches[i - 1], matches[i]] = [matches[i], matches[i - 1]];
          list();
          el("edit" + (i - 1)).focus();
        };
    });
    host.insertAdjacentHTML(
      "beforeend",
      '<button type="button" class="primary full" id="gh-order">Save order</button>',
    );
    el("order").onclick = () => save(hints);
  }

  function edit(index: number) {
    const match = matches[index],
      hint = match?.hint;
    const move = hint ? match.move : current;
    const title = hint?.title ?? move!.title;
    const reason = move?.reason ?? hint!.basis;
    const nudge = move?.citation && p.methods?.find((m) => itemKey(m) === move.citation!.key)?.note;
    host.innerHTML =
      heading(hint ? "Edit hint" : "Write a hint", "dismiss") +
      `<div class="stack">
        <div class="gh-basis"><b>${esc(title)}</b>${match ? `<small>${states[match.status]}</small>` : ""}
          ${
            move
              ? `<p class="help">${esc(reason)}</p><b class="violet help">${esc(describe(move, p.n))}</b>`
              : "<p class='help'>This step is unavailable here. The hint stays hidden until the same proof applies.</p>"
          }
        </div>
        <label>First nudge<textarea id="gh-nudge" rows="3" maxlength="360" required placeholder="Point toward the idea without giving it away.">${esc(hint?.nudge ?? (nudge || (move ? question(move) : "")))}</textarea></label>
        <label>Where to look · optional<textarea id="gh-direction" rows="2" maxlength="600" placeholder="Shown with the highlighted cells.">${esc(hint?.direction ?? "")}</textarea></label>
        <small>Your words are guidance. The explanation and action come from a new deduction on the player’s board. Saved in the editable project only.</small>
        ${hint && current && !move && selectedIndex(matches, current) < 0 ? `<label class="flex"><input type="checkbox" id="gh-rebind"> Attach to the selected step instead · ${esc(current.title)}${current.house ? " · " + esc(current.house) : ""}</label>` : ""}
        <div class="pair"><button type="button" class="primary" id="gh-save">Save hint</button>
        ${hint ? '<button type="button" id="gh-delete" class="btn danger">Delete hint</button>' : button("dismiss", "Cancel")}</div>
        ${review ? '<button type="button" id="gh-list" class="link">All hints</button>' : ""}
        <small role="alert" class="danger" id="gh-error"></small>
      </div>`;
    if (review) el("list").onclick = list;
    if (hint) el("delete").onclick = () => save(hints.filter((_, i) => i !== index));
    el("save").onclick = () => {
      const nudge = field("nudge").value.trim(),
        direction = field("direction").value.trim();
      if (!nudge) {
        el("error").textContent = "Write a nudge first.";
        field("nudge").focus();
        return;
      }
      try {
        const change = host.querySelector<HTMLInputElement>("#gh-rebind")?.checked;
        const record =
          !hint || change ? makeHint(p.n, current!, nudge, direction) : { ...hint, nudge, direction };
        const next = hints.slice();
        if (hint) next[index] = record;
        else next.push(record);
        save(next);
      } catch (e) {
        el("error").textContent = (e as Error).message;
      }
    };
  }
  if (review) list();
  else if (current) edit(selectedIndex(matches, current));
}
