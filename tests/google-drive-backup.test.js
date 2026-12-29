const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { basename, join } = require('node:path');

const verifyPairPromise = import('../scripts/backup/google-drive.mjs').then((module) => module.verifyPair);

async function withTempDir(run) {
  const directory = await mkdtemp(join(tmpdir(), 'medzo-drive-backup-test-'));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('Drive uploader accepts an encrypted archive with its exact SHA-256 sidecar', async () => {
  const verifyPair = await verifyPairPromise;
  await withTempDir(async (directory) => {
    const archive = join(directory, 'medzo-source-test.tar.gz.age');
    const sidecar = `${archive}.sha256`;
    const bytes = Buffer.from('opaque encrypted archive fixture');
    const digest = createHash('sha256').update(bytes).digest('hex');
    await writeFile(archive, bytes);
    await writeFile(sidecar, `${digest}  ${basename(archive)}\n`);

    assert.equal(await verifyPair(archive, sidecar), digest);
  });
});

test('Drive uploader rejects an archive whose bytes changed after checksum creation', async () => {
  const verifyPair = await verifyPairPromise;
  await withTempDir(async (directory) => {
    const archive = join(directory, 'medzo-source-corrupt.tar.gz.age');
    const sidecar = `${archive}.sha256`;
    const original = Buffer.from('original encrypted bytes');
    const digest = createHash('sha256').update(original).digest('hex');
    await writeFile(archive, Buffer.from('modified encrypted bytes'));
    await writeFile(sidecar, `${digest}  ${basename(archive)}\n`);

    await assert.rejects(verifyPair(archive, sidecar), /SHA-256 does not match/);
  });
});

test('Drive uploader rejects a sidecar naming a different archive', async () => {
  const verifyPair = await verifyPairPromise;
  await withTempDir(async (directory) => {
    const archive = join(directory, 'medzo-source-name.tar.gz.age');
    const sidecar = `${archive}.sha256`;
    const bytes = Buffer.from('encrypted archive');
    const digest = createHash('sha256').update(bytes).digest('hex');
    await writeFile(archive, bytes);
    await writeFile(sidecar, `${digest}  another-file.tar.gz.age\n`);

    await assert.rejects(verifyPair(archive, sidecar), /does not describe/);
  });
});

test('Drive uploader rejects unsafe archive filenames', async () => {
  const verifyPair = await verifyPairPromise;
  await withTempDir(async (directory) => {
    const archive = join(directory, 'unsafe name.tar.gz.age');
    const sidecar = `${archive}.sha256`;
    await writeFile(archive, 'opaque bytes');
    await writeFile(sidecar, '');

    await assert.rejects(verifyPair(archive, sidecar), /safe encrypted snapshot filename/);
  });
});
