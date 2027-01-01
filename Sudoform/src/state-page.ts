import { escapeHtml as esc, icon } from "./icons.js";
import { separator, type CompiledMachine, type testMachine, type Machine } from "./machine.js";

// A pair of full selects per transition creates millions of option nodes
// for a generated table. Share one searchable list across a single page.
export const statePageSize = 12;
export const pagedTable = (m: Machine) => !!m.wide || m.states.length > 32 || m.transitions.length > 80;

export function stateId(m: Machine, name: string) {
  const key = name.trim().toLowerCase();
  return m.states.findIndex((s) => s.name.trim().toLowerCase() === key);
}

export function statePage(m: Machine, current: number, page: number) {
  const s = m.states[current];
  const rows: number[] = [];
  for (let i = 0; i < m.transitions.length; i++) if (m.transitions[i].from === current) rows.push(i);
  const pages = Math.ceil(rows.length / statePageSize);
  page = Math.max(0, Math.min(pages - 1, page));
  const first = page * statePageSize;
  const go = (cmd: string, label: string, title: string, disabled = false) =>
    `<button type="button" class="btn" data-machine="${cmd}" title="${esc(title)}" aria-label="${esc(title)}" ${disabled ? "disabled" : ""}>${label}</button>`;
  const del = (cmd: string, title: string) =>
    `<button type="button" class="remove" data-machine="${cmd}" title="${esc(title)}" aria-label="${esc(title)}">${icon("close")}</button>`;
  const readOnly = !!m.formula;
  return `<div class="spread"><h3>State ${current + 1} of ${m.states.length}</h3>
    ${readOnly ? "" : '<button class="link" type="button" data-machine="state">+ State</button>'}</div>
    <datalist id="state-names">${m.states.map((s, i) => `<option value="${esc(s.name)}" data-option="${i}"></option>`).join("")}</datalist>
    <div class="state-jump">
      ${go("show-state:" + (current - 1), "‹", "Previous state", current === 0)}
      <input aria-label="Find state by name" type="search" placeholder="Find state by name" id="find-state" autocomplete="off" list="state-names">
      ${go("find-state", "Go", "Open named state")}
      ${go("show-state:" + (current + 1), "›", "Next state", current + 1 === m.states.length)}
    </div>
    ${
      readOnly
        ? `<strong>From ${esc(s.name)}${s.start ? " · Start" : ""}${s.accept ? " · Accept" : ""}</strong>`
        : `<div class="machine-rows">
      <div class="states muted"><span>Name</span><span>Start</span><span>Accept</span></div>
      <div class="states">
      <input data-state="${current}" data-key="name" aria-label="State ${current + 1} name" maxlength="32" value="${esc(s.name)}">
      ${(["start", "accept"] as const).map((k) => `<label><input type="checkbox" data-state="${current}" data-key="${k}" aria-label="State ${current + 1} ${k}" ${s[k] ? "checked" : ""}></label>`).join("")}
      ${del("state-remove:" + current, "Remove this state and its transitions")}</div>
    </div>`
    }
    <div class="spread"><h3>Transitions (${rows.length})</h3>
    ${readOnly ? "" : '<button class="link" type="button" data-machine="arc">+ Transition</button>'}</div>
    <div class="machine-rows${readOnly ? " next-states" : ""}">
      ${rows.length ? (readOnly ? "" : `<div class="outgoing muted"><span>Read</span><span>Go to state</span></div>`) : "<small>No transitions leave this state.</small>"}
      ${rows
        .slice(first, first + statePageSize)
        .map((i) => {
          const t = m.transitions[i],
            name = m.states[t.to].name;
          if (readOnly)
            return `<button type="button" data-machine="follow:${i}" data-row="${i}" class="btn" aria-label="Read ${esc(t.on)}, go to state ${esc(name)}"><b>${esc(t.on)}</b> → ${esc(name)}</button>`;
          return `<div class="arcs outgoing" data-row="${i}">
          <input data-arc="${i}" data-key="on" aria-label="Transition ${i + 1} digits" value="${esc(t.on)}">
          <input data-destination="${i}" aria-label="Transition ${i + 1} destination" list="state-names" autocomplete="off" value="${esc(name)}">
          ${go("follow:" + i, "→", "Follow transition " + (i + 1))}
          ${del("arc-remove:" + i, "Remove transition " + (i + 1))}</div>`;
        })
        .join("")}
    </div>
    ${
      pages > 1
        ? `<div class="spread">
      ${go("state-page:" + (page - 1), "Previous", "Previous transitions", page === 0)}
      <small>${page + 1} of ${pages}</small>
      ${go("state-page:" + (page + 1), "Next", "Next transitions", page + 1 === pages)}
    </div>`
        : ""
    }
    <small>${readOnly ? "Select a transition to follow it. Edit the formula above or choose Edit as table to make individual changes." : "Enter a destination by name. Follow its arrow to inspect that state."}</small>`;
}

// Keep rejected prefixes intact so the first missing transition is visible.
// When a test passes, show paths that can finish using the supported digits.
export function acceptedTrace(a: CompiledMachine, masks: number[], result: ReturnType<typeof testMachine>) {
  const { accepted, support, steps } = result;
  if (!accepted) return steps;
  const path = [steps[0]];
  const live = new Uint8Array(a.count);
  const next = new Uint8Array(a.count);
  for (let i = 0; i < masks.length; i++) {
    if (masks[i] === separator && a.boundary === "restart") {
      path.push(steps[i + 1]);
      continue;
    }
    const mask = masks[i] === separator ? separator : support[i];
    live.fill(0);
    next.fill(0);
    for (const s of path[i]) live[s] = 1;
    for (let k = 0; k < a.from.length; k++) if (live[a.from[k]] && a.on[k] & mask) next[a.to[k]] = 1;
    path.push(steps[i + 1].filter((s) => next[s]));
  }
  path[masks.length] = path[masks.length].filter((s) => a.accept[s]);
  for (let i = masks.length - 1; i >= 0; i--) {
    if (masks[i] === separator && a.boundary === "restart") {
      path[i] = path[i].filter((s) => a.accept[s]);
      continue;
    }
    const mask = masks[i] === separator ? separator : support[i];
    live.fill(0);
    next.fill(0);
    for (const s of path[i + 1]) next[s] = 1;
    for (let k = 0; k < a.from.length; k++) if (next[a.to[k]] && a.on[k] & mask) live[a.from[k]] = 1;
    path[i] = path[i].filter((s) => live[s]);
  }
  return path;
}
