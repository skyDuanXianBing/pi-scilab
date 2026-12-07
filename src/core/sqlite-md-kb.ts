import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import type {
  CreateKBEntryInput,
  IKnowledgeBaseProvider,
  KBCategory,
  KBEntry,
  SearchKBQuery,
  SpaceVisibility
} from "./kb-interface.ts";
import type { ExtractedMetricRow, PaperRecord } from "./lit-provider.ts";
import type { ValueBreakdown, VenueTier } from "./venue-ranking.ts";
import {
  DEFAULT_LAB_PASSCODE,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword
} from "./auth.ts";

export interface LabMember {
  id: string;
  name: string;
  role: string;
  avatar: string;
  researchFocus: string;
  skills: string[];
  roleLevel?: "admin" | "member";
  wecomUserId?: string | null;
}

export interface WeComInboundRecord {
  id: string;
  senderId: string;
  senderName: string;
  command: string;
  rawText: string;
  replyMarkdown: string;
  source: "callback" | "webhook_bridge" | "simulator";
  createdAt: string;
}

export interface SubscriptionRecord {
  id: string;
  name: string;
  query: string;
  includeClosedJournals: boolean;
  minTier: VenueTier | "Any";
  cronExpr: string;
  wecomPush: boolean;
  ownerId: string;
  visibility: SpaceVisibility;
  lastRunAt: string | null;
  lastNewCount: number;
  createdAt: string;
}

export type KanbanStage =
  | "lit_review"
  | "ideation"
  | "experiment"
  | "writing"
  | "review";

export interface KanbanTask {
  id: string;
  title: string;
  stage: KanbanStage;
  priority: "P0" | "P1" | "P2";
  summary: string;
  ownerId: string;
  visibility: SpaceVisibility;
  linkedKbId: string | null;
  metricsBadge: string | null;
  updatedAt: string;
}

export interface HelpRequestRecord {
  id: string;
  fromMemberId: string;
  targetMemberId: string;
  topic: string;
  contextSummary: string;
  matchedSkill: string;
  status: "open" | "answered" | "resolved";
  agentReply: string;
  createdAt: string;
}

export interface WeComOutboxRecord {
  id: string;
  channel: string;
  recipient: string;
  title: string;
  markdownBody: string;
  deliveryMode: "wecom_cli" | "webhook" | "local_preview";
  status: "sent" | "simulated" | "failed";
  errorMessage: string | null;
  createdAt: string;
}

export interface StoreConfig {
  dataDir: string;
}

function slugifyId(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  return base || "entry";
}

function sanitizeFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .replace(/["'*():^]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return "";
  return tokens.map((t) => `"${t}"`).join(" OR ");
}

export class SciLabStore implements IKnowledgeBaseProvider {
  public readonly providerName = "SqliteMarkdownKB (SQLite FTS5 + Local Markdown Mirror)";
  public readonly dataDir: string;
  public readonly dbPath: string;
  public readonly kbDir: string;
  private db: DatabaseSync;

  constructor(config: StoreConfig) {
    this.dataDir = path.resolve(config.dataDir);
    this.kbDir = path.join(this.dataDir, "kb");
    this.dbPath = path.join(this.dataDir, "scilab.sqlite");

    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(path.join(this.kbDir, "lab"), { recursive: true });
    fs.mkdirSync(path.join(this.kbDir, "personal"), { recursive: true });

    this.db = new DatabaseSync(this.dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS members (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        avatar TEXT NOT NULL,
        research_focus TEXT NOT NULL,
        skills_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS papers (
        id TEXT PRIMARY KEY,
        external_id TEXT NOT NULL,
        doi TEXT,
        title TEXT NOT NULL,
        authors_json TEXT NOT NULL,
        year INTEGER NOT NULL,
        venue TEXT NOT NULL,
        ccf_tier TEXT NOT NULL,
        is_closed_access INTEGER NOT NULL DEFAULT 0,
        pdf_url TEXT,
        code_url TEXT,
        citation_count INTEGER NOT NULL DEFAULT 0,
        value_score INTEGER NOT NULL DEFAULT 0,
        value_breakdown_json TEXT NOT NULL,
        abstract TEXT NOT NULL,
        method_tags_json TEXT NOT NULL,
        datasets_json TEXT NOT NULL,
        metrics_json TEXT NOT NULL,
        referenced_ids_json TEXT NOT NULL,
        related_ids_json TEXT NOT NULL,
        source_provider TEXT NOT NULL,
        visibility TEXT NOT NULL DEFAULT 'private',
        owner_id TEXT NOT NULL,
        recommended_by TEXT,
        recommend_reason TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS subscriptions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        query TEXT NOT NULL,
        include_closed_journals INTEGER NOT NULL DEFAULT 1,
        min_tier TEXT NOT NULL DEFAULT 'Any',
        cron_expr TEXT NOT NULL DEFAULT '0 9 * * *',
        wecom_push INTEGER NOT NULL DEFAULT 1,
        owner_id TEXT NOT NULL,
        visibility TEXT NOT NULL DEFAULT 'lab_public',
        last_run_at TEXT,
        last_new_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kb_entries (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        content_md TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        related_paper_ids_json TEXT NOT NULL,
        visibility TEXT NOT NULL DEFAULT 'private',
        owner_id TEXT NOT NULL,
        md_file_path TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS kb_fts USING fts5(
        entry_id UNINDEXED,
        title,
        tags,
        content_md
      );

      CREATE TABLE IF NOT EXISTS kanban_tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        stage TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'P1',
        summary TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        visibility TEXT NOT NULL DEFAULT 'private',
        linked_kb_id TEXT,
        metrics_badge TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS help_requests (
        id TEXT PRIMARY KEY,
        from_member_id TEXT NOT NULL,
        target_member_id TEXT NOT NULL,
        topic TEXT NOT NULL,
        context_summary TEXT NOT NULL,
        matched_skill TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        agent_reply TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS wecom_outbox (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL,
        recipient TEXT NOT NULL,
        title TEXT NOT NULL,
        markdown_body TEXT NOT NULL,
        delivery_mode TEXT NOT NULL,
        status TEXT NOT NULL,
        error_message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_sessions (
        token_hash TEXT PRIMARY KEY,
        member_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        user_agent TEXT
      );

      CREATE TABLE IF NOT EXISTS wecom_inbound_log (
        id TEXT PRIMARY KEY,
        sender_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        command TEXT NOT NULL,
        raw_text TEXT NOT NULL,
        reply_markdown TEXT NOT NULL,
        source TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    // Idempotent schema migrations for Milestone 1 (PDF full-text & quantitative metrics)
    const paperCols = (
      this.db.prepare("PRAGMA table_info(papers)").all() as Array<{ name: string }>
    ).map((c) => c.name);
    const paperMigrations: Array<[string, string]> = [
      ["fulltext_kb_id", "ALTER TABLE papers ADD COLUMN fulltext_kb_id TEXT"],
      ["pdf_local_path", "ALTER TABLE papers ADD COLUMN pdf_local_path TEXT"],
      ["pdf_parse_engine", "ALTER TABLE papers ADD COLUMN pdf_parse_engine TEXT"],
      ["extracted_results_json", "ALTER TABLE papers ADD COLUMN extracted_results_json TEXT DEFAULT '[]'"]
    ];
    for (const [col, sql] of paperMigrations) {
      if (!paperCols.includes(col)) {
        this.db.exec(sql);
      }
    }

    // Idempotent schema migrations for Milestone 2 (Member Authentication & WeCom User Mapping)
    const memberCols = (
      this.db.prepare("PRAGMA table_info(members)").all() as Array<{ name: string }>
    ).map((c) => c.name);
    const memberMigrations: Array<[string, string]> = [
      ["password_hash", "ALTER TABLE members ADD COLUMN password_hash TEXT"],
      ["role_level", "ALTER TABLE members ADD COLUMN role_level TEXT NOT NULL DEFAULT 'member'"],
      ["wecom_user_id", "ALTER TABLE members ADD COLUMN wecom_user_id TEXT"]
    ];
    for (const [col, sql] of memberMigrations) {
      if (!memberCols.includes(col)) {
        this.db.exec(sql);
      }
    }
  }

  public close(): void {
    this.db.close();
  }

  // ---------- Settings ----------
  public getSetting(key: string): string | null {
    const row = this.db.prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as
      | { value: string }
      | undefined;
    return row ? row.value : null;
  }

  public setSetting(key: string, value: string): void {
    this.db
      .prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }

  // ---------- Members & Authentication (Milestone 2) ----------
  public upsertMember(member: LabMember, initialPassword?: string): void {
    const existing = this.db
      .prepare("SELECT password_hash FROM members WHERE id = ?")
      .get(member.id) as { password_hash?: string | null } | undefined;
    const pwdHash =
      existing?.password_hash ||
      hashPassword(initialPassword || DEFAULT_LAB_PASSCODE);
    const roleLevel = member.roleLevel || (member.id === "chen" ? "admin" : "member");

    this.db
      .prepare(
        `INSERT INTO members (id, name, role, avatar, research_focus, skills_json, password_hash, role_level, wecom_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           role = excluded.role,
           avatar = excluded.avatar,
           research_focus = excluded.research_focus,
           skills_json = excluded.skills_json,
           password_hash = COALESCE(members.password_hash, excluded.password_hash),
           role_level = COALESCE(members.role_level, excluded.role_level),
           wecom_user_id = COALESCE(excluded.wecom_user_id, members.wecom_user_id)`
      )
      .run(
        member.id,
        member.name,
        member.role,
        member.avatar,
        member.researchFocus,
        JSON.stringify(member.skills),
        pwdHash,
        roleLevel,
        member.wecomUserId || null
      );
  }

  public ensureAllMembersHavePasswords(): void {
    const rows = this.db
      .prepare("SELECT id FROM members WHERE password_hash IS NULL OR password_hash = ''")
      .all() as Array<{ id: string }>;
    for (const r of rows) {
      this.db
        .prepare("UPDATE members SET password_hash = ? WHERE id = ?")
        .run(hashPassword(DEFAULT_LAB_PASSCODE), r.id);
    }
  }

  private mapMemberRow(r: Record<string, unknown>): LabMember {
    return {
      id: String(r.id),
      name: String(r.name),
      role: String(r.role),
      avatar: String(r.avatar),
      researchFocus: String(r.research_focus),
      skills: JSON.parse(String(r.skills_json)) as string[],
      roleLevel: (r.role_level === "admin" ? "admin" : "member") as "admin" | "member",
      wecomUserId: r.wecom_user_id ? String(r.wecom_user_id) : null
    };
  }

  public listMembers(): LabMember[] {
    const rows = this.db.prepare("SELECT * FROM members ORDER BY rowid ASC").all() as Array<
      Record<string, unknown>
    >;
    return rows.map((r) => this.mapMemberRow(r));
  }

  public getMember(id: string): LabMember | null {
    const row = this.db.prepare("SELECT * FROM members WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapMemberRow(row) : null;
  }

  public getMemberByWeComUserId(wecomUserId: string): LabMember | null {
    const row = this.db
      .prepare("SELECT * FROM members WHERE wecom_user_id = ? OR id = ?")
      .get(wecomUserId, wecomUserId) as Record<string, unknown> | undefined;
    return row ? this.mapMemberRow(row) : null;
  }

  public authenticateMember(memberId: string, password: string): LabMember | null {
    this.ensureAllMembersHavePasswords();
    const row = this.db.prepare("SELECT * FROM members WHERE id = ?").get(memberId) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    if (!verifyPassword(password, row.password_hash ? String(row.password_hash) : null)) {
      return null;
    }
    return this.mapMemberRow(row);
  }

  public registerMember(input: {
    id: string;
    name: string;
    role: string;
    researchFocus: string;
    skills: string[];
    password: string;
    wecomUserId?: string;
  }): LabMember {
    const cleanId = input.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (!cleanId || cleanId.length < 2) {
      throw new Error("成员账号 ID 需至少 2 位字母或数字（如 wang）");
    }
    if (this.getMember(cleanId)) {
      throw new Error(`账号 ID "${cleanId}" 已存在`);
    }
    if (!input.password || input.password.length < 4) {
      throw new Error("登录密码至少需要 4 位字符");
    }
    const avatar = input.name.trim().slice(0, 1) || cleanId.slice(0, 1).toUpperCase();
    this.upsertMember(
      {
        id: cleanId,
        name: input.name.trim(),
        role: input.role.trim() || "研究生 · 课题组成员",
        avatar,
        researchFocus: input.researchFocus.trim() || "AI / Software Engineering",
        skills: input.skills.length > 0 ? input.skills : ["文献调研"],
        roleLevel: "member",
        wecomUserId: input.wecomUserId?.trim() || null
      },
      input.password
    );
    return this.getMember(cleanId)!;
  }

  public changeMemberPassword(memberId: string, oldPassword: string, newPassword: string): boolean {
    if (!newPassword || newPassword.length < 4) {
      throw new Error("新密码至少需要 4 位字符");
    }
    const verified = this.authenticateMember(memberId, oldPassword);
    if (!verified) return false;
    this.db
      .prepare("UPDATE members SET password_hash = ? WHERE id = ?")
      .run(hashPassword(newPassword), memberId);
    return true;
  }

  public createSession(memberId: string, userAgent?: string): { rawToken: string; expiresAt: string; member: LabMember } {
    const member = this.getMember(memberId);
    if (!member) throw new Error(`Member not found: ${memberId}`);
    const { rawToken, tokenHash, expiresAt } = generateSessionToken();
    this.db
      .prepare(
        `INSERT INTO auth_sessions (token_hash, member_id, expires_at, created_at, user_agent)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(tokenHash, memberId, expiresAt, new Date().toISOString(), (userAgent || "").slice(0, 160));
    return { rawToken, expiresAt, member };
  }

  public resolveSession(rawToken: string | null | undefined): LabMember | null {
    if (!rawToken) return null;
    const tokenHash = hashSessionToken(rawToken);
    const row = this.db
      .prepare("SELECT member_id, expires_at FROM auth_sessions WHERE token_hash = ?")
      .get(tokenHash) as { member_id: string; expires_at: string } | undefined;
    if (!row) return null;
    if (Date.parse(row.expires_at) <= Date.now()) {
      this.db.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(tokenHash);
      return null;
    }
    return this.getMember(row.member_id);
  }

  public revokeSession(rawToken: string | null | undefined): void {
    if (!rawToken) return;
    const tokenHash = hashSessionToken(rawToken);
    this.db.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(tokenHash);
  }

  public logWeComInbound(rec: WeComInboundRecord): void {
    this.db
      .prepare(
        `INSERT INTO wecom_inbound_log (id, sender_id, sender_name, command, raw_text, reply_markdown, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        rec.id,
        rec.senderId,
        rec.senderName,
        rec.command,
        rec.rawText,
        rec.replyMarkdown,
        rec.source,
        rec.createdAt
      );
  }

  public listWeComInbound(limit = 15): WeComInboundRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM wecom_inbound_log ORDER BY created_at DESC LIMIT ?")
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      senderId: String(r.sender_id),
      senderName: String(r.sender_name),
      command: String(r.command),
      rawText: String(r.raw_text),
      replyMarkdown: String(r.reply_markdown),
      source: String(r.source) as WeComInboundRecord["source"],
      createdAt: String(r.created_at)
    }));
  }

  // ---------- Papers ----------
  public savePaper(paper: PaperRecord): PaperRecord {
    this.db
      .prepare(
        `INSERT INTO papers (
          id, external_id, doi, title, authors_json, year, venue, ccf_tier,
          is_closed_access, pdf_url, code_url, citation_count, value_score,
          value_breakdown_json, abstract, method_tags_json, datasets_json,
          metrics_json, referenced_ids_json, related_ids_json, source_provider,
          visibility, owner_id, recommended_by, recommend_reason,
          fulltext_kb_id, pdf_local_path, pdf_parse_engine, extracted_results_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          citation_count = excluded.citation_count,
          value_score = excluded.value_score,
          value_breakdown_json = excluded.value_breakdown_json,
          method_tags_json = excluded.method_tags_json,
          datasets_json = excluded.datasets_json,
          metrics_json = excluded.metrics_json,
          visibility = CASE WHEN papers.visibility = 'lab_public' THEN 'lab_public' ELSE excluded.visibility END,
          recommended_by = COALESCE(excluded.recommended_by, papers.recommended_by),
          recommend_reason = COALESCE(excluded.recommend_reason, papers.recommend_reason),
          fulltext_kb_id = COALESCE(excluded.fulltext_kb_id, papers.fulltext_kb_id),
          pdf_local_path = COALESCE(excluded.pdf_local_path, papers.pdf_local_path),
          pdf_parse_engine = COALESCE(excluded.pdf_parse_engine, papers.pdf_parse_engine),
          extracted_results_json = CASE
            WHEN excluded.extracted_results_json != '[]' THEN excluded.extracted_results_json
            ELSE COALESCE(papers.extracted_results_json, '[]')
          END`
      )
      .run(
        paper.id,
        paper.externalId,
        paper.doi,
        paper.title,
        JSON.stringify(paper.authors),
        paper.year,
        paper.venue,
        paper.ccfTier,
        paper.isClosedAccess ? 1 : 0,
        paper.pdfUrl,
        paper.codeUrl,
        paper.citationCount,
        paper.valueScore,
        JSON.stringify(paper.valueBreakdown),
        paper.abstract,
        JSON.stringify(paper.methodTags),
        JSON.stringify(paper.datasets),
        JSON.stringify(paper.metrics),
        JSON.stringify(paper.referencedIds),
        JSON.stringify(paper.relatedIds),
        paper.sourceProvider,
        paper.visibility,
        paper.ownerId,
        paper.recommendedBy || null,
        paper.recommendReason || null,
        paper.fulltextKbId || null,
        paper.pdfLocalPath || null,
        paper.pdfParseEngine || null,
        JSON.stringify(paper.extractedResults || []),
        paper.createdAt
      );
    return this.getPaper(paper.id)!;
  }

  public attachPdfExtraction(
    paperId: string,
    payload: {
      fulltextKbId: string;
      pdfLocalPath: string;
      pdfParseEngine: string;
      extractedResults: ExtractedMetricRow[];
      datasets?: string[];
      metrics?: string[];
    }
  ): PaperRecord | null {
    const existing = this.getPaper(paperId);
    if (!existing) return null;
    const mergedDatasets = Array.from(
      new Set([...existing.datasets, ...(payload.datasets || [])].filter(Boolean))
    );
    const mergedMetrics = Array.from(
      new Set([...existing.metrics, ...(payload.metrics || [])].filter(Boolean))
    );
    this.db
      .prepare(
        `UPDATE papers
         SET fulltext_kb_id = ?,
             pdf_local_path = ?,
             pdf_parse_engine = ?,
             extracted_results_json = ?,
             datasets_json = ?,
             metrics_json = ?
         WHERE id = ?`
      )
      .run(
        payload.fulltextKbId,
        payload.pdfLocalPath,
        payload.pdfParseEngine,
        JSON.stringify(payload.extractedResults),
        JSON.stringify(mergedDatasets),
        JSON.stringify(mergedMetrics),
        paperId
      );
    return this.getPaper(paperId);
  }

  private mapPaperRow(r: Record<string, unknown>): PaperRecord {
    let extractedResults: ExtractedMetricRow[] = [];
    try {
      extractedResults = JSON.parse(String(r.extracted_results_json || "[]")) as ExtractedMetricRow[];
    } catch {
      extractedResults = [];
    }
    return {
      id: String(r.id),
      externalId: String(r.external_id),
      doi: r.doi ? String(r.doi) : null,
      title: String(r.title),
      authors: JSON.parse(String(r.authors_json)) as string[],
      year: Number(r.year),
      venue: String(r.venue),
      ccfTier: String(r.ccf_tier) as VenueTier,
      isClosedAccess: Number(r.is_closed_access) === 1,
      pdfUrl: r.pdf_url ? String(r.pdf_url) : null,
      codeUrl: r.code_url ? String(r.code_url) : null,
      citationCount: Number(r.citation_count),
      valueScore: Number(r.value_score),
      valueBreakdown: JSON.parse(String(r.value_breakdown_json)) as ValueBreakdown,
      abstract: String(r.abstract),
      methodTags: JSON.parse(String(r.method_tags_json)) as string[],
      datasets: JSON.parse(String(r.datasets_json)) as string[],
      metrics: JSON.parse(String(r.metrics_json)) as string[],
      referencedIds: JSON.parse(String(r.referenced_ids_json)) as string[],
      relatedIds: JSON.parse(String(r.related_ids_json)) as string[],
      sourceProvider: String(r.source_provider) as PaperRecord["sourceProvider"],
      visibility: String(r.visibility) as SpaceVisibility,
      ownerId: String(r.owner_id),
      recommendedBy: r.recommended_by ? String(r.recommended_by) : null,
      recommendReason: r.recommend_reason ? String(r.recommend_reason) : null,
      fulltextKbId: r.fulltext_kb_id ? String(r.fulltext_kb_id) : null,
      pdfLocalPath: r.pdf_local_path ? String(r.pdf_local_path) : null,
      pdfParseEngine: r.pdf_parse_engine ? String(r.pdf_parse_engine) : null,
      extractedResults,
      createdAt: String(r.created_at)
    };
  }

  public getPaper(id: string): PaperRecord | null {
    const row = this.db.prepare("SELECT * FROM papers WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapPaperRow(row) : null;
  }

  public listPapers(filter: {
    space: "personal" | "lab";
    memberId: string;
    query?: string;
    tier?: string;
    closedOnly?: boolean;
  }): PaperRecord[] {
    const conditions: string[] = [];
    const args: Array<string | number> = [];

    if (filter.space === "lab") {
      conditions.push("visibility = 'lab_public'");
    } else {
      conditions.push("owner_id = ?");
      args.push(filter.memberId);
    }

    if (filter.tier && filter.tier !== "all") {
      conditions.push("ccf_tier = ?");
      args.push(filter.tier);
    }
    if (filter.closedOnly) {
      conditions.push("is_closed_access = 1");
    }
    if (filter.query && filter.query.trim()) {
      const q = `%${filter.query.trim()}%`;
      conditions.push("(title LIKE ? OR abstract LIKE ? OR venue LIKE ? OR method_tags_json LIKE ?)");
      args.push(q, q, q, q);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = this.db
      .prepare(`SELECT * FROM papers ${where} ORDER BY value_score DESC, year DESC`)
      .all(...args) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapPaperRow(r));
  }

  public recommendPaperToLab(
    paperId: string,
    memberId: string,
    reason: string
  ): PaperRecord | null {
    const existing = this.getPaper(paperId);
    if (!existing) return null;
    this.db
      .prepare(
        `UPDATE papers
         SET visibility = 'lab_public', recommended_by = ?, recommend_reason = ?
         WHERE id = ?`
      )
      .run(memberId, reason, paperId);
    return this.getPaper(paperId);
  }

  // ---------- IKnowledgeBaseProvider (SQLite FTS5 + Markdown Mirror) ----------
  private computeMdPath(id: string, title: string, visibility: SpaceVisibility, ownerId: string): string {
    const filename = `${slugifyId(title)}_${id.slice(-6)}.md`;
    if (visibility === "lab_public") {
      return path.join(this.kbDir, "lab", filename);
    }
    const personalDir = path.join(this.kbDir, "personal", ownerId);
    fs.mkdirSync(personalDir, { recursive: true });
    return path.join(personalDir, filename);
  }

  private renderMarkdownFile(entry: {
    id: string;
    title: string;
    category: KBCategory;
    tags: string[];
    relatedPaperIds: string[];
    visibility: SpaceVisibility;
    ownerId: string;
    createdAt: string;
    updatedAt: string;
    contentMd: string;
  }): string {
    const frontmatter = [
      "---",
      `id: ${entry.id}`,
      `title: "${entry.title.replace(/"/g, '\\"')}"`,
      `category: ${entry.category}`,
      `visibility: ${entry.visibility}`,
      `owner: ${entry.ownerId}`,
      `tags: [${entry.tags.map((t) => `"${t}"`).join(", ")}]`,
      `related_papers: [${entry.relatedPaperIds.map((p) => `"${p}"`).join(", ")}]`,
      `created_at: ${entry.createdAt}`,
      `updated_at: ${entry.updatedAt}`,
      "---",
      ""
    ].join("\n");
    return `${frontmatter}\n${entry.contentMd.trim()}\n`;
  }

  public async saveEntry(input: CreateKBEntryInput): Promise<KBEntry> {
    const now = new Date().toISOString();
    const id = input.id || `kb_${crypto.randomBytes(4).toString("hex")}`;
    const existing = await this.getEntry(id);
    const createdAt = existing?.createdAt || now;
    const relatedIds = input.relatedPaperIds || [];
    const mdFilePath = this.computeMdPath(id, input.title, input.visibility, input.ownerId);

    // If an old markdown path existed and moved (e.g. promotion), remove old file
    if (existing && existing.mdFilePath !== mdFilePath && fs.existsSync(existing.mdFilePath)) {
      fs.unlinkSync(existing.mdFilePath);
    }

    const fullMd = this.renderMarkdownFile({
      id,
      title: input.title,
      category: input.category,
      tags: input.tags,
      relatedPaperIds: relatedIds,
      visibility: input.visibility,
      ownerId: input.ownerId,
      createdAt,
      updatedAt: now,
      contentMd: input.contentMd
    });
    fs.mkdirSync(path.dirname(mdFilePath), { recursive: true });
    fs.writeFileSync(mdFilePath, fullMd, "utf8");

    this.db
      .prepare(
        `INSERT INTO kb_entries (
          id, title, category, content_md, tags_json, related_paper_ids_json,
          visibility, owner_id, md_file_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          category = excluded.category,
          content_md = excluded.content_md,
          tags_json = excluded.tags_json,
          related_paper_ids_json = excluded.related_paper_ids_json,
          visibility = excluded.visibility,
          md_file_path = excluded.md_file_path,
          updated_at = excluded.updated_at`
      )
      .run(
        id,
        input.title,
        input.category,
        input.contentMd,
        JSON.stringify(input.tags),
        JSON.stringify(relatedIds),
        input.visibility,
        input.ownerId,
        mdFilePath,
        createdAt,
        now
      );

    // Keep FTS5 table synchronized
    this.db.prepare("DELETE FROM kb_fts WHERE entry_id = ?").run(id);
    this.db
      .prepare("INSERT INTO kb_fts (entry_id, title, tags, content_md) VALUES (?, ?, ?, ?)")
      .run(id, input.title, input.tags.join(" "), input.contentMd);

    return (await this.getEntry(id))!;
  }

  private mapKBRow(r: Record<string, unknown>): KBEntry {
    return {
      id: String(r.id),
      title: String(r.title),
      category: String(r.category) as KBCategory,
      contentMd: String(r.content_md),
      tags: JSON.parse(String(r.tags_json)) as string[],
      relatedPaperIds: JSON.parse(String(r.related_paper_ids_json)) as string[],
      visibility: String(r.visibility) as SpaceVisibility,
      ownerId: String(r.owner_id),
      mdFilePath: String(r.md_file_path),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at)
    };
  }

  public async getEntry(id: string): Promise<KBEntry | null> {
    const row = this.db.prepare("SELECT * FROM kb_entries WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapKBRow(row) : null;
  }

  public async searchEntries(params: SearchKBQuery): Promise<KBEntry[]> {
    const conditions: string[] = [];
    const args: Array<string | number> = [];

    if (params.space === "lab") {
      conditions.push("e.visibility = 'lab_public'");
    } else {
      conditions.push("e.owner_id = ?");
      args.push(params.memberId);
    }

    if (params.category && params.category !== "all") {
      conditions.push("e.category = ?");
      args.push(params.category);
    }

    const limit = params.limit || 50;
    const rawQuery = (params.query || "").trim();

    if (rawQuery.length > 0) {
      const ftsExpr = sanitizeFtsQuery(rawQuery);
      if (ftsExpr) {
        try {
          const ftsRows = this.db
            .prepare(
              `SELECT e.* FROM kb_entries e
               JOIN kb_fts f ON f.entry_id = e.id
               WHERE ${conditions.join(" AND ")} AND kb_fts MATCH ?
               ORDER BY e.updated_at DESC
               LIMIT ?`
            )
            .all(...args, ftsExpr, limit) as Array<Record<string, unknown>>;
          if (ftsRows.length > 0) {
            return ftsRows.map((r) => this.mapKBRow(r));
          }
        } catch {
          // Fallback to LIKE for CJK/partial substrings
        }
      }
      const like = `%${rawQuery}%`;
      conditions.push("(e.title LIKE ? OR e.content_md LIKE ? OR e.tags_json LIKE ?)");
      args.push(like, like, like);
    }

    const rows = this.db
      .prepare(
        `SELECT e.* FROM kb_entries e
         WHERE ${conditions.join(" AND ")}
         ORDER BY e.updated_at DESC
         LIMIT ?`
      )
      .all(...args, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => this.mapKBRow(r));
  }

  public async promoteVisibility(
    id: string,
    ownerId: string,
    targetVisibility: SpaceVisibility
  ): Promise<KBEntry | null> {
    const existing = await this.getEntry(id);
    if (!existing) return null;
    if (existing.ownerId !== ownerId && existing.visibility !== "lab_public") {
      throw new Error(`Permission denied: entry ${id} belongs to ${existing.ownerId}`);
    }
    return this.saveEntry({
      id: existing.id,
      title: existing.title,
      category: existing.category,
      contentMd: existing.contentMd,
      tags: existing.tags,
      relatedPaperIds: existing.relatedPaperIds,
      visibility: targetVisibility,
      ownerId: existing.ownerId
    });
  }

  public async exportMarkdown(id: string): Promise<string | null> {
    const entry = await this.getEntry(id);
    if (!entry) return null;
    if (fs.existsSync(entry.mdFilePath)) {
      return fs.readFileSync(entry.mdFilePath, "utf8");
    }
    return this.renderMarkdownFile(entry);
  }

  // ---------- Subscriptions ----------
  public saveSubscription(sub: Omit<SubscriptionRecord, "createdAt"> & { createdAt?: string }): SubscriptionRecord {
    const now = sub.createdAt || new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO subscriptions (
          id, name, query, include_closed_journals, min_tier, cron_expr,
          wecom_push, owner_id, visibility, last_run_at, last_new_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          query = excluded.query,
          include_closed_journals = excluded.include_closed_journals,
          min_tier = excluded.min_tier,
          cron_expr = excluded.cron_expr,
          wecom_push = excluded.wecom_push,
          last_run_at = excluded.last_run_at,
          last_new_count = excluded.last_new_count`
      )
      .run(
        sub.id,
        sub.name,
        sub.query,
        sub.includeClosedJournals ? 1 : 0,
        sub.minTier,
        sub.cronExpr,
        sub.wecomPush ? 1 : 0,
        sub.ownerId,
        sub.visibility,
        sub.lastRunAt,
        sub.lastNewCount,
        now
      );
    return this.getSubscription(sub.id)!;
  }

  public getSubscription(id: string): SubscriptionRecord | null {
    const r = this.db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      name: String(r.name),
      query: String(r.query),
      includeClosedJournals: Number(r.include_closed_journals) === 1,
      minTier: String(r.min_tier) as SubscriptionRecord["minTier"],
      cronExpr: String(r.cron_expr),
      wecomPush: Number(r.wecom_push) === 1,
      ownerId: String(r.owner_id),
      visibility: String(r.visibility) as SpaceVisibility,
      lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
      lastNewCount: Number(r.last_new_count),
      createdAt: String(r.created_at)
    };
  }

  public listSubscriptions(space: "personal" | "lab", memberId: string): SubscriptionRecord[] {
    const rows = (
      space === "lab"
        ? this.db.prepare("SELECT * FROM subscriptions WHERE visibility = 'lab_public' ORDER BY created_at DESC").all()
        : this.db.prepare("SELECT * FROM subscriptions WHERE owner_id = ? ORDER BY created_at DESC").all(memberId)
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      query: String(r.query),
      includeClosedJournals: Number(r.include_closed_journals) === 1,
      minTier: String(r.min_tier) as SubscriptionRecord["minTier"],
      cronExpr: String(r.cron_expr),
      wecomPush: Number(r.wecom_push) === 1,
      ownerId: String(r.owner_id),
      visibility: String(r.visibility) as SpaceVisibility,
      lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
      lastNewCount: Number(r.last_new_count),
      createdAt: String(r.created_at)
    }));
  }

  // ---------- Kanban Tasks ----------
  public upsertKanbanTask(task: Omit<KanbanTask, "updatedAt"> & { updatedAt?: string }): KanbanTask {
    const updatedAt = task.updatedAt || new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO kanban_tasks (
          id, title, stage, priority, summary, owner_id, visibility, linked_kb_id, metrics_badge, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          stage = excluded.stage,
          priority = excluded.priority,
          summary = excluded.summary,
          visibility = excluded.visibility,
          linked_kb_id = excluded.linked_kb_id,
          metrics_badge = excluded.metrics_badge,
          updated_at = excluded.updated_at`
      )
      .run(
        task.id,
        task.title,
        task.stage,
        task.priority,
        task.summary,
        task.ownerId,
        task.visibility,
        task.linkedKbId,
        task.metricsBadge,
        updatedAt
      );
    return this.getKanbanTask(task.id)!;
  }

  public getKanbanTask(id: string): KanbanTask | null {
    const r = this.db.prepare("SELECT * FROM kanban_tasks WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      title: String(r.title),
      stage: String(r.stage) as KanbanStage,
      priority: String(r.priority) as KanbanTask["priority"],
      summary: String(r.summary),
      ownerId: String(r.owner_id),
      visibility: String(r.visibility) as SpaceVisibility,
      linkedKbId: r.linked_kb_id ? String(r.linked_kb_id) : null,
      metricsBadge: r.metrics_badge ? String(r.metrics_badge) : null,
      updatedAt: String(r.updated_at)
    };
  }

  public listKanbanTasks(space: "personal" | "lab", memberId: string): KanbanTask[] {
    const rows = (
      space === "lab"
        ? this.db.prepare("SELECT * FROM kanban_tasks WHERE visibility = 'lab_public' ORDER BY updated_at DESC").all()
        : this.db.prepare("SELECT * FROM kanban_tasks WHERE owner_id = ? ORDER BY updated_at DESC").all(memberId)
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      stage: String(r.stage) as KanbanStage,
      priority: String(r.priority) as KanbanTask["priority"],
      summary: String(r.summary),
      ownerId: String(r.owner_id),
      visibility: String(r.visibility) as SpaceVisibility,
      linkedKbId: r.linked_kb_id ? String(r.linked_kb_id) : null,
      metricsBadge: r.metrics_badge ? String(r.metrics_badge) : null,
      updatedAt: String(r.updated_at)
    }));
  }

  // ---------- Teammate Help / Agent-to-Agent ----------
  public saveHelpRequest(req: HelpRequestRecord): HelpRequestRecord {
    this.db
      .prepare(
        `INSERT INTO help_requests (
          id, from_member_id, target_member_id, topic, context_summary, matched_skill, status, agent_reply, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          agent_reply = excluded.agent_reply`
      )
      .run(
        req.id,
        req.fromMemberId,
        req.targetMemberId,
        req.topic,
        req.contextSummary,
        req.matchedSkill,
        req.status,
        req.agentReply,
        req.createdAt
      );
    return req;
  }

  public listHelpRequests(): HelpRequestRecord[] {
    const rows = this.db.prepare("SELECT * FROM help_requests ORDER BY created_at DESC LIMIT 30").all() as Array<
      Record<string, unknown>
    >;
    return rows.map((r) => ({
      id: String(r.id),
      fromMemberId: String(r.from_member_id),
      targetMemberId: String(r.target_member_id),
      topic: String(r.topic),
      contextSummary: String(r.context_summary),
      matchedSkill: String(r.matched_skill),
      status: String(r.status) as HelpRequestRecord["status"],
      agentReply: String(r.agent_reply),
      createdAt: String(r.created_at)
    }));
  }

  // ---------- WeCom Outbox ----------
  public logWeComOutbox(msg: WeComOutboxRecord): void {
    this.db
      .prepare(
        `INSERT INTO wecom_outbox (
          id, channel, recipient, title, markdown_body, delivery_mode, status, error_message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        msg.id,
        msg.channel,
        msg.recipient,
        msg.title,
        msg.markdownBody,
        msg.deliveryMode,
        msg.status,
        msg.errorMessage,
        msg.createdAt
      );
  }

  public listWeComOutbox(limit = 20): WeComOutboxRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM wecom_outbox ORDER BY created_at DESC LIMIT ?")
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      channel: String(r.channel),
      recipient: String(r.recipient),
      title: String(r.title),
      markdownBody: String(r.markdown_body),
      deliveryMode: String(r.delivery_mode) as WeComOutboxRecord["deliveryMode"],
      status: String(r.status) as WeComOutboxRecord["status"],
      errorMessage: r.error_message ? String(r.error_message) : null,
      createdAt: String(r.created_at)
    }));
  }
}

const MATCH_STOPWORDS = new Set([
  "设计",
  "实验",
  "调优",
  "分析",
  "排查",
  "模型",
  "训练",
  "算法",
  "研究",
  "系统",
  "求教",
  "问题",
  "优化",
  "工具",
  "函数",
  "代码"
]);

export function matchBestTeammate(
  members: LabMember[],
  fromMemberId: string,
  queryText: string
): { member: LabMember | undefined; matchedSkill: string } {
  const candidates = members.filter((m) => m.id !== fromMemberId);
  const hay = queryText.toLowerCase();
  let bestMember = candidates[0] || members[0];
  let bestScore = -1;
  let matchedSkill = bestMember?.skills[0] || "科研协同";

  for (const m of candidates) {
    let score = 0;
    let bestSkillForMember = m.skills[0] || m.researchFocus;
    let bestSkillScore = -1;

    for (const skill of m.skills) {
      let skillScore = 0;
      const lowerSkill = skill.toLowerCase();
      const asciiTokens = lowerSkill.match(/[a-z0-9_.-]{2,}/g) || [];
      for (const tok of asciiTokens) {
        if (hay.includes(tok)) {
          skillScore += 10;
        }
      }
      const cjkSegments = lowerSkill.match(/[\u4e00-\u9fa5]{2,}/g) || [];
      for (const seg of cjkSegments) {
        for (let i = 0; i <= seg.length - 2; i++) {
          const bigram = seg.slice(i, i + 2);
          if (!MATCH_STOPWORDS.has(bigram) && hay.includes(bigram)) {
            skillScore += 4;
          }
        }
      }
      if (skillScore > bestSkillScore) {
        bestSkillScore = skillScore;
        bestSkillForMember = skill;
      }
      score += skillScore;
    }

    const focusTokens = m.researchFocus.toLowerCase().match(/[a-z0-9_.-]{2,}/g) || [];
    for (const tok of focusTokens) {
      if (hay.includes(tok)) {
        score += 5;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMember = m;
      matchedSkill = bestSkillForMember;
    }
  }

  return { member: bestMember, matchedSkill };
}

