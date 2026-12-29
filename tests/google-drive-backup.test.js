import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { verifyPair } from '../scripts/backup/google-drive.mjs';

async function withTempDir(run) {
  const directory = await mkdtemp(join(tmpdir(), 'medzo-drive-backup-test-'));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('Drive uploader accepts an encrypted archive with its exact SHA-256 sidecar', async () => {
  await withTempDir(async (directory) => {
    const archive = join(directory, 'medzo-source-test.tar.gz.age');
    const sidecar = `${archive}.sha256`;
    const bytes = Buffer.from('opaque encrypted archive fixture');
    const digest = createHash('sha256').update(bytes).digest('hex');
    await writeFile(archive, bytes);
    await writeFile(sidecar, `${digest}  ${basename(archive)}\\n`);

    assert.equal(await verifyPair(archive, sidecar), digest);
  });
});

test('Drive uploader rejects an archive whose bytes changed after checksum creation', async () => {
  await withTempDir(async (directory) => {
    const archive = join(directory, 'medzo-source-corrupt.tar.gz.age');
    const sidecar = `${archive}.sha256`;
    const original = Buffer.from('original encrypted bytes');
    const digest = createHash('sha256').update(original).digest('hex');
    await writeFile(archive, Buffer.from('modified encrypted bytes'));
    await writeFile(sidecar, `${digest}  ${basename(archive)}\\n`);

    await assert.rejects(verifyPair(archive, sidecar), /SHA-256 does not match/);
  });
});

test('Drive uploader rejects a sidecar naming a different archive', async () => {
  await withTempDir(async (directory) => {
    const archive = join(directory, 'medzo-source-name.tar.gz.age');
    const sidecar = `${archive}.sha256`;
    const bytes = Buffer.from('encrypted archive');
    const digest = createHash('sha256').update(bytes).digest('hex');
    await writeFile(archive, bytes);
    await writeFile(sidecar, `${digest}  another-file.tar.gz.age\\n`);

    await assert.rejects(verifyPair(archive, sidecar), /does not describe/);
  });
});

test('Drive uploader rejects unsafe archive filenames', async () => {
  await withTempDir(async (directory) => {
    const archive = join(directory, 'unsafe name.tar.gz.age');
    const sidecar = `${archive}.sha256`;
    await writeFile(archive, 'opaque bytes');
    await writeFile(sidecar, '');

    await assert.rejects(verifyPair(archive, sidecar), /safe encrypted snapshot filename/);
  });
});
