import type { ElementSpec } from "./model.js";
import { digit, low, size } from "./rules.js";

// When any digit renaming is valid and this line is a complete house,
// every permutation occurs equally often. One representative of each
// normalized solution proves a disjoint set of n! answers.
export function linePermutations(e: ElementSpec, samples: number[][]) {
  const n = e.cells.length;
  if (!samples.length || !["xsum", "sandwich", "sky"].includes(e.kind)) return;
  const classes = new Set<string>(),
    rename = new Uint8Array(n + 1);
  for (const sample of samples) {
    for (let i = 0; i < n; i++) rename[sample[e.cells[i]]] = i + 1;
    let key = "";
    for (let i = 0; i < sample.length; i++) key += String.fromCharCode(64 + rename[sample[i]]);
    classes.add(key);
  }
  const counts = new Float64Array(n * n + 1),
    factorial = new Float64Array(n + 1);
  factorial[0] = 1;
  for (let i = 1; i <= n; i++) factorial[i] = i * factorial[i - 1];
  if (e.kind === "sky") {
    // Inserting a new smallest digit adds a visible building only
    // at the very front. The other i-1 insertion points preserve the count.
    counts[0] = 1;
    for (let i = 1; i <= n; i++)
      for (let k = i; k >= 0; k--) counts[k] = (i - 1) * counts[k] + (k ? counts[k - 1] : 0);
  } else {
    const sandwich = e.kind === "sandwich";
    const width = sandwich ? n - 2 : n,
      limit = 1 << width;
    const sum = new Uint16Array(limit);
    for (let mask = 0; mask < limit; mask++) {
      const k = size[mask];
      if (mask) sum[mask] = sum[mask & (mask - 1)] + digit(low(mask)) + Number(sandwich);
      if (sandwich) {
        // Order the interior, then insert the block in either direction.
        counts[sum[mask]] += 2 * factorial[k] * factorial[n - 1 - k];
      } else if (k && mask & (1 << (k - 1))) {
        // A prefix of k positions must start with k.
        counts[sum[mask]] += factorial[k - 1] * factorial[n - k];
      }
    }
  }
  // These are lower bounds. Avoid large imprecise products when the
  // caller only needs to distinguish small counts from the display cap.
  const rows = [];
  for (let value = 0; value < counts.length; value++)
    if (counts[value]) {
      rows.push({ value, count: Math.min(512, counts[value] * classes.size), exact: false });
    }
  return { complete: true, rows };
}
