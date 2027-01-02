import { arrowGlyph, ray, type Paint } from "./yajilin.js";
import { center, vertex, midpoint, pairKey } from "./grid-geometry.js";
import type { LoopSurvey } from "./loop-survey.js";
import { loopMarker, optionText } from "./loop-options.js";
import { sumArt } from "./cross-sum-art.js";
import type { Link } from "./grid-loops.js";
import { type CustomGrid, type GridClue, type GridGeometry, gridSymbol, gridField, colOf, rowOf } from "./custom-grid.js";
import { lockoutPaths } from "./scene.js";
import { digit, digits, bit } from "./rules.js";
import { type GridResult } from "./grid-analysis.js";
import { countLayers, countMarks } from "./puzzle-types.js";

type Point = [number, number];
const frac = (n: number) => +n.toFixed(4);
const coord = ([x, y]: Point) => frac(x) + "," + frac(y);
function line(points: Point[], color: string, width: number, dash = false) {
  return `<polyline points="${points.map(coord).join(" ")}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dash ? ' stroke-dasharray=".09 .08"' : ""}/>`;
}
const label = ([x, y]: Point, text: string, color: string, size: number, halo = false) =>
  `<text x="${frac(x)}" y="${frac(y)}" dy=".35em" font-size="${size}" font-weight="600" fill="${color}" text-anchor="middle" ${halo ? 'stroke="white" stroke-width=".065" paint-order="stroke"' : ""}>${text}</text>`;
const circle = ([x, y]: Point, r: number, color: string, border = "none", thick = 0.04) =>
  `<circle cx="${frac(x)}" cy="${frac(y)}" r="${r}" stroke="${border}" fill="${color}" stroke-width="${thick}"/>`;
function shape(center: Point, hex: boolean, scale = 1): Point[] {
  const [x, y] = center,
    d = scale / 2;
  if (!hex)
    return [
      [x - d, y - d],
      [x + d, y - d],
      [x + d, y + d],
      [x - d, y + d],
    ];
  return Array.from({ length: 6 }, (_, k) => [
    x + (scale * Math.sin((k * Math.PI) / 3)) / Math.sqrt(3),
    y - (scale * Math.cos((k * Math.PI) / 3)) / Math.sqrt(3),
  ]);
}
function sides(
  p: CustomGrid,
  g: GridGeometry,
  id: number,
  scale: number,
  draw: (next: number, edge: Point[], side: number) => string,
) {
  const v = shape(g.point(id), p.hex, scale);
  const around = p.hex ? [-63, 1, 64, 63, -1, -64] : [-64, 1, 64, -1];
  return around.map((d, k) => draw(id + d, [v[k], v[(k + 1) % v.length]], k)).join("");
}
function clueArt(p: CustomGrid, g: GridGeometry, e: GridClue) {
  const points = e.cells.map(g.point),
    a = points[0],
    z = points[points.length - 1];
  switch (e.kind) {
    case "connected": {
      const area = new Set(e.cells);
      return e.cells
        .map((i) =>
          sides(p, g, i, 0.88, (other, edge) => (area.has(other) ? "" : line(edge, "#168578", 0.04, true))),
        )
        .join("");
    }
    case "dot":
    case "ratio":
      return circle(
        [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2],
        0.155,
        e.kind === "ratio" ? "#191829" : "#ffffff",
        "#191829",
      );
    case "rellik":
    case "killer":
    case "sum":
    case "room":
    case "quota":
    case "variety":
    case "unique": {
      const cells = new Set(e.cells),
        ink = e.kind === "unique" || e.kind === "room" ? "#19708f" : "#343145";
      const [x, y] = g.point(Math.min(...cells));
      return (
        e.cells
          .map((i) =>
            sides(p, g, i, 0.86, (other, edge) =>
              cells.has(other) ? "" : line(edge, ink, 0.034, e.kind !== "unique" && e.kind !== "room"),
            ),
          )
          .join("") +
        (e.kind === "unique" || e.kind === "room"
          ? ""
          : label(
              [x - (p.hex ? 0.1 : 0.2), y - 0.29],
              (e.kind === "rellik" ? "≠" : e.kind === "quota" ? "=" : e.kind === "variety" ? "#" : "") + String(e.value),
              ink,
              0.23,
              true,
            ))
      );
    }
    case "thermo":
      return line(points, "#b0afbc", 0.24) + circle(a, 0.36, "#b0afbc");
    case "arrow": {
      const [px, py] = points[points.length - 2];
      const v = Math.atan2(z[1] - py, z[0] - px);
      const wing = (theta: number): Point => [z[0] - 0.24 * Math.cos(theta), z[1] - 0.24 * Math.sin(theta)];
      const ink = "#79728f";
      return (
        line(points, ink, 0.07) +
        circle(a, 0.37, "#fff", ink, 0.066) +
        line([wing(v - 0.65), z, wing(v + 0.65)], ink, 0.067)
      );
    }
    case "lunchbox":
      return line(points, "#e9a65f", 0.18) +
        label([a[0] - (p.hex ? 0.1 : 0.24), a[1] - 0.3], String(e.value ?? ""), "#352818", 0.24, true);
    case "lockout":
      return lockoutPaths(points).map((path) => line(path, "#9679cd", 0.055)).join("");
    case "palindrome":
      return line(points, "#9399af", 0.16);
    case "renban":
      return line(points, "#d282d6", 0.18);
    case "whispers":
      return line(points, "#76bd79", 0.18);
  }
}
export interface GridView {
  selected?: number;
  showWalls?: boolean;
  links?: Link[];
  paint?: Paint;
  loopSlot?: number;
  loopSurvey?: LoopSurvey;
  inspectLayer?: "cells" | "borders";
  preview?: GridClue;
  path?: number[];
  area?: boolean;
  showHoles?: boolean;
  sumKey?: number;
  showBoxes?: boolean;
  analysis?: GridResult;
  answer?: number[];
  candidates?: boolean;
  inspect?: number;
  entries?: Record<number, number>;
  private?: boolean;
}
export function gridBox(g: GridGeometry) {
  const m = g.margin;
  return `${-m-g.lead} ${-m-g.lead} ${frac(g.width + m * 2 + g.lead)} ${frac(g.height + m * 2 + g.lead)}`;
}
export function gridSVG(p: CustomGrid, g: GridGeometry, v: GridView = {}) {
  if (p.template) return countArtwork(p, g, v);
  if (p.loops) return loopArtwork(p, g, v);
  const peers = new Set(
    v.selected === undefined ? [] : g.houses.filter((h) => h.includes(v.selected!)).flat(),
  );
  const highlight = new Set(v.path ?? []);
  if (g.sums && v.sumKey !== undefined) {
    const scope = g.sums.get(v.sumKey);
    if (scope) for (const id of scope.cells) highlight.add(id);
    else if (p.sums?.kind === "kakuru" && v.selected !== undefined)
      for (const id of g.active)
        if (Math.max(Math.abs(colOf(id)-colOf(v.selected)),Math.abs(rowOf(id)-rowOf(v.selected))) === 1) highlight.add(id);
  }
  if (g.rooms && v.selected !== undefined) {
    const pos = g.index.get(v.selected);
    if (pos !== undefined)
      for (const i of g.rooms.groups[g.rooms.labels[pos]]) peers.add(g.active[i]);
  }
  const bound = new Set<number>();
  const slot = new Map<number, string>();
  if (g.omissions) {
    const { rows, columns, boxes } = g.omissions.missing;
    for (const [ids, color] of [[rows, "#fff0da"], [columns, "#e5f3ff"], [boxes, "#d7f4ed"]] as const)
      for (const i of ids) slot.set(i, color);
    if (v.selected !== undefined)
      for (const group of g.omissions.zeroes)
        if (group.includes(v.selected))
          for (const i of group) if (i === group[0] || group[0] === v.selected) bound.add(i);
  }
  if (g.runs && v.selected !== undefined) {
    const pos = g.index.get(v.selected);
    if (pos !== undefined)
      for (const axis of [g.runs.horizontal, g.runs.vertical])
        for (const slot of axis.member[pos]) peers.add(g.active[slot]);
  }
  const goals = new Map(v.analysis?.goals.filter((c) => !c.box).map((c) => [c.id, c.status]));
  let back = "",
    thin = "",
    heavy = "",
    marks = "",
    targets = "";
  const cells = v.showHoles ? g.all : g.active;
  const sums = new Set(
    p.clues
      .filter((e) => ["killer", "rellik", "sum", "quota", "variety"].includes(e.kind))
      .map((e) => Math.min(...e.cells)),
  );
  for (const id of cells) {
    const point = g.point(id),
      [x, y] = point;
    const polygon = shape(point, p.hex).map(coord).join(" ");
    const shared = g.sets.get(id)!.length > 1;
    const hole = g.holes.has(id);
    const pos = g.index.get(id)!;
    const selected = id === v.selected;
    const given = p.givens[id];
    const value = (g.packing && given === p.n + 2 ? 0 : given) || v.entries?.[id] || v.answer?.[pos];
    const empty = g.packing && value === p.n + 1;
    const candidates = v.candidates && !v.showBoxes ? v.analysis?.masks?.[pos] : 0;
    const shade =
      v.inspect && candidates
        ? candidates & bit(v.inspect)
          ? candidates === bit(v.inspect)
            ? "#90dfbf"
            : "#d6f7eb"
          : "#f5e7ea"
        : undefined;
    const color = hole
      ? "#f1f0f6"
      : selected
        ? "#c9c0ff"
        : highlight.has(id)
          ? "#dcd6ff"
          : empty
            ? "#e1e1e9"
            : (shade ?? (bound.has(id) ? "#dad0ff" : slot.get(id) ??
              (peers.has(id) ? "#ede9ff" : v.private && shared ? "#e6f5f5" : "#fff")));
    back += `<polygon points="${polygon}" fill="${color}"/>`;
    if (v.private || v.entries)
      targets += `<polygon points="${polygon}" fill="transparent" data-grid-cell="${id}" aria-label="${g.name(id)}${shared ? ", shared" : ""}${hole ? ", cut out" : ""}"/>`;
    if (hole) {
      marks += label(point, "+", "#908ca0", 0.4);
      continue;
    }
    sides(p, g, id, 1, (other, edge, k) => {
      const segment = "M" + coord(edge[0]) + "L" + coord(edge[1]);
      if (!g.index.has(other) || (g.walls.get(id) ?? 0) & (1 << k) ||
        (g.rooms && g.rooms.labels[pos!] !== g.rooms.labels[g.index.get(other)!])) heavy += segment;
      else if (id < other) thin += segment;
      return "";
    });
    if (g.packing && given === p.n + 2) marks += circle([x - 0.29, y - 0.29], 0.085, "#08776d");
    const want = v.private ? p.intentions[id] : 0;
    if (value)
      marks += label(
        [x, y + (sums.has(id) ? 0.062 : 0)],
        empty ? "×" : gridSymbol(p, value),
        empty ? "#88859a" : given && given <= g.symbols ? "#151527" : v.entries?.[id] ? "#1855ae" : "#593bc5",
        sums.has(id) ? 0.54 : 0.64,
        p.clues.length > 0,
      );
    else if (candidates && !(candidates & (candidates - 1))) {
      // Keep forced digits readable on small screens without making
      // them look like the setter's givens.
      const d = digit(candidates);
      marks += label(
        [x, y + (sums.has(id) ? 0.08 : 0)],
        g.packing && d === p.n + 1 ? "×" : gridSymbol(p, d),
        "#593bc5",
        sums.has(id) ? 0.42 : 0.52,
        true,
      );
    } else if (candidates) {
      const symbols = g.symbols + Number(!!g.packing),
        count = Math.ceil(Math.sqrt(symbols)),
        height = Math.ceil(symbols / count);
      const top = sums.has(id) ? 0.24 : 0;
      const a = p.hex ? 0.69 : 0.85,
        b = a - top;
      for (const d of digits(candidates)) {
        const u = x + a * ((((d - 1) % count) + 0.5) / count - 0.5),
          w = y + top / 2 + b * ((Math.floor((d - 1) / count) + 0.5) / height - 0.5);
        marks += label(
          [u, w],
          g.packing && d === p.n + 1 ? "×" : gridSymbol(p, d),
          d === v.inspect ? "#123dbb" : "#34314e",
          Math.min(a / count, b / height) * 0.88,
          true,
        );
      }
    }
    if (want) {
      const status = goals.get(id);
      const ink = status === "forced" ? "#007660" : status === "impossible" ? "#bd2847" : "#995608";
      const [u, w] = [x + (p.hex ? 0.245 : 0.29), y + (p.hex ? 0.255 : 0.29)];
      marks +=
        circle([u, w], 0.16, ink, "#fff", 0.025) +
        label(
          [u, w],
          g.packing && want === bit(p.n + 1)
            ? "×"
            : g.packing && want === bit(p.n + 1) - 1
              ? "✓"
              : digits(want).length === 1
                ? gridSymbol(p, digits(want)[0])
                : "•",
          "#fff",
          0.211,
        );
    }
    if (selected)
      marks += `<polygon points="${shape(point, p.hex, 0.906).map(coord).join(" ")}" stroke="#533ac0" stroke-width=".059" fill="none"/>`;
  }
  if (g.packing && p.deconstruction) {
    const { fixed, excluded, goals } = p.deconstruction;
    const { width, height } = g.packing;
    for (const [i, pos] of g.packing.byStart) {
      const [x, y] = g.point(i);
      const selected = v.showBoxes && v.selected === i;
      const wish = v.private && goals.includes(i);
      const status = wish ? v.analysis?.goals.find((t) => t.box && t.id === i)?.status : undefined;
      const ink = status === "forced" ? "#007660" : status === "impossible" ? "#bd2847" : "#a85d0a";
      const mask = v.candidates ? v.analysis?.masks?.[pos.index] : 0;
      const forced = mask === pos.mask;
      const solved = v.answer?.[pos.index] && bit(v.answer[pos.index]) === pos.mask;
      const rectangle = (color: string, dash = false, pad = 0.05) =>
        `<rect x="${frac(x - 0.5 + pad)}" y="${frac(y - 0.5 + pad)}" width="${width - 2 * pad}" height="${height - 2 * pad}" rx=".085" fill="none" stroke="${color}" stroke-width=".078" ${dash ? 'stroke-dasharray=".15 .11"' : ""}/>`;
      if (fixed.includes(i)) marks += rectangle("#1d1930");
      else if (forced || solved) marks += rectangle("#087968");
      if (wish) marks += rectangle(ink, true, 0.13);
      if (selected) marks += rectangle("#6a4ade", true, 0.085);
      if (excluded.includes(i)) marks += label([x - 0.255, y - 0.22], "×", "#bd274a", 0.4, true);
      else if (v.showBoxes && mask && !v.answer)
        marks += circle(
          [x - 0.23, y - 0.22],
          0.128,
          forced ? "#00786c" : mask & pos.mask ? "#8c79da" : "#d3d1db",
          "#ffffff",
          0.032,
        );
    }
  }
  if (g.omissions?.missing.boxes.length) {
    const { boxes } = g.omissions.missing;
    const [x,y] = g.point(boxes.at(-1)!);
    const left = x + .9, middle = (left + g.width) / 2;
    const top = g.point(boxes[0])[1] - .5;
    const scale = Math.min(.43,(g.width-left)/18);
    const line = (k: number, text: string, ink: string) =>
      label([middle, top + (k+.5)*(y+.5-top)/4], text, ink, scale);
    marks += line(0,"Missing digits","#34314e")
      + line(1,"Rows · right","#885322")
      + line(2,"Columns · below","#275a8c")
      + line(3,"Boxes · mini grid","#17665a");
  }
  return (
    back +
    `<path d="${thin}" fill="none" stroke="#9996aa" stroke-width=".019"/><path d="${heavy}" stroke-linecap="round" fill="none" stroke="#1d1930" stroke-width=".061"/>` +
    wallArtwork(g, v) +
    p.clues.map((e) => clueArt(p, g, e)).join("") +
    (v.preview ? `<g opacity=".72">${clueArt(p, g, v.preview)}</g>` : "") +
    (!v.area && v.path?.length && v.path.length > 1 ? line(v.path.map(g.point), "#6045cb", 0.09, true) : "") +
    marks +
    targets +
    (p.sums ? sumArt(p.sums, g, v.sumKey) : "")
  );
}

function wallArtwork(g: GridGeometry, v: GridView) {
  if (!g.runs) return "";
  let out = "";
  const marks = new Map(v.analysis?.walls?.options.map((m) => [m.key, m]));
  for (const side of g.mesh!.inside) {
    if (g.runs.blocked.has(side.key)) out += line(side.corners.map(vertex), "#1d1930", 0.088);
    if (!v.showWalls) continue;
    const info = marks.get(side.key),
      point = midpoint(side.corners);
    if (info) {
      const color =
        info.intended === false ? "#9e5c20" : info.count === 1 && !info.capped ? "#007561" : "#6341d2";
      const tag = info.count === undefined ? "" : String(info.count) + (info.capped ? "+" : "");
      out += circle(point, tag ? (tag.length > 2 ? 0.225 : 0.18) : 0.104, color, "#fff", 0.028);
      if (tag) out += label(point, tag, "white", tag.length > 2 ? 0.141 : 0.206);
    }
    out += `<path d="M${coord(vertex(side.corners[0]))}L${coord(vertex(side.corners[1]))}" stroke="transparent" stroke-width=".30" data-wall="${side.key}"/>`;
  }
  return out;
}

function loopArtwork(p: CustomGrid, g: GridGeometry, v: GridView) {
  const game = p.loops!,
    graph = g.loops!;
  const survey = v.private ? v.loopSurvey : undefined;
  const trials = new Map(survey?.options.map((o) => [o.cell, o]));
  const aim = v.selected !== undefined && game.yajilin?.arrows[v.selected];
  const illuminated =
    aim && aim !== "block" ? new Set(ray(v.selected!, aim.direction, g.width, g.height)) : undefined;
  const vertices = new Set<number>();
  let background = "",
    lines = "",
    nodes = "",
    clues = "",
    targets = "";
  for (const id of v.showHoles ? g.all : g.active) {
    const pos = center(id),
      polygon = shape(pos, false).map(coord).join(" ");
    const hole = g.holes.has(id);
    const chosen = id === v.selected;
    const y = game.yajilin,
      arrow = y?.arrows[id];
    const fill = hole
      ? "#eeeef6"
      : arrow
        ? chosen
          ? "#c4b4fc"
          : y?.plainArrows ? "white" : "#d3d9e3"
        : chosen
          ? "#eee9ff"
          : illuminated?.has(id)
            ? "#f4f0ff"
            : "white";
    background += `<polygon points="${polygon}" fill="${fill}"/>`;
    const option = trials.get(id);
    const name = option ? g.name(id) + " · " + optionText(option, survey!.goals) : g.name(id);
    if (v.private || v.entries)
      targets += `<polygon points="${polygon}" fill="transparent" data-grid-cell="${id}" aria-label="${name}">${option ? "<title>" + name + "</title>" : ""}</polygon>`;
    if (hole) {
      clues += label(pos, "+", "#908ca0", 0.35);
      continue;
    }
    if (game.only === "cells")
      background += `<polygon points="${polygon}" fill="none" stroke="#c7ccd6" stroke-width=".016"/>`;
    const pearl = game.pearls?.[id];
    if (option) {
      const marker = loopMarker(option, survey!.goals);
      if (marker) {
        const occupied = !!pearl || !!arrow || game.numbers[id] !== undefined;
        const point: Point = occupied ? [pos[0] + 0.286, pos[1] - 0.284] : pos;
        const color = marker === "1" ? "#08736a" : marker === "+" ? "#5941c8" : "#76536e";
        const radius = occupied ? 0.18 : 0.276;
        clues += circle(point, radius, color, "white", 0.024) + label(point, marker, "white", radius * 1.5);
      }
    }
    if (y) {
      const [x, top] = pos;
      if (arrow) {
        if (arrow === "block") {
          if (y.plainArrows) clues += label(pos, "?", "#172133", 0.48);
        } else
          clues += label(
            pos,
            arrow.count + arrowGlyph[arrow.direction],
            "#172133",
            arrow.count < 10 ? 0.44 : 0.35,
          );
        continue;
      }
      const slot = graph.cells.length + g.index.get(id)!;
      const given = y.marks[id],
        entry = given ?? v.paint?.[id] ?? v.answer?.[slot],
        mask = v.candidates ? v.analysis?.masks?.[slot] : undefined;
      if (entry === 1 || (!entry && mask === 1))
        background += `<polygon points="${shape(pos, false, 0.91).map(coord).join(" ")}" fill="${given ? "#202536" : entry ? "#353c54" : "#515b74"}"/>`;
      else if (entry === 2 && !v.answer) nodes += circle(pos, 0.096, given ? "#172133" : "#594ab2");
      else if (!entry && mask === 2) nodes += circle(pos, 0.085, "#fff", "#11675c", 0.045);
      else if (!entry && mask === 3)
        background += `<rect x="${x - 0.32}" y="${top - 0.32}" width=".64" height=".64" rx=".09" fill="#ebedf3" stroke="#aab0bf" stroke-width=".025" stroke-dasharray=".06 .06"/>`;
      const goal = v.private && y.intentions[id];
      if (goal) {
        const status = v.analysis?.goals.find((t) => t.shade && t.id === id)?.status;
        const ink = status === "forced" ? "#008360" : status === "impossible" ? "#b51e3e" : "#bd6c05";
        const point: Point = [x - 0.265, top - 0.265];
        clues +=
          circle(point, 0.155, ink, "white", 0.021) + label(point, goal === 1 ? "■" : "○", "white", 0.19);
      }
      continue;
    }
    if (pearl) clues += circle(pos, 0.288, pearl === "white" ? "#fff" : "#202336", "#202336", 0.047);
    else if (game.only !== "borders" && !option)
      nodes += circle(pos, chosen ? 0.082 : 0.056, "#6a4add", "#fff", 0.014);
    if (game.numbers[id] !== undefined) {
      if (game.only === "borders") {
        clues += label(pos, String(game.numbers[id]), "#12282c", 0.53);
        continue;
      }
      const q: Point = [pos[0] - 0.267, pos[1] - 0.257];
      clues += label(q, String(game.numbers[id]), "#12282c", 0.293, true);
    }
  }
  for (const e of graph.borders) {
    background += line(e.map(vertex), "#bec9d0", 0.016);
    vertices.add(e[0]);
    vertices.add(e[1]);
  }
  for (const id of vertices) nodes += circle(vertex(id), 0.05, "#066c66");
  const fixed = new Map(game.marks.map((m) => [graph.slot(m), m.value]));
  const entries = new Map(v.links?.map((m) => [graph.slot(m), m.value]));
  const goals = new Map(game.intentions.map((m, i) => [graph.slot(m), { m, i }]));
  for (const layer of ["borders", "cells"] as const) {
    const color = layer === "cells" ? "#6940dc" : "#017b74",
      pt = layer === "cells" ? center : vertex;
    const edges = graph[layer];
    for (let k = 0; k < edges.length; k++) {
      const edge = edges[k],
        i = graph.slots[layer].get(pairKey(...edge))!;
      const value = fixed.get(i) ?? entries.get(i) ?? v.answer?.[i];
      const mask = v.candidates && layer === v.inspectLayer ? v.analysis?.masks?.[i] : 0;
      const goal = v.private ? goals.get(i) : undefined;
      const status = goal ? v.analysis?.goals[goal.i]?.status : undefined;
      const ink = status === "forced" ? "#008360" : status === "impossible" ? "#b51e3e" : "#bd6c05";
      const portal = layer === "cells" && k >= graph.inside.length;
      const points: Point[] = portal ? edge.map(center) : [midpoint(edge, pt)];
      if (!portal && (value === 1 || (!value && mask && mask & 1))) {
        const dashed = !value && mask === 3;
        if (!dashed) lines += line(edge.map(pt), "#fff", 0.128);
        lines += line(
          edge.map(pt),
          dashed ? (layer === "cells" ? "#b4a7ea" : "#77bfba") : color,
          fixed.has(i) ? 0.105 : dashed ? 0.039 : 0.075,
          !!dashed,
        );
      }
      for (const point of points) {
        const [x, y] = point;
        if (v.loopSlot === i) clues += circle(point, 0.135, "none", "#cd8015", 0.027);
        if (portal) {
          const text = String.fromCharCode(65 + k - graph.inside.length);
          const used = value === 1 || (!value && mask === 1);
          clues +=
            circle(point, 0.128, used ? color : "#fff", color, 0.026) +
            label(point, text, used ? "#fff" : color, 0.169);
        }
        if (fixed.get(i) === 2 || entries.get(i) === 2 || (!value && mask === 2 && !game.yajilin)) {
          const q: Point = portal
            ? [x + 0.187, y]
            : layer === "cells"
              ? [x + 0.09, y + 0.09]
              : [x - 0.09, y - 0.09];
          clues += label(q, "×", value === 2 ? "#b82d4d" : "#8d97a1", value === 2 ? 0.28 : 0.197, true);
        }
        if (goal)
          clues +=
            circle([x + 0.115, y + 0.112], 0.092, ink, "white", 0.018) +
            label([x + 0.115, y + 0.112], goal.m.value === 1 ? "✓" : "×", "white", 0.128);
      }
    }
  }
  return background + lines + nodes + clues + targets;
}

function countArtwork(p: CustomGrid, g: GridGeometry, v: GridView) {
  const f = gridField(p);
  const fixed = countMarks(g.width, f);
  const layers = countLayers(g.width, f.definition, g.height);
  const cell = layers.find((l) => l.tool.anchor === "cell");
  let cells = "",
    counts = "",
    targets = "";
  for (let i = 0; i < g.active.length; i++) {
    const id = g.active[i],
      x = colOf(id),
      y = rowOf(id);
    const mask = v.candidates ? v.analysis?.masks?.[i] : undefined;
    const state = fixed[i] || v.entries?.[id] || v.answer?.[i] || (mask === 1 || mask === 2 ? mask : 0);
    const focused = id === v.selected;
    const background =
      v.inspect && mask
        ? mask === v.inspect
          ? "#b9edcf"
          : mask & v.inspect
            ? "#e4e0fb"
            : "#f9dfe3"
        : state === 1
          ? "#c6eae3"
          : state === 2
            ? "#f5eddb"
            : "white";
    const numbered = cell && f.counts[cell.start + i] >= 0;
    const mixed = layers.length > 1;
    const pos: Point = [x + (numbered && !mixed ? 0.7 : 0.5), y + (numbered ? 0.73 : 0.5)];
    cells += `<rect x="${x}" y="${y}" width="1" height="1" stroke="#9393a8" stroke-width=".02" fill="${background}"/>`;
    if (state) {
      const ink = fixed[i] ? "#162537" : "#4e41a1";
      cells += circle(pos, numbered ? 0.13 : 0.21, state === 1 ? ink : "white", ink, 0.045);
    } else if (mask === 3) {
      cells +=
        circle([pos[0] - 0.115, pos[1]], 0.07, "#504b67") +
        circle([pos[0] + 0.115, pos[1]], 0.06, "white", "#504b67", 0.03);
    }
    if (v.private && p.intentions[id])
      cells += label([x + 0.84, y + 0.48], ["", "●", "○", "±"][p.intentions[id]], "#b35411", 0.26);
    if (focused)
      cells += `<rect x="${x + 0.04}" y="${y + 0.04}" width=".92" height=".92" fill="none" stroke="#6040dc" stroke-width=".066"/>`;
    if (v.private || v.entries) {
      const name = g.name(id) + (state === 1 ? ", dark" : state === 2 ? ", light" : "");
      targets += `<rect x="${x}" y="${y}" width="1" height="1" data-grid-cell="${id}" aria-label="${name}" fill="transparent"/>`;
    }
  }
  cells += `<rect x="0" y="0" width="${g.width}" height="${g.height}" fill="none" stroke="#242339" stroke-width=".045"/>`;
  for (const { tool, start, end, side } of layers) {
    const vertex = tool.anchor === "vertex";
    const r = vertex ? 0.23 : 0.185;
    for (let k = start; k < end; k++) {
      const value = f.counts[k];
      if (value < 0) continue;
      const x = ((k - start) % side) + (vertex ? 0 : layers.length > 1 ? 0.5 : 0.23);
      const y = Math.floor((k - start) / side) + (vertex ? 0 : layers.length > 1 ? 0.35 : 0.23);
      counts +=
        tool.shape === "circle"
          ? circle([x, y], r, "white", tool.ink, 0.028)
          : `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx=".04" fill="white" stroke="${tool.ink}" stroke-width=".028"/>`;
      counts += label([x, y], String(value), tool.ink, r * (value >= 10 ? 1.14 : 1.43));
    }
  }
  return cells + counts + targets;
}
