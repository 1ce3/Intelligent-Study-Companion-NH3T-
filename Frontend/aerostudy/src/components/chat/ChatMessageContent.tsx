import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { renderInlineMarkdown } from '../../utils/renderInlineMarkdown';
import type { ChatSegment } from '../../data/mockStudyData';

const VIETNAMESE_DIACRITIC_RE = /[ăâđêôơưĂÂĐÊÔƠƯàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/;

/** Returns 'vi' when prose contains Vietnamese diacritics so screen readers switch pronunciation cleanly (C-21). */
export function detectContentLang(text: string): 'vi' | undefined {
  return VIETNAMESE_DIACRITIC_RE.test(text) ? 'vi' : undefined;
}

const CodeBlockCard: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      let ta: HTMLTextAreaElement | null = null;
      try {
        ta = document.createElement('textarea');
        ta.value = code;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      } finally {
        if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
      }
    }
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="aero-code-card my-2.5 rounded-2xl overflow-hidden max-w-full">
      <div className="flex items-center justify-between gap-2 px-3.5 py-1.5 bg-[#0c2740] border-b border-white/10 text-[#cfe9ff]">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider font-mono">
          <Terminal size={12} aria-hidden="true" />
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? 'Copied code to clipboard' : 'Copy code to clipboard'}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check size={12} aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy size={12} aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs sm:text-[13px] leading-relaxed font-mono text-[#e8f6ff] m-0">
        <code>{code}</code>
      </pre>
    </div>
  );
};

interface TextBlock {
  kind: 'code' | 'prose';
  language?: string;
  content: string;
}

function splitCodeFences(input: string): TextBlock[] {
  const fenceRe = /```([a-zA-Z0-9_+-]*)[ \t]*\r?\n([\s\S]*?)```/g;
  const result: TextBlock[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRe.exec(input)) !== null) {
    if (match.index > lastIndex) {
      result.push({ kind: 'prose', content: input.slice(lastIndex, match.index) });
    }
    result.push({
      kind: 'code',
      language: match[1] || '',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = fenceRe.lastIndex;
  }
  if (lastIndex < input.length) {
    result.push({ kind: 'prose', content: input.slice(lastIndex) });
  }
  return result;
}

type ProseChunk =
  | { type: 'hr' }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'text'; text: string };

function parseProseBlocks(prose: string): ProseChunk[] {
  // Keep multi-line display math blocks ($$...$$ or \[...\]) intact before splitting lists/rules
  const displayMathRe = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\])/g;
  const segments = prose.split(displayMathRe);
  const chunks: ProseChunk[] = [];

  for (const seg of segments) {
    if (!seg) continue;
    if (
      (seg.startsWith('$$') && seg.endsWith('$$') && seg.length > 4) ||
      (seg.startsWith('\\[') && seg.endsWith('\\]') && seg.length > 4)
    ) {
      chunks.push({ type: 'text', text: seg });
      continue;
    }

    // Normalize inline "--- ### Heading" patterns onto separate lines so both HR and heading parse cleanly
    const normalized = seg.replace(/(^|\r?\n)[ \t]*---+[ \t]+(#{1,4}\s+)/g, '$1---\n$2');
    const lines = normalized.split(/\r?\n/);
    let i = 0;
    let textBuf: string[] = [];

    const flushText = () => {
      if (textBuf.length > 0) {
        chunks.push({ type: 'text', text: textBuf.join('\n') });
        textBuf = [];
      }
    };

    while (i < lines.length) {
      const line = lines[i];

      if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
        flushText();
        chunks.push({ type: 'hr' });
        i++;
        continue;
      }

      const bqMatch = line.match(/^\s*>\s?(.*)$/);
      if (bqMatch) {
        flushText();
        const quoteLines: string[] = [];
        while (i < lines.length) {
          const m = lines[i].match(/^\s*>\s?(.*)$/);
          if (!m) break;
          quoteLines.push(m[1]);
          i++;
        }
        chunks.push({ type: 'blockquote', lines: quoteLines });
        continue;
      }

      const ulMatch = line.match(/^\s*[-*•]\s+(.+)$/);
      const olMatch = line.match(/^\s*\d+[.)]\s+(.+)$/);

      if (ulMatch) {
        flushText();
        const items: string[] = [];
        while (i < lines.length) {
          const m = lines[i].match(/^\s*[-*•]\s+(.+)$/);
          if (!m) break;
          items.push(m[1]);
          i++;
        }
        chunks.push({ type: 'ul', items });
        continue;
      }

      if (olMatch) {
        flushText();
        const items: string[] = [];
        while (i < lines.length) {
          const m = lines[i].match(/^\s*\d+[.)]\s+(.+)$/);
          if (!m) break;
          items.push(m[1]);
          i++;
        }
        chunks.push({ type: 'ol', items });
        continue;
      }

      textBuf.push(line);
      i++;
    }
    flushText();
  }

  return chunks;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface LeafDecorationCtx {
  citations: ChatSegment[];
  conceptEntries: { label: string; conceptKey: string; remaining: number }[];
  conceptRe: RegExp | null;
  renderCitation?: (seg: ChatSegment, reactKey: string) => React.ReactNode;
  renderConcept?: (conceptKey: string, label: string, reactKey: string) => React.ReactNode;
}

const CITATION_TOKEN_RE = /⟪CIT:(\d+)⟫/g;

function decoratePlainString(text: string, ctx: LeafDecorationCtx, keyPrefix: string): React.ReactNode {
  if (!text) return text;

  const hasCit = text.includes('⟪CIT:') && Boolean(ctx.renderCitation);
  if (hasCit) {
    const out: React.ReactNode[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    CITATION_TOKEN_RE.lastIndex = 0;
    let idx = 0;
    while ((m = CITATION_TOKEN_RE.exec(text)) !== null) {
      if (m.index > last) {
        out.push(
          <React.Fragment key={`${keyPrefix}-t-${idx}`}>
            {decorateConceptsOnly(text.slice(last, m.index), ctx, `${keyPrefix}-c-${idx}`)}
          </React.Fragment>
        );
      }
      const citSeg = ctx.citations[Number(m[1])];
      if (citSeg && ctx.renderCitation) {
        out.push(ctx.renderCitation(citSeg, `${keyPrefix}-cit-${idx}`));
      }
      last = CITATION_TOKEN_RE.lastIndex;
      idx++;
    }
    if (last < text.length) {
      out.push(
        <React.Fragment key={`${keyPrefix}-tail`}>
          {decorateConceptsOnly(text.slice(last), ctx, `${keyPrefix}-ctail`)}
        </React.Fragment>
      );
    }
    return out;
  }

  return decorateConceptsOnly(text, ctx, keyPrefix);
}

function decorateConceptsOnly(text: string, ctx: LeafDecorationCtx, keyPrefix: string): React.ReactNode {
  if (!text || !ctx.conceptRe || !ctx.renderConcept) return text;
  if (!ctx.conceptEntries.some((c) => c.remaining > 0)) return text;

  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  ctx.conceptRe.lastIndex = 0;
  let hit = 0;

  while ((m = ctx.conceptRe.exec(text)) !== null) {
    const matched = m[0];
    const entry = ctx.conceptEntries.find(
      (c) => c.remaining > 0 && c.label.toLowerCase() === matched.toLowerCase()
    );
    if (!entry) continue;

    if (m.index > last) {
      out.push(<React.Fragment key={`${keyPrefix}-s-${hit}`}>{text.slice(last, m.index)}</React.Fragment>);
    }
    entry.remaining -= 1;
    out.push(ctx.renderConcept(entry.conceptKey, matched, `${keyPrefix}-k-${hit}`));
    last = m.index + matched.length;
    hit++;
  }

  if (hit === 0) return text;
  if (last < text.length) {
    out.push(<React.Fragment key={`${keyPrefix}-end`}>{text.slice(last)}</React.Fragment>);
  }
  return out;
}

function decorateReactLeaves(node: React.ReactNode, ctx: LeafDecorationCtx, keyPrefix: string): React.ReactNode {
  if (node === null || node === undefined || typeof node === 'boolean') return node;
  if (typeof node === 'string') return decoratePlainString(node, ctx, keyPrefix);
  if (Array.isArray(node)) {
    return node.map((child, idx) => (
      <React.Fragment key={`${keyPrefix}-${idx}`}>
        {decorateReactLeaves(child, ctx, `${keyPrefix}-${idx}`)}
      </React.Fragment>
    ));
  }
  if (React.isValidElement<{ children?: React.ReactNode; dangerouslySetInnerHTML?: unknown }>(node)) {
    // Never walk inside inline code, code blocks, or KaTeX HTML spans
    if (
      node.type === 'code' ||
      node.type === 'pre' ||
      node.props?.dangerouslySetInnerHTML !== undefined
    ) {
      return node;
    }
    if (node.props?.children === undefined) return node;
    return React.cloneElement(
      node,
      undefined,
      decorateReactLeaves(node.props.children, ctx, `${keyPrefix}-el`)
    );
  }
  return node;
}

const ITALIC_RE = /(?<!\*)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)/g;

function renderItalicsInString(text: string, keyPrefix: string): React.ReactNode {
  if (!text.includes('*')) return text;
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  ITALIC_RE.lastIndex = 0;
  let idx = 0;
  while ((m = ITALIC_RE.exec(text)) !== null) {
    if (m.index > last) {
      out.push(<React.Fragment key={`${keyPrefix}-it-t-${idx}`}>{text.slice(last, m.index)}</React.Fragment>);
    }
    out.push(<em key={`${keyPrefix}-it-e-${idx}`} className="italic">{m[1]}</em>);
    last = ITALIC_RE.lastIndex;
    idx++;
  }
  if (idx === 0) return text;
  if (last < text.length) {
    out.push(<React.Fragment key={`${keyPrefix}-it-tail`}>{text.slice(last)}</React.Fragment>);
  }
  return out;
}

function applyItalicsToLeaves(node: React.ReactNode, keyPrefix: string): React.ReactNode {
  if (node === null || node === undefined || typeof node === 'boolean') return node;
  if (typeof node === 'string') return renderItalicsInString(node, keyPrefix);
  if (Array.isArray(node)) {
    return node.map((child, idx) => (
      <React.Fragment key={`${keyPrefix}-a-${idx}`}>
        {applyItalicsToLeaves(child, `${keyPrefix}-a-${idx}`)}
      </React.Fragment>
    ));
  }
  if (React.isValidElement<{ children?: React.ReactNode; dangerouslySetInnerHTML?: unknown }>(node)) {
    if (
      node.type === 'code' ||
      node.type === 'pre' ||
      node.props?.dangerouslySetInnerHTML !== undefined
    ) {
      return node;
    }
    if (node.props?.children === undefined) return node;
    return React.cloneElement(
      node,
      undefined,
      applyItalicsToLeaves(node.props.children, `${keyPrefix}-el`)
    );
  }
  return node;
}

export const ChatTextSegment: React.FC<{
  text: string;
  decorationCtx?: LeafDecorationCtx;
}> = ({ text, decorationCtx }) => {
  if (!text) return null;

  const renderDecorated = (raw: string, keyPrefix: string) => {
    const parsed = applyItalicsToLeaves(renderInlineMarkdown(raw), `${keyPrefix}-em`);
    if (!decorationCtx) return parsed;
    return decorateReactLeaves(parsed, decorationCtx, keyPrefix);
  };

  if (
    !text.includes('\n') &&
    !text.includes('```') &&
    !text.includes('$$') &&
    !text.includes('\\[') &&
    !/^\s*>/.test(text) &&
    !/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(text)
  ) {
    return <span>{renderDecorated(text, 'inline')}</span>;
  }

  const blocks = splitCodeFences(text);

  return (
    <>
      {blocks.map((blk, bIdx) => {
        if (blk.kind === 'code') {
          return <CodeBlockCard key={`code-${bIdx}`} language={blk.language || ''} code={blk.content} />;
        }

        const chunks = parseProseBlocks(blk.content);
        return (
          <React.Fragment key={`prose-${bIdx}`}>
            {chunks.map((chunk, cIdx) => {
              if (chunk.type === 'hr') {
                return <hr key={`hr-${bIdx}-${cIdx}`} className="aero-chat-hr" />;
              }
              if (chunk.type === 'blockquote') {
                return (
                  <blockquote key={`bq-${bIdx}-${cIdx}`} className="aero-chat-blockquote whitespace-pre-line">
                    {renderDecorated(chunk.lines.join('\n'), `bq-${bIdx}-${cIdx}`)}
                  </blockquote>
                );
              }
              if (chunk.type === 'ul') {
                return (
                  <ul key={`ul-${bIdx}-${cIdx}`} className="aero-chat-ul">
                    {chunk.items.map((item, ii) => (
                      <li key={ii}>{renderDecorated(item, `ul-${bIdx}-${cIdx}-${ii}`)}</li>
                    ))}
                  </ul>
                );
              }
              if (chunk.type === 'ol') {
                return (
                  <ol key={`ol-${bIdx}-${cIdx}`} className="aero-chat-ol">
                    {chunk.items.map((item, ii) => (
                      <li key={ii}>{renderDecorated(item, `ol-${bIdx}-${cIdx}-${ii}`)}</li>
                    ))}
                  </ol>
                );
              }
              if (!chunk.text.trim() && chunks.length > 1) {
                return null;
              }
              return (
                <span key={`txt-${bIdx}-${cIdx}`} className="whitespace-pre-line">
                  {renderDecorated(chunk.text, `txt-${bIdx}-${cIdx}`)}
                </span>
              );
            })}
          </React.Fragment>
        );
      })}
    </>
  );
};

/**
 * Rejoins message segments BEFORE markdown/KaTeX parsing so inline concept chips
 * never split `**bold**`, `### headings`, `---` rules, or lists—then injects
 * concept chips and citation pills strictly onto plain-text leaf nodes post-parse.
 */
export const ChatRichMessage: React.FC<{
  segments: ChatSegment[];
  renderConcept: (conceptKey: string, label: string, reactKey: string) => React.ReactNode;
  renderCitation: (seg: ChatSegment, reactKey: string) => React.ReactNode;
}> = ({ segments, renderConcept, renderCitation }) => {
  const citations: ChatSegment[] = [];
  const conceptMap = new Map<string, { label: string; conceptKey: string; remaining: number }>();

  const parts: string[] = [];
  for (const seg of segments) {
    if (seg.type === 'citation' && seg.citationId) {
      const citIdx = citations.length;
      citations.push(seg);
      parts.push(`⟪CIT:${citIdx}⟫`);
    } else if (seg.type === 'concept' && seg.conceptKey) {
      parts.push(seg.content);
      const mapKey = seg.content.toLowerCase();
      const existing = conceptMap.get(mapKey);
      if (existing) {
        existing.remaining += 1;
      } else {
        conceptMap.set(mapKey, {
          label: seg.content,
          conceptKey: seg.conceptKey,
          remaining: 1,
        });
      }
    } else {
      parts.push(seg.content);
    }
  }

  const unifiedText = parts.join('');
  const conceptEntries = Array.from(conceptMap.values()).sort(
    (a, b) => b.label.length - a.label.length
  );

  let conceptRe: RegExp | null = null;
  if (conceptEntries.length > 0) {
    const alternation = conceptEntries.map((c) => escapeRegExp(c.label)).join('|');
    try {
      conceptRe = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alternation})(?![\\p{L}\\p{N}_])`, 'giu');
    } catch {
      conceptRe = new RegExp(`(?:${alternation})`, 'gi');
    }
  }

  const decorationCtx: LeafDecorationCtx = {
    citations,
    conceptEntries,
    conceptRe,
    renderCitation,
    renderConcept,
  };

  return <ChatTextSegment text={unifiedText} decorationCtx={decorationCtx} />;
};
