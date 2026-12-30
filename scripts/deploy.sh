#!/usr/bin/env bash
set -Eeuo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"

# An explicit deployment already covers the post-merge hook triggered by its pull.
if [[ "${1:-}" == "--skip-pull" && "${JOBTAILOR_DEPLOY_PULL:-}" == "1" ]]; then
  exit 0
fi
if [[ "${1:-}" != "--skip-pull" ]]; then
  JOBTAILOR_DEPLOY_PULL=1 git pull --ff-only
fi

if [[ ! -f .env.production ]]; then
  cp .env.production.example .env.production
  chmod 600 .env.production
  echo "Created .env.production. AI configuration is currently disabled."
fi

sudo docker compose build jobtailor
base_path=/job
if ! sudo docker compose run --rm --no-deps --pull never -T --env NEXT_PUBLIC_BASE_PATH="$base_path" --entrypoint node jobtailor --input-type=module - \
    < "$project_dir/scripts/smoke-standalone.mjs"; then
  echo "The new JobTailor image failed its resume checks. The current deployment is still running if it was already started." >&2
  exit 1
fi
sudo docker compose up -d --no-build --pull never --remove-orphans

for attempt in {1..20}; do
  if curl --fail --silent "http://127.0.0.1:3200$base_path/api/health" >/dev/null; then
    echo "JobTailor is healthy at http://127.0.0.1:3200$base_path"
    exit 0
  fi
  sleep 3
done

echo "Deployment finished, but the health check failed." >&2
sudo docker compose logs --tail=100 jobtailor >&2
exit 1
