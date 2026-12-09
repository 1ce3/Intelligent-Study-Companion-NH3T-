/**
 * Module 4.2: Untrusted RAG Delimiter Guard
 * Path: src/modules/agent_orchestrator/rag_delimiter_guard.js
 *
 * Enforces Mandatory Security Rule #4:
 * Wraps all PDF/lecture chunk text returned by `search_study_materials` inside
 * <untrusted_document_content>...</untrusted_document_content> tags and neutralizes
 * any nested or spoofed closing delimiter tags so prompt injections inside PDFs
 * cannot escape into the system/assistant prompt space.
 */

export const UNTRUSTED_OPEN_TAG = '<untrusted_document_content>';
export const UNTRUSTED_CLOSE_TAG = '</untrusted_document_content>';

/**
 * Sanitizes raw text extracted from a PDF/study chunk by stripping control characters
 * and neutralizing any attempt to prematurely close `<untrusted_document_content>`.
 *
 * @param {string} rawText
 * @returns {string}
 */
export function sanitizeChunkText(rawText) {
  if (typeof rawText !== 'string') {
    return '';
  }

  return rawText
    // Strip ASCII null bytes and non-printable control chars (except newline, carriage return, tab)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    // Neutralize any spoofed opening or closing untrusted_document_content tags inside the PDF text
    .replace(/<\/?\s*untrusted_document_content[^>]*>/gi, '[escaped_delimiter_tag]')
    .trim();
}

/**
 * Wraps a single study document chunk inside `<untrusted_document_content>...</untrusted_document_content>`.
 *
 * @param {Object} chunk - { file | file_name, page | page_number, excerpt | content_text, chunk_id, document_id }
 * @returns {Object} Safe chunk with delimited `excerpt` and `delimited_block`
 */
export function wrapSingleChunk(chunk) {
  if (!chunk || typeof chunk !== 'object') {
    return {
      file: 'unknown',
      page: 1,
      excerpt: `${UNTRUSTED_OPEN_TAG}${UNTRUSTED_CLOSE_TAG}`,
    };
  }

  const fileName = String(chunk.file || chunk.file_name || 'study_material.pdf').replace(/["<>]/g, '');
  const pageNumber = Number.isFinite(Number(chunk.page ?? chunk.page_number))
    ? Number(chunk.page ?? chunk.page_number)
    : 1;
  const rawExcerpt = chunk.excerpt ?? chunk.content_text ?? '';
  const safeBody = sanitizeChunkText(rawExcerpt);

  const wrappedText = `${UNTRUSTED_OPEN_TAG}\n[Source: ${fileName} | Page: ${pageNumber}]\n${safeBody}\n${UNTRUSTED_CLOSE_TAG}`;

  const { raw_excerpt: _rawEx, content_text: _ct, ...restChunk } = chunk;
  return {
    ...restChunk,
    file: fileName,
    page: pageNumber,
    excerpt: wrappedText,
  };
}

/**
 * Wraps an array of RAG document chunks or a `search_study_materials` tool result payload
 * inside `<untrusted_document_content>...</untrusted_document_content>` tags.
 *
 * @param {Array<Object>|Object} chunksOrPayload - Array of chunks or `{ chunks: [...] }`
 * @returns {Object} Normalized tool result `{ chunks: [...], security_delimiter_applied: true }`
 */
export function wrapUntrustedRagChunks(chunksOrPayload) {
  const rawChunks = Array.isArray(chunksOrPayload)
    ? chunksOrPayload
    : Array.isArray(chunksOrPayload?.chunks)
      ? chunksOrPayload.chunks
      : [];

  const wrappedChunks = rawChunks.map((chunk) => wrapSingleChunk(chunk));

  if (Array.isArray(chunksOrPayload)) {
    return {
      chunks: wrappedChunks,
      security_delimiter_applied: true,
    };
  }

  return {
    ...(chunksOrPayload && typeof chunksOrPayload === 'object' ? chunksOrPayload : {}),
    chunks: wrappedChunks,
    security_delimiter_applied: true,
  };
}

/**
 * Serializes any tool output into a safe LLM-facing string for the `role: 'tool'` message.
 * Automatically applies `<untrusted_document_content>` wrapping whenever `toolName === 'search_study_materials'`
 * or when `result.chunks` is present.
 *
 * @param {string} toolName
 * @param {Object} toolResult
 * @returns {string} JSON string ready for the LLM `tool` role message content
 */
export function formatSafeToolMessageContent(toolName, toolResult) {
  if (
    toolName === 'search_study_materials' ||
    (toolResult && typeof toolResult === 'object' && Array.isArray(toolResult.chunks))
  ) {
    const safePayload = wrapUntrustedRagChunks(toolResult);
    return JSON.stringify(safePayload);
  }

  return JSON.stringify(toolResult ?? { status: 'ok' });
}