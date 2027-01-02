import type { GridWorkspace } from "./grid-workspace.js";
import { countEditor } from "./count-editor.js";
import { countHint } from "./count-hint.js";
import { setTip } from "./count-logic.js";
import { TypeLibrary } from "./type-library.js";
import { publicGrid } from "./custom-grid.js";

// A child panel borrows the dialog while the saved grid keeps its history,
// active play entries and selected cell. Cancel discards only the draft.
export function gridCountPanel(
  host: HTMLElement,
  workspace: GridWorkspace,
  cap: number,
  entries: Record<number, number> | undefined,
  apply: (dark: number[], light: number[]) => void,
  resume: () => void,
) {
  const parent = host.parentElement!;
  const before = parent.scrollTop;
  const panel = document.createElement("div");
  panel.id = "type-studio";
  panel.className = "lab";
  host.hidden = true;
  host.after(panel);
  parent.scrollTop = 0;
  let stop: (() => void) | undefined;
  function dispose() {
    stop?.();
    parent.removeEventListener("cancel", cancel);
    panel.remove();
    host.hidden = false;
  }
  function close() {
    dispose();
    resume();
    parent.scrollTop = before;
  }
  function cancel(e: Event) {
    e.preventDefault();
    e.stopPropagation();
    close();
  }
  parent.addEventListener("cancel", cancel);
  panel.addEventListener("click", (e) => {
    if ((e.target as Element).closest('[data-do="dismiss"]')) cancel(e);
  });
  const original = workspace.puzzle;
  if (entries) {
    const q = publicGrid(original);
    q.givens = { ...q.givens, ...entries };
    q.template!.tips = structuredClone(original.template!.tips);
    stop = countHint(
      panel,
      q,
      (move) => {
        apply(move.dark, move.light);
        close();
      },
      (move, text) => {
        workspace.edit((grid) => setTip(grid.template!, move, text));
        return workspace.status === "Saved locally";
      },
    );
  } else {
    const draft = structuredClone(original);
    stop = countEditor(
      panel,
      draft,
      false,
      cap,
      () => {
        if (JSON.stringify(original.template) !== JSON.stringify(draft.template))
          workspace.edit((grid) => {
            grid.template = draft.template;
          });
        close();
      },
      close,
      () => {
        const library = new TypeLibrary();
        library.add(draft.template!.definition);
        if (library.warning) throw Error(library.warning);
      },
    );
  }
  return dispose;
}
