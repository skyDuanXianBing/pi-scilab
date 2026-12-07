import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SciLabStore } from "../core/sqlite-md-kb.ts";
import { seedLabDatabaseIfEmpty } from "../core/seed-data.ts";
import { searchLiteratureCombined } from "../core/lit-provider.ts";
import { generateDeepSynthesis } from "../core/synthesis-engine.ts";
import { PiSciLabBridge } from "../core/pi-bridge.ts";
import { detectPdfEngines, importZoteroBib, parseAndIngestPdf } from "../core/pdf-pipeline.ts";
import { syncRuntimeEnvFromStore } from "../core/llm-config.ts";
import { WeComAdapter } from "../integrations/wecom.ts";

const __filename = fileURLToPath(import.meta.url);
const PROJECT_ROOT = path.resolve(path.dirname(__filename), "../..");

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const store = new SciLabStore({ dataDir: path.join(PROJECT_ROOT, "data") });
  await seedLabDatabaseIfEmpty(store);
  syncRuntimeEnvFromStore(store);

  try {
    if (cmd === "inspect-pi") {
      const bridge = new PiSciLabBridge(PROJECT_ROOT, store);
      const status = await bridge.inspectRuntime();
      const pdfEngines = await detectPdfEngines(PROJECT_ROOT);
      console.log(JSON.stringify({ piStatus: status, pdfEngines }, null, 2));
      return;
    }

    if (cmd === "search") {
      const query = rest.join(" ") || "sparse attention transformer";
      const res = await searchLiteratureCombined({ query, limit: 5, includeClosedJournals: true });
      for (const p of res.papers) {
        console.log(`[${p.ccfTier}][${p.valueScore}][${p.isClosedAccess ? "Closed" : "OA"}] (${p.year}) ${p.title} | ${p.venue}`);
      }
      return;
    }

    if (cmd === "parse-pdf") {
      const pdfPath = rest[0];
      if (!pdfPath) {
        console.error("Usage: npm run cli -- parse-pdf <path/to/paper.pdf> [paperId]");
        process.exitCode = 1;
        return;
      }
      const bridge = new PiSciLabBridge(PROJECT_ROOT, store);
      const res = await parseAndIngestPdf({
        projectRoot: PROJECT_ROOT,
        store,
        piBridge: bridge,
        pdfPath,
        paperId: rest[1],
        ownerId: "chen",
        visibility: "lab_public"
      });
      console.log(
        JSON.stringify(
          {
            paperId: res.paper.id,
            title: res.paper.title,
            parseEngine: res.parseEngine,
            extractionMode: res.extractionMode,
            pageCount: res.pageCount,
            tableCount: res.tableCount,
            kbFile: res.kbEntry.mdFilePath,
            extractedResults: res.extractedResults
          },
          null,
          2
        )
      );
      return;
    }

    if (cmd === "import-zotero") {
      const bibPath = rest[0];
      if (!bibPath || !fs.existsSync(bibPath)) {
        console.error("Usage: npm run cli -- import-zotero <path/to/library.bib>");
        process.exitCode = 1;
        return;
      }
      const bridge = new PiSciLabBridge(PROJECT_ROOT, store);
      const res = await importZoteroBib({
        projectRoot: PROJECT_ROOT,
        store,
        piBridge: bridge,
        bibContent: fs.readFileSync(bibPath, "utf8"),
        ownerId: "chen",
        visibility: "lab_public",
        parseAttachedPdfs: true
      });
      console.log(
        `Imported ${res.importedCount} Zotero papers (parsed ${res.parsedPdfCount} attached PDFs).`
      );
      return;
    }

    if (cmd === "synthesize") {
      const papers = store.listPapers({ space: "lab", memberId: "chen" }).slice(0, 4);
      const bridge = new PiSciLabBridge(PROJECT_ROOT, store);
      const res = await generateDeepSynthesis({
        store,
        papers,
        title: "CLI 批量文献矩阵整理报告",
        focusTopic: "AI4SE & Long-Context Efficient Agents",
        ownerId: "chen",
        visibility: "lab_public",
        piBridge: bridge
      });
      console.log(`Generated KB Entry: ${res.kbEntry.id} -> ${res.kbEntry.mdFilePath}`);
      return;
    }

    if (cmd === "sync-subscriptions") {
      const wecom = new WeComAdapter(store);
      const subs = store.listSubscriptions("lab", "chen");
      const summary: Array<{ id: string; name: string; fetched: number; newCount: number }> = [];
      for (const sub of subs) {
        const res = await searchLiteratureCombined({
          query: sub.query,
          limit: 5,
          includeClosedJournals: sub.includeClosedJournals,
          ownerId: sub.ownerId
        });
        let newCount = 0;
        for (const p of res.papers) {
          if (!store.getPaper(p.id)) newCount += 1;
          store.savePaper({
            ...p,
            visibility: sub.visibility,
            recommendedBy: sub.visibility === "lab_public" ? sub.ownerId : null,
            recommendReason: sub.visibility === "lab_public" ? `来自定期订阅「${sub.name}」` : null
          });
        }
        store.saveSubscription({
          ...sub,
          lastRunAt: new Date().toISOString(),
          lastNewCount: newCount
        });
        if (sub.wecomPush && res.papers.length > 0) {
          await wecom.pushMarkdown({
            title: `📡 定期巡检速递：${sub.name}`,
            markdownBody: res.papers
              .slice(0, 4)
              .map(
                (p) =>
                  `- [${p.ccfTier} · ${p.isClosedAccess ? "闭源期刊" : "开源"}] **${p.title}** (${p.venue}, 评分 ${p.valueScore})`
              )
              .join("\n")
          });
        }
        summary.push({ id: sub.id, name: sub.name, fetched: res.papers.length, newCount });
      }
      console.log(JSON.stringify({ syncedAt: new Date().toISOString(), summary }, null, 2));
      return;
    }

    if (cmd === "wecom-status") {
      const wecom = new WeComAdapter(store);
      console.log(JSON.stringify(await wecom.getStatus(), null, 2));
      return;
    }

    console.log(
      [
        "Pi-SciLab CLI Usage:",
        "  npm run cli -- inspect-pi                    Inspect Pi extensions, tools, skills & PDF engines",
        "  npm run cli -- search <query>                Live search OpenAlex (closed+open) & arXiv",
        "  npm run cli -- parse-pdf <file.pdf> [id]     Parse closed-access PDF & extract quantitative metrics",
        "  npm run cli -- import-zotero <export.bib>    Import Zotero BibTeX & auto-parse attached PDFs",
        "  npm run cli -- sync-subscriptions            Run all lab subscriptions & push WeCom digests (CI/Cron)",
        "  npm run cli -- synthesize                    Run deep literature matrix synthesis on lab papers",
        "  npm run cli -- wecom-status                  Inspect Enterprise WeChat CLI & Webhook status"
      ].join("\n")
    );
  } finally {
    store.close();
  }
}

await main();
