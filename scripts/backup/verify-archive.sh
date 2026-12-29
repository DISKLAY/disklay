#!/usr/bin/env bash
set -euo pipefail

# Verify an already-encrypted archive without exposing its contents.
# Usage: verify-archive.sh <archive.age> <sha256-file>
if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <archive.age> <sha256-file>" >&2
  exit 2
fi

archive=$1
checksum_file=$2

for command in age sha256sum; do
  command -v "$command" >/dev/null 2>&1 || {
    echo "Missing required command: $command" >&2
    exit 127
  }
done

[[ -f "$archive" ]] || { echo "Archive not found" >&2; exit 2; }
[[ -f "$checksum_file" ]] || { echo "Checksum file not found" >&2; exit 2; }

sha256sum --check --status "$checksum_file" || {
  echo "Checksum verification failed" >&2
  exit 1
}

echo "Checksum OK. Cryptographic decryption still requires a separately held age identity."
