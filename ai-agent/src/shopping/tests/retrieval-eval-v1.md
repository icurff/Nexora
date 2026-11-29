# Retrieval evaluation v1

## Data and method

- Source snapshot: `backend/prisma/nexora_catalog500.dump`, SHA-256 `1c8d10fbfc4662732d8c3c8cc4467237a4c19aadb73ed6df5b29d5444ffde04c`.
- Live Qdrant alias: `shopping_products`, resolved to collection `shopping_products_a05a8c6fe55e` with 500 points.
- Fixture: `retrieval_eval_v1.json`, 20 Vietnamese queries with one manually assigned relevant `retailrocket_item_id` each, plus 20 no-result queries for services and categories not sold by the catalog.
- Ground truth: positive IDs were selected by reading Qdrant payload names/categories and matching each Vietnamese request to one named product. All 20 IDs exist in the indexed snapshot. No-result means the user is asking for a service or item type absent from this product catalog.
- Metric: Recall@5 counts a positive query if its labeled source ID appears in the first five retrieval candidates. No-result queries have no relevant ID, so report their maximum CLIP similarity scores separately rather than treating retrieval as a hit.
- Reproduce with `PYTHONPATH=ai-agent/src python -m shopping.tests.evaluate_retrieval` from the repository root in the `nexora-shopping` environment.

## Results

| Retrieval ranking | Relevant targets in top 5 | Recall@5 |
| --- | ---: | ---: |
| Vietnamese query, multilingual CLIP | 6 / 20 | 0.30 |
| Manually translated English query, multilingual CLIP | 6 / 20 | 0.30 |
| Reciprocal Rank Fusion of both CLIP lists | 6 / 20 | 0.30 |
| English query/title token overlap, ties by CLIP score | 20 / 20 | 1.00 |

The no-result queries had a best-candidate CLIP score range of **0.7577–0.9117**. This overlaps scores for relevant products. For example, “sửa ống nước tại nhà” scored 0.840 while a relevant iPhone case query scored 0.835. A single cosine-score cutoff therefore cannot safely distinguish these groups on this sample.

The Vietnamese CLIP misses include the backpack target outside top 500, the security DVR at rank 112, the children's book at rank 33, and other targets absent from top 5. Several unrelated generic catalog items repeatedly rank near the top. English CLIP alone and bilingual RRF did not correct the overall recall.

## Limits and interpretation

The 20 positive queries were manually authored from the known product titles, and their English versions were translated with those target products in view. The 20/20 lexical result is therefore an optimistic diagnostic, not an independent quality estimate. It shows that catalog-title tokens contain strong matching signals when the retrieval query uses the same product vocabulary. It does not prove that a live language model will consistently produce those translations or that token overlap will handle unseen paraphrases.

The negative set tests out-of-catalog services and product types. It does not cover every ambiguous query, products with missing descriptions, or newly added catalog data. Use a separate human-reviewed holdout set with query writers blind to target titles before selecting production thresholds. Keep the current evidence as a retrieval failure signal for the Vietnamese CLIP path, not as a final acceptance score.

No production retrieval code or Qdrant data was changed during this evaluation.
