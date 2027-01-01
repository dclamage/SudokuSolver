import { operators } from "./tomtom.js";

// The cage editor, reusable branch editor and placement scan submit
// the same value and operation fields.
export function arithmeticControls(form: HTMLElement) {
  const input = form.querySelector<HTMLInputElement>("#value")!;
  const operation = form.querySelector<HTMLSelectElement>("#operation")!;
  const buttons = document.createElement("div");
  buttons.className = "tom-operations";
  buttons.setAttribute("role", "group");
  buttons.setAttribute("aria-label", "Operation");
  const names: Record<string, string> = { "+": "Add", "-": "Subtract", "*": "Multiply", "/": "Divide" };
  const choices = Array.from(operation.options, (o) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    button.value = o.value;
    button.textContent = o.text;
    button.title = names[o.value] ?? "Any operation";
    button.setAttribute("aria-label", names[o.value] ?? "Hidden");
    button.onclick = () => choose(o.value);
    buttons.append(button);
    return button;
  });
  function choose(op: string) {
    const changed = operation.value !== op;
    operation.value = op;
    for (const b of choices) b.setAttribute("aria-pressed", String(b.value === op));
    if (changed) operation.dispatchEvent(new Event("change"));
  }
  const label = operation.closest("label")!;
  label.hidden = true;
  label.after(buttons);
  choose(operation.value);
  input.onkeydown = (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
    const key = ev.key;
    if (key === "-" && !input.value) return;
    const op = key === "?" ? "" : key === "x" || key === "X" || key === "×" ? "*" : key === "÷" ? "/" : key;
    if (op && !Object.hasOwn(operators, op)) return;
    ev.preventDefault();
    ev.stopPropagation();
    choose(op);
  };
}
