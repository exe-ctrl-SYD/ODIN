// @target: /apps/observatory/pdfExtract.mjs [new file] | @lang: javascript | @theory: Formal Languages & Parsing
// @intent: Pure-Node zero-dependency document extractor for Yggdrasil supporting .md, .txt, and .pdf within Odin's 96 MB heap budget.

import zlib from 'node:zlib';

export const MAX_PDF_BYTES = 12 * 1024 * 1024;
export const MAX_TEXT_BYTES = 8 * 1024 * 1024;
export const MAX_EXTRACTED_CHARS = 2 * 1024 * 1024;

function decodePdfOctalAndEscapes(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i += 1;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === 'n') out += '\n';
    else if (esc === 'r') out += '\r';
    else if (esc === 't') out += '\t';
    else if (esc === 'b') out += '\b';
    else if (esc === 'f') out += '\f';
    else if (esc === '(' || esc === ')' || esc === '\\') out += esc;
    else if (esc === '\r') {
      if (raw[i + 1] === '\n') i += 1;
    } else if (esc === '\n') {
      // line continuation
    } else if (esc >= '0' && esc <= '7') {
      let oct = esc;
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') {
        oct += raw[i + 1];
        i += 1;
        if (raw[i + 1] >= '0' && raw[i + 1] <= '7') {
          oct += raw[i + 1];
          i += 1;
        }
      }
      const code = parseInt(oct, 8);
      if (code > 0) out += String.fromCharCode(code);
    } else {
      out += esc;
    }
  }
  return out;
}

function decodeHexToUnicodeString(hexInput) {
  let clean = hexInput.replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  if (clean.length % 2 === 1) clean += '0';

  if (clean.startsWith('FEFF') && clean.length >= 8) {
    let out = '';
    for (let i = 4; i + 3 < clean.length; i += 4) {
      const code = parseInt(clean.slice(i, i + 4), 16);
      if (code >= 0x20 || code === 0x0a || code === 0x09) {
        out += String.fromCharCode(code);
      }
    }
    return out;
  }

  let out = '';
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const byte = parseInt(clean.slice(i, i + 2), 16);
    if ((byte >= 0x20 && byte <= 0x7e) || byte >= 0xa0 || byte === 0x0a || byte === 0x09) {
      out += String.fromCharCode(byte);
    }
  }
  return out;
}

function decodePdfHex(hexInput, cmap) {
  let clean = hexInput.replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  if (clean.length % 2 === 1) clean += '0';

  if (clean.startsWith('FEFF')) {
    return decodeHexToUnicodeString(clean);
  }

  if (cmap && cmap.size > 0) {
    if (clean.length % 4 === 0) {
      let mapped = '';
      let hits = 0;
      const total = clean.length / 4;
      for (let i = 0; i < clean.length; i += 4) {
        const key4 = clean.slice(i, i + 4);
        const val = cmap.get(key4);
        if (val !== undefined) {
          mapped += val;
          hits += 1;
        } else {
          const code = parseInt(key4, 16);
          if (code >= 0x20 && code <= 0xff) mapped += String.fromCharCode(code);
        }
      }
      if (hits > 0 && hits >= Math.ceil(total * 0.4)) {
        return mapped;
      }
    }
    if (clean.length % 2 === 0) {
      let mapped = '';
      let hits = 0;
      const total = clean.length / 2;
      for (let i = 0; i < clean.length; i += 2) {
        const key2 = clean.slice(i, i + 2);
        const val = cmap.get(key2);
        if (val !== undefined) {
          mapped += val;
          hits += 1;
        } else {
          const code = parseInt(key2, 16);
          if (code >= 0x20 && code <= 0xff) mapped += String.fromCharCode(code);
        }
      }
      if (hits > 0 && hits >= Math.ceil(total * 0.4)) {
        return mapped;
      }
    }
  }

  return decodeHexToUnicodeString(clean);
}

function parseToUnicodeCMap(text, cmap) {
  const sectionRe = /(beginbfchar[\s\S]*?endbfchar|beginbfrange[\s\S]*?endbfrange)/g;
  let m;
  while ((m = sectionRe.exec(text)) !== null) {
    const section = m[1];
    if (section.startsWith('beginbfchar')) {
      const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
      let pm;
      while ((pm = pairRe.exec(section)) !== null) {
        const src = pm[1].toUpperCase();
        const dstHex = pm[2].toUpperCase();
        let dst = '';
        if (dstHex.length === 4) {
          dst = String.fromCharCode(parseInt(dstHex, 16));
        } else if (dstHex.length > 4 && dstHex.length % 4 === 0) {
          for (let i = 0; i < dstHex.length; i += 4) {
            dst += String.fromCharCode(parseInt(dstHex.slice(i, i + 4), 16));
          }
        } else {
          dst = decodeHexToUnicodeString(dstHex);
        }
        if (dst) cmap.set(src, dst);
      }
      continue;
    }

    const lines = section.split(/\r?\n/);
    for (const line of lines) {
      const arrayMatch = /^\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]+)\]/.exec(line);
      if (arrayMatch) {
        const start = parseInt(arrayMatch[1], 16);
        const end = parseInt(arrayMatch[2], 16);
        const width = arrayMatch[1].length;
        const targets = arrayMatch[3].match(/<([0-9A-Fa-f]+)>/g) ?? [];
        for (let code = start, idx = 0; code <= end && idx < targets.length && idx < 512; code += 1, idx += 1) {
          const hexKey = code.toString(16).toUpperCase().padStart(width, '0');
          const dstHex = targets[idx].slice(1, -1);
          const unicode = dstHex.length >= 4
            ? String.fromCharCode(parseInt(dstHex.slice(0, 4), 16))
            : decodeHexToUnicodeString(dstHex);
          if (unicode) cmap.set(hexKey, unicode);
        }
        continue;
      }

      const rangeMatch = /^\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/.exec(line);
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 16);
        const end = parseInt(rangeMatch[2], 16);
        const width = rangeMatch[1].length;
        const dstStart = parseInt(rangeMatch[3], 16);
        const count = Math.min(512, Math.max(0, end - start + 1));
        for (let offset = 0; offset < count; offset += 1) {
          const hexKey = (start + offset).toString(16).toUpperCase().padStart(width, '0');
          const ch = String.fromCharCode(dstStart + offset);
          if (ch) cmap.set(hexKey, ch);
        }
      }
    }
  }
}

function findPrecedingDictionary(latinText, streamKeywordIndex) {
  let cursor = streamKeywordIndex - 1;
  while (cursor >= 0 && /\s/.test(latinText[cursor])) cursor -= 1;
  if (cursor < 1 || latinText[cursor] !== '>' || latinText[cursor - 1] !== '>') {
    return '';
  }
  let depth = 0;
  for (let i = cursor; i >= 1; i -= 1) {
    if (latinText[i] === '>' && latinText[i - 1] === '>') {
      depth += 1;
      i -= 1;
    } else if (latinText[i] === '<' && latinText[i - 1] === '<') {
      depth -= 1;
      if (depth === 0) {
        return latinText.slice(i - 1, cursor + 1);
      }
      i -= 1;
    }
  }
  return '';
}

function tokenizePdfContent(content) {
  const tokens = [];
  let i = 0;
  const len = content.length;

  while (i < len) {
    const ch = content[i];
    if (ch <= ' ') {
      i += 1;
      continue;
    }
    if (ch === '%') {
      while (i < len && content[i] !== '\n' && content[i] !== '\r') i += 1;
      continue;
    }
    if (ch === '(') {
      let depth = 1;
      let start = i + 1;
      let raw = '';
      i += 1;
      while (i < len && depth > 0) {
        const c = content[i];
        if (c === '\\') {
          raw += c + (content[i + 1] ?? '');
          i += 2;
          continue;
        }
        if (c === '(') depth += 1;
        else if (c === ')') {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
        raw += c;
        i += 1;
      }
      tokens.push({ type: 'str', value: decodePdfOctalAndEscapes(raw) });
      continue;
    }
    if (ch === '<' && content[i + 1] === '<') {
      tokens.push({ type: 'op', value: '<<' });
      i += 2;
      continue;
    }
    if (ch === '>' && content[i + 1] === '>') {
      tokens.push({ type: 'op', value: '>>' });
      i += 2;
      continue;
    }
    if (ch === '<') {
      const end = content.indexOf('>', i + 1);
      if (end === -1) break;
      tokens.push({ type: 'hex', value: content.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (ch === '[' || ch === ']') {
      tokens.push({ type: 'bracket', value: ch });
      i += 1;
      continue;
    }
    if (ch === '/') {
      let end = i + 1;
      while (end < len && !/[\s()<>[\]{}/%]/.test(content[end])) end += 1;
      tokens.push({ type: 'name', value: content.slice(i, end) });
      i = end;
      continue;
    }
    let end = i;
    while (end < len && !/[\s()<>[\]{}/%]/.test(content[end])) end += 1;
    if (end === i) {
      i += 1;
      continue;
    }
    const word = content.slice(i, end);
    i = end;
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
      tokens.push({ type: 'num', value: Number(word) });
    } else {
      tokens.push({ type: 'op', value: word });
    }
  }
  return tokens;
}

function decodeLiteralWithCmap(str, activeCmap) {
  if (!str || !activeCmap || activeCmap.size === 0) return str;
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code === 0x0a) {
      out += '\n';
      continue;
    }
    if (code < 0x20 || code >= 0x7f) {
      const hex = code.toString(16).toUpperCase().padStart(2, '0');
      const mapped = activeCmap.get(hex);
      if (mapped) {
        out += mapped;
        continue;
      }
      if (code === 0x0d) {
        out += '\r';
        continue;
      }
      if (code < 0x20) {
        out += ' ';
        continue;
      }
    }
    out += str[i];
  }
  return out;
}

function extractTextFromContentStream(streamText, cmap, fontCmaps) {
  if (!streamText.includes('BT') && !streamText.includes('Tj') && !streamText.includes('TJ')) {
    return '';
  }

  const blocks = [];
  const btRe = /\bBT\b([\s\S]*?)\bET\b/g;
  let match;
  let foundBt = false;
  while ((match = btRe.exec(streamText)) !== null) {
    foundBt = true;
    blocks.push(match[1]);
  }
  if (!foundBt) {
    return '';
  }

  const pieces = [];
  let lastTmY = null;
  let activeCmap = cmap;

  for (const block of blocks) {
    const tokens = tokenizePdfContent(block);
    const stack = [];
    let inArray = false;
    let arrayItems = [];

    for (const tok of tokens) {
      if (tok.type === 'bracket' && tok.value === '[') {
        inArray = true;
        arrayItems = [];
        continue;
      }
      if (tok.type === 'bracket' && tok.value === ']') {
        inArray = false;
        stack.push({ type: 'array', value: arrayItems });
        continue;
      }
      if (inArray) {
        arrayItems.push(tok);
        continue;
      }
      if (tok.type !== 'op') {
        stack.push(tok);
        continue;
      }

      const op = tok.value;
      if (op === 'Tf') {
        stack.pop();
        const fontTok = stack.pop();
        if (fontTok?.type === 'name' && fontCmaps?.has(fontTok.value)) {
          activeCmap = fontCmaps.get(fontTok.value);
        } else {
          activeCmap = cmap;
        }
        stack.length = 0;
      } else if (op === 'Tj') {
        const arg = stack.pop();
        if (arg?.type === 'str') pieces.push(decodeLiteralWithCmap(arg.value, activeCmap));
        else if (arg?.type === 'hex') pieces.push(decodePdfHex(arg.value, activeCmap));
      } else if (op === 'TJ') {
        const arg = stack.pop();
        if (arg?.type === 'array') {
          for (const item of arg.value) {
            if (item.type === 'str') pieces.push(decodeLiteralWithCmap(item.value, activeCmap));
            else if (item.type === 'hex') pieces.push(decodePdfHex(item.value, activeCmap));
            else if (item.type === 'num' && item.value < -120) pieces.push(' ');
          }
        }
      } else if (op === "'" || op === '"') {
        const arg = stack.pop();
        if (op === '"') {
          stack.pop();
          stack.pop();
        }
        pieces.push('\n');
        if (arg?.type === 'str') pieces.push(decodeLiteralWithCmap(arg.value, activeCmap));
        else if (arg?.type === 'hex') pieces.push(decodePdfHex(arg.value, activeCmap));
      } else if (op === 'T*') {
        pieces.push('\n');
      } else if (op === 'Td' || op === 'TD') {
        const ty = stack.pop();
        const tx = stack.pop();
        if (ty?.type === 'num' && Math.abs(ty.value) > 1) {
          pieces.push('\n');
        } else if (tx?.type === 'num' && tx.value > 15) {
          pieces.push(' ');
        }
      } else if (op === 'Tm') {
        const f = stack.pop();
        stack.pop();
        stack.pop();
        stack.pop();
        stack.pop();
        stack.pop();
        if (f?.type === 'num') {
          if (lastTmY !== null && Math.abs(f.value - lastTmY) > 1) {
            pieces.push('\n');
          }
          lastTmY = f.value;
        }
      } else {
        stack.length = 0;
      }
    }
    pieces.push('\n');
  }

  return pieces.join('');
}

function normalizeExtractedText(raw) {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00AD/g, '')
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\uF0B7/g, '- ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/([A-Za-z]{2,})-\n([a-z]{2,})/g, '$1$2')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractTextFromPdfBuffer(buffer, options = {}) {
  const maxBytes = options.maxBytes ?? MAX_PDF_BYTES;
  const maxChars = options.maxChars ?? MAX_EXTRACTED_CHARS;
  const warnings = [];
  const errors = [];

  if (!Buffer.isBuffer(buffer)) {
    return {
      ok: false,
      text: '',
      pageCount: 0,
      warnings,
      errors: ['PDF input is not a binary buffer.'],
      code: 'PDF_INVALID',
    };
  }

  if (buffer.length > maxBytes) {
    return {
      ok: false,
      text: '',
      pageCount: 0,
      warnings,
      errors: [`PDF exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`],
      code: 'PDF_TOO_LARGE',
    };
  }

  const headerProbe = buffer.subarray(0, Math.min(1024, buffer.length)).toString('latin1');
  if (!headerProbe.includes('%PDF-')) {
    return {
      ok: false,
      text: '',
      pageCount: 0,
      warnings,
      errors: ['File does not start with a valid %PDF- header.'],
      code: 'PDF_INVALID',
    };
  }

  const latin = buffer.toString('latin1');
  if (/\/Encrypt\b/.test(latin)) {
    return {
      ok: false,
      text: '',
      pageCount: 0,
      warnings,
      errors: ['Encrypted or password-protected PDFs cannot be extracted locally. Export an unencrypted PDF or .md/.txt file.'],
      code: 'PDF_ENCRYPTED',
    };
  }

  const pageMatches = latin.match(/\/Type\s*\/Page(?!s)\b/g);
  const pageCount = Math.max(1, pageMatches ? pageMatches.length : 1);

  const decodedStreams = [];
  const objectStreamRecords = [];
  const cmapStreamRecords = [];
  const streamRe = /stream\r?\n/g;
  let sMatch;
  let totalDecodedChars = 0;

  while ((sMatch = streamRe.exec(latin)) !== null) {
    const streamStart = sMatch.index + sMatch[0].length;
    const endIdx = latin.indexOf('endstream', streamStart);
    if (endIdx === -1) break;

    let streamEnd = endIdx;
    if (latin[streamEnd - 1] === '\n') streamEnd -= 1;
    if (latin[streamEnd - 1] === '\r') streamEnd -= 1;

    const dict = findPrecedingDictionary(latin, sMatch.index);
    const isObjStm = /\/Type\s*\/ObjStm\b/.test(dict);
    if (
      !isObjStm &&
      /\/Subtype\s*\/(?:Image|Type1C|CIDFontType0C|OpenType|XML)\b|\/Type\s*\/XRef\b|\/Length1\b|\/(?:CCITTFaxDecode|DCTDecode|JBIG2Decode|JPXDecode)\b/.test(
        dict,
      )
    ) {
      streamRe.lastIndex = endIdx + 9;
      continue;
    }

    const rawSlice = buffer.subarray(streamStart, Math.max(streamStart, streamEnd));
    let streamBytes = rawSlice;

    if (/\/FlateDecode\b/.test(dict)) {
      try {
        streamBytes = zlib.inflateSync(rawSlice);
      } catch {
        try {
          streamBytes = zlib.inflateRawSync(rawSlice);
        } catch (err) {
          warnings.push(`Skipped compressed PDF stream (${err instanceof Error ? err.message : String(err)})`);
          streamRe.lastIndex = endIdx + 9;
          continue;
        }
      }
    }

    const decodedText = streamBytes.toString('latin1');
    if (isObjStm) {
      const firstMatch = /\/First\s+(\d+)/.exec(dict);
      if (firstMatch) {
        const first = Number(firstMatch[1]);
        const hdr = decodedText.slice(0, first).trim().split(/\s+/);
        for (let hi = 0; hi + 1 < hdr.length; hi += 2) {
          const objId = hdr[hi];
          const off = first + Number(hdr[hi + 1]);
          const nextOff = hi + 3 < hdr.length ? first + Number(hdr[hi + 3]) : decodedText.length;
          objectStreamRecords.push({ id: objId, body: decodedText.slice(off, nextOff) });
        }
      }
      streamRe.lastIndex = endIdx + 9;
      continue;
    }

    if (
      decodedText.startsWith('%!PS-AdobeFont') ||
      decodedText.startsWith('OTTO') ||
      (decodedText.includes('glyf') && decodedText.includes('hhea'))
    ) {
      streamRe.lastIndex = endIdx + 9;
      continue;
    }

    if (decodedText.includes('beginbfchar') || decodedText.includes('beginbfrange')) {
      const preObjWindow = latin.slice(Math.max(0, sMatch.index - dict.length - 64), sMatch.index);
      let objId = null;
      const objRe = /\b(\d+)\s+0\s+obj\b/g;
      let om;
      while ((om = objRe.exec(preObjWindow)) !== null) objId = om[1];
      cmapStreamRecords.push({ objId, text: decodedText });
      streamRe.lastIndex = endIdx + 9;
      continue;
    }

    totalDecodedChars += decodedText.length;
    decodedStreams.push(decodedText);
    streamRe.lastIndex = endIdx + 9;
    if (totalDecodedChars > maxChars * 4) {
      warnings.push('Truncated PDF stream scan after reaching memory safety cap.');
      break;
    }
  }

  const cmap = new Map();
  const cmapByObjNum = new Map();
  for (const rec of cmapStreamRecords) {
    const single = new Map();
    parseToUnicodeCMap(rec.text, single);
    if (rec.objId) cmapByObjNum.set(rec.objId, single);
    for (const [k, v] of single) {
      if (!cmap.has(k)) cmap.set(k, v);
    }
  }

  const fontObjToCmap = new Map();
  for (const rec of objectStreamRecords) {
    if (!rec.body.includes('/ToUnicode')) continue;
    const tu = /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(rec.body);
    if (tu && cmapByObjNum.has(tu[1])) {
      fontObjToCmap.set(rec.id, cmapByObjNum.get(tu[1]));
    }
  }
  const topTuRe = /\/ToUnicode\s+(\d+)\s+0\s+R/g;
  let tuMatch;
  while ((tuMatch = topTuRe.exec(latin)) !== null) {
    if (!cmapByObjNum.has(tuMatch[1])) continue;
    const win = latin.slice(Math.max(0, tuMatch.index - 500), tuMatch.index);
    const objRe = /\b(\d+)\s+0\s+obj\b/g;
    let om;
    let lastObj = null;
    while ((om = objRe.exec(win)) !== null) lastObj = om[1];
    if (lastObj && !fontObjToCmap.has(lastObj)) {
      fontObjToCmap.set(lastObj, cmapByObjNum.get(tuMatch[1]));
    }
  }

  const fontCmaps = new Map();
  if (fontObjToCmap.size > 0) {
    const refRe = /\/([A-Za-z0-9_+.-]+)\s+(\d+)\s+0\s+R/g;
    for (const sourceText of [latin, ...objectStreamRecords.map((r) => r.body)]) {
      refRe.lastIndex = 0;
      let rm;
      while ((rm = refRe.exec(sourceText)) !== null) {
        const cm = fontObjToCmap.get(rm[2]);
        if (cm) fontCmaps.set(`/${rm[1]}`, cm);
      }
    }
  }

  const textChunks = [];
  let charCount = 0;

  for (const st of decodedStreams) {
    const extracted = extractTextFromContentStream(st, cmap, fontCmaps);
    if (extracted) {
      textChunks.push(extracted);
      charCount += extracted.length;
      if (charCount >= maxChars) {
        warnings.push('Extracted PDF text truncated at 2 MB character safety cap.');
        break;
      }
    }
  }

  // Fallback for plain unwrapped PDF content if no streams contained BT..ET
  if (textChunks.length === 0) {
    const direct = extractTextFromContentStream(latin, cmap, fontCmaps);
    if (direct.trim()) textChunks.push(direct);
  }

  const normalized = normalizeExtractedText(textChunks.join('\n'));
  if (!normalized) {
    warnings.push('No selectable text operators were found inside this PDF (it may be scanned images or vector outlines).');
    return {
      ok: false,
      text: '',
      pageCount,
      warnings,
      errors: ['PDF contains no extractable text (possibly scanned/image-only). Run OCR or upload .md/.txt instead.'],
      code: 'PDF_NO_TEXT',
    };
  }

  return {
    ok: true,
    text: normalized.slice(0, maxChars),
    pageCount,
    warnings,
    errors,
  };
}

export function extractDocumentText(input) {
  const name = String(input?.name ?? 'document.txt').trim() || 'document.txt';
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')).toLowerCase() : '.txt';

  if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    let text = typeof input?.text === 'string' ? input.text : '';
    let byteLength = Buffer.byteLength(text, 'utf8');
    if (!text && typeof input?.contentBase64 === 'string' && input.contentBase64.length > 0) {
      const buf = Buffer.from(input.contentBase64, 'base64');
      byteLength = buf.length;
      if (byteLength > MAX_TEXT_BYTES) {
        return {
          ok: false,
          name,
          format: ext.slice(1),
          text: '',
          byteLength,
          pageCount: 0,
          warnings: [],
          errors: [`Text file exceeds maximum allowed size (${Math.round(MAX_TEXT_BYTES / (1024 * 1024))} MB).`],
          code: 'TEXT_TOO_LARGE',
        };
      }
      text = buf.toString('utf8');
    }
    if (byteLength > MAX_TEXT_BYTES) {
      return {
        ok: false,
        name,
        format: ext.slice(1),
        text: '',
        byteLength,
        pageCount: 0,
        warnings: [],
        errors: [`Text file exceeds maximum allowed size (${Math.round(MAX_TEXT_BYTES / (1024 * 1024))} MB).`],
        code: 'TEXT_TOO_LARGE',
      };
    }
    return {
      ok: true,
      name,
      format: ext === '.txt' ? 'txt' : 'md',
      text: text.replace(/\r\n/g, '\n'),
      byteLength,
      pageCount: 1,
      warnings: [],
      errors: [],
    };
  }

  if (ext === '.pdf') {
    if (typeof input?.contentBase64 !== 'string' || !input.contentBase64.trim()) {
      return {
        ok: false,
        name,
        format: 'pdf',
        text: '',
        byteLength: 0,
        pageCount: 0,
        warnings: [],
        errors: ['Missing PDF binary payload (contentBase64).'],
        code: 'PDF_INVALID',
      };
    }
    const buf = Buffer.from(input.contentBase64, 'base64');
    const res = extractTextFromPdfBuffer(buf);
    return {
      ...res,
      name,
      format: 'pdf',
      byteLength: buf.length,
    };
  }

  return {
    ok: false,
    name,
    format: ext.replace(/^\./, '') || 'unknown',
    text: '',
    byteLength: 0,
    pageCount: 0,
    warnings: [],
    errors: [`Unsupported file format "${ext}". Yggdrasil accepts .md, .txt, and .pdf files.`],
    code: 'UNSUPPORTED_FORMAT',
  };
}
