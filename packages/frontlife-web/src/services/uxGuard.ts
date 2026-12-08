import {
  buildGuardedAiPrompt,
  createEpisodeLogger,
  sanitizeCredentials,
  UX_PROMPT_NEGATIVE_GUARDRAIL,
  type EpisodeLogger,
} from '@dianzi/shared';

export const FRONTLIFE_EPISODE_STORAGE_KEY = 'dianzi_frontlife_ux_episodes';

export const frontlifeEpisodeLogger: EpisodeLogger = createEpisodeLogger({
  storageKey: FRONTLIFE_EPISODE_STORAGE_KEY,
  maxEntries: 200,
});

export function buildFrontlifeAiPrompt(input: {
  instruction: string;
  stage: string;
  context?: string | Record<string, string | number | boolean | null | undefined>;
  errorCode?: string;
}): string {
  return buildGuardedAiPrompt({
    platform: 'dianzi-frontlife-web',
    stage: input.stage,
    context: input.context,
    instruction: input.instruction,
    errorCode: input.errorCode,
  });
}

export { sanitizeCredentials, UX_PROMPT_NEGATIVE_GUARDRAIL };
