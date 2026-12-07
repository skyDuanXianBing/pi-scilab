---
id: kb_3bb05d8d
title: "AI4SE 与长上下文高效智能体综述"
category: synthesis_survey
visibility: lab_public
owner: m_lead
tags: ["Code Agent", "深度整理", "Baseline矩阵", "Efficient Attention", "Agentic System", "Deep Learning"]
related_papers: ["seed_tpami_2025_sparse", "seed_tse_2025_repograph", "seed_tosem_2024_repair", "seed_iclr_2025_mamba"]
created_at: 2026-12-07T03:26:01.251Z
updated_at: 2026-12-07T03:26:01.251Z
---

# AI4SE 与长上下文高效智能体综述

- **研究聚焦方向**：Code Agent
- **纳入文献数**：4 篇（其中闭源期刊 3 篇，已解析 PDF 全文 0 篇，附开源代码 3 篇）
- **生成引擎**：SciLab 结构化综述引擎

## 一、方法流派分类（Method Taxonomy · #7）

### Efficient Attention（2 篇）
围绕 **Efficient Attention** 路线共收录 2 篇文献，覆盖数据集 MMMU、LongBench、SWE-bench、GSM8K，平均价值评分 93/100。
- [2025] **Dynamic Block-Sparse Attention for Ultra-Long Context Multimodal Transformers** (IEEE Transactions on Pattern Analysis and Machine Intelligence, 评分 90)
- [2025] **Hybrid State-Space and Sparse Attention Routing for Long-Horizon Reasoning Agents** (International Conference on Learning Representations, 评分 95)
### Agentic System（1 篇）
围绕 **Agentic System** 路线共收录 1 篇文献，覆盖数据集 SWE-bench、Defects4J，平均价值评分 92/100。
- [2025] **RepoGraph-Agent: Dependency-Guided Multi-Agent Program Repair on Enterprise Repositories** (IEEE Transactions on Software Engineering, 评分 92)
### Deep Learning（1 篇）
围绕 **Deep Learning** 路线共收录 1 篇文献，覆盖数据集 SWE-bench、Defects4J，平均价值评分 76/100。
- [2024] **Empirical Study on Test-Driven Iterative Code Repair with Tool-Using Language Models** (ACM Transactions on Software Engineering and Methodology, 评分 76)

## 二、数据集 × 评估指标 × Baseline 对比矩阵（#10）

| 文献 | 年份 | 来源 / 评级 | 访问属性 | 核心方法 | 数据集 | 关键指标 | PDF实测数值 | 代码状态 | Baseline 定位 |
| :--- | :---: | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| Hybrid State-Space and Sparse Attention Routing f... | 2025 | International Conference on Learning Representations (CCF-A) | 开源全文 | Efficient Attention, State-Space / Mamba, Agentic System | SWE-bench, GSM8K, LongBench | Accuracy, Latency / FLOPs | 待上传PDF抽取 | 开源 (agent-ssm/hybrid-ssm-router) | 最新前沿 SOTA 参照 |
| RepoGraph-Agent: Dependency-Guided Multi-Agent Pr... | 2025 | IEEE Transactions on Software Engineering (CCF-A) | 闭源期刊(元数据) | Agentic System, RAG / Knowledge Graph, AI4SE / Code | SWE-bench, Defects4J | Pass@k / Resolved% | 待上传PDF抽取 | 开源 (se-ai/repograph-agent) | 最新前沿 SOTA 参照 |
| Dynamic Block-Sparse Attention for Ultra-Long Con... | 2025 | IEEE Transactions on Pattern Analysis and Machine Intelligence (CCF-A) | 闭源期刊(元数据) | Efficient Attention, Multimodal VLM | MMMU, LongBench | Accuracy, Latency / FLOPs | 待上传PDF抽取 | 开源 (lab-demo/block-sparse-vlm) | 核心奠基 / 必比强 Baseline |
| Empirical Study on Test-Driven Iterative Code Rep... | 2024 | ACM Transactions on Software Engineering and Methodology (CCF-A) | 闭源期刊(元数据) | Deep Learning | SWE-bench, Defects4J | Accuracy, Pass@k / Resolved%, F1 | 待上传PDF抽取 | 未附代码链接 | 核心奠基 / 必比强 Baseline |

## 三、学术进展演进时间线（#9）

### 2024
- **Empirical Study on Test-Driven Iterative Code Repair with Tool-Using Language Models**（ACM Transactions on Software Engineering and Methodology · CCF-A · 闭源期刊）
  - 核心推进：This TOSEM journal article investigates tool-augmented LLM bug localization and patch validation across Defects4J and SWE-bench.
### 2025
- **Hybrid State-Space and Sparse Attention Routing for Long-Horizon Reasoning Agents**（International Conference on Learning Representations · CCF-A）
  - 核心推进：Experiments demonstrate strong accuracy and 3.1x lower latency compared to dense transformer baselines.
- **RepoGraph-Agent: Dependency-Guided Multi-Agent Program Repair on Enterprise Repositories**（IEEE Transactions on Software Engineering · CCF-A · 闭源期刊）
  - 核心推进：We present RepoGraph-Agent, combining call-graph retrieval-augmented generation (RAG) and iterative test verification on SWE-bench Verified and Defects4J.
- **Dynamic Block-Sparse Attention for Ultra-Long Context Multimodal Transformers**（IEEE Transactions on Pattern Analysis and Machine Intelligence · CCF-A · 闭源期刊）
  - 核心推进：We propose a hardware-aware dynamic block-sparse attention mechanism for multimodal transformers across LongBench and MMMU benchmarks.

## 四、Survey 关键 Gap 与创新启发（#8, #14, #15）

1. 【复现与可信度 Gap】当前批次 4 篇文献中仅 3 篇直接附带开源代码仓库，3 篇来自闭源期刊（已完成 PDF 全文定量解析 0 篇；其余建议上传本地/Zotero PDF 补全精确实验表）。
2. 【评测基准统一性 Gap】文献涉及数据集包括 MMMU / LongBench / SWE-bench / Defects4J / GSM8K，不同论文对划分版本和计算开销指标（Latency / FLOPs）汇报不一致，建议后续消融表固定统一预算。
3. 【方法交叉创新方向】可尝试将「Efficient Attention」与「Agentic System」结合，针对长尾错误与边界场景设计可验证的轻量化改进。
