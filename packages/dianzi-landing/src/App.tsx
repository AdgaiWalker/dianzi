import { OpeningAnimation } from './components/OpeningAnimation';

export default function App() {
  return (
    <main className="landing-stage">
      <OpeningAnimation />

      <section className="content-band" id="mission">
        <div>
          <p className="section-kicker">DIANZI FRAMEWORK</p>
          <h2>零场景锁定，一套底座适配任意业务形态。</h2>
        </div>
        <p>
          DIANZI 是面向知识沉淀、主题讨论与点子推进的通用交互框架。通过声明式配置驱动品牌、工作区、标签、成员验证与 AI 策略，不预设任何垂类或业务场景。
        </p>
      </section>

      <section className="method-grid" id="method">
        {['配置驱动', '极简交互', 'AI 结构化推进', '零场景锁定'].map((item, index) => (
          <article key={item}>
            <span className="ux-tabular" data-tabular="true">{String(index + 1).padStart(2, '0')}</span>
            <h3>{item}</h3>
            <p>
              {index === 0 && '以声明式 FrameworkConfig 定义品牌、工作区、导航标签、发帖分类与验证字段，运行时即时生效。'}
              {index === 1 && '无框单焦点舞台、按需显现与 L0-L4 风险分级授权，以更低注意力成本完成核心操作。'}
              {index === 2 && '内置提示词安全护栏、流式检索与点子结构化管线，随时可中断并无损切回手动控制。'}
              {index === 3 && '数据契约、路由体系与界面文案彻底场景中立，无摩擦部署至任意团队、组织或产品域。'}
            </p>
          </article>
        ))}
      </section>

      <section className="preview-strip" id="preview">
        <img
          src="/materials/dianzi-opening-storyboard.jpg"
          alt="DIANZI 框架开场动画 8 个关键镜头分镜"
          loading="lazy"
          decoding="async"
        />
      </section>
    </main>
  );
}
