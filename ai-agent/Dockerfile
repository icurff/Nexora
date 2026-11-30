FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/src HF_HOME=/home/app/.cache/huggingface
WORKDIR /app

COPY requirements-shopping.txt ./
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements-shopping.txt \
    && useradd --system --uid 10001 --create-home app \
    && mkdir -p /home/app/.cache/huggingface \
    && chown -R app:app /home/app/.cache

COPY src/shopping ./src/shopping
USER app
EXPOSE 8011
CMD ["uvicorn", "shopping.main:app", "--host", "0.0.0.0", "--port", "8011"]
