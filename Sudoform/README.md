# Pencilshire *by Rangsk*

Pencilshire is a desktop and mobile app for creating, testing, and solving grid-based logic puzzles. The browser runs the editor and a TypeScript solver locally. It uses Web Workers and SVG, has no runtime package dependencies, and requires no account, solver service, .NET runtime, or WebAssembly.

[Development plan](ROADMAP.md) · [Requirements, design decisions and reference puzzles](DESIGN.md)

## Run locally

Use Node 24 and npm from the `Sudoform` directory.

```sh
npm ci
npm run dev
```

Open [the local editor](http://127.0.0.1:4173/). Set `PORT` to choose another port. The development server binds to loopback. Rebuild after editing the source.

`npm run build` produces a static site in `dist/`. The default page and the portable `dist/Pencilshire.html` include the editor, styles and solver worker in one file. Use `/modules.html` to debug the individual ES modules. For phones that only preview downloaded HTML, open the hosted site in a browser.

### Existing projects

Pencilshire was previously called Sudoform. The original site address, saved puzzles, custom grids, rule library and preferences still work. Editable downloads now use `.pencilshire.json`, `.pencilshire-grid.json` and `.pencilshire-rules.json`. Open older files with the same tools. The JSON format identifiers and browser storage keys stay unchanged.

If you use the offline file, keep the same file name and location to retain access to browser storage where possible. Export important drafts before switching paths or devices. The build also produces `Sudoform.html` for existing bookmarks.

### Open a puzzle link

Paste a direct player URL on the setting board, use **Puzzle menu → Paste puzzle link**, or open `#puzzlink`. The preview works locally, including in the portable build. Search examples by name, rule or size. Try `rooms`, `visibility` or `3x5`. Press Enter to preview the first match. **Examples** returns to the filtered list. Check uniqueness if useful, add author credit under **Rules and credit**, then choose **Open a copy**. Canceling leaves the active puzzle alone. Penpa+ links go to the existing import options.

- **Sudoku** accepts 4×4, 6×6, 9×9 and 16×16 standard boxes. Six uses two rows by three columns per box.
- **Minesweeper** and **Creek** accept grids from 2 to 16 cells on each side. Squares of order 4–16 open in the main editor. Other sizes open in [Custom grids](#puzzle-types-creek-and-count-hints). A printed mine count of zero is a safe cell with no neighboring mines. A blank has no count. The older Creek template has different color rules and stays available for existing work.
- **Nurikabe** accepts square grids from 4×4 to 16×16 and positive numbers. The player accepts an empty sea for a single island covering the whole board. **Allow an empty sea** preserves this rule as you edit, while older projects still require sea cells.
- **Kuromasu** (`kurodoko`), **Cave** and **Kurotto** use squares of order 4–16. **Must appear → Dark (puzz.link)** requires at least one dark cell, even after erasing the last clue. A Kuromasu empty circle or Cave question mark fixes a light cell. Use **Light** or **Cave** to paint one. In Kurotto, **Blank** is a light circle with no count. A zero rules out dark neighbors. **Compare cell** shows the answer count after each replacement. For sight clues, teal highlights a possible view. **Undo stroke** restores a change to the required colors or circle style. For player export, keep Kuromasu numbers circled and Cave numbers plain.
- **Tapa** accepts square grids of order 4–16. Printed run order is preserved. The [wildcard option](#tapa) stays on for imported player puzzles, even after deleting the last wildcard.
- **Yin-Yang**, **Cross the Streams**, [**Nonogram**](#nonogram) and **Fillomino** accept squares of order 4–16. For Yin-Yang, require both colors to connect and prohibit solid 2×2 squares of either color.
- Cross the Streams keeps **Allow all light** on for imported links. Clear the last required run to see its effect. The player supports up to half the grid size rounded up in run symbols per line. Its `*` can cover zero or more runs, and `?` covers one run. Pencilshire’s `0` forces the whole line to be light and has no matching player symbol.
- Fillomino links preserve sizes through the full board area and individual border segments, even when they do not enclose a region. **Join** and a smaller maximum size are extra public rules, so either prevents export.
- **Kropki**, **Minarism** and **Skyscrapers** use rows and columns only, on squares of order 4–16. Kropki links require both negative rules with ratio 2, difference 1, and **Either dot color covers ratios and differences**. Tap a dot color, then an edge. **Compare** shows answers gained and lost. Use **Draft markers** to make blank edges undecided, then settle them before exporting.
- Minarism accepts one difference or inequality per edge. Draw from the smaller digit to the larger one. For Skyscrapers, tap beside a row or column to compare possible totals and see an example skyline from that side. Skyscrapers links also preserve given heights.
- **LITS**, **Aqre**, **Star Battle** and **Rooms of Factors** accept square grids of order 4–16. Tap a room to inspect its LITS shapes or compare Aqre counts. Zero means no dark cells. **Align counts for puzz.link** moves each number to the top of its room’s leftmost column in one undoable edit. Export shows a notice when the player will move a number.
- Star Battle opens in **Region impact**. Each region must be connected and have the same star quota as each row and column. Factor rooms open as TomTom multiplication cages on a Latin square. Blank outlines are allowed. Cover the grid once with connected cages. The player draws room walls and omits multiplication signs.
- **Battleships** and **Statue Park** support square boards of order 4–16. The preview shows the fleet or shape bank. Use straight ships and specific parts for Battleships. Generic occupied dots need a specific part before export. Statue Park accepts connected pieces up to 16 cells, including repeated or hand-drawn shapes. A 4×4 player link allows a single piece to cover the entire board.
- **Kakuro** and **Kakuru** support [split clues and surrounding sums](#kakuro-and-kakuru) on 2–16 cells per side. Player links include the block pattern and totals. Use a Pencilshire file to keep extra digits or drawn rules.
- **Cojun**, **Ripple Effect** and **Meander** accept rectangular [number rooms](#number-rooms) up to 16×16. Each room needs 1–16 cells. A player link can include the rooms and givens. Keep extra drawn rules, mixed settings and intentions in the Pencilshire file.
- **Simple Loop**, **Numberlink** and **Arukone** use square grids of order 4–16. Simple Loop needs only blocks and at least one open cell. Numberlink uses numbers and allows unused cells. Arukone uses letters and visits every cell unless you choose **Partial**. Editing coverage changes the exported rule. Each label must occur exactly twice.
- **Slitherlink**, **Masyu** and **Yajilin** open directly in the grid editor with the count, pearl or arrow brush selected. Each side can be 2–16 cells long. Under **Save and share → Copy or open puzz.link**, copy a link to the current clues. Cutouts, fixed segments and fixed shading prevent export. Use intentions for private marks. The original source and author are in **Title, rules and board positions**.
- Yajilin’s **Gray clue cells** option switches unnumbered blockers between gray cells and question marks. Numbered arrows count through other clues. The player can accept some degenerate layouts with no loop. Pencilshire explains and blocks those links. An invisible blocker in a plain player link also needs correction in the player.
- For a regular project, **Export → Copy puzz.link** writes the current clues. The original link stays in the puzzle menu after edits. Unrepresentable rules, given marks, hybrids, a global mine total and fixed marks without a player equivalent block export. The export panel explains why. The link omits the title, credit, private intentions, solving notes, answers and play progress. Keep an editable file for the full project.

### Open a Penpa+ puzzle

Choose the puzzle title → **Import from Penpa+** or open `#penpa`. Paste a direct [Penpa+](https://github.com/opt-pan/penpa-edit) solve link. The browser decodes it locally, including in the portable app. Open a shortened link yourself first and copy its full address.

- Use a supported puzzle type on a complete square grid from 4×4 through 16×16. Extra canvas margins are fine. The star quota comes from the number above the grid. If it is missing, select the quota.
- **Cross the Streams** reads top and left margin clues in order, including wildcards. Check the preview when formatting strokes are omitted. A single number per line without a wildcard needs a Cross the Streams title to distinguish it from Skyscrapers.
- **Aqre** reads room borders with centered or upper-left counts. If the drawing could be a TomTom, choose how to interpret the numbers. When only the outlines are present, choose Aqre in the room menu.
- **Minesweeper** reads plain counts, including zero, with optional mine-symbol checks. Choose the game if those numbers could also be another kind of clue. The drawing supplies no overall mine total.
- **Battleships** reads the drawn fleet, ship parts, water and totals along the right and bottom. **Statue Park** reads the piece bank and circles. Choose how to interpret any additional gray cells. The answer never supplies a missing piece or decides what gray means.
- **TomTom** reads small corner results inside bordered cages, including zero, explicit operations and hidden operations. A question mark or a blank outline has no arithmetic effect. Tap a cage to try possible results, or choose **Save without a result** to keep an outline. Review the preview for omitted marks, repositioned clues and decorative gray cells. A supplied Latin square is checked against every numbered cage.
- **Skyscrapers** reads the outside numbers as visible heights and keeps any interior givens. Check the directions in the preview. The copy has row and column uniqueness with boxes off. A frame around a manually drawn margin must be complete.
- **Fillomino** reads positive sizes inside the grid. When every number is 1, 2 or 3, choose between Fillomino and Slitherlink. A Fillomino key must supply the remaining numbers and all internal borders. The importer checks both and saves only the original clues.
- Black and white pearls open as Masyu. Plain numbers from 0 to 3 can represent different puzzles. Check the Slitherlink interpretation in **Compare rules** before opening. An embedded solution must use the correct center or border layer and satisfy every clue. Neither the answer nor the original link is saved.
- Question marks in Tapa require explicit confirmation that each stands for one positive run. If zero or another rule applies, leave this option off.
- For a drawing with just room borders, choose **LITS** or **Star Battle**. The importer suggests a game from the question. A LITS room may have a decorative fill covering the entire room. Partial shading is rejected because it might be a clue.
- Review the grid and **Compare rules**. Custom instructions stay in the preview. Only the standard rules apply to the copy. Inspect any omitted marks such as decorative shading before opening. Wildcards, rotated boards, partial answer checks and other unsupported clues may prevent import.
- If an answer key is present, Pencilshire checks it against the clues. **Check uniqueness** runs a separate search. Stop a long check at any time.
- Use **Open as** to create an editable copy with its own title and author. The source link and answer key are left out. Existing projects remain available under **Local puzzles**.

## Try an edit that changes the answer

Open the puzzle title and choose **Examples**, or append `#examples` to the editor URL. Selecting a draft creates an editable copy and opens its tool. Reopen your own draft under **Local puzzles**.

| Example | Try this | What to look for |
| --- | --- | --- |
| Negative Kropki | Choose **Black dot** on the selected edge, then **White dot**. | A black dot replaces the unique answer. A white dot allows both because either dot color exempts the edge from the negative ratio rule. |
| One Up | Compare the closest repairs with and without keeping all three walls. | The minimum rises from three edits to five. |
| Simple Loop | Tap the top left corner, then row 2, column 3. | One block alone would break every loop. The pair leaves exactly one. |
| Tapa | Change the 1·5 in row 2, column 3 to a 5. | The shading changes and stays unique. |
| Star Battle | Tap the top left region, then row 2, column 2. | Moving a border replaces the only star layout. |
| One grid, two star patterns | Open `#answers`, tap **Count**, then switch between **Digits** and **Stars**. | One digit grid supports two distinct star patterns. |
| One shading, two loops | Open `#connected`, choose **Open editable example**, then compare **Shading** and **Route**. | Four light cells allow one shading with two loops. Five allow none. Six allow three loops. |
| Overlapping sums | Open `#balance`, choose **Open editable example**, then **Find totals**. Tap **−3**. | The shared cell cancels. A − B = 0 allows four answers, −3 allows one and 2 allows none. |
| Return to the bulb | Open `#return-line`, choose **Open editable example**, then try `12342` on the path and **Test freely**. | The sequence reads one 1, but the first and last digits disagree at the bulb. |

**Ripple Effect** opens the original 9×9 Sudoku. For a contrasting edit, add a given on a partial Sudoku. It can only remove solutions. For a rule that depends on missing clues or changing geometry, the same count before and after can hide a complete change of answers.

## Set a puzzle

1. Open **Ripple Effect** in the header to name your puzzle, create a grid, duplicate a project or switch documents. The built-in example has 18 givens and a unique solution. **Grid settings** accepts a given string, with zeros or periods for blanks and A–G for 10–16.
2. Select a digit cell and type or use the keypad. Drag through a path in order, or tap cells and choose **Apply**. Start arrows at their circle and thermometers at their bulb. Start outside clues on the edge and drag inward. Use **Select** or the **•••** button in **Elements** to edit a clue. Click an element name to resume drawing with its most recent settings. The eye hides the artwork in Set while its rule remains enforced.
3. **All constraints** includes line, arithmetic, marker, outside, and global rules. **Custom line** defines a directed table of allowed pairs and a linked color, stroke, and start marker. **Pattern line** matches a sequence across the whole path. **State machine** supports named states, branching transitions and numeric formulas. All three can be reused from the library or selected in a placement survey. Editing one copy leaves the others intact.
4. Under **Fog of war**, paint initial lights. A correct digit clears its neighborhood by default. Adding a dynamic reveal switches to explicit links. Tap a trigger, tap its targets, and apply. Links may reveal distant cells. Include the trigger itself in the initial lights if it should start visible. **Playtest** uses separate entries, notes, and history. Correctness-dependent reveals require a unique solution.
5. **Export** offers a SudokuPad link, SudokuPad JSON, SVG, and editable Pencilshire JSON. Sharing or opening a link discloses its puzzle and any embedded solution to the recipient or service. SudokuPad may shorten long links. The app itself stores drafts in this browser's local storage. Export an editable file before changing devices or clearing site data.

If the live check is still running, Export waits for the result before preparing the SudokuPad link and JSON. **Export clues without an answer** skips that wait for non-fog puzzles and keeps both formats answer-free until you reopen Export. Fog needs a verified unique solution. Editable files and artwork remain available while the check runs.

### Color facts

Turn on **True candidates** on a digit grid, then open **Color facts** in Solver. Tap a cell to see all cells linked by its clone labels and the digits still possible for them. Tap a group in the legend to highlight cells known to belong to it. **Select** brings the highlighted cells back to the editor without adding a rule or changing the puzzle artwork.

Choose parity, low and high (separating the middle digit on odd sizes), thirds on compatible sizes, bands of three, remainders modulo 3, primality or **My groups**. For instance, `123 / 456 / 789` groups a 9×9 grid into thirds. Use each symbol once. A cell gets a color only when every confirmed candidate belongs to that group. A dot leaves the group unresolved. This reads the completed True Candidates analysis and waits on unfinished candidates. It gives the result across solutions without claiming a human derivation. The current view excludes fog, One Up and Fillomino.

Try `#coloring` or **Setting examples → Color before digits**. The nine labels admit eight assignments with 45 known parities and no fixed digit. Select E to see its nine positions. A Little Killer of 28 from R1C5 toward R5C1 includes E twice and leaves a single solution.

### Color logic

Choose **Explain groups** in Color facts to replay deductions in the selected grouping. With True Candidates off, choose **Solver → Color logic** to start directly with parity. Playtest offers a nudge before explaining each step. Tap a cell to inspect its candidates at that point. The walkthrough leaves the puzzle and player marks alone.

On `#coloring` the first two steps use consecutive pairs to establish two independent chains. Plus and minus indicate the two sides of the current chain. The signs have no fixed parity. A through D supply two odds either way. Row 1 needs five, so E, G and I must supply the other three. No digit placement is necessary.

In **Solver → Logical steps**, apply the two **Opposite parity** moves in either order. **Count odd digits** now offers all 27 supporting houses in one picker. Change the house to inspect a different proof. **Check bypass** can find another house even when it gives the same eliminations. Withhold the whole technique in **Logic & bypass options** to test other methods. The solver remembers learned relations when you explore, undo or replay a path. Respecting fog disables color deductions.

The derivation starts with entries, given domains, solved peers and unconditional clues. It intersects clone candidates, projects binary relations onto groups, checks complete house quotas and uses parity in sums and arrows. A separate consistency check can refuse an inconsistent or unfinished position. The trace can stop short of the full answer analysis. It never reads solution masks to fill in missing steps.

### Group steps

Open `#bands` or **Setting examples → Four cells, three bands**. The two middle cells of an entropic line occupy different bands. Both ends have to use the one remaining band. Apply **Same group** to remember this without removing any digits. Now the pencilmarks at the two ends have just one band in common. **Shared group** leaves 4 at one end and 456 at the other.

In **Solver → Logical steps**, choose **Group steps**. Pick a grouping or type your own, for example `125/346/789`. The list shows deductions for that grouping. **All techniques** brings back the other moves. **Automatic** follows parity, entropic and modular clues, groups you’ve learned and saved hints. Changing the view preserves your deductions. The colored legend shows the groups. A plus sign with a subscript marks a learned link, independent of signs with other subscripts.

Group steps use allowed digit pairs, including custom pair tables. With three groups, two cells that both avoid the same two different groups match one another. In a complete house, a linked set can take all its places in a group or none. If a row only needs one more low digit, neither of two linked cells in that row can be low.

Choose **Write hint** on one of these steps to keep the grouping with your nudge. A matching hint works in Playtest even if the player never opens the grouping picker. **Check bypass** can credit a different route that independently resolves the groups. Group steps are unavailable while respecting fog, on One Up and on Fillomino.

### When groups identify a digit

Open `#intersections` or **Two lines, one digit** in Setting examples. The lines share their ends. Follow either line first. The entropic line puts both ends in one band. The modular line puts both ends in one remainder class. **Combine groups** shows that each intersection contains just one digit. The two cells have to match even though their actual value is still unknown.

Apply the step, then **Track a label**. Pencilshire uses a printed letter if one is available for this digit. Otherwise it creates a temporary one. Applying **Shared candidates** narrows both lists to 2–8. Try **Playtest → Hint** for the four nudges. Undoing the proof removes the temporary label. It never changes the puzzle artwork.

### Tracking an unknown digit

Try `#identity` or **Setting examples → One digit, two labels**. All six digits fit every square across the 57,600 solutions. Yet in the bottom row only R6C3 can be C. After that, the only place for B in that row is already labeled A. Apply **Merge labels** to work with A and B as one unknown. Their shared digit is still undetermined.

With clone clues on a digit board, choose **Logical steps → Track a label**. Green cells are known copies. Question marks show places still compatible with the deductions so far. Select a letter or tap a labeled cell to see its shared candidates. **Steps for** filters the move list. A proposed match shows `=`, and `≠` rules out the label without removing a particular digit. Teal corner letters are local to the walkthrough. They leave the clues unchanged.

The solver uses complete active houses for label placements, pointing and claiming. Two letters may represent the same digit unless the clues or deductions separate them. Label moves participate in undo, hints and bypass search. Label tracking is unavailable while respecting fog, on One Up and on Fillomino boards.

### Comparing cells across solutions

From **Track a label**, choose **Compare across solutions**. Or open **True candidates → Color facts**, select a reference cell and choose **Compare**. Tap a second cell. The map checks whether it must match the reference (=), cannot match (≠), or can do either (±). An ellipsis means the check is unfinished. **Check deeper** retries with a larger budget. Switch from digits to parity or the partition chosen in Color facts. Tap an example to inspect a supporting solution.

In `#identity` the digit at R3C6 always matches R1C1. In `#coloring` select A and compare parity with E. Four of the eight solutions match. Exact counts appear when the initial search finishes within 32 answers. Otherwise the map tests existence in each direction. One answer can establish possibilities for every cell. No missing example is called impossible without a proof.

In Set mode choose **Intend same** or **Intend different** to review the relationship with your other goals. **Save intentions** keeps it private in the editable project. This reuses the custom pair rule with a table for the selected grouping. Public answers and SudokuPad exports remain unchanged.

### Guided hints

Open `#hints` or **Setting examples → A guided solve**. Four setter hints take the nine labels from two parity chains through counting and a Little Killer. Try the 28 before counting. Use **Explore all steps** to take a different route and **Try hints** to return. The two numbered signs in a group represent opposite parities. Separate groups can flip independently.

In **Solver → Logical steps**, choose any available digit step and press **Write hint**. Edit the first nudge and optional direction. **Hints** lets you change priority, edit or delete hints and attach an unavailable hint to the selected step. The first matching hint wins. A solver prompt fills gaps. The setter’s prose is commentary. Pencilshire generates the explanation and action from a fresh deduction, including the chosen supporting house. It skips known conclusions, accepts already completed parts of an elimination when the remaining proof matches, and withholds the hint if the evidence changes.

In **Playtest → Hint**, reveal **Where to look**, then **Explain**, then optionally **Apply step**. You can undo steps and close and reopen the walkthrough on the same entries. The walkthrough is separate from your grid and notes. A bounded worker check looks for a consistent solution before offering a hint. If unfinished, it withholds guidance. Digit hints are unavailable with fog and Fillomino. Save the editable file to keep hints. They are absent from SudokuPad and SVG exports.

### Rehearse hints

In Set mode, choose **Solver → Rehearse hints** on a digit puzzle with saved hints. Or open **Logical steps → Hints → Rehearse hints**. You can try a new priority order and save it before running the check.

- Start from the printed puzzle or, after applying steps, select **From here**. The rehearsal stops at the first missing hint. **Open step** returns to the position just before that deduction. Choose **Write hint** to cover it.
- **Use solver steps between hints** continues using the normal Playtest fallback. The report distinguishes hints you used, already known results, proofs reached another way, changed evidence and hints that never came up. Extend a 32-step rehearsal to 128 or 256 steps. Closing or restarting cancels outstanding checks.
- **Check hint bypasses** looks for another way to reach each hinted conclusion from its own position. Open a found route to step through it. You can stop and continue the checks. Change the per-hint search limit and whether to withhold the entire technique in **Logic & bypass options**.

Try `#bands` for a gap, or `#hints` for an alternate house (switch back to **Set** first). The report covers one priority order. A failed search is inconclusive. A stalled digit walkthrough can still have solutions.

### Test a deduction

Open `#deduction` or **Solver → Logical steps → Test a deduction**. Tap a target and choose its allowed digits. **Compare cells** tests whether two digits must match, differ or share or split parity. Select clues, houses and current candidates independently. **Add touching clues** expands the selection by one layer.

Try **Why is the bulb odd?** Open the local counterexample. The arrow permits 1 + 1 = 2 when no house is selected. Cite the white dot between the addends. Consecutive numbers have opposite parity, so the sum must be odd even without Sudoku houses.

- **Cited premises** uses only the checked rules. An unchecked given or candidate list is absent. Only highlighted cells participate in the local example.
- **Whole puzzle** uses the public puzzle and current logical position. Neither check assumes private intentions. Tap either verdict to inspect a witness on the grid.
- A proof requires a consistent starting point and no counterexample. An unfinished search stays open. Try **Check deeper** or a smaller scope. **Trim premises** tests removing one item at a time and may find a smaller sufficient set. Other proofs can exist.

This first version checks conclusions on fixed digit grids without fog. Global and negative constraints still count in the whole puzzle. Local selections include self-contained clues such as arrows, dots, machine paths and custom pairs. A checked candidate list is an assumption in this proof. Its own derivation and any written explanation need separate review.

### Make a technique

In `#deduction` choose **Add touching clues**. The eight local assignments give four possible sums. Tap **3 × 2** twice to see both orders of 1 and 2. **Use these digits** strengthens “odd” to 3, 5, 7 or 9. A case list appears only when complete, for at most six cells and 48 assignments.

Press **Make technique**, give it a name, and optionally provide a first nudge. **Save technique** takes you to matching logical steps. Select the second arrow, then **Inspect proof** or **Write hint**. A nudge is a suggestion for the hint author. Saving that hint attaches it to this particular deduction.

The pattern remembers ordered roles shared by connected clues. The same method can match a bent or rotated arrow, a reversed white dot or a new set of digits satisfying a candidate condition. A directional pair keeps its direction. The solver checks every proposed match using the actual local rules, houses and recorded candidate requirements. The same line can pass on one region layout and fail on another. A failed, inconsistent or unfinished check supplies no step. During a solve path or bypass search, the solver reuses the local proofs and checks the candidate requirements at each position.

Save up to 32 techniques in an editable project. Each needs a single allowed-digit conclusion, up to eight connected clues on at most 32 distinct cells, and up to eight houses containing at least two of those cells each. All candidate requirements and the target must be on the clues. A matching position must have narrowed to those candidates or fewer. Comparisons between cells remain available in the inspector.

### Technique library

Open **Solver → Techniques** or `#techniques` on a fixed digit grid. Choose **Discover** and search by clue, creator or name. **Try example** opens a new editable puzzle. **Check here** tests the pattern on the current board before installation. In **Odd bulb**, A is the bulb and B and C are the shaft cells. A white dot connects B and C. **Triple bulb** uses a black dot instead. **Linked thermometers** follows two thermometers through a shared cell.

- **Pin** keeps a favorite in **My library** on this browser. **Add to puzzle** embeds a copy. **In puzzle** shows the current matches and lets you inspect the proof, see the live steps or remove the technique. The older candidate forcing tool is under **Forcing tests**.
- **Remix** keeps the original credit and creates a separate technique. Try changing the target or allowed digits. A refuted match supplies no move. Use **Inspect issue** to see why. A saved technique can also have no matches yet.
- **My creations** keeps the techniques you save to your library. **New revision** preserves older revisions. Use the labeled replacement action to move a project to another revision. Hints need the same proof and revision, so review them after a switch.
- **Export** sends the selected definition to a `.pencilshire-technique.json` file. It includes the named clues’ rule signatures, shared cell positions, recorded candidate conditions, conclusion, credit and optional nudge. Review the nudge before sharing. **Import** pins a definition. A recipient can inspect and test it before adding it to a puzzle. No accounts or upload are involved.

### Choose a clue value

Select **Full Rank** (`#full-rank`), **Sandwich**, **X-sum**, **Skyscraper** or **Hidden Skyscraper** and tap a margin to look inward. Tap an existing clue to replace it. For **Little killer**, drag diagonally from the edge. Tap a possible value to fill the input or type your own, then press Enter or save. Color and value stay independent.

A **Skyscraper** clue counts record heights. A **Hidden Skyscraper** clue between bars gives the first height blocked by an earlier building of equal or greater height. Read 3 → 4 → 2 → 1 from the clue side. The visible count is 2 and the first hidden height is also 2. Read it backward and the visible count is 3, with 3 hidden behind 4. A strictly rising line cannot have a hidden clue.

Select a height or count to see one possible skyline in reading order. Teal bars are visible. In the hidden variant, the purple underlined height is the first blocked one. The example respects the current intentions filter. Editing or removing a clue updates the available choices. SudokuPad receives the clue and rules.

Draw a **Killer cage**, **Sum cage** or **Lunchbox** and tap a suggested sum to place it immediately. The brush stays active for the next clue. On desktop, type a sum and start drawing the next clue. Press Enter to finish the last one. Each clue has its own undo. When editing an existing clue, tap a value to preview it, then choose **Save changes**. Killer and Lunchbox require different digits. A Sum cage allows repeats where the other rules permit them.

Choose **TomTom** (`#tomtom`) to start with a 6×6 Latin square or draw a **TomTom cage** on a digit grid. Type `24*` for a product or press **Hidden** (`?`) to accept any operation. Subtraction and division start with the largest digit. The other digits can repeat wherever the grid allows. A negative result or zero is valid.

Changing the operation updates the possible results. Tap one to see an example calculation and save it as the clue. Counts use the True Candidates cap. A hidden operation can give several possible clues for one solution, but each solution counts once per clue. **Keep all intentions** limits examples and counts to answers matching your private goals. A partial list leaves unconfirmed values open.

For a **Rellik cage**, choose the sum to forbid. A cage marked **≠17** can never contain 8 and 9 together or a triple like 2, 6 and 9. Digits cannot repeat. Check the counts below the choices to see how many solutions each clue would leave. One solution can satisfy several different clues. Editing a clue removes its old restriction before checking replacements. SudokuPad receives the ≠ label, the no-repeat flag and the written rule. It does not check forbidden sums.

For **Lines and arrows → Lunchbox**, start at the cell that should carry the clue. The digits strictly between the smallest and largest digits in path order add to that clue. On 6 → 2 → 5 → 8 → 4 the clue is 5. The 6 and 4 are outside the summed section. A clue of 0 makes the smallest and largest digits neighbors. Lunchboxes can be used in rule groups and on custom grids with or without zero. They require a filled path and are unavailable on deconstruction grids.

The small number under each choice counts solutions left. Green marks a proven unique answer. On a small solution set one pass counts all the choices. On open puzzles **≥** marks a lower bound. A bigger lower bound need not mean a less restrictive clue. **Found so far** leaves unlisted values open. When replacing a clue the worker first removes that instance. **Keep all intentions** previews only answers meeting every private goal. It changes neither the public rules nor what gets exported.

**Full Rank** orders all rows and columns read from both ends. On a 9×9, #1 is the smallest of 36 entries and #36 is the largest. A clued entry may never tie. Enable **No Full Rank ties** in Global rules to extend that restriction to every entry.

## Intentions

Select cells on the board and open **Solver → Intentions** or search for **Intentions** in Tools. Drag to add or remove cells. Choose a set of digits, or a state such as Star, Egg or Dark. Choose **Every cell**, **At least one**, **None**, **Exactly**, **At least** or **At most**. Use **Add intention** to test another goal, then save.

For example, select r1c1 and r1c2 in classic Sudoku, choose 5 and **At least one**. **Intended solution** tries to put a 5 in that pair while meeting every other intention. **Counterexample** shows a public solution with no 5 there, if one exists.

- **Forced** means the public clues already guarantee that outcome. **Still open** means both outcomes are possible. **Impossible** means no public solution achieves it. Two individually possible goals can conflict. The editor checks compatibility separately.
- **Live** updates the summary as you edit. In Set, **Show solution** respects all saved intentions. Playtest, uniqueness checks, public candidate counts, placement surveys and logical steps ignore them. Intentions are private construction data in the browser and the **editable Pencilshire file**. They are absent from SVG and SudokuPad.

### Private rules and clue suggestions

Select **Move to Intentions** on an element, or choose an existing clue inside Intentions. Require the entire rule to match or fail. **Make public** returns a positive rule to the grid. A private dot does not grant an exemption from an all-given rule. Moving a mark can therefore make the intention impossible. Negative rules use the remaining public marks. A region-dependent private rule uses each answer’s actual partition.

Use **Save & find clues** on an open intention, or **Solver → Find clues** (also available at `#suggest`). Pick an intention to force, or aim for one complete solution. All proposals preserve the same answer satisfying all intentions. Inspect the clue, intended answer, an alternative it rules out and, when available, an alternative that survives it. Gold marks differences. The suggested clue stays private until **Add clue**, and the addition is undoable. Restrict placements to the selected area or keep them away from the goal cells.

- Choose givens, dots, XV, two-cell killers, three-cell arrows, thermometers and renbans. Layout givens, route visits and steps, Fillomino sizes, joins and borders appear on the matching layers.
- With a complete answer set the finder ranks by counterexamples removed and then flexibility preserved. It lists up to 300 results. Above the cap it ranks from a sample and probes up to 48 suggestions. A forced label still requires a proof against the public clues. An unfinished check stays unresolved. It skips markers that might alter negative rules. It searches around one compatible answer, so useful clues for a different intended answer can be absent.

### Review clues

**Solver → Review clues** (`#review`) checks the effect of removing each clue individually. Compare the current answer with a witness that becomes possible without the selected clue. A redundant clue preserves the complete public answer set. For linked markers, extrema and other interactions, the checker compares both sets when each has at most 512 answers. Unfinished comparisons stay unresolved. Optionally protect a single forced intention instead. This narrower check can permit additional solutions.

Remove one clue and run the check again. For example, every given in a completed row could be redundant in isolation, even though removing all of them would change the puzzle. A clue can also be valuable for the intended solve path even when it is redundant for uniqueness.

## Grid rules and layouts

Open **Grid settings** for standard boxes, a Latin square, free digits or a standalone layout. On the current digit grid, toggle row, column and region uniqueness independently. Uncheck all three to allow repeats. Regions stay available for drawing and Region Sum Lines. Box indexers, disjoint groups and region uniqueness still need full-sized regions. On a repeating line, Sandwich requires exactly one of each end digit.

### Partial jigsaws and extra regions

Choose **Grid settings → Partial jigsaw** to start with row and column uniqueness and no boxes. Draw an area of up to N cells, then choose **Add & next** for another area. Each outline prevents repeats. A full area uses every digit, a smaller one can omit digits, and cells can belong to several areas or none. The outlines export as no-repeat cages. They are independent of painted borders for Region Sum Lines.

On an existing grid, use **Extra region → Grow** (`#grow`). Tap or drag to add cells. Start on a selected cell to erase. Each number is the solution count if you add just that cell. **×** means the extension is impossible, **?** means it is still unchecked and **4+** proves at least four solutions. Change **Count cap** to trade speed for detail. Select **Count only solutions that fit all intentions** for a private count. Tap a saved outline with the Extra region tool to revise its cells. Removing a cell can restore solutions.

Select **Snake Egg**, **Star Battle**, **Tapa**, **LITS** or **Yin-Yang** under **Puzzle layouts** or search by name. Choose **New puzzle** for a standalone board or **Current digits** to attach one independent layout to the current puzzle. Change the order of a new puzzle in **Size**. New puzzles leave existing projects in the puzzle menu. Use **Edit** on the solver panel to reopen a layout.

- **Snake Egg** uses one orthogonal path with diagonal self-contact allowed. Enter egg sizes separated by commas, repeating a size once for each egg of that size. Each size is between 1 and the board order. Paint snake cells, egg cells, either end, or a specific egg size. Ends are optional. A 5×5 example has sizes 1, 2, 3 and 4. Mark r3c1 as an end and r1c5 as size 1 for a unique layout. In hybrids, a size-k egg contains 1 through k once each.
- **Star Battle** uses an exact count per row and column, optionally per drawn region. Stars cannot touch, even diagonally. A 4×4 board with one star per row, column and box has two layouts. Attach it to a blank 4×4 Sudoku and select **Odd** to get 104 joint answers. Allowed digits constrain stars only.
- **LITS** uses connected four-cell shapes in purple rooms. **New room** makes one room per stroke. **Extend room** takes the room where the stroke starts and adds the cells you drag through. A cut can split an old room into separate pieces. **Inspect** shows the supported shapes in the selected room with independently capped answer counts. Select one and use **Add shape to Intentions** to target it privately. The room map and public shading clues export to SudokuPad. The map is separate from Sudoku regions.
- **Yin-Yang** uses two independent states per cell. Configure connectivity and solid 2×2 exclusions by color. In a hybrid, allowed digits restrict dark cells only. Use the original **Shading** tool for a fixed digit-to-color mapping or a separate scratch sketch.

**Clues** shows the public marks. **Forced** tests what all complete answers agree on. **Example** cycles through up to ten witnesses. **Impact** shows how many answers survive adding the active clue, including endpoints and egg sizes. Change the brush to repeat the survey. A cross means impossible, and a plus means at least the displayed count. With the Snake brush, solid links are required, dashed links are possible, and missing links are impossible. Drag to paint and use **Undo stroke** to compare. Large searches can take time. Use **Stop** or change a clue to cancel.

**Count** defaults to layouts for a standalone puzzle and joint answers for hybrids. [Count distinct](#choose-what-counts-as-an-answer) lets you switch layers. **Check digits and layout** tests uniqueness of each part separately and can show an alternative with changed cells highlighted. In **Playtest**, switch between **Layout** and **Digits**. The human logical steps currently cover digit rules only. SudokuPad receives clue graphics and rules, plus a verified digit solution when available. Use Pencilshire for layout validation or custom house settings.

For Tapa and LITS, tap **Check** in Playtest after shading the dark cells. Unmarked cells can stay blank. Pencilshire checks that exact shaded set first. If more cells need shading, it still checks whether you can finish from your current marks. A light mark keeps a cell out of every completion.

### Rehearse layout hints

In **Set**, open **Solver → Rehearse layout hints** on a square count template, Yin-Yang, Nonogram or Cross the Streams. Try the Yin-Yang example under `#puzzlink`. On a phone, **Solver** is in the bottom bar.

- **Next step** applies the displayed deduction to a temporary board. Choose a different deduction under **Available steps**, or use **Previous** and **Start over** to explore a different path. The rehearsal leaves both your puzzle clues and your playtest entries alone.
- Choose **Write a setter nudge → Save nudge** to add your own prompt to the project. **Next gap** follows the first currently supported saved nudge at each position and stops when none apply. Go back to inspect a skipped step. Playtest still reveals the prompt, explanation and move separately.
- The solver checks the deduction. It cannot verify the wording you choose. Local nudges require matching evidence, including the relevant rule. Connection nudges also require the same visible marks because a distant opening can remove a bottleneck. The separate [digit hint rehearsal](#rehearse-hints) includes automatic bypass checks.

### Shading hints

Choose **Playtest → Hint** to check a position. The same deductions work in custom count puzzles and on rectangular count boards when the corresponding rules apply. A 2×2 can force a mark to avoid a solid square. When both colors must connect, alternating colors around a square or along the outside edge would force two paths to cross. With just one connected color, look for a gap every path needs or an area no path can reach. The preview outlines the evidence before showing the move in green.

### Puzzle types, Creek and count hints

Open **New grid → Browse or create puzzle types** or `#types`. **My Library** starts with Creek. **Discover** includes Cross Count and imported types on this device. Pin favorites or search by creator, name or rule. **Remix** creates a new type with credit for the original revision. **My Creations** keeps locally authored types even after you unpin them.

Choose a grid size, then **Create type** or **Remix**. Tap the squares each vertex or cell number should count. Choose dark or light, badge and ink for each tool. Use **Add cell tool** or **Add vertex tool** to combine both in one puzzle. Connectivity and forbidden solid 2×2 blocks apply to the whole grid. Cells outside the board never count. The editor supports one tool per anchor type on two-color grids. Ordinary one- and two-tool files use versions 1 and 2. Independent color requirements or a fixed numbered-cell color need version 3.

For a standalone rectangle, choose **Use on → Rectangle**, set **Width** and **Height** independently from 2–16, then select **Use**. Reopen the draft in **Custom grids → Saved grids** (`#grids`). The definition travels with it.

- **Counts** opens the numbered tools. Tap an intersection or cell to compare edits, then save to return to the board. **Marks** lets you drag fixed shading. **Intention** records a private goal. Use **Inspect** to select a cell under **Candidates** without painting it.
- In **Playtest**, open **Hint** for a deduction or record a nudge for the same situation. Undo the move to try your hint. **Reset playtest** clears the entries. Keep an editable file for private work. The public puzzle and artwork omit intentions. In **Save and share**, compatible Minesweeper and Creek drafts without fixed shading can also open in puzz.link.
- **Numbered cell must be** sets a color for cells with numbers, including zero. **Discover → Minesweeper** counts eight neighbors and makes the numbered cell light. Remixes can require dark or leave either color available. Removing the clue releases the color requirement. Explicit shading stays. Each impact option includes both consequences of placing the number.
- **Must appear** can follow the connected colors or specify a different set. **Creek (puzz.link)** requires a dark cell. Light cells connect if present. The original **Creek** requires at least one light cell, and allows all light. Changing this rule can change the answers even when the total is identical.

- **Try example** or `#creek` opens a 4×4 draft. Tap the central 3. With the other clues in place, 3 gives one answer, 2 gives five, and 4 is impossible. **Blank** removes the number. A zero is a real clue. Change **Limit** to count further. Pending counts can be finished explicitly. Stars and exclamation marks check private intentions separately.
- Choose **Discover → Cross Creek → Try example** or `#cross-creek` for a puzzle with both tools. A circle counts dark cells touching its corner. A square counts light neighbors across a side. In the opening, turn the square 1 into three dark neighbors. The circle 1 allows just one of them in the overlap. **Playtest → Hint** shows how this fixes four cells.
- Tap either tool to recall its last position and repeat value. With the grid selected, Space switches tools. Tap any placed number to edit it directly. While painting, touches always go to the current tool.
- Enable **Repeat** and choose a value to paint it with a tap. Tap a matching number again to remove it. Arrow keys move the selection, 0–9 enter counts and Delete clears. Zoom enlarges the targets on dense boards. **Undo** works inside the draft. Saving an existing puzzle commits the edits together.
- **Create puzzle → Playtest → Hint** shows an applicable count or overlap. Choose another step, request its explanation, reveal the marks or apply them with one undo. On the example the central 3 shares exactly one dark cell with the 1 to its left. That forces two dark and two light cells.
- Use **Write a setter nudge** at any of these steps. Your wording is shown when the relevant numbers and local marks match again. Replacing a number clears its nudges. The count deduction uses only its cited clues and marks. Free text is author commentary. A separate bounded consistency check withholds hints when entries conflict or the search is inconclusive.
- **Export** on a type card saves the definition and attribution. **Import type** adds a definition to local storage. The editable puzzle embeds its own copy and carries private goals and nudges. SudokuPad export includes rules and clue artwork. It does not carry Pencilshire’s analysis or hint system.

#### Paint custom counts

Choose **Paint from answer** in the count editor. **Use intentions** asks for a shading that meets all your private goals together. The numbers in **Clue impact** still count public answers. If the goals conflict, you can try a public answer or change the draft.

- Dashed blue numbers are suggestions. Tap one to print it, or drag over several. Start on an existing number to erase. Each stroke is one **Undo**. When zoomed, tap to paint and swipe to scroll.
- Switch between the cell and vertex tools to use the same shading. Zero is a real suggestion. A position stays empty if the stencil misses the board or the numbered cell would have the wrong color.
- **Next** cycles through the sampled shadings that still fit the draft. **Done** hides the guide. Entering a conflicting number manually or changing the digit colors also closes it. Saving keeps only the clues you placed.

Turn on **Impact** while painting. Each badge counts the public answers after one tap. On a suggestion, the tap adds the number. On a printed clue, it erases the number and can restore answers. Green means one, **+** means more than the chosen limit and **…** means the check is unfinished. Use **Finish map** to continue. On a dense board, **Zoom** shows the suggestions alongside their impacts.

The buttons below the board offer up to three additions with the fewest confirmed answers for the active tool. Tap a button to place that clue. Capped counts never win a tie against an exact result. If every suggestion is over the limit, raise **Limit**. On **Cross Creek Sudoku**, try removing the circled 2 and switching between **Full answers** and **Shadings** before choosing another clue.

#### Combine shading with digits

In **Puzzle types → Use on**, choose **New Sudoku + shading** or **Current digits**, then **Use** or **Remix** a type. A separate layout requires a digit grid without another layout. Existing givens, regions, constraints and house switches stay in place. Save the changes together or close to discard. **Remove shading layer** keeps the underlying digit puzzle. Resolve any dependent rules and layout intentions before removing it.

Open **Digit colors** to link the two layers. Choose **Odd** to make every odd digit dark and every even digit light. To allow odd digits on light cells too, turn them on in the Light row. A digit can have one or both colors. **Any** removes the link. This setting belongs to the puzzle. The two stencils can be reused in other puzzles with different digit choices.

Try **Discover → Cross Creek → Try with Sudoku** or `#hybrid-creek`. Tap the circled 2, then switch **Count distinct** between full answers, shadings and digit grids. Every choice replaces that one clue. Private intentions are checked separately.

| Vertex | Full answers | Shadings | Digit grids |
| --- | ---: | ---: | ---: |
| Blank | 7 | 4 | 7 |
| 0 | 4 | 1 | 4 |
| 1 | 2 | 2 | 2 |
| 2 | 1 | 1 | 1 |
| 3 or 4 | 0 | 0 | 0 |

Choose **Create puzzle → Playtest → Hint**. The first move colors the givens. The next compares the light count at R2C1 with column 1, which must contain two dark digits. The cell at R4C1 must be dark. After the shading is complete, the allowed digits and their peers force the numbers. You can select other available moves or save a nudge for a step. Exact color counts apply only to complete, enabled houses with a fixed color for each digit. Hints use visible entries, given candidates and public rules. They are unavailable under fog.

### Tapa

Choose **Tapa** in New grid or Tools. **Edit Tapa clues** reopens the editor. The shading must form one nonempty orthogonally connected group with no solid 2×2. Each number group sits on a light cell. Its digits are the lengths of consecutive shaded runs among the eight surrounding cells, read in a circle in either direction. Zero means all neighbors are light.

- Choose **? Wildcards** to compare partial clues or stamp them on the grid. By default, each ? means one positive run. With **A lone ? can mean zero (puzz.link)**, a single ? allows zero or one run. In a group, each ? always means one positive run. For example, 1? requires two runs, at least one of length one. Both can have length one. Use Undo to restore a previous rule and its counts.
- **Pick cell** shows possible number groups and their solution counts. Tap one to apply it. On a keyboard, focus a cell, type the digits and question marks in the order you want to print them and press Enter. On touch screens, select a group, then tap **Reorder to** to cycle through its distinct arrangements. The answers stay the same. Use Delete to remove a clue.
- **Place clue** works in the reverse direction. Choose a number group to see where it fits. A 1 marks a unique result and a plus marks several solutions. Tap a marker to add the clue. Tap an existing clue to compare replacements.
- **Candidates** shows forced shading. **Example** favors a layout satisfying all private intentions. The count and uniqueness label always refer to the public puzzle. A cross on a placement indicates a conflict with intentions. An ellipsis indicates an unfinished check. Use **Finish check** to try again with an unlimited search budget or **Stop** to cancel.
- Changing one group of exact run lengths to different lengths discards every old solution. Removing a clue can recover previously impossible layouts. Try a 4×4 with **1·1** in r1c1. Three clues in r2c3 each give a different unique solution. They are **5**, **6** and **1·5**.
- **Find clues** can suggest Tapa numbers that support the intended answer. **Review clues** can show an example that breaks a removed clue. SudokuPad receives clue artwork and rules. Playtest the shading in Pencilshire.

### Nonogram

Choose **Nonogram** in **New grid**, search for “picture” or open `#nonogram`. Choose a size from 4×4 through 16×16. **Draw picture** turns each stroke into row and column clues. Start on a dark cell to erase. Each stroke has one undo. **Done drawing** keeps only the clues in the puzzle. **Resume drawing** returns to the same picture while the editor and its margins stay open. To change an existing picture, choose **Example → Edit example**. This replaces fixed paint and all margins, including wildcards.

Try shading two opposite corners on a 4×4. The counter shows two layouts because the other diagonal fits exactly the same clues. **Forced** shows where they agree. Choose a margin and use **Compare runs** to test replacements. **Run rules** can switch to [Cross the Streams](#cross-the-streams). You can also require connectivity and forbid solid 2×2 blocks independently for each color.

A **+** in a margin leaves the line undecided. **0** requires it to be light. **Set blanks to 0** commits every undecided line with one undo. In [player links](#open-a-puzzle-link) an empty Nonogram margin always means zero. Links need exact runs and no fixed paint. Keep wildcards, hybrid digit restrictions and custom color rules in the editable project.

### Run hints

Choose **Playtest → Hint** on a Nonogram or Cross the Streams. Pick a line from **Available steps**, then **Explain → Show move → Apply move**. Undo restores the previous marks. To leave your own prompt, choose **Write a setter nudge**. A line nudge returns when its clue and marks match. Parallel comparisons require the same margins and shading across the board. Nudges stay in the project and are omitted from player links.

The hint shows up to six placements in reading order. It uses every compatible placement to prove the marks, including when only a sample is shown. If ordinary lines and solid-square checks stall, it can compare two parallel lines. Try the 6×6 Nonogram under `#puzzlink`. Four placements of Row 5 survive in isolation. Three leave no space for Row 6’s run of three once the column clues are applied. The comparison shows the failed placements with an ×.

### Cross the Streams

Choose **Cross the Streams** under **New grid** or open `#streams`. Tap a row or column in the margin and type a sequence like `1 ? * 2`. Enter advances to the next line and Shift+Enter goes back. Under the [standard rules](https://www.gmpuzzles.com/blog/cross-the-streams-rules-and-info/), dark cells must be connected by shared sides and cannot cover an entire 2×2. Each run must be separated from the next by at least one light cell. A `?` stands for one positive run and a `*` stands for any number of runs, including none. Leave a line blank to keep it open or enter `0` to make it all light.

**Compare runs** removes the selected clue before testing replacements, even on a contradictory board. It compares exact run lengths and selected wildcard edits. Counts respect the cap. **Finish check** completes pending probes. When the puzzle has intentions, a star beside a count means some answer also meets those goals. **Example → Fill missing clues** fills blank margins in one undoable step and preserves explicit wildcards. Dark and light paint can constrain an example. When linked to a digit grid, counts include both layers.

### Aqre

Choose **Aqre** under **New grid** or open `#aqre`. Draw with **New room** or drag out from inside a room with **Extend room**. Under the [standard rules](https://www.gmpuzzles.com/blog/aqre-rules-and-info/), shaded cells connect through their sides, a count may sit on a shaded cell and neither color can run four cells in a straight line, even across a border.

Select **Count** and tap a room. Each total shows how many answers remain after replacing the existing count. **Blank** removes the count and **0** keeps the whole room light. To move a label within its room, tap the new location and choose the same total. Type a single digit on a focused cell, or use Delete to remove a count. **Example** can fill all missing room counts in one undoable step. **Clear** keeps the room outlines. **Reset rooms** restores the initial outlines and removes their counts.

### Paint clues from an answer

Open Cave, Kuromasu, Kurotto, Minesweeper or Nurikabe in the square layout editor. **Example** cycles through possible answers. On sparse boards it looks for several distinct shadings with room for new clues. With private intentions, **Use intended answer** goes straight to a compatible guide or reports a conflict.

- **Paint counts from example** shows the suggested numbers in blue. Drag over them to place several or start on a printed number to erase. A fixed mark or unnumbered circle stays in place.
- In Nurikabe, **Move island numbers** moves the existing number within its island. Tap a blue number. One undo restores both cells.
- **Impact** keeps the guide visible. The corner number is the clue. The center shows how many public answers remain after tapping, including any answers an erasure or move brings back. Green means exactly one. `>1` means more than one and `…` means the check needs more time. Adjust **Count cap** or choose **Finish check**. With digits, the count covers joint answers.
- **Done** returns to ordinary brushes. **Undo stroke** restores the previous placement. Only actual clues are saved. The example and blue suggestions stay out of the file.

Try **Paste puzzle link → Nurikabe → Open a copy → Example → Move island numbers → Impact**. Move the 2 one step right. The same island still fits, and a second layout becomes possible. Undo, then move a 4. Each destination keeps the answer unique.

### Minesweeper

Open `#mines` or choose **Minesweeper** under **New grid**. The [standard rules](https://www.gmpuzzles.com/blog/minesweeper-rules-and-info/) count mines in all eight neighboring cells. Tap 0–8 or type a number on a focused cell. Zero means every neighbor is safe. Tap a matching clue again to erase it. Leave **Total mines** blank for unrestricted counts. A total of zero rules out every mine.

Draw the whole minefield with **Mine**, then choose **Hide marked mines and fill counts**. This checks the total and any counts already on the board before hiding the mines. Alternatively choose **Example** and **Clue empty safe cells from example** to fill the counts in one undoable step. This leaves mine positions unmarked. **Impact** compares taps using the current brush, including replacements and erasures. **Compare cell** highlights its neighbors and offers alternative counts and marks with the number of answers left. In a Sudoku hybrid, restrict which digits can hide mines.

### Battleships and Statue Park

Choose **Battleships** or **Statue Park** under **New grid**, or open `#ships` or `#park`. Choose a standalone puzzle or place the layout on the current Sudoku. In a hybrid, **Allowed on dark cells** restricts the digits under pieces. A result counts each combination of digits and occupied cells once.

- **Battleships** uses the [standard fleet rules](https://www.gmpuzzles.com/blog/battleships-rules-and-info/). Choose any ship cell, water, submarine, middle or a specific end. Each triangle points out of its ship. Type totals directly to the right of rows or below columns. A blank leaves the line open, while zero requires water throughout. Press Enter to advance. **Example** shows the missing totals faintly. **Fill from example** keeps those totals without giving away the ship positions. Undo restores all the blanks together.
- **Statue Park** uses [free polyominoes with connected empty space](https://www.gmpuzzles.com/blog/statue-park-rules-and-info/). Mark required cells with **Shape** and excluded cells with **Clear**. Under **Edit pieces**, choose a set or adjust individual quantities. **Draw a piece** accepts up to 16 side-connected cells on the 6×6 sketch pad. A rotated or reflected copy increases the quantity of the same shape.
- Choose **Example**, then **Paint parts from example** or **Paint circles from example**. Drag to place the blue clues. Start on a printed clue to erase. A generic ship dot becomes the matching part on the first tap. **Impact** counts the public answers after each proposed tap. A middle clue can still fit a ship in either direction.
- **Compare cell** tests every clue and removal at a position. **Impact** applies the current brush to each position in turn, including tapping the same clue to remove it. Both can show how to repair an impossible layout. **…** means the quick check ran out of search budget. Choose **Finish check** for those cases. A cap with a plus sign is a lower bound.
- In **Playtest**, mark all occupied cells. Unmarked cells may stay empty when the entire bank has been placed. The editor checks the layout. SVG and SudokuPad include the bank below the puzzle. Use Pencilshire to verify a layout answer.

### Star Battle region impact

Enable **Same count in each region** in Star Battle. Open **Region impact** on the editor or Analyze panel. Use **Paint regions** on desktop to rough in a new design.

- **Grow** a region by tapping anywhere inside it, then one of the suggested cells. Keep tapping to continue growing. **Swap** takes a first cell and marks possible exchange partners. Sudoku regions with the all-different rule require swaps to keep their sizes fixed.
- To keep a star in a specific cell, choose **Intentions**, tap the cell and choose **Add & return**. **Star** is selected even on a hybrid. Choose **No star** for an empty cell. You can also select an area and specify how many stars you want. The check uses your unsaved borders. **Cancel** or Escape returns to the preview without changing the intentions.
- Both changed regions stay connected by default. Clear the checkbox to allow separate pieces. With **Protect intentions** on, an orange **!** marks a change that has public solutions but conflicts with your intentions. Turn off protection to try it. The public count always describes the puzzle as a solver sees it.
- A **1** means a unique answer after the change. **+** means multiple answers. The list compares how many old answers survive, how many disappear and how many new answers become possible. Two unique puzzles can have entirely different solutions. An impossible draft can have a viable repair.
- **Candidates** shows forced and forbidden stars. **Example** shows a possible layout. Return to **Borders** to keep editing. Undo and redo cover both intentions and region changes within the preview. **Save changes** (**Save regions** if there are no intentions) applies them together as one edit. Intentions stay private in your editable file.

Region impact counts in a hybrid cover both digits and stars. A **?** means a check was interrupted or exceeded its work budget. Use **Finish check** to continue the analysis. If the count limit prevents an exact comparison, overlap can remain unknown. Raise the limit up to 1,000 to compare more answers.

### Kakuro and Kakuru

Open `#kakuro` or `#kakuru`, or choose either under **New grid**. Drag in **Blocks** to draw or erase a pattern in one undo. In **Sums**, choose a total directly from the answer counts or type a number and press Enter.

- **Kakuro** uses 1–9 without repeats in each run. Tap a split clue’s upper right half for Across or lower left half for Down. You can also tap a digit cell and switch between **Across** and **Down**. A blank or zero keeps the no-repeat rule. Runs longer than nine need a block.
- **Kakuru** forbids equal digits touching by a side or corner. Tap an open cell to try making it a clue. The preview removes that cell from the answer and checks the surrounding digits. A number requires all of them to be distinct and add to that total. **Block** and **?** leave the neighbors unrestricted apart from the ordinary touching rule.

Each count replaces the old clue, even on a broken puzzle. **Show impossible** reveals ruled-out totals. **★** means at least one answer also meets all your intentions together. **!** means none does. **…** is pending. **Finish checks** gives the solver more time. The plain block or blank count is shown separately.

### Number rooms

Open `#rooms` or choose **Number rooms** under **New grid**. Each room uses the digits 1 through its size. The menu offers Cojun, Ripple Effect, Meander and Suguru. **Edit rules** lets you combine digit separation and order independently. For example, select **Ripple distance** and **Decrease down each room**.

- Drag over cells to paint a new room. Tap a room to highlight it. **Extend** lets you tap or drag to add cells. **Split cell** makes the selected cell its own room. Painting through the middle of a room creates separate rooms on either side. One stroke is one undo.
- **Compare** tests moving the selected cell into each neighboring room and splitting it off. Tap a result to apply it. Counts compare complete answers before and after. **Kept** answers meet both sets of rules. **Gained** and **lost** report the changes, including repairs to a contradictory grid. **≥** gives a lower bound and **…** means the comparison is incomplete. Private goals have a separate status.
- **Candidates** and **Example** work with the current room boundaries. Splitting can make a given too large. Keep it while you explore another split or select **Digit** to clear it. **Draw** adds other rules and **Playtest** keeps entries separate.

### Custom grids

Open **Tools → Custom grids** (`#grids`) or choose **Samurai**, **Two boards**, **Hexagon** or **Cutout** in Grid settings. These projects have their own local list. The ordinary digit puzzle stays open underneath.

- **Doppelganger** (`#doppelganger`) uses 0 through N. Each row, column and box contains zero and omits one other digit. The missing digits of the rows are all different. The same holds for columns and boxes. At each zero, the missing digits of the houses meeting there must differ. For a box-free grid, turn off **Boxes** before placing any box clues.
- The strip on the right holds the missing row digits, the one below holds the missing column digits, and the mini grid follows the box layout. Tap any of these positions to highlight its house, enter a given, set an intention or check its candidates. Use **Draw** across any of the groups. For example, choose **Whispers**, set **Gap** to 4, and drag through three positions and back to the first to close a loop. Custom grid files and SVG preserve the arrangement.
- **Samurai** (`#samurai`) shares each overlap across five boards. Pale teal cells belong to multiple boards. Choose a board in **Fit grid** to work on it at phone size. Use **Title, rules and board positions** to add or remove square boards. Positions use the row and column of the upper left cell on a 48×48 canvas. The editor supports up to nine boards and 1,200 active cells of the same order.
- **Hexagon** (`#hex`) supports odd orders 3–15. Each of the three axes can independently forbid repeated digits. **Cutout** removes or restores individual cells on either geometry. Shortened lines require distinct digits only.
- **Edit digits** next to the grid dimensions sets the highest digit independently of board size. **Include zero** changes a 1–9 keypad to 0–9. Type a zero or tap it to place it. Backspace, Delete and the erase key clear a cell. You can use up to 16 symbols. Givens, intentions and connected values keep their displayed numbers when you change ranges.
- Sums, cages, arrows and black dots use the displayed numbers. Two zeroes satisfy a black dot where repeats are allowed. Suguru rooms still start at 1. One Up, paired loops and deconstruction have fixed value rules. Files with zero use `pencilshire-grid-2`, with one-based slots for digits and candidate masks and the actual numbers for clue totals.
- Under **Title, rules and board positions**, **Equal counts per board** asks the solver to choose that many different digits and use each equally often. A 4×4 with highest digit 9 and four different digits chooses four of 1–9 independently on each board. **Anti-king** and different digits at corresponding cells can be enabled on square grids.
- **Same digits in the largest groups** (or **Same digits in every row** when only rows qualify) appears in **Title, rules and board positions** when at least two enabled groups tie for longest and the keypad offers extra digits. For example, create a 6×6, raise **Highest digit** to 9, and check the option. Rows, columns and boxes must all use the same six digits. The setter can leave the choice open. Shorter groups still forbid repeats and may use other digits. A cutout updates which groups are longest. Across overlapping boards, the set applies to all boards together.
- **Draw → Equal counts** applies a quota to a group. **Distinct digit count** only fixes the number of different digits. **Suguru room** uses each digit from 1 through the number of cells once. Choose two opposite corners, **Rectangle**, then **Apply** to draw a large rectangular group.
- **Draw** a thermometer, arrow, killer cage, sum, Renban, Whispers, palindrome, unique group or Kropki dot. Drag to place, or tap cells in order and choose **Apply**. Dots also take one edge tap. Lines may cross boards. Choose a start, length and **Test from here** to compare straight placements, preview a direction and place it. A timed-out trial remains unknown.
- Use **Intention** to mark allowed digits privately. Look for **Show why** to see counterexamples or **Intended answer** to preview a solution satisfying all intentions. **Candidates** computes per-digit counts under the public rules. Select a cell and tap a count to highlight that digit throughout the puzzle. **Playtest** has its own entries.
- **Editable file** includes intentions. **Public puzzle** and **Artwork** omit them. Reopen either JSON file with **Open file** in Custom grids. Custom grids use a smaller clue palette. Count puzzles have step-by-step hints. SudokuPad export is unavailable here.

### Rectangles and cutouts

Choose **Rectangle**, **Masked One Up**, **Masyu**, **Slitherlink** or **Paired loops** in **Grid settings**. Choose width and height independently from 2 to 16. **Create** starts blank. The shortcuts below reopen a saved grid of that type or start with an editable example. In **Cutout**, drag to remove or restore multiple squares with one undo. Clues and intentions stay at their coordinates. Clear anything attached to a square before cutting it away.

- **Rectangle** (`#rectangle`) starts with free digits. Use **Edit digits** to choose the range. Enable row and column uniqueness under **Title, rules and board positions**.
- **Masked One Up** (`#runs`) ends runs at holes, walls and the perimeter. A run of length L uses 1 through L once each. Tap a border from either side, drag along it or use Shift plus an arrow from the selected cell. In **Draw**, select a cell and choose **Across run** or **Down run** to grab its current span for a clue. Later wall edits leave the placed clue on those cells.
- **Find pairs** marks first edits with a viable partner. Once the horizontal and vertical run lengths fall out of balance, **Find fixes** shows counts after adding or removing a wall. A green **1** leaves a unique answer. Amber warns of a conflict with private intentions. A partial scan leaves some possibilities unchecked. The map starts on for up to 36 active cells.
- Try the 6×4 example. Tap between R2C3 and R2C4 to go from six answers to zero. Tap the green **1** between R1C6 and R2C6 to get a unique answer. Tap the **6** instead to undo the first wall.

### Skyscrapers

Choose **Skyscrapers** under **Grid rules** or open #skyscrapers to start with 6×6 selected. Choose a size and create the puzzle. The grid uses each height once per row and column, with no boxes. The Skyscraper tool is already active. Tap just outside a row or column to add or edit a view from that side. You can also import a drawing from Penpa+.

### Masyu and Slitherlink

Open **Masyu** (#masyu) or **Slitherlink** (#slitherlink) under Tools. Both start on a 10×10 board. Choose width and height independently under **New grid**. **Cutout** removes squares.

- In Masyu, choose **White** or **Black** and tap to place pearls. Tap the same color again to erase. With a pearl brush active, move with the arrow keys and use W, B or Delete. One loop visits every pearl. It goes straight through white and turns directly before or after it, or both. It turns at black and continues straight through both adjacent cells.
- In Slitherlink, select a number and tap squares, or type at the cursor. Each number counts sides of that square on the single border loop. Zero means no sides. Tap a matching clue again to erase.
- **Compare cell** shows the solution count after each possible clue change, even on a broken grid. Tap a square, then a pearl, number or **Erase** to apply. The current clue stays highlighted. **Count up to** controls the limit.
- **Map** checks the active brush across the grid. Tap **1** for a unique answer or **+** for multiple. On an occupied square a different clue replaces the old one. A matching clue erases it. Tap an unmarked square to compare other options.
- **×** means the edit would break your private intentions. Counts always describe the public puzzle. **…** means the check is unfinished. Choose **Finish check** for a longer search, or compare just the square you care about. Use **Clues** to return to unrestricted drawing.
- **Segments** lets you draw or block lines and record private intentions. **Candidates** shows possible and forced segments. **Inspect** compares answers with and without a segment. **Playtest** keeps solving marks separate. Save an editable file, a public file without intentions, or SVG artwork.

Standalone loops use the version 5 custom grid format. Existing paired loops still use their original format.

### Paired loops

Open **Tools → Paired loops** (`#loops`). Draw one closed loop through purple cell centers and another along teal borders. Both can skip points. **Loops cannot cross** excludes simultaneous use of a shared border and the center segment through it.

- Under **Segments**, choose **Centers** or **Borders**. Draw or block a segment, tap again to erase, or drag to paint several. **Intend** keeps a requirement private. **Show why** displays a counterexample when one exists. **Playtest** has separate marks.
- **Counts** assigns a square the number of used borders around it. Zero forbids all four. Clear the clue to leave the count open. **Portals** pairs two nonadjacent centers. A center loop can jump between matching letters. Tap a letter with the line or block tool to set that link.
- **Count distinct** switches among joint answers and the two individual loops. **Inspect** shows counts with and without a segment. The same projected answer may occur in both counts when inspecting the other layer. The starting example has 208 pairs, 13 center loops and 16 border loops. Disallowing crossings leaves 57 pairs.

### Deconstruction

Choose **Deconstruction** in Custom grids (`#deconstruction`). The order is the largest digit. Order 9 places nine disjoint 3×3 boxes on an 11×11 canvas. Orders 4 and 6 place four 2×2 boxes on 5×5 or six 2×3 boxes on 7×7. Each box has every digit once. Outside cells stay empty and rows and columns cannot repeat a digit by default.

- A blank cell in the editor is undecided. Set **Empty** to require a gap, **Contains a digit** to require occupancy, or enter a specific given. Use **Intention** for the private equivalents.
- **Boxes** starts a candidate check. Tap the upper left cell of a possible box to see how many full answers use it. Purple means possible, green means forced and gray means impossible. Choose **Different boxes** to see another packing when available. An exact layout can coexist with multiple digit answers. Switch the brush to require, exclude or privately intend a box. Repeat to remove it.
- Line rules read only the occupied digits. An arrow uses zero for an empty circle or shaft cell. Sum and Killer cages add only occupied digits. Dots require digits at both ends. See [Urban Renewal](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000A0L) and [Unboxing](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000L3W) for examples of the genre. Their full sets of special clues are outside this first palette.

## Counting circles

Open **Counting circles** under **Cages and regions** or at `#counting`. Each digit that appears in a set occurs exactly that many times. A set of three circles can contain three 3s or one 1 and two 2s. Different sets count separately.

- Tap or drag to paint. Start on a selected cell to erase. **Add & next** starts a separate set. In Chaos Construction, **Select all Count and Sight rings** copies the current positions into a set. Later edits to the region rings leave those positions intact.
- Each cell predicts the solution count after toggling that circle. An addition can restore solutions. For example, a single circled 2 is impossible and adding a second 2 can make the set valid. A plus sign means at least that many solutions. A question mark is unresolved. A cross means impossible.
- Set a count cap or restrict the preview to your intentions. SudokuPad receives the circles and public rules. The preview and private intentions stay in Pencilshire.

### Chaos Construction

Choose **Chaos Construction** under **Puzzle layouts**, in Grid settings, or at `#chaos`. A 4×4 through 9×9 digit grid can have unknown connected regions. Each region contains every digit once. Existing fixed regions are set aside until you remove Chaos Construction. Select **Try gdc is chaos** to work on a new copy of [Rangsk’s puzzle](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000LAV). **Use gdc rules** applies just its region extensions to your own clues.

- **Inspect** selects a reference cell. The map distinguishes required members, possible members, excluded cells and unknowns. **Join**, **Border** and **Erase** change public clues. Tap an edge or two adjacent cells, drag across the grid or use arrow keys from a focused cell. Shift plus an arrow moves focus without drawing.
- **Count** places a teal ring. Its digit counts neighbors in the same region in the marked directions. A plain ring counts all eight neighbors. **Sight** places a purple ring. Each selected direction continues until it reaches a different region or the grid edge. Toggle individual directions or choose all eight, orthogonal or diagonal. **Include center** adds one for the ring itself. A dashed ring excludes its center.
- Choose either brush to preview how many solutions a ring in each empty position would retain. Tap or drag to place rings. Tap a matching ring to erase it, or use different settings to replace it. The cap limits this preview to the first answers found. A **?** means none of those answers fit. **Prove missing options** searches for witnesses beyond the cap. A **✓** means a match was found in that search, and **0** means the placement is impossible. Existing rings have no placement estimate.
- **Local shapes** checks a single connected region. Include and Exclude make temporary hypotheses. The leftover check rejects isolated areas with sizes that cannot be divided evenly. Passing this check still leaves the rest of the board to solve.
- **Full partitions** builds all regions together using geometry only. **With digits** checks all public rules including zipper counts and any layout. Counts include each distinct complete answer, even when some share the same regions. Labels do not count as separate solutions.
- The cap bounds enumeration. Enable **Prove missing options** to check the opposite of every undecided border and membership relation separately. A sampled example alone never proves a forced edge. On open grids, proofs can take time. **Stop** cancels the worker.
- **Intentions → Regions** compares the selected cells with a reference. Choose Same region or Different region with the usual quantity controls. **Compare digits and regions** checks uniqueness separately and shows witnesses.
- In **Playtest**, use **Regions** to draw joins or borders. Undo, reset and checking include these private marks. SudokuPad receives public artwork, rules and optional digits. It cannot check the hidden partition.

Dot, entropy and zipper extensions apply to direct clues. A region sum line or a region-aware rule inside a group uses each actual candidate partition. Logical moves currently analyze the digit rules they can evaluate before choosing a partition.

### Paths and loops

Open **Paths & loops** in Tools or at `#route`. Choose **New puzzle** for a standalone route or **Current** to attach it to a digit grid or a layout. The solver counts sets of steps. A reversed loop counts once. Two paths visiting the same cells by different steps are distinct.

- **Loop** connects all numbered checkpoints in order in one closed circuit. **Path** goes from the smallest checkpoint to the largest, through the others in order. **Flow** connects matching pairs with separate paths. Choose letters (A–Z then a–z) or numbers (1–999). Tap twice to place a pair and advance automatically. Tap one end and then an empty cell to move it. Type a specific label in **Choose pair** to skip ahead. Enable **Connect all orthogonally adjacent visited cells** when the route cannot touch itself or another path across an unused edge.
- Choose **All cells**, **All unblocked cells**, **Partial** or **Match layout**. The last option visits exactly the occupied cells of the second layer. Self-contact is allowed. Sharing, repeating or crossing is forbidden. Diagonals require an open 2×2.
- **Visit** and **Avoid** constrain cells. **Line** requires a step, **No step** excludes one and **Wall** also prevents diagonals around its ends. Tap edges, tap two neighboring cells, drag, or draw with arrow keys.
- **Candidates** shows required green and optional faint steps. Inspect a cell or step for counts with and without it. After a cap, choose independent counting to resolve unknowns. **Example** cycles through up to ten complete answers. The example route stays out of the clues.
- **Intentions** can test visits in an area or use of steps along a private ordered chain. **Playtest → Draw route** records a separate attempt with undo and solution checking.
- In digit hybrids, constrain each step by prime sums, consecutive digits, a difference of at least five, same parity or divisibility. Prime totals per visited fixed region are also available. The [Rat Run 1](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000IFI) test checks that combination. In Flow, enable **Each start can reach any finish** for interchangeable destinations, optionally with one even and one odd path. Tap two cells to place a **Teleport**, draw a **Door** in the direction of travel, tap the center of four cells for a **Wall spot**, or mark neighbors with a **Grape** for a difference of at least five. When setting with digits, you can switch off matching teleport digits and smaller door targets independently. See [Rat Run 7](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000IYO) and [28](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=000RNK). SudokuPad receives public marks and rules. It does not solve or validate the route.

### Simple Loop

Open **Tools → Simple Loop**, choose it in **New grid** or use `#simple-loop`. Draw one orthogonal loop visiting every unblocked cell exactly once. Reversing a loop counts once.

- In **Block pairs**, tap any cell. The preview shows viable second edits. Tap a partner to commit the pair in one undo step. You can add two blocks, remove two, or move one. **Map first blocks** checks which cells have a partner. Green **1** means a unique loop is possible, purple **+** means multiple loops, and **?** means the check is incomplete.
- **Paint** lets you draw freely even when no loop fits. **Repair** checks every single change. A blank odd-sized grid opens in Repair. A loop alternates checkerboard colors, so it must visit equal numbers of each. Adding two blocks to a balanced board removes opposite colors. Moving a block keeps its color. The map checks the actual loop after testing this condition.
- **Edges** shows required and optional steps. Tap two neighbors to see counts with and without that step. Turn on the change overlay to compare with the previous draft. The cap limits counts. A forced step still needs a proof. On difficult boards **Finish check** continues with the general route solver. **Example** shows a loop, preferring one that satisfies all private intentions.
- Choose **Intentions** on a saved grid to require visits, exclusions or particular steps. Filtering a map by these goals preserves the public solution counts. Blocked cells and rules export to SudokuPad. The candidates, solution and private goals stay out of the export.

The **Paths & loops** editor can add required steps or walls. Additional rules such as ordered checkpoints, diagonals or portals use its general solver. For a hybrid, set coverage to **All unblocked cells** and mark blocked cells with **Avoid**. Existing **All cells** puzzles still require visits to every cell.

### Escape the Grid

Open **Escape the Grid** from Tools or `#escape` on a digit puzzle. Tap an empty perimeter square for an unknown [Numbered Rooms](https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?chlang=en&id=0008WX) clue. If the first digit is X, the Xth cell contains the exterior digit. The default direction points inward. The four corners read diagonally. Tap an active slot to change its direction, fix its value, or choose a different relationship. Free digits, Running Start, Skyscraper, Hidden Skyscraper, Sandwich, X-Sums and ray sums are also available. Choose **Hidden Skyscraper** to place an H cell that takes the first blocked height. The playable values use the grid alphabet 1–N, so a total of zero or greater than N is unavailable.

Choose **Crossing line** and drag from an interior cell through the perimeter and back. Alternatively tap cells in order and select **Add line**. A new outside square takes the chosen relationship. Crossing a previously created digit reuses it. Use a Renban, thermometer, Whispers, arrow or another supported path. The list also includes custom binary, pattern and state machine lines in the puzzle. Select **Outside digit** again to position or inspect clues.

**Find positions** tests a fixed digit on every unused exterior square in its default direction. Tap a solution count to place it. A cross means impossible, a question mark means unresolved and >100 is a lower bound. **True Candidates** checks each active exterior variable with the current frequency cap. **Compare inside and outside** tests each part for uniqueness. In **Intentions** the outside choices can share a target with interior digits.

Playtest accepts digits and pencilmarks in the perimeter using the same keys and keypad. Logical steps can use a clue to resolve a crossing path or use the path to determine the clue. SudokuPad export carries perimeter artwork, line geometry and rule text. Interactive outside values require Pencilshire.

### One Up

Choose **One Up** in Grid settings or open **Tools → One Up**. The latter also works through `#one-up`. On a fresh board, each wall divides a row or column into shorter runs. Fill a run of length k with 1 through k once each. Ordinary Sudoku houses start off. You can add givens, variant clues, private digit intentions and pencilmarks in the main editor.

- **Wall pairs** lets you tap an edge or two neighboring cells. The ring marks your first change. Tap a marked partner to commit both changes to the draft, or tap the ring to cancel. Adding and erasing in one pair moves a wall. **Map first walls** checks all possible starts. A green **1** means at least one partner yields a unique puzzle, **+** means multiple solutions are possible and **?** means more checking is needed. After choosing a start, the symbols refer to specific results. The short list shows the lowest public counts first.
- **Free draw** adds or erases walls without filtering them. Drag across cells for one undoable stroke.
- **Repair** first maps single changes that bring back a solution. When those fail, it searches combinations in order of increasing wall changes. It can also repair a playable grid that misses your private intentions. Check **Keep drawn walls** to allow only additions.
- Select a suggested repair by its public solution count. **Original**, **Changes** and **Example** compare the draft, the proposed walls and a solution. Green plus signs mark additions and orange minus signs mark removals. Expand **Walls to change** for coordinates. **Use repair** makes one undoable edit in the draft. The fewest-changes label requires a proof that every shorter edit fails. A limited search can leave closer layouts unchecked.
- **Candidates** compares the draft with the previous edit. Amber cells changed their set of possible digits. **Example** favors a solution matching all intentions. The optional intention filter applies to the map. Every displayed uniqueness result uses public clues alone. **Finish check** retries unfinished work without a search budget. You can stop a long check.
- **Save walls** commits the whole session as one edit. SudokuPad receives walls and rules, with the solution when included. Keep the editable Pencilshire file for wall analysis.

For a small example, start a 4×4 and tap the borders between r3c1 and r3c2, then r1c1 and r2c1. Next pair r2c4–r3c4 with r2c2–r2c3. Two solutions remain. Pair r1c1–r1c2 with r1c2–r2c2 for a unique puzzle. Both of the earlier solutions vanish. Erase that last wall in **Free draw** and try **Repair**.

### Fillomino

Choose **Fillomino** from the puzzle layouts or open `#fill`. Each orthogonally connected group of equal numbers must contain exactly that many cells. A size can appear in several disconnected regions. New grids allow sizes up to the full area, from 16 on a 4×4 to 256 on a 16×16. Choose **Largest region** to impose a smaller limit.

- Paint size clues, joins and borders. **Regions** checks which cells share the reference region and which edges must join or separate. Enable proofs to settle relationships left open by the count cap.
- **Impact** shows the number of solutions after a tap, including swaps and erasures. **Compare** tests every size for one cell. Tap a result to apply it. A plus sign means the count exceeded the cap. A question mark marks an unfinished check. A star means the edit preserves at least one answer satisfying all private intentions together.
- On the main grid, use **10+** or press `+` for larger sizes. **True candidates** shows possible sizes. Select a cell and open **Solver** for the full list. **Intentions** supports sets of sizes and region relationships. In Playtest you can also draw joins and borders. Entering all sizes determines the regions.
- Fillomino is standalone. The TypeScript solver verifies size and boundary rules. For sizes above 9 use SVG or an editable file. SudokuPad can display small clues and rules but cannot validate Fillomino.

### Repeated edits

- **White dot**, **Black dot**, **X** and **V** are separate tools. Tap the middle of a border, drag across it or tap the two cells. Repeat the same marker to remove it. A different dot replaces the old dot, and X and V replace each other. Numbered dots have their own **Ratio** and **Difference** tools. Enable negative rules explicitly under **Global rules → All rules**.
- Drag a **Killer cage**, type the total, and press Enter. Tap a cage with that tool to change its total. Right-click a mark with its drawing tool to erase it. On phones use **Erase** in the quick toolbar.
- **Global rules** switches apply immediately. **All rules** shows the rest, including both diagonals. Use **Analyze** while drawing to start the placement search with the current constraint selected.
- Press `/` to search, use the arrow keys to choose a match and Enter to activate it. B and O pick black and white dots. A, T, and K select arrows, thermometers, and killer cages. Large grids reserve digit keys first. Arrow keys move, Shift extends selection and Escape cancels the current action. Undo with Ctrl/Command Z and redo with Ctrl/Command Shift Z.
- **Help** includes optional WASD navigation, blue entries and a shortcut for cycling through entry modes with Space or numpad Enter. WASD replaces conflicting tool shortcuts. These preferences stay in the browser.

## Pencilmarks

- Choose **Digit**, **Corner** or **Center** below the keypad. Z, X and C follow [SudokuPad's hotkeys](https://sudokupad.app/). Shift+number enters a corner mark. Ctrl or Command+number enters a center mark. On large grids a digit key like C still enters its digit. Page Down and Page Up cycle modes.
- Working notes are blue and saved in the editable draft. **Given marks** switches to the black starting marks that travel to Playtest, SudokuPad and artwork exports. Starting center marks restrict the cell to those values by default. Corner marks are hints. In Set mode open the **?** beside the modes to make center marks hints too. That choice belongs to the puzzle.
- Select several cells and enter a mark to add it everywhere eligible. Enter it again to remove it everywhere. Delete clears the active marks. Playtest edits a separate copy of the starting marks. **Reset** restores them. Turning on true candidates temporarily replaces the mark display.
- The **?** menu also controls independent toggles, automatic removal of matching peer notes, keeping or discarding notes under entered digits, center mark wrapping and Space cycling. These are per-browser preferences.

## Negative rules

Choose **Global rules → All rules**. Use the checkboxes for default negative ratio (1:2), difference (1) and XV (5 and 10). The edit buttons accept comma-separated values. Enter 10 alone for negative X, 5 alone for negative V, or 2, 3 for both double and triple ratios.

Only orthogonal pairs are affected. **Either dot color covers ratios and differences** is checked by default, including in existing puzzles. A 1–2 pair can carry just one dot with both negative rules enabled. Uncheck it to require black for ratios and white for differences. A single dot then cannot cover both relations on 1–2. Numbered dots follow their color. The setting belongs to the puzzle and appears in its exported rules. X and V exempt only their own marker family. Positive clues still apply. **Nonconsecutive** is the strict rule on all edges, even marked ones. Use **Negative difference** for all white dots given.

## Saving and sharing rules

In **Discover**, search by name, creator or placement. There are 13 starter definitions for each grid size, including **Ten Lines**, **Dutch Flatmates**, **Renban or region sum** and **Twin sums**. Use them directly or pin favorites in **My library**. **Find a tool** and **All constraints** also search pinned rules and the starter definitions for this size. For global rules such as Dutch Flatmates, tap the preview to check a position and change the neighbor digits. These tests leave the puzzle alone.

**Remix** starts a copy with a new ID and a credit for the original. For a rule made in the Rule builder, choose **Edit and test rule** to change its behavior and preview it before saving. You can also give adjustable values new defaults before creating the copy. **My creations** keeps your versions. Use **New version** on one of your rules to keep its ID and creator. Older files without a creator still work. Unpinning leaves the saved definition in Discover. Deleting a version can be undone.

Open **Rule library** or `#library`. Choose a clue from the puzzle or save it from Elements. Give adjustable numbers names. Use the same name on several branches to change them together, starting from the same value. For example, link two sum cages as **Total**. When placing them again, change Total once, then rotate or mirror the pair and tap to position its first cell. A shared line can be drawn repeatedly. For a custom edge symbol, the library remembers its behavior, including negative coverage, and starts with a fresh set of marks.

**Rule group → Insert a saved rule** adds the latest pinned version for this grid size as a branch. When inserting a group with adjustable values, select the group to change them together. Change individual branches to customize a copy. Edge symbols support tapping a boundary, tapping adjacent cells, dragging through cells or using the arrow keys.

**Export rule** or **Export all** downloads a `.pencilshire-rules.json` file. Import merges versions, skips exact duplicates and stops on conflicting content. A pack contains examples with coordinates, labels, visuals, formulas and any nested rules. It omits the surrounding puzzle, givens and private intentions. A library belongs to this browser and site. Use a pack to transfer definitions between devices or the portable file. Placed rules are self-contained. Updating or deleting a saved version leaves existing puzzles unchanged.

## Rule builder

Open **Rule builder** from Tools or use the [direct link](http://127.0.0.1:4173/#builder). Choose a starting rule, rename it and adjust its tests. The preview tests one relation at a time. It ignores other rules and the puzzle’s givens. Use the live solver to test the full puzzle. On a phone, **Graph** or **Test** jumps to the preview and **Edit** returns to the controls.

- **Pair graph** — Tap two digits to toggle an undirected connection. Tap the same digit twice to change a loop. Enter an integer expression using `a` for the smaller digit, `b` for the larger and `n` for grid size. For example, `b-a == 1 || b == 2*a` accepts either Kropki relation. Individual edits override the formula. A quick formula button resets those edits. Use the directed **Custom line** table when order matters.
- **Marks** — Choose a symbol and color. A border tap places or removes it. All marks with one rule name share the same definition. **All are given** forbids matches at every uncovered edge in the chosen area, even after removing the last mark. For shared exemptions, use the same nonempty family name on multiple custom rules. Built-in markers retain their own coverage settings. Delete the rule in **Elements** to remove its negatives too.
- **Globals** — Apply a pair graph to a move, distance, reflection or offset and choose how many neighbors must match. **Dutch Flatmates** tests different digits at different offsets. A missing offset fails its individual test. A move such as a knight considers only existing destinations. Tap the preview to inspect a corner. Global rules add text without drawing cell links.
- **Groups** — **Ten Lines** finds a non-overlapping partition covering every cell once. Inferred partitions support up to 64 cells. For **Consecutive segment sums**, choose fixed dots, region changes or an inferred partition. Require an absolute gap of 1 for totals such as 5, 6, 5. Choose an increase of 1 for 5, 6, 7. The inspector shows one successful split. Inferred breaks remain invisible. Sliding windows may overlap.
- **Placement** — Draw the path in order, tap an outside margin to select a whole row or column, or drag inward diagonally for Little Killer. **Arrow to grid edge** extends the chosen direction through the last cell, including the first cell in the calculation. Use **Cage** to paint an unordered sum or product. A sequence-sensitive test still reads cells in selection order.
- **Indexed cells** — **Psycho Killer** applies ordinary killer rules and adds the sum of cells in corresponding positions in regions numbered by the source digits. Positions are one-based in reading order. Referenced values can repeat. Other choices index within a row, column, region or ordered path. Tap the preview and vary the source digit to inspect destinations.

Reuse placed definitions from **All constraints** or **Elements**. Non-global rules can be surveyed in **Analyze**. Pencilshire stores definitions with the editable puzzle. SudokuPad receives drawing data, rule text and an optional solution. Use **Custom rules text** to replace the generated explanation for solvers.

## Signed sums

Choose **Signed sum** (`#signed`) to use your selection as group A, or draw on the preview. Tap a cell and choose **Row** or **Column** to take the whole run. **All** counts the whole grid without adding artwork. Tap a group tab to edit its cells. Drag from an included cell to erase. **Undo** restores a stroke or setting.

**+ Group** subtracts the new group. Use **±** to change the sign, type a weight to multiply a subtotal, or choose another comparison. Give a cell to both A and B to cancel its digit in A − B. The preview shows a possible solution with the actual subtotals. Use **Clues** to hide it. On a hybrid, mix digit sums with counts of layout states, visited cells or used edges. Switch between counting full solutions and distinct layouts or routes.

For a pill arrow, set **Read** to **Number**, choose the digits in order from the circled end, add a group for the shaft and leave the total at zero. The shortcut accepts up to nine digits on boards of order 9 or smaller. The two groups appear as a line with a circled start and a colored cage. For other artwork, use **Edit as linked clue**. The full editor supports up to 26 named inputs, repeated positions and expressions such as `number(A) == sum(B)`. The quick editor supports six groups. Edited descriptions and visuals reopen in the full editor.

**Find totals** temporarily lifts this clue and checks equality targets against the rest of the puzzle. The list always counts full solutions. Tap a total to try it before saving. **Unique** requires proof of exactly one answer. **≥** marks a lower bound, with counts displayed up to 100. **Partial list** means other totals might work. You can still type a total directly. The survey never changes a saved clue until you save the draft.

## Connected values

Choose **Connected values** (`#connect`) on the current puzzle. Choose the digits that must form a single nonempty area. **Odd** and **Even** fill in a set with one click. Highlighted cells in the sample show how those digits connect. On a hybrid puzzle you can also pick a layout state such as **Light**, or require the cells a route leaves **Unvisited** to connect.

By default the rule covers the entire board. Select several cells before opening the tool, or tap and drag on its board to change the area. Connections can only use cells inside it. A diagonal touch doesn't count. Leave **Exact size** blank to accept any positive size. The preview counts up to 100 answers under all public rules. Use **Clues** to hide the example or **Next** to compare solutions. On hybrids, switch the count between complete answers and individual layers without changing the rule.

Choose **Find sizes** to try the selected area without its old size limit. Tap a size to see an example and try the rule before saving. Each number underneath counts answers for that size. You can switch between complete solutions and an individual layer. The same layout can occur at several sizes. **≥** marks a lower bound and **Partial list** means other sizes might work. **Keep intentions** filters both the size survey and the example privately.

Try `#connected` and choose **Find sizes**. With four light cells, one shading supports two routes. With five light cells, there are no solutions. Six light cells allow three routes. Switch back to **Any** to remove the size limit without dropping connectivity.

**Edit as linked clue** lets you add checks or change the artwork. Put `connected(A,1,3) == 5` on its own line to require exactly five cells containing 1 or 3 in input A, connected as a single group. Omit `== 5` to drop the size limit. Use `connected(B,2)` for the absent state on a binary input. Each position may appear once per connectivity check. Draw order has no effect. A check reads digits, layout states or visits. Route steps are edges and cannot be used here.

On custom digit grids, choose **Draw → Connected values**, choose the digits and press **Apply**. **Whole grid** follows cutouts. Select cells to pin the rule to a particular area, outlined in teal. A hole cannot connect two cells. Hexagons use all six shared sides. Open a placed rule from the clue list to change its area, values or size.

## Linked clues

**Same values** (`#same`) compares two or more groups in any order, counting repeats. For example, `121` matches `211` and fails against `122`. In **All constraints → Cages and regions**, draw A and B or choose **Use cells from** twice to compare two existing lines, such as a palindrome and a zipper. The editor copies the cells and leaves the original artwork alone. Moving the source clue later does not move the copy. You can choose a different **Draw** style for each input.

**+ Input** extends the default check to `sameValues(A,B,C)` and beyond. Each input must have the same number of readings. Shared cells count in each group. Use **Try inputs** for a separate check of the rule, or **Count puzzle** to include the rest of the board. You can also use this check with layouts or visits. On two equally sized areas where 1 means shaded and 2 means unshaded, matching the values requires the same number of shaded cells.

**Broken arrows** (`#broken`) lets you draw loose arrows and circles without pairing them up. Tap the circles, choose **Draw**, then drag each arrow from tail to tip. Each new drag starts the next empty arrow. You can also tap cells in sequence and choose **Next**. Pick any arrow from the list to revise it. Removing a circle preserves any arrows you have already drawn.

In **Try inputs**, `matchSums(A,B,C)` compares the digits in A with the sums of B and C. Try `54 13 23` to see how 1 + 3 and 2 + 3 match the circles in reverse order. Repeated sums need repeated circle digits. **Count puzzle → Load solution** fills in a real example. SudokuPad receives the circles, arrows and written rule. It does not check the matching.

**Indexed value** uses a digit B as a position in line A, starting at 1. For `3142 2 1`, the second digit of 3142 is 1, so `at(A,B) == C` passes. **Count different values** checks `countDistinct(A) == B`. A cage reading 1231 has three different digits. Both examples let you change the drawing, test partial inputs and combine the calculation with other checks.

**Linked clues** (`#linked`) lets several markings share one test. Start with **Candy Dots**. A and B are red. Both must use the same interpretation even if one of them is a 1–2 pair. Change the sample from `12 23 24 14 37` to `12 23 24 14 38` and the sixth check fails. Restore the 7 and the four possible meanings each have one color. Use **Count puzzle** and **Load solution** to test a real assignment.

1. Pick an input letter and draw its cells in order, or select multiple cells before opening the tool. **Row** and **Column** expand from the first cell. **Reverse** flips reading order. One cell can belong to several groups.
2. Choose what to read. **Digits** reads the numbers. **Layout** reads occupancy or shading, **Visits** reads route membership and **Steps** reads each successive edge. These binary inputs use 1 for present and 2 for absent. **Same region** reads 1 for every cell in the first cell’s region and 2 elsewhere. **Region changes** reads one value per consecutive pair, with 1 for a crossing and 2 for staying in the same region. Pick a color and line, cage, circles, dot or no marking independently.
3. Add one test per line. `sum(A) == sum(B)` compares totals. `count(A,d==1) == 2` counts occurrences. `sum(B,at(A,i)==1 ? d : 0) == 3` counts only digits where the corresponding layout cell is occupied. Use **Insert a check** for more examples.
4. Declare unknowns like `target = 1..9`. A single assignment must pass all checks within the clue. Different assignments for the same filled board count once. Copies have their own values unless you check **Share across clues** for a name. The limits are eight unknowns, 4,096 assignments, 26 inputs and 32 checks.
5. Try one string per input, separated by spaces. Use a dot for an unknown value. Partial tests only report contradictions or remaining possibilities. A full sample checks the linked rule in isolation. **Count puzzle** includes every public clue and stops after proving more than 100 answers. Only the clue is saved.

**Mystery cages** starts a rose cage with a shared sum. Save it and stamp a copy somewhere else. **Count puzzle** and placement previews now require both cages to have the same sum. In another linked clue, choose **+ Use rose** to reference that same value in a different check. For example, draw a line and use `sum(A) == rose + 1`. Include the relationship in the rules for solvers.

The declaration `shared rose = 1..45` links every clue that shares that name, including branches in nested rule groups. Public declarations must have overlapping ranges. A name without `shared` stays local. Each connected set of shared names can have up to 4,096 combinations. Separate sets have separate limits.

Use **Check values** in **Linked clues** to test each value of a shared unknown against the whole puzzle. The count cap applies separately to each value. Tap a viable value to load an example into **Try inputs**. If an intention is compatible, the example satisfies it along with all other intentions. A grid can support more than one value. An ellipsis marks an unfinished check. Choose **Finish check** to run without a visit limit.

All branches vote under the same assignment. For example, if Row 1 has two different digits, either one can equal an unknown `rose`, but both cannot equal it at once. **Check combinations** counts each grid once per case. Several cases can show the same grid with different values for `rose`. Tap a case to inspect a matching assignment. The public total counts each grid only once.

**Intentions** can keep a clue using `rose` private. A suggested answer must satisfy every intention under one assignment that also fits the public clues. The tool tests each intention for forcedness separately over all public assignments. The same grid may demonstrate both a match and a counterexample. The displayed shared values explain which interpretation is shown. Private declarations never narrow public ranges or enter the exported puzzle.

Try **Same region count** or **Borders crossed** with the line already selected. Both examples use the first digit as a count. A path that visits regions X, X, Y, X reads `1121` for Same region and `211` for Region changes. The former counts three cells and the latter counts two crossings. Both use the actual partition in Chaos Construction. **Load solution** reads the solved regions into the test. **Show sample on grid** places a small badge at the cell for each value, using the arrival cell for a crossing. Scratch tests check consistency between the inputs independently of the board layout.

Use the rule library for a reusable stamp or combine a placed clue with other branches. SudokuPad gets the public description and artwork. Pencilshire retains the executable checks, ordered inputs and hidden-variable ranges.

### Digits on stars, shading or paths

Open `#star-digits` for a 4×4 Star Battle Sudoku. The givens and star leave twelve grids. Choose **Count puzzle** and then **Load solution**. Look for 2, 1, 3 and 4 in the four highlighted cells. The test checks the input values by themselves. Counting also enforces the Sudoku and Star Battle rules.

In a puzzle with digits and a layout or route, open **Linked clues** and choose **Every digit on occupied cells** or **Every digit on visited cells**. The first input reads the layout or visits. The second reads the corresponding digits. The preset starts with your multicell selection if you made one. **Draw A and B together** keeps both paths in the same order as you paint, erase or reverse. Turn it off to use two different paths. Tapping the selection summary previews the corresponding digit cells on the grid.

- `everyDigit(B,A,1)` requires exactly one of each digit in B across the positions where A is 1.
- `everyDigit(B,A,1) == 2` requires two of each. On a whole Star Battle grid the preset uses the puzzle's star count.
- `everyDigit(B,A,2)` uses absent positions. A can also read digits. For instance `everyDigit(B,A,1,3)` selects the positions where A is 1 or 3. All other positions in B remain unrestricted by this check.

Use one check per line. Each input needs the same number of readings, with enough positions for the requested count. The visual preview uses the first such check in the editor. The solver checks them all.

## Ten Lines and loops

Choose **Lines and arrows → Ten Lines**. Drag a path or tap cells in order and press **Apply**. Each segment must sum to 10. Return to the first cell to close one loop, or switch on **Loop** to close every path automatically. A loop visits at least three cells. Use **Edit** to change the segment sum or test an example.

Try `6284`. The open line fails because 6 + 2 is short and adding 8 overshoots. Close the loop and the rule builder shows `28|46`, starting at position 2. Each cell counts once, including the first. SudokuPad gets the closed outline and rule text. The solution breaks stay hidden.

With **Loop** on, choose **Analyze → Find placements**. The survey tests rectangles, diamonds and outlines with one corner cut diagonally for odd lengths. Select a cell to see loops through it. To try copies of a different shape, draw it first and select the placed clue in the survey. The original stays in place.

## Lockout lines

Choose **Lines and arrows → Lockout line** and set the minimum difference between the diamonds. Drag from one diamond to the other, or tap cells in order and press **Apply**. You can change the difference mid-drawing. Each placed line keeps its own setting. **Whispers** has the same control for neighboring digits.

With 3 and 7 in the diamonds, every interior digit on a 9×9 must be 1, 2, 8 or 9. Interior digits may repeat if other rules allow. Use **Select** to change a placed line. SudokuPad receives the diamonds and rule text. Pencilshire checks the rule and can compare placements before you commit.

## Segment dots

Choose **All constraints → Lines and arrows → Segment sum line**. Draw the line, then tap gaps in the numbered path or the coordinate strip. Each dot lies between two cells. **Use region borders** starts you with a dot at every region change. You can move or remove those dots independently of the regions. Choose **Apply line** when ready. Use **Select** to edit a placed line.

With `14|5|23`, all three segments total 5. A single cell can form a segment. The solver compares the sums directly, without a preset total. Region Sum Lines still follow the puzzle's regions. Segment dots do not count as Kropki clues. The position of each dot travels with the line in editable files and SudokuPad exports. In the placement survey, enter the positions before the dots, counting from 1. For the example, choose five cells and enter `2, 3`.

## Fog of war

Open **Fog of war** or `#fog` on a digit puzzle. Paint the starting lights or choose **Center**, **Light grid** or **Invert**. **Cover outside clues with fog** adds one ring of cells for hiding clue art. The default rule lights a 3×3 neighborhood for each correct entry. With explicit links, only those links fire.

- **+ Link** lets you paint one or more purple triggers. Switch to **Reveal** and paint blue targets, including outside positions. All trigger digits in a link must be entered correctly at once. Givens never cascade. A different link may reveal the same target.
- **Test** simulates correct entries in any empty interior cells before a solution exists. **Reachability → Inspect** steps through rounds using only lit nongivens. A remaining dark area might require a deduction in a covered cell. The map does not prove a logical path.
- **Hide diagonal tips** leaves small gaps at grid vertices, so a line joining two hidden cells cannot peek into a neighboring corner. Turn it off for continuous strokes. **Export → Starting fog (SVG)** creates an illustration. Like any layered artwork, it can contain geometry behind the visible mask.
- SudokuPad fog requires a verified unique solution. The perimeter option shifts clues, regions and solution coordinates, preserves row and column checks inside, and uses a wildcard frame and `setting-nogrid=1`. Outside positions are for clues in this export. Playable Escape the Grid variables stay in Pencilshire. Keep the link's display setting when sharing.

## Sudoku Maker compatibility

Run `npm run catalog` from the `Sudoform` directory and open `dist/compatibility.html`. Append `-- --json` to also write the results as JSON. The report includes a downloadable Pencilshire project for each solver comparison. Open ordinary examples in the puzzle menu and files ending in `.sudoform-grid.json` under Custom grids → Open file. A blank grid with a test constraint can have zero or many full Sudoku solutions.

The [catalog](https://docs.google.com/spreadsheets/d/1C5rQaYlDJb3HVzHJSp5UibgM9uo57fwRdxgUOl8t7nA/edit#gid=0) snapshot covers first-tab rows 2–191, checked December 30, 2026 UTC. The local inventory retains row numbers, short names, families, and source credits. Alternate implementations remain separate. Tests require no network, imported scripts or external puzzle files.

- Each test specifies the scope of one case. For example, a scoped case may exercise one clue size, direction or polarity. Built-in, custom and combined rows compare an independent predicate with the production solver after a project JSON round trip. Combined rows include manual mask or multi-rule workarounds.
- `npm test` runs every contract. For at most 10,000 possible tuples the harness checks all inputs. Larger domains use seeded samples, labeled witnesses and single-digit mutations. A partial-mask test must preserve valid assignments. The isolated digit-rule comparisons exclude Sudoku houses. Custom grid examples keep the specified geometry and check full completions. Binary layouts also exercise all assignments through 16 cells. Every standard 4×4 digit project also checks full solutions and candidate frequencies against all 288 standard grids.
- The snapshot has 188 scoped solver comparisons and two separate artwork tests. Row 56 checks starting visibility, shifted outside clues and a grouped reveal. Row 72 checks diagonal stroke coverage at hidden corners. Both exercise the production SudokuPad exporter. No row guarantees all parameter combinations, technique parity or execution of third-party scripts.
- To extend coverage, replace a `missing(...)` case under `tests/catalog` with a real project, preserve the independent predicate and witnesses, then remove the ID from the expected gaps in `tests/catalog.test.mjs`. Include the new row in `inventory.tsv` if adding to the snapshot. Regenerate the report after changing constraints or tests.

## Comparing with Interactive Sudoku Solver

The [coverage audit](AUDIT.md) matched all **5,755 eligible entries** on the December 25 snapshot using solver build `256a68d`. The first one-second pass matched 5,345. Four more passes accounted for the remaining 410. Another 590 entries had no completed reference. This checks solution sets for the upstream encodings. The editor and importers have their own support limits. The earlier timings below are historical.

The optional developer audit uses a [local index snapshot](https://github.com/sigh/iss-sudoku-index/tree/674e92b18b8c71ad869148dc434cce50693d8ad4) and a [trusted checkout of ISS](https://github.com/sigh/Interactive-Sudoku-Solver/tree/57ab5f92f9bdf4c4e68580cd5f3b207149262ee3). These links pin the versions used for the original comparison. Extract them separately outside Pencilshire. The index supplies `data/mappings.json` and precomputed `puzzle.iss` files. The Node runner imports the solver's JavaScript only from the second directory. It never loads the generated `puzzle.js` scripts. Neither checkout is a dependency of the web app or required by `npm test`.

```sh
npm run iss -- /path/to/iss-sudoku-index /path/to/Interactive-Sudoku-Solver /tmp/iss-results.json 1000
npm run iss-report -- /tmp/iss-results.json
```

Open `dist/iss-coverage.html`. Expand **Search budgets and answer groups** for matches per pass or filter **Answer groups** to find puzzles with several extensions of a single grid. In **Solver speed**, choose a task and response time. The bars count all attempts, including timeouts in the denominator. The timing table uses matched pairs for its percentiles. Add `--build=2631597` to record a shared solver revision if all inputs actually used that revision.

For a focused rerun append a comma-separated list of puzzle IDs after the time budget on the first command. A run with IDs profiles only those IDs. To include longer reruns in the report, append `--retry=/tmp/second.json --retry=/tmp/third.json` to the report command in chronological order. Only unresolved timeouts from the same snapshot and with the same expected count can be replaced. Keep the JSON output outside the repo. The report lists the first blocking feature, without assuming that resolving it would suffice.

- The runner uses the upstream parser and reads puzzle data only. Ordinary square inputs go through the editable document validator. Solver-only layouts can also use named variables, rectangles, grids without automatic houses, zero-based alphabets, Yin-Yang layers and Chaos Construction. The latter checks both the digits and the exact region labels. It reads the upstream optimizer’s starting anchor coordinates to number those labels consistently. Independent TypeScript rules enforce connected regions, distinct digits, region counts and arrow lengths. Unsupported constructs stop translation of that puzzle. The editor has no public ISS import command.
- The index must report a validated, complete search with 1–10 answers and no cap. Fresh ISS enumeration must reproduce that count for either the whole assignment or, when extra variables exist, the visible grid. Pencilshire then searches independently from the original clues. A match requires both searches to finish and agree on every distinct assignment, including all auxiliary positions. The runner stores compact reference strings and consumes Pencilshire answers one at a time. If a puzzle exceeds the joint reference storage budget, it earns no match credit. Agreement measures the encoding and cannot establish that generated rules accurately reflect the setter’s intent.
- Up to six Node workers run at once. The last numeric argument sets a wall-clock budget in milliseconds for each puzzle including translation, reference solving and Pencilshire solving. A timed-out worker is terminated and replaced. Totals can vary with system load. Timeouts and unsupported puzzles earn no match credit. The profile separately counts Boolean tree depth, direct OR children and distinct encoded machine strings, including puzzles outside the comparison.

The 2026-12-25 index snapshot had 6,345 entries, including 5,755 eligible puzzles. With a 1,000 ms budget on the Mac mini (Node 24.22.2 arm64), 3,648 solution sets matched, 1,481 translations were unsupported, and 626 timed out. There were no completed mismatches. For 601 timeouts, Pencilshire had already accepted the ISS grids and was still searching independently. These are observations from one run.

On December 30 the same full index with the updated solver matched 3,806 of 5,755 eligible inputs. There were 468 timeouts, 1,481 unsupported translations and no completed mismatches. The remaining 590 entries had no eligible reference.

The three most common first blockers in the original run were board or alphabet differences (502), auxiliary variables (488) and automata with too many states (96). Of 1,200 indexed puzzles tagged OR, 326 matched, 112 timed out, 527 were unsupported and 235 lacked completed references. The adapter keeps givens inside alternatives local and groups the filters for one clue into one branch.

### Compare True Candidates while editing

The [performance guide](PERFORMANCE.md#variant-edits-against-iss) shows how to compare the same puzzles after removing clues and after adding a wrong given. Supply the six edited runs to the report to compare caps 1, 2, 8 and 32 on clue removals and caps 1 and 8 on wrong givens.

Under **Solver speed** in the generated report, choose **Remove clues · Counts to 8** and filter to **Multiple** for open grids with count colors. Switch to **Wrong given · Counts to 8** for contradiction proofs. Unsupported inputs, unavailable edits and timeouts have separate totals.

### Compare uniqueness speed

```sh
npm run iss-bench -- /path/to/iss-sudoku-index /path/to/Interactive-Sudoku-Solver /tmp/speed.json 400 1000
npm run iss-report -- /tmp/iss-results.json /tmp/speed.json
```

Open `dist/iss-coverage.html#speed` for timings and filters by tag. The last two benchmark parameters control sample size and the independent wall-clock limit per solver trial. The sample takes the first IDs ordered by SHA-256 of `sudoform-1/` plus the ID across all validated, unique, completed references. It is selected before testing adapter support. Work runs serially on one Node worker, alternating solver order. Each trial uses a fresh native puzzle. Parsing, translation, worker startup and UI rendering are excluded. Timed work covers building the solver, obtaining one solution and proving there is no second solution. A timeout stops further trials for that solver on that puzzle. Completed runs must agree on the exact solution, including warm-up.

On the Apple M6 Mac mini with Node 24.22.2, the December 25 snapshot gave 276 matching pairs out of 400. The adapter rejected 93 cases. Pencilshire hit the one-second limit on 31 others, ISS on zero. Across matching pairs only, each puzzle contributed its median of three timed trials after one warm-up. Median times were 0.448 ms for Pencilshire and 0.490 ms for ISS. Nearest-rank 90th percentiles were 108.49 ms and 1.90 ms respectively. Pencilshire was faster on 141 matched pairs. The long tail and timeouts are the main areas for improvement. These figures measure uniqueness on the shared subset. They do not predict interactive latency, true candidates or logical solving speed.

The December 30 rerun used the same 400 IDs, machine, toolchain, adapter and one-second budget. It matched 290 solutions. The same 93 were unsupported. Pencilshire timed out on 17 and ISS on zero. All 12 translated Region Sum cases matched, up from 5. Across the 290 completed pairs, median times were 0.735 ms for Pencilshire and 0.626 ms for ISS. The respective 90th percentiles were 63.631 ms and 2.314 ms. Pencilshire was faster on 134. The completed subset changed and the machine also performed development work during the run. Treat these as observations, especially near a timeout threshold.

The subsequent December 30 optimization pass matched all 307 translated puzzles with zero timeouts for either solver. The 93 unsupported inputs were unchanged. At `cc43a0f` the full-index audit reached 4,167 matches with 107 timeouts. See the [performance notes](PERFORMANCE.md) for fixed-population timings, the original 17 cases, filter experiments and the allocation replay.

## Combine clues

Open **Tools → Rule group** or `#groups`. Tap or drag cells in order for a sum, then choose **+ Rule** and draw a thermometer on its own path. **Any** permits both to hold. **Exactly one** excludes that case. Select **+ Group** to nest a set of conditions, then select its parent to add another sibling. **Count…** supports =, ≠, <, ≤, > and ≥. A nested group counts once. A grid counts once even if multiple branches hold. In a phone layout, **Cells** and **Rules** jump between views.

For ambiguity puzzles, choose **Region Sum or Renban** in a new group or open `#ambiguous`. A shared line gives every branch the same ordered cells and draws one colored stroke. Changing the path changes every linked rule. Standard Region Sum passes automatically when the line stays in one region. **Require a crossing for Region Sum** turns that case into a failed Region Sum test. Another branch can still accept it. **Save & draw more** keeps the tool active. Use **Draw another** in Elements to resume it.

Each new stroke creates an independent copy. When shared lines have different public rules, the rules list identifies each path by its cells, even if the strokes look identical. SudokuPad receives the artwork and written rules. Check the branches in Pencilshire.

Try drawing a two-cell line inside one box with **Exactly one**. Region Sum already passes, so the digits must **not** be consecutive. Check **Require a crossing** and the same pair must now be consecutive. The editor explains these consequences and keeps both branches available when you move the line. On a fixed grid, two cells in different regions need equal digits for Region Sum. A row or column rule can rule that out. Two-cell entropic and modular lines compare bands and remainders respectively.

**Check combinations** compares the top-level alternatives of groups with two to five branches. Pick an outcome to see an example. Every answer contributes to one row, including those satisfying multiple branches. After the initial 500-answer cap each permitted combination gets an independent search. An unfinished test shows a lower bound or Unknown. The setter’s private intentions never change these counts.

Use **Move an existing clue** for authored state machines, custom patterns, outside clues, globals and other rules. The original clue becomes conditional only when you save. **Undo** restores the previous board. To edit a specialized clue in its own tool, open the saved group from Elements and choose **Rule text & name → Ungroup into separate constraints**. Conditional cage drawings retain their labels without unconditional SudokuPad cage flags. The exported rule text explains the alternatives. Set custom wording for complex overlaps. Pencilshire checks the logic.

## Sketch shading

Open **Tools → Shading** or `#shading`. Paint dark or light clues, drag to extend a stroke, or tap the same color to erase. Use **Undo stroke** to back up. Choose connectivity and the 2×2 restriction independently for both colors, either color or neither.

- **Shading only** treats the square grid as a two-color puzzle independent of Sudoku rows, givens and clues. **Forced** shows colors shared by all completions up to 100. When there are more, the preview shows only proven local deductions. **Example** previews one completion. **Save sketch** stores a single draft in the Pencilshire project, separate from the Sudoku and its export.
- **Link to digits** maps each digit to one color. Choose the dark digits and check the resulting Sudoku count. **Add rule** adds a real constraint with the painted clues. SudokuPad receives clue circles and rule text. Inferred shades stay private. Use **Elements → Shading** to edit a linked rule. For independent color choices, use the Yin-Yang layout. Linked clues can read that layout along with digits and steps.

## Try the visual rule preview

Open **All constraints → Visual rule** or append `#visual` to the URL. Read digits or adjacent pairs. **+ Group** nests conditions. **All** requires every branch, **Any** accepts one or more, **None** negates the group’s OR and **Exactly one** excludes overlaps. **Count…** compares the number of true branches with a chosen integer. Each nested group counts once. The final **Require** control counts matching items on the line or within each segment. In the 9×9 example, try `18253`. The pair 8–2 has sum 10 and difference 6, so it satisfies both tests but counts once. Inspect any pair and try replacing its second digit. Green choices make the whole line pass in isolation.

Use **Run → Each segment** to check counts separately inside each segment. An adjacent pair never spans a dot in this mode. Tap the gaps or type `|` in the test sequence. **Examples → One odd per segment** demonstrates the count reset. **Examples → Equal segment sums** opens a live comparison and passes the dot positions to the native Segment Sum Line tool.

**Open as state machine** copies the rule and the current valid test sequence into the regular editor. You can rename it, save a preset, or apply it to the grid there. Conversion is one-way. Blocks stay in memory for the current page session and grid size. Saved lines use the standard machine format.

## Build and test a state machine

1. Open **State machine** in Tools. Drag-select cells in Digits first to try an exact path. **Load** offers alternating parity, exactly one 1, an ending of 12, a sum divisible by three and a blank starting point.
2. In **State table**, name states and check one or more starts and accepting states. Each row consumes a digit and moves between two states. Write `odd`, `even`, `1-3`, `134`, `!2` (all except 2) or `*` (any). Overlapping rows can branch. A sequence passes when at least one path ends in an accepting state after the last digit. A fresh manual table allows 128 states and 2,048 transitions. Larger generated tables stay editable.
3. Try `1?3` with alternating parity. The middle cell can be any even digit in the line test. Select the second step to highlight its transition. Try `132` to see where it fails. For a passing test, the trace and **Fits** account for the rest of the line. For a failing test, the trace shows each reachable prefix up to the first stop. Save up to 64 expected passes or failures to rerun as you edit.
4. The line test ignores the rest of the board. With selected cells or an existing line, **Read givens** fills in the known digits and **Test on grid** counts solutions up to 100 including all other clues, without changing the puzzle. **Apply to cells** uses the selection. **Draw line** activates the tool. Start at the bulb. **Analyze → Find placements** also works before the first copy is placed.
5. Set the name, color, width and player-facing rule. **Save preset** stores or replaces that name in this browser for this grid size. Each placed line includes its own rule and tests. **Edit & test** changes the active drawing tool. Use **Select** on an existing line to change that copy.

### Inspect a large formula

On a grid up to 9×9, choose **Load → Multiple of 137**. Enter `13?` and select the last step. **Fits 7** means 137 works. **Inspect state 13** highlights `7 → 0`. Follow that arrow to see why the line accepts. Try `136` to see where a rejected line ends.

Formulas can generate up to 4,096 states and 65,536 transitions. **Inspect transitions** opens one state at a time. Search by name and press Enter or choose **Go**. **Edit as table** keeps the selected state and lets you change its outgoing transitions by destination name. Each page shows at most 12 transitions. The tests rerun as you type.

### Revisit a cell

Choose **Draw line**. Drag through an earlier cell or back to the bulb to close a loop. Dragging directly backward undoes a step. To retrace an edge deliberately, tap the cells in order, including every return, then choose **Apply**. Tap the same cell twice for consecutive reads. The curved arrow or Backspace removes the last visit. Shift and the arrow keys extend the path from the keyboard. A machine can read up to 1,024 positions, including visits to the same cell.

**Edit & test** links every visit to its original digit. On the [4×4 example](#try-an-edit-that-changes-the-answer), the line must read exactly one 1. The first and fifth visits share a cell, so neither can be 1. Check **Fits** under the blanks to see the remaining digits. **Test freely** removes the links from the sample. **Read givens** restores the grid path. A saved test marked ↩ remembers which visits are linked, even when the line moves. **Open** means the live check needs more filled digits. **Test on grid** uses the full solver.

When the line doubles back, use the numbered strip to place a dot on a particular pass. SudokuPad gets the waypoints, dot artwork and explicit reading order in the rules. A shared gap can look like a single dot in the drawing. The exported rule text distinguishes the passes.

### Segment dots in a state machine

**Segment dots** controls how the machine sees a break.

- **Whole line** preserves the original behavior.
- **Restart at each dot** requires each segment to end in an accepting state and starts the next at the start states. Try **One 1 per segment** with `12|31|1`.
- **Read dots as |** takes a transition for each dot, so the machine can carry information across the break. Enter `|` alone in a transition. A formula sees a dot as `d == 0`. The `*` digit class and `?` blanks never match a dot. Try **Alternating segments** with `13|24|3`.

Tap a gap or type `|` in a test. When drawing a new line, the editor proposes the test's dot positions and lets you adjust them before committing. When editing a placed line or applying to a selection, **On the grid** has its own dot controls. **Use test dots** copies positions from a test of the same length. **Read givens** copies the current line and its dots into the tester.

**Formula** opens a separate numeric draft. Start at a nonnegative integer. The next-state expression uses `s` for the state, `d` for the digit and `n` for grid size. Return `-1` to stop that path. The final test uses `s` and `n`. Arithmetic uses safe integers with truncating division. Comparisons, logical operators, parentheses and conditional expressions are supported. Use **Edit as table** to convert the reachable states to ordinary editable rows.

| Rule | Start | Next state | Accept |
| --- | --- | --- | --- |
| Sum divisible by 3 | 0 | `(s + d) % 3` | `s == 0` |
| Sum exactly 10 | 0 | `s + d <= 10 ? s + d : -1` | `s == 10` |
| Increasing to the highest digit | 0 | `d > s ? d : -1` | `s == n` |

## Author a sequence rule

Choose **All constraints → Pattern line**. Name it, set the pattern, and write the rule solvers should see in SudokuPad. The pattern reads from the bulb, must match the entire line, and uses the same digit symbols as the grid. A dot matches any digit, brackets choose one digit, and parentheses group alternatives separated by `|`. A test or group can be followed by `?` (optional), `*` (zero or more), or `+` (one or more). Up to 31 tests are allowed. The compiler builds a finite automaton and filters candidates in forward and backward passes.

| Pattern | Meaning |
| --- | --- |
| `.*1.*2.*` | At least one 1 appears before a 2. |
| `[13579]([2468][13579])*` | A 9×9 line alternates parity, starting and ending odd. |
| `(12\|21)+` | Every two-cell segment from the bulb contains a 1 and a 2. |

For a quadruple, tap the top left cell and enter the required digits separated by commas. Repetitions are meaningful. A multi-sum killer accepts several comma-separated totals. To clone distant cells, tap them in turn, then choose **Apply**. Each clone group gets its own number.

## Draft markers for negative constraints

Open **Global rules → Draft markers** or **Analyze → Draft markers**. The `#draft-markers` link opens the same tool on your current puzzle. Start a Kropki or XV draft directly. To use a single negative color, numbered ratios or differences, or a custom pair rule with **All are given**, enable that rule first and choose **Mark blanks undecided**. Existing clues stay in place.

- **?** leaves the edge open for this family. Other rules still apply. **Blank** confirms the absence of a clue and activates the negative rule. Choosing a marker applies its positive rule and the configured exemptions. With the default Kropki setting, either color can represent 1–2.
- **Decide one** advances to the next question mark after each choice. **Paint edges** applies your brush to each crossed edge in a drag, with one undo per stroke. Choose **Undecided** to reopen a decision. **Reopen all blanks** leaves placed markers alone.
- Use O and B for white and black, X and V for sums, Delete for blank, ? to reopen and N to advance. On the main grid, placing a marker settles that family's question mark. Right-click one with the corresponding marker tool to confirm a blank.
- Solution counts use public clues. Up to 512 solutions, Pencilshire checks all the answers against each local choice. Above that, it checks the selected edge separately. **>512** is a lower bound. **Unknown** means the check ran out of time. Two alternatives can keep the same answer.
- **Review forced** previews decisions required by every current solution among the offered choices. On larger puzzles the solver only includes decisions proved from the remaining digit possibilities. A red ring means no offered choice fits. **Use an answer** instead shows a consistent completion for one solution, preferring blank when legal. It can require the answer to meet all private intentions. Preview digits never become givens. Chaos Construction and conditional negatives need manual decisions.
- **Set remaining blank** previews the negative rule on every open edge in this family. The preview shows public counts before and after. Checkmarks indicate blanks and rings indicate markers. Apply the preview and save to commit the whole draft in one undoable change.

Use the amber counter to resume. **Elements → Draft markers** can hide the question marks while you work. Editable files retain them. Resolve every family before exporting artwork or a SudokuPad puzzle. Turning off a family's last negative rule clears its question marks.

### Set a marker budget

Turn on **Marker budget** below the grid to aim for exactly, at most or at least a chosen number of marked edges. Include the markers already on the grid. Two dots stacked on the same edge count once. Each family has its own target. Pencilshire checks the active family and leaves undecided edges in other families open. **Save draft** remembers the target for this puzzle on this device. Changing only a target adds no puzzle undo step. Targets stay out of files and exports.

The **Public** count still uses the current puzzle. **Answers** counts distinct solutions that fit at least one finished layout within budget. **Layouts** counts distinct ways to finish the markers, even if several answers share them. For instance, open every edge on a blank 4×4 with both Kropki negatives enabled. Exactly 14 dots gives 16 answers and 64 layouts from 288 public solutions. A 1–2 pair can often take either color.

Tap a total to try that exact count. **Possible** lists all attainable totals. **Seen** lists examples only. **≥** gives a proven lower bound and **Unknown** leaves the question open. The buttons for an undecided edge count answers after that choice with the target still in effect. **Review forced** includes only decisions proved necessary within budget. **Use an answer** previews one valid layout. Both can narrow the public answer set. Check the before and after counts before applying. You can still save a draft that misses your target.

Budgets support fixed regions and ungrouped Kropki, XV and custom pair families with up to 15 marker types plus blank.

## Compare edge clues

Select a dot, X, V, inequality, difference, ratio or custom pair mark, then **Compare**. You can also open **Analyze → Compare edge clues**. Tap an edge, drag across it, or pick its two cells. On a keyboard, focus the grid and use an arrow key. Shift with an arrow moves focus without choosing an edge.

With **Less than** active on the main board, tap a border to place, reverse or clear the sign. A drag goes from smaller to larger. Switch to **Difference** or **Ratio** beside it. Tap an existing number with the same tool to edit it.

- Choose a row to preview removing, adding or replacing the marker. **Now** marks the existing choice. **Apply** makes one undoable edit.
- **< >** compares both directions. On a map, the first cell is the left or upper one. **Diff.** and **Ratio** show the legal clue values with solution counts underneath. If goals are present the public count comes first.
- Other clue types stay on the same edge by default. When there is a single ordinary clue, check **Replace** to swap it for the new type. The map then tests swaps on every edge with just that kind of clue. For example, on Minarism swap an inequality for a difference while keeping the other five clues.
- **Solutions** counts public answers. **With goals** counts answers meeting every private intention together. **Kept**, **Gained** and **Lost** compare the public answer sets. A dot can lift a negative rule and bring answers back, even if the current puzzle has none.
- **Candidates** shows what the preview allows. Amber cells have changed candidate sets. **Example** prefers an answer that meets all intentions when one is available.
- **Find white dots**, **Find black dots** and the corresponding XV actions test that edit across the whole grid. A green 1 means unique, a purple + means multiple and ? means unfinished. Tap a position to investigate. When testing with intentions, the map can hide edits that break them.
- Counts like **>8** are lower bounds. **Finish check** retries an unfinished edge without the quick search budget. When a dot also defines a Chaos Construction boundary or a negative rule belongs to a group, raise the count limit to compare complete answer sets. Counts that cannot be proved stay unknown.

### Compare a custom symbol

Search for **pair** and use Rule builder to define a symbol, or open a saved definition in the library and choose **Place marks**. Select **Compare** below the grid. The selector lists the custom marks in this puzzle, even those with no placements yet. **Find placements** tests the selected symbol across the grid. Choose **No mark** to look for removals instead.

Try a blank 4×4 Sudoku. Use the formula `a+b==3`, enable **All are given** and choose **Across regions**. In Compare, set the count limit to 100 and try the edge r1c2–r1c3. The empty grid has 72 answers with that negative rule. Placing the symbol requires a 1–2 pair there, which the blank edge previously forbade. The preview shows **0 kept**, **8 gained** and **72 lost**.

**Draft markers** can leave the edge undecided until you choose. A blank commits to the negative rule on that edge. A mark exempts that edge from negatives in its family. Other families stay as they were. Removing the last mark keeps its definition in the puzzle. SudokuPad receives the artwork and rules text. Use an editable file to preserve the rule for analysis.

### Complete dots or XV

With an all-given rule enabled, open **Analyze → Compare edge clues** and choose **Complete dots** or **Complete XV** beside the count limit. This works even if every single marker you try leaves the puzzle impossible.

- **Changes** circles the proposed additions. Switch to **Original** or **Example** to compare the draft and a working answer. Expand **Markers to add** for locations. Apply the whole set in one undoable edit.
- **Meet all intentions together** requires one example that meets all private goals. The solution count always uses public clues alone.
- If the family has question marks, the tool resolves only those edges and respects confirmed blanks. Otherwise it adds missing marks on blank edges in the selected family. Existing marks stay. Numbered ratios and differences use numbered dots. When either color can cover both relations, **Prefer black** changes the choice on ties such as 1–2. Under strict colors one dot cannot cover two required colors.
- The tool shows up to 12 distinct sets, ordered by the number of additions. **Look for more sets** searches a larger sample. Other sets with fewer markers may exist. Conditional negatives and unknown regions still use the single-edge comparison.

## Choose what counts as an answer

In a hybrid puzzle, open **Solver → Count distinct**. **All** counts full solutions. Tap **Digits**, **Stars**, **Route**, **Outside** or another available layer to count that part. With three or more layers, tap additional layers to count combinations. Tap **All** to reset. You can also switch directly in the Count results and keep the same limit.

Try the **One grid, two star patterns** example. Remove its four givens and leave the rule that stars sit on odd digits. You should see 104 full solutions, 100 digit grids and two star patterns. Each preview shows one valid completion of the chosen answer. The same grid can admit both patterns.

- **Full solutions** stays visible alongside the selected layer’s status. Every rule still applies. A unique digit grid can leave the star pattern undecided.
- **Count**, **Estimate** and the solver’s candidate frequencies follow this choice. With **Stars** selected, a count of two next to a digit means two different patterns allow that digit. Several digits can each be compatible with the same pattern. The counts need not add up to the total. Switching layers preserves which candidates are possible.
- The choice stays in this browser for this puzzle. Switching layers leaves undo history, export checks, intentions and placement surveys unchanged. Single-layer puzzles keep their usual controls until you create a custom group.

### Count a few positions

Select cells on the main grid and choose **Solver → Count selected cells**, or open **Analyze → Answer groups**. Tap or drag to paint cells. **Row**, **Column** and **Region** replace that selection with the unit containing its last cell. **Use selection** picks up the original board selection. Try two adjacent cells in the top row of an empty 4×4 Sudoku. You get 12 patterns. Choose **Row** to see 24. The full puzzle still has 288 solutions.

On a hybrid grid, switch layers to include more positions in the same group. Count stars or shading under **Layout** or its puzzle-specific name. Choose **Visits** to ask which cells a route uses. Under **Links**, tap both endpoints to include an edge. The example shows a solid highlight on used links and a dotted one on unused links. **Outside** lists the active outside positions. A Chaos partition can only be counted as a whole.

The preview counts up to 100 distinct patterns. **Show example** and **Next** show full solutions, one per pattern. Name the group and choose **Save & use**. You can now compare this group with **All** in Solver or Count. With the group selected, a frequency of three at a digit means three different patterns can be completed with that digit. Multiple completions of one pattern count once.

Reopen **Count distinct** to rename, copy or delete a group. Saved groups belong to the current puzzle in this browser. They do not change its clues, exports, undo history or full solution check. Removing a required position temporarily disables its group. Restoring that position makes the group available again.

## Read solver results

- **Live** checks for zero, one, or multiple solutions. **True candidates** shows digits that occur in at least one full solution. With candidates enabled, **Color by solution count** shows choices with one distinct answer in green. Darker blues mean more answers. Under **Count cap**, choose 2–10,000 and press **Apply**. Select a cell to inspect its counts. At the cap the number is a lower bound, so 8+ means at least eight. The default is eight. The frequency view shares this setting. Turning color off uses existence checks alone.
- Leave True candidates on while editing to refresh after each change. If a digit check takes time to find the first solution, the grid can show an early pass with only gray digits. The search has ruled out the missing digits. Every gray digit is still pending, even if it is the only one left in a cell. Dark digits have a confirmed solution. With count coloring on, **…** means the digit is still being checked and **+** marks a lower bound. Green appears only after proving exactly one answer for the selected layers. Blue appears when the count is known or reaches the cap. Individual checks start with the cell selected when the request began. The next edit cancels the old request. Undo, redo and lowering the cap can reuse a recent completed result in this tab.
- On a shading or route puzzle, **Checking layout…** means some cells or edges still need a proof. A forced mark appears only after the solver has found a solution with that state and ruled out the other state. A faint edge means both choices work. On hybrid boards and numbered clues outside the grid, gray digits still mean pending. You can keep editing while the checks run.
- Try drawing a clue, undoing it, then trying the other direction or color. On digit grids through 9×9, Pencilshire can reuse a fully enumerated list of solutions or carry proven eliminations into a stricter edit. It searches again when changing the rules could restore a candidate, such as placing a dot that exempts an edge from a negative rule. These shortcuts stay in memory and add nothing to your puzzle file.
- If **Live** already has every full solution, turning on **True candidates** uses them immediately. An exhaustive check that finishes during a slower candidate search can also supply the final counts. Seeing **Multiple** alone is insufficient. The check needs the complete set of solutions.
- **Analyze → Find placements** ranks candidate clues by solutions left. Purple numbers count valid paths beginning at each cell. Select a start to filter, then preview and apply a path in one undoable edit. For example, the default three-cell arrow survey on Ripple Effect examines 3,328 paths and finds 193 valid ones. Remove some givens to compare reductions on a less constrained board.
- For **Linked clues** and eligible **Rule groups**, open the element layer and choose **Find placements**. Compare translations, rotations and reflections of the complete clue. A shared line can instead be redrawn on each trial path. The original stays in place. Enable **Keep all intentions possible together** to require a joint witness for every proposed placement. The public count still includes answers that violate a goal. When the original set is fully enumerated and a new clue only restricts it, the separate intended count shows how many satisfy all goals together.
- With at most 1,000 starting solutions, the survey checks every complete solution against each new clue. Above that limit, it counts to the selected trial cap (1–10,000, default 100). The survey shares proven solutions across placements. It can also count distinct ways to rename interchangeable digits on a grid with a full house. A lower bound appears only after proving more solutions than the cap. The solver checks any unsettled placement individually. Minima, maxima and edges affected by negative rules require fresh searches because adding a marker can restore solutions.
- **Suggest givens for uniqueness** keeps one solution, adds distinguishing givens and then tries removing each addition. Each retained addition is necessary for this set. Other sets may use fewer givens.
- **Count** reports an exact count or a lower bound and previews up to ten solutions. The direct button stops at 10,000. Set a different limit under **Analyze**. **Estimate** samples 512 random search paths and weights completed paths by their inverse probability. A small number of successful paths can produce highly variable results.
- **Logical steps** lists the deductions found by the implemented finders at the current position. Filter by technique or tap a grid cell to see moves that change it. Select a deduction for highlights, reasons and eliminations. Alternating inference chains use cell, house, distinct group and binary variant links. A colored band groups possible locations of one digit. The group is true when any of those locations holds it. Almost locked sets of two to four cells can omit only one of their candidate digits. Chains also use placements required by a sum or Renban. A dashed line rules out a pencilmark and a solid line forces one. Apply or undo steps, inspect a solve path, or choose **Explore from here** on any frame. Open `#logic` to go directly to this panel.
- **Check bypass** withholds the selected deduction and looks for a different explanation or sequence leading to the entire conclusion. In **Logic & bypass options** you can withhold the whole named technique, disable inference chains and choose a limit of 24, 96 or 512 positions. Search compares up to eight promising continuations per position and tries to shorten a discovered path by replaying it. A successful route is evidence of a bypass. The search is bounded and an unsuccessful result is inconclusive.
- **Respect fog** starts enabled for logical steps and paths. The panel shows lit cells and the next reveal. Hidden givens and given pencilmarks enter the position when lit. A deduced placement can trigger a reveal, including in a covered cell. Newly revealed givens do not trigger further reveals. Complete visible clues, public globals and fully exposed negative edges can contribute deductions. A partly visible line or a conditional group with hidden information may be withheld until later. Uncheck **Respect fog** to restart the analysis with the full puzzle. Live counts, solution checks and True Candidates continue to use all constraints.
- **Techniques → Forcing tests** configures a bounded forcing test on a chosen constraint family. Each candidate is assumed in turn and rejected only when propagation proves a contradiction within the specified pass limit.

## Scope

The main editor covers one square board of order 4–16 with independent digit houses, editable regions and up to one binary answer layer plus a route. Unknown regions can also be combined with digit puzzles of order 4–9. [Custom grids](#custom-grids) adds overlapping square boards, hexagons, rectangular boards, cutouts and paired loops with a separate document type. Arbitrary symbols and other topologies remain future work. SudokuPad export covers 4–9 for digit grids and 4–16 for layouts without digits. Layout exports carry public markings and rules. Check the answer in Pencilshire. Pencilshire and SudokuPad share scene data, but individual renderers can differ in typography, opacity and line caps. Custom constraints travel as visuals, rule text and optionally an embedded solution. SudokuPad does not run the TypeScript rule engine.

The library includes built-in constraints, rule groups, shading, the rule builder and custom binary, pattern and state-machine paths. The scanner covers three-cell arrows with every adjacent turn, straight paths, selected right-angle bends, single-cell markers, edges and outside clues. Longer arbitrary paths can be drawn directly. Custom rules and techniques are declarative. The engine does not execute user scripts.

The solver has separate workers for live checks and analysis. For grids with fixed geometry and count limits of at least 100,000, devices reporting three or more logical processors split the search across up to four workers. Each searches disjoint subtrees and reports cumulative progress. Other jobs run on a single worker. The structured logic includes singles, subsets, locked candidates, X-Wings, XY-Wings, alternating inference chains, variant support, locked sum digits, Renban locks and ranges, Whispers alternation, innies and outies. It does not yet cover all C# constraint options, larger almost locked sets, f-puzzles imports, or every human deduction.

## Verify

```sh
npm test
node tests/bench-setting.mjs
npm run bench
```

Start performance work with the [live setting benchmark](PERFORMANCE.md#live-setting-with-true-candidates). It covers open and contradictory grids, both with and without solution-count colors. Add `--hard` for sparse nonconsecutive and anti-knight edits, including the two C# nonconsecutive benchmarks. Add `--live` to compare a fresh search with repeated worker requests after placing givens, arrows, thermometers, dots, killers and Renbans.

After building, run `node tests/bench-answer-groups.mjs` to compare cap-eight candidate times by answer layer. It checks that selecting a layer preserves all supported values on open, constrained and contradictory star grids, a loop and a partition puzzle.

Run `node tests/bench-connected.mjs` for the shading and loop example, a cutout and whole-grid digit sets. It separates cap-eight candidate checks from previews that count up to 100 answers.

Run `node tests/bench-types.mjs` for clue edits and True Candidates on mixed count grids. On January 2, 2027 UTC, warmed cap-eight surveys at a center position on open 6×10 and 10×6 grids took 0.14–0.49 ms at p95 across Minesweeper, player Creek and Cross Creek. On 15×16, the slowest was player Creek at 4.21 ms. These include compilation and exclude worker messaging and rendering. They measure open drafts only.

Run `node tests/bench-grid-geometry.mjs` for cap-eight candidate latency on rectangular One Up drafts, wall suggestions and each loop projection. Times include compilation and search. Worker messaging and rendering are excluded.

Run `node tests/one-up-exhaustive.mjs` to check all 16,777,216 wall layouts on a 4×4 against independently enumerated row assignments. Add `--edits` to also verify the single-wall repair map for every unbalanced layout and the starting wall map for every balanced layout. Add `--nearby` to compute the exact minimum edit distances with and without pinned walls for all layouts. Compare the repair search with those distances on a deterministic sample of 262,146 requests, checking preview solutions and public counts as well.

The tests include independent enumeration of all 288 standard 4×4 boards, solution and candidate comparisons, selected classic cases from the repository benchmark corpus, move soundness, fog and placement checks. The benchmark measures local Node execution with setup included and reports median and p95 after three warm-ups. Browser startup, worker messaging, and rendering are outside those timings.

`src/model.ts` defines portable documents. `rules.ts` compiles constraints into local filters. `engine.ts` schedules them against 16-bit candidate masks and reuses one board per search depth. `logic.ts` and `chains.ts` generate human-readable moves independently from search. `pattern.ts` compiles sequence rules. `machine.ts` filters state-machine paths, `formula.ts` generates numeric states and `machine-editor.ts` handles the live tester. `impact.ts` handles placement surveys and distinguishing givens. `scene.ts` builds the shared drawing and export representation.
