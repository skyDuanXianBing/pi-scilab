import type { SciLabStore } from "./sqlite-md-kb.ts";
import { evaluatePaperValue } from "./venue-ranking.ts";
import { extractStructuredSignals, type PaperRecord } from "./lit-provider.ts";
import { WeComAdapter } from "../integrations/wecom.ts";

export async function seedLabDatabaseIfEmpty(store: SciLabStore): Promise<void> {
  if (store.listMembers().length > 0) {
    return;
  }

  // 1. Seed Lab Members
  store.upsertMember({
    id: "chen",
    name: "陈师兄",
    role: "研三 · 多模态与代码智能体组长",
    avatar: "陈",
    researchFocus: "Repository-level Code Agent, Long-Context Attention, AI4SE",
    skills: ["PyTorch 分布式训练", "FlashAttention 算子排查", "ICSE/FSE Story 设计", "SWE-bench 评测调优"]
  });

  store.upsertMember({
    id: "lin",
    name: "林同学",
    role: "研二 · 强化学习与推理优化",
    avatar: "林",
    researchFocus: "Agentic RL, GRPO / Verifiable Rewards, 推理加速",
    skills: ["GRPO/PPO 奖励建模", "vLLM 推理部署", "OpenAlex 引文分析", "LaTeX TikZ 架构图"]
  });

  store.upsertMember({
    id: "zhou",
    name: "周同学",
    role: "研一 · 高效大模型与文献雷达维护",
    avatar: "周",
    researchFocus: "Sparse Attention, 知识蒸馏, 闭源期刊调研",
    skills: ["Zotero/MinerU 文献解析", "LoRA 消融实验", "数据分布泄露排查", "企业微信自动化"]
  });

  // 2. Seed Representative Papers (Mix of Closed-Access IEEE/ACM Journals & Top Conferences + arXiv)
  const rawSeedPapers: Array<
    Omit<
      PaperRecord,
      "valueScore" | "valueBreakdown" | "ccfTier" | "methodTags" | "datasets" | "metrics" | "createdAt"
    > & { customMethods?: string[]; customDatasets?: string[]; customMetrics?: string[] }
  > = [
    {
      id: "seed_tpami_2025_sparse",
      externalId: "W440100101",
      doi: "10.1109/TPAMI.2025.310012",
      title: "Dynamic Block-Sparse Attention for Ultra-Long Context Multimodal Transformers",
      authors: ["Wei Zhang", "Hao Liu", "Y. Chen"],
      year: 2025,
      venue: "IEEE Transactions on Pattern Analysis and Machine Intelligence",
      isClosedAccess: true,
      pdfUrl: "https://ieeexplore.ieee.org/document/10890012",
      codeUrl: "https://github.com/lab-demo/block-sparse-vlm",
      citationCount: 89,
      abstract:
        "We propose a hardware-aware dynamic block-sparse attention mechanism for multimodal transformers across LongBench and MMMU benchmarks. Compared with FlashAttention-2 and StreamingLLM baselines, our method achieves 2.8x throughput speedup and higher accuracy while keeping memory under 24GB on single RTX 3090 GPUs.",
      referencedIds: ["W430000111"],
      relatedIds: ["seed_iclr_2025_mamba", "seed_neurips_2024_ring"],
      sourceProvider: "seed",
      visibility: "lab_public",
      ownerId: "chen",
      recommendedBy: "chen",
      recommendReason: "闭源顶刊 TPAMI 最新长上下文稀疏注意力基准，代码可直接跑在实验室 3090 上！"
    },
    {
      id: "seed_tse_2025_repograph",
      externalId: "W440100102",
      doi: "10.1109/TSE.2025.320445",
      title: "RepoGraph-Agent: Dependency-Guided Multi-Agent Program Repair on Enterprise Repositories",
      authors: ["Ming Xu", "S. Wang", "R. Patel"],
      year: 2025,
      venue: "IEEE Transactions on Software Engineering",
      isClosedAccess: true,
      pdfUrl: "https://ieeexplore.ieee.org/document/10920445",
      codeUrl: "https://github.com/se-ai/repograph-agent",
      citationCount: 64,
      abstract:
        "Autonomous software engineering agents struggle with cross-file symbol resolution. We present RepoGraph-Agent, combining call-graph retrieval-augmented generation (RAG) and iterative test verification on SWE-bench Verified and Defects4J. It improves Pass@1 Resolved% by 9.4% over AutoCodeRover and SWE-agent baselines.",
      referencedIds: [],
      relatedIds: ["seed_tosem_2024_repair"],
      sourceProvider: "seed",
      visibility: "lab_public",
      ownerId: "chen",
      recommendedBy: "chen",
      recommendReason: "软件工程 CCF-A 闭源顶刊 TSE 新文，与我们组的仓库级代码智能体方向高度契合。"
    },
    {
      id: "seed_tosem_2024_repair",
      externalId: "W438900201",
      doi: "10.1145/3654321",
      title: "Empirical Study on Test-Driven Iterative Code Repair with Tool-Using Language Models",
      authors: ["K. Tanaka", "J. Li"],
      year: 2024,
      venue: "ACM Transactions on Software Engineering and Methodology",
      isClosedAccess: true,
      pdfUrl: "https://dl.acm.org/doi/10.1145/3654321",
      codeUrl: null,
      citationCount: 112,
      abstract:
        "This TOSEM journal article investigates tool-augmented LLM bug localization and patch validation across Defects4J and SWE-bench. We analyze failure modes of multi-turn bash/grep loops and establish reproducible evaluation baselines for Pass@1 and F1 localization accuracy.",
      referencedIds: [],
      relatedIds: ["seed_tse_2025_repograph"],
      sourceProvider: "seed",
      visibility: "lab_public",
      ownerId: "lin",
      recommendedBy: "lin",
      recommendReason: "ACM TOSEM 必读实证分析，总结了 Code Agent 工具调用失败的 6 类根因。"
    },
    {
      id: "seed_iclr_2025_mamba",
      externalId: "W440200301",
      doi: "10.48550/arXiv.2411.09876",
      title: "Hybrid State-Space and Sparse Attention Routing for Long-Horizon Reasoning Agents",
      authors: ["A. Gupta", "Z. Zhou"],
      year: 2025,
      venue: "International Conference on Learning Representations",
      isClosedAccess: false,
      pdfUrl: "https://arxiv.org/abs/2411.09876",
      codeUrl: "https://github.com/agent-ssm/hybrid-ssm-router",
      citationCount: 73,
      abstract:
        "We unify selective state-space models (Mamba) with periodic sparse attention layers for long-horizon tool-use agents evaluated on LongBench, SWE-bench, and GSM8K. Experiments demonstrate strong accuracy and 3.1x lower latency compared to dense transformer baselines.",
      referencedIds: [],
      relatedIds: ["seed_tpami_2025_sparse"],
      sourceProvider: "seed",
      visibility: "lab_public",
      ownerId: "zhou",
      recommendedBy: "zhou",
      recommendReason: "ICLR 2025 开源全文+代码，Mamba 与稀疏注意力混合路由思路很适合借鉴。"
    },
    {
      id: "seed_neurips_2024_ring",
      externalId: "W439500401",
      doi: "10.48550/arXiv.2406.01234",
      title: "Verifiable Process Rewards for Autonomous Repository Debugging",
      authors: ["D. Kim", "L. Chen"],
      year: 2024,
      venue: "Neural Information Processing Systems",
      isClosedAccess: false,
      pdfUrl: "https://arxiv.org/abs/2406.01234",
      codeUrl: "https://github.com/rl-se/verifiable-debug",
      citationCount: 145,
      abstract:
        "We introduce execution-grounded verifiable process rewards using reinforcement learning (GRPO) for multi-step debugging on SWE-bench and HumanEval. Results show +11.2% Pass@1 over supervised fine-tuning and DPO baselines.",
      referencedIds: [],
      relatedIds: ["seed_tse_2025_repograph"],
      sourceProvider: "seed",
      visibility: "private",
      ownerId: "chen",
      recommendedBy: null,
      recommendReason: null
    }
  ];

  for (const raw of rawSeedPapers) {
    const signals = extractStructuredSignals(raw.title, raw.abstract);
    const evalRes = evaluatePaperValue(
      {
        title: raw.title,
        abstract: raw.abstract,
        venue: raw.venue,
        year: raw.year,
        citationCount: raw.citationCount,
        isClosedAccess: raw.isClosedAccess,
        codeUrl: raw.codeUrl
      },
      ["agent", "sparse attention", "code", "software engineering"]
    );
    store.savePaper({
      ...raw,
      ccfTier: evalRes.ccfTier,
      valueScore: evalRes.valueScore,
      valueBreakdown: evalRes.valueBreakdown,
      methodTags: raw.customMethods || signals.methodTags,
      datasets: raw.customDatasets || signals.datasets,
      metrics: raw.customMetrics || signals.metrics,
      createdAt: new Date().toISOString()
    });
  }

  // 3. Seed Literature Subscriptions (#6, #11)
  store.saveSubscription({
    id: "sub_ai4se_closed",
    name: "AI4SE & 代码智能体闭源顶刊追踪 (TSE/TOSEM/ICSE)",
    query: "autonomous code repair software engineering agent",
    includeClosedJournals: true,
    minTier: "CCF-B",
    cronExpr: "0 9 * * 1,4",
    wecomPush: true,
    ownerId: "chen",
    visibility: "lab_public",
    lastRunAt: new Date(Date.now() - 86400 * 1000).toISOString(),
    lastNewCount: 4
  });

  store.saveSubscription({
    id: "sub_efficient_attn",
    name: "高效长上下文与稀疏注意力 (TPAMI/ICLR/NeurIPS)",
    query: "sparse attention long context transformer",
    includeClosedJournals: true,
    minTier: "Any",
    cronExpr: "0 8 * * *",
    wecomPush: true,
    ownerId: "zhou",
    visibility: "lab_public",
    lastRunAt: new Date(Date.now() - 43200 * 1000).toISOString(),
    lastNewCount: 3
  });

  // 4. Seed Knowledge Base Entries (Personal Private vs Lab Public)
  await store.saveEntry({
    id: "kb_lab_survey_agentic_se",
    title: "课题组综述：仓库级代码智能体与依赖图检索进展 (2024-2025)",
    category: "synthesis_survey",
    contentMd: [
      "# 仓库级代码智能体与依赖图检索进展",
      "",
      "## 核心结论",
      "- **闭源顶刊聚焦工程可靠性**：IEEE TSE 2025 与 ACM TOSEM 2024 重点验证了多轮终端工具调用的鲁棒性与静态调用图（Call Graph）约束。",
      "- **评测统一规范**：全组统一采用 **SWE-bench Verified** 与 **Defects4J** 作为核心基准，报告 Pass@1 与平均 Token/耗时成本。",
      "",
      "## 推荐后续切入点",
      "1. 将轻量级 AST 符号图压缩进 Pi `before_agent_start` 上下文注入；",
      "2. 引入独立测试验证 Subagent 拦截假阳性补丁。"
    ].join("\n"),
    tags: ["AI4SE", "Code Agent", "TSE", "TOSEM", "组会分享"],
    relatedPaperIds: ["seed_tse_2025_repograph", "seed_tosem_2024_repair"],
    visibility: "lab_public",
    ownerId: "chen"
  });

  await store.saveEntry({
    id: "kb_lab_3090_flashattn_note",
    title: "踩坑沉淀：单卡 RTX 3090 变长序列 FlashAttention 梯度 NaN 排查笔记",
    category: "exp_log",
    contentMd: [
      "# RTX 3090 变长序列 FlashAttention NaN 排查",
      "",
      "## 现象",
      "在 `bf16` 混合精度下，当 batch 内样本全为 padding 或 `cu_seqlens` 出现重复索引时，反向传播梯度直接变 `NaN`。",
      "",
      "## 解决步骤",
      "1. 在送入 `flash_attn_varlen_func` 前断言 `(cu_seqlens[1:] - cu_seqlens[:-1] > 0).all()`；",
      "2. 学习率 warmup 前 100 step 采用线性放大并开启 `grad_clip=1.0`；",
      "3. 先用 `/mode exp` 的 20-step 微基准预检脚本验证显存与数值稳定性。"
    ].join("\n"),
    tags: ["RTX 3090", "FlashAttention", "NaN排查", "实验经验"],
    relatedPaperIds: ["seed_tpami_2025_sparse"],
    visibility: "lab_public",
    ownerId: "chen"
  });

  await store.saveEntry({
    id: "kb_priv_chen_idea_draft",
    title: "【私密草稿】跨仓库增量 AST + GRPO 奖励函数初步构想",
    category: "idea_note",
    contentMd: [
      "# 未公开 Idea 草稿（仅个人空间可见）",
      "",
      "- 核心假设：利用单元测试覆盖率增量作为稠密过程奖励，解决稀疏 Pass/Fail 导致的策略坍塌。",
      "- 待使用 `/mode idea` 的 `novelty-critic` Subagent 对标 NeurIPS 2024 Verifiable Rewards 做查重。"
    ].join("\n"),
    tags: ["未公开Idea", "GRPO", "私密笔记"],
    relatedPaperIds: ["seed_neurips_2024_ring"],
    visibility: "private",
    ownerId: "chen"
  });

  await store.saveEntry({
    id: "kb_priv_lin_reading",
    title: "【个人精读】vLLM Prefix Caching 在多轮 Agent 推理中的 KV 命中率测试",
    category: "lit_card",
    contentMd: [
      "# 个人精读笔记",
      "",
      "- 仅保存在个人知识库中，待实验整理出对比图表后再推荐到课题组公共广场。"
    ].join("\n"),
    tags: ["vLLM", "KV Cache", "个人笔记"],
    relatedPaperIds: ["seed_iclr_2025_mamba"],
    visibility: "private",
    ownerId: "lin"
  });

  // 5. Seed Kanban Tasks across all 5 Research Lifecycle Stages (both Private and Lab Public)
  const tasks: Array<Omit<Parameters<SciLabStore["upsertKanbanTask"]>[0], "updatedAt">> = [
    {
      id: "task_lit_1",
      title: "梳理近两年 IEEE TSE / ACM TOSEM 代码修复闭源顶刊基准",
      stage: "lit_review",
      priority: "P0",
      summary: "已通过 OpenAlex 拉取元数据与摘要，待周四组会输出 Dataset × Baseline 矩阵表。",
      ownerId: "zhou",
      visibility: "lab_public",
      linkedKbId: "kb_lab_survey_agentic_se",
      metricsBadge: "已入库 4 篇顶刊"
    },
    {
      id: "task_idea_1",
      title: "Block-Sparse Attention 与 Call-Graph RAG 融合可行性脑暴",
      stage: "ideation",
      priority: "P1",
      summary: "结合 TPAMI 2025 与 ICLR 2025 思路，已用查重 Subagent 初筛与现有工作差异点。",
      ownerId: "chen",
      visibility: "lab_public",
      linkedKbId: null,
      metricsBadge: "新颖度初评 86/100"
    },
    {
      id: "task_idea_priv",
      title: "【个人探索】单元测试覆盖率引导的 GRPO 过程奖励草稿",
      stage: "ideation",
      priority: "P0",
      summary: "个人私密课题探索中，验证完小样本消融再同步到课题组公共看板。",
      ownerId: "chen",
      visibility: "private",
      linkedKbId: "kb_priv_chen_idea_draft",
      metricsBadge: "仅自己可见"
    },
    {
      id: "task_exp_1",
      title: "单卡 3090 复现 RepoGraph-Agent (SWE-bench Lite 50题子集)",
      stage: "experiment",
      priority: "P0",
      summary: "跑通 20-step 预检，正在排查超长上下文下的 KV 显存峰值与变长 mask。",
      ownerId: "chen",
      visibility: "lab_public",
      linkedKbId: "kb_lab_3090_flashattn_note",
      metricsBadge: "Pass@1 38.0% (+4.2%)"
    },
    {
      id: "task_writing_1",
      title: "整理组会大综述 Survey 初稿及架构演进图",
      stage: "writing",
      priority: "P1",
      summary: "基于 4 篇代表论文生成了方法分类与对比表，正在补充局限性分析段落。",
      ownerId: "lin",
      visibility: "lab_public",
      linkedKbId: "kb_lab_survey_agentic_se",
      metricsBadge: "初稿 75%"
    },
    {
      id: "task_review_1",
      title: "FSE 短文初稿错别字检查与三视角审稿人对抗演练",
      stage: "review",
      priority: "P2",
      summary: "已完成 `paper-story-review` 技能检查，待核对 BibTeX 闭源期刊页码信息。",
      ownerId: "lin",
      visibility: "lab_public",
      linkedKbId: null,
      metricsBadge: "审稿模拟 6.5/10"
    }
  ];

  for (const t of tasks) {
    store.upsertKanbanTask(t);
  }

  // 6. Seed Teammate Help / A2A Collaboration Record (#41)
  store.saveHelpRequest({
    id: "help_demo_1",
    fromMemberId: "zhou",
    targetMemberId: "chen",
    topic: "单卡 3090 跑长序列微调时出现梯度 NaN 怎么快速定位？",
    contextSummary: "周同学在复现 TPAMI 2025 Block-Sparse Attention 时，batch=2 seq_len=16k 第三个 epoch 出现 NaN。",
    matchedSkill: "FlashAttention 算子排查 / PyTorch 分布式训练",
    status: "answered",
    agentReply:
      "已自动检索课题组知识库并关联【陈师兄】沉淀的笔记 `kb_lab_3090_flashattn_note`：请先检查 `cu_seqlens` 是否有空序列，并开启 `grad_clip=1.0`。已同步在企业微信群生成诊断卡片。",
    createdAt: new Date(Date.now() - 3600 * 1000).toISOString()
  });

  // 7. Seed Initial WeCom Outbox Card
  const wecom = new WeComAdapter(store);
  await wecom.pushMarkdown({
    title: "📚 Pi-SciLab 每日闭源/开源文献巡检简报",
    markdownBody: [
      "> 订阅主题：**AI4SE & 代码智能体闭源顶刊追踪**",
      "- 🏆 `[CCF-A · 闭源期刊]` **RepoGraph-Agent** (*IEEE TSE 2025*, 价值评分 `92/100`) — 含开源代码",
      "- 🏆 `[CCF-A · 闭源期刊]` **Dynamic Block-Sparse Attention** (*IEEE TPAMI 2025*, 价值评分 `94/100`)",
      "- ⚡ `[CCF-A · 开源全文]` **Hybrid State-Space & Sparse Attention** (*ICLR 2025*, 价值评分 `88/100`)",
      "",
      "👉 打开课题组看板查看 **Dataset × Baseline 对比矩阵** 并一键加入个人空间。"
    ].join("\n")
  });
}
