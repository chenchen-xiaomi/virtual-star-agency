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

## 约定与错误处理

- `x-model-base` 必须为 https URL，否则 400；缺失配置 400 并提示去设置，不冒充 AI。
- 请求体非法 JSON / 缺必填字段返回 400 `{ error }`。
- 上游网络失败或非 2xx 返回 502 `{ error }`，透传上游错误信息（如有）。
- 上游请求 60 秒超时（`AbortSignal.timeout`）。
- 文本提取兼容 Chat Completions（`choices[0].message.content`）与
  Responses（`output_text` / `output[].content[].text`）两种形态。

## 本地调试

静态预览（`npm run dev`）不含 Functions；要调 `/api/*` 用：

```bash
npx wrangler pages dev web
```
