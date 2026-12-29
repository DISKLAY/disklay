# Backup plan (GitHub-first, non-production prototype)

This directory documents the recovery plan and contains small verification helpers. The current PR does **not** connect to Supabase or Google Drive, read production data, add credentials, or schedule jobs.

## Recovery objective

Recover the latest working source with minimal loss and without depending on Supabase availability. Long Git history, releases, issues, and PR discussions are not recovery priorities.

## What the backup should contain

- A source snapshot of `main` at an exact commit SHA.
- A source snapshot of every non-default branch at its exact commit SHA. This includes open PR branches and branches that have not yet been attached to a PR.
- A small manifest with repository name, backup timestamp, branch name, commit SHA, default branch, and minimal open-PR mapping (number, title, source branch, base branch, head SHA).
- Recovery instructions and a non-secret inventory of required GitHub/Supabase configuration names.
- SHA-256 checksums for every archive.

Snapshots contain the repository tree, not the `.git` directory or commit history. The manifest preserves the branch/commit mapping needed to reconstruct working branches. PR comments, reviews, discussions, Issues, Releases, tags, and old commit history are intentionally out of scope.

## Capture and retention policy (proposed)

- On every push to a repository branch, capture the new head of that branch. A push to `main` therefore captures the latest production source; pushes to work branches protect unfinished work before merge.
- Run a weekly checkpoint as a fallback for missed events and retain a small number of dated `main` snapshots.
- Keep the latest snapshot for each existing branch, plus four weekly `main` checkpoints. Do not retain an unbounded archive of every push.
- Measure real compressed/encrypted sizes before enabling retention cleanup. The available Drive capacity is ample relative to the reported database size, but repository archives and branch count must be measured rather than guessed.
- A deleted branch should not be removed from backup storage immediately; expire its last snapshot only under the documented retention policy.

Exact triggers, retention counts, and cleanup implementation remain proposals until tested with a disposable Drive folder.

## Storage and encryption

Google Drive is the independent backup destination. Supabase must not be used by the GitHub backup pipeline.

Use `age` encryption before upload. The GitHub Actions runner receives only the public recipient key. The matching private identity stays outside GitHub and outside Drive, with a separate offline recovery copy. Never print secrets, private keys, plaintext exports, or user data in workflow logs.

A SHA-256 check detects accidental corruption; it does not replace an age decryption test. Keep encrypted archives and checksum sidecars together.

## Secrets and service configuration

Automation must never try to read secret values from GitHub or Supabase. Maintain a separate encrypted recovery note/inventory containing the values the owner explicitly saves, plus the names of required settings. This includes the admin allowlist and credentials needed to redeploy Edge Functions and reconnect integrations.

Do not put the private age identity in that same Drive backup. It must remain independently recoverable.

## Supabase boundary

Supabase is not part of the routine source-backup job. No database polling, keep-alive calls, log exports, table scans, or backup writes should be added to production. This avoids spending the project's constrained Supabase quotas, especially Logs.

A separate database/Auth backup is deferred until a tested, supported recovery route into a new managed Supabase project exists. A generic `pg_dump` is not sufficient proof of managed-project disaster recovery. The application should remain usable offline if Supabase is unavailable; sync and admin-only functions may be temporarily unavailable.

## Restore target and validation

Restore into a new GitHub repository or disposable branch first; do not overwrite the production repository automatically. Reconstruct `main` and the selected work branches from the matching snapshots and manifest, then run the documented install, test, and build commands.

Before calling this a working backup system, verify:
- [ ] Snapshot creation works for `main` and a non-default branch.
- [ ] The manifest maps every archived branch to the exact source SHA.
- [ ] Archives contain all tracked source/assets/configuration needed to build, including lockfiles and GitHub workflow files.
- [ ] No plaintext archive or private key reaches Drive or logs.
- [ ] SHA-256 detects a deliberately corrupted archive.
- [ ] An owner-held age identity successfully decrypts a test archive.
- [ ] A disposable restore can install dependencies, pass tests, and build.
- [ ] A deleted or renamed branch does not cause the wrong snapshot to be restored.
- [ ] The workflow does not access Supabase or increase its usage/Logs.

## Explicitly out of scope

- Full Git history, tags, Releases, Issues, PR comments/reviews/discussions.
- Supabase database/Auth export and restore.
- Production build artifact backup for the first iteration; source plus lockfile and build workflow should be sufficient unless a restore drill shows otherwise.
- Automatic production deployment or automatic restore.
- Any changes to production Supabase settings, secrets, migrations, or data.
