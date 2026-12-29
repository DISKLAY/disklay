const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { basename, join } = require('node:path');

const uploaderPromise = import('../scripts/backup/google-drive.mjs');

async function withTempDir(run) {
  const directory = await mkdtemp(join(tmpdir(), 'medzo-drive-backup-test-'));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('Drive uploader accepts an encrypted archive with its exact SHA-256 sidecar', async () => {
  const { verifyPair } = await uploaderPromise;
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
  const { verifyPair } = await uploaderPromise;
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
  const { verifyPair } = await uploaderPromise;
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
  const { verifyPair } = await uploaderPromise;
  await withTempDir(async (directory) => {
    const archive = join(directory, 'unsafe name.tar.gz.age');
    const sidecar = `${archive}.sha256`;
    await writeFile(archive, 'opaque bytes');
    await writeFile(sidecar, '');

    await assert.rejects(verifyPair(archive, sidecar), /safe encrypted snapshot filename/);
  });
});

test('Drive uploader reads the acknowledged byte range when resuming an interrupted upload', async () => {
  const { queryResumableSession } = await uploaderPromise;
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(null, {
    status: 308,
    headers: { range: 'bytes=0-499' },
  });
  try {
    assert.deepEqual(
      await queryResumableSession('test-token', 'https://upload.example/session', 1000),
      { offset: 500 },
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('Drive uploader restarts an expired resumable session', async () => {
  const { queryResumableSession } = await uploaderPromise;
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(null, { status: 404 });
  try {
    assert.deepEqual(
      await queryResumableSession('test-token', 'https://upload.example/session', 1000),
      { expired: true },
    );
  } finally {
    global.fetch = originalFetch;
  }
});
