#!/usr/bin/env bash
set -euo pipefail

# Verify an encrypted snapshot without decrypting or exposing its contents.
# Usage: verify-archive.sh <archive.tar.gz.age> <archive.tar.gz.age.sha256>
if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <archive.tar.gz.age> <sha256-file>" >&2
  exit 2
fi

archive=$1
checksum_file=$2

command -v sha256sum >/dev/null 2>&1 || {
  echo "Missing required command: sha256sum" >&2
  exit 127
}

[[ -f "$archive" ]] || { echo "Archive not found" >&2; exit 2; }
[[ -f "$checksum_file" ]] || { echo "Checksum file not found" >&2; exit 2; }

archive_dir=$(cd "$(dirname "$archive")" && pwd)
checksum_dir=$(cd "$(dirname "$checksum_file")" && pwd)
[[ "$archive_dir" == "$checksum_dir" ]] || {
  echo "Archive and checksum file must be in the same directory" >&2
  exit 2
}

archive_name=$(basename "$archive")
checksum_name=$(basename "$checksum_file")
[[ $(wc -l < "$checksum_file") -eq 1 ]] || {
  echo "Checksum file must contain exactly one entry" >&2
  exit 2
}
read -r expected actual < "$checksum_file"
[[ "$expected" =~ ^[0-9a-f]{64}$ && "$actual" == "$archive_name" ]] || {
  echo "Checksum file does not describe the requested archive" >&2
  exit 2
}

(
  cd "$archive_dir"
  sha256sum --check --status "$checksum_name"
) || {
  echo "Checksum verification failed" >&2
  exit 1
}

echo "Checksum OK. Decryption still requires the separately held age identity."
