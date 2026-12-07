#!/usr/bin/env python3
"""
Pi-SciLab Academic PDF Parser CLI (Milestone 1)
------------------------------------------------
Control/Compute separation contract:
  Node/Pi invokes `python3 scripts/parse_pdf.py <pdf_path> [--engine auto] [--json]`
  and receives structured JSON containing:
    - engine: mineru | pymupdf | pdfplumber | pypdf | builtin
    - pageCount, title, sections[], tables[], extractedMetrics[], fullMarkdown, warnings[]

Supports:
  1. MinerU (`mineru` / `magic-pdf`) when installed on lab workstation
  2. PyMuPDF (`fitz`) with academic 2-column reading order & native `find_tables()`
  3. pdfplumber / pypdf fallbacks
  4. Pure-stdlib minimal PDF text stream fallback
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path
from typing import Any


DATASET_PATTERNS = [
    (re.compile(r"\bSWE-bench(?:\s*Verified|\s*Lite|\s*Full)?\b", re.I), "SWE-bench"),
    (re.compile(r"\bDefects4J\b", re.I), "Defects4J"),
    (re.compile(r"\bHumanEval\+?\b", re.I), "HumanEval"),
    (re.compile(r"\bMBPP\+?\b", re.I), "MBPP"),
    (re.compile(r"\bLongBench\b", re.I), "LongBench"),
    (re.compile(r"\bMMMU\b", re.I), "MMMU"),
    (re.compile(r"\bGSM8K\b", re.I), "GSM8K"),
    (re.compile(r"\bMATH-?500\b", re.I), "MATH-500"),
    (re.compile(r"\bMMLU(?:-Pro)?\b", re.I), "MMLU"),
    (re.compile(r"\bImageNet(?:-1K|-22K)?\b", re.I), "ImageNet"),
    (re.compile(r"\bMS-?COCO\b", re.I), "MS-COCO"),
    (re.compile(r"\bCodeSearchNet\b", re.I), "CodeSearchNet"),
    (re.compile(r"\bWikiText-?103\b", re.I), "WikiText-103"),
    (re.compile(r"\bRULER\b"), "RULER"),
    (re.compile(r"\bLiveCodeBench\b", re.I), "LiveCodeBench"),
]

METRIC_PATTERNS = [
    (re.compile(r"\bPass@\d+\b", re.I), "Pass@k"),
    (re.compile(r"\bResolved\s*%|\bResolve\s*Rate\b", re.I), "Resolved%"),
    (re.compile(r"\bTop-?1\s*Acc(?:uracy)?\b|\bAccuracy\b|\bAcc\.?\b", re.I), "Accuracy"),
    (re.compile(r"\bF1(?:-score)?\b", re.I), "F1"),
    (re.compile(r"\bmAP(?:@\d+)?\b", re.I), "mAP"),
    (re.compile(r"\bmIoU\b", re.I), "mIoU"),
    (re.compile(r"\bPerplexity\b|\bPPL\b", re.I), "Perplexity"),
    (re.compile(r"\bThroughput\b|\bSpeedup\b|\bTokens/s\b", re.I), "Throughput/Speedup"),
    (re.compile(r"\bLatency\b|\bTTFT\b", re.I), "Latency"),
    (re.compile(r"\bVRAM\b|\bMemory\b", re.I), "VRAM/Memory"),
    (re.compile(r"\bBLEU\b|\bROUGE(?:-L)?\b", re.I), "BLEU/ROUGE"),
]

HEADING_RE = re.compile(
    r"^(?:(?:\d+(?:\.\d+)*|[IVX]+)\s*\.?\s+)?(Abstract|Introduction|Related\s+Work|Background|Methodology|Method|Approach|Architecture|System\s+Design|Experiments?|Experimental\s+Setup|Evaluation|Results?|Ablation\s+Stud(?:y|ies)|Discussion|Limitations?|Conclusion|References)\b",
    re.I,
)


def detect_engines() -> dict[str, Any]:
    mineru_bin = shutil.which("mineru") or shutil.which("magic-pdf")
    has_fitz = False
    fitz_version = None
    try:
        try:
            import pymupdf as fitz  # type: ignore
        except ImportError:
            import fitz  # type: ignore

        has_fitz = True
        fitz_version = getattr(fitz, "version", None)
        if isinstance(fitz_version, tuple):
            fitz_version = fitz_version[0]
    except Exception:
        pass

    has_pdfplumber = False
    try:
        import pdfplumber  # type: ignore  # noqa: F401

        has_pdfplumber = True
    except Exception:
        pass

    has_pypdf = False
    try:
        import pypdf  # type: ignore  # noqa: F401

        has_pypdf = True
    except Exception:
        pass

    recommended = (
        "mineru"
        if mineru_bin
        else "pymupdf"
        if has_fitz
        else "pdfplumber"
        if has_pdfplumber
        else "pypdf"
        if has_pypdf
        else "builtin"
    )

    return {
        "pythonVersion": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "mineru": {"available": bool(mineru_bin), "binary": mineru_bin},
        "pymupdf": {"available": has_fitz, "version": fitz_version},
        "pdfplumber": {"available": has_pdfplumber},
        "pypdf": {"available": has_pypdf},
        "builtin": {"available": True},
        "recommended": recommended,
    }


def clean_cell(val: Any) -> str:
    if val is None:
        return ""
    return re.sub(r"\s+", " ", str(val)).strip().replace("|", "/")


def rows_to_markdown(rows: list[list[str]]) -> str:
    cleaned = [[clean_cell(c) for c in row] for row in rows if any(clean_cell(c) for c in row)]
    if len(cleaned) < 2:
        return ""
    col_count = max(len(r) for r in cleaned)
    norm = [r + [""] * (col_count - len(r)) for r in cleaned]
    header = "| " + " | ".join(norm[0]) + " |"
    sep = "| " + " | ".join(["---"] * col_count) + " |"
    body = ["| " + " | ".join(r) + " |" for r in norm[1:]]
    return "\n".join([header, sep, *body])


def split_sections(full_text: str) -> list[dict[str, Any]]:
    lines = [ln.rstrip() for ln in full_text.splitlines()]
    sections: list[dict[str, Any]] = []
    current_heading = "Header & Abstract"
    current_buf: list[str] = []

    for ln in lines:
        stripped = ln.strip()
        if 3 <= len(stripped) <= 90 and HEADING_RE.match(stripped):
            if current_buf:
                body = "\n".join(current_buf).strip()
                if body:
                    sections.append({"heading": current_heading, "level": 2, "content": body})
            current_heading = stripped
            current_buf = []
        else:
            current_buf.append(ln)

    if current_buf:
        body = "\n".join(current_buf).strip()
        if body:
            sections.append({"heading": current_heading, "level": 2, "content": body})
    return sections


def extract_metrics_from_tables_and_text(
    tables: list[dict[str, Any]], full_text: str
) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    seen: set[tuple[str, str, str]] = set()

    # 1. Extract exact numeric entries from structured tables first
    for t_idx, tbl in enumerate(tables):
        rows = tbl.get("rows") or []
        if len(rows) < 2:
            continue
        header = [clean_cell(h) for h in rows[0]]
        caption = tbl.get("caption") or f"Table {t_idx + 1}"
        # Find dataset hints in caption or header
        caption_datasets = [lbl for rx, lbl in DATASET_PATTERNS if rx.search(caption + " " + " ".join(header))]

        # Heuristic: last row or bold/"ours" row is typically proposed method; other rows are baselines
        target_row = rows[-1]
        for r in rows[1:]:
            row_label = clean_cell(r[0]) if r else ""
            if re.search(r"\b(ours|proposed|this work|scilab|repograph)\b", row_label, re.I):
                target_row = r
                break

        baseline_rows = [r for r in rows[1:] if r is not target_row and any(clean_cell(c) for c in r)]
        model_name = clean_cell(target_row[0]) if target_row else "Proposed"

        for col_idx in range(1, min(len(header), len(target_row))):
            col_name = header[col_idx]
            val = clean_cell(target_row[col_idx])
            if not col_name or not val or not re.search(r"\d", val):
                continue

            # Determine dataset and metric from column header + caption
            col_datasets = [lbl for rx, lbl in DATASET_PATTERNS if rx.search(col_name)]
            dataset = (col_datasets or caption_datasets or ["Benchmark"])[0]
            col_metrics = [lbl for rx, lbl in METRIC_PATTERNS if rx.search(col_name)]
            metric = col_metrics[0] if col_metrics else col_name

            # Find strongest baseline value in same column
            best_base = ""
            if baseline_rows:
                b_parts = []
                for br in baseline_rows[:3]:
                    if col_idx < len(br) and clean_cell(br[col_idx]):
                        b_parts.append(f"{clean_cell(br[0])}: {clean_cell(br[col_idx])}")
                best_base = "; ".join(b_parts)

            key = (dataset, metric, val)
            if key in seen:
                continue
            seen.add(key)
            results.append(
                {
                    "dataset": dataset,
                    "metric": metric,
                    "value": f"{val} ({model_name})" if model_name else val,
                    "baseline": best_base or "See table baselines",
                    "source": f"{caption} (p.{tbl.get('page', '?')})",
                }
            )

    # 2. Supplement with quantitative prose claims (e.g. "achieves 52.4% Pass@1 on SWE-bench")
    sentences = re.split(r"(?<=[.!?])\s+", re.sub(r"\s+", " ", full_text))
    quant_re = re.compile(
        r"(\d+(?:\.\d+)?\s*(?:%|x|×|GB|ms|tok/s|tokens/s|FLOPs))",
        re.I,
    )
    for sent in sentences:
        if len(results) >= 18:
            break
        if len(sent) < 20 or len(sent) > 360:
            continue
        m_val = quant_re.search(sent)
        if not m_val:
            continue
        ds_hits = [lbl for rx, lbl in DATASET_PATTERNS if rx.search(sent)]
        mt_hits = [lbl for rx, lbl in METRIC_PATTERNS if rx.search(sent)]
        if not ds_hits and not mt_hits:
            continue
        dataset = ds_hits[0] if ds_hits else "Reported Evaluation"
        metric = mt_hits[0] if mt_hits else "Quantitative Result"
        val = m_val.group(1).strip()
        key = (dataset, metric, val)
        if key in seen:
            continue
        seen.add(key)
        results.append(
            {
                "dataset": dataset,
                "metric": metric,
                "value": val,
                "baseline": sent[:140] + ("..." if len(sent) > 140 else ""),
                "source": "Full-Text Prose",
            }
        )

    return results[:20]


def infer_title(lines: list[str], fallback_name: str) -> str:
    for ln in lines[:18]:
        s = ln.strip()
        if 12 <= len(s) <= 180 and not re.match(r"^(arxiv|preprint|ieee|acm|proceedings|doi|http|abstract)", s, re.I):
            return s
    return fallback_name


def parse_with_mineru(pdf_path: Path) -> dict[str, Any]:
    mineru_bin = shutil.which("mineru") or shutil.which("magic-pdf")
    if not mineru_bin:
        raise RuntimeError("MinerU CLI not found")

    with tempfile.TemporaryDirectory(prefix="scilab-mineru-") as tmpdir:
        cmd = (
            [mineru_bin, "-p", str(pdf_path), "-o", tmpdir]
            if os.path.basename(mineru_bin) == "mineru"
            else [mineru_bin, "-p", str(pdf_path), "-o", tmpdir, "-m", "auto"]
        )
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
        if proc.returncode != 0:
            raise RuntimeError(f"MinerU failed: {proc.stderr[:300]}")

        md_files = list(Path(tmpdir).rglob("*.md"))
        if not md_files:
            raise RuntimeError("MinerU did not produce a Markdown output file")
        md_text = md_files[0].read_text(encoding="utf-8", errors="ignore")

        # Extract Markdown tables from MinerU output
        tables: list[dict[str, Any]] = []
        table_blocks = re.findall(r"(?:^\|.*\|$\n?){2,}", md_text, re.M)
        for idx, tb in enumerate(table_blocks):
            raw_rows = [
                [c.strip() for c in line.strip().strip("|").split("|")]
                for line in tb.strip().splitlines()
                if not re.match(r"^\|\s*[-:]+", line.strip())
            ]
            if len(raw_rows) >= 2:
                tables.append(
                    {
                        "page": idx + 1,
                        "caption": f"Table {idx + 1} (MinerU)",
                        "markdown": tb.strip(),
                        "rows": raw_rows,
                    }
                )

        sections = split_sections(md_text)
        extracted_metrics = extract_metrics_from_tables_and_text(tables, md_text)
        title = infer_title(md_text.splitlines(), pdf_path.stem)
        return {
            "engine": "mineru",
            "pageCount": max(1, len(re.findall(r"^#\s+", md_text, re.M))),
            "title": title,
            "sections": sections,
            "tables": tables,
            "extractedMetrics": extracted_metrics,
            "fullMarkdown": md_text,
            "warnings": [],
        }


def parse_with_pymupdf(pdf_path: Path) -> dict[str, Any]:
    try:
        import pymupdf as fitz  # type: ignore
    except ImportError:
        import fitz  # type: ignore

    doc = fitz.open(str(pdf_path))
    page_count = len(doc)
    page_texts: list[str] = []
    tables: list[dict[str, Any]] = []
    warnings: list[str] = []

    for p_idx, page in enumerate(doc):
        # Extract text blocks sorted in reading order
        text = page.get_text("text", sort=True)
        page_texts.append(f"<!-- Page {p_idx + 1} -->\n{text.strip()}")

        # Find table captions on this page
        captions = re.findall(r"(Table\s+\d+[:.\s][^\n]{4,140})", text, re.I)

        # Native PyMuPDF table detection
        try:
            tf = page.find_tables()
            for t_i, tab in enumerate(tf.tables):
                raw_rows = tab.extract() or []
                cleaned_rows = [
                    [clean_cell(cell) for cell in row]
                    for row in raw_rows
                    if row and any(clean_cell(cell) for cell in row)
                ]
                if len(cleaned_rows) >= 2 and max(len(r) for r in cleaned_rows) >= 2:
                    md = rows_to_markdown(cleaned_rows)
                    if md:
                        cap = captions[t_i] if t_i < len(captions) else f"Table {len(tables) + 1} (Page {p_idx + 1})"
                        tables.append(
                            {
                                "page": p_idx + 1,
                                "caption": cap.strip(),
                                "markdown": md,
                                "rows": cleaned_rows,
                            }
                        )
        except Exception as exc:
            warnings.append(f"Page {p_idx + 1} table detection skipped: {exc}")

    # Also detect whitespace-aligned / pipe-delimited tables when PDF has no ruling lines
    full_text = "\n\n".join(page_texts)
    if len(tables) == 0:
        tables.extend(detect_text_tables(full_text))

    title = (doc.metadata or {}).get("title") or ""
    if not title or len(title.strip()) < 6:
        title = infer_title(full_text.splitlines(), pdf_path.stem)

    doc.close()

    sections = split_sections(full_text)
    extracted_metrics = extract_metrics_from_tables_and_text(tables, full_text)

    md_parts = [f"# {title.strip()}", ""]
    if tables:
        md_parts.append("## Extracted Experimental Tables")
        md_parts.append("")
        for t in tables:
            md_parts.append(f"### {t['caption']} (Page {t['page']})")
            md_parts.append("")
            md_parts.append(t["markdown"])
            md_parts.append("")

    md_parts.append("## Full Paper Text (Structured Markdown)")
    md_parts.append("")
    for sec in sections:
        md_parts.append(f"### {sec['heading']}")
        md_parts.append("")
        md_parts.append(sec["content"])
        md_parts.append("")

    return {
        "engine": "pymupdf",
        "pageCount": page_count,
        "title": title.strip(),
        "sections": sections,
        "tables": tables,
        "extractedMetrics": extracted_metrics,
        "fullMarkdown": "\n".join(md_parts).strip(),
        "warnings": warnings,
    }


def detect_text_tables(full_text: str) -> list[dict[str, Any]]:
    """Fallback heuristic for academic borderless tables (e.g., booktabs in IEEE/ACM PDFs)."""
    tables: list[dict[str, Any]] = []
    lines = full_text.splitlines()
    i = 0
    while i < len(lines):
        ln = lines[i].strip()
        if re.match(r"^Table\s+\d+[:.\s]", ln, re.I):
            caption = ln
            rows: list[list[str]] = []
            j = i + 1
            while j < min(len(lines), i + 25):
                candidate = lines[j].strip()
                if not candidate:
                    if len(rows) >= 2:
                        break
                    j += 1
                    continue
                # Split by pipe or 2+ spaces
                if "|" in candidate:
                    cols = [c.strip() for c in candidate.strip("|").split("|") if c.strip()]
                else:
                    cols = [c.strip() for c in re.split(r"\s{2,}|\t+", candidate) if c.strip()]
                if len(cols) >= 3:
                    rows.append(cols)
                elif len(rows) >= 2:
                    break
                j += 1
            if len(rows) >= 2:
                md = rows_to_markdown(rows)
                if md:
                    tables.append(
                        {
                            "page": 1,
                            "caption": caption,
                            "markdown": md,
                            "rows": rows,
                        }
                    )
            i = j
        else:
            i += 1
    return tables


def parse_with_pypdf(pdf_path: Path) -> dict[str, Any]:
    from pypdf import PdfReader  # type: ignore

    reader = PdfReader(str(pdf_path))
    texts = [f"<!-- Page {i + 1} -->\n{(p.extract_text() or '').strip()}" for i, p in enumerate(reader.pages)]
    full_text = "\n\n".join(texts)
    tables = detect_text_tables(full_text)
    sections = split_sections(full_text)
    extracted_metrics = extract_metrics_from_tables_and_text(tables, full_text)
    title = infer_title(full_text.splitlines(), pdf_path.stem)
    return {
        "engine": "pypdf",
        "pageCount": len(reader.pages),
        "title": title,
        "sections": sections,
        "tables": tables,
        "extractedMetrics": extracted_metrics,
        "fullMarkdown": f"# {title}\n\n{full_text}",
        "warnings": ["Installed pypdf fallback used; install pymupdf or mineru for superior table layout extraction."],
    }


def parse_with_builtin(pdf_path: Path) -> dict[str, Any]:
    raw = pdf_path.read_bytes()
    chunks: list[str] = []

    # Extract text from uncompressed or FlateDecode streams
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", raw, re.S):
        stream_data = m.group(1)
        decoded = None
        try:
            decoded = zlib.decompress(stream_data).decode("latin-1", errors="ignore")
        except Exception:
            decoded = stream_data.decode("latin-1", errors="ignore")
        if decoded:
            parts = re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj", decoded)
            tj_arrays = re.findall(r"\[(.*?)\]\s*TJ", decoded, re.S)
            for arr in tj_arrays:
                parts.extend(re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", arr))
            if parts:
                line = "".join(p.replace(r"\(", "(").replace(r"\)", ")").replace(r"\\", "\\") for p in parts)
                chunks.append(line)

    full_text = "\n".join(chunks).strip()
    if not full_text:
        full_text = "(Unable to decode compressed font streams with builtin fallback; install `pip install pymupdf` or `mineru`.)"
    tables = detect_text_tables(full_text)
    sections = split_sections(full_text)
    extracted_metrics = extract_metrics_from_tables_and_text(tables, full_text)
    title = infer_title(full_text.splitlines(), pdf_path.stem)
    return {
        "engine": "builtin",
        "pageCount": max(1, raw.count(b"/Type /Page")),
        "title": title,
        "sections": sections,
        "tables": tables,
        "extractedMetrics": extracted_metrics,
        "fullMarkdown": f"# {title}\n\n{full_text}",
        "warnings": ["Used pure-Python builtin PDF fallback. Install `pip install pymupdf` or `mineru` for production closed-journal PDF parsing."],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Pi-SciLab Academic PDF Parser CLI")
    parser.add_argument("pdf_path", nargs="?", help="Path to PDF file")
    parser.add_argument("--detect", action="store_true", help="Detect available PDF parsing engines")
    parser.add_argument(
        "--engine",
        choices=["auto", "mineru", "pymupdf", "pypdf", "builtin"],
        default="auto",
        help="Force a specific parsing engine",
    )
    args = parser.parse_args()

    if args.detect:
        print(json.dumps(detect_engines(), ensure_ascii=False))
        return 0

    if not args.pdf_path:
        print(json.dumps({"error": "pdf_path is required unless --detect is passed"}, ensure_ascii=False))
        return 1

    pdf_path = Path(args.pdf_path).resolve()
    if not pdf_path.exists():
        print(json.dumps({"error": f"PDF file not found: {pdf_path}"}, ensure_ascii=False))
        return 1

    engines = detect_engines()
    chosen = args.engine if args.engine != "auto" else engines["recommended"]

    try:
        if chosen == "mineru":
            result = parse_with_mineru(pdf_path)
        elif chosen == "pymupdf":
            result = parse_with_pymupdf(pdf_path)
        elif chosen == "pypdf":
            result = parse_with_pypdf(pdf_path)
        else:
            result = parse_with_builtin(pdf_path)
    except Exception as exc:
        # Graceful degradation if chosen engine fails on a malformed PDF
        if chosen != "pymupdf" and engines["pymupdf"]["available"]:
            result = parse_with_pymupdf(pdf_path)
            result["warnings"].append(f"{chosen} failed ({exc}); fell back to pymupdf.")
        else:
            result = parse_with_builtin(pdf_path)
            result["warnings"].append(f"{chosen} failed ({exc}); fell back to builtin parser.")

    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
