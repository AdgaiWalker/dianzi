import fc from 'fast-check';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpeningAnimation } from './OpeningAnimation';

type UiStep =
  | { type: 'advance'; ms: number }
  | { type: 'togglePause' }
  | { type: 'replay' };

const uiStepArb: fc.Arbitrary<UiStep> = fc.oneof(
  fc.record({ type: fc.constant('advance' as const), ms: fc.integer({ min: 80, max: 2600 }) }),
  fc.constant({ type: 'togglePause' as const }),
  fc.constant({ type: 'replay' as const })
);

function stubMatchMedia(reduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduced && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }))
  });
}

describe('OpeningAnimation DOM lifecycle invariants (BUG-F03)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubMatchMedia(false);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('OpeningAnimation leaves zero leaked timers after arbitrary pause/resume/replay/tick sequences and unmount', () => {
    fc.assert(
      fc.property(fc.array(uiStepArb, { minLength: 1, maxLength: 15 }), (steps) => {
        const { container, unmount } = render(<OpeningAnimation appUrl="/campus" />);
        let paused = false;

        for (const step of steps) {
          if (step.type === 'advance') {
            const stageBefore = container.querySelector('.stage-meter')?.getAttribute('aria-label');
            const impactBefore = container.querySelector('.impact-dot') !== null;

            act(() => {
              vi.advanceTimersByTime(step.ms);
            });

            if (paused) {
              const stageAfter = container.querySelector('.stage-meter')?.getAttribute('aria-label');
              const impactAfter = container.querySelector('.impact-dot') !== null;
              expect(stageAfter).toBe(stageBefore);
              expect(impactAfter).toBe(impactBefore);
              expect(vi.getTimerCount()).toBe(0);
            }
          } else if (step.type === 'togglePause') {
            fireEvent.click(screen.getByRole('button', { name: '暂停或继续开场动画' }));
            paused = !paused;
            if (paused) {
              expect(vi.getTimerCount()).toBe(0);
            }
          } else {
            fireEvent.click(screen.getByRole('button', { name: '重新播放开场动画' }));
            paused = false;
          }
        }

        // Advance past completion to verify interval stops automatically at totalDuration
        if (!paused) {
          act(() => {
            vi.advanceTimersByTime(12000);
          });
          expect(vi.getTimerCount()).toBe(0);
          expect(container.querySelector('.opening')?.classList.contains('stage-logo')).toBe(true);
        }

        unmount();
        expect(vi.getTimerCount()).toBe(0);
      }),
      { numRuns: 30 }
    );
  });

  it('OpeningAnimation jumps directly to logo stage with zero timers under prefers-reduced-motion and renders app CTA', () => {
    stubMatchMedia(true);
    const { container, unmount } = render(<OpeningAnimation appUrl="https://app.dianzi.example" />);

    expect(vi.getTimerCount()).toBe(0);
    expect(container.querySelector('.opening')?.classList.contains('stage-logo')).toBe(true);
    expect(container.querySelector('.opening')?.classList.contains('is-reduced-motion')).toBe(true);
    expect(container.querySelector('.impact-dot')).toBeNull();

    const cta = screen.getByRole('link', { name: /进入点子社区/ });
    expect(cta.getAttribute('href')).toBe('https://app.dianzi.example');

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
