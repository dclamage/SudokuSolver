# Variant search performance

## Nonogram edits and run hints

January 2, 2027 UTC, Apple M6 Mac mini, Node 24.22.2. Each measurement used 40 warmups and 500 timed calls on one fixed position. True Candidates includes a fresh `new Engine(p).trueCandidates(2)`. Hint discovery calls `runSteps(p.n, p.field)` separately. Times omit the consistency worker, transport and rendering. These are small repeatable cases, not a corpus estimate.

| Position | True Candidates median / p95 (ms) | Hint discovery median / p95 (ms) |
| --- | ---: | ---: |
| 16×16 undecided | 0.490 / 0.552 | 0.023 / 0.032 |
| 16×16 one run of 1 in each row and column | 7.477 / 8.356 | 0.110 / 0.269 |
| 16×16 full first row, empty last column | 0.049 / 0.082 | 0.021 / 0.022 |
| 6×6 Nonogram player example | 0.017 / 0.021 | 0.017 / 0.022 |

## Maps of possible edge clues

Run `npm run build && node tests/bench-edges.mjs`. January 2, 2027 UTC on Apple silicon, Node 24.22.2. Each map tests difference 2 on all 144 interior edges of a 9×9 board. Four warm-ups precede 30 runs. Each trial distinguishes no answer, one answer, multiple answers and unfinished search. Times include compilation and exclude worker messaging and rendering.

| Board | Separate searches p95 ms | Shared answers p95 ms |
| --- | ---: | ---: |
| Open | 18.844 | 0.104 |
| Unique with givens | 3.010 | 0.041 |
| Repeated given in a row | 1.294 | 0.032 |
| Both negative dot rules with every edge undecided | 20.743 | 0.223 |

The [edge map](src/edge-analysis.ts) reuses [placement tables](src/placement-table.ts) when an edit only filters existing answers. Two distinct witnesses prove multiplicity. Exclusion or uniqueness needs either a complete set or a fresh search. A swap, an active intention filter, or a changed negative test gets a separate search. [Checks](tests/edge-values.test.mjs) compare the map with rebuilt boards for five clue types, including both settings for 1–2. Single-edge previews also compare answer sets, compute counts to a limit and offer example answers. On the open board, comparing all eight differences with blank took 2.54 ms at p95 across 80 previews with a cap of eight.

### Custom pair marks

The same benchmark includes a user-defined ratio graph. On a 9×9 without givens, a single-edge comparison at cap eight took 0.99/1.33 ms median/p95. The 144-position map took 0.36/0.47 ms. With its negative enabled and all edges undecided, the comparison took 1.25/2.13 ms and the map 0.25/0.64 ms. This January 2 run overlapped other CPU work. These maps let the solver reuse witnesses. A settled negative edge that would be exempted by a new mark requires a fresh check.

Run `node tests/custom-edges-exhaustive.mjs` after building. The [independent check](tests/custom-edges-exhaustive.mjs) enumerates 288 classic 4×4 grids. It pairs each of the 64 symmetric relations on distinct neighbors with every other relation, including itself. Three coverage settings and 24 edge positions give 294,912 comparisons and 294,912 map positions. The test distributes blanks, undecided edges, replacements and three caps across the positions. Use `--quick` for a smaller selection of graphs.

## Clue placement from a selected answer

Run `npm run build && node tests/bench-example-clues.mjs`. January 2, 2027 UTC, Node 24.22.2 on Apple silicon. Each row is a full map of proposed edits to a 9×9 with one fixed light cell and a cap of eight. Eight warm-ups precede 40 measured runs. The times include rule compilation. They exclude initial example selection, messaging and rendering. All returned a count or a proven lower bound for every position.

| Type | Edits | Median ms | p95 ms |
| --- | ---: | ---: | ---: |
| Minesweeper | 34 | 0.094 | 0.149 |
| Kuromasu | 54 | 0.418 | 0.481 |
| Cave | 44 | 0.517 | 0.558 |
| Kurotto | 34 | 0.155 | 0.243 |

The [survey](src/example-survey.ts) scores counts on nearby solutions first. An ordinary traversal of the same sparse Cave needed 9.88 ms median. Preferring the selected answer reduced that to 3.36 ms. Testing distinct single-cell flips against the entire public rule set supplied most remaining proofs that more than eight answers survived. The two sets of witnesses are counted separately because they may overlap. A complete enumeration or a fresh edit search is still required for exact counts. Erasures and island transfers get fresh searches because their solution sets can expand. Sparse-board timings cannot predict the cost of proving uniqueness on a hard draft.

[Regression tests](tests/example-clues.test.mjs) compare each edit against a direct search and check the guide remains a valid answer. For slow Kurotto branches they require distinct solutions of the edited puzzle itself to exceed the cap. An incompatible preference also has to preserve the entire answer set on a small Cave.

## Reusing local proofs

Run `npm run build && node tests/bench-methods.mjs`. On January 1, 2027 UTC, Node 24.22.2 on Apple silicon ran 60 warm-ups and 100 measurements. Times are median / p95 milliseconds for the two-arrow example. The contradiction adds an even marker on the first bulb. The inspector checks the arrow and dot locally and the whole puzzle independently. The logical move list excludes chains. Timings exclude worker startup, transfer and rendering.

| Operation | Multiple answers | Contradiction |
| --- | ---: | ---: |
| Inspector with exact local cases | 0.263 / 0.444 | 0.231 / 0.288 |
| Find and locally prove both patterns | 0.068 / 0.093 | 0.063 / 0.070 |
| Logical moves without the technique | 0.159 / 0.292 | — |
| Logical moves with the technique | 0.186 / 0.242 | — |
| True Candidates, cap 1, without | 3.114 / 3.422 | 0.110 / 0.156 |
| True Candidates, cap 1, with | 3.139 / 3.592 | 0.109 / 0.119 |

Checking an isolated pattern does not imply the whole board is consistent. The inspector reports the two verdicts independently. True Candidates never runs the technique matcher. Each logical context bounds the work at 50,000 clue trials, 256 matches and 24,000 search visits total. The budget for one match is at most 4,096 visits. A path or bypass analysis reuses the checked patterns across positions.

## Comparing cells and labels

Run `npm run build && node tests/bench-color-logic.mjs`. On January 1, 2027 UTC, Node 24.22.2 on an Apple M6 ran 20 warm-ups and 50 measurements per case. Each measurement includes building the engine. The last two columns compare R1C1 with every cell. Worker startup, transfer and rendering are excluded. Values are median / p95 milliseconds.

| Board | True Candidates at cap 1 | Same digit | Same parity |
| --- | ---: | ---: | ---: |
| Empty 9×9 | 0.063 / 0.081 | 0.842 / 1.062 | 0.623 / 0.687 |
| Identity 6×6, 57,600 answers | 0.058 / 0.118 | 0.121 / 0.224 | 0.169 / 0.219 |
| Coloring 9×9, eight answers | 0.331 / 0.568 | 0.332 / 0.518 | 0.306 / 0.425 |
| Guided 9×9, unique | 0.330 / 0.626 | 0.310 / 0.377 | 0.306 / 0.433 |
| Conflicting clones 9×9 | 0.102 / 0.172 | 0.089 / 0.108 | 0.088 / 0.253 |
| Empty 16×16 | 0.398 / 0.509 | 24.718 / 26.619 | 10.252 / 10.880 |

The map shares witnesses across all targets. Open boards use bounded tests for missing outcomes. With full symbol symmetry, fixing one complete house in order preserves equality. Arbitrary group comparisons cannot assume that symmetry. In a separate paired run, recognizing clone equality as invariant under renaming reduced median True Candidates time on the 6×6 example from 0.288 ms at `b33968d` to 0.060 ms. These small fixtures do not measure hard variant tails.

## Count clue edits

Run `npm run build && node tests/bench-types.mjs`. On January 1, 2027 UTC, Node 24.22.2 on an Apple M6 ran 10 warm-ups and 60 measurements for each case at cap 8. Times cover the calculation behind one selected clue, including every number and blank. The first update follows four options. Excluded costs include browser input, the 8 ms delay for rapid selection changes, worker startup, message transfer and rendering.

| Draft | First update median / p95 ms | All options median / p95 ms |
| --- | ---: | ---: |
| Unique Creek 4×4 | 0.045 / 0.087 | 0.045 / 0.087 |
| Contradiction away from the edit | 0.007 / 0.016 | 0.007 / 0.016 |
| Open Creek 6×6 | 0.168 / 0.213 | 0.203 / 0.247 |
| Open Creek 9×9 | 0.474 / 0.522 | 0.583 / 0.632 |
| Open Creek 16×16 | 3.550 / 3.634 | 4.491 / 4.577 |
| Open Cross Count 9×9 | 0.570 / 0.586 | 0.882 / 0.932 |

All six probes finished with exact or capped results. In a separate comparison the open 9×9 median for Creek was 1.12 ms with a 256-answer sample, 0.66 at 64, 0.57 at 32 and 0.51 at 9. The editor starts at 32 to retain small exhaustive sets, scaling toward 256 for larger caps. A capped sample can establish presence but never absence. Reusing an existing survey when changing only the selected number avoids another search.

Cross Creek uses an additional tool without adding any per-node work for unplaced clues. On the same setup, the median / p95 in milliseconds for a whole replacement survey was 0.009 / 0.022 for the unique example, 0.004 / 0.008 with an unrelated contradiction and 0.009 / 0.009 when editing the offending number. An open 9×9 took 0.144 / 0.183 and an open 16×16 took 0.659 / 0.771. All options resolved or reached the cap. Cross Creek has no connectivity requirement, so the open-grid times are specific to its rules.

In the hybrid example, the specific vertex survey took 0.027 / 0.035 ms. Surveying an unrelated clue with an impossible vertex took 0.012 / 0.014 ms. On a blank 9×9 with odd digits dark, the same benchmark gave 0.560 / 0.623 ms counting full answers, 2.539 / 2.784 ms counting shadings and 0.650 / 0.709 ms counting digit grids. All returned complete or capped results. Digit-grid surveys can reuse a sampled witness for a replacement total only if each digit has a fixed color. A single digit grid can otherwise support multiple totals, so those edits get independent probes.

### Painting custom count clues

Run `npm run build && node tests/bench-count-impact.mjs`. The worker chooses up to ten different shadings. The [impact map](src/count-impact.ts) then checks every suggested addition and every erasure on both tools for the first shading. All times are median / p95 in ms on January 2, 2027 UTC, Node 24.22.2, Apple M6. Five warm-ups and 40 measurements per case at cap eight, excluding messaging and rendering. Other CPU work was running. No edits remained unchecked in these examples.

| Puzzle and answer layer | Edits | Find examples | Map |
| --- | ---: | ---: | ---: |
| Cross Creek Sudoku 4×4 example | 41 | 0.03 / 0.09 | 0.10 / 0.38 |
| Open Cross Creek 16×15 | 512 | 1.19 / 1.69 | 0.55 / 0.88 |
| Open Creek 16×16 | 289 | 13.20 / 17.75 | 2.73 / 3.79 |
| Open Cross Creek Sudoku 9×9, full | 181 | 1.06 / 1.49 | 0.51 / 0.84 |
| Same board, shadings | 181 | 1.11 / 1.64 | 5.61 / 7.63 |
| Same board, digit grids | 181 | 1.13 / 1.62 | 1.77 / 2.50 |

The solver samples answers near the guide and scores many additions per sample. Each number must agree with the stencil and any required color of its cell. A shading can give a valid lower bound when counting distinct digit grids. If the same digits allow other shadings, even one sample per digit grid cannot prove an upper bound. Recheck those counts, erasures and unresolved additions by searching the edited puzzle. [Tests](tests/count-impact.test.mjs) include a single digit grid with multiple valid shadings.

## Response times on edits

The [full comparison](AUDIT.md#full-comparison-on-january-1-2027-utc) and all timing runs used Pencilshire `2631597`, Node 24.22.2 and an Apple M6 on January 1, 2027 UTC. Each run used the same deterministic 400 of 5,751 unique inputs. A wrong given had to survive initial propagation. Only 343 inputs allowed that edit.

Every pair of numbers below gives **Pencilshire / ISS**. Timings in milliseconds use pairs that finished and agreed. The last two columns count individual solvers across every attempted puzzle, including trials where one or both timed out. Each puzzle contributes its median of three timed runs following one warm-up. The budget per trial was one second for uniqueness and two for edits. Separate benchmarks and the full comparison ran concurrently, so small differences may reflect load.

| Task and count cap | Pairs | Median ms | P90 ms | Within 100 ms | Timed out |
| --- | ---: | ---: | ---: | ---: | ---: |
| Uniqueness | 384 | 1.725 / 1.393 | 39.17 / 26.46 | 361 / 364 | 12 / 10 |
| Wrong given · 1 | 339 | 1.178 / 0.948 | 16.34 / 17.30 | 332 / 327 | 4 / 2 |
| Wrong given · 8 | 339 | 1.224 / 0.997 | 18.68 / 17.56 | 331 / 328 | 4 / 2 |
| Remove · 1 | 324 | 4.157 / 20.216 | 25.71 / 431.04 | 339 / 244 | 20 / 75 |
| Remove · 2 | 314 | 9.041 / 37.962 | 41.92 / 527.59 | 332 / 215 | 21 / 86 |
| Remove · 8 | 310 | 8.459 / 35.890 | 33.92 / 464.38 | 331 / 217 | 25 / 90 |
| Remove · 32 | 311 | 11.089 / 59.192 | 57.14 / 485.90 | 322 / 200 | 23 / 89 |

Pencilshire had a lower median on clue removals at every cap. ISS had the lower median for uniqueness and both wrong-given tasks. At cap two, 313 of 314 matched removals had multiple answers. In this subset the median was 9.083 / 38.983 ms. The 21 Pencilshire timeouts on the full removal workload remain important for live setting. All measurements cover constructing and solving the puzzle. Parsing, translation, edit preparation and the browser interface are excluded.

The [original 17 difficult uniqueness checks](tests/iss/replay.mjs) all matched in a separate replay with a three-million-visit ceiling. Searches used 8 to 16,631 visits. The warmed V8 traces reported zero collections during each search and 4,992–90,704 allocated bytes across each measured call including its API boundary. Those measurements do not establish zero allocation inside every filter.

To repeat, use the [edited workload commands](#variant-edits-against-iss) and the pinned corpus. Choose **Median within** in the report to change the response threshold.

### January 2, 2027 UTC · Live edits and slow cases

**Hosted editor.** On build `af7681d`, enable True Candidates with a count cap of eight on a nonconsecutive Sudoku with r1c2 = 4, r2c1 = 6 and r3c6 = 3. The completed board has 598 marks including givens. Place a 5 at r5c5. In one Chromium run the first frame with confirmed candidates arrived after 46 ms on desktop and 51 ms on an emulated phone. Both showed 81 non-gray digits at that point. Completion took 264 and 267 ms respectively, with 534 marks including givens. These are browser times on the host Mac, measured from keydown or keypad click to an animation frame. A Node replay was running concurrently.

Then reload to discard cached counts, re-enable the overlay, erase the 5 and put a second 4 at r1c3 while the search is busy. On both layouts the slower request showed partial results before the next input. The replacement reached an idle board with only the four givens by the 66 ms observation in both runs. The contradiction stayed visible for at least 3.1 seconds, with no stale candidate repaint. The probe waited at least 40 ms before accepting an idle frame.

**Selected replay.** The December 25 snapshot, [pinned solver](README.md#comparing-with-interactive-sudoku-solver) and [benchmark worker](tests/iss/worker.mjs) were the same as in the January 1 comparison. For each task, take the rows with no completed Pencilshire timing and the first five matched controls with all three previous Pencilshire times under 40 ms. Replay each selected edit once per engine with a two-second deadline, excluding setup. This is a check for persistent delays on specific cases. It cannot estimate their frequency in new puzzles or establish overall speed.

- All 15 control pairs finished and matched the complete capped candidate arrays.
- All 21 cap-two removals exceeded two seconds in both engines. These cases are useful for testing progress and cancellation. A timeout gives no answer count or evidence of agreement.
- For wrong givens at caps one and eight, start profiling with `_u1SXY_VatM` and `4bri-zC18Ps`. Both have Yin-Yang and branch constraints. ISS proved the contradiction in 121/115 ms and 597/623 ms respectively. Pencilshire timed out on both at both caps. The cases share features, but these timings alone do not identify the cause.
- The other two wrong givens, `7BiyQxa-BiQ` and `W8jyEch7baE`, exceeded the limit in both engines at both caps. The original solution for `W8jyEch7baE` also took longer than the 15-second setup budget in the first attempt. Raising the setup allowance to 90 seconds let the test generate the wrong given. The two-second candidate deadline was unchanged.

### Follow-up on slow edits · January 2, 2027 UTC

**Shading.** `48cca0e` scores the cells in the original choice and nearby shading relationships. On 16 cases with shading and disjunctions, compare `af7681d` with `256a68d` using one warm-up and three timed runs with an eight-second deadline. At cap eight, the same wrong given took over 8 seconds before and 76 ms after on `_u1SXY_VatM`, and 4,368 and 152 ms on `4bri-zC18Ps`. In a separate run against ISS the new build took 74 and 171 ms to ISS's 54 and 377 ms. The alternating removal of the first puzzle still exceeded the limit. Across the 12 paired cap-one removals, the median rose from 233 to 246 ms. At cap eight it fell from 240 to 199 ms.

**Repeatable blanks.** On 11 cases matching the [optional house](src/optional-house.ts) rule, the median time for original uniqueness fell from 1,246 to 307 ms. ISS took 232 ms. On the same wrong givens at cap eight the medians were 73, 9 and 33 ms respectively. These were single trials with a 60-second limit. For removals at cap eight, 8, 9 and 1 of the 11 finished respectively. All pairs that completed agreed.

**First feedback.** On the 21 previously slow removals, both builds found at least one witness on 16 boards within 45 seconds at cap two. Twelve searches finished before the change, eleven after. All eleven paired completions agreed. On `JOM2I34cuCI` the first witness moved from 5,187 to 338 ms and completion from 32,141 to 2,246 ms with the same 110,638 search visits. On `4bri-zC18Ps` the removal grew from 75,506 to 247,185 visits. Resetting the shading priorities after the third answer helped that case but caused another removal to time out, so the general reset was dropped. Times measure search callbacks on the Mac under varying concurrent load. A provisional domain on the board can precede the first verified witness.

### Wrong givens across the pinned index · January 2, 2027 UTC

With `895b054`, run [contradiction trials](#variant-edits-against-iss) at cap eight in blocks of 400 in the pinned order, with a two-second limit per call. Of the 5,751 original unique puzzles, 813 had no eligible wrong placement and six hit the 15-second preparation guard. Both engines proved zero solutions on all 4,803 edits they finished together. On another 69 only ISS finished, on 30 only Pencilshire finished, and on 30 neither did.

| Engine | Median / p90 / p95 for paired completions (ms) | All completions under 100 ms | Timed out |
| --- | ---: | ---: | ---: |
| Pencilshire | 1.22 / 20.72 / 69.15 | 4,606 | 99 |
| ISS | 1.03 / 14.01 / 49.14 | 4,675 | 60 |

A separate single replay with a 20-second limit recovered 53 agreements on the 69 edits that originally finished only in ISS. Sixteen remained unresolved here. Extending the setup allowance to two minutes on the six preparation misses yielded two more agreements, three one-sided finishes and one preparation timeout. These replays are excluded from the table.

The last preparation miss was `xRoCWkm_8KE`. Even with 15 minutes for setup the benchmark could not prepare the original via ISS. Using the independently verified unique answer to select `R1C1_4` bypassed setup. At offset 4914 with a 30-second budget, a development build proved the contradiction in 83 ms (median), while ISS exceeded the budget. This checks a different question from finding the original answer.

### Removing clues across the pinned index · January 2, 2027 UTC

With the same `895b054` engine, remove alternating top-level clues, retain geometry and globals, and request True Candidates at cap two. Run all 5,751 unique originals in the same blocks, with one warm-up and three timed calls per engine and a two-second deadline per call. The harness includes the [Doppelganger correction](tests/iss/removal.mjs) from `51a63b0`. These are Node measurements on the host Mac with other checks running. They exclude parsing, rendering and time waiting for a worker.

| Engine | Completed | Median / p90 / p95 for paired completions (ms) | All completions under 100 ms | Timed out |
| --- | ---: | ---: | ---: | ---: |
| Pencilshire | 5,423 | 7.70 / 44.00 / 105.53 | 4,805 | 328 |
| ISS | 4,632 | 30.43 / 486.83 / 849.97 | 3,336 | 1,119 |

Both engines agreed on every capped frequency in 4,612 jointly completed edits. Of these, 4,566 had multiple answers, 32 stayed unique and 14 had no answer. All 14 retained strict XV or Kropki rules. Removing a positive mark can activate a negative restriction. Only Pencilshire finished 811 edits, only ISS finished 20, and neither finished 308. A separate single replay with a 20-second budget confirmed 16 of the 20 ISS-only results. Four still took too long here.

**First useful feedback on the 328 Pencilshire timeouts.** Replay each missing result once with a fresh Node worker, the same engine and a 45-second guard. Start the timer after translating the draft, before constructing the engine. Count the first nonempty set of proven candidates separately from the bounds available after propagation. The preview row applies the worker’s 24 ms initial delay and subsequent 80 ms interval. This measures callbacks, before the cost of transferring results and drawing the board.

| Event | Within 100 ms | Within 2 s | Within 45 s |
| --- | ---: | ---: | ---: |
| Initial bounds | 327 | 328 | 328 |
| First confirmed candidates | 172 | 239 | 272 |
| First eligible preview with evidence | 169 | 239 | 272 |
| Complete capped frequencies | 0 | 11 | 157 |

Fifty-six drafts still lacked a confirmed candidate after 45 seconds. Initial bounds can keep the board usable on those cases, but must remain visibly pending. The eleven completions within two seconds on this replay illustrate the variability near a deadline.

### Conditional placements and smaller houses · January 2, 2027 UTC

An OR branch that places several labels can reject the whole placement before running a sum or state machine. When its counters require one of each digit in a complete set, the cells also form a distinct group **inside that branch**. Elsewhere, an unconditional house of at most ten cells using fewer symbols than the puzzle can use precomputed digit sets for a fixed sum of at least three cells. Each surviving set also constrains the remaining cells of the house. The original sum still checks individual assignments.

The first version also handled full-width houses. It slowed `FXxdeBEKqfc` from 81 to 805 ms. After excluding full-width houses the comparison was 85 to 81 ms. A pilot with two-cell cages also regressed, so those keep the existing pair checks.

Select the 153 original IDs that exercised either prototype on the original or its alternating removal. All 153 matched the pinned reference assignments after narrowing the optimization, including auxiliary values. Compare the `09da85b` solver with the new filters using one warm-up and three timed trials, alternating build order with a 30-second limit per call. Repeat both sides for the 13 cases affected by narrowing. Use the same recorded wrong given for each of 148 eligible drafts. These targeted results describe a selected set of slow and fast cases.

| Task | Completions before → after | Matched pairs | Paired median (ms) | Paired p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Original uniqueness | 144 → 148 | 144 | 62.22 → 48.34 | 4,188 → 4,190 |
| Wrong given, cap eight | 144 → 146 | 144 | 18.14 → 17.27 | 5,282 → 2,746 |

On the fixed wrong givens, `iG9dyK8RoD0` dropped from 24.55 seconds to 1.15 seconds and `RReBoAtHyTQ` from a timeout to 199 ms. Some smaller cases cost more. For example, `23jE9PBUmQI` rose from 714 to 961 ms. No timed-out answer is counted as an agreement.

### Counting different digits on a path · January 2, 2027 UTC

A standalone linked check such as `countDistinct(A) == B` can use unconditional all-different groups. In `nP7somL53Wk` after clue removal, seven cells of a path are in column 7. Its other two cells see both uncounted positions of that column. They can only repeat digits from the seven counted cells, so the result is exactly seven. The shortcut checks the actual houses and symbol pools on this board. Removing box uniqueness can change the result.

Take all 46 reference puzzles using CountDistinct. Compare `c30c142` with these bounds on the same Mac, with one warm-up, three alternating trials and a 25-second budget. All 46 reference assignments matched. Capped frequencies agreed in every completed pair.

| Task | Completions before → after | Matched pairs | Paired median (ms) | Paired p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Original uniqueness | 46 → 46 | 46 | 1.94 → 1.19 | 236 → 195 |
| Alternating removal, cap two | 41 → 42 | 41 | 9.00 → 5.34 | 345 → 108 |
| Fixed wrong given, cap eight | 42 → 42 | 42 | 0.78 → 0.45 | 42 → 33 |

The removal on `nP7somL53Wk` took 36 ms after previously exceeding 25 seconds. A separate replay agreed with the full ISS count array. The removal on `sUpfZ8ybXE4` slowed from 1.18 to 1.72 seconds. Four other removals exceeded the budget on both builds.

### Equality selected by a label · January 2, 2027 UTC

A two-way choice can use one label for A = B and a second label for A ≠ B, with optional copies of A and B into other cells in the second branch. Mask intersections compute support for both branches without copying boards. Extra conditions or overlapping roles stay on the general path. With at least as many independent selectors as symbols, switch to learning conflicts by digit after 1,024 failed guesses. Restore ordinary scoring for candidate coverage after the third distinct answer.

Three pinned puzzles used this form. Their complete reference assignments matched. Compare `b6012ba` with the new search using one warm-up, three alternating trials and 30 seconds per call.

| Puzzle | Original uniqueness (ms) | Fixed wrong given, cap eight (ms) | Alternating removal, cap two (ms) |
| --- | ---: | ---: | ---: |
| `uBpUu2m1tIo` | timeout → 755 | timeout → 258 | 27 → 21 |
| `h1_YNVJ8a1w` | 8,136 → 2,479 | 1,781 → 816 | 34 → 32 |
| `YMYf-7cG48A` | 53 → 47 | 27 → 23 | 27,715 → 27,108 |

A separate stress check used one different wrong placement at each of the 81 grid positions of `uBpUu2m1tIo`. For zero-based cell i, start at digit 1 + (4i mod 9) and cycle upward to the first wrong digit that survives initial propagation. Hold those placements fixed, run once per engine with cap eight and 12 seconds per call, and alternate order. All three solvers agreed on the 26 jointly completed edits. Within two seconds the previous build proved 11 contradictions, the new build 47 and ISS 65. At 12 seconds those totals were 26, 71 and 81. Ten remained unresolved here. These placements stress a single puzzle and do not measure typical edit latency.

### Alternative equal sums · January 2, 2027 UTC

Two ways of adding the same digit to opposite sides of an equality encode an absolute difference. With [three positions](src/choices.ts), a bit shift per candidate difference finds support in both directions. For [longer runs](src/selected-sums.ts), bound each side using its unconditional no-repeat groups. Subtracting a whole house can also turn a long sum into a shorter one. Keep both bounds, since they can rule out different digits.

In the pinned index, 24 of 965 validated cases tagged Or used either path on the original or alternating removal. All 24 original answers matched the reference. Compare against `7993abd` on these cases, with one warm-up, three timed trials and a 30-second budget per trial. Of 93 tasks, 90 completed on both builds and agreed. Three cases offered no wrong given and are excluded. The times below are medians across paired completions in milliseconds on the Apple M6 with other jobs running.

| Task | Both finished | Before | After |
| --- | ---: | ---: | ---: |
| Original uniqueness | 23/24 | 5.2 | 3.0 |
| Alternating removal, cap 2 | 23/24 | 17.8 | 9.4 |
| Alternating removal, cap 8 | 23/24 | 20.3 | 9.1 |
| Same wrong given, cap 8 | 21/21 | 2.7 | 1.5 |

One regression on the cap-two removal of `UudquRlUfvA` was 10.5 to 13.7 ms. All three timeouts were on `SiMG6L3vkhg` before the change. Its cages share an unknown difference. The new build finished the original in 21 ms and the removals at caps two and eight in 326 and 534 ms. [Replaying](#variant-edits-against-iss) `1 5000 contradict 8 4612 R1C1_1` brought the rejection from 2,055 to 1.4 ms.

A separate 90-second comparison on that same puzzle used one warm-up and three passes. All results agreed with ISS. Pencilshire and ISS took 20.9 and 187.7 ms for uniqueness, 281.5 and 26,767 ms for cap two, 457.3 and 71,487 ms for cap eight and 1.7 and 1.6 ms for the wrong given. These figures describe this particular rule combination.

### A sum paired with a frequency · January 2, 2027 UTC

The Look-and-Say case `qJhYQxSdffI` surfaced in a wider wrong-given sample. Each alternative checks a total and a digit frequency over the same positions. [Frequency sums](src/frequency-sums.ts) recognizes the behavior of each state machine and tabulates the accepted multisets at compilation. During search, the count of placed copies and a [capacity table](src/choice-counts.ts) bound how many times each digit can appear. The inner loop intersects those bounds with the table and leaves exact placement to search.

This was the only match in an instrumented pass over the original and alternating-removal forms of 965 validated cases tagged Or. Timings below are specific to that puzzle on an Apple M6 with Node 24.22.2. Each cell is the median of three timed trials after one warm-up with other work running. A timeout stops further trials for that engine. The original was checked against the pinned reference separately. Completed trials of the same edit agreed on their candidate counts.

| Check | Before (ms) | With table (ms) | ISS (ms) |
| --- | ---: | ---: | ---: |
| Original uniqueness | >30,000 | 407 | 1,357 |
| Alternating removal, cap 2 | 514 | 11.0 | 13,737 |
| Alternating removal, cap 8 | 6,341 | 12.4 | 2,504 |
| Wrong r1c1 = 1, cap 8 | 2,195 | 2.4 | 2.7 |
| Wrong r1c1 = 5, cap 8 | 48.4 | 3.9 | 4.0 |

The automatic wrong-given selector switched from 1 to 5 because propagation now rules out 1 immediately. Both rows above used the same fixed digit in all engines. The [unit tests](tests/choice-counts.test.mjs) compare every partial domain on three 4-symbol positions with independent assignments and exercise fallback when a branch changes its meaning.

To [replay](#variant-edits-against-iss) the first wrong given on the pinned index, use `1 5000 contradict 8 3166 R1C1_1` after the three paths. Change the final argument to `R1C1_5` for the second.

## Repeated sums and short arrows · January 1, 2027

When two groups contain matching values, mutually exclusive positions on either side set a minimum number of different digits. A greedy scan at compilation finds a lower bound. In search, reject excess repeats and force any required value with a single remaining position. In `d4OxH2XyzrE` (*Broken Arrows*), eight loose circles share a box. The nine matching arrow sums therefore need at least eight different digits. The three-run median was 184 ms versus 902 ms for ISS. Before the change, our search took about 19 s. The repeat bound alone captured most of the gain.

For two-term arrows, try each digit of one shaft cell by shifting the bulb mask. Intersect with the other shaft cell, then shift back to mark all supported sums at once. A precomputed pair-mask table had similar timing but used extra memory.

A deterministic sample of 100 validated puzzles with three or more two-term arrows compared the original filter, direct shifts and the table. At 650 ms per full solve all three finished 98 cases. The middle completed time was 3.50, 3.38 and 3.36 ms respectively. After alternating clue removals with candidate cap 8 and 820 ms per trial, all three finished 94. The middle times were 12.70, 9.94 and 10.49 ms. The timing differences are small and hardware-dependent. Completed solutions and candidate counts agreed.

## Alternative layouts · January 1, 2027

An OR of entire layouts may contain constraints that become effective only when that branch stands alone. For a single large OR of 8–64 conjunctions, isolate one branch at a time alongside the unconditional rules. Limit a probe to 2,048 search visits and share a budget of 8,192 across branches. A completed branch with at most two answers contributes their masks. A capped or unfinished probe retains all of its propagated candidates. Exhausting the budget before visiting every branch leaves the original masks intact. The ordinary search still checks the original OR, so overlapping layouts cannot inflate solution counts or True Candidates. An explicitly bounded caller skips the extra probes.

A screen of pinned ISS encodings found 33 applicable puzzles before editing and 19 after alternating removals. The union had 34 completed references, all matched. The previous build (`2cac275`) and this one also agreed on every paired trial that finished. Runs alternated solver order on each case, with True Candidates capped at 8.

| Workload | Budget per trial | Before | After |
| --- | ---: | ---: | ---: |
| Full puzzle, up to a second solution | 3.6 s | 31/33 | 33/33 |
| Known incorrect given | 3.6 s | 27/27 | 27/27 |
| Alternating removals | 2.8 s | 15/19 | 16/19 |

In this run, `KI9BQYOeF6E` fell from above the limit to 109 ms, and its wrong given from 2,050 to 43 ms. `qLD1s_OHRkE` fell from above the limit to 272 ms and its wrong given from 1,806 to 150 ms. The edited `88Sl-ws7ifg` finished in 237 ms. Removals on `8e8NrFkUqT8`, `qvfBBhhCLxo` and `zmEdcakSlUs` exceeded the deadline on both builds. Probing a single OR when several large ones coexist raised full-puzzle time on the last case from 1.55 to 2.53 s. Skipping that case restored it to 1.59 s.

## Matching values in any order · January 1, 2027

For each pair of equally long inputs, cancel visits to the same cell one at a time. Up to 16 remaining positions per side, match compatible positions and discard edges that cannot belong to a complete pairing. Use row, column and region exclusions only when the board enforces those houses on the two digit inputs. A single possible pairing reduces to equalities. Longer inputs use forced and possible occurrence counts, including on binary layers. Both paths allocate their scratch space once.

Of 32 pinned encodings with a SameValues comparison of length at least two, 31 had completed references and all 31 matched at 45 seconds per trial. On `AbM6qwJqfUk`, the 15-position comparison took 30 ms (median of three, without house exclusions) against 20 ms in ISS. In paired trials on `KI9BQYOeF6E`, applying house exclusions took 19.3 s versus 48.2 s without them. `d4OxH2XyzrE` still took about 19 s both ways. ISS was faster on both, about 2.5 s and 1 s respectively.

On the same 31 comparable cases, alternating clue removals with a True Candidates cap of 8 finished 29 times within 2.3 s on both builds. The wrong-given test finished 26 of 27 applicable trials within 2.1 s at cap 1 on each build. Four cases lacked a suitable edit. Completed candidate counts agreed. Median removal time was 13 ms on both, so the speed gain is specific to some pairings.

## Fixed-size connected regions · January 1, 2027

To connect required cells in an area of size K, only K minus the number already claimed can be added. Traverse required cells at zero cost and count each new cell once on the way out. Discard unreachable positions. When the required cells are split, repeat from a farthest required cell before looking for bridges. Both passes share the existing work arrays. In digit search, rerun connectivity when a position becomes required or excluded.

On `lpiBE1b4sls`, nine connected nine-cell sets fill a grid with no Latin rule. The original search exceeded 600 seconds. On the same prepared puzzle, median uniqueness took 118 ms here and 147 ms in ISS (one warm-up and three timed passes on Apple M6 with Node 24.22.2, via `tests/iss/benchmark.mjs`). The solutions matched. A separate trial that skipped bridge detection took about 1.9 seconds.

For the setter check, remove alternating whole clues in each of 29 validated encodings with an exact connected size and compute True Candidates at cap eight. With 2.4 seconds per search, the previous build finished 10 and the new build finished 14. All ten paired counts agreed. Five of those ten edits got faster. Fifteen edits still exceeded the cutoff. These are single passes on a busy machine and the cutoff is especially sensitive to load.

## Searching digit and label pairs · January 1, 2027

A cell can participate in several short sequences that always read its digit and a second label together. Counting each of those sequences once for the digit *and* once for a two-way label made the search branch on the labels first. When the entire label group is used only in these local pairs and unary restrictions, let the digit carry the initial priority. The labels are still watched, searched and counted. A separate rule or a whole line keeps the ordinary order.

Across 215 grid-layer edits, reducing the priority of **all** named positions was a poor trade. With 1,250 ms per cap-eight trial that variant finished 19 extra edits and lost 14. Full Japanese Sums references suffered as well. The narrower rule deliberately leaves those priorities intact.

The chain in `kQ7NfPaIirY` previously exceeded ten seconds on the original and edited candidate checks. After removing alternating whole clues, the engines agree on all 692 candidates across 162 positions, including 530 on the grid. The original has one complete answer. These are medians of three timed passes on prepared inputs, after one warm-up, with `tests/iss/benchmark.mjs` limited to this reference.

| Operation | Pencilshire | ISS |
| --- | ---: | ---: |
| Original uniqueness | 139 ms | 6,921 ms |
| Edited candidates, cap 1 | 113 ms | 2,589 ms |
| Edited candidates, cap 8 | 124 ms | 771 ms |
| Edited candidates, cap 32 | 128 ms | 2,488 ms |

## Clues selected by digits · January 1, 2027

Two more alternating clue removals that previously exceeded ten seconds now finish within a second at cap eight. The reference and Pencilshire agree on all counts. These are medians of three fresh searches after one warm-up, using the pinned data, 10,000 ms per trial and `tests/iss/benchmark.mjs`. The timer starts with the native inputs prepared. For named groups, translation already compiles the clue rules.

| Puzzle | Candidates | Pencilshire | ISS |
| --- | ---: | ---: | ---: |
| `cL-6F9Fy8eI` | 651 across 89 positions | 19 ms | 50 ms |
| `rmTibORL4EM` | 90 across 90 positions | 200 ms | 453 ms |

The first puzzle sums 79 grid cells to 400. The missing pair must sum to five. Named groups now use the same house complements and alternate cage totals as the grid, including peer sets that reach named positions.

The second puzzle uses the leading digit to index a shared list of clue types. A deterministic machine can be replaced by a lookup only after checking all paths, including missing transitions. Every target still wakes the rule, but the lookup adds weight only to the controlling digit. Giving every target full weight cost 33,083 visits in a development run. Weighting direct inputs took 1,967.

For a complete house through size nine, search checks that a digit set can fill its positions and that every digit has a home. The house itself enforces distinctness. Skyscrapers track reachable heights by visibility count. Standalone tests retain the full permutation check. Tests exercise every permutation at sizes four through six and shuffled rows through nine, including partial masks.

A separate single-pass comparison used the 214 supported references tagged XSum, Skyscraper or Sandwich. Both builds already had the cage change. A first version of the comparison prepared the edits but timed uniqueness checks. The following numbers replace that trial. They time True Candidates at cap eight on the prepared inputs, alternating which build went first. Every completed measurement had to return a candidate count vector. The budget was 1,800 ms per build and puzzle. Timings vary on the shared host.

| Inputs | Matched vectors | Median before → after | p90 before → after | Only new finished | Neither finished |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 210 | 2.04 → 0.80 ms | 29.99 → 7.76 ms | 1 | 3 |
| Alternating clues removed | 203 | 38.69 → 9.16 ms | 301.61 → 55.47 ms | 7 | 4 |

All 413 paired vectors agreed, including counts on named positions. No case finished only on the older build. All 214 originals also passed the independent assignment audit against ISS, four with longer limits.

## Reusing cage and line totals · January 1, 2027

The complete assignment for `Qi5jq17wajg` now takes 84 search visits. The earlier named-digit solver had yet to finish at 600 seconds. Thirty-six digit variables encode differences between cage totals. [The sum network](src/sum-network.ts) bounds neighboring totals before allocating a 16-bit domain for each of 25 distinct runs. It retains the original comparison if the interval is too wide. The derived totals stay out of answers and candidate counts.

On `w0KxjqUXI2U`, a line of five equal segments contributes five times its common total. Adding an offset digit to each line then costs a small signed sum. The complete puzzle took 35 visits. Both complete assignments matched ISS. The clue-removal benchmark left only one reusable line in each comparison. Keeping that side compressed took the cap-eight candidate search from a ten-second timeout to **82 ms**.

| Edit | Cap | Pencilshire median | ISS median |
| --- | ---: | ---: | ---: |
| Remove alternating clues from `w0KxjqUXI2U` | 1 | 100 ms | 1,200 ms |
| Same edit | 8 | 82 ms | 1,211 ms |
| Same edit | 32 | 154 ms | 1,091 ms |
| Wrong given in `w0KxjqUXI2U` | 8 | 1 ms | 2,038 ms |
| Wrong given in `Qi5jq17wajg` | 8 | 2 ms | 258 ms |
| Wrong given in `Aap1w4kiKfY` | 8 | 360 ms | 5,112 ms |

These targeted cases use the pinned mappings filtered to the IDs above, with `tests/iss/benchmark.mjs`, 10,000 ms per trial and one warm-up before three timed passes. Compilation and search are included, parsing and choosing edits are excluded. Every paired result agrees, including 731 supported candidates across 86 positions on the edited line puzzle. The wrong givens were measured before extending the optimization to a single surviving line. Removing clues on the other two puzzles still costs seconds. Pencilshire took 1,886 ms on the cages and 2,331 ms on the snakes at cap eight. Both ISS trials exceeded ten seconds. The Mac was also running corpus checks.

## Digit sets on selected cells · January 1, 2027

The first 1,000 search visits on `Aap1w4kiKfY` took 27.56 s with `a251aa1` and 102 ms with [selected houses](src/selected-house.ts). This is a bounded probe. Neither run finished at that budget. Three complete runs on the new code took 1.18, 1.15 and 1.15 s for 10,132 visits each. The original ISS solver took 4.92 s in one run. Both exhausted the search and agreed on all 162 positions. Pencilshire's True Candidates took 345 ms at cap 1 and 334 ms at cap 8. This single encoding is a diagnostic. Other audits were running on the same Apple M6 under Node 24.22.2.

For reproduction, parse the pinned source and call `translateForSearch` before timing. Build the solver before timing either side. Compare `engine.boundedSearch(1,1,1000)`, then `engine.search(1,1)` with ISS `nthSolution(0)` followed by `nthSolution(1)`. Use a fresh engine for each call to `trueCandidates`, including construction in that time.

Four 1,535-state machines read alternating snake labels and digits. The compiler checks the transitions after every possible pair for every mask of previously selected digits. Only a proven full set gets the specialized filter. Match required positions first, then fill the remaining places with optional positions. A change to one matched digit is valid if an alternating cycle can preserve every count. Unselected positions share a single spare category. The filter reuses its matching and support arrays. The [tests](tests/selected-house.test.mjs) compare 11,200 partial inputs with direct enumeration, including two occurrences per digit, and check that a corrupted transition falls back to normal machine handling.

## Marker budgets · January 1, 2027

Run `node tests/bench-marker-budget.mjs` after building. Both Kropki negatives are enabled with every edge open. Each completed grid gives an interval of possible marker counts. A prefix search counts distinct layouts across those grids. When the public count is incomplete, the joint search adds one variable per open edge and a shared quota. A verified example can establish a lower bound. Only exhaustive enumeration or propagation over every possibility can prove a choice forced.

| Exact goal | Result | Analyze p50 / p95 (ms) | First edge p50 / p95 (ms) |
| --- | --- | ---: | ---: |
| 4×4, 13 | Impossible | 0.54 / 0.72 | 0.58 / 0.67 |
| 4×4, 14 | 16 answers, 64 layouts | 0.49 / 0.63 | 0.95 / 1.09 |
| 9×9, 0 | All blanks forced | 11.94 / 14.77 | 4.54 / 4.91 |
| 9×9, 1 | Verified example | 10.66 / 13.90 | 11.81 / 14.69 |
| 9×9, 20 | Verified examples | 7.31 / 8.36 | 25.17 / 40.29 |
| 9×9, 42 | Verified examples | 2.16 / 2.86 | 15.35 / 17.46 |
| 9×9, 60 | Verified examples | 2.21 / 2.71 | 18.87 / 19.89 |
| 9×9, 144 | Impossible | 17.43 / 21.81 | 0.21 / 0.22 |

Node 24.22.2 on Apple M6, three warm-ups and 20 timed calls alongside browser checks. First edge times include all brush trials at r1c1–r1c2, even when the UI can reuse the exact counts. On large drafts these bounded trials may return unknown. Times exclude debounce, worker messaging and rendering.

## Counting selected positions · January 1, 2027

[Answer groups](README.md#count-a-few-positions) count each distinct selected pattern once. For True Candidates with cap 8, the first subset implementation probed each unselected digit separately. The [pattern pool](src/pattern-pool.ts) records which values have already appeared with a pattern. It steers the next completion of that pattern toward unseen values. Hash collisions require an exact comparison of the selected positions. When all 256 rows are occupied, probes still count exactly. Chaos partitions, caps over 128 and boards over 1,024 slots use direct probes. Where unused digits can be renamed freely, count one representative per cell. A permutation that changes a full solution can leave a pattern unchanged, so factorial multiplication is unsafe.

| 9×9, cap 8 | Direct p50 (ms) | Updated p50 / p95 (ms) | Visits before → after |
| --- | ---: | ---: | ---: |
| Empty, first cell | 151.875 | 10.213 / 12.924 | 165,725 → 10,929 |
| Empty, first two cells | 106.016 | 9.350 / 11.216 | 113,905 → 10,767 |
| Empty, first row | 55.839 | 10.962 / 11.416 | 61,588 → 12,625 |
| First digit given, first two cells | 168.265 | 15.558 / 29.277 | 182,800 → 17,615 |
| Black dot, first two cells | 170.946 | 50.872 / 57.009 | 182,422 → 50,925 |
| Two star positions over a digit grid | 113.217 | 16.552 / 26.858 | 115,090 → 15,010 |
| Conflicting givens, first two cells | 0.022 | 0.064 / 0.124 | 0 → 0 |

Run `node tests/bench-answer-groups.mjs` after building. Each result includes construction and all candidate counts. Node 24.22.2 on Apple M6, three warm-ups and 20 timed passes per case. The initial implementation already supported subsets. The updated build also prepares the digit heuristics before the first projected branch. The measurements ran alongside other tests and exclude browser and worker latency.

## Large machines · January 1, 2027

On the [106 new matches](AUDIT.md#progress-since-the-baseline) after `fce7d14`, Pencilshire missed the one-second cap on 12 removals and two wrong givens. ISS missed 43 removals and five wrong givens. All completed pairs agreed on the capped candidate counts.

| True Candidates, cap 8 | Both completed | Pencilshire p50 / p95 (ms) | ISS p50 / p95 (ms) |
| --- | ---: | ---: | ---: |
| Alternating clues removed | 62 | 12.123 / 137.563 | 94.926 / 721.757 |
| Wrong given surviving initial propagation | 92 | 3.509 / 100.339 | 1.273 / 187.402 |

Use `106 1000 remove 8` and `106 1000 contradict 8` with the pinned mappings filtered to the gains. Of the 62 paired removal results, 61 had multiple answers and one stayed unique. Eight originals had no suitable wrong given. Results are percentiles of per-puzzle medians from three timed calls after warm-up on Node 24.22.2, Apple M6. They exclude translation and worker startup. Timeouts are omitted from the percentiles, so these do not describe the full set of 106.

Retried the 44 unfinished removals and six unfinished wrong givens at ten seconds. Another 18 removals and four contradictions matched. Pencilshire missed four removals and ISS missed 25. Both missed `gXJ2MfLmftk`, `CF6PhuwbOY8` and `Ldi3EJxJ25I`. Pencilshire also missed `8e8NrFkUqT8`. On the wrong givens Pencilshire finished all six retries and ISS missed two. No completed comparison disagreed.

### Why some large machines got faster

[Position-specific compilation](src/machine-layers.ts) starts from states reachable at each position. A backward pass removes dead ends and merges states with identical remaining transitions. [Filtering](src/sparse-line.ts) visits active edges and reuses typed arrays. If compilation exceeds its budget, the ordinary exact filter stays in place. On harder boards, short paths can enumerate accepted words with peer exclusions. Longer ones can temporarily track used digits along runs in one house. Both defer the extra work until an ordinary filter has run repeatedly.

| Puzzle | Sparse filter only, visits | With additional filters, visits | Search time before → after (ms) |
| --- | ---: | ---: | ---: |
| `RapTaXSMa-w` | 2,174,802 | 1,607 | 245,145 → 146 |
| `nASawD3elfg` | 526,676 | 2,629 | 88,797 → 373 |
| `V3up9tMESq4` | 82,110 | 3,384 | 10,811 → 519 |
| `52BxMj5Y-PU` | 46,022 | 984 | 2,806 → 173 |
| `8e8NrFkUqT8` | 320,617 | 68,840 | 281,792 → 1,724 |

These are selected individual unedited searches in the audit worker, starting after construction and reference checks. The trials ran under different loads on the same machine. Visit counts are more directly comparable than elapsed times.

The last puzzle gives 32 alternatives over 23 cages. [Segment counts](src/segment-counts.ts) first checks every distinct two- or three-digit word for order independence and proves which totals and counts the programs accept. During search, if five cages must supply a set of totals and only five can, none of those five can supply another total. The filter combines the surviving possibilities across alternatives. If a proof fails, the solver uses the original machines.

## Short rules and shared houses · January 1, 2027

For the [57 new matches](AUDIT.md#progress-since-the-baseline) after `e533a40`, removing alternating clues left four timeouts for Pencilshire and seven for ISS. Each missed a different contradiction. All completed candidate counts agreed.

| True Candidates, cap 8 | Both completed | Pencilshire p50 / p95 (ms) | ISS p50 / p95 (ms) |
| --- | ---: | ---: | ---: |
| Clues removed, multiple answers | 49 | 8.124 / 54.923 | 24.175 / 712.255 |
| Wrong given surviving initial propagation | 50 | 0.862 / 29.824 | 0.548 / 45.193 |

Use `57 1000 remove 8` and `57 1000 contradict 8` with the pinned mappings filtered to the gains. Five had no suitable wrong given. Each pair uses one warm-up, then the median of three timed runs per solver on Node 24.22.2, Apple M6. Percentiles exclude incomplete pairs. These figures cover solver calls, excluding parsing, translation, worker startup and UI. System load varied. On a ten-second retry, the wrong given on `g12UqQ1xr8s` took 1,244 ms here and 14 ms for ISS. On `McXQrQJDhbw` it took 9 ms here and 1,840 ms for ISS.

Two deterministic clues or sets of alternatives reading the same distinct house can share a permutation table. After 64 calls, compile at most 20,000 paths within a budget of 400,000 digit trials. If either bound is exceeded, discard all partial support and keep both original filters. The unedited `_RCOHjBVHt4` finished in 64–70 ms in three uniqueness trials. With the shared table disabled, both Pencilshire and ISS exceeded a two-second guard. Two other puzzles with similar alternatives (`_rdj5HnuYNU` and `UAtPf7RtstY`) took 5–9 ms here in either configuration. The three-puzzle comparison ran alongside an audit.

## Repeated machine inputs · January 1, 2027

On the [38 new matches](AUDIT.md#progress-since-the-baseline) after `3d7a3d7`, removing alternating clues left Pencilshire with four timeouts and ISS with 15. Both missed one wrong given, on different puzzles. On the paired completions Pencilshire was faster for open boards and ISS for wrong givens.

| True Candidates, cap 8 | Both completed | Pencilshire p50 / p95 (ms) | ISS p50 / p95 (ms) |
| --- | ---: | ---: | ---: |
| Clues removed, multiple answers | 23 | 15.777 / 64.040 | 45.442 / 450.945 |
| Wrong given surviving initial propagation | 33 | 3.775 / 378.197 | 1.387 / 164.961 |

Filter the pinned mappings to the new matches and run `tests/iss/benchmark.mjs` with arguments `38 1000 remove 8` and `38 1000 contradict 8` after the three paths. Node 24.22.2 on Apple M6, one warm-up and three timed runs per solver with alternating order. The table uses per-puzzle medians and includes only exact agreements. No paired result disagreed. Three puzzles had no suitable wrong given. The corpus audit was also running, so treat these as loaded measurements. They exclude the UI and worker startup.

For removals both missed `Yy_haMUr8UE`, `5CafO_kB4ko`, `mdUwtplIyoY` and `nJmG4OT72as`. With a wrong given, `aHnrlAzGLnY` took Pencilshire 4.32 s and ISS 0.63 s on a 10 s retry. ISS exceeded that retry on `mdUwtplIyoY`. A timeout leaves the remaining candidates unproved.

Two mechanisms made a material difference in local probes.

- The double pass over a house in `L7KTfeKsxS4` missed a 10 s check with independent visit support. Delay building an exact permutation table until 64 filter calls. Abandon the build on either the path limit or the work budget. With the table a fresh search finished in about 100 ms and 65 visits. Both edits finished under one second.
- The 544-position walk in `mdUwtplIyoY` splits into independent windows because every dot points to a single state. Scheduling the windows separately took 33.5 s to prove uniqueness. Reusing the forbidden-tuple tables on eligible windows cut it to 2.1 s with the same 75,702 search nodes. The open edit remains expensive.

## Signed sums · December 31, 2026

Run `node tests/bench-signed-sums.mjs` after a build. These p50 / p95 times in milliseconds include engine setup on Apple M6 with Node 24.22.2, three warm-ups and 20 timed passes. The editor also has worker messaging, a 90 ms debounce for live preview and rendering.

| Draft | Operation | p50 | p95 |
| --- | --- | ---: | ---: |
| Overlapping sums, four answers | True Candidates, cap 8 | 0.09 | 0.13 |
| Overlapping sums, unique | True Candidates, cap 8 | 0.05 | 0.10 |
| Overlapping sums, impossible | True Candidates, cap 8 | 0.05 | 0.06 |
| Overlapping sums, clue lifted | Find all eight totals | 0.06 | 0.09 |
| Empty 9×9, 80 overlapping cells cancel | Count to 100 | 0.27 | 0.38 |
| Empty 9×9, row total 44 | True Candidates, cap 8 | 0.05 | 0.05 |

At `92c1a83` the linked checks `sum(A) - sum(B) == 7` on the grid minus all but the first cell and `sum(A) == 44` on the first row both exceeded a 500-node budget. The compiled checks took 241 nodes to find 100 answers and zero nodes to reject the contradiction. In 60 alternating timed passes with cap eight, ordinary partial Sudoku returned identical candidate counts and a 1.251 ms median in both revisions. The unique, wrong-given and Star Battle controls also returned identical results.

Keep the existing equal-segment filter when cancellation leaves two nonempty, nonrepeating segments. Routing these through the general signed filter caused `3HJ4OrTDMKk` to miss a five-minute comparison deadline. Restoring the specialized filter allowed Sudoform to complete the search in 13 nodes. ISS enumeration and translation take additional time.

For a setting comparison, filter the pinned index to the [106 new matches](AUDIT.md#progress-since-the-baseline) since `92c1a83`. Run `tests/iss/benchmark.mjs` on that subset with sample size 106, 1,000 ms per trial, edit `remove` or `contradict` and cap 8. Alternate solver order, warm up once, then take each puzzle's median of three timed runs. The following times summarize only the edits completed by both solvers. Their candidate count arrays agreed on all of them.

| Edit | Compared | Sudoform p50 / p90 (ms) | ISS p50 / p90 (ms) |
| --- | ---: | ---: | ---: |
| Remove alternating clues, multiple answers | 79 | 6.875 / 106.060 | 28.833 / 481.488 |
| Remove alternating clues, unique | 1 | 3.089 / 3.089 | 4.658 / 4.658 |
| Wrong given surviving initial propagation | 97 | 0.618 / 14.140 | 0.479 / 3.544 |

On removals, Sudoform missed six deadlines and ISS missed 24, with four in common. Sudoform missed `rG-5k6-HfVU`, `kkHNFAFyAJ8`, `cd5HG7iDLEA`, `h-O1WkcKjIY.1`, `zmEdcakSlUs` and `y9CafAeTzpE`. The wrong-given trials had seven puzzles without an eligible edit. ISS finished all 99 applicable cases. Sudoform missed `cd5HG7iDLEA` and `zmEdcakSlUs`. The edited sample measures just this set of newly supported puzzles. The full audit compares unedited solution sets with retries.

## Connected values · December 31, 2026

Run `node tests/bench-connected.mjs` after a build. On Apple M6 with Node 24.22.2, three warm-ups and 20 timed iterations, the 4×4 shading and route example took **0.10 / 0.20 ms** at p50 / p95 for full-answer True Candidates with cap eight. Counting by shading took 0.24 / 0.50 ms and by route 0.08 / 0.09 ms. The contradictory five-light-cell draft took 0.05 / 0.06 ms for full answers. These include compilation and exclude worker messaging, debounce and rendering.

On otherwise empty grids with connected odd digits, the 6×6 contradiction took 6.15 / 6.33 ms. Counting to 100 on 8×8 and 9×9 took 6.48 / 6.57 and 0.65 / 0.73 ms. The 6×6 and 8×8 searches used 1,476 and 1,234 nodes after enabling delayed membership splits and house quotas. Both exceeded a 20,000-node test budget without the optimization. Delaying the split also kept the original `1uhHWuOh6tE` at 390 nodes. The ordinary partial Sudoku control kept the same 1.22 ms median for cap-eight candidates as `e43e2da`, with identical results across 60 timed passes.

On the seven [new matches](AUDIT.md#progress-since-the-baseline), the alternating removal benchmark retained connectivity in four drafts. At cap eight and a 3.2 s budget, Sudoform missed one deadline, down from three before the search change. ISS missed five. Both solvers completed and agreed on two edits. The others lack a joint comparison at that budget. A separate Sudoform run took **24.3 s** on the edited `1uhHWuOh6tE`. Finding 100 solutions quickly does not guarantee fast candidate proofs. Both solvers agreed on the six wrong-given contradictions. The seventh puzzle had no qualifying wrong given.

## True Candidates while setting · December 31, 2026

At a cap of eight solutions per cell and digit, Sudoform took **8.0 ms at the median and 97.5 ms at p90** on clue removals that both engines finished. ISS took 38.6 and 895.2 ms. For a wrong given, **ISS was faster** at 0.6 and 3.3 ms versus 0.8 and 8.4 ms after the final OR optimization. A complete answer includes the entire board and every capped frequency. The first update can arrive much sooner.

### Clue removals and wrong givens in Node

The [pinned index and ISS checkouts](README.md#comparing-with-interactive-sudoku-solver) supplied 4,271 translated removals and 3,539 wrong givens. The [edit procedure](#variant-edits-against-iss) leaves global negative rules active. Removing a dot can ban a previously required pair. At cap eight, the 4,200 jointly completed removals included 4,160 puzzles with multiple solutions, 27 unique puzzles and 13 contradictions. The wrong givens are deliberately difficult for Sudoform in one respect. They pass its initial propagation.

Each row shows nearest-rank **p50 / p90 / p99 in milliseconds** on joint completions. The last two columns count requests that hit the 30-second limit across the entire row. Both engines can time out on the same request.

| Edit | Cap | Both finished | ISS (ms) | Sudoform (ms) | ISS timeouts | Sudoform timeouts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Remove | 1 | 4,199 | 31.7 / 911.7 / 13,215 | 5.6 / 65.4 / 1,308 | 71 | 8 |
| Remove | 2 | 4,204 | 34.4 / 934.2 / 13,209 | 6.2 / 72.7 / 1,260 | 66 | 8 |
| Remove | 8 | 4,200 | 38.6 / 895.2 / 12,391 | 8.0 / 97.5 / 1,844 | 70 | 10 |
| Remove | 32 | 4,184 | 89.9 / 1,328 / 15,051 | 13.3 / 151.2 / 3,166 | 84 | 15 |
| Remove | 100 | 4,186 | 178.6 / 1,612 / 15,442 | 26.6 / 251.5 / 5,799 | 79 | 21 |
| Wrong given | 8 | 3,539 | 0.6 / 3.3 / 91.1 | 0.8 / 10.0 / 419.0 | 0 | 0 |

All **24,512** joint results matched on candidate masks and capped counts. Sudoform alone finished 320 requests, ISS alone finished 12, and 50 timed out in both. This makes 62 Sudoform timeouts and 370 ISS timeouts across 24,894 calls per engine. Separate passes used the same Apple M6 Mac mini under concurrent load with Node 24.22.2, one measurement per request, workers reused until timeout, fresh solvers, setup included and input translation excluded. Sudoform used `5a310c6` with live check and preview callbacks. Subsequent releases through `2bb1842` changed marker suggestions, examples and One Up. The 400-puzzle benchmark farther down uses repeated trials and shorter limits.

Against `7b5b01d` on the same inputs, Sudoform finished 77 more requests and lost none. All 24,755 paired results matched. Cap 100 accounts for 44 of those gains. On the 4,206 paired cap-100 edits, p90 fell from 753 to 242 ms and p99 from 13.2 to 3.8 seconds. Wrong-given p90 rose from 8.5 to 10.0 ms. On 340 selected contradictions, increasing the failure-history decay interval from 16 to 32, 64, 256 and 1,024 gave 6, 7, 11 and 13 timeouts respectively at 4.8 seconds, versus four at 16. The shorter interval remains in use.

### First feedback and final counts in the browser

At cap eight on **all 4,271 removals**, 4,208 edits returned a first update within 50 ms on every trial and 3,904 returned complete counts within 100 ms on every trial. The earlier build managed 4,153 and 3,836. On **all 3,539 wrong givens**, the corresponding numbers were 3,444 and 3,476, up from 3,432 and 3,468. This comparison preceded the final OR optimization below.

Chromium 156 alternated the earlier build `bb3f096` with the indicated updated build. The center cell was selected, live solution checking and previews were on, and reuse across edits was off. Times run from posting a request to receiving a worker response, including message transport and excluding screen painting. A first update is the first preview or the final result, whichever arrives first.

The table shows **earlier → updated**, in milliseconds for the three timing columns. Cap eight used the median of three trials per edit. The other caps used one trial. Percentiles include only edits that finished every trial in both builds. The final column counts edits hitting the two-second limit at least once in each respective build.

| Edit | Cap | Updated build | Paired edits | First p90 | Final p90 | Final p99 | Timeouts |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Remove | 1 | `5a310c6` | 4,197 | 25.0 → 24.6 | 52.7 → 45.5 | 733 → 547 | 70 → 38 |
| Remove | 2 | `2079abf` | 4,198 | 25.1 → 24.7 | 62.0 → 52.8 | 897 → 647 | 72 → 38 |
| Remove | 8 | `2bb1842` | 4,184 | 24.8 → 24.5 | 76.0 → 59.8 | 1,096 → 756 | 83 → 51 |
| Remove | 32 | `5a310c6` | 4,145 | 24.9 → 24.7 | 123 → 88.0 | 1,200 → 780 | 121 → 76 |
| Remove | 100 | `2079abf` | 3,984 | 25.4 → 24.6 | 271 → 98.8 | 1,507 → 591 | 285 → 128 |
| Wrong given | 1 | `5a310c6` | 3,528 | 7.1 → 7.1 | 7.1 → 7.1 | 187 → 146 | 11 → 8 |
| Wrong given | 2 | `2079abf` | 3,528 | 6.9 → 6.7 | 6.9 → 6.7 | 184 → 145 | 11 → 8 |
| Wrong given | 8 | `2bb1842` | 3,528 | 5.5 → 5.5 | 5.5 → 5.5 | 166 → 144 | 11 → 8 |
| Wrong given | 32 | `5a310c6` | 3,525 | 7.1 → 7.3 | 7.1 → 7.3 | 170 → 156 | 12 → 10 |
| Wrong given | 100 | `2079abf` | 3,529 | 5.7 → 5.7 | 5.7 → 5.7 | 172 → 142 | 10 → 8 |

Of 54,670 trial pairs, 53,779 completed on both sides. Every such pair agreed on all candidate masks and counts, including individual trials of edits with a timeout on a different trial. Each preview kept every previously confirmed digit and never reintroduced a removed one. At cap eight, five removals and eight wrong givens still had at least one trial with no feedback within two seconds.

### Rejecting contradictions in wide OR rules

At `fa19643` True Candidates can test whole alternatives before committing to more digits. The check applies to a digit grid through order nine when an inclusive OR covers at least twice the grid width, has three to six AND branches and contains another OR inside at least one branch. First try 16 ordinary visits. If that leaves the answer undecided, allow each alternative up to 4,096 visits with the current root and all the other rules. Only reject the puzzle if every alternative is proven impossible. A witness or any unfinished branch returns to the ordinary count. Adding branch counts would double-count answers that satisfy two alternatives.

On a rerun of **all 3,539 wrong givens** the entire paired result set matched ISS again. Sudoform's median stayed at 0.8 ms, p90 fell from 10.0 to 8.4 ms, p99 from 419 to 308 ms and the maximum from 26.6 to 12.0 seconds. The slowest remaining case was `uftEW4Gql6k`, with thermometers and little killers. ISS finished its slowest wrong given in 1.9 seconds. Concurrent load affects these separate Node passes.

A controlled Chromium comparison alternated `2bb1842` and `fa19643` at cap eight. A selection of 13 edits included two controls with only two branches. Over five trials each the old build hit the two-second guard ten times, the new build zero. One open edit, `karqnaEgnLw`, rose from 8.2 to 16.0 ms. Another, `WFZ6AMTXUJk`, fell from 264.4 to 74.8 ms. Three more trials of seven contradictions with a 45-second guard gave the following medians. All 21 completed pairs matched.

| Wrong given | Before | After |
| --- | ---: | ---: |
| `nWkwlOANDPk` | 14,174 ms | 354 ms |
| `mgvBfTFgNMM` | 3,394 ms | 68 ms |

Unrestricted branch selection proved risky. In an exploratory Node search on the first example, splitting one OR took 337 ms and a different one took 116 seconds. The unsplit control took 20 seconds. For correctness, 5,000 generated 4×4 puzzles were checked against direct filtering of all 288 classic grids. The 1,944 impossible, 152 unique and 2,904 multiple-solution cases matched on every mask and frequency at caps 1, 8 and 100.

### Checking the slow results

The original timing totals above stay fixed. These checks used longer limits or different strategies.

- A high-cap result determines every lower cap by clipping each frequency. Of the 22 removals that timed out for Sudoform at any cap, 14 finished at cap 100 within 420 seconds, filling in 28 missing results. ISS corroborated 25 directly. For the remaining three we checked complete solutions and separately queried ISS for missing or infrequent digits.
- Of six particularly slow cap-one edits retried with 680 seconds each, only the anti-knight jigsaw `Wu9SZYuZY7w` finished. It needed 187 seconds. ISS verified 85 grids covering the 727 possible cell–digit pairs and rejected the other two. On `YckVr1GDrj4` the last preview still had 310 unsettled pairs. A preview must keep such pairs undecided.
- Longer ISS runs confirmed another 52 Sudoform results. For two cases too slow to compare directly, [full digit placement traversals](#matching-a-digit-at-a-distance) checked all five caps. For six other indexed edits including the extra cap-100 checks, ISS validated 14,221 complete witness grids, 330 excluded cell–digit pairs and seven positive frequencies below the cap. Two index entries led to the same edited layout.
- On 1,440 generated mixed-edge puzzles including 197 contradictions, all 7,200 comparisons across five caps matched `7b5b01d` after extending slow reference calls and clipping higher counts where needed.
- The [allocation replay](#allocation-replay) at `fa19643` on the original 17 timeouts matched every result under the 100,000-visit limit. The maximum was 16,631 visits. V8 reported no collections during the measured calls and 401,704 bytes across them including API and measurement overhead. This does not establish zero allocation.

### One Up wall maps

**Map first walls** checks compatible pairs of walls. At `d94993c` a single map can reuse counts when the entire incidence pattern of across and down runs matches, including allowed digits at each crossing. Additional rules and active private intentions disable that shortcut. The worker sends intermediate maps at most once every 64 ms and always sends the final result.

At `2bb1842` a run of length L must have exactly max(0, L − d + 1) cells with digits at least d. An augmenting path algorithm fills those quotas for across and down runs simultaneously. Crossings outside alternating cycles cannot change sides, which can narrow their digits or prove a contradiction. Wall trials defer this work until 512 search visits so easy edits stay cheap.

Medians of five trials after warm-up, alternating versions. Node measured the map computation. Chromium measured a click in the standalone build through two animation frames after the finished label. The 390-pixel viewport used touch emulation on the Mac.

| Map | Pairs tested | Node, `32b49ca` → `2bb1842` | Chromium 1400 px | Chromium 390 px |
| --- | ---: | ---: | ---: | ---: |
| Empty 9×9 | 1,296 | 158.4 → 6.6 ms | 165.4 → 47.4 ms | 165.9 → 51.3 ms |
| Empty 16×16 | 7,424 | 3,975.1 → 59.6 ms | 3,382.0 → 97.9 ms | 3,382.7 → 98.5 ms |
| Six walls, 16×16 | 5,306 | 2,528.7 → 139.9 ms | — | — |

All 16,777,216 possible 4×4 wall layouts agreed with independently enumerated answers. Of these, 64,785 were solvable and 44,293 were unique. The edit checks covered every single-wall repair or starting pair map, then 262,146 sampled nearest-repair queries with and without existing walls pinned. Across 1,440 larger generated drafts and 63,039 displayed options, the new pruning resolved seven of ten previously pending previews without losing any completed results. **Finish check** resolved the other three. A separate 5,400-case comparison with general search included 3,475 contradictions, 1,449 multiple solutions and 476 unique puzzles.

```sh
npm run build
node tests/bench-one-up.mjs /path/to/previous/dist
node tests/one-up-exhaustive.mjs --edits --nearby
```

## Live setting with True Candidates

Start with open grids and contradictions. The setting benchmark builds the ten Ripple Effect clues one at a time on an empty grid, then adds givens until two solutions remain. It checks that each of those 25 states has multiple answers. Five more states have zero answers, including four contradictions that require search. This is a reproducible edit sequence on one variant plus classic contradictions. It does not represent the distribution of all setter workloads.

```sh
npm run build
node tests/bench-setting.mjs --details
node tests/bench-setting.mjs --hard --live --placements
```

### Equal segments in variants

Two outliers illustrate the difference between checking an individual clue and using its relationship with neighboring constraints. The figures below are local Node measurements on selected puzzles with other jobs running.

- In `VSxRlTqUUaM` each digit used on 27 circles appears as many times as its value. Two equal segments, one consisting of the circles, cover all but one cell. For a set of circled digits, the digits sum to 27 and their squares sum to one segment total. The only possibility is 1² + 2² + 7² + 8² + 9² = 199, leaving 405 − 398 = 7. The solver recognizes the actual counter transitions, checks the house cover and also explains this as a logical move. This original puzzle previously exceeded 1,800 seconds. With the deduction it took 13 search visits and about 11 ms. The unique solution agrees with ISS.
- The open edit of `3HJ4OrTDMKk` requires at least three of nine regions to satisfy sets of equalities. The earlier search exceeded 900 seconds at cap 8. A table of viable permutations reduced that to about 17 seconds. Trying a cell value shared by all permutations of an individual branch, followed by the complementary choice, cut this further. The three-run medians including setup were 63, 63, 57, 87 and 201 ms at caps 1, 2, 8, 32 and 100. An independent decomposition forced each pattern center to 5, ruled out the 78 arrangements that repeat a center digit in a row or column and counted the six remaining disjoint cases separately. It matched every candidate frequency at all five caps.

The threshold shortcut applies only to disjoint branches with a lower bound. If the number of viable branches equals that bound, all of them are required. If there is one spare, no single branch is required. Overlaps and upper bounds retain the general counting filter. Compiling an equal-sum conjunction requires an enabled house and falls back after 100,000 nodes or 128 accepted arrangements. The candidate split changes only search order.

### Returning to expensive candidates

In a partially set puzzle one tentative digit can lead to a long search even when thousands of other completions are easy. After the shared search, give each probe a short turn. A witness found while checking a different cell can help finish it. Return to any unfinished digits with a different deterministic order. A budget hit never eliminates a candidate. The final pass has no visit limit. A completed proof counts the answers in that pass alone. Previews use distinct answers seen across passes.

At cap 1 a single witness settles every digit it contains. Try 256, 512, 1,024, 2,048 and 4,096 visits before the unrestricted pass. At higher caps use 256, 1,024 and 4,096. On 353 open edits selected for slow cap-one searches plus random controls, doubling the budget reduced 30-second timeouts from 11 to eight. All 342 paired finishes matched. Continuing to quadruple it for two extra passes caused a new timeout and recovered only two. This trial preceded the mixed pair optimization.

The pool stores eight digit indexes per 32-bit word, compares the full key on a hash hit and omits internal sum slots. Space for 1,024, 4,096 and 16,384 answers on a 9×9 board is 48, 192 and 768 KiB respectively for keys and hash slots, plus 44 bytes of reusable scratch. The two larger sizes apply to shared searches at caps 17–48 and 49–128.

A selected sample of 205 open edits at cap 100 includes fast controls, slow edits and timeouts. In one Node pass the median fell from 406 ms at 7b5b01d to 117 ms with retries and the packed pool. The 90th percentile went from 9,475 to 2,348 ms. Twenty edits exceeded 12 seconds before and five after. At 30 seconds the numbers were five and two. All 200 jointly completed count arrays agreed. The same retry experiment with uncompressed 16,384-answer storage took 109 ms at the median and 2,215 ms at the 90th percentile. The smaller representation saves about 1.84 MiB per high-cap request.

### Pair clues that use digit groups

Some custom edges use only parity or residues. Group digits only when their rows and columns agree in every custom edge table, including directional ones. Each full distinct house needs as many cells from a group as the group has digits. A group split tries the first available group and then its complement. The original constraints still see every digit.

On boards through order nine, try this ordering for dense networks with two or three groups, a same-group relation and at least one other relation. Enable house quotas after finding three solutions and delay the first split until 64 failed branches. Applying the ordering indiscriminately made a previously easy contradiction in `d7BhfgTXQrc` exceed 30 seconds. With the guards it took 6 ms.

In one Node worker run, 75 open edits at caps 1, 2, 8, 32 and 100 plus 81 contradictions at cap 8 all finished inside 30 seconds. The 442 paired completions with ISS and 454 with 7b5b01d agreed on every mask and frequency. The open `ika9jUPtyRA` edit at cap 8 took 6.7 seconds at 7b5b01d, 19 seconds with retries alone and 80 ms with group splits. Across all five caps it now took 54–138 ms. The open `uc9joXnUbjY` edit took 1.5–5.7 seconds.

An independent check fixed the first row to 123456 and enumerated all 39,168 standard 6×6 completions with 2×3 boxes. Filtering that list by 2,000 generated edge networks gave 1,926 multi-solution states and 74 contradictions. The ten thousand results at the same five caps agreed with the filtered counts, including when reusing an engine across caps.

### Matching a digit at a distance

For a rule like “this digit has an equal neighbor a knight's move away,” a complete placement of that digit settles the rule. Nested AND and OR branches may also allow or forbid the match based on the digit. On a grid with full rows and columns, build a list of placements per digit, enforce extra distinct groups and cover the board with disjoint placements. A cell reachable by just one remaining digit must be covered by that digit. Probes reuse the placement lists and per-depth work arrays.

This applies to digit-only True Candidates at orders 4 through 9 and caps through 128. It requires at least twice the order in different marked cells. Other rules, missing row or column uniqueness and lists exceeding 36,000 placements in total use the ordinary search. The initial version at e0022c8 used a larger answer pool only on this path. The later packed pool also benefits ordinary digit probes.

Two open edits exceeded 30 seconds at all five caps with the ordinary solver. Extended cap-8 runs at 7b5b01d took 2,589 and 1,635 seconds respectively and matched the counts from e0022c8. Times below are medians of three Node worker calls in milliseconds, including setup under concurrent load. Separate full traversals completed all 15,696 and 877,534 answers respectively. Their histograms matched every capped frequency. The full traversals used the same placement generator. An additional check verified each of the first 200,000 answers or the entire smaller set against the original rules and checked for duplicates.

| Edited puzzle | Cap 1 | Cap 2 | Cap 8 | Cap 32 | Cap 100 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `-iNGf1PJaUA` | 2,162 | 1,992 | 2,344 | 3,275 | 6,603 |
| `gjg2yl-cTGM` | 663 | 481 | 847 | 2,014 | 3,641 |

Run `node tests/digit-cover-exhaustive.mjs` after building. It independently enumerates all 576 Latin squares of order four and checks every arrangement of conditional knight clues with three house configurations. The 196,608 comparisons include 712 feasible boards and 195,896 contradictions.

### Restoring answers under negative rules

After building, run the integration check with the same trusted checkouts used for the ISS comparison.

```sh
node tests/iss/marker-edits.mjs /path/to/iss-sudoku-index /path/to/Interactive-Sudoku-Solver
```

The December 25 index included 50 validated, unique puzzles tagged StrictXV or StrictKropki. After the same alternating clue removal as the setting benchmark, 45 puzzles were supported. Five could not be translated. Thirteen of the 45 drafts had no answers. The global negatives remained in force.

- On each erased marker edge that was now blank, try both marker types. All 390 comparisons matched ISS. Five changes preserved an exact positive solution count while replacing every answer. On the 13 impossible drafts none of the 252 single additions on these edges restored a solution.
- **Complete dots** and **Complete XV** at `2079abf` found a working set on all 13 broken drafts. Eleven had a unique repair among the suggestions. Each proposal can also include marks elsewhere on the board. This experiment does not establish the smallest repair.
- Across the 45 drafts, ISS verified 514 proposed sets. Of these, 280 had a unique answer. All 505 counts through eight had identical complete answer sets. For the remaining nine the solvers agreed on more than eight answers and ISS independently accepted the proposed example with every digit fixed.

### Tapa shading

Run `node tests/bench-tapa.mjs 8` after building. The fixed seed makes 12,096 standalone drafts at orders 6, 8, 9, 10, 12, 14 and 16. It grows a connected shading while excluding solid dark squares, reveals six fractions of its clues and tries replacing a single number group for each draft. There are 7,876 multi-solution, 3,937 impossible and 283 unique drafts. A replacement can still be solvable. One timed pass per cap in Node 24.22.2 on Apple M6 included engine construction with other validation jobs active.

| Per-state cap | Multiple median / p90 ms | Impossible median / p90 ms | Unique median / p90 ms | Worst ms |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.96 / 9.44 | 0.07 / 0.16 | 0.06 / 0.11 | 54.31 |
| 8 | 2.02 / 12.61 | 0.07 / 0.16 | 0.05 / 0.11 | 160.31 |
| 32 | 3.12 / 17.64 | 0.07 / 0.17 | 0.05 / 0.12 | 200.53 |
| 100 | 16.95 / 58.78 | 0.08 / 0.17 | 0.05 / 0.13 | 371.38 |

A separate cap-8 worker run found ten two-second timeouts with static variable ordering, all on order 16. Giving previously failed shading branches priority in the next search removed all ten. The other 12,086 cases agreed on all masks and capped frequencies. This priority applies only to standalone Tapa and leaves partitioning independent of search history.

Run `node tests/tapa-exhaustive.mjs` to check all 150,903 combinations of a label and a partial neighborhood against explicit patterns. A second check constructs the 3,755 valid 4×4 shadings without using the solver, then tests 104,001 clue edits against that set, including 2,882 repairs.

### Simple Loop block edits

To test forced and optional steps, start at orders 6, 8, 9 and 10, blocking the first corner on the odd board. Add seven feasible pairs of blocks at each order. After each pair, toggle one cell for a contradictory draft. At caps 1, 8 and 32 this yielded 96 feasible tests and 84 contradictions. The frontier counter and the general route search ran in fresh Node workers. Times exclude worker startup and rendering.

| Order | General median ms on completed feasible cases | Frontier median ms on all feasible cases | Frontier maximum ms on all cases |
| --- | ---: | ---: | ---: |
| 6 | 4.15 | 0.72 | 1.54 |
| 8 | 9.28 | 0.99 | 8.45 |
| 9 | 28.83 | 1.80 | 11.67 |
| 10 | 2,569.52 | 7.04 | 38.19 |

177 comparisons agreed on every state and capped frequency. The general solver hit its 300-second guard at all three caps on a 10×10 with r4c1, r5c8, r6c4 and r7c3 blocked. Rotating that board by 180 degrees and mapping every cell and edge back gave matching results at all three caps in under 400 ms each. Search order has an outsized effect on the general engine. The frontier counter processed the original orientation in under 10 ms at all three caps.

For an independent check use `node tests/simple-loop-exhaustive.mjs` after building. Direct enumeration of small cycles checked 2,437,752 block toggles and 6,128,440 cell or step states.

### Masyu and Slitherlink

Run `node tests/loop-bench.mjs` after building. The benchmark grows an outline, derives pearl or number clues and tests the drawing, a version with fewer clues and a changed clue. The count test stops at two solutions or 3,000 visits per board. The separate candidate pass alternates caps 1 and 8 and checks that the known outline survives when all the clues agree with it.

On Node 24.22.2, the 108 count cases went from 72,474 visits and 20 budget stops at 8d22c18 to 1,916 visits with every case finished. Elapsed time fell from 687 to 98 ms in that run. The 12×12 Slitherlink candidate batch took 296 ms. These are local measurements with other work running. They include setup and exclude worker startup and drawing.

The loop engine checks whether the partial paths can still meet. For single planar loops, an edge separates an inside face from an outside face. Blank edges preserve the side. The solver propagates those relationships through counts and white pearls, keeping cutouts in the geometry. These temporary relationships never change the answer count. Probes reuse complete edge assignments through cap 128.

### Star Battle region edits

The worker can reuse a single index of star placements across a series of changes to clues, shapes and intentions. It counts occupancy for 32 layouts in parallel. It supports standalone orders up to 10, the minimum feasible width of four times the quota, and three stars on order 13. Narrower grids fail immediately. Larger searches, hybrids and linked clues use the general solver.

In a development run, both counters agreed on all masks and capped frequencies for 448 generated positions at cap 8. Each run used one Node worker with one query per edit. The medians include the first query for each configuration. Timing excludes message delivery, worker startup and rendering.

| Grid | Stars | Queries | General median ms | Indexed median ms | Indexed maximum ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 10×10 | 1 | 16 | 11.67 | 6.68 | 67.6 |
| 10×10 | 2 | 16 | 38.82 | 0.74 | 62.0 |
| 13×13 | 3 | 16 | 2,486.42 | 0.61 | 155.8 |

The initial index build can cost more than a single general search. The largest supported set holds 479,306 placements on a 10×10 with one star. Changing order or quota invalidates the cache.

After building, run `node tests/star-regions-exhaustive.mjs` to check 62,741 connected partitions of the 4×4 grid and 2,017,712 individual edits. The check compares shared, lost and gained layouts, including 107,328 repairs. It also tests 1,040 equal-size swaps in Sudoku hybrids.

The general search now checks neighboring lines together. It looks up which positions can still hold stars at maximum density and compares room capacity before and after excluding a neighborhood. It caches room masks through 32 cells. Larger rooms retain the ordinary quota check. Standalone multi-star searches finish a strip before moving across the board.

Run `node tests/star-bench.mjs 50000` after building to exercise up to 50,000 visits per case with a two-solution cutoff. The 126 generated boards span orders 9–16, including a mix of untouched regions, partial marks and restricted rooms. In one Node 24.22.2 comparison with f8b1048, unfinished boards fell from 41 to 10 and visits fell from 2,307,720 to 587,692. Total time increased from 6.50 to 6.69 seconds. The extra work at each node can make visit-limited searches slower. The 42 restricted rooms all failed before branching. This measures general search, separate from the index above.

### Whole-grid placement scans

A scan asks where a new clue will fit and how many solutions will remain. For the three-cell arrow, the bulb and both shaft cells can each connect diagonally. The scanner scores 3,328 ordered paths on a 9×9 grid.

The following paired run compared the prior editor at 0152436 and the placement algorithm in 59913c0. The measurement build preceded the final variable cleanup. Each side ran in a fresh Node 24.22.2 worker on the same Apple M6 with other benchmarks running. Runs alternated order. Times include setup and scoring, exclude worker startup and rendering, and give the median of five runs after one warm-up.

| Three-cell arrow, cap 100 | Prior ms | Shared answers ms | Valid paths |
| --- | ---: | ---: | ---: |
| Blank | 1,475 | 14 | 3,328 |
| Blank with anti-knight | 16,264 | 92 | 3,328 |
| Ripple Effect clues without givens | 2,794 | 418 | 3,197 |
| Same with three private digit intentions | 3,981 | 635 | 3,158 |
| Same clues and first row given | 4,365 | 540 | 2,922 |
| Ripple Effect reduced to 50 answers | 13 | 5 | 1,110 |
| Blank with negative ratios | 14,669 | 520 | 3,328 |
| Four givens | 1,464 | 248 | 3,258 |

The comparison also included three-cell thermometers, Renbans, black dots and three-cell 10 cages. All 80 results across these eight boards and caps 8 and 100 agreed, including order, overflow flags and private goal filtering. The 86,272 paths include repeated placements across caps. The checked-in benchmark covers the blank, anti-knight, clues-only and negative ratio arrow cases.

A harder placement check used a 9×9 nonconsecutive board with r1c2 = 4, r2c1 = 6 and r3c6 = 3. Across those same five clue types and two caps, all 10,784 path results matched. The ten scans took 3,656 seconds in bb3f096 and 41.5 seconds at fe8952d. The cap-100 arrow scan alone went from 1,983 seconds to 4.09 seconds. It tried 3,328 paths and accepted 3,095. These are single runs on a deliberately sparse puzzle. The original long scans were allowed up to 45 minutes each. Several seconds for a complete scan still warrant progress feedback.

The scanner can finish a nearly exhausted search after the public 1,000-answer limit, within a second visit budget. On broader boards it samples disjoint branches and looks up short clue tuples. Renaming unused digits on a grid with a complete house can prove many distinct answers from one. Overlapping samples never add together. The solver separately checks unresolved placements and any change that can relax a rule. Private intentions require a concrete witness satisfying every goal together.

### Area totals and adjacent segment sums

For an OR or threshold comparing several totals on the same cells, evaluate the number of matching branches at each possible total. Repeated branches still count. Subtract complete houses and derive bounds on one or two uncovered cells when several disjoint areas fit inside one or two houses. For example, four disjoint areas that each sum to 16 or 24 leave two cells in a pair of 9×9 rows. The two cells must total 2, 10 or 18. When they see each other, only 10 works.

Three open edits from the pinned ISS sample illustrate the effect at candidate cap 8. All three completed in under 150 ms with the area solver at fea88c0. The comparison used one worker, a 45-second per-run limit and the median of three completed runs. The earlier version exceeded that limit on both `9QQxjYMh0E8` and `4fGVhKyx5HQ`. The latter was checked independently by explicitly adding the two implied sum-10 pairs to the earlier engine at caps 1, 8 and 32. Across 59 open and contradictory edits with alternative totals, all 171 completed comparisons matched and the new version finished the six missing checks. The third example was `Go4KrWZuma8`.

At f39743b, consecutive totals share their possible values and overlapping windows cancel common cells. On `i9aCxaCKJoo`, entering 1 in r1c1 exposed a contradiction in a single search visit. At cap 8 the median fell from 4,709 to 1.25 ms on that edit, and from 3,813 to 197 ms with the clue removed. Both edits matched the reference candidate masks and capped counts at caps 1 and 8. These are targeted cases selected for their previous high cost.

For an OR of linked totals, 7a91bab evaluates each branch with its own house bounds, including deductions in the remainder of the affected houses. Each long sum uses one compact cover to limit the number of cells waking the whole OR. An impossible branch can then reject its other totals together.

On the open edit of `qvfBBhhCLxo`, there are 36 alternatives of six sums. These spot checks include initialization. The older build ran once per cap with an extended guard. Each new result is the median of three runs. Other tests ran concurrently. All masks and frequencies agreed, including the 653 possible candidates at cap 8. ISS took 3,491 ms at cap 8 on the same edit.

| Cap | 03b784cf ms | 7a91bab ms |
| ---: | ---: | ---: |
| 1 | 199,952 | 1,195 |
| 8 | 194,846 | 1,466 |
| 32 | 181,262 | 1,720 |

### State machines on open boards

These edits previously exceeded the 30-second guard at cap 8. Each used the same removal as the comparison below. The table shows individual spot checks during development with other experiments running. Repeated measurements use the middle run, or the slower run of two. Timings include search setup and exclude puzzle translation. Each row identifies the build that introduced the relevant change.

| Open edit | Build | Sudoform ms | ISS ms | Change |
| --- | --- | ---: | ---: | --- |
| `8zMOLRb5aYg` | fa38f52 | 96 | >30,000 | Count matches outside an area covered by three rows |
| `ObWwXbJiV_8` | e4d8adc | 110 | 66 | Remove transitions needing repeated digits in the same house |
| `bMlMnsKH4zs` | 1b13a5b | 72 | 5,651 | Split on a digit that controls many conditional clues when search stalls |
| `guBRvJk2RYY` | 95a8272 | 38,129 | 15,691 | Look up forbidden digits on short paths |
| `pJzIaZXDjkQ` | eb0d3fb | 438 | 1,546 | Compare pairs of unordered digit sets |
| `vgKt7Q0HdzI` | 03b784cf | 5,538 | 10,778 | Project alternative digit counts onto the six missing cells in two boxes |

The five completed ISS checks matched every candidate and capped frequency. For `8zMOLRb5aYg`, an independent run with the implied 9 and six odd cells made explicit agreed. One Sudoform result needed a longer run after the 30-second guard. These selected cases show specific changes. They cannot estimate the typical speed of either solver.

The compiler examines actual transitions and accepting states. For a negative rule of length three to five, it tries every word within a fixed per-solver budget. If fixing all but one position can forbid two digits in that position, it keeps the ordinary machine. Otherwise, with two or more cells open, every candidate has support in the machine. When only one position remains open, a table gives the excluded digit. For comparisons between two groups, every ordering of a set must reach the same state and each group must be independently distinct. A shared house can also forbid a digit in both groups. Projecting a count onto missing cells requires complete disjoint houses and distinct clue positions.

### Machines inside distinct groups

If a machine's entire sequence lies inside one unconditional distinct group, its accepted paths cannot reuse a digit. The compiler counts viable suffixes by state and used-digit mask. On the 512th filter call it can index up to 20,000 accepting paths. Ambiguous paths may coincide on one digit sequence. The index supplies support only, so duplicates never increase a count.

The table compares 8451d27 with the prototype for 01698c9 on 228 selected open edits and 212 contradictions involving machines. Runs alternated between separate Node workers, three attempts per edit and cap with a 30-second guard. A timeout stopped further attempts for that build on that case. Times are medians and 90th percentiles across jointly completed cases using the median time for each case.

| Edit and cap | Both complete | Timeouts before / after | Median ms before / after | p90 ms before / after |
| --- | ---: | ---: | ---: | ---: |
| Open 1 | 223 | 5 / 3 | 12.6 / 14.1 | 283 / 146 |
| Open 2 | 222 | 6 / 4 | 13.3 / 15.1 | 224 / 116 |
| Open 8 | 221 | 7 / 5 | 18.6 / 20.4 | 352 / 198 |
| Open 32 | 221 | 7 / 5 | 20.8 / 22.1 | 443 / 253 |
| Open 100 | 220 | 8 / 7 | 73.9 / 79.3 | 1,582 / 1,091 |
| Contradiction 8 | 212 | 0 / 0 | 2.44 / 2.51 | 16.2 / 15.1 |

The median increased at every cap. The slower tail improved, nine previously timed-out runs finished, and there were no new timeouts. All completed candidate results agreed. At cap 100, `38oCNZVIBYY` took about 1.4 seconds longer. The open edit of `76WIK0uMoP4` went from timing out at all five caps to 121–399 ms.

### Short paths and interchangeable digits

For a deterministic three-cell machine, fe41249 precomputes the allowed last digits for each first digit and middle mask, and the reverse lookup for the middle cell. The table includes exclusions from shared houses. It stays within a fixed memory budget and works inside alternatives. On 303 edits selected for three-cell rules, the prototype and 7a91bab agreed on all 298 cases that both completed at cap 8 within 45 seconds. Their p90 went from 95 to 57 ms. Four exceeded the limit in both. On `xY6peFT2Sw8` only the prototype finished, in 6.40 seconds. Cap 32 had a tradeoff. It recovered that same edit, but `guBRvJk2RYY` crossed the limit and `Fs8MSl6A9vo` slowed from 16 to 27 seconds. This comparison used one timed run per case.

Longer machines can ignore distinctions between certain digits. At cf98a60, digits with the same transition out of **every** state share a bit in a packed table. Four to eight cells can fit in a 16-bit address if there are few enough classes. Each output mask is expanded and intersected with the actual candidates at that position. This preserves each cell's restrictions even when two digits look identical to the clue.

On boards dominated by paths with the same partition, a full house has a quota for each class. For example, exactly five cells in a standard row must be odd. After 64 failed branches, search can choose between a class and its complement before committing to a digit. It still tries both sides. Shared filters and the enlarged board stack are allocated at setup. Digit-specific clues and mixed partitions can make early class choices expensive, so they limit when this strategy applies.

In a targeted check of 57 removals at caps 1, 8 and 32 and 69 contradictions at cap 8, all 240 finished. The prior build finished 238 within the 35-second limit and all of those matched. At cap 8, `b-MR1mLKgCk` went from 982 to 77 ms. For `js1QdPjUAFE`, the three new medians were 827, 1,061 and 1,411 ms. An extended single run before either class optimization took 68,835 ms at cap 8 and produced identical masks and counts. These figures use three trials per case with concurrent benchmarks. They exclude a separate long machine case that cannot use class branching.

In 972 generated 6×6, 8×8 and 9×9 puzzles, the initial version cut two-second timeouts from 229 to 179. The sample varied the digit partition, number of machine clues, positions, givens and extra sums. At cap 8, all 742 completed pairs agreed. Their median rose from 14.6 to 15.6 ms. In the sparsest quarter, with one path per row on average, both versions finished all 243. Five repeated trials there gave medians of 6.7 ms before and 8.7 ms with class branching. Requiring more paths than rows reduced this to 7.0 ms. The targeted results above are unaffected by the cutoff.

Conditional alternatives can also share a required digit across several possible locations. At 45a3822 the search tries these positions first after a stall. On the wrong-given edit of `E8V9Vui3Wfw`, five-run medians at caps 1, 8 and 32 fell from 1,949, 2,072 and 1,944 ms to 93, 87 and 82 ms. On removal they changed from 13, 19 and 26 ms to 19, 19 and 36 ms.

### Choosing how long to share answers

At 53b3b80 an ordinary digit board with a count cap of 2–128 can keep sharing solutions after the initial 128. If any open cell still has just one observed digit at the next witness, the search switches to individual probes. An unresolved selected cell also gets priority. Otherwise, continue for up to 768 shared answers and skip branches that cannot improve any capped count. A skipped branch disqualifies the answer list from reuse as a complete solution index, even when the counts are exact.

In a pilot on 32 open edits where every initially unsettled cell varied early, 31 finished both versions under 30 seconds at cap 8. Their median fell from 123 to 29 ms. The remaining edit took 12.1 seconds with the new strategy. In 250 controls, both versions hit five timeouts, and the 245 completed cases visited the same number of search nodes. All completed pairs agreed. The pilot used a fixed sample with no selected cell and preceded the added priority check.

### Variant edits against ISS

Use the two pinned checkouts from the [comparison instructions](README.md#comparing-with-interactive-sudoku-solver). The optional mode after the time budget changes the puzzle in both engines. Follow it with the candidate count cap (1–255, the range shared by both solvers).

```sh
for task in remove-1 remove-2 remove-8 remove-32 contradict-1 contradict-8; do
  node tests/iss/benchmark.mjs /path/to/iss-sudoku-index /path/to/Interactive-Sudoku-Solver "/tmp/$task.json" 400 2000 "${task%-*}" "${task#*-}"
done
```

- **remove** omits alternating top-level clues, starting with the first. It keeps geometry, implicit layers such as Doppelganger's outside digits, global negative rules, chess rules, disjoint groups, taxicab and nonconsecutive. The resulting grid can still be unique. The summary separates multiple, unique and empty solution sets.
- **contradict** tries an incorrect given on the original unique grid. It picks the first unrestricted cell and wrong digit in reading and numeric order that survive Sudoform's initial propagation. Results marked `no edit` had no eligible change. Both engines have to prove zero solutions.

Append an optional sample offset after the cap to exercise a different slice of the same deterministic order. For example, `5351 1500 remove 8 400` samples up to 5,351 IDs after the first 400.

For a one-puzzle contradiction replay, append the recorded `given` after the offset. Use the displayed digit, including zero on a zero-based board. This skips the selection step so two builds can check the same edit even if their initial deductions differ. A completed search that finds an answer fails the check. The runner records the chosen given even if both timed searches expire.

Preparation is untimed. A 15-second guard on setup, including finding the original solution for a wrong given, records a separate `preparation timeout`. This leaves that edit untested and does not count against either engine's timed calls. Each timed call constructs a new engine and computes the full grid. There is one warm-up and three measured trials per engine, alternating order. The runner compares every capped frequency and checks that the Sudoform masks agree with its frequencies. It fails on a discrepancy. The timing summary uses the median per position, then the median and nearest-rank p90 across matched positions. Timeouts count separately for each engine and can overlap. The report accepts these files after the original audit and the matching uniqueness benchmark. Keep the same sample size and ID order for all seven tasks.

```sh
npm run iss-report -- /tmp/iss-results.json /tmp/speed.json /tmp/remove-1.json /tmp/remove-2.json /tmp/remove-8.json /tmp/remove-32.json /tmp/contradict-1.json /tmp/contradict-8.json
```

Open `dist/iss-coverage.html?task=remove-8#speed` and choose a task or filter by an original constraint. After clue removal, choose **Multiple**, **One**, **None** or **Unresolved**. A single completed solver result can classify a timed-out pair. When both time out, the outcome is unknown. Only pairs where both completed with identical results enter the timing percentiles.

### Setter comparison on the original sample

On December 30 in Denver, Sudoform at `cc43a0f` completed more of the open grids than ISS. ISS generally proved contradictions faster. The table gives median and p90 milliseconds for matched edits on the Apple M6 Mac mini, Node 24.22.2. The host was also running other comparisons. Use the numbers to identify expensive workloads. They vary with host load and the selected positions.

| Edit and result | Matched | Sudoform median / p90 | ISS median / p90 | Sudoform timeouts | ISS timeouts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Remove clues, multiple, existence | 276 | 6.44 / 30.45 | 24.22 / 575.27 | 4 | 29 |
| Remove clues, multiple, cap 2 | 275 | 6.78 / 29.70 | 26.24 / 541.17 | 5 | 30 |
| Remove clues, multiple, cap 8 | 270 | 8.31 / 36.13 | 31.48 / 482.45 | 6 | 34 |
| Remove clues, multiple, cap 32 | 272 | 13.62 / 59.70 | 66.74 / 619.66 | 10 | 32 |
| Wrong given, none, existence | 253 | 0.72 / 4.49 | 0.62 / 2.90 | 0 | 0 |
| Wrong given, none, cap 8 | 253 | 0.74 / 4.41 | 0.62 / 3.08 | 0 | 0 |

Each task began with 400 IDs, including 93 unsupported translations. One additional matched clue-removal result was unique at each cap. Timeout columns cover the entire task, including pairs where the solution count remains unknown. At least one engine exceeded two seconds on 30, 31, 36 and 34 clue-removal pairs at caps 1, 2, 8 and 32 respectively. The wrong-given generator found no eligible edit for 54 grids.

To isolate the cost of increasing the cap, keep only the 263 multiple-solution grids where both engines completed at all four settings. At caps 1, 2, 8 and 32, median times were 6.10, 6.43, 8.10 and 13.24 ms for Sudoform and 20.03, 23.15, 30.26 and 61.77 ms for ISS. Sudoform finished within 100 ms on 255 of these grids at each of the first three settings and on 247 at cap 32.

### Additional 5,351 IDs

The larger run covered the rest of the eligible uniqueness population with a 1,500 ms limit per trial. The removal runs used two concurrent slices, each alternating solver order. Append `2676 1500 remove 8 400` and `2675 1500 remove 8 3076` to the benchmark command with separate output files. Use cap 1 for existence. For wrong givens, the corresponding arguments are `5351 1500 contradict 8 400` and `5351 1500 contradict 1 400`. Use the same pinned index and solver. Timing percentiles are computed across individual matched positions from both slices together.

| Edit and result | Matched | Sudoform median / p90 (ms) | ISS median / p90 (ms) | Sudoform timeouts | ISS timeouts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Remove clues, multiple, existence | 3,569 | 6.23 / 40.91 | 23.54 / 379.43 | 90 | 328 |
| Remove clues, multiple, cap 8 | 3,535 | 8.23 / 54.03 | 34.11 / 391.22 | 114 | 355 |
| Wrong given, none, existence | 3,263 | 0.67 / 6.31 | 0.61 / 2.97 | 26 | 6 |
| Wrong given, none, cap 8 | 3,263 | 0.70 / 6.60 | 0.63 / 3.24 | 26 | 6 |

At cap 8 Sudoform was faster in 3,251 of 3,535 matched multi-solution cases. ISS was faster on most wrong givens. No completed comparison disagreed. Each task had 1,387 unsupported inputs. Clue removal also matched 25 unique and 13 empty grids at each cap. At least one solver timed out on 357 removal pairs for existence and 391 for cap 8. For wrong givens, each run skipped 673 inputs without an eligible edit and one setup timeout, with 27 timed-out pairs.

For a separate stress test, replaying 3,286 fixed wrong givens with a 45-second budget proved all of them impossible at cap 8. The median was 0.59 ms and p90 was 7.43 ms. Twenty-three exceeded 1.5 seconds, with a maximum of 19.0 seconds. These edits were frozen at `b10ae99`, so they can differ from the wrong givens selected by the current benchmark.

### When a digit chooses a cage total

On grids through 9×9, `bb3f096` uses the distinct sum filter when a digit test and a sum must both hold and a separate, unconditional no-repeat clue covers exactly the same cells as the sum. This can disprove a choice before guessing the cage digits. A no-repeat rule inside another alternative cannot justify that deduction. Applying the stronger filter to every sum with a matching no-repeat clue slowed down some ordinary ORs.

On `3_9Em6u2zfY` with r1c1 set to 1, the cap-8 proof dropped from 85,858 to 81 visits and from 8,795 to 29 ms. Removing clues instead reduced visits from 26,407 to 5,551 and time from 917 to 201 ms. Both versions returned identical masks and counts. A second example, `loHX5ruok8I`, had unchanged visits in both modes. These are three-run medians on four fixed edits compared with `793f957`. The larger tables above retain the original measurements.

To check both examples against ISS, run the benchmark with offsets 2981 and 3724, sample size 1 and a 15,000 ms budget. Both original solutions and all ten edits matched, covering clue removal at caps 1, 2, 8 and 32 and wrong givens at cap 8. ISS still proved the first contradiction faster at 3 ms versus 33 ms in this separate run.

### Fixed edits before and after

An independent replay kept the translated puzzles from `28b3d07` fixed, including the wrong givens. This avoids changing which digit is tried when propagation improves. In one worker the earlier engine and `cc43a0f` alternated order on each pass, with one warm-up, three timed runs for removals and five for contradictions. The same two-second guard applied. Every completed pair agreed on the masks and frequencies. Times are milliseconds across matched pairs only.

| Workload | Matched | Earlier median / p90 | New median / p90 | Earlier → new timeouts |
| --- | ---: | ---: | ---: | ---: |
| Remove clues, existence | 293 of 307 | 10.03 / 80.45 | 6.69 / 40.68 | 13 → 5 |
| Remove clues, cap 8 | 288 of 307 | 15.96 / 133.71 | 8.47 / 44.84 | 18 → 6 |
| Wrong given, existence | 253 of 253 | 0.53 / 4.50 | 0.60 / 4.33 | 0 → 0 |
| Wrong given, cap 8 | 253 of 253 | 0.58 / 4.26 | 0.58 / 3.78 | 0 → 0 |

One regression materially affected total contradiction time. With a 1 in r1c1 on `E8V9Vui3Wfw`, shortening the history of failed guesses increased search from 4,381 to 43,087 visits. The cap-8 median for that edit went from 426 to 1,753 ms. Across all 253 contradictions the sum of medians rose from 1.75 to 2.54 seconds. Keeping a longer history everywhere made more hard contradictions time out in a separate experiment. Live can now finish the candidate request from its independent exhaustive proof, but the standalone candidate search still has this regression.

### Reusing solutions across candidate probes

The targeted search can revisit a grid when testing a different digit. On ordinary variant grids up to 9×9 and caps through 128, Sudoform saves up to 1,024 distinct solutions in a typed array. The hash locates a slot. An exact digit comparison detects duplicates. When the pool fills, probes continue to count their own solutions, including any they found earlier. They also establish the cap for every digit shared by all their witnesses.

A live check can report multiple solutions as soon as the third distinct board is verified. Candidate searches shorten the history of failed guesses as they move between different targets. A short shared traversal still settles contradictions, unique grids and many small solution sets in one pass.

For sparse 9×9 nonconsecutive puzzles, the engine also tries cyclic Latin squares with compatible row offsets, column offsets and digit orders. It verifies each proposed grid against the full puzzle. Only a successful assignment can contribute to a count. Unresolved digits still require search. The shortcut applies to count caps through 32. On a board with more than three fixed cells the engine skips generating these squares.

When all digits are interchangeable, fix the order in one complete house. Its n! permutations produce equal numbers of solutions. Each representative contributes (n−1)! solutions to every cell and digit. A grid without a complete house can still fix one cell and count that digit. Both methods provide the live solution status with the candidate result.

With givens, only unused labels remain interchangeable. If a complete house guarantees that all k free labels occur, a witness proves at least (k−1)! solutions per free digit in any cell containing a free label. When that covers the cap and k ≥ 3, the search reserves space for the free digits to occur in order in one house. It tests them together at each cell. The public preview always includes all equivalent labels. This shortcut only proves existence up to the cap. The worker never saves these representatives as an exhaustive solution set.

The extended `--hard` benchmark checks cap-8 histograms against ISS for nonconsecutive and anti-knight, and compares the two modes on every candidate mask. It reports first verified solution and completion separately. Zero visits on a sparse nonconsecutive grid means generated solutions settled all candidates without branching. Time includes generation and validation.

### Reusing a completed edit

Each tab keeps up to 12 completed results for undo, redo and cap changes. Keys include the whole puzzle document. A lower cap can reuse a higher one by clipping each frequency. A new edit interrupts the previous worker. Partial results never enter the cache.

Since `198701c`, the independent Live check retains both samples when there are exactly two solutions. On a digit grid an exhaustive check of zero, one or two solutions can answer True Candidates immediately. If the candidate worker is already running, the same edit can accept this proof and stop the worker. A capped answer, an incomplete list, a playtest position or a separate layout cannot take this shortcut.

A warm worker also retains one solvable parent for digit grids through 9×9. A stricter edit can filter an exhaustive solution list. If only the candidate masks are known, the next search starts with the previous eliminations and proves the new frequencies independently. A contradiction leaves the solvable parent available for the next attempt. Both caches skip documents over 65,536 serialized characters. Since `793f957`, the active request can still accept an exhaustive Live proof for the same large document without caching it.

Reusing a parent requires matching settings, unchanged earlier clues and equal or narrower given domains. Appended rules must be independent of the other markings. For example, adding a dot may exempt an edge from a negative rule. Such an edit starts a fresh search. Removing a clue or widening a domain also requires a fresh proof unless the exact document is already cached.

`--live` runs the worker message handler with each parent puzzle before each edit, checking every candidate and frequency against a fresh search. The worker measurements include engine setup and exclude transport and rendering. The table sums seven-run medians for each set of alternatives after two warm-ups, in milliseconds on the Mac mini at `1062cf7`, cap 8.

| Starting position and edit | Alternatives | Fresh | With prior result |
| --- | ---: | ---: | ---: |
| Ripple Effect without givens, legal givens | 4 | 32.50 | 30.25 |
| Same position, impossible givens | 5 | 0.51 | 0.37 |
| 50 nonconsecutive solutions, legal givens | 2 | 11.14 | 0.13 |
| Same position, impossible givens | 7 | 11.86 | 0.26 |
| Same position, legal drawn clues | 5 | 36.51 | 0.32 |
| Same position, impossible drawn clues | 5 | 12.82 | 0.23 |

The drawn clues use both directions of an arrow and thermometer, both dot colors, two killer totals and two Renban paths. The 50-solution parent can answer all of them by filtering. A broader grid such as Ripple Effect usually still needs a search.

### Time to first feedback

An additional run sent the 4,271 translated clue-removal positions through the candidate worker at cap 8 with reuse disabled. Each request used a fresh engine. The timing starts before validation and ends when the worker posts a usable result. It excludes transport, browser rendering and worker startup. A useful first message contains at least one confirmed digit or a complete answer, including a contradiction. The separate Live check was off for this measurement.

| By this time | First useful message | Full frequencies |
| --- | ---: | ---: |
| 16 ms | 2,826 | 2,826 |
| 33 ms | 4,063 | 3,396 |
| 100 ms | 4,202 (98.4%) | 3,768 (88.2%) |
| 500 ms | 4,237 | 4,044 |
| 1,500 ms | 4,250 | 4,146 |

Of the 125 timed-out requests, 104 sent a useful preview first. For all 932 requests that sent previews and finished, the run checked that each preview retained every eventual candidate, that each confirmed digit survived, and that every settled count was correct. A partial answer cannot certify that an unconfirmed digit is impossible.

### Live in Chromium

A separate test started True Candidates at cap 8 and scheduled the Live check 75 ms later. It compared `28b3d07` and `bb3f096` in Chromium 156 on the same fixed edits. Times include worker messaging and exclude rendering. Each edit had one warm-up followed by three runs for removals or five for contradictions, alternating builds. Each position contributes its median. The removal trial stopped at two seconds, and an edit missing any measured result was excluded from the paired percentiles.

| Fixed edit | Matched | Earlier median / p90 (ms) | New median / p90 (ms) |
| --- | ---: | ---: | ---: |
| Remove clues, first confirmed candidate or final answer | 293 of 307 | 14.1 / 61.3 | 7.0 / 24.5 |
| Remove clues, full counts | 293 of 307 | 14.1 / 115.4 | 7.0 / 47.0 |
| Wrong given, proof of no solution | 253 of 253 | 0.5 / 3.8 | 0.7 / 4.3 |

Across all 307 removals, the number with first feedback within 100 ms went from 294 to 304. For full counts it went from 259 to 283. A timeout in any measured run affected 14 earlier positions and 5 new ones. The wrong-given median and p90 rose slightly, while p99 fell from 232.7 to 130.7 ms. On `E8V9Vui3Wfw` the concurrent check supplied the answer on all five runs. The median was 292 ms, close to the earlier 291 ms.

An additional stress run took the 23 fixed contradictions above 1.5 seconds from the earlier Node run and tried each once per mode in separate browser workers. All 23 finished both ways. Live was faster on eight. It supplied four proofs, including a 109,526-character document that took 199 ms with Live and 1,659 ms without. There is overhead to running both searches. The median for these deliberately difficult cases was 1.96 seconds with Live versus 1.92 seconds without. The slowest, `nWkwlOANDPk`, took 15.17 seconds with Live.

### Sparse grids and slow proofs

The solver at `cc43a0f` matched ISS on all 729 per-digit counts in each of eight nonconsecutive positions at caps 1 and 8. The table compares the previous private build with this one on the same Mac mini. These are individual Node 24.22.2 processes with engine construction included, in milliseconds. The machine also ran other benchmarks. The first proof column measures when the solver first verified a solution, before sending a preview to the UI.

| Nonconsecutive | Cap | Total at 28b3d07 | Total at cc43a0f | First proof at cc43a0f | Search visits before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Blank | 1 | 1,510 | 3.3 | 2.6 | 208,552 → 0 |
| Blank | 8 | 43,658 | 3.3 | 2.0 | 5,837,201 → 0 |
| Three givens | 1 | 2,119 | 1,154 | 53.6 | 299,399 → 121,849 |
| Three givens | 8 | 26,987 | 1,928 | 45.7 | 3,626,675 → 203,720 |

The three givens are r1c2 = 4, r2c1 = 6 and r3c6 = 3. On 48 additional sparse nonconsecutive grids at cap 8, all frequencies agreed with ISS. Median completion was 46.5 ms, with a slowest case of 7.86 seconds. The long tail matters when placing a third or fourth given.

On the four anti-knight states in `--hard`, the warm solver needed 24, 680, 650 and 596 visits respectively at both caps. Complete cap-8 times were 0.4, 3.8, 3.5 and 2.8 ms. The anti-knight rule treats labels alike. Nonconsecutive depends on their numeric values, so it cannot use that permutation shortcut.

### Regression checks at cc43a0f

All 307 translated positions from the 400-puzzle uniqueness sample matched within one second per trial. The other 93 were unsupported. Sudoform took 0.605 ms at the median and 16.557 ms at p90. ISS took 0.520 and 5.194 ms. Sudoform was faster on 145 pairs. The full one-second audit matched 4,167 solution sets, with 75 timeouts during Sudoform search, 32 in ISS or translation, 1,481 unsupported inputs and 590 without an eligible reference. No completed comparison disagreed.

In a separate two-worker retry of the 107 timeouts with ten seconds per puzzle, 70 more matched. Of the other 37, 34 reached Sudoform search and three timed out during ISS or translation. The published one-second totals retain all 107 timeouts.

Replaying the original 17 proofs with a 10,000,000-visit ceiling matched all 17. V8 reported 410,016 allocated bytes in total and zero intermediate collections. The replay measures complete search calls on warmed engines. It cannot establish that every constraint runs allocation-free.

### Earlier observations on the Mac mini

These are milliseconds for one complete True Candidates request on Node 24.22.2, including engine construction. Each state contributes the median after two warm-ups and seven timed passes. The reported p90 is the nearest rank across states. Times exclude worker messaging and rendering. All 60 combinations of state and cap returned identical masks and per-digit frequencies before and after.

| Setting state | Mode | Median at 1008e35 | New median | Prior p90 | New p90 |
| --- | --- | ---: | ---: | ---: | ---: |
| Multiple solutions | Existence | 6.463 | 4.530 | 12.668 | 9.552 |
| Multiple solutions | Counts to 8 | 41.740 | 9.222 | 66.075 | 23.925 |
| No solutions | Existence | 6.640 | 0.106 | 12.311 | 0.181 |
| No solutions | Counts to 8 | 0.106 | 0.105 | 0.183 | 0.181 |

Individual edits can regress when the next guess changes. For example, checking existence with all ten clues and no givens took about 10 ms after the change, up from about 7 ms. Count coloring of that same position dropped from about 80 to 9 ms.

The opt-in hard cases come from the [C# setting corpus](https://github.com/dclamage/SudokuSolver/blob/f53df884e6bd73140e125c78bdb7043232b557ce/benchmarks/corpus.json). In a separate serial before/after run the blank nonconsecutive board took 51.98 s and then 1.53 s. The three-given board took 23.83 s and then 2.18 s. Both builds agreed on every mask and frequency, with 729 and 598 candidates respectively. These single-run observations are still well outside one frame. A slow digit request shows unresolved digits in gray. The worker sends lower bounds for confirmed candidates, with the selected cell first in the individual probe order. A candidate gets a count color only when its count is exact or at the cap. The worker can report after 24 ms, then at intervals of at least 80 ms when progress is available. These are reporting intervals, not solver deadlines.

### What carried over from C#

- [True Candidates coverage](https://github.com/dclamage/SudokuSolver/commit/3c3709a99a0296d1f97bb05dac2a39cef4b39a17) showed how DFS can get stuck covering the same digits in one subtree. Start with a bounded traversal. A contradiction settles every digit at once. For large solution spaces, target unresolved candidates and prefer unseen digits elsewhere. At cap 8, any digit shared by all eight witnesses of a single probe is saturated. Separate probes may rediscover a board, so their counts never add together.
- [Pair propagation](https://github.com/dclamage/SudokuSolver/commit/9031dd24a91b9e6f54b1640bbed6246a7cefdf43) and [grouped weak links](https://github.com/dclamage/SudokuSolver/commit/a19b32b3b24c23fdedbe3f65bcb073e62a6cf89f) motivated scheduling changed cells once and looking up all outgoing supports from their masks. Combine a relation with inequality only when the cells are known peers.
- [Required Renban digits](https://github.com/dclamage/SudokuSolver/commit/11a1d5a9ebe5fb9d28f9fb4a32893b9f413e9be5) extend to pointing eliminations against the common peers of all remaining homes. A newly required digit can trigger a lock even when its own positions did not change. With [fixed guess order](https://github.com/dclamage/SudokuSolver/commit/4363442ac709e7944ac04f4c559a9bf3ec987f9a), a prototype finished `oVWlOoPyGVI` in 1,282 visits while the baseline exceeded 7,000.
- The [C# two-home branching experiment](https://github.com/dclamage/SudokuSolver/commit/3bc9b93a083b69c84d3d5d9f67a6ff67026ce3bf) and [corpus correction](https://github.com/dclamage/SudokuSolver/commit/f53df884e6bd73140e125c78bdb7043232b557ce) prompted separate checks on easy and hard inputs. Always picking a cell lowered visits on the 307-puzzle sample but lost matches under the time limit in the wider audit. Keep the two-home option.

### Uniqueness regression check

The same 400 IDs still produced 307 matching unique solutions, 93 unsupported translations and zero timeouts. Sudoform median and p90 moved from 0.563 and 19.67 ms on a fresh 1008e35 baseline to 0.437 and 15.54 ms. ISS measured 0.384 and 3.66 ms in the final run. The Renban and equal-sum case `oVWlOoPyGVI` dropped from 441.87 to 65.69 ms. Replaying the original 17 proofs showed zero intermediate collections and 485,304 reported bytes.

The full audit matched 4,160 exact solution sets and timed out on 114 of the 5,755 eligible entries, with 1,481 unsupported translations and zero completed mismatches. Of the timeouts, 88 were in Sudoform search and 26 in reference solving or translation. Twelve new matches and one previous match timing out before Sudoform search gave a net gain of 11. The latter, `iUL6Q1Eu7x4`, matched with a separate six-second budget. It remains a timeout in the one-second report.

## Earlier optimization pass

On December 30, 2026, all 17 previous timeouts finished within the original one-second limit. The [pinned ISS comparison](README.md#comparing-with-interactive-sudoku-solver) covered the same 400 IDs, including 93 unsupported translations. The other 307 agreed on the unique solution. No benchmark limits, reference puzzles or translation rules changed.

### How much faster?

The test measures building a solver and proving uniqueness on an Apple M6 Mac mini running Node 24.22.2 arm64. Each puzzle contributes its median of three timed trials following one warm-up. Percentiles use nearest rank. Keep the population fixed within each comparison.

| Population | Solver | Median (ms) | p90 (ms) | p95 (ms) |
| --- | --- | ---: | ---: | ---: |
| 291 completed on both Sudoform builds | Sudoform at db51916 | 0.665 | 54.72 | 115.68 |
| Same 291 | Updated Sudoform | 0.483 | 10.52 | 27.63 |
| All 307 translated | Updated Sudoform | 0.542 | 20.47 | 45.53 |
| Same 307 | ISS | 0.369 | 3.58 | 13.76 |

The original run had 17 Sudoform timeouts. A fresh run of db51916 reproduced 16, with `xGu2VYK-AMg` finishing under the limit. The replay below keeps all 17. Sudoform was faster on 132 of the 307 final pairs. ISS still has a substantial advantage at the slow end. These measurements do not cover UI latency, logical steps or True Candidates.

The separate full-index audit uses a shared one-second budget for translation, reference solving, checks and independent search, with up to six workers. Of 5,755 eligible inputs, exact solution sets increased from 3,806 to 4,149. All earlier matches held. There were 1,481 unsupported translations and 125 timeouts, down from 468. Of those 125, 101 reached Sudoform's independent search. No completed solution sets disagreed. Another 590 entries lacked an eligible reference.

### What mattered

ISS uses [conflict history and alternate branching choices](https://github.com/sigh/Interactive-Sudoku-Solver/blob/57ab5f92f9bdf4c4e68580cd5f3b207149262ee3/js/solver/candidate_selector.js), [reusable search state](https://github.com/sigh/Interactive-Sudoku-Solver/blob/57ab5f92f9bdf4c4e68580cd5f3b207149262ee3/js/solver/engine.js) and [precomputed constraint tables](https://github.com/sigh/Interactive-Sudoku-Solver/blob/57ab5f92f9bdf4c4e68580cd5f3b207149262ee3/js/solver/handlers.js). Profiling Sudoform exposed both costly individual propagations and expensive search trees.

- After initial propagation, eligible digit variants through 9×9 reuse a search queue and board storage. Process fixed digits and simple house deductions before expensive filters. Rank cells by constraint involvement and recent failures, and also consider a digit with two possible homes. The public worker partition stays deterministic.
- Binary relations are compiled in both directions. A Renban table maps each candidate mask to consecutive runs intersecting that mask. One AND per cell and a check for digits absent from the line give the surviving runs. Two lookups give possible and mandatory digits. A mandatory digit with one home goes there immediately in search. There is no inner matching or permutation search.
- Long ordinary fixed sums and Little Killers use minimum and maximum candidate sums during search. With two or three unresolved cells they use exact support to remove gaps. The public deduction filter retains exact support. Arrows and Killer cages keep their specialized filters.
- On a distinct house, sandwich propagation checks bread positions and possible filling digit sets. Some machines can be reduced to sets, sandwiches or a family of counting rules. Each rewrite checks the actual machine semantics and required distinctness first. Other machines keep their sequential filter.

### Filter experiments

An exploratory arithmetic stress set contained 17 puzzles, overlapping the timeout list. These are sums of per-puzzle mean times from two calls on a reused engine, including first-use setup. Each run had a 50,000-visit ceiling. All three policies below finished the set. Killer filtering and the per-cell Renban lookup were held fixed.

| Policy for sums and arrows | Total visits | Total time (s) |
| --- | ---: | ---: |
| Exact support throughout | 110,522 | 3.088 |
| Bounds throughout | 157,523 | 3.729 |
| Bounds with exact support at two or three open cells | 89,046 | 2.464 |

Cheaper checks can change branch order as well as work per visit. On the double arrow `_BaioSscgww`, exact support took 137 ms, the hybrid 195 ms and bounds 256 ms. That result informed the decision to keep exact arrow support. The three rows describe experimental policies. The shipped combination is measured in the uniqueness benchmark above.

Using only the union of the line's candidates for Renban increased visits on `W4eQK6Qwbn8` from 1,419 to 22,009. It did help `oVWlOoPyGVI` (369 vs 440 ms). Replacing a direct run scan with the table alone barely changed the aggregate (3.089 vs 3.088 s). The evidence favors retaining cheap per-cell checks and profiling the remaining Renban and equal-sum interaction.

Stress set IDs in run order

```text
vm-_mZ-66CI 8ag9zLUIiJo 3ive_crmxOQ _BaioSscgww W4eQK6Qwbn8 oVWlOoPyGVI 8zMOLRb5aYg xGu2VYK-AMg -MQieDTAW0Q S1Xj4-tTcA4 to6f4D33h78 WsRkjYQdhyc I96L2l9zJ2g FUJVsYZwNwY Hp1WOq41bBA uwI3loUMiDU Midwp36q7Js

```

### Allocation replay

After building, use the same external snapshots as the speed comparison.

```sh
node tests/iss/replay.mjs /path/to/iss-sudoku-index /path/to/Interactive-Sudoku-Solver 100000
```

The replay warms each compiled engine and measures a second bounded uniqueness search. It checks completed answers against ISS, reports incomplete runs separately and counts V8 collections between forced collections. V8 allocation deltas include API and instrumentation overhead. Invalid deltas are reported as null. A Sudoform visit and an ISS guess measure different events.

At db51916, a 1,500-visit budget stopped all 17 and recorded 54 intermediate collections. The sandwich case `WsRkjYQdhyc` alone reported about 1.46 GB allocated before stopping. It now finishes in 27 visits with 5,624 bytes reported. At 100,000 visits per puzzle the updated solver completed all 17 with zero intermediate collections and 501,976 bytes reported across the measured calls. Setup is excluded. Zero collections does not establish zero allocation.

### Original timeouts

Times below are fresh medians from the serial benchmark in milliseconds. Tags show up to four encoded constraint types per puzzle.

| ID | Sudoform | ISS | Tags |
| --- | ---: | ---: | --- |
| `vm-_mZ-66CI` | 273.00 | 6.93 | Cage, Quad |
| `E1e7AWorBKE` | 4.49 | 14.87 | AllDifferent, EqualSum |
| `8ag9zLUIiJo` | 44.12 | 69.66 | Cage, AllDifferent, LittleKiller |
| `E8V9Vui3Wfw` | 208.28 | 549.59 | Or, And, Replicate, WhiteDot |
| `-L9qq8cyQ5M` | 1.13 | 0.60 | AntiKnight, GreaterThan, Entropic, Given |
| `3ive_crmxOQ` | 261.21 | 13.76 | Cage, LittleKiller, Diagonal, Palindrome |
| `WsRkjYQdhyc` | 2.02 | 1.13 | Renban, Thermo, Sandwich |
| `_BaioSscgww` | 141.71 | 19.50 | DoubleArrow |
| `W4eQK6Qwbn8` | 39.49 | 26.48 | AntiKnight, Cage, Renban |
| `8keMe9GYAIU` | 96.74 | 0.80 | Thermo, Entropic |
| `oVWlOoPyGVI` | 450.15 | 4.26 | BlackDot, AllDifferent, Renban, EqualSum |
| `hBK87qfUEEM` | 3.91 | 2.80 | CountingCircles, Pair, Given |
| `ygCqTawsmsM.1` | 18.17 | 445.42 | AllDifferent, NFA, Given |
| `8zMOLRb5aYg` | 221.69 | 3.73 | Modular, LittleKiller, NFA |
| `dTIpvZDb0R8` | 1.33 | 0.56 | Pair, NFA, Given |
| `xGu2VYK-AMg` | 59.88 | 11.95 | Cage |
| `DBOFq2sWdPI` | 37.06 | 344.80 | Or, GreaterThan, NFA |
