import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { SciLabStore } from "./sqlite-md-kb.ts";
import type { PiSciLabBridge } from "./pi-bridge.ts";
import type { KBEntry, SpaceVisibility } from "./kb-interface.ts";
import {
  extractStructuredSignals,
  type ExtractedMetricRow,
  type PaperRecord
} from "./lit-provider.ts";
import { classifyVenue, evaluatePaperValue } from "./venue-ranking.ts";
import { loadRawLlmConfig } from "./llm-config.ts";

const execFileAsync = promisify(execFile);

export interface PdfEngineDetection {
  pythonVersion: string;
  mineru: { available: boolean; binary: string | null };
  pymupdf: { available: boolean; version: string | null };
  pdfplumber: { available: boolean };
  pypdf: { available: boolean };
  builtin: { available: boolean };
  recommended: "mineru" | "pymupdf" | "pdfplumber" | "pypdf" | "builtin";
}

export interface ParsedPdfTable {
  page: number;
  caption: string;
  markdown: string;
  rows: string[][];
}

export interface ParsedPdfSection {
  heading: string;
  level: number;
  content: string;
}

export interface RawPdfParseOutput {
  engine: string;
  pageCount: number;
  title: string;
  sections: ParsedPdfSection[];
  tables: ParsedPdfTable[];
  extractedMetrics: ExtractedMetricRow[];
  fullMarkdown: string;
  warnings: string[];
  error?: string;
}

export interface PdfIngestionResult {
  paper: PaperRecord;
  kbEntry: KBEntry;
  parseEngine: string;
  extractionMode: "pi_sdk" | "deterministic_fallback";
  modelUsed?: string;
  pageCount: number;
  tableCount: number;
  tables: ParsedPdfTable[];
  extractedResults: ExtractedMetricRow[];
  takeawaysMd: string;
  warnings: string[];
}

export interface ZoteroImportResult {
  importedCount: number;
  parsedPdfCount: number;
  papers: PaperRecord[];
  errors: string[];
}

function getParserScriptPath(projectRoot: string): string {
  return path.join(projectRoot, "scripts", "parse_pdf.py");
}

export async function detectPdfEngines(projectRoot: string): Promise<PdfEngineDetection> {
  const scriptPath = getParserScriptPath(projectRoot);
  try {
    const { stdout } = await execFileAsync("python3", [scriptPath, "--detect"], {
      timeout: 8000,
      maxBuffer: 2 * 1024 * 1024
    });
    return JSON.parse(stdout.trim()) as PdfEngineDetection;
  } catch {
    return {
      pythonVersion: "unavailable",
      mineru: { available: false, binary: null },
      pymupdf: { available: false, version: null },
      pdfplumber: { available: false },
      pypdf: { available: false },
      builtin: { available: false },
      recommended: "builtin"
    };
  }
}

export async function runPdfParserCli(
  projectRoot: string,
  pdfPath: string,
  engine: "auto" | "mineru" | "pymupdf" | "pypdf" | "builtin" = "auto"
): Promise<RawPdfParseOutput> {
  const scriptPath = getParserScriptPath(projectRoot);
  const { stdout } = await execFileAsync(
    "python3",
    [scriptPath, pdfPath, "--engine", engine],
    {
      timeout: 180_000,
      maxBuffer: 32 * 1024 * 1024
    }
  );
  const parsed = JSON.parse(stdout.trim()) as RawPdfParseOutput;
  if (parsed.error) {
    throw new Error(parsed.error);
  }
  return parsed;
}

function mergeMetricRows(
  primary: ExtractedMetricRow[],
  secondary: ExtractedMetricRow[]
): ExtractedMetricRow[] {
  const merged: ExtractedMetricRow[] = [];
  const seen = new Set<string>();
  for (const row of [...primary, ...secondary]) {
    if (!row?.dataset || !row?.metric || !row?.value) continue;
    const key = `${row.dataset.toLowerCase()}|${row.metric.toLowerCase()}|${row.value.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
  }
  return merged.slice(0, 24);
}

export function saveUploadedPdfBuffer(
  dataDir: string,
  fileName: string,
  buffer: Buffer
): string {
  const pdfDir = path.join(dataDir, "pdfs");
  fs.mkdirSync(pdfDir, { recursive: true });
  const safeBase = path
    .basename(fileName || "paper.pdf")
    .replace(/[^a-zA-Z0-9._\u4e00-\u9fa5-]+/g, "_")
    .replace(/\.pdf$/i, "");
  const uniqueName = `${safeBase || "paper"}_${crypto.randomBytes(3).toString("hex")}.pdf`;
  const targetPath = path.join(pdfDir, uniqueName);
  fs.writeFileSync(targetPath, buffer);
  return targetPath;
}

export async function parseAndIngestPdf(params: {
  projectRoot: string;
  store: SciLabStore;
  piBridge: PiSciLabBridge;
  pdfPath: string;
  paperId?: string;
  title?: string;
  venue?: string;
  year?: number;
  ownerId: string;
  visibility: SpaceVisibility;
  engine?: "auto" | "mineru" | "pymupdf" | "pypdf" | "builtin";
}): Promise<PdfIngestionResult> {
  const resolvedPdf = path.resolve(params.pdfPath);
  if (!fs.existsSync(resolvedPdf)) {
    throw new Error(`PDF 文件不存在: ${resolvedPdf}`);
  }

  const llmCfg = loadRawLlmConfig(params.store);
  const chosenEngine = params.engine || llmCfg.pdfEngine || "auto";
  const parsed = await runPdfParserCli(params.projectRoot, resolvedPdf, chosenEngine);

  const existingPaper = params.paperId ? params.store.getPaper(params.paperId) : null;
  const resolvedTitle =
    params.title?.trim() || existingPaper?.title || parsed.title || path.basename(resolvedPdf, ".pdf");
  const resolvedVenue = params.venue?.trim() || existingPaper?.venue || "Closed-Access PDF Upload";
  const resolvedYear = params.year || existingPaper?.year || new Date().getFullYear();

  const tablesMarkdown = parsed.tables
    .map((t) => `#### ${t.caption} (p.${t.page})\n${t.markdown}`)
    .join("\n\n");

  const llmExtraction = await params.piBridge.extractQuantitativeMetricsFromFulltext({
    title: resolvedTitle,
    venue: resolvedVenue,
    tablesMarkdown,
    fulltextExcerpt: parsed.fullMarkdown
  });

  const combinedResults = mergeMetricRows(
    llmExtraction.extractedResults,
    parsed.extractedMetrics
  );

  const signals = extractStructuredSignals(resolvedTitle, parsed.fullMarkdown.slice(0, 12000));
  const metricDatasets = Array.from(
    new Set([
      ...signals.datasets,
      ...combinedResults
        .map((r) => r.dataset)
        .filter((d) => d && d !== "Benchmark" && d !== "Reported Evaluation")
    ])
  );
  const metricNames = Array.from(
    new Set([
      ...signals.metrics,
      ...combinedResults
        .map((r) => r.metric)
        .filter((m) => m && m !== "Quantitative Result")
    ])
  );

  // Build structured Markdown KB reading card
  const kbMdLines: string[] = [
    `# 全文精读与实验抽取：${resolvedTitle}`,
    "",
    `- **来源期刊/会议**：${resolvedVenue} (${resolvedYear})`,
    `- **PDF 解析引擎**：\`${parsed.engine}\`（共 ${parsed.pageCount} 页，识别实验表 ${parsed.tables.length} 张）`,
    `- **数值抽取模式**：${
      llmExtraction.mode === "pi_sdk"
        ? `Pi 1.8 paper-extractor Subagent (${llmExtraction.modelUsed || "LLM"})`
        : "Python 表格与正文确定性结构化抽取"
    }`,
    `- **本地归档路径**：\`${resolvedPdf}\``,
    "",
    "## 一、核心定量实验结果矩阵（精确数值）",
    "",
    combinedResults.length > 0
      ? [
          "| 数据集 (Dataset) | 评测指标 (Metric) | 本文实测值 (Value) | 对比 Baseline | 出处 |",
          "| :--- | :--- | :--- | :--- | :--- |",
          ...combinedResults.map(
            (r) =>
              `| ${r.dataset.replace(/\|/g, "/")} | ${r.metric.replace(/\|/g, "/")} | **${r.value.replace(/\|/g, "/")}** | ${r.baseline.replace(/\|/g, "/")} | ${r.source.replace(/\|/g, "/")} |`
          )
        ].join("\n")
      : "_未在 PDF 中自动识别到定量数值行，请查阅下方解析出的原始文本与表格。_",
    "",
    "## 二、Paper-Extractor 研判要点",
    "",
    llmExtraction.takeawaysMd,
    ""
  ];

  if (parsed.tables.length > 0) {
    kbMdLines.push("## 三、PDF 原始实验表格还原", "");
    for (const tbl of parsed.tables.slice(0, 8)) {
      kbMdLines.push(`### ${tbl.caption} (Page ${tbl.page})`, "", tbl.markdown, "");
    }
  }

  kbMdLines.push(
    "## 四、PDF 全文结构化 Markdown 摘录",
    "",
    parsed.fullMarkdown.slice(0, 18000)
  );

  const kbEntry = await params.store.saveEntry({
    title: `PDF全文精读：${resolvedTitle}`,
    category: "lit_card",
    contentMd: kbMdLines.join("\n"),
    tags: Array.from(
      new Set(["PDF全文解析", parsed.engine, ...signals.methodTags, ...metricDatasets.slice(0, 3)])
    ),
    relatedPaperIds: existingPaper ? [existingPaper.id] : [],
    visibility: params.visibility,
    ownerId: params.ownerId
  });

  let finalPaper: PaperRecord;
  if (existingPaper) {
    finalPaper = params.store.attachPdfExtraction(existingPaper.id, {
      fulltextKbId: kbEntry.id,
      pdfLocalPath: resolvedPdf,
      pdfParseEngine: parsed.engine,
      extractedResults: combinedResults,
      datasets: metricDatasets,
      metrics: metricNames
    })!;
  } else {
    const abstractSection =
      parsed.sections.find((s) => /abstract/i.test(s.heading))?.content ||
      parsed.fullMarkdown.slice(0, 900);
    const venueMeta = classifyVenue(resolvedVenue);
    const evalScores = evaluatePaperValue(
      {
        title: resolvedTitle,
        abstract: abstractSection,
        venue: resolvedVenue,
        year: resolvedYear,
        citationCount: 0,
        isClosedAccess: venueMeta.accessDefault === "closed" || !/arxiv/i.test(resolvedVenue),
        codeUrl: signals.codeUrl
      },
      resolvedTitle.split(/\s+/).slice(0, 6)
    );
    const newId = `pdf_${crypto.randomBytes(5).toString("hex")}`;
    finalPaper = params.store.savePaper({
      id: newId,
      externalId: newId,
      doi: null,
      title: resolvedTitle,
      authors: ["Local PDF Import"],
      year: resolvedYear,
      venue: resolvedVenue,
      ccfTier: evalScores.ccfTier,
      isClosedAccess: venueMeta.accessDefault === "closed" || !/arxiv/i.test(resolvedVenue),
      pdfUrl: null,
      codeUrl: signals.codeUrl,
      citationCount: 0,
      valueScore: evalScores.valueScore,
      valueBreakdown: evalScores.valueBreakdown,
      abstract: abstractSection.slice(0, 1200),
      methodTags: signals.methodTags,
      datasets: metricDatasets,
      metrics: metricNames,
      referencedIds: [],
      relatedIds: [],
      sourceProvider: "pdf_upload",
      visibility: params.visibility,
      ownerId: params.ownerId,
      recommendedBy: params.visibility === "lab_public" ? params.ownerId : null,
      recommendReason:
        params.visibility === "lab_public" ? `上传闭源 PDF 并完成 ${parsed.engine} 全文精读` : null,
      fulltextKbId: kbEntry.id,
      pdfLocalPath: resolvedPdf,
      pdfParseEngine: parsed.engine,
      extractedResults: combinedResults,
      createdAt: new Date().toISOString()
    });
  }

  return {
    paper: finalPaper,
    kbEntry,
    parseEngine: parsed.engine,
    extractionMode: llmExtraction.mode,
    modelUsed: llmExtraction.modelUsed,
    pageCount: parsed.pageCount,
    tableCount: parsed.tables.length,
    tables: parsed.tables,
    extractedResults: combinedResults,
    takeawaysMd: llmExtraction.takeawaysMd,
    warnings: parsed.warnings
  };
}

// ---------- Zotero / BetterBibTeX (.bib) Importer ----------

interface ParsedBibEntry {
  entryType: string;
  citeKey: string;
  fields: Record<string, string>;
}

function stripBibBraces(val: string): string {
  return val
    .replace(/\\&/g, "&")
    .replace(/\\%/g, "%")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseBibTeXEntries(bibText: string): ParsedBibEntry[] {
  const entries: ParsedBibEntry[] = [];
  const headerRe = /@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,/g;
  let match: RegExpExecArray | null;

  while ((match = headerRe.exec(bibText)) !== null) {
    const entryType = match[1].toLowerCase();
    const citeKey = match[2].trim();
    if (entryType === "comment" || entryType === "preamble" || entryType === "string") {
      continue;
    }

    // Balance braces to find end of this entry
    let idx = headerRe.lastIndex;
    let depth = 1;
    while (idx < bibText.length && depth > 0) {
      const ch = bibText[idx];
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      idx += 1;
    }
    const body = bibText.slice(headerRe.lastIndex, idx - 1);
    headerRe.lastIndex = idx;

    const fields: Record<string, string> = {};
    let pos = 0;
    while (pos < body.length) {
      // Skip whitespace & commas
      while (pos < body.length && /[\s,]/.test(body[pos])) pos += 1;
      const eqIdx = body.indexOf("=", pos);
      if (eqIdx === -1) break;
      const key = body.slice(pos, eqIdx).trim().toLowerCase();
      pos = eqIdx + 1;
      while (pos < body.length && /\s/.test(body[pos])) pos += 1;
      if (pos >= body.length) break;

      let rawVal = "";
      if (body[pos] === "{") {
        let d = 1;
        const start = pos + 1;
        pos += 1;
        while (pos < body.length && d > 0) {
          if (body[pos] === "{") d += 1;
          else if (body[pos] === "}") d -= 1;
          pos += 1;
        }
        rawVal = body.slice(start, pos - 1);
      } else if (body[pos] === '"') {
        const start = pos + 1;
        pos += 1;
        while (pos < body.length && !(body[pos] === '"' && body[pos - 1] !== "\\")) {
          pos += 1;
        }
        rawVal = body.slice(start, pos);
        pos += 1;
      } else {
        const commaIdx = body.indexOf(",", pos);
        if (commaIdx === -1) {
          rawVal = body.slice(pos);
          pos = body.length;
        } else {
          rawVal = body.slice(pos, commaIdx);
          pos = commaIdx + 1;
        }
      }

      if (key) {
        fields[key] = stripBibBraces(rawVal);
      }
    }

    if (fields.title) {
      entries.push({ entryType, citeKey, fields });
    }
  }
  return entries;
}

function extractZoteroPdfPaths(fileField: string | undefined): string[] {
  if (!fileField) return [];
  // Zotero format: "Full Text PDF:/Users/name/Zotero/storage/ABCD1234/paper.pdf:application/pdf;..."
  const paths: string[] = [];
  for (const part of fileField.split(";")) {
    const segments = part.split(":");
    for (const seg of segments) {
      const candidate = seg.trim().replace(/\\:/g, ":");
      if (/\.pdf$/i.test(candidate)) {
        paths.push(candidate);
      }
    }
  }
  return paths;
}

export async function importZoteroBib(params: {
  projectRoot: string;
  store: SciLabStore;
  piBridge: PiSciLabBridge;
  bibContent: string;
  ownerId: string;
  visibility: SpaceVisibility;
  parseAttachedPdfs?: boolean;
}): Promise<ZoteroImportResult> {
  const entries = parseBibTeXEntries(params.bibContent);
  const papers: PaperRecord[] = [];
  const errors: string[] = [];
  let parsedPdfCount = 0;

  for (const entry of entries) {
    try {
      const f = entry.fields;
      const title = f.title;
      const venue = f.journal || f.booktitle || f.publisher || "Zotero Library";
      const year = Number.parseInt(f.year || "", 10) || new Date().getFullYear();
      const authors = (f.author || "Unknown Authors")
        .split(/\s+and\s+/i)
        .map((a) => a.trim())
        .filter(Boolean)
        .slice(0, 8);
      const abstract =
        f.abstract ||
        `由 Zotero BibTeX (\`${entry.citeKey}\`) 导入的文献条目，来源：${venue} (${year})。`;
      const doi = f.doi ? f.doi.replace(/^https?:\/\/doi\.org\//i, "").trim() : null;

      const venueMeta = classifyVenue(venue);
      const isClosedAccess =
        venueMeta.accessDefault === "closed" ||
        (entry.entryType === "article" && !/arxiv/i.test(venue));
      const signals = extractStructuredSignals(title, abstract);
      const evalScores = evaluatePaperValue(
        {
          title,
          abstract,
          venue,
          year,
          citationCount: 0,
          isClosedAccess,
          codeUrl: signals.codeUrl
        },
        title.split(/\s+/).slice(0, 6)
      );

      const stableId = `zot_${crypto
        .createHash("sha1")
        .update((doi || `${title.toLowerCase()}_${year}`).trim())
        .digest("hex")
        .slice(0, 12)}`;

      let saved = params.store.savePaper({
        id: stableId,
        externalId: entry.citeKey,
        doi,
        title,
        authors,
        year,
        venue,
        ccfTier: evalScores.ccfTier,
        isClosedAccess,
        pdfUrl: f.url || (doi ? `https://doi.org/${doi}` : null),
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
        sourceProvider: "zotero",
        visibility: params.visibility,
        ownerId: params.ownerId,
        recommendedBy: params.visibility === "lab_public" ? params.ownerId : null,
        recommendReason:
          params.visibility === "lab_public" ? `通过 Zotero BibTeX (${entry.citeKey}) 批量导入` : null,
        createdAt: new Date().toISOString()
      });

      if (params.parseAttachedPdfs !== false) {
        const pdfCandidates = extractZoteroPdfPaths(f.file);
        const existingLocalPdf = pdfCandidates.find((p) => fs.existsSync(p));
        if (existingLocalPdf) {
          const ingested = await parseAndIngestPdf({
            projectRoot: params.projectRoot,
            store: params.store,
            piBridge: params.piBridge,
            pdfPath: existingLocalPdf,
            paperId: saved.id,
            title: saved.title,
            venue: saved.venue,
            year: saved.year,
            ownerId: params.ownerId,
            visibility: params.visibility
          });
          saved = ingested.paper;
          parsedPdfCount += 1;
        }
      }

      papers.push(saved);
    } catch (err) {
      errors.push(
        `Entry ${entry.citeKey}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return {
    importedCount: papers.length,
    parsedPdfCount,
    papers,
    errors
  };
}
