import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
import { computeWeComSignature, encryptWeComMessage } from "../src/integrations/wecom-inbound.ts";
import { DEFAULT_LAB_PASSCODE } from "../src/core/auth.ts";
import { createSciLabApp } from "../src/server/daemon.ts";

const __filename = fileURLToPath(import.meta.url);
const PROJECT_ROOT = path.resolve(path.dirname(__filename), "..");

function createSyntheticAcademicPdf(targetPath: string): void {
  const pyCode = `
import pymupdf, sys
doc = pymupdf.open()
page = doc.new_page(width=595, height=842)
page.insert_text((50, 60), "RepoGraph-Agent: Dependency-Guided Multi-Agent Program Repair", fontsize=14)
page.insert_text((50, 90), "Abstract", fontsize=12)
page.insert_text((50, 110), "We evaluate RepoGraph-Agent on SWE-bench Verified and Defects4J benchmarks.", fontsize=10)
page.insert_text((50, 126), "Our method achieves 52.4% Pass@1 Resolved% on SWE-bench Verified with 2.4x speedup.", fontsize=10)
page.insert_text((50, 160), "4. Experiments", fontsize=12)
page.insert_text((50, 182), "Table 1: Main Comparison on SWE-bench Verified and Defects4J", fontsize=10)

# Draw a real bordered experimental table so PyMuPDF find_tables() extracts it cleanly
x0, y0 = 50, 198
col_w = [170, 130, 130]
row_h = 24
rows = [
    ["Method", "SWE-bench Pass@1", "Defects4J F1"],
    ["SWE-agent", "43.0%", "61.2%"],
    ["AutoCodeRover", "46.2%", "63.5%"],
    ["RepoGraph-Agent (Ours)", "52.4%", "68.1%"],
]
for r_idx, row in enumerate(rows):
    y = y0 + r_idx * row_h
    x = x0
    for c_idx, cell in enumerate(row):
        rect = pymupdf.Rect(x, y, x + col_w[c_idx], y + row_h)
        page.draw_rect(rect, color=(0, 0, 0), width=0.8)
        page.insert_text((x + 6, y + 16), cell, fontsize=9.5)
        x += col_w[c_idx]

doc.save(sys.argv[1])
doc.close()
`;
  execFileSync("python3", ["-c", pyCode, targetPath], { timeout: 15000 });
}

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
      "lit_parse_pdf",
      "lit_import_zotero_bib",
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
    console.log("PASS 1: Pi 1.8 SDK loaded 4 extensions, 13 custom tools, 2 commands, and 4 skills with 0 errors.");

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
      const bootJson = (await bootRes.json()) as {
        counts: { papers: number };
        piStatus: { extensions: unknown[] };
        pdfEngines: { pymupdf: { available: boolean }; recommended: string };
      };
      assert.ok(bootJson.counts.papers >= 4);
      assert.ok(bootJson.piStatus.extensions.length >= 4);
      assert.equal(bootJson.pdfEngines.pymupdf.available, true, "Expected PyMuPDF to be detected");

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

      // 6. Verify Milestone 1: LLM Provider Settings + Closed-Access PDF Parsing + Zotero Import + Matrix Integration
      const saveSettingsRes = await fetch(`${baseUrl}/api/settings/llm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "deepseek",
          model: "deepseek-chat",
          apiKey: "sk-test-secret-key-9999",
          openalexApiKey: "oa-demo-key-4321",
          pdfEngine: "pymupdf"
        })
      });
      assert.equal(saveSettingsRes.status, 200);
      const savedSettings = (await saveSettingsRes.json()) as {
        llmConfig: { hasApiKey: boolean; apiKeyMasked: string; hasOpenalexKey: boolean; openalexKeyMasked: string };
        piStatus: { activeLlmReady: boolean; configuredProvider: string };
      };
      assert.equal(savedSettings.llmConfig.hasApiKey, true);
      assert.equal(savedSettings.llmConfig.apiKeyMasked, "sk-t***9999", "API key must be masked");
      assert.equal(savedSettings.llmConfig.hasOpenalexKey, true);
      assert.equal(savedSettings.llmConfig.openalexKeyMasked, "oa-d***4321");
      assert.equal(savedSettings.piStatus.activeLlmReady, true);

      // Clear test fake key so subagent runs cleanly in offline mode without hitting network with fake token
      await fetch(`${baseUrl}/api/settings/llm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearApiKey: true, clearOpenalexApiKey: true })
      });

      // Generate real PDF with bordered experimental table & upload via base64 endpoint
      const samplePdfPath = path.join(tempDataDir, "repograph_tse_2025.pdf");
      createSyntheticAcademicPdf(samplePdfPath);
      const pdfBase64 = fs.readFileSync(samplePdfPath).toString("base64");

      const parseRes = await fetch(`${baseUrl}/api/papers/parse-pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: "repograph_tse_2025.pdf",
          pdfBase64,
          paperId: "seed_tse_2025_repograph",
          memberId: "chen",
          visibility: "lab_public"
        })
      });
      assert.equal(parseRes.status, 200);
      const parseJson = (await parseRes.json()) as {
        parseEngine: string;
        tableCount: number;
        extractedResults: Array<{ dataset: string; metric: string; value: string }>;
        kbEntry: { mdFilePath: string };
      };
      assert.equal(parseJson.parseEngine, "pymupdf");
      assert.ok(parseJson.tableCount >= 1, "Expected PyMuPDF to extract >=1 experimental table");
      assert.ok(
        parseJson.extractedResults.some((r) => r.value.includes("52.4%")),
        `Expected 52.4% in extractedResults, got ${JSON.stringify(parseJson.extractedResults)}`
      );
      assert.ok(fs.existsSync(parseJson.kbEntry.mdFilePath), "PDF full-text KB card was not created");

      // Verify synthesis matrix now surfaces exact quantitative numbers from the parsed PDF
      const synthRes = await fetch(`${baseUrl}/api/synthesis/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paperIds: ["seed_tse_2025_repograph", "seed_tpami_2025_sparse"],
          title: "Milestone 1 PDF定量矩阵验证",
          focusTopic: "AI4SE Quantitative Matrix",
          memberId: "chen",
          publishToLab: true
        })
      });
      assert.equal(synthRes.status, 200);
      const synthJson = (await synthRes.json()) as {
        matrix: Array<{ paperId: string; fulltextParsed: boolean; quantitativeHighlights: string[] }>;
      };
      const tseRow = synthJson.matrix.find((r) => r.paperId === "seed_tse_2025_repograph");
      assert.ok(tseRow?.fulltextParsed, "Expected fulltextParsed=true on TSE matrix row");
      assert.ok(
        (tseRow?.quantitativeHighlights || []).some((h) => h.includes("52.4%")),
        "Expected exact PDF metric 52.4% in synthesis matrix"
      );

      // Verify Zotero BibTeX batch import with local PDF attachment auto-parsing
      const sampleBib = `
@article{liu2025tpami_kv,
  title = {Adaptive Hierarchical KV-Cache Compression for Long-Horizon Code Agents},
  author = {Hao Liu and Ming Chen},
  journal = {IEEE Transactions on Pattern Analysis and Machine Intelligence},
  year = {2025},
  doi = {10.1109/TPAMI.2025.998877},
  abstract = {We study hierarchical KV-cache compression on LongBench and SWE-bench with 3.1x throughput speedup on RTX 3090.},
  file = {Full Text PDF:${samplePdfPath}:application/pdf}
}
`;
      const zotRes = await fetch(`${baseUrl}/api/papers/import-zotero`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bibContent: sampleBib,
          memberId: "chen",
          visibility: "lab_public",
          parseAttachedPdfs: true
        })
      });
      assert.equal(zotRes.status, 200);
      const zotJson = (await zotRes.json()) as {
        importedCount: number;
        parsedPdfCount: number;
        papers: Array<{ ccfTier: string; extractedResults?: unknown[] }>;
      };
      assert.equal(zotJson.importedCount, 1);
      assert.equal(zotJson.parsedPdfCount, 1);
      assert.equal(zotJson.papers[0].ccfTier, "CCF-A");
      assert.ok((zotJson.papers[0].extractedResults || []).length > 0);

      console.log(
        `PASS 6: Milestone 1 verified (LLM/OpenAlex key masking, PyMuPDF table extraction=${parseJson.tableCount}, exact 52.4% metric in synthesis matrix, Zotero .bib + attached PDF auto-parse).`
      );

      // 7. Verify Milestone 2: Real Member Auth, Anti-Spoofing Isolation & Bidirectional WeCom Encrypted Callback
      const unauthPersonalKb = await fetch(`${baseUrl}/api/kb?space=personal&memberId=chen`);
      assert.equal(unauthPersonalKb.status, 401, "Unauthenticated access to personal KB must return 401");

      const badLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: "chen", password: "wrong-password" })
      });
      assert.equal(badLoginRes.status, 401, "Wrong password must return 401");

      const chenLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: "chen", password: DEFAULT_LAB_PASSCODE })
      });
      assert.equal(chenLoginRes.status, 200);
      assert.ok(chenLoginRes.headers.get("set-cookie")?.includes("scilab_session="), "Expected HttpOnly session cookie");
      const chenLoginJson = (await chenLoginRes.json()) as { token: string; member: { id: string } };
      assert.equal(chenLoginJson.member.id, "chen");

      // Chen creates a private note
      const privNoteRes = await fetch(`${baseUrl}/api/kb`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${chenLoginJson.token}`
        },
        body: JSON.stringify({
          title: "陈师兄加密构想 SECRET_M2_DRAFT",
          category: "idea_note",
          contentMd: "仅陈师兄本人登录可见的私密构想。",
          tags: ["M2-Secret"],
          visibility: "private"
        })
      });
      assert.equal(privNoteRes.status, 201);
      const privNoteJson = (await privNoteRes.json()) as { entry: { id: string } };

      // Lin logs in and tries to spoof ?memberId=chen to read or promote Chen's private note
      const linLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: "lin", password: DEFAULT_LAB_PASSCODE })
      });
      assert.equal(linLoginRes.status, 200);
      const linLoginJson = (await linLoginRes.json()) as { token: string };

      const spoofKbRes = await fetch(`${baseUrl}/api/kb?space=personal&memberId=chen&q=SECRET_M2_DRAFT`, {
        headers: { Authorization: `Bearer ${linLoginJson.token}` }
      });
      assert.equal(spoofKbRes.status, 200);
      const spoofKbJson = (await spoofKbRes.json()) as { entries: unknown[] };
      assert.equal(spoofKbJson.entries.length, 0, "Spoofing ?memberId=chen leaked Chen's private KB to Lin!");

      const hijackPromoteRes = await fetch(`${baseUrl}/api/kb/${encodeURIComponent(privNoteJson.entry.id)}/promote`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${linLoginJson.token}`
        },
        body: JSON.stringify({ targetVisibility: "lab_public" })
      });
      assert.equal(hijackPromoteRes.status, 403, "Lin promoting Chen's private note must return 403 Forbidden");

      // Register a new grad student account with unique skill & verify auto-matching
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "wang",
          name: "王同学",
          role: "研一 · 高效算子",
          researchFocus: "GPU Kernel Optimization",
          skills: ["Triton 算子优化", "FP8 量化"],
          password: "wang-secret-pass"
        })
      });
      assert.equal(regRes.status, 201);

      // Configure real WeCom Callback Token + 43-char AES key (32 bytes base64 without '=')
      const testToken = "scilab_wecom_token_2025";
      const testAesKey = Buffer.from("0123456789abcdef0123456789abcdef").toString("base64").replace(/=+$/, "");
      const wcCfgRes = await fetch(`${baseUrl}/api/wecom/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callbackToken: testToken, encodingAesKey: testAesKey })
      });
      assert.equal(wcCfgRes.status, 200);

      // Test GET /api/wecom/callback official handshake verification (SHA1 + AES-256-CBC)
      const ts = "1733500000";
      const nonce = "987654";
      const echostr = encryptWeComMessage(testAesKey, "wecom_echo_verified_ok", "ww_corp_test");
      const echoSig = computeWeComSignature(testToken, ts, nonce, echostr);
      const verifyUrl = `${baseUrl}/api/wecom/callback?msg_signature=${encodeURIComponent(echoSig)}&timestamp=${ts}&nonce=${nonce}&echostr=${encodeURIComponent(echostr)}`;
      const verifyRes = await fetch(verifyUrl);
      assert.equal(verifyRes.status, 200);
      assert.equal(await verifyRes.text(), "wecom_echo_verified_ok");

      // Tampered signature must be rejected with 403
      const badVerifyRes = await fetch(
        `${baseUrl}/api/wecom/callback?msg_signature=bad_sig&timestamp=${ts}&nonce=${nonce}&echostr=${encodeURIComponent(echostr)}`
      );
      assert.equal(badVerifyRes.status, 403);

      // Test POST /api/wecom/callback encrypted XML @Bot command -> `/mode lit sparse attention`
      const xmlInner = `<xml><FromUserName><![CDATA[lin]]></FromUserName><Content><![CDATA[@Pi-SciLab /mode lit sparse attention]]></Content></xml>`;
      const encryptedXml = encryptWeComMessage(testAesKey, xmlInner, "ww_corp_test");
      const postSig = computeWeComSignature(testToken, ts, nonce, encryptedXml);
      const cbPostRes = await fetch(
        `${baseUrl}/api/wecom/callback?msg_signature=${encodeURIComponent(postSig)}&timestamp=${ts}&nonce=${nonce}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/xml" },
          body: `<xml><Encrypt><![CDATA[${encryptedXml}]]></Encrypt></xml>`
        }
      );
      assert.equal(cbPostRes.status, 200);
      const cbPostJson = (await cbPostRes.json()) as {
        ok: boolean;
        record: { command: string };
        replyMarkdown: string;
      };
      assert.equal(cbPostJson.ok, true);
      assert.equal(cbPostJson.record.command, "/mode lit");
      assert.ok(cbPostJson.replyMarkdown.includes("OpenAlex"), "Expected live /mode lit reply");

      // Test /help inbound routing matches newly registered member 王同学 (Triton 算子优化)
      const simHelpRes = await fetch(`${baseUrl}/api/wecom/inbound`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${chenLoginJson.token}`
        },
        body: JSON.stringify({ text: "@Pi-SciLab /help Triton 算子优化报错", source: "simulator" })
      });
      assert.equal(simHelpRes.status, 200);
      const simHelpJson = (await simHelpRes.json()) as { replyTitle: string };
      assert.ok(simHelpJson.replyTitle.includes("王同学"), `Expected 王同学 match, got ${simHelpJson.replyTitle}`);

      console.log(
        "PASS 7: Milestone 2 verified (401/403 personal-space isolation, anti-spoofing, new member registration, WeCom SHA1+AES-256-CBC callback handshake & encrypted @Bot /mode lit + /help routing)."
      );
    } finally {
      app.close();
    }

    console.log("\nALL E2E CHECKS PASSED!");
  } finally {
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  }
}

await main();

