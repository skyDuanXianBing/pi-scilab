<script setup lang="ts">
import { computed, onMounted } from "vue";
import { Menu } from "lucide-vue-next";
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
  kb: "知识库",
  agents: "智能体",
  team: "同门协作"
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
      <!-- Mobile-only bar; desktop relies on the sidebar and page titles -->
      <header class="mobile-bar">
        <button
          class="icon-btn"
          type="button"
          aria-label="打开导航菜单"
          @click="workspace.mobileSidebarOpen = true"
        >
          <Menu :size="17" />
        </button>
        <span class="mobile-bar-title">{{ currentTitle }}</span>
      </header>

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
.mobile-bar {
  display: none;
}

.view-wrapper {
  min-height: 100%;
}

.full-height-wrapper {
  height: 100%;
}

@media (max-width: 900px) {
  .mobile-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 48px;
    flex-shrink: 0;
    padding: 0 12px;
    border-bottom: 1px solid var(--border-subtle);
    background: var(--bg-app);
  }
  .mobile-bar-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--ink-primary);
  }
}
</style>
