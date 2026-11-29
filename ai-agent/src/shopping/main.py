import base64
import binascii
from functools import lru_cache
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from shopping.agent.llm import DeepSeek, LlmError
from shopping.agent.prompts import PLAN, RESPOND

app = FastAPI(title="Nexora Shopping Assistant")
llm = DeepSeek()


@lru_cache(maxsize=1)
def get_retriever():
    import os
    from shopping.retrieval import Retriever

    return Retriever(
        qdrant_url=os.environ.get("QDRANT_URL", "http://127.0.0.1:6333"),
        qdrant_api_key=os.environ.get("QDRANT_API_KEY") or None,
    )


class PlanRequest(BaseModel):
    text: str = Field(default="", max_length=2000)
    context: dict[str, Any] = Field(default_factory=dict)
    imageBase64: str | None = None
    imageVector: list[float] | None = None


class RespondRequest(BaseModel):
    text: str
    intent: dict[str, Any]
    products: list[dict[str, Any]]


class ImageSearchRequest(BaseModel):
    imageBase64: str


@app.post("/shopping/plan")
async def plan(request: PlanRequest):
    try:
        result = await llm.json_response(PLAN, {
            "text": request.text,
            "context": request.context,
            "hasImage": bool(request.imageBase64 or request.imageVector),
            "newImage": bool(request.imageBase64),
        })
    except LlmError as exc:
        raise HTTPException(503, "Language model unavailable") from exc
    if result.get("action") not in {"reply", "clarify", "search", "inspect", "compare"}:
        raise HTTPException(502, "Invalid language model response")
    filters = result.get("filters")
    if not isinstance(filters, dict):
        filters = {}
    result["filters"] = filters
    source_ids = result.get("sourceIds")
    result["sourceIds"] = source_ids if isinstance(source_ids, list) else []
    if request.imageBase64:
        try:
            image = base64.b64decode(request.imageBase64, validate=True)
            if len(image) > 5 * 1024 * 1024:
                raise ValueError("Image too large")
            result["imageVector"] = await run_in_threadpool(get_retriever().encode_image, image)
        except (ValueError, binascii.Error) as exc:
            raise HTTPException(400, "Invalid image") from exc
        except Exception as exc:
            raise HTTPException(400, "Cannot decode image") from exc
    vector = result.get("imageVector") or request.imageVector
    if result["action"] == "search":
        if vector and (result.get("useImage") or request.imageBase64):
            query = filters.get("query") or None
        else:
            query = (filters.get("query") or request.text) if request.text.strip() else None
        try:
            retriever = get_retriever()
            if vector and (result.get("useImage") or request.imageBase64):
                candidates = await run_in_threadpool(retriever.search_hybrid, query, vector, 500)
            else:
                if not query:
                    raise HTTPException(400, "A text query or image is required")
                candidates = await run_in_threadpool(retriever.search_text, query, 500)
            result["candidates"] = [
                {"sourceId": item.source_id, "score": item.score}
                for item in candidates
            ]
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(503, "Product search unavailable") from exc
    return result


@app.post("/shopping/image-search")
async def image_search(request: ImageSearchRequest):
    """Encode a customer image and rank products by image similarity."""
    try:
        image = base64.b64decode(request.imageBase64, validate=True)
        if len(image) > 5 * 1024 * 1024:
            raise ValueError("Image too large")
        vector = await run_in_threadpool(get_retriever().encode_image, image)
        candidates = await run_in_threadpool(
            get_retriever().search_image_vector, vector, 500
        )
    except (ValueError, binascii.Error) as exc:
        raise HTTPException(400, "Invalid image") from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "Product search unavailable") from exc
    return {
        "candidates": [
            {"sourceId": item.source_id, "score": item.score}
            for item in candidates
        ]
    }


@app.post("/shopping/respond")
async def respond(request: RespondRequest):
    try:
        result = await llm.json_response(RESPOND, request.model_dump())
    except LlmError as exc:
        raise HTTPException(503, "Language model unavailable") from exc
    text = result.get("text")
    ids = result.get("selectedSourceIds")
    allowed = {str(product.get("sourceId")) for product in request.products}
    if not isinstance(text, str) or not text.strip() or not isinstance(ids, list):
        raise HTTPException(502, "Invalid language model response")
    # Deduplicate and cap the card count; unknown IDs still fail closed.
    normalized_ids: list[str] = []
    for item in ids:
        source_id = str(item)
        if source_id not in normalized_ids:
            normalized_ids.append(source_id)
    unknown = [item for item in normalized_ids if item not in allowed]
    if unknown:
        print(
            "respond rejected: unknown ids", unknown[:8],
            "| allowed", sorted(allowed)[:16],
        )
        raise HTTPException(502, "Unknown product in language model response")
    return {"text": text, "selectedSourceIds": normalized_ids[:4]}
