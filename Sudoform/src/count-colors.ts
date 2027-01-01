import { symbol } from "./model.js";
import { digitColors, linkDescription, type Template, type DigitColors } from "./puzzle-types.js";

export const colorPresets = ["Any", "Odd", "Even", "Low", "High"] as const;
export type ColorPreset = (typeof colorPresets)[number];

export function presetColors(n: number, preset: ColorPreset): DigitColors {
  const digits = Array.from({ length: n }, (_, i) => i + 1);
  const dark = digits.filter(
    (d) =>
      preset === "Any" ||
      (preset === "Odd"
        ? d % 2 === 1
        : preset === "Even"
          ? d % 2 === 0
          : preset === "Low"
            ? d <= n >> 1
            : d > Math.ceil(n / 2)),
  );
  return { dark, light: preset === "Any" ? digits : digits.filter((v) => !dark.includes(v)) };
}

// Flip one permission. If that would leave a digit without a color, move
// it to the other color rather than creating a transient impossible state.
export function toggleColor(n: number, allowed: Template["allowed"], color: keyof DigitColors, d: number) {
  const groups = digitColors(n, allowed);
  const other = color === "dark" ? "light" : "dark";
  const next = { ...groups };
  const add = (row: keyof DigitColors) => [...groups[row], d].sort((a, b) => a - b);
  if (groups[color].includes(d)) {
    if (groups[color].length === 1) throw Error("Keep at least one digit in each color.");
    next[color] = groups[color].filter((v) => v !== d);
    if (!groups[other].includes(d)) next[other] = add(other);
  } else next[color] = add(color);
  return next;
}

export function colorControls(
  host: HTMLElement,
  n: number,
  f: Template,
  change: (next: DigitColors) => void,
) {
  const row = (
    color: keyof DigitColors,
  ) => `<div class="ct-color-row" role="group" aria-label="Allowed on ${color} cells">
    <b>${color === "dark" ? "● Dark" : "○ Light"}</b><div>${Array.from({ length: n }, (_, i) => `<button type="button" data-tone="${color}" data-digit="${i + 1}" aria-label="Allow ${symbol(i + 1)} on ${color} cells">${symbol(i + 1)}</button>`).join("")}</div>
    </div>`;
  host.innerHTML = `<details class="ct-links"><summary>Digit colors</summary>
    <div class="ct-presets" aria-label="Dark digits">${colorPresets.map((name) => `<button type="button" data-preset="${name}">${name}</button>`).join("")}</div>
    <small>Choose a dark set above or select the allowed digits for each color. A digit may have both colors.</small>
    ${row("dark")}${row("light")}
    <small role="alert" class="danger"></small></details><small role="status"></small>`;
  const message = host.querySelector<HTMLElement>("[role=alert]")!;
  function draw() {
    const colors = digitColors(n, f.allowed);
    host.querySelector<HTMLElement>("[role=status]")!.textContent = linkDescription(n, f.allowed);
    for (const b of host.querySelectorAll<HTMLButtonElement>("[data-tone]")) {
      b.setAttribute(
        "aria-pressed",
        String(colors[b.dataset.tone as keyof DigitColors].includes(+b.dataset.digit!)),
      );
    }
    for (const b of host.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
      const p = presetColors(n, b.dataset.preset as ColorPreset);
      const same = (row: keyof DigitColors) =>
        p[row].length === colors[row].length && p[row].every((d) => colors[row].includes(d));
      b.setAttribute("aria-pressed", String(same("dark") && same("light")));
    }
    message.textContent = "";
  }
  host.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    try {
      if (b.dataset.preset && b.getAttribute("aria-pressed") === "true") return;
      change(
        b.dataset.preset
          ? presetColors(n, b.dataset.preset as ColorPreset)
          : toggleColor(n, f.allowed, b.dataset.tone as keyof DigitColors, +b.dataset.digit!),
      );
      draw();
    } catch (err) {
      message.textContent = (err as Error).message;
    }
  };
  draw();
  return draw;
}
