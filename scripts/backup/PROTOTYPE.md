# Backup prototype scope

## Objective

Create an independent, low-maintenance recovery copy of the repository's current working source. Prioritize fast recovery and minimal loss of unfinished work; do not preserve long history or collaboration metadata.

## Inventory observed while planning

At the time this plan was written, the repository had 11 branches including `main`, and two open pull requests (#116 and #117). Because branches can contain work before a PR is opened, the backup scope is every branch head, not merely the open PR heads.

The inventory is informational and must be generated dynamically; branch names and counts are never hardcoded.

## Snapshot format

The generator creates one encrypted `tar.gz.age` file and a SHA-256 sidecar. Inside the encrypted archive:

```text
snapshot/
  branches/
    branch-001.tar
    branch-002.tar
    ...
  manifest.json
  checksums.sha256
```

Each branch archive contains the committed repository tree at one exact commit SHA, excluding `.git` and commit history. Refs are resolved to immutable SHAs before archiving. Numeric archive filenames prevent branch names from becoming paths. The manifest maps each original branch name to its SHA and archive filename.

The manifest records repository name, timestamp, format version, default branch, branch names/SHAs/archive sizes, and optionally the minimal open-PR mapping (number, title, source branch, base branch, head SHA). PR metadata is accepted from a caller-supplied JSON file and validated against the captured branch SHA. The generator does not yet query GitHub's PR API itself.

## Capture and retention

Proposed future triggers:
1. Push to any branch: refresh the latest snapshot for that branch.
2. Weekly scheduled run: create a dated checkpoint of `main` and refresh snapshots for all current branches.

Proposed retention:
- Keep one latest snapshot for each current branch.
- Keep four dated weekly `main` checkpoints.
- Retain a deleted branch's last snapshot until retention cleanup safely expires it; do not delete data just because a branch is temporarily absent during an API error or partial run.

A failed or incomplete run must never replace a previously verified snapshot. Upload to a temporary/staging name, verify checksum and archive structure, then promote it to the latest slot. Cleanup runs only after a successful complete backup.

Before enabling cleanup, measure archive sizes, branch count, Drive quota use, and expected retention footprint. Do not assume compressed size from GitHub's repository-size field.

## Google Drive and encryption

Drive is the intended independent destination, but OAuth and upload are not implemented. The snapshot generator accepts only an age public recipient key. The private identity must be delivered to and retained by the owner outside GitHub and outside the backup Drive folder, with an offline copy.

The generator stages plaintext files only in a temporary directory outside the repository, encrypts the packed snapshot, and removes staging files on completion. It refuses to overwrite an existing encrypted archive or checksum sidecar. It also fails closed on Git submodules, Git LFS attributes, or `export-ignore` rules rather than silently producing an incomplete snapshot. The external sidecar hashes the encrypted archive; the internal checksums hash branch tar files and the manifest.

The dedicated fixture workflow installs age, generates an ephemeral test keypair, and verifies encryption/decryption against a disposable Git repository. A second workflow performs an end-to-end restore drill against the actual repository: it fetches all branches, captures open-PR metadata, creates and decrypts a snapshot with an ephemeral key, verifies all checksums and branch tar archives, extracts `main` and open PR source trees, initializes a fresh empty Git repository for checks that use `git ls-files`, and runs the project's validation commands from the restored `main`. Neither workflow uses production keys or secrets.

## Supabase and user data

This source-backup workflow must not connect to Supabase. It must not read database tables, Auth, logs, Storage, Edge Function secrets, or production settings. It must not add keep-alive traffic, polling, or recurring database work.

This deliberately protects the constrained Supabase Free resources, especially Logs. A separate Supabase data/Auth backup is deferred: ordinary CLI dumps and self-hosted restore instructions do not by themselves prove that a new managed Supabase project can be restored completely. Do not claim account/progress recovery until a disposable managed-project restore is demonstrated.

Secret values are not retrievable through the normal GitHub/Supabase configuration inventory. The owner must preserve them separately in an encrypted recovery note. Automation may record secret names only, never values. The age private key remains separate from that note and from Drive.

## Restore procedure

1. Obtain the encrypted archive and matching checksum sidecar from the independent destination.
2. Verify the checksum, then decrypt locally with the separately held age identity.
3. Validate the manifest and select the intended branch snapshot.
4. Extract into a new directory/repository; never overwrite production automatically.
5. Recreate the branch from the snapshot contents and record the original commit SHA in recovery notes. Since history is intentionally omitted, the restored branch starts a new Git history unless the owner later reconnects it to the original repository.
6. Install from the committed lockfile and run the project's validation commands. This repository currently has no `npm run build` script; the drill runs function consistency, version consistency, syntax checks, unit tests, and SQL migration checks.
7. Reconfigure external services from the separately stored recovery note. Treat Supabase data/Auth restoration as a separate, not-yet-proven operation.

## Prototype acceptance checks

- [x] Create and verify snapshots for `main` and at least one non-default branch (automated fixture).
- [x] Resolve refs to immutable SHAs before archive creation.
- [x] Include all fetched local/origin branch heads in the snapshot.
- [x] Preserve optional open-PR-to-branch mapping in the manifest and reject stale head SHAs.
- [x] Use generated archive IDs rather than branch names in filesystem paths.
- [x] SHA-256 verification detects corruption.
- [x] Test workflow performs real age encryption and decryption with an ephemeral key.
- [x] A failed run cannot overwrite the last known-good snapshot.
- [x] A full repository restore passes dependency installation, all unit tests, and SQL migration checks (there is no build script in this repository).
- [x] Supabase is never contacted by the snapshot generator or its test workflow.
- [ ] Drive upload and retention cleanup are implemented and tested.

## Current implementation boundary

Implemented in this PR:
- branch snapshot generator with manifest, internal checksums, age encryption, and external checksum sidecar;
- checksum verifier that validates the requested archive/sidecar pair;
- automated fixture tests and a dedicated CI workflow using ephemeral age keys;
- an end-to-end restore-drill workflow covering all fetched branches and open PR source trees, with full validation from the restored default branch.

Not implemented:
- GitHub PR API collection in the snapshot generator itself (the restore-drill workflow collects and validates PR metadata externally);
- Google Drive OAuth/upload/retention;
- push-triggered or scheduled production backup jobs;
- Supabase database/Auth export and restore.

No production data, credentials, Supabase settings, or runtime application code are accessed or changed.
