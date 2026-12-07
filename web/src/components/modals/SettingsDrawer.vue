<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ChevronRight } from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import { apiFetch } from "../../services/api";
import { notify, refreshWorkspace, workspace } from "../../stores/workspace";
import type { LlmConfigPublic, PdfEngineDetection } from "../../types/scilab";

const cfg = ref<LlmConfigPublic | null>(null);
const pdfEngines = ref<PdfEngineDetection | null>(null);

const provider = ref("deepseek");
const model = ref("deepseek-chat");
const baseUrl = ref("https://api.deepseek.com");
const apiKey = ref("");
const openalexApiKey = ref("");
const pdfEngine = ref("auto");

const saving = ref(false);
const testing = ref(false);
const testResult = ref<{ ok: boolean; text: string } | null>(null);
const envOpen = ref(false);

const currentPreset = computed(() => cfg.value?.presets.find((p) => p.id === provider.value));

const engineOptions = computed(() => {
  const e = pdfEngines.value;
  return [
    { id: "auto", label: "自动", ready: true },
    { id: "mineru", label: "MinerU", ready: Boolean(e?.mineru.available) },
    { id: "pymupdf", label: "PyMuPDF", ready: Boolean(e?.pymupdf.available) },
    { id: "pypdf", label: "pypdf", ready: Boolean(e?.pypdf.available) },
    { id: "builtin", label: "内置", ready: true }
  ];
});

async function loadSettings() {
  const data = await apiFetch<{ llmConfig: LlmConfigPublic; pdfEngines: PdfEngineDetection }>(
    "/api/settings/llm?refresh=1"
  );
  cfg.value = data.llmConfig;
  pdfEngines.value = data.pdfEngines;
  provider.value = data.llmConfig.provider;
  model.value = data.llmConfig.model;
  baseUrl.value = data.llmConfig.baseUrl;
  pdfEngine.value = data.llmConfig.pdfEngine;
  apiKey.value = "";
  openalexApiKey.value = "";
  testResult.value = null;
  envOpen.value = false;
}

watch(
  () => workspace.settingsDrawerOpen,
  (open) => {
    if (open) void loadSettings();
  }
);

function onProviderChange() {
  const p = currentPreset.value;
  if (!p) return;
  model.value = p.defaultModel;
  baseUrl.value = p.defaultBaseUrl;
}

async function save() {
  saving.value = true;
  try {
    await apiFetch("/api/settings/llm", {
      method: "POST",
      body: JSON.stringify({
        provider: provider.value,
        model: model.value.trim(),
        baseUrl: baseUrl.value.trim(),
        apiKey: apiKey.value.trim() || undefined,
        openalexApiKey: openalexApiKey.value.trim() || undefined,
        pdfEngine: pdfEngine.value
      })
    });
    notify("已保存");
    await refreshWorkspace();
    await loadSettings();
  } catch (err) {
    notify(err instanceof Error ? err.message : "保存失败");
  } finally {
    saving.value = false;
  }
}

async function testConnection() {
  testing.value = true;
  testResult.value = null;
  try {
    const res = await apiFetch<{ ok: boolean; latencyMs: number; error?: string }>("/api/settings/llm/test", {
      method: "POST",
      body: JSON.stringify({})
    });
    testResult.value = res.ok
      ? { ok: true, text: `连接正常 · ${res.latencyMs} ms` }
      : { ok: false, text: res.error || "连接失败" };
  } catch (err) {
    testResult.value = { ok: false, text: err instanceof Error ? err.message : "连接失败" };
  } finally {
    testing.value = false;
  }
}

async function copyEnv() {
  if (!cfg.value?.envWizardSnippet) return;
  await navigator.clipboard.writeText(cfg.value.envWizardSnippet);
  notify("已复制");
}
</script>

<template>
  <SlideDrawer :open="workspace.settingsDrawerOpen" width="540px" @close="workspace.settingsDrawerOpen = false">
    <template #header>
      <span class="q-crumb">设置</span>
    </template>

    <form v-if="cfg" id="settings-form" @submit.prevent="save">
      <section class="q-section">
        <h3>模型</h3>
        <dl class="q-props flush">
          <dt>服务商</dt>
          <dd>
            <select v-model="provider" class="q-prop-select" @change="onProviderChange">
              <option v-for="p in cfg.presets" :key="p.id" :value="p.id">{{ p.label }}</option>
            </select>
          </dd>
          <dt>模型</dt>
          <dd>
            <input v-model="model" class="q-prop-input mono" type="text" required />
          </dd>
          <dt>接口地址</dt>
          <dd>
            <input v-model="baseUrl" class="q-prop-input mono" type="text" required />
          </dd>
          <dt>API Key</dt>
          <dd>
            <input
              v-model="apiKey"
              class="q-prop-input mono"
              type="password"
              autocomplete="off"
              :placeholder="cfg.hasApiKey ? `已配置 ${cfg.apiKeyMasked}` : '粘贴 Key'"
            />
          </dd>
        </dl>
        <p v-if="testResult" class="test-line">
          <span class="q-dot" :class="testResult.ok ? 'ok' : 'warn'" />
          {{ testResult.text }}
        </p>
      </section>

      <section class="q-section">
        <h3>文献检索</h3>
        <dl class="q-props flush">
          <dt>OpenAlex</dt>
          <dd>
            <input
              v-model="openalexApiKey"
              class="q-prop-input mono"
              type="password"
              autocomplete="off"
              :placeholder="cfg.hasOpenalexKey ? `已配置 ${cfg.openalexKeyMasked}` : '可选'"
            />
          </dd>
        </dl>
      </section>

      <section class="q-section">
        <h3>PDF 解析</h3>
        <ul class="engines" role="radiogroup">
          <li v-for="e in engineOptions" :key="e.id">
            <button
              type="button"
              role="radio"
              :aria-checked="pdfEngine === e.id"
              :class="{ active: pdfEngine === e.id }"
              @click="pdfEngine = e.id"
            >
              <span class="radio" />
              <span class="engine-name">{{ e.label }}</span>
              <span v-if="!e.ready" class="engine-off">未安装</span>
            </button>
          </li>
        </ul>
      </section>

      <section class="q-section">
        <button class="q-text-btn env-toggle" type="button" @click="envOpen = !envOpen">
          <ChevronRight :size="13" :stroke-width="1.8" :class="{ rot: envOpen }" />
          环境变量
        </button>
        <div v-if="envOpen" class="env">
          <pre>{{ cfg.envWizardSnippet }}</pre>
          <button class="q-text-btn env-copy" type="button" @click="copyEnv">复制</button>
        </div>
      </section>
    </form>
    <p v-else class="q-muted">加载中…</p>

    <template #footer>
      <button class="btn btn-ghost btn-sm" type="button" :disabled="testing || !cfg" @click="testConnection">
        {{ testing ? "测试中…" : "测试连接" }}
      </button>
      <button class="btn btn-primary btn-sm" type="submit" form="settings-form" :disabled="saving || !cfg">
        {{ saving ? "保存中…" : "保存" }}
      </button>
    </template>
  </SlideDrawer>
</template>

<style scoped>
.test-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 12px 0 0;
  font-size: 13px;
  color: var(--ink-secondary);
}

.engines {
  list-style: none;
  margin: 0;
  padding: 0;
}

.engines button {
  width: calc(100% + 16px);
  height: 36px;
  margin: 0 -8px;
  padding: 0 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13.5px;
  color: var(--ink-primary);
  text-align: left;
}

.engines button:hover {
  background: var(--bg-hover);
}

.radio {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1.5px solid var(--border-strong);
  transition: border 120ms var(--ease-out);
}

.engines button.active .radio {
  border: 4.5px solid var(--ink-primary);
}

.engine-name {
  flex: 1;
}

.engine-off {
  font-size: 12px;
  color: var(--ink-muted);
}

.env-toggle {
  margin-left: -8px;
  color: var(--ink-tertiary);
}

.env-toggle svg {
  transition: transform 140ms var(--ease-out);
}

.env-toggle .rot {
  transform: rotate(90deg);
}

.env {
  position: relative;
  margin-top: 10px;
}

.env pre {
  margin: 0;
  padding: 14px 16px;
  border-radius: var(--radius-sm);
  background: rgba(24, 24, 27, 0.035);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.65;
  color: var(--ink-secondary);
  overflow-x: auto;
}

.env-copy {
  position: absolute;
  top: 8px;
  right: 8px;
}
</style>
