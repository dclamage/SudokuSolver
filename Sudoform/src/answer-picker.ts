import type { Search } from "./engine.js";
import type { AnswerSelection } from "./answer-groups.js";
import { answerParts, type AnswerOptions as Groups } from "./answer-scope.js";
import { escapeHtml as esc } from "./icons.js";
import { normalizeRegions } from "./region-plan.js";

const layerCount = (groups: Groups) => groups.filter((g) => !g.parts).length;
const named = (groups: Groups, id?: string) => groups.find((g) => g.id === id && g.parts);

// One tap switches between the two common projections. With more layers
// the buttons select a subset. All is also the fallback after removing a layer.
export function selection(groups: Groups, saved?: string[]) {
  if (!saved?.length) return;
  if (saved.length === 1 && named(groups, saved[0])) return saved;
  if (saved.length >= layerCount(groups) || saved.some((id) => named(groups, id))) return;
  const ids = groups.filter((g) => saved.includes(g.id)).map((g) => g.id);
  if (ids.length === saved.length) return ids;
}

export function toggleGroup(groups: Groups, current: string[] | undefined, id: string) {
  if (id === "all") return;
  if (named(groups, id)) return current?.includes(id) ? undefined : [id];
  if (named(groups, current?.[0])) current = undefined;
  if (current?.includes(id))
    return selection(
      groups,
      current.filter((k) => k !== id),
    );
  return selection(groups, layerCount(groups) > 2 && current ? [...current, id] : [id]);
}

export function groupLabel(groups: Groups, ids?: string[]) {
  return ids
    ? groups
        .filter((g) => ids.includes(g.id))
        .map((g) => g.label)
        .join(" + ")
    : "All layers";
}

export function answerUnit(groups: Groups, ids?: string[], plural = true) {
  if (!ids) return "solution" + (plural ? "s" : "");
  if (named(groups, ids[0])) return plural ? "patterns" : "pattern";
  const names: Record<string, string> = {
    digits: "digit grid",
    layout: groups.some((g) => g.label === "Stars") ? "star pattern" : "layout",
    route: "route",
    exterior: "outside assignment",
    regions: "partition",
  };
  return (ids.length === 1 ? names[ids[0]] : "combination") + (plural ? "s" : "");
}

export function countNote(groups: Groups, ids?: string[]) {
  if (!ids) return "";
  const scope = named(groups, ids[0]);
  if (scope)
    return (
      "Count each pattern at " + scope.length + (scope.length === 1 ? " position" : " positions") + " once."
    );
  return ids.length === 1
    ? "Each " + answerUnit(groups, ids, false) + " counts once."
    : "Count distinct combinations of " + groupLabel(groups, ids).toLowerCase() + ".";
}

// A pair of different projected samples proves multiplicity immediately.
// Equal samples prove uniqueness only when the joint list is exhaustive.
export function knownMultiplicity(groups: Groups, ids: AnswerSelection, result: Search) {
  if (!result.count) return "No solution";
  if (result.count === 1 && !result.capped) return "Unique";
  const parts = ids.length === 1 && typeof ids[0] === "string" ? answerParts(groups, [ids[0]])! : ids;
  let start = 0;
  for (const group of groups) {
    if (group.parts) continue;
    const part = parts.find((p) => (typeof p === "string" ? p : p.group) === group.id);
    if (part) {
      const key = (sample: number[]) => {
        if (typeof part !== "string") return part.positions.map((i) => sample[start + i]).join();
        const values = sample.slice(start, start + group.length);
        return (group.id === "regions" ? normalizeRegions(values) : values).join();
      };
      if (new Set(result.samples.map(key)).size > 1) return "Multiple";
    }
    start += group.length;
  }
  if (!result.capped && result.samples.length === result.count) return "Unique";
}

export function groupStatusLabel(groups: Groups, ids: string[] | undefined, status: string) {
  if (!ids) return "";
  return status === "Unique" || status === "Multiple"
    ? status + " " + answerUnit(groups, ids, status === "Multiple")
    : status;
}

export function answerPicker(
  groups: Groups,
  ids: string[] | undefined,
  status: string,
  editable = false,
  showEmpty = false,
) {
  const edit = editable ? '<button class="link" data-do="answer-groups">Answer groups</button>' : "";
  if (groups.length < 2) return showEmpty ? edit : "";
  const options = [{ id: "all", label: "All" }, ...groups.filter((g) => g.parts || layerCount(groups) > 1)];
  const option = ({ id, label }: (typeof options)[number]) =>
    `<button type="button" data-do="count-group:${id}" aria-pressed="${ids ? ids.includes(id) : id === "all"}">${esc(label)}</button>`;
  return `<div class="answer-picker">
    <div class="spread">${editable ? '<button class="link" data-do="answer-groups" title="Create or edit answer groups" aria-label="Answer groups">Count distinct ▾</button>' : "<strong>Count distinct</strong>"}<span id="group-status" role="status">${groupStatusLabel(groups, ids, status)}</span></div>
    <div class="answer-buttons" role="group" aria-label="Count distinct">${options.map(option).join("")}</div>
    ${ids ? `<small>${countNote(groups, ids)} All rules still apply.</small>` : layerCount(groups) > 2 ? "<small>Choose one or more layers to count together.</small>" : ""}
  </div>`;
}
