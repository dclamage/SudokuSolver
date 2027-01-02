import { symbol, type Puzzle } from "./model.js";
import { countBoard, countTasks as tasks } from "./count-board.js";
import { setTip, tipFor, templateMoves, type CountMove } from "./count-logic.js";
import { gridField, type CustomGrid } from "./custom-grid.js";
import { countSteps } from "./hybrid-logic.js";
import { countLayers, countMarks, layerFor } from "./puzzle-types.js";
import { escapeHtml as esc } from "./icons.js";
import { heading } from "./ui.js";
import { lineName, runSteps, type RunMove } from "./run-logic.js";
import { runBoard, runEvidence } from "./run-board.js";

export function countHint(
  host: HTMLElement,
  q: Puzzle | CustomGrid,
  apply: (move: CountMove) => void,
  save: (move: CountMove, text: string) => boolean,
) {
  const framed = "format" in q;
  const f = framed ? gridField(q) : q.field,
    n = framed ? q.frame!.width : q.n;
  const digits = framed ? undefined : q.givens;
  if (f?.kind !== "template" && f?.kind !== "streams") throw Error("Choose a counted puzzle or run clues.");
  const runs = f.kind === "streams";
  const status = (text: string) =>
    (host.innerHTML =
      heading(runs ? "Run hint" : "Count hint", "dismiss") +
      `<p class="help ct-result" role="status">${esc(text)}</p>`);
  status("Checking your marks…");
  tasks.run<boolean | undefined>(
    framed ? undefined : q,
    framed ? { op: "grid-hint", grid: q } : { op: "hint-consistency" },
    (ok) => {
      if (ok === undefined)
        return status("Still unsure whether your marks fit. Try Check before asking for another hint.");
      if (!ok) return status("These clues and marks cannot all be true. Check your recent entries.");
      const moves: RunMove[] = runs ? runSteps(n, f) : framed ? templateMoves(n, f).moves : countSteps(q);
      const open = (runs ? f.clues : countMarks(n, f)).includes(0);
      if (!moves.length && runs && (open || (f.digits && digits?.includes(0))))
        return status(
          open
            ? "No run, solid square or short parallel comparison forces a new mark."
            : "All cells are marked. Continue with the digits.",
        );
      if (!moves.length)
        return status(
          f.digits && (digits?.includes(0) || open)
            ? "No further count, color or single is available here."
            : open
              ? "No single count or overlap forces another mark here."
              : "All cells are marked and the puzzle is consistent.",
        );
      const guided = moves.findIndex((m) => tipFor(f, m));
      const layers = runs ? [] : countLayers(n, f.definition, f.clues.length / n);
      const at = (anchor: number) => {
        if (runs) return lineName(n, anchor);
        const { side, start } = layerFor(layers, anchor);
        const i = anchor - start;
        return `${side > n ? "V" : "R"}${Math.floor(i / side) + 1}${side > n ? "," : "C"}${(i % side) + 1}`;
      };
      let index = Math.max(0, guided),
        stage = 0;
      const describe = (m: RunMove) => {
        if (m.proof) {
          const { line, across } = m.proof;
          const focus = across === undefined ? at(line) : at(line) + " → " + at(across);
          const count = m.dark.length + m.light.length;
          return focus + " · " + count + (count === 1 ? " mark" : " marks");
        }
        const labels = m.anchors.map(at);
        if (m.derived) labels.push(m.derived.label);
        const count = m.dark.length + m.light.length;
        return (
          labels.join(" and ") + " · " + (m.place ? "Digit" : count + (count === 1 ? " mark" : " marks"))
        );
      };
      const render = () => {
        const move = moves[index],
          pair = move.shared.length > 0;
        const tip = tipFor(f, move);
        const tones = runs ? [] : move.anchors.map((a) => layerFor(layers, a).tool.tone);
        const color = tones[0] === 2 ? "light" : "dark";
        const nudge =
          move.derived?.nudge ??
          (pair
            ? tones[0] !== tones[1]
              ? "One number counts light cells. Can you express both counts in dark cells?"
              : `Compare the outlined numbers. How many ${color} cells could they share?`
            : `Look at the outlined number. How many more ${color} cells does it need?`);
        const result = (cells: number[], name: string) =>
          cells.length
            ? name + " " + cells.map((i) => `R${Math.floor(i / n) + 1}C${(i % n) + 1}`).join(", ") + ". "
            : "";
        const evidence = stage && runs && move.proof ? runEvidence(n, f, move.proof) : "";
        const explanation = stage ? `<p>${esc(move.reason)}</p>${evidence}` : "";
        const board = runs
          ? runBoard(n, f, move, stage === 2, f.digits ? digits : undefined)
          : countBoard(n, f, move.anchors, move, stage === 2, f.digits ? digits : undefined);
        const reveal =
          stage === 2
            ? `<p><b>${move.place ? result([move.place.cell], "Place " + symbol(move.place.digit) + " at") : result(move.dark, "Shade") + result(move.light, "Mark light")}</b></p>`
            : "";
        host.innerHTML =
          heading(move.derived?.name ?? (pair ? "Overlapping counts" : "Complete a count"), "dismiss") +
          `<div class="lab-body">
       <div class="lab-board ct-hint">${board}
       <small>${pair ? "Stripes show the overlap. " : ""}${runs ? "■" : "●"} Dark · ○ Light${stage === 2 ? " · Green outlines show the move." : ""}</small></div>
       <div class="lab-controls">
       ${moves.length > 1 ? `<label>Available steps<select id="ct-step">${moves.map((m, i) => `<option value="${i}" ${i === index ? "selected" : ""}>${tipFor(f, m) ? "★ " : ""}${describe(m)}</option>`).join("")}</select></label>` : ""}
       ${tip ? `<small>Setter’s nudge</small><p class="ct-nudge">${esc(tip)}</p>` : `<p>${nudge}</p>`}
       ${explanation}${reveal}
       <details><summary>Write a setter nudge</summary><label>Shown when these clues and nearby marks match
       <textarea id="ct-tip" rows="3" maxlength="400" placeholder="Point out where to look…">${esc(tip ?? "")}</textarea></label>
       <small>Only the deduction is verified. Save empty text to remove your nudge.</small>
       <div class="lab-actions"><button id="ct-record" class="btn">Save nudge</button><small role="status" id="ct-saved"></small></div></details></div></div>
       <div class="lab-foot"><small>${stage ? (move.derived ? "Locally proven" : "Locally proven from " + (pair ? "both counts" : "one count")) : "Hint " + (index + 1) + " of " + moves.length}</small>${stage ? '<button class="link" id="ct-prev">Back</button>' : ""}
       <button class="primary" id="ct-advance">${["Explain", "Show move", "Apply move"][stage]}</button></div>`;
        const get = (id: string) => host.querySelector<HTMLElement>("#ct-" + id)!;
        if (moves.length > 1)
          get("step").onchange = (e) => {
            index = +(e.target as HTMLSelectElement).value;
            stage = 0;
            render();
          };
        if (stage)
          get("prev").onclick = () => {
            stage--;
            render();
          };
        get("advance").onclick = () => {
          if (stage === 2) return apply(move);
          stage++;
          render();
        };
        get("record").onclick = () => {
          const text = (get("tip") as HTMLTextAreaElement).value.trim();
          try {
            const saved = save(move, text);
            setTip(f, move, text);
            render();
            host.querySelector("details")!.open = true;
            get("saved").textContent = !saved
              ? "Stored in this tab only. Export your project."
              : text
                ? "Nudge saved."
                : "Nudge removed.";
          } catch (err) {
            get("saved").textContent = (err as Error).message;
          }
        };
      };
      render();
    },
    status,
  );
  return () => tasks.cancel();
}
