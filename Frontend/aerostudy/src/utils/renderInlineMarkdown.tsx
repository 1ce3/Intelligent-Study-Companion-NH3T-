import React from 'react';
import katex from 'katex';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMathHtml(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return escapeHtml(expr);
  }
}

function renderInlineTokens(line: string, keyPrefix: string, depth = 0): React.ReactNode {
  // Split inline math ($...$ or \(...\) incl. nested parens), **bold** (allowing inner * or math), `code`, and *italic*
  const tokenRe =
    /(\\\((?:[^\\\n]|\\(?!\)))+\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d)|\*\*(?:(?!\*\*).)+?\*\*|(?<!\*)\*(?!\s)[^*\n]+?(?<!\s)\*(?!\*)|`[^`\n]+`)/g;
  const parts = line.split(tokenRe);
  return parts.map((tok, i) => {
    const k = `${keyPrefix}-${i}`;
    if ((tok.startsWith('\\(') && tok.endsWith('\\)')) || (tok.startsWith('$') && tok.endsWith('$') && tok.length > 2)) {
      const expr = tok.startsWith('\\(') ? tok.slice(2, -2) : tok.slice(1, -1);
      // Avoid turning currency like $5, $10, or $5-$10 into math unless it contains genuine math tokens
      if (!/[a-zA-Z\\^_=+\-*/(){}]/.test(expr) || /^\d+(?:[.,]\d+)?[-/+~,\s]+$/.test(expr)) {
        return <React.Fragment key={k}>{tok}</React.Fragment>;
      }
      return (
        <span
          key={k}
          className="inline-block align-middle px-0.5"
          dangerouslySetInnerHTML={{ __html: renderMathHtml(expr, false) }}
        />
      );
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      const inner = tok.slice(2, -2);
      return (
        <strong key={k} className="font-bold">
          {depth < 2 ? renderInlineTokens(inner, `${k}-b`, depth + 1) : inner}
        </strong>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*') && !tok.startsWith('**') && tok.length > 2) {
      const inner = tok.slice(1, -1);
      return (
        <em key={k} className="italic">
          {depth < 2 ? renderInlineTokens(inner, `${k}-i`, depth + 1) : inner}
        </em>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={k} className="px-1 py-0.5 rounded bg-black/10 font-mono text-[0.9em]">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={k}>{tok}</React.Fragment>;
  });
}

/**
 * Renders lightweight Markdown (**bold**, `code`, ### headings) + KaTeX math
 * (display $$...$$ / \[...\] and inline $...$ / \(...\)) safely for study chat replies.
 */
export function renderInlineMarkdown(text: string): React.ReactNode {
  if (!text) return text;
  if (!/[*`$\\#]/.test(text)) return text;

  // 1. Split out display math blocks ($$...$$ or \[...\]) first
  const blockRe = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\])/g;
  const blocks = text.split(blockRe);

  return blocks.map((blk, bIdx) => {
    if ((blk.startsWith('$$') && blk.endsWith('$$') && blk.length > 4) || (blk.startsWith('\\[') && blk.endsWith('\\]') && blk.length > 4)) {
      const expr = blk.slice(2, -2);
      return (
        <span
          key={`math-blk-${bIdx}`}
          className="block my-2 overflow-x-auto py-1 text-center"
          dangerouslySetInnerHTML={{ __html: renderMathHtml(expr, true) }}
        />
      );
    }
    // Render ### headings nicely when at start of line
    const lines = blk.split('\n');
    return (
      <React.Fragment key={`txt-blk-${bIdx}`}>
        {lines.map((ln, lIdx) => {
          const headingMatch = ln.match(/^\s*#{1,4}\s+(.+)$/);
          const suffix = lIdx < lines.length - 1 ? '\n' : '';
          if (headingMatch) {
            return (
              <React.Fragment key={`ln-${bIdx}-${lIdx}`}>
                <span className="font-extrabold text-[1.03em] block mt-2 mb-0.5">
                  {renderInlineTokens(headingMatch[1], `h-${bIdx}-${lIdx}`)}
                </span>
              </React.Fragment>
            );
          }
          return (
            <React.Fragment key={`ln-${bIdx}-${lIdx}`}>
              {renderInlineTokens(ln, `p-${bIdx}-${lIdx}`)}
              {suffix}
            </React.Fragment>
          );
        })}
      </React.Fragment>
    );
  });
}
