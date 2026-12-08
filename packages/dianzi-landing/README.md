# DIANZI Landing

DIANZI 点子框架展示页。首屏以“纸张背面视角”为起点，按 8 个阶段完成从毛笔触纸、信息爆发、视角穿透、碎片回流到 Logo 成形的品牌开场动画，呈现框架四大核心能力（配置驱动、极简交互、AI 结构化推进、零场景锁定），并提供直达框架工作台（`http://localhost:3001/`）的入口 CTA。

## 技术栈

- React 18 + TypeScript
- Vite 6 + 纯原生 CSS（零冗余框架开销）
- lucide-react
- Vitest + fast-check（动画状态机与时间轴属性测试）

## 启动与验证

在仓库根目录执行：

```bash
pnpm --filter @dianzi/landing dev
pnpm --filter @dianzi/landing typecheck
pnpm --filter @dianzi/landing test
pnpm --filter @dianzi/landing build
```

默认预览地址：`http://localhost:3003/`

框架工作台入口链接可通过环境变量 `VITE_APP_URL` 配置（默认 `http://localhost:3001/`）。
