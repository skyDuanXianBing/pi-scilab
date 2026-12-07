---
name: paper-story-review
description: 顶会/顶刊论文 Story 设计、骨架搭建、真实数据绑定写作及多视角模拟审稿 SOP。
---

# 论文 Story 与模拟审稿 SOP (#31-#38)

1. **先 Story 与骨架，后写正文 (#32, #33)**：
   - 先明确 3 件事：现有 SOTA 在什么具体场景失灵？为什么你的机制能从根本上解决？哪 2 张核心图和 1 张主表足以证明？
2. **真实证据强绑定 (#31)**：
   - 写作时严禁凭空编造引用或对比数字！所有 Baseline 数据与 BibTeX 必须从 `kb_search` 已归档的综述矩阵和实验日志中引用。
3. **三视角审稿人挑刺与错别字核查 (#35, #37)**：
   - 初稿完成后，在 `/mode paper` 下调用 `spawn_research_subagent(role="peer-reviewer", task=...)` 从 **新颖性、实验公平性、写作清晰度** 挑刺，并配合 `codespell` / `chktex` 检查拼写与 LaTeX 符号一致性。
