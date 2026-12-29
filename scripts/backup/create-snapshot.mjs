#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile, link, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

function fail(message) {
  throw new Error(message);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
    ...options,
  });
  if (result.error || result.status !== 0) {
    const detail = result.error?.code || (result.stderr || '').trim().slice(0, 300);
    fail(`${command} failed${detail ? `: ${detail}` : ''}`);
  }
  return result.stdout.trim();
}

function parseArgs(argv) {
  const values = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!['--output', '--recipient', '--pull-requests-file', '--repository', '--default-branch'].includes(key)) {
      fail(`Unknown argument: ${key}`);
    }
    if (!argv[i + 1] || argv[i + 1].startsWith('--')) fail(`Missing value for ${key}`);
    if (values[key]) fail(`Duplicate argument: ${key}`);
    values[key] = argv[++i];
  }
  if (!values['--output'] || !values['--recipient']) {
    fail('Usage: create-snapshot.mjs --output <archive.tar.gz.age> --recipient <age-recipient> [--repository <owner/name>] [--default-branch <name>] [--pull-requests-file <json>]');
  }
  if (!values['--recipient'].startsWith('age1')) fail('The age recipient must be a public age1 recipient key');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.tar\.gz\.age$/.test(basename(resolve(values['--output'])))) {
    fail('The output filename must be a safe *.tar.gz.age filename');
  }
  return values;
}

async function sha256File(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

function getBranches() {
  const output = run('git', ['for-each-ref', '--format=%(refname)%09%(objectname)%09%(symref)', 'refs/remotes/origin', 'refs/heads']);
  const branches = new Map();
  for (const line of output.split('\n').filter(Boolean)) {
    const [ref, sha, symref] = line.split('\t');
    if (symref || !/^[0-9a-f]{40,64}$/.test(sha || '')) continue;
    let name;
    if (ref.startsWith('refs/remotes/origin/')) {
      name = ref.slice('refs/remotes/origin/'.length);
      if (name === 'HEAD') continue;
      branches.set(name, sha);
    } else if (ref.startsWith('refs/heads/')) {
      name = ref.slice('refs/heads/'.length);
      if (!branches.has(name)) branches.set(name, sha);
    }
  }
  if (branches.size === 0) fail('No local or origin branches found; fetch all repository branches before snapshotting');
  return [...branches.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function assertSupportedTree(sha) {
  const modes = run('git', ['ls-tree', '-r', '--full-tree', '--format=%(objectmode)', sha]);
  if (modes.split('\n').some((mode) => mode === '160000')) {
    fail(`Commit ${sha} contains a Git submodule; refusing an incomplete source snapshot`);
  }
  const attributePaths = run('git', ['ls-tree', '-r', '--name-only', sha])
    .split('\n')
    .filter((path) => path === '.gitattributes' || path.endsWith('/.gitattributes'));
  for (const path of attributePaths) {
    const attributes = run('git', ['show', `${sha}:${path}`]);
    if (/(?:filter\s*=\s*lfs|export-ignore)/i.test(attributes)) {
      fail(`Commit ${sha} uses unsupported Git LFS or export-ignore rules in ${path}`);
    }
  }
}

function getDefaultBranch(branchNames, requested) {
  if (requested) {
    if (!branchNames.includes(requested)) fail('The requested default branch is absent from the fetched refs');
    return requested;
  }
  const symbolic = spawnSync('git', ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], { encoding: 'utf8' });
  if (symbolic.status === 0) {
    const name = symbolic.stdout.trim().replace(/^origin\//, '');
    if (branchNames.includes(name)) return name;
  }
  if (branchNames.includes('main')) return 'main';
  fail('Could not determine default branch (origin/HEAD is missing and main is absent)');
}

function validatePullRequests(input, branches) {
  if (input === undefined) return [];
  if (!Array.isArray(input)) fail('Pull request metadata must be a JSON array');
  const branchSet = new Set(branches.map(([name]) => name));
  return input.map((pr) => {
    if (!pr || !Number.isInteger(pr.number) || pr.number < 1
      || typeof pr.title !== 'string'
      || typeof pr.headBranch !== 'string'
      || typeof pr.baseBranch !== 'string'
      || typeof pr.headSha !== 'string'
      || !/^[0-9a-f]{40,64}$/.test(pr.headSha)) {
      fail('Invalid pull request metadata entry');
    }
    if (!branchSet.has(pr.headBranch)) fail(`Pull request #${pr.number} points to a branch absent from the snapshot`);
    const branchSha = branches.find(([name]) => name === pr.headBranch)?.[1];
    if (branchSha !== pr.headSha) fail(`Pull request #${pr.number} head SHA does not match the captured branch`);
    return {
      number: pr.number,
      title: pr.title,
      sourceBranch: pr.headBranch,
      baseBranch: pr.baseBranch,
      headSha: pr.headSha,
    };
  }).sort((a, b) => a.number - b.number);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  run('git', ['rev-parse', '--show-toplevel']);
  run('git', ['--version']);
  run('tar', ['--version']);
  run('age', ['--version']);

  const outputPath = resolve(args['--output']);
  const outputDir = dirname(outputPath);
  await mkdir(outputDir, { recursive: true });
  const checksumPath = `${outputPath}.sha256`;
  const tempRoot = await mkdtemp(join(tmpdir(), 'medzo-backup-'));
  const stageDir = join(tempRoot, 'snapshot');
  const packagePath = join(tempRoot, 'snapshot.tar.gz');
  const encryptedTemp = join(outputDir, `.${basename(outputPath)}.${process.pid}.tmp`);
  const checksumTemp = `${encryptedTemp}.sha256`;

  try {
    await mkdir(join(stageDir, 'branches'), { recursive: true });
    const branches = getBranches();
    const branchNames = branches.map(([name]) => name);
    const defaultBranch = getDefaultBranch(branchNames, args['--default-branch']);

    let pullRequests = [];
    if (args['--pull-requests-file']) {
      const raw = JSON.parse(await readFile(resolve(args['--pull-requests-file']), 'utf8'));
      pullRequests = validatePullRequests(raw, branches);
    }

    const branchRecords = [];
    for (let index = 0; index < branches.length; index += 1) {
      const [name, sha] = branches[index];
      assertSupportedTree(sha);
      const archive = `branch-${String(index + 1).padStart(3, '0')}.tar`;
      const archivePath = join(stageDir, 'branches', archive);
      run('git', ['archive', '--format=tar', `--output=${archivePath}`, sha]);
      const archiveStat = await stat(archivePath);
      if (archiveStat.size === 0) fail(`Empty branch archive created for ${name}`);
      branchRecords.push({ name, sha, archive, sizeBytes: archiveStat.size });
    }

    const manifest = {
      formatVersion: 1,
      repository: args['--repository'] || process.env.GITHUB_REPOSITORY || 'unknown',
      createdAt: new Date().toISOString(),
      defaultBranch,
      branches: branchRecords,
      pullRequests,
    };
    const manifestPath = join(stageDir, 'manifest.json');
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });

    const checksumLines = [];
    const checksumItems = [
      ...branchRecords.map((record) => `branches/${record.archive}`),
      'manifest.json',
    ];
    for (const item of checksumItems) {
      checksumLines.push(`${await sha256File(join(stageDir, item))}  ${item}`);
    }
    await writeFile(join(stageDir, 'checksums.sha256'), `${checksumLines.join('\n')}\n`, { flag: 'wx' });

    run('tar', ['-czf', packagePath, '-C', stageDir, '.']);
    run('age', ['--encrypt', '--recipient', args['--recipient'], '--output', encryptedTemp, packagePath]);
    const encryptedStat = await stat(encryptedTemp);
    if (encryptedStat.size === 0) fail('Encrypted archive is empty');
    const digest = await sha256File(encryptedTemp);
    await writeFile(checksumTemp, `${digest}  ${basename(outputPath)}\n`, { flag: 'wx' });

    // Hard links publish without replacing a previously verified backup if the target already exists.
    await link(encryptedTemp, outputPath);
    try {
      await link(checksumTemp, checksumPath);
    } catch (error) {
      await unlink(outputPath).catch(() => {});
      throw error;
    }
    await unlink(encryptedTemp);
    await unlink(checksumTemp);

    process.stdout.write(`Snapshot created: ${outputPath}\nBranches: ${branchRecords.length}\nSHA-256 sidecar: ${checksumPath}\n`);
  } finally {
    await unlink(encryptedTemp).catch(() => {});
    await unlink(checksumTemp).catch(() => {});
    await rm(tempRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
