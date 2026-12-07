/// <reference types="vite/client" />

declare module 'react-syntax-highlighter/dist/esm/prism-light' {
  import type { ComponentType, CSSProperties } from 'react';
  interface PrismLightProps {
    language?: string;
    style?: Record<string, CSSProperties>;
    customStyle?: CSSProperties;
    children: string;
  }
  const PrismLight: ComponentType<PrismLightProps> & {
    registerLanguage: (name: string, lang: unknown) => void;
  };
  export default PrismLight;
}

declare module 'react-syntax-highlighter/dist/esm/styles/prism/one-light' {
  import type { CSSProperties } from 'react';
  const oneLight: Record<string, CSSProperties>;
  export default oneLight;
}

declare module 'react-syntax-highlighter/dist/esm/languages/prism/*' {
  const language: unknown;
  export default language;
}
