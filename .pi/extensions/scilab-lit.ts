import fs from "node:fs";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { fetchRelatedPapers, searchLiteratureCombined } from "../../src/core/lit-provider.ts";
import { SciLabStore } from "../../src/core/sqlite-md-kb.ts";
import { generateDeepSynthesis } from "../../src/core/synthesis-engine.ts";
import { PiSciLabBridge } from "../../src/core/pi-bridge.ts";
import { importZoteroBib, parseAndIngestPdf } from "../../src/core/pdf-pipeline.ts";
import { WeComAdapter } from "../../src/integrations/wecom.ts";

function openStore(cwd: string): SciLabStore {
  return new SciLabStore({ dataDir: path.join(cwd, "data") });
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "lit_search",
    label: "Literature Radar Search",
    description:
      "Search academic papers across OpenAlex (including closed-access IEEE/ACM/Elsevier/Springer journals) and arXiv, compute CCF tier and value score, and optionally persist to personal or lab space.",
    promptSnippet: "Search open & closed-access literature with CCF tier and value scoring",
    parameters: Type.Object({
      query: Type.String({ description: "Search keywords or research topic" }),
      includeClosedJournals: Type.Optional(
        Type.Boolean({ description: "Focus on journal articles including closed-access IEEE/ACM/Elsevier venues" })
      ),
      limit: Type.Optional(Type.Number({ description: "Maximum number of results (1-15)" })),
      saveTopN: Type.Optional(Type.Number({ description: "Save top N papers into local KB store" })),
      ownerId: Type.Optional(Type.String({ description: "Member ID (e.g. chen, lin, zhou)" }))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const ownerId = params.ownerId || "chen";
      const result = await searchLiteratureCombined({
        query: params.query,
        limit: params.limit ?? 6,
        includeClosedJournals: params.includeClosedJournals,
        ownerId
      });

      const saveN = params.saveTopN ?? 0;
      if (saveN > 0 && result.papers.length > 0) {
        const store = openStore(ctx.cwd);
        try {
          for (const p of result.papers.slice(0, saveN)) {
            store.savePaper(p);
          }
        } finally {
          store.close();
        }
      }

      const lines = result.papers.map(
        (p, i) =>
          `${i + 1}. [${p.ccfTier}][评分:${p.valueScore}][${p.isClosedAccess ? "闭源期刊" : "开源全文"}] (${p.year}) ${p.title} — ${p.venue} (id: ${p.id})`
      );
      return {
        content: [
          {
            type: "text",
            text: `检索完成 (OpenAlex: ${result.sources.openalexCount}, Crossref: ${result.sources.crossrefCount}, arXiv: ${result.sources.arxivCount}):\n${lines.join("\n")}`
          }
        ],
        details: { count: result.papers.length, sources: result.sources }
      };
    }
  });

  pi.registerTool({
    name: "lit_related",
    label: "Related Papers & Technical Lineage",
    description:
      "Find citation-related, baseline-predecessor, and follow-up papers for a seed paper ID to map technical evolution (#2, #5).",
    promptSnippet: "Find citation predecessors, similar methods, and follow-up works for a paper",
    parameters: Type.Object({
      paperId: Type.String({ description: "Stored paper ID (e.g. seed_tpami_2025_sparse)" })
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const seed = store.getPaper(params.paperId);
        if (!seed) {
          return {
            content: [{ type: "text", text: `未找到论文 ID: ${params.paperId}` }],
            details: { found: false }
          };
        }
        const corpus = store.listPapers({ space: "lab", memberId: seed.ownerId });
        const related = await fetchRelatedPapers(seed, corpus);
        const text = related
          .map(
            (r, idx) =>
              `${idx + 1}. [${r.relationType} · 相似度 ${r.similarityScore}%] (${r.paper.year}) ${r.paper.title} (${r.paper.venue}, ${r.paper.ccfTier})`
          )
          .join("\n");
        return {
          content: [{ type: "text", text: `围绕「${seed.title}」的关联脉络：\n${text}` }],
          details: { count: related.length }
        };
      } finally {
        store.close();
      }
    }
  });

  pi.registerTool({
    name: "lit_subscribe_sync",
    label: "Run Literature Subscription Sync",
    description:
      "Execute a saved sub-field literature subscription immediately, deduplicate into store, and push a WeCom digest if configured (#6, #11).",
    promptSnippet: "Sync a sub-field literature subscription and push digest to WeCom",
    parameters: Type.Object({
      subscriptionId: Type.String({ description: "Subscription ID to execute" }),
      pushWecom: Type.Optional(Type.Boolean({ description: "Whether to push digest to WeCom" }))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const sub = store.getSubscription(params.subscriptionId);
        if (!sub) {
          return {
            content: [{ type: "text", text: `未找到订阅 ID: ${params.subscriptionId}` }],
            details: { error: "not_found" }
          };
        }
        const res = await searchLiteratureCombined({
          query: sub.query,
          limit: 5,
          includeClosedJournals: sub.includeClosedJournals,
          ownerId: sub.ownerId
        });
        let newCount = 0;
        for (const p of res.papers) {
          if (!store.getPaper(p.id)) newCount += 1;
          store.savePaper({ ...p, visibility: sub.visibility });
        }
        store.saveSubscription({
          ...sub,
          lastRunAt: new Date().toISOString(),
          lastNewCount: newCount
        });

        if ((params.pushWecom ?? sub.wecomPush) && res.papers.length > 0) {
          const wecom = new WeComAdapter(store);
          await wecom.pushMarkdown({
            title: `📡 订阅更新：${sub.name}`,
            markdownBody: res.papers
              .slice(0, 4)
              .map(
                (p) =>
                  `- [${p.ccfTier} · ${p.isClosedAccess ? "闭源期刊" : "开源"}] **${p.title}** (${p.venue}, 评分 ${p.valueScore})`
              )
              .join("\n")
          });
        }
        return {
          content: [
            {
              type: "text",
              text: `订阅「${sub.name}」同步完成：抓取 ${res.papers.length} 篇（新增 ${newCount} 篇）。`
            }
          ],
          details: { fetched: res.papers.length, newCount }
        };
      } finally {
        store.close();
      }
    }
  });

  pi.registerTool({
    name: "lit_synthesize_matrix",
    label: "Synthesize Dataset-Baseline Matrix & Survey",
    description:
      "Synthesize multiple selected papers into a method taxonomy (#7), chronological timeline (#9), Dataset x Metric x Baseline matrix (#10), and Survey Markdown archived to KB (#8, #12).",
    promptSnippet: "Generate method taxonomy, timeline, and Dataset-Metric-Baseline matrix from paper IDs",
    parameters: Type.Object({
      paperIds: Type.Array(Type.String(), { description: "Array of stored paper IDs" }),
      title: Type.String({ description: "Title of the synthesis report" }),
      focusTopic: Type.String({ description: "Research sub-topic" }),
      ownerId: Type.Optional(Type.String({ description: "Author member ID" })),
      visibility: Type.Optional(Type.Union([Type.Literal("private"), Type.Literal("lab_public")]))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const papers = params.paperIds
          .map((id) => store.getPaper(id))
          .filter((p): p is NonNullable<typeof p> => p !== null);
        if (papers.length === 0) {
          return {
            content: [{ type: "text", text: "未能根据提供的 paperIds 找到有效论文记录。" }],
            details: { count: 0 }
          };
        }
        const synth = await generateDeepSynthesis({
          store,
          papers,
          title: params.title,
          focusTopic: params.focusTopic,
          ownerId: params.ownerId || "chen",
          visibility: params.visibility || "private"
        });
        return {
          content: [
            {
              type: "text",
              text: `已生成深度整理报告并写入自建知识库 (${synth.kbEntry.mdFilePath}):\n\n${synth.markdownReport.slice(0, 1800)}`
            }
          ],
          details: { kbEntryId: synth.kbEntry.id, paperCount: synth.paperCount }
        };
      } finally {
        store.close();
      }
    }
  });

  pi.registerTool({
    name: "lit_parse_pdf",
    label: "Parse Closed-Access Paper PDF & Extract Metrics",
    description:
      "Parse a local academic PDF (IEEE/ACM/Elsevier or Zotero attachment) via MinerU/PyMuPDF into structured Markdown, extract exact Dataset-Metric-Baseline numbers using paper-extractor, and archive to KB (#1, #10, #13).",
    promptSnippet: "Parse a local PDF paper to Markdown and extract exact experimental metrics",
    parameters: Type.Object({
      pdfPath: Type.String({ description: "Local file path to the PDF" }),
      paperId: Type.Optional(Type.String({ description: "Optional existing paper ID to attach results to" })),
      title: Type.Optional(Type.String({ description: "Optional paper title override" })),
      venue: Type.Optional(Type.String({ description: "Optional venue/journal name" })),
      ownerId: Type.Optional(Type.String({ description: "Member ID (default: chen)" })),
      visibility: Type.Optional(Type.Union([Type.Literal("private"), Type.Literal("lab_public")]))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const bridge = new PiSciLabBridge(ctx.cwd, store);
        const res = await parseAndIngestPdf({
          projectRoot: ctx.cwd,
          store,
          piBridge: bridge,
          pdfPath: params.pdfPath,
          paperId: params.paperId,
          title: params.title,
          venue: params.venue,
          ownerId: params.ownerId || "chen",
          visibility: params.visibility || "private"
        });
        const metricSummary = res.extractedResults
          .slice(0, 6)
          .map((m) => `- ${m.dataset} | ${m.metric}: **${m.value}** (vs ${m.baseline}) [${m.source}]`)
          .join("\n");
        return {
          content: [
            {
              type: "text",
              text: `PDF 解析完成（引擎: ${res.parseEngine} | 页数: ${res.pageCount} | 表格: ${res.tableCount} | 抽取模式: ${res.extractionMode}）\n论文 ID: ${res.paper.id}\n知识库卡片: ${res.kbEntry.mdFilePath}\n\n抽取定量指标:\n${metricSummary || "(暂无显式表格数值)"}`
            }
          ],
          details: {
            paperId: res.paper.id,
            kbEntryId: res.kbEntry.id,
            engine: res.parseEngine,
            metricsCount: res.extractedResults.length
          }
        };
      } finally {
        store.close();
      }
    }
  });

  pi.registerTool({
    name: "lit_import_zotero_bib",
    label: "Import Zotero BibTeX Library",
    description:
      "Import papers from a Zotero/BetterBibTeX .bib file or raw BibTeX text with automatic CCF tiering, value scoring, and optional local PDF attachment parsing (#1, #13).",
    promptSnippet: "Import Zotero .bib entries and optionally parse local PDF attachments",
    parameters: Type.Object({
      bibPathOrContent: Type.String({ description: "Path to a local .bib file or raw BibTeX content" }),
      ownerId: Type.Optional(Type.String({ description: "Member ID (default: chen)" })),
      visibility: Type.Optional(Type.Union([Type.Literal("private"), Type.Literal("lab_public")])),
      parseAttachedPdfs: Type.Optional(Type.Boolean({ description: "Auto-parse attached local PDFs if present" }))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const bibContent =
          !params.bibPathOrContent.includes("@") && fs.existsSync(params.bibPathOrContent)
            ? fs.readFileSync(params.bibPathOrContent, "utf8")
            : params.bibPathOrContent;
        const bridge = new PiSciLabBridge(ctx.cwd, store);
        const res = await importZoteroBib({
          projectRoot: ctx.cwd,
          store,
          piBridge: bridge,
          bibContent,
          ownerId: params.ownerId || "chen",
          visibility: params.visibility || "private",
          parseAttachedPdfs: params.parseAttachedPdfs ?? true
        });
        return {
          content: [
            {
              type: "text",
              text: `Zotero 导入完成：共入库 ${res.importedCount} 篇文献（自动解析本地附带 PDF ${res.parsedPdfCount} 篇）。`
            }
          ],
          details: { importedCount: res.importedCount, parsedPdfCount: res.parsedPdfCount }
        };
      } finally {
        store.close();
      }
    }
  });
}
