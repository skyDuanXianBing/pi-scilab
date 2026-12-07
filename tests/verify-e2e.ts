import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PiSciLabBridge } from "../src/core/pi-bridge.ts";
import { SciLabStore } from "../src/core/sqlite-md-kb.ts";
import { seedLabDatabaseIfEmpty } from "../src/core/seed-data.ts";
import { searchLiteratureCombined, fetchRelatedPapers } from "../src/core/lit-provider.ts";
import { generateDeepSynthesis } from "../src/core/synthesis-engine.ts";
import { WeComAdapter } from "../src/integrations/wecom.ts";
import { createSciLabApp } from "../src/server/daemon.ts";

const __filename = fileURLToPath(import.meta.url);
const PROJECT_ROOT = path.resolve(path.dirname(__filename), "..");

async function main() {
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-scilab-e2e-"));
  console.log(`[E2E] Using isolated temp dataDir: ${tempDataDir}`);

  try {
    // 1. Verify Pi SDK DefaultResourceLoader discovers all .pi/extensions & .pi/skills cleanly
    const bridge = new PiSciLabBridge(PROJECT_ROOT);
    const piStatus = await bridge.inspectRuntime();
    assert.equal(piStatus.extensionErrors.length, 0, `Extension load errors: ${JSON.stringify(piStatus.extensionErrors)}`);
    assert.ok(piStatus.extensions.length >= 4, `Expected >=4 extensions, got ${piStatus.extensions.length}`);
    assert.ok(piStatus.skills.length >= 4, `Expected >=4 skills, got ${piStatus.skills.length}`);

    const allTools = piStatus.extensions.flatMap((e) => e.tools);
    for (const expectedTool of [
      "lit_search",
      "lit_related",
      "lit_subscribe_sync",
      "lit_synthesize_matrix",
      "kb_save",
      "kb_search",
      "kb_recommend_to_lab",
      "kanban_move_or_create",
      "team_ask_help",
      "wecom_push_digest",
      "spawn_research_subagent"
    ]) {
      assert.ok(allTools.includes(expectedTool), `Missing Pi tool: ${expectedTool}`);
    }
    const allCommands = piStatus.extensions.flatMap((e) => e.commands);
    assert.ok(allCommands.includes("mode"), "Missing /mode command");
    assert.ok(allCommands.includes("wecom-push"), "Missing /wecom-push command");
    console.log("PASS 1: Pi 1.8 SDK loaded 4 extensions, 11 custom tools, 2 commands, and 4 skills with 0 errors.");

    // 2. Verify live OpenAlex (closed + open) & arXiv retrieval + CCF grading
    const liveSearch = await searchLiteratureCombined({
      query: "autonomous code repair software engineering",
      includeClosedJournals: true,
      includeArxiv: true,
      limit: 6,
      ownerId: "chen"
    });
    assert.ok(liveSearch.papers.length > 0, "Live OpenAlex/Crossref/arXiv search returned 0 papers");
    assert.ok(
      liveSearch.sources.crossrefCount + liveSearch.sources.openalexCount > 0,
      "Expected at least one journal/conference paper from Crossref or OpenAlex"
    );
    assert.ok(liveSearch.sources.arxivCount > 0, "Expected at least one arXiv paper");
    assert.ok(
      liveSearch.papers.some((p) => p.valueScore > 0 && p.ccfTier.length > 0),
      "Missing valueScore or ccfTier on live paper"
    );
    console.log(
      `PASS 2: Live literature retrieval returned ${liveSearch.papers.length} papers (OpenAlex=${liveSearch.sources.openalexCount}, Crossref=${liveSearch.sources.crossrefCount}, arXiv=${liveSearch.sources.arxivCount}).`
    );

    // 3. Verify SQLite FTS5 + Markdown KB, Privacy Isolation & Promotion
    const store = new SciLabStore({ dataDir: tempDataDir });
    await seedLabDatabaseIfEmpty(store);

    const secretNote = await store.saveEntry({
      title: "陈师兄未公开隐私实验猜想 XYZ-991",
      category: "idea_note",
      contentMd: "# 隐私猜想\n仅自己可见的探索记录。",
      tags: ["秘密XYZ", "GRPO"],
      visibility: "private",
      ownerId: "chen"
    });
    assert.ok(fs.existsSync(secretNote.mdFilePath), "Markdown mirror file was not created");

    const labSearchBefore = await store.searchEntries({ query: "XYZ-991", space: "lab", memberId: "lin" });
    assert.equal(labSearchBefore.length, 0, "Private note leaked into lab space!");
    const linPersonalBefore = await store.searchEntries({ query: "XYZ-991", space: "personal", memberId: "lin" });
    assert.equal(linPersonalBefore.length, 0, "Private note leaked into another member's personal space!");

    const promoted = await store.promoteVisibility(secretNote.id, "chen", "lab_public");
    assert.ok(promoted && promoted.visibility === "lab_public", "Promotion failed");
    const labSearchAfter = await store.searchEntries({ query: "XYZ-991", space: "lab", memberId: "lin" });
    assert.equal(labSearchAfter.length, 1, "Promoted note not searchable via FTS5 in lab space!");
    console.log("PASS 3: Self-hosted SQLite FTS5 + Markdown mirror & Feishu-style privacy/promotion verified.");

    // 4. Verify Deep Synthesis Engine & Related Papers Graph
    const seedPapers = store.listPapers({ space: "lab", memberId: "chen" }).slice(0, 4);
    const synth = await generateDeepSynthesis({
      store,
      papers: seedPapers,
      title: "E2E 自动化综述与矩阵测试",
      focusTopic: "AI4SE & Long-Context",
      ownerId: "chen",
      visibility: "lab_public"
    });
    assert.ok(synth.matrix.length === seedPapers.length, "Matrix row count mismatch");
    assert.ok(synth.taxonomy.length >= 1, "Taxonomy empty");
    assert.ok(synth.timeline.length >= 1, "Timeline empty");
    assert.ok(fs.existsSync(synth.kbEntry.mdFilePath), "Synthesis MD file not archived");

    const related = await fetchRelatedPapers(seedPapers[0], seedPapers);
    assert.ok(related.length > 0, "Related papers graph returned empty");
    console.log(`PASS 4: Deep Synthesis Engine generated ${synth.matrix.length}-row Baseline matrix + ${related.length} related works.`);

    // 5. Verify WeCom adapter outbox & HTTP Daemon routes end-to-end
    const wecom = new WeComAdapter(store);
    const wcReceipt = await wecom.pushMarkdown({
      title: "E2E 企微测试推送",
      markdownBody: "验证格式与 Outbox 持久化"
    });
    assert.equal(wcReceipt.status, "simulated");
    store.close();

    const app = await createSciLabApp({
      projectRoot: PROJECT_ROOT,
      dataDir: tempDataDir,
      enableScheduler: false
    });
    await new Promise<void>((resolve) => app.server.listen(0, "127.0.0.1", () => resolve()));
    const addr = app.server.address();
    assert.ok(addr && typeof addr === "object");
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const bootRes = await fetch(`${baseUrl}/api/bootstrap?memberId=chen&space=lab`);
      assert.equal(bootRes.status, 200);
      const bootJson = (await bootRes.json()) as { counts: { papers: number }; piStatus: { extensions: unknown[] } };
      assert.ok(bootJson.counts.papers >= 4);
      assert.ok(bootJson.piStatus.extensions.length >= 4);

      const subRunRes = await fetch(`${baseUrl}/api/subscriptions/sub_ai4se_closed/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pushWecom: true })
      });
      assert.equal(subRunRes.status, 200);
      const subRunJson = (await subRunRes.json()) as { papers: unknown[] };
      assert.ok(subRunJson.papers.length > 0, "Subscription run returned 0 papers");

      const helpRes = await fetch(`${baseUrl}/api/team/ask-help`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromMemberId: "zhou",
          topic: "GRPO 奖励函数设计求教",
          contextSummary: "遇到稀疏奖励坍塌问题"
        })
      });
      assert.equal(helpRes.status, 201);
      const helpJson = (await helpRes.json()) as { matchedMember: { id: string } };
      assert.equal(helpJson.matchedMember.id, "lin", "Expected GRPO help request to match 林同学");

      console.log("PASS 5: HTTP REST Gateway, Subscription Sync, Teammate Skill Matching & WeCom Outbox verified.");
    } finally {
      app.close();
    }

    console.log("\nALL E2E CHECKS PASSED!");
  } finally {
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  }
}

await main();
