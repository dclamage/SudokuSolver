import { size, type Rule } from "./rules.js";

// Each house already has its own all-different rule. On a larger
// alphabet the common set can be unknown, even in a finished design.
export function sharedDigits(houses: number[][]): Rule {
  const length = houses[0]?.length;
  if (!length || houses.length < 2 || length > 16 || houses.some((h) => h.length !== length))
    throw Error("Choose at least two houses of the same size.");
  const cells = [...new Set(houses.flat())];
  return {
    cells,
    filter(b) {
      let possible = 65535,
        required = 0;
      for (let k = 0; k < houses.length; k++) {
        const h = houses[k];
        let union = 0;
        for (let j = 0; j < length; j++) {
          const m = b[h[j]];
          if (!m) return false;
          if (!(m & (m - 1))) required |= m;
          union |= m;
        }
        possible &= union;
      }
      if (size[required] > length || size[possible] < length || required & ~possible) return false;
      if (size[required] === length) possible = required;
      if (size[possible] === length) required = possible;
      for (let k = 0; k < houses.length; k++) {
        const h = houses[k];
        let once = 0,
          twice = 0;
        for (let j = 0; j < length; j++) {
          const m = (b[h[j]] &= possible);
          if (!m) return false;
          twice |= once & m;
          once |= m;
        }
        if (required & ~once) return false;
        const singles = required & ~twice;
        if (!singles) continue;
        for (let j = 0; j < length; j++) {
          const only = b[h[j]] & singles;
          if (only & (only - 1)) return false;
          if (only) b[h[j]] = only;
        }
      }
      return true;
    },
  };
}
