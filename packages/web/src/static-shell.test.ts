import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('web static html shell', () => {
  const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');

  it('renders scenario-free framework public content before JavaScript executes', () => {
    const rootContent = html.match(/<div id="root">([\s\S]*?)<\/div>/)?.[1] ?? '';

    expect(rootContent).toContain('DIANZI Framework');
    expect(rootContent).toContain('空间目录');
    expect(rootContent).toContain('知识条目');
    expect(rootContent).toContain('点子孵化器');
  });

  it('keeps the static shell free of blocked external resources', () => {
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.loli|picsum|fastly\.picsum/);
  });
});
