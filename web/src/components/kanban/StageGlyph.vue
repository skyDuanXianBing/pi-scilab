<script setup lang="ts">
import { computed } from "vue";

/**
 * Linear-style progress ring for a pipeline stage.
 * index 0 → dashed outline, 1..total-2 → partial pie, last → filled check.
 */
const props = withDefaults(defineProps<{ index: number; total?: number; size?: number }>(), {
  total: 5,
  size: 14
});

const fraction = computed(() => Math.max(0, Math.min(1, props.index / (props.total - 1))));
const isFirst = computed(() => props.index <= 0);
const isLast = computed(() => props.index >= props.total - 1);

const piePath = computed(() => {
  const f = fraction.value;
  if (f <= 0 || f >= 1) return "";
  const r = 3.2;
  const angle = 2 * Math.PI * f;
  const x = 7 + r * Math.sin(angle);
  const y = 7 - r * Math.cos(angle);
  const large = f > 0.5 ? 1 : 0;
  return `M7 7 L7 ${7 - r} A${r} ${r} 0 ${large} 1 ${x.toFixed(3)} ${y.toFixed(3)} Z`;
});
</script>

<template>
  <svg
    class="stage-glyph"
    :class="{ done: isLast }"
    :width="size"
    :height="size"
    viewBox="0 0 14 14"
    aria-hidden="true"
  >
    <template v-if="isLast">
      <circle cx="7" cy="7" r="6" fill="currentColor" />
      <path d="M4.4 7.2 L6.2 8.9 L9.6 5.4" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
    </template>
    <template v-else>
      <circle
        cx="7"
        cy="7"
        r="5.6"
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
        :stroke-dasharray="isFirst ? '2 1.9' : undefined"
      />
      <path v-if="piePath" :d="piePath" fill="currentColor" />
    </template>
  </svg>
</template>

<style scoped>
.stage-glyph {
  flex-shrink: 0;
  color: var(--ink-tertiary);
}
.stage-glyph.done {
  color: var(--emerald);
}
</style>
