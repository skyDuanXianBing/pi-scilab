import { execFile } from "node:child_process";
import { promisify } from "node:util";
import crypto from "node:crypto";
import type { SciLabStore, WeComOutboxRecord } from "../core/sqlite-md-kb.ts";

const execFileAsync = promisify(execFile);

export interface WeComConfig {
  webhookUrl: string;
  cliEnabled: boolean;
  targetGroup: string;
}

export interface WeComPushInput {
  title: string;
  markdownBody: string;
  recipient?: string;
}

export interface WeComStatus {
  cliInstalled: boolean;
  cliVersion: string | null;
  webhookConfigured: boolean;
  cliEnabled: boolean;
  targetGroup: string;
  activeMode: "wecom_cli" | "webhook" | "local_preview";
}

export class WeComAdapter {
  private store: SciLabStore;

  constructor(store: SciLabStore) {
    this.store = store;
  }

  public getConfig(): WeComConfig {
    return {
      webhookUrl:
        this.store.getSetting("wecom_webhook_url") ||
        process.env.WECOM_WEBHOOK_URL ||
        "",
      cliEnabled:
        (this.store.getSetting("wecom_cli_enabled") ??
          process.env.WECOM_CLI_ENABLED ??
          "false") === "true",
      targetGroup:
        this.store.getSetting("wecom_target_group") ||
        process.env.WECOM_TARGET_GROUP ||
        "AI算法实验室组会群"
    };
  }

  public updateConfig(patch: Partial<WeComConfig>): WeComConfig {
    if (patch.webhookUrl !== undefined) {
      this.store.setSetting("wecom_webhook_url", patch.webhookUrl.trim());
    }
    if (patch.cliEnabled !== undefined) {
      this.store.setSetting("wecom_cli_enabled", patch.cliEnabled ? "true" : "false");
    }
    if (patch.targetGroup !== undefined) {
      this.store.setSetting("wecom_target_group", patch.targetGroup.trim());
    }
    return this.getConfig();
  }

  public async detectCli(): Promise<{ installed: boolean; version: string | null }> {
    try {
      const { stdout } = await execFileAsync("wecom-cli", ["--version"], {
        timeout: 2500
      });
      return { installed: true, version: stdout.trim() || "installed" };
    } catch {
      return { installed: false, version: null };
    }
  }

  public async getStatus(): Promise<WeComStatus> {
    const cfg = this.getConfig();
    const cli = await this.detectCli();
    const activeMode: WeComStatus["activeMode"] =
      cfg.cliEnabled && cli.installed
        ? "wecom_cli"
        : cfg.webhookUrl.length > 0
          ? "webhook"
          : "local_preview";
    return {
      cliInstalled: cli.installed,
      cliVersion: cli.version,
      webhookConfigured: cfg.webhookUrl.length > 0,
      cliEnabled: cfg.cliEnabled,
      targetGroup: cfg.targetGroup,
      activeMode
    };
  }

  public async pushMarkdown(input: WeComPushInput): Promise<WeComOutboxRecord> {
    const cfg = this.getConfig();
    const recipient = input.recipient || cfg.targetGroup;
    const id = `wc_${crypto.randomBytes(4).toString("hex")}`;
    const createdAt = new Date().toISOString();
    const body = `## ${input.title}\n${input.markdownBody}`;

    // 1. Try official @wecom/cli if enabled and installed
    if (cfg.cliEnabled) {
      const cli = await this.detectCli();
      if (cli.installed) {
        try {
          await execFileAsync(
            "wecom-cli",
            ["message", "send", "--to", recipient, "--type", "markdown", "--content", body],
            { timeout: 8000 }
          );
          const rec: WeComOutboxRecord = {
            id,
            channel: "@wecom/cli",
            recipient,
            title: input.title,
            markdownBody: body,
            deliveryMode: "wecom_cli",
            status: "sent",
            errorMessage: null,
            createdAt
          };
          this.store.logWeComOutbox(rec);
          return rec;
        } catch (err) {
          const rec: WeComOutboxRecord = {
            id,
            channel: "@wecom/cli",
            recipient,
            title: input.title,
            markdownBody: body,
            deliveryMode: "wecom_cli",
            status: "failed",
            errorMessage: err instanceof Error ? err.message : String(err),
            createdAt
          };
          this.store.logWeComOutbox(rec);
          return rec;
        }
      }
    }

    // 2. Try Enterprise WeChat Group Bot Webhook URL
    if (cfg.webhookUrl.startsWith("https://")) {
      try {
        const res = await fetch(cfg.webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            msgtype: "markdown",
            markdown: { content: body.slice(0, 4096) }
          })
        });
        const data = (await res.json()) as { errcode?: number; errmsg?: string };
        const ok = res.ok && (data.errcode === undefined || data.errcode === 0);
        const rec: WeComOutboxRecord = {
          id,
          channel: "WeCom Webhook",
          recipient,
          title: input.title,
          markdownBody: body,
          deliveryMode: "webhook",
          status: ok ? "sent" : "failed",
          errorMessage: ok ? null : `errcode=${data.errcode} errmsg=${data.errmsg}`,
          createdAt
        };
        this.store.logWeComOutbox(rec);
        return rec;
      } catch (err) {
        const rec: WeComOutboxRecord = {
          id,
          channel: "WeCom Webhook",
          recipient,
          title: input.title,
          markdownBody: body,
          deliveryMode: "webhook",
          status: "failed",
          errorMessage: err instanceof Error ? err.message : String(err),
          createdAt
        };
        this.store.logWeComOutbox(rec);
        return rec;
      }
    }

    // 3. Local Preview Simulation (ready for instant offline/demo verification)
    const rec: WeComOutboxRecord = {
      id,
      channel: "企业微信预览总线 (未配置真实 Webhook/CLI)",
      recipient,
      title: input.title,
      markdownBody: body,
      deliveryMode: "local_preview",
      status: "simulated",
      errorMessage: null,
      createdAt
    };
    this.store.logWeComOutbox(rec);
    return rec;
  }
}
