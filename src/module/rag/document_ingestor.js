/**
 * Pure-Node RAG Document Ingestor (B3)
 * Path: src/module/rag/document_ingestor.js
 *
 * - Zero external dependencies (Node built-ins only: node:zlib).
 * - Parses multipart/form-data uploads (file + course).
 * - Extracts text from TXT/MD/code/CSV/JSON and basic PDFs (including FlateDecode streams).
 * - Chunks text deterministically (~500 words/chunk with overlap) preserving page numbers.
 * - Generates vector embeddings via `aiClient.generateEmbeddings()` when available.
 */

import { inflateSync } from 'node:zlib';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'js', 'ts', 'jsx', 'tsx', 'py', 'java',
  'c', 'cpp', 'h', 'hpp', 'cs', 'go', 'rs', 'sql', 'json', 'csv',
  'html', 'css', 'xml', 'yaml', 'yml', 'tex',
]);

export function parseMultipartFormData(bodyBuffer, contentTypeHeader = '') {
  const match = String(contentTypeHeader).match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!match) {
    throw new Error('Missing multipart boundary in Content-Type header');
  }
  const boundary = match[1] || match[2];
  const delimiter = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');

  const fields = {};
  const files = [];

  let offset = bodyBuffer.indexOf(delimiter);
  while (offset !== -1) {
    const partStart = offset + delimiter.length;
    if (bodyBuffer[partStart] === 0x2d && bodyBuffer[partStart + 1] === 0x2d) break;

    const nextDelimiter = bodyBuffer.indexOf(delimiter, partStart);
    if (nextDelimiter === -1) break;

    let rawPart = bodyBuffer.subarray(partStart, nextDelimiter);
    if (rawPart[0] === 0x0d && rawPart[1] === 0x0a) rawPart = rawPart.subarray(2);
    if (rawPart.length >= 2 && rawPart[rawPart.length - 2] === 0x0d && rawPart[rawPart.length - 1] === 0x0a) {
      rawPart = rawPart.subarray(0, rawPart.length - 2);
    }

    const sepIdx = rawPart.indexOf(headerSep);
    if (sepIdx !== -1) {
      const headerStr = rawPart.subarray(0, sepIdx).toString('utf8');
      const dataBuf = rawPart.subarray(sepIdx + 4);
      const dispLine = headerStr.split(/\r?\n/).find((l) => /^content-disposition:/i.test(l)) || '';
      const nameMatch = dispLine.match(/;\s*name="([^"]+)"/i);
      const fileMatch = dispLine.match(/;\s*filename="([^"]*)"/i);
      const ct = headerStr.match(/content-type:\s*([^\r\n;]+)/i);
      if (nameMatch) {
        const fieldName = nameMatch[1];
        const fileName = fileMatch ? fileMatch[1] : undefined;
        if (fileName !== undefined) {
          files.push({
            fieldName,
            fileName: fileName.replace(/[/\\]/g, '_'),
            contentType: ct ? ct[1].trim() : 'application/octet-stream',
            buffer: Buffer.from(dataBuf),
          });
        } else {
          fields[fieldName] = dataBuf.toString('utf8');
        }
      }
    }
    offset = nextDelimiter;
  }

  return { fields, files };
}

function extractPdfOperators(contentStr) {
  const pieces = [];
  const literalRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  let m;
  while ((m = literalRe.exec(contentStr)) !== null) {
    const unescaped = m[1]
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\');
    if (unescaped.trim()) pieces.push(unescaped);
  }
  return pieces.join(' ').replace(/\s+/g, ' ').trim();
}

export function extractTextFromPdfBuffer(buffer) {
  const latin1 = buffer.toString('latin1');
  const pages = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  let pageNum = 0;

  while ((match = streamRe.exec(latin1)) !== null) {
    const rawStream = Buffer.from(match[1], 'latin1');
    let decoded = '';
    try {
      decoded = inflateSync(rawStream).toString('latin1');
    } catch {
      decoded = rawStream.toString('latin1');
    }
    if (decoded.includes('BT') || decoded.includes('Tj') || decoded.includes('TJ')) {
      const text = extractPdfOperators(decoded);
      if (text.length >= 10) {
        pageNum += 1;
        pages.push({ page_number: pageNum, text });
      }
    }
  }

  if (pages.length === 0) {
    const fallback = extractPdfOperators(latin1);
    if (fallback) pages.push({ page_number: 1, text: fallback });
  }

  return pages;
}

export function extractTextFromBuffer(buffer, fileName = 'document.txt') {
  const ext = (String(fileName).split('.').pop() || 'txt').toLowerCase();
  if (ext === 'pdf') {
    const pages = extractTextFromPdfBuffer(buffer);
    return {
      fileType: 'pdf',
      pages: pages.length ? pages : [{ page_number: 1, text: `[Uploaded PDF: ${fileName}]` }],
    };
  }

  const rawText = buffer.toString('utf8').replace(/\0/g, '').trim();
  const fileType = TEXT_EXTENSIONS.has(ext) ? ext : 'file';
  if (!rawText) {
    return { fileType, pages: [{ page_number: 1, text: `[Uploaded file: ${fileName}]` }] };
  }

  const rawPages = rawText.includes('\f')
    ? rawText.split('\f').map((p) => p.trim()).filter(Boolean)
    : [rawText];

  return {
    fileType,
    pages: rawPages.map((text, idx) => ({ page_number: idx + 1, text })),
  };
}

export function chunkTextByWords(pages = [], { wordsPerChunk = 500, overlapWords = 50 } = {}) {
  const chunks = [];
  const step = Math.max(1, wordsPerChunk - overlapWords);

  for (const page of pages) {
    const words = String(page.text || '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    if (words.length <= wordsPerChunk) {
      chunks.push({ page_number: page.page_number || 1, content_text: words.join(' ') });
      continue;
    }

    for (let i = 0; i < words.length; i += step) {
      const slice = words.slice(i, i + wordsPerChunk);
      if (slice.length === 0) break;
      chunks.push({ page_number: page.page_number || 1, content_text: slice.join(' ') });
      if (i + wordsPerChunk >= words.length) break;
    }
  }

  return chunks;
}

export async function ingestDocument({ buffer, fileName, aiClient = null, wordsPerChunk = 500 }) {
  const { fileType, pages } = extractTextFromBuffer(buffer, fileName);
  const baseChunks = chunkTextByWords(pages, { wordsPerChunk });

  let embeddings = null;
  if (aiClient && typeof aiClient.generateEmbeddings === 'function' && baseChunks.length > 0) {
    embeddings = await aiClient.generateEmbeddings(baseChunks.map((c) => c.content_text));
  }

  const chunks = baseChunks.map((c, idx) => ({
    page_number: c.page_number,
    content_text: c.content_text,
    embedding: Array.isArray(embeddings) && Array.isArray(embeddings[idx]) ? embeddings[idx] : null,
  }));

  return {
    fileType,
    pageCount: Math.max(1, pages.length),
    chunks,
  };
}
