import { letter, valueCheck, type Linked } from "./linked.js";
import { symbol } from "./model.js";

export const arrowInk = "#878496";
export function matchingArrows(spec: Linked) {
  return spec.inputs.length >= 2 && spec.checks === valueCheck(spec.inputs.length, "matchSums");
}

// Adding a circle creates a shaft. Keep drawn shafts when reducing the
// count so that an accidental erase never destroys a second drawing.
export function resizeArrows(spec: Linked, paths: number[][]) {
  const count = Math.min(25, Math.max(1, paths[0].length));
  while (paths.length <= count) {
    paths.push([]);
    spec.inputs.push({ read: "digit", shape: "arrow", color: arrowInk, indices: [] });
  }
  while (paths.length > count + 1 && !paths.at(-1)!.length) {
    paths.pop();
    spec.inputs.pop();
  }
  spec.checks = valueCheck(paths.length, "matchSums");
}

export function arrowSample(sample: string, n: number) {
  const [circles, ...paths] = sample
    .trim()
    .toUpperCase()
    .split(/[\s|,]+/);
  const sums = paths.map((path, i) => {
    if (path.includes(".")) return letter(i + 1) + " · ?";
    const sum = [...path].reduce((s, d) => s + parseInt(d, 17), 0);
    const value = sum > n ? sum + " (too high)" : symbol(sum);
    return letter(i + 1) + " · " + [...path].join(" + ") + " = " + value;
  });
  return ["Circles · " + [...circles].join(" "), ...sums].join("\n");
}
