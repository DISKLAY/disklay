# Backup prototype scope

The first implementation deliberately validates the safety primitives, not production backup.

## Proposed artifact layout

```text
medzo-backup-<UTC timestamp>/
  repository.bundle
  database/
    roles.sql
    schema.sql
    data.sql
    auth-data.sql          # only if a supported export path is confirmed
  metadata/
    manifest.json
    checksums.sha256
```

All files above must be packed and encrypted before upload. The manifest must contain metadata only (timestamp, source commit, tool versions, file sizes, checksums); never credentials or user data.

## Important Supabase distinction

A logical PostgreSQL dump and a managed Supabase project restore are not interchangeable. The ordinary Supabase CLI dump has managed-schema exclusions. Auth data and Auth service configuration require a specifically supported recovery procedure. A self-hosted restore test does not prove that the same dump can be imported into a new managed Supabase project.

Therefore the first production-capable iteration must not claim full disaster recovery until a disposable managed-project recovery test proves account login, application data, Edge Functions, and admin authorization.

## Resource policy

- No polling, keep-alive calls, log exports, or frequent table scans.
- No recurring database job in this prototype.
- One manually initiated export per approved test.
- Measure database egress and execution time before setting a schedule.
- Never add backup-related writes or log volume to the production app.
