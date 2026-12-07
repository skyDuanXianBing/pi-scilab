import path from "node:path";
import { fileURLToPath } from "node:url";
import { SciLabStore } from "../core/sqlite-md-kb.ts";
import { seedLabDatabaseIfEmpty } from "../core/seed-data.ts";
import { searchLiteratureCombined } from "../core/lit-provider.ts";
import { generateDeepSynthesis } from "../core/synthesis-engine.ts";
import { PiSciLabBridge } from "../core/pi-bridge.ts";
import { WeComAdapter } from "../integrations/wecom.ts";

const __filename = fileURLToPath(import.meta.url);
const PROJECT_ROOT = path.resolve(path.dirname(__filename), "../..");

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const store = new SciLabStore({ dataDir: path.join(PROJECT_ROOT, "data") });
  await seedLabDatabaseIfEmpty(store);

  try {
    if (cmd === "inspect-pi") {
      const bridge = new PiSciLabBridge(PROJECT_ROOT);
      const status = await bridge.inspectRuntime();
      console.log(JSON.stringify(status, null, 2));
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

    if (cmd === "synthesize") {
      const papers = store.listPapers({ space: "lab", memberId: "chen" }).slice(0, 4);
      const res = await generateDeepSynthesis({
        store,
        papers,
        title: "CLI 批量文献矩阵整理报告",
        focusTopic: "AI4SE & Long-Context Efficient Agents",
        ownerId: "chen",
        visibility: "lab_public"
      });
      console.log(`Generated KB Entry: ${res.kbEntry.id} -> ${res.kbEntry.mdFilePath}`);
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
        "  npm run cli -- inspect-pi          Inspect loaded Pi extensions, tools, and skills",
        "  npm run cli -- search <query>      Live search OpenAlex (closed+open) & arXiv",
        "  npm run cli -- synthesize          Run deep literature matrix synthesis on lab papers",
        "  npm run cli -- wecom-status        Inspect Enterprise WeChat CLI & Webhook status"
      ].join("\n")
    );
  } finally {
    store.close();
  }
}

await main();
