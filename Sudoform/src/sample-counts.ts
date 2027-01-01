// Call only for an exhaustive list of full answers. Projected solutions
// may have more than one witness and need separate support checks.
export function sampleCounts(samples: number[][], cells: number, cap: number) {
  const masks = new Array<number>(cells).fill(0);
  const frequency = new Array<number>(cells * 16).fill(0);
  for (const sample of samples) {
    for (let i = 0; i < cells; i++) {
      const d = sample[i] - 1;
      masks[i] |= 1 << d;
      const index = i * 16 + d;
      if (frequency[index] < cap) frequency[index]++;
    }
  }
  return { masks, frequency };
}
