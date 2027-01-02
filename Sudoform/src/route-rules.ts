import { directions } from "./route-directions.js";
import type { Edge } from "./chaos.js";
import { enabled, range, type Puzzle } from "./model.js";
import { routeOffset, routeEdges, edgeOffset, endpoints, wallSet, edgeId, type Route } from "./route.js";
import { type Rule, type Board, bit, digit, low } from "./rules.js";

function prime(n: number) {
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return n > 1;
}

function relation(n: number, r: Route) {
  const ok = (a: number, b: number) => {
    switch (r.rule) {
      case "prime":
        return prime(a + b);
      case "multiple":
        return !(a % b) || !(b % a);
      case "whispers":
        return Math.abs(a - b) >= 5;
      case "consecutive":
        return Math.abs(a - b) === 1;
      case "parity":
        return a % 2 === b % 2;
      default:
        return true;
    }
  };
  const support = new Uint16Array(1 << n);
  for (let a = 1; a <= n; a++) for (let b = 1; b <= n; b++) if (ok(a, b)) support[bit(a)] |= bit(b);
  for (let m = 1; m < support.length; m++) support[m] |= support[m ^ low(m)] | support[low(m)];
  return support;
}

// An optional cell contributes either zero or its chosen digit. Keep a
// prefix of reachable totals, then project the acceptable totals backward.
function primeArea(n: number, cells: number[], off: number): Rule {
  const max = n * cells.length;
  const allowed = Uint8Array.from(range(max + 1), (s) => +(!s || prime(s)));
  const prefix = range(cells.length + 1).map((_, i) => new Uint8Array(n * i + 1));
  prefix[0][0] = 1;
  return {
    cells: cells.concat(cells.map((i) => off + i)),
    filter(b) {
      for (let k = 0; k < cells.length; k++) {
        const i = cells[k],
          a = b[off + i],
          next = prefix[k + 1];
        next.fill(0);
        if (a & 2) next.set(prefix[k]);
        if (a & 1)
          for (let m = b[i]; m; m &= m - 1) {
            const d = digit(low(m));
            for (let j = 0; j < prefix[k].length; j++) if (prefix[k][j]) next[j + d] = 1;
          }
      }
      for (let s = 0; s <= max; s++) prefix[cells.length][s] &= allowed[s];
      for (let k = cells.length - 1; k >= 0; k--) {
        const i = cells[k],
          a = b[off + i],
          next = prefix[k + 1];
        let skip = false,
          digits = 0;
        for (let s = 0; s < prefix[k].length; s++)
          if (prefix[k][s]) {
            let valid = a & 2 && next[s];
            if (valid) skip = true;
            if (a & 1)
              for (let m = b[i]; m; m &= m - 1) {
                const d = low(m);
                if (next[s + digit(d)]) {
                  digits |= d;
                  valid = 1;
                }
              }
            if (!valid) prefix[k][s] = 0;
          }
        if (!skip && !(b[i] &= digits)) return false;
        b[off + i] = (skip ? 2 : 0) | (digits ? 1 : 0);
      }
      return true;
    },
  };
}

// A small complete Sudoku region admits at most 7! permutations. Cache
// just the ones supporting each visited subset. On a fixed route the same
// pattern is checked throughout a digit search, so reuse its tuple list.
function smallPrimeRegion(
  cells: number[],
  off: number,
  start: number,
  edges: Edge[],
  allowed: Uint16Array | null,
) {
  const n = cells.length,
    support = new Uint16Array(n);
  const internal = edges.flatMap(([a, b], k) =>
    cells.includes(a) && cells.includes(b)
      ? [{ edge: start + k, x: cells.indexOf(a), y: cells.indexOf(b) }]
      : [],
  );
  const seen = new Map<number, Board[]>(),
    tuple = support.slice();
  function tuples(key: number, mask: number, links: number) {
    const prior = seen.get(key);
    if (prior) return prior;
    const list: Board[] = [];
    function permute(k: number, left: number, sum: number) {
      if (!left) {
        if (sum && !prime(sum)) return;
        if (allowed)
          for (let j = 0; j < internal.length; j++)
            if (links & (1 << j)) {
              const { x, y } = internal[j];
              if (!(allowed[tuple[x]] & tuple[y])) return;
            }
        list.push(tuple.slice());
        return;
      }
      for (let m = left; m; m &= m - 1) {
        tuple[k] = low(m);
        permute(k + 1, left ^ tuple[k], sum + (mask & (1 << k) ? digit(tuple[k]) : 0));
      }
    }
    permute(0, (1 << n) - 1, 0);
    if (seen.size > 256) seen.clear();
    seen.set(key, list);
    return list;
  }
  const generic = primeArea(n, cells, off);
  return {
    cells: generic.cells.concat(internal.map((e) => e.edge)),
    filter(b: Board) {
      let mask = 0,
        links = 0;
      for (let k = 0; k < n; k++) {
        const state = b[cells[k] + off];
        if (state === 3) return generic.filter(b);
        if (state === 1) mask |= 1 << k;
      }
      if (!mask) return true;
      for (let k = 0; k < internal.length; k++) if (b[internal[k].edge] === 1) links |= 1 << k;
      support.fill(0);
      let pending = n;
      outer: for (const t of tuples((links << n) | mask, mask, links)) {
        for (let k = 0; k < n; k++) if (!(t[k] & b[cells[k]])) continue outer;
        for (let k = 0; k < n; k++)
          if (!(t[k] & support[k])) {
            support[k] |= t[k];
            if (support[k] === b[cells[k]]) pending--;
          }
        if (!pending) return true;
      }
      if (!support[0]) return false;
      for (let k = 0; k < n; k++) b[cells[k]] = support[k];
      return true;
    },
  };
}

function junction(cell: number, incident: number[], degree: number): Rule {
  return {
    cells: [cell, ...incident],
    filter(b) {
      let on = 0,
        possible = 0;
      for (const j of incident) {
        on += +(b[j] === 1);
        possible += b[j] & 1;
      }
      if (on > degree) return false;
      if (on) b[cell] &= 1;
      if (possible < degree) b[cell] &= 2;
      if (!b[cell]) return false;
      if (b[cell] === 2 || on === degree) {
        for (const j of incident) if (b[j] === 3) b[j] = 2;
      } else if (b[cell] === 1 && possible === degree) {
        for (const j of incident) if (b[j] === 3) b[j] = 1;
      }
      return true;
    },
  };
}

function topology(p: Puzzle, edges: Edge[], lists: number[][], terminal: Uint8Array): Rule {
  const n = p.n,
    m = n * n,
    r = p.route!,
    off = routeOffset(p),
    start = edgeOffset(p);
  const all = range(m),
    parent = new Int16Array(m),
    pairs = new Int16Array(m),
    count = new Uint8Array(m);
  const marks = all.filter((i) => r.marks[i]).sort((a, b) => r.marks[a] - r.marks[b]);
  const ordered = r.kind !== "flow" && marks.length > (r.kind === "loop" && !r.doors?.length ? 3 : 2);
  const indexes = new Int16Array(m);
  marks.forEach((i, k) => (indexes[i] = k));
  const left = new Int16Array(m),
    right = new Int16Array(m);
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  function attach(i: number, j: number) {
    if (left[i] < 0) left[i] = j;
    else right[i] = j;
  }
  // Checkpoint order is invariant under loop reversal. Each undirected
  // edge set contributes one answer, regardless of traversal direction.
  const arrows = new Map((r.doors ?? []).map(([i, j]) => [edgeId(i, j), i]));
  function inOrder() {
    let required = 0;
    let prev = -1,
      j = marks[0],
      next = 1,
      direction = 1;
    for (let visited = 0; visited < m; visited++) {
      const i = j;
      j = left[i] !== prev ? left[i] : right[i];
      if (j < 0) break;
      const door = arrows.get(edgeId(i, j));
      if (door !== undefined) required = door === i ? 1 : -1;
      if (j === marks[0]) break;
      prev = i;
      if (!r.marks[j]) continue;
      if (next === 1 && r.kind === "loop" && indexes[j] === marks.length - 1) direction = -1;
      if (indexes[j] !== (direction === 1 ? next : marks.length - next)) return false;
      next++;
    }
    return next === marks.length && (!required || required === direction);
  }
  const seen = new Uint8Array(m),
    queue = new Int16Array(m);
  // Adjacent entries in sorted Flow terminals form a pair. Track the
  // actual mate so sparse labels and more than 32 pairs cost no bitsets.
  const mate = r.kind === "flow" && !r.flexible ? new Int16Array(m) : undefined;
  if (mate) marks.forEach((i, k) => (mate[i] = marks[k ^ 1]));
  // A component with unfinished ends must still be able to reach the
  // rest of the path, or both ends of one or more matching Flow pairs.
  function reachable(b: Board) {
    seen.fill(0);
    let found = false;
    for (let seed = 0; seed < m; seed++) {
      if (seen[seed] || b[off + seed] !== 1) continue;
      if (found && r.kind !== "flow") return false;
      let end = 1,
        ends = 0,
        balance = 0;
      queue[0] = seed;
      seen[seed] = 1;
      for (let h = 0; h < end; h++) {
        const i = queue[h];
        if (terminal[i]) {
          ends++;
          if (r.flexible) balance += r.marks[i] === 1 ? 1 : -1;
          else if (mate) {
            // A previous component cannot have left an unmatched end.
            balance += seen[mate[i]] === 2 ? -1 : 1;
            seen[i] = 2;
          } else balance ^= 1;
        }
        for (const k of lists[i])
          if (b[start + k] & 1) {
            const [a, c] = edges[k],
              j = a === i ? c : a;
            if (!seen[j]) {
              seen[j] = 1;
              queue[end++] = j;
            }
          }
      }
      if (r.kind !== "loop" && (!ends || balance)) return false;
      found = true;
    }
    return true;
  }
  const ends = endpoints(r);
  const loop = r.kind === "loop";
  const wrongPair = (a: number, c: number) => (r.flexible ? pairs[a] === pairs[c] : pairs[a] !== pairs[c]);
  return {
    cells: range(m + edges.length).map((i) => off + i),
    filter(b) {
      count.fill(0);
      if (ordered) {
        left.fill(-1);
        right.fill(-1);
      }
      let cycle = -1,
        open = false,
        active = 0;
      for (let i = 0; i < m; i++) {
        parent[i] = i;
        if (b[off + i] === 1) active++;
        if (terminal[i]) {
          pairs[i] = r.kind === "flow" ? r.marks[i] : 1;
          count[i] = 1;
        }
      }
      for (let k = 0; k < edges.length; k++) {
        const state = b[start + k];
        if (state === 3) open = true;
        if (state !== 1) continue;
        const [i, j] = edges[k],
          a = root(i),
          c = root(j);
        if (ordered) {
          attach(i, j);
          attach(j, i);
        }
        if (a === c) {
          if (!loop || cycle >= 0) return false;
          cycle = a;
        } else {
          if (count[a] && count[c] && wrongPair(a, c)) return false;
          parent[c] = a;
          if (count[c]) pairs[a] = pairs[c];
          count[a] += count[c];
          if (count[a] > 2) return false;
        }
      }
      if (loop && cycle >= 0) {
        for (let i = 0; i < m; i++) if (root(i) !== root(cycle) && !(b[off + i] &= 2)) return false;
        return !ordered || inOrder();
      }
      // Once every terminal has a mate, an additional component could
      // only be a cycle. Remove all unattached cells in a single pass.
      if (!loop && open && ends.every((i) => count[root(i)] === 2)) {
        for (let i = 0; i < m; i++) if (!count[root(i)] && !(b[off + i] &= 2)) return false;
      }
      if (!open) {
        if (loop || !active) return false;
        // Degree constraints eliminate all remaining nonterminal components
        // except cycles, which were rejected above.
        return !ordered || inOrder();
      }
      for (let k = 0; k < edges.length; k++)
        if (b[start + k] === 3) {
          const [i, j] = edges[k],
            a = root(i),
            c = root(j);
          if ((a === c && !loop) || (count[a] && count[c] && wrongPair(a, c))) b[start + k] = 2;
        }
      return reachable(b);
    },
  };
}

export function routeRules(p: Puzzle) {
  const { n } = p,
    r = p.route!,
    off = routeOffset(p),
    start = edgeOffset(p);
  const edges = routeEdges(n, r),
    lists = range(n * n).map(() => [] as number[]);
  const rules: Rule[] = [];
  const terminal = new Uint8Array(n * n);
  for (const i of endpoints(r)) terminal[i] = 1;
  const allowed = r.rule === "free" ? null : relation(n, r);
  const jumps = new Set((r.portals ?? []).map(([i, j]) => edgeId(i, j)));
  edges.forEach(([a, c], k) => {
    lists[a].push(k);
    lists[c].push(k);
    const j = start + k;
    if(r.induced&&k<2*n*(n-1)){
      const x=off+a,y=off+c;
      rules.push({cells:[x,y,j],filter(b){
        if(b[x]===1&&b[y]===1)return !!(b[j]&=1);
        if(b[j]===2){
          if(b[x]===1)b[y]&=2;
          if(b[y]===1)b[x]&=2;
        }
        return !!b[x]&&!!b[y];
      }});
    }
    if (allowed)
      rules.push({
        cells: [j, a, c],
        filter(b) {
          if (!(allowed[b[a]] & b[c])) return !!(b[j] &= 2);
          if (b[j] === 1) {
            b[a] &= allowed[b[c]];
            b[c] &= allowed[b[a]];
          }
          return true;
        },
      });
    if (
      r.diagonal &&
      k >= 2 * n * (n - 1) &&
      k < 2 * n * (n - 1) + 2 * (n - 1) ** 2 &&
      !(k & 1) &&
      !jumps.has(edgeId(a, c)) &&
      !jumps.has(edgeId(...edges[k + 1]))
    )
      rules.push({
        cells: [j, j + 1],
        filter(b) {
          if (b[j] === 1) return !!(b[j + 1] &= 2);
          if (b[j + 1] === 1) b[j] = 2;
          return true;
        },
      });
  });
  if (r.primeRegions)
    for (const id of new Set(p.regions)) {
      const cells = range(n * n).filter((i) => p.regions[i] === id);
      rules.push(
        enabled(p).regions && cells.length === n && n <= 7
          ? smallPrimeRegion(cells, off, start, edges, allowed)
          : primeArea(n, cells, off),
      );
    }
  for (let i = 0; i < n * n; i++) {
    const j = i + off;
    rules.push(
      junction(
        j,
        lists[i].map((k) => start + k),
        terminal[i] ? 1 : 2,
      ),
    );
    if (r.cover === "dark") {
      const f = j - n * n;
      rules.push({
        cells: [f, j],
        filter(b) {
          return !!(b[f] = b[j] &= b[f]);
        },
      });
    }
  }
  rules.push(...directions(p, edges, lists), topology(p, edges, lists, terminal));
  return rules;
}

export function seedRoute(p: Puzzle, b: Board) {
  const r = p.route!,
    n = p.n,
    off = routeOffset(p),
    start = edgeOffset(p);
  const walls = wallSet(n, r),
    required = new Set(r.links.map(([i, j]) => edgeId(i, j)));
  for (const [a, b] of r.portals ?? []) walls.delete(edgeId(a, b));
  for (const [a, c] of r.blocked) walls.add(edgeId(a, c));
  let parity = 0,
    x = 0;
  for (let i = 0; i < n * n; i++) {
    b[off + i] = (r.cells[i] || (r.cover === "open" ? 1 : 3)) & (r.cover === "all" || r.marks[i] ? 1 : 3);
    if (b[off + i] === 3) x++;
    if (b[off + i] === 1) parity += (Math.floor(i / n) + (i % n)) % 2 ? 1 : -1;
  }
  if (!r.diagonal && !x && !r.portals?.length) {
    const imbalance = endpoints(r).reduce((s, i) => s + ((Math.floor(i / n) + (i % n)) % 2 ? 1 : -1), 0);
    if (parity * 2 !== imbalance) b[off] = 0;
  }
  routeEdges(n, r).forEach(([a, c], k) => {
    const key = edgeId(a, c);
    b[start + k] = (walls.has(key) ? 2 : 3) & (required.has(key) ? 1 : 3);
  });
}

// Branch at an endpoint or a partially drawn segment before starting a
// disconnected component. Sparse routes need to decide walls before digits.
export function routePicker(p: Puzzle) {
  const edges = routeEdges(p.n, p.route!),
    start = edgeOffset(p),
    off = routeOffset(p);
  const lists = range(p.n * p.n).map(() => [] as number[]);
  edges.forEach(([a, b], k) => {
    lists[a].push(start + k);
    lists[b].push(start + k);
  });
  const first = endpoints(p.route!);
  if (p.route!.cover === "some" && first.length) {
    // Try a short connection before spending time on a long detour.
    const n = p.n;
    for (let i = 0; i < lists.length; i++) {
      const distance = (j: number) => {
        const [a, c] = edges[j - start],
          other = i === a ? c : a;
        let d = Infinity;
        for (const end of first) {
          if (end === i) continue;
          d = Math.min(
            d,
            Math.abs((other % n) - (end % n)) + Math.abs(Math.floor(other / n) - Math.floor(end / n)),
          );
        }
        return d;
      };
      lists[i].sort((a, b) => distance(b) - distance(a));
    }
  }
  const order = [...first, ...range(lists.length).filter((i) => !first.includes(i))];
  return (b: Board) => {
    let best = -1,
      score = 0;
    for (const i of order) {
      let degree = 0,
        pending = 0,
        last = 0;
      for (const j of lists[i]) {
        if (b[j] === 1) degree++;
        if (b[j] === 3) {
          pending++;
          last = j;
        }
      }
      if (!pending) continue;
      const value = (degree ? 30 : b[off + i] === 1 ? 20 : 10) - pending;
      if (value > score) {
        score = value;
        best = last;
      }
      if (score >= 28) break;
    }
    return best;
  };
}
