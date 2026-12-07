<script setup lang="ts">
import { computed } from "vue";
import {
  BookOpen,
  Cpu,
  Globe,
  KanbanSquare,
  Lock,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Search,
  Settings,
  Table2,
  UserCheck,
  LogIn
} from "lucide-vue-next";
import { openAuth, switchSpace, workspace } from "../stores/workspace";
import type { NavRoute } from "../types/scilab";

const navGroups: Array<{
  label: string;
  items: Array<{
    id: NavRoute;
    label: string;
    icon: unknown;
    badge?: () => number | null;
  }>;
}> = [
  {
    label: "科研流水线",
    items: [
      { id: "kanban", label: "研究看板", icon: KanbanSquare, badge: () => workspace.bootstrap?.counts.kanbanTasks ?? null },
      { id: "literature", label: "文献雷达", icon: Radar, badge: () => workspace.bootstrap?.counts.papers ?? null },
      { id: "synthesis", label: "矩阵与综述", icon: Table2, badge: () => workspace.selectedPaperIds.length || null }
    ]
  },
  {
    label: "知识与智能体",
    items: [
      { id: "kb", label: "双空间知识库", icon: BookOpen, badge: () => workspace.bootstrap?.counts.kbEntries ?? null },
      { id: "agents", label: "Pi 技能与审查", icon: Cpu, badge: () => workspace.bootstrap?.piStatus.skills.length ?? null }
    ]
  },
  {
    label: "协同与推送",
    items: [
      { id: "team", label: "同门与企微", icon: MessageSquare, badge: () => workspace.bootstrap?.counts.helpRequests ?? null }
    ]
  }
];

const llmBadge = computed(() => {
  const pi = workspace.bootstrap?.piStatus;
  if (!pi) return "初始化中";
  return pi.activeLlmReady ? `${pi.configuredProvider}/${pi.configuredModel}` : "Pi 1.8 · 离线引擎";
});

function navigate(route: NavRoute) {
  workspace.activeRoute = route;
  workspace.mobileSidebarOpen = false;
}
</script>

<template>
  <aside
    class="sidebar"
    :class="{
      collapsed: workspace.sidebarCollapsed,
      'mobile-open': workspace.mobileSidebarOpen
    }"
  >
    <!-- Brand -->
    <div class="sidebar-brand">
      <div class="brand-left" @click="navigate('kanban')">
        <span class="brand-logo" aria-hidden="true">π</span>
        <div v-if="!workspace.sidebarCollapsed" class="brand-copy">
          <span class="brand-name">Pi-SciLab</span>
          <span class="brand-sub">AI · SE Research Lab</span>
        </div>
      </div>
      <button
        class="icon-btn collapse-btn"
        type="button"
        :title="workspace.sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'"
        @click="workspace.sidebarCollapsed = !workspace.sidebarCollapsed"
      >
        <PanelLeftOpen v-if="workspace.sidebarCollapsed" :size="15" :stroke-width="1.75" />
        <PanelLeftClose v-else :size="15" :stroke-width="1.75" />
      </button>
    </div>

    <!-- Dual Space Switcher (Feishu-style) -->
    <div v-if="!workspace.sidebarCollapsed" class="sidebar-block">
      <div class="space-toggle" role="group" aria-label="双空间切换">
        <button
          class="space-opt"
          :class="{ active: workspace.space === 'lab' }"
          type="button"
          @click="switchSpace('lab')"
        >
          <Globe :size="13" :stroke-width="1.8" />
          <span>课题组公共</span>
        </button>
        <button
          class="space-opt"
          :class="{ active: workspace.space === 'personal' }"
          type="button"
          @click="switchSpace('personal')"
        >
          <Lock :size="13" :stroke-width="1.8" />
          <span>我的私密</span>
        </button>
      </div>
    </div>

    <!-- Command Palette Trigger -->
    <div class="sidebar-block">
      <button
        class="cmd-trigger"
        type="button"
        :title="workspace.sidebarCollapsed ? '快捷命令 (⌘K)' : undefined"
        @click="workspace.commandPaletteOpen = true"
      >
        <Search :size="14" :stroke-width="1.8" />
        <span v-if="!workspace.sidebarCollapsed" class="cmd-placeholder">快速跳转或检索...</span>
        <kbd v-if="!workspace.sidebarCollapsed" class="kbd-hint">⌘K</kbd>
      </button>
    </div>

    <!-- Navigation Groups -->
    <nav class="sidebar-nav" aria-label="主导航">
      <div v-for="group in navGroups" :key="group.label" class="nav-group">
        <div v-if="!workspace.sidebarCollapsed" class="nav-group-label">{{ group.label }}</div>
        <button
          v-for="item in group.items"
          :key="item.id"
          class="nav-item"
          :class="{ active: workspace.activeRoute === item.id }"
          type="button"
          :title="workspace.sidebarCollapsed ? item.label : undefined"
          @click="navigate(item.id)"
        >
          <component :is="item.icon" :size="16" :stroke-width="1.75" class="nav-icon" />
          <span v-if="!workspace.sidebarCollapsed" class="nav-label">{{ item.label }}</span>
          <span
            v-if="!workspace.sidebarCollapsed && item.badge && item.badge()"
            class="nav-count tabular"
          >
            {{ item.badge() }}
          </span>
        </button>
      </div>
    </nav>

    <!-- Sidebar Footer: Runtime + Settings + Member Account -->
    <div class="sidebar-footer">
      <button
        class="footer-row"
        type="button"
        :title="workspace.sidebarCollapsed ? '模型与 PDF 设置' : undefined"
        @click="workspace.settingsDrawerOpen = true"
      >
        <Settings :size="15" :stroke-width="1.75" />
        <div v-if="!workspace.sidebarCollapsed" class="footer-meta">
          <span class="footer-title">模型与 PDF 引擎</span>
          <span class="footer-sub">{{ llmBadge }}</span>
        </div>
      </button>

      <button
        class="account-card"
        type="button"
        :title="workspace.sidebarCollapsed ? '成员账号' : undefined"
        @click="openAuth()"
      >
        <span class="avatar-circle" :class="{ authed: workspace.authenticated }">
          <template v-if="workspace.authenticated && workspace.authMember">
            {{ workspace.authMember.avatar }}
          </template>
          <LogIn v-else :size="13" :stroke-width="1.8" />
        </span>
        <div v-if="!workspace.sidebarCollapsed" class="footer-meta">
          <span class="footer-title">
            {{ workspace.authenticated && workspace.authMember ? workspace.authMember.name : "登录成员账号" }}
          </span>
          <span class="footer-sub">
            {{ workspace.authenticated && workspace.authMember ? "已鉴权 · 可访问私密空间" : "当前为公共浏览模式" }}
          </span>
        </div>
        <UserCheck
          v-if="!workspace.sidebarCollapsed && workspace.authenticated"
          :size="14"
          class="authed-check"
        />
      </button>
    </div>
  </aside>

  <div
    v-if="workspace.mobileSidebarOpen"
    class="mobile-backdrop"
    @click="workspace.mobileSidebarOpen = false"
  />
</template>

<style scoped>
.sidebar {
  width: var(--sidebar-width);
  flex-shrink: 0;
  height: 100%;
  background: var(--bg-sidebar);
  border-right: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  transition: width 200ms var(--ease-out);
  user-select: none;
}

.sidebar.collapsed {
  width: var(--sidebar-collapsed);
}

.sidebar-brand {
  height: var(--topbar-height);
  padding: 0 12px 0 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border-subtle);
}

.brand-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  cursor: pointer;
}

.brand-logo {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 7px;
  background: var(--ink-primary);
  color: #ffffff;
  font-family: var(--font-mono);
  font-size: 15px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.brand-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.brand-name {
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--ink-primary);
  line-height: 1.2;
}

.brand-sub {
  font-size: 11px;
  color: var(--ink-tertiary);
  line-height: 1.2;
}

.sidebar-block {
  padding: 10px 12px 2px;
}

.space-toggle {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-sm);
  background: rgba(15, 23, 42, 0.055);
}

.space-opt {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 27px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 12px;
  font-weight: 500;
  transition: all 140ms var(--ease-out);
}

.space-opt.active {
  background: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: var(--shadow-xs);
}

.cmd-trigger {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-default);
  background: var(--bg-surface);
  color: var(--ink-tertiary);
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  transition: border-color 140ms var(--ease-out), color 140ms var(--ease-out);
}

.sidebar.collapsed .cmd-trigger {
  justify-content: center;
  padding: 0;
}

.cmd-trigger:hover {
  border-color: var(--border-strong);
  color: var(--ink-primary);
}

.cmd-placeholder {
  flex: 1;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kbd-hint {
  font-family: var(--font-mono);
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--border-default);
  background: var(--bg-sidebar);
  color: var(--ink-tertiary);
}

.sidebar-nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.nav-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nav-group-label {
  padding: 0 8px 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--ink-muted);
}

.nav-item {
  width: 100%;
  height: 34px;
  padding: 0 9px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-secondary);
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 13px;
  font-weight: 500;
  transition: background 120ms var(--ease-out), color 120ms var(--ease-out);
}

.sidebar.collapsed .nav-item {
  justify-content: center;
  padding: 0;
}

.nav-item:hover {
  background: var(--bg-hover);
  color: var(--ink-primary);
}

.nav-item.active {
  background: var(--bg-surface);
  color: var(--ink-primary);
  font-weight: 600;
  box-shadow: var(--shadow-xs);
}

.nav-item.active .nav-icon {
  color: var(--accent);
}

.nav-label {
  flex: 1;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-count {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-tertiary);
  background: rgba(15, 23, 42, 0.055);
  padding: 1px 6px;
  border-radius: var(--radius-full);
}

.sidebar-footer {
  padding: 10px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.footer-row,
.account-card {
  width: 100%;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  padding: 7px 8px;
  display: flex;
  align-items: center;
  gap: 9px;
  text-align: left;
  color: var(--ink-secondary);
  transition: background 140ms var(--ease-out), border-color 140ms var(--ease-out);
}

.sidebar.collapsed .footer-row,
.sidebar.collapsed .account-card {
  justify-content: center;
  padding: 8px 0;
}

.footer-row:hover,
.account-card:hover {
  background: var(--bg-surface);
  border-color: var(--border-subtle);
  color: var(--ink-primary);
}

.footer-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.footer-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.footer-sub {
  font-size: 11px;
  color: var(--ink-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.avatar-circle {
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.08);
  color: var(--ink-secondary);
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.avatar-circle.authed {
  background: var(--accent);
  color: #ffffff;
}

.authed-check {
  color: var(--emerald);
  flex-shrink: 0;
}

.mobile-backdrop {
  display: none;
}

@media (max-width: 900px) {
  .sidebar {
    position: fixed;
    left: 0;
    top: 0;
    bottom: 0;
    z-index: 800;
    transform: translateX(-100%);
    transition: transform 200ms var(--ease-out);
    width: 260px !important;
  }
  .sidebar.mobile-open {
    transform: translateX(0);
  }
  .collapse-btn {
    display: none;
  }
  .mobile-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 790;
    background: rgba(15, 23, 42, 0.28);
  }
}
</style>
