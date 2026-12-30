// A cut is the number of cells before a dot, independent of grid coordinates.
export function validateCuts(cuts: number[], length: number, required = false) {
  if (!Array.isArray(cuts) || (required && !cuts.length))
    throw Error("Place at least one dot between cells.");
  for (let i = 0; i < cuts.length; i++)
    if (!Number.isInteger(cuts[i]) || cuts[i] <= (cuts[i - 1] ?? 0) || cuts[i] >= length)
      throw Error("Place each dot in a different gap along the line.");
}

export function splitAt<T>(items: T[], cuts: number[]): T[][] {
  return [...cuts, items.length].map((end, i) => items.slice(cuts[i - 1] ?? 0, end));
}

export function regionCuts(cells: number[], regions: number[]) {
  return cells.flatMap((cell, i) => (i && regions[cell] !== regions[cells[i - 1]] ? [i] : []));
}

export function toggleCut(cuts: number[], index: number) {
  return cuts.includes(index) ? cuts.filter((c) => c !== index) : [...cuts, index].sort((a, b) => a - b);
}

export function marked(text: string, cuts: number[]) {
  return splitAt([...text], cuts)
    .map((s) => s.join(""))
    .join("|");
}

export function parseLine(raw: string) {
  const text = raw.toUpperCase().replace(/[\s,]/g, "");
  const cells = text.replaceAll("|", "");
  const cuts: number[] = [];
  for (let i = 0; i < text.length; i++) if (text[i] === "|") cuts.push(i - cuts.length);
  validateCuts(cuts, cells.length);
  return { text, cells, cuts };
}
