<script setup lang="ts">
import { computed } from "vue";

/** Three ascending bars; filled count encodes priority (P0 = 3, P1 = 2, P2 = 1). */
const props = withDefaults(defineProps<{ priority: "P0" | "P1" | "P2"; size?: number }>(), {
  size: 14
});

const level = computed(() => (props.priority === "P0" ? 3 : props.priority === "P1" ? 2 : 1));
</script>

<template>
  <svg
    class="priority-glyph"
    :class="{ urgent: level === 3 }"
    :width="size"
    :height="size"
    viewBox="0 0 14 14"
    aria-hidden="true"
  >
    <rect x="1.5" y="8" width="2.6" height="4.5" rx="0.8" :opacity="level >= 1 ? 1 : 0.25" />
    <rect x="5.7" y="5" width="2.6" height="7.5" rx="0.8" :opacity="level >= 2 ? 1 : 0.25" />
    <rect x="9.9" y="2" width="2.6" height="10.5" rx="0.8" :opacity="level >= 3 ? 1 : 0.25" />
  </svg>
</template>

<style scoped>
.priority-glyph {
  flex-shrink: 0;
  fill: var(--ink-tertiary);
}
.priority-glyph.urgent {
  fill: var(--ink-primary);
}
</style>
