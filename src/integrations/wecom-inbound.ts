import crypto from "node:crypto";
import type { SciLabStore, WeComInboundRecord } from "../core/sqlite-md-kb.ts";
import { matchBestTeammate } from "../core/sqlite-md-kb.ts";
import { searchLiteratureCombined } from "../core/lit-provider.ts";
import type { PiSciLabBridge } from "../core/pi-bridge.ts";
import type { WeComAdapter } from "./wecom.ts";

/**
 * Standard Enterprise WeChat (WeCom) Callback Cryptography:
 * - Signature: sha1(sort([token, timestamp, nonce, encrypt]).join(""))
 * - Encryption: AES-256-CBC with PKCS#7 padding (32-byte block size)
 *   Key = base64Decode(encodingAesKey + "="), IV = Key[0..16]
 *   Plaintext layout: 16B random + 4B big-endian msgLen + msg + receiveId
 */
export function computeWeComSignature(
  token: string,
  timestamp: string,
  nonce: string,
  encrypt: string
): string {
  const parts = [token, timestamp, nonce, encrypt].sort();
  return crypto.createHash("sha1").update(parts.join("")).digest("hex");
}

export function verifyWeComSignature(params: {
  token: string;
  timestamp: string;
  nonce: string;
  encrypt: string;
  msgSignature: string;
}): boolean {
  if (!params.token || !params.msgSignature) return false;
  const expected = computeWeComSignature(
    params.token,
    params.timestamp,
    params.nonce,
    params.encrypt
  );
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(params.msgSignature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function decodeAesKey(encodingAesKey: string): Buffer {
  const clean = encodingAesKey.trim();
  const padded = clean.endsWith("=") ? clean : `${clean}=`;
  const key = Buffer.from(padded, "base64");
  if (key.length !== 32) {
    throw new Error("WeCom EncodingAESKey 必须解码为 32 字节 (通常为 43 位 Base64 字符)");
  }
  return key;
}

export function encryptWeComMessage(
  encodingAesKey: string,
  plaintext: string,
  receiveId = ""
): string {
  const key = decodeAesKey(encodingAesKey);
  const iv = key.subarray(0, 16);
  const random16 = crypto.randomBytes(16);
  const msgBuf = Buffer.from(plaintext, "utf8");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(msgBuf.length, 0);
  const recvBuf = Buffer.from(receiveId, "utf8");
  const raw = Buffer.concat([random16, lenBuf, msgBuf, recvBuf]);

  // WeCom uses PKCS#7 padding to 32-byte blocks
  const blockSize = 32;
  const padLen = blockSize - (raw.length % blockSize);
  const padBuf = Buffer.alloc(padLen, padLen);
  const padded = Buffer.concat([raw, padBuf]);

  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(padded), cipher.final()]).toString("base64");
}

export function decryptWeComMessage(
  encodingAesKey: string,
  encryptedBase64: string
): { message: string; receiveId: string } {
  const key = decodeAesKey(encodingAesKey);
  const iv = key.subarray(0, 16);
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
  decipher.setAutoPadding(false);
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedBase64, "base64")),
    decipher.final()
  ]);

  const padLen = decrypted[decrypted.length - 1];
  const unpadded =
    padLen >= 1 && padLen <= 32
      ? decrypted.subarray(0, decrypted.length - padLen)
      : decrypted;

  if (unpadded.length < 20) {
    throw new Error("Invalid decrypted WeCom payload length");
  }
  const msgLen = unpadded.readUInt32BE(16);
  const message = unpadded.subarray(20, 20 + msgLen).toString("utf8");
  const receiveId = unpadded.subarray(20 + msgLen).toString("utf8");
  return { message, receiveId };
}

export function extractXmlTag(xml: string, tagName: string): string {
  const cdataRe = new RegExp(`<${tagName}>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>\\s*<\\/${tagName}>`, "i");
  const cdataMatch = xml.match(cdataRe);
  if (cdataMatch) return cdataMatch[1].trim();
  const plainRe = new RegExp(`<${tagName}>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const plainMatch = xml.match(plainRe);
  return plainMatch ? plainMatch[1].trim() : "";
}

export interface InboundCommandResult {
  record: WeComInboundRecord;
  replyTitle: string;
  replyMarkdown: string;
  pushedToWeCom: boolean;
}

function stripAtMention(text: string): string {
  return text
    .replace(/^@[^\s\u2005]+[\s\u2005]+/g, "")
    .replace(/\u2005/g, " ")
    .trim();
}

export async function handleWeComInboundCommand(params: {
  store: SciLabStore;
  wecom: WeComAdapter;
  piBridge: PiSciLabBridge;
  senderId: string;
  senderName?: string;
  rawText: string;
  source: WeComInboundRecord["source"];
  pushReply?: boolean;
  executeSubscription?: (subId: string, pushWecom?: boolean) => Promise<{
    subscription: { name: string };
    papers: Array<{ title: string; venue: string; ccfTier: string; valueScore: number }>;
    newCount: number;
  }>;
}): Promise<InboundCommandResult> {
  const cleaned = stripAtMention(params.rawText);
  const matchedMember =
    params.store.getMemberByWeComUserId(params.senderId) ||
    params.store.getMember(params.senderId);
  const actorId = matchedMember?.id || "chen";
  const actorName = params.senderName || matchedMember?.name || params.senderId || "组员";

  let command = "help_menu";
  let replyTitle = "🤖 Pi-SciLab 企微科研助手指令集";
  let replyMarkdown = "";

  // 1. /mode lit <query> OR 查论文 <query>
  const litMatch = cleaned.match(/^(?:\/mode\s+lit|\/lit|查论文|找论文|检索)\s+(.+)$/i);
  if (litMatch) {
    command = "/mode lit";
    const query = litMatch[1].trim();
    const res = await searchLiteratureCombined({
      query,
      includeClosedJournals: true,
      includeArxiv: true,
      limit: 4,
      ownerId: actorId
    });
    replyTitle = `📡 /mode lit 文献雷达结果：${query}`;
    if (res.papers.length === 0) {
      replyMarkdown = `未检索到与 \`${query}\` 相关的文献，建议更换英文关键词重试。`;
    } else {
      const lines = res.papers.map(
        (p, idx) =>
          `${idx + 1}. **[${p.ccfTier} · ${p.isClosedAccess ? "闭源期刊" : "开源"}] ${p.title}**\n   - 来源：${p.venue} (${p.year}) | 价值评分：**${p.valueScore}/100** | 被引：${p.citationCount}${
            p.codeUrl ? `\n   - 代码：${p.codeUrl}` : ""
          }`
      );
      replyMarkdown = [
        `> 触发者：@${actorName} | 来源统计：OpenAlex ${res.sources.openalexCount} · Crossref ${res.sources.crossrefCount} · arXiv ${res.sources.arxivCount}`,
        "",
        ...lines,
        "",
        "💡 可在课题组 Web 工作台上传闭源 PDF 抽取精确实验矩阵。"
      ].join("\n");
    }
  } else if (/^(?:\/kb|查知识库|搜笔记)\s+(.+)$/i.test(cleaned)) {
    // 2. /kb <query>
    command = "/kb";
    const q = cleaned.replace(/^(?:\/kb|查知识库|搜笔记)\s+/i, "").trim();
    const hits = await params.store.searchEntries({
      query: q,
      space: "lab",
      memberId: actorId,
      limit: 4
    });
    replyTitle = `📚 课题组公共知识库检索：${q}`;
    replyMarkdown =
      hits.length === 0
        ? `公共知识库暂未命中 \`${q}\`（个人私密空间内容已隔离保护，不在群聊中泄露）。`
        : [
            `> 为 @${actorName} 命中 **${hits.length}** 条公共沉淀（仅检索 \`lab_public\`）：`,
            ...hits.map(
              (e, i) => `${i + 1}. **[${e.category}] ${e.title}**\n   - 标签：${e.tags.join(" / ")}`
            )
          ].join("\n");
  } else if (/^(?:\/help|求助|找同门)\s+(.+)$/i.test(cleaned)) {
    // 3. /help <problem> (#41)
    command = "/help";
    const topic = cleaned.replace(/^(?:\/help|求助|找同门)\s+/i, "").trim();
    const { member: bestMember, matchedSkill } = matchBestTeammate(
      params.store.listMembers(),
      actorId,
      topic
    );
    const kbHits = await params.store.searchEntries({
      query: topic,
      space: "lab",
      memberId: actorId,
      limit: 2
    });
    const precheck =
      kbHits.length > 0
        ? `命中公共踩坑库《${kbHits[0].title}》`
        : "公共踩坑库暂无直接记录";

    params.store.saveHelpRequest({
      id: `help_${crypto.randomBytes(4).toString("hex")}`,
      fromMemberId: actorId,
      targetMemberId: bestMember?.id || "chen",
      topic,
      contextSummary: `由企业微信群 @机器人 发起（原始消息：${cleaned}）`,
      matchedSkill,
      status: "open",
      agentReply: `${precheck}，已自动匹配【${bestMember?.name || "同门"}】（专长：${matchedSkill}）。`,
      createdAt: new Date().toISOString()
    });

    replyTitle = `🤝 同门协同求助已路由：@${bestMember?.name || "实验室"}`;
    replyMarkdown = [
      `- **发起人**：${actorName}`,
      `- **卡点描述**：${topic}`,
      `- **匹配专长**：\`${matchedSkill}\` → 建议请教 **@${bestMember?.name || "同门"}**`,
      `- **踩坑库预检**：${precheck}`,
      `- 已同步写入课题组协同看板。`
    ].join("\n");
  } else if (/^(?:\/sub|订阅)(?:\s+(.*))?$/i.test(cleaned)) {
    // 4. /sub or /sub run <id>
    command = "/sub";
    const subArg = cleaned.replace(/^(?:\/sub|订阅)\s*/i, "").trim();
    const subs = params.store.listSubscriptions("lab", actorId);
    if (subArg.toLowerCase().startsWith("run") && params.executeSubscription) {
      const targetId = subArg.split(/\s+/)[1] || subs[0]?.id;
      if (targetId) {
        const runRes = await params.executeSubscription(targetId, false);
        replyTitle = `⚡ 订阅巡检完成：${runRes.subscription.name}`;
        replyMarkdown = [
          `> 抓取 **${runRes.papers.length}** 篇（新增 ${runRes.newCount} 篇）：`,
          ...runRes.papers
            .slice(0, 4)
            .map((p) => `- [${p.ccfTier}] **${p.title}** (${p.venue}, 评分 ${p.valueScore})`)
        ].join("\n");
      } else {
        replyTitle = "🔔 订阅巡检";
        replyMarkdown = "当前课题组公共空间暂无已配置的订阅任务。";
      }
    } else {
      replyTitle = "🔔 课题组文献雷达订阅列表";
      replyMarkdown =
        subs.length === 0
          ? "暂无公共订阅任务。"
          : [
              ...subs.map(
                (s) => `- \`${s.id}\` **${s.name}** · 关键词：\`${s.query}\` · Cron：\`${s.cronExpr}\``
              ),
              "",
              "发送 `/sub run <订阅ID>` 可立即执行巡检。"
            ].join("\n");
    }
  } else if (/^(?:\/status|状态)$/i.test(cleaned)) {
    // 5. /status
    command = "/status";
    const pi = await params.piBridge.inspectRuntime();
    const labPapers = params.store.listPapers({ space: "lab", memberId: actorId });
    const labKb = await params.store.searchEntries({ space: "lab", memberId: actorId });
    replyTitle = "🟢 Pi-SciLab 科研工作台在线状态";
    replyMarkdown = [
      `- **Pi 内核**：${pi.piPackageVersion}`,
      `- **扩展与技能**：${pi.extensions.length} 扩展 / ${pi.extensions.flatMap((e) => e.tools).length} 工具 / ${pi.skills.length} Skills`,
      `- **大模型状态**：${pi.activeLlmReady ? `${pi.configuredProvider}/${pi.configuredModel}` : "离线确定性引擎"}`,
      `- **公共文献库**：${labPapers.length} 篇（闭源期刊 ${labPapers.filter((p) => p.isClosedAccess).length} 篇）`,
      `- **公共知识库**：${labKb.length} 篇 Markdown 沉淀`
    ].join("\n");
  } else {
    // Default Help Menu
    replyMarkdown = [
      `你好 @${actorName}！你可以在群内直接 \`@Pi-SciLab\` 发送以下科研指令：`,
      "- `/mode lit <英文关键词>`：实时跨库检索闭源/开源顶刊顶会论文并打分",
      "- `/kb <关键词>`：全文检索课题组公共知识库（私密空间严格隔离）",
      "- `/help <报错或卡点>`：先查公共踩坑库，再按技能图谱 `@最合适同门`",
      "- `/sub` 或 `/sub run <id>`：查看或立即触发小方向文献巡检",
      "- `/status`：查看 Pi 1.8 内核、模型与文献库状态"
    ].join("\n");
  }

  const record: WeComInboundRecord = {
    id: `wcin_${crypto.randomBytes(4).toString("hex")}`,
    senderId: params.senderId || actorId,
    senderName: actorName,
    command,
    rawText: params.rawText,
    replyMarkdown,
    source: params.source,
    createdAt: new Date().toISOString()
  };
  params.store.logWeComInbound(record);

  let pushedToWeCom = false;
  if (params.pushReply !== false) {
    await params.wecom.pushMarkdown({
      title: replyTitle,
      markdownBody: replyMarkdown
    });
    pushedToWeCom = true;
  }

  return {
    record,
    replyTitle,
    replyMarkdown,
    pushedToWeCom
  };
}
