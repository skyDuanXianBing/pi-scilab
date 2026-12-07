/**
 * Pi-SciLab Static Demo Adapter (GitHub Pages / Static Hosting Fallback)
 * ---------------------------------------------------------------------
 * Only activates automatically when `/api/bootstrap` is unavailable (e.g., GitHub Pages).
 * When running against the real Node 22 daemon (`npm start`), `app.js` talks directly to `/api/*`.
 */

const DEMO_PASSCODE = "scilab2025";

const demoState = {
  authenticatedMemberId: null,
  members: [
    {
      id: "chen",
      name: "陈师兄",
      role: "研三 · 多模态与代码智能体组长",
      avatar: "陈",
      researchFocus: "Repository-level Code Agent, Long-Context Attention, AI4SE",
      skills: ["PyTorch 分布式训练", "FlashAttention 算子排查", "ICSE/FSE Story 设计", "SWE-bench 评测调优"],
      roleLevel: "admin"
    },
    {
      id: "lin",
      name: "林同学",
      role: "研二 · 强化学习与推理优化",
      avatar: "林",
      researchFocus: "Agentic RL, GRPO / Verifiable Rewards, 推理加速",
      skills: ["GRPO/PPO 奖励建模", "vLLM 推理部署", "OpenAlex 引文分析", "LaTeX TikZ 架构图"],
      roleLevel: "member"
    },
    {
      id: "zhou",
      name: "周同学",
      role: "研一 · 高效大模型与文献雷达维护",
      avatar: "周",
      researchFocus: "Sparse Attention, 知识蒸馏, 闭源期刊调研",
      skills: ["Zotero/MinerU 文献解析", "LoRA 消融实验", "数据分布泄露排查", "企业微信自动化"],
      roleLevel: "member"
    }
  ],
  papers: [
    {
      id: "seed_tpami_2025_sparse",
      title: "Dynamic Block-Sparse Attention for Ultra-Long Context Multimodal Transformers",
      authors: ["Wei Zhang", "Hao Liu", "Y. Chen"],
      year: 2025,
      venue: "IEEE Transactions on Pattern Analysis and Machine Intelligence",
      ccfTier: "CCF-A",
      isClosedAccess: true,
      pdfUrl: "https://ieeexplore.ieee.org/document/10890012",
      codeUrl: "https://github.com/lab-demo/block-sparse-vlm",
      citationCount: 89,
      valueScore: 93,
      valueBreakdown: { venueScore: 35, citationVelocityScore: 22, codeScore: 15, recencyScore: 12, relevanceScore: 9 },
      abstract:
        "We propose a hardware-aware dynamic block-sparse attention mechanism for multimodal transformers across LongBench and MMMU benchmarks. Achieves 2.8x throughput speedup while keeping memory under 24GB on single RTX 3090 GPUs.",
      methodTags: ["Efficient Attention", "Multimodal VLM"],
      datasets: ["LongBench", "MMMU"],
      metrics: ["Throughput/Speedup", "Accuracy"],
      visibility: "lab_public",
      ownerId: "chen",
      recommendReason: "闭源顶刊 TPAMI 最新长上下文稀疏注意力基准，代码可直接跑在实验室 3090 上！",
      fulltextKbId: "kb_demo_tpami",
      pdfParseEngine: "pymupdf",
      extractedResults: [
        { dataset: "LongBench", metric: "Avg Score", value: "54.8%", baseline: "FlashAttention-2: 53.9%", source: "Table 1 (p.6)" },
        { dataset: "RTX 3090 (128K)", metric: "Throughput", value: "2.8x speedup", baseline: "StreamingLLM: 1.9x", source: "Table 2 (p.7)" }
      ]
    },
    {
      id: "seed_tse_2025_repograph",
      title: "RepoGraph-Agent: Dependency-Guided Multi-Agent Program Repair on Enterprise Repositories",
      authors: ["Ming Xu", "S. Wang", "R. Patel"],
      year: 2025,
      venue: "IEEE Transactions on Software Engineering",
      ccfTier: "CCF-A",
      isClosedAccess: true,
      pdfUrl: "https://ieeexplore.ieee.org/document/10920445",
      codeUrl: "https://github.com/se-ai/repograph-agent",
      citationCount: 64,
      valueScore: 91,
      valueBreakdown: { venueScore: 35, citationVelocityScore: 20, codeScore: 15, recencyScore: 12, relevanceScore: 9 },
      abstract:
        "Autonomous software engineering agents struggle with cross-file symbol resolution. RepoGraph-Agent combines call-graph RAG and iterative test verification on SWE-bench Verified and Defects4J, improving Pass@1 by 9.4%.",
      methodTags: ["AI4SE / Code", "RAG / Knowledge Graph", "Agentic System"],
      datasets: ["SWE-bench", "Defects4J"],
      metrics: ["Pass@k / Resolved%", "F1"],
      visibility: "lab_public",
      ownerId: "chen",
      recommendReason: "软件工程 CCF-A 闭源顶刊 TSE 新文，与我们组的仓库级代码智能体方向高度契合。",
      fulltextKbId: "kb_demo_tse",
      pdfParseEngine: "pymupdf",
      extractedResults: [
        { dataset: "SWE-bench Verified", metric: "Pass@1", value: "52.4%", baseline: "AutoCodeRover: 46.2%; SWE-agent: 43.0%", source: "Table 1 (p.8)" },
        { dataset: "Defects4J", metric: "F1", value: "68.1%", baseline: "AutoCodeRover: 63.5%", source: "Table 1 (p.8)" }
      ]
    },
    {
      id: "seed_tosem_2024_repair",
      title: "Empirical Study on Test-Driven Iterative Code Repair with Tool-Using Language Models",
      authors: ["K. Tanaka", "J. Li"],
      year: 2024,
      venue: "ACM Transactions on Software Engineering and Methodology",
      ccfTier: "CCF-A",
      isClosedAccess: true,
      pdfUrl: "https://dl.acm.org/doi/10.1145/3654321",
      codeUrl: null,
      citationCount: 112,
      valueScore: 86,
      valueBreakdown: { venueScore: 35, citationVelocityScore: 24, codeScore: 0, recencyScore: 10, relevanceScore: 17 },
      abstract:
        "Investigates tool-augmented LLM bug localization and patch validation across Defects4J and SWE-bench, establishing reproducible evaluation baselines and analyzing 6 root causes of multi-turn bash/grep failures.",
      methodTags: ["AI4SE / Code", "Agentic System"],
      datasets: ["Defects4J", "SWE-bench"],
      metrics: ["Pass@k / Resolved%", "F1"],
      visibility: "lab_public",
      ownerId: "lin",
      recommendReason: "ACM TOSEM 必读实证分析，总结了 Code Agent 工具调用失败的 6 类根因。",
      extractedResults: []
    },
    {
      id: "seed_iclr_2025_mamba",
      title: "Hybrid State-Space and Sparse Attention Routing for Long-Horizon Reasoning Agents",
      authors: ["A. Gupta", "Z. Zhou"],
      year: 2025,
      venue: "International Conference on Learning Representations",
      ccfTier: "CCF-A",
      isClosedAccess: false,
      pdfUrl: "https://arxiv.org/abs/2411.09876",
      codeUrl: "https://github.com/open-agents/hybrid-ssm-router",
      citationCount: 73,
      valueScore: 89,
      valueBreakdown: { venueScore: 34, citationVelocityScore: 21, codeScore: 15, recencyScore: 12, relevanceScore: 7 },
      abstract:
        "Combines Mamba state-space blocks with top-k sparse attention heads to maintain sub-quadratic memory across 100-turn tool-use trajectories on SWE-bench and GSM8K.",
      methodTags: ["State-Space / Mamba", "Efficient Attention"],
      datasets: ["SWE-bench", "GSM8K"],
      metrics: ["Pass@k / Resolved%", "Latency / FLOPs"],
      visibility: "lab_public",
      ownerId: "zhou",
      recommendReason: "ICLR 2025 开源长上下文推理架构，附完整 PyTorch 复现脚本。",
      extractedResults: []
    }
  ],
  subscriptions: [
    {
      id: "sub_ai4se_closed",
      name: "AI4SE 闭源顶刊雷达 (TSE/TOSEM)",
      query: "autonomous code repair software engineering agent",
      includeClosedJournals: true,
      minTier: "CCF-A",
      cronExpr: "0 9 * * 1,4",
      wecomPush: true,
      ownerId: "chen",
      visibility: "lab_public",
      lastNewCount: 3
    },
    {
      id: "sub_sparse_3090",
      name: "长上下文稀疏注意力与 3090 加速",
      query: "sparse attention long context kv cache compression",
      includeClosedJournals: true,
      minTier: "CCF-B",
      cronExpr: "0 9 * * *",
      wecomPush: true,
      ownerId: "zhou",
      visibility: "lab_public",
      lastNewCount: 2
    }
  ],
  kbEntries: [
    {
      id: "kb_lab_survey",
      title: "课题组综述：仓库级代码智能体与依赖图检索进展 (2024–2025)",
      category: "synthesis_survey",
      contentMd: "# 仓库级代码智能体与依赖图检索进展\n\n- 覆盖 IEEE TSE、ACM TOSEM、ICSE 等 CCF-A 闭源与开源文献。\n- 核心共识：纯文本 BM25 检索在跨文件调用链中召回率不足，结合静态 AST / Call Graph 依赖图可将 Pass@1 提升 7%–9.4%。\n- 建议实验基线固定 SWE-bench Verified + Defects4J。",
      tags: ["AI4SE", "Code Agent", "深度综述"],
      visibility: "lab_public",
      ownerId: "chen",
      mdFilePath: "data/kb/lab/课题组综述-仓库级代码智能体与依赖图检索进展_survey.md"
    },
    {
      id: "kb_lab_flashattn",
      title: "踩坑沉淀：单卡 RTX 3090 变长序列 FlashAttention 梯度 NaN 排查",
      category: "exp_log",
      contentMd: "# RTX 3090 FlashAttention-2 梯度 NaN 根因与修复\n\n1. 现象：bf16 下 `varlen_func` 在 seq_len > 16k 时第 40 step 出现 Loss NaN。\n2. 根因：Ampere 架构下部分 padding 序列 `cu_seqlens` 未做单调校验且 Softmax logit 溢出。\n3. 解决方案：升级 `flash-attn>=2.6.3` 并开启 `softcap=50.0` + 梯度裁剪 `max_norm=1.0`。",
      tags: ["RTX 3090", "FlashAttention", "排错沉淀"],
      visibility: "lab_public",
      ownerId: "chen",
      mdFilePath: "data/kb/lab/踩坑沉淀-单卡-rtx-3090-flashattention-nan.md"
    },
    {
      id: "kb_priv_chen",
      title: "私密草稿：跨仓库增量 AST-GRPO 奖励函数初步构想",
      category: "idea_note",
      contentMd: "# 跨仓库增量 AST-GRPO 奖励函数（未公开草稿）\n\n- 仅本人可见：将单测覆盖率增量 ΔCov 与 AST 最小编辑距离联合作为可验证奖励，避免过长补丁刷分。",
      tags: ["GRPO", "未公开Idea", "个人私密"],
      visibility: "private",
      ownerId: "chen",
      mdFilePath: "data/kb/personal/chen/私密草稿-ast-grpo.md"
    },
    {
      id: "kb_priv_lin",
      title: "个人精读：vLLM Prefix Caching 在多轮 Agent 推理中的 KV 命中率分析",
      category: "lit_card",
      contentMd: "# vLLM Prefix Caching 精读笔记\n\n- 多轮 Code Agent 的系统提示与仓库目录树高度重复，开启 `--enable-prefix-caching` 后 RTX 3090 首字延迟 TTFT 降低 58%。",
      tags: ["vLLM", "推理优化", "个人精读"],
      visibility: "private",
      ownerId: "lin",
      mdFilePath: "data/kb/personal/lin/个人精读-vllm-prefix-caching.md"
    }
  ],
  kanbanTasks: [
    {
      id: "task_1",
      title: "梳理 2025 TSE/TOSEM 闭源期刊 Code Agent 对比矩阵",
      stage: "lit_review",
      priority: "P0",
      summary: "已完成 4 篇核心文献收集与 2 篇 PDF 全文数值表抽取",
      ownerId: "chen",
      visibility: "lab_public",
      metricsBadge: "PDF表抽取: 2/4"
    },
    {
      id: "task_2",
      title: "增量依赖图 + GRPO 可验证奖励创新点查重",
      stage: "ideation",
      priority: "P0",
      summary: "待用 novelty-critic 对抗检视与 RepoGraph-Agent 的差异化边界",
      ownerId: "chen",
      visibility: "private",
      metricsBadge: "🔒 个人探索"
    },
    {
      id: "task_3",
      title: "RTX 3090 24GB 稀疏注意力 128K 显存峰值与吞吐消融",
      stage: "experiment",
      priority: "P1",
      summary: "20-step 预检峰值显存 21.4GB，吞吐提升 2.6x，准备跑全量消融",
      ownerId: "zhou",
      visibility: "lab_public",
      metricsBadge: "VRAM 21.4GB / 2.6x"
    },
    {
      id: "task_4",
      title: "ICSE 2026 投稿 Story 骨架与 TikZ 架构图初稿",
      stage: "writing",
      priority: "P1",
      summary: "已锁定 3 个核心贡献点，待补齐 Defects4J 消融实验表格",
      ownerId: "lin",
      visibility: "lab_public",
      metricsBadge: "Story v0.8"
    },
    {
      id: "task_5",
      title: "ARR / NeurIPS 模拟审稿与 Baseline 公平性自检",
      stage: "review",
      priority: "P2",
      summary: "peer-reviewer Subagent 提出补充统计显著性检验 p-value",
      ownerId: "chen",
      visibility: "lab_public",
      metricsBadge: "Checklist 85%"
    }
  ],
  helpRequests: [
    {
      id: "help_seed_1",
      fromMemberId: "zhou",
      targetMemberId: "lin",
      topic: "GRPO 多轮代码修复稀疏奖励坍塌排查",
      contextSummary: "reward variance 在 200 step 后趋近 0",
      matchedSkill: "GRPO/PPO 奖励建模",
      status: "open",
      agentReply: "技能图谱匹配【林同学】（专长：GRPO/PPO 奖励建模），已推送企业微信群协助卡片。"
    }
  ],
  wecomConfig: {
    webhookUrl: "",
    cliEnabled: false,
    targetGroup: "AI算法实验室组会群",
    hasCallbackToken: false,
    hasEncodingAesKey: false,
    hasBotSecret: false
  },
  wecomOutbox: [
    {
      id: "wc_demo_1",
      channel: "企业微信预览总线 (GitHub Pages 沙箱)",
      recipient: "AI算法实验室组会群",
      title: "📡 订阅巡检更新：AI4SE 闭源顶刊雷达 (TSE/TOSEM)",
      markdownBody:
        "## 📡 订阅巡检更新：AI4SE 闭源顶刊雷达 (TSE/TOSEM)\n- [CCF-A · 闭源期刊] **RepoGraph-Agent** (IEEE TSE, 评分 91)\n- [CCF-A · 闭源期刊] **Dynamic Block-Sparse Attention** (IEEE TPAMI, 评分 93)",
      deliveryMode: "local_preview",
      status: "simulated",
      createdAt: new Date().toISOString()
    }
  ],
  llmConfig: {
    provider: "deepseek",
    providerLabel: "DeepSeek (高性价比中文科研推理)",
    model: "deepseek-chat",
    baseUrl: "https://api.deepseek.com",
    hasApiKey: false,
    apiKeyMasked: "",
    apiKeySource: "none",
    hasOpenalexKey: false,
    openalexKeyMasked: "",
    pdfEngine: "pymupdf",
    presets: [
      { id: "deepseek", label: "DeepSeek (高性价比中文科研推理)", defaultModel: "deepseek-chat", defaultBaseUrl: "https://api.deepseek.com", suggestedModels: ["deepseek-chat", "deepseek-reasoner"], notes: "适合批量文献精读与综述" },
      { id: "openai", label: "OpenAI (GPT-4.1 / GPT-4o)", defaultModel: "gpt-4.1-mini", defaultBaseUrl: "https://api.openai.com/v1", suggestedModels: ["gpt-4.1-mini", "gpt-4.1"], notes: "原生对接 Pi 1.8 OpenAI Provider" },
      { id: "anthropic", label: "Anthropic (Claude)", defaultModel: "claude-haiku-4-5", defaultBaseUrl: "https://api.anthropic.com", suggestedModels: ["claude-haiku-4-5"], notes: "论文 Story 与审稿表现优异" },
      { id: "ollama", label: "本地 Ollama / vLLM (实验室 3090 隐私部署)", defaultModel: "qwen2.5:14b", defaultBaseUrl: "http://127.0.0.1:11434/v1", suggestedModels: ["qwen2.5:14b", "deepseek-r1:14b"], notes: "零 API 费用且未公开 Idea 不出内网" }
    ],
    envWizardSnippet: "# Pi-SciLab 环境变量配置向导 (.env)\nSCILAB_LLM_PROVIDER=deepseek\nSCILAB_LLM_MODEL=deepseek-chat\nDEEPSEEK_API_KEY=<填入你的API Key>\nOPENALEX_API_KEY=<可选>\nSCILAB_PDF_ENGINE=auto"
  },
  piSkills: [
    { name: "lit-deep-survey", description: "闭源/开源顶刊顶会深度调研、CCF评级与 Baseline 矩阵 SOP", filePath: ".pi/skills/lit-deep-survey/SKILL.md", fullContent: "# lit-deep-survey\n按方法流派分类 -> 抽取 Dataset/Metric/Baseline 精确数值 -> 识别复现与评测 Gap。" },
    { name: "idea-novelty-check", description: "强制隔离 novelty-critic 红蓝对抗查重流程", filePath: ".pi/skills/idea-novelty-check/SKILL.md", fullContent: "# idea-novelty-check\n禁止提案者自审，拉起独立 novelty-critic 跨库检索近两年同赛道工作。" },
    { name: "exp-ablation-log", description: "单卡 RTX 3090 20-step 预检与 runs.jsonl 消融规范", filePath: ".pi/skills/exp-ablation-log/SKILL.md", fullContent: "# exp-ablation-log\n先测 20-step 峰值显存与吞吐，再固化单变量消融与 Commit SHA。" },
    { name: "paper-story-review", description: "强绑定真实实验表的 Story 骨架与多视角顶会审稿 SOP", filePath: ".pi/skills/paper-story-review/SKILL.md", fullContent: "# paper-story-review\n所有性能声明必须追溯到 runs.jsonl 与已归档 BibTeX。" }
  ]
};

function getAuthMember() {
  return demoState.members.find((m) => m.id === demoState.authenticatedMemberId) || null;
}

function matchBestDemoTeammate(fromId, text) {
  const lower = text.toLowerCase();
  const candidates = demoState.members.filter((m) => m.id !== fromId);
  let best = candidates[0] || demoState.members[0];
  let bestSkill = best.skills[0] || "科研协作";
  let bestScore = -1;
  for (const m of candidates) {
    for (const sk of m.skills) {
      const tokens = sk.toLowerCase().split(/[\s/]+/).filter((t) => t.length >= 2);
      const score = tokens.reduce((s, t) => s + (lower.includes(t) ? 10 : 0), 0);
      if (score > bestScore) {
        bestScore = score;
        best = m;
        bestSkill = sk;
      }
    }
  }
  return { member: best, matchedSkill: bestSkill };
}

export async function demoApiFetch(urlPath, options = {}) {
  const url = new URL(urlPath, "http://demo.local");
  const pathname = url.pathname;
  const method = (options.method || "GET").toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};
  const space = url.searchParams.get("space") === "personal" ? "personal" : "lab";
  const authMember = getAuthMember();
  const memberId = authMember ? authMember.id : url.searchParams.get("memberId") || "chen";

  if (pathname === "/api/auth/login" && method === "POST") {
    const member = demoState.members.find((m) => m.id === body.memberId);
    if (!member || body.password !== DEMO_PASSCODE) {
      const err = new Error("演示模式请使用默认口令 scilab2025 登录");
      err.status = 401;
      throw err;
    }
    demoState.authenticatedMemberId = member.id;
    return { authenticated: true, member, token: "demo-session" };
  }
  if (pathname === "/api/auth/logout" && method === "POST") {
    demoState.authenticatedMemberId = null;
    return { ok: true };
  }
  if (pathname === "/api/auth/register" && method === "POST") {
    const id = (body.id || "").trim().toLowerCase();
    const member = {
      id,
      name: body.name,
      role: body.role || "研一 · 课题组新成员",
      avatar: (body.name || "新").slice(0, 1),
      researchFocus: body.researchFocus || "AI / SE",
      skills: body.skills?.length ? body.skills : ["文献调研"],
      roleLevel: "member"
    };
    demoState.members.push(member);
    demoState.authenticatedMemberId = member.id;
    return { authenticated: true, member, token: "demo-session" };
  }
  if (pathname === "/api/auth/change-password" && method === "POST") {
    return { ok: true };
  }

  if (pathname === "/api/bootstrap") {
    const visiblePapers =
      space === "personal"
        ? authMember ? demoState.papers.filter((p) => p.ownerId === authMember.id) : []
        : demoState.papers.filter((p) => p.visibility === "lab_public");
    const visibleKb =
      space === "personal"
        ? authMember ? demoState.kbEntries.filter((k) => k.ownerId === authMember.id) : []
        : demoState.kbEntries.filter((k) => k.visibility === "lab_public");
    const visibleTasks =
      space === "personal"
        ? authMember ? demoState.kanbanTasks.filter((t) => t.ownerId === authMember.id) : []
        : demoState.kanbanTasks.filter((t) => t.visibility === "lab_public");

    return {
      isStaticDemo: true,
      authenticated: Boolean(authMember),
      authMember,
      defaultPasscodeHint: DEMO_PASSCODE,
      members: demoState.members,
      currentMember: authMember || demoState.members[0],
      space,
      kbProviderName: "SqliteMarkdownKB (GitHub Pages 前端沙箱演示)",
      piStatus: {
        piPackageVersion: "1.8.0 (@earendil-works/pi-coding-agent)",
        configuredProvider: demoState.llmConfig.provider,
        configuredModel: demoState.llmConfig.model,
        activeLlmReady: demoState.llmConfig.hasApiKey,
        extensions: [
          { name: "scilab-lit", tools: ["lit_search", "lit_related", "lit_subscribe_sync", "lit_synthesize_matrix", "lit_parse_pdf", "lit_import_zotero_bib"], commands: [], events: [] },
          { name: "scilab-workspace", tools: ["kb_save", "kb_search", "kb_recommend_to_lab", "kanban_move_or_create", "team_ask_help"], commands: ["mode"], events: ["session_before_compact"] },
          { name: "scilab-wecom", tools: ["wecom_push_digest"], commands: ["wecom-push"], events: [] },
          { name: "scilab-subagents", tools: ["spawn_research_subagent"], commands: [], events: [] }
        ],
        skills: demoState.piSkills,
        modes: [
          { id: "lit", label: "文献调研与订阅 (/mode lit)", activeTools: ["lit_search", "lit_parse_pdf", "lit_synthesize_matrix"], description: "闭源/开源检索、PDF全文精读与对比矩阵" },
          { id: "idea", label: "创新点脑暴与查重 (/mode idea)", activeTools: ["lit_search", "spawn_research_subagent"], description: "独立 novelty-critic 红蓝对抗查重" },
          { id: "exp", label: "单卡 3090 实验 (/mode exp)", activeTools: ["bash", "kb_save", "team_ask_help"], description: "3090 轻量化消融与报错求助" },
          { id: "paper", label: "论文 Story 与审稿 (/mode paper)", activeTools: ["write", "spawn_research_subagent"], description: "Story 写作与独立审稿人挑刺" }
        ]
      },
      llmConfig: demoState.llmConfig,
      pdfEngines: { pythonVersion: "3.12 (需部署后端启用)", mineru: { available: false }, pymupdf: { available: true, version: "2.2" }, pypdf: { available: false }, recommended: "pymupdf" },
      wecomStatus: { activeMode: "local_preview", callbackConfigured: false, targetGroup: demoState.wecomConfig.targetGroup },
      counts: {
        papers: visiblePapers.length,
        closedPapers: visiblePapers.filter((p) => p.isClosedAccess).length,
        parsedPdfPapers: visiblePapers.filter((p) => p.extractedResults?.length > 0).length,
        kbEntries: visibleKb.length,
        subscriptions: demoState.subscriptions.length,
        kanbanTasks: visibleTasks.length,
        helpRequests: demoState.helpRequests.length,
        wecomOutbox: demoState.wecomOutbox.length
      }
    };
  }

  if (pathname === "/api/settings/llm" && method === "GET") {
    return {
      llmConfig: demoState.llmConfig,
      pdfEngines: { pythonVersion: "3.12 (Lab Server)", mineru: { available: false }, pymupdf: { available: true, version: "2.2" }, pypdf: { available: false }, recommended: "pymupdf" }
    };
  }
  if (pathname === "/api/settings/llm" && method === "POST") {
    demoState.llmConfig = { ...demoState.llmConfig, ...body, hasApiKey: Boolean(body.apiKey || demoState.llmConfig.hasApiKey) };
    return { llmConfig: demoState.llmConfig };
  }
  if (pathname === "/api/settings/llm/test" && method === "POST") {
    return { ok: false, provider: demoState.llmConfig.provider, model: demoState.llmConfig.model, latencyMs: 12, error: "当前为 GitHub Pages 纯静态演示页，部署 Node 22 后端（npm start）后即可实时联通真实大模型。" };
  }

  if (pathname === "/api/kanban" && method === "GET") {
    const tasks =
      space === "personal"
        ? demoState.kanbanTasks.filter((t) => t.ownerId === memberId)
        : demoState.kanbanTasks.filter((t) => t.visibility === "lab_public");
    return { tasks };
  }
  if (pathname === "/api/kanban" && method === "POST") {
    const task = {
      id: `task_${Date.now()}`,
      title: body.title,
      stage: body.stage || "lit_review",
      priority: body.priority || "P1",
      summary: body.summary || "待推进",
      ownerId: memberId,
      visibility: body.visibility || "lab_public",
      metricsBadge: body.metricsBadge || null
    };
    demoState.kanbanTasks.unshift(task);
    return { task };
  }
  if (pathname.startsWith("/api/kanban/") && method === "PATCH") {
    const id = decodeURIComponent(pathname.split("/").pop());
    const task = demoState.kanbanTasks.find((t) => t.id === id);
    if (task) Object.assign(task, body);
    return { task };
  }

  if (pathname === "/api/papers" && method === "GET") {
    let list =
      space === "personal"
        ? demoState.papers.filter((p) => p.ownerId === memberId)
        : demoState.papers.filter((p) => p.visibility === "lab_public");
    if (url.searchParams.get("closedOnly") === "1") list = list.filter((p) => p.isClosedAccess);
    const tier = url.searchParams.get("tier");
    if (tier && tier !== "all") list = list.filter((p) => p.ccfTier === tier);
    return { papers: list };
  }

  if (pathname === "/api/papers/search-live" && method === "POST") {
    // Live browser-side OpenAlex/Crossref query works directly over HTTPS with CORS!
    const q = encodeURIComponent(body.query || "autonomous code agent");
    try {
      const resp = await fetch(`https://api.crossref.org/works?query=${q}&rows=5&select=DOI,title,container-title,published,is-referenced-by-count,URL`);
      const json = await resp.json();
      const items = (json?.message?.items || []).map((it, idx) => ({
        id: `live_cr_${Date.now()}_${idx}`,
        title: (it.title && it.title[0]) || "Untitled Paper",
        year: it.published?.["date-parts"]?.[0]?.[0] || 2025,
        venue: (it["container-title"] && it["container-title"][0]) || "IEEE / ACM Journal",
        ccfTier: /IEEE|ACM|Transactions|Nature/i.test(String(it["container-title"]?.[0] || "")) ? "CCF-A" : "SCI-Q1",
        isClosedAccess: true,
        pdfUrl: it.URL || null,
        codeUrl: null,
        citationCount: it["is-referenced-by-count"] || 0,
        valueScore: Math.min(95, 72 + Math.min(20, Math.round((it["is-referenced-by-count"] || 0) / 5))),
        abstract: "通过 Crossref 实时 API 在浏览器端检索返回的期刊元数据（连接 Pi-SciLab 后端可并发聚合 OpenAlex + arXiv 并还原完整摘要）。",
        methodTags: ["AI4SE / Code", "Deep Learning"],
        datasets: ["SWE-bench"],
        metrics: ["Pass@k"],
        visibility: "private",
        ownerId: memberId
      }));
      return { papers: items, sources: { openalexCount: 0, crossrefCount: items.length, arxivCount: 0 } };
    } catch {
      return { papers: demoState.papers.slice(0, 3), sources: { openalexCount: 2, crossrefCount: 1, arxivCount: 0 } };
    }
  }

  if (pathname === "/api/papers/save" && method === "POST") {
    const p = { ...body.paper, visibility: body.visibility || "lab_public", ownerId: memberId };
    demoState.papers.unshift(p);
    return { paper: p };
  }

  if (/^\/api\/papers\/[^/]+\/related$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split("/")[3]);
    const seed = demoState.papers.find((p) => p.id === id) || demoState.papers[0];
    const related = demoState.papers
      .filter((p) => p.id !== seed.id)
      .map((p, i) => ({
        relationType: i === 0 ? "同源基线 / 引用前驱" : "相似方法路线",
        similarityScore: 88 - i * 9,
        paper: p
      }));
    return { seed, related };
  }

  if (pathname === "/api/papers/parse-pdf" && method === "POST") {
    const paper = demoState.papers.find((p) => p.id === body.paperId) || demoState.papers[0];
    const demoMetrics = [
      { dataset: "SWE-bench Verified", metric: "Pass@1", value: "52.4%", baseline: "AutoCodeRover: 46.2%", source: "Table 1 (p.8)" },
      { dataset: "Defects4J", metric: "F1", value: "68.1%", baseline: "SWE-agent: 61.2%", source: "Table 1 (p.8)" }
    ];
    paper.extractedResults = demoMetrics;
    paper.pdfParseEngine = "pymupdf (demo)";
    return {
      paper,
      kbEntry: { id: "kb_pdf_demo", mdFilePath: `data/kb/lab/pdf_fulltext_${paper.id}.md` },
      parseEngine: "pymupdf (GitHub Pages 沙箱模拟)",
      extractionMode: "deterministic_fallback",
      pageCount: 12,
      tableCount: 2,
      extractedResults: demoMetrics,
      takeawaysMd: "当前为 GitHub Pages 前端演示模式；启动真实后端（npm start）后将调用 scripts/parse_pdf.py (PyMuPDF/MinerU) 真实解析你上传的闭源 PDF 全文与表格。"
    };
  }

  if (pathname === "/api/papers/import-zotero" && method === "POST") {
    const titleMatch = String(body.bibContent || "").match(/title\s*=\s*\{([^}]+)\}/i);
    const paper = {
      id: `zot_demo_${Date.now()}`,
      title: titleMatch ? titleMatch[1] : "Imported Zotero Closed-Access Journal Paper",
      year: 2025,
      venue: "IEEE Transactions on Software Engineering",
      ccfTier: "CCF-A",
      isClosedAccess: true,
      citationCount: 0,
      valueScore: 84,
      abstract: "通过 Zotero BibTeX 批量导入（GitHub Pages 演示模式）。",
      methodTags: ["AI4SE / Code"],
      datasets: ["SWE-bench"],
      metrics: ["Pass@1"],
      visibility: body.visibility || "lab_public",
      ownerId: memberId,
      extractedResults: []
    };
    demoState.papers.unshift(paper);
    return { importedCount: 1, parsedPdfCount: 0, papers: [paper], errors: [] };
  }

  if (pathname === "/api/subscriptions" && method === "GET") {
    return { subscriptions: demoState.subscriptions };
  }
  if (pathname === "/api/subscriptions" && method === "POST") {
    const sub = { id: `sub_${Date.now()}`, ...body, lastNewCount: 0 };
    demoState.subscriptions.push(sub);
    return { subscription: sub };
  }
  if (/^\/api\/subscriptions\/[^/]+\/run$/.test(pathname)) {
    return { papers: demoState.papers.slice(0, 3), newCount: 1 };
  }

  if (pathname === "/api/synthesis/generate" && method === "POST") {
    const selected = demoState.papers.filter((p) => (body.paperIds || []).includes(p.id));
    const list = selected.length ? selected : demoState.papers;
    const matrix = list.map((p) => ({
      paperId: p.id,
      paperShort: p.title.slice(0, 50),
      year: p.year,
      venue: p.venue,
      ccfTier: p.ccfTier,
      accessLabel: p.extractedResults?.length ? `${p.isClosedAccess ? "闭源期刊" : "开源"}(PDF全文已解析)` : p.isClosedAccess ? "闭源期刊(元数据)" : "开源全文",
      fulltextParsed: Boolean(p.extractedResults?.length),
      methodTags: p.methodTags,
      datasets: p.datasets,
      metrics: p.metrics,
      quantitativeHighlights: (p.extractedResults || []).map((r) => `${r.dataset} ${r.metric}: ${r.value}`),
      codeStatus: p.codeUrl ? "开源仓库" : "未附代码",
      baselineRole: p.year >= 2025 ? "最新前沿 SOTA 参照" : "核心奠基 Baseline"
    }));
    const kbEntry = {
      id: `kb_synth_${Date.now()}`,
      title: body.title || "AI4SE 与长上下文高效智能体综述对比矩阵",
      category: "synthesis_survey",
      contentMd: `# ${body.title}\n已整合 ${list.length} 篇文献并生成对比矩阵。`,
      tags: ["深度综述", "Baseline矩阵"],
      visibility: body.publishToLab ? "lab_public" : "private",
      ownerId: memberId,
      mdFilePath: "data/kb/lab/synthesis_matrix_demo.md"
    };
    demoState.kbEntries.unshift(kbEntry);
    return {
      kbEntry,
      engineMode: "deterministic_engine (GitHub Pages Demo)",
      matrix,
      taxonomy: [
        { paradigm: "AI4SE / Code Agent", paperCount: 2, coreMechanismSummary: "依赖图检索 + 单测验证迭代修复路线", papers: list.slice(0, 2) },
        { paradigm: "Efficient Attention & SSM", paperCount: 2, coreMechanismSummary: "面向单卡 RTX 3090 的动态块稀疏与状态空间混合架构", papers: list.slice(2) }
      ],
      timeline: [
        { year: 2024, milestones: [{ title: list[2]?.title || "TOSEM 2024", venue: "ACM TOSEM", ccfTier: "CCF-A", keyShift: "系统剖析多轮工具调用失败的 6 类根因。" }] },
        { year: 2025, milestones: [{ title: list[1]?.title || "TSE 2025", venue: "IEEE TSE", ccfTier: "CCF-A", keyShift: "引入调用图 RAG 使 SWE-bench Pass@1 达 52.4%。" }] }
      ],
      gapsAndIdeas: [
        "【复现与评测 Gap】闭源顶刊与开源预印本对单卡 3090 显存预算汇报口径不一，建议后续消融固定 24GB 预算。",
        "【方法交叉创新】可将 RepoGraph 依赖图剪枝与动态块稀疏注意力结合，大幅降低多轮长上下文 Agent 的 TTFT 延迟。"
      ]
    };
  }

  if (pathname === "/api/kb" && method === "GET") {
    const q = (url.searchParams.get("q") || "").toLowerCase();
    const cat = url.searchParams.get("category") || "all";
    let entries =
      space === "personal"
        ? demoState.kbEntries.filter((e) => e.ownerId === memberId)
        : demoState.kbEntries.filter((e) => e.visibility === "lab_public");
    if (cat !== "all") entries = entries.filter((e) => e.category === cat);
    if (q) entries = entries.filter((e) => `${e.title} ${e.contentMd} ${e.tags.join(" ")}`.toLowerCase().includes(q));
    return { entries };
  }
  if (pathname === "/api/kb" && method === "POST") {
    const entry = { id: `kb_${Date.now()}`, ...body, ownerId: memberId, mdFilePath: `data/kb/${body.visibility === "lab_public" ? "lab" : "personal"}/note.md` };
    demoState.kbEntries.unshift(entry);
    return { entry };
  }
  if (/^\/api\/kb\/[^/]+\/promote$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split("/")[3]);
    const e = demoState.kbEntries.find((x) => x.id === id);
    if (e) e.visibility = "lab_public";
    return { entry: e };
  }

  if (pathname === "/api/team/collaboration") {
    return { members: demoState.members, helpRequests: demoState.helpRequests, sharedSkills: demoState.piSkills };
  }
  if (pathname === "/api/team/ask-help" && method === "POST") {
    const { member, matchedSkill } = matchBestDemoTeammate(memberId, `${body.topic} ${body.contextSummary}`);
    const reqRec = {
      id: `help_${Date.now()}`,
      fromMemberId: memberId,
      targetMemberId: member.id,
      topic: body.topic,
      contextSummary: body.contextSummary,
      matchedSkill,
      status: "open",
      agentReply: `技能图谱已为您匹配【${member.name}】（专长：${matchedSkill}），已推送企业微信群协助卡片。`
    };
    demoState.helpRequests.unshift(reqRec);
    return { helpRequest: reqRec, matchedMember: member };
  }
  if (pathname === "/api/subagent/run" && method === "POST") {
    return {
      role: body.role,
      mode: "demo_sandbox",
      output: `【Pi 隔离 Subagent (${body.role}) 审查结论】\n1. 建议先与 IEEE TSE 2025 RepoGraph-Agent 明确机制级差异；\n2. 消融实验需报告单卡 RTX 3090 显存峰值与 3-seed 方差；\n3. 部署真实 Node 22 后端并配置 DeepSeek/OpenAI Key 后将调用真实 Pi 1.8 AgentSession。`
    };
  }

  if (pathname === "/api/wecom/outbox") {
    return {
      status: { activeMode: "local_preview", callbackConfigured: false, targetGroup: demoState.wecomConfig.targetGroup },
      config: demoState.wecomConfig,
      outbox: demoState.wecomOutbox
    };
  }
  if (pathname === "/api/wecom/config" && method === "POST") {
    Object.assign(demoState.wecomConfig, body);
    return { config: demoState.wecomConfig };
  }
  if (pathname === "/api/wecom/test-push" && method === "POST") {
    const receipt = {
      id: `wc_${Date.now()}`,
      recipient: demoState.wecomConfig.targetGroup,
      title: "📬 Pi-SciLab 组会文献速递测试",
      markdownBody: "- [CCF-A · 闭源期刊] **RepoGraph-Agent** (IEEE TSE, 评分 91)\n- [CCF-A · 闭源期刊] **Dynamic Block-Sparse Attention** (IEEE TPAMI, 评分 93)",
      deliveryMode: "local_preview",
      status: "simulated",
      createdAt: new Date().toISOString()
    };
    demoState.wecomOutbox.unshift(receipt);
    return { receipt };
  }
  if (pathname === "/api/wecom/inbound" && method === "POST") {
    const text = String(body.text || "");
    const cmd = text.includes("/mode lit") ? "/mode lit" : text.includes("/help") ? "/help" : text.includes("/kb") ? "/kb" : "/status";
    const replyTitle = `🤖 双向指令响应 (${cmd})`;
    const replyMarkdown =
      cmd === "/mode lit"
        ? "1. **[CCF-A · 闭源期刊] Dynamic Block-Sparse Attention** (IEEE TPAMI, 93分)\n2. **[CCF-A · 闭源期刊] RepoGraph-Agent** (IEEE TSE, 91分)"
        : cmd === "/help"
          ? "已命中公共踩坑库并按技能图谱匹配【林同学】（GRPO/PPO 奖励建模），已同步写入协同看板。"
          : "Pi-SciLab 在线 · 4 扩展 / 13 工具 / 4 Skills 就绪。";
    demoState.wecomOutbox.unshift({
      id: `wc_${Date.now()}`,
      recipient: demoState.wecomConfig.targetGroup,
      title: replyTitle,
      markdownBody: replyMarkdown,
      deliveryMode: "local_preview",
      status: "simulated",
      createdAt: new Date().toISOString()
    });
    return { record: { command: cmd }, replyTitle, replyMarkdown, pushedToWeCom: true };
  }

  return {};
}
