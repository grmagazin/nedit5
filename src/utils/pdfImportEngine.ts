/**
 * pdfImportEngine.ts
 * Modular, lazy-loaded, 100% local-first PDF text & metadata importer.
 * Dynamically loads pdfjs-dist + its bundled local worker only when a user imports a .pdf file.
 */

import { escapeHtmlText } from './htmlSanitizer';
import { inspectPdfFile, PdfInspectionResult } from './pdfPrintEngine';

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasEOL: boolean;
}

interface TextLine {
  y: number;
  height: number;
  text: string;
  isBullet: boolean;
}

const MAX_IMPORT_PAGES = 250;

function groupPageItemsIntoLines(rawItems: unknown[]): TextLine[] {
  const positioned: PositionedTextItem[] = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as {
      str?: string;
      transform?: number[];
      width?: number;
      height?: number;
      hasEOL?: boolean;
    };
    const str = typeof item.str === 'string' ? item.str : '';
    const transform = Array.isArray(item.transform) ? item.transform : [11, 0, 0, 11, 0, 0];
    const fontHeight =
      Math.hypot(Number(transform[0]) || 0, Number(transform[1]) || 0) ||
      Number(item.height) ||
      11;
    const x = Number(transform[4]) || 0;
    const y = Number(transform[5]) || 0;

    if (!str && !item.hasEOL) continue;

    positioned.push({
      str,
      x,
      y,
      width: Number(item.width) || 0,
      height: fontHeight,
      hasEOL: Boolean(item.hasEOL),
    });
  }

  if (positioned.length === 0) return [];

  // Sort top-to-bottom (PDF Y origin is bottom-left), then left-to-right
  positioned.sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > Math.max(2.5, Math.min(a.height, b.height) * 0.4)) {
      return dy;
    }
    return a.x - b.x;
  });

  // Group into horizontal lines
  const linesRaw: PositionedTextItem[][] = [];
  for (const item of positioned) {
    const currentLine = linesRaw[linesRaw.length - 1];
    if (!currentLine) {
      linesRaw.push([item]);
      continue;
    }
    const refY = currentLine[0].y;
    const tol = Math.max(3, Math.max(currentLine[0].height, item.height) * 0.45);
    if (Math.abs(item.y - refY) <= tol) {
      currentLine.push(item);
    } else {
      linesRaw.push([item]);
    }
  }

  const lines: TextLine[] = [];
  for (const group of linesRaw) {
    group.sort((a, b) => a.x - b.x);
    let text = '';
    let prevEnd = Number.NEGATIVE_INFINITY;
    let maxHeight = 0;

    for (const part of group) {
      if (part.height > maxHeight && part.str.trim()) {
        maxHeight = part.height;
      }
      if (!part.str) continue;
      if (text.length > 0 && prevEnd !== Number.NEGATIVE_INFINITY) {
        const gap = part.x - prevEnd;
        const spaceThreshold = Math.max(1.5, part.height * 0.18);
        if (gap > spaceThreshold && !text.endsWith(' ') && !part.str.startsWith(' ')) {
          text += ' ';
        }
      }
      text += part.str;
      prevEnd = part.x + part.width;
    }

    const normalized = text.replace(/\s+/g, ' ').trim();
    if (!normalized) continue;

    lines.push({
      y: group[0].y,
      height: maxHeight || 11,
      text: normalized,
      isBullet: /^(?:[•▪◦●○\-*]|\d+[.)])\s+/.test(normalized),
    });
  }

  return lines;
}

function computeMedianFontHeight(pagesLines: TextLine[][]): number {
  const heights: number[] = [];
  for (const page of pagesLines) {
    for (const line of page) {
      if (line.text.length >= 6) {
        heights.push(Math.round(line.height * 10) / 10);
      }
    }
  }
  if (heights.length === 0) return 11;
  heights.sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)] || 11;
}

function buildPageHtml(lines: TextLine[], medianFontHeight: number): string {
  if (lines.length === 0) return '';

  const blocks: string[] = [];
  let paragraphBuf: string[] = [];
  let prevLine: TextLine | null = null;

  const flushParagraph = () => {
    if (paragraphBuf.length === 0) return;
    // De-hyphenate soft end-of-line hyphens where helpful
    let joined = '';
    for (const segment of paragraphBuf) {
      if (!joined) {
        joined = segment;
      } else if (joined.endsWith('-') && !joined.endsWith(' -') && /^[a-zα-ωά-ώ]/i.test(segment)) {
        joined = joined.slice(0, -1) + segment;
      } else {
        joined += ' ' + segment;
      }
    }
    blocks.push(`<p>${escapeHtmlText(joined)}</p>`);
    paragraphBuf = [];
  };

  for (const line of lines) {
    const isHeading =
      line.height >= medianFontHeight * 1.25 &&
      line.text.length <= 140 &&
      !line.isBullet;

    if (isHeading) {
      flushParagraph();
      const tag = line.height >= medianFontHeight * 1.55 ? 'h1' : 'h2';
      blocks.push(`<${tag}>${escapeHtmlText(line.text)}</${tag}>`);
      prevLine = line;
      continue;
    }

    const verticalGap = prevLine ? Math.abs(prevLine.y - line.y) : 0;
    const lineStepLimit = Math.max(line.height, prevLine?.height || line.height) * 1.6;
    const startsNewParagraph =
      Boolean(prevLine) &&
      (line.isBullet || verticalGap > lineStepLimit || prevLine?.height !== line.height);

    if (startsNewParagraph) {
      flushParagraph();
    }

    paragraphBuf.push(line.text);
    prevLine = line;
  }

  flushParagraph();
  return blocks.join('');
}

export async function importPdfFile(
  file: File,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<PdfInspectionResult> {
  const buffer = await file.arrayBuffer();
  const data = new Uint8Array(buffer);

  // Quick %PDF signature check before loading worker
  const headerSample = new TextDecoder('latin1').decode(data.slice(0, 1024));
  const headerMatch = headerSample.match(/%PDF-(\d\.\d)/);
  if (!headerMatch) {
    return inspectPdfFile(file);
  }

  let loadingTask: { promise: Promise<any>; destroy: () => Promise<void> } | null = null;

  try {
    const [pdfjsLib, workerModule] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);

    const workerSrc = workerModule.default;
    if (workerSrc && pdfjsLib.GlobalWorkerOptions.workerSrc !== workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
    }

    loadingTask = pdfjsLib.getDocument({
      data,
      useWorkerFetch: false,
    });

    const pdfDoc = await loadingTask.promise;
    const totalPages = Math.min(pdfDoc.numPages || 1, MAX_IMPORT_PAGES);

    let title: string | undefined;
    let author: string | undefined;
    let creator: string | undefined;
    let producer: string | undefined;
    let pdfVersion = headerMatch[1];

    try {
      const meta = await pdfDoc.getMetadata();
      const info = (meta?.info || {}) as Record<string, unknown>;
      if (typeof info.Title === 'string' && info.Title.trim()) title = info.Title.trim();
      if (typeof info.Author === 'string' && info.Author.trim()) author = info.Author.trim();
      if (typeof info.Creator === 'string' && info.Creator.trim()) creator = info.Creator.trim();
      if (typeof info.Producer === 'string' && info.Producer.trim()) producer = info.Producer.trim();
      if (typeof info.PDFFormatVersion === 'string' && info.PDFFormatVersion.trim()) {
        pdfVersion = info.PDFFormatVersion.trim();
      }
    } catch {
      // Metadata optional
    }

    const pagesLines: TextLine[][] = [];
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      onProgress?.(pageNum, totalPages);
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      pagesLines.push(groupPageItemsIntoLines(textContent.items || []));
      page.cleanup?.();
    }

    const medianFontHeight = computeMedianFontHeight(pagesLines);
    const pageHtmlChunks: string[] = [];
    const plainTextPages: string[] = [];

    for (let i = 0; i < pagesLines.length; i++) {
      const lines = pagesLines[i];
      const pageHtml = buildPageHtml(lines, medianFontHeight);
      if (pageHtml) {
        pageHtmlChunks.push(pageHtml);
        plainTextPages.push(lines.map((l) => l.text).join('\n'));
      }
    }

    const extractedText = plainTextPages.join('\n\n').trim();
    const cleanTitle = title || file.name.replace(/\.[^/.]+$/, '');

    const extractedHtml =
      pageHtmlChunks.length > 0
        ? pageHtmlChunks.join('<hr class="word-page-break" />')
        : [
            `<h1>${escapeHtmlText(cleanTitle)}</h1>`,
            `<blockquote>This PDF (${pdfDoc.numPages} ${
              pdfDoc.numPages === 1 ? 'page' : 'pages'
            }) contains scanned images or vector outlines with no embedded text layer.</blockquote>`,
          ].join('');

    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      pdfVersion,
      isValidPdf: true,
      pageCount: pdfDoc.numPages || 1,
      title,
      author,
      creator,
      producer,
      extractedText,
      extractedHtml,
      isCompressedOrEncrypted: false,
    };
  } catch (err: any) {
    if (err?.name === 'PasswordException') {
      throw new Error(`"${file.name}" is password-protected and cannot be opened locally without unlocking it first.`);
    }
    // Graceful fallback to raw metadata scanner if worker/parser fails in restricted environments
    return inspectPdfFile(file);
  } finally {
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {
        // ignore cleanup error
      }
    }
  }
}
