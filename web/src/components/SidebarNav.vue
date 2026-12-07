<script setup lang="ts">
import {
  BookOpen,
  Cpu,
  KanbanSquare,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Search,
  Settings,
  Table2,
  LogIn
} from "lucide-vue-next";
import { openAuth, switchSpace, workspace } from "../stores/workspace";
import type { NavRoute } from "../types/scilab";

const navGroups: Array<Array<{ id: NavRoute; label: string; icon: unknown }>> = [
  [
    { id: "kanban", label: "研究看板", icon: KanbanSquare },
    { id: "literature", label: "文献雷达", icon: Radar },
    { id: "synthesis", label: "矩阵与综述", icon: Table2 }
  ],
  [
    { id: "kb", label: "知识库", icon: BookOpen },
    { id: "agents", label: "智能体", icon: Cpu },
    { id: "team", label: "同门协作", icon: MessageSquare }
  ]
];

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
    <div class="sidebar-brand">
      <div class="brand-left" @click="navigate('kanban')">
        <span class="brand-logo" aria-hidden="true">π</span>
        <span v-if="!workspace.sidebarCollapsed" class="brand-name">SciLab</span>
        <span v-if="!workspace.sidebarCollapsed && workspace.staticDemo" class="brand-demo">预览</span>
      </div>
      <button
        class="icon-btn collapse-btn"
        type="button"
        :title="workspace.sidebarCollapsed ? '展开' : '收起'"
        @click="workspace.sidebarCollapsed = !workspace.sidebarCollapsed"
      >
        <PanelLeftOpen v-if="workspace.sidebarCollapsed" :size="15" :stroke-width="1.6" />
        <PanelLeftClose v-else :size="15" :stroke-width="1.6" />
      </button>
    </div>

    <div class="sidebar-block">
      <button
        class="nav-item"
        type="button"
        :title="workspace.sidebarCollapsed ? '搜索' : undefined"
        @click="workspace.commandPaletteOpen = true"
      >
        <Search :size="15" :stroke-width="1.6" class="nav-icon" />
        <span v-if="!workspace.sidebarCollapsed" class="nav-label">搜索</span>
        <kbd v-if="!workspace.sidebarCollapsed" class="kbd-hint">⌘K</kbd>
      </button>
    </div>

    <nav class="sidebar-nav" aria-label="主导航">
      <div v-for="(group, gi) in navGroups" :key="gi" class="nav-group">
        <button
          v-for="item in group"
          :key="item.id"
          class="nav-item"
          :class="{ active: workspace.activeRoute === item.id }"
          type="button"
          :title="workspace.sidebarCollapsed ? item.label : undefined"
          @click="navigate(item.id)"
        >
          <component :is="item.icon" :size="15" :stroke-width="1.6" class="nav-icon" />
          <span v-if="!workspace.sidebarCollapsed" class="nav-label">{{ item.label }}</span>
        </button>
      </div>
    </nav>

    <div class="sidebar-footer">
      <div v-if="!workspace.sidebarCollapsed" class="space-toggle" role="group" aria-label="空间">
        <button
          class="space-opt"
          :class="{ active: workspace.space === 'lab' }"
          type="button"
          @click="switchSpace('lab')"
        >
          课题组
        </button>
        <button
          class="space-opt"
          :class="{ active: workspace.space === 'personal' }"
          type="button"
          @click="switchSpace('personal')"
        >
          我的
        </button>
      </div>

      <div class="footer-row">
        <button
          class="account-btn"
          type="button"
          :title="workspace.sidebarCollapsed ? '账号' : undefined"
          @click="openAuth()"
        >
          <span class="avatar-circle" :class="{ authed: workspace.authenticated }">
            <template v-if="workspace.authenticated && workspace.authMember">
              {{ workspace.authMember.avatar }}
            </template>
            <LogIn v-else :size="12" :stroke-width="1.8" />
          </span>
          <span v-if="!workspace.sidebarCollapsed" class="account-name">
            {{ workspace.authenticated && workspace.authMember ? workspace.authMember.name : "登录" }}
          </span>
        </button>
        <button
          v-if="!workspace.sidebarCollapsed"
          class="icon-btn"
          type="button"
          title="设置"
          @click="workspace.settingsDrawerOpen = true"
        >
          <Settings :size="15" :stroke-width="1.6" />
        </button>
      </div>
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
  height: 56px;
  padding: 0 10px 0 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sidebar.collapsed .sidebar-brand {
  flex-direction: column;
  justify-content: center;
  height: auto;
  padding: 14px 0 6px;
  gap: 6px;
}

.brand-left {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  cursor: pointer;
}

.brand-logo {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 6px;
  background: var(--ink-primary);
  color: #ffffff;
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.brand-name {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--ink-primary);
}

.brand-demo {
  font-size: 11px;
  color: var(--ink-muted);
}

.collapse-btn {
  opacity: 0;
  transition: opacity 140ms var(--ease-out), background 140ms var(--ease-out);
}

.sidebar:hover .collapse-btn,
.sidebar.collapsed .collapse-btn {
  opacity: 1;
}

.sidebar-block {
  padding: 4px 10px;
}

.sidebar-nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.nav-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.nav-item {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-secondary);
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13.5px;
  font-weight: 450;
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
  background: var(--bg-active);
  color: var(--ink-primary);
  font-weight: 500;
}

.nav-icon {
  flex-shrink: 0;
  color: var(--ink-tertiary);
}

.nav-item.active .nav-icon,
.nav-item:hover .nav-icon {
  color: var(--ink-primary);
}

.nav-label {
  flex: 1;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kbd-hint {
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--ink-muted);
}

.sidebar-footer {
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.space-toggle {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: rgba(24, 24, 27, 0.045);
}

.space-opt {
  height: 26px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-tertiary);
  font-size: 12.5px;
  transition: all 140ms var(--ease-out);
}

.space-opt.active {
  background: var(--bg-surface);
  color: var(--ink-primary);
  box-shadow: var(--shadow-xs);
}

.footer-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.sidebar.collapsed .footer-row {
  justify-content: center;
}

.account-btn {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 6px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--ink-primary);
  transition: background 140ms var(--ease-out);
}

.sidebar.collapsed .account-btn {
  flex: 0 0 auto;
  justify-content: center;
  padding: 0 4px;
}

.account-btn:hover {
  background: var(--bg-hover);
}

.account-name {
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.avatar-circle {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border-radius: 50%;
  background: rgba(24, 24, 27, 0.07);
  color: var(--ink-secondary);
  font-size: 11px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.avatar-circle.authed {
  background: var(--ink-primary);
  color: #ffffff;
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
    background: rgba(24, 24, 27, 0.24);
  }
}
</style>
