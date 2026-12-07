<script setup lang="ts">
import { ref, watch } from "vue";
import { KeyRound, LogOut, ShieldCheck, UserPlus, X } from "lucide-vue-next";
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

const oldPwd = ref("");
const newPwd = ref("");

watch(
  () => workspace.authModalOpen,
  (open) => {
    if (open) {
      mode.value = "login";
      password.value = workspace.bootstrap?.defaultPasscodeHint || "";
      oldPwd.value = "";
      newPwd.value = "";
    }
  }
);

function close() {
  workspace.authModalOpen = false;
  workspace.authModalAfterLogin = null;
}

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
  notify("已退出登录，返回课题组公共空间");
  await refreshWorkspace();
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="workspace.authModalOpen" class="modal-backdrop" @click.self="close">
        <div class="modal-surface" role="dialog" aria-modal="true">
          <header class="modal-head">
            <div class="modal-head-title">
              <ShieldCheck :size="17" class="accent-icon" />
              <h3>{{ workspace.authenticated ? "成员账号与安全" : "课题组成员认证" }}</h3>
            </div>
            <button class="icon-btn" type="button" @click="close">
              <X :size="16" />
            </button>
          </header>

          <!-- Authenticated Account Panel -->
          <div v-if="workspace.authenticated && workspace.authMember" class="modal-content">
            <div class="profile-summary">
              <span class="profile-avatar">{{ workspace.authMember.avatar }}</span>
              <div>
                <div class="profile-name">
                  {{ workspace.authMember.name }}
                  <span class="tag tag-neutral">{{ workspace.authMember.id }}</span>
                </div>
                <div class="profile-sub">{{ workspace.authMember.role }}</div>
                <div class="profile-sub">{{ workspace.authMember.researchFocus }}</div>
              </div>
            </div>

            <form class="form-stack" @submit.prevent="handleChangePassword">
              <div class="section-caption">
                <KeyRound :size="13" />
                <span>修改个人登录密码</span>
              </div>
              <div class="form-grid-2">
                <label class="field">
                  <span class="field-label">当前密码</span>
                  <input v-model="oldPwd" class="input" type="password" required />
                </label>
                <label class="field">
                  <span class="field-label">新密码</span>
                  <input v-model="newPwd" class="input" type="password" minlength="4" required />
                </label>
              </div>
              <div class="modal-actions">
                <button class="btn btn-secondary" type="button" @click="handleLogout">
                  <LogOut :size="14" />
                  <span>退出登录</span>
                </button>
                <button class="btn btn-primary" type="submit" :disabled="submitting">保存新密码</button>
              </div>
            </form>
          </div>

          <!-- Login / Register Tabs -->
          <div v-else class="modal-content">
            <div class="segmented" style="width: 100%; margin-bottom: 16px">
              <button
                class="segmented-item"
                :class="{ active: mode === 'login' }"
                style="flex: 1"
                type="button"
                @click="mode = 'login'"
              >
                已有账号登录
              </button>
              <button
                class="segmented-item"
                :class="{ active: mode === 'register' }"
                style="flex: 1"
                type="button"
                @click="mode = 'register'"
              >
                <UserPlus :size="13" />
                <span>新成员注册</span>
              </button>
            </div>

            <form v-if="mode === 'login'" class="form-stack" @submit.prevent="handleLogin">
              <p class="auth-hint">
                登录后可解锁受 HttpOnly Session 隔离的个人私密空间。
                <template v-if="workspace.bootstrap?.defaultPasscodeHint">
                  初始口令：<code>{{ workspace.bootstrap.defaultPasscodeHint }}</code>
                </template>
              </p>
              <label class="field">
                <span class="field-label">课题组成员</span>
                <select v-model="memberId" class="select">
                  <option
                    v-for="m in workspace.bootstrap?.members || []"
                    :key="m.id"
                    :value="m.id"
                  >
                    {{ m.name }}（{{ m.id }} · {{ m.role }}）
                  </option>
                </select>
              </label>
              <label class="field">
                <span class="field-label">登录密码</span>
                <input v-model="password" class="input" type="password" placeholder="请输入登录密码" required />
              </label>
              <div class="modal-actions">
                <button class="btn btn-ghost" type="button" @click="close">取消</button>
                <button class="btn btn-primary" type="submit" :disabled="submitting">登录并解锁个人空间</button>
              </div>
            </form>

            <form v-else class="form-stack" @submit.prevent="handleRegister">
              <div class="form-grid-2">
                <label class="field">
                  <span class="field-label">账号 ID（英文）</span>
                  <input v-model="regId" class="input" type="text" placeholder="如 wang" required />
                </label>
                <label class="field">
                  <span class="field-label">姓名</span>
                  <input v-model="regName" class="input" type="text" placeholder="如 王同学" required />
                </label>
              </div>
              <div class="form-grid-2">
                <label class="field">
                  <span class="field-label">年级 / 角色</span>
                  <input v-model="regRole" class="input" type="text" />
                </label>
                <label class="field">
                  <span class="field-label">企业微信 UserID（可选）</span>
                  <input v-model="regWecom" class="input" type="text" placeholder="用于群内 @ 身份映射" />
                </label>
              </div>
              <label class="field">
                <span class="field-label">研究方向</span>
                <input v-model="regFocus" class="input" type="text" />
              </label>
              <label class="field">
                <span class="field-label">擅长技能标签（逗号分隔，用于同门求助路由）</span>
                <input v-model="regSkills" class="input" type="text" placeholder="如 Triton 算子, GRPO, LaTeX" />
              </label>
              <label class="field">
                <span class="field-label">设置密码</span>
                <input v-model="regPassword" class="input" type="password" minlength="4" required />
              </label>
              <div class="modal-actions">
                <button class="btn btn-ghost" type="button" @click="close">取消</button>
                <button class="btn btn-primary" type="submit" :disabled="submitting">注册并登录</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(15, 23, 42, 0.34);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.modal-surface {
  width: 460px;
  max-width: 94vw;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-subtle);
}

.modal-head-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.modal-head-title h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.accent-icon {
  color: var(--accent);
}

.modal-content {
  padding: 20px;
}

.auth-hint {
  margin: 0;
  font-size: 12.5px;
  color: var(--ink-tertiary);
  line-height: 1.55;
}

.profile-summary {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px;
  margin-bottom: 18px;
  border-radius: var(--radius-md);
  background: var(--bg-sidebar);
  border: 1px solid var(--border-subtle);
}

.profile-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--accent);
  color: #ffffff;
  font-size: 16px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.profile-name {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14.5px;
  font-weight: 600;
}

.profile-sub {
  font-size: 12px;
  color: var(--ink-tertiary);
  margin-top: 2px;
}

.section-caption {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-secondary);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
</style>
