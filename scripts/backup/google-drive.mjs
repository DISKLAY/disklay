#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_NAME = 'Medzo Backups';

function fail(message) {
  throw new Error(message);
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) fail(`Missing required environment variable: ${name}`);
  return value;
}

async function responseJson(response, operation) {
  const body = await response.text();
  let parsed = {};
  try {
    parsed = body ? JSON.parse(body) : {};
  } catch {
    fail(`${operation} returned an invalid response (HTTP ${response.status})`);
  }
  if (!response.ok) {
    const detail = typeof parsed.error?.message === 'string'
      ? parsed.error.message.slice(0, 300)
      : 'Google API request failed';
    fail(`${operation} failed (HTTP ${response.status}): ${detail}`);
  }
  return parsed;
}

async function getAccessToken() {
  const form = new URLSearchParams({
    client_id: requiredEnv('GOOGLE_DRIVE_CLIENT_ID'),
    client_secret: requiredEnv('GOOGLE_DRIVE_CLIENT_SECRET'),
    refresh_token: requiredEnv('GOOGLE_DRIVE_REFRESH_TOKEN'),
    grant_type: 'refresh_token',
  });
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const data = await responseJson(response, 'Google OAuth token refresh');
  if (typeof data.access_token !== 'string' || !data.access_token) {
    fail('Google OAuth did not return an access token');
  }
  return data.access_token;
}

async function driveJson(token, url, options = {}, operation = 'Google Drive API') {
  const response = await fetch(url, {
    ...options,
    headers: {
      authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  return responseJson(response, operation);
}

async function ensureBackupFolder(token) {
  const query = "mimeType='application/vnd.google-apps.folder' and name='Medzo Backups' and trashed=false and appProperties has { key='medzoBackupRoot' and value='v1' }";
  const listUrl = new URL(`${DRIVE_API}/files`);
  listUrl.searchParams.set('q', query);
  listUrl.searchParams.set('spaces', 'drive');
  listUrl.searchParams.set('pageSize', '20');
  listUrl.searchParams.set('fields', 'files(id,name,mimeType,appProperties)');
  const result = await driveJson(token, listUrl, {}, 'Find backup folder');
  const folders = result.files || [];
  if (folders.length > 1) {
    fail('More than one Medzo backup folder was found; refusing to choose automatically');
  }
  if (folders.length === 1) return folders[0].id;

  const created = await driveJson(token, `${DRIVE_API}/files?fields=id,name,mimeType`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      appProperties: { medzoBackupRoot: 'v1' },
      description: 'Encrypted Medzo source backups. Files are encrypted before upload.',
    }),
  }, 'Create backup folder');
  if (typeof created.id !== 'string' || !created.id) {
    fail('Google Drive created a folder but did not return its ID');
  }
  return created.id;
}

async function sha256File(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function md5File(path) {
  const hash = createHash('md5');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export async function verifyPair(archivePath, checksumPath) {
  const archiveName = basename(archivePath);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.tar\.gz\.age$/.test(archiveName)) {
    fail('Archive filename is not a safe encrypted snapshot filename');
  }
  const sidecar = await readFile(checksumPath, 'utf8');
  const lines = sidecar.split(/\r?\n/).filter(Boolean);
  if (lines.length !== 1) fail('SHA-256 sidecar must contain exactly one entry');
  const [expectedHash, sidecarName] = lines[0].split('  ');
  if (!/^[0-9a-f]{64}$/.test(expectedHash || '') || sidecarName !== archiveName) {
    fail('SHA-256 sidecar does not describe the requested archive');
  }
  const actual = await sha256File(archivePath);
  if (actual !== expectedHash) fail('Encrypted archive SHA-256 does not match its sidecar');
  return actual;
}

async function startResumableSession(token, metadata, mimeType, size) {
  const response = await fetch(`${DRIVE_UPLOAD}/files?uploadType=resumable&fields=id,name,size,md5Checksum,mimeType`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': mimeType,
      'x-upload-content-length': String(size),
    },
    body: JSON.stringify(metadata),
  });
  if (!response.ok) await responseJson(response, `Start upload for ${metadata.name}`);
  const sessionUrl = response.headers.get('location');
  if (!sessionUrl) fail(`Google Drive did not return an upload session for ${metadata.name}`);
  return sessionUrl;
}

export async function queryResumableSession(token, sessionUrl, size) {
  const response = await fetch(sessionUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${token}`,
      'content-length': '0',
      'content-range': `bytes */${size}`,
    },
    redirect: 'manual',
  });
  if (response.status === 200 || response.status === 201) {
    return { uploaded: await responseJson(response, 'Check Drive upload status') };
  }
  if (response.status === 404 || response.status === 410) return { expired: true };
  if (response.status !== 308) {
    await responseJson(response, 'Check Drive upload status');
    fail('Google Drive returned an unexpected upload status');
  }
  const range = response.headers.get('range');
  if (!range) return { offset: 0 };
  const match = /^bytes=0-(\d+)$/.exec(range);
  if (!match) fail('Google Drive returned an invalid resumable-upload range');
  const offset = Number(match[1]) + 1;
  if (!Number.isSafeInteger(offset) || offset > size) {
    fail('Google Drive returned an out-of-range resumable-upload position');
  }
  return { offset };
}

async function sendRemainingContent(token, sessionUrl, path, mimeType, size, offset) {
  const headers = {
    authorization: `Bearer ${token}`,
    'content-type': mimeType,
    'content-length': String(size - offset),
  };
  if (offset > 0) headers['content-range'] = `bytes ${offset}-${size - 1}/${size}`;
  return fetch(sessionUrl, {
    method: 'PUT',
    headers,
    body: createReadStream(path, { start: offset }),
    duplex: 'half',
    redirect: 'manual',
  });
}

async function uploadResumable(token, folderId, path, name, mimeType, kind, digest) {
  const size = (await stat(path)).size;
  if (!Number.isSafeInteger(size) || size <= 0) fail(`Refusing to upload an empty or invalid file: ${name}`);

  const metadata = {
    name,
    mimeType,
    parents: [folderId],
    appProperties: {
      medzoBackup: 'v1',
      kind,
      sha256: digest,
    },
    description: 'Encrypted Medzo backup artifact; plaintext is never uploaded.',
  };

  let sessionUrl = await startResumableSession(token, metadata, mimeType, size);
  let offset = 0;
  let uploaded;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    let response;
    try {
      response = await sendRemainingContent(token, sessionUrl, path, mimeType, size, offset);
    } catch {
      const state = await queryResumableSession(token, sessionUrl, size);
      if (state.uploaded) {
        uploaded = state.uploaded;
        break;
      }
      if (state.expired) {
        sessionUrl = await startResumableSession(token, metadata, mimeType, size);
        offset = 0;
      } else {
        offset = state.offset;
      }
      continue;
    }

    if (response.status === 200 || response.status === 201) {
      uploaded = await responseJson(response, `Upload ${name}`);
      break;
    }
    if (response.status === 308 || response.status >= 500) {
      const state = await queryResumableSession(token, sessionUrl, size);
      if (state.uploaded) {
        uploaded = state.uploaded;
        break;
      }
      if (state.expired) {
        sessionUrl = await startResumableSession(token, metadata, mimeType, size);
        offset = 0;
      } else {
        offset = state.offset;
      }
      continue;
    }
    await responseJson(response, `Upload ${name}`);
    fail(`Google Drive returned an unexpected upload response for ${name}`);
  }

  if (!uploaded) fail(`Google Drive upload did not complete after resumable retries: ${name}`);
  if (typeof uploaded.id !== 'string' || !uploaded.id) fail(`Google Drive did not confirm the uploaded file: ${name}`);
  if (Number(uploaded.size) !== size) fail(`Google Drive reported an unexpected file size for ${name}`);
  const expectedMd5 = await md5File(path);
  if (uploaded.md5Checksum && uploaded.md5Checksum !== expectedMd5) {
    await driveJson(token, `${DRIVE_API}/files/${encodeURIComponent(uploaded.id)}`, { method: 'DELETE' }, 'Remove failed upload');
    fail(`Google Drive checksum mismatch for ${name}`);
  }
  return uploaded;
}
async function deleteNewFile(token, id) {
  try {
    await driveJson(token, `${DRIVE_API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' }, 'Clean up incomplete backup pair');
  } catch {
    process.stderr.write('Warning: an incomplete newly-created Drive file may need manual cleanup.\n');
  }
}

async function main() {
  const [operation, ...args] = process.argv.slice(2);
  if (!['--ensure-folder', '--upload'].includes(operation)) {
    fail('Usage: google-drive.mjs --ensure-folder | --upload <archive.tar.gz.age> <archive.tar.gz.age.sha256>');
  }

  const token = await getAccessToken();
  if (operation === '--ensure-folder') {
    const folderId = await ensureBackupFolder(token);
    process.stdout.write(`Backup folder ready. Save this repository variable: BACKUP_DRIVE_FOLDER_ID=${folderId}\n`);
    return;
  }

  if (args.length !== 2) fail('Upload requires an encrypted archive and its SHA-256 sidecar');
  const [archivePath, checksumPath] = args;
  const configuredFolderId = process.env.BACKUP_DRIVE_FOLDER_ID;
  if (configuredFolderId && !/^[A-Za-z0-9_-]+$/.test(configuredFolderId)) {
    fail('BACKUP_DRIVE_FOLDER_ID has an invalid format');
  }
  const folderId = configuredFolderId || await ensureBackupFolder(token);

  const digest = await verifyPair(archivePath, checksumPath);
  const archiveName = basename(archivePath);
  const archive = await uploadResumable(token, folderId, archivePath, archiveName, 'application/octet-stream', 'snapshot', digest);
  try {
    const sidecar = await uploadResumable(
      token,
      folderId,
      checksumPath,
      `${archiveName}.sha256`,
      'text/plain',
      'checksum',
      digest,
    );
    process.stdout.write(`Drive backup verified: ${archiveName} (${archive.size} bytes); checksum sidecar uploaded (${sidecar.size} bytes).\n`);
  } catch (error) {
    await deleteNewFile(token, archive.id);
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`Google Drive backup failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
