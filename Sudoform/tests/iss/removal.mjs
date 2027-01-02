// Remove alternating whole top-level clues. Geometry and globals stay
// active, even when a missing marker now bans a digit pair.
const keep = new Set([
  "Shape",
  "Var",
  "YinYang",
  "Doppelganger",
  "ChaosConstruction",
  "RegionSameValues",
  "RegionSize",
  "FullRankTies",
  "NoBoxes",
  "Jigsaw",
  "StrictXV",
  "StrictKropki",
  "DisjointSets",
  "AntiConsecutive",
  "AntiKing",
  "AntiKnight",
  "AntiTaxicab",
]);

export function removeAlternating(constraints) {
  const retained = [],
    removed = [];
  let index = 0;
  for (const c of constraints) {
    if (keep.has(c.type) || index++ % 2) retained.push(c);
    else removed.push(c);
  }
  return { retained, removed };
}
