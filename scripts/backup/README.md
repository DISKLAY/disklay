# Encrypted source backup

This PR prepares an independent encrypted source-backup pipeline for Google Drive. It does not connect to Supabase, read production data, or change application runtime behavior. The production workflow becomes active only after this PR is merged and the three Google OAuth secrets are configured in GitHub.

## Recovery objective and contents

Recover the latest working source with minimal loss and without depending on Supabase availability. Long Git history, releases, issues, and PR discussions are not recovery priorities.

Each snapshot contains:
- A source archive for every fetched repository branch head, including `main`, open PR branches, and branches not attached to a PR.
- The immutable commit SHA for each branch in `manifest.json`.
- Minimal metadata for open PRs whose source branch belongs to this repository (number, title, source branch, base branch, head SHA).
- SHA-256 checksums for every branch archive and the manifest, plus a separate checksum sidecar for the encrypted outer archive.

Snapshots contain committed repository trees, not `.git` or commit history. Branch names are metadata only; generated archive filenames are numeric and cannot become filesystem paths. PR comments, reviews, discussions, Issues, Releases, tags, and old commit history are out of scope.

The snapshot generator fails closed on Git submodules, Git LFS attributes, or `export-ignore` rules rather than silently creating incomplete archives. Plaintext staging is kept outside the repository and removed after encryption.

## Automatic capture schedule

The production workflow is configured to:
- Create a full snapshot after every push to `main` (including merges).
- Create a full snapshot when a same-repository PR targeting `main` is opened, reopened, or updated.
- Create a weekly checkpoint every Sunday at 03:17 UTC.
- Support a manual run from GitHub Actions.

Every run snapshots all fetched branch heads, not only the branch that triggered it. PR-triggered runs execute the workflow from trusted `main` code and only archive PR branch contents as data; they never check out or execute PR code. PRs from forks are intentionally excluded.

A branch that is not associated with an open PR is captured by the weekly full snapshot; it does not currently trigger an immediate backup on every push. This avoids exposing Drive credentials to arbitrary branch workflow changes.

## Google Drive upload and encryption

The runner:
1. Installs the pinned age v1.4.0 binary and verifies its release archive checksum.
2. Captures all branch refs and minimal same-repository open-PR metadata.
3. Encrypts the snapshot using only the public recipient in `BACKUP_AGE_RECIPIENT`.
4. Verifies the encrypted archive against its SHA-256 sidecar.
5. Refreshes a Google OAuth access token and uploads the encrypted archive plus sidecar using Drive resumable uploads.
6. Verifies the uploaded file sizes and Drive MD5 checksums.

The Drive folder is created automatically on first upload and reused by an app-specific marker. The OAuth scope is `https://www.googleapis.com/auth/drive.file`; the app can work with files it creates, rather than receiving broad access to the user's entire Drive. No service account is used.

Required GitHub Actions secrets:
- `BACKUP_AGE_RECIPIENT` — already configured; public age recipient only.
- `GOOGLE_DRIVE_CLIENT_ID`
- `GOOGLE_DRIVE_CLIENT_SECRET`
- `GOOGLE_DRIVE_REFRESH_TOKEN`

The Google OAuth consent app must not remain in External / Testing mode: Google documents that refresh tokens issued to external apps in Testing expire after 7 days. Publish the single-user app to Production before issuing the long-lived refresh token. The app requests only the Drive `drive.file` scope.

The private age identity must remain outside GitHub and outside the Drive backup folder, with a separate offline copy. Never print OAuth credentials, private keys, plaintext archives, or user data in workflow logs.

### One-time Google OAuth setup

1. In Google Cloud Console, create a small project for Medzo backups and enable the Google Drive API.
2. In Google Auth Platform, configure the consent screen for an External app and add only the scope `https://www.googleapis.com/auth/drive.file`.
3. Publish the app to **Production** before issuing the refresh token. Do not leave it in Testing: Google limits refresh tokens for External / Testing apps to 7 days.
4. Create an OAuth client ID of type **Web application** and add this authorized redirect URI: `https://developers.google.com/oauthplayground`.
5. Open [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/), open its settings, enable **Use your own OAuth credentials**, and enter the OAuth client ID and client secret from Google Cloud.
6. Request the `drive.file` scope, authorize the Google account that owns the backup Drive, and exchange the authorization code for tokens with offline access. Copy the refresh token from the token response.
7. In GitHub, open **Settings → Secrets and variables → Actions** and add `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, and `GOOGLE_DRIVE_REFRESH_TOKEN`. Do not send these values in chat or commit them to the repository.

The OAuth client and refresh token are used only by the trusted backup workflow. If Google requires additional verification or blocks the personal app, stop and review the exact message; do not broaden the requested Drive scope as a workaround.

## Retention

Automatic deletion is intentionally **not enabled yet**. First measure the real encrypted archive size and actual upload frequency in the Drive folder. Only then choose a bounded retention policy and test cleanup against files marked as Medzo backups. Until that is agreed and implemented, uploads accumulate; monitor the available Drive quota.

## Test workflows and security boundary

- `backup-prototype.yml` runs fixture tests only. It has no production secrets.
- `backup-restore-drill.yml` performs a full restore rehearsal with an ephemeral age key and read-only GitHub permissions. It never uses the production age key or Google credentials.
- `backup-to-drive.yml` is the only workflow that reads the production age recipient and Google OAuth secrets. It checks out trusted default-branch code, uses read-only repository permissions, and does not execute PR code.

The restore drill verifies the encrypted archive and all internal checksums, checks every branch tar, restores `main` and open PR source trees, initializes a fresh empty Git repository for checks that use `git ls-files`, then runs the repository's validation commands. This repository currently has no `npm run build` script; the drill runs the actual install, consistency, syntax, unit, and SQL checks available.

## Restore procedure

1. Download the encrypted archive and matching `.sha256` sidecar from the Medzo Backups folder in Drive.
2. Verify the pair with `verify-archive.sh`.
3. Decrypt locally with the separately held age identity.
4. Validate the manifest and select the intended branch snapshot.
5. Extract into a new directory/repository; never overwrite production automatically.
6. Recreate the branch from the snapshot contents and record its original commit SHA. Since history is intentionally omitted, the restored branch starts a new Git history.
7. Install from the committed lockfile and run the project's validation commands.
8. Reconfigure external services from the separately stored recovery note. Supabase data/Auth restoration remains a separate, unproven operation.

## Supabase boundary

The source-backup workflow must not connect to Supabase. It does not read database tables, Auth, logs, Storage, Edge Function secrets, or production settings. It adds no polling, keep-alive traffic, log exports, table scans, or backup writes. This protects the constrained Supabase Free resources, especially Logs.

A separate database/Auth backup is deferred until a tested recovery route into a new managed Supabase project exists. A generic `pg_dump` is not sufficient proof of managed-project disaster recovery.

## Current limitations

- Drive upload is implemented but cannot be tested end-to-end until the owner creates and configures the Google OAuth credentials in GitHub Actions secrets.
- Retention cleanup is not implemented; no Drive files are automatically deleted.
- Branches without an open PR are captured weekly, not on every individual push.
- Supabase database/Auth export and restore are out of scope.
- Full Git history, tags, Releases, Issues, and PR discussions are out of scope.
- Production deployment and automatic restore are out of scope.
