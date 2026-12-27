# 虚拟明星经纪平台（Virtual Star Agency）

在线体验：https://virtual-star-agency.pages.dev （BYOK：在设置中填你自己的模型接口地址与 API Key）

AI 演员资产平台：用户在平台上完成精美的 AI 虚拟明星演员设计，资产不限于短剧表演，
还可以用于广告、音乐、IP、直播带货、社交账号、游戏 NPC、时尚模特与品牌代言。

一句话愿景：**让任何人都能拥有一位虚拟明星，让任何品牌都能签到一位永不塌房的代言人。**

## 定位

- 不做短剧成片全流程，做**演员资产本身**：跨平台、可复用、带一致性体检的定妆与经纪工作台。
- 演员档案包可导出到即梦 / 可灵 / Seedance / Vidu 等视频平台使用，中立层不锁生态。
- 纯虚构演员定位，不克隆真人肖像；授权证书随资产包交付。

## 专业工作台五区

1. **艺人部**：虚拟明星 roster，明星卡含定妆照、赛道标签、一致性评分、通告数、授权状态；分组、跨项目复用、版本历史。
2. **星探台**：选赛道与角色定位，填小传，AI 一次出 8 位候选人，点选微调，签约锁定身份锚点。
3. **造型部**：360° 定妆舞台为主要交互页面与演员展示预览；三视图/表情/发型/服装/场景逐项生成确认；
   参考库（姿势/服装/发型/人像氛围）+ 配方合成（身份锚点锁定，造型与表现层点选组装）；角色卡四种版式。
4. **品控部**：六维一致性体检（跨场景、双人同框防串脸、服装互斥、年龄变体、合规与舆情风险）与修复建议。
5. **通告大厅**：短剧/广告/音乐/直播/游戏/时尚/IP 通告接单、交付、结算抽成。

## 资产模型六层

身份锚点（不可变）+ 造型 + 表现 + 声音（音色/唱腔/语言）+ 人格（性格/口头禅/价值观边界）+ 权利。
分层意味着换装不换脸、跨剧不串人，资产越用越值钱。

## 变现三段

造星付费（单演员定妆包）→ 订阅（艺人库+体检+跨项目复用）→ 经纪抽成与 IP 授权
（通告分成、游戏/周边/联名授权、粉丝经济）。

## 原型状态

- Muse Space 原型「虚拟明星经纪平台」已交付体验：五区工作台、内置模型零配置真实生成、
  360° 定妆舞台、参考库与配方合成、通告接单交付结算、自包含 HTML 交付包导出。
- 如实标注：360° 为基于定妆照的旋转预览而非真 3D 模型；服装动态试衣为概念演示；
  参考条目为自有概念卡，不使用第三方图库图片。

## 代码与运行

应用代码在本仓库内（无构建、静态托管，ES modules）：

- `web/` 前端：`index.html` 骨架，`css/` 分层样式（tokens/base/stage/components），
  `js/main.js` 入口 + `js/modules/`（stage 造型台 / roster 名册 / library 参考资产库 /
  drawer 造型抽屉 / panels 五区面板 / api BYOK 客户端 / state / utils）。
  数据在 `web/data/roster.json`（100 位明星，由 `docs/STAR_ROSTER_100.md` 经
  `scripts/build-roster.mjs` 生成）与 `web/data/reference.json`（参考资产库十二类 92 条）。
- `functions/api/` Cloudflare Pages Functions：`health` / `models` / `chat` / `generate`，
  BYOK 转发——Key 只存用户浏览器、经请求头转发、服务端不存储；接口地址由用户自填并确认目的地。
  接口约定见 `functions/README.md`。
- 工程化：`package.json` 脚本、`scripts/`（开发服务器/语法检查/数据校验）、
  `tests/`（node:test）、`.github/workflows/ci.yml`。开发指南见 `docs/DEVELOPMENT.md`。
- 功能：360 造型台（半圆 5 帧 + 镜像补全、拖动旋转、热区、造型抽屉、登场控制台）、
  100 位明星名册、统一参考资产库十二类、星探台、品控部、通告大厅（示例通告明确标注）。
  未配置模型时明确提示去设置，不冒充 AI；未生成定妆照/参考图的条目明确标注待生成。

本地运行：

```bash
npm run dev        # 静态预览 http://127.0.0.1:8788（AI 接口需 Pages Functions 环境）
npm run dev:pages  # wrangler pages dev，含 /api/* BYOK 转发
npm test           # 单元测试
npm run lint       # 语法检查 + 数据校验
```

部署到 Cloudflare Pages（带 BYOK 转发）：

```bash
npx wrangler pages deploy web
# functions/ 会随 Pages 项目自动部署为 /api/*
```

## 文档

- [产品设计](docs/PRODUCT.md)
- [工作台架构](docs/ARCHITECTURE.md)
- [竞品盘点](docs/COMPETITORS.md)
- [开发指南](docs/DEVELOPMENT.md)
- [路线图](docs/ROADMAP.md)
- [100 位明星名册](docs/STAR_ROSTER_100.md)
- [UI 设计](docs/UI_DESIGN.md) · [造型台规格](docs/STYLING_STAGE.md) · [舞台规格](docs/STAGE_SPEC.md)
- [参考库管线](docs/REFERENCE_LIBRARY.md) · [验证变现包](docs/VALIDATION.md)

## 参考项目（借形态与机制，不复制代码与素材）

- [haskaomni/mawari](https://github.com/haskaomni/mawari)：360° 角色展示舞台、资产库、自包含导出、首尾帧锁定。
- [anhao/ai-pose-gallery-zh](https://github.com/anhao/ai-pose-gallery-zh)：参考库分类法、角色配方模式、角色卡版式、Remote MCP 形态。
  其图库图片版权归原作者且仅供学习，本项目不使用其图片资产。
- [ycwdjb599-hub/ThreadFit](https://github.com/ycwdjb599-hub/ThreadFit)：实时布料模拟概念，二期动态试衣间储备；
  其服装/动作数据另有条款，不使用其素材。

## License

MIT
