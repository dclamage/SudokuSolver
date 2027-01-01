import type { ElementSpec } from "./model.js";
import { digit, low, size } from "./rules.js";

// When any digit renaming is valid and this line is a complete house,
// every permutation occurs equally often. One representative of each
// normalized solution proves a disjoint set of n! answers.
export function linePermutations(e: ElementSpec, samples: number[][]) {
  const n = e.cells.length;
  if (!samples.length || !["xsum", "sandwich", "sky", "hiddenSky"].includes(e.kind)) return;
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
  if (e.kind === "hiddenSky") {
    // The prefix is sorted. Choose k other digits for it, excluding
    // prefixes in which every height is below the target. Permute the tail.
    for (let d = 1; d < n; d++) {
      let all = 1, lower = 1;
      for (let k = 1; k < n; k++) {
        all = all * (n - k) / k;
        lower = lower * (d - k) / k;
        counts[d] += (all - lower) * factorial[n - 1 - k];
      }
    }
  } else if (e.kind === "sky") {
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

// A relabeling assigns a digit to each original label. Labels with the
// same multiplicity contribute identically, so the state only records how
// many of each multiplicity have been assigned so far. For example, on
// 2,2,4,7 we need one doubled label and two single labels. The other
// labels are still free to permute elsewhere on the grid.
export function sumPermutations(cells: number[], free: number, samples: number[][], counts: Uint32Array) {
  const labels: number[] = [];
  for (let m = free; m; m &= m - 1) labels.push(digit(low(m)));
  const cache = new Map<string, Uint16Array>();
  const seen = new Set<string>();
  const weights = new Uint16Array(17);
  const width = counts.length;
  let budget = 65536;
  for (const sample of samples) {
    weights.fill(0);
    let fixed = 0;
    for (const i of cells) {
      const d = sample[i];
      if (free & (1 << (d - 1))) weights[d]++;
      else fixed += d;
    }
    const values = labels.map((d) => weights[d]).sort((a, b) => a - b);
    const key = values.join();
    const signature = fixed + ":" + key;
    if (seen.has(signature)) continue;
    seen.add(signature);
    let ways = cache.get(key);
    if (!ways) {
      const classes: { weight: number; count: number; stride: number }[] = [];
      let states = 1,
        unused = 1;
      for (let j = 0; j < values.length;) {
        const weight = values[j];
        let k = j + 1;
        while (k < values.length && values[k] === weight) k++;
        if (!weight) {
          for (let r = 2; r <= k; r++) unused *= r;
        } else {
          classes.push({ weight, count: k - j, stride: states });
          states *= k - j + 1;
        }
        j = k;
      }
      // Leave oversized histograms to the bounded individual probes.
      if (states * width > budget) continue;
      budget -= states * width;
      const dp = new Uint16Array(states * width);
      dp[0] = Math.min(512, unused);
      for (const d of labels) {
        for (let state = states - 2; state >= 0; state--) {
          for (const { weight, count, stride } of classes) {
            const left = count - (Math.floor(state / stride) % (count + 1));
            if (!left) continue;
            const extra = weight * d;
            const next = (state + stride) * width + extra;
            for (let s = 0; s < width - extra; s++) {
              const v = dp[state * width + s];
              if (v) dp[next + s] = Math.min(512, dp[next + s] + left * v);
            }
          }
        }
      }
      ways = dp.slice((states - 1) * width);
      cache.set(key, ways);
    }
    // The samples can belong to the same orbit. Only the largest lower
    // bound for a given total is guaranteed, never the sum of the bounds.
    for (let i = 0; i < width - fixed; i++) counts[i + fixed] = Math.max(counts[i + fixed], ways[i]);
  }
}
