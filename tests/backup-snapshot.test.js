const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const script = join(__dirname, '..', 'scripts', 'backup', 'create-snapshot.mjs');

function command(name, args, options = {}) {
  const result = spawnSync(name, args, { encoding: 'utf8', ...options });
  if (result.status !== 0) {
    throw new Error(`${name} ${args.join(' ')} failed: ${result.stderr || result.error?.message}`);
  }
  return (result.stdout || '').trim();
}

function hasCommand(name) {
  return spawnSync('sh', ['-c', 'command -v "$1" >/dev/null 2>&1', 'sh', name], { stdio: 'ignore' }).status === 0;
}

const ageAvailable = hasCommand('age') && hasCommand('age-keygen');

test('creates an encrypted, checksummed snapshot of all fetched branch heads', { skip: !ageAvailable }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'medzo-backup-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repo = join(root, 'repo');
  const output = join(root, 'out', 'medzo.tar.gz.age');
  const identity = join(root, 'identity.txt');
  const pullRequestsFile = join(root, 'pull-requests.json');
  await mkdir(repo);

  command('git', ['init', '--initial-branch=main'], { cwd: repo });
  command('git', ['config', 'user.name', 'Backup Test'], { cwd: repo });
  command('git', ['config', 'user.email', 'backup-test@example.invalid'], { cwd: repo });
  await writeFile(join(repo, 'main.txt'), 'main snapshot\n');
  command('git', ['add', 'main.txt'], { cwd: repo });
  command('git', ['commit', '-m', 'main'], { cwd: repo });
  const mainSha = command('git', ['rev-parse', 'HEAD'], { cwd: repo });
  command('git', ['update-ref', 'refs/remotes/origin/main', mainSha], { cwd: repo });
  command('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], { cwd: repo });

  command('git', ['switch', '-c', 'chatgpt/work-branch'], { cwd: repo });
  await writeFile(join(repo, 'work.txt'), 'unfinished work\n');
  command('git', ['add', 'work.txt'], { cwd: repo });
  command('git', ['commit', '-m', 'work'], { cwd: repo });
  const workSha = command('git', ['rev-parse', 'HEAD'], { cwd: repo });
  command('git', ['update-ref', 'refs/remotes/origin/chatgpt/work-branch', workSha], { cwd: repo });
  await writeFile(pullRequestsFile, JSON.stringify([{
    number: 42,
    title: 'Protect unfinished work',
    headBranch: 'chatgpt/work-branch',
    baseBranch: 'main',
    headSha: workSha,
  }]));

  command('age-keygen', ['-o', identity]);
  const recipient = command('age-keygen', ['-y', identity]);
  const result = spawnSync(process.execPath, [script,
    '--output', output,
    '--recipient', recipient,
    '--repository', 'DISKLAY/disklay',
    '--pull-requests-file', pullRequestsFile,
  ], { cwd: repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Branches: 2/);

  const sidecar = await readFile(`${output}.sha256`, 'utf8');
  const expectedHash = createHash('sha256').update(await readFile(output)).digest('hex');
  assert.match(sidecar, new RegExp(`^${expectedHash}  medzo\\.tar\\.gz\\.age\\nconst test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const script = join(__dirname, '..', 'scripts', 'backup', 'create-snapshot.mjs');

function command(name, args, options = {}) {
  const result = spawnSync(name, args, { encoding: 'utf8', ...options });
  if (result.status !== 0) {
    throw new Error(`${name} ${args.join(' ')} failed: ${result.stderr || result.error?.message}`);
  }
  return (result.stdout || '').trim();
}

function hasCommand(name) {
  return spawnSync('sh', ['-c', 'command -v "$1" >/dev/null 2>&1', 'sh', name], { stdio: 'ignore' }).status === 0;
}

const ageAvailable = hasCommand('age') && hasCommand('age-keygen');

test('creates an encrypted, checksummed snapshot of all fetched branch heads', { skip: !ageAvailable }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'medzo-backup-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repo = join(root, 'repo');
  const output = join(root, 'out', 'medzo.tar.gz.age');
  const identity = join(root, 'identity.txt');
  const pullRequestsFile = join(root, 'pull-requests.json');
  await mkdir(repo);

  command('git', ['init', '--initial-branch=main'], { cwd: repo });
  command('git', ['config', 'user.name', 'Backup Test'], { cwd: repo });
  command('git', ['config', 'user.email', 'backup-test@example.invalid'], { cwd: repo });
  await writeFile(join(repo, 'main.txt'), 'main snapshot\n');
  command('git', ['add', 'main.txt'], { cwd: repo });
  command('git', ['commit', '-m', 'main'], { cwd: repo });
  const mainSha = command('git', ['rev-parse', 'HEAD'], { cwd: repo });
  command('git', ['update-ref', 'refs/remotes/origin/main', mainSha], { cwd: repo });
  command('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], { cwd: repo });

  command('git', ['switch', '-c', 'chatgpt/work-branch'], { cwd: repo });
  await writeFile(join(repo, 'work.txt'), 'unfinished work\n');
  command('git', ['add', 'work.txt'], { cwd: repo });
  command('git', ['commit', '-m', 'work'], { cwd: repo });
  const workSha = command('git', ['rev-parse', 'HEAD'], { cwd: repo });
  command('git', ['update-ref', 'refs/remotes/origin/chatgpt/work-branch', workSha], { cwd: repo });
  await writeFile(pullRequestsFile, JSON.stringify([{
    number: 42,
    title: 'Protect unfinished work',
    headBranch: 'chatgpt/work-branch',
    baseBranch: 'main',
    headSha: workSha,
  }]));

  command('age-keygen', ['-o', identity]);
  const recipient = command('age-keygen', ['-y', identity]);
  const result = spawnSync(process.execPath, [script,
    '--output', output,
    '--recipient', recipient,
    '--repository', 'DISKLAY/disklay',
    '--pull-requests-file', pullRequestsFile,
  ], { cwd: repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Branches: 2/);

));
  command('bash', [join(__dirname, '..', 'scripts', 'backup', 'verify-archive.sh'), output, `${output}.sha256`]);

  const decrypted = join(root, 'decrypted.tar.gz');
  command('age', ['--decrypt', '--identity', identity, '--output', decrypted, output]);
  const extracted = join(root, 'restored');
  await mkdir(extracted);
  command('tar', ['-xzf', decrypted, '-C', extracted]);
  const snapshotRoot = join(extracted, '.');
  const manifest = JSON.parse(await readFile(join(snapshotRoot, 'manifest.json'), 'utf8'));
  assert.equal(manifest.repository, 'DISKLAY/disklay');
  assert.equal(manifest.defaultBranch, 'main');
  assert.deepEqual(manifest.branches.map((branch) => branch.name), ['chatgpt/work-branch', 'main']);
  assert.equal(manifest.branches.find((branch) => branch.name === 'main').sha, mainSha);
  assert.equal(manifest.branches.find((branch) => branch.name === 'chatgpt/work-branch').sha, workSha);
  assert.equal(manifest.pullRequests[0].number, 42);

  const branchFiles = await readdir(join(snapshotRoot, 'branches'));
  assert.equal(branchFiles.length, 2);
  const workRecord = manifest.branches.find((branch) => branch.name === 'chatgpt/work-branch');
  const workExtract = join(root, 'work-restore');
  await mkdir(workExtract);
  command('tar', ['-xf', join(snapshotRoot, 'branches', workRecord.archive), '-C', workExtract]);
  assert.equal(await readFile(join(workExtract, 'work.txt'), 'utf8'), 'unfinished work\n');
  assert.equal(await stat(join(workExtract, '.git')).then(() => true, () => false), false);

  const checksums = (await readFile(join(snapshotRoot, 'checksums.sha256'), 'utf8')).trim().split('\n');
  assert.equal(checksums.length, 3, 'two branch archives plus manifest are checksummed');
  for (const line of checksums) {
    const [digest, relativePath] = line.split(/\s+/, 2);
    const actualDigest = createHash('sha256').update(await readFile(join(snapshotRoot, relativePath))).digest('hex');
    assert.equal(actualDigest, digest, `inner checksum for ${relativePath}`);
  }

  const corrupted = Buffer.from(await readFile(output));
  corrupted[corrupted.length - 1] ^= 0xff;
  await writeFile(output, corrupted);
  const verifyCorrupted = spawnSync('bash', [join(__dirname, '..', 'scripts', 'backup', 'verify-archive.sh'), output, `${output}.sha256`], { encoding: 'utf8' });
  assert.notEqual(verifyCorrupted.status, 0, 'checksum verifier rejects corrupted encrypted bytes');
});

test('refuses to overwrite an existing encrypted snapshot', { skip: !ageAvailable }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'medzo-backup-existing-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repo = join(root, 'repo');
  const identity = join(root, 'identity.txt');
  const output = join(root, 'existing.tar.gz.age');
  await mkdir(repo);
  command('git', ['init', '--initial-branch=main'], { cwd: repo });
  command('git', ['config', 'user.name', 'Backup Test'], { cwd: repo });
  command('git', ['config', 'user.email', 'backup-test@example.invalid'], { cwd: repo });
  await writeFile(join(repo, 'file.txt'), 'content');
  command('git', ['add', 'file.txt'], { cwd: repo });
  command('git', ['commit', '-m', 'initial'], { cwd: repo });
  const sha = command('git', ['rev-parse', 'HEAD'], { cwd: repo });
  command('git', ['update-ref', 'refs/remotes/origin/main', sha], { cwd: repo });
  command('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], { cwd: repo });
  command('age-keygen', ['-o', identity]);
  const recipient = command('age-keygen', ['-y', identity]);
  await writeFile(output, 'existing-backup');

  const result = spawnSync(process.execPath, [script, '--output', output, '--recipient', recipient], { cwd: repo, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.equal(await readFile(output, 'utf8'), 'existing-backup');
  assert.equal(await stat(`${output}.sha256`).then(() => true, () => false), false);
});
