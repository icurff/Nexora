from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path

from shopping.retrieval import Retriever


STOP_WORDS = {"a", "an", "and", "by", "for", "from", "in", "of", "on", "the", "to", "use", "with"}


def tokens(value: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", value.casefold())) - STOP_WORDS


def reciprocal_rank_fusion(first, second, limit: int = 5) -> list[str]:
    scores: dict[str, float] = {}
    for results in (first, second):
        for rank, candidate in enumerate(results, start=1):
            scores[candidate.source_id] = scores.get(candidate.source_id, 0.0) + 1 / (60 + rank)
    return sorted(scores, key=lambda source_id: (-scores[source_id], source_id))[:limit]


def recall_at_five(retriever: Retriever, items: list[dict[str, object]]) -> dict[str, object]:
    results = []
    for item in items:
        query = str(item["query"])
        english_query = str(item["english_query"])
        expected = set(map(str, item["relevant_source_ids"]))
        vietnamese = retriever.search_text(query, 500)
        english = retriever.search_text(english_query, 500)
        lexical_reranked = sorted(
            vietnamese,
            key=lambda candidate: (
                -len(tokens(english_query) & tokens(candidate.matched_product_name or "")),
                -candidate.score,
                candidate.source_id,
            ),
        )
        ranked = {
            "vietnamese": [candidate.source_id for candidate in vietnamese[:5]],
            "english": [candidate.source_id for candidate in english[:5]],
            "bilingual_rrf": reciprocal_rank_fusion(vietnamese, english),
            "english_title_overlap": [candidate.source_id for candidate in lexical_reranked[:5]],
        }
        ranks = {}
        for method in ("vietnamese", "english", "bilingual_rrf", "english_title_overlap"):
            candidates = ranked[method]
            ranks[method] = next(
                (rank for rank, source_id in enumerate(candidates, start=1) if source_id in expected),
                None,
            )
        results.append({"query": query, "relevant_source_ids": sorted(expected), "top5": ranked, "ranks": ranks})

    summary = {}
    for method in ("vietnamese", "english", "bilingual_rrf", "english_title_overlap"):
        hits = sum(result["ranks"][method] is not None for result in results)
        summary[method] = {"hits": hits, "total": len(items), "recall_at_5": hits / len(items)}
    return {"summary": summary, "queries": results}


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate product retrieval against a labeled fixture")
    parser.add_argument(
        "--fixture",
        type=Path,
        default=Path(__file__).with_name("retrieval_eval_v1.json"),
        help="Fixture JSON with positive_queries and no_result_queries",
    )
    arguments = parser.parse_args()
    fixture = json.loads(arguments.fixture.read_text(encoding="utf-8"))
    retriever = Retriever(
        qdrant_url=os.environ.get("QDRANT_URL", "http://127.0.0.1:6333"),
        qdrant_api_key=os.environ.get("QDRANT_API_KEY") or None,
    )
    positives = recall_at_five(retriever, fixture["positive_queries"])
    negatives = []
    for query in fixture["no_result_queries"]:
        best = retriever.search_text(query, 1)
        negatives.append(
            {"query": query, "highest_score": best[0].score if best else None}
        )
    print(
        json.dumps(
            {
                "fixture": arguments.fixture.name,
                "collection": fixture["collection"],
                "snapshot": fixture["snapshot"],
                "positive": positives,
                "no_result": negatives,
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
