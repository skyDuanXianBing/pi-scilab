# Pi-SciLab · 实验室全自动科研 Agent 与团队看板（一期全流程版）

基于 **`@earendil-works/pi-coding-agent` (v1.8.0)** 构建的 AI/软件工程课题组科研工作台：涵盖 **闭源期刊与开源文献雷达、小方向定时订阅、深度对比矩阵整理、自建可插拔 Markdown 知识库、飞书式个人/课题组双空间敏捷看板、以及企业微信 (`@wecom/cli` / Webhook) 协同推送**。

## 快速启动

```bash
cd /home/antigravity/pi-scilab
npm install
npm --prefix web install
npm run build:web
npm start
```

前端采用 **Vue 3 + Vite + TypeScript**（源码位于 `web/`，编译至 `public/`），如需热重载开发可同时运行 `npm run dev:web`（自动代理 `/api` 至后端 `3456` 端口）。

## 常用命令

```bash
# 1. 查看 Pi 1.8 内核实际挂载的 Extensions / Tools / Skills 与本地 PDF 引擎
npm run cli -- inspect-pi

# 2. 终端实时检索文献（含 IEEE/ACM/Elsevier 闭源期刊元数据）
npm run cli -- search "repository-level code repair agent"

# 3. 解析本地闭源期刊 PDF 全文与实验表格并抽取精确数值矩阵（MinerU / PyMuPDF）
npm run cli -- parse-pdf ./paper.pdf

# 4. 批量导入 Zotero / BetterBibTeX .bib 文献库（自动 CCF 分级并解析附带 PDF）
npm run cli -- import-zotero ./zotero-export.bib

# 5. 执行端到端自动化验证（Pi SDK、OpenAlex/arXiv、PDF 表格抽取、Zotero、矩阵生成、隐私隔离、HTTP API）
npm run typecheck
npm run test:e2e
```

## 大模型 Key 与 PDF 引擎配置（Milestone 1）

- 在 Web 端右上角点击 **「⚙️ 模型与PDF设置」** 即可图形化配置 **DeepSeek / OpenAI / Anthropic / Google Gemini / 本地 Ollama / 自定义 OpenAI 兼容网关** 与 `OPENALEX_API_KEY`，支持一键连通性测试与 `.env` 导出。
- 闭源 PDF 解析遵循控制面/计算面分离设计（`scripts/parse_pdf.py`），自动按优先级选择 **MinerU (`mineru`/`magic-pdf`) → PyMuPDF (`pip install pymupdf`) → pypdf → 内置兜底**。

## 与 Pi CLI 联动使用

如果你在本地终端直接运行 `pi`（进入 `pi-scilab` 目录）：
- `.pi/extensions/` 下的 4 个扩展（13 个科研工具）会自动被 Pi 发现并加载；
- 在 Pi 对话中输入 `/mode lit`、`/mode idea`、`/mode exp`、`/mode paper` 可按研究阶段动态切换工具集；
- 输入 `/skill:lit-deep-survey` 或 `/wecom-push` 可直接调用组内共享的科研 SOP 与企业微信推送。

## 账号鉴权与个人私密空间隔离（Milestone 2）

- 内置 `scrypt` 密码哈希 + SQLite 持久化 `HttpOnly Cookie / Bearer Token` 会话鉴权（`/api/auth/login`、`/api/auth/register`、`/api/auth/change-password`）。
- 初始种子成员（`chen` / `lin` / `zhou`）默认口令为 `scilab2025`（可通过环境变量 `SCILAB_DEFAULT_PASSCODE` 自定义，建议首次登录后立即修改）；新同学可在登录弹窗直接注册账号并填写个人技能标签。
- 课题组公共空间（`lab`）支持直接只读浏览；进入个人私密空间（`personal`）或修改/公开私密笔记与卡片强制校验登录会话与归属权（未登录返回 `401`，跨成员越权返回 `403`）。

## 企业微信配置与双向回调（Milestone 2）

支持三种接入方式（在 Web 端「企业微信 CLI 与同门协同」页或通过环境变量配置）：
1. **官方 `@wecom/cli`**：`npm install -g @wecom/cli && wecom-cli auth init`，并在页面勾选优先调用 `@wecom/cli`（或设置 `WECOM_CLI_ENABLED=true`）。
2. **群机器人 Webhook + GitHub Actions 定期巡检**：设置 `WECOM_WEBHOOK_URL`（或在 GitHub 仓库 Secrets 中配置 `WECOM_WEBHOOK_URL` / `OPENALEX_API_KEY`，启用 `.github/workflows/lit-radar-cron.yml` 每周一/四 09:00 自动巡检推送）。
3. **双向回调（群内 `@机器人` 触发 `/mode lit`）**：在企业微信管理后台将接收消息 URL 指向 `http://<实验室服务器>:3456/api/wecom/callback`，并在看板中填入 `Callback Token` 与 `EncodingAESKey`；支持 `/mode lit <关键词>`、`/kb <关键词>`、`/help <卡点>`、`/sub`、`/status` 指令。未配置真实凭证时可在看板内置「模拟群内 `@Pi-SciLab`」直接联调。
