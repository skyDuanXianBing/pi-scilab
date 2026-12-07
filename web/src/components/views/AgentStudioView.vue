<script setup lang="ts">
import { computed, ref } from "vue";
import { ArrowUp } from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import MarkdownView from "../MarkdownView.vue";
import { apiFetch } from "../../services/api";
import { notify, workspace } from "../../stores/workspace";

type Tab = "review" | "skills" | "runtime";
type Role = "novelty-critic" | "peer-reviewer" | "paper-extractor";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "review", label: "审查" },
  { id: "skills", label: "技能" },
  { id: "runtime", label: "运行状态" }
];

const ROLES: Array<{ id: Role; label: string; placeholder: string }> = [
  { id: "novelty-critic", label: "创新性查重", placeholder: "描述你的创新点，看看是否和已有工作撞车" },
  { id: "peer-reviewer", label: "模拟审稿", placeholder: "粘贴摘要或章节，获取审稿意见" },
  { id: "paper-extractor", label: "指标抽取", placeholder: "粘贴实验段落，抽取数据集、指标与数值" }
];

const SKILL_LABELS: Record<string, string> = {
  "lit-deep-survey": "深度文献调研",
  "idea-novelty-check": "创新性查重",
  "exp-ablation-log": "实验与消融记录",
  "paper-story-review": "论文写作与审稿"
};

const tab = ref<Tab>("review");

/* ---------------- Review ---------------- */

const role = ref<Role>("novelty-critic");
const task = ref("基于仓库调用图增量更新与单测覆盖率增量的代码修复 GRPO 可验证奖励机制，目标投稿 ICSE/FSE。");
const running = ref(false);
const result = ref<{ role: Role; model: string; output: string } | null>(null);

const roleInfo = computed(() => ROLES.find((r) => r.id === role.value)!);
const pi = computed(() => workspace.bootstrap?.piStatus);
const modelLabel = computed(() => {
  if (!pi.value?.activeLlmReady) return "";
  return pi.value.configuredModel;
});

async function run() {
  if (!task.value.trim() || running.value) return;
  running.value = true;
  try {
    const res = await apiFetch<{ role: string; mode: string; modelUsed?: string; output: string }>(
      "/api/subagent/run",
      { method: "POST", body: JSON.stringify({ role: role.value, task: task.value.trim() }) }
    );
    result.value = {
      role: role.value,
      model: res.modelUsed || (res.mode === "pi_sdk" ? "" : "离线规则"),
      output: res.output
    };
  } catch (err) {
    notify(err instanceof Error ? err.message : "运行失败");
  } finally {
    running.value = false;
  }
}

function roleLabel(id: Role): string {
  return ROLES.find((r) => r.id === id)?.label || id;
}

/* ---------------- Skills ---------------- */

const skills = computed(() => pi.value?.skills || []);
const openSkillName = ref<string | null>(null);
const openSkill = computed(() => skills.value.find((s) => s.name === openSkillName.value) || null);

function skillLabel(name: string): string {
  return SKILL_LABELS[name] || name;
}

function stripFrontmatter(md: string): string {
  return (md || "")
    .replace(/^---\n[\s\S]*?\n---\n?/, "")
    .replace(/^#\s.*\n/, "")
    .replace(/\s*[（(]?#\d+(?:\s*[-–~、,，]\s*#?\d+)*[)）]?/g, "")
    .trim();
}

/* ---------------- Runtime ---------------- */

function modeName(label: string): string {
  return label.replace(/\s*\(\/mode\s+\w+\)\s*$/, "");
}

function openSettings() {
  workspace.settingsDrawerOpen = true;
}
</script>

<template>
  <div class="view-container">
    <div class="page-header">
      <h1 class="page-title">智能体</h1>
    </div>

    <div class="q-toolbar">
      <div class="q-tabs" role="tablist">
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
    </div>

    <!-- Review -->
    <section v-if="tab === 'review'" class="review">
      <div class="roles" role="radiogroup">
        <button
          v-for="r in ROLES"
          :key="r.id"
          type="button"
          role="radio"
          :aria-checked="role === r.id"
          :class="{ active: role === r.id }"
          @click="role = r.id"
        >
          {{ r.label }}
        </button>
      </div>

      <form class="composer" @submit.prevent="run">
        <textarea
          v-model="task"
          rows="5"
          :placeholder="roleInfo.placeholder"
          @keydown.meta.enter.prevent="run"
          @keydown.ctrl.enter.prevent="run"
        />
        <div class="composer-bar">
          <button v-if="modelLabel" class="q-text-btn model" type="button" @click="openSettings">
            <span class="q-dot ok" />
            {{ modelLabel }}
          </button>
          <button v-else class="q-text-btn model" type="button" @click="openSettings">
            <span class="q-dot" />
            未配置模型
          </button>
          <button class="send" type="submit" :disabled="running || !task.trim()" aria-label="运行">
            <span v-if="running" class="spinner" />
            <ArrowUp v-else :size="16" :stroke-width="2.2" />
          </button>
        </div>
      </form>

      <article v-if="result" class="answer">
        <p class="answer-meta">
          {{ roleLabel(result.role) }}<template v-if="result.model"> · {{ result.model }}</template>
        </p>
        <MarkdownView :source="result.output" />
      </article>
    </section>

    <!-- Skills -->
    <section v-else-if="tab === 'skills'">
      <div
        v-for="s in skills"
        :key="s.name"
        class="q-row"
        role="button"
        tabindex="0"
        @click="openSkillName = s.name"
        @keydown.enter="openSkillName = s.name"
      >
        <span class="skill-name">{{ skillLabel(s.name) }}</span>
        <span class="q-row-title skill-desc">{{ s.description }}</span>
      </div>
      <div v-if="!skills.length" class="q-empty"><p>暂无技能</p></div>
    </section>

    <!-- Runtime -->
    <section v-else-if="pi" class="runtime">
      <div class="q-section">
        <div class="q-section-head">
          <h3>模型</h3>
          <button class="q-text-btn" type="button" @click="openSettings">设置</button>
        </div>
        <dl class="q-props flush">
          <dt>状态</dt>
          <dd class="text status">
            <span class="q-dot" :class="pi.activeLlmReady ? 'ok' : ''" />
            {{ pi.activeLlmReady ? "已连接" : "未配置，使用离线规则" }}
          </dd>
          <template v-if="pi.activeLlmReady">
            <dt>服务商</dt>
            <dd class="text">{{ pi.configuredProvider }}</dd>
            <dt>模型</dt>
            <dd class="text">{{ pi.configuredModel }}</dd>
          </template>
        </dl>
      </div>

      <div class="q-section">
        <h3>模式</h3>
        <ul class="plain">
          <li v-for="m in pi.modes" :key="m.id">
            <div class="plain-head">
              <span class="plain-title">{{ modeName(m.label) }}</span>
              <code class="plain-code">/mode {{ m.id }}</code>
            </div>
            <p class="plain-desc">{{ m.description }}</p>
          </li>
        </ul>
      </div>

      <div class="q-section">
        <h3>扩展</h3>
        <ul class="plain">
          <li v-for="ext in pi.extensions" :key="ext.name">
            <div class="plain-head">
              <span class="plain-title">{{ ext.name }}</span>
              <span class="plain-count tabular">{{ ext.tools.length }} 个工具</span>
            </div>
            <p class="plain-desc mono">{{ ext.tools.join("  ") }}</p>
          </li>
        </ul>
      </div>

      <p class="version">{{ pi.piPackageVersion }}</p>
    </section>

    <!-- Skill reader -->
    <SlideDrawer :open="Boolean(openSkill)" width="680px" @close="openSkillName = null">
      <template #header>
        <span v-if="openSkill" class="q-crumb">技能 · /skill:{{ openSkill.name }}</span>
      </template>
      <article v-if="openSkill">
        <h2 class="q-title">{{ skillLabel(openSkill.name) }}</h2>
        <p class="skill-lede">{{ openSkill.description }}</p>
        <MarkdownView class="skill-body" :source="stripFrontmatter(openSkill.fullContent)" />
      </article>
    </SlideDrawer>
  </div>
</template>

<style scoped>
/* ---------- Review ---------- */
.review {
  max-width: 760px;
}

.roles {
  display: flex;
  gap: 20px;
  margin-bottom: 14px;
}

.roles button {
  position: relative;
  padding: 4px 0;
  border: none;
  background: transparent;
  font-size: 14px;
  color: var(--ink-tertiary);
  transition: color 120ms var(--ease-out);
}

.roles button:hover {
  color: var(--ink-primary);
}

.roles button.active {
  color: var(--ink-primary);
  font-weight: 500;
}

.roles button.active::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: -2px;
  height: 1.5px;
  border-radius: 1px;
  background: var(--ink-primary);
}

.composer {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg, 14px);
  background: var(--bg-surface);
  box-shadow: var(--shadow-xs);
  transition: border-color 140ms var(--ease-out), box-shadow 140ms var(--ease-out);
}

.composer:focus-within {
  border-color: var(--border-strong);
  box-shadow: 0 0 0 4px rgba(24, 24, 27, 0.035);
}

.composer textarea {
  display: block;
  width: 100%;
  padding: 16px 18px 6px;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  font-size: 14.5px;
  line-height: 1.75;
  color: var(--ink-primary);
}

.composer textarea::placeholder {
  color: var(--ink-muted);
}

.composer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px 10px 10px;
}

.model {
  color: var(--ink-tertiary);
}

.send {
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  background: var(--ink-primary);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: opacity 120ms var(--ease-out);
}

.send:disabled {
  opacity: 0.3;
  cursor: default;
}

.spinner {
  width: 13px;
  height: 13px;
  border: 1.8px solid rgba(255, 255, 255, 0.35);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.answer {
  margin-top: 36px;
}

.answer-meta {
  margin: 0 0 14px;
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

/* ---------- Skills ---------- */
.skill-name {
  width: 140px;
  flex-shrink: 0;
  font-size: 14px;
  color: var(--ink-primary);
}

.skill-desc {
  font-size: 13px;
  color: var(--ink-tertiary);
}

.skill-lede {
  margin: 10px 0 0;
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--ink-secondary);
}

.skill-body {
  margin-top: 28px;
  padding-top: 28px;
  border-top: 1px solid var(--border-subtle);
}

/* ---------- Runtime ---------- */
.runtime {
  max-width: 760px;
}

.status {
  display: flex;
  align-items: center;
  gap: 8px;
}

.plain {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.plain-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.plain-title {
  font-size: 14px;
  color: var(--ink-primary);
}

.plain-code {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--ink-tertiary);
}

.plain-count {
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

.plain-desc {
  margin: 3px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink-tertiary);
}

.plain-desc.mono {
  font-family: var(--font-mono);
  font-size: 12px;
  word-spacing: 6px;
}

.version {
  margin: 36px 0 0;
  font-size: 12px;
  color: var(--ink-muted);
}

@media (max-width: 900px) {
  .skill-desc {
    display: none;
  }
}
</style>
