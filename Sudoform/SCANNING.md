# How could I have found that?

Classic 9×9 study for [difficulty and scanning](DESIGN.md#difficulty-and-scanning). The evidence comes from the English captions and selected video frames of two lessons and three NYT Hard solves. The prompts and replay tests below are design proposals. Times refer to the recordings.

## Start systematic and make it easy to return

Rangsk recommends starting with a systematic scan. It gives a beginner a next action, a way to know when a check is complete and a reliable way to start looking again when stuck. Even on the first puzzle, encourage players to use any sound deduction they happen to notice. As recognition becomes automatic, let each player develop a personal routine. Rangsk’s recent solves illustrate one possible evolution.

Teach one habit at a time. The following is a proposed sequence for the [December 29 example](#replay-test-for-december-29). Let learners repeat, combine or skip exercises at their discretion.

| Practice | What the learner does | Where the exercise can end |
| --- | --- | --- |
| One systematic check | Compare boxes in the middle stack for buddies. Check the 7s and mark the two remaining spots in the center box. | The two marks are a complete success. Include other comparisons where there is nothing to mark. |
| One follow-up | Start with those marks already supplied. Place the 4 and check what it covered. | Find the remaining 7. Leave the subsequent 9s for another exercise. |
| Combine familiar checks | Start without the suggested marks. Notice the buddies while working through the 4s, then follow the displaced mark. | Resume the interrupted scan or keep following a productive discovery. |
| Independent solving | Choose what to pursue. Ask to resume a systematic scan when useful. | Return to solving freely at any time. |

Keep guidance optional throughout. If a learner finds a 9 elsewhere during buddy practice, accept the move and update the board. Offer to resume the unfinished comparison if it still applies. If the move resolved it, skip it. Finding that 9 tells us nothing about whether the learner practiced the buddy comparison. Keep that question open without counting a mistake.

## What the lessons teach

### Give a beginner a way to finish a scan

In the [May 28, 2024 lesson](https://youtu.be/al962DWE1S0?t=690), work across the three bands from top to bottom, then the stacks from left to right. For each band check three things. Transpose rows and columns in a stack.

1. **Buddies.** Compare the sparsest box with each neighbor, then compare the two remaining boxes. Start each comparison with the shorter list. For a digit already placed in two boxes, check the third. Include help from the perpendicular direction. Numerical order makes it easier to resume after a detour.
2. **Filled box rows.** When all three cells of a row within a box are full, check the other two rows for outside digits still missing in the box. A digit looking in along one row has at most three spots left in the other. Skip work already covered by the marks. See the [column example](https://youtu.be/al962DWE1S0?t=3915).
3. **Houses with four or fewer open cells.** Name the missing digits one at a time. Look for a digit running out of places and for a cell repeatedly ruled out. A resolved set can account for cells even when the order inside it is unknown. In [row 5](https://youtu.be/al962DWE1S0?t=976), 1, 4 and 6 all miss R5C1, leaving 7. The same scan locates the row’s only 6 at R5C9. A learner can find either first.

Teach these follow-ups separately before combining them. A placement can create a buddy, invalidate marks in peers, **cover marks for other digits**, fill a box line or leave a house nearly complete. Check the box behind a changed corner mark and the cell behind a changed center list. A player can follow pointing immediately, even into an unvisited stack, or [finish a local run](https://youtu.be/al962DWE1S0?t=1515) and revisit the new entries together.

If needed, [scan box by box](https://youtu.be/al962DWE1S0?t=3630). Combine both directions, check previous marks and look for open lines through the box. In box 2 a 2 looking across the open row confines the box’s 2 to column 6, breaking the 2/3 pair below. Rangsk [noticed the opportunity earlier](https://youtu.be/al962DWE1S0?t=791) and deferred it to keep the teaching path reproducible. A solver who takes it early is playing well.

### Give each mark one meaning

| Mark | Meaning in this method | What to check next |
| --- | --- | --- |
| [Corner](https://youtu.be/al962DWE1S0?t=630) | This digit in this **box** is confined to these spots. Mark two anywhere or three in one line. | Check overlap with other digits, pointing along a line and restrictions in the perpendicular direction. A row or column claim can justify a box mark. |
| [Center](https://youtu.be/al962DWE1S0?t=2340) | This **cell** must contain one of these digits. Normally retain lists of at most three for a specific reason. | Compare the new list with other lists in all three houses. Look for a set or a missing digit. Recheck earlier box restrictions that automatic conflict coloring may miss. |

At [26:18](https://youtu.be/al962DWE1S0?t=1578), the 7s, 8s and 9s in box 5 collectively occupy R6C4–6. Converting those corners to centers gives 89, 79, 789. The other two cells are the 2/3 pair at R4C5–6. A learner starting from either side can prove the same box eliminations. The pair also affects row 4. Track those additional consequences separately.

At [41:54](https://youtu.be/al962DWE1S0?t=2514), placing 1 on a corner 6 leaves one 6 in its box. At [46:00](https://youtu.be/al962DWE1S0?t=2760), two boxes in the right stack both avoid column 8 for 5. Looking perpendicular to the new marks reveals where column 8 must claim its 5.

### Geometry can direct attention before reading a digit

In the [April 15, 2025 lesson](https://youtu.be/eAqlQGKB0ag?t=28), look for a group of filled cells in a box that misses a local row or column. Count occupied cells on the six squares of that line **outside** the box. A total of six across the group and the outside givens is promising. A practice view could hide all digit values for this first check.

Reveal the digits and discard group digits already placed on the line. Each remaining group digit must go outside the box. Count the outside blanks that can take **at least one** such digit. If a nonempty group has as many possible cells as digits, it locks those cells on a valid grid. Extra room means the count alone proves nothing. Even a total of five with no repeats can work if one outside blank sees every group digit.

- [Near miss](https://youtu.be/eAqlQGKB0ag?t=300). The count looks right until 2 and 7 repeat. Stop or look for additional exclusions.
- [Exact fit](https://youtu.be/eAqlQGKB0ag?t=330). Box 4 has 2, 4, 7, 9 off column 3. Outside the box that column already has 1 and 6. The four outside blanks R2C3, R7C3, R8C3 and R9C3 must take 2/4/7/9. Inside the box the remaining column blanks R4C3 and R5C3 take 5/8. The current finder can explain that column pair. A geometry lesson should also preserve the route through the hidden quad.
- [Finding versus explaining](https://youtu.be/eAqlQGKB0ag?t=1590). Column 9 needs 5/6/7/8/9. The center lists 89, 679, 679 cover only four distinct digits. That invites a search for 5. R3C5 rules out R3C9, leaving R2C9. The placement can be proved directly from placed 5s. The lists explain why someone looked for 5 there.

## What changes in recent solves

The [three sampled walkthroughs](https://www.youtube.com/playlist?list=PL7B_esJLNuKPxfC2osxUsQAPDrKMNewDd) start with a box and check digits across or down as useful. Keep the structured teaching order available. A mandatory geometry pass or fixed switch after every placement would lose this flexibility.

- [January 1, 2027](https://youtu.be/Ya6_CLy6u8E?t=90). Column 3 almost has a 1/7/9 triple. After a 3 goes in, revisit the column. The restricted 7/9 pair is enough to find the 1. A near miss is worth remembering without claiming an elimination.
- [December 31, 2026](https://youtu.be/2oThdAcEu-A?t=330). After the 1/3 pair, consider which digits it displaced. Checking 8 brings no placement. Checking 4 pays off. Later [pointing 5s](https://youtu.be/2oThdAcEu-A?t=531) change nothing, while [claiming 2s](https://youtu.be/2oThdAcEu-A?t=570) matter. A completed check can be useful practice even with zero new logical effects.
- [December 29, 2026](https://youtu.be/HKDjm9XxK7M?t=378). A burst of placements leaves several follow-ups. This is a useful case for a coach that can revisit an earlier opportunity.

## Replay test for December 29

Use standard Sudoku peer exclusions and retain any explicitly proved eliminations. The proposed corner 7s below were absent in the recording. Times are approximate. The gaps measure video time, including commentary and other work.

| Video time | Evidence | Proposed question |
| --- | --- | --- |
| [6:22](https://youtu.be/HKDjm9XxK7M?t=382) | R9C6 = 7 joins R1C5 = 7 in the middle stack. This rules out R5C6. With R6C2 = 7, only R4C4 and R5C4 remain for 7 in box 5. | “Before leaving that new digit, does it have a buddy in its stack?” |
| [6:28](https://youtu.be/HKDjm9XxK7M?t=388) | R4C4 = 4 leaves R5C4 as the only 7 in both the box and the column. | With the proposed marks, “What did the 4 cover?” Without them, “Which earlier placement changed this stack?” |
| [13:56](https://youtu.be/HKDjm9XxK7M?t=836) | R5C4 = 7 covers a real corner 9. R5C5, R1C4 and R2C3 become 9s in the recording. | “Where is the other corner 9 in this box?” |
| [14:02](https://youtu.be/HKDjm9XxK7M?t=842) | Column 3 has five blanks. The lists 236, 36 and 27 cover 2, 3, 6, 7. R1C8 rules out 8 in R1C3. | “What changed in the last 9’s column? Which digit is missing from those lists?” |
| [16:24](https://youtu.be/HKDjm9XxK7M?t=984) and [17:19](https://youtu.be/HKDjm9XxK7M?t=1039) | R6C3 = 8 and R8C3 = 7 are entered separately. Both deductions were available after the last 9 with the earlier box 7 pair applied. | “What else was already restricted in this column?” |

The following is the 14:02 position, with zero for a blank. The 3/6 and 2/7 pairs are visible [by 6:52](https://youtu.be/HKDjm9XxK7M?t=412).

```text
000970080009300010024005093590408000401790050070000940010849000080003469945267030
```

1. From placements alone, column 3 has one spot for 8 and **two** for 7, R7C3 and R8C3. The last 9 removed R2C3 as a possible location for both digits.
2. The 2/7 pair at R8C1 and R8C3 excludes 2/7 from R7C1 and R7C3 in box 7. Equivalently, the latter cells form the 3/6 hidden pair. The remaining column 7 is R8C3 even before placing the 8.
3. Test both orders. A player with no marks may still know the pair. Offer a way to verify or rebuild it. A lone pencilmark of unknown scope never justifies the move.

## Proposed coaching behavior

Offer **Practice a scan** for a repeatable routine and **How could I have found this?** for a short rewind from a hint. In practice, choose a focus from the visible board and recent actions before looking at which checks succeed. Let a scan end in a note, an empty check, an alternative sound deduction or a reason to return later. Save the unfinished comparison across a detour.

Make **Resume scanning** available during ordinary play, independently of hints. Return to the next relevant check in the routine, or begin a fresh pass if there is no saved place. For example, “You’ve compared box 1 with boxes 2 and 3. Which comparison is left?” Do not highlight a target digit or reveal whether the check will pay off. Let the player put guidance away again after just one prompt.

For a rewind, identify a recent action that created or exposed the opportunity. Show the earlier board read-only, let the learner try the check and reveal the witnesses before the deduction. Distinguish observed notes from suggested ones. Never rewrite play history or claim the learner looked somewhere. Use a small pending list keyed by digit and house, revisit only changed scopes, and recheck proofs against current facts before presenting them. Keep this outside the search and True Candidates loops.

For setters, show where a deduction first became available, which visible cues could draw attention to it and how long it persisted on a specific route. The SudokuCon profile treats a box hidden single as free. Keep that baseline intact. This example motivates measuring how often a player has a reason to revisit that box. Five videos do not establish a difficulty scale or a universal scan order.
