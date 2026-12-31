import { type Puzzle, validate } from "./model.js";
import { sample } from "./sample.js";
import type { Search } from "./engine.js";
import type { CandidateUpdate, Job } from "./worker.js";

const key = "sudoform.workspace.v1";
export class Workspace {
  puzzle = sample();
  status = "Saved";
  private undoStack: Puzzle[] = [];
  private redoStack: Puzzle[] = [];
  private documents: Puzzle[] = [];
  private readonly id = () =>
    crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
  private ids: string[] = [];
  private current = "";
  private blocked = false;
  private stored: string | null = null;

  constructor() {
    try {
      const raw = localStorage.getItem(key);
      this.stored = raw;
      if (raw) {
        const { documents, ids, current } = JSON.parse(raw);
        const puzzles: Puzzle[] = documents.map(validate);
        if (!Array.isArray(ids) || ids.length !== puzzles.length || !ids.includes(current)) throw Error();
        this.documents = puzzles;
        this.ids = ids;
        this.current = current;
        this.puzzle = puzzles[ids.indexOf(current)];
      } else this.create(this.puzzle);
    } catch {
      this.status = "Unsaved";
      this.blocked = true;
    }
  }
  private save() {
    const index = this.ids.indexOf(this.current);
    if (index >= 0) this.documents[index] = this.puzzle;
    if (this.blocked) return;
    try {
      if (localStorage.getItem(key) !== this.stored) {
        this.status = "Save conflict";
        this.blocked = true;
        return;
      }
      const data = JSON.stringify({ documents: this.documents, ids: this.ids, current: this.current });
      localStorage.setItem(key, data);
      this.stored = data;
      this.status = "Saved";
    } catch {
      this.status = "Unsaved";
    }
  }
  create(p: Puzzle) {
    validate(p);
    this.documents.unshift(p);
    this.ids.unshift(this.id());
    this.open(0);
  }
  open(index: number) {
    this.current = this.ids[index];
    this.puzzle = this.documents[index];
    this.undoStack = [];
    this.redoStack = [];
    this.save();
  }
  recent() {
    return this.documents.map((p, i) => ({
      title: p.title,
      n: p.n,
      index: i,
      current: this.ids[i] === this.current,
    }));
  }
  commit(next: Puzzle) {
    validate(next);
    this.undoStack.push(this.puzzle);
    if (this.undoStack.length > 150) this.undoStack.shift();
    this.redoStack = [];
    this.puzzle = next;
    this.save();
  }
  history(redo: boolean) {
    const previous = (redo ? this.redoStack : this.undoStack).pop();
    if (!previous) return false;
    (redo ? this.undoStack : this.redoStack).push(this.puzzle);
    this.puzzle = previous;
    this.save();
    return true;
  }
  get canUndo() {
    return !!this.undoStack.length;
  }
  get canRedo() {
    return !!this.redoStack.length;
  }
}

function solverWorker() {
  const embedded = document.documentElement.dataset.worker;
  return new Worker(embedded ?? "./worker.js", { type: embedded ? "classic" : "module" });
}

// Short checks reuse a warm worker. An edit can interrupt expensive searches
// immediately, even while the worker is blocked in synchronous search.
export class Tasks {
  private worker?: Worker;
  private pool: Worker[] = [];
  private readonly recent = new Map<string, { cap: number; answer: CandidateUpdate }>();
  private id = 0;
  pending = false;
  cancel() {
    this.id++;
    if (this.pending) {
      for (const part of this.pool) part.terminate();
      this.pool = [];
      this.worker?.terminate();
      this.worker = undefined;
    }
    this.pending = false;
  }
  run<T>(
    p: Puzzle | undefined,
    job: Job,
    success: (data: T, ms: number) => void,
    failure: (message: string) => void,
    progress?: (data: T) => void,
  ) {
    this.cancel();
    const id = this.id;
    this.pending = true;
    const workers = Math.min(4, (navigator.hardwareConcurrency || 2) - 1);
    if (p && !p.chaos && job.op === "count" && job.cap >= 100000 && workers > 1) {
      this.parallelCount(p, job.cap, workers, (r, ms) => success(r as T, ms), failure);
      return;
    }
    // A complete answer survives a worker cancellation during the next
    // edit. Undo, redo and lower caps can reuse it. Key on the entire
    // document so an edit to any rule or setting invalidates the hit.
    const cap =
      job.op === "candidates" && job.preview && !job.layoutOnly && !job.exteriorOnly ? job.cap : 0;
    let key = p && Number.isInteger(cap) && cap > 0 && cap <= 10000 ? JSON.stringify(p) : "";
    if (key.length > 65536 && job.op === "candidates") {
      // Large trees of custom constraints can be many megabytes. Keep
      // neither the serialized document nor another copy in the worker.
      key = "";
      job = { ...job, reuse: false };
    }
    const cached = key && this.recent.get(key);
    if (cached && cached.cap >= cap) {
      this.recent.delete(key);
      this.recent.set(key, cached);
      queueMicrotask(() => {
        if (id !== this.id) return;
        this.pending = false;
        const answer = structuredClone(cached.answer);
        if (cached.cap > cap) answer.frequency = answer.frequency.map((n) => Math.min(n, cap));
        success(answer as T, 0);
      });
      return;
    }
    const worker = (this.worker ??= solverWorker());
    worker.onmessage = ({ data }) => {
      if (id !== this.id || data.id !== id) return;
      if (data.progress) {
        progress?.(data.result);
        return;
      }
      this.pending = false;
      if (data.error) failure(data.error);
      else {
        if (key) {
          this.recent.set(key, { cap, answer: structuredClone(data.result) });
          if (this.recent.size > 12) this.recent.delete(this.recent.keys().next().value!);
        }
        success(data.result, data.ms);
      }
    };
    worker.onerror = () => {
      if (id !== this.id) return;
      this.cancel();
      failure("Could not start the solver worker.");
    };
    worker.postMessage({ id, puzzle: p, job });
  }

  private parallelCount(
    p: Puzzle,
    cap: number,
    workers: number,
    success: (result: Search, ms: number) => void,
    failure: (message: string) => void,
  ) {
    const id = this.id;
    const started = performance.now();
    const parts: Search[] = [];
    let completed = 0;
    const fail = (msg: string) => {
      if (id !== this.id) return;
      this.cancel();
      failure(msg);
    };
    try {
      for (let index = 0; index < workers; index++) {
        const worker = solverWorker();
        this.pool.push(worker);
        worker.onerror = () => fail("Count worker failed.");
        worker.onmessage = ({ data }) => {
          if (id !== this.id || data.id !== id) return;
          if (data.error) return fail(data.error);
          parts[index] = data.result;
          if (!data.progress) completed++;
          const count = parts.reduce((sum, part) => sum + part.count + Number(part.capped), 0);
          if (completed < workers && count <= cap) return;
          const samples = parts.flatMap((part) => part.samples).slice(0, 10);
          this.cancel();
          success(
            {
              count: Math.min(cap, count),
              capped: count > cap,
              workers,
              visits: parts.reduce((sum, part) => sum + part.visits, 0),
              samples,
              solution: samples[0] ?? [],
            },
            performance.now() - started,
          );
        };
        const job: Job = { op: "partition", index, workers, cap };
        worker.postMessage({ id, puzzle: p, job });
      }
    } catch {
      fail("Could not start count workers.");
    }
  }
}
