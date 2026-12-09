import React, { useState, useRef, useEffect } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X, Plus, Sparkles, ArrowRight } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';

const QUICK_COURSES = [
  { name: 'Cell Biology', goal: 'Ace Friday’s Cell Membranes Lab Quiz' },
  { name: 'Everyday Motion', goal: 'Master reference frames & Problem Set 3' },
  { name: 'Intro to Psychology', goal: 'Understand memory & learning chapters' },
];

export const NewNotebookModal: React.FC = () => {
  const {
    activeTheme,
    newNotebookOpen,
    setNewNotebookOpen,
    createNotebook,
    openExistingNotebook,
    playClick,
    tutorialActive,
  } = useStudy();

  const [name, setName] = useState('');
  const [nameTruncated, setNameTruncated] = useState(false);
  const [goal, setGoal] = useState('');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const createdNavRef = useRef(false);

  const tc = getThemeClasses(activeTheme);

  useEffect(() => {
    if (newNotebookOpen) {
      if (document.activeElement instanceof HTMLElement && !document.activeElement.closest('[data-modal-layer="true"]')) {
        openerRef.current = document.activeElement;
      }
      createdNavRef.current = false;
      setNameTruncated(false);
      setErrorMsg('');
      setDuplicateId(null);
    }
  }, [newNotebookOpen]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg('Please enter a course or subject name.');
      setDuplicateId(null);
      nameInputRef.current?.focus();
      return;
    }
    setErrorMsg('');
    setDuplicateId(null);
    setCreating(true);
    const result = await createNotebook(trimmed, goal);
    setCreating(false);

    if (result.status === 'duplicate' && result.existingId) {
      setErrorMsg(`You already have a notebook named “${trimmed}”.`);
      setDuplicateId(result.existingId);
      return;
    }
    if (result.status !== 'created') return;   // the server refused it; the error toast says why and the form keeps the input

    createdNavRef.current = true;
    setName('');
    setGoal('');
  };

  return (
    <Dialog.Root
      open={newNotebookOpen}
      onOpenChange={(open) => {
        if (!open) {
          setNewNotebookOpen(false, 'cancel');
        } else {
          setNewNotebookOpen(true);
        }
      }}
      modal={!tutorialActive}
    >
      <Dialog.Portal>
        {!tutorialActive && (
          <Dialog.Overlay className="fixed inset-0 z-[78] bg-black/40 backdrop-blur-[2px]" />
        )}
        <Dialog.Content
          data-tour="new-notebook-form"
          data-modal-layer="true"
          onCloseAutoFocus={(e) => {
            if (createdNavRef.current) {
              e.preventDefault();
              return;
            }
            const opener = openerRef.current;
            if (opener && opener.isConnected) {
              e.preventDefault();
              opener.focus();
            }
          }}
          onInteractOutside={(e) => {
            if (tutorialActive) e.preventDefault();
          }}
          className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[79] w-[calc(100vw-2rem)] max-w-md focus:outline-none ${tc.card} p-6`}
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Dialog.Title className={`${tc.heading} text-2xl`}>
                  Create a course notebook
                </Dialog.Title>
                <Dialog.Description className={`text-sm ${tc.muted} mt-0.5`}>
                  Each notebook keeps one class’s chat, notes, flashcards, and Knowledge Graph together.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close new notebook dialog"
                  className={`${tc.btnSecondary} w-10 h-10 flex items-center justify-center shrink-0 cursor-pointer`}
                >
                  <X size={16} />
                </button>
              </Dialog.Close>
            </div>

            {/* 1-Click Quick-Fill Sample Courses */}
            <div className="space-y-1.5">
              <p className={`text-xs font-bold flex items-center gap-1.5 ${tc.muted}`}>
                <Sparkles size={13} aria-hidden="true" />
                Quick-pick a sample course (or type your own):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_COURSES.map((sample) => (
                  <button
                    key={sample.name}
                    type="button"
                    onClick={() => {
                      playClick('click');
                      setName(sample.name);
                      setNameTruncated(false);
                      setGoal(sample.goal);
                      setErrorMsg('');
                      setDuplicateId(null);
                    }}
                    className={`${tc.btnSecondary} px-3 py-1.5 text-xs cursor-pointer`}
                  >
                    {sample.name}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleCreate} noValidate className="space-y-3.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="nb-name" className="text-xs font-bold">
                    Course or subject name
                  </label>
                  <span className={`text-[11px] tabular-nums ${tc.muted}`}>
                    {name.length}/60
                  </span>
                </div>
                <input
                  ref={nameInputRef}
                  id="nb-name"
                  type="text"
                  maxLength={60}
                  value={name}
                  aria-invalid={Boolean(errorMsg)}
                  aria-describedby={
                    errorMsg ? 'nb-name-error' : nameTruncated ? 'nb-name-truncated' : undefined
                  }
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text') || '';
                    if (!pasted) return;
                    const el = e.currentTarget;
                    const selStart = el.selectionStart ?? name.length;
                    const selEnd = el.selectionEnd ?? name.length;
                    const combined = name.slice(0, selStart) + pasted + name.slice(selEnd);
                    if (combined.length > 60) {
                      setNameTruncated(true);
                    }
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setName(nextVal);
                    if (nextVal.length < 60 && nameTruncated) {
                      setNameTruncated(false);
                    }
                    if (errorMsg) {
                      setErrorMsg('');
                      setDuplicateId(null);
                    }
                  }}
                  placeholder="e.g. Cell Biology"
                  className={`${tc.input} w-full px-3.5 py-2.5 text-base placeholder:opacity-55`}
                />
                {nameTruncated && !errorMsg && (
                  <p id="nb-name-truncated" role="status" className="text-[11px] font-semibold text-[#b45309] pt-0.5">
                    Name was shortened to 60 characters.
                  </p>
                )}
                {errorMsg && (
                  <div
                    id="nb-name-error"
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-bold text-[#b91c1c]"
                  >
                    <span>{errorMsg}</span>
                    {duplicateId && (
                      <button
                        type="button"
                        onClick={() => {
                          openExistingNotebook(duplicateId);
                          setName('');
                          setGoal('');
                          setErrorMsg('');
                          setDuplicateId(null);
                        }}
                        className={`${tc.btnSecondary} px-2.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer`}
                      >
                        <span>Open it instead</span>
                        <ArrowRight size={12} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="nb-goal" className="text-xs font-bold block">
                  Your goal (optional)
                </label>
                <input
                  id="nb-goal"
                  type="text"
                  maxLength={140}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="e.g. Feel ready for next Friday’s lab quiz"
                  className={`${tc.input} w-full px-3.5 py-2.5 text-sm placeholder:opacity-55`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className={`${tc.btnSecondary} hit-target px-4 py-2 text-sm cursor-pointer`}
                  >
                    Cancel
                  </button>
                </Dialog.Close>
                <button
                  type="submit"
                  disabled={creating}
                  className={`${tc.btnPrimary} hit-target px-5 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45`}
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>{creating ? 'Creating…' : 'Create notebook'}</span>
                </button>
              </div>
            </form>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
