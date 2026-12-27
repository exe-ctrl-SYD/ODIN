// @target: /apps/observatory/server/httpUtils.mjs | @lang: javascript
// @intent: HTTP transport, security origin checks, static asset delivery, and Observatory directory constants.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const OBSERVATORY_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const HOST = '127.0.0.1';

export const PORT = Number(process.env.PORT ?? 3100);

export const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024;

export const YGGDRASIL_MAX_BODY_BYTES = 20 * 1024 * 1024;

export const LEGACY_ROOT_ANCHOR_NUID = 'ODIN-SYS-ROOT-FE-SYD';

export const ROOT_ANCHOR_NUID = 'ODIN-RUNE-ROOT-FE-SYD';

export const STATIC_ASSETS = new Map([
  ['/', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', contentType: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', contentType: 'text/css; charset=utf-8' }],
  ['/liveGraphModel.js', { file: 'liveGraphModel.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/knowledgeMap.js', { file: 'knowledgeMap.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/app.js', { file: 'app.js', contentType: 'application/javascript; charset=utf-8' }],
]);

export function clipText(str, maxChars) {
  const s = String(str ?? '');
  if (!s) return '';
  return s.length <= maxChars ? s : `${s.slice(0, maxChars)}\n... (truncated ${s.length - maxChars} chars)`;
}

export function formatNodePreview(nodes, limit = 30) {
  if (!Array.isArray(nodes) || nodes.length === 0) return 'Final Answer: []';
  const head = nodes.slice(0, limit).join(', ');
  const tail = nodes.length > limit ? `, ... (+${nodes.length - limit} more)` : '';
  return `Final Answer: [${head}${tail}]`;
}

export function readJsonBody(req, maxBytes = DEFAULT_MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let byteLen = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      byteLen += chunk.length;
      if (byteLen > maxBytes) {
        settled = true;
        req.destroy();
        const err = new Error(`Body too large (exceeded ${Math.round(maxBytes / (1024 * 1024))} MB limit)`);
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      if (byteLen === 0) {
        resolve({});
        return;
      }
      const ctype = String(req.headers['content-type'] ?? '').toLowerCase();
      if (ctype && !ctype.includes('application/json') && !ctype.includes('+json')) {
        const err = new Error('Unsupported Content-Type: expected application/json.');
        err.statusCode = 415;
        reject(err);
        return;
      }
      try {
        const raw = Buffer.concat(chunks, byteLen).toString('utf8');
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch (err) {
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', (err) => {
      if (!settled) reject(err);
    });
  });
}

export function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  });
  res.end(body);
}

export const ALLOWED_LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function extractHostHeaderHostname(hostHeader) {
  const raw = String(hostHeader ?? '').trim().toLowerCase();
  if (!raw) return '';
  if (raw.startsWith('[')) {
    const closeIdx = raw.indexOf(']');
    return closeIdx > 0 ? raw.slice(0, closeIdx + 1) : raw;
  }
  const colonIdx = raw.indexOf(':');
  return colonIdx > 0 ? raw.slice(0, colonIdx) : raw;
}

export function isOriginAllowed(req) {
  const hostName = extractHostHeaderHostname(req.headers.host);
  if (hostName && !ALLOWED_LOCAL_HOSTNAMES.has(hostName)) {
    return 'Invalid Host header (local loopback only).';
  }
  const method = String(req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    const fetchSite = String(req.headers['sec-fetch-site'] ?? '').trim().toLowerCase();
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return 'Blocked cross-site mutating request (Sec-Fetch-Site).';
    }
    const originHeader = String(req.headers.origin ?? '').trim();
    if (originHeader) {
      try {
        const origUrl = new URL(originHeader);
        const origHost = origUrl.hostname.toLowerCase();
        if (origHost !== '127.0.0.1' && origHost !== 'localhost' && origHost !== '::1' && origHost !== '[::1]') {
          return 'Blocked cross-origin mutating request.';
        }
      } catch {
        return 'Malformed Origin header.';
      }
    }
  }
  return null;
}

export function rejectNonCreatorRole(res, rawRole, actionLabel) {
  if (rawRole === undefined || rawRole === null) return false;
  const normalized = String(rawRole).trim().toLowerCase();
  if (!normalized || normalized === 'creator') return false;
  sendJson(res, 403, {
    ok: false,
    error: `Creator role required for ${actionLabel}.`,
  });
  return true;
}

export function serveStaticAsset(req, res, url, errorStore) {
  const asset = req.method === 'GET' ? STATIC_ASSETS.get(url.pathname) : undefined;
  if (!asset) return false;
  try {
    const content = fs.readFileSync(path.join(OBSERVATORY_DIR, asset.file), 'utf8');
    res.writeHead(200, {
      'Content-Type': asset.contentType,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    });
    res.end(content);
  } catch (err) {
    const entry = errorStore.record({
      severity: 'error',
      source: 'server:static',
      route: url.pathname,
      statusCode: 500,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    sendJson(res, 500, { error: entry.message, plainEnglish: entry.plainEnglish, suggestion: entry.suggestion, errorId: entry.id });
  }
  return true;
}
