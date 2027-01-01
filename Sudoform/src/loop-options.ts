import { sameClue } from "./arrow-survey.js";
import { arrowGlyph } from "./yajilin.js";
import type { Tally } from "./edit-outcomes.js";
import type { LoopClue, LoopOption, LoopSurvey } from "./loop-survey.js";

export function loopClueName(clue: LoopClue) {
  if (typeof clue === "object") return clue.count + arrowGlyph[clue.direction];
  if (clue === "block") return "Block";
  return clue === "erase"
    ? "Erase"
    : clue === "white"
      ? "○ White"
      : clue === "black"
        ? "● Black"
        : String(clue);
}

export function loopCount(total?: Tally) {
  return !total ? "…" : total.capped ? ">" + total.count : total.count === 1 ? "Unique" : String(total.count);
}

export function loopMarker(o: LoopOption, goals: boolean) {
  if (!o.total || (goals && o.total.count && o.intended === undefined)) return "…";
  if (!o.total.count) return "";
  if (o.intended === false) return "×";
  return o.total.count === 1 && !o.total.capped ? "1" : "+";
}

export function canApply(o: LoopOption, goals: boolean) {
  return !!o.total?.count && (!goals || !!o.intended);
}

export function optionText(o: LoopOption, goals: boolean) {
  const label = loopCount(o.total);
  const extra =
    !goals || !o.total?.count
      ? ""
      : o.intended === false
        ? " · conflicts with intentions"
        : o.intended
          ? " · fits intentions"
          : " · intentions pending";
  return (
    loopClueName(o.clue) +
    " · " +
    label +
    (label === "Unique" ? " solution" : " solutions") +
    (o.disjoint && o.total?.count ? " · all new" : "") +
    extra
  );
}

export function loopChoices(report: LoopSurvey, current: LoopClue) {
  return report.options
    .map((o, i) => {
      const isCurrent = sameClue(current, o.clue);
      const conflict = report.goals && !!o.total?.count && o.intended === false;
      const pending = report.goals && !!o.total?.count && o.intended === undefined;
      const title = optionText(o, report.goals);
      return `<button data-loop-choice="${i}" class="btn ${loopMarker(o, report.goals) === "1" ? "unique" : ""}" aria-pressed="${isCurrent}" title="${title}" aria-label="${title}" ${isCurrent || !canApply(o, report.goals) ? "disabled" : ""}>${loopClueName(o.clue)}<small>${loopCount(o.total)}${conflict ? " ×" : pending ? " …" : ""}</small></button>`;
    })
    .join("");
}
