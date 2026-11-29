FROM python:3.14-slim AS runtime
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 NEXORA_MODEL_DIR=/model
COPY requirements-serving.txt ./
RUN pip install --no-cache-dir -r requirements-serving.txt
COPY src ./src
RUN useradd --system --uid 10001 --no-create-home app
USER app
EXPOSE 8000
CMD ["uvicorn", "src.serving.main:app", "--host", "0.0.0.0", "--port", "8000"]
