#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
if [ ! -f .env.production ]; then
  echo "Missing .env.production in $(pwd)" >&2
  exit 1
fi
if [ "$#" -eq 2 ]; then
  IMAGE_PREFIX=$1
  IMAGE_TAG=$2
  case "$IMAGE_PREFIX" in ghcr.io/*) ;; *) echo "Expected a ghcr.io image prefix" >&2; exit 1 ;; esac
  case "$IMAGE_PREFIX$IMAGE_TAG" in *[!a-z0-9./:_-]*) echo "Invalid image name or tag" >&2; exit 1 ;; esac
  printf 'IMAGE_PREFIX=%s\nIMAGE_TAG=%s\n' "$IMAGE_PREFIX" "$IMAGE_TAG" > .env.images
elif [ "$#" -ne 0 ] || [ ! -f .env.images ]; then
  echo "Usage: bash deploy.sh ghcr.io/owner/repository commit-sha" >&2
  exit 1
fi
compose=(docker compose --env-file .env.production --env-file .env.images -f compose.production.yml)
"${compose[@]}" config --quiet
"${compose[@]}" pull
"${compose[@]}" up -d --no-build --remove-orphans
