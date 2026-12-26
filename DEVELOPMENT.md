# PDF Quizzer — Development Notes

## Architecture Decisions
- **Zero-Cost Local-First SPA**: Pure client-side React + TypeScript + Vite + Tailwind CSS v4. No mandatory accounts, no cloud database, no backend AI proxy, no developer-owned API keys.
- **Persistent Storage**: Dexie.js over IndexedDB (`src/db/database.ts`, `src/db/repository.ts`) separating metadata, PDF binary blobs, extracted page text, chapters, quizzes, questions, attempts, bookmarks, and settings.
- **PDF Engine**: `pdfjs-dist` with local bundled worker for rendering & text extraction (`src/services/pdf/pdfService.ts`), outline + heuristic heading detection for English & Persian (`src/services/pdf/chapterDetector.ts`), optional lazy-loaded `tesseract.js` OCR (`src/services/pdf/ocrService.ts`).
- **AI Provider Abstraction**: Extensible `AIProvider` interface (`src/services/ai/provider.ts`) with OpenRouter implementation (`src/services/ai/openrouter.ts`). API keys stay in memory by default with explicit opt-in localStorage persistence and secret redaction.
- **Prompt Injection Defense**: Extracted document text is strictly delimited inside `<untrusted_document_content>` with closing-tag neutralization and explicit system instructions treating content as passive data.
- **Safe Rendering**: No `dangerouslySetInnerHTML` anywhere; `BidiText` safely renders mixed Persian/English prose and inline `$...$` equations using React elements and `<bdi dir="ltr">`.
- **i18n & RTL**: Complete English (`en`) and Persian (`fa`) dictionaries, logical CSS properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`), dynamic `dir="rtl"` / `lang="fa"`, Persian/English/Auto numeral modes, and Jalali calendar formatting via `Intl.DateTimeFormat`.
- **PWA**: `vite-plugin-pwa` with Workbox precaching, PNG icons (`192`, `512`, maskable `512`, `180` Apple touch icon), in-app `PWAInstallButton`, and offline banner.

## Completed Phases
1. Foundation (design system, dual themes, RTL, i18n, responsive layout shell)
2. Local data architecture (Dexie schema v1, repository layer, backup export/import)
3. PDF engine (validation, extraction, chapter detection, reader, optional OCR, sample PDF generator)
4. AI integration (OpenRouter provider, key vault, free-model discovery, quiz generator pipeline, validation)
5. Quiz engine (all 8 question types, Practice/Exam/Revision modes, timer, checkpoints, grading, source citations)
6. Learning analytics & Revision center (Recharts visualizations, weak-topic detection, bookmark/mistake review)
7. PWA & offline support (manifest, service worker, icons, install prompt, offline notice)

## Known Limitations
- Local WebGPU/WebLLM inference weights are not bundled in this build to keep bundle size fast and lightweight. The Local AI tab detects WebGPU honestly and never fakes local inference with cloud requests.
- First-time OCR requires downloading the selected Tesseract.js language pack (~5–15 MB).
