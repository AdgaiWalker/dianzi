import { useEffect, useMemo, useReducer, useRef } from 'react';
import type { ComponentType, SVGProps } from 'react';
import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import {
  createInitialOpeningState,
  deriveOpeningView,
  reduceOpeningState
} from '../lib/animationState';
import { buildFragments } from '../lib/fragments';
import { timeline, type StageId } from '../lib/timeline';

const stageClass: Record<StageId, string> = {
  paper: 'stage-paper',
  approach: 'stage-approach',
  pressure: 'stage-pressure',
  impact: 'stage-impact',
  burst: 'stage-burst',
  through: 'stage-through',
  return: 'stage-return',
  logo: 'stage-logo'
};

type IconComponent = ComponentType<SVGProps<SVGSVGElement> & { size?: number; strokeWidth?: number }>;

const ArrowRightIcon = ArrowRight as unknown as IconComponent;
const PauseIcon = Pause as unknown as IconComponent;
const PlayIcon = Play as unknown as IconComponent;
const RotateCcwIcon = RotateCcw as unknown as IconComponent;

const TICK_MS = 80;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface OpeningAnimationProps {
  appUrl?: string;
}

export function OpeningAnimation({
  appUrl = import.meta.env.VITE_APP_URL || 'http://localhost:3001/'
}: OpeningAnimationProps = {}) {
  const fragments = useMemo(() => buildFragments(), []);
  const [state, dispatch] = useReducer(
    reduceOpeningState,
    undefined,
    () => createInitialOpeningState(prefersReducedMotion())
  );
  const lastTickAtRef = useRef<number>(Date.now());

  const view = deriveOpeningView(state);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event: MediaQueryListEvent) => {
      dispatch({ type: 'setReducedMotion', reducedMotion: event.matches });
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }

    return undefined;
  }, []);

  useEffect(() => {
    if (!view.shouldRunTimer) return undefined;

    lastTickAtRef.current = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.max(0, now - lastTickAtRef.current);
      lastTickAtRef.current = now;
      dispatch({ type: 'tick', dt });
    }, TICK_MS);

    return () => window.clearInterval(timer);
  }, [view.shouldRunTimer, state.runId]);

  const replay = () => {
    lastTickAtRef.current = Date.now();
    dispatch({ type: 'replay' });
  };

  const togglePaused = () => {
    lastTickAtRef.current = Date.now();
    dispatch({ type: 'togglePause' });
  };

  const sectionClasses = [
    'opening',
    stageClass[view.activeStage.id],
    state.paused ? 'is-paused' : '',
    state.reducedMotion ? 'is-reduced-motion' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      key={state.runId}
      className={sectionClasses}
      style={{ '--progress': view.progress } as React.CSSProperties}
    >
      <div className="opening__paper" aria-hidden="true" />
      <div className="opening__backlight" aria-hidden="true" />
      <div className="opening__paper-shadow" aria-hidden="true" />

      <div className="brush" aria-hidden="true">
        <div className="brush__handle" />
        <div className="brush__bristle" />
      </div>

      <div className="pressure-field" aria-hidden="true">
        <div className="pressure-field__well" />
        <div className="pressure-field__point" />
      </div>

      {view.impactDot && <div className="impact-dot" aria-hidden="true" />}

      <div className="burst-cloud" aria-hidden="true">
        {fragments.map((fragment) => (
          <span
            key={fragment.id}
            className={`fragment fragment--${fragment.kind}`}
            style={
              {
                '--x': `${fragment.x}px`,
                '--y': `${fragment.y}px`,
                '--x-mid': `${fragment.x * 0.68}px`,
                '--y-mid': `${fragment.y * 0.68}px`,
                '--x-home': `${fragment.x * 0.18}px`,
                '--y-home': `${fragment.y * 0.18}px`,
                '--r': `${fragment.rotate}deg`,
                '--d': `${fragment.delay}ms`,
                '--s': `${fragment.size}px`,
                '--o': fragment.opacity
              } as React.CSSProperties
            }
          >
            {fragment.kind === 'dot' ? '' : fragment.text}
          </span>
        ))}
      </div>

      <div className="through-field" aria-hidden="true">
        <div className="through-field__core" />
        <div className="through-field__veil" />
      </div>

      <div className="return-system" aria-hidden="true">
        <div className="orbit orbit--wide" />
        <div className="orbit orbit--tight" />
        <div className="orbit orbit--ghost" />
        {fragments.slice(0, 48).map((fragment) => (
          <span
            key={`return-${fragment.id}`}
            className="return-fragment"
            style={
              {
                '--orbit': `${fragment.orbit}px`,
                '--orbit-far': `${fragment.orbit * 1.7}px`,
                '--orbit-near': `${fragment.orbit * 0.42}px`,
                '--angle': `${fragment.startAngle}deg`,
                '--angle-mid': `${fragment.startAngle + 96}deg`,
                '--angle-near': `${fragment.startAngle + 196}deg`,
                '--angle-end': `${fragment.startAngle + 256}deg`,
                '--angle-neg': `${-fragment.startAngle}deg`,
                '--angle-mid-neg': `${-(fragment.startAngle + 96)}deg`,
                '--angle-near-neg': `${-(fragment.startAngle + 196)}deg`,
                '--angle-end-neg': `${-(fragment.startAngle + 256)}deg`,
                '--d': `${fragment.delay}ms`,
                '--s': `${Math.max(3, fragment.size * 0.45)}px`
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div className="opening__logo">
        <BrandLogo />
      </div>

      <div className="opening__chrome">
        <BrandLogo compact />
        <nav aria-label="DIANZI 框架导航">
          <a href="#mission">定位</a>
          <a href="#method">核心能力</a>
          <a href="#preview">分镜</a>
          <a className="chrome-cta ux-btn-squish" href={appUrl}>
            进入工作台
          </a>
        </nav>
      </div>

      <div className="opening__statement">
        <p>DIANZI FRAMEWORK</p>
        <h1>一套框架，适配任意协作与知识域。</h1>
        <span>核心能力：配置驱动、极简交互、AI 结构化推进、零场景锁定。</span>
        <div className="opening__actions">
          <a id="landing-primary-cta" className="opening__cta ux-btn-squish" href={appUrl}>
            进入框架工作台
            <ArrowRightIcon size={16} strokeWidth={1.8} />
          </a>
        </div>
      </div>

      <div className="opening__controls">
        <button type="button" className="ux-btn-squish" onClick={replay} aria-label="重新播放开场动画">
          <RotateCcwIcon size={17} strokeWidth={1.6} />
          重播
        </button>
        <button
          type="button"
          className="ux-btn-squish"
          onClick={togglePaused}
          disabled={state.reducedMotion}
          aria-label="暂停或继续开场动画"
        >
          {state.paused ? <PlayIcon size={17} strokeWidth={1.6} /> : <PauseIcon size={17} strokeWidth={1.6} />}
          {state.paused ? '继续' : '暂停'}
        </button>
      </div>

      <div className="stage-meter" aria-label={`当前阶段：${view.activeStage.label}`}>
        {timeline.map((stage) => (
          <span
            key={stage.id}
            className={stage.id === view.activeStage.id ? 'stage-meter__item is-active' : 'stage-meter__item'}
          >
            {stage.label}
          </span>
        ))}
      </div>
    </section>
  );
}
