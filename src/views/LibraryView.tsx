import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Pencil,
  Search,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import type { DocumentRecord, QuizRecord } from '../types';
import { useI18n } from '../i18n';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  Input,
  ProgressBar,
  Select,
} from '../components/ui/Primitives';

interface LibraryViewProps {
  documents: DocumentRecord[];
  quizzes: QuizRecord[];
  storageUsage: { usage: number; quota: number };
  processingState: { active: boolean; stage: string; current: number; total: number } | null;
  onCancelProcessing: () => void;
  onUploadFile: (file: File) => void;
  onLoadSamplePdf: () => void;
  onOpenReader: (docId: string) => void;
  onStartGenerator: (docId: string) => void;
  onRenameDocument: (docId: string, newTitle: string) => Promise<void>;
  onDeleteDocument: (docId: string, deleteQuizzes: boolean) => Promise<void>;
  onOpenSettings: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  documents,
  quizzes,
  storageUsage,
  processingState,
  onCancelProcessing,
  onUploadFile,
  onLoadSamplePdf,
  onOpenReader,
  onStartGenerator,
  onRenameDocument,
  onDeleteDocument,
  onOpenSettings,
}) => {
  const { t, fmtNum, fmtDate, fmtBytes } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'pages' | 'size'>('recent');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'needs_ocr' | 'error'>('all');
  const [isDragging, setIsDragging] = useState(false);

  const [renameTarget, setRenameTarget] = useState<DocumentRecord | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null);
  const [deleteQuizzesToo, setDeleteQuizzesToo] = useState(false);

  const quizCountByDoc = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of quizzes) {
      if (q.documentId) {
        map.set(q.documentId, (map.get(q.documentId) || 0) + 1);
      }
    }
    return map;
  }, [quizzes]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = documents.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      return d.title.toLowerCase().includes(q) || d.fileName.toLowerCase().includes(q);
    });
    list = [...list].sort((a, b) => {
      if (sortBy === 'name') return a.title.localeCompare(b.title);
      if (sortBy === 'pages') return b.pageCount - a.pageCount;
      if (sortBy === 'size') return b.fileSize - a.fileSize;
      return b.updatedAt - a.updatedAt;
    });
    return list;
  }, [documents, search, statusFilter, sortBy]);

  const usagePct =
    storageUsage.quota > 0
      ? Math.min(100, Math.round((storageUsage.usage / storageUsage.quota) * 100))
      : 0;

  const statusText = (doc: DocumentRecord) => {
    switch (doc.status) {
      case 'ready': return t.library.statusReady;
      case 'needs_ocr': return t.library.statusNeedsOcr;
      case 'processing': return t.library.statusProcessing;
      case 'error': return t.library.statusError;
      default: return t.library.statusPending;
    }
  };

  const langLabel = (hint: DocumentRecord['languageHint']) => {
    if (hint === 'fa') return t.common.persian;
    if (hint === 'en') return t.common.english;
    if (hint === 'mixed') return t.common.mixed;
    return t.common.unknown;
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            {t.library.title}
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.library.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />
          <Button variant="primary" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-4 w-4" />
            <span>{t.library.uploadPdf}</span>
          </Button>
          <Button variant="secondary" onClick={onLoadSamplePdf}>
            <FilePlus2 className="h-4 w-4" />
            <span>{t.library.loadSamplePdf}</span>
          </Button>
        </div>
      </div>

      {/* Processing Progress */}
      {processingState?.active && (
        <Card className="border-[#1D4ED8]/30 dark:border-[#3B82F6]/30">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                {t.library.processing}
              </div>
              <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                {processingState.total > 0
                  ? `${t.library.progressPage} ${fmtNum(processingState.current)} ${t.common.of} ${fmtNum(processingState.total)}`
                  : processingState.stage}
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={onCancelProcessing}>
              {t.library.cancelProcessing}
            </Button>
          </div>
          <div className="mt-3">
            <ProgressBar
              value={
                processingState.total > 0
                  ? (processingState.current / processingState.total) * 100
                  : 15
              }
            />
          </div>
        </Card>
      )}

      {/* Drag and Drop Upload Area */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed px-6 py-7 text-center transition-colors ${
          isDragging
            ? 'border-[#1D4ED8] bg-[#EBF1FE]/60 dark:border-[#3B82F6] dark:bg-[#1D4ED8]/10'
            : 'border-[#CBD5E1] dark:border-[#2B3142] bg-white/60 dark:bg-[#13161E]/50'
        }`}
      >
        <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
          {t.library.dropTitle}
        </p>
        <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
          {t.library.dropSubtitle}
        </p>
      </div>

      {/* Controls: Search, Filter, Sort */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.library.searchPlaceholder}
            aria-label={t.library.searchPlaceholder}
            className="ps-9"
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          aria-label={t.common.filter}
          className="sm:w-44"
        >
          <option value="all">{t.library.filterAll}</option>
          <option value="ready">{t.library.filterReady}</option>
          <option value="needs_ocr">{t.library.filterNeedsOcr}</option>
          <option value="error">{t.library.filterError}</option>
        </Select>
        <Select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          aria-label={t.library.sortBy}
          className="sm:w-48"
        >
          <option value="recent">{t.library.sortRecent}</option>
          <option value="name">{t.library.sortName}</option>
          <option value="pages">{t.library.sortPages}</option>
          <option value="size">{t.library.sortSize}</option>
        </Select>
      </div>

      {/* Documents List */}
      {filteredDocs.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-6 w-6" />}
          title={t.library.emptyTitle}
          description={t.library.emptyDesc}
          actions={
            <>
              <Button variant="primary" onClick={() => fileInputRef.current?.click()}>
                <Upload className="h-4 w-4" />
                <span>{t.library.uploadPdf}</span>
              </Button>
              <Button variant="secondary" onClick={onLoadSamplePdf}>
                <FilePlus2 className="h-4 w-4" />
                <span>{t.library.loadSamplePdf}</span>
              </Button>
            </>
          }
        />
      ) : (
        <div className="divide-y divide-[#E3E7EE] dark:divide-[#232836] rounded-xl border border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#13161E]">
          {filteredDocs.map((doc) => {
            const quizCount = quizCountByDoc.get(doc.id) || 0;
            return (
              <div
                key={doc.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 sm:p-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <button
                      type="button"
                      onClick={() => onOpenReader(doc.id)}
                      className="text-start text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] truncate cursor-pointer"
                    >
                      {doc.title}
                    </button>
                    {doc.isSample && (
                      <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                        ({t.library.sampleBadge})
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    <span>{statusText(doc)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {fmtNum(doc.pageCount)} {t.common.pages}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{fmtBytes(doc.fileSize)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{langLabel(doc.languageHint)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {fmtNum(quizCount)} {t.library.associatedQuizzes}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{fmtDate(doc.updatedAt)}</span>
                  </div>
                  {doc.lowTextPages.length > 0 && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[#B45309] dark:text-[#FBBF24]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {fmtNum(doc.lowTextPages.length)} {t.library.ocrNeededPages}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button variant="secondary" size="sm" onClick={() => onOpenReader(doc.id)}>
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>{t.library.openReader}</span>
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => onStartGenerator(doc.id)}>
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>{t.library.generateQuiz}</span>
                  </Button>
                  <button
                    type="button"
                    aria-label={`${t.common.rename} ${doc.title}`}
                    onClick={() => {
                      setRenameTarget(doc);
                      setRenameValue(doc.title);
                    }}
                    className="rounded-lg p-2 text-[#64748B] hover:bg-[#F1F3F6] hover:text-[#0F172A] dark:hover:bg-[#1A1E28] dark:hover:text-[#F1F5F9] cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`${t.common.delete} ${doc.title}`}
                    onClick={() => {
                      setDeleteTarget(doc);
                      setDeleteQuizzesToo(false);
                    }}
                    className="rounded-lg p-2 text-[#64748B] hover:bg-[#FEE2E2] hover:text-[#DC2626] dark:hover:bg-[#450A0A] dark:hover:text-[#F87171] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Storage Usage Footer Strip */}
      <Card subtle>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <HardDrive className="h-4 w-4 text-[#64748B] dark:text-[#94A3B8] mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  {t.library.storageUsed}
                </span>
                <span className="text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  {fmtBytes(storageUsage.usage)} {t.library.storageEstimate} (
                  {fmtBytes(storageUsage.quota)})
                </span>
              </div>
              <ProgressBar
                value={usagePct}
                className="mt-2"
                tone={usagePct > 85 ? 'danger' : usagePct > 65 ? 'warning' : 'accent'}
              />
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={onOpenSettings}>
            {t.library.storageCleanup}
          </Button>
        </div>
      </Card>

      {/* Rename Dialog */}
      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title={t.library.renameTitle}
        closeLabel={t.common.close}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!renameTarget || !renameValue.trim()) return;
            await onRenameDocument(renameTarget.id, renameValue.trim());
            setRenameTarget(null);
          }}
          className="space-y-4"
        >
          <label className="block">
            <span className="text-sm font-medium text-[#334155] dark:text-[#CBD5E1]">
              {t.library.renameLabel}
            </span>
            <Input
              className="mt-1.5"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              autoFocus
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRenameTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button variant="primary" type="submit" disabled={!renameValue.trim()}>
              {t.common.save}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t.library.deleteTitle}
        description={t.library.deleteDesc}
        closeLabel={t.common.close}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-lg bg-[#F1F3F6] dark:bg-[#1A1E28] px-3.5 py-2.5 text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              {deleteTarget.title}
            </div>
            <fieldset className="space-y-2">
              <label className="flex items-start gap-2.5 text-sm text-[#334155] dark:text-[#CBD5E1] cursor-pointer">
                <input
                  type="radio"
                  name="delete-quizzes"
                  checked={!deleteQuizzesToo}
                  onChange={() => setDeleteQuizzesToo(false)}
                  className="mt-1"
                />
                <span>{t.library.keepQuizzesOption}</span>
              </label>
              <label className="flex items-start gap-2.5 text-sm text-[#334155] dark:text-[#CBD5E1] cursor-pointer">
                <input
                  type="radio"
                  name="delete-quizzes"
                  checked={deleteQuizzesToo}
                  onChange={() => setDeleteQuizzesToo(true)}
                  className="mt-1"
                />
                <span>{t.library.deleteQuizzesOption}</span>
              </label>
            </fieldset>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  const id = deleteTarget.id;
                  setDeleteTarget(null);
                  await onDeleteDocument(id, deleteQuizzesToo);
                }}
              >
                {t.common.delete}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
};
