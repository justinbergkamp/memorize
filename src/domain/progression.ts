import type { QuizEvent, RunHeader, SceneEvent } from './events';
import type { HandMode, RunParams } from './runParams';

/**
 * §X Progression mode — a Train preset whose per-triplet interval shrinks as runs come back clean.
 *
 * The interval is *derived*, never stored as a counter: it is a pure function of run history, so
 * soft-excluding a run (or deleting one) just re-derives it. Triplet and Single progression runs
 * share the history: a clean Single run moves the interval exactly as a clean Triplet run does.
 * The interval times the memorize display only; recall is untimed. Each progression run records
 * `progression: { interval_s, clean }` on its RunHeader; `clean` is a cache of `isCleanRun` over
 * that run's events, written once at close.
 */

/** Interval with no counted run in history. The spec says 15.0; this is 13.5 because that's where the user actually is. */
export const PROGRESSION_START_INTERVAL_S = 13.5;
export const PROGRESSION_STEP_S = 0.5;
/** Configurable floor — the interval never drops below this. */
export const PROGRESSION_FLOOR_S = 3.0;

/**
 * `interval_s` is always the per-triplet interval, whatever hand the run used: Triplet and Single
 * progression share one history. A Single run shows each card for `interval_s / 3`.
 */
export type ProgressionRecord = { interval_s: number; clean: boolean };

/** Cards per triplet: a Single progression card gets a third of the triplet interval. */
export const CARDS_PER_TRIPLET = 3;

/** The memorize display time per unit (triplet or single card) for a shared per-triplet interval. */
export function unitIntervalS(interval_s: number, hand: HandMode): number {
  return hand === 'single' ? roundS(interval_s / CARDS_PER_TRIPLET) : interval_s;
}

/**
 * Preset parameters: Count=52, Quizzed, auto-advance. `interval_s` is the shared per-triplet
 * interval; Hand=Triplet shows each triplet for it, Hand=Single shows each card for a third of it.
 */
export function progressionParams(interval_s: number, hand: HandMode = 'triplet'): RunParams {
  return {
    set: 'full',
    hand,
    advance: 'timed',
    timed_ms: Math.round(unitIntervalS(interval_s, hand) * 1000),
    count: 52,
    quizzed: true,
  };
}

/**
 * A run is clean only if every card was recalled: zero `blank` or `wrong_card` anywhere. That
 * includes a legacy-collapsed (`scored: false`, `triplet_index >= 0`) triplet — its position 0 is
 * a `blank`, and positions 1-2 are free `correct`s the reveal handed over, so they must not rescue
 * the run. Single-mode events are `scored: false` with `triplet_index: -1` by design (placeholder
 * role) and do not count against cleanness; neither do they produce SceneEvents.
 *
 * `expectedCards` guards against a run with missing events looking clean by omission.
 */
export function isCleanRun(input: {
  quizEvents: QuizEvent[];
  sceneEvents: SceneEvent[];
  expectedCards: number;
}): boolean {
  const { quizEvents, sceneEvents, expectedCards } = input;
  const covered = new Set(quizEvents.map((e) => e.sequence_index));
  if (covered.size < expectedCards) return false;
  if (quizEvents.some((e) => e.outcome !== 'correct' || (!e.scored && e.triplet_index >= 0))) return false;
  if (sceneEvents.some((s) => !s.retrieved)) return false;
  return true;
}

/** The interval after a run at `interval_s`: shrink by one step if clean (never below the floor), else unchanged. */
export function nextInterval(interval_s: number, clean: boolean): number {
  const next = clean ? interval_s - PROGRESSION_STEP_S : interval_s;
  return roundS(Math.max(PROGRESSION_FLOOR_S, next));
}

/** The slice of a RunHeader progression logic needs. */
export type ProgressionRunInput = Pick<RunHeader, 'id' | 'started_at' | 'status'> & {
  progression?: ProgressionRecord;
  excluded?: boolean;
  params?: Pick<RunParams, 'hand'>;
};

/** A progression run counts toward the interval only if it finished and wasn't soft-excluded as botched. */
export function countsTowardProgression(run: ProgressionRunInput): boolean {
  return run.progression !== undefined && run.status === 'complete' && !run.excluded;
}

/**
 * Current interval = last counted progression run's interval_s, minus one step if it was clean
 * (floored), else the same. With no counted run, the starting interval.
 */
export function currentInterval(runs: ProgressionRunInput[]): number {
  let last: ProgressionRunInput | undefined;
  for (const run of runs) {
    if (!countsTowardProgression(run)) continue;
    if (!last || run.started_at > last.started_at) last = run;
  }
  if (!last || !last.progression) return PROGRESSION_START_INTERVAL_S;
  return nextInterval(last.progression.interval_s, last.progression.clean);
}

export type ProgressionPoint = {
  run_id: string;
  started_at: number;
  /** Per-triplet interval (shared across hands). */
  interval_s: number;
  hand: HandMode;
  clean: boolean;
  /** Soft-excluded (botched): shown, but never moved the interval. */
  excluded: boolean;
};

/** Finished progression runs, oldest first, for the interval-vs-run history. Aborted runs are omitted. */
export function progressionHistory(runs: ProgressionRunInput[]): ProgressionPoint[] {
  return runs
    .filter((r) => r.progression !== undefined && r.status === 'complete')
    .sort((a, b) => a.started_at - b.started_at)
    .map((r) => ({
      run_id: r.id,
      started_at: r.started_at,
      interval_s: r.progression!.interval_s,
      hand: r.params?.hand ?? 'triplet',
      clean: r.progression!.clean,
      excluded: !!r.excluded,
    }));
}

function roundS(s: number): number {
  return Math.round(s * 1000) / 1000;
}
