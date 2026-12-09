/**
 * POST /api/sources helpers: a minimal multipart/form-data reader (one file + text fields, size-capped)
 * and per-page text extraction for the source preview (GET /api/sources/:id/content).
 *
 *   pdf       -> pdfjs-dist (text layer only; scanned PDFs give empty pages)
 *   txt / md  -> UTF-8, one page
 *   docx      -> stored for download, no text preview
 * Anything else -> 415.
 */

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
// pdf.js needs its bundled standard fonts to read text from PDFs that use the 14 base fonts
const STANDARD_FONTS = join(dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), 'standard_fonts') + '/';
const MAX_MULTIPART_BYTES = MAX_SOURCE_BYTES + 64 * 1024;   // file + form overhead
const MAX_PDF_PAGES = 2000;
const TYPES = {
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** Reads the raw body with a hard cap (413 past it). */
export function readRawBody(req, limit = MAX_MULTIPART_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit * 2) { req.destroy(); reject(httpError(413, 'File is larger than 10 MB')); return; }
      if (size > limit) { chunks = null; return; }   // keep draining (up to 2× the cap) so the client receives the 413
      if (chunks) chunks.push(c);
    });
    req.on('end', () => (chunks ? resolve(Buffer.concat(chunks)) : reject(httpError(413, 'File is larger than 10 MB'))));
    req.on('error', reject);
  });
}

/** → {fields:{name:value}, file:{field, filename, contentType, data:Buffer}|null} */
export function parseMultipart(body, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!/^multipart\/form-data/i.test(contentType || '') || !m) throw httpError(400, 'Expected multipart/form-data');
  const boundary = Buffer.from(`--${(m[1] || m[2]).trim()}`);
  const fields = {};
  let file = null;
  let pos = body.indexOf(boundary);
  if (pos < 0) throw httpError(400, 'Malformed multipart body');
  for (let parts = 0; parts < 20; parts += 1) {
    pos += boundary.length;
    if (body.slice(pos, pos + 2).toString() === '--') break;           // closing boundary
    pos += 2;                                                         // CRLF
    const headerEnd = body.indexOf('\r\n\r\n', pos);
    if (headerEnd < 0) throw httpError(400, 'Malformed multipart body');
    const headers = body.slice(pos, headerEnd).toString('utf8');
    const next = body.indexOf(boundary, headerEnd + 4);
    if (next < 0) throw httpError(400, 'Malformed multipart body');
    const data = body.slice(headerEnd + 4, next - 2);                 // strip CRLF before boundary
    const name = /name="([^"]*)"/i.exec(headers)?.[1];
    const filename = /filename="([^"]*)"/i.exec(headers)?.[1];
    if (name && filename !== undefined) {
      if (!file) file = { field: name, filename, contentType: /content-type:\s*([^\r\n]+)/i.exec(headers)?.[1] || '', data };
    } else if (name) {
      fields[name] = data.toString('utf8').slice(0, 1000);
    }
    pos = next;
  }
  return { fields, file };
}

/** Decides the type from the extension AND the file's bytes. → 'pdf'|'txt'|'md'|'docx' or throws 415. */
export function detectType(filename, data) {
  const ext = String(filename).toLowerCase().split('.').pop();
  if (ext === 'pdf' && data.slice(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (ext === 'docx' && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04) return 'docx';
  if ((ext === 'txt' || ext === 'md') && !data.includes(0)) {
    const text = data.toString('utf8');
    if (!text.includes('�')) return ext;
  }
  throw httpError(415, 'Only PDF, DOCX, TXT and MD files can be uploaded');
}

export const mimeTypeOf = (type) => TYPES[type];

/**
 * Zero-dependency DOCX text extractor (reads `word/document.xml` from ZIP bytes via built-in `zlib`).
 * Preserves paragraphs and splits long documents into ~3,000-char pages so RAG, preview, and roadmaps work on .docx!
 */
function extractDocxPages(buf) {
  try {
    // Locate ZIP End of Central Directory (signature 0x06054b50)
    let eocd = -1;
    const minOff = Math.max(0, buf.length - 65557);
    for (let i = buf.length - 22; i >= minOff; i -= 1) {
      if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return [];
    const cdSize = buf.readUInt32LE(eocd + 12);
    const cdOffset = buf.readUInt32LE(eocd + 16);
    let pos = cdOffset;
    const cdEnd = Math.min(buf.length, cdOffset + cdSize);
    let xml = '';

    while (pos + 46 <= cdEnd) {
      if (buf.readUInt32LE(pos) !== 0x02014b50) break;
      const compression = buf.readUInt16LE(pos + 10);
      const compSize = buf.readUInt32LE(pos + 20);
      const nameLen = buf.readUInt16LE(pos + 28);
      const extraLen = buf.readUInt16LE(pos + 30);
      const commentLen = buf.readUInt16LE(pos + 32);
      const localOff = buf.readUInt32LE(pos + 42);
      const entryName = buf.slice(pos + 46, pos + 46 + nameLen).toString('utf8');
      pos += 46 + nameLen + extraLen + commentLen;

      if (entryName !== 'word/document.xml') continue;
      if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== 0x04034b50) break;
      const lNameLen = buf.readUInt16LE(localOff + 26);
      const lExtraLen = buf.readUInt16LE(localOff + 28);
      const dataStart = localOff + 30 + lNameLen + lExtraLen;
      const slice = buf.slice(dataStart, dataStart + compSize);
      if (compression === 0) xml = slice.toString('utf8');
      else if (compression === 8) xml = inflateRawSync(slice).toString('utf8');
      break;
    }
    if (!xml) return [];

    const decodeXml = (s) => s
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

    const plain = decodeXml(
      xml
        .replace(/<w:tab\b[^>]*\/>/g, ' ')
        .replace(/<w:br\b[^>]*\/>/g, '\n')
        .replace(/<\/w:p>/g, '\n')
        .replace(/<\/w:tr>/g, '\n')
        .replace(/<\/w:tc>/g, '  ')
        .replace(/<[^>]+>/g, '')
    )
      .normalize('NFC')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (!plain) return [];
    // Split into logical ~3,000-char pages on paragraph boundaries
    const pages = [];
    let cur = '';
    for (const para of plain.split(/\n+/)) {
      if (cur && cur.length + 1 + para.length > 3000) {
        pages.push(cur.trim());
        cur = para;
      } else {
        cur = cur ? `${cur}\n${para}` : para;
      }
    }
    if (cur.trim()) pages.push(cur.trim());
    return pages.slice(0, MAX_PDF_PAGES);
  } catch (err) {
    console.warn(`[sources] DOCX text extraction failed: ${err.message.slice(0, 120)}`);
    return [];
  }
}

/**
 * Repairs split Vietnamese syllables caused by legacy PDF font-switch glyph runs
 * (e.g. "ph ầ n" -> "phần", "v ớ i" -> "với", "n ằ m" -> "nằm", "véct ơ" -> "véctơ").
 * Only merges vowelless consonant onsets before an accented Vietnamese vowel + valid Vietnamese coda
 * so real standalone words (like "ở", "ý", "ô") are never falsely glued.
 */
export function repairSplitVietnameseGlyphs(text) {
  const s = String(text || '').normalize('NFC');
  if (!s) return s;
  const VI_ACCENTED_VOWEL =
    '[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴ]';
  const CONSONANT_ONSET = '(?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdfghklmnpqrstvwxzđBCDFGHKLMNPQRSTVWXZĐ])';
  const VI_CODA = '(?:ng|nh|ch|[inmtcpuyoINMTCPUYO])';
  const splitSyllableRe = new RegExp(
    `(?<![\\p{L}])(${CONSONANT_ONSET})[ \\t]+(${VI_ACCENTED_VOWEL})(?:[ \\t]+(${VI_CODA})(?![\\p{L}]))?`,
    'gu'
  );
  return s
    .replace(splitSyllableRe, (_, a, b, c) => `${a}${b}${c || ''}`)
    .replace(/(?<![\p{L}])(v[eé]ct)[ \t]+(ơ)(?![\p{L}])/giu, '$1$2')
    .replace(/[ \t]{2,}/g, ' ');
}

function joinPdfTextItems(items = []) {
  let out = '';
  let prev = null;
  for (const item of Array.isArray(items) ? items : []) {
    const str = String(item?.str || '');
    if (!str) {
      if (item?.hasEOL && out && !out.endsWith('\n')) out += '\n';
      continue;
    }
    if (prev && out && !out.endsWith('\n') && !out.endsWith(' ') && !str.startsWith(' ')) {
      const prevX = Number(prev.transform?.[4] ?? 0);
      const prevY = Number(prev.transform?.[5] ?? 0);
      const prevW = Number(prev.width ?? 0);
      const curX = Number(item.transform?.[4] ?? 0);
      const curY = Number(item.transform?.[5] ?? 0);
      const fontH = Math.max(8, Number(item.height || prev.height || 12));
      const sameLine = Math.abs(curY - prevY) <= fontH * 0.6;
      if (!sameLine) {
        out += '\n';
      } else {
        const gap = curX - (prevX + prevW);
        if (gap > fontH * 0.18) out += ' ';
      }
    }
    out += str;
    if (item?.hasEOL && !out.endsWith('\n')) out += '\n';
    prev = item;
  }
  return repairSplitVietnameseGlyphs(out)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** → string[] (one entry per page, Unicode NFC normalized). Never throws for a damaged file. */
export async function extractPages(type, data) {
  if (type === 'txt' || type === 'md') {
    const text = data.toString('utf8').normalize('NFC').replace(/\r\n/g, '\n').trim();
    if (!text) return [];
    // Split long TXT/MD files into ~3,000-char pages so preview + RAG + roadmap handle arbitrarily large text files
    const pages = [];
    let cur = '';
    for (const para of text.split(/\n{2,}/)) {
      if (cur && cur.length + 2 + para.length > 3000) {
        pages.push(cur.trim());
        cur = para;
      } else {
        cur = cur ? `${cur}\n\n${para}` : para;
      }
    }
    if (cur.trim()) pages.push(cur.trim());
    return pages;
  }
  if (type === 'docx') return extractDocxPages(data);
  if (type !== 'pdf') return [];
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, standardFontDataUrl: STANDARD_FONTS });
    const doc = await task.promise;
    const pages = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PDF_PAGES); i += 1) {
      const content = await (await doc.getPage(i)).getTextContent();
      pages.push(joinPdfTextItems(content.items));
    }
    await task.destroy();
    return pages;
  } catch (err) {
    console.warn(`[sources] PDF text extraction failed: ${err.message.slice(0, 120)}`);
    return [];
  }
}
