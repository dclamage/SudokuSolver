import { trimCorners, sources, targets } from "./fog.js";
import { tint } from "./group-controls.js";
import { locationOf, perimeter, variable, squareName } from "./exterior.js";
import { valueCount, valueText } from "./values.js";
import { afterExterior, hasDigits, type RouteNotes } from "./route.js";
import { type Marks, type Puzzle, type ElementSpec, symbol, range, rc } from "./model.js";
import {
  exteriorArt,
  layoutArt,
  totalMargin,
  litsArt,
  regionArt,
  routeArt,
  scene,
  type Point,
  type Shape,
  type Cage,
  type Scene,
  type Path,
  towards,
  coord,
} from "./scene.js";
import { edgeKey } from "./recipe.js";
import { markedEdges } from "./undecided.js";
import { toolKey } from "./editing.js";
import { escapeHtml } from "./icons.js";
import { digits, bit } from "./rules.js";
import type { LinkPoint } from "./chains.js";

function drawShape(shape: Shape) {
  const {
    center: [y, x],
    width: w,
    height: h,
    rounded,
    backgroundColor: fill,
    borderColor: border,
    text,
    color,
    fontSize,
  } = shape;
  return (
    `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${rounded ? w / 2 : 0}" fill="${fill ?? "none"}" stroke="${border ?? "none"}" stroke-width="${fill === border ? 0 : 0.034}"/>` +
    (text ? label(x, y, text, (fontSize ?? 16) / 64, color) : "")
  );
}

function label(
  x: number,
  y: number,
  text: string,
  font: number,
  color = "#12121b",
  weight = 600,
  halo = false,
) {
  return `<text x="${x}" y="${y}" dy=".35em" text-anchor="middle" font-size="${font}" font-weight="${weight}" ${halo ? 'paint-order="stroke" stroke="white" stroke-width=".063"' : ""} fill="${color}">${escapeHtml(text)}</text>`;
}

function drawPath({ wayPoints, color, thickness, headLength }: Path) {
  const line = (points: Point[]) =>
    `<polyline points="${points.map(([r, c]) => `${c},${r}`).join(" ")}" fill="none" stroke="${color}" stroke-width="${thickness / 64}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (!headLength) return line(wayPoints);
  const z = wayPoints.at(-1)!,
    [y, x] = towards(z, wayPoints.at(-2)!, headLength);
  const dy = (z[1] - x) * 0.45,
    dx = (y - z[0]) * 0.45;
  return (
    line(wayPoints) + `<path fill="${color}" d="M${z[1]} ${z[0]}L${x + dx} ${y + dy}L${x - dx} ${y - dy}Z"/>`
  );
}

// Inset exposed sides only. Extend through shared edges for concave cages.
function drawCage({ cells, value, borderColor }: Cage) {
  const inside = new Set(cells.map((c) => c.join()));
  const d = 0.105;
  let path = "";
  for (const [y, x] of cells) {
    const has = (r: number, c: number) => inside.has(`${r},${c}`);
    const t = !has(y - 1, x),
      b = !has(y + 1, x),
      l = !has(y, x - 1),
      r = !has(y, x + 1);
    const left = x + (l ? d : 0),
      right = x + 1 - (r ? d : 0),
      top = y + (t ? d : 0),
      bottom = y + 1 - (b ? d : 0);
    if (t) path += `M${left} ${top}H${right}`;
    if (b) path += `M${left} ${bottom}H${right}`;
    if (l) path += `M${left} ${top}V${bottom}`;
    if (r) path += `M${right} ${top}V${bottom}`;
    for (const dy of [-1, 1])
      for (const dx of [-1, 1]) {
        if (has(y + dy, x) && has(y, x + dx) && !has(y + dy, x + dx)) {
          const cy = y + (dy > 0 ? 1 : 0),
            cx = x + (dx > 0 ? 1 : 0);
          path += `M${cx} ${cy - d * dy}h${-d * dx}v${d * dy}`;
        }
      }
  }
  const [y, x] = [...cells].sort(([a, b], [c, f]) => a - c || b - f)[0];
  return (
    `<path d="${path}" fill="none" stroke="${borderColor}" stroke-linecap="round" stroke-width=".029" stroke-dasharray=".069 .067"/>` +
    (value ? label(x + 0.15 + 0.072 * value.length, y + 0.28, value, 0.255, borderColor) : "")
  );
}

function art(s: Scene) {
  return [
    ...s.underlays.map(drawShape),
    ...s.lines.map(drawPath),
    ...s.arrows.map(drawPath),
    ...s.overlays.map(drawShape),
    ...s.cages.map(drawCage),
  ].join("");
}

// Keep variant artwork in view while a setter paints an area. This layer
// contains no givens, solution digits, or interactive cell targets.
export function clueOverlay(p: Puzzle, answer?: number[], routeNotes?: RouteNotes) {
  const drawing = scene(p.n, p.elements);
  if (p.oneUp) regionArt(drawing, p.n, { joins: [], borders: p.oneUp.walls });
  if (p.chaos || p.fill) regionArt(drawing, p.n, (p.chaos ?? p.fill)!);
  if (p.field && "areas" in p.field)
    litsArt(drawing, p.n, p.field.areas, p.field.kind === "aqre" ? p.field.counts : undefined);
  if (p.route) routeArt(drawing, p, answer, undefined, routeNotes);
  return (p.field && "areas" in p.field) || p.elements.length || p.chaos || p.fill || p.oneUp || p.route
    ? `<svg class="paint-context" viewBox="0 0 ${p.n} ${p.n}" aria-hidden="true">${art(drawing)}</svg>`
    : "";
}

export function roomOverlay(n: number, areas: number[], counts?: number[]) {
  const s = scene(n, []);
  litsArt(s, n, areas, counts);
  return `<svg class="paint-context room-edges" viewBox="0 0 ${n} ${n}" aria-hidden="true">${art(s)}</svg>`;
}

export function regionOverlay(p: Puzzle, joins: [number, number][], borders: [number, number][]) {
  const drawing = scene(p.n, []);
  regionArt(drawing, p.n, { joins, borders }, true);
  if (p.chaos || p.fill) regionArt(drawing, p.n, (p.chaos ?? p.fill)!);
  return `<svg class="paint-context region-edges" viewBox="0 0 ${p.n} ${p.n}" aria-hidden="true">${art(drawing)}</svg>`;
}

export interface View {
  inventory?: Shape[];
  draftFamily?: string;
  selected: number[];
  hidden: Set<string>;
  mask?: number[];
  fillSizes?: number[][];
  fillPending?: number[];
  pending?: number[];
  counting?: number[];
  frequency?: number[];
  cap?: number;
  notes?: Marks;
  compact?: boolean;
  solution?: number[];
  layoutEntries?: number[];
  routeNotes?: RouteNotes;
  values?: number[];
  visible?: Set<number> | null;
  preview?: ElementSpec;
  focus?: number[];
  chain?: LinkPoint[];
  sides?: [number[], number[]];
  learned?: [number[], number[]][];
  classGroups?: import("./color-facts.js").Category[];
  addedLabels?: (string | undefined)[];
  identity?: import("./label-logic.js").LabelView & { claim?: import("./label-state.js").LabelClaim };
  highlight?: number[];
  eliminate?: [number, number][];
  regions?: boolean;
  boundaries?: import("./chaos.js").Boundaries;
  play?: boolean;
  blue?: boolean;
  fogEdit?: boolean;
  starts?: number[];
  logical?: boolean;
}

function exteriorInk(p: Puzzle, v: View) {
  if (!p.exterior) return "";
  const n = p.n;
  let contents = "";
  for (const { id, value } of p.exterior.cells) {
    const [r, c] = locationOf(n, id),
      idx = v.logical ? id : variable(p, id);
    const choice = v.selected.includes(id) || !!v.focus?.includes(id),
      active = v.highlight?.includes(id);
    const covered = p.perimeterFog && v.visible && !v.visible.has(id);
    const d = (covered ? 0 : value) || v.values?.[id] || v.solution?.[idx];
    if ((!value || covered) && d)
      contents += label(c + 0.5, r + 0.55, symbol(d), 0.6, v.blue ? "#1258ce" : "#5736cb", 600);
    if (!d) {
      const mask = v.mask?.[idx];
      const cols = Math.ceil(Math.sqrt(n));
      const rows = Math.ceil(n / cols);
      if (mask)
        for (const digit of digits(mask)) {
          const pending = (v.pending?.[idx] ?? 0) & bit(digit);
          const counting = (v.counting?.[idx] ?? 0) & bit(digit);
          const count = counting ? undefined : v.frequency?.[idx * 16 + digit - 1];
          const removed = (v.eliminate?.find(([i]) => i === id)?.[1] ?? 0) & bit(digit);
          contents += label(
            c + 0.09 + ((((digit - 1) % cols) + 0.5) * 0.82) / cols,
            r + 0.29 + ((Math.floor((digit - 1) / cols) + 0.5) * 0.62) / rows,
            symbol(digit),
            0.58 / cols,
            pending ? "#9293a5" : removed ? "#d21a48" : count === 1 ? "#086739" : "#38335d",
            pending ? 400 : 600,
          );
        }
      else {
        const center = digits(v.notes?.center[id] ?? 0),
          corner = digits(v.notes?.corner[id] ?? 0);
        if (center.length)
          contents += label(
            c + 0.5,
            r + 0.55,
            center.map(symbol).join(""),
            Math.min(0.27, 1.27 / center.length),
            "#165cb6",
            600,
          );
        if (corner.length)
          contents += label(
            c + 0.5,
            r + 0.816,
            corner.map(symbol).join(""),
            Math.min(0.19, 1.27 / corner.length),
            "#165cb6",
            600,
          );
      }
    }
    contents += `<rect x="${c + 0.025}" y="${r + 0.025}" width=".95" height=".95" fill="${active ? "#ffc3383b" : "transparent"}" stroke="${choice ? "#6743ea" : "none"}" stroke-width=".065" data-cell="${id}" aria-label="${squareName(n, id)}"/>`;
  }
  return contents;
}

export function board(p: Puzzle, v: View) {
  const n = p.n,
    all = range(n * n);
  const fill = (i: number, color: string, opacity = 1) =>
    i >= n * n
      ? ""
      : `<rect x="${i % n}" y="${Math.floor(i / n)}" width="1" height="1" fill="${color}" opacity="${opacity}"/>`;
  const labels = p.fill
    ? (v.solution ?? p.givens.map((d, i) => d || v.values?.[i] || 0))
    : p.chaos
      ? v.solution?.slice(afterExterior(p))
      : p.regions;
  const boundary = (i: number, j: number) =>
    p.fill ? labels?.[i] && labels[j] && labels[i] !== labels[j] : labels?.[i] !== labels?.[j];
  const bg = v.regions ? all.map((i) => fill(i, `hsl(${p.regions[i] * 137.5} 75% 86%)`)).join("") : "";
  const colors =
    (v.classGroups ? all.map(i=>{
      const mask=v.mask?.[i];
      const k=mask ? v.classGroups!.findIndex(g=>!(mask & ~g.mask)) : -1;
      return k<0 ? "" : fill(i,tint(k));
    }).join("") : "") +
    (v.focus ?? []).map((i) => fill(i, "#e2ebff")).join("") +
    (v.highlight ?? []).map((i) => fill(i, "#ffe4aa")).join("") +
    (v.sides?.[0] ?? []).map((i) => fill(i, v.classGroups ? "#a8dbff" : "#d3ebff")).join("") +
    (v.sides?.[1] ?? []).map((i) => fill(i, "#ffe3ad")).join("") +
    (v.identity?.copies ?? []).map((i) => fill(i, "#d7f3e6")).join("") +
    (v.identity?.claim?.targets ?? []).map((i) => fill(i, v.identity!.claim!.same ? "#ffe3ad" : "#ffe0e6")).join("") +
    v.selected.map((i) => fill(i, "#e9e2ff", 0.76)).join("");
  let thin = "",
    thick = "";
  for (const i of all) {
    const [y, x] = coord(i, n);
    if (y) {
      const line = `M${x} ${y}h1`;
      if (boundary(i, i - n)) thick += line;
      else thin += line;
    }
    if (x) {
      const line = `M${x} ${y}v1`;
      if (boundary(i, i - 1)) thick += line;
      else thin += line;
    }
  }
  const elements = p.elements.filter((e) => v.play || !v.hidden.has(toolKey(e.kind, e)));
  const s = scene(n, elements);
  if (p.oneUp) regionArt(s, n, { joins: [], borders: p.oneUp.walls });
  exteriorArt(s, p);
  if (p.chaos || p.fill) regionArt(s, n, (p.chaos ?? p.fill)!);
  if (v.boundaries) regionArt(s, n, v.boundaries, true);
  // Border and selection strokes otherwise cut directly through vertex numbers.
  // When fog is active keep all clues under its mask.
  const badges = p.field?.kind === "template" && !v.visible ? [] as Shape[] : undefined;
  // A binary symbol describes the whole slot. A single witness for a
  // star does not force it, and a faint edge promises both choices work.
  const layouts = (p.field || p.route) && v.pending
    ? v.mask?.map((m, i) => v.pending![i] ? 0 : m)
    : v.mask;
  if (p.field) layoutArt(s, n, p.field, v.solution, v.layoutEntries, layouts, totalMargin(p), badges);
  if (v.inventory) s.overlays.push(...v.inventory);
  routeArt(s, p, v.solution, layouts, v.routeNotes);
  if (v.visible && p.trimFog !== false) trimCorners(s);
  let contents = `<rect width="${n}" height="${n}" fill="white"/>${bg}${s.underlays.map(drawShape).join("")}${colors}
    <path d="${thin}" stroke="#9595a5" stroke-width=".014"/>
    <path d="${thick}" stroke="#12111b" stroke-linecap="square" stroke-width=".053"/>
    ${art({ ...s, underlays: [] })}`;
  if (v.fogEdit && !v.visible) {
    for (const e of elements) {
      if (e.kind === "light") for (const i of e.cells) contents += fill(i, "#ffd255", 0.34);
      if (e.kind === "reveal")
        for (const from of sources(e)) {
          const [y, x] = coord(from, n);
          contents += fill(from, "#7944eb", 0.3);
          for (const i of targets(e)) {
            const [ty, tx] = locationOf(n, i);
            contents += fill(i, "#388dff", 0.22);
            contents += `<path d="M${x + 0.5} ${y + 0.5}L${tx + 0.5} ${ty + 0.5}" stroke="#7042d0" fill="none" stroke-width=".026" stroke-dasharray=".07 .07"/>`;
          }
        }
    }
  }
  if (p.perimeterFog && v.visible) {
    for (const i of perimeter(n))
      if (!v.visible.has(i)) {
        const [y, x] = locationOf(n, i);
        contents += `<rect x="${x}" y="${y}" width="1" height="1" fill="#b3b3c8" stroke="#b3b3c8" stroke-width=".008"/>`;
      }
  }
  if (v.preview) contents += `<g opacity=".7">${art(scene(n, [v.preview]))}</g>`;
  const nodes = new Map<number, Point>();
  const learned = v.learned && new Map<number, string>();
  v.learned?.forEach((sides, group) =>
    sides.forEach((cells, axis) => {
      const number = String(group + 1).replace(/\d/g, (c) => "₀₁₂₃₄₅₆₇₈₉"[+c]);
      for (const i of cells) learned!.set(i, (axis ? "−" : "+") + number);
    }),
  );
  const cloneLabels = v.mask && elements.some((e) => e.kind === "clone")
    ? new Set(elements.filter((e) => e.kind === "clone").flatMap((e) => e.cells))
    : undefined;
  const countStrip = p.field?.kind === "template" && p.field.digits;
  const overLines = !!(s.lines.length || s.arrows.length);
  for (const i of all) {
    const [y, x] = coord(i, n);
    const covered = v.visible && !v.visible.has(i);
    if (covered)
      contents +=
        fill(i, "#b3b3c8") +
        `<rect x="${x}" y="${y}" width="1" height="1" stroke="#9695ae" stroke-width=".016" fill="none"/>`;
    if (!hasDigits(p)) continue;
    const learnedLabel = v.addedLabels?.[i];
    if (learnedLabel && !covered && !v.identity?.copies.includes(i))
      contents += label(x + 0.72, y + 0.16, learnedLabel, 0.203, "#09614c", 700, true);
    const given = !covered && (v.play || !v.hidden.has("given")) && p.givens[i];
    const d = given || v.values?.[i] || v.solution?.[i];
    const corner = p.route?.marks[i] || p.route?.cells[i],
      ring = p.route?.portals?.some((e) => e.includes(i));
    const shift = (corner ? 0.068 : 0) - (ring ? 0.068 : 0);
    if (d)
      contents += label(
        x + 0.5 + shift,
        y + (countStrip ? 0.61 : 0.5) + shift,
        valueText(p, d),
        p.fill && d > 9 ? (d > 99 ? 0.41 : 0.55) : corner || ring || countStrip ? 0.58 : 0.705,
        given ? "#08080e" : v.blue ? "#1258ce" : "#5736cb",
        given ? 600 : 500,
        overLines || (!!p.route && !!(v.routeNotes || v.solution || p.route.links.length)),
      );
    else if (v.identity && !covered) {
      const { name, copies, possible, claim } = v.identity;
      const target = claim?.targets.includes(i);
      const mark = target ? (claim!.same ? "=" : "≠") + name
        : copies.includes(i) ? name : possible.includes(i) ? name + "?" : "";
      if (mark)
        contents += label(x + 0.5, y + 0.56, mark, Math.min(0.42, 1.2 / mark.length),
          target ? (claim!.same ? "#844200" : "#b7183a") : copies.includes(i) ? "#156249" : "#554b7f", 650, true);
    } else if (v.fillSizes) {
      const sizes = v.fillSizes[i],
        count = sizes.length,
        checking = !!v.fillPending?.[i];
      if (checking || count > 9) {
        const consecutive = count > 0 && sizes[count - 1] - sizes[0] + 1 === count;
        const line = checking
          ? count
            ? count + "+"
            : "…"
          : consecutive
            ? sizes[0] + "–" + sizes[count - 1]
            : count + " sizes";
        contents += label(
          x + 0.5,
          y + 0.5,
          line,
          Math.min(0.38, 1.45 / line.length),
          checking ? "#77758c" : "#544892",
        );
      } else {
        const cols = Math.ceil(Math.sqrt(count)),
          rows = Math.ceil(count / cols);
        for (let k = 0; k < count; k++) {
          const d = sizes[k],
            freq = v.frequency?.[i * p.fill!.max + d - 1];
          const color =
            freq === 1
              ? "#086739"
              : freq
                ? `hsl(218 80% ${53 - (29 * Math.log(freq / 2)) / Math.log(Math.max(3, v.cap ?? 8) / 2)}%)`
                : "#363554";
          contents += label(
            x + ((k % cols) + 0.5) / cols,
            y + (Math.floor(k / cols) + 0.5) / rows,
            String(d),
            (d > 99 ? 0.41 : d > 9 ? 0.55 : 0.68) / cols,
            color,
          );
        }
      }
    } else if (v.classGroups && v.sides && v.mask?.[i] && v.mask[i] !== (1<<n)-1 &&
        v.sides.some(cells=>cells.includes(i))) {
      const side=v.sides[1].includes(i);
      const candidates=digits(v.mask[i]).map(symbol).join("");
      contents += label(x+.5,y+.46,side?"−":"+",.5,side?"#854100":"#12558b",700,true);
      contents += label(x+.5,y+.81,candidates,Math.min(.234,1.38/candidates.length),"#282440",650,true);
    } else if (v.mask?.[i] === (1 << n) - 1 && !v.chain &&
        (v.sides || ((v.classGroups || learned?.has(i)) && !v.eliminate?.some(([j]) => i === j)))) {
      // A full set of pencilmarks carries no information here. Leave
      // corner labels legible and show the relation even without color.
      const side = v.sides?.findIndex((cells) => cells.includes(i)) ?? -1;
      if (side >= 0)
        contents += label(x + 0.5, y + 0.52, side ? "−" : "+", 0.55, side ? "#854100" : "#12558b", 650, true);
      else if (learned?.has(i))
        contents += label(x + 0.5, y + 0.53, learned.get(i)!, 0.36, "#554b7f", 600, true);
    } else if (v.mask?.[i]) {
      const cols = Math.ceil(Math.sqrt(valueCount(p))),
        rows = Math.ceil(valueCount(p) / cols);
      const side=v.sides?.findIndex(cells=>cells.includes(i)) ?? -1;
      const tag=side>=0 ? side ? "−" : "+" : learned?.get(i);
      if(tag) contents+=label(x+.5,y+.14,tag,.23,"#493185",700,true);
      const offset =
        tag || corner || p.field || learnedLabel || cloneLabels?.has(i) ||
          s.cages.some((c) => c.value && c.cells.some(([r, j]) => r === y && j === x))
          ? 0.25
          : 0;
      const remove = v.eliminate?.find(([j]) => j === i)?.[1] ?? 0;
      for (const d of digits(v.mask[i])) {
        const pending = (v.pending?.[i] ?? 0) & bit(d);
        // A single witness is a lower bound until the probe finishes.
        const counting = (v.counting?.[i] ?? 0) & bit(d);
        const count = counting ? undefined : v.frequency?.[i * 16 + d - 1],
          color =
            remove & bit(d)
              ? "#d21a48"
              : count === 1
                ? "#086739"
                : count
                  ? `hsl(218 80% ${53 - (29 * Math.log(count / 2)) / Math.log(Math.max(3, v.cap ?? 8) / 2)}%)`
                  : "#363554";
        const cx = x + 0.07 + ((((d - 1) % cols) + 0.5) * 0.86) / cols;
        const cy =
          y +
          0.09 +
          offset +
          ((Math.floor((d - 1) / cols) + 0.5) * (0.82 - offset - (ring ? 0.25 : 0))) / rows;
        if (v.chain) nodes.set(i * n + d, [cy, cx]);
        contents += label(
          cx,
          cy,
          valueText(p, d),
          (p.fill && d > 9 ? 0.51 : offset ? 0.56 : 0.73) / cols,
          pending ? "#9293a5" : color,
          pending ? 400 : 600,
          overLines,
        );
      }
    }
    if (!d && !v.mask && !v.regions && !v.starts && (!covered || v.play)) {
      const marks = (k: "center" | "corner") => {
        const authored = p.givenMarks?.[k][i] ?? 0;
        const given = covered || (!v.play && v.hidden.has("givenMarks")) ? 0 : authored;
        const working = (v.notes?.[k][i] ?? 0) & (covered ? ~authored : -1);
        const largeGiven = p.givenMarks?.largeSizes?.[k][i];
        const values = digits(v.play ? working : given | working);
        if (!v.play && !v.hidden.has("givenMarks") && largeGiven) values.push(...largeGiven);
        for (const d of v.notes?.largeSizes?.[k][i] ?? []) if (!values.includes(d)) values.push(d);
        if (!values.length) return "";
        const cage = s.cages.some((c) => c.value && Math.min(...c.cells.map(([r, c]) => r * n + c)) === i);
        const mark = (d: number, dx: number, dy: number, font: number) =>
          label(
            x + dx,
            y + dy,
            valueText(p, d),
            p.fill && d > 9 ? font * (d > 99 ? 0.48 : 0.7) : font,
            (d > 16 ? largeGiven?.includes(d) : given & bit(d)) ? "#161522" : "#165cb6",
            (d > 16 ? largeGiven?.includes(d) : given & bit(d)) ? 700 : 500,
            overLines,
          );
        if (k === "center") {
          const rows = values.length > (v.compact ? 9 : 5) ? 2 : 1;
          const cols = Math.ceil(values.length / rows);
          const w = Math.min(0.2, 0.87 / cols);
          return values
            .map((d, j) => {
              const row = Math.floor(j / cols);
              const len = Math.min(cols, values.length - row * cols);
              return mark(
                d,
                0.5 + ((j % cols) - (len - 1) / 2) * w,
                (countStrip ? 0.61 : 0.5) + (row - (rows - 1) / 2) * 0.22 + (cage ? 0.05 : 0),
                Math.min(rows === 1 ? 0.29 : 0.215, w * 1.45),
              );
            })
            .join("");
        }
        // Fill the four corners first. Keep the cage total's corner free.
        const top = values.length === 2 ? 2 : Math.ceil(values.length / 2),
          bottom = values.length - top;
        const cols = Math.max(2, top, bottom);
        const index = (j: number, len: number) => (j === 1 ? len - 1 : j > 1 ? j - 1 : 0);
        return values
          .map((d, j) => {
            const upper = j < Math.min(2, top) || (j >= 4 && j % 2 === 0);
            const rowIndex = j < 4 ? (upper ? j : j - Math.min(2, top)) : Math.floor(j / 2);
            const left = cage && upper ? 0.49 : 0.145;
            const len = upper ? top : bottom;
            const dx =
              len === 1 && cage && upper
                ? 0.855
                : left + (index(rowIndex, len) * (0.855 - left)) / Math.max(1, len - 1);
            return mark(d, dx, upper ? (countStrip ? 0.385 : 0.165) : 0.835, Math.min(0.205, (upper && cage ? 0.6 : 1.22) / cols));
          })
          .join("");
      };
      contents += marks("center") + marks("corner");
    }
    if (v.regions) contents += label(x + 0.2, y + 0.19, String(1 + p.regions[i]), 0.24);
  }
  if (v.chain) {
    let circles = "";
    let previous: Point[] = [];
    const radius = 0.41 / Math.ceil(Math.sqrt(n));
    for (const point of v.chain) {
      const positions = (point.cells ?? [point.cell]).flatMap((i) => {
        const pt = nodes.get(i * n + point.digit);
        return pt ? [pt] : [];
      });
      if (!positions.length) continue;
      const color = point.on ? "#4630b6" : "#bd1740";
      if (positions.length > 1) {
        contents += `<path class="chain-group" d="M${positions.map(([y, x]) => x + " " + y).join("L")}" fill="none" stroke="${color}" opacity=".2" stroke-width="${radius * 2.3}" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      if (previous.length) {
        let from = previous[0],
          to = positions[0],
          distance = Infinity;
        for (const a of previous)
          for (const b of positions) {
            const length = Math.hypot(a[0] - b[0], a[1] - b[1]);
            if (length < distance) {
              from = a;
              to = b;
              distance = length;
            }
          }
        const [a, b] = towards(from, to, radius);
        const [c, d] = towards(to, from, radius);
        contents += `<path d="M${b} ${a}L${d} ${c}" stroke="${color}" stroke-width=".038" stroke-dasharray="${point.on ? "none" : ".065 .05"}" opacity=".82"/>`;
      }
      for (const [y, x] of positions) {
        circles += `<circle cx="${x}" cy="${y}" r="${radius}" fill="white" stroke="${color}" stroke-width=".03"/>`;
        circles += label(x, y, symbol(point.digit), radius * 1.55, color, 700);
      }
      previous = positions;
    }
    contents += circles;
  }
  v.starts?.forEach((count, i) => {
    if (!count) return;
    const [r, c] = coord(i, n);
    contents += `<circle cx="${c + 0.8}" cy="${r + 0.8}" r=".162" fill="#5534cb" stroke="#fff" stroke-width=".016"/>`;
    contents += label(c + 0.8, r + 0.8, String(count), 0.169, "white");
  });
  if (v.visible) contents += `<path d="${thick}" stroke="#12111b" stroke-width=".053" fill="none"/>`;
  for (const i of v.selected)
    if (i < n * n)
      contents += `<rect x="${(i % n) + 0.015}" y="${Math.floor(i / n) + 0.015}" width=".97" height=".97" fill="none" stroke="#6743ea" stroke-width=".037"/>`;
  if (p.undecided && !v.hidden.has("undecided")) {
    const occupied = markedEdges(p.elements);
    const seen = new Set<number>();
    for (const { family, edges } of p.undecided) {
      if (v.draftFamily && family !== v.draftFamily) continue;
      for (const [i, j] of edges) {
        if (v.visible && !(v.visible.has(i) && v.visible.has(j))) continue;
        const key = edgeKey(i, j);
        if (seen.has(key)) continue;
        seen.add(key);
        // Keep a settled marker in another family visible on shared edges.
        // Keep the badge center in the same border hit area as the mark.
        const offset = occupied.has(key) ? 0.23 : 0;
        const x = ((i % n) + (j % n) + 1) / 2 + (j - i === n ? offset : 0);
        const y = (Math.floor(i / n) + Math.floor(j / n) + 1) / 2 + (j - i === 1 ? offset : 0);
        contents += `<g pointer-events="none" class="undecided"><circle cx="${x}" cy="${y}" r="${offset ? 0.12 : 0.166}" fill="#fff2c7" stroke="#bd760a" stroke-width=".023"/>${label(x, y, "?", offset ? 0.195 : 0.252, "#784400", 750)}</g>`;
      }
    }
  }
  contents += `<rect width="${n}" height="${n}" fill="none" stroke="#11101a" stroke-width=".059"/>`;
  if (badges) contents += badges.map(drawShape).join("");
  for (const i of all)
    contents += `<rect x="${i % n}" y="${Math.floor(i / n)}" width="1" height="1" fill="transparent" data-cell="${i}" aria-label="${rc(i, n)}"/>`;
  return contents + exteriorInk(p, v);
}
