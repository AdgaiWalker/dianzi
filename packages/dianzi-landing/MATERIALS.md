# MATERIALS

## 已放置素材（已压缩优化）

| 文件 | 来源 | 用途 |
| --- | --- | --- |
| `public/materials/dianzi-opening-storyboard.jpg` | DIANZI 品牌分镜设计稿（JPEG 压缩优化） | 8 阶段开场动画视觉参考，页面下方作为分镜预览 |
| `public/materials/dianzi-icon.jpg` | DIANZI 品牌标志（256×256 JPEG 优化） | Logo 成形阶段的品牌标志与 Favicon |
| `public/materials/paper-texture.jpg` | 暖白纸面纹理背景（JPEG 压缩优化） | 开场动画纸背质感底纹 |

## 动效实现说明

参考“随机粒子场、透明粒子、缓慢旋转”的视觉思路，全部使用纯 React 状态机 + CSS keyframes + 轻量化 DOM 粒子实现，零 WebGL 重依赖，并完整支持 `prefers-reduced-motion` 与暂停冻结状态。

## 色彩

- 暖白纸面：`#F5F0E8`
- 深墨黑：`#1A1816`
- 淡紫轨迹：`#A78BFA`
