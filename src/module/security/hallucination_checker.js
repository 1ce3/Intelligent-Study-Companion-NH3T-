/**
 * 4-Layer Deterministic Hallucination Checker
 * Path: src/module/security/hallucination_checker.js
 *
 * Fast (< 5 ms), zero-extra-LLM-token verification pipeline:
 * - Layer 1: Pre-Publish Quiz & STEM Verifier (`verifyPracticeQuizPayload`)
 *            Uses Module 7 `verifyQuizQuestionsWithSubjectChecker` to auto-correct wrong
 *            math/SI-unit answer keys and flag unanswerable or malformed questions.
 * - Layer 2: RAG Citation & Page Verifier
 *            Catches fabricated filenames (`FABRICATED_SOURCE`), unretrieved page numbers
 *            (`UNVERIFIED_PAGE`), and claims citing notes when RAG returned 0 chunks (`UNSUPPORTED_SOURCE_CLAIM`).
 * - Layer 3: Deterministic RAG Grounding & Numeric Fidelity (ONLY when RAG was used)
 *            Computes lexical + physical-quantity support against retrieved chunks.
 * - Layer 4: Inline Arithmetic Sanity Check + External URL Whitelist Scanner
 *            Catches obvious numeric slips (`12 * 4 = 52`) and unverified/hallucinated URLs.
 */

import {
  verifyQuizQuestionsWithSubjectChecker,
  evaluateSafeMathExpression,
  checkSubjectAnswerEquivalence,
} from '../study_and_gamification/quiz_and_diagnostic.js';
import { isAllowedExternalUrl } from './guardrails.js';
import { tokenizeUnicode, detectLanguage, foldVietnamese } from '../i18n/index.js';

function stripFencedCode(text = '') {
  return String(text || '').replace(/```[\s\S]*?```/g, ' ');
}

function stripUrls(text = '') {
  return String(text || '').replace(/https?:\/\/[^\s)\]]+/g, ' ');
}

function tokenizeContent(text = '') {
  return [
    ...new Set(
      tokenizeUnicode(stripUrls(stripFencedCode(text)), { minAsciiLen: 4, dropStopWords: true })
    ),
  ];
}

function stemPrefix(word) {
  return word.length >= 6 ? word.slice(0, 5) : word;
}

/**
 * Layer 1: Pre-Publish Quiz & STEM Verifier.
 * Auto-corrects math/SI-unit answer_index mismatches via Module 7 Subject Checker
 * and flags structural or unresolvable calculation hallucinations.
 */
export function verifyPracticeQuizPayload(rawQuestions = []) {
  const inputList = Array.isArray(rawQuestions) ? rawQuestions : [];
  const checked = verifyQuizQuestionsWithSubjectChecker(inputList);
  const flags = [];
  let autoCorrectedCount = 0;
  let subjectVerifiedCount = 0;

  const verifiedQuestions = checked.map((q, idx) => {
    const orig = inputList[idx] || {};
    const options = Array.isArray(q.options) ? q.options : [];
    const origIndex = Number(orig.answer_index ?? 0);
    const hasVerificationHint =
      orig.expected_value !== undefined || Boolean(orig.verification_expression);

    const outOfBounds =
      options.length > 0 && (!Number.isInteger(origIndex) || origIndex < 0 || origIndex >= options.length);
    if (outOfBounds) {
      flags.push({
        code: 'QUIZ_INDEX_OUT_OF_BOUNDS',
        severity: 'warning',
        question_id: q.id,
        detail: `Question ${idx + 1} had out-of-bounds answer_index (${origIndex}); clamped to ${q.answer_index}.`,
      });
    }

    const normOpts = options.map((o) => String(o || '').trim().toLowerCase());
    if (new Set(normOpts).size < normOpts.length) {
      flags.push({
        code: 'DUPLICATE_QUIZ_OPTIONS',
        severity: 'warning',
        question_id: q.id,
        detail: `Question ${idx + 1} contains duplicate answer options.`,
      });
    }

    let autoCorrected = false;
    let verificationWarning = null;

    if (q.subject_verified) {
      subjectVerifiedCount += 1;
      if (!outOfBounds && q.answer_index !== origIndex) {
        autoCorrected = true;
        autoCorrectedCount += 1;
        flags.push({
          code: 'QUIZ_ANSWER_AUTO_CORRECTED',
          severity: 'info',
          question_id: q.id,
          detail: `Question ${idx + 1} answer_index auto-corrected from ${origIndex} to ${q.answer_index} via Subject Checker.`,
        });
      }
    } else if (hasVerificationHint) {
      verificationWarning = 'No quiz option matched the verified mathematical/unit calculation.';
      flags.push({
        code: 'UNVERIFIABLE_QUIZ_ANSWER',
        severity: 'warning',
        question_id: q.id,
        detail: `Question ${idx + 1}: ${verificationWarning}`,
      });
    }

    return {
      ...q,
      auto_corrected: autoCorrected,
      ...(verificationWarning ? { verification_warning: verificationWarning } : {}),
    };
  });

  const warningCount = flags.filter((f) => f.severity === 'warning').length;
  return {
    questions: verifiedQuestions,
    summary: {
      total: verifiedQuestions.length,
      subject_verified_count: subjectVerifiedCount,
      auto_corrected_count: autoCorrectedCount,
      warning_count: warningCount,
      status: warningCount > 0 ? 'warning' : 'verified',
      flags,
    },
  };
}

/** True when the reply cites "file.pdf, p. N" (or "page N") for a page that was actually retrieved. */
export function citesRetrievedPage(proseNoUrls = '', retrievedChunks = []) {
  const pagesByFile = new Map();
  for (const c of retrievedChunks) {
    const file = String(c.file || c.file_name || '').trim().toLowerCase();
    const page = Number(c.page ?? c.page_number ?? NaN);
    if (!file || !Number.isFinite(page)) continue;
    if (!pagesByFile.has(file)) pagesByFile.set(file, new Set());
    pagesByFile.get(file).add(page);
  }
  const re = /\b([A-Za-z0-9][A-Za-z0-9._-]{1,80}\.(?:pdf|txt|md|markdown|docx|pptx|csv|tex))\*?\s*(?:,|\(|:)?\s*(?:pages?|pp?\.?|trang)\s*(\d+)/gi;
  for (const m of String(proseNoUrls).matchAll(re)) {
    if (pagesByFile.get(m[1].toLowerCase())?.has(Number(m[2]))) return true;
  }
  return false;
}

/**
 * Layer 2: Checks cited filenames and page numbers against retrieved RAG chunks & known notebook files.
 */
function checkCitations({ proseNoUrls, retrievedChunks = [], ragCalled = false, resourceNames = [] }) {
  const flags = [];
  const retrievedByFile = new Map(); // lower filename -> Set<pageNumber>
  const allRetrievedPages = new Set();

  for (const c of retrievedChunks) {
    const file = String(c.file || c.file_name || '').trim();
    const page = Number(c.page ?? c.page_number ?? 1);
    if (file) {
      const key = file.toLowerCase();
      if (!retrievedByFile.has(key)) retrievedByFile.set(key, new Set());
      if (Number.isFinite(page)) {
        retrievedByFile.get(key).add(page);
        allRetrievedPages.add(page);
      }
    }
  }

  const knownFiles = new Set([
    ...retrievedByFile.keys(),
    ...(Array.isArray(resourceNames) ? resourceNames.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean) : []),
  ]);

  // 1. Detect filename mentions (e.g. `Lecture3.pdf`, `dynamics.txt`, `notes.md`) and optional adjacent page numbers
  const fileMentionRe = /\b([A-Za-z0-9][A-Za-z0-9._-]{1,80}\.(?:pdf|txt|md|markdown|docx|pptx|csv|tex))(?:\s*(?:,|\(|:)?\s*(?:pages?|pp?\.?)\s*(\d+)(?:\s*[-–]\s*(\d+))?)?/gi;
  const citedFiles = new Set();
  const checkedFilePagePairs = new Set();

  for (const m of proseNoUrls.matchAll(fileMentionRe)) {
    const citedFile = m[1];
    const fileLower = citedFile.toLowerCase();
    const pageNum = m[2] ? Number(m[2]) : null;
    citedFiles.add(fileLower);

    const isKnown = knownFiles.has(fileLower);
    const wasRetrieved = retrievedByFile.has(fileLower);

    if (ragCalled && !wasRetrieved) {
      flags.push({
        code: 'FABRICATED_SOURCE',
        severity: 'warning',
        detail: isKnown
          ? `Cited "${citedFile}", which was not retrieved in this search.`
          : `Cited "${citedFile}", which does not match any uploaded notebook source.`,
      });
    } else if (!ragCalled && knownFiles.size > 0 && !isKnown) {
      flags.push({
        code: 'FABRICATED_SOURCE',
        severity: 'warning',
        detail: `Cited "${citedFile}", which is not in your notebook's uploaded sources.`,
      });
    } else if (wasRetrieved && pageNum !== null) {
      const pages = retrievedByFile.get(fileLower);
      const pairKey = `${fileLower}:${pageNum}`;
      if (!pages.has(pageNum) && !checkedFilePagePairs.has(pairKey)) {
        checkedFilePagePairs.add(pairKey);
        flags.push({
          code: 'UNVERIFIED_PAGE',
          severity: 'warning',
          detail: `Cited ${citedFile} page ${pageNum}, but only page(s) ${[...pages].sort((a, b) => a - b).join(', ')} were retrieved.`,
        });
      }
    }
  }

  // 2. When RAG was used with chunks, check standalone page citations (`page 19`, `p. 19`, `trang 19`)
  if (ragCalled && allRetrievedPages.size > 0) {
    const standalonePageRe = /(?:^|[^\p{L}\p{N}])(?:page|p\.|trang)\s*(\d{1,4})(?=$|[^\p{L}\p{N}])/giu;
    const seenPages = new Set();
    for (const m of proseNoUrls.matchAll(standalonePageRe)) {
      const p = Number(m[1]);
      if (!allRetrievedPages.has(p) && !seenPages.has(p)) {
        // Avoid duplicating an UNVERIFIED_PAGE already emitted for the exact same page number
        const alreadyFlagged = flags.some((f) => f.code === 'UNVERIFIED_PAGE' && f.detail.includes(`page ${p},`));
        if (!alreadyFlagged) {
          seenPages.add(p);
          flags.push({
            code: 'UNVERIFIED_PAGE',
            severity: 'warning',
            detail: `Cited page ${p}, but retrieved excerpts only cover page(s) ${[...allRetrievedPages].sort((a, b) => a - b).join(', ')}.`,
          });
        }
      }
    }
  }

  // 3. Zero-retrieval check: RAG returned 0 chunks, yet AI claims facts come from the student's uploaded docs (EN + VI)
  if (ragCalled && retrievedChunks.length === 0) {
    const falseAttributionRe = /(?:(?:^|[^\p{L}\p{N}])(?:according to (?:your|the) (?:notes?|uploaded|lecture|document|pdf|file|textbook)|as (?:stated|shown|written) in (?:your|the) (?:notes?|uploaded|lecture|document|pdf|file))(?=$|[^\p{L}\p{N}])|(?:theo (?:tài liệu|slide|bài giảng|ghi chú) (?:của bạn|đã tải lên)|như (?:tài liệu|slide|bài giảng) đã nêu))/iu;
    if (falseAttributionRe.test(proseNoUrls)) {
      flags.push({
        code: 'UNSUPPORTED_SOURCE_CLAIM',
        severity: 'warning',
        detail: 'Reply attributes claims to your uploaded materials, but no matching excerpts were retrieved.',
      });
    }
  }

  return flags;
}

/**
 * Layer 3: Deterministic lexical + physical-quantity grounding score against retrieved RAG chunks.
 * Cross-language aware: when uploaded excerpts are in English and the reply is in Vietnamese (or vice versa),
 * avoids false-positive "Low overlap" warnings while still reporting a clean `crossLanguage` partial status.
 */
function computeRagGrounding({ proseNoUrls, retrievedChunks = [] }) {
  const chunkCombinedText = retrievedChunks
    .map((c) => String(c.raw_excerpt ?? c.excerpt ?? c.content_text ?? ''))
    .join('\n');
  const chunkTokens = tokenizeContent(chunkCombinedText);
  const chunkTokenSet = new Set(chunkTokens);
  const chunkStemSet = new Set(chunkTokens.map(stemPrefix));
  const chunkFoldSet = new Set(chunkTokens.map(foldVietnamese));

  const replyTokens = tokenizeContent(proseNoUrls);
  if (replyTokens.length === 0 || chunkTokens.length === 0) {
    return { score: null, crossLanguage: false, flags: [] };
  }

  const replyLang = detectLanguage(proseNoUrls);
  const chunkLang = detectLanguage(chunkCombinedText);
  const crossLanguage = replyLang !== chunkLang;

  let matchedCount = 0;
  for (const tok of replyTokens) {
    if (chunkTokenSet.has(tok) || chunkStemSet.has(stemPrefix(tok)) || chunkFoldSet.has(foldVietnamese(tok))) {
      matchedCount += 1;
    }
  }
  const lexicalScore = matchedCount / replyTokens.length;

  // Check concrete physical quantities with units (e.g. "500 N", "9.81 m/s", "25 kg")
  const unitQtyRe = /\b\d+(?:\.\d+)?\s*(?:k?[nNjJwW]|km\/h|m\/s|kg|cm|mm|Hz|°C)\b/g;
  const replyQuantities = [...proseNoUrls.matchAll(unitQtyRe)].map((m) => m[0].trim());
  const chunkQuantities = [...chunkCombinedText.matchAll(unitQtyRe)].map((m) => m[0].trim());

  let qtyScore = 1;
  if (replyQuantities.length > 0 && chunkQuantities.length > 0) {
    const supportedQty = replyQuantities.filter((rq) =>
      chunkQuantities.some((cq) => checkSubjectAnswerEquivalence(rq, cq).isCorrect)
    );
    qtyScore = supportedQty.length / replyQuantities.length;
  }

  const combined = Number((replyQuantities.length > 0 && chunkQuantities.length > 0
    ? (lexicalScore * 0.75 + qtyScore * 0.25)
    : lexicalScore
  ).toFixed(2));

  const flags = [];
  if (!crossLanguage && replyTokens.length >= 6 && combined < 0.3) {
    flags.push({
      code: 'LOW_RAG_GROUNDING',
      severity: 'warning',
      detail: `Low overlap (${Math.round(combined * 100)}%) between this reply and the retrieved course excerpts.`,
    });
  }

  return { score: combined, crossLanguage, flags };
}

/**
 * Layer 4a: Inline Arithmetic Sanity Check (catches explicit `LHS = RHS` pure-numeric slips like `12 * 4 = 52`).
 */
function checkInlineArithmetic(proseNoUrls) {
  const flags = [];
  // Matches pure numeric expressions with at least one arithmetic operator followed by `= <number>`
  // Negative lookahead ensures RHS isn't immediately followed by another operator (like `2 * 3 = 3 * 2`)
  const arithRe = /(?<![A-Za-z0-9_])((?:\(?\s*-?\d+(?:\.\d+)?\s*\)?\s*[+\-*/^]\s*)+\(?\s*-?\d+(?:\.\d+)?\s*\)?)\s*=\s*(-?\d+(?:\.\d+)?)(?!\s*[+\-*/^A-Za-z0-9_])/g;

  for (const m of proseNoUrls.matchAll(arithRe)) {
    const lhs = m[1].trim();
    const rhs = Number(m[2]);
    if (!Number.isFinite(rhs)) continue;
    // Skip date-like patterns such as `2026-11-28` (only happens if followed by `= num`, still guard against pure dates)
    if (/^\d{4}-\d{2}-\d{2}$/.test(lhs)) continue;

    const computed = evaluateSafeMathExpression(lhs);
    if (computed === null || !Number.isFinite(computed)) continue;

    const diff = Math.abs(computed - rhs);
    const scale = Math.max(1e-9, Math.abs(computed));
    if (diff / scale > 0.01 && diff > 1e-4) {
      const prettyComputed = Number.isInteger(computed) ? String(computed) : computed.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
      flags.push({
        code: 'ARITHMETIC_MISMATCH',
        severity: 'warning',
        detail: `Arithmetic mismatch detected: "${lhs} = ${m[2]}" (computed ${prettyComputed}).`,
      });
    }
  }
  return flags;
}

/**
 * Layer 4b: Checks external URLs pasted directly in assistant chat prose against the academic domain whitelist.
 */
function checkExternalLinks(proseText) {
  const flags = [];
  const urlRe = /https?:\/\/[^\s)\]>"'`]+/gi;
  const seen = new Set();

  for (const m of proseText.matchAll(urlRe)) {
    const rawUrl = m[0].replace(/[.,;:!?]+$/, '');
    if (seen.has(rawUrl)) continue;
    seen.add(rawUrl);

    try {
      const parsed = new URL(rawUrl);
      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') continue;
    } catch {
      // Fall through to whitelist check
    }

    if (!isAllowedExternalUrl(rawUrl)) {
      flags.push({
        code: 'UNVERIFIED_EXTERNAL_LINK',
        severity: 'warning',
        detail: `Unverified external link detected: ${rawUrl} (not on the approved academic domain list).`,
      });
    }
  }
  return flags;
}

/**
 * Runs Layers 2, 3, and 4 on an assistant reply.
 * Strictly limits false warnings:
 * - Layers 2 & 3 (citations + grounding) run when RAG was used (or when explicit filenames are cited).
 * - Layer 4 (inline arithmetic + unverified links) runs on every reply.
 * - `shouldEmit` is true ONLY when RAG was used OR at least 1 flag fired.
 */
export function verifyAssistantReply({
  text = '',
  retrievedChunks = [],
  ragCalled = false,
  resourceNames = [],
} = {}) {
  const raw = String(text || '');
  if (!raw.trim()) {
    return {
      should_emit: false,
      status: 'verified',
      rag_used: Boolean(ragCalled),
      grounding_score: null,
      flags: [],
      summary: '',
    };
  }

  // Models often write "sample‑lecture.pdf" with a non-breaking hyphen (U+2011); read every dash as '-' so the
  // file name is not cut to "lecture.pdf" and flagged as a fabricated source (B-10)
  const proseText = stripFencedCode(raw).replace(/[‐-―−]/g, '-');
  const proseNoUrls = stripUrls(proseText);
  const flags = [];

  // Layer 2: Citation & Page Verifier
  flags.push(...checkCitations({ proseNoUrls, retrievedChunks, ragCalled, resourceNames }));

  // Layer 3: RAG Grounding Score (ONLY when RAG actually retrieved chunks)
  let groundingScore = null;
  let crossLanguage = false;
  if (ragCalled && retrievedChunks.length > 0) {
    const grounding = computeRagGrounding({ proseNoUrls, retrievedChunks });
    groundingScore = grounding.score;
    crossLanguage = Boolean(grounding.crossLanguage);
    flags.push(...grounding.flags);
  }

  // Layer 4: Inline Arithmetic & Unverified External Links
  flags.push(...checkInlineArithmetic(proseNoUrls));
  flags.push(...checkExternalLinks(proseText));

  const hasWarning = flags.some((f) => f.severity === 'warning');
  let status = 'verified';
  if (hasWarning) {
    status = 'warning';
  } else if (ragCalled && retrievedChunks.length > 0 && (crossLanguage || (groundingScore !== null && groundingScore < (citesRetrievedPage(proseNoUrls, retrievedChunks) ? 0.35 : 0.6)))) {
    // A paraphrase that cites a page we actually retrieved is grounded even with lower word overlap.
    status = 'partial';
  }

  const shouldEmit = Boolean(ragCalled || flags.length > 0);

  let summary = '';
  if (status === 'warning') {
    summary = flags.find((f) => f.severity === 'warning')?.detail || 'Potential hallucination or unverified claim detected.';
  } else if (status === 'partial' && crossLanguage) {
    const files = [...new Set(retrievedChunks.map((c) => c.file || c.file_name).filter(Boolean))];
    summary = `Cross-language answer based on ${files.slice(0, 2).join(', ') || 'your uploaded sources'} — translated/paraphrased into your language.`;
  } else if (status === 'partial') {
    summary = `Partially grounded in your uploaded sources (${Math.round(groundingScore * 100)}% overlap) — includes extra explanation beyond retrieved excerpts.`;
  } else if (ragCalled && retrievedChunks.length > 0) {
    const files = [...new Set(retrievedChunks.map((c) => c.file || c.file_name).filter(Boolean))];
    summary = `Grounded in ${files.slice(0, 2).join(', ')}${groundingScore !== null ? ` (${Math.round(groundingScore * 100)}% support)` : ''}.`;
  } else if (ragCalled) {
    summary = 'No matching course excerpts were retrieved; answered from general knowledge.';
  }

  return {
    should_emit: shouldEmit,
    status,
    rag_used: Boolean(ragCalled),
    grounding_score: groundingScore,
    flags,
    summary,
  };
}
