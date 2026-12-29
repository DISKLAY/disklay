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

The production workflow is configured for:
1. Every push to `main` (including merges): create a full snapshot of all fetched branch heads.
2. Same-repository PR opened/reopened/synchronize events targeting `main`: create a full snapshot with minimal PR metadata.
3. Weekly Sunday checkpoint at 03:17 UTC: create a full snapshot of all fetched branch heads.
4. Manual workflow dispatch.

Branches without an open PR are included in every full snapshot, but their individual pushes do not trigger immediate runs; they are captured by the weekly checkpoint. This is a deliberate security trade-off: the privileged workflow must execute trusted default-branch code and must not expose Drive credentials to arbitrary branch workflow changes.

Automatic retention cleanup is not enabled. First measure actual encrypted archive size and upload frequency. A bounded retention policy will be chosen and tested before any old Drive backup is deleted. Until then, uploads accumulate and Drive quota should be monitored.

A failed or incomplete run never overwrites an existing Drive file: each snapshot has a unique timestamp/SHA filename, and the uploader verifies the archive SHA-256 before upload and checks the uploaded size and Drive MD5 checksum. The archive and sidecar are uploaded as a pair; if sidecar upload fails, the newly uploaded archive is deleted where possible. Older backups are never touched by the upload job.

## Google Drive and encryption

The repository now includes a Google Drive uploader and a dedicated production workflow. The uploader uses OAuth refresh-token flow with the narrow `drive.file` scope, creates/reuses an app-marked `Medzo Backups` folder, performs resumable uploads, verifies the archive SHA-256 before upload, and verifies Drive file size and MD5 after upload. The uploader never downloads or reads unrelated Drive files. It does not use a service account.

Required GitHub Actions secrets are `BACKUP_AGE_RECIPIENT`, `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, and `GOOGLE_DRIVE_REFRESH_TOKEN`. The external Google OAuth app must be published to Production before the long-lived refresh token is issued; external apps in Testing receive refresh tokens that expire after 7 days. The production workflow cannot be fully tested until those owner-managed credentials are configured.

The production workflow is the only workflow that reads the production age recipient and Google OAuth secrets. It checks out trusted default-branch code and never checks out or executes PR code. The unprivileged fixture workflow has no production secrets. The restore drill uses only an ephemeral key and read-only GitHub permissions.

The snapshot generator stages plaintext files only in a temporary directory outside the repository, encrypts the packed snapshot, and removes staging files on completion. It refuses to overwrite an existing encrypted archive or checksum sidecar. It also fails closed on Git submodules, Git LFS attributes, or `export-ignore` rules rather than silently producing an incomplete snapshot. The external sidecar hashes the encrypted archive; the internal checksums hash branch tar files and the manifest.

The dedicated fixture workflow installs pinned age v1.4.0, generates an ephemeral test keypair, and verifies encryption/decryption against a disposable Git repository. A second workflow performs an end-to-end restore drill against the actual repository: it fetches all branches, captures open-PR metadata, creates and decrypts a snapshot with an ephemeral key, verifies all checksums and branch tar archives, extracts `main` and open PR source trees, initializes a fresh empty Git repository for checks that use `git ls-files`, and runs the project's validation commands from the restored `main`. Neither test workflow uses production keys or secrets.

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
- [ ] Google Drive upload has passed an end-to-end test using the owner's OAuth credentials.
- [ ] Retention policy is agreed, implemented, and tested; no automatic deletion is enabled yet.

## Current implementation boundary

Implemented in this PR:
- branch snapshot generator with manifest, internal checksums, age encryption, and external checksum sidecar;
- checksum verifier that validates the requested archive/sidecar pair;
- automated fixture tests and a dedicated CI workflow using ephemeral age keys and no production secrets;
- an end-to-end restore-drill workflow covering all fetched branches and open PR source trees, with full validation from the restored default branch;
- Google Drive OAuth refresh-token uploader with resumable encrypted-file upload and post-upload integrity checks;
- trusted production workflow for main pushes, same-repository PR updates, weekly checkpoints, and manual runs;
- security separation between unprivileged branch tests and the privileged default-branch backup workflow.

Not yet complete:
- owner-managed Google OAuth credentials must be created and added as GitHub Actions secrets;
- first real upload and owner-key decryption from the Drive copy;
- retention policy and cleanup (intentionally disabled pending actual size measurement and explicit agreement);
- Supabase database/Auth export and restore.

No Supabase production data, credentials, settings, or runtime application code are accessed or changed.
