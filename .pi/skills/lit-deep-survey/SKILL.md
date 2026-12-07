---
name: lit-deep-survey
description: 课题组深度文献调研与矩阵整理 SOP：覆盖闭源顶刊 (IEEE/ACM/Elsevier) 元数据抓取、CCF评级、方法分类、时间演进线及 Dataset-Metric-Baseline 对比矩阵输出。
---

# 文献深度调研与综述整理 SOP (#1-#13)

1. **多源检索（闭源期刊 + 预印本双覆盖）**：
   - 使用 `lit_search` 并设置 `includeClosedJournals: true`，优先通过 OpenAlex 获取 IEEE TPAMI / TSE / TNNLS、ACM TOSEM / TOIS、Pattern Recognition 等闭源期刊的标题、DOI、引用关系与还原摘要，同时抓取 arXiv 最新工作。
2. **关联性扩展与技术溯源 (#2, #5)**：
   - 选定 1-2 篇高分种子论文后，调用 `lit_related` 拉取同源前驱 Baseline 与后续改进论文。
3. **并行抽取与对比矩阵固化 (#7, #8, #9, #10)**：
   - 严禁靠记忆编造论文指标！选中 3-8 篇核心文献调用 `lit_synthesize_matrix`，生成：
     - 方法流派分类树；
     - 按年份排列的技术演进脉络；
     - `数据集 × 评测指标 × 代码开源状态 × Baseline 定位` 结构化对比表。
4. **知识沉淀与团队推荐 (#12, #40)**：
   - 报告默认保存在个人空间，自检无误后通过 `kb_recommend_to_lab` 推荐到课题组公共广场，并用 `wecom_push_digest` 推送给组会同学。
