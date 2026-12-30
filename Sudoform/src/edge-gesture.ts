import { orthogonal, type Edge } from "./chaos.js";

// Edge tools support a tap near a dividing line, two cell taps, dragging
// through cells, and arrow keys. Keep the original grid mounted as it paints.
export function edgeGesture(
  host: HTMLElement,
  n: number,
  edgeMode: () => boolean,
  cell: (i: number, start: boolean) => void,
  edge: (pair: Edge, start: boolean, from: number) => void,
  select: (i: number) => void,
  diagonal = () => false,
  cornerMode = () => false,
) {
  let pointer = -1,
    prev = -1,
    pending = -1,
    moved = false;
  const touched = new Set<number>();
  function link(a: number, b: number) {
    if (
      a < 0 ||
      (!orthogonal(n, a).includes(b) &&
        !(
          diagonal() &&
          Math.abs((a % n) - (b % n)) === 1 &&
          Math.abs(Math.floor(a / n) - Math.floor(b / n)) === 1
        ))
    )
      return false;
    const pair: Edge = a < b ? [a, b] : [b, a];
    const key = pair[0] * n * n + pair[1];
    if (!touched.has(key)) {
      edge(pair, !touched.size, a);
      touched.add(key);
    }
    pending = -1;
    select(-1);
    return true;
  }
  function tap(i: number) {
    if (!edgeMode()) cell(i, true);
    else if (!link(pending, i)) {
      pending = pending === i ? -1 : i;
      select(pending);
    }
  }
  function hit(e: PointerEvent) {
    const r = host.getBoundingClientRect();
    const x = (n * (e.clientX - r.left)) / r.width,
      y = (n * (e.clientY - r.top)) / r.height;
    const i = x < 0 || y < 0 || x >= n || y >= n ? -1 : Math.floor(y) * n + Math.floor(x);
    return { i, x, y };
  }
  host.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const { i: raw, x, y } = hit(e);
    const i =
      cornerMode() && raw >= 0
        ? Math.max(0, Math.min(n - 2, Math.round(y) - 1)) * n +
          Math.max(0, Math.min(n - 2, Math.round(x) - 1))
        : raw;
    if (i < 0) return;
    e.preventDefault();
    host.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    prev = i;
    moved = false;
    touched.clear();
    if (!edgeMode()) {
      cell(i, true);
      touched.add(i);
    }
  };
  host.onpointermove = (e) => {
    if (pointer !== e.pointerId) return;
    const { i } = hit(e);
    if (i < 0 || i === prev) return;
    moved = true;
    if (edgeMode()) {
      const delta = i - prev;
      const step =
        i % n === prev % n
          ? n * Math.sign(delta)
          : Math.floor(i / n) === Math.floor(prev / n)
            ? Math.sign(delta)
            : 0;
      if (step) for (let j = prev; j !== i; j += step) link(j, j + step);
      else if (diagonal()) {
        const dr = Math.floor(i / n) - Math.floor(prev / n),
          dc = (i % n) - (prev % n);
        if (Math.abs(dr) === Math.abs(dc))
          for (let j = prev; j !== i; j += n * Math.sign(dr) + Math.sign(dc))
            link(j, j + n * Math.sign(dr) + Math.sign(dc));
      }
    } else if (!touched.has(i)) {
      cell(i, false);
      touched.add(i);
    }
    prev = i;
  };
  host.onpointerup = (e) => {
    if (pointer !== e.pointerId) return;
    pointer = -1;
    if (!edgeMode() || moved) return;
    const { i, x, y } = hit(e);
    if (i < 0) return;
    const dx = x - (i % n) - 0.5,
      dy = y - Math.floor(i / n) - 0.5;
    const j = i + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * n);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.29 || !link(i, j)) tap(i);
  };
  host.onpointercancel = host.onlostpointercapture = () => {
    pointer = -1;
  };
  const target = (e: Event) => (e.target as HTMLElement).closest<HTMLButtonElement>("[data-cell]");
  host.onclick = (e) => {
    const b = target(e);
    if (b && e.detail === 0) {
      touched.clear();
      tap(Number(b.dataset.cell));
    }
  };
  host.onkeydown = (e) => {
    const b = target(e);
    if (!b) return;
    const delta = new Map([
      ["ArrowUp", -n],
      ["ArrowLeft", -1],
      ["ArrowRight", 1],
      ["ArrowDown", n],
    ]).get(e.key);
    if (!delta) return;
    e.preventDefault();
    e.stopPropagation();
    const a = Number(b.dataset.cell),
      j = a + delta;
    if (!orthogonal(n, a).includes(j)) return;
    if (edgeMode() && !e.shiftKey) {
      touched.clear();
      link(a, j);
    }
    host.querySelector<HTMLButtonElement>(`[data-cell="${j}"]`)?.focus();
  };
  return () => {
    pending = -1;
    select(-1);
  };
}
