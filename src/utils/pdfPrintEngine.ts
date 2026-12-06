/**
 * pdfPrintEngine.ts
 * Print-to-PDF Vector Engine Utility.
 * Dynamically configures @page size, orientation, margins, and print-color-adjust
 * to ensure pixel-perfect ISO 32000 compliant vector PDF generation via window.print().
 */

import { PageSize, PageOrientation, PageMargin } from '../types';
import { escapeHtmlText } from './htmlSanitizer';

export interface PdfPrintOptions {
  pageSize?: PageSize;
  orientation?: PageOrientation;
  margins?: PageMargin;
  customMargins?: { top?: number; bottom?: number; left?: number; right?: number };
  printBackgrounds?: boolean;
  highContrast?: boolean;
  printPaperColor?: boolean;
  paperColor?: string;
  isDarkPaper?: boolean;
  useDedicatedSheets?: boolean;
  documentTitle?: string;
  // Smart Table Print Formatting Options
  tablePrintWidth?: '100%' | '90%' | 'auto';
  tableBetterViewGrids?: boolean;
  // Smart Headers & Footers
  printHeadersFooters?: boolean;
  headerLeft?: string;
  headerRight?: string;
  headerCenter?: string;
  footerLeft?: string;
  footerRight?: string;
  footerCenter?: string;
}

export interface PdfInspectionResult {
  fileName: string;
  fileSizeBytes: number;
  pdfVersion: string;
  isValidPdf: boolean;
  pageCount: number;
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
  extractedText: string;
  extractedHtml: string;
  isCompressedOrEncrypted: boolean;
  wordCount?: number;
  imageCount?: number;
  sourceUrl?: string;
  usedPdfJs?: boolean;
  importedAt?: number;
}

const NAMED_PAGE_SIZE_CSS: Partial<Record<PageSize, string>> = {
  a4: 'A4',
  letter: 'letter',
  legal: 'legal',
  a3: 'A3',
  a5: 'A5',
  b5: 'B5',
  a6: 'A6',
};

const DIMENSION_PAGE_SIZE_CSS: Partial<Record<PageSize, [string, string]>> = {
  executive: ['7.25in', '10.5in'],
  tabloid: ['11in', '17in'],
  folio: ['8.5in', '13in'],
  statement: ['5.5in', '8.5in'],
  ledger: ['11in', '17in'], // portrait base; ledger swaps to 17in 11in when landscape or default
};

export function getPageSizeCssRule(
  pageSize: PageSize = 'a4',
  orientation: PageOrientation = 'portrait'
): string {
  const named = NAMED_PAGE_SIZE_CSS[pageSize];
  if (named) {
    return `${named} ${orientation}`;
  }
  const dims = DIMENSION_PAGE_SIZE_CSS[pageSize];
  if (dims) {
    const [shortSide, longSide] = dims;
    // Per CSS Paged Media L3, explicit lengths should not be followed by orientation keywords
    if (pageSize === 'ledger') {
      return orientation === 'portrait' ? `${shortSide} ${longSide}` : `${longSide} ${shortSide}`;
    }
    return orientation === 'landscape' ? `${longSide} ${shortSide}` : `${shortSide} ${longSide}`;
  }
  return `A4 ${orientation}`;
}

const MARGINS_CSS: Record<PageMargin, string> = {
  normal: '25.4mm 25.4mm 25.4mm 25.4mm', // 1 inch Top Right Bottom Left
  narrow: '12.7mm 12.7mm 12.7mm 12.7mm', // 0.5 inch
  moderate: '25.4mm 19.05mm 25.4mm 19.05mm', // 1in top/bottom, 0.75in left/right
  wide: '25.4mm 50.8mm 25.4mm 50.8mm', // 1in top/bottom, 2in left/right
  custom: '20mm 20mm 20mm 20mm',
};

/**
 * Injects or updates a dynamic <style> tag specifically for the print spooler
 */
export function injectPdfPrintStyles(options: PdfPrintOptions = {}): () => void {
  const {
    pageSize = 'a4',
    orientation = 'portrait',
    margins = 'normal',
    customMargins,
    printBackgrounds = true,
    highContrast = false,
    printPaperColor = false,
    paperColor = '#ffffff',
    isDarkPaper = false,
    useDedicatedSheets = false,
    tablePrintWidth = '100%',
  } = options;

  const sizeRule = getPageSizeCssRule(pageSize, orientation);

  let marginRule = MARGINS_CSS[margins] || '25.4mm 25.4mm 25.4mm 25.4mm';
  if (margins === 'custom' && customMargins) {
    const topIn = Math.max(0, Number(customMargins.top ?? 1));
    const rightIn = Math.max(0, Number(customMargins.right ?? 1));
    const bottomIn = Math.max(0, Number(customMargins.bottom ?? 1));
    const leftIn = Math.max(0, Number(customMargins.left ?? 1));
    marginRule = `${topIn}in ${rightIn}in ${bottomIn}in ${leftIn}in`;
  }
  if (useDedicatedSheets) {
    marginRule = '0';
  }

  const styleId = 'dynamic-pdf-print-style-rules';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }

  const applyPaperTint = Boolean(printPaperColor && !highContrast && paperColor);
  const effectivePaperBg = applyPaperTint ? paperColor : '#ffffff';
  const effectivePaperInk = applyPaperTint
    ? isDarkPaper
      ? '#f3f4f6'
      : paperColor.trim().toLowerCase() === '#fbf8ee'
      ? '#2c231c'
      : '#0f172a'
    : '#0f172a';
  const colorAdjustMode = (printBackgrounds || applyPaperTint) && !highContrast ? 'exact' : 'initial';

  const targetTableWidth = tablePrintWidth === '90%' ? '90%' : tablePrintWidth === 'auto' ? 'auto' : '100%';
  const highContrastRules = highContrast
    ? `
      body, .ProseMirror, .tiptap, p, span, div, li, blockquote, code, pre, h1, h2, h3, h4, h5, h6 {
        color: #000000 !important;
        background: #ffffff !important;
        border-color: #000000 !important;
      }
      th {
        background: #f3f4f6 !important;
        color: #000000 !important;
      }
      img, svg {
        filter: grayscale(100%) contrast(1.25) !important;
      }
    `
    : '';

  const darkPaperTypographyRules =
    applyPaperTint && isDarkPaper
      ? `
      .print-page-sheet,
      .print-page-body,
      .print-page-body p,
      .print-page-body li,
      .print-page-body h1,
      .print-page-body h2,
      .print-page-body h3,
      .print-page-body h4,
      .print-page-body h5,
      .print-page-body h6,
      #word-document-page .ProseMirror,
      #word-document-page .ProseMirror h1,
      #word-document-page .ProseMirror h2,
      #word-document-page .ProseMirror h3 {
        color: #f3f4f6 !important;
      }
      .print-page-sheet th,
      .print-page-body th {
        background-color: #374151 !important;
        color: #f9fafb !important;
        border-color: #4b5563 !important;
      }
      .print-page-sheet td,
      .print-page-body td {
        border-color: #4b5563 !important;
        color: #f3f4f6 !important;
      }
      `
      : '';

  styleEl.innerHTML = `
    @media print {
      @page {
        size: ${sizeRule} !important;
        margin: ${marginRule} !important;
      }

      * {
        -webkit-print-color-adjust: ${colorAdjustMode} !important;
        print-color-adjust: ${colorAdjustMode} !important;
      }

      html, body {
        background: ${effectivePaperBg} !important;
        color: ${effectivePaperInk} !important;
      }

      #word-document-page,
      .print-page,
      .sepia-page,
      .dark-page,
      .theme-sepia #word-document-page,
      .theme-fullDark #word-document-page,
      .theme-canvasDark #word-document-page {
        background: ${effectivePaperBg} !important;
        background-color: ${effectivePaperBg} !important;
        color: ${effectivePaperInk} !important;
        box-shadow: none !important;
      }

      .sepia-page .ProseMirror,
      .dark-page .ProseMirror {
        color: ${effectivePaperInk} !important;
        background-color: transparent !important;
      }

      /* Hide rulers, vertical guide lines, toolbar chrome completely */
      #word-sticky-ruler-bar,
      #word-sticky-ruler-bar *,
      .interactive-ruler,
      .interactive-ruler *,
      .no-print,
      .no-print * {
        display: none !important;
        visibility: hidden !important;
        height: 0 !important;
        width: 0 !important;
        border: none !important;
        margin: 0 !important;
        padding: 0 !important;
        overflow: hidden !important;
      }

      /* Protect tables, code blocks, images from midway clipping */
      table, figure, img, pre, .equation-block, .card-block {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }

      /* Headings must stick to following content */
      h1, h2, h3, h4, h5, h6 {
        break-after: avoid !important;
        page-break-after: avoid !important;
      }

      /* Explicit Word Page Breaks */
      .word-page-break, hr.word-page-break {
        break-after: page !important;
        page-break-after: always !important;
        display: block !important;
        height: 0 !important;
        border: none !important;
        margin: 0 !important;
        padding: 0 !important;
      }

      /* Smart Table Print Formatting: Enforces 100% or 90% and removes minimal cell widths */
      .tableWrapper {
        width: 100% !important;
        max-width: 100% !important;
        overflow: visible !important;
        margin: 16px 0 !important;
      }

      .ProseMirror table,
      .tiptap table,
      .tableWrapper table,
      table {
        width: ${targetTableWidth} !important;
        max-width: ${targetTableWidth} !important;
        min-width: ${targetTableWidth} !important;
        margin-left: ${tablePrintWidth === '90%' ? 'auto' : '0'} !important;
        margin-right: ${tablePrintWidth === '90%' ? 'auto' : '0'} !important;
        table-layout: auto !important;
        border-collapse: collapse !important;
        box-sizing: border-box !important;
        border: 1.5px solid #111827 !important;
      }

      /* Clear TipTap col pixel restrictions so cells expand across full width */
      .ProseMirror col,
      .tiptap col,
      .tableWrapper col,
      col {
        width: auto !important;
        min-width: 0 !important;
      }

      .ProseMirror th,
      .ProseMirror td,
      .tiptap th,
      .tiptap td,
      th,
      td {
        min-width: 60px !important;
        box-sizing: border-box !important;
        overflow-wrap: anywhere !important;
        word-break: normal !important;
        white-space: normal !important;
        border: 1px solid #111827 !important;
        padding: 8px 12px !important;
        vertical-align: top !important;
      }

      .ProseMirror th,
      .tiptap th,
      th {
        background-color: #f1f5f9 !important;
        color: #0f172a !important;
        font-weight: 700 !important;
        display: table-cell !important;
      }

      .ProseMirror thead,
      .tiptap thead {
        display: table-header-group !important;
      }

      .ProseMirror tr,
      .tiptap tr {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }

      /* Prevent orphaned headings and sliced blocks in PDF / Print */
      .ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4, .ProseMirror h5, .ProseMirror h6,
      .tiptap h1, .tiptap h2, .tiptap h3, .tiptap h4, .tiptap h5, .tiptap h6,
      h1, h2, h3, h4, h5, h6 {
        break-after: avoid !important;
        page-break-after: avoid !important;
      }

      .ProseMirror img, .tiptap img, img,
      .ProseMirror figure, .tiptap figure, figure,
      .math-block, .tiptap-math-block, .tiptap-table, table {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }

      .tiptap-math-inline, .tiptap-math-block, .katex {
        color: #000000 !important;
        background: transparent !important;
      }

      ul[data-type="taskList"] {
        list-style: none !important;
        padding-left: 4px !important;
      }

      li[data-type="taskItem"] {
        display: flex !important;
        align-items: flex-start !important;
        gap: 6px !important;
      }

      blockquote {
        border-left: 3px solid #334155 !important;
        padding-left: 12px !important;
        margin: 12px 0 !important;
      }

      /* Multi-Page Paginated Print Sheets (Headers, Footers, Page Numbers on every page) */
      ${
        useDedicatedSheets
          ? `
      body.printing-dedicated-sheets #word-canvas-workspace,
      body.printing-dedicated-sheets #word-document-page {
        display: none !important;
        visibility: hidden !important;
        height: 0 !important;
        min-height: 0 !important;
        max-height: 0 !important;
        overflow: hidden !important;
      }

      body.printing-dedicated-sheets #dedicated-print-container {
        display: block !important;
        visibility: visible !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        background: ${effectivePaperBg} !important;
      }
      `
          : `
      #dedicated-print-container {
        display: none !important;
      }
      `
      }

      .print-page-sheet {
        page-break-after: always !important;
        break-after: page !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        display: flex !important;
        flex-direction: column !important;
        justify-content: flex-start !important;
        box-sizing: border-box !important;
        width: 100% !important;
        min-height: 100vh !important;
        height: 100vh !important;
        overflow: hidden !important;
        background: ${effectivePaperBg} !important;
        color: ${effectivePaperInk} !important;
      }

      .print-page-sheet:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }

      .print-page-header {
        display: flex !important;
        justify-content: space-between !important;
        align-items: center !important;
        border-bottom: 1px solid #cbd5e1 !important;
        padding-bottom: 6px !important;
        margin-bottom: 16px !important;
        font-size: 11px !important;
        color: #64748b !important;
        flex-shrink: 0 !important;
      }

      .print-page-body {
        flex: 1 1 auto !important;
        overflow: visible !important;
      }

      .print-page-footer {
        display: flex !important;
        justify-content: space-between !important;
        align-items: center !important;
        border-top: 1px solid #cbd5e1 !important;
        padding-top: 8px !important;
        margin-top: 16px !important;
        font-size: 11px !important;
        color: #64748b !important;
        flex-shrink: 0 !important;
      }

      ${darkPaperTypographyRules}
      ${
        applyPaperTint && isDarkPaper
          ? `
      .print-page-sheet .katex,
      .print-page-sheet .tiptap-math-inline,
      .print-page-sheet .tiptap-math-block {
        color: #f3f4f6 !important;
      }
      .print-page-header,
      .print-page-footer {
        color: #9ca3af !important;
        border-color: #4b5563 !important;
      }
      `
          : ''
      }
      ${highContrastRules}
    }
  `;

  // Return cleanup function
  return () => {
    const el = document.getElementById(styleId);
    if (el) {
      el.remove();
    }
  };
}

/**
 * Triggers the browser's native vector print engine (which provides "Save as PDF")
 * with pre-configured print styles.
 */
export function executePrintToPdf(
  options: PdfPrintOptions = {},
  beforePrint?: () => void,
  afterPrint?: () => void
): void {
  const cleanup = injectPdfPrintStyles(options);
  const originalTitle = document.title;

  if (options.documentTitle && options.documentTitle.trim()) {
    document.title = options.documentTitle.trim();
  }

  if (options.useDedicatedSheets && typeof document !== 'undefined') {
    document.body.classList.add('printing-dedicated-sheets');
  }

  let finished = false;
  const handleFinish = () => {
    if (finished) return;
    finished = true;
    document.title = originalTitle;
    if (options.useDedicatedSheets && typeof document !== 'undefined') {
      document.body.classList.remove('printing-dedicated-sheets');
    }
    if (afterPrint) {
      afterPrint();
    }
    window.setTimeout(cleanup, 1500);
  };

  window.addEventListener('afterprint', handleFinish, { once: true });

  if (beforePrint) {
    beforePrint();
  }

  setTimeout(() => {
    try {
      window.print();
    } catch (err) {
      console.error('Print execution failed:', err);
    } finally {
      // Fallback cleanup in case browser does not fire afterprint (e.g., headless preview)
      window.setTimeout(handleFinish, 800);
    }
  }, 250);
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function readPdfInfoField(rawText: string, fieldName: string): string | undefined {
  const parenRegex = new RegExp(`/${fieldName}\\s*\\(([^)]{1,300})\\)`);
  const m = rawText.match(parenRegex);
  if (m && m[1]) {
    return decodePdfLiteralString(m[1]).trim() || undefined;
  }
  return undefined;
}

/**
 * Lightweight client-side PDF smart inspector & metadata/text scanner.
 * Reads %PDF header, page tree count, Info dictionary metadata, and uncompressed text streams.
 */
export async function inspectPdfFile(file: File): Promise<PdfInspectionResult> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('latin1');
  const rawContent = decoder.decode(bytes);

  const headerMatch = rawContent.match(/%PDF-(\d\.\d)/);
  const isValidPdf = Boolean(headerMatch);
  const pdfVersion = headerMatch ? headerMatch[1] : 'Unknown';

  // Count page objects accurately (exclude /Type /Pages parent nodes)
  const pageMatches = rawContent.match(/\/Type\s*\/Page(?!s)\b/g);
  const pageCount = pageMatches ? pageMatches.length : isValidPdf ? 1 : 0;

  const title = readPdfInfoField(rawContent, 'Title');
  const author = readPdfInfoField(rawContent, 'Author');
  const creator = readPdfInfoField(rawContent, 'Creator');
  const producer = readPdfInfoField(rawContent, 'Producer');
  const isCompressedOrEncrypted =
    /\/Encrypt\b/.test(rawContent) || /\/FlateDecode\b/.test(rawContent);

  // Extract readable text segments from uncompressed Tj/TJ operators when present
  const extractedChunks: string[] = [];
  const textOpRegex = /\(([^()\r\n]{2,300})\)\s*Tj|\[([^\]]{2,600})\]\s*TJ/g;
  let match: RegExpExecArray | null;
  while ((match = textOpRegex.exec(rawContent)) !== null && extractedChunks.length < 400) {
    if (match[1]) {
      const cleaned = decodePdfLiteralString(match[1]).replace(/[^\x20-\x7E\u00A0-\u024F\s]/g, '').trim();
      if (cleaned) extractedChunks.push(cleaned);
    } else if (match[2]) {
      const innerMatches = match[2].match(/\(([^()]{1,200})\)/g);
      if (innerMatches) {
        const joined = innerMatches
          .map((s) => decodePdfLiteralString(s.slice(1, -1)))
          .join('')
          .replace(/[^\x20-\x7E\u00A0-\u024F\s]/g, '')
          .trim();
        if (joined) extractedChunks.push(joined);
      }
    }
  }

  const extractedText = extractedChunks.join(' ').replace(/\s{2,}/g, ' ').trim();
  const cleanFileName = file.name.replace(/\.[^/.]+$/, '');
  const metaTitle = title || cleanFileName;

  const htmlParts: string[] = [
    `<h1>${escapeHtmlText(metaTitle)}</h1>`,
    `<p><strong>PDF Summary:</strong> ${pageCount} ${pageCount === 1 ? 'page' : 'pages'} &bull; ISO 32000 PDF ${escapeHtmlText(pdfVersion)} &bull; ${(file.size / 1024).toFixed(1)} KB</p>`,
  ];
  if (author || creator || producer) {
    const metaDetails = [
      author ? `Author: ${escapeHtmlText(author)}` : '',
      creator ? `Creator: ${escapeHtmlText(creator)}` : '',
      producer ? `Producer: ${escapeHtmlText(producer)}` : '',
    ]
      .filter(Boolean)
      .join(' &bull; ');
    htmlParts.push(`<p><em>${metaDetails}</em></p>`);
  }
  if (extractedText) {
    htmlParts.push(`<p>${escapeHtmlText(extractedText)}</p>`);
  } else {
    htmlParts.push(
      `<blockquote>This PDF uses ${isCompressedOrEncrypted ? 'FlateDecode compression / binary object streams' : 'vector graphics streams'}. Document metadata was imported cleanly without altering binary stream integrity.</blockquote>`
    );
  }

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    pdfVersion,
    isValidPdf,
    pageCount,
    title,
    author,
    creator,
    producer,
    extractedText,
    extractedHtml: htmlParts.join(''),
    isCompressedOrEncrypted,
  };
}

/**
 * Sample pre-compiled document for PDF export demonstration
 */
export const SAMPLE_PDF_DOCUMENT = `
<div style="font-family: 'Segoe UI', -apple-system, Roboto, sans-serif; line-height: 1.6; color: #1e293b;">
  <div style="border-bottom: 3px solid #dc2626; padding-bottom: 12px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-end;">
    <div>
      <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #dc2626; font-weight: 700;">Executive Technical Specification &bull; ISO 32000-2</span>
      <h1 style="font-size: 26px; font-weight: 800; color: #0f172a; margin: 4px 0 0 0;">Global Cloud Infrastructure Architecture Report</h1>
    </div>
    <div style="text-align: right; font-size: 12px; color: #64748b;">
      <div>Ref: EXP-2026-PDF-V1</div>
      <div>Date: September 30, 2026</div>
    </div>
  </div>

  <p style="font-size: 14px; color: #334155; margin-bottom: 16px;">
    This executive technical report details the high-availability vector graphics rendering engine, print-spooled typography, and distributed cloud node benchmarks. Formatted specifically for ISO 32000 high-resolution PDF print production.
  </p>

  <div style="background-color: #fef2f2; border-left: 4px solid #dc2626; padding: 12px 16px; margin: 20px 0; border-radius: 0 6px 6px 0;">
    <strong style="color: #991b1b; font-size: 13px;">ISO 32000-2 Vector Quality Standard:</strong>
    <p style="margin: 4px 0 0 0; font-size: 12px; color: #7f1d1d;">
      All typography, SVG vector curves, and border rules maintain mathematical resolution independence. No lossy rasterization occurs during client-side PDF spooling.
    </p>
  </div>

  <h2 style="font-size: 18px; font-weight: 700; color: #0f172a; margin: 24px 0 12px 0; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">
    1. Operational Metrics & Performance Summary
  </h2>

  <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 12px;">
    <thead>
      <tr style="background-color: #f1f5f9; text-align: left;">
        <th style="border: 1px solid #cbd5e1; padding: 8px 12px; color: #0f172a;">Data Cluster</th>
        <th style="border: 1px solid #cbd5e1; padding: 8px 12px; color: #0f172a;">Latency (P99)</th>
        <th style="border: 1px solid #cbd5e1; padding: 8px 12px; color: #0f172a;">Availability</th>
        <th style="border: 1px solid #cbd5e1; padding: 8px 12px; color: #0f172a;">Vector Fidelity</th>
        <th style="border: 1px solid #cbd5e1; padding: 8px 12px; color: #0f172a;">Compliance</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px; font-weight: 600;">Europe Central (FRA)</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px;">4.2 ms</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px; color: #16a34a; font-weight: 600;">99.998%</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px;">600 DPI Vector</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px;">ISO 32000-2</td>
      </tr>
      <tr style="background-color: #f8fafc;">
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px; font-weight: 600;">US East (IAD)</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px;">3.8 ms</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px; color: #16a34a; font-weight: 600;">99.999%</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px;">1200 DPI Vector</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px;">PDF/A-2b</td>
      </tr>
      <tr>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px; font-weight: 600;">Asia Pacific (HND)</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px;">6.1 ms</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px; color: #16a34a; font-weight: 600;">99.995%</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px;">600 DPI Vector</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 12px;">ISO 32000-2</td>
      </tr>
    </tbody>
  </table>

  <hr class="word-page-break" style="page-break-after: always; break-after: page; border: none; margin: 30px 0;" />

  <h2 style="font-size: 18px; font-weight: 700; color: #0f172a; margin: 24px 0 12px 0; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">
    2. Zero-Loss Print Spooling Architecture
  </h2>

  <p style="font-size: 13px; color: #334155;">
    The browser-native vector print subsystem connects directly to the operating system's PDF spooler (macOS Quartz, Windows Print-to-PDF, Linux CUPS). It ensures:
  </p>

  <ul style="font-size: 13px; color: #334155; padding-left: 20px; line-height: 1.8;">
    <li><strong>No Orphan Headings:</strong> Automated <code style="background: #f1f5f9; padding: 2px 5px; border-radius: 3px; font-size: 11px;">break-after: avoid</code> maintains headers with their subsequent paragraphs.</li>
    <li><strong>Multi-Page Table Pagination:</strong> Tables are prevented from splitting mid-row via <code style="background: #f1f5f9; padding: 2px 5px; border-radius: 3px; font-size: 11px;">page-break-inside: avoid</code>.</li>
    <li><strong>RGB / CMYK True Color Preservation:</strong> The <code style="background: #f1f5f9; padding: 2px 5px; border-radius: 3px; font-size: 11px;">print-color-adjust: exact</code> directive preserves shaded backgrounds and custom branding.</li>
    <li><strong>Client-Side Privacy:</strong> Zero cloud round-trips; all document serialization is performed locally inside browser sandbox memory.</li>
  </ul>

  <div style="margin-top: 36px; padding-top: 16px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 11px; color: #94a3b8;">
    <span>Document Canvas Vector PDF Driver</span>
    <span>Page 2 of 2</span>
  </div>
</div>
`;
