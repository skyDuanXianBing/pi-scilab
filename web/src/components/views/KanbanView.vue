<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from "vue";
import { KanbanSquare, LayoutList, Lock, Plus } from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import StageGlyph from "../kanban/StageGlyph.vue";
import PriorityGlyph from "../kanban/PriorityGlyph.vue";
import { apiFetch } from "../../services/api";
import { memberNameById, notify, openAuth, refreshWorkspace, workspace } from "../../stores/workspace";
import type { KanbanStage, KanbanTask, VisibilityType } from "../../types/scilab";

type Priority = "P0" | "P1" | "P2";

const STAGES: Array<{ id: KanbanStage; label: string }> = [
  { id: "lit_review", label: "文献调研" },
  { id: "ideation", label: "创新构思" },
  { id: "experiment", label: "实验验证" },
  { id: "writing", label: "论文写作" },
  { id: "review", label: "审稿投稿" }
];

const PRIORITIES: Array<{ id: Priority; label: string }> = [
  { id: "P0", label: "紧急" },
  { id: "P1", label: "常规" },
  { id: "P2", label: "低" }
];

const PLACEHOLDER_SUMMARY = "待推进";

const viewMode = ref<"board" | "list">("board");

/* ---------------- Derived ---------------- */

const tasksByStage = computed(() => {
  const map = Object.fromEntries(STAGES.map((s) => [s.id, [] as KanbanTask[]])) as Record<
    KanbanStage,
    KanbanTask[]
  >;
  const order: Record<Priority, number> = { P0: 0, P1: 1, P2: 2 };
  for (const t of workspace.kanbanTasks) map[t.stage]?.push(t);
  for (const list of Object.values(map)) list.sort((a, b) => order[a.priority] - order[b.priority]);
  return map;
});

function stageIndex(stage: KanbanStage): number {
  return Math.max(0, STAGES.findIndex((s) => s.id === stage));
}

function stageLabel(stage: KanbanStage): string {
  return STAGES.find((s) => s.id === stage)?.label || stage;
}

function memberAvatar(id: string): string {
  const m = workspace.bootstrap?.members.find((x) => x.id === id);
  return m?.avatar || (m?.name || id).slice(0, 1).toUpperCase();
}

/* ---------------- Drag & drop ----------------
 * The whole board is one drop zone. The target column is resolved purely
 * from the pointer's X position (nearest column), so dropping onto a
 * column header, onto other cards, below the cards, or in the gap between
 * columns all land where the user expects.
 */

const draggingId = ref<string | null>(null);
const overStage = ref<KanbanStage | null>(null);
const boardEl = ref<HTMLElement | null>(null);

function onDragStart(task: KanbanTask, e: DragEvent) {
  draggingId.value = task.id;
  e.dataTransfer?.setData("text/plain", task.id);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
}

function onDragEnd() {
  draggingId.value = null;
  overStage.value = null;
}

function stageAtX(clientX: number): KanbanStage | null {
  const cols = boardEl.value?.querySelectorAll<HTMLElement>("[data-stage]");
  if (!cols?.length) return null;
  let best: KanbanStage | null = null;
  let bestDist = Infinity;
  cols.forEach((col) => {
    const r = col.getBoundingClientRect();
    const dist = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
    if (dist < bestDist) {
      bestDist = dist;
      best = col.dataset.stage as KanbanStage;
    }
  });
  return best;
}

function onBoardDragOver(e: DragEvent) {
  if (!draggingId.value) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  const stage = stageAtX(e.clientX);
  if (stage !== overStage.value) overStage.value = stage;
}

function onBoardDragLeave(e: DragEvent) {
  const board = e.currentTarget as HTMLElement;
  if (!board.contains(e.relatedTarget as Node | null)) overStage.value = null;
}

async function onBoardDrop(e: DragEvent) {
  const id = draggingId.value;
  const stage = stageAtX(e.clientX) || overStage.value;
  onDragEnd();
  const task = workspace.kanbanTasks.find((t) => t.id === id);
  if (!task || !stage || task.stage === stage) return;
  await patchTask(task, { stage });
}

/* ---------------- Persistence ---------------- */

async function patchTask(task: KanbanTask, fields: Partial<KanbanTask>): Promise<boolean> {
  const previous = { ...task };
  Object.assign(task, fields);
  try {
    await apiFetch(`/api/kanban/${encodeURIComponent(task.id)}`, {
      method: "PATCH",
      body: JSON.stringify(fields)
    });
    return true;
  } catch (err) {
    Object.assign(task, previous);
    notify(err instanceof Error ? err.message : "保存失败");
    return false;
  }
}

/* ---------------- Detail / create panel ---------------- */

const panelOpen = ref(false);
const panelMode = ref<"edit" | "create">("edit");
const activeId = ref<string | null>(null);
const submitting = ref(false);
const titleInput = ref<HTMLTextAreaElement | null>(null);

const draft = reactive({
  title: "",
  stage: "lit_review" as KanbanStage,
  priority: "P1" as Priority,
  visibility: "lab_public" as VisibilityType,
  metricsBadge: "",
  summary: ""
});

const activeTask = computed(() => workspace.kanbanTasks.find((t) => t.id === activeId.value) || null);
const draftOwnerId = computed(() =>
  panelMode.value === "edit" && activeTask.value ? activeTask.value.ownerId : workspace.memberId
);

function openTask(task: KanbanTask) {
  panelMode.value = "edit";
  activeId.value = task.id;
  draft.title = task.title;
  draft.stage = task.stage;
  draft.priority = task.priority;
  draft.visibility = task.visibility;
  draft.metricsBadge = task.metricsBadge || "";
  draft.summary = task.summary === PLACEHOLDER_SUMMARY ? "" : task.summary;
  panelOpen.value = true;
}

function openCreate(stage: KanbanStage = "lit_review") {
  panelMode.value = "create";
  activeId.value = null;
  draft.title = "";
  draft.stage = stage;
  draft.priority = "P1";
  draft.visibility = workspace.space === "personal" ? "private" : "lab_public";
  draft.metricsBadge = "";
  draft.summary = "";
  panelOpen.value = true;
  void nextTick(() => titleInput.value?.focus());
}

function closePanel() {
  panelOpen.value = false;
}

/** In edit mode every change is saved in place; create mode waits for submit. */
async function commit(field: "title" | "stage" | "priority" | "visibility" | "metricsBadge" | "summary") {
  if (panelMode.value !== "edit" || !activeTask.value) return;
  const task = activeTask.value;
  let value: string | null = draft[field];
  if (field === "title") {
    value = draft.title.trim();
    if (!value) {
      draft.title = task.title;
      return;
    }
  }
  if (field === "metricsBadge") value = draft.metricsBadge.trim() || null;
  if (field === "summary") value = draft.summary.trim() || PLACEHOLDER_SUMMARY;
  const current = (task as unknown as Record<string, unknown>)[field] ?? null;
  if (current === value) return;
  const ok = await patchTask(task, { [field]: value } as Partial<KanbanTask>);
  if (!ok) openTask(task);
  else if (field === "visibility") notify(value === "lab_public" ? "已公开到课题组" : "已设为仅自己可见");
}

function setVisibility(v: VisibilityType) {
  if (v === "private" && !workspace.authenticated) {
    openAuth();
    return;
  }
  draft.visibility = v;
  void commit("visibility");
}

async function submitCreate() {
  if (!draft.title.trim() || submitting.value) return;
  submitting.value = true;
  try {
    await apiFetch("/api/kanban", {
      method: "POST",
      body: JSON.stringify({
        title: draft.title.trim(),
        stage: draft.stage,
        priority: draft.priority,
        visibility: draft.visibility,
        summary: draft.summary.trim() || undefined,
        metricsBadge: draft.metricsBadge.trim() || undefined,
        ownerId: workspace.memberId
      })
    });
    panelOpen.value = false;
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "创建失败");
  } finally {
    submitting.value = false;
  }
}

function onTitleKeydown(e: KeyboardEvent) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    if (panelMode.value === "create") void submitCreate();
    else (e.target as HTMLTextAreaElement).blur();
  }
}

function onPanelKeydown(e: KeyboardEvent) {
  if (panelMode.value === "create" && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    void submitCreate();
  }
}

/* Auto-growing borderless textareas */
function resize(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}
const vAutogrow = {
  mounted(el: HTMLTextAreaElement) {
    resize(el);
    el.addEventListener("input", () => resize(el));
  },
  updated(el: HTMLTextAreaElement) {
    resize(el);
  }
};

/* "C" creates a task, as in Linear */
function onGlobalKeydown(e: KeyboardEvent) {
  if (e.key !== "c" || e.metaKey || e.ctrlKey || e.altKey) return;
  const el = e.target as HTMLElement | null;
  if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
  if (panelOpen.value || workspace.commandPaletteOpen || workspace.authModalOpen || workspace.settingsDrawerOpen) return;
  e.preventDefault();
  openCreate();
}

onMounted(() => window.addEventListener("keydown", onGlobalKeydown));
onUnmounted(() => window.removeEventListener("keydown", onGlobalKeydown));
</script>

<template>
  <div class="view-container kanban">
    <div class="page-header">
      <h1 class="page-title">研究看板</h1>
      <div class="header-actions">
        <div class="view-switch" role="group" aria-label="视图">
          <button
            type="button"
            :class="{ active: viewMode === 'board' }"
            title="看板"
            @click="viewMode = 'board'"
          >
            <KanbanSquare :size="15" :stroke-width="1.6" />
          </button>
          <button
            type="button"
            :class="{ active: viewMode === 'list' }"
            title="列表"
            @click="viewMode = 'list'"
          >
            <LayoutList :size="15" :stroke-width="1.6" />
          </button>
        </div>
        <button class="btn btn-primary btn-sm" type="button" title="新建任务 (C)" @click="openCreate()">
          <Plus :size="14" :stroke-width="2" />
          <span>新建</span>
        </button>
      </div>
    </div>

    <!-- Board -->
    <div
      v-if="viewMode === 'board'"
      ref="boardEl"
      class="board"
      :class="{ 'is-dragging': draggingId }"
      @dragover="onBoardDragOver"
      @dragleave="onBoardDragLeave"
      @drop.prevent="onBoardDrop"
    >
      <section
        v-for="stage in STAGES"
        :key="stage.id"
        class="column"
        :class="{ 'is-over': overStage === stage.id && draggingId }"
        :data-stage="stage.id"
      >
        <header class="column-head">
          <StageGlyph :index="stageIndex(stage.id)" />
          <span class="column-title">{{ stage.label }}</span>
          <span class="column-count tabular">{{ tasksByStage[stage.id].length }}</span>
          <button class="column-add" type="button" :title="`添加到${stage.label}`" @click="openCreate(stage.id)">
            <Plus :size="14" :stroke-width="1.8" />
          </button>
        </header>

        <div class="column-body">
          <article
            v-for="task in tasksByStage[stage.id]"
            :key="task.id"
            class="card"
            :class="{ dragging: draggingId === task.id }"
            draggable="true"
            tabindex="0"
            @dragstart="onDragStart(task, $event)"
            @dragend="onDragEnd"
            @click="openTask(task)"
            @keydown.enter="openTask(task)"
          >
            <h3 class="card-title">{{ task.title }}</h3>
            <div class="card-meta">
              <PriorityGlyph :priority="task.priority" />
              <Lock v-if="task.visibility === 'private'" :size="12" :stroke-width="1.8" class="card-lock" />
              <span class="card-spacer" />
              <span class="avatar" :title="memberNameById(task.ownerId)">{{ memberAvatar(task.ownerId) }}</span>
            </div>
          </article>
        </div>
      </section>
    </div>

    <!-- List -->
    <div v-else class="list">
      <template v-for="stage in STAGES" :key="stage.id">
        <section v-if="tasksByStage[stage.id].length" class="list-group">
          <header class="list-group-head">
            <StageGlyph :index="stageIndex(stage.id)" />
            <span class="column-title">{{ stage.label }}</span>
            <span class="column-count tabular">{{ tasksByStage[stage.id].length }}</span>
          </header>
          <button
            v-for="task in tasksByStage[stage.id]"
            :key="task.id"
            class="list-row"
            type="button"
            @click="openTask(task)"
          >
            <PriorityGlyph :priority="task.priority" />
            <span class="list-title">{{ task.title }}</span>
            <Lock v-if="task.visibility === 'private'" :size="12" :stroke-width="1.8" class="card-lock" />
            <span class="avatar" :title="memberNameById(task.ownerId)">{{ memberAvatar(task.ownerId) }}</span>
          </button>
        </section>
      </template>
      <div v-if="!workspace.kanbanTasks.length" class="list-empty">还没有任务</div>
    </div>

    <!-- Detail / Create panel -->
    <SlideDrawer :open="panelOpen" width="560px" @close="closePanel">
      <template #header>
        <div class="panel-crumb">
          <template v-if="panelMode === 'edit'">
            <StageGlyph :index="stageIndex(draft.stage)" :size="13" />
            <span>{{ stageLabel(draft.stage) }}</span>
          </template>
          <span v-else>新建任务</span>
        </div>
      </template>

      <div class="panel" @keydown="onPanelKeydown">
        <textarea
          ref="titleInput"
          v-model="draft.title"
          v-autogrow
          class="panel-title"
          rows="1"
          placeholder="任务标题"
          @keydown="onTitleKeydown"
          @blur="commit('title')"
        />

        <dl class="props">
          <dt>阶段</dt>
          <dd>
            <label class="prop-control">
              <StageGlyph :index="stageIndex(draft.stage)" :size="13" />
              <select v-model="draft.stage" @change="commit('stage')">
                <option v-for="s in STAGES" :key="s.id" :value="s.id">{{ s.label }}</option>
              </select>
            </label>
          </dd>

          <dt>优先级</dt>
          <dd>
            <label class="prop-control">
              <PriorityGlyph :priority="draft.priority" :size="13" />
              <select v-model="draft.priority" @change="commit('priority')">
                <option v-for="p in PRIORITIES" :key="p.id" :value="p.id">{{ p.label }}</option>
              </select>
            </label>
          </dd>

          <dt>负责人</dt>
          <dd>
            <span class="prop-static">
              <span class="avatar">{{ memberAvatar(draftOwnerId) }}</span>
              {{ memberNameById(draftOwnerId) }}
            </span>
          </dd>

          <dt>可见</dt>
          <dd>
            <div class="vis-switch" role="group">
              <button
                type="button"
                :class="{ active: draft.visibility === 'lab_public' }"
                @click="setVisibility('lab_public')"
              >
                课题组
              </button>
              <button
                type="button"
                :class="{ active: draft.visibility === 'private' }"
                @click="setVisibility('private')"
              >
                仅自己
              </button>
            </div>
          </dd>

          <dt>指标</dt>
          <dd>
            <input
              v-model="draft.metricsBadge"
              class="prop-input tabular"
              type="text"
              placeholder="未填写"
              @blur="commit('metricsBadge')"
              @keydown.enter="($event.target as HTMLInputElement).blur()"
            />
          </dd>
        </dl>

        <textarea
          v-model="draft.summary"
          v-autogrow
          class="panel-notes"
          rows="3"
          placeholder="添加描述…"
          @blur="commit('summary')"
        />
      </div>

      <template v-if="panelMode === 'create'" #footer>
        <button class="btn btn-ghost btn-sm" type="button" @click="closePanel">取消</button>
        <button
          class="btn btn-primary btn-sm"
          type="button"
          :disabled="!draft.title.trim() || submitting"
          @click="submitCreate"
        >
          创建
        </button>
      </template>
    </SlideDrawer>
  </div>
</template>

<style scoped>
/* ---------- Header controls ---------- */
.view-switch {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: rgba(24, 24, 27, 0.045);
}

.view-switch button {
  width: 30px;
  height: 26px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-tertiary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all 140ms var(--ease-out);
}

.view-switch button.active {
  background: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: var(--shadow-xs);
}

/* ---------- Board ---------- */
.board {
  display: grid;
  grid-template-columns: repeat(5, minmax(184px, 1fr));
  gap: 4px;
  align-items: stretch;
  min-height: calc(100vh - 200px);
  margin: 0 -6px;
  overflow-x: auto;
  scrollbar-width: none;
}

.column {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 4px 6px 6px;
  border-radius: var(--radius-lg);
  transition: background 160ms var(--ease-out), box-shadow 160ms var(--ease-out);
}

.board.is-dragging .column {
  cursor: grabbing;
}

.column.is-over {
  background: rgba(24, 24, 27, 0.035);
  box-shadow: inset 0 0 0 1px var(--border-subtle);
}

.column-head,
.list-group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 4px;
  margin-bottom: 6px;
}

.column-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-primary);
}

.column-count {
  font-size: 12.5px;
  color: var(--ink-muted);
}

.column-add {
  margin-left: auto;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-tertiary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 140ms var(--ease-out), background 140ms var(--ease-out);
}

.column:hover .column-add,
.column-add:focus-visible {
  opacity: 1;
}

.board.is-dragging .column-add {
  opacity: 0;
}

.column-add:hover {
  background: var(--bg-hover);
  color: var(--ink-primary);
}

.column-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.board::-webkit-scrollbar {
  display: none;
}

/* ---------- Card ---------- */
.card {
  padding: 13px 14px 12px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-xs);
  cursor: pointer;
  outline: none;
  transition: border-color 160ms var(--ease-out), box-shadow 160ms var(--ease-out),
    opacity 160ms var(--ease-out);
}

.card:hover,
.card:focus-visible {
  border-color: var(--border-default);
  box-shadow: var(--shadow-sm);
}

.card.dragging {
  opacity: 0.4;
}

.card-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--ink-primary);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
}

.card-spacer {
  flex: 1;
}

.card-lock {
  color: var(--ink-muted);
  flex-shrink: 0;
}

.avatar {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  color: var(--ink-secondary);
  font-size: 10.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* ---------- List ---------- */
.list {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.list-group-head {
  padding: 0 12px;
  margin-bottom: 2px;
}

.list-row {
  width: 100%;
  height: 44px;
  padding: 0 12px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
  color: var(--ink-primary);
  transition: background 120ms var(--ease-out);
}

.list-row:hover {
  background: var(--bg-hover);
}

.list-title {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.list-empty {
  padding: 80px 0;
  text-align: center;
  color: var(--ink-muted);
}

/* ---------- Panel ---------- */
.panel-crumb {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

.panel {
  display: flex;
  flex-direction: column;
}

.panel-title,
.panel-notes {
  width: 100%;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  padding: 0;
  overflow: hidden;
  color: var(--ink-primary);
}

.panel-title {
  font-size: 22px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.018em;
}

.panel-title::placeholder,
.panel-notes::placeholder,
.prop-input::placeholder {
  color: var(--ink-muted);
}

.props {
  display: grid;
  grid-template-columns: 88px 1fr;
  align-items: center;
  row-gap: 4px;
  margin: 28px 0;
  padding-bottom: 28px;
  border-bottom: 1px solid var(--border-subtle);
}

.props dt {
  font-size: 13px;
  color: var(--ink-tertiary);
}

.props dd {
  margin: 0;
  min-width: 0;
}

.prop-control,
.prop-static,
.prop-input {
  height: 32px;
  padding: 0 8px;
  margin-left: -8px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--ink-primary);
}

.prop-control {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  transition: background 120ms var(--ease-out);
}

.prop-control:hover,
.prop-input:hover {
  background: var(--bg-hover);
}

.prop-control select {
  appearance: none;
  border: none;
  outline: none;
  background: transparent;
  padding: 0;
  font-size: 13px;
  color: var(--ink-primary);
  cursor: pointer;
}

.prop-static {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.prop-input {
  width: calc(100% + 8px);
  border: none;
  outline: none;
  background: transparent;
  font-size: 13px;
  transition: background 120ms var(--ease-out);
}

.prop-input:focus {
  background: var(--bg-hover);
}

.vis-switch {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: rgba(24, 24, 27, 0.045);
}

.vis-switch button {
  height: 26px;
  padding: 0 12px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-tertiary);
  font-size: 12.5px;
  transition: all 140ms var(--ease-out);
}

.vis-switch button.active {
  background: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: var(--shadow-xs);
}

.panel-notes {
  font-size: 14px;
  line-height: 1.75;
  min-height: 120px;
}

@media (max-width: 900px) {
  .board {
    grid-template-columns: repeat(5, 248px);
  }
}
</style>
