import React, { useEffect, useMemo, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  FileText,
  Maximize2,
  Minimize2,
  Plus,
  ScanText,
  Search,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ChapterRecord, DocumentPageRecord, DocumentRecord } from '../types';
import { useI18n } from '../i18n';
import { repository } from '../db/repository';
import { destroyPdfProxy, loadPdfDocument, renderPdfPageToCanvas } from '../services/pdf/pdfService';
import { runOcrOnCanvas } from '../services/pdf/ocrService';
import { formatPageRange, parsePageRange } from '../utils/pageRange';
import { cn, generateId } from '../utils/cn';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  Input,
  ProgressBar,
  Select,
} from '../components/ui/Primitives';

interface ReaderViewProps {
  document: DocumentRecord | null;
  initialPage?: number;
  defaultZoom: number;
  defaultOcrLang: 'eng' | 'fas' | 'eng+fas';
  onGoToLibrary: () => void;
  onGenerateQuiz: (docId: string, selectedPages: number[], chapterIds: string[]) => void;
  onDocumentUpdated: () => Promise<void>;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, desc?: string) => void;
}

export const ReaderView: React.FC<ReaderViewProps> = ({
  document: doc,
  initialPage,
  defaultZoom,
  defaultOcrLang,
  onGoToLibrary,
  onGenerateQuiz,
  onDocumentUpdated,
  onNotify,
}) => {
  const { t, isRtl, language, fmtNum, fmtPct, fmtDigits } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [pdfProxy, setPdfProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pagesData, setPagesData] = useState<DocumentPageRecord[]>([]);
  const [chapters, setChapters] = useState<ChapterRecord[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(defaultZoom || 1.15);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [sideTab, setSideTab] = useState<'chapters' | 'thumbs' | 'text'>('chapters');
  const [showSidebar, setShowSidebar] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);
  const [rangeInput, setRangeInput] = useState('');
  const [rangeError, setRangeError] = useState('');

  const [ocrLang, setOcrLang] = useState<'eng' | 'fas' | 'eng+fas'>(defaultOcrLang);
  const [ocrState, setOcrState] = useState<{ running: boolean; progress: number; status: string }>({
    running: false,
    progress: 0,
    status: '',
  });

  const [chapterDialogOpen, setChapterDialogOpen] = useState(false);
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [newChapterStart, setNewChapterStart] = useState('1');
  const [newChapterEnd, setNewChapterEnd] = useState('1');

  // Load PDF binary + extracted pages + chapters when document changes
  useEffect(() => {
    let active = true;
    let loadedProxy: pdfjsLib.PDFDocumentProxy | null = null;

    if (!doc) {
      setPdfProxy(null);
      setPagesData([]);
      setChapters([]);
      return;
    }

    setLoadingPdf(true);
    (async () => {
      try {
        const [blob, pages, chs] = await Promise.all([
          repository.getDocumentBlob(doc.id),
          repository.getDocumentPages(doc.id),
          repository.getChapters(doc.id),
        ]);
        if (!active) return;
        setPagesData(pages);
        setChapters(chs);
        const startPage = Math.max(1, Math.min(doc.pageCount, initialPage || doc.lastReadPage || 1));
        setCurrentPage(startPage);
        setSelectedPages([startPage]);
        setRangeInput(String(startPage));
        setSelectedChapterIds([]);

        if (blob) {
          loadedProxy = await loadPdfDocument(blob);
          if (!active) {
            await destroyPdfProxy(loadedProxy);
            return;
          }
          setPdfProxy(loadedProxy);
        }
      } catch (err) {
        if (active) {
          onNotify('error', t.library.validationCorruptError, err instanceof Error ? err.message : undefined);
        }
      } finally {
        if (active) setLoadingPdf(false);
      }
    })();

    return () => {
      active = false;
      if (loadedProxy) {
        void destroyPdfProxy(loadedProxy);
      }
    };
  }, [doc?.id, initialPage]);

  // Render active page to canvas
  useEffect(() => {
    if (!pdfProxy || !canvasRef.current) return;
    let cancelled = false;
    (async () => {
      try {
        if (!canvasRef.current || cancelled) return;
        await renderPdfPageToCanvas(pdfProxy, currentPage, canvasRef.current, zoom, renderTaskRef);
      } catch {
        // Handled silently on cancel
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfProxy, currentPage, zoom]);

  // Save last read page
  useEffect(() => {
    if (!doc) return;
    const timer = window.setTimeout(() => {
      void repository.updateDocument(doc.id, { lastReadPage: currentPage });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [doc?.id, currentPage]);

  // Keyboard navigation
  useEffect(() => {
    if (!doc) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'ArrowRight') {
        setCurrentPage((p) => (isRtl ? Math.max(1, p - 1) : Math.min(doc.pageCount, p + 1)));
      } else if (e.key === 'ArrowLeft') {
        setCurrentPage((p) => (isRtl ? Math.min(doc.pageCount, p + 1) : Math.max(1, p - 1)));
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, isRtl, isFullscreen]);

  const activePageData = useMemo(
    () => pagesData.find((p) => p.pageNumber === currentPage),
    [pagesData, currentPage]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return pagesData
      .filter((p) => p.text.toLowerCase().includes(q))
      .map((p) => p.pageNumber);
  }, [pagesData, searchQuery]);

  if (!doc) {
    return (
      <EmptyState
        icon={<FileText className="h-6 w-6" />}
        title={t.reader.title}
        description={t.reader.noDocument}
        actions={
          <Button variant="primary" onClick={onGoToLibrary}>
            {t.reader.goToLibrary}
          </Button>
        }
      />
    );
  }

  const isBookmarked = doc.bookmarkedPages.includes(currentPage);
  const isLowText = doc.lowTextPages.includes(currentPage);

  const handleToggleBookmark = async () => {
    const next = isBookmarked
      ? doc.bookmarkedPages.filter((p) => p !== currentPage)
      : [...doc.bookmarkedPages, currentPage].sort((a, b) => a - b);
    await repository.updateDocument(doc.id, { bookmarkedPages: next });
    await onDocumentUpdated();
  };

  const handleApplyRange = () => {
    const parsed = parsePageRange(rangeInput, doc.pageCount);
    if (parsed.error) {
      setRangeError(t.reader.invalidRange);
      return;
    }
    setRangeError('');
    setSelectedPages(parsed.pages);
    setSelectedChapterIds([]);
  };

  const handleToggleChapterSelection = (ch: ChapterRecord) => {
    const chPages: number[] = [];
    for (let p = ch.startPage; p <= ch.endPage; p++) chPages.push(p);

    const alreadySelected = selectedChapterIds.includes(ch.id);
    if (alreadySelected) {
      const nextIds = selectedChapterIds.filter((id) => id !== ch.id);
      const nextPages = selectedPages.filter((p) => !chPages.includes(p));
      setSelectedChapterIds(nextIds);
      setSelectedPages(nextPages);
      setRangeInput(formatPageRange(nextPages));
    } else {
      const nextIds = [...selectedChapterIds, ch.id];
      const nextPages = Array.from(new Set([...selectedPages, ...chPages])).sort((a, b) => a - b);
      setSelectedChapterIds(nextIds);
      setSelectedPages(nextPages);
      setRangeInput(formatPageRange(nextPages));
      setCurrentPage(ch.startPage);
    }
  };

  const handleRunOcr = async () => {
    if (!canvasRef.current || ocrState.running) return;
    setOcrState({ running: true, progress: 5, status: 'loading' });
    try {
      const res = await runOcrOnCanvas(canvasRef.current, ocrLang, (progress, status) => {
        setOcrState({ running: true, progress, status });
      });
      const updatedPage: DocumentPageRecord = {
        id: `${doc.id}:${currentPage}`,
        documentId: doc.id,
        pageNumber: currentPage,
        text: res.text,
        charCount: res.text.replace(/\s+/g, '').length,
        source: 'ocr',
        ocrConfidence: res.confidence,
        ocrLanguage: res.language,
      };
      await repository.updatePage(updatedPage);
      const nextLow = doc.lowTextPages.filter((p) => p !== currentPage);
      const nextOcr = Array.from(new Set([...doc.ocrPages, currentPage])).sort((a, b) => a - b);
      await repository.updateDocument(doc.id, {
        lowTextPages: nextLow,
        ocrPages: nextOcr,
        status: nextLow.length === 0 ? 'ready' : doc.status,
      });
      setPagesData((prev) => {
        const filtered = prev.filter((p) => p.pageNumber !== currentPage);
        return [...filtered, updatedPage].sort((a, b) => a.pageNumber - b.pageNumber);
      });
      await onDocumentUpdated();
      onNotify('success', t.reader.ocrDone);
    } catch (err) {
      onNotify('error', t.errors.genericError, err instanceof Error ? err.message : undefined);
    } finally {
      setOcrState({ running: false, progress: 0, status: '' });
    }
  };

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    const start = Math.max(1, Math.min(doc.pageCount, Number(newChapterStart) || 1));
    const end = Math.max(start, Math.min(doc.pageCount, Number(newChapterEnd) || start));
    if (!newChapterTitle.trim()) return;
    const next: ChapterRecord[] = [
      ...chapters,
      {
        id: generateId('ch'),
        documentId: doc.id,
        title: newChapterTitle.trim(),
        level: 1,
        startPage: start,
        endPage: end,
        isManual: true,
        confidence: 'high' as const,
      },
    ].sort((a, b) => a.startPage - b.startPage);
    await repository.saveChapters(doc.id, next);
    setChapters(next);
    setChapterDialogOpen(false);
    setNewChapterTitle('');
  };

  const handleFitWidth = async () => {
    if (!pdfProxy || !containerRef.current) return;
    const page = await pdfProxy.getPage(currentPage);
    const vp = page.getViewport({ scale: 1 });
    const avail = Math.max(300, containerRef.current.clientWidth - 48);
    setZoom(Number(Math.min(2.4, Math.max(0.5, avail / vp.width)).toFixed(2)));
  };

  const handleFitPage = async () => {
    if (!pdfProxy) return;
    const page = await pdfProxy.getPage(currentPage);
    const vp = page.getViewport({ scale: 1 });
    const availH = Math.max(400, window.innerHeight - 260);
    setZoom(Number(Math.min(2.0, Math.max(0.5, availH / vp.height)).toFixed(2)));
  };

  const readingPct = Math.round((currentPage / doc.pageCount) * 100);

  return (
    <div
      className={cn(
        'flex flex-col gap-4',
        isFullscreen && 'fixed inset-0 z-50 bg-[#F6F7F9] dark:bg-[#0B0D12] p-4 overflow-auto'
      )}
    >
      {/* Top Reader Toolbar */}
      <Card padded={false} className="px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <h2
              dir="auto"
              className="truncate text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] max-w-[220px] sm:max-w-[320px]"
            >
              {doc.title}
            </h2>
            <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums shrink-0">
              {fmtNum(currentPage)} {t.common.of} {fmtNum(doc.pageCount)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              aria-label={t.reader.previousPage}
              className="rounded-lg p-2 text-[#475569] hover:bg-[#F1F3F6] disabled:opacity-40 dark:text-[#CBD5E1] dark:hover:bg-[#1A1E28] cursor-pointer"
            >
              <ChevronLeft className={cn('h-4 w-4', isRtl && 'rotate-180')} />
            </button>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(doc.pageCount, p + 1))}
              disabled={currentPage >= doc.pageCount}
              aria-label={t.reader.nextPage}
              className="rounded-lg p-2 text-[#475569] hover:bg-[#F1F3F6] disabled:opacity-40 dark:text-[#CBD5E1] dark:hover:bg-[#1A1E28] cursor-pointer"
            >
              <ChevronRight className={cn('h-4 w-4', isRtl && 'rotate-180')} />
            </button>

            <span className="mx-1 h-4 w-px bg-[#E3E7EE] dark:bg-[#232836]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setZoom((z) => Number(Math.max(0.5, z - 0.15).toFixed(2)))}
              aria-label={t.reader.zoomOut}
              className="rounded-lg p-2 text-[#475569] hover:bg-[#F1F3F6] dark:text-[#CBD5E1] dark:hover:bg-[#1A1E28] cursor-pointer"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1] tabular-nums min-w-[44px] text-center">
              {fmtPct(Math.round(zoom * 100))}
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Number(Math.min(2.5, z + 0.15).toFixed(2)))}
              aria-label={t.reader.zoomIn}
              className="rounded-lg p-2 text-[#475569] hover:bg-[#F1F3F6] dark:text-[#CBD5E1] dark:hover:bg-[#1A1E28] cursor-pointer"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <Button variant="ghost" size="sm" onClick={() => void handleFitWidth()}>
              {t.reader.fitWidth}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void handleFitPage()}>
              {t.reader.fitPage}
            </Button>

            <span className="mx-1 h-4 w-px bg-[#E3E7EE] dark:bg-[#232836]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => void handleToggleBookmark()}
              aria-label={isBookmarked ? t.reader.removeBookmark : t.reader.bookmarkPage}
              className={cn(
                'rounded-lg p-2 cursor-pointer',
                isBookmarked
                  ? 'text-[#1D4ED8] bg-[#EBF1FE] dark:text-[#60A5FA] dark:bg-[#1D4ED8]/20'
                  : 'text-[#475569] hover:bg-[#F1F3F6] dark:text-[#CBD5E1] dark:hover:bg-[#1A1E28]'
              )}
            >
              {isBookmarked ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              aria-label={isFullscreen ? t.reader.exitFullscreen : t.reader.fullscreen}
              className="rounded-lg p-2 text-[#475569] hover:bg-[#F1F3F6] dark:text-[#CBD5E1] dark:hover:bg-[#1A1E28] cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            <Button variant="ghost" size="sm" onClick={() => setShowSidebar((s) => !s)}>
              {t.reader.chapters}
            </Button>
          </div>
        </div>
        <div className="mt-2">
          <ProgressBar value={readingPct} label="Reading progress" />
        </div>
      </Card>

      {/* Main Split: Sidebar + Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {showSidebar && (
          <div className="lg:col-span-4 space-y-4">
            {/* Quiz Page Selection Card */}
            <Card>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  {t.reader.selectionTitle}
                </h3>
                <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  {fmtNum(selectedPages.length)}{' '}
                  {language === 'en' && selectedPages.length === 1
                    ? 'page selected'
                    : t.reader.selectedCount}
                </span>
              </div>
              <div className="mt-3 flex gap-2">
                <Input
                  value={rangeInput}
                  onChange={(e) => setRangeInput(e.target.value)}
                  placeholder={t.reader.selectionPlaceholder}
                  aria-label={t.reader.selectionTitle}
                  className="flex-1"
                />
                <Button variant="secondary" size="sm" onClick={handleApplyRange}>
                  {t.reader.applyRange}
                </Button>
              </div>
              {rangeError && (
                <p className="mt-1.5 text-xs text-[#DC2626] dark:text-[#F87171]">{rangeError}</p>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const all = Array.from({ length: doc.pageCount }, (_, i) => i + 1);
                      setSelectedPages(all);
                      setRangeInput(formatPageRange(all));
                      setRangeError('');
                    }}
                    className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    {t.reader.selectAllPages}
                  </button>
                  <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPages([]);
                      setSelectedChapterIds([]);
                      setRangeInput('');
                    }}
                    className="text-xs font-medium text-[#64748B] hover:underline cursor-pointer"
                  >
                    {t.reader.clearSelection}
                  </button>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={selectedPages.length === 0}
                  onClick={() => onGenerateQuiz(doc.id, selectedPages, selectedChapterIds)}
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>{t.reader.generateFromSelection}</span>
                </Button>
              </div>
            </Card>

            {/* Search Inside Document */}
            <Card>
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.reader.searchPlaceholder}
                  aria-label={t.reader.searchPlaceholder}
                  className="ps-9"
                />
              </div>
              {searchQuery.trim() && (
                <div className="mt-2.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {searchResults.length === 0 ? (
                    t.reader.searchNoResults
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>
                        {fmtNum(searchResults.length)} {t.reader.matches}:
                      </span>
                      {searchResults.map((pg) => (
                        <button
                          key={pg}
                          type="button"
                          onClick={() => setCurrentPage(pg)}
                          className="rounded px-2 py-0.5 bg-[#F1F3F6] dark:bg-[#1A1E28] text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#E3E7EE] cursor-pointer tabular-nums"
                        >
                          {fmtNum(pg)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Card>

            {/* Chapters / Thumbnails / Extracted Text Tabs */}
            <Card padded={false}>
              <div className="flex border-b border-[#E3E7EE] dark:border-[#232836] p-1 gap-1">
                {(['chapters', 'thumbs', 'text'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setSideTab(tab)}
                    className={cn(
                      'flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                      sideTab === tab
                        ? 'bg-[#F1F3F6] text-[#0F172A] dark:bg-[#1A1E28] dark:text-[#F1F5F9]'
                        : 'text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8]'
                    )}
                  >
                    {tab === 'chapters'
                      ? t.reader.chapters
                      : tab === 'thumbs'
                        ? t.reader.thumbnails
                        : t.reader.extractedText}
                  </button>
                ))}
              </div>

              <div className="max-h-[420px] overflow-y-auto p-4">
                {sideTab === 'chapters' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {t.reader.chapterDetectedNote}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setNewChapterStart(String(currentPage));
                          setNewChapterEnd(String(Math.min(doc.pageCount, currentPage)));
                          setChapterDialogOpen(true);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{t.reader.addChapter}</span>
                      </button>
                    </div>
                    <div className="divide-y divide-[#E3E7EE] dark:divide-[#232836]">
                      {chapters.map((ch) => {
                        const selected = selectedChapterIds.includes(ch.id);
                        return (
                          <div key={ch.id} className="py-2.5 flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setCurrentPage(ch.startPage)}
                              className="text-start min-w-0 flex-1 cursor-pointer"
                            >
                              <div
                                dir="auto"
                                className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate text-start"
                              >
                                {ch.title}
                              </div>
                              <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                                {t.common.pages} {fmtNum(ch.startPage)}–{fmtNum(ch.endPage)} ·{' '}
                                {ch.confidence === 'high'
                                  ? t.reader.confidenceHigh
                                  : ch.confidence === 'medium'
                                    ? t.reader.confidenceMedium
                                    : t.reader.confidenceLow}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleChapterSelection(ch)}
                              className={cn(
                                'rounded-md px-2.5 py-1 text-xs font-medium shrink-0 cursor-pointer border',
                                selected
                                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                                  : 'bg-white text-[#475569] border-[#E3E7EE] dark:bg-[#13161E] dark:text-[#CBD5E1] dark:border-[#232836]'
                              )}
                            >
                              {selected ? t.common.done : t.reader.selectChapter}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {sideTab === 'thumbs' && (
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: doc.pageCount }, (_, i) => i + 1).map((pg) => {
                      const isSel = selectedPages.includes(pg);
                      const isAct = pg === currentPage;
                      const isBm = doc.bookmarkedPages.includes(pg);
                      return (
                        <button
                          key={pg}
                          type="button"
                          onClick={() => setCurrentPage(pg)}
                          className={cn(
                            'flex flex-col items-center justify-center rounded-lg border p-3 text-xs transition-colors cursor-pointer tabular-nums',
                            isAct
                              ? 'border-[#1D4ED8] bg-[#EBF1FE] text-[#1D4ED8] dark:border-[#3B82F6] dark:bg-[#1D4ED8]/20 dark:text-[#60A5FA]'
                              : isSel
                                ? 'border-[#1D4ED8]/50 bg-[#F8FAFC] dark:bg-[#1A1E28]'
                                : 'border-[#E3E7EE] bg-white hover:bg-[#F1F3F6] dark:border-[#232836] dark:bg-[#0F1218]'
                          )}
                        >
                          <span className="font-semibold">{fmtNum(pg)}</span>
                          {isBm && (
                            <span className="mt-1 text-[10px] text-[#1D4ED8] dark:text-[#60A5FA]">
                              {t.reader.bookmarked}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {sideTab === 'text' && (
                  <div className="space-y-3">
                    {isLowText && (
                      <div className="rounded-lg border border-[#F59E0B]/40 bg-[#FEF3C7]/60 dark:bg-[#451A03]/30 p-3 text-xs space-y-2">
                        <div className="flex items-start gap-2 text-[#92400E] dark:text-[#FDE68A]">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{t.reader.ocrLowTextWarning}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Select
                            value={ocrLang}
                            onChange={(e) => setOcrLang(e.target.value as typeof ocrLang)}
                            aria-label={t.reader.ocrLanguage}
                            className="h-8 text-xs py-1"
                          >
                            <option value="eng+fas">English + فارسی</option>
                            <option value="eng">English</option>
                            <option value="fas">فارسی</option>
                          </Select>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleRunOcr()}
                            disabled={ocrState.running}
                          >
                            <ScanText className="h-3.5 w-3.5" />
                            <span>
                              {ocrState.running ? `${t.reader.runningOcr} ${fmtDigits(ocrState.progress)}%` : t.reader.runOcrPage}
                            </span>
                          </Button>
                        </div>
                        <p className="text-[11px] text-[#78350F] dark:text-[#FCD34D]">
                          {t.reader.ocrNotice}
                        </p>
                      </div>
                    )}
                    <pre
                      dir="auto"
                      className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-[#334155] dark:text-[#CBD5E1]"
                    >
                      {activePageData?.text || t.reader.previewEmpty}
                    </pre>
                  </div>
                )}
              </div>
            </Card>
          </div>
        )}

        {/* PDF Canvas Viewport */}
        <div
          ref={containerRef}
          className={cn(
            'rounded-xl border border-[#E3E7EE] dark:border-[#232836] bg-[#E8ECF2] dark:bg-[#0E1117] p-4 overflow-auto flex flex-col items-center min-h-[520px]',
            showSidebar ? 'lg:col-span-8' : 'lg:col-span-12'
          )}
        >
          {loadingPdf ? (
            <div className="flex flex-1 items-center justify-center text-sm text-[#64748B] dark:text-[#94A3B8]">
              {t.common.loading}
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              data-testid="pdf-page-canvas"
              className="rounded shadow-md bg-white max-w-full h-auto"
            />
          )}
        </div>
      </div>

      {/* Add Manual Chapter Dialog */}
      <Dialog
        open={chapterDialogOpen}
        onClose={() => setChapterDialogOpen(false)}
        title={t.reader.addChapter}
        closeLabel={t.common.close}
      >
        <form onSubmit={(e) => void handleAddChapter(e)} className="space-y-4">
          <label className="block">
            <span className="text-sm font-medium text-[#334155] dark:text-[#CBD5E1]">
              {t.reader.chapterTitleLabel}
            </span>
            <Input
              className="mt-1.5"
              value={newChapterTitle}
              onChange={(e) => setNewChapterTitle(e.target.value)}
              required
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-sm font-medium text-[#334155] dark:text-[#CBD5E1]">
                {t.reader.startPageLabel}
              </span>
              <Input
                type="number"
                min={1}
                max={doc.pageCount}
                className="mt-1.5 tabular-nums"
                value={newChapterStart}
                onChange={(e) => setNewChapterStart(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[#334155] dark:text-[#CBD5E1]">
                {t.reader.endPageLabel}
              </span>
              <Input
                type="number"
                min={1}
                max={doc.pageCount}
                className="mt-1.5 tabular-nums"
                value={newChapterEnd}
                onChange={(e) => setNewChapterEnd(e.target.value)}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setChapterDialogOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button variant="primary" type="submit">
              {t.common.save}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
