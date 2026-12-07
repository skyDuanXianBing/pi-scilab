import type { PaperRecord } from "./lit-provider.ts";
import type { KBEntry } from "./kb-interface.ts";
import type { SciLabStore } from "./sqlite-md-kb.ts";
import type { PiSciLabBridge } from "./pi-bridge.ts";

export interface MethodCluster {
  paradigm: string;
  paperCount: number;
  papers: Array<{ id: string; title: string; year: number; venue: string; valueScore: number }>;
  coreMechanismSummary: string;
}

export interface TimelineStep {
  year: number;
  milestones: Array<{
    paperId: string;
    title: string;
    venue: string;
    ccfTier: string;
    isClosedAccess: boolean;
    keyShift: string;
  }>;
}

export interface MatrixRow {
  paperId: string;
  paperShort: string;
  year: number;
  venue: string;
  ccfTier: string;
  accessLabel: string;
  fulltextParsed: boolean;
  methodTags: string[];
  datasets: string[];
  metrics: string[];
  quantitativeHighlights: string[];
  codeStatus: string;
  baselineRole: string;
  valueScore: number;
}

export interface SynthesisResult {
  kbEntry: KBEntry;
  focusTopic: string;
  paperCount: number;
  taxonomy: MethodCluster[];
  timeline: TimelineStep[];
  matrix: MatrixRow[];
  gapsAndIdeas: string[];
  markdownReport: string;
  engineMode: "pi_sdk" | "deterministic_engine";
}

function inferKeyShift(paper: PaperRecord): string {
  const abs = paper.abstract;
  const sentences = abs
    .split(/(?<=[.!?。！？])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25);
  const contributionSentence =
    sentences.find((s) =>
      /\b(propose|introduce|present|demonstrate|outperform|achieve|address|eliminate|提出|设计|解决)\b/i.test(s)
    ) || sentences[0];

  if (!contributionSentence) {
    return `聚焦 ${paper.methodTags.join(" / ")}，形成该子方向代表性方案。`;
  }
  return contributionSentence.length > 170
    ? `${contributionSentence.slice(0, 167)}...`
    : contributionSentence;
}

function inferBaselineRole(paper: PaperRecord, maxCitations: number): string {
  if (paper.citationCount >= Math.max(80, maxCitations * 0.6)) {
    return "核心奠基 / 必比强 Baseline";
  }
  if (paper.year >= new Date().getFullYear() - 1) {
    return "最新前沿 SOTA 参照";
  }
  if (paper.isClosedAccess && (paper.ccfTier === "CCF-A" || paper.ccfTier === "SCI-Q1")) {
    return "闭源权威期刊基准";
  }
  return "同赛道对照基线";
}

export async function generateDeepSynthesis(params: {
  store: SciLabStore;
  papers: PaperRecord[];
  title: string;
  focusTopic: string;
  ownerId: string;
  visibility: "private" | "lab_public";
  piBridge?: PiSciLabBridge;
}): Promise<SynthesisResult> {
  const { store, papers, title, focusTopic, ownerId, visibility, piBridge } = params;
  if (papers.length === 0) {
    throw new Error("至少需要选择 1 篇论文才能生成深度整理报告");
  }

  // 1. Method Taxonomy (#7)
  const clusterMap = new Map<string, PaperRecord[]>();
  for (const p of papers) {
    const primaryMethod = p.methodTags[0] || "Deep Learning";
    const list = clusterMap.get(primaryMethod) || [];
    list.push(p);
    clusterMap.set(primaryMethod, list);
  }

  const taxonomy: MethodCluster[] = Array.from(clusterMap.entries()).map(([paradigm, items]) => ({
    paradigm,
    paperCount: items.length,
    papers: items.map((i) => ({
      id: i.id,
      title: i.title,
      year: i.year,
      venue: i.venue,
      valueScore: i.valueScore
    })),
    coreMechanismSummary: `围绕 **${paradigm}** 路线共收录 ${items.length} 篇文献，覆盖数据集 ${
      Array.from(new Set(items.flatMap((i) => i.datasets))).slice(0, 4).join("、") || "通用基准"
    }，平均价值评分 ${Math.round(items.reduce((s, x) => s + x.valueScore, 0) / items.length)}/100。`
  }));

  // 2. Chronological Academic Evolution Timeline (#9)
  const years = Array.from(new Set(papers.map((p) => p.year))).sort((a, b) => a - b);
  const timeline: TimelineStep[] = years.map((yr) => ({
    year: yr,
    milestones: papers
      .filter((p) => p.year === yr)
      .sort((a, b) => b.valueScore - a.valueScore)
      .map((p) => ({
        paperId: p.id,
        title: p.title,
        venue: p.venue,
        ccfTier: p.ccfTier,
        isClosedAccess: p.isClosedAccess,
        keyShift: inferKeyShift(p)
      }))
  }));

  // 3. Dataset × Metric × Baseline Matrix (#10)
  const maxCitations = Math.max(...papers.map((p) => p.citationCount), 1);
  const matrix: MatrixRow[] = [...papers]
    .sort((a, b) => b.year - a.year || b.valueScore - a.valueScore)
    .map((p) => {
      const fulltextParsed = Boolean(p.fulltextKbId || (p.extractedResults && p.extractedResults.length > 0));
      const quantitativeHighlights = (p.extractedResults || [])
        .slice(0, 3)
        .map((r) => `${r.dataset} ${r.metric}: ${r.value}`);
      return {
        paperId: p.id,
        paperShort: p.title.length > 52 ? `${p.title.slice(0, 49)}...` : p.title,
        year: p.year,
        venue: p.venue,
        ccfTier: p.ccfTier,
        accessLabel: fulltextParsed
          ? `${p.isClosedAccess ? "闭源期刊" : "开源"}(PDF全文已解析)`
          : p.isClosedAccess
            ? "闭源期刊(元数据)"
            : "开源全文",
        fulltextParsed,
        methodTags: p.methodTags,
        datasets: p.datasets.length > 0 ? p.datasets : ["需精读原文补充"],
        metrics: p.metrics.length > 0 ? p.metrics : ["Acc / Loss"],
        quantitativeHighlights,
        codeStatus: p.codeUrl ? `开源 (${p.codeUrl.replace("https://github.com/", "")})` : "未附代码链接",
        baselineRole: inferBaselineRole(p, maxCitations),
        valueScore: p.valueScore
      };
    });

  // 4. Identify Research Gaps & Next-Step Innovation Seeds (#8, #14, #15)
  const allDatasets = Array.from(new Set(papers.flatMap((p) => p.datasets)));
  const closedCount = papers.filter((p) => p.isClosedAccess).length;
  const parsedPdfCount = matrix.filter((m) => m.fulltextParsed).length;
  const openCodeCount = papers.filter((p) => Boolean(p.codeUrl)).length;

  const gapsAndIdeas: string[] = [
    `【复现与可信度 Gap】当前批次 ${papers.length} 篇文献中仅 ${openCodeCount} 篇直接附带开源代码仓库，${closedCount} 篇来自闭源期刊（已完成 PDF 全文定量解析 ${parsedPdfCount} 篇；其余建议上传本地/Zotero PDF 补全精确实验表）。`,
    `【评测基准统一性 Gap】文献涉及数据集包括 ${
      allDatasets.length > 0 ? allDatasets.join(" / ") : "多类垂直数据集"
    }，不同论文对划分版本和计算开销指标（Latency / FLOPs）汇报不一致，建议后续消融表固定统一预算。`,
    `【方法交叉创新方向】可尝试将「${taxonomy[0]?.paradigm || "主流架构"}」与「${
      taxonomy[1]?.paradigm || "高效推理/检索增强"
    }」结合，针对长尾错误与边界场景设计可验证的轻量化改进。`
  ];

  // 5. Optional Pi SDK LLM enhancement if model credentials are present
  let llmSection = "";
  let engineMode: SynthesisResult["engineMode"] = "deterministic_engine";
  if (piBridge) {
    const promptPayload = [
      `请针对研究主题「${focusTopic}」，基于以下 ${papers.length} 篇论文摘要及 PDF 抽取的精确实验指标，用中文提炼 3 条深入的技术演进洞察和 2 条具体可落地的创新方向（保持客观，不要编造数值）：`,
      ...papers.map((p, idx) => {
        const quant = (p.extractedResults || [])
          .slice(0, 4)
          .map((r) => `${r.dataset}/${r.metric}=${r.value} (vs ${r.baseline})`)
          .join("; ");
        return `${idx + 1}. [${p.year}][${p.venue}/${p.ccfTier}] ${p.title}\n   方法标签: ${p.methodTags.join(", ")}${
          quant ? `\n   PDF实测数值: ${quant}` : ""
        }\n   摘要: ${p.abstract.slice(0, 350)}`;
      })
    ].join("\n\n");
    const subRes = await piBridge.runSubagentPrompt({
      role: "paper-extractor",
      prompt: promptPayload
    });
    if (subRes.mode === "pi_sdk") {
      engineMode = "pi_sdk";
      llmSection = `\n## 五、Pi 智能体深度研判补充\n\n${subRes.output}\n`;
    }
  }

  // 6. Render Complete Markdown Report (#8 Survey + #12 Memory)
  const mdLines: string[] = [
    `# ${title}`,
    "",
    `- **研究聚焦方向**：${focusTopic}`,
    `- **纳入文献数**：${papers.length} 篇（其中闭源期刊 ${closedCount} 篇，已解析 PDF 全文 ${parsedPdfCount} 篇，附开源代码 ${openCodeCount} 篇）`,
    `- **生成引擎**：${engineMode === "pi_sdk" ? "Pi 1.8 AgentSession 深度综合" : "SciLab 结构化综述引擎"}`,
    "",
    "## 一、方法流派分类（Method Taxonomy · #7）",
    "",
    ...taxonomy.map(
      (c) =>
        `### ${c.paradigm}（${c.paperCount} 篇）\n${c.coreMechanismSummary}\n` +
        c.papers.map((p) => `- [${p.year}] **${p.title}** (${p.venue}, 评分 ${p.valueScore})`).join("\n")
    ),
    "",
    "## 二、数据集 × 评估指标 × Baseline 对比矩阵（#10）",
    "",
    "| 文献 | 年份 | 来源 / 评级 | 访问属性 | 核心方法 | 数据集 | 关键指标 | PDF实测数值 | 代码状态 | Baseline 定位 |",
    "| :--- | :---: | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- |",
    ...matrix.map(
      (r) =>
        `| ${r.paperShort.replace(/\|/g, "/")} | ${r.year} | ${r.venue} (${r.ccfTier}) | ${r.accessLabel} | ${r.methodTags.join(", ")} | ${r.datasets.join(", ")} | ${r.metrics.join(", ")} | ${
          r.quantitativeHighlights.length > 0
            ? r.quantitativeHighlights.join("；").replace(/\|/g, "/")
            : "待上传PDF抽取"
        } | ${r.codeStatus} | ${r.baselineRole} |`
    ),
    "",
    "## 三、学术进展演进时间线（#9）",
    "",
    ...timeline.flatMap((t) => [
      `### ${t.year}`,
      ...t.milestones.map(
        (m) =>
          `- **${m.title}**（${m.venue} · ${m.ccfTier}${m.isClosedAccess ? " · 闭源期刊" : ""}）\n  - 核心推进：${m.keyShift}`
      )
    ]),
    "",
    "## 四、Survey 关键 Gap 与创新启发（#8, #14, #15）",
    "",
    ...gapsAndIdeas.map((g, i) => `${i + 1}. ${g}`),
    llmSection
  ];

  const markdownReport = mdLines.join("\n");
  const kbEntry = await store.saveEntry({
    title,
    category: "synthesis_survey",
    contentMd: markdownReport,
    tags: Array.from(new Set([focusTopic, "深度整理", "Baseline矩阵", ...taxonomy.map((t) => t.paradigm)])),
    relatedPaperIds: papers.map((p) => p.id),
    visibility,
    ownerId
  });

  return {
    kbEntry,
    focusTopic,
    paperCount: papers.length,
    taxonomy,
    timeline,
    matrix,
    gapsAndIdeas,
    markdownReport,
    engineMode
  };
}
