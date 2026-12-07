<script setup lang="ts">
import { computed } from "vue";
import { marked } from "marked";
import DOMPurify from "dompurify";

const props = defineProps<{ source: string }>();

const html = computed(() => {
  const clean = (props.source || "").replace(/[\p{Extended_Pictographic}\uFE0F\u200D]+\s?/gu, "");
  const raw = marked.parse(clean, { async: false, gfm: true, breaks: true }) as string;
  return DOMPurify.sanitize(raw);
});
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div class="q-md" v-html="html" />
</template>
