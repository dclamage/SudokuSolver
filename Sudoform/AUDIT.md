# Puzzle coverage and architecture audit

**Decision, 2026-12-31 UTC.** Give rules a common way to name positions, variables and answer roles before expanding draft markers to more puzzle types. Keep the ordinary Sudoku solver fast. Add specialized filters where the data shows a need. The most common gap is combining existing ingredients.

## puzz.link on January 1, 2027 UTC

The [inventory and plan](PUZZLINK.md) cover all 245 player types. The upstream player validated one Pencilshire answer for each of 28 types. The [exhaustive shading comparison](PUZZLINK.md#where-matching-answers-can-mislead) found different answer sets even when counts agreed. Use those counterexamples to test source-specific rules, True Candidates and edits that remove the last clue. [Application checks](PUZZLINK.md#application-checks) now cover direct URLs for 32 types, including two ordered run formats, two sum formats, three number room formats, two piece inventories, three cell route formats, three Latin edge and margin formats, four square room formats, three rectangular loop formats and two rectangular shading formats.

## Full comparison on January 2, 2027 UTC

Build `256a68d` matched all **5,755 eligible entries** on the [pinned index](README.md#comparing-with-interactive-sudoku-solver). The other 590 entries lack a complete reference. Of the 926 matches with extra variables, three had more assignments than visible grids. The later [frequency and equal-sum changes](PERFORMANCE.md#alternative-equal-sums--january-2-2027-utc) passed separate reference checks for the affected cases.

| Budget per entry | Newly matched | Cumulative |
| --- | ---: | ---: |
| 1 second | 5,345 | 5,345 |
| 10 seconds | 295 | 5,640 |
| 90 seconds | 96 | 5,736 |
| 900 seconds | 16 | 5,752 |
| 4,000 seconds | 3 | 5,755 |

Only timeouts went to the next pass. The last three were `iG9dyK8RoD0`, `RReBoAtHyTQ` and `uBpUu2m1tIo`. These budgets cover both engines and translation. See [wrong givens](PERFORMANCE.md#wrong-givens-across-the-pinned-index--january-2-2027-utc) for separate measurements of edits.

## Full comparison on January 1, 2027 UTC

Pencilshire `2631597` matched **5,755 of 5,755 eligible entries** from the [pinned corpus](README.md#comparing-with-interactive-sudoku-solver). No eligible encodings remained unsupported, unresolved or in disagreement. The 590 other entries lack a qualifying complete reference. This result measures the solver adapter and the full assignment, including variables outside the grid. Actual authoring, import and export still need separate checks.

| Budget per entry | Newly matched | Cumulative |
| --- | ---: | ---: |
| 1 second | 5,260 | 5,260 |
| 10 seconds | 361 | 5,621 |
| 90 seconds | 114 | 5,735 |
| 900 seconds | 15 | 5,750 |
| 2,900 seconds | 1 | 5,751 |
| 3,850 seconds | 4 | 5,755 |

The final passes ran on separate subsets. Of 926 matches with extra variables, three had more complete assignments than distinct grids. The [comparison worker](tests/iss/worker.mjs) enumerates until exhaustion, with a storage budget of about 96 MiB for packed assignments and a lower bound of 256 entries. For Chaos Construction the engines use the same anchor coordinates to name regions. The independent search starts from the original clues. Separate probes check the supplied reference assignments.

See [performance on edits](PERFORMANCE.md#response-times-on-edits) for the setting workloads. The historical rejection counts below describe earlier revisions.

## Progress since the baseline

[Named digits](src/named-digits.ts) extend the developer comparison to extra variables sharing the grid alphabet. [The adapter](tests/iss/translate.mjs) preserves their order and domains. The ordinary puzzle reader still rejects out-of-grid digit references. Extra variables have no implicit row, box, neighbors or artwork. Editable equivalents exist for some individual rules, including [Full Rank](README.md#choose-an-outside-clue) and [indexed values and distinct counts](README.md#linked-clues).

[The group check](tests/iss/answer-groups.mjs) now compares the complete assignments and each separate projection on the original inputs, including all 99 unrestricted slots of `GNu0MnrAtAA`. The corpus worker checks exhaustion of both solvers and equality of all assignments. Some reference counts describe distinct physical grids. For example, `nRUk80-7SvA` gives 16 joint answers and just one grid. The current storage budget is described above.

The candidate benchmark checks the capped count of each value at every position in the assignment. It also reports `gridGroup` and `gridMarks` for the digit grid separately. A unique grid may have many extensions. Only the full assignment contributes to the reported candidate frequencies.

[Large generated machines](README.md#inspect-a-large-formula) raised the full comparison to **4,596 of 5,755** eligible entries (79.9%). The first pass matched 4,476 at one second per puzzle, another 86 at ten seconds and 34 at 300 seconds. Of 6,345 entries, 1,159 still failed translation and 590 had no completed reference. No disagreements or timeouts remained.

The only changes from `fce7d14` were [106 new matches](PERFORMANCE.md#large-machines--january-1-2027). A hundred had first hit the state limit. Six others have empty segments. The [ISS adapter](tests/iss/empty-segments.mjs) consumes leading, trailing and repeated separator symbols without inventing extra cells. A drawn dot still goes between two cells. These are comparisons of complete answer sets, independent of rendering or publication.

[Short rules and constant branches](README.md#combine-clues) raised the full comparison to **4,490 of 5,755** eligible entries (78.0%). The first run matched 4,393 in one second per puzzle. The ten-second retry added 67 and the 300-second retry added 30. All 4,433 previous matches held. Another 1,265 stopped during translation, 590 lacked a completed reference and none disagreed or timed out after retries.

[57 new matches](PERFORMANCE.md#short-rules-and-shared-houses--january-1-2027) came from 44 rules previously rejected for a parameter or length, six empty machines in alternatives, six repeated equalities and one repeated pair. Each single-digit machine stays local to its branch. The test adapter still rejects unsupported siblings even when a known vote determines the result. Of these 64 previously blocked inputs, six still have empty segments and one exceeds the document complexity limit.

[Returning to a cell](README.md#revisit-a-cell) brought the pinned comparison to **4,433 of 5,755** eligible entries (77.0%). The first run matched 4,332 in one second, another 75 in ten seconds and 26 in 300 seconds per puzzle. After enabling forbidden-tuple lookups for independent segments, a second complete run matched 4,320, 82 and 31 respectively with the same final results. The only changes across all 6,345 entries were 38 previous rejections that now match exactly. The other 1,322 eligible puzzles failed translation. There were no unresolved timeouts, disagreements or reference changes.

The adapter encountered 45 puzzles with a repeated machine input as the first rejection. Two lacked a complete reference. Of the remaining 43, 38 matched and five next hit the machine state limit. The longest newly admitted walk visits 544 positions. The [setting benchmark](PERFORMANCE.md#repeated-machine-inputs--january-1-2027) exercises the same 38 puzzles after edits.

[Signed sums](README.md#signed-sums) brought the pinned comparison to **4,395 of 5,755** eligible entries (76.4%). The full run matched 4,303 in the 1 s pass, 68 more in the 10 s retry and another 23 in the 300 s retry. A final fix handled zero-cell sums in Boolean branches. Rechecking all 5,755 translations changed only `KyHHUHLqjIw`, which matched on a separate 1 s run. The other 1,360 failed translation. All 4,289 previous matches held. The only changes among all 6,345 IDs were 106 new exact matches. No timeout, reference drift or disagreement remained after retries.

Of the 83 previously blocked first by weighted sum size, 82 now match. The remaining puzzle, `wCkp8Yiddoo`, hits the separate multiset size limit. Other gains cover repeated references in arithmetic rules, nested sums and branches that used to fail validation. The former machine size limit no longer applies to affine equations. See [setting performance](PERFORMANCE.md#signed-sums--december-31-2026) for the same 106 puzzles after edits.

At `92c1a83`, [connected values](README.md#connected-values) brought the pinned comparison to **4,289 of 5,755** eligible entries (74.5%). Seven previously rejected puzzles matched ISS. The remaining 1,466 failed translation. Of those, 225 contain ConnectedValues and 207 of the 225 also use Var. The adapter only translates the digit-grid form. The editor also supports layout and visit inputs directly.

The 1 s run matched 4,208 puzzles. The 10 s and 300 s retries matched the remaining 59 and 22. Comparing all 6,345 entries by ID found only the seven gains, with no unresolved timeouts or disagreements. The tables below describe the original baseline.

## ISS baseline

At `7a9d2d0`, 4,282 of 5,755 eligible entries (74.4%) matched the complete ISS answer set. Translation rejected the other 1,473. There were no outstanding timeouts or disagreements. The 1 s pass matched 4,199 with 83 timeouts. The 10 s and 300 s retries accounted for another 59 and 24. These times include both solvers. They do not measure interactive latency.

Another 590 of the 6,345 entries lack a qualified reference. The index classifies them as 564 too slow, 13 partial, 9 unverified and 4 unsupported. Of those, 586 have encodings, 27 of which translate and 559 of which encounter a gap. Do not award matches or count rejections in the eligible population for these.

The analysis reuses the completed comparison, reparses all 6,341 encodings and verifies each eligible translation outcome. It inspects nested alternatives and replication templates, counting a feature once per puzzle. A feature can be present without blocking that puzzle. Matching means equal answers to the encoded rules. It says nothing about the original ruleset's accuracy, public import, editing, graphics, logical techniques or faithful export.

### First reason the adapter stopped

| Rejection | Entries | Next investigation |
| --- | ---: | --- |
| Board or alphabet | 502 | Separate geometry, alphabet and houses. Inspect inactive positions and filler values. |
| Auxiliary variables | 488 | Address named groups from any rule and declare how they contribute to an answer. |
| NFA state limit | 96 | Compile a position-specific machine and compare live width with source size. |
| Weighted sum state limit | 83 | Use a signed linear filter. Avoid constructing a state for each reachable partial total. |
| YinYang | 77 | Bind ISS shade variables to existing binary domains and check cross-layer clues. |
| Invalid element or parameter | 51 | Normalize short and constant rules before validating authoring gestures. |
| Repeated cell | 60 | 48 machines, 6 palindromes, 3 arrows, 1 each segment sum, sum and custom rule. Preserve occurrences. |
| ChaosConstruction | 44 | Match region identity, size and cross-layer references before mapping clues. |
| Other document validation | 15 | 6 state counts, 5 empty segment cases, 3 empty accepting sets and 1 group limit. |
| Other named rules | 46 | LookAndSay 10, Lockout 8, ConnectedValues 7, Lunchbox 5, ValueIndexing 4, CountDistinct 3, RellikCage 3, RegionSize 2, FullRank 2, FullRankTies 1, HiddenSkyscraper 1. |
| Other encodings and limits | 11 | Nested sums 4, looped SumLine 3, multiset size 2, irregular units 1, element count 1. |
| **Total** | **1,473** | Each entry appears once in this table. |

### What the first error hides

| Among rejected puzzles | Has Var | No Var | Total |
| --- | ---: | ---: | ---: |
| Board or alphabet rejected | 314 | 188 | 502 |
| Board and alphabet accepted | 506 | 465 | 971 |
| **Total** | **820** | **653** | **1,473** |

- **1,008 (68.4%)** involve one or both of those differences. Including YinYang or ChaosConstruction brings the union to **1,111 (75.4%)**. Of the other 362, 100 contain machines above 128 states. None of these unions estimates how many matches a change would add.
- **798** have a single rule explicitly referencing multiple groups. 769 combine main and extra cells, 292 combine two or more extra groups, with overlap. Mixed scopes include 500 NFAs, 212 Pair, 164 Sum and 84 SameValues. This lower bound counts explicit cell lists and NFA streams. An implication linking groups through distinct branches can escape it.
- **820** have Var declarations. The median is 81 added cells. 109 have at most eight. 471 declare a rectangular group, 409 a group with the board's cell count, 373 multiple groups. These flags overlap. Count equality alone does not prove a visual overlay. Test up to 38 groups (`ApkQ64eyV5c`), 857 explicit extras (`-aGOCdPb5uU`) and 960 total cells (`9lPqs0Yn-6k`).
- **502** geometry cases include 437 whose alphabet size differs from the larger dimension, 210 Raw grids, 201 starting at zero, 42 rectangles and 21 outside the 4–16 dimension range. Independent maxima are 21 rows and 24 columns. No rejected encoding exceeds 16 symbols. More positions do not require a wider digit mask here.
- **232** use ConnectedValues, including 207 with Var. This needs a connectivity rule over membership in a value set on a named group, optionally of fixed size. YinYang (83) and ChaosConstruction (50) overlap once. 48 and 28 respectively also contain an NFA. Supporting a standalone genre leaves those interactions to test.
- **521** use Or, up to 1,558 direct children (`S723gWflAHc.1`). Separate authoring tree limits from compiled predicates. Impossible alternatives can be false without invalidating the parent. Preserve the semantics of negative and exact-count parents when simplifying.
- **301** include a machine over 128 states, 165 also use Var. For 143 puzzles every oversized machine has at most 128 states on accepting paths at any single position, including 55 of the 96 first stops. The other 158 need more width, up to 4,096 (`8L4ffie834I`). Width assumes free input symbols, inserts the declared separators and intersects forward reachability with backward viability. It ignores houses, equality of repeated inputs and other clues. It gives no guarantee about transition count, speed or UI support. Keep the small fast path and benchmark a sparse or multiword fallback.
- **219** contain explicit weighted sums, 167 with a nonunit coefficient magnitude above one. Coefficients reach magnitude 100 and lists reach 200 terms. Of the 83 first stops, isolated top-level clues reproduce the limit in PillArrow (35), Sum (26), Or (22) and And (1), with overlap. Combine coefficients on identical variables, fold constants and propagate min/max bounds first. Benchmark stronger checks on open and contradictory drafts.
- **166** repeat a reference, including 81 NFA and 29 Sum. There are also 127 matched entries with repeats. The order of reads belongs to a rule, while a variable has a single assignment. A path may revisit it. Deduplicating the stream or giving the copies separate domains would change the rule.
- **42 of 51** invalid-element cases reproduce the same failure on an isolated short leaf among RegionSumLine, NFA, Regex, Entropic, Zipper, Renban, ContainAtLeast, ContainExact and CountingCircles. That includes 20 two-cell RegionSumLine cases. All five segment placement errors reproduce on a stream with an empty segment. Define shorter, empty and impossible inputs explicitly. Never silently remove a rule under a Boolean operator.

### Vocabulary still absent from every match

These 18 source types appeared in rejected documents and in no matched document. Counts overlap. These are implementation checks, not new toolbar buttons.

| Family | Occurrences by puzzle | Required behavior to verify |
| --- | --- | --- |
| Variables and connectivity | Var 820, ConnectedValues 232, YinYang 83 | Named scalar, vector and rectangular groups. Membership, size, connectivity, no monochrome 2×2, symbol polarity. |
| Unknown partitions | ChaosConstruction 50, ChaosArrow 13, ChaosCount 6 | References to region membership from clues, connected partitions and canonical labeling. |
| Units | RegionSize 20, RegionSameValues 18, Doppelganger 1 | Independent region size, equal symbol sets in the largest units, missing digits and explicit zero. |
| Counting | CountDistinct 46, LookAndSay 13 | A control cell equal to a distinct count. Exact frequencies for named digits, including zero occurrences. |
| Ordered clues | ValueIndexing 26, Lockout 8, Lunchbox 5, HiddenSkyscraper 1 | Indexed equality, endpoint comparisons, distinct digits and sums between local extrema, first occluded value. |
| Comparison and arithmetic | FullRank 4, FullRankTies 2, RellikCage 4 | Joint ordering of directed lines with tie policy. Exclude a target sum for every nonempty subset. |

### Three independent One Up checks

| ISS ID | Shape | Active runs | Inactive positions | Evidence |
| --- | --- | ---: | ---: | --- |
| `vQhPDC_iAKk` | 8×8 | 28 | 0 | Exact sets plus givens |
| `nzzEsd-Be1E` | 9×9 | 30 | 12 | Distinct groups with restricted domains, pinned ones outside runs |
| `JXSumTVF-tY` | 10×10 | 30 | 12 | Zero maps to ten on active runs. Other zeros are pinned outside runs. |

[The probe](tests/iss/one-up.mjs) infers walls from adjacent cells in the declared runs, checks both run lists and the allowed domains, then solves with both the square and masked engines. The square comparison uses singleton runs for filler. The masked grids allocate 64, 69 and 88 variables respectively. Only the comparison restores the inactive source symbols. Both engines match fresh ISS enumeration cell for cell. This diagnostic leaves all three in the rejected adapter baseline.

## Implications for the setter

The second audit examined a private collection of non-Sudoku puzzles. Its inventory, labels, links and answer data stay outside this repository. These design cases combine lessons from both sources.

### 1. Decide what counts as an answer

In [Engine](src/engine.ts), a domain problem without named groups counts the entire assignment. A two-symbol problem with masks `[1, 3]` and no filters yields `[1,1]` and `[1,2]`. ISS gives the same two solutions for `.Shape~1x1~1-2~Raw.~R1C1_1.Var~A~Demo~1`. There is one visible grid. If the second slot is a required shade, there are two joint answers. If it is a temporary witness to a condition, there is one public answer. Visibility alone cannot decide this.

- Give each variable a stable address and role. Distinguish public answer, derived fact, existential helper and undecided design choice. A hidden exterior digit can still be an answer. A path orientation, arbitrary region numbering or interchangeable copy of a piece usually should not be.
- Declare the answer used for uniqueness, counts and candidate frequencies. Keep full assignment comparison for ISS. For projected counts, enumerate distinct chosen answers with an existence check for remaining variables, or deduplicate canonical projected keys **before** applying the count cap. Two distinct answers with many internal witnesses must still reach a cap of two.
- Keep a post, a puzzle instance, its different source representations and its answer checks separate. A submission code or checked subset of layers is evidence about that projection only. Equal drawings can describe different constraints. Preserve unknown checks as unknown. A stored answer never establishes uniqueness.

**First implementation.** [Named groups and answer identity](DESIGN.md#variable-groups-and-answer-identity) now cover the two-slot example and [hybrid layer counts](README.md#choose-what-counts-as-an-answer). The separate Var diagnostic compares complete and per-group answers with ISS for `kxcFKeyER0o.2`, `5i7-TPXuGBA.2` and `sVbb4gYqcFs`. For `GNu0MnrAtAA` it fixes the reference digit grid and checks the 18 outside values. The unrestricted search remains a performance case. These probes do not change the adapter coverage totals.

### 2. Name the positions once

The ordinary document has fixed offsets for optional [layout](src/fields.ts), [route](src/route.ts), exterior and partition data. [Custom grids](src/custom-grid.ts) already map coordinates, holes and overlapping boards to dense indices, with a narrower clue vocabulary. [Linked rules](src/linked.ts) already bind ordered inputs and local parameters. Build on these pieces.

- Distinguish display positions, playable cells, clue anchors and logical neighbors. Model a route through cells and a loop along borders as different graphs. A border can be a partition boundary, an answer segment, a wall clue, or merely artwork. A crossing may have two independent passages. A rectangular drawing can encode wraparound, portals or multiple boards.
- Support named groups on cells, edges, vertices, directions, outside positions, individual scalars and sequences. Bind an ordered scope to these addresses. Two rules reading the same position share a variable. Keep symbol IDs distinct from printed glyphs, arithmetic values and unset state. An unused cell, an actual blank choice, zero and an undecided clue are four different things.
- Compile addresses once to contiguous slots and graph IDs. Preserve the existing fast path for small digit boards and reuse scratch arrays during search. [Route](src/route.ts) and [marker keys](src/recipe.ts) now share a pair encoding that preserves old keys below 256 and distinguishes larger pairs such as (0,258) and (1,2).
- Separate compiler controls from UI limits. [Machines](src/machine.ts) now use 16-bit endpoints for large programs and keep byte-sized optimizations for small ones. [Position-specific compilation](src/machine-layers.ts) prunes dead states and merges identical suffixes within a bounded work and storage budget.

**Implemented** · [Rectangles, masked One Up and paired loops](README.md#rectangles-and-cutouts) use stable coordinates, a shared incidence map and separate solver groups for center and border links. [Geometry tests](tests/grid-geometry.test.mjs) compare all 490 nonempty masks and wall layouts on 3×2 against direct enumeration. [Loop tests](tests/grid-loops.test.mjs) compare independent cycle walks, projections and per-link frequencies, including zero clues, cutouts, crossing restrictions and portals. General binding of custom rule inputs to these different anchors remains open.

### 3. Ask the right question when editing

| Setter question | Required proof | Example |
| --- | --- | --- |
| Can this fact occur now? | Support in an answer to the current public rules. | A star, loop edge, digit or possible common region. |
| Will this edit work? | Replace the affected rules, solve the result and compare shared positions. | Moving a wall changes both runs. Placing a dot can restore eliminated answers. |
| Can I finish this draft? | Some legal completion of all open choices has an answer. Keep a witness design. | A blank, white or black outcome under all-given Kropki, or a partial object inventory. |
| Is my intention forced? | First prove an answer exists, then exclude every counterexample to the private goal. | A border separating two intended parts or a particular digit forced in every completion. |

A relaxed draft is exact only if every relaxed answer extends to a legal design. Independent Kropki edges may allow any pair through at least one final state. If two edges share a budget of one dot, two pairs that both require a dot cannot be finalized together. Check joint feasibility for shared quotas, shape inventories, wall runs and linked choices. A unique answer across all completions and the existence of a completion with a unique answer are different tests. Count designs separately from answers.

Preserve today's fast candidate tools. Offer the likely next action at the cursor, such as replacing a Tapa clue, toggling a wall, painting a region, adjusting a turn or choosing a whole piece. Preview consequences, recently restored candidates and intention conflicts. A timeout means unknown. An impossible puzzle can still have repairs. Do not reuse a filtered solution pool after a replacement unless containment is proved. Keep private goals and unresolved draft state out of publication.

### 4. Implementation order and stopping tests

1. **Answer roles and named scopes.** Prove the two-slot counterexample, shared witness constraints, cap behavior, unlabeled partitions and duplicate path orientations. Compile existing documents unchanged. Keep parent/subset reasoning for ordinary givens.
2. **Geometry and anchors.** Reuse custom-grid indexing for a masked One Up, a rectangular run puzzle and a cell loop paired with an edge loop. Test stable locations under edits, touch targets on either side of a border and intentional zero. Distinguish decorative centers from playable cells. Verify a portal without changing physical coordinates.
3. **Rules that compose.** Add connectivity by value set, signed sums, repeated scopes, constant branches and wide machines. Bind existing shade, route and region filters to named inputs. Validate mixed shading plus loop, area plus object quotas, and arithmetic plus exterior runs. Extend to inventory placements, symmetry and crossing ports when required. Keep presets as setter shortcuts.
4. **Draft tools and sources.** Prove a shared-budget counterexample, a repaired contradiction and two equal-count disjoint answer sets. Add a read-only adapter for structured source drawings and answer layers, with explicit rule confirmation where the source has only text. Start from supported base types and compare small exact cases. Keep multi-board relays, state transitions and instructionless puzzles separate until their dependencies are defined.

The [connectivity tests](tests/connected.test.mjs) compare a shading and route hybrid against direct cycle walks, including unsatisfiable sizes, overlapping inputs and capped per-candidate frequencies. The [signed sum tests](tests/signed-sum.test.mjs) check overlapping terms across layers, whole-house shortcuts, cancellation inside alternatives and target suggestions. The [machine path tests](tests/machine-paths.test.mjs) check repeated visits through alternatives, loops, separators, stamps, exterior cells, export and live tests. The [branch tests](tests/branch-truth.test.mjs) check votes under nested comparisons and fixed geometry. The [wide machine tests](tests/wide-machines.test.mjs) cover high state indices, repeated inputs, segmentation, use of houses and intermediate supports. [Count tests](tests/segment-counts.test.mjs) check alternatives with shared quotas. The [answer group tests](tests/answer-groups.test.mjs) also cover subsets of layers, persistent addresses and pattern cache limits. [Marker budgets](README.md#set-a-marker-budget) and [Penpa+ import](README.md#open-a-penpa-puzzle) now cover the initial draft and source workflows. Extend the paste workflow to [puzz.link](PUZZLINK.md#delivery-order) and test changes of width and height independently.

For each slice track reading, authoring, solving, candidates, playtest and export independently. Use small exhaustive positive and negative tests, then unmodified, clue-removed and contradictory corpus cases. Check p50/p95 update latency, allocations, cancellation and count-cap provenance. Preserve all 5,755 exact full-answer matches. A playable file, matching artwork and a working answer checker are separate export outcomes. In particular [SudokuPad export](src/scene.ts) currently restricts ordinary boards to orders 4–9.

## Repeat the ISS audit

Use the [pinned index and trusted solver](README.md#comparing-with-interactive-sudoku-solver) and Node 24. Run from Sudoform. Reuse saved comparisons from the same snapshot if available. Only the trusted solver's modules are loaded. Generated scripts in the index are never executed.

```sh
npm run build
out=$(mktemp -d)
node tests/iss/audit.mjs "$index" "$solver" "$out/base.json" 1000
retry_iss_timeouts() {
  ids=$(node -e 'console.log(require(process.argv[1]).results.filter(r=>r.status==="timeout").map(r=>r.id).join(","))' "$1")
  if [ -n "$ids" ]; then
    node tests/iss/audit.mjs "$index" "$solver" "$2" "$3" "$ids"
  fi
}
retry_iss_timeouts "$out/base.json" "$out/retry1.json" 10000
set -- "$out/base.json"
previous="$out/retry1.json"
for budget in 90000 900000 2900000 3850000; do
  if [ ! -f "$previous" ]; then break; fi
  set -- "$@" "$previous"
  retry_iss_timeouts "$previous" "$out/retry-$budget.json" "$budget"
  previous="$out/retry-$budget.json"
done
if [ -f "$previous" ]; then set -- "$@" "$previous"; fi
node tests/iss/gaps.mjs "$index" "$solver" "$out/gaps.json" "$@"
node tests/iss/one-up.mjs "$index" "$solver"
node tests/iss/answer-groups.mjs "$index" "$solver"
```

Supply retries in order. The scanner rejects unresolved timeouts and drift in the reference eligibility, counts, IDs or translation outcomes. If needed, retry outstanding IDs with more time and append the result. It does not rerun reference comparisons. The output records source types, flags, mixed and repeated scopes, machine sizes, geometry and first rejection by ID. For document and weighted-sum failures, isolated top-level and leaf diagnostics can lose context. Use them to select tests, never as evidence for accepting a puzzle.
