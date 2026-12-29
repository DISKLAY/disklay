# Backup plan (GitHub-first, non-production prototype)

This directory contains the source snapshot generator, checksum verifier, end-to-end restore rehearsal, and recovery plan. The current PR does **not** connect to Supabase or Google Drive, read production data, use production credentials, or schedule backups.

## Recovery objective

Recover the latest working source with minimal loss and without depending on Supabase availability. Long Git history, releases, issues, and PR discussions are not recovery priorities.

## What the snapshot contains

- A source archive for every fetched branch head, including `main`, open PR branches, and branches not attached to a PR.
- An immutable commit SHA for each branch in `manifest.json`.
- Minimal open-PR mapping (number, title, source branch, base branch, head SHA), when supplied by the caller.
- SHA-256 checksums for every branch archive and the manifest, plus a separate checksum sidecar for the encrypted outer archive.

Snapshots contain the committed repository tree, not the `.git` directory or commit history. Branch names are metadata only; generated archive filenames are numeric and cannot become filesystem paths. PR comments, reviews, discussions, Issues, Releases, tags, and old commit history are out of scope.

## Current snapshot generator

Run from a Git working copy after fetching all branches (for example, in CI with `actions/checkout` and `fetch-depth: 0`):

```bash
node scripts/backup/create-snapshot.mjs \
  --output /tmp/medzo-source.tar.gz.age \
  --recipient "$AGE_RECIPIENT" \
  --repository "DISKLAY/disklay" \
  --default-branch "main" \
  --pull-requests-file /tmp/open-pull-requests.json
```

The pull-request file is optional. It must be a JSON array with entries containing `number`, `title`, `headBranch`, `baseBranch`, and `headSha`. The generator checks that each PR head branch and SHA match the snapshot; stale metadata makes the run fail rather than recording a misleading mapping.

The generator resolves refs to commit SHAs before archiving, creates one tar per branch, writes the manifest and inner checksums, packs the snapshot, encrypts it with `age`, and creates an external SHA-256 sidecar. It refuses to proceed if a branch contains Git submodules, Git LFS attributes, or `export-ignore` rules, because those could make a source archive incomplete. Temporary plaintext staging files are kept outside the repository and removed after the run. Publishing uses non-overwriting file creation: an existing archive or sidecar is never replaced.

Verify an archive and sidecar without decrypting:

```bash
bash scripts/backup/verify-archive.sh \
  /path/to/medzo-source.tar.gz.age \
  /path/to/medzo-source.tar.gz.age.sha256
```

The verifier checks that the sidecar names exactly the requested archive and that its SHA-256 matches. Decryption still requires the owner's separately held age identity.

## Capture and retention policy (proposed, not automated)

- On every push to a repository branch, capture the new head of that branch.
- Run a weekly checkpoint as a fallback and retain a small number of dated `main` snapshots.
- Keep the latest snapshot for each existing branch, plus four weekly `main` checkpoints.
- Measure real compressed/encrypted sizes before enabling retention cleanup. Do not infer the final size from GitHub's repository-size field.
- A deleted branch should not be removed from backup storage immediately; expire its last snapshot only under the documented retention policy.

The PR contains two test-only workflows: a fixture-level encryption test and a full repository restore drill. They run on relevant pushes to executable backup code and can be started manually once the workflow files are present on the default branch; neither uploads archives, creates scheduled production backups, nor performs retention cleanup. Exact operational triggers and retention remain proposals until tested with a disposable Drive folder.

## Storage and encryption

Google Drive is the intended independent destination, but no Drive integration is implemented yet. Supabase must not be used by the GitHub source-backup pipeline.

The GitHub Actions runner receives only the age public recipient key. The matching private identity stays outside GitHub and outside Drive, with a separate offline recovery copy. Never print secrets, private keys, plaintext exports, or user data in workflow logs.

The fixture test and full restore drill create temporary age keypairs. The restore drill snapshots every fetched branch, captures open-PR metadata, verifies the encrypted archive and all inner checksums, checks every branch tar, restores `main` and open PR source trees, then runs the repository's validation commands from the restored `main`. Neither workflow uses the owner's production identity.

## Secrets and service configuration

Automation must never try to read secret values from GitHub or Supabase. Maintain a separate encrypted recovery note/inventory containing values the owner explicitly saves, plus the names of required settings. This includes the admin allowlist and credentials needed to redeploy Edge Functions and reconnect integrations.

Do not put the private age identity in that same Drive backup. It must remain independently recoverable.

## Supabase boundary

Supabase is not part of the routine source-backup job. No database polling, keep-alive calls, log exports, table scans, or backup writes should be added to production. This avoids spending the project's constrained Supabase quotas, especially Logs.

A separate database/Auth backup is deferred until a tested, supported recovery route into a new managed Supabase project exists. A generic `pg_dump` is not sufficient proof of managed-project disaster recovery. The application should remain usable offline if Supabase is unavailable; sync and admin-only functions may be temporarily unavailable.

## Restore target and validation

Restore into a new GitHub repository or disposable branch first; do not overwrite the production repository automatically. Reconstruct `main` and selected work branches from matching snapshots and the manifest, then run the documented install and validation commands. This repository currently has no `npm run build` script, so the drill runs the checks that actually exist: function consistency, version consistency, JavaScript syntax, unit tests, and SQL migration checks.

Before calling this a working backup system, verify:
- [ ] Snapshot creation works for `main` and a non-default branch.
- [ ] The manifest maps every archived branch to the exact source SHA.
- [ ] Archives contain all tracked source/assets/configuration needed to build, including lockfiles and GitHub workflow files.
- [ ] No plaintext archive or private key reaches Drive or logs.
- [ ] SHA-256 detects a deliberately corrupted archive.
- [ ] An owner-held age identity successfully decrypts a test archive.
- [x] A full repository restore can install dependencies, pass all unit tests, and pass SQL migration checks (build script is not defined in this repository).
- [ ] A deleted or renamed branch does not cause the wrong snapshot to be restored.
- [ ] The eventual upload workflow does not access Supabase or increase its usage/Logs.

## Explicitly out of scope

- Full Git history, tags, Releases, Issues, PR comments/reviews/discussions.
- Supabase database/Auth export and restore.
- Production build artifact backup for the first iteration; source plus lockfile and build workflow should be sufficient unless a restore drill shows otherwise.
- Automatic production deployment or automatic restore.
- Any changes to production Supabase settings, secrets, migrations, or data.
