from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import numpy as np

from shopping.retrieval import Candidate, Retriever
from shopping.retrieval import indexer


def test_read_table_rejoins_multiline_copy_values(monkeypatch, tmp_path: Path):
    dump = tmp_path / "catalog.dump"
    dump.write_bytes(b"test dump")
    sql = (
        "COPY public.products (id, description) FROM stdin;\n"
        "1\tfirst line\n"
        " second line\n"
        "2\t\\N\n"
        "\\.\n"
    )

    monkeypatch.setattr(
        indexer.subprocess,
        "run",
        lambda *args, **kwargs: SimpleNamespace(stdout=sql.encode("utf-8")),
    )

    rows = indexer.read_table(dump, "products", "pg_restore", "postgres")

    assert rows == [
        {"id": "1", "description": "first line\n second line"},
        {"id": "2", "description": None},
    ]


class FakeTextModel:
    def encode(self, value, normalize_embeddings=True, batch_size=None):
        if isinstance(value, list):
            return np.tile(np.array([[1.0] + [0.0] * 767]), (len(value), 1))
        return np.array([1.0] + [0.0] * 767)


class FakeQdrantSearch:
    def query_points(self, collection_name, query, using, limit, with_payload):
        source_ids = ["text-only", "shared"] if using == "text" else ["image-only", "shared"]
        points = [
            SimpleNamespace(
                payload={"source_id": source_id, "name": source_id, "sku": None},
                score=0.9 - index * 0.1,
            )
            for index, source_id in enumerate(source_ids)
        ]
        return SimpleNamespace(points=points[:limit])


def test_hybrid_search_fuses_rankings_and_keeps_product_details():
    retriever = Retriever(
        qdrant_url="http://unused",
        client=FakeQdrantSearch(),
        text_model=FakeTextModel(),
    )

    candidates = retriever.search_hybrid("balo", [0.5] * 512)

    assert [candidate.source_id for candidate in candidates] == [
        "shared",
        "image-only",
        "text-only",
    ]
    assert candidates[0].matched_product_name == "shared"


class FakeIndexClient:
    def __init__(self):
        self.collections: set[str] = set()
        self.points: dict[str, dict[str, object]] = {}
        self.alias_target: str | None = None

    def get_collections(self):
        return SimpleNamespace(
            collections=[SimpleNamespace(name=name) for name in self.collections]
        )

    def create_collection(self, collection_name, vectors_config):
        self.collections.add(collection_name)

    def upload_points(self, collection_name, points, batch_size, wait):
        self.points.update({point.id: point for point in points})

    def get_aliases(self):
        aliases = []
        if self.alias_target:
            aliases.append(SimpleNamespace(alias_name="shopping_products"))
        return SimpleNamespace(aliases=aliases)

    def update_collection_aliases(self, change_aliases_operations):
        self.alias_target = change_aliases_operations[-1].create_alias.collection_name


def test_reindex_reuses_points_and_switches_alias_to_same_snapshot(monkeypatch, tmp_path):
    dump = tmp_path / "catalog.dump"
    dump.write_bytes(b"stable snapshot")
    records = [
        indexer.ProductRecord("source-1", "Product One", "description", "Category", "", "", "{}", None),
        indexer.ProductRecord("source-2", "Product Two", "description", "Category", "", "", "{}", None),
    ]
    client = FakeIndexClient()
    monkeypatch.setattr(indexer, "load_products", lambda *args: records)
    monkeypatch.setattr(indexer, "SentenceTransformer", lambda model_name: FakeTextModel())
    monkeypatch.setattr(indexer, "QdrantClient", lambda **kwargs: client)

    first = indexer.index_dump(dump, tmp_path, "http://unused")
    point_ids_after_first = set(client.points)
    second = indexer.index_dump(dump, tmp_path, "http://unused")

    assert first["collection"] == second["collection"]
    assert client.collections == {first["collection"]}
    assert set(client.points) == point_ids_after_first
    assert len(client.points) == 2
    assert client.alias_target == first["collection"]
