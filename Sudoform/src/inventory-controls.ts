import type { Field } from "./fields.js";
import { range } from "./model.js";
import { identifyPiece, pentominoes, piecePattern, pieceSize, tetrominoes } from "./pieces.js";

type Inventory = Field & { kind: "ships" | "park" };

export function pieceIcon(name: string) {
  const rows = piecePattern(name)!.split("/"),
    width = Math.max(...rows.map((r) => r.length));
  return `<svg viewBox="0 0 ${width} ${rows.length}" aria-hidden="true">${rows.map((row, y) => [...row].map((c, x) => (c === "#" ? `<rect x="${x + 0.035}" y="${y + 0.035}" width=".93" height=".93" rx=".12"/>` : "")).join("")).join("")}</svg>`;
}
const label = (name: string, sea: boolean) =>
  sea ? "Length " + pieceSize(name) : name.startsWith("@") ? "Custom " + pieceSize(name) : name;
export function bankSummary(f: Inventory) {
  const sea = f.kind === "ships";
  return [...new Set(f.pieces)]
    .map((name) => {
      const count = f.pieces.filter((x) => x === name).length;
      return `<span title="${label(name, sea)}" aria-label="${label(name, sea)} × ${count}">${pieceIcon(name)}<b>×${count}</b></span>`;
    })
    .join("");
}

export function inventoryPanel(f: Inventory) {
  const sea = f.kind === "ships";
  const presets = sea
    ? ["Small fleet", "Standard fleet", "Large fleet"]
    : ["Tetrominoes", "Double tetrominoes", "Pentominoes", "All sizes 1–4"];
  return `<section class="inventory">
 <div class="spread"><b>${sea ? "Fleet" : "Shape bank"}</b><small id="bank-count"></small></div>
 <div class="bank-strip" id="bank-strip"></div>
 <details><summary>Edit ${sea ? "fleet" : "pieces"}</summary>
 <label>Replace set<select id="bank-preset"><option value="">Choose a set…</option>${presets.map((t, i) => `<option value="${i}">${t}</option>`).join("")}</select></label>
 <div id="bank-pieces"></div>
 ${
   sea
     ? ""
     : `<details><summary>Draw a piece</summary>
 <small>Use up to 16 cells joined by sides.</small>
 <div class="piece-sketch">${range(36)
   .map(
     (i) =>
       `<button aria-pressed="false" aria-label="Piece row ${Math.floor(i / 6) + 1}, column ${(i % 6) + 1}"></button>`,
   )
   .join("")}</div>
 <div class="spread"><button id="bank-add">Add piece</button><button id="bank-reset" class="link">Clear drawing</button></div><small id="bank-help" role="status"></small></details>`
 }
 </details>
 ${sea ? `<div class="spread"><button class="link" id="fleet-copy">Fill from example</button><button class="link" id="fleet-clear">Clear totals</button></div><small id="fleet-note"></small>` : ""}
 </section>`;
}
export function fleetBoard(n: number, grid: string) {
  const series = (axis: string, start: number) =>
    range(n)
      .map(
        (i) =>
          `<input type="text" inputmode="numeric" autocomplete="off" maxlength="2" placeholder="·" aria-label="${axis} ${i + 1} total" data-total="${start + i}">`,
      )
      .join("");
  return `<div class="fleet-board" style="--size:${n}">${grid}<div class="fleet-rows">${series("Row", 0)}</div><div class="fleet-cols">${series("Column", n)}</div></div>`;
}

export function inventoryControls(
  host: HTMLElement,
  n: number,
  f: Inventory,
  save: () => void,
  check: () => void,
) {
  const sea = f.kind === "ships";
  const find = (id: string) => host.querySelector<HTMLElement>("#" + id)!;
  const slots = [...host.querySelectorAll<HTMLInputElement>("[data-total]")];
  const preview: number[] = [];
  const offset = f.digits ? n * n : 0;
  const presets = sea
    ? [3, 4, 5].map((k) => range(k).flatMap((i) => Array(i + 1).fill("I" + (k - i))))
    : [tetrominoes, [...tetrominoes, ...tetrominoes], pentominoes, ["I1", "I2", "I3", "L3", ...tetrominoes]];
  function replace(pieces: string[]) {
    save();
    f.pieces = pieces.slice();
    check();
  }
  const preset = find("bank-preset") as HTMLSelectElement;
  preset.onchange = () => {
    if (preset.value !== "") replace(presets[+preset.value]);
    preset.value = "";
  };
  const bank = find("bank-pieces");
  let lastKey = "";
  function renderPieces() {
    const key = f.pieces.join(",");
    if (key === lastKey) return;
    lastKey = key;
    find("bank-count").textContent =
      f.pieces.length + (f.pieces.length === 1 ? " piece · " : " pieces · ") + f.pieces.reduce((s, x) => s + pieceSize(x), 0) + (f.pieces.length === 1 && f.pieces[0] === "I1" ? " cell" : " cells");
    find("bank-strip").innerHTML = bankSummary(f);
    const names = sea
      ? range(n).map((i) => "I" + (i + 1))
      : [...new Set([...presets[3], ...pentominoes, ...f.pieces])];
    bank.innerHTML = names
      .map((name, i) => {
        const count = f.pieces.filter((x) => x === name).length;
        return `<div><span title="${label(name, sea)}">${pieceIcon(name)}${sea ? i + 1 : name.startsWith("@") ? "✎" : name}</span><button aria-label="Remove ${label(name, sea)}" ${count ? "" : "disabled"}>−</button><b>${count}</b><button aria-label="Add ${label(name, sea)}">+</button></div>`;
      })
      .join("");
    bank.querySelectorAll("button").forEach(
      (button, j) =>
        (button.onclick = () => {
          const name = names[j >> 1];
          replace(j % 2 ? [...f.pieces, name] : f.pieces.filter((_, i) => i !== f.pieces.indexOf(name)));
          bank.querySelectorAll("button")[j]?.focus({ preventScroll: true });
        }),
    );
  }
  if (!sea) {
    const points = [...host.querySelectorAll<HTMLButtonElement>(".piece-sketch button")];
    for (const b of points)
      b.onclick = () => b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    find("bank-reset").onclick = () => {
      points.forEach((b) => b.setAttribute("aria-pressed", "false"));
      find("bank-help").textContent = "";
    };
    find("bank-add").onclick = () => {
      const code = identifyPiece(
        range(6)
          .map((y) =>
            points
              .slice(6 * y, 6 * y + 6)
              .map((b) => (b.getAttribute("aria-pressed") === "true" ? "#" : "."))
              .join(""),
          )
          .join("/"),
      );
      find("bank-help").textContent = code
        ? "Added " + label(code, false) + "."
        : "Draw one connected piece of 1–16 cells.";
      if (code) replace([...f.pieces, code]);
    };
  }
  if (f.kind === "ships") {
    for (const [j, b] of slots.entries()) {
      b.onfocus = () => b.select();
      b.oninput = () => {
        if (!/^\d{0,2}$/.test(b.value) || +b.value > n) {
          b.value = f.totals[j] < 0 ? "" : String(f.totals[j]);
          b.select();
          return;
        }
        const total = b.value === "" ? -1 : +b.value;
        if (total === f.totals[j]) return;
        save();
        f.totals[j] = total;
        check();
      };
      b.onkeydown = (ev) => {
        if (!["Enter", "ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(ev.key)) return;
        ev.preventDefault();
        slots[(j + (ev.key === "ArrowUp" || ev.key === "ArrowLeft" ? -1 : 1) + 2 * n) % (2 * n)].focus();
      };
    }
    find("fleet-clear").onclick = () => {
      save();
      f.totals.fill(-1);
      check();
    };
    find("fleet-copy").onclick = () => {
      if (preview.length !== 2 * n) return;
      save();
      f.totals = f.totals.map((x, j) => (x < 0 ? preview[j] : x));
      check();
    };
  }
  return (answer?: number[]) => {
    renderPieces();
    if (f.kind !== "ships") return;
    preview.length = 0;
    for (const [j, b] of slots.entries()) {
      const t = f.totals[j];
      if (answer)
        preview[j] = range(n).filter(
          (k) => answer[offset + (j < n ? j * n + k : k * n + j - n)] === 1,
        ).length;
      b.value = t >= 0 ? String(t) : "";
      b.placeholder = answer ? String(preview[j]) : "·";
    }
    (find("fleet-copy") as HTMLButtonElement).disabled = !answer || !f.totals.includes(-1);
    (find("fleet-clear") as HTMLButtonElement).disabled = f.totals.every((v) => v < 0);
    find("fleet-note").textContent = answer
      ? "Faint totals belong to this example. Fill to keep them."
      : "Enter totals beside the grid. Blank leaves a line open. Zero rules out all ships.";
  };
}
