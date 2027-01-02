import { type Puzzle, range, symbol } from "./model.js";
import type { Move, Position } from "./logic.js";
import { digitList } from "./color-facts.js";
import { extraGroupings, groupChoices, groupLinks, readGroups, viewedGrouping } from "./group-options.js";
import { escapeHtml as esc } from "./icons.js";

export function groupPicker(p: Puzzle, s: Position, selected?: string) {
  const choices = groupChoices(p.n);
  for (const key of extraGroupings(p, s, selected))
    if (!choices.some((c) => c.key === key)) choices.push(readGroups(p.n, key));
  const custom = selected && choices.find((c) => c.key === selected && c.kind === "custom");
  const digits = range(p.n)
    .map((d) => symbol(d + 1))
    .join("");
  const groups = choices.map(
    ({ title, key }) =>
      `<button type="button" class="btn" data-do="use-groups:${esc(key)}" aria-pressed="${key === selected}"><b>${esc(title)}</b><span>${esc(key)}</span></button>`,
  );
  return `<div class="stack"><p class="help">Choose a way to group digits. Look for links, shared possibilities and counts in complete houses.</p>
    <div class="logic-partitions">${groups.join("")}</div>
    <label>My groups · Use each of ${digits} once
      <span class="flex"><input id="logical-groups" type="text" placeholder="${choices[1].key}" maxlength="64" value="${custom ? esc(custom.key) : ""}" autocomplete="off" spellcheck="false">
      <button type="button" class="primary" id="use-groups" data-do="use-groups">Find steps</button></span>
    </label><small>Use a slash between groups. Learned links stay in this walkthrough. Writing a hint saves its grouping.</small>
    <button class="link" type="button" data-do="use-groups:auto">Automatic · Follow clues and hints</button></div>`;
}

export const tint = (i: number) => `hsl(${(169 + 137.5 * i) % 360} 69% 85%)`;

export function groupLegend(n: number, s: Position, m?: Move, selected?: string) {
  const key = viewedGrouping(n, s, m, selected);
  const links = groupLinks(s, key);
  if (!key)
    return links?.some((sides) =>
      sides.some((cells) => cells.some((i) => s.masks[i] & 0x5555 && s.masks[i] & 0xaaaa)),
    )
      ? "<small>+₁ and −₁ are opposite parities. Compare signs only within the same numbered group.</small>"
      : "";
  const { groups } = readGroups(n, key);
  const tags = groups.map(
    (g, i) => `<span style="background:${tint(i)}">${esc(g.short)} · ${digitList(g.mask)}</span>`,
  );
  const sign = links?.some((sides) => sides[1].length)
    ? "Matching signs share a group. Opposite signs differ. Compare signs only with the same subscript."
    : links?.length
      ? "Matching plus signs with the same subscript share a group."
      : "";
  return `<div class="group-legend">${tags.join("")}</div>${sign ? `<small>${sign}</small>` : ""}`;
}
