import { clampElapsed, getStage, getStageIndex, totalDuration, type StageDefinition } from './timeline';

export interface OpeningAnimationState {
  elapsed: number;
  paused: boolean;
  reducedMotion: boolean;
  runId: number;
}

export type OpeningAction =
  | { type: 'tick'; dt: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'togglePause' }
  | { type: 'replay' }
  | { type: 'setReducedMotion'; reducedMotion: boolean };

export interface OpeningAnimationView {
  activeStage: StageDefinition;
  stageIndex: number;
  progress: number;
  impactDot: boolean;
  shouldRunTimer: boolean;
}

export function createInitialOpeningState(reducedMotion = false): OpeningAnimationState {
  return {
    elapsed: reducedMotion ? totalDuration : 0,
    paused: false,
    reducedMotion,
    runId: 0
  };
}

export function reduceOpeningState(
  state: OpeningAnimationState,
  action: OpeningAction
): OpeningAnimationState {
  switch (action.type) {
    case 'tick': {
      if (state.paused || state.reducedMotion || !Number.isFinite(action.dt) || action.dt <= 0) {
        return state;
      }
      const nextElapsed = clampElapsed(state.elapsed + action.dt);
      if (nextElapsed === state.elapsed) return state;
      return { ...state, elapsed: nextElapsed };
    }
    case 'pause':
      return state.paused ? state : { ...state, paused: true };
    case 'resume':
      return state.paused ? { ...state, paused: false } : state;
    case 'togglePause':
      return { ...state, paused: !state.paused };
    case 'replay':
      return {
        elapsed: state.reducedMotion ? totalDuration : 0,
        paused: false,
        reducedMotion: state.reducedMotion,
        runId: state.runId + 1
      };
    case 'setReducedMotion':
      if (action.reducedMotion) {
        return {
          ...state,
          reducedMotion: true,
          elapsed: totalDuration,
          paused: false
        };
      }
      return state.reducedMotion ? { ...state, reducedMotion: false } : state;
  }
}

export function deriveOpeningView(state: OpeningAnimationState): OpeningAnimationView {
  const safeElapsed = state.reducedMotion ? totalDuration : clampElapsed(state.elapsed);
  const activeStage = getStage(safeElapsed);
  return {
    activeStage,
    stageIndex: getStageIndex(activeStage.id),
    progress: safeElapsed / totalDuration,
    impactDot: !state.reducedMotion && activeStage.id === 'impact',
    shouldRunTimer: !state.paused && !state.reducedMotion && safeElapsed < totalDuration
  };
}
