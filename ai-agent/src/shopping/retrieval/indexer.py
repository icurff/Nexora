from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import subprocess
import uuid
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, UnidentifiedImageError
from qdrant_client import QdrantClient, models
from sentence_transformers import SentenceTransformer

from .retriever import (
    ALLOWED_IMAGE_FORMATS,
    IMAGE_MODEL_NAME,
    IMAGE_VECTOR_SIZE,
    MAX_IMAGE_PIXELS,
    TEXT_MODEL_NAME,
    TEXT_VECTOR_SIZE,
)


TABLES = ("categories", "products", "product_variants", "product_images", "image_assets")
NAMESPACE = uuid.UUID("64d8410c-a3a4-4ea3-93b1-594e819b2c53")
COLLECTION_ALIAS = "shopping_products"


@dataclass
class ProductRecord:
    source_id: str
    name: str
    description: str
    category_name: str
    brand: str
    sku: str
    options: str
    image_path: Path | None


def decode_copy_field(value: str) -> str | None:
    if value == r"\N":
        return None
    escapes = {"b": "\b", "f": "\f", "n": "\n", "r": "\r", "t": "\t", "v": "\v", "\\": "\\"}
    decoded: list[str] = []
    index = 0
    while index < len(value):
        if value[index] != "\\" or index + 1 == len(value):
            decoded.append(value[index])
            index += 1
            continue
        following = value[index + 1]
        if following in escapes:
            decoded.append(escapes[following])
            index += 2
        elif following in "01234567":
            digits = value[index + 1 : index + 4]
            match = re.match(r"[0-7]{1,3}", digits)
            decoded.append(chr(int(match.group(0), 8)))
            index += 1 + len(match.group(0))
        elif following == "x":
            match = re.match(r"[0-9a-fA-F]{1,2}", value[index + 2 :])
            if match:
                decoded.append(chr(int(match.group(0), 16)))
                index += 2 + len(match.group(0))
            else:
                decoded.append("x")
                index += 2
        else:
            decoded.append(following)
            index += 2
    return "".join(decoded)


def read_table(
    dump_path: Path,
    table: str,
    pg_restore: str,
    pg_restore_container: str | None = None,
) -> list[dict[str, str | None]]:
    command = [pg_restore, "--data-only", "--table", table, "--file=-", str(dump_path)]
    restore_options: dict[str, object] = {}
    if pg_restore_container:
        command = [
            "docker",
            "exec",
            "-i",
            pg_restore_container,
            "pg_restore",
            "--data-only",
            "--table",
            table,
            "--file=-",
        ]
        restore_options["input"] = dump_path.read_bytes()
    result = subprocess.run(
        command,
        check=True,
        capture_output=True,
        **restore_options,
    )
    output = result.stdout.decode("utf-8") if isinstance(result.stdout, bytes) else result.stdout
    rows: list[dict[str, str | None]] = []
    columns: list[str] | None = None
    reading_copy = False

    def append_row(raw_row: str) -> None:
        if columns is None:
            return
        values = [decode_copy_field(field) for field in raw_row.split("\t")]
        if len(values) != len(columns):
            raise ValueError(f"Unexpected COPY row width in {table}: {len(values)} fields")
        rows.append(dict(zip(columns, values)))

    pending_row: str | None = None
    for line in output.splitlines():
        if not reading_copy:
            match = re.match(r"COPY public\.\w+ \((.*?)\) FROM stdin;", line)
            if match:
                columns = next(csv.reader([match.group(1)], skipinitialspace=True))
                reading_copy = True
            continue
        if line == r"\.":
            if pending_row is not None:
                append_row(pending_row)
                pending_row = None
            reading_copy = False
            continue
        if columns is None:
            continue
        starts_new_row = re.match(r"\d+\t", line) is not None
        if starts_new_row and pending_row is not None:
            append_row(pending_row)
            pending_row = line
        elif pending_row is None:
            pending_row = line
        else:
            pending_row += "\n" + line
    return rows


def load_products(
    dump_path: Path,
    image_root: Path,
    pg_restore: str,
    pg_restore_container: str | None = None,
) -> list[ProductRecord]:
    tables = {
        table: read_table(dump_path, table, pg_restore, pg_restore_container)
        for table in TABLES
    }
    categories = {row["id"]: row for row in tables["categories"]}
    assets = {row["id"]: row for row in tables["image_assets"]}
    variants: dict[str, list[dict[str, str | None]]] = {}
    for row in tables["product_variants"]:
        if row.get("deleted_at") is None:
            variants.setdefault(str(row["product_id"]), []).append(row)
    images: dict[str, list[dict[str, str | None]]] = {}
    for row in tables["product_images"]:
        images.setdefault(str(row["product_id"]), []).append(row)

    records = []
    for product in tables["products"]:
        if product.get("status") != "ACTIVE" or not product.get("retailrocket_item_id"):
            continue
        product_id = str(product["id"])
        category = categories.get(product.get("category_id"), {})
        sku_rows = variants.get(product_id, [])
        first_sku = sku_rows[0] if sku_rows else {}
        image_rows = sorted(
            images.get(product_id, []),
            key=lambda row: (
                row.get("sort_order") != "0",
                row.get("sort_order") or "0",
            ),
        )
        image_path = None
        for image in image_rows:
            asset = assets.get(image.get("image_asset_id"), {})
            path = urlsplit(asset.get("public_url") or "").path.lstrip("/")
            candidate = (image_root / path).resolve()
            if candidate.is_relative_to(image_root.resolve()) and candidate.is_file():
                image_path = candidate
                break
        records.append(
            ProductRecord(
                source_id=str(product["retailrocket_item_id"]),
                name=str(product.get("name") or ""),
                description=str(product.get("description") or ""),
                category_name=str(category.get("name") or ""),
                brand=str(product.get("seed_brand") or ""),
                sku=str(first_sku.get("sku") or ""),
                options=str(first_sku.get("options") or "{}"),
                image_path=image_path,
            )
        )
    source_ids = [record.source_id for record in records]
    if len(records) != 500 or len(set(source_ids)) != len(records):
        raise ValueError(f"Expected 500 unique active source IDs, got {len(records)} records")
    return records


def text_for_product(record: ProductRecord) -> str:
    # SKU and options precede the description so they survive the E5 512-token truncation.
    fields = [record.name, record.category_name, record.brand, record.sku, record.options, record.description]
    return "\n".join(value.strip() for value in fields if value.strip())


def image_vector(model: SentenceTransformer, path: Path) -> list[float] | None:
    try:
        with Image.open(path) as image:
            if image.format not in ALLOWED_IMAGE_FORMATS:
                return None
            if image.width * image.height > MAX_IMAGE_PIXELS:
                return None
            image.load()
            vector = model.encode(image.convert("RGB"), normalize_embeddings=True)
        return [float(value) for value in vector]
    except (OSError, UnidentifiedImageError):
        return None


def image_vectors(
    model: SentenceTransformer,
    records: list[ProductRecord],
    batch_size: int = 32,
) -> dict[str, list[float]]:
    vectors: dict[str, list[float]] = {}
    pending: list[tuple[str, Image.Image]] = []

    def encode_pending() -> None:
        if not pending:
            return
        embeddings = model.encode(
            [image for _, image in pending],
            normalize_embeddings=True,
            batch_size=batch_size,
        )
        vectors.update(
            {
                source_id: [float(value) for value in embedding]
                for (source_id, _), embedding in zip(pending, embeddings)
            }
        )
        pending.clear()

    for record in records:
        if record.image_path is None:
            continue
        try:
            with Image.open(record.image_path) as image:
                if image.format not in ALLOWED_IMAGE_FORMATS:
                    continue
                if image.width * image.height > MAX_IMAGE_PIXELS:
                    continue
                image.load()
                pending.append((record.source_id, image.convert("RGB")))
        except (OSError, UnidentifiedImageError):
            continue
        if len(pending) >= batch_size:
            encode_pending()
    encode_pending()
    return vectors


def collection_name(dump_sha: str, text_model_name: str, image_model_name: str) -> str:
    signature = hashlib.sha256(
        f"{dump_sha}:{text_model_name}:{image_model_name}".encode()
    ).hexdigest()[:12]
    return f"shopping_products_{signature}"


def ensure_collection(client: QdrantClient, name: str) -> None:
    existing = {collection.name for collection in client.get_collections().collections}
    if name not in existing:
        client.create_collection(
            collection_name=name,
            vectors_config={
                "text": models.VectorParams(size=TEXT_VECTOR_SIZE, distance=models.Distance.COSINE),
                "image": models.VectorParams(size=IMAGE_VECTOR_SIZE, distance=models.Distance.COSINE),
            },
        )


def switch_alias(client: QdrantClient, target: str) -> None:
    aliases = client.get_aliases().aliases
    operations = [
        models.DeleteAliasOperation(delete_alias=models.DeleteAlias(alias_name=alias.alias_name))
        for alias in aliases
        if alias.alias_name == COLLECTION_ALIAS
    ]
    operations.append(
        models.CreateAliasOperation(
            create_alias=models.CreateAlias(collection_name=target, alias_name=COLLECTION_ALIAS)
        )
    )
    client.update_collection_aliases(change_aliases_operations=operations)


def index_dump(
    dump_path: Path,
    image_root: Path,
    qdrant_url: str,
    qdrant_api_key: str | None = None,
    pg_restore: str = "pg_restore",
    pg_restore_container: str | None = None,
    text_model_name: str = TEXT_MODEL_NAME,
    image_model_name: str = IMAGE_MODEL_NAME,
) -> dict[str, object]:
    dump_sha = hashlib.sha256(dump_path.read_bytes()).hexdigest()
    records = load_products(dump_path, image_root, pg_restore, pg_restore_container)
    text_model = SentenceTransformer(text_model_name)
    image_model = SentenceTransformer(image_model_name)
    client = QdrantClient(url=qdrant_url, api_key=qdrant_api_key)
    name = collection_name(dump_sha, text_model_name, image_model_name)
    ensure_collection(client, name)

    texts = [text_for_product(record) for record in records]
    # E5 models expect a "passage: " prefix on the indexed documents.
    text_vectors = text_model.encode(
        ["passage: " + text for text in texts],
        normalize_embeddings=True,
        batch_size=32,
    )
    product_image_vectors = image_vectors(image_model, records, batch_size=32)
    points = []
    for record, text_vector in zip(records, text_vectors):
        vectors = {"text": [float(value) for value in text_vector]}
        image_vector_for_product = product_image_vectors.get(record.source_id)
        if image_vector_for_product is not None:
            vectors["image"] = image_vector_for_product
        points.append(
            models.PointStruct(
                id=str(uuid.uuid5(NAMESPACE, record.source_id)),
                vector=vectors,
                payload={
                    "source_id": record.source_id,
                    "name": record.name,
                    "category": record.category_name,
                    "brand": record.brand,
                    "sku": record.sku,
                    "options": record.options,
                    "dump_sha256": dump_sha,
                    "text_model": text_model_name,
                    "image_model": image_model_name,
                },
            )
        )
    client.upload_points(collection_name=name, points=points, batch_size=32, wait=True)
    switch_alias(client, name)
    return {
        "dump_sha256": dump_sha,
        "collection": name,
        "alias": COLLECTION_ALIAS,
        "products": len(points),
        "images": len(product_image_vectors),
        "image_coverage": len(product_image_vectors) / len(points),
        "text_model": text_model_name,
        "image_model": image_model_name,
    }


def main() -> None:
    import os

    parser = argparse.ArgumentParser(description="Index the Nexora 500-product dump in Qdrant")
    parser.add_argument("--dump", type=Path, required=True)
    parser.add_argument("--image-root", type=Path, required=True)
    parser.add_argument(
        "--qdrant-url",
        default=os.environ.get("QDRANT_URL", "http://127.0.0.1:6333"),
    )
    parser.add_argument(
        "--qdrant-api-key",
        default=os.environ.get("QDRANT_API_KEY") or None,
    )
    parser.add_argument("--pg-restore", default="pg_restore")
    parser.add_argument(
        "--pg-restore-container",
        help="Run pg_restore in this running Docker container and stream the dump to stdin",
    )
    arguments = parser.parse_args()
    report = index_dump(
        arguments.dump,
        arguments.image_root,
        arguments.qdrant_url,
        arguments.qdrant_api_key,
        arguments.pg_restore,
        arguments.pg_restore_container,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
