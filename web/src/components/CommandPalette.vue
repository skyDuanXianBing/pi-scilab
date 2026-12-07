<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import {
  ArrowRight,
  BookOpen,
  Cpu,
  Globe,
  KanbanSquare,
  Lock,
  MessageSquare,
  Radar,
  Search,
  Settings,
  Table2
} from "lucide-vue-next";
import { switchSpace, workspace } from "../stores/workspace";

const query = ref("");
const inputRef = ref<HTMLInputElement | null>(null);

interface CmdItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: unknown;
  run: () => void;
}

const commands = computed<CmdItem[]>(() => {
  const base: CmdItem[] = [
    { id: "nav-kanban", group: "导航", label: "前往研究看板", hint: "5 阶段流水线", icon: KanbanSquare, run: () => (workspace.activeRoute = "kanban") },
    { id: "nav-lit", group: "导航", label: "前往文献雷达", hint: "闭源期刊 / PDF / Zotero", icon: Radar, run: () => (workspace.activeRoute = "literature") },
    { id: "nav-synth", group: "导航", label: "前往矩阵与综述", hint: "Dataset × Metric × Baseline", icon: Table2, run: () => (workspace.activeRoute = "synthesis") },
    { id: "nav-kb", group: "导航", label: "前往双空间知识库", hint: "SQLite FTS5 + Markdown", icon: BookOpen, run: () => (workspace.activeRoute = "kb") },
    { id: "nav-agents", group: "导航", label: "前往 Pi 技能与审查", hint: "Subagents & Skills", icon: Cpu, run: () => (workspace.activeRoute = "agents") },
    { id: "nav-team", group: "导航", label: "前往同门与企微", hint: "@机器人联调 & 技能匹配", icon: MessageSquare, run: () => (workspace.activeRoute = "team") },
    { id: "sp-lab", group: "工作空间", label: "切换至课题组公共空间", hint: "Lab Commons", icon: Globe, run: () => void switchSpace("lab") },
    { id: "sp-priv", group: "工作空间", label: "切换至我的个人私密空间", hint: "Personal (需登录)", icon: Lock, run: () => void switchSpace("personal") },
    { id: "open-settings", group: "系统", label: "打开模型与 PDF 引擎设置", hint: "DeepSeek / OpenAI / Ollama", icon: Settings, run: () => (workspace.settingsDrawerOpen = true) }
  ];

  const q = query.value.trim().toLowerCase();
  if (!q) return base;

  const matchedBase = base.filter(
    (c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
  );
  const matchedPapers: CmdItem[] = workspace.papers
    .filter((p) => p.title.toLowerCase().includes(q) || p.venue.toLowerCase().includes(q))
    .slice(0, 4)
    .map((p) => ({
      id: `p-${p.id}`,
      group: "文献",
      label: p.title,
      hint: `${p.ccfTier} · ${p.year}`,
      icon: Radar,
      run: () => {
        workspace.activeRoute = "literature";
      }
    }));

  return [...matchedBase, ...matchedPapers];
});

function execute(item: CmdItem) {
  workspace.commandPaletteOpen = false;
  query.value = "";
  item.run();
}

function onGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    workspace.commandPaletteOpen = !workspace.commandPaletteOpen;
  } else if (e.key === "Escape" && workspace.commandPaletteOpen) {
    workspace.commandPaletteOpen = false;
  }
}

watch(
  () => workspace.commandPaletteOpen,
  async (open) => {
    if (open) {
      query.value = "";
      await nextTick();
      inputRef.value?.focus();
    }
  }
);

onMounted(() => window.addEventListener("keydown", onGlobalKeydown));
onUnmounted(() => window.removeEventListener("keydown", onGlobalKeydown));
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="workspace.commandPaletteOpen"
        class="cmd-backdrop"
        @click.self="workspace.commandPaletteOpen = false"
      >
        <div class="cmd-dialog" role="dialog" aria-modal="true" aria-label="快捷命令面板">
          <div class="cmd-input-row">
            <Search :size="16" :stroke-width="1.8" class="cmd-icon" />
            <input
              ref="inputRef"
              v-model="query"
              class="cmd-input"
              type="text"
              placeholder="输入页面名称、文献标题或快捷操作..."
              @keydown.enter.prevent="commands[0] && execute(commands[0])"
            />
            <kbd class="kbd-esc">ESC</kbd>
          </div>
          <div class="cmd-list">
            <button
              v-for="item in commands"
              :key="item.id"
              class="cmd-item"
              type="button"
              @click="execute(item)"
            >
              <component :is="item.icon" :size="15" :stroke-width="1.75" class="cmd-item-icon" />
              <span class="cmd-item-label">{{ item.label }}</span>
              <span class="cmd-item-hint">{{ item.hint }}</span>
              <ArrowRight :size="13" class="cmd-arrow" />
            </button>
            <div v-if="commands.length === 0" class="cmd-empty">未匹配到快捷命令或文献</div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.cmd-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(15, 23, 42, 0.34);
  backdrop-filter: blur(3px);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-top: 12vh;
}

.cmd-dialog {
  width: 560px;
  max-width: 92vw;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.cmd-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-subtle);
}

.cmd-icon {
  color: var(--ink-muted);
}

.cmd-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 14px;
  color: var(--ink-primary);
}

.kbd-esc {
  font-family: var(--font-mono);
  font-size: 10.5px;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid var(--border-default);
  color: var(--ink-tertiary);
}

.cmd-list {
  max-height: 360px;
  overflow-y: auto;
  padding: 6px;
}

.cmd-item {
  width: 100%;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  padding: 9px 10px;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  transition: background 110ms var(--ease-out);
}

.cmd-item:hover {
  background: var(--bg-subtle);
}

.cmd-item-icon {
  color: var(--ink-tertiary);
  flex-shrink: 0;
}

.cmd-item-label {
  flex: 1;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cmd-item-hint {
  font-size: 11.5px;
  color: var(--ink-muted);
}

.cmd-arrow {
  color: var(--ink-muted);
}

.cmd-empty {
  padding: 28px 16px;
  text-align: center;
  color: var(--ink-muted);
  font-size: 13px;
}
</style>
