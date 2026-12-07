<script setup lang="ts">
import { computed, ref } from "vue";
import { BookOpenCheck, Cpu, Play, ShieldAlert, Wrench } from "lucide-vue-next";
import { apiFetch } from "../../services/api";
import { notify, workspace } from "../../stores/workspace";

const subTab = ref<"subagent" | "skills" | "runtime">("subagent");
const selectedSkillName = ref<string>("");

const role = ref<"novelty-critic" | "peer-reviewer" | "paper-extractor">("novelty-critic");
const taskInput = ref(
  "基于仓库调用图增量更新与单测覆盖率增量的代码修复 GRPO 可验证奖励机制，目标投稿 ICSE/FSE。"
);
const running = ref(false);
const output = ref("");
const outputMeta = ref("");

const skills = computed(() => workspace.bootstrap?.piStatus.skills || []);
const activeSkill = computed(
  () => skills.value.find((s) => s.name === selectedSkillName.value) || skills.value[0] || null
);

async function runSubagent() {
  if (!taskInput.value.trim()) return;
  running.value = true;
  output.value = "";
  try {
    const res = await apiFetch<{ role: string; mode: string; modelUsed?: string; output: string }>(
      "/api/subagent/run",
      {
        method: "POST",
        body: JSON.stringify({ role: role.value, task: taskInput.value.trim() })
      }
    );
    outputMeta.value = `${res.role} · ${res.mode}${res.modelUsed ? ` (${res.modelUsed})` : ""}`;
    output.value = res.output;
  } catch (err) {
    notify(err instanceof Error ? err.message : "调用失败");
  } finally {
    running.value = false;
  }
}
</script>

<template>
  <div class="view-container">
    <div class="page-header">
      <div>
        <h1 class="page-title">Pi 技能与隔离审查台</h1>
        <p class="page-subtitle">
          独立内存会话执行红蓝对抗查重与顶会审稿，浏览课题组 Git 共享 `.pi/skills/` 方法论
        </p>
      </div>
      <div class="segmented">
        <button class="segmented-item" :class="{ active: subTab === 'subagent' }" type="button" @click="subTab = 'subagent'">
          <ShieldAlert :size="13" />
          <span>隔离 Subagent 审查</span>
        </button>
        <button class="segmented-item" :class="{ active: subTab === 'skills' }" type="button" @click="subTab = 'skills'">
          <BookOpenCheck :size="13" />
          <span>共享 Skills ({{ skills.length }})</span>
        </button>
        <button class="segmented-item" :class="{ active: subTab === 'runtime' }" type="button" @click="subTab = 'runtime'">
          <Cpu :size="13" />
          <span>Pi 1.8 内核诊断</span>
        </button>
      </div>
    </div>

    <!-- Subtab 1: Subagent Workbench -->
    <div v-if="subTab === 'subagent'" class="studio-grid">
      <form class="studio-card form-stack" @submit.prevent="runSubagent">
        <label class="field">
          <span class="field-label">选择隔离审查角色（独立 SessionManager.inMemory）</span>
          <select v-model="role" class="select">
            <option value="novelty-critic">novelty-critic · 毒舌创新性查重官 (#14)</option>
            <option value="peer-reviewer">peer-reviewer · NeurIPS / ICSE 资深审稿人 (#35)</option>
            <option value="paper-extractor">paper-extractor · 严谨文献指标抽取员 (#10)</option>
          </select>
        </label>

        <label class="field">
          <span class="field-label">输入待评审的 Idea 构想、摘要或实验片段</span>
          <textarea v-model="taskInput" class="textarea" rows="8" required />
        </label>

        <div style="display: flex; justify-content: flex-end">
          <button class="btn btn-primary" type="submit" :disabled="running">
            <Play :size="13" />
            <span>{{ running ? "正在独立会话评审..." : "启动隔离 Subagent" }}</span>
          </button>
        </div>
      </form>

      <section class="studio-card output-card">
        <div class="output-head">
          <span class="field-label">审查结论输出</span>
          <span v-if="outputMeta" class="tag tag-blue">{{ outputMeta }}</span>
        </div>
        <div v-if="output" class="md-reader">{{ output }}</div>
        <div v-else class="empty-state" style="padding: 48px 16px">
          <p class="empty-state-title">等待发起审查</p>
          <p class="empty-state-desc">
            隔离会话不会继承主对话的自我肯定偏见；配置大模型 API Key 后将由真实 Pi 1.8 AgentSession 执行。
          </p>
        </div>
      </section>
    </div>

    <!-- Subtab 2: Shared Pi Skills 2-Pane Reader -->
    <div v-else-if="subTab === 'skills'" class="skills-split">
      <div class="skills-rail">
        <button
          v-for="s in skills"
          :key="s.name"
          class="skill-btn"
          :class="{ active: activeSkill?.name === s.name }"
          type="button"
          @click="selectedSkillName = s.name"
        >
          <div class="skill-code">/skill:{{ s.name }}</div>
          <div class="skill-desc">{{ s.description }}</div>
        </button>
      </div>
      <div v-if="activeSkill" class="studio-card" style="flex: 1">
        <div class="output-head" style="margin-bottom: 12px">
          <strong style="font-size: 15px">/skill:{{ activeSkill.name }}</strong>
          <code style="font-size: 11.5px; color: var(--ink-tertiary)">{{ activeSkill.filePath }}</code>
        </div>
        <div class="md-reader">{{ activeSkill.fullContent }}</div>
      </div>
    </div>

    <!-- Subtab 3: Pi 1.8 Runtime & Mode Diagnostics -->
    <div v-else-if="workspace.bootstrap" class="runtime-grid">
      <section class="studio-card">
        <div class="output-head" style="margin-bottom: 12px">
          <span class="section-h"><Wrench :size="14" /> 已挂载进程内扩展</span>
          <span class="tag tag-emerald">{{ workspace.bootstrap.piStatus.piPackageVersion }}</span>
        </div>
        <div class="ext-list">
          <div
            v-for="ext in workspace.bootstrap.piStatus.extensions"
            :key="ext.name"
            class="ext-item"
          >
            <div class="ext-name">{{ ext.name }}</div>
            <div class="ext-tools">
              <span v-for="t in ext.tools" :key="t" class="tag tag-neutral">{{ t }}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="studio-card">
        <div class="output-head" style="margin-bottom: 12px">
          <span class="section-h"><Cpu :size="14" /> 阶段动态收敛模式 (/mode)</span>
        </div>
        <div class="ext-list">
          <div v-for="m in workspace.bootstrap.piStatus.modes" :key="m.id" class="ext-item">
            <div class="ext-name">{{ m.label }}</div>
            <div class="skill-desc" style="margin-bottom: 6px">{{ m.description }}</div>
            <div class="ext-tools">
              <span v-for="t in m.activeTools" :key="t" class="tag tag-blue">{{ t }}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.studio-grid,
.runtime-grid {
  display: grid;
  grid-template-columns: 1fr 1.15fr;
  gap: 16px;
  align-items: start;
}

.studio-card {
  padding: 18px 20px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
}

.output-card {
  min-height: 310px;
}

.output-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.section-h {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 600;
}

.skills-split {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}

.skills-rail {
  width: 280px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.skill-btn {
  width: 100%;
  text-align: left;
  padding: 11px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  background: var(--bg-sidebar);
  transition: all 120ms var(--ease-out);
}

.skill-btn:hover {
  border-color: var(--border-default);
}

.skill-btn.active {
  background: var(--bg-surface);
  border-color: var(--accent-border);
  box-shadow: var(--shadow-xs);
}

.skill-code {
  font-family: var(--font-mono);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-primary);
  margin-bottom: 4px;
}

.skill-desc {
  font-size: 12px;
  color: var(--ink-tertiary);
  line-height: 1.45;
}

.ext-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ext-item {
  padding: 11px 12px;
  border-radius: var(--radius-sm);
  background: var(--bg-sidebar);
  border: 1px solid var(--border-subtle);
}

.ext-name {
  font-family: var(--font-mono);
  font-size: 12.5px;
  font-weight: 600;
  margin-bottom: 6px;
}

.ext-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

@media (max-width: 900px) {
  .studio-grid,
  .runtime-grid {
    grid-template-columns: 1fr;
  }
  .skills-split {
    flex-direction: column;
  }
  .skills-rail {
    width: 100%;
  }
}
</style>
