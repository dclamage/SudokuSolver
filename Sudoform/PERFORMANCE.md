# Variant search performance

## Live setting with True Candidates

For the December 30 follow-up, use the setting benchmark first. It builds the ten Ripple Effect clues one at a time on an empty grid, then adds givens until two solutions remain. It checks that each of those 25 states has multiple answers. Five more states have zero answers, including four contradictions that require search. This is a reproducible edit sequence on one variant plus classic contradictions. It does not represent the distribution of all setter workloads.

```sh
npm run build
node tests/bench-setting.mjs --details
node tests/bench-setting.mjs --hard
```

### Variant edits against ISS

Use the two pinned checkouts from the [comparison instructions](README.md#comparing-with-interactive-sudoku-solver). The optional mode after the time budget changes the puzzle in both engines. The last argument is the candidate count cap (1–255, the range shared by both solvers).

```sh
for edit in remove contradict; do
  for cap in 1 8; do
    node tests/iss/benchmark.mjs /path/to/iss-sudoku-index /path/to/Interactive-Sudoku-Solver "/tmp/$edit-$cap.json" 400 2000 "$edit" "$cap"
  done
done
```

- **remove** omits alternating top-level clues, starting with the first. It keeps geometry, global negative rules, chess rules, disjoint groups, taxicab and nonconsecutive. The resulting grid can still be unique. The summary separates multiple, unique and empty solution sets.
- **contradict** tries an incorrect given on the original unique grid. It picks the first unrestricted cell and wrong digit in reading and numeric order that survive Sudoform's initial propagation. Results marked `no edit` had no eligible change. Both engines have to prove zero solutions.

Append an optional sample offset after the cap to exercise a different slice of the same deterministic order. For example, `5351 1500 remove 8 400` samples up to 5,351 IDs after the first 400.

Preparation is untimed. A 15-second guard on setup, including finding the original solution for a wrong given, records a separate `preparation timeout`. This leaves that edit untested and does not count against either engine's timed calls. Each timed call constructs a new engine and computes the full grid. There is one warm-up and three measured trials per engine, alternating order. The runner compares every capped frequency and checks that the Sudoform masks agree with its frequencies. It fails on a discrepancy. The timing summary uses the median per position, then the median and nearest-rank p90 across matched positions. Timeouts count separately for each engine and can overlap. The report accepts these files after the original audit and the matching uniqueness benchmark. Keep the same sample size and ID order for all five tasks.

```sh
npm run iss-report -- /tmp/iss-results.json /tmp/speed.json /tmp/remove-1.json /tmp/remove-8.json /tmp/contradict-1.json /tmp/contradict-8.json
```

Open `dist/iss-coverage.html?task=remove-8#speed` and choose a task or filter by an original constraint. After clue removal, choose **Multiple**, **One**, **None** or **Unresolved**. A single completed solver result can classify a timed-out pair. When both time out, the outcome is unknown. Only pairs where both completed with identical results enter the timing percentiles.

### Reusing solutions across candidate probes

The targeted search can revisit a grid when testing a different digit. On ordinary variant grids up to 9×9 and caps through 128, Sudoform saves up to 1,024 distinct witnesses in a typed array. The hash locates a slot. An exact digit comparison detects duplicates. This pool is local to a request. When it fills, probes continue to count their own solutions, including any they found earlier. They also establish the cap for every digit shared by all their witnesses.

A live check can report multiple solutions as soon as the third distinct board is verified. Candidate searches shorten the history of failed guesses as they move between different targets. A short shared traversal still settles contradictions, unique grids and many small solution sets in one pass.

For sparse 9×9 nonconsecutive puzzles, the engine also tries cyclic Latin squares with compatible row offsets, column offsets and digit orders. It verifies each proposed grid against the full puzzle. Only a successful assignment can contribute to a count. Unresolved digits still require search. The shortcut applies to count caps through 32. On a board with more than three fixed cells the engine skips generating these squares.

The extended `--hard` benchmark checks the cap-8 frequency histogram for each nonconsecutive edit against ISS, and checks agreement between the two modes on every candidate mask. It reports first verified solution and completion separately. Zero search visits means the generated solutions settled all candidates without branching. Time still includes generation and validation.

### Observations on the Mac mini

These are milliseconds for one complete True Candidates request on Node 24.22.2, including engine construction. Each state contributes the median after two warm-ups and seven timed passes. The reported p90 is the nearest rank across states. Times exclude worker messaging and rendering. All 60 combinations of state and cap returned identical masks and per-digit frequencies before and after.

| Setting state | Mode | Median at 1008e35 | New median | Prior p90 | New p90 |
| --- | --- | ---: | ---: | ---: | ---: |
| Multiple solutions | Existence | 6.463 | 4.530 | 12.668 | 9.552 |
| Multiple solutions | Counts to 8 | 41.740 | 9.222 | 66.075 | 23.925 |
| No solutions | Existence | 6.640 | 0.106 | 12.311 | 0.181 |
| No solutions | Counts to 8 | 0.106 | 0.105 | 0.183 | 0.181 |

Individual edits can regress when the next guess changes. For example, checking existence with all ten clues and no givens took about 10 ms after the change, up from about 7 ms. Count coloring of that same position dropped from about 80 to 9 ms.

The opt-in hard cases come from the [C# setting corpus](https://github.com/dclamage/SudokuSolver/blob/f53df884e6bd73140e125c78bdb7043232b557ce/benchmarks/corpus.json). In a separate serial before/after run the blank nonconsecutive board took 51.98 s and then 1.53 s. The three-given board took 23.83 s and then 2.18 s. Both builds agreed on every mask and frequency, with 729 and 598 candidates respectively. These single-run observations are still well outside one frame. A slow digit request shows unresolved digits in gray. The worker sends lower bounds for confirmed candidates, with the selected cell first in the individual probe order. A candidate gets a count color only when its count is exact or at the cap. The worker can report after 24 ms, then at intervals of at least 80 ms when progress is available. These are reporting intervals, not solver deadlines.

New edits cancel the previous worker request. Each tab keeps up to 12 completed live candidate results in memory, keyed by the whole puzzle document. Documents larger than 65,536 serialized characters bypass this cache. A smaller cap can reuse the answer by clipping each frequency. Canceled requests and partial reports never populate the cache.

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
