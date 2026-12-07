import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { renderInlineMarkdown } from '../../utils/renderInlineMarkdown';

const CodeBlockCard: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts — fail silently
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
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'text'; text: string };

function parseProseBlocks(prose: string): ProseChunk[] {
  // Keep multi-line display math blocks ($$...$$ or \[...\]) intact before splitting lists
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

    const lines = seg.split(/\r?\n/);
    let i = 0;
    let textBuf: string[] = [];

    const flushText = () => {
      if (textBuf.length > 0) {
        chunks.push({ type: 'text', text: textBuf.join('\n') });
        textBuf = [];
      }
    };

    while (i < lines.length) {
      const ulMatch = lines[i].match(/^\s*[-*•]\s+(.+)$/);
      const olMatch = lines[i].match(/^\s*\d+[.)]\s+(.+)$/);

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

      textBuf.push(lines[i]);
      i++;
    }
    flushText();
  }

  return chunks;
}

export const ChatTextSegment: React.FC<{ text: string }> = ({ text }) => {
  if (!text) return null;

  // Fast path for inline-only fragments (e.g. between concept chips/citations without newlines or fences)
  if (!text.includes('\n') && !text.includes('```') && !text.includes('$$') && !text.includes('\\[')) {
    return <span>{renderInlineMarkdown(text)}</span>;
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
              if (chunk.type === 'ul') {
                return (
                  <ul key={`ul-${bIdx}-${cIdx}`} className="aero-chat-ul">
                    {chunk.items.map((item, ii) => (
                      <li key={ii}>{renderInlineMarkdown(item)}</li>
                    ))}
                  </ul>
                );
              }
              if (chunk.type === 'ol') {
                return (
                  <ol key={`ol-${bIdx}-${cIdx}`} className="aero-chat-ol">
                    {chunk.items.map((item, ii) => (
                      <li key={ii}>{renderInlineMarkdown(item)}</li>
                    ))}
                  </ol>
                );
              }
              if (!chunk.text.trim() && chunks.length > 1) {
                return null;
              }
              return (
                <span key={`txt-${bIdx}-${cIdx}`} className="whitespace-pre-line">
                  {renderInlineMarkdown(chunk.text)}
                </span>
              );
            })}
          </React.Fragment>
        );
      })}
    </>
  );
};
