import { demoApiFetch } from "./demo-adapter.js";

const STAGES = [
  { id: "lit_review", label: "📚 文献调研" },
  { id: "ideation", label: "💡 创新点脑暴" },
  { id: "experiment", label: "🧪 单卡 3090 验证" },
  { id: "writing", label: "✍️ Story 与写作" },
  { id: "review", label: "🛡️ 审稿与投稿" }
];

const CATEGORY_LABELS = {
  synthesis_survey: "深度综述 (#8)",
  lit_card: "文献精读卡 (#12)",
  idea_note: "创新点草稿 (#15)",
  exp_log: "实验与踩坑 (#26)",
  paper_draft: "论文骨架 (#32)",
  skill_doc: "团队技能"
};

const state = {
  space: "lab",
  memberId: "chen",
  authenticated: false,
  authMember: null,
  staticDemoMode: location.hostname.endsWith("github.io"),
  activeTab: "kanban",
  paperFilter: "all",
  bootstrap: null,
  papers: [],
  liveResults: [],
  subscriptions: [],
  selectedPaperIds: new Set(["seed_tpami_2025_sparse", "seed_tse_2025_repograph", "seed_tosem_2024_repair", "seed_iclr_2025_mamba"]),
  synthesisResult: null,
  kbEntries: [],
  kanbanTasks: [],
  collabData: null,
  wecomData: null
};

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 3200);
}

async function api(path, options = {}) {
  if (state.staticDemoMode) {
    return demoApiFetch(path, options);
  }
  try {
    const res = await fetch(path, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      if (path.startsWith("/api/bootstrap")) {
        state.staticDemoMode = true;
        return demoApiFetch(path, options);
      }
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
    }
    if (!res.ok) {
      const err = new Error(data?.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.authRequired = Boolean(data?.authRequired);
      throw err;
    }
    return data;
  } catch (err) {
    if (path.startsWith("/api/bootstrap") && err instanceof TypeError) {
      state.staticDemoMode = true;
      return demoApiFetch(path, options);
    }
    throw err;
  }
}

function qParams(extra = {}) {
  const p = new URLSearchParams({
    memberId: state.memberId,
    space: state.space,
    ...extra
  });
  return p.toString();
}

function openModal(title, htmlContent) {
  $("modalTitle").textContent = title;
  $("modalBody").innerHTML = htmlContent;
  $("modalOverlay").classList.remove("hidden");
}

function closeModal() {
  $("modalOverlay").classList.add("hidden");
}

async function refreshAll() {
  await loadBootstrap();
  if (state.space === "personal" && !state.authenticated) {
    state.space = "lab";
    await loadBootstrap();
  }
  await Promise.all([
    loadKanban(),
    loadPapers(),
    loadSubscriptions(),
    loadKB(),
    loadCollaboration(),
    loadWeCom()
  ]);
  renderTrayChips();
}

async function loadBootstrap() {
  const data = await api(`/api/bootstrap?${qParams()}`);
  state.bootstrap = data;
  state.authenticated = Boolean(data.authenticated);
  state.authMember = data.authMember || null;
  if (state.authMember) {
    state.memberId = state.authMember.id;
  }

  const authBtn = $("authAccountBtn");
  if (authBtn) {
    if (state.authenticated && state.authMember) {
      authBtn.textContent = `👤 ${state.authMember.name} · 账号`;
      authBtn.classList.add("btn-primary");
      authBtn.classList.remove("btn-secondary");
    } else {
      authBtn.textContent = "🔐 登录成员账号";
      authBtn.classList.remove("btn-primary");
      authBtn.classList.add("btn-secondary");
    }
  }

  const pi = data.piStatus;
  const llm = data.llmConfig;
  const pdfEng = data.pdfEngines;
  $("piStatusLabel").textContent = pi.activeLlmReady
    ? `Pi 1.8 在线 · ${pi.configuredProvider}/${pi.configuredModel}`
    : `Pi 1.8 就绪 (离线引擎) · ${pi.extensions.length} 扩展 / ${pi.skills.length} Skills`;

  const settingsBtn = $("llmSettingsBtn");
  if (settingsBtn && llm) {
    settingsBtn.textContent = pi.activeLlmReady
      ? `⚙️ ${llm.provider}/${llm.model.slice(0, 14)}`
      : `⚙️ 配置模型 & PDF`;
  }

  const pdfBadge = $("pdfEngineBadge");
  if (pdfBadge && pdfEng) {
    pdfBadge.textContent = `引擎: ${pdfEng.recommended}`;
  }

  $("badgeKanban").textContent = data.counts.kanbanTasks;
  $("badgePapers").textContent = data.counts.papers;
  $("badgeKb").textContent = data.counts.kbEntries;
  $("badgeHelp").textContent = data.counts.helpRequests;

  $("spacePersonalBtn").classList.toggle("active", state.space === "personal");
  $("spaceLabBtn").classList.toggle("active", state.space === "lab");

  const memberName = state.authMember?.name || "未登录访客";
  $("spaceBannerText").innerHTML =
    state.space === "lab"
      ? `🌐 当前处于 <strong>课题组公共空间（Lab Commons）</strong>：${
          state.authenticated
            ? `已登录为 <strong>${esc(memberName)}</strong>，展示全组推荐文献、共享综述与公共看板。`
            : `当前为公共只读浏览模式，点击右上角「🔐 登录成员账号」可进入受保护的个人私密空间。`
        }`
      : `🔒 当前处于 <strong>${esc(memberName)} 的受保护个人空间（Personal）</strong>：经 HttpOnly Session 鉴权隔离，仅本人可见，可随时一键推荐至公共空间。`;

  $("spaceMetricsSummary").textContent =
    `文献:${data.counts.papers}(闭源:${data.counts.closedPapers}/已解析PDF:${data.counts.parsedPdfPapers || 0}) · 知识库:${data.counts.kbEntries} · 订阅:${data.counts.subscriptions}`;

  $("kbProviderInfo").textContent = `当前存储引擎: ${data.kbProviderName}（已接口化，未来可无痛替换）`;
}

// ---------- TAB 1: KANBAN ----------
async function loadKanban() {
  const data = await api(`/api/kanban?${qParams()}`);
  state.kanbanTasks = data.tasks;
  renderKanban();
}

function renderKanban() {
  const board = $("kanbanBoard");
  board.innerHTML = STAGES.map((stage, sIdx) => {
    const colTasks = state.kanbanTasks.filter((t) => t.stage === stage.id);
    const nextStage = STAGES[sIdx + 1]?.id;
    return `
      <div class="kanban-col">
        <div class="kanban-col-head">
          <span class="kanban-col-title">${esc(stage.label)}</span>
          <span class="tab-badge">${colTasks.length}</span>
        </div>
        <div class="kanban-cards">
          ${
            colTasks.length === 0
              ? `<p class="muted-small">暂无卡片</p>`
              : colTasks
                  .map((t) => {
                    const owner = state.bootstrap?.members.find((m) => m.id === t.ownerId)?.name || t.ownerId;
                    return `
                      <article class="kanban-card">
                        <div class="kanban-card-meta">
                          <span class="badge ${t.visibility === "lab_public" ? "badge-public" : "badge-private"}">
                            ${t.visibility === "lab_public" ? "🌐 组会公开" : "🔒 个人私密"}
                          </span>
                          <span class="badge badge-ccfa">${esc(t.priority)} · ${esc(owner)}</span>
                        </div>
                        <div class="kanban-card-title">${esc(t.title)}</div>
                        <p class="kanban-card-summary">${esc(t.summary)}</p>
                        ${t.metricsBadge ? `<div><span class="mini-tag">${esc(t.metricsBadge)}</span></div>` : ""}
                        <div class="kanban-card-actions">
                          ${
                            t.visibility === "private"
                              ? `<button class="btn btn-secondary btn-sm" data-promote-task="${esc(t.id)}">推荐公开</button>`
                              : `<span class="muted-small">已共享</span>`
                          }
                          ${
                            nextStage
                              ? `<button class="btn btn-secondary btn-sm" data-move-task="${esc(t.id)}" data-next-stage="${esc(nextStage)}">推进 →</button>`
                              : `<span class="badge badge-open">终态</span>`
                          }
                        </div>
                      </article>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>
    `;
  }).join("");

  board.querySelectorAll("[data-move-task]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await api(`/api/kanban/${encodeURIComponent(btn.dataset.moveTask)}`, {
        method: "PATCH",
        body: JSON.stringify({ stage: btn.dataset.nextStage })
      });
      showToast("已推进科研任务阶段");
      await refreshAll();
    });
  });

  board.querySelectorAll("[data-promote-task]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await api(`/api/kanban/${encodeURIComponent(btn.dataset.promoteTask)}`, {
        method: "PATCH",
        body: JSON.stringify({ visibility: "lab_public" })
      });
      showToast("已将该科研卡片公开到课题组看板");
      await refreshAll();
    });
  });
}

// ---------- TAB 2: LITERATURE RADAR ----------
async function loadPapers() {
  const closedOnly = state.paperFilter === "closed" ? "1" : "0";
  const tier = state.paperFilter === "CCF-A" ? "CCF-A" : "all";
  const data = await api(`/api/papers?${qParams({ closedOnly, tier })}`);
  let list = data.papers;
  if (state.paperFilter === "code") {
    list = list.filter((p) => Boolean(p.codeUrl));
  }
  state.papers = list;
  renderSavedPapers();
}

function renderPaperCardHtml(p, isLive = false) {
  const inTray = state.selectedPaperIds.has(p.id);
  const parsedFulltext = Boolean(p.fulltextKbId || (p.extractedResults && p.extractedResults.length > 0));
  const accessBadge = parsedFulltext
    ? `<span class="badge badge-open">📄 PDF全文已解析 (${esc(p.pdfParseEngine || "pymupdf")})</span>`
    : p.isClosedAccess
      ? `<span class="badge badge-closed">闭源期刊 · 元数据+摘要</span>`
      : `<span class="badge badge-open">开源全文 OA</span>`;
  const ccfBadge = `<span class="badge badge-ccfa">${esc(p.ccfTier)}</span>`;
  const visBadge =
    p.visibility === "lab_public"
      ? `<span class="badge badge-public">🌐 组会推荐</span>`
      : `<span class="badge badge-private">🔒 个人空间</span>`;

  const quantPreview =
    p.extractedResults && p.extractedResults.length > 0
      ? `<div class="paper-quant-box">
          <strong>📊 PDF 实测数值 (${p.extractedResults.length} 项)：</strong>
          ${p.extractedResults
            .slice(0, 3)
            .map(
              (r) =>
                `<div>• ${esc(r.dataset)} · ${esc(r.metric)} = <strong>${esc(r.value)}</strong> <span class="muted-small">(${esc(r.source)})</span></div>`
            )
            .join("")}
         </div>`
      : "";

  return `
    <article class="paper-card" data-paper-id="${esc(p.id)}">
      <div class="paper-card-top">
        <div class="paper-badges">${ccfBadge}${accessBadge}${isLive ? "" : visBadge}</div>
        <span class="score-box" title="来源:${p.valueBreakdown?.venueScore} 引文:${p.valueBreakdown?.citationVelocityScore} 代码:${p.valueBreakdown?.codeScore}">价值 ${p.valueScore}/100</span>
      </div>
      <div class="paper-title">${esc(p.title)}</div>
      <div class="paper-meta">${esc(p.year)} · ${esc(p.venue)} · 被引 ${p.citationCount}${p.codeUrl ? " · 含 GitHub 代码" : ""}</div>
      <p class="paper-abstract">${esc(p.abstract)}</p>
      ${quantPreview}
      <div class="paper-tags-row">
        ${(p.methodTags || []).map((t) => `<span class="mini-tag">方法: ${esc(t)}</span>`).join("")}
        ${(p.datasets || []).map((d) => `<span class="mini-tag">数据集: ${esc(d)}</span>`).join("")}
      </div>
      ${p.recommendReason ? `<div class="paper-recommend-note">💬 推荐语：${esc(p.recommendReason)}</div>` : ""}
      <div class="paper-actions">
        ${
          isLive
            ? `<button class="btn btn-primary btn-sm" data-save-live="${esc(p.id)}">存入个人空间</button>
               <button class="btn btn-secondary btn-sm" data-save-lab-live="${esc(p.id)}">存入并推荐课题组</button>`
            : `<button class="btn ${inTray ? "btn-primary" : "btn-secondary"} btn-sm" data-toggle-tray="${esc(p.id)}">
                 ${inTray ? "✓ 已在整理篮" : "+ 加入深度整理"}
               </button>
               <button class="btn btn-secondary btn-sm" data-related-paper="${esc(p.id)}">关联脉络 (#2,#5)</button>
               ${
                 p.extractedResults && p.extractedResults.length > 0
                   ? `<button class="btn btn-secondary btn-sm" data-view-quant="${esc(p.id)}">📊 实测表</button>`
                   : ""
               }
               ${
                 p.visibility === "private"
                   ? `<button class="btn btn-secondary btn-sm" data-recommend-paper="${esc(p.id)}">推荐到课题组</button>`
                   : ""
               }`
        }
        ${p.pdfUrl ? `<a class="btn btn-secondary btn-sm" href="${esc(p.pdfUrl)}" target="_blank" rel="noopener">原文链接 ↗</a>` : ""}
      </div>
    </article>
  `;
}

function renderSavedPapers() {
  const container = $("savedPapersList");
  $("savedPapersHeading").textContent =
    state.space === "lab" ? `课题组推荐文献广场 (${state.papers.length})` : `我的个人文献收藏 (${state.papers.length})`;

  // Sync PDF attach paper dropdown
  const attachSel = $("pdfAttachPaperSelect");
  if (attachSel) {
    const prev = attachSel.value;
    attachSel.innerHTML =
      `<option value="">自动创建新文献记录（或选择关联已有闭源论文）</option>` +
      state.papers
        .map(
          (p) =>
            `<option value="${esc(p.id)}">[${esc(p.ccfTier)}] ${esc(p.title.slice(0, 42))}${
              p.title.length > 42 ? "..." : ""
            }</option>`
        )
        .join("");
    if (prev && state.papers.some((p) => p.id === prev)) {
      attachSel.value = prev;
    }
  }

  if (state.papers.length === 0) {
    container.innerHTML = `<p class="muted-small">当前空间暂无符合筛选条件的文献，请使用上方实时检索或上传闭源 PDF。</p>`;
    return;
  }
  container.innerHTML = state.papers.map((p) => renderPaperCardHtml(p, false)).join("");
  bindSavedPaperActions(container);
}

function bindSavedPaperActions(container) {
  container.querySelectorAll("[data-view-quant]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = state.papers.find((x) => x.id === btn.dataset.viewQuant);
      if (!p || !p.extractedResults?.length) return;
      const rowsHtml = p.extractedResults
        .map(
          (r) =>
            `<tr><td>${esc(r.dataset)}</td><td>${esc(r.metric)}</td><td><strong>${esc(r.value)}</strong></td><td>${esc(r.baseline)}</td><td>${esc(r.source)}</td></tr>`
        )
        .join("");
      openModal(
        `📊 PDF 实测数值矩阵：${p.title.slice(0, 48)}`,
        `
          <p class="muted-small" style="margin-bottom:10px;">解析引擎：<code>${esc(p.pdfParseEngine || "pymupdf")}</code> · 归档知识库 ID：<code>${esc(p.fulltextKbId || "-")}</code></p>
          <div class="matrix-table-wrap">
            <table class="matrix-table">
              <thead><tr><th>数据集</th><th>指标</th><th>实测值</th><th>对比 Baseline</th><th>出处</th></tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `
      );
    });
  });

  container.querySelectorAll("[data-toggle-tray]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.toggleTray;
      if (state.selectedPaperIds.has(id)) state.selectedPaperIds.delete(id);
      else state.selectedPaperIds.add(id);
      renderTrayChips();
      renderSavedPapers();
    });
  });

  container.querySelectorAll("[data-recommend-paper]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.recommendPaper;
      await api(`/api/papers/${encodeURIComponent(id)}/recommend`, {
        method: "POST",
        body: JSON.stringify({
          memberId: state.memberId,
          reason: "对当前研究方向很有启发，推荐大家精读！",
          pushWecom: true
        })
      });
      showToast("已推荐到课题组广场并发送企微提醒");
      await refreshAll();
    });
  });

  container.querySelectorAll("[data-related-paper]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.relatedPaper;
      openModal("论文关联与技术演进脉络 (#2, #5)", `<p class="muted-small">正在调用 OpenAlex 引文图谱与本地语义网络分析关联论文...</p>`);
      try {
        const data = await api(`/api/papers/${encodeURIComponent(id)}/related`);
        const html = `
          <p style="margin-bottom:12px;"><strong>种子论文：</strong>${esc(data.seed.title)} (${esc(data.seed.venue)}, ${data.seed.year})</p>
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${
              data.related.length === 0
                ? `<p class="muted-small">暂未匹配到关联论文。</p>`
                : data.related
                    .map(
                      (r) => `
                  <div class="sub-item">
                    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                      <span class="badge badge-info">${esc(r.relationType)} · 相似度 ${r.similarityScore}%</span>
                      <span class="badge badge-ccfa">${esc(r.paper.ccfTier)} · ${r.paper.year}</span>
                    </div>
                    <div class="sub-title">${esc(r.paper.title)}</div>
                    <div class="paper-meta">${esc(r.paper.venue)} · ${r.paper.isClosedAccess ? "闭源期刊" : "开源"}</div>
                  </div>
                `
                    )
                    .join("")
            }
          </div>
        `;
        openModal("论文关联与技术演进脉络 (#2, #5)", html);
      } catch (err) {
        openModal("加载失败", `<p>${esc(err.message)}</p>`);
      }
    });
  });
}

function renderLiveResults() {
  const box = $("liveResultsContainer");
  if (state.liveResults.length === 0) {
    box.classList.add("hidden");
    return;
  }
  box.classList.remove("hidden");
  box.innerHTML = state.liveResults.map((p) => renderPaperCardHtml(p, true)).join("");

  box.querySelectorAll("[data-save-live]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const paper = state.liveResults.find((x) => x.id === btn.dataset.saveLive);
      if (!paper) return;
      await api("/api/papers/save", {
        method: "POST",
        body: JSON.stringify({ paper, memberId: state.memberId, visibility: "private" })
      });
      state.selectedPaperIds.add(paper.id);
      showToast("已存入个人空间并加入深度整理篮");
      await refreshAll();
    });
  });

  box.querySelectorAll("[data-save-lab-live]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const paper = state.liveResults.find((x) => x.id === btn.dataset.saveLabLive);
      if (!paper) return;
      await api("/api/papers/save", {
        method: "POST",
        body: JSON.stringify({
          paper,
          memberId: state.memberId,
          visibility: "lab_public",
          reason: "实时检索发现高价值论文，推荐至课题组广场"
        })
      });
      state.selectedPaperIds.add(paper.id);
      showToast("已存入并推荐至课题组广场");
      await refreshAll();
    });
  });
}

// ---------- SUBSCRIPTIONS ----------
async function loadSubscriptions() {
  const data = await api(`/api/subscriptions?${qParams()}`);
  state.subscriptions = data.subscriptions;
  const el = $("subscriptionsList");
  el.innerHTML =
    data.subscriptions.length === 0
      ? `<p class="muted-small">暂无订阅，请在下方添加。</p>`
      : data.subscriptions
          .map(
            (s) => `
          <div class="sub-item">
            <div class="sub-title">${esc(s.name)}</div>
            <div class="sub-meta">词: ${esc(s.query)}</div>
            <div class="sub-meta">Cron: ${esc(s.cronExpr)} · 最低 ${esc(s.minTier)} · ${s.includeClosedJournals ? "含闭源" : "仅开源"}</div>
            <div class="muted-small">上次巡检新增: ${s.lastNewCount} 篇</div>
            <button class="btn btn-primary btn-sm" data-run-sub="${esc(s.id)}">⚡ 立即巡检并推送企微</button>
          </div>
        `
          )
          .join("");

  el.querySelectorAll("[data-run-sub]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.textContent = "巡检抓取中...";
      try {
        const res = await api(`/api/subscriptions/${encodeURIComponent(btn.dataset.runSub)}/run`, {
          method: "POST",
          body: JSON.stringify({ pushWecom: true })
        });
        showToast(`巡检完成！抓取 ${res.papers.length} 篇（新增 ${res.newCount} 篇），已推送企微`);
        await refreshAll();
      } catch (err) {
        showToast(`巡检失败: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = "⚡ 立即巡检并推送企微";
      }
    });
  });
}

// ---------- TAB 3: DEEP SYNTHESIS ----------
function renderTrayChips() {
  $("trayCount").textContent = state.selectedPaperIds.size;
  const tray = $("selectedTrayChips");
  const allKnown = [...state.papers, ...state.liveResults];
  const ids = Array.from(state.selectedPaperIds);
  if (ids.length === 0) {
    tray.innerHTML = `<span class="muted-small">整理篮为空，请到「文献雷达」勾选论文加入。</span>`;
    return;
  }
  tray.innerHTML = ids
    .map((id) => {
      const p = allKnown.find((x) => x.id === id);
      const label = p ? p.title.slice(0, 36) + (p.title.length > 36 ? "..." : "") : id;
      return `<span class="tray-chip">${esc(label)} <button type="button" data-remove-tray="${esc(id)}">×</button></span>`;
    })
    .join("");

  tray.querySelectorAll("[data-remove-tray]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedPaperIds.delete(btn.dataset.removeTray);
      renderTrayChips();
      renderSavedPapers();
    });
  });
}

function renderSynthesisResult(res) {
  const area = $("synthesisResultArea");
  if (!res) {
    area.innerHTML = `<div class="result-card"><p class="muted-small">点击上方「一键生成深度整理报告」，即可自动生成方法分类、学术演进时间线与 Dataset × Metric × Baseline 对比矩阵，并归档为 Markdown 文件。</p></div>`;
    return;
  }

  area.innerHTML = `
    <div class="result-card">
      <div class="panel-toolbar compact">
        <div>
          <h3>✅ 已生成并归档：${esc(res.kbEntry.title)}</h3>
          <div class="kb-md-path">Markdown 知识库落盘路径：${esc(res.kbEntry.mdFilePath)} · 引擎：${esc(res.engineMode)}</div>
        </div>
        <span class="badge ${res.kbEntry.visibility === "lab_public" ? "badge-public" : "badge-private"}">
          ${res.kbEntry.visibility === "lab_public" ? "🌐 已共享至课题组公共库" : "🔒 已存个人知识库"}
        </span>
      </div>
    </div>

    <div class="result-card">
      <h3>📊 数据集 × 评测指标 × Baseline 对比矩阵 (#10)</h3>
      <div class="matrix-table-wrap">
        <table class="matrix-table">
          <thead>
            <tr>
              <th>论文</th>
              <th>年份</th>
              <th>来源 / 评级</th>
              <th>访问属性</th>
              <th>核心方法</th>
              <th>数据集</th>
              <th>指标</th>
              <th>PDF 实测数值</th>
              <th>代码状态</th>
              <th>Baseline 定位</th>
            </tr>
          </thead>
          <tbody>
            ${res.matrix
              .map(
                (r) => `
              <tr>
                <td><strong>${esc(r.paperShort)}</strong></td>
                <td>${r.year}</td>
                <td>${esc(r.venue)}<br/><span class="badge badge-ccfa">${esc(r.ccfTier)}</span></td>
                <td><span class="badge ${r.fulltextParsed ? "badge-open" : r.accessLabel.includes("闭源") ? "badge-closed" : "badge-open"}">${esc(r.accessLabel)}</span></td>
                <td>${esc(r.methodTags.join(", "))}</td>
                <td>${esc(r.datasets.join(", "))}</td>
                <td>${esc(r.metrics.join(", "))}</td>
                <td>${
                  r.quantitativeHighlights && r.quantitativeHighlights.length > 0
                    ? r.quantitativeHighlights.map((h) => `<div style="font-size:11.5px;color:#059669;">• ${esc(h)}</div>`).join("")
                    : `<span class="muted-small">待上传PDF</span>`
                }</td>
                <td>${esc(r.codeStatus)}</td>
                <td>${esc(r.baselineRole)}</td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="result-card">
      <h3>🧭 方法流派分类 (#7)</h3>
      <div class="taxonomy-grid">
        ${res.taxonomy
          .map(
            (c) => `
          <div class="taxonomy-box">
            <h4>${esc(c.paradigm)} (${c.paperCount} 篇)</h4>
            <p class="muted-small" style="margin:6px 0;">${esc(c.coreMechanismSummary.replace(/\*\*/g, ""))}</p>
            <ul style="padding-left:18px;margin:0;font-size:12px;">
              ${c.papers.map((p) => `<li>[${p.year}] ${esc(p.title.slice(0, 48))}...</li>`).join("")}
            </ul>
          </div>
        `
          )
          .join("")}
      </div>
    </div>

    <div class="result-card">
      <h3>⏳ 学术进展演进时间线 (#9) & 创新启发 (#8, #15)</h3>
      ${res.timeline
        .map(
          (t) => `
        <div style="margin-bottom:12px;">
          <h4>${t.year}</h4>
          <ul style="margin:4px 0 0;padding-left:20px;font-size:13px;">
            ${t.milestones
              .map(
                (m) =>
                  `<li style="margin-bottom:4px;"><strong>${esc(m.title)}</strong> (${esc(m.venue)} · ${esc(m.ccfTier)}) — ${esc(m.keyShift)}</li>`
              )
              .join("")}
          </ul>
        </div>
      `
        )
        .join("")}
      <hr style="border:none;border-top:1px solid var(--border-hairline);margin:12px 0;" />
      <ul style="margin:0;padding-left:20px;font-size:13px;color:var(--accent);">
        ${res.gapsAndIdeas.map((g) => `<li style="margin-bottom:4px;">${esc(g)}</li>`).join("")}
      </ul>
    </div>
  `;
}

// ---------- TAB 4: KB & SKILLS ----------
async function loadKB() {
  const q = $("kbSearchInput").value.trim();
  const cat = $("kbCategoryFilter").value;
  const data = await api(`/api/kb?${qParams({ q, category: cat })}`);
  state.kbEntries = data.entries;

  const list = $("kbEntriesList");
  list.innerHTML =
    data.entries.length === 0
      ? `<p class="muted-small">当前空间暂无匹配的笔记条目。</p>`
      : data.entries
          .map(
            (e) => `
          <article class="kb-card">
            <div class="kb-card-head">
              <div>
                <span class="badge ${e.visibility === "lab_public" ? "badge-public" : "badge-private"}">
                  ${e.visibility === "lab_public" ? "🌐 课题组共享" : "🔒 个人私密"}
                </span>
                <span class="badge badge-ccfa">${esc(CATEGORY_LABELS[e.category] || e.category)}</span>
              </div>
              <div class="btn-row">
                <button class="btn btn-secondary btn-sm" data-view-kb="${esc(e.id)}">阅读全文</button>
                ${
                  e.visibility === "private"
                    ? `<button class="btn btn-primary btn-sm" data-promote-kb="${esc(e.id)}">推荐到课题组库</button>`
                    : ""
                }
              </div>
            </div>
            <h4>${esc(e.title)}</h4>
            <div class="kb-md-path">MD 文件: ${esc(e.mdFilePath)}</div>
            <div class="kb-preview">${esc(e.contentMd)}</div>
            <div class="paper-tags-row">
              ${e.tags.map((t) => `<span class="mini-tag">#${esc(t)}</span>`).join("")}
            </div>
          </article>
        `
          )
          .join("");

  list.querySelectorAll("[data-view-kb]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entry = state.kbEntries.find((x) => x.id === btn.dataset.viewKb);
      if (!entry) return;
      openModal(entry.title, `<div class="kb-md-path" style="margin-bottom:8px;">${esc(entry.mdFilePath)}</div><pre class="md-full-pre">${esc(entry.contentMd)}</pre>`);
    });
  });

  list.querySelectorAll("[data-promote-kb]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await api(`/api/kb/${encodeURIComponent(btn.dataset.promoteKb)}/promote`, {
        method: "POST",
        body: JSON.stringify({ ownerId: state.memberId, targetVisibility: "lab_public" })
      });
      showToast("已将该笔记晋升至课题组公共空间，Markdown 文件已自动同步迁移");
      await refreshAll();
    });
  });

  // Render Pi Skills
  const skills = state.bootstrap?.piStatus?.skills || [];
  $("skillsList").innerHTML = skills
    .map(
      (s) => `
      <div class="skill-item">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>/skill:${esc(s.name)}</strong>
          <button class="btn btn-secondary btn-sm" data-view-skill="${esc(s.name)}">查看 SOP</button>
        </div>
        <div class="muted-small">${esc(s.description)}</div>
      </div>
    `
    )
    .join("");

  $("skillsList").querySelectorAll("[data-view-skill]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = skills.find((x) => x.name === btn.dataset.viewSkill);
      if (!s) return;
      openModal(`Pi Skill: ${s.name}`, `<div class="kb-md-path" style="margin-bottom:8px;">${esc(s.filePath)}</div><pre class="md-full-pre">${esc(s.fullContent)}</pre>`);
    });
  });
}

// ---------- TAB 5: TEAM COLLABORATION & WECOM ----------
async function loadCollaboration() {
  const data = await api("/api/team/collaboration");
  state.collabData = data;
  $("teamMembersGrid").innerHTML = data.members
    .map(
      (m) => `
      <div class="member-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${esc(m.name)}</strong>
          <span class="muted-small">${esc(m.role)}</span>
        </div>
        <div class="muted-small">方向：${esc(m.researchFocus)}</div>
        <div class="paper-tags-row">
          ${m.skills.map((sk) => `<span class="mini-tag">${esc(sk)}</span>`).join("")}
        </div>
      </div>
    `
    )
    .join("");

  $("helpRequestsList").innerHTML = data.helpRequests
    .map((h) => {
      const from = data.members.find((m) => m.id === h.fromMemberId)?.name || h.fromMemberId;
      const to = data.members.find((m) => m.id === h.targetMemberId)?.name || h.targetMemberId;
      return `
        <div class="help-card">
          <div style="display:flex;justify-content:space-between;gap:8px;">
            <span class="badge badge-info">${esc(from)} → @${esc(to)}</span>
            <span class="badge badge-ccfa">匹配技能: ${esc(h.matchedSkill)}</span>
          </div>
          <strong>${esc(h.topic)}</strong>
          <div class="muted-small">${esc(h.agentReply)}</div>
        </div>
      `;
    })
    .join("");
}

async function loadWeCom() {
  const data = await api("/api/wecom/outbox");
  state.wecomData = data;
  const st = data.status;
  const modeLabel =
    st.activeMode === "wecom_cli"
      ? "@wecom/cli 已激活"
      : st.activeMode === "webhook"
        ? "Webhook 实时推送"
        : "本地预览总线 (待填 Webhook/CLI)";
  $("wecomModeBadge").textContent = modeLabel;
  const cbBadge = $("wecomCallbackBadge");
  if (cbBadge) {
    cbBadge.textContent = st.callbackConfigured ? "真实加密回调已就绪" : "支持 /mode lit (模拟就绪)";
  }
  $("wecomWebhookInput").value = data.config.webhookUrl || "";
  $("wecomGroupInput").value = data.config.targetGroup || "AI算法实验室组会群";
  $("wecomCliChk").checked = Boolean(data.config.cliEnabled);

  $("wecomOutboxList").innerHTML = data.outbox
    .map(
      (msg) => `
      <div class="outbox-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong>${esc(msg.title)}</strong>
          <span class="badge ${msg.status === "sent" ? "badge-open" : msg.status === "failed" ? "badge-closed" : "badge-info"}">
            ${esc(msg.deliveryMode)} · ${esc(msg.status)}
          </span>
        </div>
        <div class="muted-small">目标：${esc(msg.recipient)} · ${new Date(msg.createdAt).toLocaleString()}</div>
        <pre class="md-full-pre" style="margin-top:4px;">${esc(msg.markdownBody)}</pre>
      </div>
    `
    )
    .join("");
}

// ---------- EVENT LISTENERS ----------
function initListeners() {
  // Space Switcher (enforces real authentication before entering Personal Space)
  $("spacePersonalBtn").addEventListener("click", async () => {
    if (!state.authenticated) {
      showToast("请先登录课题组成员账号，再进入受保护的个人私密空间");
      openAuthModal(() => {
        state.space = "personal";
        refreshAll();
      });
      return;
    }
    const prev = state.space;
    state.space = "personal";
    try {
      await refreshAll();
    } catch (err) {
      state.space = prev;
      showToast(`切换失败: ${err.message}`);
    }
  });
  $("spaceLabBtn").addEventListener("click", async () => {
    const prev = state.space;
    state.space = "lab";
    try {
      await refreshAll();
    } catch (err) {
      state.space = prev;
      showToast(`切换失败: ${err.message}`);
    }
  });

  // Member Account Auth Modal
  $("authAccountBtn")?.addEventListener("click", () => openAuthModal());

  // Navigation Tabs
  document.querySelectorAll(".nav-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.activeTab = tab.dataset.tab;
      document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t === tab));
      document.querySelectorAll(".tab-panel").forEach((p) => {
        p.classList.toggle("active", p.id === `tab-${state.activeTab}`);
      });
    });
  });

  $("synthesisTrayBtn").addEventListener("click", () => {
    document.querySelector('.nav-tab[data-tab="synthesis"]').click();
  });

  // Pi Runtime Inspector Modal
  $("piStatusBtn").addEventListener("click", () => {
    const pi = state.bootstrap?.piStatus;
    if (!pi) return;
    const html = `
      <p style="margin-bottom:10px;"><strong>SDK 版本：</strong>${esc(pi.piPackageVersion)}</p>
      <p style="margin-bottom:10px;"><strong>模型连接状态：</strong>${
        pi.hasAvailableModels ? `已就绪 (${esc(pi.availableModelIds.join(", "))})` : "离线确定性模式（未配置模型密钥时核心文献/矩阵/知识库功能全可用）"
      }</p>
      <h4>已挂载 Extensions (.pi/extensions/)</h4>
      <ul>
        ${pi.extensions
          .map(
            (e) =>
              `<li><strong>${esc(e.name)}</strong> — Tools: <code>${esc(e.tools.join(", "))}</code>${
                e.commands.length ? ` | Commands: <code>/${esc(e.commands.join(", /"))}</code>` : ""
              }</li>`
          )
          .join("")}
      </ul>
      <h4>Pi 阶段模态工具收敛 (/mode)</h4>
      <ul>
        ${pi.modes.map((m) => `<li><strong>${esc(m.label)}</strong>：${esc(m.description)}</li>`).join("")}
      </ul>
    `;
    openModal("Pi 1.8 智能体内核挂载状态", html);
  });

  $("modalCloseBtn").addEventListener("click", closeModal);
  $("modalOverlay").addEventListener("click", (e) => {
    if (e.target === $("modalOverlay")) closeModal();
  });

  // New Kanban Task Modal
  $("openNewTaskBtn").addEventListener("click", () => {
    openModal(
      "新建科研任务卡片",
      `
        <form id="modalTaskForm" class="stacked-form">
          <input id="mTaskTitle" class="input-text" type="text" placeholder="任务标题（如：复现 RepoGraph-Agent）" required />
          <div class="form-row-2">
            <select id="mTaskStage" class="input-select">
              ${STAGES.map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join("")}
            </select>
            <select id="mTaskVis" class="input-select">
              <option value="private">🔒 仅个人空间可见</option>
              <option value="lab_public">🌐 公开到课题组看板</option>
            </select>
          </div>
          <textarea id="mTaskSummary" class="input-textarea" rows="3" placeholder="当前进展或下一步计划..."></textarea>
          <button class="btn btn-primary" type="submit">保存卡片</button>
        </form>
      `
    );
    $("modalTaskForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      await api("/api/kanban", {
        method: "POST",
        body: JSON.stringify({
          title: $("mTaskTitle").value,
          stage: $("mTaskStage").value,
          visibility: $("mTaskVis").value,
          summary: $("mTaskSummary").value,
          ownerId: state.memberId
        })
      });
      closeModal();
      showToast("科研看板卡片已创建");
      await refreshAll();
    });
  });

  // Live Literature Search
  $("liveSearchForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const query = $("liveSearchInput").value.trim();
    if (!query) return;
    $("liveSearchBtn").disabled = true;
    $("liveSearchStatus").textContent = "正在实时检索 OpenAlex（含闭源期刊元数据）与 arXiv...";
    try {
      const data = await api("/api/papers/search-live", {
        method: "POST",
        body: JSON.stringify({
          query,
          includeClosedJournals: $("includeClosedChk").checked,
          includeArxiv: true,
          limit: 6,
          memberId: state.memberId
        })
      });
      state.liveResults = data.papers;
      $("liveSearchStatus").textContent =
        `实时召回 ${data.papers.length} 篇文献（OpenAlex: ${data.sources.openalexCount}, Crossref闭源期刊: ${data.sources.crossrefCount || 0}, arXiv: ${data.sources.arxivCount}）`;
      renderLiveResults();
    } catch (err) {
      $("liveSearchStatus").textContent = `检索提示: ${err.message}`;
    } finally {
      $("liveSearchBtn").disabled = false;
    }
  });

  // Saved Papers Filter Pills
  document.querySelectorAll(".filter-pill").forEach((pill) => {
    pill.addEventListener("click", async () => {
      state.paperFilter = pill.dataset.filter;
      document.querySelectorAll(".filter-pill").forEach((p) => p.classList.toggle("active", p === pill));
      await loadPapers();
    });
  });

  // Create Subscription
  $("newSubForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        name: $("subNameInput").value,
        query: $("subQueryInput").value,
        minTier: $("subTierSelect").value,
        cronExpr: $("subCronSelect").value,
        includeClosedJournals: $("subClosedChk").checked,
        wecomPush: $("subWecomChk").checked,
        ownerId: state.memberId,
        visibility: state.space === "lab" ? "lab_public" : "private"
      })
    });
    $("subNameInput").value = "";
    $("subQueryInput").value = "";
    showToast("新小方向订阅已创建");
    await refreshAll();
  });

  // Deep Synthesis Form
  $("synthesisForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.selectedPaperIds.size === 0) {
      showToast("请先至少勾选 1 篇论文");
      return;
    }
    const btn = $("runSynthesisBtn");
    btn.disabled = true;
    btn.textContent = "正在生成方法分类与对比矩阵...";
    try {
      const res = await api("/api/synthesis/generate", {
        method: "POST",
        body: JSON.stringify({
          paperIds: Array.from(state.selectedPaperIds),
          title: $("synthTitleInput").value,
          focusTopic: $("synthTopicInput").value,
          memberId: state.memberId,
          publishToLab: $("synthPublishChk").checked,
          pushWecom: $("synthWecomChk").checked
        })
      });
      state.synthesisResult = res;
      renderSynthesisResult(res);
      showToast("深度整理完成，已写入自建 Markdown 知识库");
      await refreshAll();
    } catch (err) {
      showToast(`生成失败: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = "🧬 一键生成深度整理报告";
    }
  });

  // KB Search & Create
  $("kbSearchBtn").addEventListener("click", loadKB);
  $("kbCategoryFilter").addEventListener("change", loadKB);
  $("openNewKbBtn").addEventListener("click", () => {
    openModal(
      "新建知识库笔记",
      `
        <form id="modalKbForm" class="stacked-form">
          <input id="mKbTitle" class="input-text" type="text" placeholder="笔记标题" required />
          <div class="form-row-2">
            <select id="mKbCat" class="input-select">
              <option value="lit_card">文献精读卡</option>
              <option value="idea_note">创新点草稿</option>
              <option value="exp_log">3090 实验记录</option>
              <option value="paper_draft">论文故事骨架</option>
            </select>
            <select id="mKbVis" class="input-select">
              <option value="private">🔒 存入个人空间</option>
              <option value="lab_public">🌐 公开到课题组共享库</option>
            </select>
          </div>
          <input id="mKbTags" class="input-text" type="text" placeholder="标签，逗号分隔（如：GRPO, 消融实验）" />
          <textarea id="mKbBody" class="input-textarea" rows="6" placeholder="支持 Markdown 格式..." required></textarea>
          <button class="btn btn-primary" type="submit">保存到本地 SQLite + Markdown</button>
        </form>
      `
    );
    $("modalKbForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      await api("/api/kb", {
        method: "POST",
        body: JSON.stringify({
          title: $("mKbTitle").value,
          category: $("mKbCat").value,
          visibility: $("mKbVis").value,
          tags: $("mKbTags").value
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean),
          contentMd: $("mKbBody").value,
          ownerId: state.memberId
        })
      });
      closeModal();
      showToast("笔记已保存并同步写出 .md 文件");
      await refreshAll();
    });
  });

  // Subagent Workbench
  $("subagentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const out = $("subagentOutputBox");
    out.classList.remove("hidden");
    out.textContent = "正在启动隔离的 Pi Subagent 会话进行评审...";
    const res = await api("/api/subagent/run", {
      method: "POST",
      body: JSON.stringify({
        role: $("subagentRoleSelect").value,
        task: $("subagentTaskInput").value
      })
    });
    out.textContent = `[Role: ${res.role} | Mode: ${res.mode}]\n\n${res.output}`;
  });

  // Ask Teammate Help (#41)
  $("askHelpForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await api("/api/team/ask-help", {
      method: "POST",
      body: JSON.stringify({
        fromMemberId: state.memberId,
        topic: $("helpTopicInput").value,
        contextSummary: $("helpContextInput").value
      })
    });
    $("helpTopicInput").value = "";
    $("helpContextInput").value = "";
    showToast(`已匹配【${res.matchedMember?.name || "同门"}】并发送企微协助通知`);
    await refreshAll();
  });

  // WeCom Config, Callback & Bidirectional @Bot Simulator
  $("wecomConfigForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/wecom/config", {
      method: "POST",
      body: JSON.stringify({
        webhookUrl: $("wecomWebhookInput").value,
        targetGroup: $("wecomGroupInput").value,
        cliEnabled: $("wecomCliChk").checked,
        callbackToken: $("wecomCallbackTokenInput")?.value.trim() || undefined,
        encodingAesKey: $("wecomAesKeyInput")?.value.trim() || undefined,
        botSecret: $("wecomBotSecretInput")?.value.trim() || undefined
      })
    });
    showToast("企业微信推送与回调配置已保存");
    await loadWeCom();
  });

  document.querySelectorAll("[data-sim-cmd]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("wecomSimInput").value = btn.dataset.simCmd;
    });
  });

  $("wecomInboundSimForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const out = $("wecomSimOutput");
    const btn = $("wecomSimBtn");
    btn.disabled = true;
    btn.textContent = "执行中...";
    out.classList.remove("hidden");
    out.textContent = "正在路由 @Pi-SciLab 双向指令...";
    try {
      const res = await api("/api/wecom/inbound", {
        method: "POST",
        body: JSON.stringify({
          text: $("wecomSimInput").value,
          source: "simulator",
          pushReply: true
        })
      });
      out.textContent = `[指令: ${res.record.command}] ${res.replyTitle}\n\n${res.replyMarkdown}`;
      showToast(`双向指令 ${res.record.command} 执行完成并已同步 Outbox`);
      await refreshAll();
    } catch (err) {
      out.textContent = `执行失败: ${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = "⚡ 发送指令";
    }
  });

  $("wecomTestPushBtn").addEventListener("click", async () => {
    const res = await api("/api/wecom/test-push", {
      method: "POST",
      body: JSON.stringify({})
    });
    showToast(`企业微信测试推送完成：${res.receipt.deliveryMode} (${res.receipt.status})`);
    await refreshAll();
  });

  // Milestone 1: LLM Provider, OpenAlex Key & PDF Engine Settings Modal
  $("llmSettingsBtn")?.addEventListener("click", openLlmSettingsModal);

  // Milestone 1: Closed-Access PDF Upload & Full-Text Metric Extraction
  $("pdfUploadForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fileInput = $("pdfFileInput");
    const file = fileInput.files?.[0];
    if (!file) {
      showToast("请先选择一份 PDF 论文文件");
      return;
    }
    const btn = $("pdfUploadBtn");
    btn.disabled = true;
    btn.textContent = "解析 PDF 表格与全文中...";
    try {
      const pdfBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("读取本地 PDF 文件失败"));
        reader.readAsDataURL(file);
      });
      const res = await api("/api/papers/parse-pdf", {
        method: "POST",
        body: JSON.stringify({
          fileName: file.name,
          pdfBase64,
          paperId: $("pdfAttachPaperSelect").value || undefined,
          venue: $("pdfVenueInput").value.trim() || undefined,
          memberId: state.memberId,
          visibility: $("pdfVisSelect").value
        })
      });
      state.selectedPaperIds.add(res.paper.id);
      fileInput.value = "";
      showToast(`PDF 全文解析成功 (${res.parseEngine})，抽取 ${res.extractedResults.length} 条定量指标！`);
      openModal(
        `📄 PDF 全文解析完成：${res.paper.title.slice(0, 46)}`,
        `
          <div class="sub-meta" style="margin-bottom:10px;">
            解析引擎：<strong>${esc(res.parseEngine)}</strong> · 页数：${res.pageCount} · 识别表格：${res.tableCount} 张 · 抽取模式：<code>${esc(res.extractionMode)}</code>
          </div>
          <div class="kb-md-path" style="margin-bottom:12px;">已自动归档精读卡：${esc(res.kbEntry.mdFilePath)}</div>
          <h4 style="margin-bottom:6px;">抽取出的精确实验指标 (${res.extractedResults.length} 项)</h4>
          ${
            res.extractedResults.length > 0
              ? `<div class="matrix-table-wrap" style="margin-bottom:12px;">
                   <table class="matrix-table">
                     <thead><tr><th>数据集</th><th>指标</th><th>实测值</th><th>对比 Baseline</th><th>出处</th></tr></thead>
                     <tbody>
                       ${res.extractedResults
                         .map(
                           (r) =>
                             `<tr><td>${esc(r.dataset)}</td><td>${esc(r.metric)}</td><td><strong>${esc(r.value)}</strong></td><td>${esc(r.baseline)}</td><td>${esc(r.source)}</td></tr>`
                         )
                         .join("")}
                     </tbody>
                   </table>
                 </div>`
              : `<p class="muted-small">未识别到标准数值表格，全文 Markdown 已存入知识库。</p>`
          }
          <h4 style="margin-bottom:6px;">Paper-Extractor 研判说明</h4>
          <pre class="md-full-pre" style="max-height:200px;">${esc(res.takeawaysMd)}</pre>
        `
      );
      await refreshAll();
    } catch (err) {
      showToast(`PDF 解析失败: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = "🚀 解析 PDF 并抽取矩阵";
    }
  });

  // Milestone 1: Zotero BibTeX (.bib) Batch Import Modal
  $("openZoteroModalBtn")?.addEventListener("click", () => {
    openModal(
      "📥 导入 Zotero / BetterBibTeX 文献库 (.bib)",
      `
        <form id="zoteroImportForm" class="stacked-form">
          <p class="muted-small">在 Zotero 中右键文献集合 → 导出条目 → 选择 <strong>BibTeX / Better BibTeX</strong>，上传或粘贴 <code>.bib</code> 内容。若包含本机 <code>file = {...pdf}</code> 路径将自动触发全文解析！</p>
          <input id="zotFileInput" class="input-text" type="file" accept=".bib,.txt" />
          <textarea id="zotBibTextarea" class="input-textarea" rows="8" placeholder="@article{zhang2025sparse,\n  title={...},\n  author={...},\n  journal={IEEE Transactions on Software Engineering},\n  year={2025},\n  doi={10.1109/...}\n}" required></textarea>
          <div class="form-row-2">
            <select id="zotVisSelect" class="input-select">
              <option value="private">🔒 存入个人文献库</option>
              <option value="lab_public" selected>🌐 公开到课题组广场</option>
            </select>
            <label class="checkbox-inline">
              <input id="zotAutoPdfChk" type="checkbox" checked />
              <span>自动解析本机附带 PDF</span>
            </label>
          </div>
          <button id="zotSubmitBtn" class="btn btn-primary" type="submit">导入并自动执行 CCF 分级</button>
        </form>
      `
    );

    $("zotFileInput").addEventListener("change", async (ev) => {
      const f = ev.target.files?.[0];
      if (!f) return;
      $("zotBibTextarea").value = await f.text();
    });

    $("zoteroImportForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = $("zotSubmitBtn");
      btn.disabled = true;
      btn.textContent = "正在解析 BibTeX 与评分入库...";
      try {
        const res = await api("/api/papers/import-zotero", {
          method: "POST",
          body: JSON.stringify({
            bibContent: $("zotBibTextarea").value,
            memberId: state.memberId,
            visibility: $("zotVisSelect").value,
            parseAttachedPdfs: $("zotAutoPdfChk").checked
          })
        });
        for (const p of res.papers || []) state.selectedPaperIds.add(p.id);
        closeModal();
        showToast(`Zotero 导入完成：入库 ${res.importedCount} 篇（自动解析 PDF ${res.parsedPdfCount} 篇）`);
        await refreshAll();
      } catch (err) {
        showToast(`Zotero 导入失败: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = "导入并自动执行 CCF 分级";
      }
    });
  });
}

async function openLlmSettingsModal() {
  openModal("⚙️ 大模型 Provider、OpenAlex 与 PDF 引擎设置", `<p class="muted-small">加载当前配置中...</p>`);
  try {
    const data = await api("/api/settings/llm?refresh=1");
    const cfg = data.llmConfig;
    const eng = data.pdfEngines;
    const presetMap = Object.fromEntries(cfg.presets.map((p) => [p.id, p]));

    openModal(
      "⚙️ 大模型 Provider、OpenAlex 与 PDF 引擎设置 (Milestone 1)",
      `
        <form id="llmSettingsForm" class="stacked-form">
          <label class="field-label">1. 选择 LLM Provider（直接注入 Pi 1.8 ModelRuntime）</label>
          <select id="llmProviderSel" class="input-select">
            ${cfg.presets
              .map(
                (p) =>
                  `<option value="${esc(p.id)}" ${p.id === cfg.provider ? "selected" : ""}>${esc(p.label)}</option>`
              )
              .join("")}
          </select>
          <div id="llmPresetNote" class="muted-small">${esc(presetMap[cfg.provider]?.notes || "")}</div>

          <div class="settings-grid">
            <div>
              <label class="field-label">Model ID</label>
              <input id="llmModelInput" class="input-text" type="text" value="${esc(cfg.model)}" required />
            </div>
            <div>
              <label class="field-label">Base URL</label>
              <input id="llmBaseUrlInput" class="input-text" type="text" value="${esc(cfg.baseUrl)}" required />
            </div>
          </div>

          <div class="settings-grid">
            <div>
              <label class="field-label">Provider API Key ${cfg.hasApiKey ? `（已配置: ${esc(cfg.apiKeyMasked || "无需Key")}）` : "（未配置）"}</label>
              <input id="llmApiKeyInput" class="input-text" type="password" placeholder="${cfg.hasApiKey ? "留空保持现有 Key 不变" : "粘贴你的 API Key"}" />
            </div>
            <div>
              <label class="field-label">OPENALEX_API_KEY ${cfg.hasOpenalexKey ? `（已配置: ${esc(cfg.openalexKeyMasked)}）` : "（可选，防429限流）"}</label>
              <input id="openalexKeyInput" class="input-text" type="password" placeholder="${cfg.hasOpenalexKey ? "留空保持现有 Key 不变" : "免费申请 OpenAlex Key"}" />
            </div>
          </div>

          <label class="field-label">2. 闭源 PDF 解析引擎偏好（当前环境推荐: <code>${esc(eng.recommended)}</code>）</label>
          <select id="pdfEngineSel" class="input-select">
            <option value="auto" ${cfg.pdfEngine === "auto" ? "selected" : ""}>auto (优先 MinerU → PyMuPDF → pypdf)</option>
            <option value="mineru" ${cfg.pdfEngine === "mineru" ? "selected" : ""}>MinerU (学术双栏/公式最佳)</option>
            <option value="pymupdf" ${cfg.pdfEngine === "pymupdf" ? "selected" : ""}>PyMuPDF (高速表格与全文解析)</option>
            <option value="pypdf" ${cfg.pdfEngine === "pypdf" ? "selected" : ""}>pypdf (轻量纯 Python)</option>
            <option value="builtin" ${cfg.pdfEngine === "builtin" ? "selected" : ""}>builtin (零依赖兜底)</option>
          </select>
          <div class="engine-chip-row">
            <span class="badge ${eng.mineru.available ? "badge-open" : "badge-closed"}">MinerU: ${eng.mineru.available ? "已安装" : "未安装"}</span>
            <span class="badge ${eng.pymupdf.available ? "badge-open" : "badge-closed"}">PyMuPDF: ${eng.pymupdf.available ? esc(eng.pymupdf.version || "已安装") : "未安装"}</span>
            <span class="badge ${eng.pypdf.available ? "badge-open" : "badge-closed"}">pypdf: ${eng.pypdf.available ? "已安装" : "未安装"}</span>
            <span class="badge badge-info">Python ${esc(eng.pythonVersion)}</span>
          </div>

          <div class="btn-row" style="margin-top:6px;">
            <button id="saveLlmBtn" class="btn btn-primary" type="submit">💾 保存配置并热重载 Pi 内核</button>
            <button id="testLlmBtn" class="btn btn-secondary" type="button">⚡ 测试大模型连通性</button>
          </div>
          <div id="llmTestStatus" class="muted-small"></div>

          <details style="margin-top:8px;">
            <summary class="muted-small" style="cursor:pointer;">📋 展开服务端环境变量向导 (.env 模板)</summary>
            <pre class="md-full-pre" style="margin-top:6px;max-height:180px;">${esc(cfg.envWizardSnippet)}</pre>
          </details>
        </form>
      `
    );

    $("llmProviderSel").addEventListener("change", (ev) => {
      const p = presetMap[ev.target.value];
      if (!p) return;
      $("llmModelInput").value = p.defaultModel;
      $("llmBaseUrlInput").value = p.defaultBaseUrl;
      $("llmPresetNote").textContent = `${p.notes} | 推荐模型: ${p.suggestedModels.join(", ")}`;
    });

    $("llmSettingsForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = $("saveLlmBtn");
      btn.disabled = true;
      btn.textContent = "保存并重载 Pi ModelRuntime...";
      try {
        await api("/api/settings/llm", {
          method: "POST",
          body: JSON.stringify({
            provider: $("llmProviderSel").value,
            model: $("llmModelInput").value.trim(),
            baseUrl: $("llmBaseUrlInput").value.trim(),
            apiKey: $("llmApiKeyInput").value.trim() || undefined,
            openalexApiKey: $("openalexKeyInput").value.trim() || undefined,
            pdfEngine: $("pdfEngineSel").value
          })
        });
        showToast("模型与 PDF 引擎配置已保存并生效");
        await refreshAll();
        closeModal();
      } catch (err) {
        showToast(`保存失败: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = "💾 保存配置并热重载 Pi 内核";
      }
    });

    $("testLlmBtn").addEventListener("click", async () => {
      const statusEl = $("llmTestStatus");
      statusEl.textContent = "正在通过 Pi 1.8 AgentSession 发送连通性探针...";
      try {
        const res = await api("/api/settings/llm/test", { method: "POST", body: JSON.stringify({}) });
        statusEl.textContent = res.ok
          ? `✅ 连通成功！[${res.provider}/${res.model}] 耗时 ${res.latencyMs}ms · 回复：${res.replyPreview}`
          : `⚠️ 连通未通过：[${res.provider}/${res.model}] ${res.error}`;
      } catch (err) {
        statusEl.textContent = `❌ 检测异常：${err.message}`;
      }
    });
  } catch (err) {
    openModal("加载配置失败", `<p>${esc(err.message)}</p>`);
  }
}

function openAuthModal(onSuccess) {
  const members = state.bootstrap?.members || [];
  const defaultHint = state.bootstrap?.defaultPasscodeHint;

  if (state.authenticated && state.authMember) {
    const m = state.authMember;
    openModal(
      `👤 当前登录成员：${m.name}`,
      `
        <div class="sub-item" style="margin-bottom:12px;">
          <div><strong>${esc(m.name)}</strong> (${esc(m.id)}) · ${esc(m.role)}</div>
          <div class="muted-small">研究方向：${esc(m.researchFocus)}</div>
          <div class="paper-tags-row" style="margin-top:4px;">
            ${(m.skills || []).map((s) => `<span class="mini-tag">${esc(s)}</span>`).join("")}
          </div>
        </div>
        <form id="changePwdForm" class="stacked-form">
          <h4>🔑 修改个人登录密码</h4>
          <input id="oldPwdInput" class="input-text" type="password" placeholder="当前密码" required />
          <input id="newPwdInput" class="input-text" type="password" placeholder="新密码（至少 4 位）" required />
          <div class="btn-row">
            <button class="btn btn-primary btn-sm" type="submit">保存新密码</button>
            <button id="logoutBtn" class="btn btn-secondary btn-sm" type="button">🚪 退出登录</button>
          </div>
        </form>
      `
    );

    $("changePwdForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await api("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            oldPassword: $("oldPwdInput").value,
            newPassword: $("newPwdInput").value
          })
        });
        showToast("密码修改成功！");
        closeModal();
      } catch (err) {
        showToast(`修改失败: ${err.message}`);
      }
    });

    $("logoutBtn").addEventListener("click", async () => {
      await api("/api/auth/logout", { method: "POST", body: JSON.stringify({}) });
      state.authenticated = false;
      state.authMember = null;
      state.space = "lab";
      closeModal();
      showToast("已安全退出登录，当前返回课题组公共空间");
      await refreshAll();
    });
    return;
  }

  openModal(
    "🔐 课题组成员登录 / 注册 (Milestone 2 真实鉴权)",
    `
      <form id="loginMemberForm" class="stacked-form">
        <p class="muted-small">登录后可安全访问个人私密文献、草稿笔记与个人看板，彻底防止局域网/公网下的越权查看。${
          defaultHint ? `（初始化演示口令：<code>${esc(defaultHint)}</code>，登录后请及时修改）` : ""
        }</p>
        <label class="field-label">选择课题组成员</label>
        <select id="loginMemberSel" class="input-select">
          ${members
            .map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.id)} · ${esc(m.role.split("·")[0].trim())})</option>`)
            .join("")}
        </select>
        <label class="field-label">登录密码</label>
        <input id="loginPwdInput" class="input-text" type="password" placeholder="请输入密码" value="${defaultHint ? esc(defaultHint) : ""}" required />
        <button id="loginSubmitBtn" class="btn btn-primary" type="submit">🔓 登录并解锁个人空间</button>
      </form>

      <details style="margin-top:14px;">
        <summary class="muted-small" style="cursor:pointer;">➕ 新同学入组？点击注册新成员账号</summary>
        <form id="registerMemberForm" class="stacked-form" style="margin-top:8px;">
          <div class="form-row-2">
            <input id="regIdInput" class="input-text" type="text" placeholder="账号 ID（英文，如 wang）" required />
            <input id="regNameInput" class="input-text" type="text" placeholder="姓名（如 王同学）" required />
          </div>
          <div class="form-row-2">
            <input id="regRoleInput" class="input-text" type="text" placeholder="年级/角色（如 研一 · AI4SE）" />
            <input id="regWecomInput" class="input-text" type="text" placeholder="企业微信 UserID（可选）" />
          </div>
          <input id="regFocusInput" class="input-text" type="text" placeholder="研究方向（如 Code Agent, RL）" />
          <input id="regSkillsInput" class="input-text" type="text" placeholder="擅长技能，逗号分隔（用于同门求助自动匹配）" />
          <input id="regPwdInput" class="input-text" type="password" placeholder="设置登录密码（至少 4 位）" required />
          <button class="btn btn-secondary" type="submit">注册并自动登录</button>
        </form>
      </details>
    `
  );

  $("loginMemberForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          memberId: $("loginMemberSel").value,
          password: $("loginPwdInput").value
        })
      });
      state.authenticated = true;
      state.authMember = res.member;
      state.memberId = res.member.id;
      closeModal();
      showToast(`欢迎回来，${res.member.name}！`);
      if (onSuccess) onSuccess();
      else await refreshAll();
    } catch (err) {
      showToast(`登录失败: ${err.message}`);
    }
  });

  $("registerMemberForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          id: $("regIdInput").value,
          name: $("regNameInput").value,
          role: $("regRoleInput").value,
          wecomUserId: $("regWecomInput").value,
          researchFocus: $("regFocusInput").value,
          skills: $("regSkillsInput").value
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean),
          password: $("regPwdInput").value
        })
      });
      state.authenticated = true;
      state.authMember = res.member;
      state.memberId = res.member.id;
      closeModal();
      showToast(`注册成功，欢迎 ${res.member.name} 加入课题组！`);
      if (onSuccess) onSuccess();
      else await refreshAll();
    } catch (err) {
      showToast(`注册失败: ${err.message}`);
    }
  });
}

initListeners();
renderSynthesisResult(null);
refreshAll().catch((err) => {
  showToast(`初始化失败: ${err.message}`);
});
