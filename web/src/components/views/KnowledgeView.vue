<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { Lock, Plus, Search } from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import MarkdownView from "../MarkdownView.vue";
import { apiFetch } from "../../services/api";
import { loadKB, memberNameById, notify, openAuth, refreshWorkspace, workspace } from "../../stores/workspace";
import type { KBCategory, KBEntry, VisibilityType } from "../../types/scilab";
import { relativeTime } from "../../utils/format";

const CATEGORIES: Array<{ id: KBCategory; label: string }> = [
  { id: "synthesis_survey", label: "综述" },
  { id: "lit_card", label: "精读" },
  { id: "idea_note", label: "想法" },
  { id: "exp_log", label: "实验" },
  { id: "paper_draft", label: "写作" },
  { id: "skill_doc", label: "技能" }
];

function categoryLabel(c: string): string {
  return CATEGORIES.find((x) => x.id === c)?.label || c;
}

/* ---------------- Search & filter ---------------- */

const query = ref("");
const category = ref<"all" | KBCategory>("all");
let searchTimer: number | null = null;

function reload() {
  void loadKB({ q: query.value.trim(), category: category.value });
}

function onQueryInput() {
  if (searchTimer) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(reload, 220);
}

function setCategory(c: "all" | KBCategory) {
  category.value = c;
  reload();
}

const entries = computed(() =>
  [...workspace.kbEntries].sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
);

/* ---------------- Reader ---------------- */

const openId = ref<string | null>(null);
const reading = computed<KBEntry | null>(() => workspace.kbEntries.find((e) => e.id === openId.value) || null);

/** Drop a leading "# Title" line that just repeats the entry title. */
function bodyOf(e: KBEntry): string {
  const lines = (e.contentMd || "").split("\n");
  if (lines[0]?.startsWith("# ")) lines.shift();
  return lines.join("\n").trim();
}

const canPromote = computed(
  () => reading.value?.visibility === "private" && reading.value.ownerId === workspace.memberId
);

async function promote(entry: KBEntry) {
  try {
    await apiFetch(`/api/kb/${encodeURIComponent(entry.id)}/promote`, {
      method: "POST",
      body: JSON.stringify({ ownerId: workspace.memberId, targetVisibility: "lab_public" })
    });
    notify("已推荐到课题组");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "操作失败");
  }
}

/* ---------------- Create ---------------- */

const createOpen = ref(false);
const submitting = ref(false);
const titleInput = ref<HTMLInputElement | null>(null);
const draft = ref({
  title: "",
  category: "idea_note" as KBCategory,
  visibility: "lab_public" as VisibilityType,
  tags: "",
  body: ""
});

function openCreate() {
  draft.value = {
    title: "",
    category: "idea_note",
    visibility: workspace.space === "personal" ? "private" : "lab_public",
    tags: "",
    body: ""
  };
  createOpen.value = true;
  void nextTick(() => titleInput.value?.focus());
}

function setVisibility(v: VisibilityType) {
  if (v === "private" && !workspace.authenticated) {
    openAuth(() => {
      draft.value.visibility = "private";
    });
    return;
  }
  draft.value.visibility = v;
}

const canCreate = computed(
  () => draft.value.title.trim().length > 0 && draft.value.body.trim().length > 0 && !submitting.value
);

async function createNote() {
  if (!canCreate.value) return;
  submitting.value = true;
  try {
    const res = await apiFetch<{ entry: KBEntry }>("/api/kb", {
      method: "POST",
      body: JSON.stringify({
        title: draft.value.title.trim(),
        category: draft.value.category,
        visibility: draft.value.visibility,
        tags: draft.value.tags
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean),
        contentMd: draft.value.body,
        ownerId: workspace.memberId
      })
    });
    createOpen.value = false;
    notify("已保存");
    await refreshWorkspace();
    openId.value = res.entry.id;
  } catch (err) {
    notify(err instanceof Error ? err.message : "保存失败");
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="view-container">
    <div class="page-header">
      <h1 class="page-title">知识库</h1>
      <div class="header-actions">
        <button class="btn btn-primary btn-sm" type="button" @click="openCreate">
          <Plus :size="14" :stroke-width="2" />
          <span>新建</span>
        </button>
      </div>
    </div>

    <div class="q-toolbar">
      <label class="q-search">
        <Search :size="15" :stroke-width="1.6" />
        <input v-model="query" type="text" placeholder="搜索笔记" @input="onQueryInput" />
      </label>
      <div class="q-tabs" role="tablist">
        <button type="button" role="tab" :class="{ active: category === 'all' }" @click="setCategory('all')">
          全部
        </button>
        <button
          v-for="c in CATEGORIES"
          :key="c.id"
          type="button"
          role="tab"
          :class="{ active: category === c.id }"
          @click="setCategory(c.id)"
        >
          {{ c.label }}
        </button>
      </div>
    </div>

    <div
      v-for="e in entries"
      :key="e.id"
      class="q-row"
      role="button"
      tabindex="0"
      @click="openId = e.id"
      @keydown.enter="openId = e.id"
    >
      <span class="q-row-title">{{ e.title }}</span>
      <Lock v-if="e.visibility === 'private'" :size="12" :stroke-width="1.8" class="q-row-icon" />
      <span class="q-row-meta kb-cat">{{ categoryLabel(e.category) }}</span>
      <span class="q-row-meta kb-time">{{ relativeTime(e.updatedAt) }}</span>
    </div>

    <div v-if="!entries.length" class="q-empty">
      <p>{{ query.trim() ? "没有匹配的笔记" : "还没有笔记" }}</p>
    </div>

    <!-- Reader -->
    <SlideDrawer :open="Boolean(reading)" width="720px" @close="openId = null">
      <template #header>
        <span v-if="reading" class="q-crumb">
          {{ categoryLabel(reading.category) }} · {{ reading.visibility === "lab_public" ? "课题组" : "仅自己" }}
        </span>
      </template>

      <article v-if="reading" class="reader">
        <h2 class="q-title">{{ reading.title }}</h2>
        <p class="reader-meta">
          {{ memberNameById(reading.ownerId) }}
          <template v-if="reading.updatedAt"> · {{ relativeTime(reading.updatedAt) }}</template>
        </p>
        <p v-if="reading.tags.length" class="reader-tags">
          <span v-for="t in reading.tags" :key="t">{{ t }}</span>
        </p>
        <MarkdownView class="reader-body" :source="bodyOf(reading)" />
      </article>

      <template v-if="canPromote && reading" #footer>
        <button class="btn btn-primary btn-sm" type="button" @click="promote(reading)">推荐到课题组</button>
      </template>
    </SlideDrawer>

    <!-- Create -->
    <SlideDrawer :open="createOpen" width="640px" @close="createOpen = false">
      <template #header>
        <span class="q-crumb">新建笔记</span>
      </template>

      <div @keydown.meta.enter="createNote" @keydown.ctrl.enter="createNote">
        <input ref="titleInput" v-model="draft.title" class="q-title-input" type="text" placeholder="标题" />

        <dl class="q-props">
          <dt>分类</dt>
          <dd>
            <select v-model="draft.category" class="q-prop-select">
              <option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ c.label }}</option>
            </select>
          </dd>
          <dt>可见</dt>
          <dd>
            <div class="q-seg" role="group">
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
          <dt>标签</dt>
          <dd>
            <input v-model="draft.tags" class="q-prop-input" type="text" placeholder="用逗号分隔" />
          </dd>
        </dl>

        <textarea v-model="draft.body" class="q-body-input" rows="14" placeholder="开始写…" />
      </div>

      <template #footer>
        <button class="btn btn-ghost btn-sm" type="button" @click="createOpen = false">取消</button>
        <button class="btn btn-primary btn-sm" type="button" :disabled="!canCreate" @click="createNote">
          {{ submitting ? "保存中…" : "保存" }}
        </button>
      </template>
    </SlideDrawer>
  </div>
</template>

<style scoped>
.kb-cat {
  width: 40px;
  text-align: right;
}

.kb-time {
  width: 80px;
  text-align: right;
}

.reader-meta {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--ink-tertiary);
}

.reader-tags {
  margin: 14px 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

.reader-tags span::before {
  content: "#";
  margin-right: 2px;
  color: var(--ink-muted);
}

.reader-body {
  margin-top: 28px;
  padding-top: 28px;
  border-top: 1px solid var(--border-subtle);
}

@media (max-width: 900px) {
  .kb-time {
    display: none;
  }
}
</style>
