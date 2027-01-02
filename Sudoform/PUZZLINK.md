# puzz.link coverage and setting plan

**[Player links](README.md#open-a-puzzle-link) now work for standard Sudoku, Minesweeper, Nurikabe, Creek, Kuromasu, Cave, Kurotto, Tapa, Yin-Yang, Cross the Streams, Nonogram, Fillomino, LITS, Aqre, Star Battle, Rooms of Factors, Kropki, Minarism, Skyscrapers, Slitherlink, Masyu, Yajilin, Simple Loop, Numberlink, Arukone, Battleships, Statue Park, Cojun, Ripple Effect, Meander, Kakuro and Kakuru.** The editor reads and writes the supported public clue formats locally. The project retains the original URL and creator credit. The 245-type inventory below is a separate feasibility study.

### Application checks

The [native number codec](src/puzzlink-codec.ts) reads a bounded raw query. It distinguishes zero, blank, extended integers and question marks. The [type adapter](src/puzzlink.ts) rejects unsupported options, sizes, types, unrepresentable unnumbered clues and unconsumed data. A configurable sea rule keeps the Nurikabe player’s empty-sea behavior through clue removal, replacement surveys, search and reload. New Pencilshire Nurikabe drafts still require a nonempty sea unless explicitly changed.

Run `npm test` for local [round-trip and rejection tests](tests/puzzlink.test.mjs). On January 2, 2027 UTC, `node tests/puzzlink/links.mjs /path/to/pzprjs --sets` against the pinned build below matched all 258 player round trips and all 856,576 shadings across 21 small cases. The upstream player accepted all 12 solved examples and rejected all 12 deliberately damaged controls. The small cases include contradictory clues, a blank board, a real zero and a single island filling the board. The count excludes shadings on a fixed light clue.

[Player color settings](tests/puzzlink-colors.test.mjs) resolve the Cave, Kuromasu and Kurotto differences below. A virtual exterior can join wall groups without satisfying an explicit requirement for a wall inside the board. Kurotto zero and an unnumbered circle have different effects on neighbors. In all three genres, the setting persists after the last clue is removed. Existing Pencilshire drafts keep their original rules.

[Rectangular count tools](src/grid-count-panel.ts) use one clue layer per anchor type and one shading answer. On January 2, 2027 UTC, `node tests/puzzlink/rectangles.mjs /path/to/pzprjs --sets` passed 62 round trips, two accepted and two deliberately broken answers, and 33,216 complete layout comparisons over nine small cases. The 5×3 Minesweeper and 3×5 Creek examples also solve through three and nine explained steps respectively. [Independent enumeration](tests/count-grids.test.mjs) checks clue edits, intentions and capped answers at every position on 3×4 and 4×3 mixed boards.

[Kakuro and Kakuru](src/puzzlink-sums.ts) preserve exterior totals, split clues, zeroes, blocks and question marks. On January 2, 2027 UTC, `node tests/puzzlink/sums.mjs /path/to/pzprjs --sets` matched 133 links and 1,016,955 complete digit assignments. Both sample answers passed and the damaged controls failed. [Editor tests](tests/cross-sums.test.mjs) compare each proposed total and private goal verdict against a fresh solve after the edit. With cap eight, `node tests/bench-cross-sums.mjs` measured warm p95 below 0.6 ms per selected position for open, contradictory and unique 5×5 boards including compilation.

[Number room links](src/puzzlink-number-rooms.ts) share adjacency, digit order and player borders. On January 2, 2027 UTC, `node tests/puzzlink/number-rooms.mjs /path/to/pzprjs --sets` compared 231 links and 1,159,356 within-room permutations with the player. The [editor tests](tests/number-rooms.test.mjs) check candidate frequencies and membership of gained, kept and lost sets under all twelve rule combinations. At cap eight, `node tests/bench-room-moves.mjs` measured 0.53 ms and 0.17 ms warm p95 for one cell’s moves on open and contradictory 9×9 row layouts, with compilation.

[Piece links](src/puzzlink-pieces.ts) retain standard and custom banks, multiplicities, circle colors, straight ship parts and row or column totals. On January 2, 2027 UTC, `node tests/puzzlink/pieces.mjs /path/to/pzprjs --sets` checked 95 links, two solved and damaged controls, and 786,432 complete occupancy comparisons. Printed ship parts count as occupied independently of the player's answer marks. A 4×4 Statue Park link permits one 16-cell piece and no clear cells. The native setting remains available.

On the same machine, `node tests/bench-example-clues.mjs` measured all 81 guided edits on a 9×9 with one clear cell and cap eight. Reusing compiled placement lists cut warm p95 from 36.88 to 8.42 ms for Statue Park and 3.78 to 2.73 ms for Battleships. A middle clue keeps both orientations, even when the example shows only one.

[Route links](src/puzzlink-routes.ts) preserve printed endpoints, optional coverage and Simple Loop blocks. On January 2, 2027 UTC, `node tests/puzzlink/routes.mjs /path/to/pzprjs --sets` round-tripped 1,084 links. The player and Pencilshire agreed on 519,120 checks covering every single path and cycle on 4×4 plus unions of paths for all three pairings of the corners. Empty Simple Loop drawings on an entirely blocked grid have different semantics, so links for that case are unavailable.

[Circles, runs and sizes](src/puzzlink-layouts.ts) reuse ternary markers, margin numbers and independent wall segments. On January 2, 2027 UTC, `node tests/puzzlink/layouts.mjs /path/to/pzprjs --sets` passed 212 round trips and four accepted and four damaged answers. The player agreed on 1,507,328 binary layouts including eight 4×4 Nonograms. The 524,288 Nonogram comparisons include a contradiction, the all-light answer, solid squares, disconnected pictures and ambiguous runs. It also agreed on 519,456 Fillomino comparisons using two wall configurations and all 259,728 valid 4×4 size layouts. [Unit tests](tests/puzzlink-layouts.test.mjs) cover the all-light option after edits, both run wildcards, partial walls and the maximum size of 256.

[Latin edges and views](src/puzzlink-latin.ts) share ordinary Pencilshire clues. [Regression tests](tests/puzzlink-latin.test.mjs) cover both colors for 1–2, blank edges with and without the negative rules, opposite inequalities, optional givens and all four view directions. On January 2, 2027 UTC, `node tests/puzzlink/latin.mjs /path/to/pzprjs --sets` passed 500 round trips including three solved and three damaged controls. The upstream checker agreed on all 173,952 Latin square comparisons across 302 distinct inputs, including every single-edge change to the Kropki and Minarism examples and every possible margin count and given in the Skyscrapers example.

The [room adapter](src/puzzlink-rooms.ts) decodes wall runs independently in each direction. A connected room’s first cell in reading order determines the position of its number in the stream. The top cell of the leftmost column determines where it prints. [Tests](tests/puzzlink-rooms.test.mjs) exercise both orders, changed labels and cage order, gaps and overlap. On January 2, 2027 UTC, `node tests/puzzlink/rooms.mjs /path/to/pzprjs --sets` checked 277 round trips, four accepted answers and four damaged controls, plus 986,496 answer comparisons across 15 shading or star boards and six Latin squares.

The [Tapa adapter](src/puzzlink-tapa.ts) keeps print order separate from the logical group. On January 2, 2027 UTC, `node tests/puzzlink/tapa.mjs /path/to/pzprjs --sets` passed 53 round trips including all 90 valid arrangements at each size 4–16. The player accepted the solution and rejected the damaged control. Nine additional round trips compared 311,296 layouts. [Unit tests](tests/puzzlink-tapa.test.mjs) cover candidate masks, replacements, private goals, the negated rule in clue review and the export blocker for an incompatible lone wildcard.

The [loop adapter](src/puzzlink-loops.ts) handles full rectangles from 2 to 16 per side. The [application tests](tests/puzzlink-loops.test.mjs) include removing a clue, contradictory layouts, zeroes, a last-cell count, both pearl colors, both Yajilin displays, private intentions and unsupported exports. Run `node tests/puzzlink/loops.mjs /path/to/pzprjs --sets` for 63 independent round trips, six correct solutions and six damaged controls. On January 1, 2027 UTC all matched, as did all 30,080 playable layouts in thirteen small cases. The player prevents drawing or shading on blocked cells. The checks exclude those inaccessible inputs.

Yajilin without a loop can pass the player if every non-clue cell can be shaded. The adapter checks this assignment directly on import and export. A numbered arrow must have both direction and count. Under flag `b` the player draws both `0.` and `+` as an empty gray blocker. The writer normalizes these to `+` and keeps the original link on the project. With plain arrows, `0.` prints a question mark while `+` would be invisible and is rejected. Gray clue display is editable. Projects retain author credit. Only the public clues and display option enter player links.

## Evidence on January 1, 2027 UTC

The [player picker](https://puzz.link/list.html) had **245 types in 17 groups**. The IDs matched the [source list](https://github.com/robx/pzprjs/blob/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/src-ui/list.html) at the revision served by the [player](https://puzz.link/p). The [registry](https://github.com/robx/pzprjs/blob/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/src/pzpr/variety.js) uses 149 implementation modules for those types. Two extra registry entries are helper editors. Sharing a module does not imply sharing rules.

| Check | Result | What it establishes |
| --- | ---: | --- |
| Open the first URL example per type, serialize and reopen using the upstream player | 245/245 | Stable canonical URL, type and player file data |
| Translate clues from the decoded examples to an editable Pencilshire model, reload JSON, validate, search to two answers | 28/28 | One uncapped answer per example on Pencilshire `41d4072` |
| Put each answer and a deliberately incomplete control into fresh copies of the upstream puzzle | 28 accepted, 28 controls rejected | Independent validation of the returned answers |
| Separately check the [Skyscrapers](https://puzz.link/p?skyscrapers/5/5/g2l2g43l35) and [Masyu](https://puzz.link/p?masyu/10/10/6000123630000664000026000239000000) examples from the [homepage](https://puzz.link/) | Both passed | Includes a 10×10 board and a URL alias |

These are selected small cases. The upstream checker verifies a completed answer without proving uniqueness. The comparisons do not establish general rule equivalence, faithful artwork, mobile entry or export. The 245 count describes puzzle types. It says nothing about the share of [indexed puzzles](https://puzz.link/db/) we can read. Keep this measurement separate from the [ISS and GM audit](AUDIT.md).

### Where matching answers can mislead

The [comparison](tests/puzzlink/audit.mjs) also enumerates all 65,536 binary layouts per blank 4×4 and 32,768 per single light clue at R2C2. Across 15 cases that is **720,896 layouts**. Compare the actual sets. In blank Cave each side accepts 9,349 layouts and they disagree on two.

| Case | Both accept | Player only | Pencilshire only |
| --- | ---: | --- | --- |
| Blank Cave | 9,348 | All dark | All light |
| Blank Kuromasu / Kurotto | 561 / 65,535 | None | All light in each |
| Blank Cross the Streams | 3,755 | All light | None |
| Cave 7 / Kuromasu 7 / Kurotto 0 | 383 / 107 / 2,047 | None | All light in each |
| Tapa with a single `?` | 1,213 | 28 layouts with no shaded neighbors around the clue | None |
| Blank Tapa, Yin-Yang and Minesweeper, Cave 4, Kuromasu 4, Kurotto 3 and Tapa 3 | Identical sets per case | None | None |

Use explicit per-genre settings for empty colors and [Tapa wildcards](https://github.com/robx/pzprjs/blob/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/src/variety/tapa.js). [Existing Tapa projects](src/tapa.ts) require a positive run for `?`. That default remains. In player mode a **lone** `?` can also mean zero. The editor preserves this setting through clue deletion, comparisons, undo and reload. A restriction justified only by the original givens can become wrong after one edit. Block an incompatible conversion until its behavior can be preserved throughout editing.

## Delivery order

This is the order within the source effort. The [overall roadmap](ROADMAP.md#order-of-work) prioritizes reliable setting, live edit analysis and reusable authoring tools. Use these types as tests of that system. A new catalog entry should rarely require a new editor.

1. **One paste workflow.** Put **Paste puzzle link** beside the existing [Penpa+ import](README.md#open-a-penpa-puzzle). Recognize the source and show the genre, dimensions, clue count and any rule differences above a preview. Open as a new project in the appropriate editor with its clue tool selected. Preserve the old project and undo history on cancel or failure. Provide an exact reason for a blocked link. Keep decoding local in the portable build too.
2. **First round trip.** Support ordinary square number links for standard Sudoku with matching boxes, Minesweeper with no global total and Nurikabe with positive island sizes. Share the number reader and writer. Include zero mines, empty cells, extended numbers, a clue removed from a contradictory puzzle and a missing required clue. Test both puzzle states with many answers and those with none. Add **Copy puzz.link** only where a fresh player decodes the same public puzzle. An unresolved draft stays editable locally.
3. **Rectangles before scaling up.** The existing [framed boards](src/custom-grid.ts) now support links for Slitherlink, Masyu and Yajilin. Checks include 6×10 and 10×6, outermost edges, zeroes and arrows through other clues. Framed loops, Minesweeper, Creek and custom count boards accept 2–16 per side using [physical coordinates and compact indexes](src/grid-geometry.ts). Keep the square Sudoku fast path. Extend the same approach to room layers. Never pad a small rectangle into a Sudoku.
4. **Finish the demonstrated families.** Kuromasu, Cave and Kurotto now use the shared number codec. Star Battle, LITS, Aqre and Rooms of Factors share a wall reader. Kropki, Minarism and Skyscrapers use editable edges and margins. Yin-Yang, Cross the Streams, Nonogram and Fillomino now preserve circle colors, margin order and isolated borders. Simple Loop, Arukone and Numberlink support standalone routes. Battleships and Statue Park reuse the piece editor, bank preview and guided example brush. Cojun, Ripple Effect and Meander use the number room editor. Kakuro and Kakuru share a picker that shows the affected cells, viable totals and their answer counts. No generated constraints clutter the drawing palette.
5. **Add the next 12 using the common tools below.** Continue hard-edit benchmarks and outstanding GM checks alongside this work. Use exact comparisons to decide which rules need a specialized propagator. Reassess the remaining families after the first rectangle, partition and crossing prototypes.

### Next 12

Creek has [native setting and playtest](README.md#puzzle-types-creek-and-count-hints), player links, vertex replacements and exhaustive 4×4 comparisons. An empty grid has 11,506 solutions with either definition. Only the player permits the all-dark answer and only the original template permits all light. The [version 3 tests](tests/count-colors.test.mjs) distinguish those outcomes and check the custom Minesweeper equivalent against the dedicated solver.

| Order | Genres | Reusable work and setter test |
| --- | --- | --- |
| 1 | Nonogram, Creek, Hitori | [Nonogram](README.md#nonogram) and Creek use the shared run and count tools, including replacement surveys. For Hitori add duplicate exclusions to connected light cells and isolated dark cells. Compare edits that can create or remove a duplicate. |
| 2 | Norinori, Heyawake | Reuse painted rooms and quotas. A shaded cell can pair across a room wall in Norinori. Heyawake counts wall crossings in a clear straight run. Preview the effect of moving a wall. |
| 3 | Regional Yajilin, Koburin | Reuse the loop and isolated shading variables. Count by room or neighborhood. A region count leaves its cell playable. A Koburin clue blocks the cell. Show both forced shade and forced edges. |
| 4 | Akari, Ripple Effect, Snake | Reuse ordered rays, room domains and path membership. Recompute illumination when a wall moves. Test digit-dependent spacing. Snake needs row and column totals, ends and contact rules independent of Snake Egg. |
| 5 | Shikaku, Tents | Enumerate rectangle placements and tent sites. Offer viable rectangles from a clue. In Tents verify a tree matching exists and count distinct tent layouts once even if the matching varies. |

For the larger families, prototype **Hashi** with 0/1/2 bridges on visible island pairs and **Icebarn** with two independent passages at a crossing. Show possible bridge counts and exits. For movement puzzles start with a drawn path and destination as a static answer. Test Stostone by deriving the fallen positions from each layout. Reserve search through action histories for puzzles where the order of player actions actually changes legality.

## Import and export rules

- Read a user-supplied [player link](https://puzz.link/) as a raw positional query. Respect the [parser](https://github.com/robx/pzprjs/blob/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/src/pzpr/parser.js) for mode suffixes, variants, flags, width, height and a body that can contain slashes. Form parsing can corrupt literal `+` or `%`. Bound input and expansion before allocating. Reject unknown flags, incomplete data, unsupported dimensions and unconsumed content. Treat encoded `pzprv3` saves separately because they can contain progress.
- Use a small native TypeScript reader per encoding family, sharing [number, circle, border and room decoding](https://github.com/robx/pzprjs/blob/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/src/variety-common/Encode.js). Keep zero, absent, unnumbered and wildcard clues distinct. Match types through known aliases. The picker uses `akari` for internal `lightup`, `hashikake` writes `hashi`, `masyu` resolves to `mashu` and `kurodoko` maps to Kuromasu.
- Keep rule options separate from appearance. [Kropki](https://github.com/robx/pzprjs/blob/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/src/variety/minarism.js) needs Latin rows and columns, negative difference and ratio, and either color covering 1–2. Minarism needs the smaller endpoint first. Factors allows repeats where Latin houses permit them. [Renban](https://github.com/robx/pzprjs/blob/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/src-ui/res/rules.en.yaml) also constrains differences across straight borders. A Renban line alone loses information.
- [Numberlink](https://github.com/robx/pzprjs/blob/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/src/variety/numlin.js) allows unused cells. Arukone requires full coverage unless flag `e` is present. Retain original labels even when routing uses compact pairs. In [Yajilin and Koburin](https://github.com/robx/pzprjs/blob/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/src/variety/yajilin.js), `b` changes display and Koburin `m` changes the neighborhood. Respect extra Fillomino borders, ship parts, shape inventories, repeated pieces and the order of margins. Reject unrepresentable pieces or terminals explicitly.
- Require an exact public rule and clue match for export. Explain blockers such as a hybrid answer layer, unsupported custom rule, unresolved marker or missing visual. Never serialize private intentions, answer keys, trial marks or play history. Keep source attribution with the project. The [index](https://puzz.link/db/) points to creators. Do not mirror it, republish entries or modify accounts.

### Release checks

Track decoding, editing, solving, True Candidates, playtest and export independently per type. Require authored positive and negative examples, round trips in both directions, malformed inputs, and complete small answer sets where feasible. Test desktop and touch in both served and portable builds. Keep one-step undo for clue changes. Measure p50/p95 update time, allocations and cancellation against [existing workloads](PERFORMANCE.md#response-times-on-edits). Include deletions, ambiguous and impossible boards. Recompute after changes that can restore answers. Preserve cap and timeout status and report unknown separately from impossible.

## Full inventory

Each picker ID appears once under its first proposed implementation task. These groups express engineering priorities and can change with evidence.

- **A · 25** — Existing puzzle rules handled a sample. Link handling, restrictions and editing checks remain.
- **B · 3** — Existing primitives handled a sample. Dedicated visuals and gestures are missing.
- **C · 12** — Proposed next genres. No solver coverage claimed.
- **D · 153** — Further rule and interaction work grouped by shared needs.
- **E · 52** — Investigate topology, networks, linked boards or movement before committing to support.

| Tier | First work to investigate | Picker IDs |
| --- | --- | --- |
| A | Cell numbers and sight lines | sudoku nurikabe mines kurotto kurodoko cave |
| A | Loop edges and pearls, plus arrows and shade | slither mashu yajilin |
| A | Room outlines, quotas and products | starbattle lits aqre factors |
| A | Latin edges and margins | minarism kropki skyscrapers |
| A | Circles, ring clues, runs and sizes | yinyang tapa cts fillomino |
| A | Required visits and terminal pairs | simpleloop numlin arukone |
| A | Piece banks, parts and totals | battleship statuepark |
| B | Split run clues, neighboring sums and room order | kakuro kakuru cojun |
| C | Ordered runs without connectivity, vertex counts, duplicate groups | nonogram creek hitori |
| C | Room quotas, domino degree and white runs across walls | norinori heyawake |
| C | Lighting segments and covered cells | akari |
| C | Loop plus area or neighbor counts | yajilin-regions koburin |
| C | Room digit spacing and no-touch paths with totals | ripple snake |
| C | Rectangle placement and tree matching | shikaku tents |
| D | Weighted totals, unordered runs and line of sight | box coral canal nurimisaki yajikazu kurochute |
| D | Conditional counts, overlap, region guards and rays | interbd usoone context nothree guidearrow nondango |
| D | Tile equality, room counts, levels and distances | tilepaint paintarea aquarium parquet mannequin |
| D | Room connectivity, symmetry and component contacts | shimaguni heyablock cocktail ayeheya oneroom akichi |
| D | Colored islands, dominoes, diagonals and labels | norinuri dominion lightshadow aquapelago chainedb mrtile |
| D | Rectangle and square components, rays, symmetry | mochikoro mochinyoro tasquare lookair cbanana circlesquare nuribou nuriuzu chocona hinge |
| D | Shape contacts and copies, tiles and paths | invlitso tetrochain kuroclone martini nurimaze |
| D | Perimeter, vertex turns and distance to loop | vslither tslither mejilink myopia lineofsight |
| D | Room visits, color, turns and allowed lengths | moonsun country doubleback detour dotchi ovotovata railpool waterwalk nothing |
| D | Center runs, turns, inside and outside, clue order | geradeweg castle maxi midloop balance tapaloop disloop mukkonn |
| D | Directed traversal, gates and visit order | slalom nagare haisu bdwalk remlen kaisu |
| D | Multiple paths, terminal matching and prescribed bends | wblink kusabi rassi anglers |
| D | Rectangle dimensions and contact at corners | nawabari familyphoto tatamibari fillmat usotatami yajitatami squarejam voxas |
| D | Polyomino templates, arms, tiles and contacts | fourcells fivecells triplace heteromino pentominous tetrominous sashigane sashikazune loute aho |
| D | Free partitions, boundaries, labels and counts | bdblock compass araf lohkous tontti fracdiv kramma kramman shwolf cbblock |
| D | Symmetry, congruence and related areas | dbchoco nikoji mirrorbk tentaisho symmarea wafusuma |
| D | Partitions with shade, clues or paths | patchwork lapaz snakepit |
| D | Room order, cell arithmetic and neighbor relations | numrope bosanowa simplegako makaro renban kazunori meander |
| D | Optional entries, value frequencies and visibility | sukoro view easyasabc doppelblock nanro sukororoom hanare putteria toichika2 |
| D | Oriented pieces, inventories and touch rules | shugaku tren kaidan magnets wittgen pentopia pentatouch kissing lollipops |
| D | Symbols, orientations, clusters and reachability | juosan tateyoko hebi dosufuwa hakoiri roma toichika news tontonbeya alter |
| D | Combined blocks, objects and paths | antmill scrin pencils takoyaki evolmino |
| E | Crossings with independent exits, ice and multiple loops | reflect pipelink loopsp nagenawa ringring roundtrip trainstations icebarn pipelinkr barns icelom icelom2 icewalk onsen |
| E | Networks, multiplicity, trees and non-loop junctions | hashikake firefly ichimaga ichimagam ichimagax amibo coffeemilk ladders heyapin lither walllogic curvedata |
| E | Variable-angle segments, diagonal geometry and mirrors | angleloop kouchoku crossstitch tajmahal slashpack gokigen wagiri kinkonkan nanameguri |
| E | Non-square cells, cell fractions and linked boards | tawa ququ shakashaka tachibk |
| E | Movement paths, destinations, gravity or ordered pickup | herugolf kaero yosenabe armyants bonsan heyabon rectslider satogaeri yajisoko oyakodori brownies stostone goishi |

## Repeat the audit

Use a trusted local [pzprjs checkout at the served revision](https://github.com/robx/pzprjs/tree/0fdc47e4c63218adf832b5ad3057b4c6282faa0d). The comparison loads its Node build and genre modules. Keep that checkout and all external fixtures outside this repository. The app has no runtime dependency on the player.

Build the upstream checkout using its own development instructions with `GIT_HASH` set to `0fdc47e4c63218adf832b5ad3057b4c6282faa0d` so `dist/js/pzpr.js` reports the full revision. Alternatively, the comparison here used the matching published `pzpr.js` under `dist/js` with `dist/js/pzpr-variety` pointing to that revision’s `src/variety`. From `Sudoform` run the following commands.

```sh
npm run build
node tests/puzzlink/audit.mjs /absolute/path/to/pzprjs --shading
```

The default check reads URL literals from [upstream test scripts](https://github.com/robx/pzprjs/tree/0fdc47e4c63218adf832b5ad3057b4c6282faa0d/test/script), checks the inventory against the picker and runs the 28 solver probes. The optional `--shading` reports exact agreements and differences for the 15 constructed cases. The two homepage links were separate spot checks. Revisit flags, new IDs, differences and project versions before moving the pin.
