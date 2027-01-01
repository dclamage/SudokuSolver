// Keep full-solver translation identical in the audit, gap scan and replay.
export async function searchApi(load) {
  const { SudokuBuilder } = await load("solver/sudoku_builder.js");
  const { NFASerializer, regexToNFA } = await load("nfa_builder.js");
  const { Base64Codec } = await load("util.js");
  // Compare the actual CC label slots, not just partitions up to renaming.
  // The pinned optimizer selects anchors from clue priorities. Read those
  // coordinates at setup, before search, without taking any solver masks.
  function chaosAnchors(parsed) {
    const handlers = SudokuBuilder.build(parsed)._internalSolver._handlerSet;
    return handlers
      .getAll()
      .find((h) => h._canonicalAnchorCells)
      ?._canonicalAnchorCells.slice();
  }
  return { SudokuBuilder, NFASerializer, regexToNFA, Base64Codec, chaosAnchors };
}
