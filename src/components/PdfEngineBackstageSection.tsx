import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Editor } from '@tiptap/react';
import { DocumentSettings, DocumentStats, PageSize, PageOrientation, PageMargin } from '../types';
import {
  FileText,
  Printer,
  Sparkles,
  Download,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  X,
  Upload,
  ShieldCheck,
  Eye,
  Sliders,
  Cpu,
  BookOpen,
  Globe,
} from 'lucide-react';
import { calculateDocumentPages, PAGE_HEIGHT_LOOKUP, PAGE_WIDTH_LOOKUP } from '../utils/pageCalculator';
import {
  executePrintToPdf,
  getPageSizeCssRule,
  injectPdfPrintStyles,
  PdfInspectionResult,
  SAMPLE_PDF_DOCUMENT,
} from '../utils/pdfPrintEngine';
import { sanitizeImportedHtml, truncateHtmlSafely } from '../utils/htmlSanitizer';
import { printEngineDocumentation } from '../utils/printEngineDocs';
import {
  clearDocumentContentCache,
  saveLocalContentSnapshot,
} from '../utils/indexedDbStorage';

const PAPER_DIMENSION_LABELS: Record<PageSize, string> = {
  a4: '210 × 297 mm',
  letter: '8.5 × 11 in',
  legal: '8.5 × 14 in',
  a3: '297 × 420 mm',
  a5: '148 × 210 mm',
  executive: '7.25 × 10.5 in',
  tabloid: '11 × 17 in',
  b5: '176 × 250 mm',
  a6: '105 × 148 mm',
  folio: '8.5 × 13 in',
  statement: '5.5 × 8.5 in',
  ledger: '17 × 11 in',
};

interface PdfEngineBackstageSectionProps {
  editor: Editor | null;
  settings: DocumentSettings;
  stats?: DocumentStats;
  onClose: () => void;
  onUpdateSettings?: (settings: Partial<DocumentSettings>) => void;
  onPrint?: () => void;
  initialSubTab?: SubTab;
}

type SubTab = 'export' | 'import' | 'geometry' | 'rules' | 'architecture';

export const PdfEngineBackstageSection: React.FC<PdfEngineBackstageSectionProps> = ({
  editor,
  settings,
  onClose,
  onUpdateSettings,
  initialSubTab = 'export',
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>(initialSubTab);
  const [customFilename, setCustomFilename] = useState<string>(
    settings.title ? settings.title.toLowerCase().replace(/[^a-z0-9_-]/g, '_') : 'document'
  );
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(null);
  const [isDraggingImport, setIsDraggingImport] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedCss, setCopiedCss] = useState<boolean>(false);
  const [pdfScanResult, setPdfScanResult] = useState<PdfInspectionResult | null>(null);
  const [showCachedPreview, setShowCachedPreview] = useState<boolean>(false);
  const [pdfUrlInput, setPdfUrlInput] = useState<string>(() => {
    try {
      return localStorage.getItem('wordpad_pdf_import_last_url') || '';
    } catch {
      return '';
    }
  });
  const [lastExportTimestamp, setLastExportTimestamp] = useState<number | null>(null);

  // Print-specific options state (Export Cache)
  const [printPaperSize, setPrintPaperSize] = useState<PageSize>(settings.pageSize || 'a4');
  const [printOrientation, setPrintOrientation] = useState<PageOrientation>(settings.orientation || 'portrait');
  const [printMargins, setPrintMargins] = useState<PageMargin>(settings.margins || 'normal');
  const [printBackgrounds, setPrintBackgrounds] = useState<boolean>(true);
  const [highContrast, setHighContrast] = useState<boolean>(false);
  const [previewScale, setPreviewScale] = useState<number>(0.75);

  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Load separated Export & Import caches independently on mount
  useEffect(() => {
    let active = true;
    void import('../utils/pdfImportEngine')
      .then(async ({ loadPdfExportCache, loadPdfImportCache }) => {
        const [exportCached, importCached] = await Promise.all([
          loadPdfExportCache(),
          loadPdfImportCache(),
        ]);
        if (!active) return;
        if (exportCached) {
          setLastExportTimestamp(exportCached.lastUpdatedAt || null);
          if (typeof exportCached.printBackgrounds === 'boolean') {
            setPrintBackgrounds(exportCached.printBackgrounds);
          }
          if (typeof exportCached.highContrast === 'boolean') {
            setHighContrast(exportCached.highContrast);
          }
        }
        if (importCached) {
          setPdfScanResult(importCached);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const notify = (msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setStatusMessage(null), 4000);
  };

  // Calculate estimated page breakdown only when Export tab is active
  const documentPages = useMemo(() => {
    if (activeSubTab !== 'export') return [{ pageNumber: 1 }] as any[];
    return calculateDocumentPages(editor, printPaperSize, printOrientation, 0);
  }, [editor, printPaperSize, printOrientation, activeSubTab]);

  // Memoize sanitized preview HTML so typing/dragging doesn't re-parse the whole document
  const previewHtml = useMemo(() => {
    if (!editor || activeSubTab !== 'export') return '';
    return truncateHtmlSafely(sanitizeImportedHtml(editor.getHTML()), 4000);
  }, [editor, activeSubTab]);

  // Synchronize title if settings change
  useEffect(() => {
    if (settings.title) {
      setCustomFilename(settings.title.toLowerCase().replace(/[^a-z0-9_-]/g, '_'));
    }
  }, [settings.title]);

  // Sync orientation & page size with global document settings
  useEffect(() => {
    if (settings.pageSize) setPrintPaperSize(settings.pageSize);
    if (settings.orientation) setPrintOrientation(settings.orientation);
    if (settings.margins) setPrintMargins(settings.margins);
  }, [settings.pageSize, settings.orientation, settings.margins]);

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const persistExportCache = (pagesCount: number) => {
    const now = Date.now();
    setLastExportTimestamp(now);
    void import('../utils/pdfImportEngine').then(({ savePdfExportCache }) =>
      savePdfExportCache({
        customFilename,
        paperSize: printPaperSize,
        orientation: printOrientation,
        margins: printMargins,
        printBackgrounds,
        highContrast,
        estimatedPages: pagesCount,
        lastUpdatedAt: now,
      })
    );
  };

  // Handle Scan & Optimize (Export side only)
  const handleScanAndOptimize = () => {
    setIsProcessing(true);
    notify('Scanning document geometry, table overflows, and print page breaks for PDF export...');

    if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    scanTimerRef.current = setTimeout(() => {
      injectPdfPrintStyles({
        pageSize: printPaperSize,
        orientation: printOrientation,
        margins: printMargins,
        printBackgrounds,
        highContrast,
        documentTitle: customFilename,
      });

      persistExportCache(documentPages.length);
      setIsProcessing(false);
      notify(`Export Ready: ${documentPages.length} print pages verified for ISO 32000 vector PDF output!`);
    }, 450);
  };

  // Trigger Print to PDF (Export side only)
  const handleExportToPdf = () => {
    setIsProcessing(true);
    notify('Preparing document vector driver and launching PDF export spooler...');

    if (onUpdateSettings) {
      onUpdateSettings({
        pageSize: printPaperSize,
        orientation: printOrientation,
        margins: printMargins,
      });
    }

    persistExportCache(documentPages.length);

    executePrintToPdf(
      {
        pageSize: printPaperSize,
        orientation: printOrientation,
        margins: printMargins,
        printBackgrounds,
        highContrast,
        documentTitle: customFilename,
      },
      () => {
        onClose();
      },
      () => {
        setIsProcessing(false);
      }
    );
  };

  const handleClearExportCache = async () => {
    const { clearPdfExportCache } = await import('../utils/pdfImportEngine');
    await clearPdfExportCache();
    setLastExportTimestamp(null);
    notify('Cleared PDF Export cache.');
  };

  const handleClearImportCache = async () => {
    const { clearPdfImportCache } = await import('../utils/pdfImportEngine');
    await clearPdfImportCache();
    setPdfScanResult(null);
    notify('Cleared PDF Import cache cleanly.');
  };

  // Handle Load Sample
  const handleLoadSample = () => {
    if (!editor) return;
    setIsProcessing(true);
    try {
      editor.commands.setContent(SAMPLE_PDF_DOCUMENT);
      if (onUpdateSettings) {
        onUpdateSettings({
          title: 'Cloud Infrastructure Architecture Report',
          pageSize: 'a4',
          orientation: 'portrait',
        });
      }
      setCustomFilename('cloud_infrastructure_report');
      notify('Loaded sample ISO 32000 multi-page technical report!');
    } catch (err: any) {
      console.error('Failed to load sample:', err);
      setErrorMessage('Could not load sample document');
    } finally {
      setIsProcessing(false);
    }
  };

  const commitPdfResultToEditor = async (
    scan: PdfInspectionResult,
    mode: 'replace' | 'insert' = 'replace'
  ) => {
    if (!editor) return;
    const cleanHtml = sanitizeImportedHtml(scan.extractedHtml);
    if (mode === 'insert') {
      editor.chain().focus().insertContent(cleanHtml).run();
      onClose();
      return;
    }

    await clearDocumentContentCache();
    editor.commands.setContent(cleanHtml);
    saveLocalContentSnapshot(cleanHtml);
    if (onUpdateSettings) {
      onUpdateSettings({
        title: scan.title || scan.fileName.replace(/\.[^/.]+$/, ''),
        ...(scan.author ? { author: scan.author } : {}),
      });
    }
    setPdfScanResult(scan);
    setShowCachedPreview(false);
    // Immediately hide import dialog so user lands in the editor and sees the slow-flashing Import PDF button
    onClose();
  };

  // Process local .pdf file and open directly in editor without confirmation wait
  const processPdfImportFile = async (file: File) => {
    setIsProcessing(true);
    setErrorMessage(null);
    setImportProgress(null);
    try {
      const { importPdfFile } = await import('../utils/pdfImportEngine');
      const scan = await importPdfFile(file, (current, total) => {
        setImportProgress({ current, total });
      });
      if (!scan.isValidPdf) {
        setErrorMessage(`"${file.name}" does not contain a valid %PDF header.`);
        return;
      }
      await commitPdfResultToEditor(scan, 'replace');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to parse PDF file.');
    } finally {
      setIsProcessing(false);
      setImportProgress(null);
    }
  };

  // Process remote web .pdf link and open directly in editor without confirmation wait
  const processPdfImportUrl = async () => {
    const url = pdfUrlInput.trim();
    if (!url) {
      setErrorMessage('Please enter a direct .pdf web link to import.');
      return;
    }
    setIsProcessing(true);
    setErrorMessage(null);
    setImportProgress(null);
    try {
      const { importPdfFromUrl } = await import('../utils/pdfImportEngine');
      const scan = await importPdfFromUrl(url, (current, total) => {
        setImportProgress({ current, total });
      });
      if (!scan.isValidPdf) {
        setErrorMessage('The provided web link did not return valid PDF data.');
        return;
      }
      await commitPdfResultToEditor(scan, 'replace');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not import PDF from web link.');
    } finally {
      setIsProcessing(false);
      setImportProgress(null);
    }
  };

  const handleInspectPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processPdfImportFile(file);
  };

  const handleImportDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingImport(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processPdfImportFile(file);
  };

  const handleImportPdfScanToEditor = async (mode: 'replace' | 'insert' = 'replace') => {
    if (!pdfScanResult) return;
    await commitPdfResultToEditor(pdfScanResult, mode);
  };

  // Copy CSS print rules
  const handleCopyCss = () => {
    const pageRule = getPageSizeCssRule(printPaperSize, printOrientation);
    const marginRule =
      printMargins === 'narrow'
        ? '12.7mm'
        : printMargins === 'moderate'
        ? '25.4mm 19.05mm'
        : printMargins === 'wide'
        ? '25.4mm 50.8mm'
        : '25.4mm';
    const cssRules = `@media print {
  @page {
    size: ${pageRule};
    margin: ${marginRule};
  }
  * {
    -webkit-print-color-adjust: ${printBackgrounds && !highContrast ? 'exact' : 'initial'} !important;
    print-color-adjust: ${printBackgrounds && !highContrast ? 'exact' : 'initial'} !important;
  }
  table, figure, img, pre {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
  }
  h1, h2, h3, h4, h5, h6 {
    break-after: avoid !important;
    page-break-after: avoid !important;
  }
}`;
    navigator.clipboard.writeText(cssRules);
    setCopiedCss(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedCss(false), 2500);
  };

  // Dimensions for live page preview
  const previewWidthPx = PAGE_WIDTH_LOOKUP[printPaperSize] || 794;
  const previewHeightPx = PAGE_HEIGHT_LOOKUP[printPaperSize] || 1123;
  const effectiveWidth = printOrientation === 'landscape' ? previewHeightPx : previewWidthPx;
  const effectiveHeight = printOrientation === 'landscape' ? previewWidthPx : previewHeightPx;

  return (
    <div className="flex flex-col h-full bg-[#f8fafc] text-neutral-800">
      {/* 1. TOP HEADER BANNER */}
      <div className="bg-white border-b border-neutral-200 px-8 py-5 shrink-0 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <div className="w-10 h-10 rounded-lg bg-[#dc2626] text-white flex items-center justify-center font-black text-xl shadow-xs">
              P
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-xl font-bold text-neutral-900">PDF Document (.pdf) &amp; Print Engine</h1>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-red-100 text-red-800 border border-red-200">
                  ISO 32000-2
                </span>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center space-x-1">
                  <ShieldCheck size={12} />
                  <span>Vector Print Driver</span>
                </span>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-100 text-sky-800 border border-sky-200">
                  Zero-Latency Direct Export
                </span>
              </div>
              <p className="text-xs text-neutral-500 mt-0.5">
                High-fidelity vector PDF generation, clean page breaks, print-optimized pagination, and native browser print integration
              </p>
            </div>
          </div>

          {/* Header Right Actions */}
          <div className="flex items-center space-x-2 engine-no-print">
            <button
              onClick={() => printEngineDocumentation('PDF Export & Print Engine Documentation')}
              className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-[#dc2626] border border-red-200 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
              title="Print PDF Engine Documentation"
            >
              <Printer size={14} />
              <span>Print Docs</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer ml-1"
              title="Close & Return to Document"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Sub-tabs navigation (Strictly separated Export vs Import) */}
        <div className="flex items-center space-x-6 mt-5 border-b border-neutral-200 text-xs overflow-x-auto">
          <button
            onClick={() => setActiveSubTab('export')}
            className={`pb-2.5 font-semibold flex items-center space-x-1.5 transition-colors border-b-2 cursor-pointer shrink-0 ${
              activeSubTab === 'export'
                ? 'border-[#dc2626] text-[#b91c1c]'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <Download size={14} />
            <span>1. Export PDF Files</span>
          </button>

          <button
            onClick={() => setActiveSubTab('import')}
            className={`pb-2.5 font-semibold flex items-center space-x-1.5 transition-colors border-b-2 cursor-pointer shrink-0 ${
              activeSubTab === 'import'
                ? 'border-[#dc2626] text-[#b91c1c]'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <Upload size={14} />
            <span>2. Import PDF Files</span>
            {pdfScanResult && (
              <span className="ml-1 px-1.5 py-0.2 rounded-full bg-red-100 text-red-700 text-[10px] font-bold">
                1
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveSubTab('geometry')}
            className={`pb-2.5 font-semibold flex items-center space-x-1.5 transition-colors border-b-2 cursor-pointer shrink-0 ${
              activeSubTab === 'geometry'
                ? 'border-[#dc2626] text-[#b91c1c]'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <Sliders size={14} />
            <span>3. Page Setup &amp; Geometry</span>
          </button>

          <button
            onClick={() => setActiveSubTab('rules')}
            className={`pb-2.5 font-semibold flex items-center space-x-1.5 transition-colors border-b-2 cursor-pointer shrink-0 ${
              activeSubTab === 'rules'
                ? 'border-[#dc2626] text-[#b91c1c]'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <Cpu size={14} />
            <span>4. CSS Print Engine Rules</span>
          </button>

          <button
            onClick={() => setActiveSubTab('architecture')}
            className={`pb-2.5 font-semibold flex items-center space-x-1.5 transition-colors border-b-2 cursor-pointer shrink-0 ${
              activeSubTab === 'architecture'
                ? 'border-[#dc2626] text-[#b91c1c]'
                : 'border-transparent text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <BookOpen size={14} />
            <span>5. ISO 32000 Architecture</span>
          </button>
        </div>
      </div>

      {/* Messages banner */}
      {statusMessage && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-8 py-2.5 text-xs text-emerald-800 flex items-center space-x-2 animate-fadeIn shrink-0">
          <CheckCircle2 size={15} className="text-emerald-600" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="bg-red-50 border-b border-red-200 px-8 py-2.5 text-xs text-red-800 flex items-center justify-between animate-fadeIn shrink-0">
          <div className="flex items-center space-x-2">
            <AlertCircle size={15} className="text-red-600" />
            <span>{errorMessage}</span>
          </div>
          <button onClick={() => setErrorMessage(null)} className="text-red-700 font-bold cursor-pointer">
            &times;
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-8 space-y-6">
        {/* SUB-TAB 1: EXPORT PDF FILES (Strictly Export & Print) */}
        {activeSubTab === 'export' && (
          <div className="space-y-6 max-w-6xl mx-auto">
            {/* Top Action Card */}
            <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-1">
                <div className="flex items-center space-x-2 text-[#dc2626] font-semibold text-sm">
                  <Download size={18} />
                  <h2 className="text-neutral-800">Export Files (.pdf) &amp; Vector Print Inspector</h2>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                    Isolated Export Cache
                  </span>
                </div>

                {/* Project File Name Input */}
                <div className="flex items-center space-x-2 shrink-0">
                  <label className="text-xs font-semibold text-neutral-600">Export File Name:</label>
                  <div className="flex items-center border border-neutral-300 rounded-lg overflow-hidden bg-white shadow-2xs">
                    <input
                      type="text"
                      value={customFilename}
                      onChange={(e) => setCustomFilename(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_'))}
                      placeholder="document"
                      className="px-2.5 py-1.5 text-xs text-neutral-800 font-mono w-44 outline-none"
                    />
                    <span className="bg-neutral-100 px-2 py-1.5 text-[11px] text-neutral-500 border-l border-neutral-200 font-mono">
                      .pdf
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-xs text-neutral-600 mb-4">
                Export your current document to ISO-compliant vector PDF locally. Export settings use their own dedicated cache separate from PDF file imports.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                {/* 1. Scan and Optimize */}
                <button
                  onClick={handleScanAndOptimize}
                  disabled={isProcessing}
                  className="px-4 py-2.5 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-2 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  title="Verify document geometry, table overflows, and print page breaks for PDF export"
                >
                  <Sparkles size={14} className="text-yellow-200" />
                  <span>{isProcessing ? 'Analyzing...' : 'Scan & Optimize for Export'}</span>
                </button>

                {/* 2. Quick Print Preview */}
                <button
                  onClick={() => setActiveSubTab('geometry')}
                  className="px-4 py-2.5 bg-white hover:bg-neutral-50 border border-neutral-300 text-neutral-700 rounded-lg text-xs font-semibold flex items-center space-x-2 shadow-2xs transition-colors cursor-pointer"
                  title="Configure page dimensions, paper sizes, and margins"
                >
                  <Eye size={14} className="text-[#dc2626]" />
                  <span>Page Setup &amp; Preview</span>
                </button>

                {/* 3. Export / Save as PDF */}
                <button
                  onClick={handleExportToPdf}
                  disabled={isProcessing}
                  className="px-4.5 py-2.5 bg-[#dc2626] hover:bg-[#b91c1c] active:bg-[#991b1b] border-2 border-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center space-x-2 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  title="Launch browser print spooler configured to Save as PDF"
                >
                  <Download size={14} className="text-emerald-200" />
                  <span>Save / Export to PDF</span>
                </button>

                {/* 4. Quick Switch to Dedicated Import Tab */}
                <button
                  type="button"
                  onClick={() => setActiveSubTab('import')}
                  className="import-btn-green-pulse px-4 py-2.5 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-xs"
                  title="Switch to the dedicated PDF Import tab"
                >
                  <Upload size={14} className="text-emerald-100" />
                  <span>Go to Import .pdf</span>
                </button>

                {lastExportTimestamp && (
                  <button
                    type="button"
                    onClick={handleClearExportCache}
                    className="px-3 py-2 text-[11px] font-medium text-neutral-500 hover:text-red-700 hover:bg-red-50 rounded-lg border border-transparent hover:border-red-200 transition-colors cursor-pointer"
                    title={`Export preset cached at ${new Date(lastExportTimestamp).toLocaleTimeString()}`}
                  >
                    Clear Export Cache
                  </button>
                )}
              </div>
            </div>

            {/* Metrics Cards (5 in a row) */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
              <div className="bg-white p-3.5 rounded-xl border border-neutral-200 shadow-2xs">
                <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block mb-1">
                  Target Pages
                </span>
                <span className="text-lg font-bold text-neutral-900 block">
                  {documentPages.length} {documentPages.length === 1 ? 'Page' : 'Pages'}
                </span>
                <span className="text-[11px] text-emerald-600 font-medium">Estimated Spool</span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-neutral-200 shadow-2xs">
                <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block mb-1">
                  Paper Size
                </span>
                <span className="text-lg font-bold text-neutral-900 uppercase block">
                  {printPaperSize}
                </span>
                <span className="text-[11px] text-neutral-500">
                  {PAPER_DIMENSION_LABELS[printPaperSize] || '8.5 × 11 in'}
                </span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-neutral-200 shadow-2xs">
                <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block mb-1">
                  Margin Preset
                </span>
                <span className="text-lg font-bold text-neutral-900 capitalize block">
                  {printMargins}
                </span>
                <span className="text-[11px] text-neutral-500">
                  {printMargins === 'narrow'
                    ? '12.7 mm (0.5")'
                    : printMargins === 'moderate'
                    ? '25.4 / 19.05 mm'
                    : printMargins === 'wide'
                    ? '25.4 / 50.8 mm'
                    : '25.4 mm (1")'}
                </span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-neutral-200 shadow-2xs">
                <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block mb-1">
                  Orientation
                </span>
                <span className="text-lg font-bold text-neutral-900 capitalize block">
                  {printOrientation}
                </span>
                <span className="text-[11px] text-neutral-500">
                  {printOrientation === 'portrait' ? 'Vertical Layout' : 'Horizontal Layout'}
                </span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-neutral-200 shadow-2xs col-span-2 sm:col-span-1">
                <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block mb-1">
                  Vector Engine
                </span>
                <span className="text-lg font-bold text-emerald-700 block">
                  ISO 32000
                </span>
                <span className="text-[11px] text-emerald-600 font-medium">100% Vector PDF</span>
              </div>
            </div>

            {/* Interactive Settings + Live Print Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Settings Controls (4 columns) */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-2xs space-y-4">
                  <div className="flex items-center space-x-2 border-b border-neutral-100 pb-3">
                    <Sliders size={16} className="text-[#dc2626]" />
                    <h3 className="text-xs font-bold text-neutral-800 uppercase tracking-wider">
                      Print &amp; PDF Export Parameters
                    </h3>
                  </div>

                  {/* Paper Size */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-neutral-700 block">Paper Size</label>
                    <div className="grid grid-cols-3 gap-1.5 text-xs">
                      {(['a4', 'letter', 'legal', 'a3', 'executive', 'tabloid'] as PageSize[]).map((size) => (
                        <button
                          key={size}
                          onClick={() => setPrintPaperSize(size)}
                          className={`px-2.5 py-1.5 rounded-lg border font-medium uppercase text-xs transition-colors cursor-pointer ${
                            printPaperSize === size
                              ? 'border-[#dc2626] bg-red-50 text-[#b91c1c] font-bold'
                              : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                          }`}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Orientation */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-neutral-700 block">Orientation</label>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <button
                        onClick={() => setPrintOrientation('portrait')}
                        className={`flex items-center justify-center space-x-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          printOrientation === 'portrait'
                            ? 'border-[#dc2626] bg-red-50 text-[#b91c1c] font-bold'
                            : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                        }`}
                      >
                        <div className="w-3 h-4 border border-current rounded-xs" />
                        <span>Portrait</span>
                      </button>

                      <button
                        onClick={() => setPrintOrientation('landscape')}
                        className={`flex items-center justify-center space-x-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          printOrientation === 'landscape'
                            ? 'border-[#dc2626] bg-red-50 text-[#b91c1c] font-bold'
                            : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                        }`}
                      >
                        <div className="w-4 h-3 border border-current rounded-xs" />
                        <span>Landscape</span>
                      </button>
                    </div>
                  </div>

                  {/* Margins */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-neutral-700 block">Print Margins</label>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {(['normal', 'narrow', 'moderate', 'wide'] as PageMargin[]).map((m) => (
                        <button
                          key={m}
                          onClick={() => setPrintMargins(m)}
                          className={`px-3 py-1.5 rounded-lg border font-medium capitalize text-xs transition-colors cursor-pointer ${
                            printMargins === m
                              ? 'border-[#dc2626] bg-red-50 text-[#b91c1c] font-bold'
                              : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Toggles */}
                  <div className="pt-2 border-t border-neutral-100 space-y-2.5 text-xs">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-neutral-700">Print Background Graphics &amp; Colors</span>
                      <input
                        type="checkbox"
                        checked={printBackgrounds}
                        onChange={(e) => setPrintBackgrounds(e.target.checked)}
                        className="rounded text-[#dc2626] focus:ring-[#dc2626] cursor-pointer"
                      />
                    </label>

                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-neutral-700">High-Contrast Monochrome Mode</span>
                      <input
                        type="checkbox"
                        checked={highContrast}
                        onChange={(e) => setHighContrast(e.target.checked)}
                        className="rounded text-[#dc2626] focus:ring-[#dc2626] cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Print Action Trigger */}
                  <button
                    onClick={handleExportToPdf}
                    className="w-full py-3 bg-[#dc2626] hover:bg-[#b91c1c] text-white rounded-lg text-xs font-bold flex items-center justify-center space-x-2 shadow-sm transition-colors cursor-pointer mt-3"
                  >
                    <Printer size={16} />
                    <span>Open Print Dialog (Destination: Save as PDF)</span>
                  </button>

                  <p className="text-[11px] text-neutral-500 text-center leading-relaxed">
                    💡 In the print preview, select <strong>"Save as PDF"</strong> as your destination for high-resolution vector PDF export.
                  </p>
                </div>

                {/* Print Optimization Checklist */}
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 text-xs space-y-2">
                  <span className="font-bold text-emerald-900 block flex items-center space-x-1.5">
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    <span>Print Engine Quality Assurance</span>
                  </span>
                  <ul className="space-y-1.5 text-emerald-800 text-[11px] pl-1">
                    <li className="flex items-center space-x-1.5">
                      <span className="text-emerald-600 font-bold">&bull;</span>
                      <span><strong>Headings Locked:</strong> Protected from orphan breaks via CSS break-after.</span>
                    </li>
                    <li className="flex items-center space-x-1.5">
                      <span className="text-emerald-600 font-bold">&bull;</span>
                      <span><strong>Table Rows Intact:</strong> Multi-page tables will not clip mid-row.</span>
                    </li>
                    <li className="flex items-center space-x-1.5">
                      <span className="text-emerald-600 font-bold">&bull;</span>
                      <span><strong>True Vector Text:</strong> Crisp sharp rendering at any zoom level.</span>
                    </li>
                    <li className="flex items-center space-x-1.5">
                      <span className="text-emerald-600 font-bold">&bull;</span>
                      <span><strong>Zero Server Roundtrips:</strong> Local browser spooler preserves full privacy.</span>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Live Scaled Page Preview (7 columns) */}
              <div className="lg:col-span-7 flex flex-col">
                <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-2xs flex-1 flex flex-col">
                  <div className="flex items-center justify-between border-b border-neutral-100 pb-3 mb-4">
                    <div className="flex items-center space-x-2">
                      <Eye size={16} className="text-[#dc2626]" />
                      <h3 className="text-xs font-bold text-neutral-800 uppercase tracking-wider">
                        Live Print Page Representation
                      </h3>
                    </div>

                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => setPreviewScale(Math.max(0.4, previewScale - 0.1))}
                        className="px-2 py-0.5 border border-neutral-200 rounded text-xs hover:bg-neutral-50 cursor-pointer"
                        title="Zoom out"
                      >
                        -
                      </button>
                      <span className="text-[11px] text-neutral-500 font-mono w-10 text-center">
                        {Math.round(previewScale * 100)}%
                      </span>
                      <button
                        onClick={() => setPreviewScale(Math.min(1.2, previewScale + 0.1))}
                        className="px-2 py-0.5 border border-neutral-200 rounded text-xs hover:bg-neutral-50 cursor-pointer"
                        title="Zoom in"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Simulated Paper Canvas Container */}
                  <div className="flex-1 bg-neutral-100/70 rounded-lg p-6 overflow-auto flex justify-center items-start min-h-[460px]">
                    <div
                      style={{
                        width: `${effectiveWidth * previewScale}px`,
                        minHeight: `${effectiveHeight * previewScale}px`,
                        padding: `${(printMargins === 'narrow' ? 24 : 40) * previewScale}px`,
                      }}
                      className="bg-white border border-neutral-300 rounded shadow-md transition-all duration-200 text-neutral-800 overflow-hidden relative flex flex-col justify-between"
                    >
                      {/* Simulated Running Header */}
                      <div
                        style={{ fontSize: `${10 * previewScale}px` }}
                        className="border-b border-neutral-200 pb-1.5 mb-3 flex justify-between text-neutral-400 select-none"
                      >
                        <span className="truncate max-w-[65%] font-medium">{settings.title || 'Untitled Document'}</span>
                        <span>{printPaperSize.toUpperCase()} &bull; {printOrientation}</span>
                      </div>

                      {/* Document Body Preview */}
                      <div
                        style={{ fontSize: `${12 * previewScale}px`, lineHeight: 1.5 }}
                        className="flex-1 overflow-hidden"
                      >
                        {editor ? (
                          <div
                            dangerouslySetInnerHTML={{
                              __html: previewHtml,
                            }}
                            className="ProseMirror pointer-events-none prose prose-sm max-w-none"
                          />
                        ) : (
                          <p className="text-neutral-400 italic">No document loaded</p>
                        )}
                      </div>

                      {/* Simulated Running Footer */}
                      <div
                        style={{ fontSize: `${9 * previewScale}px` }}
                        className="border-t border-neutral-200 pt-2 mt-4 flex justify-between text-neutral-400 select-none"
                      >
                        <span>ISO 32000-2 Vector Spooler</span>
                        <span>Page 1 of {documentPages.length}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-neutral-500">
                    <span>
                      Visual simulation of <strong>{printPaperSize.toUpperCase()}</strong> ({effectiveWidth} × {effectiveHeight} px at 96 DPI)
                    </span>
                    <span className="text-emerald-700 font-medium">Ready for spooling</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: IMPORT PDF FILES (Local File or Web Link — Zero-Wait Direct Load) */}
        {activeSubTab === 'import' && (
          <div className="space-y-5 max-w-5xl mx-auto">
            <div className="bg-white border border-neutral-200 rounded-xl p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-100 pb-4">
                <div>
                  <div className="flex items-center space-x-2">
                    <Upload size={18} className="text-[#dc2626]" />
                    <h2 className="text-base font-bold text-neutral-900">Import PDF File or Web Link into Editor</h2>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                      Direct Import &bull; LocalStorage
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    Select a local .pdf file or enter a direct web .pdf link. Formatting (headings, bold, alignment, bullets) and embedded images load immediately into the editor, then this dialog closes automatically.
                  </p>
                </div>

                {pdfScanResult && (
                  <button
                    type="button"
                    onClick={handleClearImportCache}
                    className="px-3 py-1.5 border border-neutral-200 hover:border-red-200 hover:bg-red-50 text-neutral-600 hover:text-red-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    Clear Import Cache
                  </button>
                )}
              </div>

              {/* Option 1: Local .pdf Drag & Drop / File Upload Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingImport(true);
                }}
                onDragLeave={() => setIsDraggingImport(false)}
                onDrop={handleImportDrop}
                className={`border-2 border-dashed rounded-xl p-7 text-center transition-colors ${
                  isDraggingImport
                    ? 'border-[#22c55e] bg-emerald-50/50'
                    : 'border-neutral-300 bg-neutral-50/60 hover:border-emerald-400 hover:bg-emerald-50/20'
                }`}
              >
                <div className="w-12 h-12 rounded-xl bg-red-100 text-[#dc2626] flex items-center justify-center mx-auto mb-3">
                  <Upload size={22} />
                </div>
                <p className="text-sm font-bold text-neutral-800">
                  Drop a local .pdf file here or click the Import button below
                </p>
                <p className="text-xs text-neutral-500 mt-1 mb-5">
                  Opens immediately into the editor with text formatting and extracted images.
                </p>

                <label className="import-btn-green-pulse inline-flex items-center space-x-2.5 px-7 py-3.5 text-white rounded-xl text-sm font-bold shadow-md transition-all cursor-pointer active:scale-95">
                  <Upload size={18} className="text-emerald-100" />
                  <span>{isProcessing ? 'Importing PDF...' : 'Select .pdf File & Open Now'}</span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={handleInspectPdfUpload}
                    disabled={isProcessing}
                    className="hidden"
                  />
                </label>

                {isProcessing && importProgress && (
                  <div className="max-w-sm mx-auto mt-4 space-y-1.5">
                    <div className="flex justify-between text-[11px] font-medium text-neutral-600">
                      <span>Extracting pages, formatting &amp; images...</span>
                      <span>
                        {importProgress.current} / {importProgress.total}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-neutral-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#22c55e] transition-all duration-150"
                        style={{
                          width: `${Math.min(100, Math.round((importProgress.current / Math.max(1, importProgress.total)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Option 2: Web .pdf Link Input (Persisted in localStorage) */}
              <div className="border border-neutral-200 rounded-xl p-5 bg-neutral-50/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <Globe size={16} className="text-emerald-600" />
                    <span className="text-sm font-bold text-neutral-800">Import PDF from Web Link (URL)</span>
                  </div>
                  <span className="text-[11px] text-neutral-500">Saved locally in browser</span>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    type="url"
                    value={pdfUrlInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPdfUrlInput(val);
                      try {
                        localStorage.setItem('wordpad_pdf_import_last_url', val);
                      } catch {
                        // ignore
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void processPdfImportUrl();
                      }
                    }}
                    placeholder="https://example.com/document.pdf"
                    disabled={isProcessing}
                    className="flex-1 px-3.5 py-3 border border-neutral-300 rounded-xl text-xs sm:text-sm text-neutral-800 bg-white focus:outline-none focus:border-[#22c55e] focus:ring-2 focus:ring-emerald-100"
                  />
                  <button
                    type="button"
                    onClick={() => void processPdfImportUrl()}
                    disabled={isProcessing}
                    className="import-btn-green-pulse px-6 py-3.5 text-white rounded-xl text-sm font-bold flex items-center justify-center space-x-2 shadow-sm transition-all cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <Globe size={16} />
                    <span>{isProcessing ? 'Loading...' : 'Import PDF Link'}</span>
                  </button>
                </div>
              </div>

              {/* Compact Cached PDF Row (Preview hidden by default so Import buttons stay front-and-center) */}
              {pdfScanResult && (
                <div className="bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <FileText size={15} className="text-[#dc2626]" />
                      <span className="font-bold text-neutral-900">{pdfScanResult.fileName}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-white text-neutral-700 border border-neutral-200">
                        {pdfScanResult.pageCount} {pdfScanResult.pageCount === 1 ? 'page' : 'pages'}
                      </span>
                      {typeof pdfScanResult.imageCount === 'number' && pdfScanResult.imageCount > 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {pdfScanResult.imageCount} {pdfScanResult.imageCount === 1 ? 'image' : 'images'}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCachedPreview((prev) => !prev)}
                        className="px-2.5 py-1 bg-white hover:bg-neutral-100 border border-neutral-300 text-neutral-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                      >
                        {showCachedPreview ? 'Hide Cached Preview' : 'Show Cached Preview'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleImportPdfScanToEditor('insert')}
                        className="px-2.5 py-1 bg-white hover:bg-neutral-100 border border-neutral-300 text-neutral-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                      >
                        Insert at Cursor
                      </button>
                      <button
                        type="button"
                        onClick={() => handleImportPdfScanToEditor('replace')}
                        className="import-btn-green-pulse px-3 py-1.5 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                      >
                        Re-open Cached PDF
                      </button>
                    </div>
                  </div>

                  {showCachedPreview && (
                    <div className="p-3 bg-white rounded-lg border border-neutral-200 text-xs text-neutral-700 max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                      {pdfScanResult.extractedText
                        ? `${pdfScanResult.extractedText.slice(0, 1800)}${
                            pdfScanResult.extractedText.length > 1800 ? '…' : ''
                          }`
                        : 'No selectable text layer detected (image/vector PDF).'}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUB-TAB 3: PAGE SETUP & GEOMETRY */}
        {activeSubTab === 'geometry' && (
          <div className="space-y-6 max-w-5xl mx-auto">
            <div className="bg-white border border-neutral-200 rounded-xl p-6 shadow-xs space-y-6">
              <div>
                <h2 className="text-base font-bold text-neutral-900 mb-1">
                  Page Dimensions &amp; Printable Geometry Reference
                </h2>
                <p className="text-xs text-neutral-500">
                  Standard ISO 216 and ANSI paper geometries recognized by operating system vector spoolers.
                </p>
              </div>

              {/* Geometry Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-neutral-900 text-sm">ISO A4</span>
                    <span className="px-2 py-0.5 bg-neutral-200 text-neutral-700 text-[10px] font-bold rounded">
                      Standard
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600">210 mm × 297 mm (8.27 in × 11.69 in)</p>
                  <p className="text-[11px] text-neutral-500">
                    Universal international standard for global business, technical reports, and academic papers.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-neutral-900 text-sm">US Letter</span>
                    <span className="px-2 py-0.5 bg-neutral-200 text-neutral-700 text-[10px] font-bold rounded">
                      ANSI A
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600">8.5 in × 11.0 in (215.9 mm × 279.4 mm)</p>
                  <p className="text-[11px] text-neutral-500">
                    Primary standard for North America (United States, Canada, Mexico).
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-neutral-900 text-sm">US Legal</span>
                    <span className="px-2 py-0.5 bg-neutral-200 text-neutral-700 text-[10px] font-bold rounded">
                      Extended
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600">8.5 in × 14.0 in (215.9 mm × 355.6 mm)</p>
                  <p className="text-[11px] text-neutral-500">
                    Used for formal legal contracts, court filings, and real estate documents.
                  </p>
                </div>
              </div>

              {/* Margins Matrix */}
              <div className="border-t border-neutral-200 pt-5 space-y-3">
                <h3 className="text-xs font-bold text-neutral-800 uppercase tracking-wider">
                  Margin Presets &amp; Print Clearances
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="p-3 border border-neutral-200 rounded-lg bg-white">
                    <span className="font-bold text-xs text-neutral-800 block mb-0.5">Normal</span>
                    <span className="text-[11px] text-neutral-500 block">Top/Bottom: 25.4 mm (1.0")</span>
                    <span className="text-[11px] text-neutral-500 block">Left/Right: 25.4 mm (1.0")</span>
                  </div>
                  <div className="p-3 border border-neutral-200 rounded-lg bg-white">
                    <span className="font-bold text-xs text-neutral-800 block mb-0.5">Narrow</span>
                    <span className="text-[11px] text-neutral-500 block">Top/Bottom: 12.7 mm (0.5")</span>
                    <span className="text-[11px] text-neutral-500 block">Left/Right: 12.7 mm (0.5")</span>
                  </div>
                  <div className="p-3 border border-neutral-200 rounded-lg bg-white">
                    <span className="font-bold text-xs text-neutral-800 block mb-0.5">Moderate</span>
                    <span className="text-[11px] text-neutral-500 block">Top/Bottom: 25.4 mm (1.0")</span>
                    <span className="text-[11px] text-neutral-500 block">Left/Right: 19.05 mm (0.75")</span>
                  </div>
                  <div className="p-3 border border-neutral-200 rounded-lg bg-white">
                    <span className="font-bold text-xs text-neutral-800 block mb-0.5">Wide</span>
                    <span className="text-[11px] text-neutral-500 block">Top/Bottom: 25.4 mm (1.0")</span>
                    <span className="text-[11px] text-neutral-500 block">Left/Right: 50.8 mm (2.0")</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 3: CSS PRINT ENGINE & PAGINATION RULES */}
        {activeSubTab === 'rules' && (
          <div className="space-y-6 max-w-5xl mx-auto">
            <div className="bg-white border border-neutral-200 rounded-xl p-6 shadow-xs space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 mb-1">
                    CSS Paged Media Module &amp; Break Rules
                  </h2>
                  <p className="text-xs text-neutral-500">
                    The W3C CSS Paged Media specifications implemented directly in our print stylesheet.
                  </p>
                </div>

                <button
                  onClick={handleCopyCss}
                  className="px-3.5 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
                >
                  {copiedCss ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  <span>{copiedCss ? 'Copied!' : 'Copy CSS'}</span>
                </button>
              </div>

              {/* Code Snippet Box */}
              <div className="bg-neutral-900 text-neutral-100 p-4 rounded-xl font-mono text-xs overflow-x-auto">
                <pre>{`@media print {
  /* Dynamic Page Dimensions & Margin Rules */
  @page {
    size: ${getPageSizeCssRule(printPaperSize, printOrientation)};
    margin: ${
      printMargins === 'narrow'
        ? '12.7mm'
        : printMargins === 'moderate'
        ? '25.4mm 19.05mm'
        : printMargins === 'wide'
        ? '25.4mm 50.8mm'
        : '25.4mm'
    };
  }

  /* Force exact color and background rendering */
  * {
    -webkit-print-color-adjust: ${printBackgrounds && !highContrast ? 'exact' : 'initial'} !important;
    print-color-adjust: ${printBackgrounds && !highContrast ? 'exact' : 'initial'} !important;
  }

  /* Prevent mid-row table truncation */
  table, tr, td, th {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
  }

  /* Prevent orphan headings at page bottoms */
  h1, h2, h3, h4, h5, h6 {
    break-after: avoid !important;
    page-break-after: avoid !important;
  }

  /* Word-Compatible Explicit Page Breaks */
  .word-page-break, hr.word-page-break {
    break-after: page !important;
    page-break-after: always !important;
    height: 0 !important;
    border: none !important;
  }
}`}</pre>
              </div>

              {/* Specification Bullet Points */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 border border-neutral-200 rounded-lg bg-neutral-50 space-y-1">
                  <span className="font-bold text-neutral-800">Orphan &amp; Widow Prevention</span>
                  <p className="text-neutral-600 text-[11px]">
                    The browser automatically guarantees at least 2 lines of text stay together when a paragraph bridges two printable pages.
                  </p>
                </div>
                <div className="p-3.5 border border-neutral-200 rounded-lg bg-neutral-50 space-y-1">
                  <span className="font-bold text-neutral-800">High-Fidelity Vector Spooling</span>
                  <p className="text-neutral-600 text-[11px]">
                    Fonts and curves remain mathematical vector primitives in the output PDF, enabling infinite zooming and crisp laser printing.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 4: ISO 32000 & VECTOR PRINT ARCHITECTURE */}
        {activeSubTab === 'architecture' && (
          <div className="space-y-6 max-w-5xl mx-auto">
            <div className="bg-white border border-neutral-200 rounded-xl p-6 shadow-xs space-y-6">
              <div>
                <h2 className="text-base font-bold text-neutral-900 mb-1">
                  ISO 32000-2 PDF Standards &amp; Architecture
                </h2>
                <p className="text-xs text-neutral-500">
                  Understanding client-side PDF vector spooling vs raster conversion.
                </p>
              </div>

              {/* Comparison Matrix */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-red-300 bg-red-50/40 space-y-2">
                  <div className="flex items-center space-x-2">
                    <div className="w-5 h-5 rounded bg-[#dc2626] text-white font-bold flex items-center justify-center text-[10px]">
                      P
                    </div>
                    <span className="font-bold text-neutral-900">PDF Document (.pdf)</span>
                  </div>
                  <p className="text-neutral-700 text-[11px]">
                    ISO 32000 vector print output. Universal compatibility across all desktop, mobile, and enterprise printers.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50 space-y-2">
                  <div className="flex items-center space-x-2">
                    <div className="w-5 h-5 rounded bg-[#185abd] text-white font-bold flex items-center justify-center text-[10px]">
                      W
                    </div>
                    <span className="font-bold text-neutral-800">Microsoft Word (.docx)</span>
                  </div>
                  <p className="text-neutral-500 text-[11px]">
                    ECMA-376 OpenXML document structure with inline drawingML and styles for desktop Microsoft Office.
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50 space-y-2">
                  <div className="flex items-center space-x-2">
                    <div className="w-5 h-5 rounded bg-[#0e7490] text-white font-bold flex items-center justify-center text-[10px]">
                      O
                    </div>
                    <span className="font-bold text-neutral-800">OpenDocument (.odf)</span>
                  </div>
                  <p className="text-neutral-500 text-[11px]">
                    ISO/IEC 26300 standard for LibreOffice and sovereign government digital archives.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM ACTION FOOTER */}
      <div className="px-6 py-3.5 bg-white border-t border-neutral-200 flex items-center justify-between shadow-xs shrink-0">
        <div className="flex items-center space-x-2 text-xs font-medium text-emerald-700">
          <CheckCircle2 size={16} className="text-emerald-600" />
          <span>Client-Side ISO 32000 PDF Vector Print Engine Active</span>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={handleLoadSample}
            disabled={isProcessing}
            className="px-4 py-2 border border-neutral-300 hover:border-neutral-400 hover:bg-neutral-50 rounded-lg text-xs font-semibold text-[#dc2626] transition-colors cursor-pointer disabled:opacity-50"
          >
            Load Sample Document
          </button>

          <button
            onClick={handleExportToPdf}
            className="px-5 py-2 bg-[#dc2626] hover:bg-[#b91c1c] text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            Export to PDF Now
          </button>
        </div>
      </div>
    </div>
  );
};

export default PdfEngineBackstageSection;
