import React, { useState, useRef, useEffect } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  X,
  FileText,
  CheckSquare,
  Square,
  Upload,
  Trash2,
  ExternalLink,
  Bookmark,
  FolderInput,
  Eye,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  ScanText,
  Loader2,
  Copy,
  Check,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { getThemeClasses } from '../../utils/themeTokens';
import { Api } from '../../api/client';

const PDF_ZOOM_MIN = 50;
const PDF_ZOOM_MAX = 200;
const PDF_ZOOM_STEP = 25;

/** Lazy-loaded visual PDF page renderer using pdfjs-dist (code-split out of main bundle). */
const PdfPageViewer: React.FC<{
  sourceId: string;
  fileName: string;
  initialPage?: number;
  onClose: () => void;
}> = ({ sourceId, fileName, initialPage = 1, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pageNum, setPageNum] = useState(Math.max(1, initialPage));
  const [numPages, setNumPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const pdfDocRef = useRef<any>(null);
  const [pdfZoom, setPdfZoom] = useState(100);
  const [ocr, setOcr] = useState<{ page: number; text: string; cached: boolean } | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrCopied, setOcrCopied] = useState(false);
  const tc = getThemeClasses('aero');

  // Scanned / formula pages have no text layer: render the page sharply off-screen and ask the vision route once.
  const readPageWithOcr = async () => {
    const doc = pdfDocRef.current;
    if (!doc || ocrBusy) return;
    setOcrBusy(true);
    setErrMsg(null);
    try {
      const page = await doc.getPage(pageNum);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 1600 / base.width) });
      const off = document.createElement('canvas');
      off.width = viewport.width;
      off.height = viewport.height;
      const ctx = off.getContext('2d');
      if (!ctx) throw new Error('Canvas not available');
      await page.render({ canvasContext: ctx, viewport }).promise;
      let dataUrl = off.toDataURL('image/png');
      if (dataUrl.length * 0.75 > 4.5 * 1024 * 1024) dataUrl = off.toDataURL('image/jpeg', 0.85); // server cap 4.5 MB
      const res = await Api.ocrSourcePage(sourceId, pageNum, dataUrl);
      setOcr({ page: res.page, text: res.text, cached: res.cached });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Could not read this page');
    } finally {
      setOcrBusy(false);
    }
  };
  const [pageJumpDraft, setPageJumpDraft] = useState('');
  const jumpTarget = Number.parseInt(pageJumpDraft, 10);
  const jumpValid = Number.isInteger(jumpTarget) && jumpTarget >= 1 && (numPages === 0 || jumpTarget <= numPages);

  useEffect(() => {
    setPageNum(Math.max(1, initialPage));
  }, [initialPage, sourceId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrMsg(null);
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
        pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
        const resp = await fetch(Api.sourceFileUrl(sourceId), { credentials: 'include' });
        if (!resp.ok) throw new Error(`Unable to load PDF (${resp.status})`);
        const buf = await resp.arrayBuffer();
        const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
        if (cancelled) return;
        pdfDocRef.current = doc;
        setNumPages(doc.numPages || 1);
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setErrMsg(err instanceof Error ? err.message : 'Unable to render PDF');
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceId]);

  useEffect(() => {
    let cancelled = false;
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || loading) return;
    (async () => {
      try {
        const safePage = Math.max(1, Math.min(doc.numPages || 1, pageNum));
        const page = await doc.getPage(safePage);
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = Math.min(440, canvas.parentElement?.clientWidth || 420);
        const scale = (targetWidth / baseViewport.width) * (pdfZoom / 100);
        const viewport = page.getViewport({ scale });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        await page.render({ canvasContext: ctx, viewport }).promise;
      } catch (err) {
        if (!cancelled) setErrMsg(err instanceof Error ? err.message : 'Failed to render page');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pageNum, loading, numPages, pdfZoom]);

  return (
    <div className="mt-4 rounded-2xl bg-white/90 border border-[#75c5ed] p-3.5 space-y-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-bold truncate text-[#072236]" title={fileName}>
          {fileName}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            aria-label="Previous PDF page"
            className="px-2 py-1 rounded-lg bg-[#e0f2fe] text-[#0c4a6e] disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="font-bold tabular-nums">
            Page {pageNum}{numPages > 0 ? ` / ${numPages}` : ''}
          </span>
          <button
            type="button"
            disabled={numPages > 0 ? pageNum >= numPages : true}
            onClick={() => setPageNum((p) => (numPages > 0 ? Math.min(numPages, p + 1) : p))}
            aria-label="Next PDF page"
            className="px-2 py-1 rounded-lg bg-[#e0f2fe] text-[#0c4a6e] disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight size={14} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PDF viewer"
            className="px-2 py-1 rounded-lg bg-black/5 hover:bg-black/10 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Zoom (- / 100% / +) and Direct Page Jump UI controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#bae6fd]/70 text-xs">
        <div
          className="inline-flex items-center gap-1 rounded-full bg-[#eef8ff] border border-[#9ad4f2] p-0.5"
          role="group"
          aria-label="PDF zoom controls"
        >
          <button
            type="button"
            disabled={pdfZoom <= PDF_ZOOM_MIN}
            onClick={() => setPdfZoom((z) => Math.max(PDF_ZOOM_MIN, z - PDF_ZOOM_STEP))}
            title="Zoom out"
            aria-label="Zoom out PDF"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[#0c4a6e] hover:bg-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ZoomOut size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setPdfZoom(100)}
            title="Reset zoom to 100%"
            aria-label={`PDF zoom ${pdfZoom}%, reset to 100%`}
            className="px-2 font-extrabold tabular-nums text-[#072236] cursor-pointer"
          >
            {pdfZoom}%
          </button>
          <button
            type="button"
            disabled={pdfZoom >= PDF_ZOOM_MAX}
            onClick={() => setPdfZoom((z) => Math.min(PDF_ZOOM_MAX, z + PDF_ZOOM_STEP))}
            title="Zoom in"
            aria-label="Zoom in PDF"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[#0c4a6e] hover:bg-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ZoomIn size={13} aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!jumpValid) return;
            setPageNum(jumpTarget);
            setPageJumpDraft('');
          }}
          className="inline-flex items-center gap-1.5"
        >
          <label htmlFor="pdf-jump-page" className="font-bold text-[#28506b] whitespace-nowrap">
            Go to page
          </label>
          <input
            id="pdf-jump-page"
            type="number"
            min={1}
            max={numPages > 0 ? numPages : undefined}
            value={pageJumpDraft}
            onChange={(e) => setPageJumpDraft(e.target.value)}
            placeholder={String(pageNum)}
            aria-label="Go to page number"
            className="w-16 px-2 py-1 rounded-xl bg-white border border-[#7cc6ec] text-[#072236] text-xs font-bold tabular-nums text-center"
          />
          <button
            type="submit"
            disabled={!jumpValid}
            title={numPages > 0 ? `Jump to a page from 1 to ${numPages}` : 'Jump to page'}
            className="px-2.5 py-1 rounded-full bg-[#e0f2fe] border border-[#7cc6ec] text-[#0c4a6e] font-bold text-[11px] disabled:opacity-55 cursor-pointer disabled:cursor-not-allowed"
          >
            Go
          </button>
        </form>
      </div>

      {/* Logic wired by Claude Code; restyle freely, keep onClick + ocr/ocrBusy usage. */}
      <div
        data-tour="pdf-ocr-toolbar"
        className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#bae6fd]/70"
      >
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#28506b]">
          <ScanText size={13} className="text-[#0976c4] shrink-0" aria-hidden="true" />
          <span>Scanned or formula-heavy page?</span>
        </span>
        <button
          type="button"
          onClick={readPageWithOcr}
          disabled={ocrBusy || loading}
          className={`${tc.btnPrimary} px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed`}
        >
          {ocrBusy ? (
            <Loader2 size={13} className="animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <ScanText size={13} className="shrink-0" aria-hidden="true" />
          )}
          <span>{ocrBusy ? 'Reading page…' : 'Read this page with AI (scanned pages)'}</span>
        </button>
      </div>
      {ocr && ocr.page === pageNum && (
        <div
          data-tour="pdf-ocr-result"
          className="rounded-2xl bg-gradient-to-b from-[#f0f9ff] to-[#e6f5ff] border border-[#7cc6ec] shadow-inner overflow-hidden"
        >
          <div className="px-3 py-2 bg-white/75 border-b border-[#bae6fd]/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#072236] inline-flex items-center gap-1.5">
                <ScanText size={13} className="text-[#0976c4]" aria-hidden="true" />
                Page {ocr.page} text
              </span>
              <span className={`${ocr.cached ? tc.badgeSuccess : tc.badgeAccent} px-2 py-0.5 text-[10px]`}>
                {ocr.cached ? 'Saved earlier' : 'Extracted'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  void navigator.clipboard.writeText(ocr.text);
                  setOcrCopied(true);
                  window.setTimeout(() => setOcrCopied(false), 1800);
                }
              }}
              className={`${tc.btnSecondary} px-2.5 py-0.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer`}
            >
              {ocrCopied ? (
                <>
                  <Check size={11} aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy size={11} aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
          <div className="p-3 text-xs leading-relaxed text-[#072236] whitespace-pre-wrap max-h-48 overflow-y-auto">
            {ocr.text}
          </div>
        </div>
      )}

      {loading && <p className="text-xs opacity-70 py-8 text-center">Rendering PDF page…</p>}
      {errMsg && <p className="text-xs text-[#b91c1c] bg-[#fee2e2] p-2.5 rounded-lg">{errMsg}</p>}
      {/* Not flex-centered: a centered overflowing canvas clips its left edge out of scroll reach when zoomed. */}
      <div className="overflow-x-auto">
        <canvas ref={canvasRef} className={`block mx-auto rounded-lg border border-black/10 ${pdfZoom <= 100 ? 'max-w-full' : 'max-w-none'}`} />
      </div>
    </div>
  );
};

export const ReadingDrawer: React.FC = () => {
  const {
    activeTheme,
    activeCourse,
    courses,
    allSources,
    toggleCourseFile,
    uploadSource,
    moveSource,
    deleteSource,
    toggleBookmark,
    isBookmarked,
    readingDrawerOpen,
    setReadingDrawerOpen,
    activeCitationId,
    citations,
  } = useStudy();

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [viewerTarget, setViewerTarget] = useState<{ id: string; title: string; page: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (readingDrawerOpen) {
      if (document.activeElement instanceof HTMLElement && !document.activeElement.closest('[data-modal-layer="true"]')) {
        openerRef.current = document.activeElement;
      }
    }
  }, [readingDrawerOpen]);

  const tc = getThemeClasses(activeTheme);
  const activeCitation = activeCitationId ? citations[activeCitationId] : null;

  useEffect(() => {
    if (!activeCitation || !activeCourse) return;
    const match = activeCourse.files.find(
      (f) =>
        f.type === 'pdf' &&
        (f.id === activeCitation.fileId || f.title.toLowerCase().includes(activeCitation.fileName.toLowerCase()))
    );
    if (match) {
      setViewerTarget({ id: match.id, title: match.title, page: activeCitation.page || 1 });
    }
  }, [activeCitation, activeCourse]);

  if (!activeCourse) return null;

  const generalSources = allSources.filter((s) => !s.course);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    const err = await uploadSource(file, activeCourse.title);
    setUploading(false);
    if (err) setUploadError(err);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <Dialog.Root open={readingDrawerOpen} onOpenChange={setReadingDrawerOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[78] bg-black/35 backdrop-blur-[2px]" />
        <Dialog.Content
          data-modal-layer="true"
          onCloseAutoFocus={(e) => {
            const opener = openerRef.current;
            if (opener && opener.isConnected) {
              e.preventDefault();
              opener.focus();
            }
          }}
          className="fixed right-0 top-0 bottom-0 z-[79] w-full max-w-lg p-5 sm:p-6 overflow-y-auto overscroll-contain focus:outline-none bg-[#effaff] border-l-2 border-[#75c5ed] shadow-2xl text-[#0a2538]"
        >
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-black/10">
            <div>
              <Dialog.Title className={`${tc.heading} text-xl sm:text-2xl`}>
                Class Readings &amp; Sources
              </Dialog.Title>
              <Dialog.Description className={`${tc.muted} text-sm mt-0.5`}>
                Upload syllabi, PDFs, DOCX, or notes for <strong>{activeCourse.title}</strong>.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close class readings panel"
                className={`${tc.btnSecondary} w-10 h-10 flex items-center justify-center shrink-0 cursor-pointer`}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {/* A1 #1 Upload Box */}
          <div className={`${tc.cardSoft} mt-4 p-4 space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-sm">Upload class material</p>
                <p className={`text-xs ${tc.muted}`}>PDF, DOCX, TXT, or Markdown (up to 10 MB)</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md"
                onChange={handleFileChange}
                className="sr-only"
                id="reading-drawer-upload"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className={`${tc.btnPrimary} hit-target px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50`}
              >
                <Upload size={14} aria-hidden="true" />
                <span>{uploading ? 'Uploading…' : 'Upload file'}</span>
              </button>
            </div>
            {uploadError && (
              <p role="alert" className="text-xs font-bold text-[#b91c1c] bg-[#fee2e2] px-3 py-2 rounded-lg">
                {uploadError}
              </p>
            )}
          </div>

          {/* Visual PDF Page Viewer (when viewing a PDF or jumping from a citation) */}
          {viewerTarget && (
            <PdfPageViewer
              sourceId={viewerTarget.id}
              fileName={viewerTarget.title}
              initialPage={viewerTarget.page}
              onClose={() => setViewerTarget(null)}
            />
          )}

          {/* Active files list + Empty State (A0) */}
          <div className="mt-5 space-y-2.5">
            <h3 className="text-sm font-bold">
              Files in {activeCourse.title} ({activeCourse.files.length})
            </h3>

            {activeCourse.files.length === 0 ? (
              <div className={`${tc.card} p-5 text-center space-y-2.5`}>
                <p className="font-bold text-sm">No handouts uploaded to this notebook yet.</p>
                <p className={`text-xs ${tc.muted}`}>
                  Upload your syllabus or lecture notes so Study Chat can cite pages and build a roadmap.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`${tc.btnGreen} px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
                >
                  <Upload size={13} aria-hidden="true" />
                  Upload your syllabus
                </button>
              </div>
            ) : (
              activeCourse.files.map((file) => {
                const saved = isBookmarked('source', file.id);
                return (
                  <div key={file.id} className={`${tc.cardSoft} p-3.5 space-y-2.5`}>
                    <div className="flex items-start justify-between gap-2">
                      {/* Only the checkbox toggles chat use; clicking the name used to pause the file by surprise. */}
                      <div className="flex items-center gap-2.5 min-w-0 text-left flex-1">
                        <button
                          type="button"
                          onClick={() => toggleCourseFile(file.id)}
                          aria-pressed={file.enabled}
                          aria-label={`Use ${file.title} in Study Chat`}
                          title={file.enabled ? 'Click to pause this file for Study Chat' : 'Click to use this file in Study Chat'}
                          className="shrink-0 cursor-pointer rounded"
                        >
                          {file.enabled ? (
                            <CheckSquare size={19} className="text-[#15803d]" aria-hidden="true" />
                          ) : (
                            <Square size={19} className="opacity-50" aria-hidden="true" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate" title={file.title}>
                            {file.title}
                          </p>
                          <p className={`text-xs ${tc.muted}`}>
                            {file.pages} {file.pages === 1 ? 'page' : 'pages'} · {file.updated}
                          </p>
                        </div>
                      </div>

                      <span className={`${file.enabled ? tc.badgeSuccess : tc.badge} px-2 py-0.5 text-[11px] shrink-0`}>
                        {file.enabled ? 'Using' : 'Paused'}
                      </span>
                    </div>

                    {/* Move / View Original / Bookmark / Delete controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/10">
                      <label className="inline-flex items-center gap-1.5 text-xs">
                        <FolderInput size={13} className="opacity-70" aria-hidden="true" />
                        <span className="sr-only">Move {file.title} to another notebook</span>
                        <select
                          aria-label={`Move ${file.title} to notebook`}
                          value={activeCourse.title}
                          onChange={(e) => moveSource(file.id, e.target.value || null)}
                          className={`${tc.input} px-2 py-1 text-xs`}
                        >
                          <option value="">General (unassigned)</option>
                          {courses.map((c) => (
                            <option key={c.id} value={c.title}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="flex items-center gap-1.5">
                        {file.type === 'pdf' && (
                          <button
                            type="button"
                            onClick={() => setViewerTarget({ id: file.id, title: file.title, page: 1 })}
                            className={`${tc.btnPrimary} px-2.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer`}
                          >
                            <Eye size={12} aria-hidden="true" />
                            <span>View PDF</span>
                          </button>
                        )}
                        <a
                          href={Api.sourceFileUrl(file.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open original file ${file.title}`}
                          title="Open original file"
                          className={`${tc.btnSecondary} px-2.5 py-1 text-xs inline-flex items-center gap-1`}
                        >
                          <ExternalLink size={12} aria-hidden="true" />
                          Original
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            toggleBookmark(
                              'source',
                              file.id,
                              {
                                title: file.title,
                                preview: `${file.pages} pages · ${file.updated}`,
                                source_id: file.id,
                              },
                              activeCourse.title
                            )
                          }
                          aria-pressed={saved}
                          aria-label={saved ? `Remove bookmark for ${file.title}` : `Bookmark ${file.title}`}
                          className={`${saved ? tc.btnPrimary : tc.btnSecondary} px-2.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer`}
                        >
                          <Bookmark size={12} aria-hidden="true" />
                          <span>{saved ? 'Saved' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSource(file.id)}
                          aria-label={`Delete ${file.title}`}
                          className={`${tc.btnSecondary} px-2 py-1 text-xs text-[#b91c1c] cursor-pointer`}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Unassigned General Files (lets users move them into this notebook) */}
          {generalSources.length > 0 && (
            <div className="mt-5 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                General library ({generalSources.length})
              </h3>
              {generalSources.map((file) => (
                <div key={file.id} className={`${tc.cardSoft} p-3 flex items-center justify-between gap-2`}>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{file.title}</p>
                    <p className={`text-[11px] ${tc.muted}`}>{file.pages} pages</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveSource(file.id, activeCourse.title)}
                      className={`${tc.btnSecondary} px-2.5 py-1 text-xs cursor-pointer`}
                    >
                      Add to {activeCourse.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSource(file.id)}
                      aria-label={`Delete ${file.title}`}
                      className={`${tc.btnSecondary} p-1.5 text-[#b91c1c] cursor-pointer`}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Excerpt Preview with Citation Highlight */}
          {activeCourse.files.some((f) => f.excerpts.length > 0) && (
            <div className="mt-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <FileText size={16} aria-hidden="true" />
                  Reading Excerpts
                </h3>
                {activeCitation && (
                  <span className={`${tc.badgeWarn} px-2.5 py-0.5 text-xs`}>
                    Jumped to Page {activeCitation.page}
                  </span>
                )}
              </div>

              {activeCourse.files.map((file) =>
                file.excerpts.map((ex) => {
                  const isMatched =
                    activeCitation &&
                    ex.page === activeCitation.page &&
                    (activeCitation.fileId === file.id ||
                      file.title.toLowerCase().includes(activeCitation.fileName.toLowerCase()));
                  return (
                    <article
                      key={`${file.id}-p${ex.page}`}
                      className={`${tc.card} p-4 sm:p-5 space-y-2.5 ${isMatched ? 'ring-2 ring-[#d97706]' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold">
                        <span className={tc.muted}>{file.title}</span>
                        <span className={`${tc.badge} px-2 py-0.5 shrink-0`}>Page {ex.page}</span>
                      </div>
                      <h4 className="font-bold text-base">{ex.heading}</h4>
                      <div className="space-y-2.5 text-sm leading-relaxed">
                        {ex.paragraphs.map((para, idx) => {
                          const isQuote =
                            Boolean(activeCitation?.quote) &&
                            para.toLowerCase().includes(activeCitation!.quote.slice(0, 40).toLowerCase());
                          return (
                            <p
                              key={idx}
                              className={
                                isQuote
                                  ? 'rounded-lg px-3 py-2 font-semibold bg-[#fef3c7] text-[#451a03] border border-[#f59e0b]'
                                  : ''
                              }
                            >
                              {para}
                            </p>
                          );
                        })}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
