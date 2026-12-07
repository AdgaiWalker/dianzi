import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const currentDir = dirname(fileURLToPath(import.meta.url));

describe('admin static html shell', () => {
  const html = readFileSync(resolve(currentDir, '../index.html'), 'utf8');

  it('renders the admin entry before JavaScript executes', () => {
    const rootContent = html.match(/<div id="root">([\s\S]*?)<script type="module"/)?.[1] ?? '';

    expect(rootContent).toContain('盘根统一后台');
    expect(rootContent).toContain('登录后台');
    expect(rootContent).toContain('admin');
  });

  it('keeps the static shell free of blocked external resources', () => {
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.loli|picsum|fastly\.picsum|northstar-api/);
  });
});
