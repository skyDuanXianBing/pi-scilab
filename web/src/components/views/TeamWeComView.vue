<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { ArrowUp, ChevronRight, Settings2 } from "lucide-vue-next";
import SlideDrawer from "../SlideDrawer.vue";
import MarkdownView from "../MarkdownView.vue";
import { apiFetch } from "../../services/api";
import { memberNameById, notify, refreshWorkspace, workspace } from "../../stores/workspace";
import type { HelpRequestRecord, LabMember, WeComOutboxRecord } from "../../types/scilab";
import { relativeTime } from "../../utils/format";

type Tab = "help" | "members" | "bot" | "outbox";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "help", label: "求助" },
  { id: "members", label: "成员" },
  { id: "bot", label: "群机器人" },
  { id: "outbox", label: "推送记录" }
];

const tab = ref<Tab>("help");
const members = computed(() => workspace.bootstrap?.members || []);

function avatarOf(id: string): string {
  return members.value.find((m) => m.id === id)?.avatar || memberNameById(id).slice(0, 1);
}

function stripEmoji(s: string): string {
  return s.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, "");
}

/* ---------------- Help requests ---------------- */

const helps = computed(() =>
  [...workspace.helpRequests].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
);
const openHelp = ref<HelpRequestRecord | null>(null);

const askOpen = ref(false);
const asking = ref(false);
const askTopicInput = ref<HTMLInputElement | null>(null);
const askTopic = ref("");
const askContext = ref("");

function openAsk() {
  askTopic.value = "";
  askContext.value = "";
  askOpen.value = true;
  void nextTick(() => askTopicInput.value?.focus());
}

async function submitAsk() {
  if (!askTopic.value.trim() || asking.value) return;
  asking.value = true;
  try {
    const res = await apiFetch<{ matchedMember?: { name: string } }>("/api/team/ask-help", {
      method: "POST",
      body: JSON.stringify({
        fromMemberId: workspace.memberId,
        topic: askTopic.value.trim(),
        contextSummary: askContext.value.trim()
      })
    });
    askOpen.value = false;
    notify(`已转给 ${res.matchedMember?.name || "同门"}`);
    tab.value = "help";
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "提交失败");
  } finally {
    asking.value = false;
  }
}

/* ---------------- Members ---------------- */

const openMember = ref<LabMember | null>(null);

/* ---------------- Bot ---------------- */

const BOT_PRESETS = [
  { label: "/mode lit", text: "/mode lit sparse attention" },
  { label: "/kb", text: "/kb FlashAttention" },
  { label: "/help", text: "/help GRPO 奖励坍塌" },
  { label: "/sub", text: "/sub" },
  { label: "/status", text: "/status" }
];

const botInput = ref("/mode lit repository-level code agent");
const botRunning = ref(false);
const botReply = ref<{ command: string; title: string; markdown: string } | null>(null);

const status = computed(() => workspace.wecomStatus);
const connected = computed(() => status.value && status.value.activeMode !== "local_preview");

async function sendBot() {
  if (!botInput.value.trim() || botRunning.value) return;
  botRunning.value = true;
  try {
    const res = await apiFetch<{ record: { command: string }; replyTitle: string; replyMarkdown: string }>(
      "/api/wecom/inbound",
      {
        method: "POST",
        body: JSON.stringify({ text: `@Pi-SciLab ${botInput.value.trim()}`, source: "simulator", pushReply: true })
      }
    );
    botReply.value = {
      command: res.record.command,
      title: stripEmoji(res.replyTitle),
      markdown: res.replyMarkdown
    };
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "执行失败");
  } finally {
    botRunning.value = false;
  }
}

/* ---------------- Outbox ---------------- */

const STATUS_LABELS: Record<string, string> = {
  sent: "已送达",
  failed: "失败",
  simulated: "预览",
  queued: "排队中"
};

const MODE_LABELS: Record<string, string> = {
  local_preview: "本地预览",
  webhook: "群机器人",
  cli: "企业微信 CLI"
};

function statusDot(s: string): string {
  if (s === "sent") return "ok";
  if (s === "failed") return "bad";
  return "";
}

const outbox = computed(() =>
  [...workspace.wecomOutbox].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
);
const openMsg = ref<WeComOutboxRecord | null>(null);

async function sendTest() {
  try {
    const res = await apiFetch<{ receipt: { deliveryMode: string; status: string } }>("/api/wecom/test-push", {
      method: "POST",
      body: JSON.stringify({})
    });
    notify(`测试推送：${STATUS_LABELS[res.receipt.status] || res.receipt.status}`);
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "推送失败");
  }
}

/* ---------------- WeCom config ---------------- */

const configOpen = ref(false);
const advancedOpen = ref(false);
const cfg = ref({ webhook: "", group: "", cli: false, token: "", aesKey: "", secret: "" });

const savedCfg = computed(() => (workspace.wecomConfig || {}) as Record<string, unknown>);

function openConfig() {
  const c = savedCfg.value;
  cfg.value = {
    webhook: String(c.webhookUrl || ""),
    group: String(c.targetGroup || "AI算法实验室组会群"),
    cli: Boolean(c.cliEnabled),
    token: "",
    aesKey: "",
    secret: ""
  };
  advancedOpen.value = false;
  configOpen.value = true;
}

function maskedHint(hasKey: string, maskKey: string): string {
  return savedCfg.value[hasKey] ? `已配置 ${String(savedCfg.value[maskKey] || "")}`.trim() : "未配置";
}

async function saveConfig() {
  try {
    await apiFetch("/api/wecom/config", {
      method: "POST",
      body: JSON.stringify({
        webhookUrl: cfg.value.webhook.trim(),
        targetGroup: cfg.value.group.trim(),
        cliEnabled: cfg.value.cli,
        callbackToken: cfg.value.token.trim() || undefined,
        encodingAesKey: cfg.value.aesKey.trim() || undefined,
        botSecret: cfg.value.secret.trim() || undefined
      })
    });
    configOpen.value = false;
    notify("已保存");
    await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "保存失败");
  }
}
</script>

<template>
  <div class="view-container">
    <div class="page-header">
      <h1 class="page-title">同门协作</h1>
      <div class="header-actions">
        <button class="icon-btn" type="button" title="企业微信" @click="openConfig">
          <Settings2 :size="16" :stroke-width="1.6" />
        </button>
        <button class="btn btn-primary btn-sm" type="button" @click="openAsk">求助</button>
      </div>
    </div>

    <div class="q-toolbar">
      <div class="q-tabs" role="tablist">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          role="tab"
          :class="{ active: tab === t.id }"
          @click="tab = t.id"
        >
          {{ t.label }}
        </button>
      </div>
      <div v-if="tab === 'outbox'" class="q-toolbar-end">
        <button class="q-text-btn" type="button" @click="sendTest">发送测试</button>
      </div>
    </div>

    <!-- Help -->
    <section v-if="tab === 'help'">
      <div
        v-for="h in helps"
        :key="h.id"
        class="q-row"
        role="button"
        tabindex="0"
        @click="openHelp = h"
        @keydown.enter="openHelp = h"
      >
        <span class="q-row-title">{{ h.topic }}</span>
        <span class="pair">
          <span class="q-avatar" :title="memberNameById(h.fromMemberId)">{{ avatarOf(h.fromMemberId) }}</span>
          <ChevronRight :size="12" :stroke-width="1.8" class="q-row-icon" />
          <span class="q-avatar" :title="memberNameById(h.targetMemberId)">{{ avatarOf(h.targetMemberId) }}</span>
        </span>
        <span class="q-row-meta time">{{ relativeTime(h.createdAt) }}</span>
      </div>
      <div v-if="!helps.length" class="q-empty"><p>还没有求助</p></div>
    </section>

    <!-- Members -->
    <section v-else-if="tab === 'members'">
      <div
        v-for="m in members"
        :key="m.id"
        class="q-row"
        role="button"
        tabindex="0"
        @click="openMember = m"
        @keydown.enter="openMember = m"
      >
        <span class="q-avatar">{{ m.avatar }}</span>
        <span class="member-name">{{ m.name }}</span>
        <span class="q-row-title member-focus">{{ m.researchFocus }}</span>
        <span class="q-row-meta">{{ m.role.split("·")[0].trim() }}</span>
      </div>
    </section>

    <!-- Bot -->
    <section v-else-if="tab === 'bot'" class="bot">
      <p class="bot-status">
        <span class="q-dot" :class="connected ? 'ok' : ''" />
        <span>{{ connected ? "已连接" : "本地预览" }}</span>
        <span v-if="status?.targetGroup" class="bot-group">{{ status.targetGroup }}</span>
      </p>

      <form class="composer" @submit.prevent="sendBot">
        <span class="mention">@Pi-SciLab</span>
        <input v-model="botInput" type="text" placeholder="输入指令" />
        <button class="send" type="submit" :disabled="botRunning || !botInput.trim()" aria-label="发送">
          <span v-if="botRunning" class="spinner" />
          <ArrowUp v-else :size="16" :stroke-width="2.2" />
        </button>
      </form>

      <div class="presets">
        <button v-for="p in BOT_PRESETS" :key="p.label" class="q-text-btn mono" type="button" @click="botInput = p.text">
          {{ p.label }}
        </button>
      </div>

      <article v-if="botReply" class="reply">
        <p class="reply-meta">
          <code>{{ botReply.command }}</code> · {{ botReply.title }}
        </p>
        <MarkdownView :source="botReply.markdown" />
      </article>
    </section>

    <!-- Outbox -->
    <section v-else>
      <div
        v-for="msg in outbox"
        :key="msg.id"
        class="q-row"
        role="button"
        tabindex="0"
        @click="openMsg = msg"
        @keydown.enter="openMsg = msg"
      >
        <span class="q-dot" :class="statusDot(msg.status)" :title="STATUS_LABELS[msg.status] || msg.status" />
        <span class="q-row-title">{{ stripEmoji(msg.title) }}</span>
        <span class="q-row-meta">{{ msg.recipient }}</span>
        <span class="q-row-meta time">{{ relativeTime(msg.createdAt) }}</span>
      </div>
      <div v-if="!outbox.length" class="q-empty"><p>还没有推送</p></div>
    </section>

    <!-- Help detail -->
    <SlideDrawer :open="Boolean(openHelp)" width="580px" @close="openHelp = null">
      <template #header>
        <span v-if="openHelp" class="q-crumb">求助 · {{ openHelp.status === "answered" ? "已回复" : "处理中" }}</span>
      </template>
      <article v-if="openHelp">
        <h2 class="q-title">{{ openHelp.topic }}</h2>
        <dl class="q-props">
          <dt>发起</dt>
          <dd class="text who">
            <span class="q-avatar">{{ avatarOf(openHelp.fromMemberId) }}</span>
            {{ memberNameById(openHelp.fromMemberId) }}
          </dd>
          <dt>转给</dt>
          <dd class="text who">
            <span class="q-avatar">{{ avatarOf(openHelp.targetMemberId) }}</span>
            {{ memberNameById(openHelp.targetMemberId) }}
          </dd>
          <dt>匹配技能</dt>
          <dd class="text">{{ openHelp.matchedSkill }}</dd>
        </dl>
        <section v-if="openHelp.contextSummary" class="q-section">
          <h3>背景</h3>
          <p class="q-prose">{{ openHelp.contextSummary }}</p>
        </section>
        <section v-if="openHelp.agentReply" class="q-section">
          <h3>回复</h3>
          <MarkdownView :source="openHelp.agentReply" />
        </section>
      </article>
    </SlideDrawer>

    <!-- Member detail -->
    <SlideDrawer :open="Boolean(openMember)" width="520px" @close="openMember = null">
      <template #header>
        <span class="q-crumb">成员</span>
      </template>
      <article v-if="openMember">
        <div class="profile">
          <span class="q-avatar lg">{{ openMember.avatar }}</span>
          <div>
            <h2 class="q-title">{{ openMember.name }}</h2>
            <p class="profile-role">{{ openMember.role }}</p>
          </div>
        </div>
        <dl class="q-props top flush">
          <dt>方向</dt>
          <dd class="text">{{ openMember.researchFocus }}</dd>
          <dt>擅长</dt>
          <dd class="text">
            <ul class="skills">
              <li v-for="s in openMember.skills" :key="s">{{ s }}</li>
            </ul>
          </dd>
        </dl>
      </article>
    </SlideDrawer>

    <!-- Outbox detail -->
    <SlideDrawer :open="Boolean(openMsg)" width="620px" @close="openMsg = null">
      <template #header>
        <span v-if="openMsg" class="q-crumb">
          <span class="q-dot" :class="statusDot(openMsg.status)" />
          {{ STATUS_LABELS[openMsg.status] || openMsg.status }} · {{ MODE_LABELS[openMsg.deliveryMode] || openMsg.deliveryMode }}
        </span>
      </template>
      <article v-if="openMsg">
        <h2 class="q-title">{{ stripEmoji(openMsg.title) }}</h2>
        <p class="profile-role">{{ openMsg.recipient }} · {{ relativeTime(openMsg.createdAt) }}</p>
        <MarkdownView class="msg-body" :source="openMsg.markdownBody" />
      </article>
    </SlideDrawer>

    <!-- Ask -->
    <SlideDrawer :open="askOpen" width="560px" @close="askOpen = false">
      <template #header>
        <span class="q-crumb">求助</span>
      </template>
      <div @keydown.meta.enter="submitAsk" @keydown.ctrl.enter="submitAsk">
        <input
          ref="askTopicInput"
          v-model="askTopic"
          class="q-title-input"
          type="text"
          placeholder="遇到了什么问题？"
        />
        <textarea
          v-model="askContext"
          class="q-body-input ask-body"
          rows="8"
          placeholder="补充报错信息和已经尝试过的办法"
        />
      </div>
      <template #footer>
        <button class="btn btn-ghost btn-sm" type="button" @click="askOpen = false">取消</button>
        <button class="btn btn-primary btn-sm" type="button" :disabled="!askTopic.trim() || asking" @click="submitAsk">
          {{ asking ? "匹配中…" : "发送" }}
        </button>
      </template>
    </SlideDrawer>

    <!-- WeCom config -->
    <SlideDrawer :open="configOpen" width="540px" @close="configOpen = false">
      <template #header>
        <span class="q-crumb">企业微信</span>
      </template>
      <div>
        <dl class="q-props flush">
          <dt>Webhook</dt>
          <dd>
            <input v-model="cfg.webhook" class="q-prop-input mono" type="url" placeholder="粘贴群机器人地址" />
          </dd>
          <dt>群名称</dt>
          <dd>
            <input v-model="cfg.group" class="q-prop-input" type="text" />
          </dd>
          <dt>官方 CLI</dt>
          <dd>
            <button
              class="q-switch"
              :class="{ on: cfg.cli }"
              type="button"
              role="switch"
              :aria-checked="cfg.cli"
              @click="cfg.cli = !cfg.cli"
            />
          </dd>
        </dl>

        <div class="q-section adv">
          <button class="q-text-btn adv-toggle" type="button" @click="advancedOpen = !advancedOpen">
            <ChevronRight :size="13" :stroke-width="1.8" :class="{ rot: advancedOpen }" />
            群内 @ 回调
          </button>
          <dl v-if="advancedOpen" class="q-props flush">
            <dt>Token</dt>
            <dd>
              <input
                v-model="cfg.token"
                class="q-prop-input mono"
                type="password"
                :placeholder="maskedHint('hasCallbackToken', 'callbackTokenMasked')"
              />
            </dd>
            <dt>AES Key</dt>
            <dd>
              <input
                v-model="cfg.aesKey"
                class="q-prop-input mono"
                type="password"
                :placeholder="maskedHint('hasEncodingAesKey', 'encodingAesKeyMasked')"
              />
            </dd>
            <dt>Secret</dt>
            <dd>
              <input
                v-model="cfg.secret"
                class="q-prop-input mono"
                type="password"
                :placeholder="maskedHint('hasBotSecret', 'botSecretMasked')"
              />
            </dd>
          </dl>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-ghost btn-sm" type="button" @click="configOpen = false">取消</button>
        <button class="btn btn-primary btn-sm" type="button" @click="saveConfig">保存</button>
      </template>
    </SlideDrawer>
  </div>
</template>

<style scoped>
.pair {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.time {
  width: 72px;
  text-align: right;
}

.member-name {
  width: 72px;
  flex-shrink: 0;
  font-size: 14px;
  color: var(--ink-primary);
}

.member-focus {
  font-size: 13px;
  color: var(--ink-tertiary);
}

.who {
  display: flex;
  align-items: center;
  gap: 8px;
}

.profile {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 28px;
}

.profile-role {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--ink-tertiary);
}

.skills {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.msg-body {
  margin-top: 28px;
  padding-top: 28px;
  border-top: 1px solid var(--border-subtle);
}

.ask-body {
  margin-top: 20px;
}

/* ---------- Bot ---------- */
.bot {
  max-width: 760px;
}

.bot-status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  font-size: 13px;
  color: var(--ink-secondary);
}

.bot-group {
  color: var(--ink-muted);
}

.bot-group::before {
  content: "·";
  margin-right: 8px;
}

.composer {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 52px;
  padding: 0 10px 0 18px;
  border: 1px solid var(--border-subtle);
  border-radius: 26px;
  background: var(--bg-surface);
  box-shadow: var(--shadow-xs);
  transition: border-color 140ms var(--ease-out), box-shadow 140ms var(--ease-out);
}

.composer:focus-within {
  border-color: var(--border-strong);
  box-shadow: 0 0 0 4px rgba(24, 24, 27, 0.035);
}

.mention {
  flex-shrink: 0;
  font-size: 14px;
  color: var(--ink-tertiary);
}

.composer input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: 14.5px;
  color: var(--ink-primary);
}

.send {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border: none;
  border-radius: 50%;
  background: var(--ink-primary);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.send:disabled {
  opacity: 0.3;
  cursor: default;
}

.spinner {
  width: 13px;
  height: 13px;
  border: 1.8px solid rgba(255, 255, 255, 0.35);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.presets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 10px;
  padding-left: 10px;
}

.presets .mono {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--ink-tertiary);
}

.reply {
  margin-top: 36px;
}

.reply-meta {
  margin: 0 0 14px;
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

.reply-meta code {
  font-family: var(--font-mono);
}

/* ---------- Config ---------- */
.adv {
  margin-top: 20px;
  padding-top: 16px;
}

.adv-toggle {
  margin-left: -8px;
  margin-bottom: 4px;
  color: var(--ink-tertiary);
}

.adv-toggle svg {
  transition: transform 140ms var(--ease-out);
}

.adv-toggle .rot {
  transform: rotate(90deg);
}

@media (max-width: 900px) {
  .member-focus,
  .time {
    display: none;
  }
}
</style>
