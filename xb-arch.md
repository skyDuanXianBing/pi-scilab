# xb-arch: Pi-SciLab 全自动科研智能体与课题组协同工作台交接总纲

> 本文档采用 **`xb-arch`** 结构化交接协议编写，完整保存了前序对话中课题组梳理的全部 41+ 项需求、已拍板的架构决策、已落地的一期源码清单，以及新对话接手后的演进路线图。任何新 AI 会话在读取本文档与 `AGENTS.md` 后，只需用户输入 **「OK，开始吧」** 即可无缝恢复上下文并继续开发。

---

## [xb-arch:meta] 项目背景与课题组画像

- **项目代号**: `Pi-SciLab`
- **专业与方向**: 软件工程专业研究生课题组（AI / 深度学习算法、代码智能体 AI4SE、长上下文高效架构与强化学习推理）
- **实验室规模与硬件现状**: 单一课题组实验室；实验以成员各自桌面主机上的 **RTX 3090 (24GB)** 为主，无多机集中调度集群，需要**单人可独立运行 + 课题组敏捷协同**。
- **办公与通讯工具链**: **企业微信（WeCom）**（重点对接官方 `@wecom/cli` 与群机器人 Webhook）。
- **底层智能体基座**: **`@earendil-works/pi-coding-agent` (`v1.8.0`)**。

---

## [xb-arch:requirements] 组会全量原始需求（41+ 项）与范围裁定

### A. 文献检索与分析（一期核心主干，已实现基础闭环）
1. **找论文（定期调研 + 闭源期刊）**: 覆盖 IEEE TPAMI / TSE / TNNLS、ACM TOSEM / TOIS、Pattern Recognition、Nature 系列等闭源期刊及 arXiv。
2. **论文之间的关联性**: 查找相似、相关、引文前驱/后续工作。
3. **来源分类评级**: CCF-A/B/C、SCI-Q1、顶会/预印本自动分级。
4. **论文的价值评估**: 综合来源级别、年均引用增速、是否开源代码、主题相关度给出透明评分（0–100）。
5. **以某篇论文为基础，查找相关技术分析**: 沿引用链与方法标签溯源演进。
6. **小方向的文献订阅**: 支持按子方向关键词、最低级别、是否含闭源期刊配置定时订阅。
7. **方法类分类**: 自动聚类归纳一批论文的技术范式。
8. **Survey**: 自动生成结构化综述 Markdown 报告。
9. **具体点，梳理学术进展**: 按时间线梳理问题瓶颈与方法演进。
10. **给定一批文献，自动整理数据集、性能、Baseline 之间的关系**: 输出 `Dataset × Metric × Code × Baseline` 对比矩阵。
11. **定期推送论文**: 巡检命中新文献后推送到企业微信群。
12. **总结内容 —— 记忆内容**: 所有精读卡、综述报告持久化写入自建知识库。
13. **读文献 —— 做文献调研**: 支持端到端文献调研工作流（二期需补充本地/Zotero PDF 全文精细解析）。

### B. 研究方向创新性（#14–#16）
14. **创新点的创新性检查**: 强制使用独立 `novelty-critic` Subagent 进行跨库检索对抗查重，禁止自嗨。
15. **创新点的提出**: 基于文献 Gap 图谱与跨领域方法迁移进行启发（后续结合 Pi `/fork` 分支脑暴）。
16. **还能有什么创新**: 围绕对比矩阵识别尚未联合解决的瓶颈。

### C. 数据分析（#17–#19，二/三期深化）
17. **数据分析能力**: 沙箱探索性统计分析脚本。
18. **数据集的管理**: 统一数据集版本与路径台账（避免重复存储）。
19. **数据分布**: 类别长尾、缺失值及训练集/测试集数据泄露排查。

### D. 实验全闭环（#20–#30，聚焦单机 RTX 3090 轻量可控，三期深化）
20. **代码复现难 —— 代码复现**: 核对论文公式超参与 GitHub 源码差异并隔离配环境。
21. **代码运行过程中动态看数据变化**: 实时解析训练 stdout/Loss 流。
22. **超参数、消融实验、优化器选择**: 单变量受控消融。
23. **实验计划** & **24. 跑前规划（资源/时间/值不值得跑）**: 设计 20-step 微基准预检门禁（先测单卡 3090 显存峰值与步速再决定是否跑全量）。
25. **实验时间长，意外中断后断点继续**: 统一 Checkpoint 与自动续跑信号捕获。
26. **实验记录 —— 自动出报表、画图**: 基于 `runs.jsonl` 记录每次 Commit + 指标变化并绘图。
27. **实验相似度与关联性**: 通过父实验 ID 构建实验血缘树。
28. **结果出来及时通知**: 跑完/OOM/NaN 立即触发企业微信通知。
29. **任务列表自动执行、动态调整计划** & **30. 实验不达标总结分析给出下一步建议**。

### E. 论文全流程（#31–#38，四期深化）
31. **写作** / **32. 设计故事** / **33. 论文大致框架**: 强绑定真实实验矩阵与 BibTeX，先定 Story 再写正文。
34. **润色** / **35. 审稿**（已内置 `peer-reviewer` 独立 Subagent） / **36. 投稿 Checklist** / **37. 审核错别字**（`chktex` + `codespell`）。
38. **辅助画架构图**: 输出可编辑 **Draw.io XML / TikZ / SVG** 代码并做视觉自检，避免纯生图乱码无法修改。

### F. 个性化、团队记忆、智能体通讯与看板（#39–#41，一期已落地底座）
39. **当前进度、笔记**: 个人工作区日常科研记录与看板流转。
40. **每个人的痕迹留下来、团队分享技能、个人记忆 → 全体智能**: 飞书/企微式双空间隔离（个人私密 `private` 默认不外泄，一键推荐公开至课题组公共库 `lab_public`）+ Git 共享 `.pi/skills/`。
41. **找团队的人帮忙 & 智能体间通讯**: 遇到卡点先查公共踩坑库，再按同门技能画像自动匹配人选并推送企微协助卡片。

### G. 已拍板明确【不纳入】的需求（范围边界）
- **不做多机 GPU 算力调度（#13 后半段算力调度）**: 成员各用自己主机上的 3090，不做 Slurm/多卡集群调度。
- **不做米家开机与服务器电源/IoT 硬件远控**: 保持轻量敏捷可控，不做物理电源控制。
- **企业微信接入 & GitHub 定期执行**: 保留；**Web 团队看板**: 已作为一期核心交付落地。

---

## [xb-arch:decisions] 五大核心架构决策（已拍板，勿推翻重问）

1. **为什么不用单一形式，而是 `1 常驻网关 + 4 种 Pi 原生机制` 协同？**
   - 参考 **OpenClaw**、`pi-autoresearch`、**AutoResearchClaw**、**EvoScientist** 与 **Orchestra Skills**：
   - **L1 常驻网关层（`src/server/daemon.ts`）**: 承接 Cron 定时文献巡检、REST API、团队看板与企业微信推送，避免关闭本地终端就停摆。
   - **L2 进程内 `Pi Extensions`（`.pi/extensions/*.ts`）**: 收敛为 4 个高内聚扩展，只放工具注册、阶段工具收敛（`/mode`）、与防失忆确定性压缩（`session_before_compact`）。
   - **L3 渐进式 `Pi Skills`（`.pi/skills/*/SKILL.md`）**: 70% 的科研方法论与审美规范写成纯 Markdown，全组 Git 共享且按需加载不撑爆 Prompt。
   - **L4 隔离 `Subagents`（`.pi/extensions/scilab-subagents.ts`）**: 独立内存会话隔离高噪文献抽取与独立审查（查重/审稿必须隔离上下文）。
   - **L5 自建可插拔知识库（`IKnowledgeBaseProvider`）**: 接口解耦，当前默认实现为零外部依赖的 `SqliteMarkdownKB`（Node 22 `node:sqlite` FTS5 + `data/kb/{personal,lab}/*.md`），以后团队自研新知识库系统时只需替换 1 个适配器类。
2. **闭源期刊免费合规覆盖策略**:
   - 由于共享出口 IP 下 OpenAlex 匿名额度易触发 429，系统已实现 **OpenAlex（支持 `OPENALEX_API_KEY`）+ Crossref（免 Key 覆盖 IEEE/ACM/Elsevier/Springer 闭源期刊）+ arXiv** 并发聚合与去重兜底。
3. **飞书/企微式隐私与共享双态模型**:
   - 所有文献收藏、笔记、看板卡片均带 `visibility: "private" | "lab_public"` 与 `ownerId`；个人私密内容跨成员与公共广场完全不可见，一键 `promoteVisibility` 即迁移 `.md` 文件并同步进入课题组公共空间。
4. **控制面与计算面分离**:
   - Pi 插件与服务端用 TypeScript/Node 22；后续单机 3090 实验脚本、PDF 解析（MinerU）与科研画图均封装为 Python CLI，由 Pi 通过工具调用 JSON 契约驱动。
5. **企业微信三模适配器（`WeComAdapter`）**:
   - 优先支持官方 `@wecom/cli`，其次支持群机器人 Webhook，无凭证时自动写入 `wecom_outbox` 表并在看板渲染预览流。

---

## [xb-arch:mvp-inventory] 当前已完成的一期代码资产（v0.1 已全部验证通过）

项目根目录：`pi-scilab/`

- **Pi 扩展与技能（已被 `DefaultResourceLoader` 实测无报错加载）**：
  - `.pi/extensions/scilab-lit.ts` -> `lit_search`, `lit_related`, `lit_subscribe_sync`, `lit_synthesize_matrix`
  - `.pi/extensions/scilab-workspace.ts` -> `kb_save`, `kb_search`, `kb_recommend_to_lab`, `kanban_move_or_create`, `team_ask_help`, `/mode` 命令, `session_before_compact`
  - `.pi/extensions/scilab-wecom.ts` -> `wecom_push_digest`, `/wecom-push` 命令
  - `.pi/extensions/scilab-subagents.ts` -> `spawn_research_subagent`
  - `.pi/skills/{lit-deep-survey,idea-novelty-check,exp-ablation-log,paper-story-review}/SKILL.md`
  - `.scilab/state.md`（确定性压缩状态快照）
- **核心引擎与服务端**：
  - `src/core/venue-ranking.ts`（CCF/SCI-Q1 映射与 5 维评分）
  - `src/core/lit-provider.ts`（OpenAlex + Crossref + arXiv 聚合检索与引文/相似图谱）
  - `src/core/kb-interface.ts` & `src/core/sqlite-md-kb.ts`（`IKnowledgeBaseProvider`、`SciLabStore` FTS5+MD 双存、`matchBestTeammate`）
  - `src/core/synthesis-engine.ts`（方法分类 + 时间线 + Baseline 对比矩阵 + Survey Markdown）
  - `src/core/pi-bridge.ts`（`@earendil-works/pi-coding-agent` SDK 桥接）
  - `src/core/seed-data.ts`（3 名成员、闭源/开源种子论文、订阅、双空间笔记、5 阶段看板）
  - `src/integrations/wecom.ts`（`@wecom/cli` + Webhook + Outbox）
  - `src/server/daemon.ts`（port `3456` REST API + 周期巡检调度 + 静态前端托管）
  - `src/cli/scilab-cli.ts`（`inspect-pi`, `search`, `synthesize`, `wecom-status`）
- **前端工作台与测试**：
  - `public/index.html`, `public/styles.css`, `public/app.js`
  - `tests/verify-e2e.ts`（已验证 `npm run typecheck` 与 `npm run test:e2e` 5 项全绿通过）

---

## [xb-arch:next-roadmap] 新对话接手与后续开发路线图

### 启动自检 SOP（新对话看到“OK，开始吧”立即执行）
1. 确认工作区中存在 `xb-arch.md`、`package.json` 与 `src/`；若用户上传了 `.zip`，先解压进入项目目录。
2. 执行 `npm install && npm run typecheck && npm run test:e2e` 验证 v0.1 基线完好。
3. 若检测到已连接 GitHub（`gh auth status`），主动询问或协助将当前仓库 `git push` 到用户指定的 GitHub 仓库（方便组内协作与 GitHub Actions 定期执行）。
4. 按以下 Milestone 顺序与用户确认优先级后立刻推进编码：

### Milestone 1：接入大模型 Key + 本地/Zotero 闭源 PDF 全文精读（完善 #1, #10, #13）✅ 已完成 (v0.2)
- ✅ 已实现 `src/core/llm-config.ts` 与 Web 设置向导（`GET/POST /api/settings/llm`, `POST /api/settings/llm/test`），支持 DeepSeek / OpenAI / Anthropic / Google / 本地 Ollama / 自定义 OpenAI 兼容网关与 `OPENALEX_API_KEY`，直接热注入 Pi 1.8 `ModelRuntime` 且密钥脱敏存储、提供 `.env` 一键导出。
- ✅ 已实现控制面/计算面分离的 `scripts/parse_pdf.py` + `src/core/pdf-pipeline.ts`（优先 MinerU → PyMuPDF → pypdf → 内置兜底）与 Zotero `.bib` 批量导入（`POST /api/papers/parse-pdf`, `POST /api/papers/import-zotero` 及 Pi 工具 `lit_parse_pdf`, `lit_import_zotero_bib`），支持将闭源期刊全文与实验表格还原为 Markdown、通过 `paper-extractor` Subagent 抽取精确数值指标并自动汇入 `Dataset × Metric × Baseline` 对比矩阵。

### Milestone 2：企业微信真机联调 + 真实账号权限（完善 #11, #40, #41）✅ 已完成 (v0.3)
- ✅ 已实现标准企业微信回调协议加解密（`SHA1` 验签 + `AES-256-CBC` PKCS#7 解密，零外部依赖）与双向 `@机器人` 指令路由器（`src/integrations/wecom-inbound.ts`：`GET/POST /api/wecom/callback` + `POST /api/wecom/inbound`），支持群内 `@Pi-SciLab /mode lit`、`/kb`、`/help`、`/sub`、`/status`，并提供 Web 端交互式联调模拟器与 `.github/workflows/lit-radar-cron.yml` 定时巡检工作流。
- ✅ 已实现基于 Node 22 `scrypt` 密码哈希与持久化 `HttpOnly Cookie / Bearer Token` 会话的轻量成员登录鉴权（`src/core/auth.ts` + `/api/auth/{login,logout,register,change-password,me}`），彻底替代演示用下拉切换，严格拦截未登录（401）与跨成员伪造 `?memberId` 越权访问/公开私密空间（403）。

### Milestone 3：单机 RTX 3090 轻量实验闭环（完善 #17–#30）
- 借鉴 `pi-autoresearch`，新增 Python Runner + `exp_preflight`（20-step 显存/步速预检门禁）、断点自动续训封装、Loss 流实时推送至看板 Widget 与企微告警，以及基于 `runs.jsonl` 的自动 Matplotlib 消融报表生成。

### Milestone 4：论文 Story 工坊与架构图生成（完善 #31–#38）
- `/mode paper` 下实现与 `runs.jsonl` 和 Zotero `.bib` 的强引用校验；
- 新增可编辑 **Draw.io XML / TikZ** 生成器与错别字/格式扫描工具，完成“文献 → 创新点 → 单卡实验 → 写作投稿”全生命周期科研 Agent 闭环。
