import { type Puzzle, range } from "./model.js";
import { type Edge } from "./chaos.js";
import { edgeId, edgeOffset, routeOffset, endpoints } from "./route.js";
import { binary, distinct, type Rule } from "./rules.js";

// Direction is a witness for an undirected edge set. It must never
// introduce a second solution just because a path could be reversed.
export function directions(p: Puzzle, edges: Edge[], lists: number[][]): Rule[] {
  const r = p.route!,
    off = routeOffset(p),
    start = edgeOffset(p);
  const result: Rule[] = [];
  const index = new Map(edges.map(([a, b], k) => [edgeId(a, b), start + k]));
  if (r.portals?.length) {
    const same = binary(p.n, (a, b) => a === b);
    for (const [a, b] of r.portals) {
      const left = off + a,
        right = off + b,
        jump = index.get(edgeId(a, b))!;
      result.push({
        cells: [left, right, jump],
        filter(board) {
          return !!(board[left] = board[right] = board[jump] = board[left] & board[right] & board[jump]);
        },
      });
      if (r.matchPortals) result.push(same(a, b));
    }
    if (r.matchPortals && r.portals.length > 1)
      result.push(
        distinct(
          r.portals.map((e) => e[0]),
          p.n,
        ),
      );
  }
  if (r.splitParity) {
    const [a, b] = r.marks.flatMap((v, i) => (v === 1 ? [i] : []));
    result.push(binary(p.n, (x, y) => x % 2 !== y % 2)(a, b));
  }
  if (r.grapes?.length) {
    const grape = binary(p.n, (a, b) => Math.abs(a - b) >= 5);
    for (const [a, b] of r.grapes) result.push(grape(a, b));
  }
  if (!r.doors?.length) return result;
  if (r.smallerDoors) {
    const less = binary(p.n, (a, b) => a > b);
    for (const [a, b] of r.doors) result.push(less(a, b));
  }
  const ends = endpoints(r);
  const terminals = new Int8Array(p.n * p.n);
  if (r.kind === "path") {
    terminals[ends[0]] = 1;
    terminals[ends[1]] = -1;
  } else if (r.flexible) for (const i of ends) terminals[i] = r.marks[i] === 1 ? 1 : -1;
  const base = new Uint8Array(edges.length).fill(3);
  for (const [a, b] of r.doors) base[index.get(edgeId(a, b))! - start] = a < b ? 1 : 2;
  const allowed = base.slice();
  const queue = new Uint16Array(edges.length);
  const reachable = new Uint8Array(p.n * p.n);
  const cells = range(edges.length).map((k) => start + k);
  result.push({
    cells,
    filter(b) {
      // 1 means lower cell index to higher, 2 means reverse. Propagate
      // incoming/outgoing requirements along committed pieces.
      let end = 0;
      for (let k = 0; k < edges.length; k++) {
        const [i, j] = edges[k];
        let mask = base[k];
        if (terminals[i] < 0 || terminals[j] > 0) mask &= 2;
        if (terminals[i] > 0 || terminals[j] < 0) mask &= 1;
        allowed[k] = b[start + k] & 1 ? mask : 0;
        if (b[start + k] === 1) {
          if (!mask) return false;
          if (mask !== 3) queue[end++] = k;
        }
      }
      for (let pos = 0; pos < end; pos++) {
        const k = queue[pos];
        for (const i of edges[k]) {
          const from = (allowed[k] === 1) === (edges[k][0] === i);
          for (const other of lists[i]) {
            if (other === k || !allowed[other]) continue;
            const next = from === (edges[other][0] === i) ? 2 : 1;
            if (allowed[other] === next) continue;
            allowed[other] &= next;
            if (b[start + other] === 1) {
              if (!allowed[other]) return false;
              queue[end++] = other;
            }
          }
        }
      }
      // Every directed edge must be reachable from a start and lead to
      // a finish. Repeat in the reversed graph for the second condition.
      if (r.kind === "path" || r.flexible)
        for (const reverse of [false, true]) {
          reachable.fill(0);
          end = 0;
          for (const i of ends)
            if (terminals[i] === (reverse ? -1 : 1)) {
              reachable[i] = 1;
              queue[end++] = i;
            }
          for (let pos = 0; pos < end; pos++) {
            const i = queue[pos];
            for (const k of lists[i]) {
              const [a, c] = edges[k],
                j = i === a ? c : a;
              if (!reachable[j] && allowed[k] & ((i === a) !== reverse ? 1 : 2)) {
                reachable[j] = 1;
                queue[end++] = j;
              }
            }
          }
          for (let k = 0; k < edges.length; k++) {
            const [a, c] = edges[k];
            if (!reachable[a] || !reachable[c]) allowed[k] = 0;
          }
        }
      for (let k = 0; k < edges.length; k++) if (!allowed[k] && !(b[start + k] &= 2)) return false;
      return true;
    },
  });
  return result;
}
