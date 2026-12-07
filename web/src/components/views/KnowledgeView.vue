<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { FileText, Globe, Lock, Plus, Search, Share2 } from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import { apiFetch } from "../../services/api";
import { loadKB, notify, refreshWorkspace, workspace } from "../../stores/workspace";
import type { KBCategory, KBEntry, VisibilityType } from "../../types/scilab";

const CATEGORY_LABELS: Record<string, string> = {
  synthesis_survey: "深度综述",
  lit_card: "文献精读卡",
  idea_note: "创新点草稿",
  exp_log: "3090 实验踩坑",
  paper_draft: "论文骨架",
  skill_doc: "团队技能"
};

const searchQuery = ref("");
const categoryFilter = ref("all");
const selectedId = ref<string | null>(null);
const newDrawerOpen = ref(false);

const formTitle = ref("");
const formCategory = ref<KBCategory>("idea_note");
const formVis = ref<VisibilityType>("lab_public");
const formTags = ref("");
const formBody = ref("");
const submitting = ref(false);

const selectedEntry = computed<KBEntry | null>(() => {
  if (workspace.kbEntries.length === 0) return null;
  return (
    workspace.kbEntries.find((e) => e.id === selectedId.value) || workspace.kbEntries[0]
  );
});

watch(
  () => workspace.kbEntries,
  (list) => {
    if (list.length > 0 && !list.some((e) => e.id === selectedId.value)) {
      selectedId.value = list[0].id;
    }
  },
  { immediate: true }
);

async function runSearch() {
  await loadKB({ q: searchQuery.value.trim(), category: categoryFilter.value });
}

function openCreate() {
  formTitle.value = "";
  formCategory.value = "idea_note";
  formVis.value = workspace.space === "personal" ? "private" : "lab_public";
  formTags.value = "";
  formBody.value = "";
  newDrawerOpen.value = true;
}

async function createNote() {
  if (!formTitle.value.trim() || !formBody.value.trim()) return;
  submitting.value = true;
  try {
    const res = await apiFetch<{ entry: KBEntry }>("/api/kb", {
      method: "POST",
      body: JSON.stringify({
        title: formTitle.value.trim(),
        category: formCategory.value,
        visibility: formVis.value,
        tags: formTags.value
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean),
        contentMd: formBody.value,
        ownerId: workspace.memberId
      })
    });
    newDrawerOpen.value = false;
    notify("笔记已保存并同步写出 Markdown 文件");
    await refreshWorkspace();
    selectedId.value = res.entry.id;
  } catch (err) {
    notify(err instanceof Error ? err.message : "保存失败");
  } finally {
    submitting.value = false;
  }
}

async function promoteEntry(entry: KBEntry) {
  try {
    await apiFetch(`/api/kb/${encodeURIComponent(entry.id)}/promote`, {
      method: "POST",
      body: JSON.stringify({ ownerId: workspace.memberId, targetVisibility: "lab_public" })
    });
    notify("已推荐公开至课题组公共知识库");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "操作失败");
  }
}
</script>

<template>
  <div class="kb-split-shell">
    <!-- Left List Pane -->
    <aside class="kb-list-pane">
      <div class="kb-pane-top">
        <div class="kb-pane-title-row">
          <h1 class="kb-pane-title">知识库</h1>
          <button class="btn btn-primary btn-xs" type="button" @click="openCreate">
            <Plus :size="13" />
            <span>新建</span>
          </button>
        </div>

        <form class="kb-search-box" @submit.prevent="runSearch">
          <Search :size="14" class="kb-search-icon" />
          <input
            v-model="searchQuery"
            class="kb-search-input"
            type="search"
            placeholder="FTS5 全文检索..."
            @input="runSearch"
          />
        </form>

        <select v-model="categoryFilter" class="select" style="height: 30px; padding: 2px 8px" @change="runSearch">
          <option value="all">全部分类</option>
          <option v-for="(lbl, key) in CATEGORY_LABELS" :key="key" :value="key">{{ lbl }}</option>
        </select>
      </div>

      <div class="kb-item-list">
        <button
          v-for="entry in workspace.kbEntries"
          :key="entry.id"
          class="kb-list-item"
          :class="{ active: selectedEntry?.id === entry.id }"
          type="button"
          @click="selectedId = entry.id"
        >
          <div class="kb-item-meta">
            <span class="tag tag-neutral">{{ CATEGORY_LABELS[entry.category] || entry.category }}</span>
            <Globe v-if="entry.visibility === 'lab_public'" :size="12" class="vis-ico" />
            <Lock v-else :size="12" class="vis-ico priv" />
          </div>
          <div class="kb-item-title">{{ entry.title }}</div>
          <div class="kb-item-tags">
            <span v-for="t in entry.tags.slice(0, 3)" :key="t">#{{ t }}</span>
          </div>
        </button>

        <div v-if="workspace.kbEntries.length === 0" class="empty-state" style="padding: 36px 12px">
          <p class="empty-state-desc">当前空间暂无匹配笔记</p>
        </div>
      </div>
    </aside>

    <!-- Right Distraction-Free Markdown Reader -->
    <main class="kb-reader-pane">
      <article v-if="selectedEntry" class="kb-doc">
        <header class="kb-doc-header">
          <div class="kb-doc-badges">
            <span class="tag tag-blue">{{ CATEGORY_LABELS[selectedEntry.category] || selectedEntry.category }}</span>
            <span
              class="tag"
              :class="selectedEntry.visibility === 'lab_public' ? 'tag-emerald' : 'tag-amber'"
            >
              {{ selectedEntry.visibility === "lab_public" ? "课题组共享" : "个人私密" }}
            </span>
          </div>

          <button
            v-if="selectedEntry.visibility === 'private'"
            class="btn btn-secondary btn-sm"
            type="button"
            @click="promoteEntry(selectedEntry)"
          >
            <Share2 :size="13" />
            <span>一键推荐公开至课题组库</span>
          </button>
        </header>

        <h2 class="kb-doc-title">{{ selectedEntry.title }}</h2>

        <div class="kb-doc-file">
          <FileText :size="13" />
          <code>{{ selectedEntry.mdFilePath }}</code>
        </div>

        <div class="kb-doc-tags">
          <span v-for="t in selectedEntry.tags" :key="t" class="tag tag-neutral">#{{ t }}</span>
        </div>

        <div class="kb-doc-divider" />

        <div class="md-reader">{{ selectedEntry.contentMd }}</div>
      </article>

      <div v-else class="empty-state" style="height: 100%">
        <p class="empty-state-title">选择左侧条目开始阅读</p>
        <p class="empty-state-desc">
          {{ workspace.bootstrap?.kbProviderName || "通过 IKnowledgeBaseProvider 接口解耦，支持 SQLite FTS5 + 本地 Markdown 双存。" }}
        </p>
      </div>
    </main>

    <!-- New KB Note Drawer -->
    <SlideDrawer
      :open="newDrawerOpen"
      title="记录科研笔记"
      subtitle="同步写入 SQLite FTS5 索引与本地 Obsidian 兼容 Markdown 文件"
      width="520px"
      @close="newDrawerOpen = false"
    >
      <form class="form-stack" @submit.prevent="createNote">
        <label class="field">
          <span class="field-label">标题</span>
          <input v-model="formTitle" class="input" type="text" placeholder="输入笔记标题" required />
        </label>
        <div class="form-grid-2">
          <label class="field">
            <span class="field-label">分类</span>
            <select v-model="formCategory" class="select">
              <option v-for="(lbl, key) in CATEGORY_LABELS" :key="key" :value="key">{{ lbl }}</option>
            </select>
          </label>
          <label class="field">
            <span class="field-label">空间</span>
            <select v-model="formVis" class="select">
              <option value="lab_public">课题组公共空间</option>
              <option value="private">个人私密空间</option>
            </select>
          </label>
        </div>
        <label class="field">
          <span class="field-label">标签（逗号分隔）</span>
          <input v-model="formTags" class="input" type="text" placeholder="如：GRPO, RTX 3090, 消融实验" />
        </label>
        <label class="field">
          <span class="field-label">Markdown 正文</span>
          <textarea v-model="formBody" class="textarea" rows="10" placeholder="# 背景与结论..." required />
        </label>
        <div style="display: flex; justify-content: flex-end; gap: 8px">
          <button class="btn btn-ghost" type="button" @click="newDrawerOpen = false">取消</button>
          <button class="btn btn-primary" type="submit" :disabled="submitting">保存笔记</button>
        </div>
      </form>
    </SlideDrawer>
  </div>
</template>

<style scoped>
.kb-split-shell {
  display: flex;
  height: 100%;
  min-height: 0;
}

.kb-list-pane {
  width: 320px;
  flex-shrink: 0;
  border-right: 1px solid var(--border-subtle);
  background: #fafbfc;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.kb-pane-top {
  padding: 16px 14px 12px;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.kb-pane-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.kb-pane-title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.kb-search-box {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 9px;
  height: 31px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-default);
  background: var(--bg-surface);
}

.kb-search-icon {
  color: var(--ink-muted);
}

.kb-search-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 12.5px;
}

.kb-item-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.kb-list-item {
  width: 100%;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  padding: 10px 11px;
  text-align: left;
  transition: background 120ms var(--ease-out), border-color 120ms var(--ease-out);
}

.kb-list-item:hover {
  background: var(--bg-hover);
}

.kb-list-item.active {
  background: var(--bg-surface);
  border-color: var(--border-default);
  box-shadow: var(--shadow-xs);
}

.kb-item-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 5px;
}

.vis-ico {
  color: var(--ink-muted);
}

.vis-ico.priv {
  color: var(--amber);
}

.kb-item-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-primary);
  line-height: 1.4;
  margin-bottom: 5px;
}

.kb-item-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11px;
  color: var(--ink-tertiary);
}

.kb-reader-pane {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  background: var(--bg-app);
}

.kb-doc {
  max-width: 780px;
  margin: 0 auto;
  padding: 28px 36px 56px;
}

.kb-doc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.kb-doc-badges {
  display: flex;
  align-items: center;
  gap: 6px;
}

.kb-doc-title {
  margin: 0 0 10px;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.35;
}

.kb-doc-file {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ink-tertiary);
  margin-bottom: 12px;
}

.kb-doc-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.kb-doc-divider {
  height: 1px;
  background: var(--border-subtle);
  margin: 20px 0;
}

@media (max-width: 860px) {
  .kb-split-shell {
    flex-direction: column;
    height: auto;
  }
  .kb-list-pane {
    width: 100%;
    max-height: 300px;
    border-right: none;
    border-bottom: 1px solid var(--border-subtle);
  }
  .kb-doc {
    padding: 20px 18px 40px;
  }
}
</style>
