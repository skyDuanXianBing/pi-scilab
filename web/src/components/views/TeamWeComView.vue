<script setup lang="ts">
import { ref } from "vue";
import {
  Bot,
  LifeBuoy,
  Send,
  Settings2,
  Terminal,
  Users
} from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import { apiFetch } from "../../services/api";
import { memberNameById, notify, refreshWorkspace, workspace } from "../../stores/workspace";

const subTab = ref<"team" | "bot" | "outbox">("team");
const helpDrawerOpen = ref(false);
const wecomDrawerOpen = ref(false);

// Ask Help Form
const helpTopic = ref("");
const helpContext = ref("");
const sendingHelp = ref(false);

// Bidirectional Bot Simulator
const simInput = ref("@Pi-SciLab /mode lit repository-level code agent");
const simRunning = ref(false);
const simReplyTitle = ref("");
const simReplyMd = ref("");

// WeCom Config
const wcWebhook = ref("");
const wcGroup = ref("AI算法实验室组会群");
const wcCli = ref(false);
const wcToken = ref("");
const wcAesKey = ref("");
const wcSecret = ref("");

function openWeComConfig() {
  const cfg = workspace.wecomConfig || {};
  wcWebhook.value = String(cfg.webhookUrl || "");
  wcGroup.value = String(cfg.targetGroup || "AI算法实验室组会群");
  wcCli.value = Boolean(cfg.cliEnabled);
  wcToken.value = "";
  wcAesKey.value = "";
  wcSecret.value = "";
  wecomDrawerOpen.value = true;
}

async function submitHelp() {
  if (!helpTopic.value.trim()) return;
  sendingHelp.value = true;
  try {
    const res = await apiFetch<{ matchedMember?: { name: string } }>("/api/team/ask-help", {
      method: "POST",
      body: JSON.stringify({
        fromMemberId: workspace.memberId,
        topic: helpTopic.value.trim(),
        contextSummary: helpContext.value.trim()
      })
    });
    helpDrawerOpen.value = false;
    helpTopic.value = "";
    helpContext.value = "";
    notify(`已匹配【${res.matchedMember?.name || "同门"}】并推送企业微信协助卡片`);
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "提交失败");
  } finally {
    sendingHelp.value = false;
  }
}

async function runSimCommand() {
  if (!simInput.value.trim()) return;
  simRunning.value = true;
  try {
    const res = await apiFetch<{
      record: { command: string };
      replyTitle: string;
      replyMarkdown: string;
    }>("/api/wecom/inbound", {
      method: "POST",
      body: JSON.stringify({
        text: simInput.value.trim(),
        source: "simulator",
        pushReply: true
      })
    });
    simReplyTitle.value = `${res.record.command} · ${res.replyTitle}`;
    simReplyMd.value = res.replyMarkdown;
    notify(`双向指令 ${res.record.command} 已执行并同步 Outbox`);
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "执行失败");
  } finally {
    simRunning.value = false;
  }
}

async function saveWeComConfig() {
  try {
    await apiFetch("/api/wecom/config", {
      method: "POST",
      body: JSON.stringify({
        webhookUrl: wcWebhook.value.trim(),
        targetGroup: wcGroup.value.trim(),
        cliEnabled: wcCli.value,
        callbackToken: wcToken.value.trim() || undefined,
        encodingAesKey: wcAesKey.value.trim() || undefined,
        botSecret: wcSecret.value.trim() || undefined
      })
    });
    wecomDrawerOpen.value = false;
    notify("企业微信推送与回调配置已保存");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "保存失败");
  }
}

async function sendTestPush() {
  try {
    const res = await apiFetch<{ receipt: { deliveryMode: string; status: string } }>(
      "/api/wecom/test-push",
      { method: "POST", body: JSON.stringify({}) }
    );
    notify(`测试推送完成：${res.receipt.deliveryMode} (${res.receipt.status})`);
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "推送失败");
  }
}
</script>

<template>
  <div class="view-container">
    <div class="page-header">
      <div>
        <h1 class="page-title">同门协同与企业微信</h1>
        <p class="page-subtitle">
          成员技能图谱智能路由求助、群内 `@Pi-SciLab` 双向指令联调与企微简报推送流
        </p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" type="button" @click="openWeComConfig">
          <Settings2 :size="14" />
          <span>企微通道配置</span>
        </button>
        <button class="btn btn-primary" type="button" @click="helpDrawerOpen = true">
          <LifeBuoy :size="14" />
          <span>找同门帮忙</span>
        </button>
      </div>
    </div>

    <div class="subtab-bar">
      <div class="segmented">
        <button class="segmented-item" :class="{ active: subTab === 'team' }" type="button" @click="subTab = 'team'">
          <Users :size="13" />
          <span>同门技能与求助 ({{ workspace.helpRequests.length }})</span>
        </button>
        <button class="segmented-item" :class="{ active: subTab === 'bot' }" type="button" @click="subTab = 'bot'">
          <Bot :size="13" />
          <span>群内 @机器人 双向联调</span>
        </button>
        <button class="segmented-item" :class="{ active: subTab === 'outbox' }" type="button" @click="subTab = 'outbox'">
          <Terminal :size="13" />
          <span>推送日志 Outbox ({{ workspace.wecomOutbox.length }})</span>
        </button>
      </div>

      <button class="btn btn-secondary btn-sm" type="button" @click="sendTestPush">
        <Send :size="13" />
        <span>发送文献速递测试</span>
      </button>
    </div>

    <!-- Subtab 1: Team Expertise & Help Feed -->
    <div v-if="subTab === 'team'" class="team-grid">
      <section>
        <h2 class="sub-heading">课题组成员技能画像</h2>
        <div class="member-list">
          <article
            v-for="m in workspace.bootstrap?.members || []"
            :key="m.id"
            class="surface-card"
          >
            <div class="member-top">
              <span class="m-avatar">{{ m.avatar }}</span>
              <div>
                <div class="m-name">{{ m.name }}</div>
                <div class="m-role">{{ m.role }}</div>
              </div>
            </div>
            <p class="m-focus">{{ m.researchFocus }}</p>
            <div class="tag-wrap">
              <span v-for="s in m.skills" :key="s" class="tag tag-neutral">{{ s }}</span>
            </div>
          </article>
        </div>
      </section>

      <section>
        <h2 class="sub-heading">协同求助记录</h2>
        <div class="help-feed">
          <article v-for="h in workspace.helpRequests" :key="h.id" class="surface-card">
            <div class="help-head">
              <span class="tag tag-blue">
                {{ memberNameById(h.fromMemberId) }} → @{{ memberNameById(h.targetMemberId) }}
              </span>
              <span class="tag tag-emerald">匹配：{{ h.matchedSkill }}</span>
            </div>
            <h3 class="help-topic">{{ h.topic }}</h3>
            <p class="help-reply">{{ h.agentReply }}</p>
          </article>
        </div>
      </section>
    </div>

    <!-- Subtab 2: Bidirectional @Bot Simulator -->
    <div v-else-if="subTab === 'bot'" class="bot-shell">
      <div class="surface-card">
        <div class="help-head" style="margin-bottom: 10px">
          <strong style="font-size: 14px">群内 @Pi-SciLab 指令联调台</strong>
          <span class="tag tag-blue">
            {{ workspace.wecomStatus?.callbackConfigured ? "已启用 SHA1+AES 加密回调" : "本地联调就绪" }}
          </span>
        </div>
        <p class="m-focus" style="margin-bottom: 12px">
          支持在企业微信群直接 `@机器人` 触发跨库检索、公共知识库查询与同门技能匹配求助。
        </p>

        <div class="preset-row">
          <button class="btn btn-secondary btn-xs" type="button" @click="simInput = '@Pi-SciLab /mode lit sparse attention'">/mode lit</button>
          <button class="btn btn-secondary btn-xs" type="button" @click="simInput = '@Pi-SciLab /kb FlashAttention'">/kb 查踩坑</button>
          <button class="btn btn-secondary btn-xs" type="button" @click="simInput = '@Pi-SciLab /help GRPO 奖励坍塌'">/help 求助</button>
          <button class="btn btn-secondary btn-xs" type="button" @click="simInput = '@Pi-SciLab /sub'">/sub 订阅</button>
          <button class="btn btn-secondary btn-xs" type="button" @click="simInput = '@Pi-SciLab /status'">/status</button>
        </div>

        <form class="sim-form" @submit.prevent="runSimCommand">
          <input v-model="simInput" class="input" type="text" required />
          <button class="btn btn-primary" type="submit" :disabled="simRunning">
            {{ simRunning ? "执行中..." : "发送指令" }}
          </button>
        </form>

        <div v-if="simReplyMd" class="sim-reply-box">
          <div class="sim-reply-title">{{ simReplyTitle }}</div>
          <div class="md-reader">{{ simReplyMd }}</div>
        </div>
      </div>
    </div>

    <!-- Subtab 3: WeCom Outbox Stream -->
    <div v-else class="outbox-list">
      <article v-for="msg in workspace.wecomOutbox" :key="msg.id" class="surface-card">
        <div class="help-head" style="margin-bottom: 6px">
          <strong>{{ msg.title }}</strong>
          <span
            class="tag"
            :class="msg.status === 'sent' ? 'tag-emerald' : msg.status === 'failed' ? 'tag-rose' : 'tag-blue'"
          >
            {{ msg.deliveryMode }} · {{ msg.status }}
          </span>
        </div>
        <div class="m-role" style="margin-bottom: 8px">
          目标群：{{ msg.recipient }} · {{ new Date(msg.createdAt).toLocaleString() }}
        </div>
        <pre class="mono-box">{{ msg.markdownBody }}</pre>
      </article>
    </div>

    <!-- Ask Help Drawer -->
    <SlideDrawer
      :open="helpDrawerOpen"
      title="向课题组同门求助 (#41)"
      subtitle="系统将先检索公共踩坑库，再按同门技能标签自动匹配最合适人选并发送企微卡片"
      @close="helpDrawerOpen = false"
    >
      <form class="form-stack" @submit.prevent="submitHelp">
        <label class="field">
          <span class="field-label">卡点或报错主题</span>
          <input
            v-model="helpTopic"
            class="input"
            type="text"
            placeholder="如：vLLM 推理显存泄漏 或 GRPO 奖励函数坍塌"
            required
          />
        </label>
        <label class="field">
          <span class="field-label">上下文与已尝试排查步骤</span>
          <textarea
            v-model="helpContext"
            class="textarea"
            rows="5"
            placeholder="简述报错日志、RTX 3090 显存占用与已尝试的修复方案..."
            required
          />
        </label>
        <div style="display: flex; justify-content: flex-end; gap: 8px">
          <button class="btn btn-ghost" type="button" @click="helpDrawerOpen = false">取消</button>
          <button class="btn btn-primary" type="submit" :disabled="sendingHelp">匹配同门并推送</button>
        </div>
      </form>
    </SlideDrawer>

    <!-- WeCom Config Drawer -->
    <SlideDrawer
      :open="wecomDrawerOpen"
      title="企业微信推送与回调配置"
      subtitle="支持官方 @wecom/cli、群机器人 Webhook 与加密回调 /api/wecom/callback"
      width="500px"
      @close="wecomDrawerOpen = false"
    >
      <form class="form-stack" @submit.prevent="saveWeComConfig">
        <label class="field">
          <span class="field-label">群机器人 Webhook URL</span>
          <input
            v-model="wcWebhook"
            class="input"
            type="url"
            placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."
          />
        </label>
        <div class="form-grid-2">
          <label class="field">
            <span class="field-label">目标群组名称</span>
            <input v-model="wcGroup" class="input" type="text" />
          </label>
          <label class="check-row" style="align-self: end; padding-bottom: 8px">
            <input v-model="wcCli" type="checkbox" />
            <span>优先调用官方 @wecom/cli</span>
          </label>
        </div>
        <div style="height: 1px; background: var(--border-subtle)" />
        <div class="field-label">双向加密回调参数（回调路径：<code>/api/wecom/callback</code>）</div>
        <div class="form-grid-2">
          <label class="field">
            <span class="field-label">Callback Token</span>
            <input v-model="wcToken" class="input" type="password" placeholder="留空保持不变" />
          </label>
          <label class="field">
            <span class="field-label">EncodingAESKey</span>
            <input v-model="wcAesKey" class="input" type="password" placeholder="43 位 Base64" />
          </label>
        </div>
        <label class="field">
          <span class="field-label">Bot Bridge Secret（可选）</span>
          <input v-model="wcSecret" class="input" type="password" placeholder="用于 X-SciLab-Bot-Secret" />
        </label>
        <div style="display: flex; justify-content: flex-end; gap: 8px">
          <button class="btn btn-ghost" type="button" @click="wecomDrawerOpen = false">取消</button>
          <button class="btn btn-primary" type="submit">保存配置</button>
        </div>
      </form>
    </SlideDrawer>
  </div>
</template>

<style scoped>
.subtab-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}

.sub-heading {
  margin: 0 0 12px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink-secondary);
}

.team-grid {
  display: grid;
  grid-template-columns: 1fr 1.1fr;
  gap: 20px;
}

.member-list,
.help-feed,
.outbox-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.surface-card {
  padding: 15px 17px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
}

.member-top {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.m-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--bg-subtle);
  color: var(--ink-primary);
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.m-name {
  font-size: 13.5px;
  font-weight: 600;
}

.m-role {
  font-size: 12px;
  color: var(--ink-tertiary);
}

.m-focus {
  margin: 0 0 10px;
  font-size: 12.5px;
  color: var(--ink-secondary);
}

.tag-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.help-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.help-topic {
  margin: 8px 0 4px;
  font-size: 14px;
  font-weight: 600;
}

.help-reply {
  margin: 0;
  font-size: 12.5px;
  color: var(--ink-secondary);
}

.bot-shell {
  max-width: 780px;
}

.preset-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}

.sim-form {
  display: flex;
  gap: 8px;
}

.sim-reply-box {
  margin-top: 14px;
  padding: 14px 16px;
  border-radius: var(--radius-sm);
  background: var(--bg-sidebar);
  border: 1px solid var(--border-subtle);
}

.sim-reply-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--accent);
  margin-bottom: 8px;
}

@media (max-width: 900px) {
  .team-grid {
    grid-template-columns: 1fr;
  }
}
</style>
