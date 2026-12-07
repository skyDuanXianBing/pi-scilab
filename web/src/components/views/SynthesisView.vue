<script setup lang="ts">
import { computed, ref } from "vue";
import { Compass, Layers, Sparkles, Table2, X } from "lucide-vue-next";
import { apiFetch } from "../../services/api";
import { notify, refreshWorkspace, toggleTrayPaper, workspace } from "../../stores/workspace";
import type { SynthesisResult } from "../../types/scilab";

const title = ref("AI4SE 与长上下文高效智能体综述对比矩阵");
const focusTopic = ref("Code Agent & Efficient Attention");
const publishToLab = ref(true);
const pushWecom = ref(false);
const generating = ref(false);
const activeSubView = ref<"matrix" | "taxonomy" | "timeline">("matrix");

const selectedPapers = computed(() =>
  workspace.selectedPaperIds.map((id) => {
    const found = workspace.papers.find((p) => p.id === id);
    return { id, label: found ? found.title : id };
  })
);

async function generate() {
  if (workspace.selectedPaperIds.length === 0) {
    notify("请先在「文献雷达」勾选至少 1 篇论文加入矩阵");
    return;
  }
  generating.value = true;
  try {
    const res = await apiFetch<SynthesisResult>("/api/synthesis/generate", {
      method: "POST",
      body: JSON.stringify({
        paperIds: workspace.selectedPaperIds,
        title: title.value.trim(),
        focusTopic: focusTopic.value.trim(),
        memberId: workspace.memberId,
        publishToLab: publishToLab.value,
        pushWecom: pushWecom.value
      })
    });
    workspace.synthesisResult = res;
    activeSubView.value = "matrix";
    notify("深度对比矩阵与综述已生成并写入自建 Markdown 知识库");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "生成失败");
  } finally {
    generating.value = false;
  }
}
</script>

<template>
  <div class="view-container">
    <div class="page-header">
      <div>
        <h1 class="page-title">矩阵与深度综述工坊</h1>
        <p class="page-subtitle">
          自动梳理方法流派、学术演进时间线与 Dataset × Metric × Baseline 对比矩阵（融合 PDF 实测数值）
        </p>
      </div>
      <div class="header-actions">
        <button class="btn btn-primary" type="button" :disabled="generating" @click="generate">
          <Sparkles :size="14" />
          <span>{{ generating ? "正在综合归纳..." : "生成对比矩阵与综述" }}</span>
        </button>
      </div>
    </div>

    <!-- Compact Config Strip -->
    <section class="synth-bar">
      <div class="form-grid-2" style="margin-bottom: 12px">
        <label class="field">
          <span class="field-label">综述报告标题</span>
          <input v-model="title" class="input" type="text" />
        </label>
        <label class="field">
          <span class="field-label">研究子方向</span>
          <input v-model="focusTopic" class="input" type="text" />
        </label>
      </div>

      <div class="tray-row">
        <div class="tray-chips">
          <span v-for="p in selectedPapers" :key="p.id" class="tray-pill">
            <span>{{ p.label.length > 40 ? `${p.label.slice(0, 38)}...` : p.label }}</span>
            <button type="button" class="tray-x" @click="toggleTrayPaper(p.id)">
              <X :size="12" />
            </button>
          </span>
          <span v-if="selectedPapers.length === 0" class="muted-note">
            尚未选择论文，请前往「文献雷达」点击「加入矩阵」。
          </span>
        </div>

        <div class="tray-opts">
          <label class="check-row"><input v-model="publishToLab" type="checkbox" /> <span>公开课题组库</span></label>
          <label class="check-row"><input v-model="pushWecom" type="checkbox" /> <span>同步企微</span></label>
        </div>
      </div>
    </section>

    <!-- Generated Synthesis Output -->
    <template v-if="workspace.synthesisResult">
      <div class="result-head-bar">
        <div class="segmented">
          <button class="segmented-item" :class="{ active: activeSubView === 'matrix' }" type="button" @click="activeSubView = 'matrix'">
            <Table2 :size="13" />
            <span>Baseline 对比矩阵 ({{ workspace.synthesisResult.matrix.length }})</span>
          </button>
          <button class="segmented-item" :class="{ active: activeSubView === 'taxonomy' }" type="button" @click="activeSubView = 'taxonomy'">
            <Layers :size="13" />
            <span>方法流派分类 ({{ workspace.synthesisResult.taxonomy.length }})</span>
          </button>
          <button class="segmented-item" :class="{ active: activeSubView === 'timeline' }" type="button" @click="activeSubView = 'timeline'">
            <Compass :size="13" />
            <span>演进时间线与 Gap</span>
          </button>
        </div>

        <div class="archive-meta">
          <span class="tag tag-emerald">已归档 Markdown</span>
          <code class="path-code">{{ workspace.synthesisResult.kbEntry.mdFilePath }}</code>
        </div>
      </div>

      <!-- Subview 1: Matrix Table -->
      <div v-if="activeSubView === 'matrix'" class="table-shell">
        <table class="data-table">
          <thead>
            <tr>
              <th>论文</th>
              <th>年份</th>
              <th>来源 / 评级</th>
              <th>访问与解析</th>
              <th>核心方法</th>
              <th>数据集</th>
              <th>PDF 实测数值</th>
              <th>代码状态</th>
              <th>Baseline 定位</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in workspace.synthesisResult.matrix" :key="r.paperId">
              <td style="max-width: 240px"><strong>{{ r.paperShort }}</strong></td>
              <td class="tabular">{{ r.year }}</td>
              <td>
                <div>{{ r.venue }}</div>
                <span class="tag tag-blue" style="margin-top: 4px">{{ r.ccfTier }}</span>
              </td>
              <td>
                <span class="tag" :class="r.fulltextParsed ? 'tag-emerald' : r.accessLabel.includes('闭源') ? 'tag-amber' : 'tag-emerald'">
                  {{ r.accessLabel }}
                </span>
              </td>
              <td>{{ r.methodTags.join(", ") }}</td>
              <td class="mono-cell">{{ r.datasets.join(", ") }}</td>
              <td>
                <div v-if="r.quantitativeHighlights.length > 0" class="quant-col">
                  <div v-for="(h, i) in r.quantitativeHighlights" :key="i" class="quant-item tabular">
                    {{ h }}
                  </div>
                </div>
                <span v-else class="muted-note">待上传 PDF</span>
              </td>
              <td>{{ r.codeStatus }}</td>
              <td>{{ r.baselineRole }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Subview 2: Method Taxonomy -->
      <div v-else-if="activeSubView === 'taxonomy'" class="taxonomy-grid">
        <article
          v-for="c in workspace.synthesisResult.taxonomy"
          :key="c.paradigm"
          class="tax-card"
        >
          <div class="tax-head">
            <h3>{{ c.paradigm }}</h3>
            <span class="tag tag-blue">{{ c.paperCount }} 篇</span>
          </div>
          <p class="tax-summary">{{ c.coreMechanismSummary.replace(/\*\*/g, "") }}</p>
          <ul class="tax-list">
            <li v-for="(p, i) in c.papers" :key="i">
              <span class="tabular year-tag">{{ p.year }}</span>
              <span>{{ p.title }}</span>
            </li>
          </ul>
        </article>
      </div>

      <!-- Subview 3: Timeline & Research Gaps -->
      <div v-else class="timeline-layout">
        <section class="panel-box">
          <h3 class="box-title">学术进展演进时间线</h3>
          <div v-for="step in workspace.synthesisResult.timeline" :key="step.year" class="tl-year-block">
            <div class="tl-year tabular">{{ step.year }}</div>
            <div class="tl-items">
              <div v-for="(m, idx) in step.milestones" :key="idx" class="tl-card">
                <div class="tl-card-head">
                  <strong>{{ m.title }}</strong>
                  <span class="tag tag-neutral">{{ m.venue }} · {{ m.ccfTier }}</span>
                </div>
                <p class="tl-shift">{{ m.keyShift }}</p>
              </div>
            </div>
          </div>
        </section>

        <section class="panel-box">
          <h3 class="box-title">Survey 关键 Gap 与创新启发</h3>
          <ul class="gap-list">
            <li v-for="(g, i) in workspace.synthesisResult.gapsAndIdeas" :key="i">{{ g }}</li>
          </ul>
        </section>
      </div>
    </template>

    <div v-else class="empty-state">
      <p class="empty-state-title">准备就绪 · 已勾选 {{ selectedPapers.length }} 篇文献</p>
      <p class="empty-state-desc">
        点击右上角「生成对比矩阵与综述」，系统将自动聚类方法流派、提取 PDF 精确指标并持久化写入自建 Markdown 知识库。
      </p>
    </div>
  </div>
</template>

<style scoped>
.synth-bar {
  padding: 16px 18px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-sidebar);
  margin-bottom: 18px;
}

.tray-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.tray-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  flex: 1;
}

.tray-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: var(--radius-xs);
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  font-size: 12px;
  color: var(--ink-primary);
}

.tray-x {
  border: none;
  background: transparent;
  padding: 0;
  color: var(--ink-muted);
  display: inline-flex;
}

.tray-x:hover {
  color: var(--ink-primary);
}

.tray-opts {
  display: flex;
  align-items: center;
  gap: 14px;
}

.result-head-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.archive-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.path-code {
  font-size: 11.5px;
  color: var(--ink-tertiary);
}

.mono-cell {
  font-family: var(--font-mono);
  font-size: 11.5px;
}

.quant-col {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.quant-item {
  font-size: 11.5px;
  color: var(--emerald);
  font-weight: 500;
}

.muted-note {
  font-size: 12px;
  color: var(--ink-muted);
}

.taxonomy-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 14px;
}

.tax-card,
.panel-box {
  padding: 18px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
}

.tax-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.tax-head h3,
.box-title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 600;
}

.box-title {
  margin-bottom: 14px;
}

.tax-summary {
  margin: 0 0 12px;
  font-size: 12.5px;
  color: var(--ink-secondary);
}

.tax-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 12.5px;
}

.tax-list li {
  display: flex;
  gap: 8px;
  align-items: baseline;
}

.year-tag {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-tertiary);
}

.timeline-layout {
  display: grid;
  grid-template-columns: 1.5fr 1fr;
  gap: 16px;
}

.tl-year-block {
  display: flex;
  gap: 16px;
  margin-bottom: 14px;
}

.tl-year {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 700;
  color: var(--accent);
  padding-top: 4px;
  width: 44px;
  flex-shrink: 0;
}

.tl-items {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tl-card {
  padding: 11px 13px;
  border-radius: var(--radius-sm);
  background: var(--bg-sidebar);
  border: 1px solid var(--border-subtle);
}

.tl-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.tl-shift {
  margin: 6px 0 0;
  font-size: 12.5px;
  color: var(--ink-secondary);
}

.gap-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
  color: var(--ink-secondary);
  line-height: 1.65;
}

@media (max-width: 900px) {
  .timeline-layout {
    grid-template-columns: 1fr;
  }
}
</style>
