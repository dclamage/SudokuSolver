import { surveyFill, type FillRequest } from "./fill-survey.js";
import { fillCandidates } from "./fill-candidates.js";
import { answerProjection, puzzleGroups } from "./answer-groups.js";
import { FillSearch } from "./fill-search.js";
import { submittedShading } from "./submitted-shading.js";
import { deriveColors } from "./color-logic.js";
import { testDeduction, type TestDeduction } from "./deduction.js";
import { prepareMethods } from "./method.js";
import { surveyRelations, type RelationRequest } from "./relation-survey.js";
import type { Category } from "./color-facts.js";
import type { MarkerBudget } from "./marker-target.js";
import type { AnswerSelection } from "./answer-groups.js";
import { surveyTapa, type TapaRequest } from "./tapa-analysis.js";
import { measureEdit } from "./edit-outcomes.js";
import { analyzeDraft, countDraftEdge } from "./draft-analysis.js";
import { prepareWallDigits } from "./wall-digits.js";
import { surveyWalls, type WallRequest } from "./wall-analysis.js";
import { surveyBlocks, type LoopRequest } from "./loop-analysis.js";
import { loopCounts } from "./simple-loop.js";
import { starSearch, starCounts } from "./star-counts.js";
import { surveyStarRegions, type StarRequest } from "./star-analysis.js";
import { areaEngine, areaSizes, type AreaRequest } from "./area-sizes.js";
import { findTotals } from "./sum-totals.js";
import type { Term } from "./sum-clue.js";
import { surveyKey } from "./key-survey.js";
import { testLinked } from "./linked.js";
import { surveyLoopClues, type LoopSurveyRequest } from "./loop-survey.js";
import { analyzeGrid, type GridRequest } from "./grid-analysis.js";
import type { BypassOptions } from "./bypass.js";
import type { ExteriorKind } from "./exterior.js";
import { outsideSurvey } from "./exterior-survey.js";
import { outsideValues } from "./outside-values.js";
import { growRegion, type GrowRequest } from "./grow-region.js";
import { checkPosition, rehearseHints, type RehearsalRequest } from "./hint-rehearsal.js";
import { combinations } from "./branch-analysis.js";
import { review } from "./review.js";
import { compareEdge, surveyEdges, type EdgeRequest, type EdgeClue } from "./edge-analysis.js";
import { completeMarkers, type MarkerRequest } from "./marker-completion.js";
import { suggest, type Request } from "./suggest.js";
import { tileSurvey } from "./tile-survey.js";
import { analyzeRoute } from "./route-analysis.js";
import { hasDigits, afterRoute } from "./route.js";
import { type ElementSpec, type Puzzle, validate } from "./model.js";
import { shadeRule } from "./shading.js";
import { compareRuns } from "./stream-survey.js";
import { compareGridCount, compareRoom, type CountIdentity } from "./room-survey.js";
import { gridEngine, type CustomGrid } from "./custom-grid.js";
import { compareIslands } from "./island-survey.js";
import { exampleSurvey, guideExamples } from "./example-survey.js";
import { countGuides, type CountGuide } from "./count-guide.js";
import { surveyCounts } from "./count-impact.js";
import { survey, alternatives } from "./layout-analysis.js";
import { checkIntentions, intendedAnswer } from "./intentions.js";
import { analyzeRegions, type RegionRequest } from "./region-analysis.js";
import { CandidateIndex } from "./candidate-index.js";
import { Engine, type Search } from "./engine.js";
import { impact, makeUnique, type ScanOptions } from "./impact.js";
import { movesFor, startLogic, trace, type Move, type Position } from "./logic.js";

export type CandidateUpdate = ReturnType<Engine["trueCandidates"]> & {
  pending?: number[];
  counting?: number[];
  fillSizes?: number[][];
  fillPending?: number[];
  check?: { result: Search; ms: number };
};

export type Job =
  | { op: "area-sizes"; request: AreaRequest }
  | { op: "area-preview"; protect: boolean; groups?: AnswerSelection }
  | { op: "sum-totals"; terms: Term[] }
  | { op: "key-survey"; index: number; name: string; cap: number; finish: boolean }
  | { op: "test-link"; index: number; sample: string }
  | { op: "custom-grid"; request: GridRequest }
  | { op: "grid-counts"; grid: CustomGrid; cell: number; cap: number; prove?: boolean }
  | { op: "count-guides"; grid?: CustomGrid; intended: boolean }
  | { op: "count-map"; grid?: CustomGrid; guide: CountGuide; identity: CountIdentity; cap: number; prove?: boolean }
  | { op: "grid-hint"; grid: CustomGrid }
  | { op: "loop-survey"; request: LoopSurveyRequest }
  | { op: "outside-survey"; kind: ExteriorKind; value: number }
  | { op: "outside-values"; cap?: number; e: ElementSpec; index: number; protect: boolean }
  | { op: "grow-region"; request: GrowRequest }
  | { op: "branches"; index: number; cap: number }
  | { op: "review"; target: number; area: number[] }
  | { op: "walls"; request: WallRequest }
  | { op: "loop-blocks"; request: LoopRequest }
  | { op: "tapa"; request: TapaRequest }
  | { op: "star-regions"; request: StarRequest }
  | { op: "edge"; request: EdgeRequest }
  | { op: "draft-preview" }
  | { op: "draft-edge"; budget?: MarkerBudget; family: string; cells: [number, number] }
  | { op: "draft-markers"; budget?: MarkerBudget; family: string; protect: boolean }
  | { op: "complete-markers"; request: MarkerRequest }
  | { op: "survey-edges"; kind: EdgeClue; value: number; protect: boolean; replace?: EdgeClue }
  | { op: "suggest"; request: Request }
  | { op: "tiles"; cell: number; cap: number }
  | { op: "route"; cap: number; prove: boolean }
  | { op: "fill-survey"; request: FillRequest }
  | { op: "regions"; request: RegionRequest }
  | { op: "stream-compare"; line: number; cap: number; prove?: boolean }
  | { op: "room-compare"; cell: number; cap: number; prove?: boolean; identity?: CountIdentity }
  | { op: "island-compare"; cell: number; cap: number; prove?: boolean }
  | { op: "example-survey"; answer: number[]; cap: number; prove?: boolean }
  | { op: "guide-examples"; publicSamples?: number[][] }
  | { op: "survey"; brush: number; cap: number; prove?: boolean }
  | { op: "intentions" | "intended" }
  | { op: "alternatives" }
  | { op: "sketch" }
  | { op: "check"; submitShading?: boolean }
  | { op: "hint-consistency" }
  | { op: "color-proof"; groups: Category[]; hasWitness: boolean }
  | { op: "relations"; request: RelationRequest }
  | { op: "deduction"; position: Position; request: TestDeduction }
  | { op: "methods"; position: Position }
  | { op: "unique" }
  | { op: "estimate"; groups?: AnswerSelection }
  | { op: "count"; cap: number; groups?: AnswerSelection; near?: number[] }
  | {
      op: "candidates";
      groups?: AnswerSelection;
      cap: number;
      layoutOnly?: boolean;
      exteriorOnly?: boolean;
      priority?: number;
      preview?: boolean;
      check?: boolean;
      reuse?: boolean;
    }
  | { op: "partition"; groups?: AnswerSelection; cap: number; index: number; workers: number }
  | { op: "moves" | "path"; position?: Position; skip?: Move; options?: BypassOptions; guided?: boolean }
  | { op:"rehearse"; request:RehearsalRequest }
  | {
      op: "impact";
      options?: ScanOptions;
      template: ElementSpec;
      length: number;
      bend: boolean;
      anchor?: number;
    };

function selectedSizes(p: Puzzle, groups?: AnswerSelection) {
  return groups ? answerProjection(puzzleGroups(p), groups, p.givens.length, false)?.slots : undefined;
}

let previousCandidates: CandidateIndex | undefined;

function run(p: Puzzle, job: Exclude<Job, { op: "custom-grid" | "loop-survey" | "grid-counts" | "count-guides" | "count-map" | "grid-hint" }>, id: number) {
  if (!hasDigits(p) && ["moves", "path", "impact", "unique"].includes(job.op))
    throw Error("This analysis requires a digit grid.");
  switch (job.op) {
    case "fill-survey":
      return surveyFill(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "area-sizes":
      return areaSizes(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "area-preview":
      return areaEngine(p, job.protect, job.groups).search(100, 10);
    case "sum-totals":
      return findTotals(p, job.terms);
    case "key-survey":
      return surveyKey(p, job.index, job.name, job.cap, job.finish, (result) =>
        self.postMessage({ id, result, progress: true }),
      );
    case "test-link":
      return testLinked(p, p.elements[job.index], job.sample);
    case "outside-survey":
      return outsideSurvey(p, job.kind, job.value);
    case "grow-region":
      return growRegion(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "outside-values":
      return outsideValues(p, job.e, job.index, job.protect,
        (result) => self.postMessage({ id, result, progress: true }), true, job.cap);
    case "branches":
      return combinations(p, job.index, job.cap);
    case "review":
      return review(p, job.target, job.area, (result) => self.postMessage({ id, result, progress: true }));
    case "walls":
      return surveyWalls(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "loop-blocks":
      return surveyBlocks(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "tapa":
      return surveyTapa(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "star-regions":
      return surveyStarRegions(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "edge":
      return compareEdge(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "draft-preview":
      return measureEdit(p, 512, 12000, false).outcome;
    case "draft-edge":
      return countDraftEdge(p, job.family, job.cells, job.budget);
    case "draft-markers":
      return analyzeDraft(p, job.family, job.protect, job.budget);
    case "complete-markers":
      return completeMarkers(p, job.request);
    case "survey-edges":
      return surveyEdges(
        p, job.kind, job.value, job.protect,
        (result) => self.postMessage({ id, result, progress: true }),
        job.replace,
      );
    case "suggest":
      return suggest(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "tiles":
      return tileSurvey(p, job.cell, job.cap);
    case "route":
      return analyzeRoute(p, job.cap, job.prove);
    case "regions":
      return analyzeRegions(p, job.request);
    case "intentions":
      return checkIntentions(p);
    case "intended":
      return intendedAnswer(p);
    case "stream-compare":
      return compareRuns(p, job.line, job.cap, job.prove, (result) =>
        self.postMessage({ id, result, progress: true }),
      );
    case "room-compare":
      return compareRoom(p, job.cell, job.cap, job.prove,
        (result) => self.postMessage({ id, result, progress: true }), job.identity);
    case "guide-examples":
      return guideExamples(p,job.publicSamples);
    case "example-survey":
      return exampleSurvey(p, job.answer, job.cap, job.prove, (result) =>
        self.postMessage({ id, result, progress: true }),
      );
    case "island-compare":
      return compareIslands(p, job.cell, job.cap, job.prove, (result) =>
        self.postMessage({ id, result, progress: true }),
      );
    case "survey":
      return survey(p, job.brush, job.cap, job.prove);
    case "alternatives":
      return alternatives(p);
    case "sketch": {
      const rule = shadeRule(p.n, p.shadeSketch!, false);
      const engine = new Engine(
        { ...p, field: undefined, chaos: undefined, route: undefined, exterior: undefined },
        [rule],
      );
      engine.root.fill(3);
      const masks = engine.root.slice();
      const valid = engine.propagate(masks);
      const result = engine.search(100, 100, masks);
      if (valid && result.count && !result.capped) {
        masks.fill(0);
        for (const sample of result.samples) for (let i = 0; i < masks.length; i++) masks[i] |= sample[i];
      }
      return { ...result, masks };
    }
    case "color-proof": {
      if (!job.hasWitness) {
        const witness = new Engine(p).boundedSearch(0, 0, 12000);
        if (!witness) throw Error("The consistency check is unfinished. Try True candidates first.");
        if (!witness.capped) throw Error("These clues and entries cannot all be true.");
      }
      return deriveColors(p, startLogic(p), job.groups);
    }
    case "hint-consistency":
      return new Engine(p).boundedSearch(0, 0, 12000)?.capped;
    case "relations":
      return surveyRelations(p, job.request, (result) => self.postMessage({ id, result, progress: true }));
    case "deduction":
      return testDeduction(p, job.position, job.request);
    case "methods":
      return prepareMethods(p, job.position).reports;
    case "check":
    case "count": {
      if (job.op === "check" && job.submitShading) {
        const answer = submittedShading(p);
        if (answer) return answer;
      }
      const limit = job.op === "count" ? job.cap : 2;
      const samples = job.op === "check" ? 2 : 10;
      const groups = job.op === "count" ? job.groups : undefined;
      if (p.fill) return new FillSearch(p, [], selectedSizes(p, groups)).search(limit, samples);
      const fast = !groups && (loopCounts(p, limit, "count", samples) ?? starSearch(p, limit, samples));
      if (fast) return fast;
      const engine = new Engine(p, undefined, groups);
      if (p.oneUp) prepareWallDigits(p, engine);
      if (job.op === "count" && job.near) {
        const quick = engine.boundedSearch(limit, samples, 2000, engine.root, job.near);
        if (quick) return quick;
      }
      if (!groups && p.field?.kind === "stars" && !p.field.digits && p.n >= 9) {
        const early = engine.boundedSearch(limit, samples, 3000) ?? starSearch(p, limit, samples, true);
        if (early) return early;
      }
      return engine.search(limit, samples);
    }
    case "partition": {
      const engine = new Engine(p, undefined, job.groups);
      if (p.oneUp) prepareWallDigits(p, engine);
      return engine.countPart(job.cap, job.index, job.workers, (result) =>
        self.postMessage({ id, result, progress: true }),
      );
    }
    case "unique":
      return makeUnique(p);
    case "estimate":
      if (p.fill) return new FillSearch(p, [], selectedSizes(p, job.groups)).estimate();
      return new Engine(p, undefined, job.groups).estimate();
    case "candidates": {
      const start = performance.now();
      // With cap one only existence matters. Reuse the standard search
      // order and specialized layout solvers for that question.
      const groups = job.cap > 1 ? job.groups : undefined;
      if (p.fill)
        return fillCandidates(
          p,
          job.cap,
          job.priority,
          job.preview ? (result) => self.postMessage({ id, result, progress: true }) : undefined,
          selectedSizes(p, groups),
        );
      const loop = !groups && loopCounts(p, job.cap, "edges", 0);
      if (loop) return { masks: loop.masks, frequency: loop.frequency };
      const stars = !groups && starCounts(p, job.cap, [], false, 0);
      if (stars) return { masks: stars.masks, frequency: stars.frequency };
      const engine = new Engine(p, undefined, groups);
      if (p.oneUp) prepareWallDigits(p, engine);
      const first = job.exteriorOnly ? afterRoute(p) : job.layoutOnly && p.field?.digits ? p.n * p.n : 0;
      if (!job.preview || job.layoutOnly || job.exteriorOnly) return engine.trueCandidates(job.cap, first);
      // Only plain digit searches share their answer index and uniqueness
      // proof. Other layers can still report progress on individual slots.
      const plain = !job.groups && !p.field && !p.route && !p.chaos && !p.exterior;
      const reuse = plain && job.reuse !== false && p.n <= 9;
      const indexed = reuse && previousCandidates?.restrict(p, engine, job.cap);
      if (indexed) {
        const { masks, frequency, result } = indexed;
        const check = job.check ? { result, ms: performance.now() - start } : undefined;
        return { masks, frequency, check };
      }
      let complete: CandidateIndex | undefined;
      let check: CandidateUpdate["check"];
      let next = start + 24;
      const answer = engine.trueCandidates(job.cap, first, {
        priority: job.priority,
        // Send the compact masks once. The editor suppresses this frame
        // when actual witnesses arrive promptly, even on a warm worker.
        bounds: (bounds) => self.postMessage({ id, bounds, progress: true }),
        complete: reuse
          ? (solutions) => {
              complete = new CandidateIndex(p, solutions);
            }
          : undefined,
        checked: plain && job.check
          ? (result) => {
              check = { result, ms: performance.now() - start };
            }
          : undefined,
        preview(possible, confirmed, frequency, settled) {
          const now = performance.now();
          if (now < next) return;
          next = now + 80;
          // A partial count of one must never display as a proven unique digit.
          const result: CandidateUpdate = {
            masks: Array.from(possible),
            pending: Array.from(possible, (m, i) => m & ~confirmed[i]),
            counting: settled ? Array.from(confirmed, (m, i) => m & ~settled[i]) : undefined,
            frequency: settled ? Array.from(frequency) : [],
            check,
          };
          self.postMessage({ id, result, progress: true });
        },
      });
      // An impossible edit is often immediately replaced by another
      // choice in the same cell. Keep the last solvable parent for that.
      if (complete) previousCandidates = complete;
      else if (reuse && answer.masks.some(Boolean)) previousCandidates = new CandidateIndex(p, answer.masks);
      return { ...answer, check };
    }
    case "rehearse":
      return rehearseHints(p,job.request,(result)=>self.postMessage({id,result,progress:true}));
    case "moves":
    case "path": {
      const position = job.position ?? startLogic(p);
      checkPosition(p, position, job.guided);
      return job.op === "moves"
        ? movesFor(p, position, job.options?.chains, job.options?.grouping)
        : trace(p, position, job.skip, job.options);
    }
    case "impact":
      return impact(p, job.template, job.length, job.bend, job.anchor, 1000, job.options);
  }
}

self.onmessage = ({ data }: { data: { id: number; puzzle: Puzzle; job: Job } }) => {
  const start = performance.now();
  try {
    const { job, id } = data;
    const progress = (result: unknown) => self.postMessage({ id, result, progress: true });
    let result;
    switch (job.op) {
      case "custom-grid": result = analyzeGrid(job.request); break;
      case "loop-survey": result = surveyLoopClues(job.request, progress); break;
      case "grid-counts": result = compareGridCount(job.grid, job.cell, job.cap, job.prove, progress); break;
      case "count-guides": result = countGuides(job.grid ?? validate(data.puzzle), job.intended); break;
      case "count-map":
        result = surveyCounts(job.grid ?? validate(data.puzzle), job.guide, job.cap, job.identity, job.prove, progress);
        break;
      case "grid-hint": result = gridEngine(job.grid).boundedSearch(0, 0, 12000)?.capped; break;
      default: result = run(validate(data.puzzle), job, id);
    }
    self.postMessage({ id: data.id, result, ms: performance.now() - start });
  } catch (err) {
    self.postMessage({ id: data.id, error: err instanceof Error ? err.message : String(err) });
  }
};
