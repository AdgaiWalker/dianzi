import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createInitialOpeningState,
  deriveOpeningView,
  reduceOpeningState,
  type OpeningAction
} from './animationState';
import { buildFragments } from './fragments';
import { clampElapsed, getStage, getStageIndex, timeline, totalDuration } from './timeline';

const openingActionArb: fc.Arbitrary<OpeningAction> = fc.oneof(
  fc.record({
    type: fc.constant('tick' as const),
    dt: fc.oneof(
      fc.integer({ min: -500, max: 3500 }),
      fc.double({ min: -500, max: 3500, noNaN: false })
    )
  }),
  fc.constant({ type: 'pause' as const }),
  fc.constant({ type: 'resume' as const }),
  fc.constant({ type: 'togglePause' as const }),
  fc.constant({ type: 'replay' as const }),
  fc.record({
    type: fc.constant('setReducedMotion' as const),
    reducedMotion: fc.boolean()
  })
);

describe('dianzi-landing timeline & fragments property invariants (BUG-F03, BUG-F07)', () => {
  it('timeline stages form an exact contiguous partition of [0, totalDuration]', () => {
    expect(timeline.length).toBeGreaterThan(0);
    expect(timeline[0].startsAt).toBe(0);

    let cursor = 0;
    for (const stage of timeline) {
      expect(stage.startsAt).toBe(cursor);
      expect(stage.duration).toBeGreaterThan(0);
      cursor += stage.duration;
    }
    expect(cursor).toBe(totalDuration);
  });

  it('getStage is total, bounded, and monotonic across arbitrary finite and non-finite inputs', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.double({ min: -100000, max: 100000, noNaN: false }),
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY),
          fc.constant(Number.NEGATIVE_INFINITY)
        ),
        (elapsed) => {
          const clamped = clampElapsed(elapsed);
          expect(Number.isFinite(clamped)).toBe(true);
          expect(clamped).toBeGreaterThanOrEqual(0);
          expect(clamped).toBeLessThanOrEqual(totalDuration);

          const stage = getStage(elapsed);
          const idx = getStageIndex(stage.id);
          expect(idx).toBeGreaterThanOrEqual(0);
          expect(idx).toBeLessThan(timeline.length);
        }
      ),
      { numRuns: 200 }
    );

    fc.assert(
      fc.property(
        fc.double({ min: -5000, max: 20000, noNaN: true }),
        fc.double({ min: -5000, max: 20000, noNaN: true }),
        (a, b) => {
          const [low, high] = a <= b ? [a, b] : [b, a];
          const lowIdx = getStageIndex(getStage(low).id);
          const highIdx = getStageIndex(getStage(high).id);
          expect(lowIdx).toBeLessThanOrEqual(highIdx);
        }
      ),
      { numRuns: 200 }
    );
  });

  it('buildFragments is total and produces finite coordinates, positive sizes, and opacity in (0, 1]', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: -50, max: 200 }),
          fc.double({ min: -50, max: 200, noNaN: false }),
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY)
        ),
        (count) => {
          const fragments = buildFragments(count);
          if (!Number.isFinite(count) || count <= 0) {
            expect(fragments).toEqual([]);
            return;
          }
          expect(fragments.length).toBe(Math.min(Math.floor(count), 500));
          for (const fragment of fragments) {
            expect(Number.isFinite(fragment.x)).toBe(true);
            expect(Number.isFinite(fragment.y)).toBe(true);
            expect(Number.isFinite(fragment.rotate)).toBe(true);
            expect(fragment.size).toBeGreaterThan(0);
            expect(fragment.opacity).toBeGreaterThan(0);
            expect(fragment.opacity).toBeLessThanOrEqual(1);
          }
        }
      ),
      { numRuns: 150 }
    );
  });

  it('OpeningAnimation state machine preserves bounds, monotonicity between replays, pause freeze, impactDot equivalence, and reduced-motion invariant across arbitrary action sequences', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.array(openingActionArb, { minLength: 1, maxLength: 60 }),
        (initialReducedMotion, actions) => {
          let state = createInitialOpeningState(initialReducedMotion);
          let view = deriveOpeningView(state);

          for (const action of actions) {
            const prevState = state;
            const prevView = view;

            state = reduceOpeningState(prevState, action);
            view = deriveOpeningView(state);

            // Invariant 1: elapsed and progress always remain strictly bounded and finite
            expect(Number.isFinite(state.elapsed)).toBe(true);
            expect(state.elapsed).toBeGreaterThanOrEqual(0);
            expect(state.elapsed).toBeLessThanOrEqual(totalDuration);
            expect(Number.isFinite(view.progress)).toBe(true);
            expect(view.progress).toBeGreaterThanOrEqual(0);
            expect(view.progress).toBeLessThanOrEqual(1);

            // Invariant 2: pause strictly freezes elapsed, stage, impactDot on any tick
            if (prevState.paused && action.type === 'tick') {
              expect(state.elapsed).toBe(prevState.elapsed);
              expect(view.activeStage.id).toBe(prevView.activeStage.id);
              expect(view.impactDot).toBe(prevView.impactDot);
            }

            // Invariant 3: monotonic elapsed & stageIndex for every non-replay transition
            if (action.type !== 'replay') {
              expect(state.elapsed).toBeGreaterThanOrEqual(prevState.elapsed);
              expect(view.stageIndex).toBeGreaterThanOrEqual(prevView.stageIndex);
            }

            // Invariant 4: impactDot iff !reducedMotion && stage === 'impact' (5500 <= elapsed < 5700)
            const expectedImpact =
              !state.reducedMotion && state.elapsed >= 5500 && state.elapsed < 5700;
            expect(view.impactDot).toBe(expectedImpact);

            // Invariant 5: reducedMotion forces final logo stage, no impactDot, and no timer
            if (state.reducedMotion) {
              expect(state.elapsed).toBe(totalDuration);
              expect(view.activeStage.id).toBe('logo');
              expect(view.impactDot).toBe(false);
              expect(view.shouldRunTimer).toBe(false);
            }

            // Invariant 6: timer stops when paused or completed
            if (state.paused || state.elapsed >= totalDuration) {
              expect(view.shouldRunTimer).toBe(false);
            }
          }
        }
      ),
      { numRuns: 200 }
    );
  });
});
