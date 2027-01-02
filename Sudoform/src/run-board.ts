import { escapeHtml as esc } from "./icons.js";
import { symbol } from "./model.js";
import { lineName, type RunMove, type RunProof } from "./run-logic.js";
import type { Streams } from "./streams.js";

export function runBoard(
  n: number,
  f: { clues: number[]; runs?: string[] },
  move: RunMove,
  reveal: boolean,
  digits?: number[],
) {
  const depth = Math.max(0, ...(f.runs ?? []).map((s) => s.split(" ").length));
  const margin = depth ? 0.6 * depth + 0.25 : 0.1,
    side = n + margin + 0.1;
  const proof = move.proof;
  const art: string[] = [];
  f.runs?.forEach((clue, i) => {
    if (!clue) return;
    const row = i < n,
      pos = i % n;
    const active = proof?.line === i,
      second = proof?.across === i;
    const x = row ? -margin : pos,
      y = row ? pos : -margin;
    if (active || second)
      art.push(
        `<rect x="${x}" y="${y}" width="${row ? margin : 1}" height="${row ? 1 : margin}" fill="${active ? "#6245ce" : "#17685f"}"/>`,
      );
    clue
      .split(" ")
      .reverse()
      .forEach((s, k) => {
        const distance = -0.4 - 0.6 * k;
        art.push(
          `<text x="${row ? distance : pos + 0.5}" y="${row ? pos + 0.51 : distance}" fill="${active || second ? "white" : "#333445"}" font-size="${s.length > 1 ? 0.44 : 0.55}" font-weight="650">${esc(s)}</text>`,
        );
      });
  });
  f.clues.forEach((v, i) => {
    const row = Math.floor(i / n),
      col = i % n,
      active = move.focus.includes(i);
    const added = reveal ? (move.dark.includes(i) ? 1 : move.light.includes(i) ? 2 : 0) : 0;
    const tone = v || added;
    const color = tone === 1 ? "#17685f" : tone === 2 ? "#f7efdf" : active ? "#e1f0ff" : "white";
    art.push(
      `<g transform="translate(${col} ${row})"><rect width="1" height="1" fill="${color}" stroke="#9b98b2" stroke-width=".025"/>`,
    );
    if (tone === 2)
      art.push(`<circle cx=".5" cy=".5" r=".15" fill="none" stroke="#876737" stroke-width=".055"/>`);
    if (digits?.[i])
      art.push(
        `<text x=".5" y=".54" font-size=".51" paint-order="stroke" stroke="${color}" stroke-width=".09" fill="${tone === 1 ? "white" : "#252334"}">${symbol(digits[i])}</text>`,
      );
    if (active || added)
      art.push(
        `<rect x=".06" y=".06" width=".88" height=".88" fill="none" stroke="${added ? "#18ce80" : tone === 1 ? "#c8d4ff" : "#7058dc"}" stroke-width="${added ? 0.12 : 0.05}"/>`,
      );
    art.push("</g>");
  });
  return `<div class="ct-board"><svg viewBox="${-margin} ${-margin} ${side} ${side}" role="img" aria-label="Shading with the selected step outlined" text-anchor="middle" dominant-baseline="central">${art.join("")}</svg></div>`;
}

export function runEvidence(n: number, f: Streams, proof: RunProof) {
  const { line, across, patterns, count, rejected, target } = proof;
  const strip = (colors: number[]) =>
    `<span class="run-strip" role="img" aria-label="${colors.map((v) => (v === 1 ? "dark" : v === 2 ? "light" : "open")).join(", ")}">${colors.map((v) => `<i class="tone-${v}">${v === 2 ? "○" : v === 3 ? "·" : ""}</i>`).join("")}</span>`;
  const name = (i: number) => `<b>${lineName(n, i)} · ${esc(f.runs[i])}</b>`;
  const pair = across !== undefined;
  const legend =
    (line < n ? "Read left to right." : "Read top to bottom.") +
    (pair
      ? target?.some((row) => row.includes(3))
        ? " Dots can still be either color."
        : ""
      : patterns.length < count
        ? ` Showing ${patterns.length} of ${count}.`
        : "");
  return `<div class="run-evidence${pair ? " parallel" : ""}">${name(line)}${pair ? `<span></span>${name(across)}<span></span>` : ""}
  ${patterns
    .map((word, k) => {
      const first = strip(Array.from({ length: n }, (_, a) => ((word >> a) & 1 ? 1 : 2)));
      if (!target || !rejected) return first;
      return (
        first +
        `<span>→</span>${strip(target[k])}<strong class="${rejected[k] ? "danger" : "lab-ok"}" aria-label="${rejected[k] ? "Impossible" : "Fits"}">${rejected[k] ? "×" : "✓"}</strong>`
      );
    })
    .join("")}</div><small>${legend}</small>`;
}
