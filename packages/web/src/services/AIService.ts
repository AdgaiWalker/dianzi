import {
  API_ENDPOINTS,
  buildGuardedAiPrompt,
  DEFAULT_WORKSPACE_ID,
  sanitizeCredentials,
  UX_PROMPT_NEGATIVE_GUARDRAIL,
  WORKSPACE_HEADER,
} from '@dianzi/shared';
import { useFrameworkStore } from '@/store/useFrameworkStore';

export const DEFAULT_AI_MODEL = 'glm-4-flash';
export const DEFAULT_AI_BASE_URL = 'https://open.bigmodel.cn/api/paas/v4';
export const DEFAULT_AI_TEMPERATURE = 0.7;

const SAFE_MODEL_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/;
const ZHIPU_KEY_RE = /^[0-9a-f]{24,}\.[A-Za-z0-9_-]{8,}$/i;
const PROVIDER_KEY_RE = /^(?:sk|pk|rk|ak|ghp|gho|xoxb|xoxp|AIza)[-_A-Za-z0-9]{6,}$/i;
const LONG_HEX_SECRET_RE = /[0-9a-f]{32,}/i;
const CONTROL_OR_SPACE_RE = /[\s\u0000-\u001f\u007f]/;

export interface AiConfig {
  model: string;
  baseUrl: string;
  temperature: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface StreamChunk {
  content: string;
  done: boolean;
}

export function isApiKeyLike(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^bearer\s+/i.test(trimmed)) return true;
  if (ZHIPU_KEY_RE.test(trimmed)) return true;
  if (PROVIDER_KEY_RE.test(trimmed)) return true;
  if (LONG_HEX_SECRET_RE.test(trimmed)) return true;
  return false;
}

export function normalizeModelName(candidate?: unknown): string {
  if (typeof candidate !== 'string') return DEFAULT_AI_MODEL;
  const trimmed = candidate.trim();
  if (!trimmed) return DEFAULT_AI_MODEL;
  if (CONTROL_OR_SPACE_RE.test(trimmed)) return DEFAULT_AI_MODEL;
  if (!SAFE_MODEL_NAME_RE.test(trimmed)) return DEFAULT_AI_MODEL;
  if (isApiKeyLike(trimmed)) return DEFAULT_AI_MODEL;
  return trimmed;
}

export function normalizeAiConfig(raw: unknown): AiConfig {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const model = normalizeModelName(obj.model);

  let baseUrl = DEFAULT_AI_BASE_URL;
  const rawBaseUrl = obj.base_url ?? obj.baseUrl;
  if (typeof rawBaseUrl === 'string') {
    const trimmedUrl = rawBaseUrl.trim();
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        baseUrl = trimmedUrl;
      }
    } catch {
      // keep safe default
    }
  }

  let temperature = DEFAULT_AI_TEMPERATURE;
  if (typeof obj.temperature === 'number' && Number.isFinite(obj.temperature)) {
    temperature = Math.min(2, Math.max(0, obj.temperature));
  }

  return { model, baseUrl, temperature };
}

interface AiChatChoicePayload {
  choices?: Array<{ message?: { content?: unknown } }>;
  data?: {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
}

export function extractAiChatContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const record = payload as AiChatChoicePayload;
  const choices = record.data?.choices ?? record.choices;
  const content = choices?.[0]?.message?.content;
  return typeof content === 'string' ? content.trim() : '';
}

export function sanitizeMessages(messages: ChatMessage[]): ChatMessage[] {
  const sanitized = messages.map((msg) => ({
    role: msg.role,
    content: sanitizeCredentials(msg.content),
  }));
  const hasGuardrail = sanitized.some(
    (msg) => msg.role === 'system' && msg.content.includes(UX_PROMPT_NEGATIVE_GUARDRAIL),
  );
  if (!hasGuardrail) {
    return [{ role: 'system', content: UX_PROMPT_NEGATIVE_GUARDRAIL }, ...sanitized];
  }
  return sanitized;
}

function aiHeaders() {
  const token = getPersistedToken();
  const workspace = useFrameworkStore.getState().workspaceId || DEFAULT_WORKSPACE_ID;
  return {
    'Content-Type': 'application/json',
    [WORKSPACE_HEADER]: workspace,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function getPersistedToken() {
  try {
    const raw = window.localStorage.getItem('dianzi-user-storage');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { token?: string | null } };
    return parsed.state?.token ?? null;
  } catch {
    return null;
  }
}

function getConfiguredSystemRole(): string {
  return useFrameworkStore.getState().config.ai.systemRole;
}

// ===== 1. 流式对话 =====

export const streamChat = async (
  messages: ChatMessage[],
  onChunk: (chunk: StreamChunk) => void,
  options?: { temperature?: number; model?: string; signal?: AbortSignal },
): Promise<void> => {
  const model = normalizeModelName(options?.model);
  const temperature =
    typeof options?.temperature === 'number' && Number.isFinite(options.temperature)
      ? Math.min(2, Math.max(0, options.temperature))
      : DEFAULT_AI_TEMPERATURE;

  const response = await fetch(API_ENDPOINTS.AI_CHAT, {
    method: 'POST',
    headers: aiHeaders(),
    signal: options?.signal,
    body: JSON.stringify({
      model,
      messages: sanitizeMessages(messages),
      scenario: 'chat',
      stream: true,
      temperature,
    }),
  });

  if (!response.ok || !response.body) {
    throw new Error(`AI 服务不可用 (${response.status})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      if (options?.signal?.aborted) {
        await reader.cancel().catch(() => undefined);
        return;
      }
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === 'data: [DONE]') continue;
        if (!trimmed.startsWith('data: ')) continue;

        const jsonStr = trimmed.slice(6);
        try {
          const json = JSON.parse(jsonStr);
          const delta = json.choices?.[0]?.delta?.content;
          if (typeof delta === 'string') {
            onChunk({ content: delta, done: false });
          }
        } catch {
          // ignore malformed SSE line
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  onChunk({ content: '', done: true });
};

// ===== 2. AI 检索补充 =====

export interface AISearchResult {
  answer: string;
  relatedTopics?: string[];
}

export const aiSearch = async (
  query: string,
  contextEntries?: { title: string; summary: string }[],
  options?: { signal?: AbortSignal },
): Promise<AISearchResult> => {
  const context = contextEntries?.length
    ? contextEntries.map((entry) => `${entry.title}: ${entry.summary}`).join(' | ')
    : undefined;
  const guardedPrompt = buildGuardedAiPrompt({
    platform: 'dianzi-web',
    stage: 'search',
    context,
    instruction: `基于当前工作区知识上下文回答问题："${query}"。请给出简洁清晰的回答，不要输出多余代码块；不确定时请明确提示核对本地条目。`,
  });

  const response = await fetch(API_ENDPOINTS.AI_CHAT, {
    method: 'POST',
    headers: aiHeaders(),
    signal: options?.signal,
    body: JSON.stringify({
      model: DEFAULT_AI_MODEL,
      messages: [
        {
          role: 'system',
          content: `${getConfiguredSystemRole()} ${UX_PROMPT_NEGATIVE_GUARDRAIL}`,
        },
        {
          role: 'user',
          content: guardedPrompt,
        },
      ],
      scenario: 'search',
      temperature: 0.5,
      max_tokens: 800,
    }),
  });

  if (!response.ok) {
    throw new Error(`AI 搜索不可用 (${response.status})`);
  }

  const data = (await response.json()) as unknown;
  const answer = extractAiChatContent(data);

  if (!answer) {
    throw new Error('AI 返回空结果');
  }

  return { answer };
};

// ===== 3. AI 摘要 =====

export const generateSummary = async (
  content: string,
  options?: { signal?: AbortSignal },
): Promise<string> => {
  const guardedPrompt = buildGuardedAiPrompt({
    platform: 'dianzi-web',
    stage: 'summary',
    context: content.slice(0, 6000),
    instruction: '为以上条目生成一段 100-150 字的中文摘要，突出核心信息与可执行要点，不加入主观评价。',
  });

  const response = await fetch(API_ENDPOINTS.AI_CHAT, {
    method: 'POST',
    headers: aiHeaders(),
    signal: options?.signal,
    body: JSON.stringify({
      model: DEFAULT_AI_MODEL,
      messages: [
        {
          role: 'system',
          content: `请生成准确克制的中文条目摘要。${UX_PROMPT_NEGATIVE_GUARDRAIL}`,
        },
        {
          role: 'user',
          content: guardedPrompt,
        },
      ],
      scenario: 'summary',
      temperature: 0.3,
      max_tokens: 300,
    }),
  });

  if (!response.ok) {
    throw new Error(`AI 摘要不可用 (${response.status})`);
  }

  const data = (await response.json()) as unknown;
  return extractAiChatContent(data);
};

// ===== 4. AI 对话式写作 =====

export interface WritingStep {
  role: 'ai' | 'user';
  content: string;
}

export const generateWritingReply = async (
  steps: WritingStep[],
  options?: { signal?: AbortSignal },
): Promise<string> => {
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: `${getConfiguredSystemRole()}

工作方式：
1. 先了解成员希望整理的主题与目标读者
2. 追问关键事实、边界条件与操作步骤
3. 基于回答输出结构清晰的 Markdown 条目草稿

要求：
- 表达简洁克制，聚焦事实与可执行步骤
- 每次只提出 1-2 个关键澄清问题

${UX_PROMPT_NEGATIVE_GUARDRAIL}`,
    },
  ];

  for (const step of steps) {
    messages.push({
      role: step.role === 'ai' ? 'assistant' : 'user',
      content: sanitizeCredentials(step.content),
    });
  }

  const response = await fetch(API_ENDPOINTS.AI_CHAT, {
    method: 'POST',
    headers: aiHeaders(),
    signal: options?.signal,
    body: JSON.stringify({
      model: DEFAULT_AI_MODEL,
      messages,
      scenario: 'write',
      temperature: 0.7,
      max_tokens: 1200,
    }),
  });

  if (!response.ok) {
    throw new Error(`AI 写作助手不可用 (${response.status})`);
  }

  const data = (await response.json()) as unknown;
  return extractAiChatContent(data);
};
