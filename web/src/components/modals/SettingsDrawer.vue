<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { CheckCircle2, Copy, Cpu, FileText, Sparkles, Zap } from "lucide-vue-next";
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

const currentPreset = computed(() =>
  cfg.value?.presets.find((p) => p.id === provider.value)
);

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
    notify("模型与 PDF 引擎配置已保存并热重载 Pi 内核");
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
    const res = await apiFetch<{
      ok: boolean;
      provider: string;
      model: string;
      latencyMs: number;
      replyPreview?: string;
      error?: string;
    }>("/api/settings/llm/test", { method: "POST", body: JSON.stringify({}) });
    testResult.value = res.ok
      ? { ok: true, text: `连通成功 (${res.provider}/${res.model}, ${res.latencyMs}ms)：${res.replyPreview}` }
      : { ok: false, text: res.error || "连通性校验未通过" };
  } catch (err) {
    testResult.value = { ok: false, text: err instanceof Error ? err.message : "请求失败" };
  } finally {
    testing.value = false;
  }
}

async function copyEnv() {
  if (!cfg.value?.envWizardSnippet) return;
  await navigator.clipboard.writeText(cfg.value.envWizardSnippet);
  notify("已复制 .env 配置模板");
}
</script>

<template>
  <SlideDrawer
    :open="workspace.settingsDrawerOpen"
    title="模型与 PDF 解析引擎设置"
    subtitle="配置将直接注入 Pi 1.8 ModelRuntime，密钥仅脱敏回显"
    width="520px"
    @close="workspace.settingsDrawerOpen = false"
  >
    <form v-if="cfg" class="form-stack" @submit.prevent="save">
      <div class="group-heading">
        <Sparkles :size="14" />
        <span>大模型 Provider</span>
      </div>

      <label class="field">
        <span class="field-label">服务商</span>
        <select v-model="provider" class="select" @change="onProviderChange">
          <option v-for="p in cfg.presets" :key="p.id" :value="p.id">{{ p.label }}</option>
        </select>
        <span v-if="currentPreset" class="field-note">{{ currentPreset.notes }}</span>
      </label>

      <div class="form-grid-2">
        <label class="field">
          <span class="field-label">Model ID</span>
          <input v-model="model" class="input" type="text" required />
        </label>
        <label class="field">
          <span class="field-label">Base URL</span>
          <input v-model="baseUrl" class="input" type="text" required />
        </label>
      </div>

      <div class="form-grid-2">
        <label class="field">
          <span class="field-label">
            Provider API Key
            <span v-if="cfg.hasApiKey" class="saved-tag">已配置 {{ cfg.apiKeyMasked }}</span>
          </span>
          <input
            v-model="apiKey"
            class="input"
            type="password"
            :placeholder="cfg.hasApiKey ? '留空保持现有 Key' : '粘贴 API Key'"
          />
        </label>
        <label class="field">
          <span class="field-label">
            OPENALEX_API_KEY
            <span v-if="cfg.hasOpenalexKey" class="saved-tag">已配置 {{ cfg.openalexKeyMasked }}</span>
          </span>
          <input
            v-model="openalexApiKey"
            class="input"
            type="password"
            :placeholder="cfg.hasOpenalexKey ? '留空保持现有 Key' : '可选，防 429 限流'"
          />
        </label>
      </div>

      <div class="divider" />

      <div class="group-heading">
        <FileText :size="14" />
        <span>闭源 PDF 全文解析引擎</span>
      </div>

      <label class="field">
        <span class="field-label">解析策略（环境推荐：{{ pdfEngines?.recommended || "auto" }}）</span>
        <select v-model="pdfEngine" class="select">
          <option value="auto">auto（优先 MinerU → PyMuPDF → pypdf）</option>
          <option value="mineru">MinerU（双栏论文与公式最佳）</option>
          <option value="pymupdf">PyMuPDF（高速表格与全文解析）</option>
          <option value="pypdf">pypdf（轻量纯 Python）</option>
          <option value="builtin">builtin（零依赖兜底）</option>
        </select>
      </label>

      <div v-if="pdfEngines" class="engine-badges">
        <span class="tag" :class="pdfEngines.mineru.available ? 'tag-emerald' : 'tag-neutral'">
          MinerU {{ pdfEngines.mineru.available ? "就绪" : "未安装" }}
        </span>
        <span class="tag" :class="pdfEngines.pymupdf.available ? 'tag-emerald' : 'tag-neutral'">
          PyMuPDF {{ pdfEngines.pymupdf.available ? pdfEngines.pymupdf.version || "就绪" : "未安装" }}
        </span>
        <span class="tag" :class="pdfEngines.pypdf.available ? 'tag-emerald' : 'tag-neutral'">
          pypdf {{ pdfEngines.pypdf.available ? "就绪" : "未安装" }}
        </span>
        <span class="tag tag-blue">Python {{ pdfEngines.pythonVersion }}</span>
      </div>

      <div v-if="testResult" class="probe-banner" :class="testResult.ok ? 'ok' : 'warn'">
        <CheckCircle2 v-if="testResult.ok" :size="14" />
        <Cpu v-else :size="14" />
        <span>{{ testResult.text }}</span>
      </div>

      <div class="drawer-footer-actions">
        <button class="btn btn-secondary" type="button" :disabled="testing" @click="testConnection">
          <Zap :size="14" />
          <span>{{ testing ? "探测中..." : "测试连通性" }}</span>
        </button>
        <button class="btn btn-primary" type="submit" :disabled="saving">
          {{ saving ? "保存中..." : "保存并热重载" }}
        </button>
      </div>

      <div class="divider" />

      <div class="env-header">
        <span class="field-label">服务端环境变量模板 (.env)</span>
        <button class="btn btn-ghost btn-xs" type="button" @click="copyEnv">
          <Copy :size="12" />
          <span>复制</span>
        </button>
      </div>
      <pre class="mono-box">{{ cfg.envWizardSnippet }}</pre>
    </form>
  </SlideDrawer>
</template>

<style scoped>
.group-heading {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-primary);
}

.field-note {
  font-size: 11.5px;
  color: var(--ink-tertiary);
}

.saved-tag {
  margin-left: 6px;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--emerald);
}

.divider {
  height: 1px;
  background: var(--border-subtle);
  margin: 4px 0;
}

.engine-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.probe-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  font-size: 12.5px;
}

.probe-banner.ok {
  background: var(--emerald-soft);
  color: var(--emerald);
}

.probe-banner.warn {
  background: var(--amber-soft);
  color: var(--amber);
}

.drawer-footer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.env-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
</style>
