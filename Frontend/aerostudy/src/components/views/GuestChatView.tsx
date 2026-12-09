import React, { useState, useRef } from 'react';
import { Send, ArrowLeft, Sparkles, UserPlus } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { Api } from '../../api/client';
import { getThemeClasses } from '../../utils/themeTokens';
import { renderInlineMarkdown } from '../../utils/renderInlineMarkdown';

interface GuestMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  route?: string;
}

export const GuestChatView: React.FC = () => {
  const { activeTheme, exitGuestMode, models, selectedModel, setSelectedModel } = useStudy();
  const [messages, setMessages] = useState<GuestMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionIdRef = useRef(`guest_${Date.now().toString(36)}`);
  const tc = getThemeClasses(activeTheme);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    setError(null);
    setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text }]);
    setBusy(true);
    try {
      const res = await Api.chat(sessionIdRef.current, {
        message: text,
        course: null,
        mode: 'answer',
        model: selectedModel,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.reply || 'No response received.',
          route: res.routeInfo ? `${res.routeInfo.route} · ${res.routeInfo.model}` : undefined,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI chat right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-6 space-y-5">
      <section className={`${tc.card} p-5 flex flex-wrap items-center justify-between gap-3`}>
        <div className="space-y-0.5">
          <span className={`${tc.badgeAccent} px-2.5 py-0.5 text-xs inline-flex items-center gap-1`}>
            <Sparkles size={12} aria-hidden="true" />
            Guest trial · General AI chat
          </span>
          <h1 className={`${tc.heading} text-2xl mt-1`}>Try Aura Study</h1>
          <p className={`text-xs sm:text-sm ${tc.muted}`}>
            Ask quick study questions in English or Vietnamese. Create a free account anytime for course notebooks, PDF citations, roadmaps, and adaptive quizzes.
          </p>
        </div>
        <button
          type="button"
          onClick={exitGuestMode}
          className={`${tc.btnGreen} px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer`}
        >
          <UserPlus size={15} aria-hidden="true" />
          <span>Sign in / Create account</span>
        </button>
      </section>

      <section className={`${tc.card} p-4 sm:p-5 space-y-4 flex flex-col justify-between`}>
        <div className="space-y-3 aero-guest-chat-pane">
          {messages.length === 0 && (
            <div className={`${tc.cardSoft} p-5 text-center space-y-2`}>
              <p className="font-bold text-sm">Ask any question to get started</p>
              <p className={`text-xs ${tc.muted}`}>
                Example: &ldquo;Explain recursion with an everyday analogy&rdquo; or &ldquo;Giải thích giải thuật đệ quy ngắn gọn&rdquo;
              </p>
            </div>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                  m.role === 'user' ? tc.btnPrimary : `${tc.cardSoft} aero-chat-prose`
                }`}
              >
                {m.role === 'assistant' ? renderInlineMarkdown(m.text) : m.text}
              </div>
              {m.route && (
                <span
                  tabIndex={0}
                  title={`Model details: ${m.route}`}
                  aria-label={`Model details: ${m.route}`}
                  className={`text-[11px] mt-1 px-1 cursor-help ${tc.muted}`}
                >
                  Details
                </span>
              )}
            </div>
          ))}
          {busy && <p className={`text-xs ${tc.muted}`}>Thinking…</p>}
          {error && <p role="alert" className={`${tc.badgeWarn} px-3 py-2 text-xs`}>{error}</p>}
        </div>

        <form onSubmit={handleSend} className="space-y-2.5 pt-3 border-t border-black/10">
          <div className="flex gap-2 items-end">
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend(e);
                }
              }}
              placeholder="Ask a general study question…"
              className={`${tc.input} flex-1 px-3.5 py-2.5 text-sm resize-none`}
            />
            <button
              type="submit"
              disabled={!draft.trim() || busy}
              className={`${tc.btnPrimary} hit-target px-4 py-3 text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed`}
            >
              <span>Send</span>
              <Send size={15} aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 font-bold">
              <span className={tc.muted}>Model:</span>
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className={`${tc.input} px-2.5 py-1 text-xs`}
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={exitGuestMode}
              className="hit-target min-h-[44px] px-3 py-2 inline-flex items-center gap-1.5 font-bold underline underline-offset-4 cursor-pointer"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Back to Sign in
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
