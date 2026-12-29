#!/usr/bin/env bash
set -euo pipefail

# End-to-end recovery rehearsal using a temporary age key.
# No production key, Supabase credentials, or external storage is used.
if [[ $# -ne 1 ]]; then
  echo "Usage: restore-drill.sh <open-pull-requests.json>" >&2
  exit 2
fi

repo_root=$(git rev-parse --show-toplevel)
pr_file=$(realpath "$1")
work_dir=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/medzo-restore-drill.XXXXXX")
trap 'rm -rf "$work_dir"' EXIT

identity="$work_dir/test-identity.txt"
recipient=$(age-keygen -o "$identity" 2>/dev/null | sed -n 's/^# public key: //p')
if [[ -z "$recipient" ]]; then
  recipient=$(age-keygen -y "$identity")
fi

archive="$work_dir/repository-snapshot.tar.gz.age"
node "$repo_root/scripts/backup/create-snapshot.mjs" \
  --output "$archive" \
  --recipient "$recipient" \
  --repository "${GITHUB_REPOSITORY:-DISKLAY/disklay}" \
  --pull-requests-file "$pr_file"

bash "$repo_root/scripts/backup/verify-archive.sh" "$archive" "$archive.sha256"

encrypted_package="$work_dir/snapshot.tar.gz"
age --decrypt --identity "$identity" --output "$encrypted_package" "$archive"

snapshot_dir="$work_dir/unpacked"
mkdir -p "$snapshot_dir"
tar -xzf "$encrypted_package" -C "$snapshot_dir"

(
  cd "$snapshot_dir"
  sha256sum --check --strict checksums.sha256
)

manifest="$snapshot_dir/manifest.json"
default_branch=$(jq -er '.defaultBranch' "$manifest")
branch_count=$(jq -er '.branches | length' "$manifest")
pr_count=$(jq -er '.pullRequests | length' "$manifest")

if (( branch_count < 2 )); then
  echo "Restore drill requires main and at least one additional branch" >&2
  exit 1
fi

# Check every branch archive, including unfinished work, before extracting any tree.
while IFS= read -r relative_archive; do
  [[ "$relative_archive" =~ ^branches/branch-[0-9]{3,}\.tar$ ]] || {
    echo "Unexpected archive path in manifest" >&2
    exit 1
  }
  tar -tf "$snapshot_dir/$relative_archive" >/dev/null
done < <(jq -er '.branches[].archive | "branches/" + .' "$manifest")

default_archive=$(jq -er --arg branch "$default_branch" '.branches[] | select(.name == $branch) | .archive' "$manifest")
restore_dir="$work_dir/restored-default-branch"
mkdir -p "$restore_dir"
tar -xf "$snapshot_dir/branches/$default_archive" -C "$restore_dir"

# The snapshot intentionally has no .git history. Recreate an empty repository
# so repository checks that enumerate files with git ls-files still work.
git -C "$restore_dir" init --quiet
git -C "$restore_dir" add -A

for required in package.json package-lock.json AGENTS.md; do
  [[ -f "$restore_dir/$required" ]] || {
    echo "Restored default branch is missing required file: $required" >&2
    exit 1
  }
done

# Confirm each open PR maps to a captured branch and that its archive is extractable.
while IFS= read -r pr_branch; do
  [[ -n "$pr_branch" ]] || continue
  pr_archive=$(jq -er --arg branch "$pr_branch" '.branches[] | select(.name == $branch) | .archive' "$manifest")
  pr_restore="$work_dir/pr-$(printf '%s' "$pr_branch" | sha256sum | cut -c1-12)"
  mkdir -p "$pr_restore"
  tar -xf "$snapshot_dir/branches/$pr_archive" -C "$pr_restore"
  [[ -f "$pr_restore/package.json" && -f "$pr_restore/package-lock.json" ]] || {
    echo "Open PR branch is missing project manifests: $pr_branch" >&2
    exit 1
  }
done < <(jq -r '.pullRequests[].sourceBranch' "$manifest")

echo "Snapshot inventory: $branch_count branches, $pr_count open PRs, default branch '$default_branch'."
echo "Installing and validating the restored default branch (not the checkout)."
(
  cd "$restore_dir"
  npm ci
  npm run check:functions
  npm run check:version
  npm run check:syntax
  npm test
  npm run test:sql
)

echo "Restore drill passed: encrypted archive verified, all branch archives readable, default branch restored and validated."
