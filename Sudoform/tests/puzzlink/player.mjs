// Optional, offline interoperability gate. Run against the same pinned
// reference build as audit.mjs. The application never imports that build.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
if (!process.argv[2]) throw Error("Pass the trusted pzprjs build directory described in PUZZLINK.md.");
export const root = resolve(process.argv[2]);
const player = createRequire(import.meta.url)(join(root, "dist/js/pzpr.js"));
assert.equal(player.version, "0fdc47e4c63218adf832b5ad3057b4c6282faa0d");
export const open = (url) => {
  const p = new player.Puzzle();
  p.open(url);
  return p;
};
export const playerURL = (p) => "https://puzz.link/p?" + p.getURL().split("?")[1];
