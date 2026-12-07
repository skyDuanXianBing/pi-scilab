export type SpaceType = "lab" | "personal";
export type VisibilityType = "lab_public" | "private";
export type NavRoute =
  | "kanban"
  | "literature"
  | "synthesis"
  | "kb"
  | "agents"
  | "team";

export type KanbanStage =
  | "lit_review"
  | "ideation"
  | "experiment"
  | "writing"
  | "review";

export type KBCategory =
  | "lit_card"
  | "synthesis_survey"
  | "idea_note"
  | "exp_log"
  | "paper_draft"
  | "skill_doc";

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

export interface ExtractedMetricRow {
  dataset: string;
  metric: string;
  value: string;
  baseline: string;
  source: string;
}

export interface PaperRecord {
  id: string;
  title: string;
  authors?: string[];
  year: number;
  venue: string;
  ccfTier: string;
  isClosedAccess: boolean;
  pdfUrl?: string | null;
  codeUrl?: string | null;
  citationCount: number;
  valueScore: number;
  valueBreakdown?: Record<string, number>;
  abstract: string;
  methodTags: string[];
  datasets: string[];
  metrics: string[];
  visibility: VisibilityType;
  ownerId: string;
  recommendReason?: string | null;
  fulltextKbId?: string | null;
  pdfParseEngine?: string | null;
  extractedResults?: ExtractedMetricRow[];
}

export interface RelatedPaperItem {
  relationType: string;
  similarityScore: number;
  paper: PaperRecord;
}

export interface SubscriptionRecord {
  id: string;
  name: string;
  query: string;
  includeClosedJournals: boolean;
  minTier: string;
  cronExpr: string;
  wecomPush: boolean;
  ownerId: string;
  visibility: VisibilityType;
  lastRunAt?: string | null;
  lastNewCount: number;
}

export interface KBEntry {
  id: string;
  title: string;
  category: KBCategory;
  contentMd: string;
  tags: string[];
  visibility: VisibilityType;
  ownerId: string;
  mdFilePath: string;
  updatedAt?: string;
}

export interface KanbanTask {
  id: string;
  title: string;
  stage: KanbanStage;
  priority: "P0" | "P1" | "P2";
  summary: string;
  ownerId: string;
  visibility: VisibilityType;
  metricsBadge?: string | null;
}

export interface HelpRequestRecord {
  id: string;
  fromMemberId: string;
  targetMemberId: string;
  topic: string;
  contextSummary: string;
  matchedSkill: string;
  status: string;
  agentReply: string;
  createdAt?: string;
}

export interface WeComOutboxRecord {
  id: string;
  recipient: string;
  title: string;
  markdownBody: string;
  deliveryMode: string;
  status: string;
  createdAt: string;
}

export interface SynthesisMatrixRow {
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
}

export interface SynthesisResult {
  kbEntry: KBEntry;
  engineMode: string;
  matrix: SynthesisMatrixRow[];
  taxonomy: Array<{
    paradigm: string;
    paperCount: number;
    coreMechanismSummary: string;
    papers: Array<{ id?: string; title: string; year: number; venue?: string }>;
  }>;
  timeline: Array<{
    year: number;
    milestones: Array<{
      title: string;
      venue: string;
      ccfTier: string;
      keyShift: string;
    }>;
  }>;
  gapsAndIdeas: string[];
  markdownReport?: string;
}

export interface LlmPreset {
  id: string;
  label: string;
  defaultModel: string;
  defaultBaseUrl: string;
  suggestedModels: string[];
  notes: string;
}

export interface LlmConfigPublic {
  provider: string;
  providerLabel: string;
  model: string;
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  hasOpenalexKey: boolean;
  openalexKeyMasked: string;
  pdfEngine: string;
  presets: LlmPreset[];
  envWizardSnippet: string;
}

export interface PdfEngineDetection {
  pythonVersion: string;
  mineru: { available: boolean };
  pymupdf: { available: boolean; version?: string | null };
  pypdf: { available: boolean };
  recommended: string;
}

export interface PiRuntimeStatus {
  piPackageVersion: string;
  configuredProvider: string;
  configuredModel: string;
  activeLlmReady: boolean;
  extensions: Array<{
    name: string;
    tools: string[];
    commands: string[];
    events: string[];
  }>;
  skills: Array<{
    name: string;
    description: string;
    filePath: string;
    fullContent: string;
  }>;
  modes: Array<{
    id: string;
    label: string;
    activeTools: string[];
    description: string;
  }>;
}

export interface BootstrapPayload {
  isStaticDemo?: boolean;
  authenticated: boolean;
  authMember: LabMember | null;
  defaultPasscodeHint?: string | null;
  members: LabMember[];
  currentMember: LabMember;
  space: SpaceType;
  kbProviderName: string;
  piStatus: PiRuntimeStatus;
  llmConfig: LlmConfigPublic;
  pdfEngines: PdfEngineDetection;
  wecomStatus: {
    activeMode: string;
    callbackConfigured?: boolean;
    targetGroup: string;
  };
  counts: {
    papers: number;
    closedPapers: number;
    parsedPdfPapers?: number;
    kbEntries: number;
    subscriptions: number;
    kanbanTasks: number;
    helpRequests: number;
    wecomOutbox: number;
  };
}
