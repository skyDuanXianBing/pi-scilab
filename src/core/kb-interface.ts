export type SpaceVisibility = "private" | "lab_public";

export type KBCategory =
  | "lit_card"
  | "synthesis_survey"
  | "idea_note"
  | "exp_log"
  | "paper_draft"
  | "skill_doc";

export interface KBEntry {
  id: string;
  title: string;
  category: KBCategory;
  contentMd: string;
  tags: string[];
  relatedPaperIds: string[];
  visibility: SpaceVisibility;
  ownerId: string;
  mdFilePath: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateKBEntryInput {
  id?: string;
  title: string;
  category: KBCategory;
  contentMd: string;
  tags: string[];
  relatedPaperIds?: string[];
  visibility: SpaceVisibility;
  ownerId: string;
}

export interface SearchKBQuery {
  query?: string;
  category?: KBCategory | "all";
  space: "personal" | "lab";
  memberId: string;
  limit?: number;
}

/**
 * Pluggable self-hosted Knowledge Base interface.
 * The default implementation uses Node 22 SQLite (FTS5) + local Markdown files.
 * To swap in a future custom KB service (e.g., Qdrant/Milvus/custom Wiki API),
 * implement this interface and register it in daemon.ts.
 */
export interface IKnowledgeBaseProvider {
  readonly providerName: string;
  saveEntry(input: CreateKBEntryInput): Promise<KBEntry>;
  getEntry(id: string): Promise<KBEntry | null>;
  searchEntries(params: SearchKBQuery): Promise<KBEntry[]>;
  promoteVisibility(
    id: string,
    ownerId: string,
    targetVisibility: SpaceVisibility
  ): Promise<KBEntry | null>;
  exportMarkdown(id: string): Promise<string | null>;
}
