---
id: kb_lab_3090_flashattn_note
title: "踩坑沉淀：单卡 RTX 3090 变长序列 FlashAttention 梯度 NaN 排查笔记"
category: exp_log
visibility: lab_public
owner: chen
tags: ["RTX 3090", "FlashAttention", "NaN排查", "实验经验"]
related_papers: ["seed_tpami_2025_sparse"]
created_at: 2026-12-07T01:53:19.217Z
updated_at: 2026-12-07T01:53:19.217Z
---

# RTX 3090 变长序列 FlashAttention NaN 排查

## 现象
在 `bf16` 混合精度下，当 batch 内样本全为 padding 或 `cu_seqlens` 出现重复索引时，反向传播梯度直接变 `NaN`。

## 解决步骤
1. 在送入 `flash_attn_varlen_func` 前断言 `(cu_seqlens[1:] - cu_seqlens[:-1] > 0).all()`；
2. 学习率 warmup 前 100 step 采用线性放大并开启 `grad_clip=1.0`；
3. 先用 `/mode exp` 的 20-step 微基准预检脚本验证显存与数值稳定性。
