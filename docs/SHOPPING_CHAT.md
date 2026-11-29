# Shopping assistant local setup

The shopping assistant uses the existing NestJS catalog, PostgreSQL and frontend,
plus Redis for account-scoped conversations and Qdrant for product vectors.
Conversations expire 30 minutes after the last accepted user message. The
Redis store includes the most recent image vector, not the uploaded image.
Product vectors live in a Qdrant Cloud collection; no local Qdrant container
is needed.

## Start dependencies

From the repository root, start the existing local PostgreSQL instance and
Redis:

```powershell
docker compose up -d postgres redis
```

Run the backend and frontend locally using their existing npm commands. Add
`REDIS_URL=redis://localhost:6379` and
`SHOPPING_AGENT_URL=http://localhost:8011` to `backend/.env`.
Keep the existing database and authentication settings.

## Prepare the Python environment

```powershell
conda create -n nexora-shopping python=3.12
conda activate nexora-shopping
python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r ai-agent/requirements-shopping.txt
```

Set `DEEPSEEK_API_KEY`, `QDRANT_URL` and `QDRANT_API_KEY` in `ai-agent/.env`;
optional settings are shown in `ai-agent/.env.example`. The Qdrant values are
the cloud endpoint and its API key. The embedding models are downloaded on
first use.

Build the index from the checked-in PostgreSQL dump and the local product
images. The command reads the dump through the PostgreSQL container; it does
not restore the database. The ignored `frontend/public/real-catalog` image
files must be available on the machine. `QDRANT_URL` and `QDRANT_API_KEY` come
from the environment, so run the command with those variables set.

```powershell
$env:PYTHONPATH = 'ai-agent/src'
python -m shopping.retrieval.indexer --dump backend/prisma/nexora_catalog500.dump --image-root frontend/public --pg-restore-container nexora-postgres-1
```

Review the product and image counts printed by the command. If the Compose
project uses a different PostgreSQL container name, supply that name instead.
Rebuild the index when the dump or embedding model changes. Prices and
availability come from the live Catalog at request time.

Start the shopping service from the repository root:

```powershell
$env:PYTHONPATH = 'ai-agent/src'
python -m uvicorn shopping.main:app --host 127.0.0.1 --port 8011 --env-file ai-agent/.env
```

The shopping service is separate from the LightGCN recommendation service.
Sign in to the storefront and open the chat widget. A new product must be
included in an updated dump and indexed before semantic search can find it.

Retrieval quality is tracked with labeled fixtures in
`ai-agent/src/shopping/tests/retrieval-eval-v2.md`; the Vietnamese production
path reached Recall@5 0.85 (fixture v1) and 0.857 (holdout v2) with the
multilingual E5 text encoder. The public storefront search bar also accepts an
image (button or Ctrl+V) and runs an image-similarity search immediately.

## Caching

Redis stores two kinds of data. Account-scoped conversation state lives under
`nexora:shopping-chat:*` — one key and one lock per account, so any number of
users chat in parallel without touching each other's conversations. Shared
cache entries live under `nexora:cache:*` and are identical for every account:
product snapshots resolved from the Catalog (`nexora:cache:chat-product:<id>`,
60 s TTL; misses 30 s) and image-search candidates keyed by image hash
(`nexora:cache:image-search:<sha256>`, 5 min TTL). The shared cache is used
only for unfiltered resolutions; requests with price bounds, option
requirements or availability checks always read from PostgreSQL so constrained
answers never show stale data. Cache failures are ignored and the source of
truth remains the database, so a Redis outage degrades performance instead of
breaking chat or search.
