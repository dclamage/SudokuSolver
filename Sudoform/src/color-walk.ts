import { cloneIndex, digitList, type Category } from "./color-facts.js";
import { replayColors, type ColorProof, type ColorStep } from "./color-logic.js";
import { rc, type Puzzle } from "./model.js";
import { escapeHtml as esc } from "./icons.js";
import { heading } from "./ui.js";
import { Tasks } from "./session.js";

const tasks = new Tasks();

function prompt(step: ColorStep) {
  switch (step.kind) {
    case "intersection":
      return "Which digits are available in every copy of this label?";
    case "relation":
      return "Which labels must be in the same group? Can you split the chain in two without choosing any digits?";
    case "quota":
      return "Count the group members needed here. How many can each part contribute?";
    case "sum":
      return "Cancel pairs of equal parity. What does the total say about what remains?";
    case "transfer":
      return "Does a known group determine the other end of a link?";
    case "pair":
      return "Which pairs of groups are still possible here?";
    case "restriction":
      return "Which digits does this clue allow?";
  }
}

export function colorWalk(
  host: HTMLElement,
  p: Puzzle,
  groups: Category[],
  play: boolean,
  back?: () => void,
) {
  const n = p.n,
    labels = cloneIndex(p);
  const headingHtml = heading("Color logic", "dismiss");
  const el = (id: string) => host.querySelector<HTMLElement>("#cw-" + id)!;
  function exit() {
    if (back) back();
    else host.closest("dialog")?.close();
  }
  function message(text: string) {
    host.innerHTML =
      headingHtml +
      `<p class="ct-result" role="status">${esc(text)}</p>
      <div class="lab-foot"><span></span><button id="cw-return" class="btn">${back ? "Color facts" : "Close"}</button></div>`;
    el("return").onclick = exit;
  }
  message("Looking for color logic…");
  tasks.run<ColorProof>(
    p,
    { op: "color-proof", groups, hasWitness: !!back },
    (proof) => {
      const { steps } = proof;
      if (!steps.length) return message("No new group facts follow from the available color techniques.");
      let index = 0,
        reveal = !play,
        selected: number | undefined;
      const group = (mask: number) => groups.findIndex((g) => !(mask & ~g.mask));
      const gridName = (i: number) => labels[i].labels.join("/") || rc(i, n);
      const show = () => {
        const step = steps[index];
        const before = replayColors(proof, index);
        const masks = reveal ? replayColors(proof, index + 1) : before;
        const side = new Map<number, number>();
        if (reveal && step.sides)
          step.sides.forEach((cells, k) => {
            for (const i of cells) for (const cell of labels[i].cells) side.set(cell, k);
          });
        const focus = new Set(step.focus);
        const changed = new Set(reveal ? step.changes.map(([i]) => i) : []);
        const classified = masks.map(group);
        const known = classified.filter((g) => g >= 0).length;
        const relative = [...side.keys()].some((i) => classified[i] === -1);
        const tiles = masks
          .map((m, i) => {
            const g = classified[i],
              k = side.get(i),
              letter = labels[i].labels[0];
            const code = g < 0 ? (k === undefined ? "·" : k ? "−" : "+") : groups[g].short;
            const paint = g < 0 ? "" : `style="--cf-tint:hsl(${(169 + 137.5 * g) % 360} 69% 85%)"`;
            const label =
              rc(i, n) + " " + (letter ?? "") + " · " + (groups[g]?.name ?? code) + " · " + digitList(m);
            return `<button class="${focus.has(i) ? "cw-focus " : ""}${changed.has(i) ? "cw-changed " : ""}${g < 0 && k !== undefined ? "cw-side" + k : ""}" data-cw="${i}" aria-label="${esc(label)}" ${paint}>
          ${letter ? `<b>${esc(letter)}</b>` : ""}<span>${code}</span></button>`;
          })
          .join("");
        const dots = p.elements
          .filter((e) => e.kind === "dot" && e.cells.every((i) => focus.has(i)))
          .map((e) => {
            const [a, b] = e.cells;
            const x = (50 * (1 + (a % n) + (b % n))) / n,
              y = (50 * (1 + Math.floor(a / n) + Math.floor(b / n))) / n;
            return `<i class="cw-dot" style="left:${x}%;top:${y}%;background:${e.value === 2 ? "#222" : "white"}"></i>`;
          })
          .join("");
        const key = relative && step.sides?.[1].length
          ? "Blue + and gold − show opposite sides."
          : relative ? "Cells with a blue + share a group."
          : groups.map((g) => g.short + " = " + digitList(g.mask)).join(" · ") + ".";
        const changedIds = new Map<number, number>();
        for (const [cell] of step.changes) changedIds.set(labels[cell].cells[0], cell);
        const examples = Array.from(changedIds.values())
          .slice(0, 3)
          .map((i) => `${gridName(i)}   ${digitList(before[i])} → ${digitList(masks[i])}`);
        const summary = changed.size
          ? changed.size + " narrowed " + (changed.size === 1 ? "cell" : "cells")
          : "New relationship · No digit removed";
        host.innerHTML =
          headingHtml +
          `<div class="lab-body">
        <div class="lab-board">
          <div class="cf-grid cw-grid" id="cw-grid" style="--n:${n}">${tiles}${dots}</div>
          <small>${esc(key)} Purple outlines show the clues in use.</small>
        </div>
        <div class="lab-controls">
          <label>Reasoning step<select id="cw-step">${steps.map((s, j) => `<option value="${j}" ${j === index ? "selected" : ""}>${j + 1}. ${esc(s.title)}</option>`).join("")}</select></label>
          <b id="cw-known">${known} of ${n * n} cells classified</b>
          <p id="cw-why" aria-live="polite">${esc(reveal ? step.reason : prompt(step))}</p>
          ${reveal ? `<small>${summary}</small>` : ""}
          <div id="cw-inspect">${changed.size ? examples.map((t) => `<div>${esc(t)}</div>`).join("") : "Tap a cell to inspect its candidates."}</div>
          <small>Starts from grid entries and public rules. This walkthrough may leave groups unresolved.</small>
        </div></div>
        <div class="lab-foot"><div><button class="link" id="cw-return">${back ? "Facts" : "Close"}</button></div>
          <button class="btn" id="cw-prev" ${!index ? "disabled" : ""}>Back</button>
          <button id="cw-next" class="primary">${!reveal ? "Explain" : index === steps.length - 1 ? "Done" : "Next"}</button></div>`;
        function inspect(i: number) {
          const values =
            before[i] === masks[i] ? digitList(masks[i]) : digitList(before[i]) + " → " + digitList(masks[i]);
          el("inspect").textContent =
            (labels[i].labels.length ? gridName(i) + " · " : "") + rc(i, n) + " · " + values;
          el("grid")
            .querySelectorAll("button")
            .forEach((b, j) => b.classList.toggle("cw-match", labels[i] === labels[j]));
        }
        if (selected !== undefined) inspect(selected);
        el("grid").onclick = (e) => {
          const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-cw]");
          if (b) inspect((selected = +b.dataset.cw!));
        };
        function go(i: number) {
          index = i;
          reveal = !play;
          selected = undefined;
          show();
        }
        el("step").onchange = (e) => go(+(e.target as HTMLSelectElement).value);
        el("return").onclick = exit;
        el("prev").onclick = () => go(index - 1);
        el("next").onclick = () => {
          if (!reveal) {
            reveal = true;
            show();
          } else if (index + 1 < steps.length) go(index + 1);
          else exit();
        };
      };
      show();
    },
    message,
  );
  return () => tasks.cancel();
}
