<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { Plus, X } from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import { apiFetch } from "../../services/api";
import { notify, openAuth, refreshWorkspace, toggleTrayPaper, workspace } from "../../stores/workspace";
import type { SynthesisMatrixRow, SynthesisResult, VisibilityType } from "../../types/scilab";
import { shortTier, shortVenue } from "../../utils/format";

type Tab = "matrix" | "taxonomy" | "timeline" | "gaps";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "matrix", label: "对比矩阵" },
  { id: "taxonomy", label: "方法分类" },
  { id: "timeline", label: "时间线" },
  { id: "gaps", label: "研究空白" }
];

const tab = ref<Tab>("matrix");
const result = computed(() => workspace.synthesisResult);

/* ---------------- Paper lookup ---------------- */

function paperById(id: string) {
  return workspace.papers.find((p) => p.id === id);
}

function cleanShort(s: string): string {
  return s.replace(/\.{3}$|…$/, "").trim();
}

function rowTitle(r: SynthesisMatrixRow): string {
  return paperById(r.paperId)?.title || cleanShort(r.paperShort);
}

const selectedPapers = computed(() =>
  workspace.selectedPaperIds.map((id) => {
    const p = paperById(id);
    return {
      id,
      title: p?.title || id,
      meta: p ? `${shortVenue(p.venue)} ${p.year}` : ""
    };
  })
);

/* ---------------- Generate panel ---------------- */

const composeOpen = ref(false);
const generating = ref(false);
const titleInput = ref<HTMLInputElement | null>(null);
const draft = ref({
  title: "AI4SE 与长上下文高效智能体综述",
  focusTopic: "Code Agent & Efficient Attention",
  visibility: "lab_public" as VisibilityType,
  pushWecom: false
});

function openCompose() {
  composeOpen.value = true;
  void nextTick(() => titleInput.value?.focus());
}

watch(
  () => workspace.synthesisComposeRequested,
  (requested) => {
    if (!requested) return;
    workspace.synthesisComposeRequested = false;
    openCompose();
  },
  { immediate: true }
);

function setVisibility(v: VisibilityType) {
  if (v === "private" && !workspace.authenticated) {
    openAuth(() => {
      draft.value.visibility = "private";
    });
    return;
  }
  draft.value.visibility = v;
}

function pickMorePapers() {
  composeOpen.value = false;
  workspace.activeRoute = "literature";
}

const canGenerate = computed(
  () => workspace.selectedPaperIds.length > 0 && draft.value.title.trim().length > 0 && !generating.value
);

async function generate() {
  if (!canGenerate.value) return;
  generating.value = true;
  try {
    const res = await apiFetch<SynthesisResult>("/api/synthesis/generate", {
      method: "POST",
      body: JSON.stringify({
        paperIds: workspace.selectedPaperIds,
        title: draft.value.title.trim(),
        focusTopic: draft.value.focusTopic.trim(),
        memberId: workspace.memberId,
        publishToLab: draft.value.visibility === "lab_public",
        pushWecom: draft.value.pushWecom
      })
    });
    workspace.synthesisResult = res;
    tab.value = "matrix";
    composeOpen.value = false;
    notify("已生成，并存入知识库");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "生成失败");
  } finally {
    generating.value = false;
  }
}

/* ---------------- Matrix ---------------- */

const hasNumbers = computed(() => Boolean(result.value?.matrix.some((r) => r.quantitativeHighlights.length)));

function firstTwo(items: string[]): { text: string; more: number } {
  return { text: items.slice(0, 2).join(" · "), more: Math.max(0, items.length - 2) };
}

function shortRole(role: string): string {
  if (/必比/.test(role)) return "必比基线";
  if (/SOTA|前沿/.test(role)) return "前沿参照";
  return role;
}

const detail = ref<SynthesisMatrixRow | null>(null);
const detailPaper = computed(() => (detail.value ? paperById(detail.value.paperId) : undefined));

/* ---------------- Taxonomy / timeline / gaps ---------------- */

function stripMd(s: string): string {
  return s.replace(/\*\*/g, "");
}

function parseGap(g: string): { label: string; body: string } {
  const m = g.match(/^【(.+?)】\s*(.*)$/s);
  if (!m) return { label: "", body: g };
  return { label: m[1].replace(/\s*Gap$/i, ""), body: m[2] };
}

function goKnowledge() {
  workspace.activeRoute = "kb";
}
</script>

<template>
  <div class="view-container synth">
    <div class="page-header">
      <h1 class="page-title">矩阵与综述</h1>
      <div class="header-actions">
        <button class="btn btn-primary btn-sm" type="button" @click="openCompose">
          <Plus :size="14" :stroke-width="2" />
          <span>生成</span>
        </button>
      </div>
    </div>

    <template v-if="result">
      <div class="toolbar">
        <div class="tabs" role="tablist">
          <button
            v-for="t in TABS"
            :key="t.id"
            type="button"
            role="tab"
            :class="{ active: tab === t.id }"
            @click="tab = t.id"
          >
            {{ t.label }}
          </button>
        </div>
        <div class="toolbar-meta">
          <span class="report-title">{{ result.kbEntry.title }}</span>
          <button class="text-btn" type="button" @click="goKnowledge">在知识库中查看</button>
        </div>
      </div>

      <!-- Matrix -->
      <table v-if="tab === 'matrix'" class="matrix">
        <thead>
          <tr>
            <th class="col-paper">论文</th>
            <th>方法</th>
            <th>数据集</th>
            <th v-if="hasNumbers">关键数值</th>
            <th class="col-role">定位</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in result.matrix"
            :key="r.paperId"
            tabindex="0"
            @click="detail = r"
            @keydown.enter="detail = r"
          >
            <td class="col-paper">
              <span class="cell-title">{{ rowTitle(r) }}</span>
              <span class="cell-sub">{{ shortVenue(r.venue) }} {{ r.year }}</span>
            </td>
            <td>
              <span class="inline">
                <span class="inline-txt">{{ firstTwo(r.methodTags).text }}</span>
                <span v-if="firstTwo(r.methodTags).more" class="more">+{{ firstTwo(r.methodTags).more }}</span>
              </span>
            </td>
            <td>
              <span class="inline">
                <span class="inline-txt">{{ firstTwo(r.datasets).text }}</span>
                <span v-if="firstTwo(r.datasets).more" class="more">+{{ firstTwo(r.datasets).more }}</span>
              </span>
            </td>
            <td v-if="hasNumbers" class="tabular">
              <span v-if="r.quantitativeHighlights.length" class="num">{{ r.quantitativeHighlights[0] }}</span>
              <span v-else class="more">—</span>
            </td>
            <td class="col-role">{{ shortRole(r.baselineRole) }}</td>
          </tr>
        </tbody>
      </table>

      <!-- Taxonomy -->
      <div v-else-if="tab === 'taxonomy'" class="stack">
        <section v-for="c in result.taxonomy" :key="c.paradigm" class="block">
          <header class="block-head">
            <h3>{{ c.paradigm }}</h3>
            <span class="count tabular">{{ c.paperCount }}</span>
          </header>
          <p class="block-prose">{{ stripMd(c.coreMechanismSummary) }}</p>
          <ul class="lines">
            <li v-for="(p, i) in c.papers" :key="p.id || i">
              <span class="line-title">{{ p.title }}</span>
              <span class="line-meta">{{ shortVenue(p.venue || "") }} {{ p.year }}</span>
            </li>
          </ul>
        </section>
      </div>

      <!-- Timeline -->
      <div v-else-if="tab === 'timeline'" class="stack">
        <section v-for="step in result.timeline" :key="step.year" class="year">
          <span class="year-num tabular">{{ step.year }}</span>
          <ul class="milestones">
            <li v-for="(m, i) in step.milestones" :key="i">
              <div class="ms-head">
                <span class="ms-title">{{ m.title }}</span>
                <span class="line-meta">{{ shortVenue(m.venue) }} · {{ shortTier(m.ccfTier) }}</span>
              </div>
              <p class="ms-shift">{{ m.keyShift }}</p>
            </li>
          </ul>
        </section>
      </div>

      <!-- Gaps -->
      <ol v-else class="gaps">
        <li v-for="(g, i) in result.gapsAndIdeas" :key="i">
          <span class="gap-index tabular">{{ String(i + 1).padStart(2, "0") }}</span>
          <div>
            <h3 v-if="parseGap(g).label">{{ parseGap(g).label }}</h3>
            <p>{{ parseGap(g).body }}</p>
          </div>
        </li>
      </ol>
    </template>

    <div v-else class="empty">
      <p>还没有对比矩阵</p>
      <button v-if="!selectedPapers.length" class="text-btn" type="button" @click="pickMorePapers">
        去文献雷达选择论文
      </button>
      <button v-else class="text-btn" type="button" @click="openCompose">
        用已选的 {{ selectedPapers.length }} 篇生成
      </button>
    </div>

    <!-- Generate panel -->
    <SlideDrawer :open="composeOpen" width="520px" @close="composeOpen = false">
      <template #header>
        <span class="crumb">新建对比矩阵</span>
      </template>

      <div class="compose" @keydown.meta.enter="generate" @keydown.ctrl.enter="generate">
        <input
          ref="titleInput"
          v-model="draft.title"
          class="compose-title"
          type="text"
          placeholder="标题"
        />

        <dl class="props">
          <dt>方向</dt>
          <dd>
            <input v-model="draft.focusTopic" class="prop-input" type="text" placeholder="未填写" />
          </dd>

          <dt>保存到</dt>
          <dd>
            <div class="seg" role="group">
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

          <dt>企业微信</dt>
          <dd>
            <button
              class="switch"
              :class="{ on: draft.pushWecom }"
              type="button"
              role="switch"
              :aria-checked="draft.pushWecom"
              @click="draft.pushWecom = !draft.pushWecom"
            >
              <span class="knob" />
            </button>
          </dd>
        </dl>

        <section>
          <header class="papers-head">
            <span>论文</span>
            <span class="count tabular">{{ selectedPapers.length }}</span>
          </header>
          <ul v-if="selectedPapers.length" class="picked">
            <li v-for="p in selectedPapers" :key="p.id">
              <span class="picked-title">{{ p.title }}</span>
              <span class="line-meta">{{ p.meta }}</span>
              <button class="picked-x" type="button" aria-label="移除" @click="toggleTrayPaper(p.id)">
                <X :size="13" :stroke-width="1.8" />
              </button>
            </li>
          </ul>
          <button class="add-line" type="button" @click="pickMorePapers">
            <Plus :size="14" :stroke-width="1.8" />
            <span>从文献雷达添加</span>
          </button>
        </section>
      </div>

      <template #footer>
        <button class="btn btn-ghost btn-sm" type="button" @click="composeOpen = false">取消</button>
        <button class="btn btn-primary btn-sm" type="button" :disabled="!canGenerate" @click="generate">
          {{ generating ? "生成中…" : "生成" }}
        </button>
      </template>
    </SlideDrawer>

    <!-- Row detail -->
    <SlideDrawer :open="Boolean(detail)" width="560px" @close="detail = null">
      <template #header>
        <span v-if="detail" class="crumb">{{ shortVenue(detail.venue) }} {{ detail.year }} · {{ detail.ccfTier }}</span>
      </template>

      <article v-if="detail" class="detail">
        <h2 class="detail-title">{{ rowTitle(detail) }}</h2>
        <p class="detail-venue">{{ detail.venue }}</p>

        <dl class="props">
          <dt>定位</dt>
          <dd class="prop-text">{{ detail.baselineRole }}</dd>
          <dt>方法</dt>
          <dd class="prop-text">{{ detail.methodTags.join("、") || "—" }}</dd>
          <dt>数据集</dt>
          <dd class="prop-text">{{ detail.datasets.join("、") || "—" }}</dd>
          <dt>指标</dt>
          <dd class="prop-text">{{ detail.metrics.join("、") || "—" }}</dd>
          <dt>全文</dt>
          <dd class="prop-text">{{ detail.fulltextParsed ? "已解析" : detail.accessLabel }}</dd>
          <dt>代码</dt>
          <dd class="prop-text">
            <a v-if="detailPaper?.codeUrl" :href="detailPaper.codeUrl" target="_blank" rel="noopener">
              {{ detail.codeStatus }}
            </a>
            <template v-else>{{ detail.codeStatus }}</template>
          </dd>
        </dl>

        <section class="detail-section">
          <h3>实测数值</h3>
          <ul v-if="detail.quantitativeHighlights.length" class="highlights tabular">
            <li v-for="(h, i) in detail.quantitativeHighlights" :key="i">{{ h }}</li>
          </ul>
          <p v-else class="muted-line">尚未解析</p>
        </section>
      </article>
    </SlideDrawer>
  </div>
</template>

<style scoped>
/* ---------- Toolbar ---------- */
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 20px;
}

.tabs {
  display: flex;
  gap: 2px;
}

.tabs button {
  height: 30px;
  padding: 0 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-tertiary);
  font-size: 13px;
  transition: color 120ms var(--ease-out), background 120ms var(--ease-out);
}

.tabs button:hover {
  color: var(--ink-primary);
}

.tabs button.active {
  color: var(--ink-primary);
  background: var(--bg-active);
  font-weight: 500;
}

.toolbar-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.report-title {
  font-size: 13px;
  color: var(--ink-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.text-btn {
  height: 26px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 12.5px;
  white-space: nowrap;
}

.text-btn:hover {
  background: var(--bg-active);
  color: var(--ink-primary);
}

/* ---------- Matrix ---------- */
.matrix {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
  table-layout: fixed;
}

.matrix th {
  text-align: left;
  font-weight: 400;
  font-size: 12px;
  color: var(--ink-muted);
  padding: 0 12px 10px;
  border-bottom: 1px solid var(--border-subtle);
}

.matrix td {
  padding: 14px 12px;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--ink-secondary);
  vertical-align: top;
  line-height: 1.5;
}

.matrix tbody tr {
  cursor: pointer;
  outline: none;
}

.matrix tbody tr:hover td,
.matrix tbody tr:focus-visible td {
  background: var(--bg-hover);
}

.matrix tbody tr:last-child td {
  border-bottom: none;
}

.col-paper {
  width: 40%;
}

.col-role {
  width: 96px;
}

.cell-title {
  display: block;
  color: var(--ink-primary);
  font-size: 14px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cell-sub {
  display: block;
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

.inline {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
}

.inline-txt {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.more {
  flex-shrink: 0;
  color: var(--ink-muted);
}

.num {
  color: var(--ink-primary);
  font-weight: 500;
}

/* ---------- Shared stacked lists ---------- */
.stack {
  display: flex;
  flex-direction: column;
}

.block,
.year {
  padding: 24px 0;
  border-top: 1px solid var(--border-subtle);
}

.block:first-child,
.year:first-child {
  border-top: none;
  padding-top: 4px;
}

.block-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.block-head h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink-primary);
}

.count {
  font-size: 13px;
  color: var(--ink-muted);
}

.block-prose {
  margin: 8px 0 14px;
  max-width: 720px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ink-tertiary);
}

.lines {
  list-style: none;
  margin: 0;
  padding: 0;
}

.lines li {
  display: flex;
  align-items: baseline;
  gap: 16px;
  padding: 7px 0;
}

.line-title {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: var(--ink-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.line-meta {
  flex-shrink: 0;
  font-size: 12.5px;
  color: var(--ink-tertiary);
  white-space: nowrap;
}

/* ---------- Timeline ---------- */
.year {
  display: grid;
  grid-template-columns: 72px 1fr;
  gap: 16px;
}

.year-num {
  font-size: 15px;
  font-weight: 600;
  color: var(--ink-primary);
  line-height: 1.5;
}

.milestones {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.ms-head {
  display: flex;
  align-items: baseline;
  gap: 16px;
}

.ms-title {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  line-height: 1.5;
  color: var(--ink-primary);
}

.ms-shift {
  margin: 4px 0 0;
  max-width: 720px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ink-tertiary);
}

/* ---------- Gaps ---------- */
.gaps {
  list-style: none;
  margin: 0;
  padding: 0;
}

.gaps li {
  display: grid;
  grid-template-columns: 40px 1fr;
  gap: 8px;
  padding: 22px 0;
  border-top: 1px solid var(--border-subtle);
}

.gaps li:first-child {
  border-top: none;
  padding-top: 4px;
}

.gap-index {
  font-size: 13px;
  color: var(--ink-muted);
  line-height: 1.6;
}

.gaps h3 {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-primary);
}

.gaps p {
  margin: 0;
  max-width: 720px;
  font-size: 14px;
  line-height: 1.75;
  color: var(--ink-secondary);
}

/* ---------- Empty ---------- */
.empty {
  padding: 120px 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: var(--ink-muted);
  font-size: 13px;
}

.empty p {
  margin: 0;
}

/* ---------- Panels ---------- */
.crumb {
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

.compose {
  display: flex;
  flex-direction: column;
}

.compose-title {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  padding: 0;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.018em;
  color: var(--ink-primary);
}

.compose-title::placeholder,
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

.compose .props dd {
  display: flex;
  align-items: center;
  min-height: 34px;
}

.prop-input {
  width: calc(100% + 8px);
  height: 32px;
  padding: 0 8px;
  margin-left: -8px;
  border: none;
  outline: none;
  border-radius: var(--radius-sm);
  background: transparent;
  font-size: 13px;
  color: var(--ink-primary);
  transition: background 120ms var(--ease-out);
}

.prop-input:hover,
.prop-input:focus {
  background: var(--bg-hover);
}

.prop-text {
  padding: 6px 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink-primary);
}

.prop-text a {
  color: var(--ink-primary);
  text-decoration: underline;
  text-decoration-color: var(--border-strong);
  text-underline-offset: 3px;
}

.seg {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: rgba(24, 24, 27, 0.045);
}

.seg button {
  height: 26px;
  padding: 0 12px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-tertiary);
  font-size: 12.5px;
  transition: all 140ms var(--ease-out);
}

.seg button.active {
  background: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: var(--shadow-xs);
}

.switch {
  position: relative;
  width: 30px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: var(--border-strong);
  transition: background 160ms var(--ease-out);
}

.switch.on {
  background: var(--ink-primary);
}

.knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
  transition: transform 160ms var(--ease-out);
}

.switch.on .knob {
  transform: translateX(12px);
}

.papers-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--ink-tertiary);
}

.picked {
  list-style: none;
  margin: 0;
  padding: 0;
}

.picked li {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 38px;
  padding: 0 8px;
  margin: 0 -8px;
  border-radius: var(--radius-sm);
}

.picked li:hover {
  background: var(--bg-hover);
}

.picked-title {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  color: var(--ink-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.picked-x {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-tertiary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 120ms var(--ease-out);
}

.picked li:hover .picked-x,
.picked-x:focus-visible {
  opacity: 1;
}

.picked-x:hover {
  background: var(--bg-active);
  color: var(--ink-primary);
}

.add-line {
  margin-top: 6px;
  height: 34px;
  padding: 0 8px;
  margin-left: -8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--ink-tertiary);
}

.add-line:hover {
  background: var(--bg-hover);
  color: var(--ink-primary);
}

/* ---------- Detail ---------- */
.detail-title {
  margin: 0;
  font-size: 21px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.016em;
  color: var(--ink-primary);
}

.detail-venue {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--ink-tertiary);
}

.detail .props {
  align-items: start;
}

.detail .props dt {
  padding: 6px 0;
  line-height: 1.6;
}

.detail-section h3 {
  margin: 0 0 12px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-tertiary);
}

.highlights {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13.5px;
  color: var(--ink-primary);
}

.muted-line {
  margin: 0;
  font-size: 13px;
  color: var(--ink-muted);
}

@media (max-width: 900px) {
  .toolbar {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
  .col-paper {
    width: auto;
  }
  .matrix th:nth-child(3),
  .matrix td:nth-child(3) {
    display: none;
  }
}
</style>
