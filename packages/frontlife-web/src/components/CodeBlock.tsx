import { useEffect, useRef, useState } from 'react';
import type { ComponentType, CSSProperties } from 'react';
import { Copy, Check } from 'lucide-react';

interface CodeBlockProps {
  inline?: boolean;
  className?: string;
  children: React.ReactNode;
}

interface HighlighterProps {
  language?: string;
  style?: Record<string, CSSProperties>;
  customStyle?: CSSProperties;
  children: string;
}

type HighlighterRuntime = {
  Component: ComponentType<HighlighterProps>;
  style: Record<string, CSSProperties>;
};

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  md: 'markdown',
  html: 'markup',
  xml: 'markup',
};

const LANGUAGE_LOADERS: Record<string, () => Promise<{ default: unknown }>> = {
  javascript: () => import('react-syntax-highlighter/dist/esm/languages/prism/javascript'),
  typescript: () => import('react-syntax-highlighter/dist/esm/languages/prism/typescript'),
  jsx: () => import('react-syntax-highlighter/dist/esm/languages/prism/jsx'),
  tsx: () => import('react-syntax-highlighter/dist/esm/languages/prism/tsx'),
  python: () => import('react-syntax-highlighter/dist/esm/languages/prism/python'),
  bash: () => import('react-syntax-highlighter/dist/esm/languages/prism/bash'),
  json: () => import('react-syntax-highlighter/dist/esm/languages/prism/json'),
  css: () => import('react-syntax-highlighter/dist/esm/languages/prism/css'),
  markup: () => import('react-syntax-highlighter/dist/esm/languages/prism/markup'),
  sql: () => import('react-syntax-highlighter/dist/esm/languages/prism/sql'),
  markdown: () => import('react-syntax-highlighter/dist/esm/languages/prism/markdown'),
  yaml: () => import('react-syntax-highlighter/dist/esm/languages/prism/yaml'),
};

const registeredLanguages = new Set<string>();
let cachedRuntimePromise: Promise<HighlighterRuntime & { registerLanguage: (name: string, lang: unknown) => void }> | null = null;

async function loadHighlighter(rawLang: string): Promise<HighlighterRuntime | null> {
  const normalized = LANGUAGE_ALIASES[rawLang.toLowerCase()] ?? rawLang.toLowerCase();
  const loader = LANGUAGE_LOADERS[normalized];
  if (!loader) return null;

  if (!cachedRuntimePromise) {
    cachedRuntimePromise = Promise.all([
      import('react-syntax-highlighter/dist/esm/prism-light'),
      import('react-syntax-highlighter/dist/esm/styles/prism/one-light'),
    ]).then(([prismMod, styleMod]) => {
      const PrismLight = prismMod.default as unknown as ComponentType<HighlighterProps> & {
        registerLanguage: (name: string, lang: unknown) => void;
      };
      return {
        Component: PrismLight,
        registerLanguage: PrismLight.registerLanguage.bind(PrismLight),
        style: styleMod.default as Record<string, CSSProperties>,
      };
    });
  }

  const runtime = await cachedRuntimePromise;
  if (!registeredLanguages.has(normalized)) {
    const langMod = await loader();
    runtime.registerLanguage(normalized, langMod.default);
    registeredLanguages.add(normalized);
  }

  return runtime;
}

export default function CodeBlock({ inline, className, children }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [highlighter, setHighlighter] = useState<HighlighterRuntime | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const match = /language-(\w+)/.exec(className || '');
  const lang = match ? match[1] : 'text';
  const normalizedLang = LANGUAGE_ALIASES[lang.toLowerCase()] ?? lang.toLowerCase();
  const code = String(children).replace(/\n$/, '');

  useEffect(() => {
    if (inline) return undefined;
    let cancelled = false;
    loadHighlighter(lang)
      .then((runtime) => {
        if (!cancelled && runtime) {
          setHighlighter(runtime);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [inline, lang]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (inline) {
    return (
      <code className="rounded bg-bg-subtle px-1.5 py-0.5 text-[13px] font-medium text-sage-dark">
        {children}
      </code>
    );
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const SyntaxHighlighter = highlighter?.Component;

  return (
    <div className="ux-single-stroke group relative my-5 overflow-hidden" data-ux-single-stroke="true">
      <div className="flex items-center justify-between border-b border-border-light bg-bg-subtle px-4 py-2 ux-hairline">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          {lang}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="ux-btn-squish flex min-h-9 items-center gap-1 rounded-md px-2 text-[11px] text-ink-muted hover:text-sage"
        >
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      {SyntaxHighlighter && highlighter ? (
        <SyntaxHighlighter
          language={normalizedLang}
          style={highlighter.style}
          customStyle={{
            margin: 0,
            padding: '1rem 1.25rem',
            fontSize: '13px',
            lineHeight: '1.7',
            background: '#FAFAFA',
          }}
        >
          {code}
        </SyntaxHighlighter>
      ) : (
        <pre className="m-0 overflow-x-auto bg-[#FAFAFA] px-5 py-4 text-[13px] leading-[1.7] text-ink">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
