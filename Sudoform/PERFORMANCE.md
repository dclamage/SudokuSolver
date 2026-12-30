# Variant search performance

On December 30, 2026, all 17 previous timeouts finished within the original one-second limit. The [pinned ISS comparison](README.md#comparing-with-interactive-sudoku-solver) covered the same 400 IDs, including 93 unsupported translations. The other 307 agreed on the unique solution. No benchmark limits, reference puzzles or translation rules changed.

## How much faster?

The test measures building a solver and proving uniqueness on an Apple M6 Mac mini running Node 24.22.2 arm64. Each puzzle contributes its median of three timed trials following one warm-up. Percentiles use nearest rank. Keep the population fixed within each comparison.

| Population | Solver | Median (ms) | p90 (ms) | p95 (ms) |
| --- | --- | ---: | ---: | ---: |
| 291 completed on both Sudoform builds | Sudoform at db51916 | 0.665 | 54.72 | 115.68 |
| Same 291 | Updated Sudoform | 0.483 | 10.52 | 27.63 |
| All 307 translated | Updated Sudoform | 0.542 | 20.47 | 45.53 |
| Same 307 | ISS | 0.369 | 3.58 | 13.76 |

The original run had 17 Sudoform timeouts. A fresh run of db51916 reproduced 16, with `xGu2VYK-AMg` finishing under the limit. The replay below keeps all 17. Sudoform was faster on 132 of the 307 final pairs. ISS still has a substantial advantage at the slow end. These measurements do not cover UI latency, logical steps or True Candidates.

The separate full-index audit uses a shared one-second budget for translation, reference solving, checks and independent search, with up to six workers. Of 5,755 eligible inputs, exact solution sets increased from 3,806 to 4,149. All earlier matches held. There were 1,481 unsupported translations and 125 timeouts, down from 468. Of those 125, 101 reached Sudoform's independent search. No completed solution sets disagreed. Another 590 entries lacked an eligible reference.

## What mattered

ISS uses [conflict history and alternate branching choices](https://github.com/sigh/Interactive-Sudoku-Solver/blob/57ab5f92f9bdf4c4e68580cd5f3b207149262ee3/js/solver/candidate_selector.js), [reusable search state](https://github.com/sigh/Interactive-Sudoku-Solver/blob/57ab5f92f9bdf4c4e68580cd5f3b207149262ee3/js/solver/engine.js) and [precomputed constraint tables](https://github.com/sigh/Interactive-Sudoku-Solver/blob/57ab5f92f9bdf4c4e68580cd5f3b207149262ee3/js/solver/handlers.js). Profiling Sudoform exposed both costly individual propagations and expensive search trees.

- After initial propagation, eligible digit variants through 9×9 reuse a search queue and board storage. Process fixed digits and simple house deductions before expensive filters. Rank cells by constraint involvement and recent failures, and also consider a digit with two possible homes. The public worker partition stays deterministic.
- Binary relations are compiled in both directions. A Renban table maps each candidate mask to consecutive runs intersecting that mask. One AND per cell and a check for digits absent from the line give the surviving runs. Two lookups give possible and mandatory digits. A mandatory digit with one home goes there immediately in search. There is no inner matching or permutation search.
- Long ordinary fixed sums and Little Killers use minimum and maximum candidate sums during search. With two or three unresolved cells they use exact support to remove gaps. The public deduction filter retains exact support. Arrows and Killer cages keep their specialized filters.
- On a distinct house, sandwich propagation checks bread positions and possible filling digit sets. Some machines can be reduced to sets, sandwiches or a family of counting rules. Each rewrite checks the actual machine semantics and required distinctness first. Other machines keep their sequential filter.

## Filter experiments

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

## Allocation replay

After building, use the same external snapshots as the speed comparison.

```sh
node tests/iss/replay.mjs /path/to/iss-sudoku-index /path/to/Interactive-Sudoku-Solver 100000
```

The replay warms each compiled engine and measures a second bounded uniqueness search. It checks completed answers against ISS, reports incomplete runs separately and counts V8 collections between forced collections. V8 allocation deltas include API and instrumentation overhead. Invalid deltas are reported as null. A Sudoform visit and an ISS guess measure different events.

At db51916, a 1,500-visit budget stopped all 17 and recorded 54 intermediate collections. The sandwich case `WsRkjYQdhyc` alone reported about 1.46 GB allocated before stopping. It now finishes in 27 visits with 5,624 bytes reported. At 100,000 visits per puzzle the updated solver completed all 17 with zero intermediate collections and 501,976 bytes reported across the measured calls. Setup is excluded. Zero collections does not establish zero allocation.

## Original timeouts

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
