import { newGrid, coordKey as at, checkGrid } from "../../dist/custom-grid.js";
import { emptyRoute } from "../../dist/route.js";
import { newField } from "../../dist/fields.js";
import { blank,range } from "../../dist/model.js";

// Real documents opened through Custom grids. Geometry, given domains and
// constraints are serialized in exactly the form the editor uses.
function example(grid, cells = checkGrid(grid).active) {
  return { mode: "native", grid, cells };
}
function latin(n, symbols = 9) {
  return { ...newGrid("square", n), regions: false, symbols };
}
const block = (r, c, n) => range(n * n).map((i) => at(r + Math.floor(i / n), c + (i % n)));
export function gridCase(id) {
  if([53,163,188].includes(id)){
    const n=id===53?5:4;
    const layout=blank(n);
    layout.houses={rows:false,columns:false,regions:false};
    layout.regions.fill(0);
    const patch=range(9).map(i=>Math.floor(i/3)*n+i%3);
    if(id===53){
      layout.fill={max:16,joins:[],borders:[]};
      layout.givens=range(25).map(i=>patch.includes(i)?0:16);
    }else if(id===163){
      layout.regions=range(16).map(i=>i>>2);
      layout.field=newField(4,"stars");
    }else{
      const r=layout.route=emptyRoute(4,"loop");
      r.induced=true;r.cover="some";r.cells=range(16).map(i=>patch.includes(i)?0:2);
    }
    return {mode:"native",layout,cells:id===163?range(16):patch};
  }
  if (id === 15)
    return example({ ...latin(6), rows: false, columns: false, boards: [0, at(6, 0)], paired: true });
  if ([87, 88, 89, 90, 91].includes(id)) {
    const n = id === 88 || id === 91 ? 6 : 4;
    return example({ ...latin(n), boardTypes: n });
  }
  if (id === 92)
    return example({
      ...latin(8, 8),
      clues: [0, 4, 32, 36].map((i) => ({ kind: "quota", value: 4, cells: block(i >> 3, i % 8, 4) })),
    });
  if (id === 105 || id === 110) return example({ ...latin(4), boardTypes: 8 });
  if (id === 129)
    return example({
      ...latin(6),
      clues: [0, 3, 18, 21].map((i) => ({ kind: "unique", cells: block(Math.floor(i / 6), i % 6, 3) })),
    });
  if ([76, 145, 146, 162].includes(id)) {
    const n = id === 145 || id === 76 ? 4 : 9;
    const start = at(n - 1, n - 1);
    const grid = { ...newGrid("overlap", n), boards: [0, start] };
    const cells = [...range(n).map((i) => at(n - 1, i)), ...range(n).map((i) => start + i)];
    return example(grid, cells);
  }
  if (id === 160)
    return example({
      ...latin(3),
      rows: false,
      columns: false,
      clues: range(3).flatMap((k) => [
        { kind: "variety", cells: range(3).map((i) => at(k, i)), value: k + 1 },
        { kind: "variety", cells: range(3).map((i) => at(i, k)), value: k + 1 },
      ]),
    });
  if (id === 166) return example({ ...latin(3), rows: false, columns: false, boardTypes: 3 });
  if (id === 167)
    return example({
      ...latin(3, 6),
      rows: false,
      columns: false,
      antiKing: true,
      clues: [
        { kind: "room", cells: block(0, 0, 3).slice(0, 3) },
        { kind: "room", cells: block(0, 0, 3).slice(3) },
      ],
    });
}
