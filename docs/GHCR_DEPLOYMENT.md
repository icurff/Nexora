# Deploying to EC2 with GHCR

A push to `main` runs CI. After verification, GitHub Actions builds four Linux AMD64 images and publishes them to GHCR using the full commit SHA as the image tag. EC2 pulls those exact images and runs Compose. Pull requests run CI without publishing or deploying. No Git version tag is needed. The commit SHA is also retained in the image revision label.

Caddy serves `icurff.qzz.io` and proxies `/api/*` to backend. Backend calls the private recommendation container at `http://ai:8000` and shopping agent at `http://shopping-agent:8011`. PostgreSQL, Redis, shopping model cache and Caddy data use persistent volumes. Redis stores shopping-chat conversations and the shared cache. LightGCN model artifacts are mounted read-only from EC2 and are not published in the AI image.

## One-time setup

1. Point `icurff.qzz.io` to the EC2 public IP; allow TCP 80 and 443, plus SSH access for GitHub-hosted runners. Install Docker Engine and Compose on Ubuntu. The SSH user must run Docker without sudo; Docker group access grants root-equivalent privileges.
2. Create `~/nexora/.env.production` from `.env.production.example`, fill in PostgreSQL credentials, URL, separate authentication secrets, and any required provider credentials. Run `chmod 600 ~/nexora/.env.production`. The PostgreSQL URL uses host `postgres`; percent-encode special characters in its password.
3. Copy the desired compatible LightGCN model artifacts to EC2 outside Git and the images. For the catalog500 model, set `AI_MODEL_PATH` in `.env.production` to its absolute EC2 directory, for example `/home/ubuntu/nexora/artifacts/lightgcn_catalog500`. The AI process runs as UID 10001 and needs read access to the directory and files. Required files are `selected_model_for_serving.json`, `selected_user_embeddings.npy`, `selected_item_embeddings.npy`, `user_mapping.parquet`, `item_mapping.parquet`, and `popularity_scores.npy`; retain `hybrid_policy.json` if provided with the model. Use artifacts that correspond to the imported catalog and preserve source IDs. Do not retrain or reseed as part of deployment.
4. In GitHub environment `production`, add `EC2_HOST`, `EC2_USER`, and `EC2_SSH_PRIVATE_KEY`. Add the deployment public key to the EC2 user's `authorized_keys`. SSH uses port 22 and accepts the server host key on first connection without prior verification. Since each hosted runner is fresh, an attacker able to intercept that first connection could impersonate the server.
5. After publishing, check visibility of all four packages in GitHub Packages and set them to public if necessary. The images are `ghcr.io/<owner>/<repository>-backend`, `-frontend`, `-ai`, and `-shopping-agent`, all lowercase. Public images can be pulled without logging in. If the first deployment failed because a package was private, change visibility and rerun the failed deploy job. The job uses `GITHUB_TOKEN` with package write permission. See [GitHub package visibility](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility).

For shopping chat, set `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, `DEEPSEEK_BASE_URL`, `QDRANT_URL`, and `QDRANT_API_KEY` in `~/nexora/.env.production`. Use the existing Qdrant collection and `shopping_products` alias built for the deployed catalog; deploying does not index products. Set `SHOPPING_AGENT_URL=http://shopping-agent:8011` unless using a separately hosted agent. Keep credentials out of logs and do not commit the environment file. The agent downloads text and image embedding models when first used; outbound access, sufficient disk and memory are required. Downloads are retained in the `shopping_model_cache` volume, but initial requests can exceed the backend timeout. Recreate the service after updating environment settings.

The workflow does not initialize the database or seed data. Import a compatible dump manually into a new database and maintain backups. Never run `db:push` against a production database.

## Release

After the changes are committed and pushed to `main`, CI automatically publishes the images and deploys if all checks pass. Monitor the workflow in GitHub Actions. Image tags use the full SHA of the pushed commit. A push to another branch does not deploy.

## Manual deployment and operations

Each release is stored at `~/nexora/releases/<commit-sha>`. To deploy an existing release manually:

```bash
cd ~/nexora/releases/<commit-sha>
bash deploy.sh ghcr.io/<owner>/<repository> <commit-sha>
```

The script stores its nonsecret image prefix and tag in `.env.images`; subsequent `bash deploy.sh` calls reuse them. It pulls before recreating containers. For rollback, run the script in a retained older release; database and model artifacts are not rolled back.

```bash
docker compose --env-file .env.production --env-file .env.images -f compose.production.yml ps
docker compose --env-file .env.production --env-file .env.images -f compose.production.yml logs --tail=100
docker compose --env-file .env.production --env-file .env.images -f compose.production.yml logs --tail=100 shopping-agent
docker compose --env-file .env.production --env-file .env.images -f compose.production.yml exec -T ai python -c 'import json,urllib.request; d=json.load(urllib.request.urlopen("http://127.0.0.1:8000/health")); print(d); assert d["model_loaded"] is True'
```

Check the backend AI health endpoint, a real recommendation, and a signed-in shopping chat including a product search; process startup alone does not verify DeepSeek, Qdrant, models, or database integration. Only tracked files enter GitHub builds. Ignored local assets such as `frontend/public/real-catalog/` need separate provisioning. Release directories and image tags accumulate; do not delete database or Caddy volumes as routine cleanup.
