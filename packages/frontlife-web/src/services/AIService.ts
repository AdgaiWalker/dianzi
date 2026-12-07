import { API_ENDPOINTS } from '@dianzi/shared';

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
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw)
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

function aiHeaders() {
  const token = getPersistedToken();
  return {
    'Content-Type': 'application/json',
    'x-pangen-site': 'cn',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function getPersistedToken() {
  try {
    const raw = window.localStorage.getItem('frontlife-user-storage');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { token?: string | null } };
    return parsed.state?.token ?? null;
  } catch {
    return null;
  }
}

// ===== 1. 流式对话（AI 写作等实时场景） =====

export const streamChat = async (
  messages: ChatMessage[],
  onChunk: (chunk: StreamChunk) => void,
  options?: { temperature?: number; model?: string }
): Promise<void> => {
  const model = normalizeModelName(options?.model);
  const temperature =
    typeof options?.temperature === 'number' && Number.isFinite(options.temperature)
      ? Math.min(2, Math.max(0, options.temperature))
      : DEFAULT_AI_TEMPERATURE;

  const response = await fetch(API_ENDPOINTS.AI_CHAT, {
    method: 'POST',
    headers: aiHeaders(),
    body: JSON.stringify({
      model,
      messages,
      scenario: 'campus_chat',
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

// ===== 2. AI 搜索（首页搜索框，本地无结果时调用） =====

export interface AISearchResult {
  answer: string;
  relatedTopics?: string[];
}

export const aiSearch = async (
  query: string,
  contextArticles?: { title: string; summary: string }[]
): Promise<AISearchResult> => {
  const context = contextArticles?.length
    ? `以下是我们知识库中的相关文章，供你参考（如果用户问题和这些文章无关，请直接回答用户问题）：\n${contextArticles.map((a) => `- ${a.title}: ${a.summary}`).join('\n')}\n\n`
    : '';

  const response = await fetch(API_ENDPOINTS.AI_CHAT, {
    method: 'POST',
    headers: aiHeaders(),
    body: JSON.stringify({
      model: DEFAULT_AI_MODEL,
      messages: [
        {
          role: 'system',
          content:
            '你是点子校园的 AI 助手，专门帮助大学生解答校园生活问题。回答要简洁、实用、口语化，像学长学姐在群里回答问题一样自然。如果用户问题涉及校园具体信息但你不知道，请诚实说明，不要编造。',
        },
        {
          role: 'user',
          content: `${context}用户问题："${query}"\n\n请直接给出回答，不要输出 markdown 代码块。`,
        },
      ],
      scenario: 'campus_search',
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

// ===== 3. AI 摘要（长文章自动生成摘要） =====

export const generateSummary = async (content: string): Promise<string> => {
  const response = await fetch(API_ENDPOINTS.AI_CHAT, {
    method: 'POST',
    headers: aiHeaders(),
    body: JSON.stringify({
      model: DEFAULT_AI_MODEL,
      messages: [
        {
          role: 'system',
          content:
            '请为以下文章生成一段 100-150 字的中文摘要，突出核心观点和实用信息。摘要要简洁、准确，不加入评价。',
        },
        {
          role: 'user',
          content: content.slice(0, 6000),
        },
      ],
      scenario: 'campus_summary',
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

// ===== 4. AI 对话式写作（引导式提问 + 排版） =====

export interface WritingStep {
  role: 'ai' | 'user';
  content: string;
}

export const generateWritingReply = async (
  steps: WritingStep[]
): Promise<string> => {
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: `你是点子校园的写作助手，帮助用户把零散的想法整理成结构清晰的文章。

工作方式：
1. 先了解用户想分享什么（通过提问）
2. 追问关键细节（价格、时间、地点、注意事项等）
3. 基于用户回答，生成文章大纲和正文
4. 使用 Markdown 格式输出

语气要求：
- 像热心的学长学姐
- 问题要具体，不要泛泛而谈
- 每次只问 1-2 个问题，不要一次性问太多`,
    },
  ];

  for (const step of steps) {
    messages.push({
      role: step.role === 'ai' ? 'assistant' : 'user',
      content: step.content,
    });
  }

  const response = await fetch(API_ENDPOINTS.AI_CHAT, {
    method: 'POST',
    headers: aiHeaders(),
    body: JSON.stringify({
      model: DEFAULT_AI_MODEL,
      messages,
      scenario: 'campus_write',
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
