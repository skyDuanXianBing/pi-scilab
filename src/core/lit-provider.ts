import { classifyVenue, evaluatePaperValue, type ValueBreakdown, type VenueTier } from "./venue-ranking.ts";

export interface ExtractedMetricRow {
  dataset: string;
  metric: string;
  value: string;
  baseline: string;
  source: string;
}

export interface PaperRecord {
  id: string;
  externalId: string;
  doi: string | null;
  title: string;
  authors: string[];
  year: number;
  venue: string;
  ccfTier: VenueTier;
  isClosedAccess: boolean;
  pdfUrl: string | null;
  codeUrl: string | null;
  citationCount: number;
  valueScore: number;
  valueBreakdown: ValueBreakdown;
  abstract: string;
  methodTags: string[];
  datasets: string[];
  metrics: string[];
  referencedIds: string[];
  relatedIds: string[];
  sourceProvider: "openalex" | "crossref" | "arxiv" | "seed" | "zotero" | "pdf_upload";
  visibility: "private" | "lab_public";
  ownerId: string;
  recommendedBy?: string | null;
  recommendReason?: string | null;
  fulltextKbId?: string | null;
  pdfLocalPath?: string | null;
  pdfParseEngine?: string | null;
  extractedResults?: ExtractedMetricRow[];
  createdAt: string;
}

export interface RelatedPaperItem {
  relationType: "同源基线 / 引用前驱" | "相似方法路线" | "同任务后续演进";
  similarityScore: number;
  paper: PaperRecord;
}

export interface LiveSearchOptions {
  query: string;
  limit?: number;
  includeClosedJournals?: boolean;
  includeArxiv?: boolean;
  ownerId?: string;
}

const DATASET_PATTERNS: Array<[RegExp, string]> = [
  [/\bimagenet(?:-1k|-22k)?\b/i, "ImageNet"],
  [/\bcoco\b|ms-coco/i, "MS-COCO"],
  [/\bade20k\b/i, "ADE20K"],
  [/\bcityscapes\b/i, "Cityscapes"],
  [/\bswe-bench(?:\s*verified|\s*lite)?\b/i, "SWE-bench"],
  [/\bhumaneval\+?\b/i, "HumanEval"],
  [/\bmbpp\b/i, "MBPP"],
  [/\bgsm8k\b/i, "GSM8K"],
  [/\bmath-?500\b|\bmath\s+benchmark\b/i, "MATH"],
  [/\bmmlu(?:-pro)?\b/i, "MMLU"],
  [/\bmmmu\b/i, "MMMU"],
  [/\bneedle-in-a-haystack\b|\blongbench\b/i, "LongBench"],
  [/\bcifar-?(?:10|100)\b/i, "CIFAR-10/100"],
  [/\bwikitext-?103\b/i, "WikiText-103"],
  [/\bopenwebtext\b|\bpile\b|\bfineweb\b/i, "FineWeb/Pile"],
  [/\bcodearchive\b|\bcodesearchnet\b/i, "CodeSearchNet"],
  [/\bdefects4j\b/i, "Defects4J"],
  [/\bglue\b|\bsuperglue\b/i, "GLUE/SuperGLUE"]
];

const METRIC_PATTERNS: Array<[RegExp, string]> = [
  [/\btop-?1\s+acc(?:uracy)?|\baccuracy\b|\bacc\b/i, "Accuracy"],
  [/\bpass@\d+\b|\bresolved?\s*%\b/i, "Pass@k / Resolved%"],
  [/\bf1(?:-score)?\b/i, "F1"],
  [/\bmap\b|\bmAP@?\d*/i, "mAP"],
  [/\bmiou\b/i, "mIoU"],
  [/\bbleu\b|\brouge\b/i, "BLEU/ROUGE"],
  [/\bperplexity\b|\bppl\b/i, "Perplexity"],
  [/\bflops\b|\bthroughput\b|\blatency\b|\btokens\/s\b/i, "Latency / FLOPs"],
  [/\bfid\b/i, "FID"],
  [/\bauroc\b|\bauc\b/i, "AUROC"]
];

const METHOD_PATTERNS: Array<[RegExp, string]> = [
  [/\bsparse\s+attention\b|\blinear\s+attention\b|\bflash\s*attention\b/i, "Efficient Attention"],
  [/\bstate\s+space\b|\bmamba\b|\bssm\b/i, "State-Space / Mamba"],
  [/\bmixture[- ]of[- ]experts\b|\bmoe\b/i, "Mixture-of-Experts"],
  [/\bdiffusion\b|\bflow\s+matching\b/i, "Diffusion / Flow Matching"],
  [/\breinforcement\s+learning\b|\bgrpo\b|\bppo\b|\brlhf\b|\bdpo\b/i, "RL / Alignment"],
  [/\bagentic\b|\bmulti-agent\b|\btool[- ]use\b|\bautonomous\s+agent\b/i, "Agentic System"],
  [/\brag\b|\bretrieval-augmented\b|\bknowledge\s+graph\b/i, "RAG / Knowledge Graph"],
  [/\blora\b|\bquantization\b|\bpruning\b|\bdistillation\b/i, "Compression / PEFT"],
  [/\bcontrastive\b|\bself-supervised\b|\bmasked\s+autoencoder\b/i, "Self-Supervised Learning"],
  [/\bmultimodal\b|\bvision-language\b|\bvlm\b|\bmllm\b/i, "Multimodal VLM"],
  [/\bcode\s+generation\b|\bprogram\s+repair\b|\bsoftware\s+engineering\b|\brepository-level\b/i, "AI4SE / Code"]
];

export function extractStructuredSignals(title: string, abstract: string): {
  methodTags: string[];
  datasets: string[];
  metrics: string[];
  codeUrl: string | null;
} {
  const text = `${title}\n${abstract}`;
  const methodTags = METHOD_PATTERNS.filter(([re]) => re.test(text)).map(([, label]) => label);
  const datasets = DATASET_PATTERNS.filter(([re]) => re.test(text)).map(([, label]) => label);
  const metrics = METRIC_PATTERNS.filter(([re]) => re.test(text)).map(([, label]) => label);

  const githubMatch = text.match(/https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/i);
  return {
    methodTags: methodTags.length > 0 ? Array.from(new Set(methodTags)) : ["Deep Learning"],
    datasets: Array.from(new Set(datasets)),
    metrics: Array.from(new Set(metrics)),
    codeUrl: githubMatch ? githubMatch[0].replace(/[.,;)]+$/, "") : null
  };
}

export function reconstructOpenAlexAbstract(
  invertedIndex: Record<string, number[]> | null | undefined
): string {
  if (!invertedIndex || typeof invertedIndex !== "object") return "";
  const positions: Array<[number, string]> = [];
  for (const [word, idxs] of Object.entries(invertedIndex)) {
    if (!Array.isArray(idxs)) continue;
    for (const idx of idxs) {
      positions.push([idx, word]);
    }
  }
  if (positions.length === 0) return "";
  positions.sort((a, b) => a[0] - b[0]);
  return positions.map((p) => p[1]).join(" ");
}

interface OpenAlexWork {
  id: string;
  doi?: string | null;
  title?: string | null;
  publication_year?: number | null;
  cited_by_count?: number | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  primary_location?: {
    source?: {
      display_name?: string | null;
      is_oa?: boolean | null;
    } | null;
    landing_page_url?: string | null;
    pdf_url?: string | null;
  } | null;
  open_access?: {
    is_oa?: boolean | null;
    oa_url?: string | null;
  } | null;
  authorships?: Array<{
    author?: { display_name?: string | null } | null;
  }> | null;
  referenced_works?: string[] | null;
  related_works?: string[] | null;
}

function mapOpenAlexWorkToPaper(
  work: OpenAlexWork,
  topicKeywords: string[],
  ownerId: string
): PaperRecord | null {
  const title = (work.title || "").replace(/\s+/g, " ").trim();
  if (!title) return null;

  const abstract = reconstructOpenAlexAbstract(work.abstract_inverted_index);
  const rawVenue =
    work.primary_location?.source?.display_name ||
    (work.doi?.includes("arXiv") ? "arXiv" : "Journal / Conference");
  const venueMeta = classifyVenue(rawVenue);
  const isOa = Boolean(work.open_access?.is_oa);
  const isClosedAccess = !isOa || venueMeta.accessDefault === "closed";

  const signals = extractStructuredSignals(title, abstract);
  const authors = (work.authorships || [])
    .map((a) => a.author?.display_name)
    .filter((n): n is string => Boolean(n))
    .slice(0, 6);

  const year = work.publication_year || new Date().getFullYear();
  const citationCount = work.cited_by_count || 0;
  const evalScores = evaluatePaperValue(
    {
      title,
      abstract,
      venue: rawVenue,
      year,
      citationCount,
      isClosedAccess,
      codeUrl: signals.codeUrl
    },
    topicKeywords
  );

  const shortOpenAlexId = work.id.replace("https://openalex.org/", "");

  return {
    id: `oa_${shortOpenAlexId}`,
    externalId: shortOpenAlexId,
    doi: work.doi ? work.doi.replace("https://doi.org/", "") : null,
    title,
    authors: authors.length > 0 ? authors : ["Unknown Authors"],
    year,
    venue: venueMeta.canonicalName === "Unknown Venue" ? rawVenue : rawVenue,
    ccfTier: evalScores.ccfTier,
    isClosedAccess,
    pdfUrl: work.primary_location?.pdf_url || work.open_access?.oa_url || work.primary_location?.landing_page_url || null,
    codeUrl: signals.codeUrl,
    citationCount,
    valueScore: evalScores.valueScore,
    valueBreakdown: evalScores.valueBreakdown,
    abstract:
      abstract ||
      "（该闭源/收录文献暂未公开完整摘要文本，已同步期刊来源、DOI、引用关系与元数据，可通过校园网访问原文 PDF）",
    methodTags: signals.methodTags,
    datasets: signals.datasets,
    metrics: signals.metrics,
    referencedIds: (work.referenced_works || [])
      .slice(0, 12)
      .map((r) => r.replace("https://openalex.org/", "")),
    relatedIds: (work.related_works || [])
      .slice(0, 12)
      .map((r) => r.replace("https://openalex.org/", "")),
    sourceProvider: "openalex",
    visibility: "private",
    ownerId,
    createdAt: new Date().toISOString()
  };
}

export async function searchOpenAlex(options: LiveSearchOptions): Promise<PaperRecord[]> {
  const limit = Math.min(20, Math.max(1, options.limit || 8));
  const ownerId = options.ownerId || "chen";
  const keywords = options.query.split(/\s+/).filter(Boolean);

  const params = new URLSearchParams({
    search: options.query,
    "per-page": String(limit),
    sort: "relevance_score:desc",
    mailto: "pi-scilab@lab.edu"
  });
  if (process.env.OPENALEX_API_KEY) {
    params.set("api_key", process.env.OPENALEX_API_KEY);
  }
  if (options.includeClosedJournals === true) {
    // Bias toward journal articles & proceedings (many closed-access IEEE/ACM/Elsevier/Springer)
    params.set("filter", "type:article");
  }

  const url = `https://api.openalex.org/works?${params.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "Pi-SciLab/0.1 (mailto:pi-scilab@lab.edu)" },
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`OpenAlex HTTP ${res.status}`);
    }
    const payload = (await res.json()) as { results?: OpenAlexWork[] };
    const works = payload.results || [];
    const mapped: PaperRecord[] = [];
    for (const work of works) {
      const p = mapOpenAlexWorkToPaper(work, keywords, ownerId);
      if (p) mapped.push(p);
    }
    return mapped;
  } finally {
    clearTimeout(timer);
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

interface CrossrefItem {
  DOI?: string;
  title?: string[];
  "container-title"?: string[];
  published?: { "date-parts"?: number[][] };
  "is-referenced-by-count"?: number;
  abstract?: string;
  author?: Array<{ given?: string; family?: string }>;
  URL?: string;
  link?: Array<{ URL?: string; "content-type"?: string }>;
}

export async function searchCrossref(options: LiveSearchOptions): Promise<PaperRecord[]> {
  const limit = Math.min(15, Math.max(1, options.limit || 6));
  const ownerId = options.ownerId || "chen";
  const keywords = options.query.split(/\s+/).filter(Boolean);

  const params = new URLSearchParams({
    query: options.query,
    rows: String(limit),
    select: "DOI,title,container-title,published,is-referenced-by-count,abstract,author,URL,link"
  });
  if (options.includeClosedJournals !== false) {
    params.set("filter", "type:journal-article");
  }

  const url = `https://api.crossref.org/works?${params.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Pi-SciLab/0.1 (mailto:pi-scilab@lab.edu)"
      },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
    const payload = (await res.json()) as { message?: { items?: CrossrefItem[] } };
    const items = payload.message?.items || [];
    const papers: PaperRecord[] = [];

    for (const item of items) {
      const title = item.title?.[0] ? decodeXmlEntities(item.title[0]) : "";
      if (!title || !item.DOI) continue;
      const venue = item["container-title"]?.[0]
        ? decodeXmlEntities(item["container-title"][0])
        : "Journal / Proceedings";
      const abstract = item.abstract
        ? decodeXmlEntities(item.abstract)
        : "（该闭源期刊文献通过 Crossref 同步标题、期刊来源、DOI 与引用计数元数据，可通过校园网权限访问原文 PDF）";
      const year = item.published?.["date-parts"]?.[0]?.[0] || new Date().getFullYear();
      const citationCount = item["is-referenced-by-count"] || 0;
      const authors = (item.author || [])
        .map((a) => `${a.given || ""} ${a.family || ""}`.trim())
        .filter(Boolean)
        .slice(0, 6);

      const venueMeta = classifyVenue(venue);
      const pdfLink = item.link?.find((l) => (l["content-type"] || "").includes("pdf"))?.URL || item.URL || null;
      const isClosedAccess = venueMeta.accessDefault === "closed" || !item.link?.some((l) => (l["content-type"] || "").includes("pdf"));
      const signals = extractStructuredSignals(title, abstract);
      const evalScores = evaluatePaperValue(
        {
          title,
          abstract,
          venue,
          year,
          citationCount,
          isClosedAccess,
          codeUrl: signals.codeUrl
        },
        keywords
      );

      papers.push({
        id: `cr_${item.DOI.replace(/[^A-Za-z0-9._-]/g, "_")}`,
        externalId: item.DOI,
        doi: item.DOI,
        title,
        authors: authors.length > 0 ? authors : ["Journal Author"],
        year,
        venue,
        ccfTier: evalScores.ccfTier,
        isClosedAccess,
        pdfUrl: pdfLink,
        codeUrl: signals.codeUrl,
        citationCount,
        valueScore: evalScores.valueScore,
        valueBreakdown: evalScores.valueBreakdown,
        abstract,
        methodTags: signals.methodTags,
        datasets: signals.datasets,
        metrics: signals.metrics,
        referencedIds: [],
        relatedIds: [],
        sourceProvider: "crossref",
        visibility: "private",
        ownerId,
        createdAt: new Date().toISOString()
      });
    }
    return papers;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchArxiv(options: LiveSearchOptions): Promise<PaperRecord[]> {
  const limit = Math.min(15, Math.max(1, options.limit || 5));
  const ownerId = options.ownerId || "chen";
  const keywords = options.query.split(/\s+/).filter(Boolean);

  const cleanQuery = options.query.trim().replace(/\s+/g, "+AND+all:");
  const url = `https://export.arxiv.org/api/query?search_query=all:${cleanQuery}&start=0&max_results=${limit}&sortBy=submittedDate&sortOrder=descending`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);
    const xml = await res.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
    const papers: PaperRecord[] = [];

    for (const entry of entries) {
      const idMatch = entry.match(/<id>([\s\S]*?)<\/id>/);
      const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
      const summaryMatch = entry.match(/<summary>([\s\S]*?)<\/summary>/);
      const publishedMatch = entry.match(/<published>([\s\S]*?)<\/published>/);
      const authorMatches = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g));

      const rawId = idMatch ? idMatch[1].trim() : "";
      const arxivId = rawId.split("/abs/")[1]?.replace(/v\d+$/, "") || rawId;
      const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
      if (!title) continue;
      const abstract = summaryMatch ? decodeXmlEntities(summaryMatch[1]) : "";
      const year = publishedMatch ? Number(publishedMatch[1].slice(0, 4)) : new Date().getFullYear();
      const authors = authorMatches.map((m) => decodeXmlEntities(m[1])).slice(0, 6);
      const signals = extractStructuredSignals(title, abstract);
      const evalScores = evaluatePaperValue(
        {
          title,
          abstract,
          venue: "arXiv Preprint",
          year,
          citationCount: 0,
          isClosedAccess: false,
          codeUrl: signals.codeUrl
        },
        keywords
      );

      papers.push({
        id: `arxiv_${arxivId.replace(/[^A-Za-z0-9._-]/g, "_")}`,
        externalId: arxivId,
        doi: `10.48550/arXiv.${arxivId}`,
        title,
        authors: authors.length > 0 ? authors : ["arXiv Author"],
        year,
        venue: "arXiv Preprint",
        ccfTier: evalScores.ccfTier,
        isClosedAccess: false,
        pdfUrl: `https://arxiv.org/pdf/${arxivId}.pdf`,
        codeUrl: signals.codeUrl,
        citationCount: 0,
        valueScore: evalScores.valueScore,
        valueBreakdown: evalScores.valueBreakdown,
        abstract,
        methodTags: signals.methodTags,
        datasets: signals.datasets,
        metrics: signals.metrics,
        referencedIds: [],
        relatedIds: [],
        sourceProvider: "arxiv",
        visibility: "private",
        ownerId,
        createdAt: new Date().toISOString()
      });
    }
    return papers;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchLiteratureCombined(options: LiveSearchOptions): Promise<{
  papers: PaperRecord[];
  sources: { openalexCount: number; crossrefCount: number; arxivCount: number; errors: string[] };
}> {
  const errors: string[] = [];
  const limit = options.limit || 8;
  const oaLimit = Math.ceil(limit * 0.5);
  const crLimit = Math.ceil(limit * 0.5);
  const arxivLimit = options.includeArxiv === false ? 0 : Math.max(2, Math.floor(limit * 0.4));

  const [oaResult, crResult, arxivResult] = await Promise.allSettled([
    searchOpenAlex({ ...options, limit: oaLimit }),
    searchCrossref({ ...options, limit: crLimit }),
    arxivLimit > 0 ? searchArxiv({ ...options, limit: arxivLimit }) : Promise.resolve([])
  ]);

  let oaPapers: PaperRecord[] = [];
  let crPapers: PaperRecord[] = [];
  let arxivPapers: PaperRecord[] = [];

  if (oaResult.status === "fulfilled") {
    oaPapers = oaResult.value;
  } else {
    errors.push(`OpenAlex: ${oaResult.reason instanceof Error ? oaResult.reason.message : String(oaResult.reason)}`);
  }
  if (crResult.status === "fulfilled") {
    crPapers = crResult.value;
  } else {
    errors.push(`Crossref: ${crResult.reason instanceof Error ? crResult.reason.message : String(crResult.reason)}`);
  }
  if (arxivResult.status === "fulfilled") {
    arxivPapers = arxivResult.value;
  } else {
    errors.push(`arXiv: ${arxivResult.reason instanceof Error ? arxivResult.reason.message : String(arxivResult.reason)}`);
  }

  // Deduplicate by normalized title
  const seenTitles = new Set<string>();
  const combined: PaperRecord[] = [];
  for (const p of [...oaPapers, ...crPapers, ...arxivPapers]) {
    const key = p.title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, "");
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    combined.push(p);
  }

  combined.sort((a, b) => b.valueScore - a.valueScore);
  return {
    papers: combined,
    sources: {
      openalexCount: oaPapers.length,
      crossrefCount: crPapers.length,
      arxivCount: arxivPapers.length,
      errors
    }
  };
}

export async function fetchRelatedPapers(
  seedPaper: PaperRecord,
  localCorpus: PaperRecord[] = []
): Promise<RelatedPaperItem[]> {
  const results: RelatedPaperItem[] = [];
  const seenIds = new Set<string>([seedPaper.id, seedPaper.externalId]);

  // 1. Try OpenAlex graph lookup if we have referencedIds or relatedIds
  const graphIds = [...seedPaper.relatedIds.slice(0, 4), ...seedPaper.referencedIds.slice(0, 4)];
  if (graphIds.length > 0) {
    try {
      const filterExpr = `openalex:${graphIds.join("|")}`;
      const url = `https://api.openalex.org/works?filter=${encodeURIComponent(filterExpr)}&per-page=8&mailto=pi-scilab@lab.edu`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (res.ok) {
          const data = (await res.json()) as { results?: OpenAlexWork[] };
          for (const w of data.results || []) {
            const mapped = mapOpenAlexWorkToPaper(w, seedPaper.methodTags, seedPaper.ownerId);
            if (!mapped || seenIds.has(mapped.id)) continue;
            seenIds.add(mapped.id);
            const isRef = seedPaper.referencedIds.includes(mapped.externalId);
            results.push({
              relationType: isRef
                ? "同源基线 / 引用前驱"
                : mapped.year > seedPaper.year
                  ? "同任务后续演进"
                  : "相似方法路线",
              similarityScore: isRef ? 91 : 86,
              paper: mapped
            });
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fall through to keyword search & local graph matching
    }
  }

  // 2. If graph lookup returned < 4 results, search OpenAlex (with Crossref fallback) by seed title keywords
  if (results.length < 4) {
    const keyQuery = seedPaper.title
      .replace(/[:\-–—()]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3)
      .slice(0, 5)
      .join(" ");
    if (keyQuery) {
      let remote: PaperRecord[] = [];
      try {
        remote = await searchOpenAlex({
          query: keyQuery,
          limit: 6,
          ownerId: seedPaper.ownerId
        });
      } catch {
        remote = [];
      }
      if (remote.length === 0) {
        try {
          remote = await searchCrossref({
            query: keyQuery,
            limit: 6,
            ownerId: seedPaper.ownerId
          });
        } catch {
          remote = [];
        }
      }
      for (const p of remote) {
        if (seenIds.has(p.id) || p.title.toLowerCase() === seedPaper.title.toLowerCase()) continue;
        seenIds.add(p.id);
        results.push({
          relationType:
            p.year < seedPaper.year
              ? "同源基线 / 引用前驱"
              : p.year > seedPaper.year
                ? "同任务后续演进"
                : "相似方法路线",
          similarityScore: 78,
          paper: p
        });
      }
    }
  }

  // 3. Also inspect local lab/personal corpus for shared datasets/method tags
  for (const local of localCorpus) {
    if (seenIds.has(local.id)) continue;
    const sharedMethods = local.methodTags.filter((m) => seedPaper.methodTags.includes(m));
    const sharedDatasets = local.datasets.filter((d) => seedPaper.datasets.includes(d));
    if (sharedMethods.length > 0 || sharedDatasets.length > 0) {
      seenIds.add(local.id);
      const score = Math.min(95, 62 + sharedMethods.length * 12 + sharedDatasets.length * 10);
      results.push({
        relationType: local.year < seedPaper.year ? "同源基线 / 引用前驱" : local.year > seedPaper.year ? "同任务后续演进" : "相似方法路线",
        similarityScore: score,
        paper: local
      });
    }
  }

  results.sort((a, b) => b.similarityScore - a.similarityScore);
  return results.slice(0, 8);
}
