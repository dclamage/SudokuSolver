# Pencilshire development plan

**Aim.** A setter should be able to take an idea from a blank grid to a tested, shareable puzzle on a desktop or phone. A creator should eventually be able to invent a genre, give it useful tools and explain its logic without writing TypeScript.

[Current features](README.md) · [Design decisions](DESIGN.md) · [Coverage](AUDIT.md) · [245 puzz.link types](PUZZLINK.md) · [Measurements](PERFORMANCE.md)

## Order of work

**January 2, 2027 UTC. The first setting sessions passed on the private site. Next, keep live feedback useful during slow edits.** Prioritize problems that lose work, misstate answers or block publication. Then reduce time spent on repeated edits. Favor tools that work for built-in and custom rules together. Revisit the ranking after running the sessions below. New ideas go into the relevant design notes until they solve a demonstrated problem in the current milestone.

| Priority | Deliverable | Evidence to move on |
| --- | --- | --- |
| 1 · Ongoing | Open, set, save, playtest and export reliably | Repeat the [three sessions](#first-setting-sessions) on releases that change these workflows. Address lost work, wrong answers and silent export changes immediately. Check real phone keyboards and touch targets when hardware is available. |
| 2 · Now | Keep True Candidates and clue comparisons responsive through edits | Measure first useful feedback and completion on the current build, including slow, multiple-answer and contradictory drafts. Cancel superseded work. Prove replacement counts, restored answers and private goal compatibility against fresh search. |
| 3 | Give custom rules the same setting tools | [Saved pair marks](README.md#compare-a-custom-symbol) use built-in edge comparison, including negative exemptions. [Custom cell and vertex counts](README.md#paint-custom-counts) support painting from an answer and ranking the impact of edits on rectangles and Sudoku hybrids. Keep both workflows in regression checks. |
| 4 | Validate intended solve paths | Inventory outstanding C# solver options against real setting cases. Prioritize missing deductions, reliable intended-step bypass checks and variant interactions. Extend hint rehearsal to rectangular layouts and test a bypass through another valid layout move. Then reproduce the [classic difficulty reference](DESIGN.md#reproduce-frontier-pressure) for setters. |
| 5 | Extend puzzle and source coverage selectively | Use outstanding GM cases privately, ISS examples and [puzz.link families](PUZZLINK.md#delivery-order) to expose reusable gaps. Demonstrate authoring, edit analysis and a faithful public output for each addition. |
| 6 · Later | Independent solving and optional coaching | Start with non-erasing conflict feedback in Playtest. Test [scans](SCANNING.md), note interpretation, explicit claims, mistake history and [custom basics](COACHING.md) as separate choices. Existing Playtest correctness remains part of priority 1. |
| 7 · Later | Accounts and community | First verify that local projects and shared definitions travel intact, with attribution, pinned versions and private data boundaries. Then add optional sync, submissions and moderation. |

### First setting sessions

**Startup check.** Test cold starts on the private site. Compare the normal entry with the single-file build under serial and simultaneous fresh browser loads. Record failed requests and time to the first usable edit. Check that the worker starts and the intended draft reopens. A successful HTML response alone does not test the editor.

Start from the normal entry point without a deep link. Use a keyboard and mouse, then touch at phone width. Record actual device and browser coverage separately from emulation. Count gestures to find a tool, repeat a clue, change its parameters, fix a mistake and resume the previous brush. Compare with the familiar f-puzzles and Sudoku Maker workflows where available.

| Session | What to verify |
| --- | --- |
| Everyday variant Sudoku | Set givens, an arrow, a cage, line art and a global rule. Use live candidates while changing clues. Reach a contradiction, undo, check uniqueness, save, reload and playtest. Open the exported puzzle in SudokuPad and compare geometry, text, cosmetics and answer behavior. Include a dynamic fog example. |
| Custom or ambiguous Sudoku | Create and reuse a rule with one drawing and alternative meanings. Edit one instance, reopen with an empty local library and compare its answers. Check that public output preserves the intended presentation, states what the receiving player can enforce and omits private intentions. |
| Non-digit puzzle | Move a Star Battle region boundary with an intended star layout. Use the [example where a unique answer is replaced](README.md#try-an-edit-that-changes-the-answer). Check restored and lost possibilities, undo, reopen and round-trip a supported player link. |

### January 2 setting review

Builds `af7681d` and `bdebfa8` passed all three sessions on the private site in Chromium and WebKit. The desktop used keyboard and mouse at 1440×960. Phone tests used a 390×844 touch viewport, with Chromium drags and WebKit tap-by-tap selection plus Apply. These are browser simulations on the host Mac. A physical phone, a remote connection and a real soft keyboard remain untested.

**Publication and recovery came first.** The old homepage failed four of four concurrent cold starts with 502 responses on different modules. The portable entry passed all four. The new homepage serves the same self-contained file at the original URL. All 16 Chromium starts passed, four serial and three batches of four. From navigation through a saved edit, serial trials took 242–338 ms and concurrent trials 272–633 ms. All got a contradiction from the worker and repeated it on reload within 814 ms of the initial navigation. A workspace saved by the previous build reopened unchanged.

An export opened during a live check could keep a clues-only URL even after the JSON included the answer. Both now share one result. A delayed check verified waiting, opting out, reopening and requiring an answer for fog. SudokuPad rendered the synthetic exports in its actual player with a local response supplying the puzzle payload. No short link was created.

**Repeated actions.** Counts below include taps, clicks, strokes, individual keys or one field replacement. They exclude scrolling, waiting and automatic saves. The phone column uses Chromium drags. Other paths may be shorter.

| Action | Desktop | Phone | Observation |
| --- | ---: | ---: | --- |
| Select Arrow and draw it | 2 | 2 | The phone shortcut avoids opening Tools. |
| Select Killer cage | 1 | 1 | The brush stays active. |
| Draw a cage and choose a suggested sum | 3 → 2 | 3 → 2 | One save per cage, with no confirmation tap. |
| Tap a cage, preview a suggestion, type a different sum and save | 4 | 4 | Skip the preview to save one tap. Undo takes one action. |
| Create the first shared line from Rule group, require a crossing and choose Save & draw more | 5 | 7 | Tools and Cells add two phone taps. Each repeat takes one stroke. |
| Change just one copy through Elements | 4 | 5 | Open Solver first on a phone. |
| Open Star Battle from Examples | 3 | 3 | The example starts in Region impact. |
| Add a star intention and return to Region impact | 8 → 3 | 9 → 3 | Choose Intentions, tap a cell, then Add & return. The original measurements include clearing the old selection, explicitly choosing Star and checking the intention before saving. |

- **Everyday Sudoku.** With True Candidates active, changing a cage to an impossible sum and undoing it took 63/43 ms on desktop and 78/60 ms on phone, measured from the button action to the rendered verdict in one hosted run. The second cage could start immediately after typing the first sum, as observed in Sudoku Maker and stock f-puzzles. Press Enter for the last typed clue. The comparison excluded optional user scripts. In both Playtest and SudokuPad, a wrong digit left r9c8 covered and the correct r1c1 revealed it.
- **Custom lines.** The first two strokes reduced 20 answers to six and then one. A third line placed from a saved definition was changed to Exactly one. SudokuPad showed all three strokes and associated each rule with its cells. An editable file reopened with the same answer and public URL in an empty library. The private intention remained only in the project.
- **Star Battle.** The orange **!** identifies the blocked r2c2 edit. Disabling protection and trying it replaced one unique layout with another in 52/88 ms on desktop/phone in one run. Two stars became impossible and two became forced. Both levels of undo and redo worked. Reopening the puzz.link URL preserved the new layout and omitted the intention.

**Follow-up on Star Battle.** The three-action path passed locally in Chromium and WebKit at both widths. Moving the border first made the old r1c4 goal impossible and the new r1c5 goal forced in the Intentions screen. Returning kept the selected region or the four highlighted candidate changes. Cancel and Escape discarded just the intention edit. Saving the preview combined both changes in one workspace undo. A hybrid check at 1440, 390 and 320 pixels moved a public rule into Intentions and back and recovered the original project.

**Hosted follow-up.** On `bdebfa8`, all 12 cold starts across the normal and portable entries saved, checked and reopened an edit within 611 ms. The three-action Star Battle path passed. Both browsers also preserved a [custom pair symbol](README.md#compare-a-custom-symbol) across export and editable reopening. A slow live edit displayed 587 pending candidates in 192–228 ms across the two browsers and viewport sizes. None were styled as confirmed. A quick contradictory entry superseded the unfinished search, and undo restarted it.

**Next.** Extend the [targeted replay](PERFORMANCE.md#january-2-2027-utc--live-edits-and-slow-cases) to all eligible originals and edited drafts in the pinned corpus. Separate the first evidence from the final counts. Keep the ordinary interactive controls in every performance comparison.

## Delivery history

These workstreams describe the original plan and the evidence collected so far. Their numbers identify the rows referenced below. The [current priorities](#order-of-work) govern what comes next.

| Workstream | Deliverable | Original acceptance case |
| --- | --- | --- |
| 1 | Local puzzle definitions and configurable tools | Build Creek and a remix using the same editor and compiler. Move a count between a vertex and a cell without changing solver code. Reopen an embedded definition with an empty library. |
| 2 | Edit analysis and human steps for these tools | Survey a missing or replaced number, including zero, with intentions and a cap. Find, explain and apply overlap logic after either side has been solved. Reject stale or inconsistent hints. |
| 3 | Knowledge beyond digit eliminations | Start with identity labels and parity on a regular grid. Discover shared values and group facts, replay proofs and use them as premises even if no candidate changed. |
| 4 | Reusable techniques and setter guidance | Turn a found step into a conditional hint or select facts and verify an original deduction. Reuse the method on a new board. Recheck its dependencies after edits. |
| 5 | Extend the library and tools across genres | Give constraints and techniques the same discovery and remix model. Extend anchored tools to multiple layers, masks, rooms, edges, ordered lines, margins, inventory and crossings. Combine a standalone template with Sudoku. |
| 6 | Source compatibility and coverage | Follow the [source plan](PUZZLINK.md#delivery-order) for player links and rectangles. Test the next genres through author-facing tools. Continue the private GM comparison, full ISS regression and slow-edit work in parallel with these increments. |
| 7 | Optional accounts and community | Add synchronization, attribution, moderated submissions and discovery after the portable format and solving experience work locally. Preserve offline use and private projects. |

### Shipped capabilities and remaining gaps

[Layout rehearsal](README.md#rehearse-layout-hints) previews moves in Set, saves prompts against their evidence and follows matching prompts to the next gap. The [rehearsal tests](tests/layout-rehearsal.test.mjs) exercise four paths including 25 hybrid steps, alternate choices and rewinding. [Shared shading deductions](tests/shade-logic.test.mjs) cover color connectivity, solid squares and noncrossing paths. Rectangular count puzzles have playtest hints. Extend rehearsal to those boards and add automated bypass checks for layout moves.

The [local type library and count editor](README.md#puzzle-types-creek-and-count-hints) cover the first examples in rows 1 and 2. Creek and Cross Count are data using the same primitives. The editor compares replacement counts and the playtest can find, explain and apply single or overlapping counts, including setter-authored nudges. The [independent checks](tests/puzzle-types.test.mjs) enumerate full and partially marked boards.

The current format supports cell and vertex tools together on square, rectangular and hybrid boards. Versions are pinned snapshots. There is no hosted catalog, general technique editor or automatic proof of setter prose. The local deductions are exact for their cited counts. They do not solve arbitrary connectivity or find every possible human move.

Row 3 has a [solution-backed color view](README.md#color-facts) and a separate [logical walkthrough](README.md#color-logic). The [9×9 fixture](tests/color-facts.test.mjs) checks eight assignments, the even-total result and the unique Little Killer. [Replay checks](tests/color-logic.test.mjs) cover deductions with no mask change, label intersections, group relations, complete house quotas, pair tables and sum parity. The main solver and bypass search learn parity and [other digit groups](README.md#group-steps). Entropy and modulo-three lines activate automatically. Arbitrary partitions share pair projections, group links and quota proofs. [Group tests](tests/group-logic.test.mjs) cover all 288 classic 4×4 answers under 240 sets of additional conditions, saved hints, independently resolved groups and the fourth-band counterexample.

[Combine groups](README.md#when-groups-identify-a-digit) connects the two kinds of coloring. Learned group links that jointly distinguish all digits can introduce an identity with no immediate elimination. The [four-step example and independent checks](tests/group-identities.test.mjs) cover both orders, 91 pairs of partitions on four digits, a case that needs three partitions on eight digits, and reuse of printed labels.

Row 3 also has [label tracking](README.md#tracking-an-unknown-digit) for placements, exclusions and merges. The [6×6 example](tests/label-logic.test.mjs) has 57,600 solutions with every digit possible in every cell. Two names still provably refer to one unknown. The logical tracker only considers its learned facts. [Compare cells](README.md#comparing-cells-across-solutions) checks true support for the relationship across answers and lets setters keep private intentions about identities and groups. The [checks](tests/relation-survey.test.mjs) cover budgets, both directions, examples and contradictions.

Row 4 starts with [guided hints](README.md#guided-hints) captured from the main logical solver. [Matching checks](tests/logical-hints.test.mjs) cover alternate orders, partial progress, evidence changes, worker consistency, export and fog. A matching live step is necessary. An unavailable step might become available later. This does not certify prose or prove a route is mandatory. [Hint rehearsal](README.md#rehearse-hints) follows live Playtest priorities, pinpoints gaps, opens exact supporting houses and checks every used hint for bypasses from its own prefix. [Checks](tests/hint-rehearsal.test.mjs) cover cutoff, fog, contradictions, evidence edits, alternate paths and step selection. Further work includes alternate priority orders as a graph and guidance for additional answer layers.

The [deduction inspector](README.md#test-a-deduction) checks original digit and relation claims against selected premises and the public position independently. The [local checks](tests/deduction.test.mjs) include witness replay against independent enumeration. [Saved techniques](README.md#make-a-technique) generalize digit conclusions to connected clues. [Matching tests](tests/method.test.mjs) include a bent arrow, alternate layouts, tampering and hint replay.

Row 5 starts with a [technique library](README.md#technique-library) sharing the puzzle type library’s local storage model, pinning and author credit. [Library tests](tests/method-library.test.mjs) replay all three starter patterns across 4×4 to 16×16 and check that new versions never silently replace project copies. The [rule library](README.md#saving-and-sharing-rules) adds discovery, remixing and tool search to the existing rule pack format. [Rule checks](tests/rule-discovery.test.mjs) cover credit, older files, local preferences and parameterized placement.

[Cross Creek](README.md#puzzle-types-creek-and-count-hints) combines two tools over one answer layer. The same count inference can use both in a single deduction even when the two clues count different colors. [Independent tests](tests/mixed-counts.test.mjs) compare all 65,536 colorings for the opening pair against search, true candidates and replacement surveys.

[Hybrid templates](README.md#combine-shading-with-digits) add independently editable digit permissions to either color. Setters can compare replacement counts across full answers, layouts or digit grids and write hints for overlaps between clues and house quotas. [Hybrid checks](tests/hybrid-counts.test.mjs) enumerate every 4×4 Sudoku and test projected counts, entry-to-color and color-to-entry moves.

The [link preview](README.md#open-a-puzzle-link) supports 32 types, including four sharing room boundaries and three with Latin edge or margin clues. Search examples by name, rule or size. [Compare edge clues](README.md#compare-edge-clues) includes both inequality directions, numbered differences and ratios. It can keep a parallel clue or replace one and compare the resulting answer sets. Extend this workflow to reusable pair definitions.

[Drawing a Nonogram](README.md#nonogram) shares line propagation, editing and comparisons with Cross the Streams. [Run tests](tests/streams.test.mjs) check private pictures, all 16 connectivity and square combinations and hybrid digit restrictions. [Run hints](README.md#run-hints) use all matching placements and can compare parallel lines when direct deductions stall. The [walkthrough checks](tests/run-logic.test.mjs) solve both example links and test 649 small pictures with full answer sets. Extend these tools to rectangular layouts.

[Guide-based clue placement](README.md#paint-clues-from-an-answer) works on five numbered shading types and two piece inventories. It keeps one example or intended answer while applying and evaluating edits. A Nurikabe transfer is one action with two changed cells and a fresh search. Expand the same interaction to anchored tools and wildcard clues.

Row 6 starts with the [player link preview](README.md#open-a-puzzle-link). [Independent comparisons](PUZZLINK.md#application-checks) check public clue round trips and small solution sets. The shared tools now cover player Creek and a remixable Minesweeper alongside the dedicated mine editor. [Color requirements](tests/count-colors.test.mjs) test color existence independently of connectivity and printed numbers imposing a color. Rectangular loop and count links passed both orientations, including playtest hints for the two shading examples. The number reader handles Kuromasu, Cave and Kurotto with explicit rules for empty colors and unnumbered clues. Tapa now preserves wildcard behavior, typed order and print order through editing. Room links and Latin edges preserve their printed order. Fillomino accepts open segments, Yin-Yang shares the circle reader, and Cross the Streams distinguishes all light from requiring at least one dark cell. Simple Loop, Numberlink and Arukone preserve blocked cells, labels and coverage, including the optional partial rule. Battleships and Statue Park preserve bank counts and silhouettes. Paint specific parts and circles from a stable example with public impact counts. [Number rooms](README.md#number-rooms) now combine order and spacing, including Cojun, Ripple Effect and Meander. Setters can compare moving one cell, including regained answers and private goals. [Kakuro and Kakuru](README.md#kakuro-and-kakuru) share a total picker and bounded replacement analysis. Test the next families against the [puzz.link plan](PUZZLINK.md#next-12) alongside reusable guided logic.

## Backlog by topic

### Library and authoring

- **My Library** holds a removable starter selection, pins and personal organization. **Discover** searches by name, author, compatible layer and behavior, with an example to try before installing. **My Creations** contains local drafts, versions and remixes. Search from the current tool palette too. Never require a long genre list to make a new grid.
- A publisher such as Pencilshire uses the same definitions as other creators. Authorship, source lineage, verification, optimization and popularity are independent. Preserve credit when adding a native optimization. Give a remix a new identity and pin its source revision.
- Embed the exact used definitions and their dependencies in the puzzle. Installation is optional. Prompt before updating a project. Reject cycles, conflicting definitions at one revision, invalid coordinates and excessive resource use. Exchange data, never executable scripts. Keep personal goals, play history and solution keys out of reusable definitions.
- Describe the board, answer layers and identity, constraints, appearance and play controls. Describe each setting tool separately with its anchor, gesture, ordered or unordered selection, parameters, visuals, edit alternatives, completeness and linked rules. A setter should paint a clue in one gesture once the brush has been chosen.
- Prefer reusable primitives such as counts, connectivity, relationships, visibility, segments, matching, placements and paths. Let specialized filters recognize equivalent cases and accelerate them. Verify each accelerator against the definition, including a near miss that must use the general path. Author new presets with these tools before introducing genre switches.

### Setter analysis

- [Difficulty and scanning](DESIGN.md#difficulty-and-scanning) are planned together. Reproduce the SudokuCon frontier widths for classic 9×9 first. Let a setter open a bottleneck, see the distinct consequences and inspect the ways a player could discover each one. Test [classic coaching](SCANNING.md) with and without the proposed 7 marks and the earlier 3/6 pair. Preserve the structural baseline.
- Start with one systematic check, then practice one follow-up before combining scans. Accept an incidental deduction at every stage. Test returning to a still-relevant comparison after a detour, skipping one that became obsolete and resuming without revealing a move.
- Distinguish facts about current answers from the effects of edits. Remove the previous clue before surveying a replacement. Share samples only when the trial answers are a proven subset. A changed wall, negative mark, blocked cell or region boundary may restore solutions. Track surviving, lost and new answers when affordable. Equal counts can hide disjoint answers.
- Extend True Candidates to labels, groups, placements, boundaries, edges, objects and viable clue parameters. Support intentions on relations such as “these cells eventually match” without deciding the digit. Report public impact separately from goal compatibility. Unresolved choices and blank are distinct states.
- Use dense indexes, precomputed supports and allocation-free hot filters where measured. Keep ordinary Sudoku off optional code paths. Work in cancelable workers. Prioritize the current location and show pending, capped, impossible and proven results distinctly. Measure edit-to-first-feedback and completion p50/p95 for open, contradictory and unique drafts.

### Logical facts and verification

- A position can gain a fact without losing a digit. Record stable references to the public premises, their visibility, the technique revision, witnesses or derivation, conclusions and focus. Include placements, eliminations, shading, paths, boundaries, equality, different values, set membership, cardinality, relationships and connectivity. Avoid duplicate or circular explanations.
- Preserve the mathematics of custom rules so finders can match equivalent structures. Examples include overlapping counts, sum differences, parity, bounds, pigeonhole arguments, connectivity bottlenecks and premature loops. A technique declares the pattern, prerequisites, conclusion, illustration and graduated explanation.
- Keep three claims distinct. **Solution confirmed** checks the negated conclusion against the public puzzle. **Locally proven** checks only the cited premises and their justified facts. **Derivation verified** checks every inference in a replayable proof. Check consistency first. Show counterexamples when possible. Failure to finish is unknown. Testing one state does not certify a general technique. Free text remains author commentary.
- Regression case: adjacent Creek 1 and 3 overlap in two cells. The 1 allows at most one shared shade and the 3 needs at least one. On a 4×4 board at R2–3, C1–3 there are two local patterns and 184 connected-light completions. Changing 3 to 2 gives six local patterns and no forced individual cells. Reuse the same method on another neighborhood.

### Coloring as knowledge

- **Identity.** Treat an unknown digit as a named variable, with candidate intersections across its cells, possible locations per house, pointing, claiming, merging and proved inequalities. Distinct labels can coincide. Count repeated terms in sum rules when legal.
- **Classification.** Offer parity, entropy, modularity, low/middle/high, primality and custom partitions. Compute quotas only in complete houses. Project allowed assignments of a constraint onto categories. A white dot flips parity. A black dot requires at least one even. Preserve the correlations that separate candidate masks would lose.
- **Relative facts.** Represent unknown orientation, opposite classes, unspecified permutations of groups and arithmetic between labels. Track conditional candidate colors separately from proved facts. Keep free highlighting and setter cosmetics independent. Allow overlapping views, stable names, accessible noncolor labels and private notes.
- Test the 9×9 example using zero-based label `(column + 3 × (row mod 3) + floor(row / 3)) mod 9`. Equal letters A–I share a digit. Put white dots within A–D and E–I in the first row. Eight assignments survive, with 45 known parities and no fixed digit. The Little Killer from R1C5 to R5C1 reads E G I C E. Its even total fixes all parities. At 28 the first row is 432156789. Survey which extra clues resolve a coloring and whether intended relations are already forced.

### Hints and solving

- [Coaching across puzzle types](COACHING.md) is deferred. When evaluating it, test non-erasing conflict cues independently of automatic candidates, cleanup and answer checks. Test the same 234 notes as a complete list and as personal notes, including correction, undo and a delayed warning.
- Let a player record a scoped claim without changing notation. Test the six-cell Renban example with and without the line, and the same common exclusion in Star Battle. Rehearse a mandatory two-edge loop cell alongside an optional cell and a possible endpoint.
- Suggest basic deductions and scans when creating a puzzle type. Keep settings close to the choice between systematic practice, a productive hint and checking work. Preserve a way back to unguided solving.
- Let a setter select a move in playtest, keep the proposed premises and highlights, edit the nudge, direction, explanation and reveal, and optionally offer one undoable apply action. Support author-supplied deductions and generalization into a shareable technique. Let players choose acceptable techniques.
- Match facts and visible prerequisites, independent of the player's mark colors or move order. Support a dependency graph with alternative breakthroughs. Skip known conclusions, shorten partially completed steps and fall back to a simpler applicable step. Distinguish wrong entries from incomplete pencilmarks. Never reveal hidden clues, solutions or intentions as a premise.
- Replay after edits and flag stale hints, possible bypasses, unavailable dependencies, uncovered states and fog leaks. A found bypass is evidence. An exhausted search budget is inconclusive. Keep intended logic optional and allow alternate solutions where the puzzle permits them.

## Validation

For each increment use independent small enumerations, counterexamples, exact answer sets, cap provenance and timed editing cases. Check mobile touch and desktop keyboard, undo, persistence, portable builds, examples and export boundaries. Track reading, authoring, solving, logical steps, hints, playtest and export separately. Keep public release and private-site deployment decisions separate.
