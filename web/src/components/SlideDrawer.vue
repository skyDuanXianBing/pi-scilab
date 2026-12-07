<script setup lang="ts">
import { onMounted, onUnmounted } from "vue";
import { X } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    open: boolean;
    title?: string;
    subtitle?: string;
    width?: string;
  }>(),
  {
    title: "",
    width: "480px"
  }
);

const emit = defineEmits<{ (e: "close"): void }>();

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && props.open) {
    emit("close");
  }
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onUnmounted(() => window.removeEventListener("keydown", onKeydown));
</script>

<template>
  <Teleport to="body">
    <Transition name="drawer-fade">
      <div v-if="open" class="drawer-backdrop" @click.self="emit('close')">
        <aside class="drawer-panel" :style="{ width: width }">
          <header class="drawer-header">
            <div class="drawer-title-group">
              <slot name="header">
                <h3 v-if="title" class="drawer-title">{{ title }}</h3>
                <p v-if="subtitle" class="drawer-subtitle">{{ subtitle }}</p>
              </slot>
            </div>
            <button class="icon-btn" type="button" aria-label="关闭" @click="emit('close')">
              <X :size="16" :stroke-width="1.6" />
            </button>
          </header>
          <div class="drawer-body">
            <slot />
          </div>
          <footer v-if="$slots.footer" class="drawer-footer">
            <slot name="footer" />
          </footer>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 900;
  background: rgba(24, 24, 27, 0.12);
  display: flex;
  justify-content: flex-end;
}

.drawer-panel {
  max-width: 100vw;
  height: 100%;
  background: var(--bg-surface);
  border-left: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 56px;
  padding: 10px 16px 10px 28px;
}

.drawer-title-group {
  min-width: 0;
  flex: 1;
}

.drawer-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.012em;
  color: var(--ink-primary);
}

.drawer-subtitle {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

.drawer-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 28px 40px;
}

.drawer-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 14px 20px;
  border-top: 1px solid var(--border-subtle);
}

.drawer-fade-enter-active,
.drawer-fade-leave-active {
  transition: opacity 200ms var(--ease-out);
}
.drawer-fade-enter-active .drawer-panel,
.drawer-fade-leave-active .drawer-panel {
  transition: transform 260ms var(--ease-out);
}
.drawer-fade-enter-from,
.drawer-fade-leave-to {
  opacity: 0;
}
.drawer-fade-enter-from .drawer-panel,
.drawer-fade-leave-to .drawer-panel {
  transform: translateX(24px);
}
</style>
