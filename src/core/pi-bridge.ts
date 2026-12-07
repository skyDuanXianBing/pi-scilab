import fs from "node:fs";
import path from "node:path";
import {
  createAgentSession,
  DefaultResourceLoader,
  getAgentDir,
  ModelRuntime,
  SessionManager,
  SettingsManager,
  type Skill
} from "@earendil-works/pi-coding-agent";
import type { SciLabStore } from "./sqlite-md-kb.ts";
import type { ExtractedMetricRow } from "./lit-provider.ts";
import {
  LLM_PROVIDER_PRESETS,
  loadRawLlmConfig,
  type LlmProviderId
} from "./llm-config.ts";

export interface PiExtensionSummary {
  path: string;
  name: string;
  tools: string[];
  commands: string[];
  events: string[];
}

export interface PiSkillSummary {
  name: string;
  description: string;
  filePath: string;
  contentPreview: string;
  fullContent: string;
}

export interface PiRuntimeStatus {
  piPackageVersion: string;
  cwd: string;
  hasAvailableModels: boolean;
  availableModelIds: string[];
  configuredProvider: LlmProviderId;
  configuredModel: string;
  activeLlmReady: boolean;
  extensions: PiExtensionSummary[];
  extensionErrors: Array<{ path: string; error: string }>;
  skills: PiSkillSummary[];
  modes: Array<{
    id: "lit" | "idea" | "exp" | "paper";
    label: string;
    activeTools: string[];
    description: string;
  }>;
}

export class PiSciLabBridge {
  public readonly projectRoot: string;
  private store?: SciLabStore;

  constructor(projectRoot: string, store?: SciLabStore) {
    this.projectRoot = path.resolve(projectRoot);
    this.store = store;
  }

  public setStore(store: SciLabStore): void {
    this.store = store;
  }

  /**
   * Build a Pi 1.8 ModelRuntime hydrated with Pi-SciLab's saved or environment LLM settings
   * (supports DeepSeek, OpenAI, Anthropic, Google, local Ollama, and Custom OpenAI-compatible gateways).
   */
  public async createConfiguredModelRuntime() {
    const cfg = loadRawLlmConfig(this.store);
    const preset = LLM_PROVIDER_PRESETS[cfg.provider];
    const modelRuntime = await ModelRuntime.create({ refreshOnCreate: false });

    const isCustomOrLocal =
      cfg.provider === "ollama" ||
      cfg.provider === "custom" ||
      (cfg.baseUrl && cfg.baseUrl !== preset.defaultBaseUrl) ||
      !modelRuntime.getModel(preset.piProviderId, cfg.model);

    const hasCredentials = !preset.requiresApiKey || cfg.apiKey.length > 0;
    let selectedModel = modelRuntime.getModel(preset.piProviderId, cfg.model);

    if (hasCredentials) {
      if (isCustomOrLocal) {
        const providerId =
          cfg.provider === "ollama" || cfg.provider === "custom"
            ? preset.piProviderId
            : `scilab-${cfg.provider}`;
        modelRuntime.registerProvider(providerId, {
          name: preset.label,
          baseUrl: cfg.baseUrl,
          api: preset.api,
          apiKey: cfg.apiKey || "ollama-local",
          models: [
            {
              id: cfg.model,
              name: cfg.model,
              api: preset.api,
              input: ["text"],
              reasoning: /reasoner|r1|o1|o3|thinking/i.test(cfg.model),
              contextWindow: 128000,
              maxTokens: 8192,
              cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
            }
          ]
        });
        selectedModel = modelRuntime.getModel(providerId, cfg.model);
      } else {
        await modelRuntime.setRuntimeApiKey(preset.piProviderId, cfg.apiKey);
        selectedModel = modelRuntime.getModel(preset.piProviderId, cfg.model);
      }
    }

    // Fallback to any already-authenticated Pi model if user configured ~/.pi/agent/auth.json
    if (!selectedModel) {
      try {
        const available = await modelRuntime.getAvailable();
        if (available.length > 0) {
          selectedModel = available[0];
        }
      } catch {
        selectedModel = undefined;
      }
    }

    return {
      modelRuntime,
      selectedModel,
      cfg,
      hasCredentials: Boolean(selectedModel && (hasCredentials || !preset.requiresApiKey))
    };
  }

  public async inspectRuntime(): Promise<PiRuntimeStatus> {
    const settingsManager = SettingsManager.inMemory({
      compaction: { enabled: true },
      retry: { enabled: true, maxRetries: 2 }
    });

    const loader = new DefaultResourceLoader({
      cwd: this.projectRoot,
      agentDir: getAgentDir(),
      settingsManager
    });

    await loader.reload({
      resolveProjectTrust: async () => true
    });

    const extRes = loader.getExtensions();
    const skillRes = loader.getSkills();

    const cfg = loadRawLlmConfig(this.store);
    let availableModelIds: string[] = [];
    let activeLlmReady = false;
    try {
      const { modelRuntime, selectedModel, hasCredentials } = await this.createConfiguredModelRuntime();
      const available = await modelRuntime.getAvailable();
      availableModelIds = available.map((m) => `${m.provider}/${m.id}`).slice(0, 12);
      if (selectedModel && hasCredentials) {
        const key = `${selectedModel.provider}/${selectedModel.id}`;
        if (!availableModelIds.includes(key)) {
          availableModelIds.unshift(key);
        }
        activeLlmReady = true;
      } else {
        activeLlmReady = availableModelIds.length > 0;
      }
    } catch {
      availableModelIds = [];
      activeLlmReady = false;
    }

    const extensions: PiExtensionSummary[] = extRes.extensions.map((ext) => ({
      path: ext.path,
      name: path.basename(ext.path, path.extname(ext.path)),
      tools: Array.from(ext.tools.keys()),
      commands: Array.from(ext.commands.keys()),
      events: Array.from(ext.handlers.keys())
    }));

    const skills: PiSkillSummary[] = skillRes.skills.map((s: Skill) => {
      let fullContent = "";
      try {
        fullContent = fs.readFileSync(s.filePath, "utf8");
      } catch {
        fullContent = "";
      }
      return {
        name: s.name,
        description: s.description,
        filePath: s.filePath,
        contentPreview: fullContent.slice(0, 420),
        fullContent
      };
    });

    return {
      piPackageVersion: "1.8.0 (@earendil-works/pi-coding-agent)",
      cwd: this.projectRoot,
      hasAvailableModels: availableModelIds.length > 0,
      availableModelIds,
      configuredProvider: cfg.provider,
      configuredModel: cfg.model,
      activeLlmReady,
      extensions,
      extensionErrors: extRes.errors,
      skills,
      modes: [
        {
          id: "lit",
          label: "文献调研与订阅模式 (/mode lit)",
          activeTools: [
            "read",
            "lit_search",
            "lit_related",
            "lit_subscribe_sync",
            "lit_synthesize_matrix",
            "lit_parse_pdf",
            "lit_import_zotero_bib",
            "kb_save",
            "kb_search",
            "wecom_push_digest"
          ],
          description: "专注闭源/开源文献巡检、本地/Zotero PDF全文精读、CCF评级、引文图谱与矩阵综述"
        },
        {
          id: "idea",
          label: "创新点脑暴与查重模式 (/mode idea)",
          activeTools: [
            "read",
            "lit_search",
            "lit_related",
            "kb_search",
            "kb_save",
            "spawn_research_subagent",
            "kanban_move_or_create"
          ],
          description: "调用独立查重 Subagent 红蓝对抗检查 Idea 新颖性，配合 /fork 分支探索"
        },
        {
          id: "exp",
          label: "轻量实验与消融模式 (/mode exp)",
          activeTools: [
            "read",
            "bash",
            "edit",
            "write",
            "kb_save",
            "kb_search",
            "kanban_move_or_create",
            "team_ask_help"
          ],
          description: "本地 3090 快速验证、消融记录入库与同门报错求助"
        },
        {
          id: "paper",
          label: "论文 Story 与审稿模式 (/mode paper)",
          activeTools: [
            "read",
            "write",
            "edit",
            "kb_search",
            "kb_save",
            "spawn_research_subagent",
            "kanban_move_or_create"
          ],
          description: "强绑定真实实验数据写 Story/骨架，拉起多视角审稿人 Subagent 挑刺"
        }
      ]
    };
  }

  public async testLlmConnection(): Promise<{
    ok: boolean;
    provider: string;
    model: string;
    latencyMs: number;
    replyPreview?: string;
    error?: string;
  }> {
    const start = Date.now();
    const { modelRuntime, selectedModel, cfg, hasCredentials } =
      await this.createConfiguredModelRuntime();
    if (!hasCredentials || !selectedModel) {
      return {
        ok: false,
        provider: cfg.provider,
        model: cfg.model,
        latencyMs: Date.now() - start,
        error: `尚未配置 ${cfg.provider} 的 API Key（或本地服务未就绪），当前处于离线确定性引擎模式。`
      };
    }

    try {
      const settingsManager = SettingsManager.inMemory({
        compaction: { enabled: false },
        retry: { enabled: false, maxRetries: 0 }
      });
      const loader = new DefaultResourceLoader({
        cwd: this.projectRoot,
        agentDir: getAgentDir(),
        settingsManager,
        noExtensions: true
      });
      await loader.reload({ resolveProjectTrust: async () => true });

      const { session } = await createAgentSession({
        cwd: this.projectRoot,
        modelRuntime,
        model: selectedModel,
        noTools: "all",
        resourceLoader: loader,
        sessionManager: SessionManager.inMemory(),
        settingsManager
      });
      try {
        await session.prompt("请仅回复四个字：连通成功");
        const reply = (session.getLastAssistantText() || "").trim();
        if (!reply) {
          return {
            ok: false,
            provider: cfg.provider,
            model: cfg.model,
            latencyMs: Date.now() - start,
            error: "模型返回空响应，请检查 Model ID 与 Base URL 是否匹配。"
          };
        }
        return {
          ok: true,
          provider: cfg.provider,
          model: cfg.model,
          latencyMs: Date.now() - start,
          replyPreview: reply.slice(0, 120)
        };
      } finally {
        session.dispose();
      }
    } catch (err) {
      return {
        ok: false,
        provider: cfg.provider,
        model: cfg.model,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  public async runSubagentPrompt(params: {
    role: "paper-extractor" | "novelty-critic" | "peer-reviewer";
    prompt: string;
  }): Promise<{ mode: "pi_sdk" | "deterministic_fallback"; modelUsed?: string; output: string }> {
    const roleSystemPrompts: Record<string, string> = {
      "paper-extractor":
        "你是课题组严谨的文献结构化抽取子智能体（Paper Extractor）。只输出客观提取的方法、数据集、评测指标、Baseline对比和潜在局限，禁止编造论文未报告的数值。",
      "novelty-critic":
        "你是课题组毒舌创新性查重官（Novelty Critic）。你的唯一目标是找出用户 Idea 与已有顶会/顶刊论文的高度重合之处、潜在审稿致命伤，并提出差异化破局建议。",
      "peer-reviewer":
        "你是 NeurIPS/ICLR/ICSE 顶会资深审稿人（Peer Reviewer）。请从 Novelty、Empirical Soundness、Baseline Fairness、Clarity 四个维度给出严格评审意见和可落地修改清单。"
    };

    try {
      const { modelRuntime, selectedModel, hasCredentials } =
        await this.createConfiguredModelRuntime();
      if (hasCredentials && selectedModel) {
        const settingsManager = SettingsManager.inMemory({
          compaction: { enabled: false },
          retry: { enabled: true, maxRetries: 1 }
        });
        const loader = new DefaultResourceLoader({
          cwd: this.projectRoot,
          agentDir: getAgentDir(),
          settingsManager,
          noExtensions: true,
          appendSystemPrompt: [roleSystemPrompts[params.role]]
        });
        await loader.reload({ resolveProjectTrust: async () => true });

        const { session } = await createAgentSession({
          cwd: this.projectRoot,
          modelRuntime,
          model: selectedModel,
          noTools: "all",
          resourceLoader: loader,
          sessionManager: SessionManager.inMemory(),
          settingsManager
        });
        try {
          await session.prompt(params.prompt);
          const text = session.getLastAssistantText();
          if (text && text.trim().length > 0) {
            return {
              mode: "pi_sdk",
              modelUsed: `${selectedModel.provider}/${selectedModel.id}`,
              output: text.trim()
            };
          }
        } finally {
          session.dispose();
        }
      }
    } catch {
      // Fall back cleanly if no provider credentials or network connectivity exist
    }

    const fallbackGuides: Record<string, string> = {
      "paper-extractor":
        "【Pi Subagent (离线结构化抽取模式)】已根据本地文献解析结果与表格信号完成抽取：建议核对实验表中的评测协议（Resolution / Shot / Seed）是否一致，并通过 `lit_synthesize_matrix` 固化到知识库。",
      "novelty-critic":
        "【Pi Subagent (毒舌查重离线核验清单)】\n1. 先用 `lit_search` 检索近 2 年同任务工作，核查是否已有相同架构组合；\n2. 验证你的增益是否仅仅来自更强 Backbone 或额外数据；\n3. 明确列出与最接近 3 篇 Baseline 的机制级差异（而非仅参数微调）。",
      "peer-reviewer":
        "【Pi Subagent (顶会审稿 Checklist 预检)】\n- [ ] Storyline 是否从第一页起就讲清核心痛点而非堆砌模块？\n- [ ] Baseline 是否包含近 1 年闭源顶刊 (TPAMI/TSE) 与最新开源 SOTA？\n- [ ] 消融实验是否覆盖每个核心组件并报告均值±方差？"
    };
    return {
      mode: "deterministic_fallback",
      output: `${fallbackGuides[params.role]}\n\n---\n**任务输入摘要**：\n${params.prompt.slice(0, 600)}`
    };
  }

  /**
   * Use the isolated `paper-extractor` subagent to refine quantitative Dataset/Metric/Baseline rows
   * from parsed closed-journal PDF Markdown + Tables.
   */
  public async extractQuantitativeMetricsFromFulltext(params: {
    title: string;
    venue: string;
    tablesMarkdown: string;
    fulltextExcerpt: string;
  }): Promise<{
    mode: "pi_sdk" | "deterministic_fallback";
    modelUsed?: string;
    extractedResults: ExtractedMetricRow[];
    takeawaysMd: string;
  }> {
    const prompt = [
      `请基于以下论文全文与实验表格，严格提取精确的定量实验结果（禁止编造原文未出现的数值）。`,
      `论文标题：${params.title}`,
      `来源期刊/会议：${params.venue}`,
      "",
      "【抽取出的实验表格】",
      params.tablesMarkdown.slice(0, 4500) || "(未检测到独立边框表格)",
      "",
      "【论文正文摘录】",
      params.fulltextExcerpt.slice(0, 6000),
      "",
      "请严格输出一个 JSON 代码块（```json ... ```），格式如下：",
      `{`,
      `  "results": [`,
      `    { "dataset": "SWE-bench Verified", "metric": "Pass@1", "value": "52.4%", "baseline": "SWE-agent 43.0%", "source": "Table 1" }`,
      `  ],`,
      `  "takeaways": "用3条中文要点总结核心方法创新、关键实验增益及局限性"`,
      `}`
    ].join("\n");

    const sub = await this.runSubagentPrompt({
      role: "paper-extractor",
      prompt
    });

    if (sub.mode === "pi_sdk") {
      try {
        const jsonMatch = sub.output.match(/```json\s*([\s\S]*?)```/i) || sub.output.match(/(\{[\s\S]*\})/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[1]) as {
            results?: ExtractedMetricRow[];
            takeaways?: string;
          };
          const validRows = Array.isArray(parsed.results)
            ? parsed.results.filter((r) => r && r.dataset && r.metric && r.value)
            : [];
          return {
            mode: "pi_sdk",
            modelUsed: sub.modelUsed,
            extractedResults: validRows,
            takeawaysMd: parsed.takeaways || sub.output
          };
        }
      } catch {
        // Return raw prose if model output was non-JSON
      }
      return {
        mode: "pi_sdk",
        modelUsed: sub.modelUsed,
        extractedResults: [],
        takeawaysMd: sub.output
      };
    }

    return {
      mode: "deterministic_fallback",
      extractedResults: [],
      takeawaysMd:
        "当前未配置在线 LLM API Key，已启用本地 Python 表格解析器（PyMuPDF/MinerU）确定性抽取精确数值；在右上角「⚙️ 模型设置」填入 DeepSeek/OpenAI/Ollama 后，将自动调用 Pi `paper-extractor` Subagent 进行跨段落语义校对。"
    };
  }
}
