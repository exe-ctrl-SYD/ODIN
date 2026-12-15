// @target: /apps/observatory/server/uploadStore.mjs | @lang: javascript
// @intent: Bounded temporary binary upload staging, expiry cleanup, and shutdown sweep helpers.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
export const MAX_BINARY_UPLOAD_BYTES = 512 * 1024 * 1024;

export const UPLOAD_TTL_MS = 30 * 60 * 1000;

export const UPLOAD_TEMP_DIR = path.join(os.tmpdir(), 'odin-observatory-uploads');

export const stagedUploads = new Map();

export const MAX_STAGED_UPLOADS = 16;

export const MAX_TOTAL_STAGED_BYTES = 1024 * 1024 * 1024;

export function cleanupStagedUpload(uploadId) {
  if (!uploadId) return false;
  const entry = stagedUploads.get(uploadId);
  if (!entry) return false;
  stagedUploads.delete(uploadId);
  try {
    if (fs.existsSync(entry.filePath)) fs.unlinkSync(entry.filePath);
  } catch {
    // ignore temp file cleanup error
  }
  return true;
}

export function cleanupExpiredUploads(now = Date.now()) {
  for (const [id, entry] of stagedUploads) {
    if (now - entry.createdAt > UPLOAD_TTL_MS) {
      cleanupStagedUpload(id);
    }
  }
}

export function sweepAllStagedUploads() {
  for (const id of [...stagedUploads.keys()]) {
    cleanupStagedUpload(id);
  }
}

export function receiveBinaryUpload(req, rawFileName) {
  cleanupExpiredUploads();
  let totalStagedBytes = 0;
  for (const entry of stagedUploads.values()) {
    totalStagedBytes += Number(entry.byteLength ?? 0);
  }
  while (stagedUploads.size >= MAX_STAGED_UPLOADS) {
    const oldestKey = stagedUploads.keys().next().value;
    if (!oldestKey) break;
    const evicted = stagedUploads.get(oldestKey);
    totalStagedBytes = Math.max(0, totalStagedBytes - Number(evicted?.byteLength ?? 0));
    cleanupStagedUpload(oldestKey);
  }
  const baseName = path.basename(String(rawFileName || 'upload.pdf')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'upload.pdf';
  const ext = baseName.includes('.') ? baseName.slice(baseName.lastIndexOf('.')).toLowerCase() : '.pdf';
  const uploadId = `upl-${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}`;
  const declaredLen = Number(req.headers['content-length']);
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BINARY_UPLOAD_BYTES) {
    const err = new Error(`Upload exceeds ${Math.round(MAX_BINARY_UPLOAD_BYTES / (1024 * 1024))} MB limit.`);
    err.statusCode = 413;
    return Promise.reject(err);
  }
  if (Number.isFinite(declaredLen) && totalStagedBytes + declaredLen > MAX_TOTAL_STAGED_BYTES) {
    const err = new Error('Staged upload storage quota exceeded; commit or clear existing queued files first.');
    err.statusCode = 429;
    return Promise.reject(err);
  }

  fs.mkdirSync(UPLOAD_TEMP_DIR, { recursive: true });
  const tempPath = path.join(UPLOAD_TEMP_DIR, `${uploadId}${ext.slice(0, 12)}`);

  return new Promise((resolve, reject) => {
    const ws = fs.createWriteStream(tempPath);
    let byteLength = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      try {
        ws.destroy();
      } catch {
        // ignore
      }
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // ignore
      }
      reject(err);
    };

    ws.on('error', fail);
    req.on('aborted', () => fail(new Error('Upload aborted by client.')));
    req.on('error', fail);

    req.on('data', (chunk) => {
      if (settled) return;
      byteLength += chunk.length;
      if (byteLength > MAX_BINARY_UPLOAD_BYTES) {
        const err = new Error(`Upload exceeds ${Math.round(MAX_BINARY_UPLOAD_BYTES / (1024 * 1024))} MB limit.`);
        err.statusCode = 413;
        req.destroy();
        fail(err);
        return;
      }
      if (!ws.write(chunk)) {
        req.pause();
        ws.once('drain', () => {
          if (!settled) req.resume();
        });
      }
    });

    req.on('end', () => {
      if (settled) return;
      ws.end();
    });

    ws.on('finish', () => {
      if (settled) return;
      if (byteLength === 0) {
        const err = new Error(`Uploaded file "${baseName}" is 0 bytes (empty file or un-downloaded cloud placeholder).`);
        err.statusCode = 400;
        err.code = 'PDF_EMPTY_PAYLOAD';
        fail(err);
        return;
      }
      settled = true;
      const entry = {
        id: uploadId,
        name: baseName,
        format: ext.replace(/^\./, '') || 'pdf',
        filePath: tempPath,
        byteLength,
        createdAt: Date.now(),
      };
      stagedUploads.set(uploadId, entry);
      resolve({ ok: true, uploadId, name: entry.name, format: entry.format, byteLength });
    });
  });
}

export function resolveUploadedFileInput(file) {
  if (typeof file?.uploadId === 'string' && file.uploadId.trim()) {
    const entry = stagedUploads.get(file.uploadId.trim());
    const name = String(file?.name ?? entry?.name ?? 'document.pdf').trim() || 'document.pdf';
    if (!entry || !fs.existsSync(entry.filePath)) {
      return {
        name,
        missingUpload: true,
        error: `Staged upload "${name}" (${file.uploadId}) expired or is missing. Re-drop the file in Yggdrasil and retry.`,
      };
    }
    entry.createdAt = Date.now();
    return {
      name,
      buffer: fs.readFileSync(entry.filePath),
    };
  }
  return file;
}

let _exitHandlersRegistered = false;
export function registerUploadExitHandlers() {
  if (_exitHandlersRegistered) return;
  _exitHandlersRegistered = true;
  process.on('exit', sweepAllStagedUploads);
  process.on('SIGINT', () => {
    sweepAllStagedUploads();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    sweepAllStagedUploads();
    process.exit(0);
  });
}

export function sweepStartupUploadTempDir() {
  try {
    if (fs.existsSync(UPLOAD_TEMP_DIR)) {
      for (const fileName of fs.readdirSync(UPLOAD_TEMP_DIR)) {
        try {
          fs.unlinkSync(path.join(UPLOAD_TEMP_DIR, fileName));
        } catch {
          // ignore leftover lock
        }
      }
    }
  } catch {
    // ignore sweep failure
  }
}
