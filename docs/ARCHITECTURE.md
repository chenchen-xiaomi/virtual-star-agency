# 工作台架构

## 五区

| 区 | 职责 | 关键机制 |
|---|---|---|
| 艺人部 | 资产总览与复用 | 明星卡、分组、版本历史、授权状态 |
| 星探台 | 造星选角 | 8 候选、点选微调、签约锁锚 |
| 造型部 | 定妆与换装 | 360° 舞台、参考库、配方合成、角色卡版式 |
| 品控部 | 一致性与合规 | 六维体检、修复建议、防串脸 |
| 通告大厅 | 交易与结算 | 接单、交付、抽成、IP 授权 |

## 资产六层

身份锚点 / 造型 / 表现 / 声音 / 人格 / 权利。换装不换脸，跨项目不串人。

## 交付包

自包含单文件 HTML：参考图集内嵌 + DNA 卡 + 即梦/可灵/Seedance/Vidu 提示词模板 +
首尾帧锁定建议 + 纯虚构授权证书。

## 技术路线

- 原型：Muse Space 全栈应用，内置模型零配置生成，自配模型高级选项。
- 一致性技术储备：InstantID / PhotoMaker / IP-Adapter / StoryDiffusion（模型层选型）。
- 二期：真 360° 转台视频（首尾帧锁定）、布料动态试衣、Remote MCP 资产开放、ComfyUI 节点。

## 代码结构（仓库实现）

```
浏览器（web/，ES modules 无构建）
  main.js 装配
  ├─ stage.js    造型台：半圆5关键帧+镜像补全、拖动惯性、热区
  ├─ drawer.js   造型抽屉：部位 -> 参考分类、配方组装
  ├─ roster.js   艺人部：100 明星名册（data/roster.json）
  ├─ library.js  参考资产库十二类（data/reference.json，92 条）
  ├─ panels.js   导航 / 星探台 / 品控 / 通告 / BYOK 设置
  ├─ api.js      BYOK 客户端（请求构造纯函数）
  ├─ state.js    全局状态与配置（localStorage）
  └─ utils.js    角度/镜像帧纯逻辑
        │  x-model-base / x-model-key 请求头（Key 不落服务端）
Cloudflare Pages Functions（functions/api/）
  health / models / chat / generate -> 用户自填的模型接口（https）
工程化：scripts/（dev/check/数据校验/名册生成）· tests/（node:test）· CI
```

开发与数据维护见 [DEVELOPMENT.md](DEVELOPMENT.md)，接口约定见 `functions/README.md`。
