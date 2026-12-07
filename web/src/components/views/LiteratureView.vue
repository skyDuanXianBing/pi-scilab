<script setup lang="ts">
import { computed, ref } from "vue";
import {
  Bell,
  BookMarked,
  Check,
  Code2,
  ExternalLink,
  FileUp,
  GitBranch,
  Plus,
  RefreshCw,
  Search,
  Share2
} from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import { apiFetch } from "../../services/api";
import {
  notify,
  refreshWorkspace,
  toggleTrayPaper,
  workspace
} from "../../stores/workspace";
import type { PaperRecord, RelatedPaperItem, VisibilityType } from "../../types/scilab";

const filterMode = ref<"all" | "closed" | "CCF-A" | "code" | "parsed">("all");
const searchInput = ref("autonomous software engineering agent");
const includeClosed = ref(true);
const searching = ref(false);
const liveResults = ref<PaperRecord[]>([]);
const liveSourceSummary = ref("");

// Drawers
const pdfDrawerOpen = ref(false);
const zoteroDrawerOpen = ref(false);
const subDrawerOpen = ref(false);
const inspectorPaper = ref<PaperRecord | null>(null);
const relatedList = ref<RelatedPaperItem[]>([]);
const loadingRelated = ref(false);

// PDF Form
const pdfFile = ref<File | null>(null);
const pdfAttachId = ref("");
const pdfVenue = ref("");
const pdfVis = ref<VisibilityType>("lab_public");
const pdfParsing = ref(false);

// Zotero Form
const bibText = ref("");
const bibVis = ref<VisibilityType>("lab_public");
const bibAutoPdf = ref(true);
const bibImporting = ref(false);

// Subscription Form
const subName = ref("");
const subQuery = ref("");
const subTier = ref("CCF-A");
const subCron = ref("0 9 * * 1,4");
const subClosed = ref(true);
const subWecom = ref(true);
const runningSubId = ref<string | null>(null);

const filteredPapers = computed(() => {
  return workspace.papers.filter((p) => {
    if (filterMode.value === "closed") return p.isClosedAccess;
    if (filterMode.value === "CCF-A") return p.ccfTier === "CCF-A";
    if (filterMode.value === "code") return Boolean(p.codeUrl);
    if (filterMode.value === "parsed") return Boolean(p.extractedResults && p.extractedResults.length > 0);
    return true;
  });
});

function isInTray(id: string): boolean {
  return workspace.selectedPaperIds.includes(id);
}

async function runLiveSearch() {
  if (!searchInput.value.trim()) return;
  searching.value = true;
  try {
    const res = await apiFetch<{
      papers: PaperRecord[];
      sources: { openalexCount: number; crossrefCount: number; arxivCount: number };
    }>("/api/papers/search-live", {
      method: "POST",
      body: JSON.stringify({
        query: searchInput.value.trim(),
        includeClosedJournals: includeClosed.value,
        includeArxiv: true,
        limit: 6,
        memberId: workspace.memberId
      })
    });
    liveResults.value = res.papers;
    liveSourceSummary.value = `命中 ${res.papers.length} 篇（OpenAlex ${res.sources.openalexCount} · Crossref ${res.sources.crossrefCount} · arXiv ${res.sources.arxivCount}）`;
  } catch (err) {
    notify(err instanceof Error ? err.message : "实时检索失败");
  } finally {
    searching.value = false;
  }
}

async function saveLivePaper(paper: PaperRecord, visibility: VisibilityType) {
  try {
    await apiFetch("/api/papers/save", {
      method: "POST",
      body: JSON.stringify({
        paper,
        memberId: workspace.memberId,
        visibility,
        reason: visibility === "lab_public" ? "实时检索精选推荐至课题组库" : undefined
      })
    });
    if (!isInTray(paper.id)) toggleTrayPaper(paper.id);
    notify(visibility === "lab_public" ? "已存入并推荐至课题组广场" : "已存入个人私密文献库");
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
    notify("已推荐到课题组广场并同步企微");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "推荐失败");
  }
}

async function openInspector(paper: PaperRecord) {
  inspectorPaper.value = paper;
  relatedList.value = [];
  loadingRelated.value = true;
  try {
    const res = await apiFetch<{ related: RelatedPaperItem[] }>(
      `/api/papers/${encodeURIComponent(paper.id)}/related`
    );
    relatedList.value = res.related;
  } catch {
    relatedList.value = [];
  } finally {
    loadingRelated.value = false;
  }
}

function onPdfFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  pdfFile.value = input.files?.[0] || null;
}

async function submitPdfUpload() {
  if (!pdfFile.value) {
    notify("请先选择 PDF 文件");
    return;
  }
  pdfParsing.value = true;
  try {
    const pdfBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("读取 PDF 失败"));
      reader.readAsDataURL(pdfFile.value!);
    });
    const res = await apiFetch<{
      paper: PaperRecord;
      parseEngine: string;
      extractedResults: PaperRecord["extractedResults"];
    }>("/api/papers/parse-pdf", {
      method: "POST",
      body: JSON.stringify({
        fileName: pdfFile.value.name,
        pdfBase64,
        paperId: pdfAttachId.value || undefined,
        venue: pdfVenue.value.trim() || undefined,
        memberId: workspace.memberId,
        visibility: pdfVis.value
      })
    });
    if (!isInTray(res.paper.id)) toggleTrayPaper(res.paper.id);
    pdfDrawerOpen.value = false;
    pdfFile.value = null;
    notify(`PDF 解析完成 (${res.parseEngine})，抽取 ${res.extractedResults?.length || 0} 项定量指标`);
    await refreshWorkspace();
    void openInspector(res.paper);
  } catch (err) {
    notify(err instanceof Error ? err.message : "PDF 解析失败");
  } finally {
    pdfParsing.value = false;
  }
}

async function onBibFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f) bibText.value = await f.text();
}

async function submitZotero() {
  if (!bibText.value.trim()) return;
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
    for (const p of res.papers || []) {
      if (!isInTray(p.id)) toggleTrayPaper(p.id);
    }
    zoteroDrawerOpen.value = false;
    bibText.value = "";
    notify(`Zotero 导入完成：入库 ${res.importedCount} 篇（自动解析 PDF ${res.parsedPdfCount} 篇）`);
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "Zotero 导入失败");
  } finally {
    bibImporting.value = false;
  }
}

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
        includeClosedJournals: subClosed.value,
        wecomPush: subWecom.value,
        ownerId: workspace.memberId,
        visibility: workspace.space === "personal" ? "private" : "lab_public"
      })
    });
    subName.value = "";
    subQuery.value = "";
    notify("定时文献订阅已创建");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "创建订阅失败");
  }
}

async function runSub(id: string) {
  runningSubId.value = id;
  try {
    const res = await apiFetch<{ papers: PaperRecord[]; newCount: number }>(
      `/api/subscriptions/${encodeURIComponent(id)}/run`,
      { method: "POST", body: JSON.stringify({ pushWecom: true }) }
    );
    notify(`巡检完成：抓取 ${res.papers.length} 篇（新增 ${res.newCount} 篇）并推送企微`);
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "巡检失败");
  } finally {
    runningSubId.value = null;
  }
}
</script>

<template>
  <div class="view-container">
    <div class="page-header">
      <div>
        <h1 class="page-title">文献雷达与闭源精读</h1>
        <p class="page-subtitle">
          聚合 OpenAlex + Crossref + arXiv，自动 CCF 分级、PDF 表格数值抽取与 Zotero 同步
        </p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" type="button" @click="subDrawerOpen = true">
          <Bell :size="14" />
          <span>定时订阅 ({{ workspace.subscriptions.length }})</span>
        </button>
        <button class="btn btn-secondary" type="button" @click="zoteroDrawerOpen = true">
          <BookMarked :size="14" />
          <span>导入 Zotero</span>
        </button>
        <button class="btn btn-primary" type="button" @click="pdfDrawerOpen = true">
          <FileUp :size="14" />
          <span>解析闭源 PDF</span>
        </button>
      </div>
    </div>

    <!-- Clean Live Search Bar -->
    <form class="search-bar-shell" @submit.prevent="runLiveSearch">
      <Search :size="16" class="search-icon" />
      <input
        v-model="searchInput"
        class="search-bare-input"
        type="text"
        placeholder="输入英文研究主题实时跨库检索，例如：repository-level code repair agent..."
      />
      <label class="check-row" style="margin-right: 6px">
        <input v-model="includeClosed" type="checkbox" />
        <span>偏重 IEEE/ACM 闭源期刊</span>
      </label>
      <button class="btn btn-accent btn-sm" type="submit" :disabled="searching">
        {{ searching ? "检索中..." : "实时检索" }}
      </button>
    </form>

    <!-- Live Search Results Drawer-like Strip (only shown after a live query) -->
    <section v-if="liveResults.length > 0" class="live-section">
      <div class="live-section-head">
        <span>实时检索结果 · {{ liveSourceSummary }}</span>
        <button class="btn btn-ghost btn-xs" type="button" @click="liveResults = []">收起结果</button>
      </div>
      <div class="paper-list">
        <article v-for="p in liveResults" :key="p.id" class="paper-row live">
          <div class="paper-row-main">
            <div class="paper-badges-line">
              <span class="tag tag-blue">{{ p.ccfTier }}</span>
              <span class="tag" :class="p.isClosedAccess ? 'tag-amber' : 'tag-emerald'">
                {{ p.isClosedAccess ? "闭源期刊" : "开源全文" }}
              </span>
              <span class="paper-venue-inline">{{ p.year }} · {{ p.venue }}</span>
            </div>
            <h3 class="paper-row-title">{{ p.title }}</h3>
            <p class="paper-row-abstract">{{ p.abstract }}</p>
          </div>
          <div class="paper-row-side">
            <div class="score-metric tabular">
              <span class="score-num">{{ p.valueScore }}</span>
              <span class="score-unit">/100</span>
            </div>
            <div class="paper-row-actions">
              <button class="btn btn-secondary btn-xs" type="button" @click="saveLivePaper(p, 'private')">
                存个人库
              </button>
              <button class="btn btn-primary btn-xs" type="button" @click="saveLivePaper(p, 'lab_public')">
                推荐课题组
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- Filter Toolbar -->
    <div class="filter-bar">
      <div class="segmented">
        <button class="segmented-item" :class="{ active: filterMode === 'all' }" type="button" @click="filterMode = 'all'">
          全部 ({{ workspace.papers.length }})
        </button>
        <button class="segmented-item" :class="{ active: filterMode === 'closed' }" type="button" @click="filterMode = 'closed'">
          闭源期刊
        </button>
        <button class="segmented-item" :class="{ active: filterMode === 'CCF-A' }" type="button" @click="filterMode = 'CCF-A'">
          CCF-A
        </button>
        <button class="segmented-item" :class="{ active: filterMode === 'code' }" type="button" @click="filterMode = 'code'">
          附开源代码
        </button>
        <button class="segmented-item" :class="{ active: filterMode === 'parsed' }" type="button" @click="filterMode = 'parsed'">
          已解析 PDF 数值
        </button>
      </div>

      <button
        v-if="workspace.selectedPaperIds.length > 0"
        class="btn btn-secondary btn-sm"
        type="button"
        @click="workspace.activeRoute = 'synthesis'"
      >
        前往生成对比矩阵（已选 {{ workspace.selectedPaperIds.length }} 篇）
      </button>
    </div>

    <!-- Clean Scholarly Paper Feed -->
    <div v-if="filteredPapers.length > 0" class="paper-list">
      <article v-for="p in filteredPapers" :key="p.id" class="paper-row">
        <div class="paper-row-main">
          <div class="paper-badges-line">
            <span class="tag tag-blue">{{ p.ccfTier }}</span>
            <span
              class="tag"
              :class="
                p.extractedResults?.length
                  ? 'tag-emerald'
                  : p.isClosedAccess
                    ? 'tag-amber'
                    : 'tag-emerald'
              "
            >
              {{
                p.extractedResults?.length
                  ? `PDF 全文已解析 (${p.extractedResults.length}项)`
                  : p.isClosedAccess
                    ? "闭源期刊 · 元数据"
                    : "开源全文 OA"
              }}
            </span>
            <span v-if="p.codeUrl" class="tag tag-neutral">
              <Code2 :size="11" />
              <span>GitHub</span>
            </span>
            <span class="paper-venue-inline tabular">
              {{ p.year }} · {{ p.venue }} · 被引 {{ p.citationCount }}
            </span>
          </div>

          <h3 class="paper-row-title clickable" @click="openInspector(p)">{{ p.title }}</h3>
          <p class="paper-row-abstract">{{ p.abstract }}</p>

          <!-- Extracted Quantitative Metrics Strip -->
          <div v-if="p.extractedResults && p.extractedResults.length > 0" class="quant-inline-strip">
            <span
              v-for="(m, idx) in p.extractedResults.slice(0, 3)"
              :key="idx"
              class="quant-pill tabular"
            >
              {{ m.dataset }} · {{ m.metric }}: <strong>{{ m.value }}</strong>
            </span>
          </div>

          <div class="paper-meta-tags">
            <span v-for="t in p.methodTags" :key="t" class="micro-tag">{{ t }}</span>
            <span v-for="d in p.datasets" :key="d" class="micro-tag dataset">{{ d }}</span>
          </div>
        </div>

        <div class="paper-row-side">
          <div class="score-metric tabular" title="5 维价值综合评分">
            <span class="score-num">{{ p.valueScore }}</span>
            <span class="score-unit">/100</span>
          </div>

          <div class="paper-row-actions">
            <button
              class="btn btn-xs"
              :class="isInTray(p.id) ? 'btn-accent' : 'btn-secondary'"
              type="button"
              @click="toggleTrayPaper(p.id)"
            >
              <Check v-if="isInTray(p.id)" :size="12" />
              <Plus v-else :size="12" />
              <span>{{ isInTray(p.id) ? "已入选矩阵" : "加入矩阵" }}</span>
            </button>
            <button class="btn btn-ghost btn-xs" type="button" @click="openInspector(p)">
              <GitBranch :size="12" />
              <span>脉络与实测</span>
            </button>
            <button
              v-if="p.visibility === 'private'"
              class="btn btn-ghost btn-xs"
              type="button"
              @click="recommendPaper(p)"
            >
              <Share2 :size="12" />
              <span>推荐</span>
            </button>
          </div>
        </div>
      </article>
    </div>

    <div v-else class="empty-state">
      <p class="empty-state-title">当前筛选条件下暂无文献</p>
      <p class="empty-state-desc">使用上方实时检索框、上传闭源 PDF 或导入 Zotero `.bib` 扩充文献库。</p>
    </div>

    <!-- Paper Inspector Drawer (#2, #5, #10 Quantitative Table) -->
    <SlideDrawer
      :open="Boolean(inspectorPaper)"
      :title="inspectorPaper?.title || ''"
      :subtitle="inspectorPaper ? `${inspectorPaper.year} · ${inspectorPaper.venue} (${inspectorPaper.ccfTier})` : ''"
      width="560px"
      @close="inspectorPaper = null"
    >
      <div v-if="inspectorPaper" class="inspector-stack">
        <div class="inspector-meta-bar">
          <span class="tag tag-blue">价值评分 {{ inspectorPaper.valueScore }}/100</span>
          <span class="tag tag-neutral tabular">被引 {{ inspectorPaper.citationCount }}</span>
          <a
            v-if="inspectorPaper.pdfUrl"
            :href="inspectorPaper.pdfUrl"
            target="_blank"
            rel="noopener"
            class="btn btn-secondary btn-xs"
          >
            <span>访问原文</span>
            <ExternalLink :size="12" />
          </a>
          <a
            v-if="inspectorPaper.codeUrl"
            :href="inspectorPaper.codeUrl"
            target="_blank"
            rel="noopener"
            class="btn btn-secondary btn-xs"
          >
            <Code2 :size="12" />
            <span>GitHub 源码</span>
          </a>
        </div>

        <div v-if="inspectorPaper.recommendReason" class="recommend-callout">
          组内推荐语：{{ inspectorPaper.recommendReason }}
        </div>

        <div>
          <h4 class="drawer-section-title">摘要</h4>
          <p class="inspector-prose">{{ inspectorPaper.abstract }}</p>
        </div>

        <div>
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px">
            <h4 class="drawer-section-title" style="margin: 0">PDF 全文实测数值表</h4>
            <button
              class="btn btn-secondary btn-xs"
              type="button"
              @click="
                pdfAttachId = inspectorPaper.id;
                inspectorPaper = null;
                pdfDrawerOpen = true;
              "
            >
              <FileUp :size="12" />
              <span>上传/更新 PDF</span>
            </button>
          </div>

          <div
            v-if="inspectorPaper.extractedResults && inspectorPaper.extractedResults.length > 0"
            class="table-shell"
          >
            <table class="data-table">
              <thead>
                <tr>
                  <th>数据集</th>
                  <th>指标</th>
                  <th>实测值</th>
                  <th>Baseline 对比</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(r, idx) in inspectorPaper.extractedResults" :key="idx">
                  <td>{{ r.dataset }}</td>
                  <td>{{ r.metric }}</td>
                  <td class="tabular"><strong>{{ r.value }}</strong></td>
                  <td>{{ r.baseline }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="inspector-muted">
            尚未解析该论文 PDF 全文。点击右上角「上传/更新 PDF」即可经 MinerU / PyMuPDF 抽取精确实验表。
          </p>
        </div>

        <div>
          <h4 class="drawer-section-title">技术演进与引文关联脉络 (#2, #5)</h4>
          <p v-if="loadingRelated" class="inspector-muted">正在检索关联论文与引文图谱...</p>
          <div v-else-if="relatedList.length > 0" class="related-list">
            <div v-for="rel in relatedList" :key="rel.paper.id" class="related-item">
              <div class="paper-badges-line">
                <span class="tag tag-blue">{{ rel.relationType }}</span>
                <span class="tag tag-neutral tabular">相似度 {{ rel.similarityScore }}%</span>
                <span class="paper-venue-inline">{{ rel.paper.year }} · {{ rel.paper.ccfTier }}</span>
              </div>
              <div class="related-title">{{ rel.paper.title }}</div>
              <div class="related-sub">{{ rel.paper.venue }}</div>
            </div>
          </div>
          <p v-else class="inspector-muted">暂未匹配到关联论文。</p>
        </div>
      </div>
    </SlideDrawer>

    <!-- Upload PDF Drawer -->
    <SlideDrawer
      :open="pdfDrawerOpen"
      title="上传闭源 PDF 全文解析"
      subtitle="调用 MinerU / PyMuPDF 还原实验表格，由 paper-extractor 抽取精确数值汇入对比矩阵"
      @close="pdfDrawerOpen = false"
    >
      <form class="form-stack" @submit.prevent="submitPdfUpload">
        <label class="field">
          <span class="field-label">选择本地 PDF 文件（最大 25MB）</span>
          <input class="input" type="file" accept=".pdf,application/pdf" required @change="onPdfFileChange" />
        </label>
        <label class="field">
          <span class="field-label">关联已有文献（可选，留空自动新建）</span>
          <select v-model="pdfAttachId" class="select">
            <option value="">自动创建新文献记录</option>
            <option v-for="p in workspace.papers" :key="p.id" :value="p.id">
              [{{ p.ccfTier }}] {{ p.title.slice(0, 48) }}
            </option>
          </select>
        </label>
        <div class="form-grid-2">
          <label class="field">
            <span class="field-label">期刊 / 会议名称（可选）</span>
            <input v-model="pdfVenue" class="input" type="text" placeholder="如 IEEE TPAMI / TSE" />
          </label>
          <label class="field">
            <span class="field-label">归档空间</span>
            <select v-model="pdfVis" class="select">
              <option value="lab_public">课题组公共空间</option>
              <option value="private">个人私密空间</option>
            </select>
          </label>
        </div>
        <div style="display: flex; justify-content: flex-end; gap: 8px">
          <button class="btn btn-ghost" type="button" @click="pdfDrawerOpen = false">取消</button>
          <button class="btn btn-primary" type="submit" :disabled="pdfParsing">
            {{ pdfParsing ? "正在解析表格与全文..." : "开始解析并抽取矩阵" }}
          </button>
        </div>
      </form>
    </SlideDrawer>

    <!-- Zotero Import Drawer -->
    <SlideDrawer
      :open="zoteroDrawerOpen"
      title="导入 Zotero / BetterBibTeX (.bib)"
      subtitle="批量导入文献并自动执行 CCF 分级，检测到本机 PDF 附件路径时自动解析"
      @close="zoteroDrawerOpen = false"
    >
      <form class="form-stack" @submit.prevent="submitZotero">
        <label class="field">
          <span class="field-label">上传 .bib 文件</span>
          <input class="input" type="file" accept=".bib,.txt" @change="onBibFileChange" />
        </label>
        <label class="field">
          <span class="field-label">或直接粘贴 BibTeX 内容</span>
          <textarea
            v-model="bibText"
            class="textarea"
            rows="9"
            placeholder="@article{zhang2025,&#10;  title={...},&#10;  journal={IEEE Transactions on Software Engineering},&#10;  year={2025}&#10;}"
            required
          />
        </label>
        <div class="form-grid-2">
          <label class="field">
            <span class="field-label">归档空间</span>
            <select v-model="bibVis" class="select">
              <option value="lab_public">课题组公共空间</option>
              <option value="private">个人私密空间</option>
            </select>
          </label>
          <label class="check-row" style="align-self: end; padding-bottom: 8px">
            <input v-model="bibAutoPdf" type="checkbox" />
            <span>自动解析本地附带 PDF</span>
          </label>
        </div>
        <div style="display: flex; justify-content: flex-end; gap: 8px">
          <button class="btn btn-ghost" type="button" @click="zoteroDrawerOpen = false">取消</button>
          <button class="btn btn-primary" type="submit" :disabled="bibImporting">
            {{ bibImporting ? "导入解析中..." : "导入文献库" }}
          </button>
        </div>
      </form>
    </SlideDrawer>

    <!-- Subscriptions Drawer -->
    <SlideDrawer
      :open="subDrawerOpen"
      title="小方向定时文献订阅"
      subtitle="按 Cron 周期自动巡检新论文并推送企业微信群"
      width="500px"
      @close="subDrawerOpen = false"
    >
      <div class="form-stack">
        <div class="sub-list">
          <div v-for="s in workspace.subscriptions" :key="s.id" class="sub-row">
            <div class="sub-row-head">
              <strong>{{ s.name }}</strong>
              <span class="tag tag-neutral tabular">{{ s.cronExpr }}</span>
            </div>
            <div class="sub-row-query">{{ s.query }}</div>
            <div class="sub-row-foot">
              <span class="inspector-muted">
                最低 {{ s.minTier }} · {{ s.includeClosedJournals ? "含闭源期刊" : "仅开源" }} · 上次新增 {{ s.lastNewCount }} 篇
              </span>
              <button
                class="btn btn-secondary btn-xs"
                type="button"
                :disabled="runningSubId === s.id"
                @click="runSub(s.id)"
              >
                <RefreshCw :size="11" />
                <span>{{ runningSubId === s.id ? "巡检中..." : "立即巡检" }}</span>
              </button>
            </div>
          </div>
        </div>

        <div style="height: 1px; background: var(--border-subtle); margin: 4px 0" />

        <form class="form-stack" @submit.prevent="createSubscription">
          <h4 class="drawer-section-title" style="margin: 0">新增订阅规则</h4>
          <label class="field">
            <span class="field-label">订阅名称</span>
            <input v-model="subName" class="input" type="text" placeholder="如：VLM 长上下文推理" required />
          </label>
          <label class="field">
            <span class="field-label">检索关键词（英文）</span>
            <input v-model="subQuery" class="input" type="text" placeholder="如：vision language long context" required />
          </label>
          <div class="form-grid-2">
            <label class="field">
              <span class="field-label">最低评级</span>
              <select v-model="subTier" class="select">
                <option value="Any">不限级别</option>
                <option value="CCF-B">至少 CCF-B</option>
                <option value="CCF-A">仅看 CCF-A</option>
              </select>
            </label>
            <label class="field">
              <span class="field-label">巡检周期</span>
              <select v-model="subCron" class="select">
                <option value="0 9 * * *">每天 09:00</option>
                <option value="0 9 * * 1,4">每周一/四 09:00</option>
                <option value="0 8 * * 1">每周一组会前</option>
              </select>
            </label>
          </div>
          <div style="display: flex; gap: 16px">
            <label class="check-row"><input v-model="subClosed" type="checkbox" /> <span>覆盖闭源期刊</span></label>
            <label class="check-row"><input v-model="subWecom" type="checkbox" /> <span>自动推送企业微信</span></label>
          </div>
          <button class="btn btn-primary" type="submit">保存订阅任务</button>
        </form>
      </div>
    </SlideDrawer>
  </div>
</template>

<style scoped>
.search-bar-shell {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px 6px 14px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--bg-surface);
  box-shadow: var(--shadow-xs);
  margin-bottom: 18px;
  transition: border-color 140ms var(--ease-out), box-shadow 140ms var(--ease-out);
}

.search-bar-shell:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.search-icon {
  color: var(--ink-muted);
  flex-shrink: 0;
}

.search-bare-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: 13.5px;
  color: var(--ink-primary);
}

.live-section {
  margin-bottom: 22px;
  padding: 14px 16px;
  border-radius: var(--radius-md);
  background: #f8fafc;
  border: 1px solid var(--accent-border);
}

.live-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--accent);
}

.filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.paper-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--bg-surface);
  overflow: hidden;
}

.paper-row {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  padding: 16px 18px;
  border-bottom: 1px solid var(--border-subtle);
  transition: background 120ms var(--ease-out);
}

.paper-row:last-child {
  border-bottom: none;
}

.paper-row:hover {
  background: rgba(247, 248, 250, 0.72);
}

.paper-row-main {
  flex: 1;
  min-width: 0;
}

.paper-badges-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
}

.paper-venue-inline {
  font-size: 12px;
  color: var(--ink-tertiary);
}

.paper-row-title {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.4;
  color: var(--ink-primary);
}

.paper-row-title.clickable {
  cursor: pointer;
}

.paper-row-title.clickable:hover {
  color: var(--accent);
}

.paper-row-abstract {
  margin: 0 0 10px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.quant-inline-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.quant-pill {
  font-size: 11.5px;
  padding: 2px 8px;
  border-radius: var(--radius-xs);
  background: var(--emerald-soft);
  color: var(--emerald);
}

.paper-meta-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.micro-tag {
  font-size: 11px;
  color: var(--ink-tertiary);
  background: var(--bg-subtle);
  padding: 2px 7px;
  border-radius: 4px;
}

.micro-tag.dataset {
  font-family: var(--font-mono);
}

.paper-row-side {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}

.score-metric {
  display: inline-flex;
  align-items: baseline;
  gap: 1px;
}

.score-num {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--ink-primary);
}

.score-unit {
  font-size: 11px;
  color: var(--ink-muted);
}

.paper-row-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.inspector-stack {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.inspector-meta-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.recommend-callout {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--accent-soft);
  color: #1e40af;
  font-size: 12.5px;
}

.drawer-section-title {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-primary);
}

.inspector-prose {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
  color: var(--ink-secondary);
}

.inspector-muted {
  margin: 0;
  font-size: 12px;
  color: var(--ink-tertiary);
}

.related-list,
.sub-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.related-item,
.sub-row {
  padding: 11px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-sidebar);
}

.related-title {
  font-size: 13px;
  font-weight: 600;
  margin-top: 2px;
}

.related-sub,
.sub-row-query {
  font-size: 12px;
  color: var(--ink-tertiary);
  margin-top: 3px;
  font-family: var(--font-mono);
}

.sub-row-head,
.sub-row-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.sub-row-foot {
  margin-top: 8px;
}

@media (max-width: 760px) {
  .paper-row {
    flex-direction: column;
  }
  .paper-row-side {
    flex-direction: row;
    align-items: center;
    width: 100%;
  }
}
</style>
