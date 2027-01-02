// Each label stands for the value of its representative cell. Two
// different labels can merge. Only explicit inequalities separate them.
export interface LabelState {
  root: number[];
  // Local names introduced by a proof, keyed by the original source cell.
  aliases?: Record<number,string>;
  apart: Uint32Array;
  // A canonical key for bypass search, shared through ordinary digit steps.
  key: string;
}

export interface LabelClaim {
  source: number;
  targets: number[];
  same: boolean;
  name: string;
}

function separate(apart: Uint32Array, stride: number, a: number, b: number) {
  if (a === b) throw Error("A label cannot occur twice in the same house.");
  apart[a * stride + (b >>> 5)] |= 1 << (b & 31);
  apart[b * stride + (a >>> 5)] |= 1 << (a & 31);
}

export function different(state: LabelState, a: number, b: number) {
  return !!(state.apart[a * Math.ceil(state.root.length / 32) + (b >>> 5)] & (1 << (b & 31)));
}

function state(root: number[], apart: Uint32Array): LabelState {
  // Include only representative rows. Non-root rows may hold obsolete
  // bits after different orders of unions and must not affect equality.
  const stride = Math.ceil(root.length / 32);
  let key = String.fromCharCode(...root);
  for (let i = 0; i < root.length; i++) {
    if (i !== root[i]) continue;
    for (let j = i * stride; j < (i + 1) * stride; j++) {
      const word = apart[j];
      if (word) key += String.fromCharCode(j, word & 65535, word >>> 16);
    }
  }
  return { root, apart, key };
}

export function initialLabels(root: number[], houses: number[][]) {
  const stride = Math.ceil(root.length / 32);
  const apart = new Uint32Array(root.length * stride);
  for (const cells of houses)
    for (let i = 0; i < cells.length; i++)
      for (let j = 0; j < i; j++) separate(apart, stride, root[cells[i]], root[cells[j]]);
  return state(root, apart);
}

export function learnLabel(prev: LabelState, claim: LabelClaim, introduce = false): LabelState {
  const root = prev.root.slice(),
    apart = prev.apart.slice();
  const stride = Math.ceil(root.length / 32);
  for (const target of claim.targets) {
    const a = root[claim.source],
      b = root[target];
    if (!claim.same) {
      separate(apart, stride, a, b);
      continue;
    }
    if (a === b) continue;
    if (different({ root, apart, key: "" }, a, b)) throw Error("These labels must be different.");
    const first = Math.min(a, b),
      last = Math.max(a, b);
    for (let i = 0; i < root.length; i++) {
      if (root[i] === last) root[i] = first;
      if (root[i] !== i) continue;
      const slot = i * stride + (last >>> 5),
        bit = 1 << (last & 31);
      if (apart[slot] & bit) {
        apart[slot] &= ~bit;
        separate(apart, stride, first, i);
      }
    }
  }
  const next:LabelState=state(root,apart);
  if(introduce) next.aliases={...prev.aliases,[claim.source]:claim.name};
  else if(prev.aliases) next.aliases=prev.aliases;
  return next;
}

export function labelKnown(labels: LabelState | undefined, masks: number[], claim: LabelClaim) {
  if (!labels) {
    const mask=masks[claim.source];
    return !!mask && claim.same && !(mask & (mask-1)) && claim.targets.every(i=>masks[i]===mask);
  }
  const a = labels.root[claim.source];
  return claim.targets.every((i) => {
    const b = labels.root[i];
    const x = masks[claim.source],
      y = masks[i];
    if (!x || !y) return false;
    return claim.same ? a === b || (x === y && !(x & (x - 1))) : different(labels, a, b) || !(x & y);
  });
}
