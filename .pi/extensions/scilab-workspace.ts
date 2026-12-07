import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { matchBestTeammate, SciLabStore } from "../../src/core/sqlite-md-kb.ts";
import { WeComAdapter } from "../../src/integrations/wecom.ts";

const MODE_TOOLSETS: Record<"lit" | "idea" | "exp" | "paper", string[]> = {
  lit: [
    "read",
    "lit_search",
    "lit_related",
    "lit_subscribe_sync",
    "lit_synthesize_matrix",
    "lit_parse_pdf",
    "lit_import_zotero_bib",
    "kb_save",
    "kb_search",
    "wecom_push_digest"
  ],
  idea: ["read", "lit_search", "lit_related", "kb_search", "kb_save", "spawn_research_subagent", "kanban_move_or_create"],
  exp: ["read", "bash", "edit", "write", "kb_save", "kb_search", "kanban_move_or_create", "team_ask_help"],
  paper: ["read", "write", "edit", "kb_search", "kb_save", "spawn_research_subagent", "kanban_move_or_create"]
};

function openStore(cwd: string): SciLabStore {
  return new SciLabStore({ dataDir: path.join(cwd, "data") });
}

export default function (pi: ExtensionAPI) {
  let currentMode: "lit" | "idea" | "exp" | "paper" = "lit";

  // Deterministic compaction: keep research state lossless across long sessions
  pi.on("session_before_compact", async (event, ctx) => {
    const statePath = path.join(ctx.cwd, ".scilab", "state.md");
    if (!fs.existsSync(statePath)) return;
    const stateContent = fs.readFileSync(statePath, "utf8");
    const firstKept = event.preparation.firstKeptEntryId;
    if (!firstKept) return;
    return {
      compaction: {
        summary: `## Pi-SciLab 确定性科研状态压缩\n当前模态: \`${currentMode}\`\n\n${stateContent}`,
        firstKeptEntryId: firstKept,
        tokensBefore: event.preparation.tokensBefore
      }
    };
  });

  // Dynamic mode command: /mode <lit|idea|exp|paper>
  pi.registerCommand("mode", {
    description: "Switch Pi-SciLab research phase mode (lit | idea | exp | paper) and scope active tools",
    handler: async (args, ctx) => {
      const target = args.trim().toLowerCase() as keyof typeof MODE_TOOLSETS;
      if (!MODE_TOOLSETS[target]) {
        ctx.ui.notify("用法: /mode <lit|idea|exp|paper>", "warning");
        return;
      }
      currentMode = target;
      pi.setActiveTools(MODE_TOOLSETS[target]);

      const statePath = path.join(ctx.cwd, ".scilab", "state.md");
      if (fs.existsSync(statePath)) {
        const old = fs.readFileSync(statePath, "utf8");
        const updated = old.replace(
          /当前科研阶段模态\*\*: `[^`]+`/,
          `当前科研阶段模态**: \`${target}\``
        );
        fs.writeFileSync(statePath, updated, "utf8");
      }

      ctx.ui.setStatus("scilab-mode", `SciLab: /mode ${target}`);
      ctx.ui.notify(`已切换至 ${target} 模式，活跃工具已收敛为 ${MODE_TOOLSETS[target].length} 个`, "info");
    }
  });

  pi.registerTool({
    name: "kb_save",
    label: "Save to Self-Hosted Knowledge Base",
    description:
      "Save a note, literature card, idea draft, or progress memo into the self-hosted SQLite+Markdown KB (private by default or lab_public) (#12, #39, #40).",
    promptSnippet: "Save a Markdown research note to personal or lab knowledge base",
    parameters: Type.Object({
      title: Type.String({ description: "Note title" }),
      category: Type.Union([
        Type.Literal("lit_card"),
        Type.Literal("synthesis_survey"),
        Type.Literal("idea_note"),
        Type.Literal("exp_log"),
        Type.Literal("paper_draft"),
        Type.Literal("skill_doc")
      ]),
      contentMd: Type.String({ description: "Markdown body content" }),
      tags: Type.Array(Type.String(), { description: "Keywords/tags" }),
      ownerId: Type.Optional(Type.String({ description: "Owner member ID (default: chen)" })),
      visibility: Type.Optional(Type.Union([Type.Literal("private"), Type.Literal("lab_public")]))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const entry = await store.saveEntry({
          title: params.title,
          category: params.category,
          contentMd: params.contentMd,
          tags: params.tags,
          ownerId: params.ownerId || "chen",
          visibility: params.visibility || "private"
        });
        return {
          content: [
            {
              type: "text",
              text: `已保存到自建知识库 (${entry.visibility === "lab_public" ? "课题组公共空间" : "个人私密空间"}): ${entry.id}\nMarkdown 镜像: ${entry.mdFilePath}`
            }
          ],
          details: { id: entry.id, mdFilePath: entry.mdFilePath }
        };
      } finally {
        store.close();
      }
    }
  });

  pi.registerTool({
    name: "kb_search",
    label: "Search Self-Hosted Knowledge Base",
    description: "Full-text search personal or lab-public Markdown knowledge base entries via SQLite FTS5.",
    promptSnippet: "Search personal or shared lab knowledge base entries",
    parameters: Type.Object({
      query: Type.String({ description: "Search query" }),
      space: Type.Optional(Type.Union([Type.Literal("personal"), Type.Literal("lab")])),
      memberId: Type.Optional(Type.String({ description: "Current member ID" }))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const entries = await store.searchEntries({
          query: params.query,
          space: params.space || "lab",
          memberId: params.memberId || "chen",
          limit: 8
        });
        const text =
          entries.length === 0
            ? "未检索到匹配的条目。"
            : entries
                .map(
                  (e, i) =>
                    `${i + 1}. [${e.category} · ${e.visibility}] ${e.title} (id: ${e.id})\n   标签: ${e.tags.join(", ")}`
                )
                .join("\n");
        return {
          content: [{ type: "text", text }],
          details: { count: entries.length }
        };
      } finally {
        store.close();
      }
    }
  });

  pi.registerTool({
    name: "kb_recommend_to_lab",
    label: "Promote Personal Asset to Lab Commons",
    description:
      "Promote a private personal KB note or paper recommendation to Lab Commons (课题组公共空间), Feishu/WeCom style (#40).",
    promptSnippet: "Recommend/promote a private note or paper to Lab Commons",
    parameters: Type.Object({
      targetType: Type.Union([Type.Literal("kb"), Type.Literal("paper")]),
      id: Type.String({ description: "KB entry ID or Paper ID" }),
      ownerId: Type.String({ description: "Member ID performing the promotion" }),
      reason: Type.Optional(Type.String({ description: "Recommendation note for teammates" }))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        if (params.targetType === "paper") {
          const paper = store.recommendPaperToLab(
            params.id,
            params.ownerId,
            params.reason || "推荐到课题组公共广场"
          );
          if (!paper) {
            return { content: [{ type: "text", text: `未找到论文 ${params.id}` }], details: {} };
          }
          return {
            content: [{ type: "text", text: `论文《${paper.title}》已公开推荐至课题组公共空间！` }],
            details: { paperId: paper.id }
          };
        }
        const entry = await store.promoteVisibility(params.id, params.ownerId, "lab_public");
        if (!entry) {
          return { content: [{ type: "text", text: `未找到知识库条目 ${params.id}` }], details: {} };
        }
        return {
          content: [
            {
              type: "text",
              text: `知识库笔记《${entry.title}》已晋升至课题组公共空间，Markdown 文件已迁移至 ${entry.mdFilePath}`
            }
          ],
          details: { entryId: entry.id }
        };
      } finally {
        store.close();
      }
    }
  });

  pi.registerTool({
    name: "kanban_move_or_create",
    label: "Update Research Pipeline Kanban",
    description: "Create or move a research task card on the Personal or Lab Kanban board (#39).",
    promptSnippet: "Create or update a card on the personal or lab research Kanban",
    parameters: Type.Object({
      id: Type.Optional(Type.String({ description: "Existing task ID to update, or omit to create" })),
      title: Type.String({ description: "Task title" }),
      stage: Type.Union([
        Type.Literal("lit_review"),
        Type.Literal("ideation"),
        Type.Literal("experiment"),
        Type.Literal("writing"),
        Type.Literal("review")
      ]),
      summary: Type.String({ description: "Concise status summary" }),
      ownerId: Type.Optional(Type.String({ description: "Owner member ID" })),
      visibility: Type.Optional(Type.Union([Type.Literal("private"), Type.Literal("lab_public")])),
      priority: Type.Optional(Type.Union([Type.Literal("P0"), Type.Literal("P1"), Type.Literal("P2")]))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const task = store.upsertKanbanTask({
          id: params.id || `task_${crypto.randomBytes(4).toString("hex")}`,
          title: params.title,
          stage: params.stage,
          priority: params.priority || "P1",
          summary: params.summary,
          ownerId: params.ownerId || "chen",
          visibility: params.visibility || "private",
          linkedKbId: null,
          metricsBadge: null
        });
        return {
          content: [
            {
              type: "text",
              text: `看板卡片已更新：[${task.stage}] ${task.title} (${task.visibility})`
            }
          ],
          details: { taskId: task.id }
        };
      } finally {
        store.close();
      }
    }
  });

  pi.registerTool({
    name: "team_ask_help",
    label: "Find Teammate & Route Help Request",
    description:
      "Match a technical/research blocker against teammates' expertise tags, check shared KB first, and dispatch an A2A + WeCom help card (#41).",
    promptSnippet: "Match teammate expertise for a research blocker and send WeCom help card",
    parameters: Type.Object({
      fromMemberId: Type.String({ description: "Requester member ID" }),
      topic: Type.String({ description: "Short title of the problem" }),
      contextSummary: Type.String({ description: "What was tried and exact error/blocker" })
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const { member: bestMember, matchedSkill } = matchBestTeammate(
          store.listMembers(),
          params.fromMemberId,
          `${params.topic} ${params.contextSummary}`
        );

        const kbHits = await store.searchEntries({
          query: params.topic,
          space: "lab",
          memberId: params.fromMemberId,
          limit: 2
        });

        const reply = kbHits.length > 0
          ? `已优先命中公共知识库《${kbHits[0].title}》，并已向【${bestMember?.name}】发送协同卡片（匹配技能：${matchedSkill}）。`
          : `已根据组内技能标签匹配到最合适的同门【${bestMember?.name}】（擅长：${matchedSkill}），并生成结构化求助卡片推送至企业微信。`;

        const rec = store.saveHelpRequest({
          id: `help_${crypto.randomBytes(4).toString("hex")}`,
          fromMemberId: params.fromMemberId,
          targetMemberId: bestMember?.id || "chen",
          topic: params.topic,
          contextSummary: params.contextSummary,
          matchedSkill,
          status: "open",
          agentReply: reply,
          createdAt: new Date().toISOString()
        });

        const wecom = new WeComAdapter(store);
        await wecom.pushMarkdown({
          title: `🤝 同门协同求助 @${bestMember?.name || "实验室"}`,
          markdownBody: `**问题**：${params.topic}\n**匹配技能**：${matchedSkill}\n**上下文摘要**：${params.contextSummary}\n**知识库预检**：${reply}`
        });

        return {
          content: [{ type: "text", text: reply }],
          details: { helpId: rec.id, targetMember: bestMember?.name }
        };
      } finally {
        store.close();
      }
    }
  });
}
