import type { SciLabStore } from "./sqlite-md-kb.ts";

export type LlmProviderId =
  | "deepseek"
  | "openai"
  | "anthropic"
  | "google"
  | "ollama"
  | "custom";

export interface LlmProviderPreset {
  id: LlmProviderId;
  label: string;
  piProviderId: string;
  api: "openai-completions" | "openai-responses" | "anthropic-messages" | "google-generative-ai";
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  envVar: string;
  requiresApiKey: boolean;
  notes: string;
}

export const LLM_PROVIDER_PRESETS: Record<LlmProviderId, LlmProviderPreset> = {
  deepseek: {
    id: "deepseek",
    label: "DeepSeek (高性价比中文科研推理)",
    piProviderId: "deepseek",
    api: "openai-completions",
    defaultBaseUrl: "https://api.deepseek.com",
    defaultModel: "deepseek-chat",
    suggestedModels: ["deepseek-chat", "deepseek-reasoner", "deepseek-flash", "deepseek-v4-pro"],
    envVar: "DEEPSEEK_API_KEY",
    requiresApiKey: true,
    notes: "支持官方 DeepSeek API，适合批量文献精读抽取与综述归纳"
  },
  openai: {
    id: "openai",
    label: "OpenAI (GPT-4.1 / GPT-4o / o3)",
    piProviderId: "openai",
    api: "openai-responses",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4.1-mini",
    suggestedModels: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o"],
    envVar: "OPENAI_API_KEY",
    requiresApiKey: true,
    notes: "原生对接 Pi 1.8 OpenAI Provider，支持自定义中转 Base URL"
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic (Claude)",
    piProviderId: "anthropic",
    api: "anthropic-messages",
    defaultBaseUrl: "https://api.anthropic.com",
    defaultModel: "claude-haiku-4-5",
    suggestedModels: ["claude-haiku-4-5", "claude-fable-5"],
    envVar: "ANTHROPIC_API_KEY",
    requiresApiKey: true,
    notes: "长上下文与论文审稿/Story 写作表现优异"
  },
  google: {
    id: "google",
    label: "Google Gemini",
    piProviderId: "google",
    api: "google-generative-ai",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-2.5-flash",
    suggestedModels: ["gemini-2.5-flash", "gemini-2.5-flash-lite"],
    envVar: "GEMINI_API_KEY",
    requiresApiKey: true,
    notes: "超大上下文窗口，适合整篇长 PDF 文献一次吞吐"
  },
  ollama: {
    id: "ollama",
    label: "本地 Ollama / vLLM (实验室 3090 隐私部署)",
    piProviderId: "scilab-ollama",
    api: "openai-completions",
    defaultBaseUrl: "http://127.0.0.1:11434/v1",
    defaultModel: "qwen2.5:14b",
    suggestedModels: ["qwen2.5:14b", "qwen2.5-coder:14b", "deepseek-r1:14b", "llama3.1:8b"],
    envVar: "OLLAMA_BASE_URL",
    requiresApiKey: false,
    notes: "零 API 费用且未公开 Idea 完全不出实验室局域网（需本机启动 Ollama 或 vLLM）"
  },
  custom: {
    id: "custom",
    label: "自定义 OpenAI 兼容网关 (SiliconFlow / DashScope / OneAPI)",
    piProviderId: "scilab-custom",
    api: "openai-completions",
    defaultBaseUrl: "https://api.siliconflow.cn/v1",
    defaultModel: "Qwen/Qwen2.5-72B-Instruct",
    suggestedModels: ["Qwen/Qwen2.5-72B-Instruct", "deepseek-ai/DeepSeek-V3"],
    envVar: "SCILAB_LLM_API_KEY",
    requiresApiKey: true,
    notes: "兼容任何 OpenAI `/v1/chat/completions` 协议服务"
  }
};

export interface RawLlmRuntimeConfig {
  provider: LlmProviderId;
  model: string;
  baseUrl: string;
  apiKey: string;
  openalexApiKey: string;
  pdfEngine: "auto" | "mineru" | "pymupdf" | "pypdf" | "builtin";
}

export interface PublicLlmRuntimeConfig {
  provider: LlmProviderId;
  providerLabel: string;
  model: string;
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  apiKeySource: "store" | "env" | "none" | "not_required";
  hasOpenalexKey: boolean;
  openalexKeyMasked: string;
  pdfEngine: "auto" | "mineru" | "pymupdf" | "pypdf" | "builtin";
  presets: LlmProviderPreset[];
  envWizardSnippet: string;
}

export function maskSecret(secret: string): string {
  const s = secret.trim();
  if (!s) return "";
  if (s.length <= 8) return "****";
  return `${s.slice(0, 4)}***${s.slice(-4)}`;
}

function resolveEnvApiKey(provider: LlmProviderId): string {
  switch (provider) {
    case "deepseek":
      return process.env.DEEPSEEK_API_KEY || "";
    case "openai":
      return process.env.OPENAI_API_KEY || "";
    case "anthropic":
      return process.env.ANTHROPIC_API_KEY || "";
    case "google":
      return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
    case "ollama":
      return process.env.OLLAMA_API_KEY || "";
    case "custom":
      return process.env.SCILAB_LLM_API_KEY || "";
  }
}

export function loadRawLlmConfig(store?: SciLabStore | null): RawLlmRuntimeConfig {
  const storedProvider = store?.getSetting("llm_provider") || process.env.SCILAB_LLM_PROVIDER || "";
  let provider: LlmProviderId = "deepseek";
  if (storedProvider && storedProvider in LLM_PROVIDER_PRESETS) {
    provider = storedProvider as LlmProviderId;
  } else if (process.env.DEEPSEEK_API_KEY) {
    provider = "deepseek";
  } else if (process.env.OPENAI_API_KEY) {
    provider = "openai";
  } else if (process.env.ANTHROPIC_API_KEY) {
    provider = "anthropic";
  } else if (process.env.GEMINI_API_KEY) {
    provider = "google";
  } else if (process.env.OLLAMA_BASE_URL) {
    provider = "ollama";
  }

  const preset = LLM_PROVIDER_PRESETS[provider];
  const storedModel = store?.getSetting("llm_model") || process.env.SCILAB_LLM_MODEL || "";
  const storedBaseUrl =
    store?.getSetting("llm_base_url") ||
    (provider === "ollama" ? process.env.OLLAMA_BASE_URL : process.env.SCILAB_LLM_BASE_URL) ||
    "";
  const storedKey = store?.getSetting(`llm_api_key_${provider}`) || store?.getSetting("llm_api_key") || "";
  const envKey = resolveEnvApiKey(provider);

  const openalexApiKey = store?.getSetting("openalex_api_key") || process.env.OPENALEX_API_KEY || "";
  const pdfEngineRaw = store?.getSetting("pdf_engine") || process.env.SCILAB_PDF_ENGINE || "auto";
  const pdfEngine = (["auto", "mineru", "pymupdf", "pypdf", "builtin"].includes(pdfEngineRaw)
    ? pdfEngineRaw
    : "auto") as RawLlmRuntimeConfig["pdfEngine"];

  return {
    provider,
    model: storedModel || preset.defaultModel,
    baseUrl: storedBaseUrl || preset.defaultBaseUrl,
    apiKey: storedKey || envKey,
    openalexApiKey,
    pdfEngine
  };
}

export function getPublicLlmConfig(store?: SciLabStore | null): PublicLlmRuntimeConfig {
  const raw = loadRawLlmConfig(store);
  const preset = LLM_PROVIDER_PRESETS[raw.provider];
  const storedKey = store?.getSetting(`llm_api_key_${raw.provider}`) || store?.getSetting("llm_api_key") || "";
  const envKey = resolveEnvApiKey(raw.provider);

  let apiKeySource: PublicLlmRuntimeConfig["apiKeySource"] = "none";
  if (!preset.requiresApiKey) {
    apiKeySource = "not_required";
  } else if (storedKey) {
    apiKeySource = "store";
  } else if (envKey) {
    apiKeySource = "env";
  }

  return {
    provider: raw.provider,
    providerLabel: preset.label,
    model: raw.model,
    baseUrl: raw.baseUrl,
    hasApiKey: preset.requiresApiKey ? raw.apiKey.length > 0 : true,
    apiKeyMasked: raw.apiKey ? maskSecret(raw.apiKey) : "",
    apiKeySource,
    hasOpenalexKey: raw.openalexApiKey.length > 0,
    openalexKeyMasked: raw.openalexApiKey ? maskSecret(raw.openalexApiKey) : "",
    pdfEngine: raw.pdfEngine,
    presets: Object.values(LLM_PROVIDER_PRESETS),
    envWizardSnippet: generateEnvWizardSnippet(raw)
  };
}

export function saveLlmConfig(
  store: SciLabStore,
  patch: Partial<{
    provider: LlmProviderId;
    model: string;
    baseUrl: string;
    apiKey: string;
    clearApiKey: boolean;
    openalexApiKey: string;
    clearOpenalexApiKey: boolean;
    pdfEngine: RawLlmRuntimeConfig["pdfEngine"];
  }>
): PublicLlmRuntimeConfig {
  const current = loadRawLlmConfig(store);
  const provider: LlmProviderId =
    patch.provider && patch.provider in LLM_PROVIDER_PRESETS ? patch.provider : current.provider;
  const preset = LLM_PROVIDER_PRESETS[provider];

  store.setSetting("llm_provider", provider);
  if (patch.model !== undefined) {
    store.setSetting("llm_model", patch.model.trim() || preset.defaultModel);
  } else if (patch.provider && patch.provider !== current.provider) {
    store.setSetting("llm_model", preset.defaultModel);
  }

  if (patch.baseUrl !== undefined) {
    store.setSetting("llm_base_url", patch.baseUrl.trim() || preset.defaultBaseUrl);
  } else if (patch.provider && patch.provider !== current.provider) {
    store.setSetting("llm_base_url", preset.defaultBaseUrl);
  }

  if (patch.clearApiKey) {
    store.setSetting(`llm_api_key_${provider}`, "");
    store.setSetting("llm_api_key", "");
  } else if (patch.apiKey !== undefined) {
    const trimmed = patch.apiKey.trim();
    if (trimmed && !trimmed.includes("***")) {
      store.setSetting(`llm_api_key_${provider}`, trimmed);
    }
  }

  if (patch.clearOpenalexApiKey) {
    store.setSetting("openalex_api_key", "");
    delete process.env.OPENALEX_API_KEY;
  } else if (patch.openalexApiKey !== undefined) {
    const trimmed = patch.openalexApiKey.trim();
    if (trimmed && !trimmed.includes("***")) {
      store.setSetting("openalex_api_key", trimmed);
      process.env.OPENALEX_API_KEY = trimmed;
    }
  }

  if (patch.pdfEngine && ["auto", "mineru", "pymupdf", "pypdf", "builtin"].includes(patch.pdfEngine)) {
    store.setSetting("pdf_engine", patch.pdfEngine);
  }

  return getPublicLlmConfig(store);
}

export function syncRuntimeEnvFromStore(store: SciLabStore): void {
  const openalexKey = store.getSetting("openalex_api_key");
  if (openalexKey && !process.env.OPENALEX_API_KEY) {
    process.env.OPENALEX_API_KEY = openalexKey;
  }
}

export function generateEnvWizardSnippet(cfg: RawLlmRuntimeConfig): string {
  const preset = LLM_PROVIDER_PRESETS[cfg.provider];
  const lines = [
    "# Pi-SciLab 环境变量配置向导 (.env)",
    `SCILAB_LLM_PROVIDER=${cfg.provider}`,
    `SCILAB_LLM_MODEL=${cfg.model}`,
    `SCILAB_LLM_BASE_URL=${cfg.baseUrl}`,
    preset.requiresApiKey
      ? `${preset.envVar}=${cfg.apiKey ? "<已配置，请替换为你的真实Key>" : "<填入你的API Key>"}`
      : `OLLAMA_BASE_URL=${cfg.baseUrl}`,
    `OPENALEX_API_KEY=${cfg.openalexApiKey ? "<已配置>" : "<可选: 免费申请以解除共享IP 429限流>"}`,
    `SCILAB_PDF_ENGINE=${cfg.pdfEngine}`
  ];
  return lines.join("\n");
}
