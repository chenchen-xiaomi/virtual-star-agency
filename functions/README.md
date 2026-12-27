# functions/api — BYOK 转发（Cloudflare Pages Functions）

服务端不持有任何模型密钥：用户在前端「模型设置」自填接口地址与 API Key，
Key 只存浏览器 localStorage，每次请求经请求头转发，服务端不存储、不记录。

## 接口

| 路由 | 方法 | 请求 | 响应 |
|---|---|---|---|
| `/api/health` | GET | — | `{ live: true, mode: "byok" }` |
| `/api/models` | GET | 头 `x-model-base` / `x-model-key` | `{ models: [id...] }`，兼作测试连接 |
| `/api/chat` | POST | `{ model, messages }` + BYOK 头 | `{ text }` |
| `/api/generate` | POST | `{ model, prompt }` + BYOK 头 | `{ text }` |
| `/api/image` | POST | `{ model, prompt, size?, n?, quality?, response_format? }` + BYOK 头 | `{ images: [{ url?, b64_json?, revised_prompt? }], model }` |

`/api/image` 转发到上游 OpenAI 兼容 `/images/generations`：

- `model` 为用户自填的图片模型名（与文本模型分开配置），`prompt` 上限 4000 字。
- `size` 白名单：`auto / 256x256 / 512x512 / 1024x1024 / 1024x1536 / 1536x1024 / 1024x1792 / 1792x1024`；
  `n` 为 1–4 整数；`quality` 白名单 `auto/low/medium/high/standard/hd`；
  `response_format` 白名单 `url / b64_json`。未知字段不透传。
- `response_format` 不传则不转发：gpt-image 系列不接受该字段且恒返回 `b64_json`，
  dall-e 系列默认返回 `url`；前端为落盘持久化默认显式传 `b64_json`。
- 上游超时 120 秒（文本接口 60 秒）；上游 200 但无可用图片返回 502
  `upstream_empty_image`，不返回空成功冒充生成。

## 约定与错误处理

- `x-model-base` 必须为 https URL，否则 400；缺失配置 400 并提示去设置，不冒充 AI。
- 错误统一为 `{ error, code }`，`code` 供前端分级提示：
  `not_configured` / `invalid_base` / `insecure_base`（400，配置问题）、
  `invalid_json` / `missing_field` 及图片参数校验码（400，请求问题）、
  `upstream_auth`（上游 401/403）/ `upstream_rate_limited`（429）/
  `upstream_not_found`（404）/ `upstream_unreachable` / `upstream_error`（502）、
  `upstream_timeout`（504）。
- 请求体非法 JSON / 缺必填字段返回 400 `{ error, code }`。
- 文本提取兼容 Chat Completions（`choices[0].message.content`）与
  Responses（`output_text` / `output[].content[].text`）两种形态。

## 本地调试

静态预览（`npm run dev`）不含 Functions；要调 `/api/*` 用：

```bash
npx wrangler pages dev web
```
