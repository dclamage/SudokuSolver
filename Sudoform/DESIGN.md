# Sudoform requirements and design decisions

[README](README.md) describes the shipping editor. This document captures the product direction, decisions, test cases and open work. A feature named here is a design target unless the implementation status explicitly says otherwise.

## Product goals

Sudoform is a setter-first desktop and mobile puzzle editor. A setter should be able to open a normal Sudoku, add a clue, check uniqueness and share it without learning the general puzzle model. The same tools should support inventing new genres by combining rules. Prioritize quick iteration, intelligible deductions and faithful presentation.

- Preserve the familiar gestures of [Sudoku Maker](https://sudokumaker.app/), f-puzzles and the [SudokuSolver user scripts](https://github.com/dclamage/SudokuSolver/wiki). Review click counts, keyboard shortcuts, touch targets, repeated placement and discoverability. Keep preferences optional. A repeated dot should take one edge tap, a new clue one drawing gesture plus its required parameters.
- Use optimized native TypeScript and local workers, with a portable offline build. The abandoned React/WASM prototype is outside this design. Keep the classic and variant Sudoku path fast. Use specialized solvers or propagators when a puzzle's assumptions differ. No C# runtime dependency.
- Pursue the solving features of the C# SudokuSolver, including logical and brute-force behavior. Measure correctness against independent oracles and real puzzles. Compare performance against [ISS](https://sigh.github.io/Interactive-Sudoku-Solver/) with disclosed sample selection, limits, unsupported cases and tail latency.
- Support SudokuPad-style center, corner and given marks, independent cosmetics, editable constraints with linked visuals, dynamic fog, playtesting and faithful SudokuPad export where representable. The versioned Sudoform project is the lossless editable source. Surface limitations when exporting other formats.

## Scope and status

**Baseline at 0a91129.** Square boards of order 4–16, mandatory Latin rows and columns, standard or drawn regions, SudokuPad export for 4–9, digit solver, globals, customizable negatives, puzzle-local rules, state machines, visual tests, whole-clue groups and a two-color sketch with optional digit mapping. True candidates, capped frequencies, placement analysis, logical moves, fog and bypass analysis exist with limits described in the README. The custom-rule catalog and ISS adapters are developer comparisons. Neither is an editor import feature.

**Implemented since the baseline.** Rows, columns and regions now have independent switches. Geometric regions can still be drawn and referenced. A document can have digits, one independent binary answer layer, or both. Snake Egg, Star Battle and Yin-Yang have standalone and hybrid editors, playtest, exact forced states and capped clue impact. Hybrid counts refer to joint answers. The solver can separately prove uniqueness of the digits and of the layout. It does not count all distinct projections. Private Intentions support digit sets and binary states in selected cells, including classic Sudoku. [Usage and limits](README.md#intentions) describe these workflows.

**Unknown regions implemented.** A digit grid through order 9 can append a region partition after its digit and optional two-state variables. [Chaos Construction](README.md#chaos-construction) includes private local trials, public edge clues, independent candidate proofs, playtest marks, region Intentions and projected uniqueness. The editor includes a copy of the public gdc clue diagram.

**Routes implemented.** [Paths and loops](README.md#paths-and-loops) store cell use and separate undirected edges after any digits and layout. Unknown region labels come last. Junction rules control degree. Component tests eliminate disconnected loops, wrong terminal pairs and unreachable mandatory cells. Checkpoint order is tested on the connected traversal without multiplying solutions by orientation. Use the same presence variables to link shading to paths. The first maze test uses the public geometry of Rat Run 1. For small full regions, cache the permutations satisfying each visited pattern and its internal steps. This removes most digit branching in the 6×6 example. Larger regions use a reachable-sum filter. The other Rat Run examples still need doors, teleports and more flexible endpoints.

**Implementation decisions.** Keep the hot domain array contiguous. Ordinary grids have only digit variables. A standalone layout has one two-state variable per cell. A hybrid appends those variables after the digits. Watchers schedule only affected filters. Snake Egg membership determines edges and components without extra direction or egg labels. Sum and connectivity checks use the same solution identity in previews and full counts. Use the existence of a second witness differing on a requested layer for projected uniqueness. Store house settings, layout and intentions as optional fields in version 1 documents. Missing house settings preserve the original Sudoku rules.

| Product boundary | Examples and expected treatment |
| --- | --- |
| Core static puzzles | Sudoku, Latin squares, arbitrary regions, no house rules, Samurai and shared cells, hexagonal or irregular layouts, object placement and hybrid puzzles |
| Core unknown structures | Chaos Construction, deconstruction, Fillomino, Star Battle, Yin-Yang, LITS, Snake Egg, paths and loops, Flow, Rat Run |
| Conditional and progressive puzzles | Hidden clues, rules revealed during a solve, staged puzzles, deterministic changes in orientation or rule activation |
| Separate future investigation | Gravity with persistent movement, reversible or irreversible player actions, and puzzles requiring a search over histories |
| Outside the proposed initial scope | Unrestricted game scripting and executing arbitrary code supplied by shared constraints |

These categories describe the intended scope. They are independent of release order. A stage transition that merely reveals information has different semantics from one that changes which answers are legal.

## Core model

1. **Geometry.** Cell positions, edges, vertices, neighbor relations, rays, coordinates and transformations belong to the board. Multiple grids may reference a shared cell. A region is a collection of cells. Uniqueness is a rule. Disable rows, columns and regions independently, including all three. Keep drawn areas available to rules even when they impose no digit constraints. Support inactive cells and multiple partitions as the model grows.
2. **Variables and answer layers.** Digits, shading, stars, path edges, region membership, direction, activity and clue values can have independent domains. A puzzle without digits should have no phantom digit solutions. Distinguish independent choices from derived values. A dark digit set is a useful shortcut, but many puzzles need both colors available for the very same digit.
3. **Named collections.** Support ordered paths, sets of cells, regions, neighborhoods, boundaries, connected components, complement, union, intersection and difference. Collections may be supplied by the setter or discovered in the solution. Give built-in constraints a way to consume them. For example, a Renban on an unknown route must propagate in both directions.
4. **Constraints.** Compile a declarative model to specialized filters sharing changes to domains. Preserve existing Sudoku fast paths. Binary propagation, connected components, region growth, shape placement, sums, finite automata and path connectivity warrant specialized implementations. A complete assignment must pass exact checks even when partial propagation is deliberately weak.
5. **Parameters.** A number may be a literal, a cell, a named variable, an expression or an unknown in a declared range. Shared variables must stay shared across branches and instances where requested.
6. **Presentation.** Drawings, clues, visibility, play tools and the mathematical model have separate responsibilities. Keep private construction information out of public exports. A setter may choose different visuals for equivalent rules, or a single ambiguous visual for multiple alternatives.
7. **Solution identity.** Count distinct requested answers. A grid satisfying both branches of OR counts once. Relabeling unknown regions, reversing an undirected path, or choosing a different internal witness must not multiply answers. Distinguish full joint answers from projections such as distinct digit grids, partitions or paths. Let the setter choose which uniqueness question matters. A projection needs deduplication or a search that proves existence over the omitted variables.

### Consequences for existing code

- The assumptions in `model.ts`, `rules.ts`, `engine.ts`, `logic.ts`, `chains.ts`, `marks.ts`, `impact.ts`, `board.ts`, `worker.ts` and `scene.ts` have to agree. A missing house affects candidates, links, hidden singles, fish, peers, cage totals, cleanup, region display and generated solver rules. Only complete houses guarantee all symbols. A row or region used for geometric indexing need not be a uniqueness house.
- Keep document compatibility. Old files must retain their semantics. Validate imported data, reject unsupported combinations explicitly, and test the portable build as well as the module build. Keep expensive searches cancellable and discard stale worker results.
- Geometry-specific rules should declare requirements. A knight move or orthogonal ray needs an interpretation for each supported topology. Overlap in Samurai means one shared value with houses on both boards.

## Setter workflows

**Standing requirement for every new puzzle type.** Design the setter workflow alongside the solver. Identify what a setter places, changes, removes and compares repeatedly. Give them a direct way to ask what can go where, what must go where and how each proposed clue changes the answer count before committing it. True candidates applies to non-digit objects too. Include shading states, stars, line segments, endpoints, complete paths, borders and region membership wherever those are meaningful. Keep the selection, orientation and current brush when iterating. Test the gesture count and discoverability on both touch and desktop.

**Live analysis.** Display contradictions, uniqueness and capped counts. True candidates need per-value witnesses and adjustable frequency caps. Extend this to feasible clue placements, including arrows, and estimate their impact. Compare placements using the same solution definition and cap. A timeout or an incomplete sample cannot establish impossibility. Separate local deductions, global feasibility, and unknown or pending results. Show examples and counterexamples where useful.

**Intentions.** This is the user’s preferred name for private construction goals. They also apply to classic Sudoku. An intention selects an area, a set of digits or one layout state, and a quantifier. Every, none, at least one and numeric equality or bounds are available. A compatible answer satisfies all intentions simultaneously. Forced means that the public puzzle has a solution and no public solution violates this one intention. Still open means that both outcomes are possible. Impossible means that no public solution meets it. Individually feasible intentions can conflict. Never use other intentions to prove an intention forced. Offer a counterexample for each unforced goal. Save intentions in editable projects, keep them out of public counts, playtest, artwork and SudokuPad, and prefer compatible witnesses for Show solution in Set mode.

**Further intended-answer tools.** Let the setter privately sketch a solution, region layout, route or shading. Check compatibility with the draft, forcedness from public clues alone, and remaining alternatives separately. Comparing two solutions should help the setter find clues that distinguish them. Avoid accidentally using the intended solution as a premise for uniqueness.

**Logic and bypasses.** Show all available moves found by the enabled finders, highlighting affected cells, digits, edges or regions and explaining why the move works. Include human techniques for variants, cross-layer counts, connectivity and shape reasoning. Support author-defined techniques. Test whether intended steps can be skipped and show the alternative path. The existing bounded technique and single alternate trace do not exhaust that problem.

**Progressive reveals.** Model trigger conditions over correct digits, paths, regions and other achievements. A trigger can reveal cells, graphics, constraints, rules or a new grid. Distinguish omniscient verification from logical analysis with only currently available information. Check reachability of reveals and unintended shortcuts. Keep this separate from an action-dependent state space.

**Whole clues and guided placement.** A private clue is one validated rule tree, with either polarity. A negative intention negates the conjunction of its propagators. It never negates each propagator separately. Use the current partition for region-dependent clues. Keep public mark exemptions, artwork and candidate data separate from the private overlay. For suggestions, preserve one joint intended witness, prefer placements away from the target, compare rejected and surviving alternatives, and test the public problem again when the sample is incomplete. Use a separate stopped or unknown state when a proof budget expires. The first implementation targets one goal or joint uniqueness and supports the families listed in [Find clues](README.md#private-rules-and-clue-suggestions).

## Custom constraints

- Allow native rules, saved custom definitions and nested groups to be nodes. Support AND, inclusive OR, none, exactly one and comparisons of a count of true children against N. Count each nested child once. Nodes can have independent selected cells or bind to shared inputs such as the same ordered path.
- Shared paths are implemented for compatible branches. The ambiguity preset (`#ambiguous`) binds Region Sum and Renban to one neutral line and supports repeated drawing. Checking combinations counts mutually exclusive patterns for two to five children, including nested subtrees. A single-region line conventionally passes the Region Sum test. Each Region Sum leaf can opt into a mandatory crossing, evaluated against the actual partition on Chaos grids.
- Allow puzzle-wide extensions to existing tools. White dots may join regions and black dots may separate them. Represent the role of the line center, each cell, each segment and the surrounding neighborhood. Linked visuals should remain editable even for specialized clues.
- Pairwise rules support digit graphs and formulas, symmetry choices and an optional all-given negative. Allow custom global offset rules with no graphics, including chess, taxicab and Dutch Flatmates. Keep the either-dot exemption for negative Kropki configurable.
- Fixed segmentation uses a dot **between** cells. The machine can restart or consume a boundary symbol. Inferred segmentation must support Ten Lines and relationships between adjacent segment aggregates. Preserve ordering for outside clues, rays, arrows, indexed values, sandwich, skyscrapers, killer and psycho killer examples. Use the [Sudoku Maker catalog](https://docs.google.com/spreadsheets/d/1C5rQaYlDJb3HVzHJSp5UibgM9uo57fwRdxgUOl8t7nA/edit?gid=0) and [ISS index](https://sigh.github.io/iss-sudoku-index/) as real coverage checks.
- Reuse and sharing should start with portable definitions containing stable identifiers, pinned versions, inputs, geometry requirements, visuals, gestures, examples, tests and bundled dependencies. Check cycles, missing dependencies and resource limits. Upgrades should be explicit. Future accounts, synced projects and a moderated community library are ideas for later. Local setting and export should remain available.

### Portable rule library

Save one public clue as a versioned definition with an example on a specific board size. A shared line binds one gesture to every branch. Independent branches retain their relative coordinates, with optional rotation and reflection. A standalone symbol set carries the relation and coverage settings while the destination supplies the marks. A named numeric input may refer to several leaves of a nested definition. All linked defaults must agree.

A puzzle carries an independent copy with the original identifier, name and revision. Nested copies are fully included, so loading a puzzle requires no library lookup or network access. Rule packs use a versioned JSON envelope and the same validation as puzzle elements, with size, nesting and count limits. Duplicate identifiers and revisions with conflicting content stop an import before writing anything. Multi-device sync, migration across grid sizes and bundled author test suites remain open.

## Reference scenarios and acceptance tests

### Snake Egg

Use a single orthogonal path without branching, cycles, repeated cells or orthogonal self-contact. Allow diagonal contact. The maximal orthogonally connected components outside the path are the eggs. Require the specified multiset of sizes exactly. For the [standalone genre](https://www.gmpuzzles.com/blog/2024/09/snake-egg-by-serkan-yurekli-2/), support endpoints and size clues. Distinguish a known egg cell from a known egg size. An incomplete component can still merge or grow.

In [Phistomefel's Sudoku hybrid](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=0003K1) each size-k egg contains 1 through k once each. With 9×9 Sudoku and egg sizes 1–8, the snake has 45 cells, contains exactly d copies of each digit d, and sums to 285. Every 9 lies on the snake. Use the counts for propagation and explanations. A separate [Dutch Baby variant](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000GJE) uses a sum clue in each killer egg and Whispers on the snake. It has different digit semantics.

Target previews include possible snake cells and edges, egg sizes and shapes, endpoints, candidate digits and clue impact. Offer a private intended snake, detect the eggs and compare against other completions.

### Star Battle, Yin-Yang, Fillomino and LITS

- Star Battle has exact object counts per chosen collection and no king contact. A reproducible 4×4 test with one star per row, column and 2×2 box has two layouts. Requiring stars to occupy odd digits yields 104 joint answers over 100 distinct Sudoku grids. Fixing `2134342112434312` admits two layouts. Adding a star at r1c2 leaves one.
- Yin-Yang uses independently configurable connectivity and monochrome 2×2 restrictions. Preserve the exhaustive 4×4 coloring test. Extend from the existing sketch and digit mapping to independent color variables referenced by other clues.
- LITS has a separate room map. Normalize disconnected pieces before checking candidate tiles. Preview every supported placement of each shape within a selected room and allow the setter to target one privately. The 4×4 test enumerates all 65,536 colorings independently, classifying tetrominoes under the eight symmetries.
- Fillomino requires component sizes, equal labels within a component and separation of neighboring equal-size components. LITS requires connected tetrominoes in drawn regions, shape comparison, global shading connectivity and the 2×2 restriction. Test these as combinations of reusable primitives.
- Fillomino now has size domains independent of board order, up to 16. Region membership is derived from connectivity through equal values. Check components before pruning newly fixed cells, then enforce growth capacity and reject oversized merges. A shortest path guides same-region searches without excluding longer routes. The independent 4×4 reference enumerates connected partitions and compares complete sets at size four.
- Deconstruction needs activity variables and unknown placements of regions. An inactive cell, an empty cell and an unassigned digit have different meanings.

### Chaos Construction

Treat unknown regions as answers. A setter can draw borders, join neighbors, paint a group or inspect one cell. Show true borders and connections, cells that must, may or cannot share the selected region, viable shapes and explanations for isolated pockets, insufficient space and other conflicts. Keep local shape checks distinct from tiling the entire board and from full digit-plus-region feasibility.

Use [Rangsk's gdc is chaos](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000LAV). White dots join regions, black dots separate them, entropic lines use pairwise distinct regions, zipper centers exclude the other line cells and count same-region cells in their 3×3 neighborhoods including themselves. The upper-left zipper forces r2c3 = 4 and the core r1c3, r2c3, r3c2, r3c3. Local enumeration gives 230 connected size-nine shapes excluding its other six line cells, 150 after excluding r4c4, then 52 after rejecting leftover components whose sizes are not multiples of nine. Joining r3c1 to r3c2 leaves zero at that last check. These are local regression targets, not counts of full solutions.

**Implementation.** Generate connected shapes once using a frontier that excludes previously tried siblings. Filter on public region relations, possible digit masks, leftover component sizes and any neighborhood counts. Build an unlabeled cover by selecting one unfilled cell and branching over whole compatible shapes. Apply matching on every selected region and recompile partition-dependent rules against the completed map. Keep shape catalogs independent of private assumptions and previous witness searches. The independent 4×4 oracle enumerates all Latin squares and connected partitions, including all 13,872 joint answers. The gdc regression checks the diagram, digits, shape connectivity, line extensions, dots and uniqueness. The local example above runs with its stated hypotheses in isolation.

### Exterior values, loops and routing

- Escape the Grid needs playable exterior cells without implicit houses, including an unknown Numbered Rooms clue lying on a Renban that leaves and reenters the board. Infer placement direction, allow an override, bind one variable to both roles and support notes and candidates outside the grid.
- Support single paths, a spanning loop visiting numbered checkpoints in order, and disjoint paths pairing colored endpoints with full coverage. Degree rules alone allow disconnected cycles. Specify coverage, allowed contacts, crossings, direction and endpoint identity.
- Use [Rat Run 1](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000IFI), [7](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000IYO) and [28](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000RNK) to test walls, conditional diagonals, unknown paths with digit constraints, sums of path intersections with boxes, directed doors, portals and multiple paths. Rat Run uses different self-contact rules from Snake Egg.

## Measurement and open decisions

- Preserve the baseline and rerun the [documented comparison](README.md#compare-uniqueness-speed). The baseline's paired median was competitive. The main gap was the long tail, including 31 Sudoform timeouts among 307 translated cases and seven of twelve Region Sum Line cases. Profile before attributing a slowdown to a tag.
- Gate each increment on independent positive and negative examples, exhaustive small cases when practical, saved project reload, desktop and touch interaction, standalone behavior and export validation. Distinguish solver, authoring, playtest and export coverage.
- Open design questions include projected counting at scale, the representation of overlapping and arbitrary geometry, which custom definitions merit native acceleration, packaging and moderation for shared libraries, and how to express changes that depend on player action order. Keep those decisions reversible.

### Search optimizations for arithmetic and machine rules

Distinct runs track reachable digit subsets. Runs that permit repeats track running sums. Intersect totals across every segment before recovering the supported digits. Only use house uniqueness in a full puzzle where those houses are active. Independent relation tests and negative branches must remain valid outside Latin grids.

On a fixed digit grid through order 9, two or more eligible lines can also introduce internal search variables for their totals. Each run must lie in a known all-different house. A dynamic program finds a disjoint cover for each house. Count a shared total once per covered run and bound the leftover digits by the house sum. The first 15 totals have separate bits, any larger ones share a bit and receive an exact check on completed runs. Never count or export auxiliary variables. Partition public digit domains on public cells only. Worker counts can use the private variables internally.

Small killer cages retain exact positional support. For larger cages, mandatory digits eliminate candidates in cells seeing all their possible positions. Apply short complementary sums only for disjoint coverage. State machines precompute viable transitions for each stream position. Small machines use 32-bit state sets and reuse an unchanged prefix after a successful pass. Compiled caches belong to a single rule and a single worker.
