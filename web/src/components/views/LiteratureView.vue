<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import {
  ArrowRight,
  Bell,
  BookMarked,
  Check,
  ExternalLink,
  FileUp,
  Lock,
  Plus,
  Search,
  X
} from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import { apiFetch } from "../../services/api";
import { notify, refreshWorkspace, toggleTrayPaper, workspace } from "../../stores/workspace";
import type { PaperRecord, RelatedPaperItem, VisibilityType } from "../../types/scilab";
import { humanCron, shortTier, shortVenue } from "../../utils/format";

type Filter = "all" | "closed" | "parsed";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "closed", label: "闭源" },
  { id: "parsed", label: "已解析" }
];

/* ---------------- Library list ---------------- */

const filter = ref<Filter>("all");
const query = ref("");

const libraryPapers = computed(() => {
  const q = query.value.trim().toLowerCase();
  return workspace.papers
    .filter((p) => {
      if (filter.value === "closed" && !p.isClosedAccess) return false;
      if (filter.value === "parsed" && !p.extractedResults?.length) return false;
      if (!q) return true;
      const hay = [p.title, p.venue, ...(p.methodTags || []), ...(p.datasets || [])].join(" ").toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => b.valueScore - a.valueScore);
});

function isSelected(id: string): boolean {
  return workspace.selectedPaperIds.includes(id);
}

const selectedCount = computed(
  () => workspace.selectedPaperIds.filter((id) => workspace.papers.some((p) => p.id === id)).length
);

function clearSelection() {
  workspace.selectedPaperIds.splice(0, workspace.selectedPaperIds.length);
}

function goToMatrix() {
  workspace.synthesisComposeRequested = true;
  workspace.activeRoute = "synthesis";
}

/* ---------------- Online search ---------------- */

const searching = ref(false);
const liveResults = ref<PaperRecord[]>([]);

async function runLiveSearch() {
  const q = query.value.trim();
  if (!q || searching.value) return;
  searching.value = true;
  try {
    const res = await apiFetch<{ papers: PaperRecord[] }>("/api/papers/search-live", {
      method: "POST",
      body: JSON.stringify({
        query: q,
        includeClosedJournals: true,
        includeArxiv: true,
        limit: 8,
        memberId: workspace.memberId
      })
    });
    liveResults.value = res.papers;
    if (!res.papers.length) notify("没有找到相关论文");
  } catch (err) {
    notify(err instanceof Error ? err.message : "检索失败");
  } finally {
    searching.value = false;
  }
}

function isSaved(id: string): boolean {
  return workspace.papers.some((p) => p.id === id);
}

async function saveLivePaper(paper: PaperRecord, visibility: VisibilityType) {
  try {
    await apiFetch("/api/papers/save", {
      method: "POST",
      body: JSON.stringify({
        paper,
        memberId: workspace.memberId,
        visibility,
        reason: visibility === "lab_public" ? "检索时推荐至课题组" : undefined
      })
    });
    if (!isSelected(paper.id)) toggleTrayPaper(paper.id);
    notify(visibility === "lab_public" ? "已推荐到课题组" : "已存入我的文献");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "保存失败");
  }
}

async function recommendPaper(paper: PaperRecord) {
  try {
    await apiFetch(`/api/papers/${encodeURIComponent(paper.id)}/recommend`, {
      method: "POST",
      body: JSON.stringify({
        memberId: workspace.memberId,
        reason: "高价值参考论文，推荐全组精读",
        pushWecom: true
      })
    });
    notify("已推荐到课题组");
    await refreshWorkspace();
    const fresh = workspace.papers.find((p) => p.id === paper.id);
    if (fresh && inspector.value?.id === paper.id) inspector.value = fresh;
  } catch (err) {
    notify(err instanceof Error ? err.message : "推荐失败");
  }
}

/* ---------------- Paper detail ---------------- */

const inspector = ref<PaperRecord | null>(null);
const related = ref<RelatedPaperItem[]>([]);
const loadingRelated = ref(false);

const inspectorSaved = computed(() => (inspector.value ? isSaved(inspector.value.id) : false));

async function openPaper(paper: PaperRecord) {
  inspector.value = paper;
  related.value = [];
  if (!isSaved(paper.id)) return;
  loadingRelated.value = true;
  try {
    const res = await apiFetch<{ related: RelatedPaperItem[] }>(
      `/api/papers/${encodeURIComponent(paper.id)}/related`
    );
    if (inspector.value?.id === paper.id) related.value = res.related;
  } catch {
    related.value = [];
  } finally {
    loadingRelated.value = false;
  }
}

function authorsLine(p: PaperRecord): string {
  const a = p.authors || [];
  if (!a.length) return "";
  return a.length > 3 ? `${a.slice(0, 3).join(", ")} 等` : a.join(", ");
}

/* ---------------- Add menu ---------------- */

const addMenuOpen = ref(false);

function onDocClick(e: MouseEvent) {
  if (!(e.target as HTMLElement).closest(".add-menu-wrap")) addMenuOpen.value = false;
}
function onDocKey(e: KeyboardEvent) {
  if (e.key === "Escape") addMenuOpen.value = false;
}
onMounted(() => {
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onDocKey);
});
onUnmounted(() => {
  document.removeEventListener("click", onDocClick);
  document.removeEventListener("keydown", onDocKey);
});

/* ---------------- PDF upload ---------------- */

const pdfDrawerOpen = ref(false);
const pdfFile = ref<File | null>(null);
const pdfAttachId = ref("");
const pdfVenue = ref("");
const pdfVis = ref<VisibilityType>("lab_public");
const pdfParsing = ref(false);

function openPdf(attachId = "") {
  addMenuOpen.value = false;
  pdfAttachId.value = attachId;
  pdfFile.value = null;
  pdfVenue.value = "";
  pdfVis.value = workspace.space === "personal" ? "private" : "lab_public";
  pdfDrawerOpen.value = true;
}

function onPdfFileChange(e: Event) {
  pdfFile.value = (e.target as HTMLInputElement).files?.[0] || null;
}

async function submitPdfUpload() {
  if (!pdfFile.value || pdfParsing.value) return;
  pdfParsing.value = true;
  try {
    const file = pdfFile.value;
    const pdfBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("读取 PDF 失败"));
      reader.readAsDataURL(file);
    });
    const res = await apiFetch<{ paper: PaperRecord; extractedResults: PaperRecord["extractedResults"] }>(
      "/api/papers/parse-pdf",
      {
        method: "POST",
        body: JSON.stringify({
          fileName: file.name,
          pdfBase64,
          paperId: pdfAttachId.value || undefined,
          venue: pdfVenue.value.trim() || undefined,
          memberId: workspace.memberId,
          visibility: pdfVis.value
        })
      }
    );
    if (!isSelected(res.paper.id)) toggleTrayPaper(res.paper.id);
    pdfDrawerOpen.value = false;
    notify(`解析完成，抽取 ${res.extractedResults?.length || 0} 项数值`);
    await refreshWorkspace();
    void openPaper(workspace.papers.find((p) => p.id === res.paper.id) || res.paper);
  } catch (err) {
    notify(err instanceof Error ? err.message : "解析失败");
  } finally {
    pdfParsing.value = false;
  }
}

/* ---------------- Zotero import ---------------- */

const zoteroDrawerOpen = ref(false);
const bibText = ref("");
const bibVis = ref<VisibilityType>("lab_public");
const bibAutoPdf = ref(true);
const bibImporting = ref(false);

function openZotero() {
  addMenuOpen.value = false;
  bibText.value = "";
  bibVis.value = workspace.space === "personal" ? "private" : "lab_public";
  zoteroDrawerOpen.value = true;
}

async function onBibFileChange(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) bibText.value = await f.text();
}

async function submitZotero() {
  if (!bibText.value.trim() || bibImporting.value) return;
  bibImporting.value = true;
  try {
    const res = await apiFetch<{ importedCount: number; parsedPdfCount: number; papers: PaperRecord[] }>(
      "/api/papers/import-zotero",
      {
        method: "POST",
        body: JSON.stringify({
          bibContent: bibText.value,
          memberId: workspace.memberId,
          visibility: bibVis.value,
          parseAttachedPdfs: bibAutoPdf.value
        })
      }
    );
    for (const p of res.papers || []) if (!isSelected(p.id)) toggleTrayPaper(p.id);
    zoteroDrawerOpen.value = false;
    notify(`已导入 ${res.importedCount} 篇`);
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "导入失败");
  } finally {
    bibImporting.value = false;
  }
}

/* ---------------- Subscriptions ---------------- */

const subDrawerOpen = ref(false);
const subFormOpen = ref(false);
const subName = ref("");
const subQuery = ref("");
const subTier = ref("CCF-A");
const subCron = ref("0 9 * * 1,4");
const subWecom = ref(true);
const runningSubId = ref<string | null>(null);

async function createSubscription() {
  if (!subName.value.trim() || !subQuery.value.trim()) return;
  try {
    await apiFetch("/api/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        name: subName.value.trim(),
        query: subQuery.value.trim(),
        minTier: subTier.value,
        cronExpr: subCron.value,
        includeClosedJournals: true,
        wecomPush: subWecom.value,
        ownerId: workspace.memberId,
        visibility: workspace.space === "personal" ? "private" : "lab_public"
      })
    });
    subName.value = "";
    subQuery.value = "";
    subFormOpen.value = false;
    notify("订阅已创建");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "创建失败");
  }
}

async function runSub(id: string) {
  runningSubId.value = id;
  try {
    const res = await apiFetch<{ papers: PaperRecord[]; newCount: number }>(
      `/api/subscriptions/${encodeURIComponent(id)}/run`,
      { method: "POST", body: JSON.stringify({ pushWecom: true }) }
    );
    notify(`新增 ${res.newCount} 篇`);
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "运行失败");
  } finally {
    runningSubId.value = null;
  }
}
</script>

<template>
  <div class="view-container lit">
    <div class="page-header">
      <h1 class="page-title">文献雷达</h1>
      <div class="header-actions">
        <button class="icon-btn" type="button" title="订阅" @click="subDrawerOpen = true">
          <Bell :size="16" :stroke-width="1.6" />
        </button>
        <div class="add-menu-wrap">
          <button class="btn btn-primary btn-sm" type="button" @click="addMenuOpen = !addMenuOpen">
            <Plus :size="14" :stroke-width="2" />
            <span>添加</span>
          </button>
          <Transition name="fade">
            <div v-if="addMenuOpen" class="menu" role="menu">
              <button class="menu-item" type="button" role="menuitem" @click="openPdf()">
                <FileUp :size="15" :stroke-width="1.6" />
                <span>上传 PDF</span>
              </button>
              <button class="menu-item" type="button" role="menuitem" @click="openZotero">
                <BookMarked :size="15" :stroke-width="1.6" />
                <span>导入 Zotero</span>
              </button>
            </div>
          </Transition>
        </div>
      </div>
    </div>

    <!-- Search + filters -->
    <div class="toolbar">
      <form class="search" @submit.prevent="runLiveSearch">
        <Search :size="15" :stroke-width="1.6" class="search-icon" />
        <input v-model="query" type="text" placeholder="搜索文献，回车在线检索" />
        <span v-if="searching" class="search-hint">检索中…</span>
        <span v-else-if="query.trim()" class="search-hint">↵ 在线检索</span>
      </form>
      <div class="tabs" role="tablist">
        <button
          v-for="f in FILTERS"
          :key="f.id"
          type="button"
          role="tab"
          :class="{ active: filter === f.id }"
          @click="filter = f.id"
        >
          {{ f.label }}
        </button>
      </div>
    </div>

    <!-- Online results -->
    <section v-if="liveResults.length" class="group">
      <header class="group-head">
        <span>在线结果</span>
        <span class="group-count tabular">{{ liveResults.length }}</span>
        <button class="group-close" type="button" title="收起" @click="liveResults = []">
          <X :size="14" :stroke-width="1.8" />
        </button>
      </header>
      <div
        v-for="p in liveResults"
        :key="p.id"
        class="row"
        role="button"
        tabindex="0"
        @click="openPaper(p)"
        @keydown.enter="openPaper(p)"
      >
        <span class="row-lead" />
        <span class="row-title">{{ p.title }}</span>
        <span class="row-meta">{{ shortVenue(p.venue) }} {{ p.year }}</span>
        <span class="row-tier">{{ shortTier(p.ccfTier) }}</span>
        <span v-if="isSaved(p.id)" class="row-saved"><Check :size="13" :stroke-width="2" /></span>
        <span v-else class="row-actions" @click.stop>
          <button type="button" @click="saveLivePaper(p, 'private')">存入</button>
          <button type="button" @click="saveLivePaper(p, 'lab_public')">推荐</button>
        </span>
        <span class="row-score tabular">{{ p.valueScore }}</span>
      </div>
    </section>

    <!-- Library -->
    <section class="group">
      <header v-if="liveResults.length" class="group-head">
        <span>文献库</span>
        <span class="group-count tabular">{{ libraryPapers.length }}</span>
      </header>
      <div
        v-for="p in libraryPapers"
        :key="p.id"
        class="row"
        :class="{ selected: isSelected(p.id), 'has-selection': selectedCount > 0 }"
        role="button"
        tabindex="0"
        @click="openPaper(p)"
        @keydown.enter="openPaper(p)"
      >
        <button
          class="check"
          :class="{ on: isSelected(p.id) }"
          type="button"
          :aria-label="isSelected(p.id) ? '移出矩阵' : '加入矩阵'"
          @click.stop="toggleTrayPaper(p.id)"
        >
          <Check v-if="isSelected(p.id)" :size="11" :stroke-width="2.6" />
        </button>
        <span class="row-title">{{ p.title }}</span>
        <Lock v-if="p.visibility === 'private'" :size="12" :stroke-width="1.8" class="row-lock" />
        <span class="row-meta">{{ shortVenue(p.venue) }} {{ p.year }}</span>
        <span class="row-tier">{{ shortTier(p.ccfTier) }}</span>
        <span class="row-score tabular">{{ p.valueScore }}</span>
      </div>
      <div v-if="!libraryPapers.length" class="empty">
        {{ query.trim() ? "库里没有匹配的文献，回车在线检索" : "还没有文献" }}
      </div>
    </section>

    <!-- Selection bar -->
    <Transition name="fade">
      <div v-if="selectedCount > 0" class="selection-bar">
        <span class="tabular">已选 {{ selectedCount }} 篇</span>
        <button class="sel-clear" type="button" @click="clearSelection">清空</button>
        <button class="btn btn-primary btn-sm" type="button" @click="goToMatrix">
          <span>生成对比矩阵</span>
          <ArrowRight :size="14" :stroke-width="2" />
        </button>
      </div>
    </Transition>

    <!-- Paper detail -->
    <SlideDrawer :open="Boolean(inspector)" width="600px" @close="inspector = null">
      <template #header>
        <span v-if="inspector" class="crumb">
          {{ shortVenue(inspector.venue) }} {{ inspector.year }} · {{ inspector.ccfTier }}
        </span>
      </template>

      <article v-if="inspector" class="paper">
        <h2 class="paper-title">{{ inspector.title }}</h2>
        <p v-if="authorsLine(inspector)" class="paper-authors">{{ authorsLine(inspector) }}</p>

        <div class="paper-facts">
          <div class="fact">
            <span class="fact-num tabular">{{ inspector.valueScore }}</span>
            <span class="fact-label">价值分</span>
          </div>
          <div class="fact">
            <span class="fact-num tabular">{{ inspector.citationCount }}</span>
            <span class="fact-label">被引</span>
          </div>
          <div class="fact-links">
            <a v-if="inspector.pdfUrl" :href="inspector.pdfUrl" target="_blank" rel="noopener">
              原文 <ExternalLink :size="12" :stroke-width="1.8" />
            </a>
            <a v-if="inspector.codeUrl" :href="inspector.codeUrl" target="_blank" rel="noopener">
              代码 <ExternalLink :size="12" :stroke-width="1.8" />
            </a>
          </div>
        </div>

        <blockquote v-if="inspector.recommendReason" class="paper-quote">
          {{ inspector.recommendReason }}
        </blockquote>

        <section class="paper-section">
          <h3>摘要</h3>
          <p class="paper-prose">{{ inspector.abstract || "暂无摘要" }}</p>
          <p class="paper-venue-full">{{ inspector.venue }}</p>
        </section>

        <section v-if="inspectorSaved" class="paper-section">
          <div class="section-head">
            <h3>实测数值</h3>
            <button class="text-btn" type="button" @click="openPdf(inspector.id)">
              {{ inspector.extractedResults?.length ? "重新解析" : "上传 PDF" }}
            </button>
          </div>
          <table v-if="inspector.extractedResults?.length" class="quiet-table tabular">
            <thead>
              <tr>
                <th>数据集</th>
                <th>指标</th>
                <th>数值</th>
                <th>对比</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, idx) in inspector.extractedResults" :key="idx">
                <td>{{ r.dataset }}</td>
                <td>{{ r.metric }}</td>
                <td class="strong">{{ r.value }}</td>
                <td class="muted">{{ r.baseline }}</td>
              </tr>
            </tbody>
          </table>
          <p v-else class="muted-line">尚未解析</p>
        </section>

        <section v-if="inspectorSaved" class="paper-section">
          <h3>相关论文</h3>
          <p v-if="loadingRelated" class="muted-line">加载中…</p>
          <ul v-else-if="related.length" class="related">
            <li v-for="rel in related" :key="rel.paper.id">
              <span class="related-title">{{ rel.paper.title }}</span>
              <span class="related-meta">
                {{ rel.relationType }} · {{ shortVenue(rel.paper.venue) }} {{ rel.paper.year }}
              </span>
            </li>
          </ul>
          <p v-else class="muted-line">暂无</p>
        </section>
      </article>

      <template v-if="inspector" #footer>
        <template v-if="inspectorSaved">
          <button
            v-if="inspector.visibility === 'private'"
            class="btn btn-ghost btn-sm"
            type="button"
            @click="recommendPaper(inspector)"
          >
            推荐到课题组
          </button>
          <button
            class="btn btn-sm"
            :class="isSelected(inspector.id) ? 'btn-secondary' : 'btn-primary'"
            type="button"
            @click="toggleTrayPaper(inspector.id)"
          >
            <Check v-if="isSelected(inspector.id)" :size="14" :stroke-width="2" />
            <span>{{ isSelected(inspector.id) ? "已加入矩阵" : "加入矩阵" }}</span>
          </button>
        </template>
        <template v-else>
          <button class="btn btn-ghost btn-sm" type="button" @click="saveLivePaper(inspector, 'private')">
            存入我的
          </button>
          <button class="btn btn-primary btn-sm" type="button" @click="saveLivePaper(inspector, 'lab_public')">
            推荐到课题组
          </button>
        </template>
      </template>
    </SlideDrawer>

    <!-- Upload PDF -->
    <SlideDrawer :open="pdfDrawerOpen" title="上传 PDF" @close="pdfDrawerOpen = false">
      <div class="form-stack">
        <label class="dropzone" :class="{ filled: pdfFile }">
          <input type="file" accept=".pdf,application/pdf" @change="onPdfFileChange" />
          <FileUp :size="18" :stroke-width="1.5" />
          <span>{{ pdfFile ? pdfFile.name : "选择 PDF 文件" }}</span>
        </label>
        <label class="field">
          <span class="field-label">关联文献</span>
          <select v-model="pdfAttachId" class="select">
            <option value="">新建一条</option>
            <option v-for="p in workspace.papers" :key="p.id" :value="p.id">
              {{ p.title.slice(0, 56) }}
            </option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">期刊 / 会议</span>
          <input v-model="pdfVenue" class="input" type="text" placeholder="可选" />
        </label>
        <div class="field">
          <span class="field-label">保存到</span>
          <div class="segmented" style="align-self: flex-start">
            <button class="segmented-item" :class="{ active: pdfVis === 'lab_public' }" type="button" @click="pdfVis = 'lab_public'">课题组</button>
            <button class="segmented-item" :class="{ active: pdfVis === 'private' }" type="button" @click="pdfVis = 'private'">我的</button>
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-ghost btn-sm" type="button" @click="pdfDrawerOpen = false">取消</button>
        <button class="btn btn-primary btn-sm" type="button" :disabled="!pdfFile || pdfParsing" @click="submitPdfUpload">
          {{ pdfParsing ? "解析中…" : "开始解析" }}
        </button>
      </template>
    </SlideDrawer>

    <!-- Zotero -->
    <SlideDrawer :open="zoteroDrawerOpen" title="导入 Zotero" @close="zoteroDrawerOpen = false">
      <div class="form-stack">
        <label class="dropzone compact">
          <input type="file" accept=".bib,.txt" @change="onBibFileChange" />
          <BookMarked :size="16" :stroke-width="1.5" />
          <span>选择 .bib 文件</span>
        </label>
        <textarea
          v-model="bibText"
          class="textarea mono"
          rows="10"
          placeholder="或粘贴 BibTeX"
        />
        <div class="field">
          <span class="field-label">保存到</span>
          <div class="segmented" style="align-self: flex-start">
            <button class="segmented-item" :class="{ active: bibVis === 'lab_public' }" type="button" @click="bibVis = 'lab_public'">课题组</button>
            <button class="segmented-item" :class="{ active: bibVis === 'private' }" type="button" @click="bibVis = 'private'">我的</button>
          </div>
        </div>
        <label class="check-row">
          <input v-model="bibAutoPdf" type="checkbox" />
          <span>同时解析附带的 PDF</span>
        </label>
      </div>
      <template #footer>
        <button class="btn btn-ghost btn-sm" type="button" @click="zoteroDrawerOpen = false">取消</button>
        <button class="btn btn-primary btn-sm" type="button" :disabled="!bibText.trim() || bibImporting" @click="submitZotero">
          {{ bibImporting ? "导入中…" : "导入" }}
        </button>
      </template>
    </SlideDrawer>

    <!-- Subscriptions -->
    <SlideDrawer :open="subDrawerOpen" title="订阅" @close="subDrawerOpen = false">
      <ul class="subs">
        <li v-for="s in workspace.subscriptions" :key="s.id" class="sub">
          <div class="sub-main">
            <span class="sub-name">{{ s.name }}</span>
            <span class="sub-meta">{{ humanCron(s.cronExpr) }} · {{ s.query }}</span>
          </div>
          <button class="text-btn" type="button" :disabled="runningSubId === s.id" @click="runSub(s.id)">
            {{ runningSubId === s.id ? "运行中…" : "立即运行" }}
          </button>
        </li>
        <li v-if="!workspace.subscriptions.length" class="muted-line">还没有订阅</li>
      </ul>

      <button v-if="!subFormOpen" class="add-line" type="button" @click="subFormOpen = true">
        <Plus :size="14" :stroke-width="1.8" />
        <span>新建订阅</span>
      </button>

      <form v-else class="form-stack sub-form" @submit.prevent="createSubscription">
        <input v-model="subName" class="input" type="text" placeholder="名称，如 长上下文推理" required />
        <input v-model="subQuery" class="input" type="text" placeholder="英文关键词，如 long context reasoning" required />
        <div class="form-grid-2">
          <select v-model="subCron" class="select">
            <option value="0 9 * * *">每天 09:00</option>
            <option value="0 9 * * 1,4">周一、周四 09:00</option>
            <option value="0 8 * * 1">周一 08:00</option>
          </select>
          <select v-model="subTier" class="select">
            <option value="Any">不限等级</option>
            <option value="CCF-B">CCF-B 及以上</option>
            <option value="CCF-A">仅 CCF-A</option>
          </select>
        </div>
        <label class="check-row">
          <input v-model="subWecom" type="checkbox" />
          <span>推送到企业微信</span>
        </label>
        <div class="form-actions">
          <button class="btn btn-ghost btn-sm" type="button" @click="subFormOpen = false">取消</button>
          <button class="btn btn-primary btn-sm" type="submit">保存</button>
        </div>
      </form>
    </SlideDrawer>
  </div>
</template>

<style scoped>
/* Full-height column so the selection bar can rest at the viewport bottom */
.lit {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  padding-bottom: 28px;
}

/* ---------- Header add menu ---------- */
.add-menu-wrap {
  position: relative;
}

.menu {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  z-index: 50;
  min-width: 168px;
  padding: 4px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
}

.menu-item {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: var(--ink-primary);
}

.menu-item:hover {
  background: var(--bg-hover);
}

.menu-item :deep(svg) {
  color: var(--ink-tertiary);
}

/* ---------- Toolbar ---------- */
.toolbar {
  display: flex;
  align-items: center;
  gap: 24px;
  margin-bottom: 20px;
}

.search {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 40px;
  padding: 0 14px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--bg-surface);
  transition: border-color 140ms var(--ease-out), box-shadow 140ms var(--ease-out);
}

.search:focus-within {
  border-color: var(--border-strong);
  box-shadow: 0 0 0 4px rgba(24, 24, 27, 0.035);
}

.search-icon {
  color: var(--ink-muted);
  flex-shrink: 0;
}

.search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: 14px;
  color: var(--ink-primary);
}

.search input::placeholder {
  color: var(--ink-muted);
}

.search-hint {
  font-size: 12px;
  color: var(--ink-muted);
  white-space: nowrap;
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

/* ---------- Groups & rows ---------- */
.group + .group {
  margin-top: 32px;
}

.group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-primary);
}

.group-count {
  color: var(--ink-muted);
  font-weight: 400;
}

.group-close {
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
}

.group-close:hover {
  background: var(--bg-hover);
  color: var(--ink-primary);
}

.row {
  display: flex;
  align-items: center;
  gap: 14px;
  height: 46px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  outline: none;
  transition: background 120ms var(--ease-out);
}

.row:hover,
.row:focus-visible {
  background: var(--bg-hover);
}

.row-lead {
  width: 16px;
  flex-shrink: 0;
}

.check {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  padding: 0;
  border: 1.5px solid var(--border-strong);
  border-radius: 4px;
  background: var(--bg-surface);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 120ms var(--ease-out), background 120ms var(--ease-out), border-color 120ms var(--ease-out);
}

.row:hover .check,
.row.has-selection .check,
.check:focus-visible {
  opacity: 1;
}

.check.on {
  opacity: 1;
  background: var(--ink-primary);
  border-color: var(--ink-primary);
}

.row-title {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-lock {
  color: var(--ink-muted);
  flex-shrink: 0;
}

.row-meta {
  width: 108px;
  flex-shrink: 0;
  font-size: 12.5px;
  color: var(--ink-tertiary);
  text-align: right;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.row-tier {
  width: 14px;
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-tertiary);
  text-align: center;
}

.row-score {
  width: 28px;
  flex-shrink: 0;
  font-size: 13px;
  color: var(--ink-primary);
  text-align: right;
}

.row-saved {
  color: var(--emerald);
  display: inline-flex;
}

.row-actions {
  display: inline-flex;
  gap: 2px;
  opacity: 0;
  transition: opacity 120ms var(--ease-out);
}

.row:hover .row-actions,
.row:focus-within .row-actions {
  opacity: 1;
}

.row-actions button,
.text-btn {
  height: 26px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 12.5px;
}

.row-actions button:hover,
.text-btn:hover:not(:disabled) {
  background: var(--bg-active);
  color: var(--ink-primary);
}

.text-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.empty {
  padding: 72px 0;
  text-align: center;
  color: var(--ink-muted);
  font-size: 13px;
}

/* ---------- Selection bar ---------- */
.selection-bar {
  position: sticky;
  bottom: 28px;
  z-index: 20;
  width: fit-content;
  margin: auto auto 0;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 6px 6px 6px 18px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-full);
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(10px);
  box-shadow: var(--shadow-lg);
  font-size: 13px;
  color: var(--ink-primary);
}

.selection-bar .btn {
  border-radius: var(--radius-full);
}

.sel-clear {
  border: none;
  background: transparent;
  color: var(--ink-tertiary);
  font-size: 13px;
  padding: 0 4px;
}

.sel-clear:hover {
  color: var(--ink-primary);
}

/* ---------- Paper detail ---------- */
.crumb {
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

.paper-title {
  margin: 0;
  font-size: 21px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.016em;
  color: var(--ink-primary);
}

.paper-authors {
  margin: 10px 0 0;
  font-size: 13px;
  color: var(--ink-tertiary);
}

.paper-facts {
  display: flex;
  align-items: flex-end;
  gap: 32px;
  margin: 28px 0;
}

.fact {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.fact-num {
  font-size: 22px;
  font-weight: 500;
  line-height: 1.1;
  color: var(--ink-primary);
}

.fact-label {
  font-size: 12px;
  color: var(--ink-tertiary);
}

.fact-links {
  margin-left: auto;
  display: flex;
  gap: 16px;
}

.fact-links a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: var(--ink-secondary);
}

.fact-links a:hover {
  color: var(--ink-primary);
  text-decoration: none;
}

.paper-quote {
  margin: 0 0 28px;
  padding: 2px 0 2px 14px;
  border-left: 2px solid var(--border-strong);
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--ink-secondary);
}

.paper-section {
  padding-top: 24px;
  margin-top: 24px;
  border-top: 1px solid var(--border-subtle);
}

.paper-section h3 {
  margin: 0 0 12px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-tertiary);
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.section-head h3 {
  margin: 0;
}

.paper-prose {
  margin: 0;
  font-size: 14px;
  line-height: 1.8;
  color: var(--ink-primary);
}

.paper-venue-full {
  margin: 12px 0 0;
  font-size: 12.5px;
  color: var(--ink-muted);
}

.quiet-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.quiet-table th {
  text-align: left;
  font-weight: 400;
  font-size: 12px;
  color: var(--ink-muted);
  padding: 0 0 8px;
  border-bottom: 1px solid var(--border-subtle);
}

.quiet-table td {
  padding: 10px 0;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--ink-secondary);
}

.quiet-table tr:last-child td {
  border-bottom: none;
}

.quiet-table .strong {
  color: var(--ink-primary);
  font-weight: 500;
}

.quiet-table .muted {
  color: var(--ink-tertiary);
}

.muted-line {
  margin: 0;
  font-size: 13px;
  color: var(--ink-muted);
}

.related {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.related li {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.related-title {
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--ink-primary);
}

.related-meta {
  font-size: 12px;
  color: var(--ink-tertiary);
}

/* ---------- Forms ---------- */
.dropzone {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 128px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
  color: var(--ink-tertiary);
  font-size: 13px;
  cursor: pointer;
  transition: background 140ms var(--ease-out), border-color 140ms var(--ease-out);
}

.dropzone.compact {
  flex-direction: row;
  height: 52px;
}

.dropzone:hover {
  background: var(--bg-hover);
}

.dropzone.filled {
  border-style: solid;
  color: var(--ink-primary);
}

.dropzone input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.textarea.mono {
  font-family: var(--font-mono);
  font-size: 12px;
}

.subs {
  list-style: none;
  margin: 0;
  padding: 0;
}

.sub {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 0;
  border-bottom: 1px solid var(--border-subtle);
}

.sub-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.sub-name {
  font-size: 14px;
  color: var(--ink-primary);
}

.sub-meta {
  font-size: 12.5px;
  color: var(--ink-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.add-line {
  margin-top: 12px;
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

.sub-form {
  margin-top: 20px;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 900px) {
  .toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }
  .row-meta {
    display: none;
  }
}
</style>
