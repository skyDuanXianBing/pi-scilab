<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArrowRight,
  Globe,
  KanbanSquare,
  LayoutList,
  Lock,
  Plus,
  Share2
} from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import { apiFetch } from "../../services/api";
import { memberNameById, notify, refreshWorkspace, workspace } from "../../stores/workspace";
import type { KanbanStage, KanbanTask, VisibilityType } from "../../types/scilab";

const STAGES: Array<{ id: KanbanStage; label: string; dotColor: string }> = [
  { id: "lit_review", label: "文献调研", dotColor: "#3b82f6" },
  { id: "ideation", label: "创新点脑暴", dotColor: "#8b5cf6" },
  { id: "experiment", label: "单卡 3090 验证", dotColor: "#f59e0b" },
  { id: "writing", label: "Story 与写作", dotColor: "#06b6d4" },
  { id: "review", label: "审稿与投稿", dotColor: "#10b981" }
];

const viewMode = ref<"board" | "list">("board");
const newDrawerOpen = ref(false);

const formTitle = ref("");
const formStage = ref<KanbanStage>("lit_review");
const formPriority = ref<"P0" | "P1" | "P2">("P1");
const formVisibility = ref<VisibilityType>("lab_public");
const formSummary = ref("");
const formMetrics = ref("");
const submitting = ref(false);

const stageLabelMap = computed(() =>
  Object.fromEntries(STAGES.map((s) => [s.id, s.label]))
);

function tasksInStage(stage: KanbanStage): KanbanTask[] {
  return workspace.kanbanTasks.filter((t) => t.stage === stage);
}

function nextStageOf(stage: KanbanStage): KanbanStage | null {
  const idx = STAGES.findIndex((s) => s.id === stage);
  return idx >= 0 && idx < STAGES.length - 1 ? STAGES[idx + 1].id : null;
}

function openCreate(defaultStage: KanbanStage = "lit_review") {
  formTitle.value = "";
  formStage.value = defaultStage;
  formPriority.value = "P1";
  formVisibility.value = workspace.space === "personal" ? "private" : "lab_public";
  formSummary.value = "";
  formMetrics.value = "";
  newDrawerOpen.value = true;
}

async function createTask() {
  if (!formTitle.value.trim()) return;
  submitting.value = true;
  try {
    await apiFetch("/api/kanban", {
      method: "POST",
      body: JSON.stringify({
        title: formTitle.value.trim(),
        stage: formStage.value,
        priority: formPriority.value,
        visibility: formVisibility.value,
        summary: formSummary.value.trim() || "待推进",
        metricsBadge: formMetrics.value.trim() || undefined,
        ownerId: workspace.memberId
      })
    });
    newDrawerOpen.value = false;
    notify("科研卡片已创建");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "创建失败");
  } finally {
    submitting.value = false;
  }
}

async function moveNext(task: KanbanTask) {
  const next = nextStageOf(task.stage);
  if (!next) return;
  try {
    await apiFetch(`/api/kanban/${encodeURIComponent(task.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ stage: next })
    });
    notify(`已推进至「${stageLabelMap.value[next]}」`);
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "更新失败");
  }
}

async function promoteTask(task: KanbanTask) {
  try {
    await apiFetch(`/api/kanban/${encodeURIComponent(task.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ visibility: "lab_public" })
    });
    notify("已推荐公开至课题组看板");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "操作失败");
  }
}
</script>

<template>
  <div class="view-container">
    <div class="page-header">
      <div>
        <h1 class="page-title">研究流水线看板</h1>
        <p class="page-subtitle">
          从闭源文献调研、创新查重、RTX 3090 消融验证到 Story 写作与投稿的全生命周期追踪
        </p>
      </div>
      <div class="header-actions">
        <div class="segmented">
          <button
            class="segmented-item"
            :class="{ active: viewMode === 'board' }"
            type="button"
            @click="viewMode = 'board'"
          >
            <KanbanSquare :size="13" />
            <span>看板</span>
          </button>
          <button
            class="segmented-item"
            :class="{ active: viewMode === 'list' }"
            type="button"
            @click="viewMode = 'list'"
          >
            <LayoutList :size="13" />
            <span>列表</span>
          </button>
        </div>
        <button class="btn btn-primary" type="button" @click="openCreate()">
          <Plus :size="15" />
          <span>新建任务</span>
        </button>
      </div>
    </div>

    <!-- Board View -->
    <div v-if="viewMode === 'board'" class="board-grid">
      <section v-for="stage in STAGES" :key="stage.id" class="board-column">
        <header class="column-head">
          <div class="column-head-left">
            <span class="stage-dot" :style="{ background: stage.dotColor }" />
            <span class="column-title">{{ stage.label }}</span>
            <span class="column-count tabular">{{ tasksInStage(stage.id).length }}</span>
          </div>
          <button
            class="icon-btn"
            type="button"
            :title="`在${stage.label}新建任务`"
            @click="openCreate(stage.id)"
          >
            <Plus :size="14" />
          </button>
        </header>

        <div class="column-stack">
          <article v-for="task in tasksInStage(stage.id)" :key="task.id" class="task-card">
            <div class="task-top">
              <span
                class="tag"
                :class="
                  task.priority === 'P0'
                    ? 'tag-rose'
                    : task.priority === 'P1'
                      ? 'tag-blue'
                      : 'tag-neutral'
                "
              >
                {{ task.priority }}
              </span>
              <span class="task-owner">{{ memberNameById(task.ownerId) }}</span>
            </div>

            <h3 class="task-title">{{ task.title }}</h3>
            <p class="task-summary">{{ task.summary }}</p>

            <div class="task-foot">
              <div class="task-badges">
                <span class="vis-pill" :title="task.visibility === 'lab_public' ? '课题组公开' : '个人私密'">
                  <Globe v-if="task.visibility === 'lab_public'" :size="12" />
                  <Lock v-else :size="12" />
                </span>
                <span v-if="task.metricsBadge" class="metric-chip tabular">{{ task.metricsBadge }}</span>
              </div>

              <div class="task-ops">
                <button
                  v-if="task.visibility === 'private'"
                  class="btn btn-ghost btn-xs"
                  type="button"
                  title="推荐公开到课题组"
                  @click="promoteTask(task)"
                >
                  <Share2 :size="12" />
                </button>
                <button
                  v-if="nextStageOf(task.stage)"
                  class="btn btn-ghost btn-xs"
                  type="button"
                  @click="moveNext(task)"
                >
                  <span>推进</span>
                  <ArrowRight :size="12" />
                </button>
              </div>
            </div>
          </article>

          <div v-if="tasksInStage(stage.id).length === 0" class="column-empty">暂无任务</div>
        </div>
      </section>
    </div>

    <!-- Compact List View -->
    <div v-else class="table-shell">
      <table class="data-table">
        <thead>
          <tr>
            <th>任务标题</th>
            <th>阶段</th>
            <th>优先级</th>
            <th>负责人</th>
            <th>空间</th>
            <th>指标摘要</th>
            <th style="text-align: right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="task in workspace.kanbanTasks" :key="task.id">
            <td>
              <div class="list-title">{{ task.title }}</div>
              <div class="list-sub">{{ task.summary }}</div>
            </td>
            <td><span class="tag tag-neutral">{{ stageLabelMap[task.stage] }}</span></td>
            <td><span class="tag tag-blue">{{ task.priority }}</span></td>
            <td>{{ memberNameById(task.ownerId) }}</td>
            <td>
              <span class="tag" :class="task.visibility === 'lab_public' ? 'tag-emerald' : 'tag-amber'">
                {{ task.visibility === "lab_public" ? "课题组公开" : "个人私密" }}
              </span>
            </td>
            <td class="tabular">{{ task.metricsBadge || "—" }}</td>
            <td style="text-align: right; white-space: nowrap">
              <button
                v-if="task.visibility === 'private'"
                class="btn btn-ghost btn-xs"
                type="button"
                @click="promoteTask(task)"
              >
                公开
              </button>
              <button
                v-if="nextStageOf(task.stage)"
                class="btn btn-secondary btn-xs"
                type="button"
                @click="moveNext(task)"
              >
                推进
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Create Task Drawer -->
    <SlideDrawer
      :open="newDrawerOpen"
      title="新建科研任务卡片"
      subtitle="私密卡片仅个人可见，实验或构想成熟后可一键公开至课题组看板"
      @close="newDrawerOpen = false"
    >
      <form class="form-stack" @submit.prevent="createTask">
        <label class="field">
          <span class="field-label">任务标题</span>
          <input
            v-model="formTitle"
            class="input"
            type="text"
            placeholder="例如：对比 RepoGraph 与 SWE-agent 在 Defects4J 上的调用链召回"
            required
          />
        </label>
        <div class="form-grid-2">
          <label class="field">
            <span class="field-label">所处阶段</span>
            <select v-model="formStage" class="select">
              <option v-for="s in STAGES" :key="s.id" :value="s.id">{{ s.label }}</option>
            </select>
          </label>
          <label class="field">
            <span class="field-label">优先级</span>
            <select v-model="formPriority" class="select">
              <option value="P0">P0 · 核心主线</option>
              <option value="P1">P1 · 常规推进</option>
              <option value="P2">P2 · 探索备选</option>
            </select>
          </label>
        </div>
        <div class="form-grid-2">
          <label class="field">
            <span class="field-label">可见性</span>
            <select v-model="formVisibility" class="select">
              <option value="lab_public">课题组公共空间</option>
              <option value="private">个人私密空间</option>
            </select>
          </label>
          <label class="field">
            <span class="field-label">关键指标标签（可选）</span>
            <input v-model="formMetrics" class="input" type="text" placeholder="如 VRAM 21GB / Pass@1 +4.2%" />
          </label>
        </div>
        <label class="field">
          <span class="field-label">进展摘要 / 下一步行动</span>
          <textarea v-model="formSummary" class="textarea" rows="4" placeholder="简述当前阻塞点或下一步验证计划..." />
        </label>
        <div style="display: flex; justify-content: flex-end; gap: 8px">
          <button class="btn btn-ghost" type="button" @click="newDrawerOpen = false">取消</button>
          <button class="btn btn-primary" type="submit" :disabled="submitting">创建任务</button>
        </div>
      </form>
    </SlideDrawer>
  </div>
</template>

<style scoped>
.board-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(220px, 1fr));
  gap: 14px;
  align-items: start;
  overflow-x: auto;
  padding-bottom: 12px;
}

.board-column {
  background: var(--bg-sidebar);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 10px;
  min-height: 440px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.column-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px;
}

.column-head-left {
  display: flex;
  align-items: center;
  gap: 7px;
}

.stage-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.column-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-primary);
}

.column-count {
  font-size: 11.5px;
  color: var(--ink-muted);
}

.column-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.task-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 12px;
  box-shadow: var(--shadow-xs);
  transition: border-color 140ms var(--ease-out), box-shadow 140ms var(--ease-out);
}

.task-card:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}

.task-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 7px;
}

.task-owner {
  font-size: 11.5px;
  color: var(--ink-tertiary);
}

.task-title {
  margin: 0 0 6px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.42;
  color: var(--ink-primary);
}

.task-summary {
  margin: 0 0 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ink-tertiary);
}

.task-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
}

.task-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.vis-pill {
  color: var(--ink-muted);
  display: inline-flex;
  align-items: center;
}

.metric-chip {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-secondary);
  background: var(--bg-subtle);
  padding: 1px 6px;
  border-radius: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 115px;
}

.task-ops {
  display: flex;
  align-items: center;
  gap: 2px;
}

.column-empty {
  text-align: center;
  padding: 28px 10px;
  font-size: 12px;
  color: var(--ink-muted);
}

.list-title {
  font-weight: 600;
  color: var(--ink-primary);
}

.list-sub {
  font-size: 12px;
  color: var(--ink-tertiary);
  margin-top: 2px;
}
</style>
