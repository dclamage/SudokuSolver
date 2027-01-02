# Coaching across puzzle types

Design discussion for [classic scanning](SCANNING.md) and [difficulty analysis](DESIGN.md#difficulty-and-scanning). These are proposed interactions. The implementation notes at the end describe what exists today.

## What help does the player want?

Offer three independent choices. A player can use any of them with personal notation. Keep answer checks separate from the evidence used to teach a scan.

| Choice | What the player gets | Example |
| --- | --- | --- |
| **Resume scanning** | The next check in a systematic routine, even if it turns up nothing. Choose the check before consulting the outcome. | “Which boxes in this band have you compared?” |
| **Help me find progress** | A visible cue for a verified deduction with a new effect. Offer the proof and application separately. | “Where else can the 2 go in this box?” |
| **Check my work** | Feedback at the chosen level of detail. Solution-based checks require a separate opt-in. | “One of your completed lists rules out the answer.” |

In a guided session, offer **Keep scanning** and **Find progress** when the learner asks what to do next. Offer **Remember for this kind of puzzle** alongside the choice. Default to asking when the intent is unclear. Keep the choice editable from the coach itself. An explicit request should work immediately. Even announcing that there is a productive alternative can spoil a systematic exercise, so show the same choices regardless of what the solver has found.

**Buddy marks with no immediate payoff.** During practice, a useful result can be two possible locations, a reminder to follow up, or a completed comparison with nothing to mark. Offer optional notation when it fits the learner’s style. During a request for progress, prioritize an actual placement, elimination or new logical fact. Say when the selected techniques have run out of moves. Keep routine checks, recording known information and purely cosmetic edits out of the difficulty frontier.

Keep choices near their effects. Introduce note interpretation the first time a learner asks for feedback on notes, and alert timing when enabling checks. Keep a short summary of active choices and a way back to “Ask each time.” A player should be able to use a hint without first completing a settings wizard.

## Describe the basics by the rules in play

The basics are the deductions a human would reasonably check early with these rules. Keep them editable and versioned. A difficult-to-spot deduction can still be basic. Separately identify which steps a particular difficulty analysis treats as free.

Each technique needs a rule prerequisite, visible reason to look, scan procedure, stopping condition, proof, possible effects and follow-up. Include a near miss. Several scans can lead to the same proof. The player may also find a different proof. Keep the reason to start looking independent of any answer key.

| Rules | Reason to look and what to check | What follows |
| --- | --- | --- |
| Classic Sudoku | Compare boxes, inspect nearly complete houses and compare marked sets as in the [beginner routine](SCANNING.md#give-a-beginner-a-way-to-finish-a-scan). | Naked and hidden singles, naked and hidden sets through quads, pointing and claiming. |
| Variant Sudoku | Include classic techniques wherever their house prerequisites hold. On a long Renban, compare the lowest and highest possible runs. Where could their common digits go? | Combine a required digit on the line with exclusions from the intersecting houses. Teach the interaction separately from recognizing the line’s requirement. |
| One-star Star Battle | After a placement revisit its row, column, region and touching cells. Where can the last star in a unit go? | One location forces the star. Two locations can exclude squares that touch both, even before picking a location. |
| Two-star Star Battle | Count **remaining** stars. Can all remaining locations in a region needing two be split into two disjoint groups, each able to hold at most one? | Each group must hold one. Check the squares touching every possible star in one group. An arbitrary connected piece can hold several stars, so show the reason for each upper bound, such as fitting inside a 2×2 square. |
| Loop or open path | Revisit a corner, tunnel or cell beside a newly blocked edge. Is the cell required, and is it known to need two incident edges? | If only two possible edges remain, including any already drawn, draw the missing ones. An unused optional cell or a possible path endpoint needs different reasoning. |

For a **custom puzzle**, compose a suggested starter list when its definition is created or edited.

1. Read the declared rules and parameters. Recognize complete houses, quotas, incompatibilities, mandatory occurrences, required visits and degrees. Attach known techniques whose premises are available. Under an OR, a premise must hold in every remaining branch or be explicitly conditional.
2. Match outputs to inputs. “One of these locations must be used” plus “this option conflicts with every location” supports the same deduction in a Sudoku box, on a Renban and in a Star Battle region. Use the puzzle’s vocabulary and appropriate highlights for each. A new technique can add another way to find or consume that fact.
3. Let the creator inspect **Suggested basics**, rehearse a success and near miss, change the scan wording, add an authored technique or exclude a suggestion. Recheck proofs when a definition changes. Pin versions for reproducible difficulty reports.
4. An opaque custom predicate may support exact search without a teachable scan. Report uncovered rules. A successful search alone cannot establish that a human would know where to look. See [logical facts and verification](ROADMAP.md#logical-facts-and-verification).

## Separate the marks from what they mean

Keep three things distinct. **Ink** is what the player drew. **Claims** are things the player says they know. **Proofs** are independently verified deductions. An incorrect claim can be recorded and corrected. It cannot justify an unconditional solver hint. Changing display style should preserve claims and avoid silently reinterpreting old ink.

- **Personal notes.** Ignore ink for reasoning. Coach from public clues, visible placements, confirmed facts and the player's requested focus. A player can still ask whether a particular candidate conflicts with a placement.
- **Fixed positions.** Render 1–9 in consistent slots. Ask separately whether filled lists are complete or partial. A missing digit in a partial list conveys no exclusion. A remaining mark can prompt a check without claiming the player missed a deduction.
- **Dual notation.** Offer an optional lesson on the box-corner and cell-center convention. Let the player specify which layers have consistent meanings. For example, interpret complete center lists while treating corners as personal notes. A blank cell makes no claim. Never treat a half-entered list as complete.
- **Explicit claims with any style.** Select cells and a digit, then choose **Must go here**. Name the source if several make sense, such as row, box, line or cage. For a single cell, offer **Only these digits**. Support promoting existing marks in one action. Preview the sentence before committing an ambiguous selection. Make the same action reachable by touch and keyboard.

Ask about meaning in the player’s own terms. “When you write 34 in the middle, can the cell still be something else?” Try “Sometimes” and “Never” against the same example before remembering the preference. Let someone say “Only check what I explicitly marked.” Offer **Show me another notation** as a temporary demonstration on the same position without rewriting their notes.

Store the source, candidate locations, required count or allowed values, dependencies and history action. Distinguish “at least one” from “exactly one.” A repeatable sum need not use a digit just once. A cell can support several independent claims. Editing one must preserve the others. Keep these private to the attempt, separate from given marks, setter intentions, art, exports and published rules.

### Example for testing a custom interaction

On a classic 9×9 grid put a six-cell Renban on R1C1–6. Place 4 at R2C1 and R5C6. Every six-digit run includes 4. The two placed 4s leave R1C4 and R1C5 on the line. Both locations have solutions. R3C4 sees both, so it cannot be 4. Removing the Renban allows R3C4 = 4.

Let the player record “This line needs a 4 in one of these two cells.” With only direct placement warnings, a penciled 4 at R3C4 stays neutral. With consequences of recorded claims enabled, flag it and let the player inspect both witnesses. Leave 5 and 6 alone even though the same line requires them. If one of the two locations later becomes impossible, let the player narrow the claim. Optionally draw attention to the surviving location. Filling it is a separate action.

## Preserve follow-ups

**Red ink and mistake checking answer different questions.** A crossed-out 2 in a complete list of 234 is compatible with a correct answer of 3. A clean-looking list of 45 can exclude that answer. A player may want either kind of feedback independently.

| Control | Proposed starting behavior | Optional help |
| --- | --- | --- |
| Candidate generation | Off | Populate according to a stated rule set, such as ordinary houses or selected variant basics. Keep generated content distinguishable from manual notes. |
| Automatic removal | Off | Remove conflicting marks with an inspectable record of changes. Keep this independent of generation and preserving marks underneath placements. |
| Mark conflicts | Offer direct placement conflicts without erasing anything | Extend to immediate consequences of the player’s explicit claims. Distinguish conditional conflicts from independently proved ones. Show the reason on request. |
| Follow-up cues | Let the player clean up the mark and explore | Optionally flag a last remaining location or list. Keep it distinct from a conflict. Never fill a digit without an explicit action or separate opt-in. |
| Mistake checks | On request | Offer a quiet indicator or delayed notifications. Avoid automatic answer checks during ordinary play. |

For **234**, placing a visible peer 2 should flag only the 2. Include a noncolor cue and accessible reason. Clearing the 2 leaves 34 for the player to compare with another 34. Do not propagate an undiscovered pair or start a chain of new deductions under this setting. A flag is derived from the current position. Erasing the placement removes its reason. Undoing cleanup restores the red 2 if still blocked. Show a covered mark in the last action when useful. Never change hidden marks or leak unseen clues through fog.

## Check work without interrupting the solve

Offer **Check now**, a persistent small indicator, a delay after the last edit, or notification only after the next distinct move. Allow checks to stay off. Treat a multi-cell gesture or a list entered over several keystrokes as one edit for checking purposes. A correction before the trigger cancels the alert. Selection changes and opening menus are not moves.

- Check placements by default when requested. Add completed cell lists, box locations and explicit claims only when their meaning is known. In a unique puzzle a completed cell list must include the correct digit. A committed set of box locations for 7 must include the actual 7. Extra possibilities are allowed. Do not check personal ink, in-progress edits, or covered stale notes as current assertions.
- For a verified unique answer, compare each commitment with that answer. For multiple answers, test whether **one** valid completion satisfies all current commitments together. Never reject a valid branch because it differs from a sample solution. Passing this check establishes compatibility only. A bad starting puzzle, unavailable key, timeout or canceled check needs distinct feedback. Respect reveal rules.
- Offer a quiet indicator with a text equivalent. Use green for **No conflict found**, red for **Conflict** and a neutral state for **Unchecked**. Show what was checked. On request, reveal the history event first, then the affected claim and reason. Let the player try fixing it before disclosing a value.
- Preview the transition into the current conflict on the active undo branch. A later correction can make an older error irrelevant. For a joint conflict, show which action made the commitments incompatible without assigning blame to that action. Offer an explicit undo to before the event and preserve redo. Never rewind automatically.

Keep direct feedback local to changed cells and indexed claims. Run optional solution checks in a cancelable worker keyed to the current attempt and revision. Discard stale responses after edits, undo or puzzle changes. Keep private assistance and history out of puzzle files and the True Candidates hot path.

## Implementation starting points

The current [entry code](src/marks.ts) supports separate center and corner marks, optional cleanup and optional erasure beneath a digit. Both destructive preferences start off in [Playtest](src/app.ts), which already stores undo and redo snapshots. The [board](src/board.ts) colors solver eliminations separately from ordinary pencilmarks. A persistent conflict on individual player marks and a history-based mistake indicator are proposed additions.

The solver already handles [Renban requirements](src/variant-logic.ts), [required digit groups](src/grouped-links.ts), [star capacity](src/star-packing.ts) and [route degrees](src/route-rules.ts). Search filters can be stronger than the intended lesson. Teach only the portions with an explicit, replayable argument. Existing [layout rehearsal](src/layout-rehearsal.ts) covers selected count, shading and run puzzles.
