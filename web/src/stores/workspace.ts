import { reactive } from "vue";
import { apiFetch, isStaticDemoMode } from "../services/api";
import type {
  BootstrapPayload,
  HelpRequestRecord,
  KanbanTask,
  KBEntry,
  LabMember,
  NavRoute,
  PaperRecord,
  SpaceType,
  SubscriptionRecord,
  SynthesisResult,
  WeComOutboxRecord
} from "../types/scilab";

export const workspace = reactive({
  activeRoute: "kanban" as NavRoute,
  space: "lab" as SpaceType,
  sidebarCollapsed: false,
  mobileSidebarOpen: false,

  authenticated: false,
  authMember: null as LabMember | null,
  memberId: "chen",
  staticDemo: isStaticDemoMode(),

  bootstrap: null as BootstrapPayload | null,
  kanbanTasks: [] as KanbanTask[],
  papers: [] as PaperRecord[],
  subscriptions: [] as SubscriptionRecord[],
  kbEntries: [] as KBEntry[],
  helpRequests: [] as HelpRequestRecord[],
  wecomOutbox: [] as WeComOutboxRecord[],
  wecomConfig: null as Record<string, unknown> | null,
  wecomStatus: null as BootstrapPayload["wecomStatus"] | null,

  selectedPaperIds: [
    "seed_tpami_2025_sparse",
    "seed_tse_2025_repograph",
    "seed_tosem_2024_repair",
    "seed_iclr_2025_mamba"
  ] as string[],
  synthesisResult: null as SynthesisResult | null,
  /** Set by 文献雷达 so 矩阵与综述 opens its generate panel on arrival. */
  synthesisComposeRequested: false,

  authModalOpen: false,
  authModalAfterLogin: null as (() => void) | null,
  settingsDrawerOpen: false,
  commandPaletteOpen: false,

  loading: false,
  toastMessage: ""
});

let toastTimer: number | null = null;

export function notify(message: string): void {
  workspace.toastMessage = message;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    workspace.toastMessage = "";
  }, 3200);
}

export function buildQuery(extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({
    memberId: workspace.memberId,
    space: workspace.space,
    ...extra
  });
  return params.toString();
}

export function openAuth(afterLogin?: () => void): void {
  workspace.authModalAfterLogin = afterLogin || null;
  workspace.authModalOpen = true;
}

export async function switchSpace(target: SpaceType): Promise<void> {
  if (target === "personal" && !workspace.authenticated) {
    notify("访问个人私密空间前请先登录成员账号");
    openAuth(() => {
      workspace.space = "personal";
      void refreshWorkspace();
    });
    return;
  }
  workspace.space = target;
  await refreshWorkspace();
}

export function toggleTrayPaper(paperId: string): void {
  const idx = workspace.selectedPaperIds.indexOf(paperId);
  if (idx >= 0) {
    workspace.selectedPaperIds.splice(idx, 1);
  } else {
    workspace.selectedPaperIds.push(paperId);
  }
}

export async function loadBootstrap(): Promise<void> {
  const data = await apiFetch<BootstrapPayload>(`/api/bootstrap?${buildQuery()}`);
  workspace.bootstrap = data;
  workspace.staticDemo = Boolean(data.isStaticDemo || isStaticDemoMode());
  workspace.authenticated = Boolean(data.authenticated);
  workspace.authMember = data.authMember || null;
  if (workspace.authMember) {
    workspace.memberId = workspace.authMember.id;
  }
}

export async function loadKanban(): Promise<void> {
  const res = await apiFetch<{ tasks: KanbanTask[] }>(`/api/kanban?${buildQuery()}`);
  workspace.kanbanTasks = res.tasks;
}

export async function loadPapers(filter?: { tier?: string; closedOnly?: boolean; q?: string }): Promise<void> {
  const extra: Record<string, string> = {};
  if (filter?.tier && filter.tier !== "all") extra.tier = filter.tier;
  if (filter?.closedOnly) extra.closedOnly = "1";
  if (filter?.q) extra.q = filter.q;
  const res = await apiFetch<{ papers: PaperRecord[] }>(`/api/papers?${buildQuery(extra)}`);
  workspace.papers = res.papers;
}

export async function loadSubscriptions(): Promise<void> {
  const res = await apiFetch<{ subscriptions: SubscriptionRecord[] }>(`/api/subscriptions?${buildQuery()}`);
  workspace.subscriptions = res.subscriptions;
}

export async function loadKB(filter?: { q?: string; category?: string }): Promise<void> {
  const extra: Record<string, string> = {};
  if (filter?.q) extra.q = filter.q;
  if (filter?.category && filter.category !== "all") extra.category = filter.category;
  const res = await apiFetch<{ entries: KBEntry[] }>(`/api/kb?${buildQuery(extra)}`);
  workspace.kbEntries = res.entries;
}

export async function loadTeamAndWeCom(): Promise<void> {
  const [collab, wc] = await Promise.all([
    apiFetch<{ helpRequests: HelpRequestRecord[] }>("/api/team/collaboration"),
    apiFetch<{
      status: BootstrapPayload["wecomStatus"];
      config: Record<string, unknown>;
      outbox: WeComOutboxRecord[];
    }>("/api/wecom/outbox")
  ]);
  workspace.helpRequests = collab.helpRequests;
  workspace.wecomStatus = wc.status;
  workspace.wecomConfig = wc.config;
  workspace.wecomOutbox = wc.outbox;
}

export async function refreshWorkspace(): Promise<void> {
  workspace.loading = true;
  try {
    await loadBootstrap();
    if (workspace.space === "personal" && !workspace.authenticated) {
      workspace.space = "lab";
      await loadBootstrap();
    }
    await Promise.all([
      loadKanban(),
      loadPapers(),
      loadSubscriptions(),
      loadKB(),
      loadTeamAndWeCom()
    ]);
  } finally {
    workspace.loading = false;
  }
}

export function memberNameById(id: string): string {
  return workspace.bootstrap?.members.find((m) => m.id === id)?.name || id;
}
