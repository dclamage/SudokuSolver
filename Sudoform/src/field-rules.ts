import { streamRules } from "./streams.js";
import { aqreRules } from "./aqre.js";
import { mineRules } from "./mines.js";
import { inventoryRule } from "./inventory.js";
import { sightRule, separateDark } from "./sight-lines.js";
import { kurottoRule, kurottoOverlap, circleBase } from "./kurotto.js";
import { nurikabeRule } from "./nurikabe.js";
import { tapaBase, tapaRule } from "./tapa.js";
import { starStrip } from "./star-lines.js";
import { starPacking } from "./star-packing.js";
import { litsRule } from "./lits.js";
import { numberColors, type Field } from "./fields.js";
import { type Puzzle, enabled, geometry, groups, range } from "./model.js";
import { type Board, type Rule, bit, size } from "./rules.js";
import { shadeArea } from "./shading.js";
import { countScopes, digitColors, fixedLayer, type Template } from "./puzzle-types.js";

export function quota(b: Board, cells: number[], count: number) {
  let free = 0;
  for (const i of cells) {
    if (b[i] === 1) count--;
    else if (b[i] === 3) free++;
  }
  if (count < 0 || count > free) return false;
  if (!count || count === free) for (const i of cells) if (b[i] === 3) b[i] = count ? 1 : 2;
  return true;
}

function stars(p: Puzzle, f: Field & { kind: "stars" }, offset: number): Rule[] {
  const { n } = p;
  const areas = geometry(p, false).slice(0, (f.regions && !p.chaos ? 3 : 2) * n);
  if (n >= 8 && f.count >= 2) {
    const packing = starPacking(n, f.count, offset);
    const rules: Rule[] = [];
    for (let i = 0; i < 2 * n; i++)
      if ((i + 1) % n) rules.push(starStrip(areas[i], areas[i + 1], f.count, offset));
    return rules.concat(
      areas.slice(2 * n).map((area): Rule => {
        if (area.length <= 32) return packing(area);
        const cells = area.map((i) => i + offset);
        return { cells, filter: (b) => quota(b, cells, f.count) };
      }),
    );
  }
  const rules: Rule[] = areas.map((area) => {
    const cells = area.map((i) => i + offset);
    return { cells, filter: (b) => quota(b, cells, f.count) };
  });
  // Each 2×2 block contains at most one star, covering all eight directions.
  for (let i = offset; i < offset + n * n - n; i++) {
    if (i % n === n - 1) continue;
    const cells = [i, i + 1, i + n, i + n + 1];
    rules.push({
      cells,
      filter(b) {
        let star = -1;
        for (const j of cells)
          if (b[j] === 1) {
            if (star !== -1) return false;
            star = j;
          }
        if (star >= 0) for (const j of cells) if (j !== star) b[j] = 2;
        return true;
      },
    });
  }
  return rules;
}

function snake(p: Puzzle, f: Field & { kind: "snake" }, offset: number): Rule {
  const { n } = p,
    count = n * n,
    all = range(count),
    length = count - f.sizes.reduce((a, b) => a + b, 0);
  const adj = all.map((i) =>
    [i - n, i - 1, i + 1, i + n].filter((j) => j >= 0 && j < count && Math.abs((j % n) - (i % n)) <= 1),
  );
  const inventory = new Int16Array(n + 1),
    totals = new Int16Array(n + 1);
  for (const k of f.sizes) {
    inventory[k]++;
    for (let d = 1; d <= k; d++) totals[d]++;
  }
  const largest = Math.max(...f.sizes);
  const h = enabled(p),
    knownTotals = h.rows || h.columns || h.regions;
  const path = shadeArea(n, all, { clues: all.map(() => 0), connected: 1, noSquare: 1 });
  const used = new Uint8Array(count),
    queue = new Uint16Array(count),
    ends = new Uint8Array(count);
  const completed = new Int16Array(n + 1),
    grow = new Uint8Array(count);

  function checkPath(m: Board) {
    if (!quota(m, all, length) || !path.filter(m)) return false;
    ends.fill(0);
    let endCount = 0;
    for (const i of all) {
      if (m[i] === 2) continue;
      let fixed = 0,
        available = 0;
      for (const j of adj[i]) {
        if (m[j] === 1) fixed++;
        if (m[j] & 1) available++;
      }
      if (m[i] === 3) {
        if (!available || fixed > 2) m[i] = 2;
        continue;
      }
      ends[i] = +(f.clues[i] === 3 || available === 1);
      endCount += ends[i];
      if (!available || fixed > 2 - ends[i] || endCount > 2) return false;
    }
    for (const i of all) {
      if (!(m[i] & 1)) continue;
      let fixed = 0,
        available = 0;
      for (const j of adj[i]) {
        if (m[j] === 1) fixed++;
        if (m[j] & 1) available++;
      }
      if (m[i] === 3) {
        if (endCount === 2 && available < 2) m[i] = 2;
        continue;
      }
      const max = 2 - ends[i],
        min = ends[i] || endCount < 2 ? 1 : 2;
      if (fixed > max || available < min) return false;
      if (max === fixed || min === available)
        for (const j of adj[i]) if (m[j] === 3) m[j] = max === fixed ? 2 : 1;
    }
    // Membership determines the edges. Even a small sealed cycle is illegal.
    used.fill(0);
    for (const i of all)
      if (m[i] === 1 && !used[i]) {
        let end = 1,
          degree = 0;
        queue[0] = i;
        used[i] = 1;
        for (let k = 0; k < end; k++) {
          for (const j of adj[queue[k]])
            if (m[j] === 1) {
              degree++;
              if (!used[j]) {
                used[j] = 1;
                queue[end++] = j;
              }
            }
        }
        if (degree >= 2 * end) return false;
      }
    return true;
  }

  function eggs(m: Board, b: Board) {
    used.fill(0);
    completed.fill(0);
    grow.fill(0);
    for (const start of all)
      if (m[start] === 2 && !used[start]) {
        let end = 1,
          target = 0,
          exit = -1,
          fixed = 0;
        used[start] = 1;
        queue[0] = start;
        for (let k = 0; k < end; k++) {
          const i = queue[k],
            hint = f.clues[i] - 3;
          if (hint > 0) {
            if (target && hint !== target) return false;
            target = hint;
          }
          if (f.digits && size[b[i]] === 1) {
            if (fixed & b[i]) return false;
            fixed |= b[i];
          }
          for (const j of adj[i]) {
            if (m[j] === 3 && exit !== j) exit = exit === -1 ? j : -2;
            if (m[j] === 2 && !used[j]) {
              used[j] = 1;
              queue[end++] = j;
            }
          }
        }
        // Never count a growing component twice. Two fragments with the
        // same size clue may still be part of a single egg.
        const limit = target || largest;
        if (end > limit) return false;
        const closed = exit === -1 || end === limit;
        if (closed) {
          if ((target && end !== target) || ++completed[end] > inventory[end]) return false;
          for (let k = 0; k < end; k++) for (const j of adj[queue[k]]) if (m[j] === 3) m[j] = 1;
        } else if (exit >= 0 && (target || !inventory[end])) {
          grow[exit] = 1;
        }
        if (f.digits) {
          const allowed = (1 << (closed ? end : limit)) - 1;
          let options = 0;
          for (let k = 0; k < end; k++) {
            const i = queue[k];
            if (!(b[i] &= size[b[i]] === 1 ? allowed : allowed & ~fixed)) return false;
            options |= b[i];
          }
          if (size[options] < end) return false;
        }
      }
    for (const i of all) if (grow[i] && !(m[i] &= 2)) return false;
    return true;
  }

  // Each k-egg contains one copy of each digit 1..k. A partition into
  // full houses also determines the complementary total on the snake.
  function digitCounts(m: Board, b: Board) {
    for (let d = 1; d <= n; d++) {
      const mask = bit(d);
      for (let v = 2; v >= (knownTotals ? 1 : 2); v--) {
        const target = v === 2 ? totals[d] : n - totals[d];
        let have = 0,
          possible = 0;
        for (let i = 0; i < count; i++) {
          if (m[i] & v && b[i] & mask) possible++;
          if (m[i] === v && b[i] === mask) have++;
        }
        if (have > target || possible < target) return false;
        if (possible === target || have === target)
          for (let i = 0; i < count; i++) {
            if (!(m[i] & v) || !(b[i] & mask)) continue;
            if (possible === target) {
              m[i] = v;
              b[i] = mask;
            } else if (m[i] === v && b[i] !== mask) b[i] &= ~mask;
            else if (b[i] === mask && m[i] !== v) m[i] = 3 - v;
          }
      }
    }
    return true;
  }
  return {
    cells: range(count + offset),
    filter(b) {
      const m = offset ? b.subarray(offset) : b;
      return checkPath(m) && eggs(m, b) && (!offset || digitCounts(m, b));
    },
  };
}

function countDigitRules(p: Puzzle, f: Template, rules: Rule[]) {
  const { n } = p,
    offset = n * n;
  const { dark, light } = digitColors(n, f.allowed);
  if (dark.length === n && light.length === n) return;
  const mask = (digits: number[]) => digits.reduce((m, d) => m | bit(d), 0);
  const on = mask(dark),
    off = mask(light);
  const options = [0, on, off, on | off];
  for (let i = 0; i < offset; i++) {
    const j = i + offset;
    rules.push({
      cells: [i, j],
      filter(b) {
        const d = b[i];
        b[j] &= (d & on ? 1 : 0) | (d & off ? 2 : 0);
        return !!(b[i] &= options[b[j]]);
      },
    });
  }
  // A partition gives a free count for each complete house. A color
  // overlap only gives bounds, never an exact quota.
  const min = n - light.length,
    max = dark.length;
  for (const house of groups(p)) {
    const cells = house.map((i) => offset + i);
    if (min === max) rules.push({ cells, filter: (b) => quota(b, cells, min) });
    else
      rules.push({
        cells,
        filter(b) {
          let marked = 0,
            open = 0;
          for (const i of cells) {
            if (b[i] === 1) marked++;
            else if (b[i] === 3) open++;
          }
          if (marked > max || marked + open < min) return false;
          if (open && (marked === max || marked + open === min))
            for (const i of cells) if (b[i] === 3) b[i] = marked === max ? 2 : 1;
          return true;
        },
      });
  }
}

export function countRules(n: number, f: Template & { clues: number[] }, offset = 0, rules: Rule[] = []) {
  const { connected, noSquare, requiredColors } = f.definition;
  const height = f.clues.length / n;
  const layer = fixedLayer(n, f.definition, height);
  if (layer) {
    const tone = layer.tool.fixed!;
    const cells: number[] = [];
    for (let i = layer.start; i < layer.end; i++)
      if (f.counts[i] >= 0) cells.push(offset + i - layer.start);
    if (cells.length)
      rules.push({
        cells,
        filter(b) {
          for (const i of cells) if (!(b[i] &= tone)) return false;
          return true;
        },
      });
  }
  if (connected || noSquare || requiredColors)
    rules.push(
      shadeArea(
        n,
        range(f.clues.length).map((i) => i + offset),
        { connected, noSquare, requiredColors, clues: f.clues },
      ),
    );
  for (const scope of countScopes(n, f, height)) {
    const cells = scope.cells.map((i) => i + offset);
    rules.push({ cells, filter: (b) => quota(b, cells, scope.total) });
  }
  return rules;
}

export function fieldRules(p: Puzzle, f: Field): Rule[] {
  const offset = f.digits ? p.n * p.n : 0;
  if (f.kind === "snake") return [snake(p, f, offset)];
  const rules: Rule[] = [];
  if (f.kind !== "template" && f.digits && f.allowed.length < p.n) {
    const allowed = f.allowed.reduce((mask, d) => mask | bit(d), 0);
    for (let i = 0; i < offset; i++) {
      const j = i + offset;
      rules.push({
        cells: [i, j],
        filter(b) {
          if (!(b[i] & allowed)) b[j] &= 2;
          if (b[j] === 1) b[i] &= allowed;
          return !!(b[i] && b[j]);
        },
      });
    }
  }
  if (f.kind === "template") {
    if (f.digits) countDigitRules(p, f, rules);
    return countRules(p.n, f, offset, rules);
  }
  if (f.kind === "streams") {
    const connected = f.connected ?? 1, noSquare = f.noSquare ?? 1;
    // Plain picture puzzles need only line filters. Fixed paint already
    // lives in the engine's initial masks, even on digit hybrids.
    if (connected || noSquare || !f.allowEmpty)
      rules.push(shadeArea(p.n, range(f.clues.length).map((i) => i + offset), {
        connected, noSquare, requiredColors: f.allowEmpty ? 0 : 1, clues: f.clues,
      }));
    return rules.concat(streamRules(p.n, f, offset));
  }
  if (f.kind === "ships" || f.kind === "park") {
    rules.push(inventoryRule(p.n, f, offset));
    if (f.kind === "park")
      rules.push(
        shadeArea(
          p.n,
          range(p.n * p.n).map((i) => i + offset),
          { clues: f.clues, connected: 2, requiredColors: f.allowFull ? 0 : 2, noSquare: 0 },
        ),
      );
    return rules;
  }
  if (f.kind === "cave" || f.kind === "kuromasu") {
    const cave = f.kind === "cave";
    if (!cave) rules.push(separateDark(p.n, offset));
    for (let i = 0; i < f.clues.length; i++)
      if (f.clues[i] > 3) rules.push(sightRule(p.n, i, f.clues[i] - 3, offset));
    rules.push(
      shadeArea(
        p.n,
        range(p.n * p.n).map((i) => i + offset),
        {
          clues: f.clues.map((v) => (v > 2 ? 2 : v)),
          connected: cave ? 3 : 2,
          requiredColors: numberColors(f),
          noSquare: 0,
        },
        1,
        2,
        cave,
      ),
    );
    return rules;
  }
  if (f.kind === "mines") {
    const total = f.total;
    if (total !== undefined) {
      const cells = range(p.n * p.n).map((i) => i + offset);
      rules.push({ cells, filter: (b) => quota(b, cells, total) });
    }
    return rules.concat(mineRules(p.n, f.clues, offset));
  }
  if (f.kind === "kurotto") {
    const required = numberColors(f);
    for (let color = 1; color <= 2; color++) {
      if (!(required & color)) continue;
      const cells = range(f.clues.length).map((i) => offset + i);
      rules.push({
        cells,
        filter(b) {
          let last = -1;
          for (const i of cells) {
            if (!(b[i] & color)) continue;
            if (last >= 0 || b[i] === color) return true;
            last = i;
          }
          if (last < 0) return false;
          b[last] = color;
          return true;
        },
      });
    }
    rules.push(kurottoOverlap(p.n, f.clues, offset));
    f.clues.forEach((v, i) => {
      if (v >= circleBase) rules.push(kurottoRule(p.n, f.clues, i, offset));
    });
    return rules;
  }
  if (f.kind === "stars") rules.push(...stars(p, f, offset));
  else {
    if (f.kind === "nurikabe") rules.push(nurikabeRule(p.n, f.clues, offset, f.emptySea));
    if (f.kind === "lits") rules.push(litsRule(p.n, f.areas, offset));
    if (f.kind === "tapa")
      f.clues.forEach((v, i) => {
        if (v >= tapaBase) rules.push(tapaRule(p.n, i, v, offset, false, f.emptyWildcard));
      });
    rules.push(
      shadeArea(
        p.n,
        range(p.n * p.n).map((i) => i + offset),
        f.kind === "yin"
          ? f
          : {
              clues:
                f.kind === "nurikabe" || f.kind === "tapa" ? f.clues.map((v) => (v > 2 ? 2 : v)) : f.clues,
              connected: 1,
              requiredColors: f.kind === "nurikabe" && f.emptySea ? 0 : 1,
              noSquare: f.kind === "aqre" ? 0 : 1,
            },
      ),
    );
  }
  // The propagation queue is a stack. Give cheap room and strip
  // deductions a chance to settle before scanning connectivity.
  if (f.kind === "aqre") rules.push(...aqreRules(p.n, f, offset));
  return rules;
}
