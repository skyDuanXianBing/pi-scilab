# Pi-SciLab 架构设计文档（软件工程实验室全自动科研 Agent 系统）

## 1. 设计总览：为什么以 Pi 为基座、五层协同而非“全塞进插件”？

参考目前成熟的开源科研 Agent 方案（**OpenClaw**、`pi-autoresearch`、**AutoResearchClaw**、**EvoScientist**、**ARIS / Orchestra Skills**），我们将实验室的 40 余项需求按**运行时生命周期**与**上下文成本**拆分为五个正交层次，以 `@earendil-works/pi-coding-agent`（v1.8.0）为统一内核：

| 层级 | 技术载体 | 负责解决的核心问题 | 对应核心机制 |
| :--- | :--- | :--- | :--- |
| **L1 常驻网关与看板层** | Node HTTP Daemon (`src/server/daemon.ts`) + Web UI (`public/`) | 解决终端关闭即停止的问题；承接定时巡检、团队看板、企业微信消息总线 | 后台 Cron 调度 + REST API + `createAgentSession()` |
| **L2 核心原语插件层** | 4 个进程内 `.pi/extensions/*.ts` | 挂载原子工具、拦截危险操作、切换阶段工具集、确定性压缩防失忆 | `pi.registerTool()` / `/mode` / `pi.setActiveTools()` / `session_before_compact` |
| **L3 科研方法论技能层** | `.pi/skills/*/SKILL.md`（纯 Markdown SOP） | 沉淀期刊评级、查重、3090 消融、Story 审稿套路，按需加载不撑爆上下文 | `DefaultResourceLoader` 渐进式披露，Git 全员共享 |
| **L4 隔离 Subagent 层** | `.pi/extensions/scilab-subagents.ts` (`SessionManager.inMemory()`) | 高噪并发文献抽取 + 红蓝对抗独立评审（严禁提案者自己审自己） | 独立上下文子会话：`paper-extractor` / `novelty-critic` / `peer-reviewer` |
| **L5 自建双空间知识库** | `IKnowledgeBaseProvider` + `SqliteMarkdownKB` | 兼顾**个人私密探索**与**课题组公共推荐**（类飞书/企微），同时留好接口方便未来替换自建知识库 | `node:sqlite` (FTS5) + `data/kb/{personal,lab}/*.md` |

---

## 2. 一期全流程闭环能力（已实现并可跑通）

### 2.1 文献检索、闭源期刊覆盖与小方向订阅（#1–#6, #11）
- **闭源期刊解法 (`src/core/lit-provider.ts`)**：通过 **OpenAlex API** 拉取 *IEEE TPAMI*、*IEEE TSE*、*ACM TOSEM*、*Pattern Recognition*、*Nature Machine Intelligence* 等闭源期刊的完整元数据、DOI、引用图谱与倒排索引还原摘要（明确标注 `闭源期刊 · 元数据+摘要`），并结合 **arXiv API** 补充最新开源预印本。
- **来源分级与价值评估 (`src/core/venue-ranking.ts`)**：内置 CCF-A/B/C 与 SCI-Q1 映射表，结合引用年均增速、开源代码链接与主题相关性计算 `0–100` 透明价值评分。
- **关联脉络溯源 (#2, #5)**：基于 OpenAlex `referenced_works` / `related_works` 与本地语义标签，构建同源基线、相似路线与后续演进图谱。
- **定期巡检推送 (#6, #11)**：支持配置子方向订阅关键词、最低 CCF 级别与 Cron 周期，守护进程自动去重入库并推送企业微信简报。

### 2.2 深度文献整理与 Baseline 对比矩阵（#7–#10, #12–#13）
- 选中多篇文献后，`src/core/synthesis-engine.ts` 自动生成：
  1. **方法流派分类（Method Taxonomy）**
  2. **按年份排列的技术演进时间线（Timeline）**
  3. **数据集 × 评测指标 × 代码状态 × Baseline 定位 对比矩阵**
  4. **Survey 综述与待突破 Gap 启发**，自动持久化落盘到自建 Markdown 知识库并同步 FTS5 全文索引。
- 当环境配置有大模型 API Key 时自动调用 `createAgentSession()` 深化分析；未配置密钥时无缝退化为离线确定性结构化引擎，保证全流程 100% 可用。

### 2.3 飞书/企微式“个人空间 + 课题组公共空间”双态架构（#39, #40）
- **个人私密模式 (`visibility = "private"`)**：未成熟 Idea 草稿、个人精读卡与私有看板任务默认完全隔离，其他同门及公共空间不可见。
- **一键推荐至课题组广场 (`visibility = "lab_public"`)**：当文献或实验笔记成熟后，一键推荐公开（支持附带推荐语），底层 Markdown 文件自动从 `data/kb/personal/<id>/` 迁移至 `data/kb/lab/`，并触发企业微信通知。

### 2.4 可插拔自建知识库接口（`IKnowledgeBaseProvider`）
`src/core/kb-interface.ts` 将所有检索、写入、可见性晋升与 Markdown 导出逻辑封装在标准接口中：
- 默认实现为零外置依赖的 `SqliteMarkdownKB`（SQLite FTS5 + Obsidian 兼容 YAML Markdown）。
- 未来团队自研独立知识库平台后，只需实现 `IKnowledgeBaseProvider` 的 5 个方法并在 `src/server/daemon.ts` 替换实例，Agent 插件与 Web 看板无需任何改动。

### 2.5 企业微信 `@wecom/cli` 与同门协同（#41）
- `src/integrations/wecom.ts` 支持官方 `@wecom/cli`、群机器人 Webhook 与本地 Outbox 预览三模切换。
- 遇到科研或单卡 3090 报错卡点时，`team_ask_help` 先检索公共踩坑库，再按同门技能标签自动匹配最合适的人选，生成结构化求助卡片并推送企微 `@提醒`。

---

## 3. 敏捷演进路线（二期 / 三期自然扩展，不做冗余硬件调度）

> 根据组会决议，课题组以个人主机 RTX 3090 敏捷实验为主，**不引入重型多机算力调度与米家物联网控制**。

- **二期增强（创新性对抗 + 轻量单卡实验闭环）**：
  - 在 `/mode idea` 下结合 Pi 原生 `/fork` 会话分支探索不同创新路径，强绑定 `novelty-critic` Subagent 检索 OpenReview/arXiv 防止撞车。
  - 引入 `pi-autoresearch` 思路，在个人 3090 本地工作目录落地 `20-step 预检门禁 + runs.jsonl 单变量消融台账 + 断点自动续训信号捕获`。
- **三期增强（Story 驱动论文写作与图元生成）**：
  - `/mode paper` 下强校验正文数据必须引用 `runs.jsonl` 真实实验记录与已归档 BibTeX；
  - 架构图采用可编辑 **Draw.io XML / TikZ** 代码生成，避免纯位图文字乱码不可修改的痛点。
