/**
 * Minimal UX Motion Guard — Shared Micro-Interaction & L0-L4 Safety Primitives.
 * Zero external dependencies. Zero emojis. Pure TypeScript.
 */

export const IME_ENTER_GUARD_WINDOW_MS = 500;
export const SCROLL_PIN_TOLERANCE_PX = 40;
export const SCROLL_PIN_COOLDOWN_MS = 150;
export const UX_BACKGROUND_SYNC_EVENT = 'ux:background-sync';
export const UX_USER_DIRTY_ATTR = 'data-user-dirty';

export const UX_PROMPT_NEGATIVE_GUARDRAIL =
  '安全边界：严禁索要明文密码、API Key、私钥或 Token 凭据；若涉及敏感配置，仅提供脱敏步骤由用户在本地完成。';

// ---------------------------------------------------------------------------
// 1. WebKit 500ms IME Enter Guard
// ---------------------------------------------------------------------------

export interface ImeKeyEventLike {
  key?: string;
  keyCode?: number;
  isComposing?: boolean;
  nativeEvent?: {
    isComposing?: boolean;
    keyCode?: number;
  };
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

export interface ImeEnterGuardState {
  isComposing: boolean;
  lastCompositionEnd: number;
}

export interface ImeEnterGuard {
  onCompositionStart: () => void;
  onCompositionEnd: (now?: number) => void;
  shouldBlockEnter: (event: ImeKeyEventLike, now?: number) => boolean;
  reset: () => void;
  getState: () => ImeEnterGuardState;
}

function defaultNowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function createImeEnterGuard(windowMs: number = IME_ENTER_GUARD_WINDOW_MS): ImeEnterGuard {
  const safeWindowMs = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : IME_ENTER_GUARD_WINDOW_MS;
  let composing = false;
  let lastCompositionEnd = -1;

  return {
    onCompositionStart(): void {
      composing = true;
      lastCompositionEnd = -1;
    },

    onCompositionEnd(now?: number): void {
      composing = false;
      const ts = now !== undefined ? now : defaultNowMs();
      lastCompositionEnd = Number.isFinite(ts) && ts >= 0 ? ts : -1;
    },

    shouldBlockEnter(event: ImeKeyEventLike, now?: number): boolean {
      const eventComposing = Boolean(
        composing ||
          event.isComposing ||
          event.nativeEvent?.isComposing ||
          event.keyCode === 229 ||
          event.nativeEvent?.keyCode === 229,
      );
      if (eventComposing) {
        return true;
      }

      const isEnter = event.key === 'Enter' || (event.key === undefined && event.keyCode === 13);
      const hasModifier = Boolean(event.shiftKey || event.ctrlKey || event.metaKey || event.altKey);
      if (!isEnter || hasModifier) {
        return false;
      }

      if (lastCompositionEnd < 0) {
        return false;
      }

      const currentNow = now !== undefined ? now : defaultNowMs();
      if (!Number.isFinite(currentNow)) {
        return false;
      }

      const elapsed = currentNow - lastCompositionEnd;
      if (elapsed >= 0 && elapsed < safeWindowMs) {
        lastCompositionEnd = -1;
        return true;
      }

      if (elapsed >= safeWindowMs) {
        lastCompositionEnd = -1;
      }
      return false;
    },

    reset(): void {
      composing = false;
      lastCompositionEnd = -1;
    },

    getState(): ImeEnterGuardState {
      return {
        isComposing: composing,
        lastCompositionEnd,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Anti-Clobber Dirty Value Priority (human > ai > default)
// ---------------------------------------------------------------------------

export interface ResolveFieldValueInput<T = string> {
  userValue: T;
  dirty: boolean;
  incomingValue?: T | null;
  fallback: T;
}

export function resolveFieldValue<T = string>(input: ResolveFieldValueInput<T>): T {
  if (input.dirty) {
    return input.userValue;
  }
  if (input.incomingValue !== undefined && input.incomingValue !== null) {
    return input.incomingValue;
  }
  return input.fallback;
}

export interface DirtyTrackableElement {
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  removeAttribute(name: string): void;
}

export interface DirtyInputElementLike extends DirtyTrackableElement {
  value: string;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export function markUserDirty(el: DirtyTrackableElement | null | undefined): void {
  if (!el) return;
  el.setAttribute(UX_USER_DIRTY_ATTR, 'true');
}

export function isUserDirty(el: DirtyTrackableElement | null | undefined): boolean {
  if (!el) return false;
  return el.getAttribute(UX_USER_DIRTY_ATTR) === 'true';
}

export function clearUserDirty(el: DirtyTrackableElement | null | undefined): void {
  if (!el) return;
  el.removeAttribute(UX_USER_DIRTY_ATTR);
}

/**
 * Attaches a native DOM `input` listener so both human keystrokes and
 * programmatic verification probes mark `data-user-dirty="true"` and sync
 * controlled framework state before any `ux:background-sync` arrives.
 */
export function bindDirtyInputGuard(
  el: DirtyInputElementLike | null | undefined,
  onUserInput?: (value: string) => void,
): () => void {
  if (!el) {
    return () => {};
  }
  const handleInput = (): void => {
    markUserDirty(el);
    if (onUserInput) {
      onUserInput(el.value);
    }
  };
  el.addEventListener('input', handleInput);
  return () => {
    el.removeEventListener('input', handleInput);
  };
}

// ---------------------------------------------------------------------------
// 3. 40px + 150ms Scroll Pin
// ---------------------------------------------------------------------------

export interface ScrollPinInput {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
  now: number;
  lastUserScrollTime: number;
  tolerancePx?: number;
  cooldownMs?: number;
}

export function shouldAutoScrollBottom(input: ScrollPinInput): boolean {
  const { scrollHeight, scrollTop, clientHeight, now, lastUserScrollTime } = input;
  if (
    !Number.isFinite(scrollHeight) ||
    !Number.isFinite(scrollTop) ||
    !Number.isFinite(clientHeight) ||
    !Number.isFinite(now)
  ) {
    return false;
  }

  const tolerance =
    input.tolerancePx !== undefined && Number.isFinite(input.tolerancePx) && input.tolerancePx >= 0
      ? input.tolerancePx
      : SCROLL_PIN_TOLERANCE_PX;
  const cooldown =
    input.cooldownMs !== undefined && Number.isFinite(input.cooldownMs) && input.cooldownMs >= 0
      ? input.cooldownMs
      : SCROLL_PIN_COOLDOWN_MS;

  if (Number.isNaN(lastUserScrollTime) || lastUserScrollTime === Number.POSITIVE_INFINITY) {
    return false;
  }

  const cooldownPassed =
    lastUserScrollTime < 0 || lastUserScrollTime === Number.NEGATIVE_INFINITY
      ? true
      : now - lastUserScrollTime >= cooldown;

  if (!cooldownPassed) {
    return false;
  }

  const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
  return distanceFromBottom <= tolerance;
}

// ---------------------------------------------------------------------------
// 4. L0-L4 Risk Classifier & L4 Secret Sanitizer / 0-Token Prompt Guard
// ---------------------------------------------------------------------------

export type HarnessRiskTier = 'L0' | 'L1' | 'L2' | 'L3' | 'L4';

export type HarnessTriggerDriver =
  | 'none'
  | 'money_token'
  | 'data_security'
  | 'external_side_effect';

export interface ClassifyRiskInput {
  touchesMoneyOrToken?: boolean;
  touchesSecurityOrCredentials?: boolean;
  crossesHarnessBoundary?: boolean;
  readOnly?: boolean;
  irreversible?: boolean;
  containsRawSecret?: boolean;
  locksMandatoryPort?: boolean;
}

export interface HarnessRiskAssessment {
  tier: HarnessRiskTier;
  drivers: HarnessTriggerDriver[];
  requiresConfirmation: boolean;
  failClosed: boolean;
  blocked: boolean;
  label: string;
}

export function classifyHarnessRisk(input: ClassifyRiskInput): HarnessRiskAssessment {
  const drivers: HarnessTriggerDriver[] = [];
  if (input.touchesMoneyOrToken) drivers.push('money_token');
  if (input.touchesSecurityOrCredentials || input.containsRawSecret) drivers.push('data_security');
  if (input.crossesHarnessBoundary || input.locksMandatoryPort) drivers.push('external_side_effect');
  if (drivers.length === 0) drivers.push('none');

  if (input.containsRawSecret || input.locksMandatoryPort) {
    return {
      tier: 'L4',
      drivers,
      requiresConfirmation: true,
      failClosed: true,
      blocked: true,
      label: 'L4 物理底线硬阻断',
    };
  }

  if (input.irreversible) {
    return {
      tier: 'L3',
      drivers,
      requiresConfirmation: true,
      failClosed: true,
      blocked: false,
      label: 'L3 高危不可逆显式确认',
    };
  }

  if (
    input.touchesMoneyOrToken ||
    input.touchesSecurityOrCredentials ||
    (input.crossesHarnessBoundary && !input.readOnly)
  ) {
    return {
      tier: 'L2',
      drivers,
      requiresConfirmation: true,
      failClosed: false,
      blocked: false,
      label: 'L2 预填作用域风险签批',
    };
  }

  if (input.crossesHarnessBoundary && input.readOnly) {
    return {
      tier: 'L1',
      drivers,
      requiresConfirmation: false,
      failClosed: false,
      blocked: false,
      label: 'L1 手势隐式单次只读授权',
    };
  }

  return {
    tier: 'L0',
    drivers,
    requiresConfirmation: false,
    failClosed: false,
    blocked: false,
    label: 'L0 系统静默承受',
  };
}

const PEM_BLOCK_RE =
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g;
const PEM_HEADER_RE = /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g;
const URI_CREDENTIAL_RE = /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^\s/@'"]+:[^\s/@'"]+@/g;
const ZHIPU_KEY_RE = /\b[0-9a-f]{32}\.[A-Za-z0-9_-]{12,64}\b/gi;
const BEARER_TOKEN_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}\b/gi;
const GITHUB_TOKEN_RE = /\b(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,})\b/g;
const SK_TOKEN_RE = /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{16,}\b/g;
const CLOUD_KEY_RE = /\b(?:AKID[A-Za-z0-9]{12,}|AKIA[0-9A-Z]{16})\b/g;
const JWT_TOKEN_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const KV_SECRET_RE =
  /(["']?(?:password|passwd|secret_key|private_key|api_key|apikey|access_token|refresh_token|auth_token|token|secret|密码|口令)["']?\s*[:=：]\s*["']?)([^\s"',;}\])]{4,})(["']?)/gi;

const SENSITIVE_META_KEY_RE =
  /^(?:password|passwd|secret|secret_key|private_key|api_key|apikey|token|access_token|refresh_token|auth_token|authorization|cookie|credential|credentials)$/i;

export function sanitizeCredentials(text: string): string {
  if (!text) return '';
  let out = String(text);
  out = out.replace(PEM_BLOCK_RE, '[REDACTED_PRIVATE_KEY]');
  out = out.replace(PEM_HEADER_RE, '[REDACTED_PRIVATE_KEY]');
  out = out.replace(URI_CREDENTIAL_RE, '$1[REDACTED_CREDENTIALS]@');
  out = out.replace(ZHIPU_KEY_RE, '[REDACTED_API_KEY]');
  out = out.replace(BEARER_TOKEN_RE, 'Bearer [REDACTED_TOKEN]');
  out = out.replace(GITHUB_TOKEN_RE, '[REDACTED_TOKEN]');
  out = out.replace(SK_TOKEN_RE, '[REDACTED_API_KEY]');
  out = out.replace(CLOUD_KEY_RE, '[REDACTED_CLOUD_KEY]');
  out = out.replace(JWT_TOKEN_RE, '[REDACTED_JWT]');
  out = out.replace(
    KV_SECRET_RE,
    (match: string, prefix: string, value: string, suffix: string) => {
      if (value.startsWith('[REDACTED')) {
        return match;
      }
      return `${prefix}[REDACTED]${suffix}`;
    },
  );
  return out;
}

export function containsRawCredentials(text: string): boolean {
  if (!text) return false;
  return sanitizeCredentials(text) !== text;
}

export interface GuardedAiPromptInput {
  context?: string | Record<string, string | number | boolean | null | undefined>;
  instruction: string;
  platform?: string;
  stage?: string;
  errorCode?: string;
}

export function buildGuardedAiPrompt(input: GuardedAiPromptInput): string {
  const contextLines: string[] = [];

  if (input.platform) {
    contextLines.push(`- 平台: ${sanitizeCredentials(input.platform)}`);
  }
  if (input.stage) {
    contextLines.push(`- 阶段: ${sanitizeCredentials(input.stage)}`);
  }
  if (input.errorCode) {
    contextLines.push(`- 状态码: ${sanitizeCredentials(input.errorCode)}`);
  }

  if (typeof input.context === 'string') {
    const cleaned = sanitizeCredentials(input.context).trim();
    if (cleaned) {
      contextLines.push(`- 现场: ${cleaned}`);
    }
  } else if (input.context && typeof input.context === 'object') {
    for (const [key, val] of Object.entries(input.context)) {
      if (val === undefined || val === null || val === '') continue;
      if (SENSITIVE_META_KEY_RE.test(key)) {
        contextLines.push(`- ${key}: [REDACTED]`);
      } else {
        contextLines.push(`- ${key}: ${sanitizeCredentials(String(val))}`);
      }
    }
  }

  const cleanInstruction = sanitizeCredentials(input.instruction || '').trim() || '协助完成当前操作指引';

  const sections: string[] = [];
  if (contextLines.length > 0) {
    sections.push(`[现场上下文]\n${contextLines.join('\n')}`);
  }
  sections.push(`[执行目标]\n${cleanInstruction}`);
  sections.push(`[安全护栏]\n${UX_PROMPT_NEGATIVE_GUARDRAIL}`);

  return sanitizeCredentials(sections.join('\n\n'));
}

// ---------------------------------------------------------------------------
// 5. Sanitized Interaction Episode Logger (Fallback Trio)
// ---------------------------------------------------------------------------

export type EpisodeOutcome =
  | 'direct_hit'
  | 'completed'
  | 'recovered'
  | 'fallback_used'
  | 'abandoned'
  | 'cancelled'
  | 'blocked';

export interface EpisodeInput {
  ts?: string;
  action: string;
  tier: HarnessRiskTier;
  outcome: EpisodeOutcome;
  durationMs: number;
  meta?: Record<string, unknown>;
  defaultAttempt?: string;
  triggers?: string[];
  frictions?: string[];
  hesitationMs?: number;
  infraCode?: string;
}

export interface InteractionEpisode {
  ts: string;
  action: string;
  episode: string;
  tier: HarnessRiskTier;
  outcome: EpisodeOutcome;
  durationMs: number;
  default_attempt: string;
  triggers: string[];
  frictions: string[];
  hesitation_ms: number;
  infra_code: string;
  meta: Record<string, unknown>;
}

export interface EpisodeStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface EpisodeLoggerOptions {
  storageKey: string;
  maxEntries?: number;
  storage?: EpisodeStorageLike | null;
}

export interface ChineseCheckupReport {
  totalEpisodes: number;
  successRate: number;
  abandonedCount: number;
  frictionCount: number;
  highRiskCount: number;
  headline: string;
  lines: string[];
  suggestions: string[];
  text: string;
}

export interface EpisodeLogger {
  record: (entry: EpisodeInput) => InteractionEpisode;
  getEntries: () => InteractionEpisode[];
  clear: () => void;
  exportJsonl: () => string;
  buildChineseCheckup: () => ChineseCheckupReport;
}

function sanitizeUnknownValue(value: unknown, depth: number = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (typeof value === 'string') {
    return sanitizeCredentials(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeUnknownValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (SENSITIVE_META_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeUnknownValue(v, depth + 1);
      }
    }
    return out;
  }
  return sanitizeCredentials(String(value));
}

function resolveDefaultStorage(): EpisodeStorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch (err) {
    void err;
  }
  return null;
}

function isInteractionEpisode(value: unknown): value is InteractionEpisode {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.ts === 'string' &&
    typeof obj.action === 'string' &&
    typeof obj.outcome === 'string' &&
    typeof obj.tier === 'string'
  );
}

export function createEpisodeLogger(options: EpisodeLoggerOptions): EpisodeLogger {
  const storageKey = options.storageKey || 'dianzi_ux_episodes';
  const cap =
    options.maxEntries !== undefined && Number.isFinite(options.maxEntries) && options.maxEntries >= 1
      ? Math.floor(options.maxEntries)
      : 200;
  const storage = options.storage !== undefined ? options.storage : resolveDefaultStorage();

  let entries: InteractionEpisode[] = [];

  if (storage) {
    try {
      const raw = storage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          entries = parsed.filter(isInteractionEpisode).slice(-cap);
        }
      }
    } catch (err) {
      void err;
      entries = [];
    }
  }

  function persist(): void {
    if (!storage) return;
    try {
      storage.setItem(storageKey, JSON.stringify(entries));
    } catch (err) {
      void err;
    }
  }

  return {
    record(entry: EpisodeInput): InteractionEpisode {
      const cleanAction = sanitizeCredentials(entry.action || 'unknown_action').trim() || 'unknown_action';
      const safeDuration =
        Number.isFinite(entry.durationMs) && entry.durationMs >= 0 ? Math.round(entry.durationMs) : 0;
      const safeHesitation =
        entry.hesitationMs !== undefined && Number.isFinite(entry.hesitationMs) && entry.hesitationMs >= 0
          ? Math.round(entry.hesitationMs)
          : 0;
      const cleanMeta = (sanitizeUnknownValue(entry.meta ?? {}) as Record<string, unknown>) || {};
      const cleanTriggers = (entry.triggers ?? []).map((t) => sanitizeCredentials(String(t))).filter(Boolean);
      const cleanFrictions = (entry.frictions ?? []).map((f) => sanitizeCredentials(String(f))).filter(Boolean);

      const episode: InteractionEpisode = {
        ts: entry.ts ? sanitizeCredentials(entry.ts) : new Date().toISOString(),
        action: cleanAction,
        episode: cleanAction,
        tier: entry.tier,
        outcome: entry.outcome,
        durationMs: safeDuration,
        default_attempt: entry.defaultAttempt ? sanitizeCredentials(entry.defaultAttempt) : 'none',
        triggers: cleanTriggers,
        frictions: cleanFrictions,
        hesitation_ms: safeHesitation,
        infra_code: entry.infraCode ? sanitizeCredentials(entry.infraCode) : 'none',
        meta: cleanMeta,
      };

      entries.push(episode);
      if (entries.length > cap) {
        entries = entries.slice(-cap);
      }
      persist();
      return episode;
    },

    getEntries(): InteractionEpisode[] {
      return entries.slice();
    },

    clear(): void {
      entries = [];
      if (storage) {
        try {
          storage.removeItem(storageKey);
        } catch (err) {
          void err;
        }
      }
    },

    exportJsonl(): string {
      return entries.map((item) => JSON.stringify(item)).join('\n');
    },

    buildChineseCheckup(): ChineseCheckupReport {
      const total = entries.length;
      if (total === 0) {
        const headline = '暂无交互回合记录，首屏静息态已就绪。';
        const lines = ['样本规模：0 次交互回合', '安全状态：已开启 L4 凭据脱敏与脏输入硬锁'];
        return {
          totalEpisodes: 0,
          successRate: 1,
          abandonedCount: 0,
          frictionCount: 0,
          highRiskCount: 0,
          headline,
          lines,
          suggestions: [],
          text: `${headline}\n- ${lines.join('\n- ')}`,
        };
      }

      const successOutcomes = new Set<EpisodeOutcome>(['direct_hit', 'completed', 'recovered', 'fallback_used']);
      let successCount = 0;
      let abandonedCount = 0;
      let frictionCount = 0;
      let highRiskCount = 0;
      let durationSum = 0;

      for (const ep of entries) {
        if (successOutcomes.has(ep.outcome)) successCount += 1;
        if (ep.outcome === 'abandoned' || ep.outcome === 'cancelled') abandonedCount += 1;
        frictionCount += ep.frictions.length + (ep.hesitation_ms > 3000 ? 1 : 0);
        if (ep.tier === 'L2' || ep.tier === 'L3' || ep.tier === 'L4') highRiskCount += 1;
        durationSum += ep.durationMs;
      }

      const successRate = Math.round((successCount / total) * 1000) / 1000;
      const avgDurationMs = Math.round(durationSum / total);
      const pct = Math.round(successRate * 100);

      const suggestions: string[] = [];
      if (successRate < 0.7) {
        suggestions.push(`当前顺利闭环率 ${pct}%，建议检查高频主入口的缺项就地补齐与离线降级路径。`);
      }
      if (abandonedCount >= 2) {
        suggestions.push(`检测到 ${abandonedCount} 次中途放弃或取消，建议缩短操作链路并保留用户输入草稿。`);
      }
      if (frictionCount >= 2) {
        suggestions.push(`累计记录 ${frictionCount} 次交互摩擦，建议复核静息态焦点与按钮动词清晰度。`);
      }

      const headline =
        suggestions.length > 0
          ? `共体检 ${total} 次交互回合 · 发现 ${suggestions.length} 项待优化信号`
          : `共体检 ${total} 次交互回合 · 体验流畅，核心指标达标`;

      const lines = [
        `样本规模：共 ${total} 次脱敏交互回合（封顶 ${cap} 条）`,
        `闭环达标：${pct}%（${successCount}/${total} 次顺利完成或自愈）`,
        `平均耗时：${avgDurationMs} ms · 风险签批/拦截：${highRiskCount} 次`,
        `认知摩擦：${frictionCount} 次 · 放弃/取消：${abandonedCount} 次`,
      ];

      const body = [
        headline,
        ...lines.map((line) => `- ${line}`),
        ...(suggestions.length > 0 ? ['改造建议：', ...suggestions.map((s, i) => `${i + 1}. ${s}`)] : []),
      ].join('\n');

      return {
        totalEpisodes: total,
        successRate,
        abandonedCount,
        frictionCount,
        highRiskCount,
        headline,
        lines,
        suggestions,
        text: body,
      };
    },
  };
}
