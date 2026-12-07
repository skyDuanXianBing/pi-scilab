/**
 * Short, human-readable venue labels for dense list rows.
 * Full venue names stay available in the paper detail panel.
 */
const KNOWN: Array<[RegExp, string]> = [
  [/pattern analysis and machine intelligence/i, "TPAMI"],
  [/transactions on software engineering and methodology/i, "TOSEM"],
  [/transactions on software engineering/i, "TSE"],
  [/programming languages and systems/i, "TOPLAS"],
  [/empirical software engineering/i, "EMSE"],
  [/journal of systems and software/i, "JSS"],
  [/information and software technology/i, "IST"],
  [/learning representations/i, "ICLR"],
  [/neural information processing/i, "NeurIPS"],
  [/international conference on machine learning/i, "ICML"],
  [/international conference on software engineering/i, "ICSE"],
  [/foundations of software engineering/i, "FSE"],
  [/automated software engineering/i, "ASE"],
  [/software testing and analysis/i, "ISSTA"],
  [/computer vision and pattern recognition/i, "CVPR"],
  [/association for computational linguistics/i, "ACL"],
  [/empirical methods in natural language/i, "EMNLP"],
  [/aaai/i, "AAAI"],
  [/ijcai|joint conference on artificial intelligence/i, "IJCAI"],
  [/knowledge discovery and data mining/i, "KDD"],
  [/arxiv/i, "arXiv"]
];

const STOP = new Set(["on", "and", "of", "the", "for", "in", "a", "an", "&"]);

export function shortVenue(venue: string): string {
  const v = (venue || "").trim();
  if (!v) return "";
  for (const [re, label] of KNOWN) if (re.test(v)) return label;
  if (v.length <= 16) return v;
  const words = v.split(/\s+/).filter((w) => !STOP.has(w.toLowerCase()));
  const prefix = /^(IEEE|ACM)$/i.test(words[0] || "") ? `${words.shift()!.toUpperCase()} ` : "";
  const initials = words.map((w) => w[0]?.toUpperCase() || "").join("");
  return `${prefix}${initials}`.trim() || v.slice(0, 16);
}

export function shortTier(tier: string): string {
  return (tier || "").replace(/^CCF-/i, "");
}

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

/** Turns simple "m h * * dow" cron expressions into readable Chinese. */
export function humanCron(expr: string): string {
  const parts = (expr || "").trim().split(/\s+/);
  if (parts.length !== 5) return expr;
  const [m, h, dom, mon, dow] = parts;
  if (!/^\d+$/.test(m) || !/^\d+$/.test(h) || dom !== "*" || mon !== "*") return expr;
  const time = `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
  if (dow === "*") return `每天 ${time}`;
  if (dow === "1-5") return `工作日 ${time}`;
  const days = dow.split(",").map((d) => WEEKDAYS[Number(d) % 7]);
  if (days.some((d) => !d)) return expr;
  return `${days.join("、")} ${time}`;
}

/** "刚刚" / "5 分钟前" / "3 天前" / "2026-11-02" */
export function relativeTime(iso?: string | null): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const diff = Math.max(0, Date.now() - t) / 1000;
  if (diff < 60) return "刚刚";
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} 天前`;
  return new Date(t).toISOString().slice(0, 10);
}
