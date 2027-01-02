#!/usr/bin/env bash
# Did the whole browser suite (e2e.yml) already pass on this commit, in the last 7 days? Prints true or false.
#   GH_TOKEN=... GITHUB_REPOSITORY=owner/repo .github/scripts/e2e-passed.sh <commit sha>
# Used by the nightly run and by a release (deploy.yml), so the same code is not tested twice.
# Only a run whose tests really ran counts: a night that was skipped is green too. And only a recent one: a new Chrome or
# a new base image can break the same commit. When in doubt (GitHub does not answer), false: the tests run.
set -euo pipefail

sha="${1:?commit sha}"
machines=3   # the jobs "Selenium against the compose stack (n of 3)" in e2e.yml
since="$(date -u -d '7 days ago' +%Y-%m-%dT%H:%M:%SZ)"

runs="$(gh run list -R "$GITHUB_REPOSITORY" --workflow e2e.yml --commit "$sha" --status success --limit 20 \
  --json databaseId,createdAt --jq ".[] | select(.createdAt >= \"$since\") | .databaseId")" || runs=""
for run in $runs; do
  passed="$(gh run view "$run" -R "$GITHUB_REPOSITORY" --json jobs \
    --jq '[.jobs[] | select((.name | startswith("Selenium")) and .conclusion == "success")] | length')" || passed=0
  if [ "$passed" -ge "$machines" ]; then
    echo "The whole suite passed on $sha: https://github.com/$GITHUB_REPOSITORY/actions/runs/$run" >&2
    echo true; exit 0
  fi
done
echo "No full run passed on $sha in the last 7 days." >&2
echo false
