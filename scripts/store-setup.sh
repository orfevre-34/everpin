#!/usr/bin/env bash
# ストアへの提出に使うGoogle Cloudの設定を作る。Cloud Shellで1回だけ動かす。
# 途中で止まっても、もう一度動かせば続きから進む。鍵のファイルは作らない。
set -euo pipefail

REPO=orfevre-34/everpin
REPO_ID=1516548176
OWNER_ID=90015796
CONDITION="assertion.repository_id == '$REPO_ID' && assertion.repository_owner_id == '$OWNER_ID' && assertion.workflow_ref == '$REPO/.github/workflows/store.yml@refs/heads/main'"

retry() { # 作った直後のプロジェクトは、権限の反映に7分以上かかることがある
  local i log
  log=$(mktemp)
  for i in $(seq 1 40); do
    "$@" 2>"$log" && return
    echo "Google Cloudの反映を待っています ($i/40)" >&2
    sleep 20
  done
  cat "$log" >&2
  return 1
}

main() {
  local project number email pool
  project=$(gcloud projects list --filter='projectId:everpin-store-*' --format='value(projectId)' --limit=1)
  if [ -z "$project" ]; then
    project="everpin-store-$(od -An -N4 -tx1 /dev/urandom | tr -d ' \n')"
    gcloud projects create "$project" --name='Everpin Store'
  fi
  number=$(retry gcloud projects describe "$project" --format='value(projectNumber)')
  retry gcloud services enable chromewebstore.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project="$project"

  email="store-submit@$project.iam.gserviceaccount.com"
  gcloud iam service-accounts describe "$email" --project="$project" >/dev/null 2>&1 ||
    retry gcloud iam service-accounts create store-submit --display-name='Everpin Store' --project="$project"

  gcloud iam workload-identity-pools describe github --location=global --project="$project" >/dev/null 2>&1 ||
    retry gcloud iam workload-identity-pools create github --location=global --project="$project"
  gcloud iam workload-identity-pools providers describe everpin --workload-identity-pool=github --location=global --project="$project" >/dev/null 2>&1 ||
    retry gcloud iam workload-identity-pools providers create-oidc everpin \
      --workload-identity-pool=github --location=global --project="$project" \
      --issuer-uri=https://token.actions.githubusercontent.com \
      --attribute-mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id' \
      --attribute-condition="$CONDITION"

  pool="projects/$number/locations/global/workloadIdentityPools/github"
  retry gcloud iam service-accounts add-iam-policy-binding "$email" --project="$project" \
    --role=roles/iam.workloadIdentityUser \
    --member="principalSet://iam.googleapis.com/$pool/attribute.repository_id/$REPO_ID" >/dev/null

  printf '\n完了しました。次の2行を控えてください。\n\n%s\n%s\n' "$email" "$pool/providers/everpin"
}

main </dev/null
