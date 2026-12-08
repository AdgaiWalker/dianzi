import fc from 'fast-check';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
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
        const { container, unmount } = render(<OpeningAnimation appUrl="http://localhost:3001/" />);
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

    const cta = screen.getByRole('link', { name: /进入框架工作台/ });
    expect(cta.getAttribute('href')).toBe('https://app.dianzi.example');
    expect(cta.classList.contains('ux-btn-squish')).toBe(true);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('Landing page applies ux-btn-squish to controls/CTAs, ux-tabular to stage numbers 01-04, and contains zero emojis', () => {
    stubMatchMedia(true);
    const { container, unmount } = render(<App />);

    const stageNums = Array.from(container.querySelectorAll('.method-grid span'));
    expect(stageNums.map((el) => el.textContent)).toEqual(['01', '02', '03', '04']);
    for (const el of stageNums) {
      expect(el.classList.contains('ux-tabular')).toBe(true);
      expect(el.getAttribute('data-tabular')).toBe('true');
    }

    expect(container.querySelector('.chrome-cta')?.classList.contains('ux-btn-squish')).toBe(true);
    expect(container.querySelector('.opening__cta')?.classList.contains('ux-btn-squish')).toBe(true);
    const controlButtons = Array.from(container.querySelectorAll('.opening__controls button'));
    expect(controlButtons.length).toBe(2);
    for (const btn of controlButtons) {
      expect(btn.classList.contains('ux-btn-squish')).toBe(true);
    }

    const emojiRe = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u26FF]/;
    expect(emojiRe.test(container.textContent ?? '')).toBe(false);

    unmount();
  });
});
