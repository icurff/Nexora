from __future__ import annotations

import unicodedata
from dataclasses import dataclass
from typing import Any, Sequence

from qdrant_client import QdrantClient
from sentence_transformers import SentenceTransformer


TEXT_MODEL_NAME = "intfloat/multilingual-e5-base"
IMAGE_MODEL_NAME = "clip-ViT-B-32"
TEXT_VECTOR_SIZE = 768
IMAGE_VECTOR_SIZE = 512
VECTOR_SIZES = {"text": TEXT_VECTOR_SIZE, "image": IMAGE_VECTOR_SIZE}
MAX_CANDIDATES = 500
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
RRF_K = 60


@dataclass(frozen=True)
class Candidate:
    source_id: str
    score: float
    matched_variant_sku: str | None = None
    matched_product_name: str | None = None


class Retriever:
    """Search the product collection and encode customer supplied images."""

    def __init__(
        self,
        qdrant_url: str,
        collection_alias: str = "shopping_products",
        text_model_name: str = TEXT_MODEL_NAME,
        image_model_name: str = IMAGE_MODEL_NAME,
        qdrant_api_key: str | None = None,
        client: Any | None = None,
        text_model: Any | None = None,
        image_model: Any | None = None,
    ) -> None:
        self.collection_alias = collection_alias
        self.client = client or QdrantClient(url=qdrant_url, api_key=qdrant_api_key)
        self.text_model = text_model or SentenceTransformer(text_model_name)
        self._image_model_instance = image_model
        self.image_model_name = image_model_name

    def encode_image(self, image_bytes: bytes) -> list[float]:
        """Return the CLIP image vector for temporary Redis conversation state."""
        from PIL import Image
        from io import BytesIO

        if not image_bytes or len(image_bytes) > MAX_IMAGE_BYTES:
            raise ValueError("Image must be between 1 byte and 5 MiB")
        with Image.open(BytesIO(image_bytes)) as image:
            if image.format not in ALLOWED_IMAGE_FORMATS:
                raise ValueError("Image format must be JPEG, PNG, or WebP")
            if image.width * image.height > MAX_IMAGE_PIXELS:
                raise ValueError("Image must not exceed 20 megapixels")
            image.load()
            vector = self._image_model().encode(
                image.convert("RGB"), normalize_embeddings=True
            )
        return [float(value) for value in vector]

    def _image_model(self) -> Any:
        if self._image_model_instance is None:
            self._image_model_instance = SentenceTransformer(self.image_model_name)
        return self._image_model_instance

    def search_text(self, query: str, limit: int = MAX_CANDIDATES) -> list[Candidate]:
        # E5 models expect a "query: " prefix on the query side of retrieval.
        vector = self.text_model.encode("query: " + query, normalize_embeddings=True)
        candidates = self._search(vector, "text", MAX_CANDIDATES)
        normalized_query = self._normalize_exact(query)
        exact_matches = [
            candidate
            for candidate in candidates
            if (candidate.matched_variant_sku and self._normalize_exact(candidate.matched_variant_sku) == normalized_query)
            or self._normalize_exact(candidate.matched_product_name or "") == normalized_query
        ]
        exact_source_ids = {candidate.source_id for candidate in exact_matches}
        ranked = exact_matches + [
            candidate
            for candidate in candidates
            if candidate.source_id not in exact_source_ids
        ]
        return ranked[: self._limit(limit)]

    def search_image_vector(
        self, vector: Sequence[float], limit: int = MAX_CANDIDATES
    ) -> list[Candidate]:
        return self._search(vector, "image", limit)

    def search_hybrid(
        self,
        query: str | None,
        image_vector: Sequence[float] | None,
        limit: int = MAX_CANDIDATES,
    ) -> list[Candidate]:
        limit = self._limit(limit)
        if not query and image_vector is None:
            return []
        if not query:
            return self.search_image_vector(image_vector if image_vector is not None else [], limit)
        if image_vector is None:
            return self.search_text(query, limit)

        text_results = self.search_text(query, limit)
        image_results = self.search_image_vector(image_vector, limit)
        fused: dict[str, tuple[float, Candidate]] = {}
        for results in (text_results, image_results):
            for rank, candidate in enumerate(results, start=1):
                score = 1.0 / (RRF_K + rank)
                total, best_candidate = fused.get(
                    candidate.source_id, (0.0, candidate)
                )
                fused[candidate.source_id] = (total + score, best_candidate)
        ordered = sorted(
            fused.items(), key=lambda item: (-item[1][0], item[0])
        )
        return [
            Candidate(
                source_id=source_id,
                score=score,
                matched_variant_sku=candidate.matched_variant_sku,
                matched_product_name=candidate.matched_product_name,
            )
            for source_id, (score, candidate) in ordered[:limit]
        ]

    def _search(
        self, vector: Sequence[float], vector_name: str, limit: int
    ) -> list[Candidate]:
        normalized_vector = [float(value) for value in vector]
        expected_size = VECTOR_SIZES.get(vector_name)
        if expected_size is None:
            raise ValueError(f"Unknown vector name: {vector_name}")
        if len(normalized_vector) != expected_size:
            raise ValueError(
                f"Expected a {expected_size}-dimensional vector for '{vector_name}'"
            )
        response = self.client.query_points(
            collection_name=self.collection_alias,
            query=normalized_vector,
            using=vector_name,
            limit=self._limit(limit),
            with_payload=True,
        )
        candidates = []
        for point in response.points:
            payload = point.payload or {}
            source_id = str(payload.get("source_id", ""))
            if source_id:
                candidates.append(
                    Candidate(
                        source_id=source_id,
                        score=float(point.score),
                        matched_variant_sku=payload.get("sku"),
                        matched_product_name=payload.get("name"),
                    )
                )
        return candidates

    @staticmethod
    def _normalize_exact(value: str) -> str:
        return " ".join(unicodedata.normalize("NFC", value).casefold().split())

    @staticmethod
    def _limit(limit: int) -> int:
        return max(1, min(limit, MAX_CANDIDATES))
