import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { matchBestTeammate, SciLabStore, type KanbanStage } from "../core/sqlite-md-kb.ts";
import { seedLabDatabaseIfEmpty } from "../core/seed-data.ts";
import {
  fetchRelatedPapers,
  searchLiteratureCombined,
  type PaperRecord
} from "../core/lit-provider.ts";
import { generateDeepSynthesis } from "../core/synthesis-engine.ts";
import { PiSciLabBridge, type PiRuntimeStatus } from "../core/pi-bridge.ts";
import {
  getPublicLlmConfig,
  saveLlmConfig,
  syncRuntimeEnvFromStore,
  type LlmProviderId
} from "../core/llm-config.ts";
import {
  detectPdfEngines,
  importZoteroBib,
  parseAndIngestPdf,
  saveUploadedPdfBuffer,
  type PdfEngineDetection
} from "../core/pdf-pipeline.ts";
import { WeComAdapter } from "../integrations/wecom.ts";
import type { KBCategory, SpaceVisibility } from "../core/kb-interface.ts";
import { tierRankOrder, type VenueTier } from "../core/venue-ranking.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "../..");
const PUBLIC_DIR = path.join(PROJECT_ROOT, "public");
const PORT = Number(process.env.PORT || 3456);

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(JSON.stringify(data));
}

function sendError(res: http.ServerResponse, status: number, message: string): void {
  sendJson(res, status, { error: message });
}

const MAX_JSON_BODY_BYTES = 35 * 1024 * 1024; // 35MB to allow base64 PDF uploads up to ~25MB

async function readJsonBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_JSON_BODY_BYTES) {
      throw new Error("请求体过大（单文件请控制在 25MB 以内）");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

function serveStatic(res: http.ServerResponse, reqPath: string): void {
  const clean = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
  const fullPath = path.resolve(PUBLIC_DIR, clean);
  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }
  const ext = path.extname(fullPath);
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(fullPath).pipe(res);
}

export async function createSciLabApp(options?: {
  projectRoot?: string;
  dataDir?: string;
  enableScheduler?: boolean;
}) {
  const root = options?.projectRoot || PROJECT_ROOT;
  const dataDir = options?.dataDir || path.join(root, "data");
  const store = new SciLabStore({ dataDir });
  await seedLabDatabaseIfEmpty(store);
  syncRuntimeEnvFromStore(store);

  const wecom = new WeComAdapter(store);
  const piBridge = new PiSciLabBridge(root, store);
  let cachedPiStatus: PiRuntimeStatus | null = null;
  let cachedPdfEngines: PdfEngineDetection | null = null;

  async function getPiStatus(refresh = false): Promise<PiRuntimeStatus> {
    if (!cachedPiStatus || refresh) {
      cachedPiStatus = await piBridge.inspectRuntime();
    }
    return cachedPiStatus;
  }

  async function getPdfEngines(refresh = false): Promise<PdfEngineDetection> {
    if (!cachedPdfEngines || refresh) {
      cachedPdfEngines = await detectPdfEngines(root);
    }
    return cachedPdfEngines;
  }

  async function executeSubscription(subId: string, pushWecomOverride?: boolean) {
    const sub = store.getSubscription(subId);
    if (!sub) throw new Error(`Subscription not found: ${subId}`);

    const searchRes = await searchLiteratureCombined({
      query: sub.query,
      limit: 6,
      includeClosedJournals: sub.includeClosedJournals,
      ownerId: sub.ownerId
    });

    const minOrder = sub.minTier === "Any" ? 0 : tierRankOrder(sub.minTier as VenueTier);
    const qualified = searchRes.papers.filter((p) => tierRankOrder(p.ccfTier) >= minOrder);
    const selected = qualified.length > 0 ? qualified : searchRes.papers.slice(0, 4);

    let newCount = 0;
    const saved: PaperRecord[] = [];
    for (const p of selected) {
      const exists = store.getPaper(p.id);
      if (!exists) newCount += 1;
      saved.push(
        store.savePaper({
          ...p,
          visibility: sub.visibility,
          recommendedBy: sub.visibility === "lab_public" ? sub.ownerId : null,
          recommendReason: sub.visibility === "lab_public" ? `来自订阅「${sub.name}」自动巡检` : null
        })
      );
    }

    const updatedSub = store.saveSubscription({
      ...sub,
      lastRunAt: new Date().toISOString(),
      lastNewCount: newCount
    });

    let wecomReceipt = null;
    if ((pushWecomOverride ?? sub.wecomPush) && saved.length > 0) {
      const digestLines = saved
        .slice(0, 4)
        .map(
          (p) =>
            `- [${p.ccfTier} · ${p.isClosedAccess ? "闭源期刊" : "开源全文"}] **${p.title}** (${p.venue}, 评分 ${p.valueScore})`
        );
      wecomReceipt = await wecom.pushMarkdown({
        title: `📡 订阅巡检更新：${sub.name}`,
        markdownBody: [
          `> 检索词：\`${sub.query}\` | 新增入库 **${newCount}** 篇`,
          ...digestLines
        ].join("\n")
      });
    }

    return {
      subscription: updatedSub,
      papers: saved,
      newCount,
      sources: searchRes.sources,
      wecomReceipt
    };
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type"
        });
        res.end();
        return;
      }

      const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const pathname = urlObj.pathname;

      if (!pathname.startsWith("/api/")) {
        serveStatic(res, pathname);
        return;
      }

      const memberId = urlObj.searchParams.get("memberId") || "chen";
      const space = (urlObj.searchParams.get("space") === "personal" ? "personal" : "lab") as
        | "personal"
        | "lab";

      // 1. Bootstrap & Runtime Diagnostics
      if (req.method === "GET" && pathname === "/api/bootstrap") {
        const members = store.listMembers();
        const currentMember = store.getMember(memberId) || members[0];
        const refresh = urlObj.searchParams.get("refresh") === "1";
        const piStatus = await getPiStatus(refresh);
        const pdfEngines = await getPdfEngines(refresh);
        const llmConfig = getPublicLlmConfig(store);
        const wecomStatus = await wecom.getStatus();
        const papers = store.listPapers({ space, memberId });
        const kbEntries = await store.searchEntries({ space, memberId });
        const subscriptions = store.listSubscriptions(space, memberId);
        const kanbanTasks = store.listKanbanTasks(space, memberId);
        const helpRequests = store.listHelpRequests();
        const wecomOutbox = store.listWeComOutbox(10);

        sendJson(res, 200, {
          members,
          currentMember,
          space,
          kbProviderName: store.providerName,
          piStatus,
          llmConfig,
          pdfEngines,
          wecomStatus,
          counts: {
            papers: papers.length,
            closedPapers: papers.filter((p) => p.isClosedAccess).length,
            parsedPdfPapers: papers.filter(
              (p) => Boolean(p.fulltextKbId || (p.extractedResults && p.extractedResults.length > 0))
            ).length,
            kbEntries: kbEntries.length,
            subscriptions: subscriptions.length,
            kanbanTasks: kanbanTasks.length,
            helpRequests: helpRequests.length,
            wecomOutbox: wecomOutbox.length
          }
        });
        return;
      }

      // 1b. Milestone 1: LLM Provider & OpenAlex / PDF Engine Settings
      if (req.method === "GET" && pathname === "/api/settings/llm") {
        const llmConfig = getPublicLlmConfig(store);
        const pdfEngines = await getPdfEngines(urlObj.searchParams.get("refresh") === "1");
        sendJson(res, 200, { llmConfig, pdfEngines });
        return;
      }

      if (req.method === "POST" && pathname === "/api/settings/llm") {
        const body = await readJsonBody<{
          provider?: LlmProviderId;
          model?: string;
          baseUrl?: string;
          apiKey?: string;
          clearApiKey?: boolean;
          openalexApiKey?: string;
          clearOpenalexApiKey?: boolean;
          pdfEngine?: "auto" | "mineru" | "pymupdf" | "pypdf" | "builtin";
        }>(req);
        const llmConfig = saveLlmConfig(store, body);
        const piStatus = await getPiStatus(true);
        sendJson(res, 200, { llmConfig, piStatus });
        return;
      }

      if (req.method === "POST" && pathname === "/api/settings/llm/test") {
        const result = await piBridge.testLlmConnection();
        sendJson(res, 200, result);
        return;
      }

      // 1c. Milestone 1: Closed-Access PDF Upload/Parse & Zotero BibTeX Import
      if (req.method === "POST" && pathname === "/api/papers/parse-pdf") {
        const body = await readJsonBody<{
          fileName?: string;
          pdfBase64?: string;
          localPath?: string;
          paperId?: string;
          title?: string;
          venue?: string;
          year?: number;
          memberId?: string;
          visibility?: SpaceVisibility;
          engine?: "auto" | "mineru" | "pymupdf" | "pypdf" | "builtin";
        }>(req);

        let pdfPath = "";
        if (body.pdfBase64 && body.pdfBase64.trim()) {
          const cleanBase64 = body.pdfBase64.replace(/^data:application\/pdf;base64,/i, "").trim();
          const buf = Buffer.from(cleanBase64, "base64");
          if (buf.length < 32) {
            sendError(res, 400, "上传的 PDF 内容无效或过小");
            return;
          }
          pdfPath = saveUploadedPdfBuffer(dataDir, body.fileName || "uploaded_paper.pdf", buf);
        } else if (body.localPath && body.localPath.trim()) {
          pdfPath = path.resolve(body.localPath.trim());
        } else {
          sendError(res, 400, "请上传 PDF 文件或提供实验室本机 PDF 路径");
          return;
        }

        const owner = body.memberId || memberId;
        const vis: SpaceVisibility = body.visibility || (space === "lab" ? "lab_public" : "private");
        const result = await parseAndIngestPdf({
          projectRoot: root,
          store,
          piBridge,
          pdfPath,
          paperId: body.paperId || undefined,
          title: body.title,
          venue: body.venue,
          year: body.year,
          ownerId: owner,
          visibility: vis,
          engine: body.engine
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === "POST" && pathname === "/api/papers/import-zotero") {
        const body = await readJsonBody<{
          bibContent?: string;
          memberId?: string;
          visibility?: SpaceVisibility;
          parseAttachedPdfs?: boolean;
        }>(req);
        if (!body.bibContent || !body.bibContent.trim()) {
          sendError(res, 400, "请粘贴或上传 Zotero 导出的 .bib 内容");
          return;
        }
        const owner = body.memberId || memberId;
        const vis: SpaceVisibility = body.visibility || (space === "lab" ? "lab_public" : "private");
        const result = await importZoteroBib({
          projectRoot: root,
          store,
          piBridge,
          bibContent: body.bibContent,
          ownerId: owner,
          visibility: vis,
          parseAttachedPdfs: body.parseAttachedPdfs ?? true
        });
        sendJson(res, 200, result);
        return;
      }

      // 2. Literature List, Live Search, Related Graph & Recommendation
      if (req.method === "GET" && pathname === "/api/papers") {
        const query = urlObj.searchParams.get("q") || "";
        const tier = urlObj.searchParams.get("tier") || "all";
        const closedOnly = urlObj.searchParams.get("closedOnly") === "1";
        const papers = store.listPapers({ space, memberId, query, tier, closedOnly });
        sendJson(res, 200, { papers });
        return;
      }

      if (req.method === "POST" && pathname === "/api/papers/search-live") {
        const body = await readJsonBody<{
          query?: string;
          includeClosedJournals?: boolean;
          includeArxiv?: boolean;
          limit?: number;
          memberId?: string;
          autoSave?: boolean;
        }>(req);
        const q = (body.query || "").trim();
        if (!q) {
          sendError(res, 400, "请输入检索关键词");
          return;
        }
        const owner = body.memberId || memberId;
        const result = await searchLiteratureCombined({
          query: q,
          includeClosedJournals: body.includeClosedJournals,
          includeArxiv: body.includeArxiv,
          limit: body.limit || 8,
          ownerId: owner
        });
        if (body.autoSave) {
          for (const p of result.papers) {
            store.savePaper({ ...p, visibility: "private", ownerId: owner });
          }
        }
        sendJson(res, 200, result);
        return;
      }

      if (req.method === "POST" && pathname === "/api/papers/save") {
        const body = await readJsonBody<{
          paper: PaperRecord;
          memberId?: string;
          visibility?: SpaceVisibility;
          reason?: string;
        }>(req);
        if (!body.paper?.id || !body.paper?.title) {
          sendError(res, 400, "Invalid paper payload");
          return;
        }
        const owner = body.memberId || memberId;
        const vis = body.visibility || "private";
        const saved = store.savePaper({
          ...body.paper,
          ownerId: owner,
          visibility: vis,
          recommendedBy: vis === "lab_public" ? owner : null,
          recommendReason: vis === "lab_public" ? body.reason || "精选推荐至课题组文献库" : null
        });
        sendJson(res, 200, { paper: saved });
        return;
      }

      const recommendPaperMatch = pathname.match(/^\/api\/papers\/([^/]+)\/recommend$/);
      if (req.method === "POST" && recommendPaperMatch) {
        const paperId = decodeURIComponent(recommendPaperMatch[1]);
        const body = await readJsonBody<{ memberId?: string; reason?: string; pushWecom?: boolean }>(req);
        const actor = body.memberId || memberId;
        const reason = body.reason || "推荐一篇高价值参考论文到组会公共广场";
        const updated = store.recommendPaperToLab(paperId, actor, reason);
        if (!updated) {
          sendError(res, 404, "Paper not found");
          return;
        }
        const actorName = store.getMember(actor)?.name || actor;
        if (body.pushWecom) {
          await wecom.pushMarkdown({
            title: `⭐ ${actorName} 推荐了一篇论文至课题组广场`,
            markdownBody: `**${updated.title}**\n- 来源：${updated.venue} (${updated.ccfTier} · ${
              updated.isClosedAccess ? "闭源期刊" : "开源全文"
            })\n- 价值评分：${updated.valueScore}/100\n- 推荐语：${reason}`
          });
        }
        sendJson(res, 200, { paper: updated });
        return;
      }

      const relatedMatch = pathname.match(/^\/api\/papers\/([^/]+)\/related$/);
      if (req.method === "GET" && relatedMatch) {
        const paperId = decodeURIComponent(relatedMatch[1]);
        const seed = store.getPaper(paperId);
        if (!seed) {
          sendError(res, 404, "Paper not found");
          return;
        }
        const corpus = [
          ...store.listPapers({ space: "lab", memberId }),
          ...store.listPapers({ space: "personal", memberId })
        ];
        const related = await fetchRelatedPapers(seed, corpus);
        sendJson(res, 200, { seed, related });
        return;
      }

      // 3. Subscriptions (#6, #11)
      if (req.method === "GET" && pathname === "/api/subscriptions") {
        sendJson(res, 200, { subscriptions: store.listSubscriptions(space, memberId) });
        return;
      }

      if (req.method === "POST" && pathname === "/api/subscriptions") {
        const body = await readJsonBody<{
          name?: string;
          query?: string;
          includeClosedJournals?: boolean;
          minTier?: VenueTier | "Any";
          cronExpr?: string;
          wecomPush?: boolean;
          ownerId?: string;
          visibility?: SpaceVisibility;
        }>(req);
        if (!body.name?.trim() || !body.query?.trim()) {
          sendError(res, 400, "订阅名称和关键词不能为空");
          return;
        }
        const sub = store.saveSubscription({
          id: `sub_${crypto.randomBytes(4).toString("hex")}`,
          name: body.name.trim(),
          query: body.query.trim(),
          includeClosedJournals: body.includeClosedJournals ?? true,
          minTier: body.minTier || "Any",
          cronExpr: body.cronExpr || "0 9 * * *",
          wecomPush: body.wecomPush ?? true,
          ownerId: body.ownerId || memberId,
          visibility: body.visibility || (space === "lab" ? "lab_public" : "private"),
          lastRunAt: null,
          lastNewCount: 0
        });
        sendJson(res, 201, { subscription: sub });
        return;
      }

      const subRunMatch = pathname.match(/^\/api\/subscriptions\/([^/]+)\/run$/);
      if (req.method === "POST" && subRunMatch) {
        const subId = decodeURIComponent(subRunMatch[1]);
        const body = await readJsonBody<{ pushWecom?: boolean }>(req);
        const result = await executeSubscription(subId, body.pushWecom);
        sendJson(res, 200, result);
        return;
      }

      // 4. Deep Literature Synthesis (#7, #8, #9, #10)
      if (req.method === "POST" && pathname === "/api/synthesis/generate") {
        const body = await readJsonBody<{
          paperIds?: string[];
          title?: string;
          focusTopic?: string;
          memberId?: string;
          publishToLab?: boolean;
          pushWecom?: boolean;
        }>(req);
        const ids = body.paperIds || [];
        const papers = ids
          .map((id) => store.getPaper(id))
          .filter((p): p is PaperRecord => p !== null);
        if (papers.length === 0) {
          sendError(res, 400, "请先勾选至少 1 篇已保存的论文进行深度整理");
          return;
        }
        const owner = body.memberId || memberId;
        const visibility: SpaceVisibility = body.publishToLab ? "lab_public" : "private";
        const result = await generateDeepSynthesis({
          store,
          papers,
          title: body.title?.trim() || `深度整理：${body.focusTopic || "AI算法专题"} (${papers.length}篇)`,
          focusTopic: body.focusTopic?.trim() || "AI / 软件工程前沿方向",
          ownerId: owner,
          visibility,
          piBridge
        });

        if (body.pushWecom) {
          const memberName = store.getMember(owner)?.name || owner;
          await wecom.pushMarkdown({
            title: `🧬 深度文献综述已生成：${result.kbEntry.title}`,
            markdownBody: `由 **${memberName}** 生成（含方法分类 ${result.taxonomy.length} 类、对比矩阵 ${result.matrix.length} 行），已存入知识库 \`${result.kbEntry.id}\`。`
          });
        }

        sendJson(res, 200, result);
        return;
      }

      // 5. Self-Hosted KB (#12, #39, #40)
      if (req.method === "GET" && pathname === "/api/kb") {
        const query = urlObj.searchParams.get("q") || "";
        const category = (urlObj.searchParams.get("category") || "all") as KBCategory | "all";
        const entries = await store.searchEntries({ query, category, space, memberId });
        sendJson(res, 200, { entries, providerName: store.providerName });
        return;
      }

      if (req.method === "POST" && pathname === "/api/kb") {
        const body = await readJsonBody<{
          title?: string;
          category?: KBCategory;
          contentMd?: string;
          tags?: string[];
          ownerId?: string;
          visibility?: SpaceVisibility;
        }>(req);
        if (!body.title?.trim() || !body.contentMd?.trim()) {
          sendError(res, 400, "标题和正文不能为空");
          return;
        }
        const entry = await store.saveEntry({
          title: body.title.trim(),
          category: body.category || "idea_note",
          contentMd: body.contentMd,
          tags: body.tags || ["科研笔记"],
          ownerId: body.ownerId || memberId,
          visibility: body.visibility || (space === "lab" ? "lab_public" : "private")
        });
        sendJson(res, 201, { entry });
        return;
      }

      const kbPromoteMatch = pathname.match(/^\/api\/kb\/([^/]+)\/promote$/);
      if (req.method === "POST" && kbPromoteMatch) {
        const kbId = decodeURIComponent(kbPromoteMatch[1]);
        const body = await readJsonBody<{ ownerId?: string; targetVisibility?: SpaceVisibility }>(req);
        const actor = body.ownerId || memberId;
        const targetVis = body.targetVisibility || "lab_public";
        const updated = await store.promoteVisibility(kbId, actor, targetVis);
        if (!updated) {
          sendError(res, 404, "KB entry not found");
          return;
        }
        sendJson(res, 200, { entry: updated });
        return;
      }

      // 6. Research Kanban (Personal vs Lab Commons)
      if (req.method === "GET" && pathname === "/api/kanban") {
        sendJson(res, 200, { tasks: store.listKanbanTasks(space, memberId) });
        return;
      }

      if (req.method === "POST" && pathname === "/api/kanban") {
        const body = await readJsonBody<{
          id?: string;
          title?: string;
          stage?: KanbanStage;
          priority?: "P0" | "P1" | "P2";
          summary?: string;
          ownerId?: string;
          visibility?: SpaceVisibility;
          metricsBadge?: string;
        }>(req);
        if (!body.title?.trim()) {
          sendError(res, 400, "任务标题不能为空");
          return;
        }
        const task = store.upsertKanbanTask({
          id: body.id || `task_${crypto.randomBytes(4).toString("hex")}`,
          title: body.title.trim(),
          stage: body.stage || "lit_review",
          priority: body.priority || "P1",
          summary: body.summary?.trim() || "待推进",
          ownerId: body.ownerId || memberId,
          visibility: body.visibility || (space === "lab" ? "lab_public" : "private"),
          linkedKbId: null,
          metricsBadge: body.metricsBadge || null
        });
        sendJson(res, 201, { task });
        return;
      }

      const kanbanPatchMatch = pathname.match(/^\/api\/kanban\/([^/]+)$/);
      if (req.method === "PATCH" && kanbanPatchMatch) {
        const taskId = decodeURIComponent(kanbanPatchMatch[1]);
        const existing = store.getKanbanTask(taskId);
        if (!existing) {
          sendError(res, 404, "Kanban task not found");
          return;
        }
        const body = await readJsonBody<Partial<{
          title: string;
          stage: KanbanStage;
          priority: "P0" | "P1" | "P2";
          summary: string;
          visibility: SpaceVisibility;
          metricsBadge: string | null;
        }>>(req);
        const updated = store.upsertKanbanTask({
          ...existing,
          ...body
        });
        sendJson(res, 200, { task: updated });
        return;
      }

      // 7. Team Collaboration & Subagents (#41, #14, #35)
      if (req.method === "GET" && pathname === "/api/team/collaboration") {
        const members = store.listMembers();
        const helpRequests = store.listHelpRequests();
        const piStatus = await getPiStatus();
        sendJson(res, 200, {
          members,
          helpRequests,
          sharedSkills: piStatus.skills
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/team/ask-help") {
        const body = await readJsonBody<{
          fromMemberId?: string;
          topic?: string;
          contextSummary?: string;
        }>(req);
        const fromId = body.fromMemberId || memberId;
        const topic = (body.topic || "").trim();
        const contextSummary = (body.contextSummary || "").trim();
        if (!topic) {
          sendError(res, 400, "请输入遇到的科研或代码问题");
          return;
        }

        const { member: bestMember, matchedSkill } = matchBestTeammate(
          store.listMembers(),
          fromId,
          `${topic} ${contextSummary}`
        );

        const kbHits = await store.searchEntries({
          query: topic,
          space: "lab",
          memberId: fromId,
          limit: 2
        });

        const fromName = store.getMember(fromId)?.name || fromId;
        const reply =
          kbHits.length > 0
            ? `Agent 检索命中公共踩坑库《${kbHits[0].title}》，同时智能路由给最擅长「${matchedSkill}」的【${bestMember?.name}】并已同步企业微信提醒。`
            : `智能体技能图谱已为您匹配【${bestMember?.name}】（专长：${matchedSkill}），已生成标准交接卡片并推送企业微信群。`;

        const helpReq = store.saveHelpRequest({
          id: `help_${crypto.randomBytes(4).toString("hex")}`,
          fromMemberId: fromId,
          targetMemberId: bestMember?.id || "chen",
          topic,
          contextSummary: contextSummary || "无额外报错堆栈",
          matchedSkill,
          status: "open",
          agentReply: reply,
          createdAt: new Date().toISOString()
        });

        await wecom.pushMarkdown({
          title: `🤝 同门协同求助：${fromName} @${bestMember?.name || "实验室"}`,
          markdownBody: `- **问题**：${topic}\n- **匹配专长**：${matchedSkill}\n- **背景摘要**：${contextSummary || "见看板详情"}\n- **Agent 预检**：${reply}`
        });

        sendJson(res, 201, { helpRequest: helpReq, matchedMember: bestMember });
        return;
      }

      if (req.method === "POST" && pathname === "/api/subagent/run") {
        const body = await readJsonBody<{
          role?: "paper-extractor" | "novelty-critic" | "peer-reviewer";
          task?: string;
        }>(req);
        if (!body.task?.trim()) {
          sendError(res, 400, "请输入子智能体评估任务");
          return;
        }
        const role = body.role || "novelty-critic";
        const out = await piBridge.runSubagentPrompt({ role, prompt: body.task.trim() });
        sendJson(res, 200, { role, ...out });
        return;
      }

      // 8. Enterprise WeChat (WeCom CLI & Webhook)
      if (req.method === "GET" && pathname === "/api/wecom/outbox") {
        const status = await wecom.getStatus();
        const outbox = store.listWeComOutbox(25);
        sendJson(res, 200, { status, config: wecom.getConfig(), outbox });
        return;
      }

      if (req.method === "POST" && pathname === "/api/wecom/config") {
        const body = await readJsonBody<{
          webhookUrl?: string;
          cliEnabled?: boolean;
          targetGroup?: string;
        }>(req);
        const config = wecom.updateConfig(body);
        const status = await wecom.getStatus();
        sendJson(res, 200, { config, status });
        return;
      }

      if (req.method === "POST" && pathname === "/api/wecom/test-push") {
        const body = await readJsonBody<{ title?: string; markdownBody?: string }>(req);
        const topPapers = store.listPapers({ space: "lab", memberId }).slice(0, 3);
        const digestBody =
          body.markdownBody?.trim() ||
          [
            `> 来自 **Pi-SciLab** 团队看板精选推送`,
            ...topPapers.map(
              (p) =>
                `- [${p.ccfTier} · ${p.isClosedAccess ? "闭源期刊" : "开源"}] **${p.title}** (评分 \`${p.valueScore}\`)`
            )
          ].join("\n");
        const receipt = await wecom.pushMarkdown({
          title: body.title?.trim() || "📬 Pi-SciLab 组会文献速递测试",
          markdownBody: digestBody
        });
        sendJson(res, 200, { receipt });
        return;
      }

      sendError(res, 404, `Unknown endpoint: ${pathname}`);
    } catch (err) {
      sendError(res, 500, err instanceof Error ? err.message : String(err));
    }
  });

  // Periodic background subscription check every 6 hours when enabled
  let schedulerTimer: NodeJS.Timeout | null = null;
  if (options?.enableScheduler !== false) {
    schedulerTimer = setInterval(async () => {
      try {
        const subs = store.listSubscriptions("lab", "chen");
        const now = Date.now();
        for (const sub of subs) {
          const lastMs = sub.lastRunAt ? Date.parse(sub.lastRunAt) : 0;
          if (now - lastMs > 24 * 3600 * 1000) {
            await executeSubscription(sub.id);
          }
        }
      } catch {
        // Keep background loop resilient
      }
    }, 6 * 3600 * 1000);
    schedulerTimer.unref();
  }

  return {
    server,
    store,
    wecom,
    piBridge,
    executeSubscription,
    close: () => {
      if (schedulerTimer) clearInterval(schedulerTimer);
      server.close();
      store.close();
    }
  };
}

// Start server when run directly
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  const app = await createSciLabApp();
  app.server.listen(PORT, "0.0.0.0", () => {
    console.log(`Pi-SciLab Gateway Daemon running at http://localhost:${PORT}`);
  });
}
