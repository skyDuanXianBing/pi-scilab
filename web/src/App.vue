<script setup lang="ts">
import { computed, onMounted } from "vue";
import { Globe, Lock, Menu, RefreshCw } from "lucide-vue-next";
import SidebarNav from "./components/SidebarNav.vue";
import CommandPalette from "./components/CommandPalette.vue";
import AuthModal from "./components/modals/AuthModal.vue";
import SettingsDrawer from "./components/modals/SettingsDrawer.vue";
import KanbanView from "./components/views/KanbanView.vue";
import LiteratureView from "./components/views/LiteratureView.vue";
import SynthesisView from "./components/views/SynthesisView.vue";
import KnowledgeView from "./components/views/KnowledgeView.vue";
import AgentStudioView from "./components/views/AgentStudioView.vue";
import TeamWeComView from "./components/views/TeamWeComView.vue";
import { notify, refreshWorkspace, workspace } from "./stores/workspace";

const ROUTE_TITLES: Record<string, string> = {
  kanban: "研究看板",
  literature: "文献雷达",
  synthesis: "矩阵与综述",
  kb: "双空间知识库",
  agents: "Pi 技能与审查",
  team: "同门与企微"
};

const currentTitle = computed(() => ROUTE_TITLES[workspace.activeRoute] || "工作台");

const currentViewComponent = computed(() => {
  switch (workspace.activeRoute) {
    case "kanban":
      return KanbanView;
    case "literature":
      return LiteratureView;
    case "synthesis":
      return SynthesisView;
    case "kb":
      return KnowledgeView;
    case "agents":
      return AgentStudioView;
    case "team":
      return TeamWeComView;
    default:
      return KanbanView;
  }
});

onMounted(async () => {
  try {
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "工作台初始化失败");
  }
});
</script>

<template>
  <div class="app-layout">
    <SidebarNav />

    <div class="main-column">
      <!-- Slim Top Breadcrumb Header -->
      <header class="top-header">
        <div class="top-header-left">
          <button
            class="icon-btn mobile-menu-btn"
            type="button"
            aria-label="打开导航菜单"
            @click="workspace.mobileSidebarOpen = true"
          >
            <Menu :size="17" />
          </button>

          <span class="tag" :class="workspace.space === 'lab' ? 'tag-neutral' : 'tag-amber'">
            <Globe v-if="workspace.space === 'lab'" :size="11" />
            <Lock v-else :size="11" />
            <span>{{ workspace.space === "lab" ? "课题组公共空间" : `${workspace.authMember?.name || "个人"}私密空间` }}</span>
          </span>
          <span class="breadcrumb-sep">/</span>
          <span class="page-crumb-title">{{ currentTitle }}</span>
        </div>

        <div class="top-header-right">
          <span v-if="workspace.bootstrap" class="header-stat tabular">
            文献 {{ workspace.bootstrap.counts.papers }} · 闭源 {{ workspace.bootstrap.counts.closedPapers }} · 知识库 {{ workspace.bootstrap.counts.kbEntries }}
          </span>
          <button
            class="icon-btn"
            type="button"
            title="刷新工作区数据"
            @click="refreshWorkspace()"
          >
            <RefreshCw :size="14" :class="{ spinning: workspace.loading }" />
          </button>
        </div>
      </header>

      <!-- Subtle GitHub Pages Static Mode Notice -->
      <div v-if="workspace.staticDemo" class="demo-strip">
        <span>
          当前为 GitHub Pages 前端交互预览（演示口令 <code>scilab2025</code>）；在实验室主机执行
          <code>npm start</code> 即可无缝接入本地 SQLite、Pi 1.8 SDK 与 PyMuPDF 全栈后端。
        </span>
        <a
          href="https://github.com/skyDuanXianBing/pi-scilab"
          target="_blank"
          rel="noopener"
          style="font-weight: 600; white-space: nowrap"
        >
          查看源码 ↗
        </a>
      </div>

      <!-- Active View -->
      <main class="main-scroll">
        <div
          class="view-wrapper"
          :class="{ 'full-height-wrapper': workspace.activeRoute === 'kb' }"
        >
          <component :is="currentViewComponent" />
        </div>
      </main>
    </div>

    <!-- Global Overlays -->
    <CommandPalette />
    <AuthModal />
    <SettingsDrawer />

    <Transition name="fade">
      <div v-if="workspace.toastMessage" class="toast-pill" role="status">
        {{ workspace.toastMessage }}
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.mobile-menu-btn {
  display: none;
}

.header-stat {
  font-size: 12px;
  color: var(--ink-tertiary);
  padding-right: 4px;
}

.view-wrapper {
  min-height: 100%;
}

.full-height-wrapper {
  height: 100%;
}

.spinning {
  animation: spin 800ms linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 900px) {
  .mobile-menu-btn {
    display: inline-flex;
  }
  .header-stat {
    display: none;
  }
}
</style>
