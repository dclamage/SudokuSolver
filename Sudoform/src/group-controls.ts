import { type Puzzle, range, symbol } from "./model.js";
import type { Move, Position } from "./logic.js";
import { digitList, colorGroups } from "./color-facts.js";
import { bit } from "./rules.js";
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

function intersectionTable(n: number, keys: string[]) {
  const groups = keys.map((key) => colorGroups(n, "custom", key));
  const [rows, cols] = groups;
  if (groups.length === 1) return "";
  if (groups.length === 2) {
    const header = cols.map((c) => `<th scope="col">${digitList(c.mask)}</th>`).join("");
    const body = rows
      .map(
        (r) =>
          `<tr><th scope="row">${digitList(r.mask)}</th>${cols
            .map((c) => `<td>${digitList(r.mask & c.mask) || "·"}</td>`)
            .join("")}</tr>`,
      )
      .join("");
    return `<div class="logic-cross"><table><caption>At most one digit fits both groups</caption>
      <thead><tr><td>∩</td>${header}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  const header = range(n)
    .map((i) => `<th scope="col">${symbol(i + 1)}</th>`)
    .join("");
  const body = groups
    .map(
      (partition, i) =>
        `<tr><th scope="row">${esc(keys[i])}</th>${range(n)
          .map((j) => `<td>${partition.findIndex((g) => g.mask & bit(j + 1)) + 1}</td>`)
          .join("")}</tr>`,
    )
    .join("");
  return `<div class="logic-cross"><table><caption>Each digit has a different column of group numbers</caption>
    <thead><tr><td>Digit</td>${header}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function groupLegend(n: number, s: Position, m?: Move, selected?: string) {
  if (m?.partitions) return intersectionTable(n, m.partitions);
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
