import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const currentDir = dirname(fileURLToPath(import.meta.url));
const EMOJI_RE = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u26FF]/;

describe("admin static html shell", () => {
  const html = readFileSync(resolve(currentDir, "../index.html"), "utf8");

  it("renders the unified Dianzi admin entry before JavaScript executes", () => {
    const rootContent = html.match(/<div id="root">([\s\S]*?)<script type="module"/)?.[1] ?? "";

    expect(html).toContain("<title>点子统一后台</title>");
    expect(rootContent).toContain("点子统一后台");
    expect(rootContent).not.toContain("盘根统一后台");
    expect(rootContent).toContain("登录后台");
    expect(rootContent).toContain("admin");
    expect(rootContent).toContain("stage-shell");
  });

  it("keeps the static shell free of blocked external resources and emojis", () => {
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.loli|picsum|fastly\.picsum|northstar-api/);
    expect(EMOJI_RE.test(html)).toBe(false);
  });
});
