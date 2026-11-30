import json
import os

import httpx


class LlmError(Exception):
    """The language model could not provide a usable response."""


class DeepSeek:
    def __init__(self):
        self.key = os.environ.get("DEEPSEEK_API_KEY", "")
        self.url = os.environ.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
        self.model = os.environ.get("DEEPSEEK_MODEL", "deepseek-flash")

    async def json_response(self, system: str, data: dict) -> dict:
        if not self.key:
            raise LlmError("DEEPSEEK_API_KEY is not configured")
        payload = {
            "model": self.model,
            "thinking": {"type": "disabled"},
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": json.dumps(data, ensure_ascii=False)},
            ],
            "max_tokens": 1500,
        }
        async with httpx.AsyncClient(timeout=30) as client:
            for attempt in range(2):
                try:
                    response = await client.post(
                        f"{self.url.rstrip('/')}/chat/completions",
                        headers={"Authorization": f"Bearer {self.key}"},
                        json=payload,
                    )
                    response.raise_for_status()
                    content = response.json()["choices"][0]["message"]["content"]
                    result = json.loads(content)
                    if isinstance(result, dict):
                        return result
                except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
                    if attempt:
                        break
        raise LlmError("DeepSeek did not return valid JSON")
