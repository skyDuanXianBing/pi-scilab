---
name: idea-novelty-check
description: 课题组创新点查重与破局 SOP：通过独立毒舌查重 Subagent 检索对比已有顶会工作，防止撞车并提炼差异化机制。
---

# 创新点提出与新颖性查重 SOP (#14-#16)

1. **先切换至 `/mode idea`**：屏蔽无关写文件工具，聚焦文献查重与对比。
2. **强制红蓝对抗查重 (#14)**：
   - 禁止在提出 Idea 的同一思路里自我夸奖！必须调用 `spawn_research_subagent(role="novelty-critic", task=...)`，把你的核心机制拆解成 3 个检索关键词，对标 OpenAlex / arXiv 近两年相似工作。
3. **差异化破局检查清单 (#15, #16)**：
   - **机制级差异**：如果不换更强 Backbone，你的结构改动本身是否成立？
   - **跨领域迁移**：参考方法分类表，寻找相邻子方向（如 State-Space / Verifiable RL / Call-Graph RAG）尚未解决的联合瓶颈。
   - **个人空间留痕**：未验证的 Idea 先调用 `kb_save(..., visibility="private")` 留在个人空间，跑通初步验证后再公开到看板。
