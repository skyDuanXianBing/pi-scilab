import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { PiSciLabBridge } from "../../src/core/pi-bridge.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "spawn_research_subagent",
    label: "Spawn Isolated Research Subagent",
    description:
      "Delegate isolated high-noise or adversarial review tasks to a dedicated child AgentSession (paper-extractor, novelty-critic, or peer-reviewer) (#10, #14, #35).",
    promptSnippet: "Delegate paper extraction, novelty checking, or peer review to an isolated subagent",
    parameters: Type.Object({
      role: Type.Union([
        Type.Literal("paper-extractor"),
        Type.Literal("novelty-critic"),
        Type.Literal("peer-reviewer")
      ]),
      task: Type.String({ description: "Specific task or research idea/manuscript excerpt to evaluate" })
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const bridge = new PiSciLabBridge(ctx.cwd);
      const res = await bridge.runSubagentPrompt({
        role: params.role,
        prompt: params.task
      });
      return {
        content: [
          {
            type: "text",
            text: `[Subagent: ${params.role} | ${res.mode}]\n\n${res.output}`
          }
        ],
        details: { role: params.role, mode: res.mode }
      };
    }
  });
}
