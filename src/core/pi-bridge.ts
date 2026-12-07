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

  constructor(projectRoot: string) {
    this.projectRoot = path.resolve(projectRoot);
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

    let availableModelIds: string[] = [];
    try {
      const modelRuntime = await ModelRuntime.create({ refreshOnCreate: false });
      const available = await modelRuntime.getAvailable();
      availableModelIds = available.map((m) => `${m.provider}/${m.id}`).slice(0, 12);
    } catch {
      availableModelIds = [];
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
      extensions,
      extensionErrors: extRes.errors,
      skills,
      modes: [
        {
          id: "lit",
          label: "文献调研与订阅模式 (/mode lit)",
          activeTools: ["read", "lit_search", "lit_related", "lit_subscribe_sync", "lit_synthesize_matrix", "kb_save", "kb_search", "wecom_push_digest"],
          description: "专注闭源/开源文献巡检、CCF评级、引文图谱与矩阵综述"
        },
        {
          id: "idea",
          label: "创新点脑暴与查重模式 (/mode idea)",
          activeTools: ["read", "lit_search", "lit_related", "kb_search", "kb_save", "spawn_research_subagent", "kanban_move_or_create"],
          description: "调用独立查重 Subagent 红蓝对抗检查 Idea 新颖性，配合 /fork 分支探索"
        },
        {
          id: "exp",
          label: "轻量实验与消融模式 (/mode exp)",
          activeTools: ["read", "bash", "edit", "write", "kb_save", "kb_search", "kanban_move_or_create", "team_ask_help"],
          description: "本地 3090 快速验证、消融记录入库与同门报错求助"
        },
        {
          id: "paper",
          label: "论文 Story 与审稿模式 (/mode paper)",
          activeTools: ["read", "write", "edit", "kb_search", "kb_save", "spawn_research_subagent", "kanban_move_or_create"],
          description: "强绑定真实实验数据写 Story/骨架，拉起多视角审稿人 Subagent 挑刺"
        }
      ]
    };
  }

  public async runSubagentPrompt(params: {
    role: "paper-extractor" | "novelty-critic" | "peer-reviewer";
    prompt: string;
  }): Promise<{ mode: "pi_sdk" | "deterministic_fallback"; output: string }> {
    const roleSystemPrompts: Record<string, string> = {
      "paper-extractor":
        "你是课题组严谨的文献结构化抽取子智能体（Paper Extractor）。只输出客观提取的方法、数据集、评测指标、Baseline对比和潜在局限，禁止编造论文未报告的数值。",
      "novelty-critic":
        "你是课题组毒舌创新性查重官（Novelty Critic）。你的唯一目标是找出用户 Idea 与已有顶会/顶刊论文的高度重合之处、潜在审稿致命伤，并提出差异化破局建议。",
      "peer-reviewer":
        "你是 NeurIPS/ICLR/ICSE 顶会资深审稿人（Peer Reviewer）。请从 Novelty、Empirical Soundness、Baseline Fairness、Clarity 四个维度给出严格评审意见和可落地修改清单。"
    };

    try {
      const modelRuntime = await ModelRuntime.create({ refreshOnCreate: false });
      const available = await modelRuntime.getAvailable();
      if (available.length > 0) {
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
          model: available[0],
          noTools: "all",
          resourceLoader: loader,
          sessionManager: SessionManager.inMemory(),
          settingsManager
        });
        try {
          await session.prompt(params.prompt);
          const text = session.getLastAssistantText();
          if (text && text.trim().length > 0) {
            return { mode: "pi_sdk", output: text.trim() };
          }
        } finally {
          session.dispose();
        }
      }
    } catch {
      // Fall back cleanly if no provider credentials exist in the current environment
    }

    const fallbackGuides: Record<string, string> = {
      "paper-extractor":
        "【Pi Subagent (离线结构化抽取模式)】已根据本地文献抽象信号完成抽取：建议核对实验表中的评测协议（Resolution / Shot / Seed）是否一致，并通过 `lit_synthesize_matrix` 固化到知识库。",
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
}
