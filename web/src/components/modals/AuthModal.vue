<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { X } from "lucide-vue-next";
import { apiFetch } from "../../services/api";
import { notify, refreshWorkspace, workspace } from "../../stores/workspace";
import type { LabMember } from "../../types/scilab";

const mode = ref<"login" | "register">("login");
const memberId = ref("chen");
const password = ref("");
const submitting = ref(false);

const regId = ref("");
const regName = ref("");
const regRole = ref("研一 · 软件工程");
const regFocus = ref("Code Agent, Long-Context");
const regSkills = ref("");
const regWecom = ref("");
const regPassword = ref("");

const pwdOpen = ref(false);
const oldPwd = ref("");
const newPwd = ref("");

watch(
  () => workspace.authModalOpen,
  (open) => {
    if (open) {
      mode.value = "login";
      password.value = workspace.bootstrap?.defaultPasscodeHint || "";
      pwdOpen.value = false;
      oldPwd.value = "";
      newPwd.value = "";
    }
  }
);

function close() {
  workspace.authModalOpen = false;
  workspace.authModalAfterLogin = null;
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && workspace.authModalOpen) close();
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onUnmounted(() => window.removeEventListener("keydown", onKeydown));

async function handleLogin() {
  submitting.value = true;
  try {
    const res = await apiFetch<{ member: LabMember }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ memberId: memberId.value, password: password.value })
    });
    workspace.authenticated = true;
    workspace.authMember = res.member;
    workspace.memberId = res.member.id;
    const cb = workspace.authModalAfterLogin;
    close();
    notify(`已登录为 ${res.member.name}`);
    if (cb) cb();
    else await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "登录失败");
  } finally {
    submitting.value = false;
  }
}

async function handleRegister() {
  submitting.value = true;
  try {
    const res = await apiFetch<{ member: LabMember }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        id: regId.value,
        name: regName.value,
        role: regRole.value,
        researchFocus: regFocus.value,
        wecomUserId: regWecom.value,
        skills: regSkills.value
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean),
        password: regPassword.value
      })
    });
    workspace.authenticated = true;
    workspace.authMember = res.member;
    workspace.memberId = res.member.id;
    const cb = workspace.authModalAfterLogin;
    close();
    notify(`欢迎 ${res.member.name} 加入课题组`);
    if (cb) cb();
    else await refreshWorkspace();
  } catch (err) {
    notify(err instanceof Error ? err.message : "注册失败");
  } finally {
    submitting.value = false;
  }
}

async function handleChangePassword() {
  submitting.value = true;
  try {
    await apiFetch("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ oldPassword: oldPwd.value, newPassword: newPwd.value })
    });
    notify("密码已更新");
    close();
  } catch (err) {
    notify(err instanceof Error ? err.message : "修改失败");
  } finally {
    submitting.value = false;
  }
}

async function handleLogout() {
  await apiFetch("/api/auth/logout", { method: "POST", body: JSON.stringify({}) });
  workspace.authenticated = false;
  workspace.authMember = null;
  workspace.space = "lab";
  close();
  notify("已退出登录");
  await refreshWorkspace();
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="workspace.authModalOpen" class="backdrop" @click.self="close">
        <div class="sheet" role="dialog" aria-modal="true">
          <button class="icon-btn close" type="button" aria-label="关闭" @click="close">
            <X :size="16" :stroke-width="1.6" />
          </button>

          <!-- Account -->
          <template v-if="workspace.authenticated && workspace.authMember">
            <div class="profile">
              <span class="q-avatar lg">{{ workspace.authMember.avatar }}</span>
              <div>
                <h2 class="name">{{ workspace.authMember.name }}</h2>
                <p class="sub">{{ workspace.authMember.role }}</p>
              </div>
            </div>

            <form v-if="pwdOpen" class="stack" @submit.prevent="handleChangePassword">
              <input v-model="oldPwd" class="field-input" type="password" placeholder="当前密码" required />
              <input v-model="newPwd" class="field-input" type="password" placeholder="新密码" minlength="4" required />
              <button class="btn btn-primary wide" type="submit" :disabled="submitting">保存新密码</button>
            </form>

            <div class="links">
              <button v-if="!pwdOpen" class="q-text-btn" type="button" @click="pwdOpen = true">修改密码</button>
              <button class="q-text-btn" type="button" @click="handleLogout">退出登录</button>
            </div>
          </template>

          <!-- Login -->
          <template v-else-if="mode === 'login'">
            <h2 class="heading">登录</h2>
            <form class="stack" @submit.prevent="handleLogin">
              <select v-model="memberId" class="field-input">
                <option v-for="m in workspace.bootstrap?.members || []" :key="m.id" :value="m.id">
                  {{ m.name }}
                </option>
              </select>
              <input v-model="password" class="field-input" type="password" placeholder="密码" required />
              <button class="btn btn-primary wide" type="submit" :disabled="submitting">
                {{ submitting ? "登录中…" : "登录" }}
              </button>
            </form>
            <div class="links">
              <span v-if="workspace.bootstrap?.defaultPasscodeHint" class="hint">
                初始口令 {{ workspace.bootstrap.defaultPasscodeHint }}
              </span>
              <button class="q-text-btn" type="button" @click="mode = 'register'">新成员注册</button>
            </div>
          </template>

          <!-- Register -->
          <template v-else>
            <h2 class="heading">加入课题组</h2>
            <form class="stack" @submit.prevent="handleRegister">
              <div class="pair">
                <input v-model="regName" class="field-input" type="text" placeholder="姓名" required />
                <input v-model="regId" class="field-input" type="text" placeholder="账号（英文）" required />
              </div>
              <input v-model="regRole" class="field-input" type="text" placeholder="年级" />
              <input v-model="regFocus" class="field-input" type="text" placeholder="研究方向" />
              <input v-model="regSkills" class="field-input" type="text" placeholder="擅长（逗号分隔）" />
              <input v-model="regWecom" class="field-input" type="text" placeholder="企业微信 ID（可选）" />
              <input
                v-model="regPassword"
                class="field-input"
                type="password"
                placeholder="设置密码"
                minlength="4"
                required
              />
              <button class="btn btn-primary wide" type="submit" :disabled="submitting">
                {{ submitting ? "注册中…" : "注册并登录" }}
              </button>
            </form>
            <div class="links">
              <button class="q-text-btn" type="button" @click="mode = 'login'">已有账号，去登录</button>
            </div>
          </template>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(24, 24, 27, 0.18);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.sheet {
  position: relative;
  width: 380px;
  max-width: 94vw;
  padding: 36px 32px 24px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  box-shadow: var(--shadow-lg);
}

.close {
  position: absolute;
  top: 14px;
  right: 14px;
}

.heading {
  margin: 0 0 24px;
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.016em;
  color: var(--ink-primary);
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.field-input {
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--bg-surface);
  font-size: 14px;
  color: var(--ink-primary);
  outline: none;
  transition: border-color 140ms var(--ease-out), box-shadow 140ms var(--ease-out);
}

.field-input:focus {
  border-color: var(--border-strong);
  box-shadow: 0 0 0 4px rgba(24, 24, 27, 0.035);
}

.field-input::placeholder {
  color: var(--ink-muted);
}

.wide {
  width: 100%;
  height: 40px;
  margin-top: 6px;
  justify-content: center;
}

.links {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 16px;
}

.links > .q-text-btn:only-child {
  margin-left: auto;
}

.hint {
  font-size: 12.5px;
  color: var(--ink-muted);
}

.profile {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 24px;
}

.name {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--ink-primary);
}

.sub {
  margin: 3px 0 0;
  font-size: 13px;
  color: var(--ink-tertiary);
}
</style>
