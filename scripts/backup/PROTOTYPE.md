# Backup prototype scope

## Objective

Create an independent, low-maintenance recovery copy of the repository's current working source. Prioritize fast recovery and minimal loss of unfinished work; do not preserve long history or collaboration metadata.

## Inventory observed while planning

At the time this plan was written, the repository had 11 branches including `main`, and two open pull requests (#116 and #117). Because branches can contain work before a PR is opened, the backup scope is every branch head, not merely the open PR heads.

The inventory is informational and must be generated dynamically by the future workflow; branch names and counts must never be hardcoded.

## Snapshot format

Proposed layout:

```text
medzo-backup-<UTC timestamp>/
  branches/
    <safe-branch-id>.tar
  metadata/
    manifest.json
    checksums.sha256
```

Each branch archive contains the repository tree at one exact commit SHA, excluding `.git` and Git history. Do not rely on a moving branch name while downloading: resolve the branch to a SHA first, then archive that exact SHA. The manifest maps the original branch name to its SHA and archive path.

The manifest also records:
- repository full name and default branch;
- backup timestamp and format version;
- branch name, exact commit SHA, archive filename, and archive size;
- minimal metadata for open PRs: number, title, source branch, base branch, and head SHA.

Do not store PR discussions, comments, reviews, Issues, Releases, tags, or old commit history. Avoid unsafe path construction from branch names; use stable generated archive IDs and preserve the original branch name only as manifest data.

## Capture and retention

Proposed triggers:
1. Push to any branch: refresh the latest snapshot for that branch.
2. Weekly scheduled run: create a dated checkpoint of `main` and refresh snapshots for all current branches.

Proposed retention:
- Keep one latest snapshot for each current branch.
- Keep four dated weekly `main` checkpoints.
- Retain a deleted branch's last snapshot until the retention cleanup has safely expired it; do not delete data just because a branch is temporarily absent during an API error or partial run.

A failed or incomplete run must never replace a previously verified snapshot. Upload to a temporary/staging name, verify checksum and archive structure, then promote it to the latest slot. Cleanup runs only after a successful complete backup.

Before enabling cleanup, measure archive sizes, branch count, Drive quota use, and expected retention footprint. Do not assume compressed size from GitHub's repository-size field.

## Google Drive and encryption

Drive is the independent destination. The pipeline should use a narrowly scoped OAuth integration with a durable refresh-token lifecycle. Do not use a personal Drive service account as if it automatically owned files in the user's Drive.

Encrypt each completed archive with `age` before upload. The workflow receives only the recipient public key. The private identity must be delivered to and retained by the owner outside GitHub and outside the backup Drive folder, with an offline copy. Never print it, upload it, or store it in repository files.

Store checksum sidecars alongside encrypted archives. Validate checksums before promotion. Validate decryption using an owner-held identity in a separate restore drill; do not place the private identity in CI merely to make CI decrypt production backups.

## Supabase and user data

This source-backup workflow must not connect to Supabase. It must not read database tables, Auth, logs, Storage, Edge Function secrets, or production settings. It must not add keep-alive traffic, polling, or recurring database work.

This deliberately protects the constrained Supabase Free resources, especially Logs. A separate Supabase data/Auth backup is deferred: ordinary CLI dumps and self-hosted restore instructions do not by themselves prove that a new managed Supabase project can be restored completely. Do not claim account/progress recovery until a disposable managed-project restore is demonstrated.

Secret values are not retrievable through the normal GitHub/Supabase configuration inventory. The owner must preserve them separately in an encrypted recovery note. Automation may record secret names only, never values. The age private key remains separate from that note and from Drive.

## Restore procedure

1. Obtain the encrypted archive and matching checksum sidecar from Drive.
2. Verify the checksum, then decrypt locally with the separately held age identity.
3. Validate the manifest and select the intended branch snapshot.
4. Extract into a new directory/repository; never overwrite production automatically.
5. Recreate the branch from the snapshot contents and record the original commit SHA in recovery notes. Since history is intentionally omitted, the restored branch starts a new Git history unless the owner later reconnects it to the original repository.
6. Install from the committed lockfile, run tests, and run the production build.
7. Reconfigure external services from the separately stored recovery note. Treat Supabase data/Auth restoration as a separate, not-yet-proven operation.

## Prototype acceptance checks

- [ ] Create and verify snapshots for `main` and at least one non-default branch.
- [ ] Resolve refs to immutable SHAs before archive creation.
- [ ] Include every branch returned by the repository branch inventory.
- [ ] Preserve minimal open-PR-to-branch mapping in the manifest.
- [ ] Archive structure is safe and does not permit branch-name path traversal.
- [ ] SHA-256 verification detects corruption.
- [ ] A test fixture can be encrypted and decrypted with age.
- [ ] A failed run cannot overwrite the last known-good snapshot.
- [ ] A disposable restore passes install, tests, and build.
- [ ] Supabase is never contacted by the workflow.
- [ ] Drive retention cleanup runs only after a complete, verified backup.

## Current implementation boundary

The current PR contains documentation and a checksum helper only. It does not yet create snapshots, configure OAuth, upload to Drive, schedule backups, or touch production services. Those steps require a separately reviewed implementation after this plan is accepted.
