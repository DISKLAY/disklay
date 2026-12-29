# Backup prototype (manual, non-production)

This directory contains a deliberately limited prototype. It does **not** connect to Supabase, Google Drive, or production secrets and it does not schedule backups.

## Goals

- Keep the backup workflow independent of the application runtime.
- Encrypt sensitive exports before they leave the runner.
- Verify archive integrity before considering an upload.
- Treat restoration as a separate, tested procedure.

## Current safety boundary

Do not run a database export against production from an unreviewed workflow. In particular:

- Do not print connection strings, tokens, SQL rows, password hashes, session tokens, or secret values in logs.
- Do not put plaintext dumps in GitHub Actions artifacts, caches, the repository, or Drive.
- Do not assume a generic `pg_dump` can be restored over a managed Supabase project.
- Do not restore `auth` or other Supabase-managed schemas into a live project.
- Do not change Supabase settings, migrations, secrets, or production data as part of this prototype.

## Required design decisions before automation

1. Confirm a supported export/import path for the exact Supabase recovery target (new managed Supabase project versus self-hosted Supabase).
2. Decide whether Auth recovery uses Supabase's supported project restore/clone capability or a separately validated procedure.
3. Inventory all required Edge Function secrets by **name only**; secret values must never be fetched or logged by automation.
4. Choose Google Drive OAuth with a durable refresh-token lifecycle and the narrowest practical Drive scope.
5. Define retention only after measuring actual encrypted archive sizes and Drive API quota use.

## Encryption

Use age with a recipient public key supplied through a GitHub Actions secret. Keep the matching identity/private key outside GitHub and outside the backup Drive folder, with at least one separate offline recovery copy.

The private key must never be added to repository files, workflow logs, artifacts, or Drive. Rotate by introducing a new recipient and validating a decrypt test before retiring the old identity.

## Prototype acceptance checks

- [ ] The source archive can be produced independently of Supabase.
- [ ] A test fixture can be encrypted and decrypted with age.
- [ ] SHA-256 checksums detect corruption.
- [ ] No plaintext fixture or private key is uploaded.
- [ ] A disposable restore target can be rebuilt and application-level checks pass.
- [ ] Supabase production usage and Logs are not increased by recurring prototype jobs.

## Not yet implemented

- Production database export.
- Auth export/restore.
- Google Drive OAuth/upload.
- Scheduled or push-triggered workflow.
- Retention/rotation.
- Production recovery automation.

These are intentionally deferred until their supported restore semantics and free-tier impact are verified.
