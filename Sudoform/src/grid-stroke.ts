import { center, coordKey, pairKey, sideAt, vertex, type Point, type Segment } from "./grid-geometry.js";
import type { GridGeometry } from "./custom-grid.js";
import type { Layer } from "./grid-loops.js";

export type Brush = "wall" | "hole" | "paint" | Layer;
export interface StrokePath {
  brush: Brush;
  positions: Set<number>;
  segments: Map<number, Segment>;
}

// One pointer stroke produces one edit. Interpolate fast swipes in
// board coordinates and keep all previews out of the saved drawing.
export function startStroke(svg: SVGSVGElement, g: GridGeometry, brush: Brush, event: PointerEvent) {
  const board = g.mesh!;
  const path: StrokePath = { brush, positions: new Set(), segments: new Map() };
  let previous: Point | undefined;
  const layer = document.createElementNS("http://www.w3.org/2000/svg", "g");
  layer.setAttribute("pointer-events", "none");
  const through = brush === "cells",
    point = through ? center : vertex;
  const paint = (d: string, width: number) => {
    const stroke = document.createElementNS(layer.namespaceURI, "path");
    stroke.setAttribute("d", d);
    stroke.setAttribute("stroke", "#8152eb");
    stroke.setAttribute("stroke-width", String(width));
    stroke.setAttribute("stroke-linecap", "round");
    stroke.setAttribute("opacity", ".54");
    stroke.setAttribute("fill", "none");
    layer.append(stroke);
  };
  function record(x: number, y: number) {
    if (brush === "hole" || brush === "paint") {
      const id = coordKey(Math.floor(y), Math.floor(x));
      if (x < 0 || y < 0 || !g.sets.has(id) || path.positions.has(id)) return;
      path.positions.add(id);
      const [u, v] = center(id);
      paint(`M${u - 0.035} ${v}h.07`, 0.76);
      return;
    }
    const side = sideAt(board, x, y, through);
    if (!side || (brush === "wall" && side.cells.length !== 2)) return;
    const edge = through ? (side.cells as Segment) : side.corners;
    const key = pairKey(...edge);
    if (path.segments.has(key)) return;
    // Painting a wall along a row of vertices should not catch
    // perpendicular walls as the pointer passes a junction.
    if (brush === "wall" && path.segments.size) {
      const first = path.segments.values().next().value!;
      if (first[1] - first[0] !== edge[1] - edge[0]) return;
    }
    path.segments.set(key, edge);
    paint(`M${point(edge[0])}L${point(edge[1])}`, 0.115);
  }
  function move(e: PointerEvent) {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    const [x, y] = previous ?? [pt.x, pt.y];
    const steps = Math.min(256, Math.max(1, Math.ceil(Math.hypot(pt.x - x, pt.y - y) * 6)));
    for (let j = 1; j <= steps; j++) record(x + ((pt.x - x) * j) / steps, y + ((pt.y - y) * j) / steps);
    previous = [pt.x, pt.y];
    if (layer.childNodes.length && !layer.isConnected) svg.append(layer);
  }
  move(event);
  // A letter is a tap target. A stroke starting at the same center
  // should draw ordinary segments without also taking the portal.
  function finish(e: PointerEvent) {
    move(e);
    layer.remove();
    if (!through || !g.loops || path.segments.size) return;
    const [x, y] = previous!;
    const u = Math.floor(x),
      v = Math.floor(y);
    if (Math.hypot(x - u - 0.5, y - v - 0.5) >= 0.16) return;
    for (let i = g.loops.inside.length; i < g.loops.cells.length; i++) {
      const edge = g.loops.cells[i];
      if (edge.includes(coordKey(v, u))) {
        path.segments.set(pairKey(...edge), edge);
        return;
      }
    }
  }
  return { path, move, finish, remove: () => layer.remove() };
}
