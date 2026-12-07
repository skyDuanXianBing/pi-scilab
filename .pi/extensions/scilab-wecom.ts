import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { SciLabStore } from "../../src/core/sqlite-md-kb.ts";
import { WeComAdapter } from "../../src/integrations/wecom.ts";

function openStore(cwd: string): SciLabStore {
  return new SciLabStore({ dataDir: path.join(cwd, "data") });
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "wecom_push_digest",
    label: "Push Markdown to Enterprise WeChat",
    description:
      "Send a Markdown notification or literature digest to Enterprise WeChat via @wecom/cli or Webhook (#11, #28, #41).",
    promptSnippet: "Send formatted Markdown digest to Enterprise WeChat (@wecom/cli or Webhook)",
    parameters: Type.Object({
      title: Type.String({ description: "Notification headline" }),
      markdownBody: Type.String({ description: "Markdown message body" }),
      recipient: Type.Optional(Type.String({ description: "Target group or teammate name" }))
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const store = openStore(ctx.cwd);
      try {
        const adapter = new WeComAdapter(store);
        const rec = await adapter.pushMarkdown({
          title: params.title,
          markdownBody: params.markdownBody,
          recipient: params.recipient
        });
        return {
          content: [
            {
              type: "text",
              text: `企业微信消息已处理 [${rec.deliveryMode} / ${rec.status}] -> ${rec.recipient}`
            }
          ],
          details: { id: rec.id, status: rec.status, mode: rec.deliveryMode }
        };
      } finally {
        store.close();
      }
    }
  });

  pi.registerCommand("wecom-push", {
    description: "Push a quick research update to Enterprise WeChat",
    handler: async (args, ctx) => {
      const store = openStore(ctx.cwd);
      try {
        const adapter = new WeComAdapter(store);
        const rec = await adapter.pushMarkdown({
          title: "📢 Pi-SciLab 科研动态速报",
          markdownBody: args.trim() || "今日文献雷达与课题组看板已更新，请查收！"
        });
        ctx.ui.notify(`企业微信推送状态: ${rec.status} (${rec.deliveryMode})`, "info");
      } finally {
        store.close();
      }
    }
  });
}
