import type { Search } from "./engine.js";
import type { puzzleGroups } from "./answer-groups.js";
import { normalizeRegions } from "./region-plan.js";

type Groups = ReturnType<typeof puzzleGroups>;

// One tap switches between the two common projections. With more layers
// the buttons select a subset. All is also the fallback after removing a layer.
export function selection(groups: Groups, saved?: string[]) {
  if (!saved?.length || saved.length >= groups.length) return;
  const ids = groups.filter((g) => saved.includes(g.id)).map((g) => g.id);
  if (ids.length === saved.length) return ids;
}

export function toggleGroup(groups: Groups, current: string[] | undefined, id: string) {
  if (id === "all") return;
  if (current?.includes(id))
    return selection(
      groups,
      current.filter((k) => k !== id),
    );
  return selection(groups, groups.length > 2 && current ? [...current, id] : [id]);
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
  return ids.length === 1
    ? "Each " + answerUnit(groups, ids, false) + " counts once."
    : "Count distinct combinations of " + groupLabel(groups, ids).toLowerCase() + ".";
}

// A pair of different projected samples proves multiplicity immediately.
// Equal samples prove uniqueness only when the joint list is exhaustive.
export function knownMultiplicity(groups: Groups, ids: string[], result: Search) {
  if (!result.count) return "No solution";
  if (result.count === 1 && !result.capped) return "Unique";
  let start = 0;
  for (const group of groups) {
    if (ids.includes(group.id)) {
      const key = (sample: number[]) => {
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

export function answerPicker(groups: Groups, ids: string[] | undefined, status: string) {
  if (groups.length < 2) return "";
  const options = [{ id: "all", label: "All" }, ...groups];
  const option = ({ id, label }: (typeof options)[number]) =>
    `<button type="button" data-do="count-group:${id}" aria-pressed="${ids ? ids.includes(id) : id === "all"}">${label}</button>`;
  return `<div class="answer-picker">
    <div class="spread"><strong>Count distinct</strong><span id="group-status" role="status">${groupStatusLabel(groups, ids, status)}</span></div>
    <div class="answer-buttons" role="group" aria-label="Count distinct">${options.map(option).join("")}</div>
    ${ids ? `<small>${countNote(groups, ids)} All rules still apply.</small>` : groups.length > 2 ? "<small>Choose one or more layers to count together.</small>" : ""}
  </div>`;
}
