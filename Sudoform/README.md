# Sudoform

Sudoform is a desktop and mobile Sudoku setter. The browser runs the editor and a TypeScript solver locally. It uses Web Workers and SVG, has no runtime package dependencies, and requires no account, solver service, .NET runtime, or WebAssembly.

## Run locally

Use Node 24 and npm from the `Sudoform` directory.

```sh
npm ci
npm run dev
```

Open [the local editor](http://127.0.0.1:4173/). Set `PORT` to choose another port. The development server binds to loopback. Rebuild after editing the source.

`npm run build` produces a static site in `dist/` and a self-contained `dist/Sudoform.html` that can be copied to another device. The standalone version includes a separate worker in the file. For phones that only preview downloaded HTML, use the static site in a browser.

## Set a puzzle

1. Open **Ripple Effect** in the header to name your puzzle, create a grid, duplicate a project or switch documents. The built-in example has 18 givens and a unique solution. **Grid settings** accepts a given string, with zeros or periods for blanks and A–G for 10–16.
2. Select a digit cell and type or use the keypad. Drag through a path in order, or tap cells and choose **Apply**. Start arrows at their circle and thermometers at their bulb. Start outside clues on the edge and drag inward. Use **Select** or the **•••** button in **Elements** to edit a clue. Click an element name to resume drawing with its most recent settings. The eye hides the artwork in Set while its rule remains enforced.
3. **All constraints** includes line, arithmetic, marker, outside, and global rules. **Custom line** defines a directed table of allowed pairs and a linked color, stroke, and start marker. **Pattern line** matches a sequence across the whole path. Both kinds can be reused from the library or selected in a placement survey. Editing one copy leaves the others intact.
4. Under **Fog of war**, paint initial lights. A correct digit clears its neighborhood by default. Adding a dynamic reveal switches to explicit links. Tap a trigger, tap its targets, and apply. Links may reveal distant cells. Include the trigger itself in the initial lights if it should start visible. **Playtest** uses separate entries, notes, and history. Correctness-dependent reveals require a unique solution.
5. **Export** offers a SudokuPad link, SudokuPad JSON, SVG, and editable Sudoform JSON. Sharing or opening a link discloses its puzzle and any embedded solution to the recipient or service. SudokuPad may shorten long links. The app itself stores drafts in this browser's local storage. Export an editable file before changing devices or clearing site data.

### Repeated edits

- **White dot**, **Black dot**, **X** and **V** are separate tools. Tap the middle of a border, drag across it or tap the two cells. Repeat the same marker to remove it. A different dot replaces the old dot, and X and V replace each other. Numbered dots have their own **Ratio** and **Difference** tools. Missing dots and XV markers impose no rule.
- Drag a **Killer cage**, type the total, and press Enter. Tap a cage with that tool to change its total. Right-click a mark with its drawing tool to erase it. On phones use **Erase** in the quick toolbar.
- **Global rules** switches apply immediately. **All rules** shows the rest, including both diagonals. Use **Analyze** while drawing to start the placement search with the current constraint selected.
- Press `/` to search, use the arrow keys to choose a match and Enter to activate it. B and O pick black and white dots. A, T, and K select arrows, thermometers, and killer cages. Large grids reserve digit keys first. Arrow keys move, Shift extends selection and Escape cancels the current action. Undo with Ctrl/Command Z and redo with Ctrl/Command Shift Z.
- **Help** includes optional WASD navigation, blue entries and a Playtest shortcut for switching digits and notes with Space or numpad Enter. WASD replaces conflicting tool shortcuts. These preferences stay in the browser.

## Author a sequence rule

Choose **All constraints → Pattern line**. Name it, set the pattern, and write the rule solvers should see in SudokuPad. The pattern reads from the bulb, must match the entire line, and uses the same digit symbols as the grid. A dot matches any digit, brackets choose one digit, and parentheses group alternatives separated by `|`. A test or group can be followed by `?` (optional), `*` (zero or more), or `+` (one or more). Up to 31 tests are allowed. The compiler builds a finite automaton and filters candidates in forward and backward passes.

| Pattern | Meaning |
| --- | --- |
| `.*1.*2.*` | At least one 1 appears before a 2. |
| `[13579]([2468][13579])*` | A 9×9 line alternates parity, starting and ending odd. |
| `(12\|21)+` | Every two-cell segment from the bulb contains a 1 and a 2. |

For a quadruple, tap the top left cell and enter the required digits separated by commas. Repetitions are meaningful. A multi-sum killer accepts several comma-separated totals. To clone distant cells, tap them in turn, then choose **Apply**. Each clone group gets its own number.

## Read solver results

- **Live** checks for zero, one, or multiple solutions. **True candidates** shows digits that occur in at least one full solution. With candidates enabled, **Color by solution count** shows unique choices in green. Darker blues mean more solutions, saturating at eight. The frequency view counts solutions per candidate up to the chosen cap.
- **Analyze → Find placements** ranks candidate clues by solutions left. Purple numbers count valid paths beginning at each cell. Select a start to filter, then preview and apply a path in one undoable edit. For example, the default three-cell arrow survey on Ripple Effect examines 3,328 paths and finds 193 valid ones. Remove some givens to compare reductions on a less constrained board.
- With at most 1,000 starting solutions, the survey checks every complete solution against each new clue. Above that limit it searches each trial independently, counting up to 100 and reporting overflow as a lower bound. It never classifies a placement as impossible just because a sample missed it. Minima and maxima also require fresh searches because adjacent markers can change the old rule.
- **Suggest givens for uniqueness** keeps one solution, adds distinguishing givens and then tries removing each addition. Each retained addition is necessary for this set. Other sets may use fewer givens.
- **Count** reports an exact count or a lower bound and previews up to ten solutions. The direct button stops at 10,000. Set a different limit under **Analyze**. **Estimate** samples 512 random search paths and weights completed paths by their inverse probability. A small number of successful paths can produce highly variable results.
- **Logical steps** lists the deductions found by the implemented finders at the current position. Select a deduction for highlights, reasons and eliminations. Alternating inference chains use cell, house, distinct group and binary variant links. A dashed line rules out a pencilmark and a solid line forces one. Apply one step or inspect a full deterministic path. **Check bypass** withholds the selected deduction and looks for another route to its conclusion. A successful path is evidence of a bypass. A stalled path is inconclusive.
- **Custom technique** configures a bounded forcing test on a chosen constraint family. Each candidate is assumed in turn and rejected only when propagation proves a contradiction within the specified pass limit.

## Scope

The current grid model covers one square board of order 4–16 with standard boxes, Latin rows and columns, or editable regions. Overlapping grids, arbitrary symbols, and general non-square topologies remain future work. SudokuPad export covers sizes 4–9. Sudoform and SudokuPad share scene data, but individual renderers can differ in typography, opacity and line caps. Custom constraints travel as visuals, rule text and optionally an embedded solution. SudokuPad does not run the TypeScript rule engine.

The library includes 45 built-in constraint types plus custom binary and pattern paths. The scanner covers three-cell arrows with every adjacent turn, straight paths, selected right-angle bends, single-cell markers, edges and outside clues. Longer arbitrary paths can be drawn directly. Custom rules and techniques are declarative. The engine does not execute user scripts.

The solver has separate workers for live checks and analysis. For count limits of at least 100,000, devices reporting three or more logical processors split the search across up to four workers. Each searches disjoint subtrees and reports cumulative progress. Other jobs run on a single worker. The structured logic includes singles, subsets, locked candidates, X-Wings, XY-Wings, alternating inference chains, variant support, locked sum digits, innies and outies. It does not yet cover all C# constraint options, grouped inference chains, f-puzzles imports, or every human deduction. Logical analysis uses the entire puzzle, including clues behind fog.

## Verify

```sh
npm test
npm run bench
```

The tests include independent enumeration of all 288 standard 4×4 boards, solution and candidate comparisons, selected classic cases from the repository benchmark corpus, move soundness, fog and placement checks. The benchmark measures local Node execution with setup included and reports median and p95 after three warm-ups. Browser startup, worker messaging, and rendering are outside those timings.

`src/model.ts` defines portable documents. `rules.ts` compiles constraints into local filters. `engine.ts` schedules them against 16-bit candidate masks and reuses one board per search depth. `logic.ts` and `chains.ts` generate human-readable moves independently from search. `pattern.ts` compiles sequence rules. `impact.ts` handles placement surveys and distinguishing givens. `scene.ts` builds the shared drawing and export representation.
