# Retrieval evaluation v2 — multilingual E5 text encoder

## What changed

The text encoder moved from `sentence-transformers/clip-ViT-B-32-multilingual-v1`
(512-dim, caption-trained) to `intfloat/multilingual-e5-base` (768-dim). Catalog
titles are English while customers ask in Vietnamese, and the v1 evaluation
showed CLIP text vectors were the bottleneck: even English queries only reached
Recall@5 0.30. E5 is trained for cross-lingual retrieval and uses a `query: `
prefix on search text and a `passage: ` prefix on indexed documents; the
retriever and indexer now apply these prefixes. Product text is ordered name,
category, brand, SKU, options, description so identifiers survive E5's
512-token truncation.

The image branch keeps `clip-ViT-B-32` (512-dim). Both encoders live in one
Qdrant collection as named vectors and are fused by rank, so the different
spaces do not interact directly.

## Data and method

- Source snapshot unchanged: `backend/prisma/nexora_catalog500.dump`,
  SHA-256 `1c8d10fbfc4662732d8c3c8cc4467237a4c19aadb73ed6df5b29d5444ffde04c`.
- Live Qdrant alias `shopping_products` now resolves to collection
  `shopping_products_fac869d19580` with 500 points and 500 image vectors
  (image coverage 1.0; this run also confirmed the fixed image batching).
- `retrieval_eval_v1.json`: 20 labeled Vietnamese queries written from known
  product titles plus 20 no-result queries. Biased toward product vocabulary;
  kept as the comparability set.
- `retrieval_eval_v2.json` (new holdout): 14 Vietnamese need-style queries
  written against 14 different products not used in v1, plus the same
  20 no-result queries (they depend on catalog coverage, not the index).
- The `vietnamese` column is the production path: the raw Vietnamese string is
  encoded with the `query: ` prefix. Reproduce with
  `PYTHONPATH=ai-agent/src python -m shopping.tests.evaluate_retrieval
  [--fixture ai-agent/src/shopping/tests/retrieval_eval_v2.json]` from the
  repository root in the `nexora-shopping` environment.

## Results

Fixture v1 (20 positives), Recall@5:

| Method | Baseline CLIP | E5-base |
| --- | ---: | ---: |
| Vietnamese query (production path) | 0.30 | **0.85 (17/20)** |
| Manually translated English query | 0.30 | 1.00 (20/20) |
| Reciprocal Rank Fusion of both | 0.30 | 0.95 (19/20) |

Fixture v2 holdout (14 positives), Recall@5:

| Method | E5-base |
| --- | ---: |
| Vietnamese query (production path) | **0.857 (12/14)** |
| Manually translated English query | 0.929 (13/14) |
| Reciprocal Rank Fusion of both | 0.857 (12/14) |

Combined Vietnamese production path: 29/34 queries (0.853) have their labeled
product inside the top 5. The v1 misses are the military camping backpack, the
car audio amplifier, and the leather work boot; the v2 misses are the packable
hiking backpack and the budget 15.6 inch notebook. Two of the five misses are
"ba lô" (backpack) need statements, and the rest are generic category terms
where several same-category products rank above the labeled target.

## Score ranges and thresholds

Best-candidate cosine on the no-result set is now **0.733–0.793**, versus
0.7577–0.9117 with CLIP. Positive top-1 scores span 0.791–0.859 and relevant
target scores 0.775–0.859. The groups barely touch (one positive top-1 0.791
below the highest negative 0.793), so a single cutoff still risks both failure
modes on this sample size. A ~0.79 threshold is a usable *soft* empty-result
signal but is not proven on an independently written set; do not hard-code a
production cutoff from this data yet.

## Limits and interpretation

v1 remains biased toward product vocabulary. v2 queries were also authored by
reading the catalog (same author, not blind to targets), so both sets overstate
live accuracy. The 20/20 overlap and 1.00 English columns stay diagnostics of
title-token signals, not acceptance scores. Still, the production-path gain is
consistent across two independently selected sets, which was the evidence gap
the v1 report left open. Next candidates if quality must rise further: a
lexical/BM25 layer fused with E5 rankings for "ba lô"-type misses, or a larger
E5 variant, both evaluated against new blind-written holdouts.
