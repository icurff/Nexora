from dataclasses import dataclass

from fastapi.testclient import TestClient

from shopping import main
from shopping.agent.llm import LlmError


@dataclass
class Candidate:
    source_id: str
    score: float


class FakeRetriever:
    def encode_image(self, image):
        return [0.25] * 512

    def search_hybrid(self, query, image_vector, limit):
        assert len(image_vector) == 512
        return [Candidate("100", 0.8)]

    def search_text(self, query, limit):
        return [Candidate("100", 0.7)]

    def search_image_vector(self, vector, limit):
        return [Candidate("100", 0.9)]


def test_plan_searches_with_existing_image_vector(monkeypatch):
    async def fake_llm(*args):
        return {"action": "search", "filters": {"query": "balo"}, "useImage": True}

    monkeypatch.setattr(main.llm, "json_response", fake_llm)
    monkeypatch.setattr(main, "get_retriever", lambda: FakeRetriever())
    response = TestClient(main.app).post(
        "/shopping/plan", json={"text": "giống ảnh", "imageVector": [0.1] * 512}
    )
    assert response.status_code == 200
    assert response.json()["candidates"][0]["sourceId"] == "100"


def test_image_search_ranks_by_image_similarity(monkeypatch):
    import base64

    monkeypatch.setattr(main, "get_retriever", lambda: FakeRetriever())
    payload = base64.b64encode(b"fake-image").decode("ascii")
    response = TestClient(main.app).post(
        "/shopping/image-search", json={"imageBase64": payload}
    )
    assert response.status_code == 200
    assert response.json()["candidates"][0] == {"sourceId": "100", "score": 0.9}


def test_image_search_rejects_invalid_base64(monkeypatch):
    monkeypatch.setattr(main, "get_retriever", lambda: FakeRetriever())
    response = TestClient(main.app).post(
        "/shopping/image-search", json={"imageBase64": "!!!not-base64!!!"}
    )
    assert response.status_code == 400


def test_respond_rejects_unknown_product(monkeypatch):
    async def fake_llm(*args):
        return {"text": "Đây là sản phẩm", "selectedSourceIds": ["999"]}

    monkeypatch.setattr(main.llm, "json_response", fake_llm)
    response = TestClient(main.app).post(
        "/shopping/respond",
        json={"text": "tư vấn", "intent": {}, "products": [{"sourceId": "100"}]},
    )
    assert response.status_code == 502


def test_respond_deduplicates_and_caps_selected_ids(monkeypatch):
    async def fake_llm(*args):
        return {
            "text": "Đây là sản phẩm",
            "selectedSourceIds": ["100", "100", "100", "100", "100"],
        }

    monkeypatch.setattr(main.llm, "json_response", fake_llm)
    response = TestClient(main.app).post(
        "/shopping/respond",
        json={"text": "tư vấn", "intent": {}, "products": [{"sourceId": "100"}]},
    )
    assert response.status_code == 200
    assert response.json()["selectedSourceIds"] == ["100"]


def test_unavailable_language_model_is_reported(monkeypatch):
    async def failed(*args):
        raise LlmError("unavailable")

    monkeypatch.setattr(main.llm, "json_response", failed)
    response = TestClient(main.app).post("/shopping/plan", json={"text": "chào"})
    assert response.status_code == 503
