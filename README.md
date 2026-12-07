# Pi-SciLab · 实验室全自动科研 Agent 与团队看板（一期全流程版）

基于 **`@earendil-works/pi-coding-agent` (v1.8.0)** 构建的 AI/软件工程课题组科研工作台：涵盖 **闭源期刊与开源文献雷达、小方向定时订阅、深度对比矩阵整理、自建可插拔 Markdown 知识库、飞书式个人/课题组双空间敏捷看板、以及企业微信 (`@wecom/cli` / Webhook) 协同推送**。

## 快速启动

```bash
cd /home/antigravity/pi-scilab
npm install
npm start
```

启动后在浏览器访问 `http://localhost:3456`。

## 常用命令

```bash
# 1. 查看 Pi 1.8 内核实际挂载的 Extensions / Tools / Skills
npm run cli -- inspect-pi

# 2. 终端实时检索文献（含 IEEE/ACM/Elsevier 闭源期刊元数据）
npm run cli -- search "repository-level code repair agent"

# 3. 执行端到端自动化验证（Pi SDK、OpenAlex/arXiv、矩阵生成、隐私隔离、HTTP API）
npm run typecheck
npm run test:e2e
```

## 与 Pi CLI 联动使用

如果你在本地终端直接运行 `pi`（进入 `/home/antigravity/pi-scilab` 目录）：
- `.pi/extensions/` 下的 4 个扩展会自动被 Pi 发现并加载；
- 在 Pi 对话中输入 `/mode lit`、`/mode idea`、`/mode exp`、`/mode paper` 可按研究阶段动态切换工具集；
- 输入 `/skill:lit-deep-survey` 或 `/wecom-push` 可直接调用组内共享的科研 SOP 与企业微信推送。

## 企业微信配置（可选）

支持两种接入方式（在 Web 端「企业微信 CLI 与同门协同」页或通过环境变量配置）：
1. **官方 `@wecom/cli`**：`npm install -g @wecom/cli && wecom-cli auth init`，并在页面勾选优先调用 `@wecom/cli`（或设置 `WECOM_CLI_ENABLED=true`）。
2. **群机器人 Webhook**：设置 `WECOM_WEBHOOK_URL="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."`。
3. 未配置真实凭证时，系统自动写入 `wecom_outbox` 并渲染标准企业微信 Markdown 预览流，便于组会演示与联调。
