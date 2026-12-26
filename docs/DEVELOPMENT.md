# 开发指南

无构建、静态托管：前端 ES modules 直接由浏览器加载，后端为
Cloudflare Pages Functions。改代码不需要打包步骤。

## 快速开始

```bash
npm run dev          # 静态预览 http://127.0.0.1:8788（不含 /api/*）
npm run dev:pages    # wrangler pages dev，含 BYOK 转发接口
npm test             # node:test 单元测试
npm run lint         # 语法检查 + 数据校验
```

## 代码结构

```
web/
  index.html            页面骨架（五区视图 + 设置弹窗）
  css/
    tokens.css          三色设计变量（影棚黑/暖纸白/哑光香槟金）
    base.css            重置、顶栏、页面骨架、表单
    stage.css           造型台影棚与控制台
    components.css      抽屉、参考卡、明星卡、通告卡
  js/
    main.js             入口：加载数据、装配模块
    modules/
      state.js          全局状态与 BYOK 配置存取（localStorage）
      api.js            BYOK 客户端与请求构造（纯函数可测）
      utils.js          DOM 工具与角度/镜像帧纯逻辑（可测）
      stage.js          造型台拖动旋转、热区、登场控制台
      drawer.js         造型抽屉（部位 -> 参考分类）
      library.js        参考资产库十二类与配方点选
      roster.js         艺人部 100 明星名册
      panels.js         导航、星探台、品控、通告、设置
  data/
    roster.json         100 位明星（由 scripts/build-roster.mjs 从名册文档生成）
    reference.json      参考资产库 92 条（十二类）
functions/api/          Pages Functions BYOK 转发（见 functions/README.md）
scripts/                dev-server / check / validate-data / build-roster
tests/                  node:test：数据完整性、角度镜像、BYOK 构造、Functions 校验
docs/                   产品与设计文档
```

## 数据维护

- 名册以 `docs/STAR_ROSTER_100.md` 为源头：改文档后跑 `npm run build:data`
  重新生成 `web/data/roster.json`；`npm run validate:data` 校验两者一致。
- 参考资产条目直接维护 `web/data/reference.json`，分类固定十二类，
  未生成参考图的条目 `status` 明确标注待生成，不用占位图冒充。

## 约定

- AI 环节真实调用 BYOK；未配置模型时明确提示去设置，绝不模板冒充。
- Key 只存浏览器、经请求头转发，服务端不存储；接口地址用户自填并确认目的地。
- 纯虚构演员；不使用第三方图库图片；示例数据明确标注。
- 提交前跑 `npm run lint && npm test`；CI（.github/workflows/ci.yml）同跑这两项。
