/**
 * pdfImportEngine.ts
 * Zero-worker local-first PDF importer preserving document formatting & embedded images.
 * - Primary engine: pure browser-native parser (src/utils/nativePdfParser.ts) — zero Web Workers.
 * - Fallback engine: in-thread pdfjs-dist/legacy for encrypted, CJK, or exotic image codecs (JPX/JBIG2/CCITT).
 * - Supports both local .pdf files and remote web .pdf links (with localStorage history persistence).
 * - Strictly isolates Import cache vs Export cache and cleans old import/document caches before import.
 */

import { escapeHtmlText } from './htmlSanitizer';
import { inspectPdfFile, PdfInspectionResult } from './pdfPrintEngine';
import {
  asyncPutCache,
  asyncGetCache,
  asyncDeleteCache,
  clearDocumentContentCache,
} from './indexedDbStorage';
import {
  parsePdfWithNativeEngine,
  NativePdfImageItem,
  NativePdfTextItem,
} from './nativePdfParser';

export const PDF_IMPORT_CACHE_KEY = 'pdf_import_files_cache';
export const PDF_EXPORT_CACHE_KEY = 'pdf_export_files_cache';
export const PDF_IMPORT_LOCAL_URL_KEY = 'wordpad_pdf_import_last_url';
export const PDF_IMPORT_LOCAL_META_KEY = 'wordpad_pdf_import_meta';

const MAX_LOCALSTORAGE_IMPORT_CHARS = 180_000;
const MAX_IMPORT_PAGES = 250;
const URL_FETCH_TIMEOUT_MS = 20_000;
const PDFJS_FALLBACK_TIMEOUT_MS = 10_000;

export interface PdfExportCacheData {
  customFilename: string;
  paperSize: string;
  orientation: string;
  margins: string;
  printBackgrounds: boolean;
  highContrast: boolean;
  estimatedPages: number;
  lastUpdatedAt: number;
}

interface RichTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  bold: boolean;
  italic: boolean;
  color?: string;
}

interface FormattedSpan {
  text: string;
  bold: boolean;
  italic: boolean;
  color?: string;
}

type LineAlign = 'left' | 'center' | 'right';

interface RichTextLine {
  y: number;
  minX: number;
  maxX: number;
  height: number;
  text: string;
  spans: FormattedSpan[];
  align: LineAlign;
  isBullet: boolean;
  isAllBold: boolean;
  bulletPrefixLength: number;
}

/**
 * Strip replacement boxes / unmapped PUA tofu symbols and normalize ligatures & Wingdings bullets.
 */
function normalizePdfText(raw: string): string {
  return raw
    .replace(/\u00A0/g, ' ')
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    .replace(/[\uF0B7\uF0A7\uF0D8\uF076\uF0FC\uF0A8]/g, '•')
    .replace(/[\u200B\uFEFF\uFFFD]/g, '')
    .replace(/[\uE000-\uF8FF]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

/**
 * LocalStorage helpers for web .pdf URL history & fast metadata persistence.
 */
export function getSavedPdfImportUrl(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(PDF_IMPORT_LOCAL_URL_KEY) || '';
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

export function savePdfImportUrl(url: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (url.trim()) {
        localStorage.setItem(PDF_IMPORT_LOCAL_URL_KEY, url.trim());
      } else {
        localStorage.removeItem(PDF_IMPORT_LOCAL_URL_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function savePdfImportLocalMeta(result: PdfInspectionResult): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (result.sourceUrl) {
      localStorage.setItem(PDF_IMPORT_LOCAL_URL_KEY, result.sourceUrl);
    }
    const compact: PdfInspectionResult = {
      ...result,
      extractedText: result.extractedText.slice(0, 12_000),
      extractedHtml:
        result.extractedHtml.length <= MAX_LOCALSTORAGE_IMPORT_CHARS
          ? result.extractedHtml
          : '',
    };
    localStorage.setItem(PDF_IMPORT_LOCAL_META_KEY, JSON.stringify(compact));
  } catch {
    // Quota exceeded or restricted storage; IndexedDB still holds full copy
  }
}

/**
 * Strictly isolated Import Cache helpers (never shared with Export cache).
 */
export async function savePdfImportCache(result: PdfInspectionResult): Promise<void> {
  const stamped: PdfInspectionResult = {
    ...result,
    importedAt: result.importedAt || Date.now(),
  };
  savePdfImportLocalMeta(stamped);
  await asyncPutCache<PdfInspectionResult>(PDF_IMPORT_CACHE_KEY, stamped);
}

export async function loadPdfImportCache(): Promise<PdfInspectionResult | null> {
  const cached = await asyncGetCache<PdfInspectionResult>(PDF_IMPORT_CACHE_KEY);
  if (cached && typeof cached.fileName === 'string' && typeof cached.extractedHtml === 'string') {
    return cached;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PDF_IMPORT_LOCAL_META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PdfInspectionResult;
        if (parsed && typeof parsed.fileName === 'string' && parsed.extractedHtml) {
          return parsed;
        }
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export async function clearPdfImportCache(): Promise<void> {
  await asyncDeleteCache(PDF_IMPORT_CACHE_KEY);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('wordpad_pdf_cache');
      localStorage.removeItem('wordpad_pdf_import_cache');
      localStorage.removeItem(PDF_IMPORT_LOCAL_META_KEY);
    }
  } catch {
    // ignore
  }
}

/**
 * Strictly isolated Export Cache helpers (never shared with Import cache).
 */
export async function savePdfExportCache(data: PdfExportCacheData): Promise<void> {
  await asyncPutCache<PdfExportCacheData>(PDF_EXPORT_CACHE_KEY, data);
}

export async function loadPdfExportCache(): Promise<PdfExportCacheData | null> {
  return asyncGetCache<PdfExportCacheData>(PDF_EXPORT_CACHE_KEY);
}

export async function clearPdfExportCache(): Promise<void> {
  await asyncDeleteCache(PDF_EXPORT_CACHE_KEY);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('wordpad_pdf_export_cache');
    }
  } catch {
    // ignore
  }
}

/**
 * Clean old import & stale temporary caches BEFORE parsing/importing a PDF file or link.
 * Preserves user spell-check dictionaries, last imported PDF URL, and local Gemini API keys.
 */
export async function cleanOldCachesBeforePdfImport(clearActiveDocCache: boolean = false): Promise<void> {
  await clearPdfImportCache();
  await Promise.all([
    asyncDeleteCache('wordpad_json_backup_cache'),
    asyncDeleteCache('wordpad_markdown_cache'),
  ]);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('word_doc_cached_snapshot');
      localStorage.removeItem('wordpad_json_backup_cache');
      localStorage.removeItem('wordpad_markdown_cache');
    }
  } catch {
    // ignore
  }
  if (clearActiveDocCache) {
    await clearDocumentContentCache();
  }
}

function isNearBlackColor(hex?: string): boolean {
  if (!hex) return true;
  const h = hex.replace('#', '').toLowerCase();
  if (h.length !== 6) return true;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return true;
  return r < 42 && g < 42 && b < 42;
}

function pushSpan(
  spans: FormattedSpan[],
  text: string,
  bold: boolean,
  italic: boolean,
  color?: string
): void {
  if (!text) return;
  const normalizedColor = color && !isNearBlackColor(color) ? color : undefined;
  const last = spans[spans.length - 1];
  if (
    last &&
    last.bold === bold &&
    last.italic === italic &&
    last.color === normalizedColor
  ) {
    last.text += text;
    return;
  }
  spans.push({
    text,
    bold,
    italic,
    ...(normalizedColor ? { color: normalizedColor } : {}),
  });
}

function renderFormattedSpans(spans: FormattedSpan[], stripLeadingChars = 0): string {
  let remainingToStrip = stripLeadingChars;
  const parts: string[] = [];

  for (const span of spans) {
    let text = span.text;
    if (remainingToStrip > 0) {
      if (text.length <= remainingToStrip) {
        remainingToStrip -= text.length;
        continue;
      }
      text = text.slice(remainingToStrip);
      remainingToStrip = 0;
    }
    if (!text) continue;

    // Keep leading/trailing whitespace outside bold/italic tags for cleaner TipTap HTML
    const leadSpace = text.match(/^\s+/)?.[0] || '';
    const trailSpace = text.match(/\s+$/)?.[0] || '';
    const core = text.slice(leadSpace.length, text.length - trailSpace.length);

    if (!core) {
      parts.push(escapeHtmlText(text));
      continue;
    }

    let html = escapeHtmlText(core);
    if (span.bold) html = `<strong>${html}</strong>`;
    if (span.italic) html = `<em>${html}</em>`;
    if (span.color) {
      html = `<span style="color: ${escapeHtmlText(span.color)}">${html}</span>`;
    }
    parts.push(`${leadSpace}${html}${trailSpace}`);
  }

  return parts.join('').replace(/\s{2,}/g, ' ').trim();
}

function appendLineSpans(target: FormattedSpan[], line: RichTextLine, hyphenJoin: boolean): void {
  if (target.length > 0 && line.spans.length > 0) {
    const lastSpan = target[target.length - 1];
    if (hyphenJoin && lastSpan.text.endsWith('-')) {
      lastSpan.text = lastSpan.text.slice(0, -1);
    } else if (!lastSpan.text.endsWith(' ') && !line.spans[0].text.startsWith(' ')) {
      lastSpan.text += ' ';
    }
  }
  for (const s of line.spans) {
    pushSpan(target, s.text, s.bold, s.italic, s.color);
  }
}

const BULLET_START_REGEX = /^(?:[•▪◦●○]|[-*]\s+)\s*/;

function groupPageItemsIntoRichLines(
  rawItems: Array<NativePdfTextItem | Record<string, any>>,
  pageWidth: number
): RichTextLine[] {
  const positioned: RichTextItem[] = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, any>;

    const str = typeof item.str === 'string' ? normalizePdfText(item.str) : '';
    let x: number;
    let y: number;
    let fontHeight: number;
    let width: number;

    if (Array.isArray(item.transform)) {
      const t = item.transform;
      fontHeight =
        Math.hypot(Number(t[0]) || 0, Number(t[1]) || 0) ||
        Math.abs(Number(t[3]) || 0) ||
        Number(item.height) ||
        11;
      x = Number(t[4]) || 0;
      y = Number(t[5]) || 0;
      width = Math.max(0, Number(item.width) || 0);
    } else {
      x = Number(item.x) || 0;
      y = Number(item.y) || 0;
      fontHeight = Number(item.height) || 11;
      width = Math.max(0, Number(item.width) || 0);
    }

    if (!str) continue;

    const fontNameStr = typeof item.fontName === 'string' ? item.fontName : '';
    const isBold = Boolean(item.bold) || /bold|black|heavy|semibold|demi|medi/i.test(fontNameStr);
    const isItalic = Boolean(item.italic) || /italic|oblique/i.test(fontNameStr);
    const color = typeof item.color === 'string' ? item.color : undefined;

    positioned.push({
      str,
      x,
      y,
      width,
      height: fontHeight,
      bold: isBold,
      italic: isItalic,
      color,
    });
  }

  if (positioned.length === 0) return [];

  // Sort top-to-bottom (PDF Y origin is bottom-left), then left-to-right
  positioned.sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > Math.max(2.5, Math.min(a.height, b.height) * 0.42)) {
      return dy;
    }
    return a.x - b.x;
  });

  // Group into horizontal lines
  const linesRaw: RichTextItem[][] = [];
  for (const item of positioned) {
    const currentLine = linesRaw[linesRaw.length - 1];
    if (!currentLine) {
      linesRaw.push([item]);
      continue;
    }
    const refY = currentLine[0].y;
    const tol = Math.max(3, Math.max(currentLine[0].height, item.height) * 0.48);
    if (Math.abs(item.y - refY) <= tol) {
      currentLine.push(item);
    } else {
      linesRaw.push([item]);
    }
  }

  const lines: RichTextLine[] = [];
  const effectivePageWidth = pageWidth > 100 ? pageWidth : 595;

  for (const group of linesRaw) {
    group.sort((a, b) => a.x - b.x);
    const spans: FormattedSpan[] = [];
    let rawLineText = '';
    let prevEnd = Number.NEGATIVE_INFINITY;
    let maxHeight = 0;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = 0;
    let boldChars = 0;
    let totalVisibleChars = 0;

    for (const part of group) {
      const cleaned = part.str;
      if (!cleaned) continue;

      if (part.height > maxHeight && cleaned.trim()) {
        maxHeight = part.height;
      }

      const estimatedWidth = part.width > 0 ? part.width : cleaned.length * part.height * 0.48;
      if (cleaned.trim()) {
        minX = Math.min(minX, part.x);
        maxX = Math.max(maxX, part.x + estimatedWidth);
      }

      if (rawLineText.length > 0 && prevEnd !== Number.NEGATIVE_INFINITY) {
        const gap = part.x - prevEnd;
        const spaceThreshold = Math.max(1.5, part.height * 0.18);
        if (gap > spaceThreshold && !rawLineText.endsWith(' ') && !cleaned.startsWith(' ')) {
          rawLineText += ' ';
          pushSpan(spans, ' ', part.bold, part.italic, part.color);
        }
      }

      rawLineText += cleaned;
      pushSpan(spans, cleaned, part.bold, part.italic, part.color);
      prevEnd = part.x + estimatedWidth;

      const visibleLen = cleaned.replace(/\s+/g, '').length;
      totalVisibleChars += visibleLen;
      if (part.bold) boldChars += visibleLen;
    }

    const normalized = rawLineText.replace(/\s+/g, ' ').trim();
    if (!normalized) continue;

    // Trim leading/trailing whitespace from outer spans cleanly
    while (spans.length > 0 && !spans[0].text.trim()) {
      spans.shift();
    }
    if (spans.length > 0) {
      spans[0].text = spans[0].text.replace(/^\s+/, '');
    }
    while (spans.length > 0 && !spans[spans.length - 1].text.trim()) {
      spans.pop();
    }
    if (spans.length > 0) {
      spans[spans.length - 1].text = spans[spans.length - 1].text.replace(/\s+$/, '');
    }

    const bulletMatch = normalized.match(BULLET_START_REGEX);
    const bulletPrefixLength = bulletMatch ? bulletMatch[0].length : 0;

    // Compute horizontal alignment relative to page geometry
    let align: LineAlign = 'left';
    if (Number.isFinite(minX) && maxX > minX) {
      const lineWidth = maxX - minX;
      const lineCenter = (minX + maxX) / 2;
      const pageCenter = effectivePageWidth / 2;
      if (
        lineWidth < effectivePageWidth * 0.65 &&
        minX > effectivePageWidth * 0.14 &&
        Math.abs(lineCenter - pageCenter) <= effectivePageWidth * 0.085
      ) {
        align = 'center';
      } else if (
        lineWidth < effectivePageWidth * 0.45 &&
        minX > effectivePageWidth * 0.52 &&
        maxX >= effectivePageWidth * 0.72
      ) {
        align = 'right';
      }
    }

    lines.push({
      y: group[0].y,
      minX: Number.isFinite(minX) ? minX : 72,
      maxX: maxX > 0 ? maxX : effectivePageWidth - 72,
      height: maxHeight || 11,
      text: normalized,
      spans,
      align,
      isBullet: bulletPrefixLength > 0,
      isAllBold: totalVisibleChars > 0 && boldChars / totalVisibleChars >= 0.88,
      bulletPrefixLength,
    });
  }

  return lines;
}

function computeMedianFontHeight(pagesLines: RichTextLine[][]): number {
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

function buildImageRowHtml(rowImages: NativePdfImageItem[], pageWidth: number): string {
  const usableWidth = Math.max(360, Math.min(620, pageWidth * 0.92));
  const perImageMax = Math.floor(usableWidth / Math.max(1, rowImages.length)) - (rowImages.length > 1 ? 14 : 0);

  const imgTags = rowImages.map((img) => {
    const rawPx = Math.round(img.width * 0.96);
    const displayW = Math.max(72, Math.min(perImageMax, Math.min(540, rawPx || 220)));
    return `<img src="${img.dataUrl}" width="${displayW}px" style="width: ${displayW}px; max-width: 100%; height: auto;" alt="Embedded PDF graphic" />`;
  });

  return `<p style="text-align: center">${imgTags.join(' &nbsp; ')}</p>`;
}

function buildPageHtml(
  lines: RichTextLine[],
  images: NativePdfImageItem[],
  pageWidth: number,
  medianFontHeight: number
): string {
  if (lines.length === 0 && images.length === 0) return '';

  // Sort extracted images top-to-bottom (higher Y = closer to top of page)
  const sortedImages = [...images].sort((a, b) => b.yTop - a.yTop);
  let nextImageIdx = 0;

  const blocks: string[] = [];
  let paragraphSpans: FormattedSpan[] = [];
  let paragraphPlain: string[] = [];
  let paragraphAlign: LineAlign = 'left';
  let bulletStack: Array<{ spans: FormattedSpan[]; plain: string[] }> = [];
  let prevLine: RichTextLine | null = null;

  const flushParagraph = () => {
    if (paragraphSpans.length === 0) return;
    const innerHtml = renderFormattedSpans(paragraphSpans);
    if (innerHtml) {
      const alignAttr = paragraphAlign !== 'left' ? ` style="text-align: ${paragraphAlign}"` : '';
      blocks.push(`<p${alignAttr}>${innerHtml}</p>`);
    }
    paragraphSpans = [];
    paragraphPlain = [];
    paragraphAlign = 'left';
  };

  const flushBullets = () => {
    if (bulletStack.length === 0) return;
    const itemsHtml = bulletStack
      .map((item) => `<li><p>${renderFormattedSpans(item.spans)}</p></li>`)
      .join('');
    blocks.push(`<ul>${itemsHtml}</ul>`);
    bulletStack = [];
  };

  const emitImagesBeforeY = (cutoffY: number | null) => {
    const batch: NativePdfImageItem[] = [];
    while (nextImageIdx < sortedImages.length) {
      const img = sortedImages[nextImageIdx];
      // Image belongs before this line if its vertical center/top is clearly above cutoffY
      const imgMidY = (img.y + img.yTop) / 2;
      if (cutoffY !== null && imgMidY < cutoffY + 4) {
        break;
      }
      batch.push(img);
      nextImageIdx++;
    }
    if (batch.length === 0) return;

    flushParagraph();
    flushBullets();

    // Group images placed horizontally on the same row (matching yTop/midY within 34pt)
    let row: NativePdfImageItem[] = [];
    let rowRefY = 0;
    for (const img of batch) {
      const midY = (img.y + img.yTop) / 2;
      if (row.length === 0) {
        row.push(img);
        rowRefY = midY;
      } else if (Math.abs(midY - rowRefY) <= 34) {
        row.push(img);
      } else {
        row.sort((a, b) => a.x - b.x);
        blocks.push(buildImageRowHtml(row, pageWidth));
        row = [img];
        rowRefY = midY;
      }
    }
    if (row.length > 0) {
      row.sort((a, b) => a.x - b.x);
      blocks.push(buildImageRowHtml(row, pageWidth));
    }
  };

  const hasImageBetween = (upperY: number, lowerY: number): boolean => {
    for (let i = nextImageIdx; i < sortedImages.length; i++) {
      const img = sortedImages[i];
      const imgMidY = (img.y + img.yTop) / 2;
      if (imgMidY <= upperY && imgMidY >= lowerY) {
        return true;
      }
    }
    return false;
  };

  for (const line of lines) {
    // Emit any images positioned vertically above this text line
    emitImagesBeforeY(line.y);

    const isLargeHeading =
      line.height >= medianFontHeight * 1.2 &&
      line.text.length <= 150 &&
      !line.isBullet;

    const isBoldSubheading =
      !line.isBullet &&
      line.align === 'left' &&
      line.isAllBold &&
      line.text.length >= 4 &&
      line.text.length <= 105 &&
      !line.text.includes('τηλ.') &&
      !/[.,;]$/.test(line.text) &&
      (line.height >= medianFontHeight * 1.03 || line.text.length <= 52);

    if (isLargeHeading || isBoldSubheading) {
      flushParagraph();
      flushBullets();

      const tag =
        line.height >= medianFontHeight * 1.48
          ? 'h1'
          : line.height >= medianFontHeight * 1.18
          ? 'h2'
          : 'h3';
      const alignAttr = line.align !== 'left' ? ` style="text-align: ${line.align}"` : '';
      const headingHtml = renderFormattedSpans(line.spans);
      if (headingHtml) {
        blocks.push(`<${tag}${alignAttr}>${headingHtml}</${tag}>`);
      }
      prevLine = line;
      continue;
    }

    if (line.isBullet) {
      flushParagraph();
      // Create trimmed spans after bullet marker
      const trimmedSpans: FormattedSpan[] = [];
      let stripRem = line.bulletPrefixLength;
      for (const s of line.spans) {
        if (stripRem >= s.text.length) {
          stripRem -= s.text.length;
          continue;
        }
        const slice = stripRem > 0 ? s.text.slice(stripRem) : s.text;
        stripRem = 0;
        if (slice) {
          pushSpan(trimmedSpans, slice, s.bold, s.italic, s.color);
        }
      }
      if (trimmedSpans.length > 0) {
        trimmedSpans[0].text = trimmedSpans[0].text.replace(/^\s+/, '');
      }
      bulletStack.push({
        spans: trimmedSpans.length > 0 ? trimmedSpans : [{ text: line.text.slice(line.bulletPrefixLength), bold: false, italic: false }],
        plain: [line.text.slice(line.bulletPrefixLength).trim()],
      });
      prevLine = line;
      continue;
    }

    const verticalGap = prevLine ? Math.abs(prevLine.y - line.y) : 0;
    const lineStepLimit = Math.max(line.height, prevLine?.height || line.height) * 1.7;
    const imageIntervened = prevLine ? hasImageBetween(prevLine.y, line.y) : false;

    // Multi-line bullet continuation (keeps lines 2..N inside the active <li>)
    if (
      bulletStack.length > 0 &&
      line.align === 'left' &&
      !imageIntervened &&
      verticalGap <= lineStepLimit * 1.25 &&
      Math.abs((prevLine?.height || line.height) - line.height) <= 1.8 &&
      !/^[-–—]{3,}$/.test(line.text)
    ) {
      const activeBullet = bulletStack[bulletStack.length - 1];
      const prevPlain = activeBullet.plain[activeBullet.plain.length - 1] || '';
      const hyphenJoin =
        prevPlain.endsWith('-') &&
        !prevPlain.endsWith(' -') &&
        /^[a-zα-ωά-ώ]/i.test(line.text);
      appendLineSpans(activeBullet.spans, line, hyphenJoin);
      activeBullet.plain.push(line.text);
      prevLine = line;
      continue;
    }

    flushBullets();

    const startsNewParagraph =
      Boolean(prevLine) &&
      (imageIntervened ||
        paragraphAlign !== line.align ||
        line.align !== 'left' ||
        verticalGap > lineStepLimit ||
        Math.abs((prevLine?.height || line.height) - line.height) > 1.6);

    if (startsNewParagraph) {
      flushParagraph();
    }

    if (paragraphSpans.length === 0) {
      paragraphAlign = line.align;
    }
    const prevPara = paragraphPlain[paragraphPlain.length - 1] || '';
    const hyphenJoin =
      prevPara.endsWith('-') &&
      !prevPara.endsWith(' -') &&
      /^[a-zα-ωά-ώ]/i.test(line.text);
    appendLineSpans(paragraphSpans, line, hyphenJoin);
    paragraphPlain.push(line.text);
    prevLine = line;
  }

  flushParagraph();
  flushBullets();
  // Emit any images remaining at the bottom of the page
  emitImagesBeforeY(null);

  return blocks.join('');
}

/**
 * Workerless pdfjs-dist/legacy image extraction fallback when native parser encounters
 * JPEG2000 (/JPXDecode), CCITT Fax, JBIG2, or CMYK JPEG streams.
 */
async function extractImagesWithPdfJsPage(
  page: any,
  OPS: Record<string, number>,
  pageHeight: number
): Promise<NativePdfImageItem[]> {
  const results: NativePdfImageItem[] = [];
  if (typeof document === 'undefined' || !page?.getOperatorList) return results;

  try {
    const opList = await page.getOperatorList();
    let ctm: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
    const stack: [number, number, number, number, number, number][] = [];

    const mul = (
      m1: [number, number, number, number, number, number],
      m2: [number, number, number, number, number, number]
    ): [number, number, number, number, number, number] => [
      m1[0] * m2[0] + m1[1] * m2[2],
      m1[0] * m2[1] + m1[1] * m2[3],
      m1[2] * m2[0] + m1[3] * m2[2],
      m1[2] * m2[1] + m1[3] * m2[3],
      m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
      m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
    ];

    const fnArray: number[] = opList?.fnArray || [];
    const argsArray: any[] = opList?.argsArray || [];

    for (let i = 0; i < fnArray.length; i++) {
      const fn = fnArray[i];
      const args = argsArray[i];

      if (fn === OPS.save) {
        stack.push([...ctm] as [number, number, number, number, number, number]);
      } else if (fn === OPS.restore) {
        const prev = stack.pop();
        if (prev) ctm = prev;
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        ctm = mul(
          [
            Number(args[0]) || 0,
            Number(args[1]) || 0,
            Number(args[2]) || 0,
            Number(args[3]) || 0,
            Number(args[4]) || 0,
            Number(args[5]) || 0,
          ],
          ctm
        );
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject
      ) {
        const dispW = Math.hypot(ctm[0], ctm[1]);
        const dispH = Math.hypot(ctm[2], ctm[3]);
        if (dispW < 18 || dispH < 18) continue;

        let imgObj: any = null;
        if (fn === OPS.paintInlineImageXObject) {
          imgObj = args?.[0];
        } else if (args?.[0]) {
          imgObj = await new Promise((resolve) => {
            try {
              const objName = args[0];
              if (page.objs.has(objName)) {
                resolve(page.objs.get(objName));
              } else {
                page.objs.get(objName, (data: any) => resolve(data));
              }
            } catch {
              resolve(null);
            }
          });
        }

        const dataUrl = renderPdfJsImageObjToDataUrl(imgObj);
        if (!dataUrl) continue;

        const minX = Math.min(ctm[4], ctm[4] + ctm[0], ctm[4] + ctm[2], ctm[4] + ctm[0] + ctm[2]);
        const minY = Math.min(ctm[5], ctm[5] + ctm[1], ctm[5] + ctm[3], ctm[5] + ctm[1] + ctm[3]);
        const maxY = Math.max(ctm[5], ctm[5] + ctm[1], ctm[5] + ctm[3], ctm[5] + ctm[1] + ctm[3]);
        results.push({
          dataUrl,
          x: minX,
          y: Number.isFinite(minY) ? minY : pageHeight / 2,
          yTop: Number.isFinite(maxY) ? maxY : pageHeight / 2,
          width: dispW,
          height: dispH,
        });
      }
    }
  } catch {
    // Non-fatal; return whatever images succeeded
  }
  return results;
}

function renderPdfJsImageObjToDataUrl(imgObj: any): string | null {
  if (!imgObj || typeof document === 'undefined') return null;
  try {
    const w = Number(imgObj.width) || 0;
    const h = Number(imgObj.height) || 0;
    if (w <= 0 || h <= 0) return null;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (imgObj.bitmap) {
      ctx.drawImage(imgObj.bitmap, 0, 0);
      return canvas.toDataURL('image/png');
    }

    const rawData = imgObj.data as Uint8ClampedArray | Uint8Array | undefined;
    if (!rawData) return null;

    const imageData = ctx.createImageData(w, h);
    const out = imageData.data;
    const pixels = w * h;

    if (rawData.length === pixels * 4) {
      out.set(rawData);
    } else if (rawData.length === pixels * 3) {
      for (let i = 0, s = 0, d = 0; i < pixels; i++, s += 3, d += 4) {
        out[d] = rawData[s];
        out[d + 1] = rawData[s + 1];
        out[d + 2] = rawData[s + 2];
        out[d + 3] = 255;
      }
    } else if (rawData.length === pixels) {
      for (let i = 0, d = 0; i < pixels; i++, d += 4) {
        const g = rawData[i];
        out[d] = g;
        out[d + 1] = g;
        out[d + 2] = g;
        out[d + 3] = 255;
      }
    } else {
      return null;
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * In-thread workerless PDF.js parser (10s timeout, never spawns Web Workers).
 */
async function tryWorkerlessPdfJs(
  data: Uint8Array,
  extractText: boolean,
  extractImagesOnPages: Set<number> | 'all',
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<{
  pageCount: number;
  pdfVersion?: string;
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
  pagesText: Array<{ width: number; height: number; lines: RichTextLine[] }>;
  pagesImages: Map<number, NativePdfImageItem[]>;
} | null> {
  let loadingTask: { promise: Promise<any>; destroy: () => Promise<void> } | null = null;
  try {
    const workPromise = (async () => {
      const [pdfjsLib, workerMod] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.mjs'),
      ]);

      (globalThis as Record<string, unknown>).pdfjsWorker = workerMod;

      loadingTask = pdfjsLib.getDocument({
        data: data.slice(),
        useWorkerFetch: false,
        disableAutoFetch: true,
        verbosity: 0,
      });

      const pdfDoc = await loadingTask.promise;
      const totalPages = Math.min(pdfDoc.numPages || 1, MAX_IMPORT_PAGES);

      let title: string | undefined;
      let author: string | undefined;
      let creator: string | undefined;
      let producer: string | undefined;
      let pdfVersion: string | undefined;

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
        // optional metadata
      }

      const pagesText: Array<{ width: number; height: number; lines: RichTextLine[] }> = [];
      const pagesImages = new Map<number, NativePdfImageItem[]>();

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        if (extractText) {
          onProgress?.(pageNum, totalPages);
        }
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1 });
        const pageW = viewport?.width || 595;
        const pageH = viewport?.height || 842;

        if (extractText) {
          const textContent = await page.getTextContent();
          const stylesMap = (textContent?.styles || {}) as Record<string, { fontFamily?: string }>;
          const enrichedItems = (textContent?.items || []).map((item: any) => ({
            ...item,
            fontName: stylesMap[item?.fontName]?.fontFamily || item?.fontName || '',
          }));
          pagesText.push({
            width: pageW,
            height: pageH,
            lines: groupPageItemsIntoRichLines(enrichedItems, pageW),
          });
        }

        if (extractImagesOnPages === 'all' || extractImagesOnPages.has(pageNum - 1)) {
          const imgs = await extractImagesWithPdfJsPage(page, pdfjsLib.OPS, pageH);
          if (imgs.length > 0) {
            pagesImages.set(pageNum - 1, imgs);
          }
        }

        page.cleanup?.();
      }

      return {
        pageCount: pdfDoc.numPages || totalPages,
        pdfVersion,
        title,
        author,
        creator,
        producer,
        pagesText,
        pagesImages,
      };
    })();

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), PDFJS_FALLBACK_TIMEOUT_MS)
    );

    return await Promise.race([workPromise, timeoutPromise]);
  } catch {
    return null;
  } finally {
    if (loadingTask) {
      try {
        await (loadingTask as { destroy: () => Promise<void> }).destroy();
      } catch {
        // ignore cleanup error
      }
    }
  }
}

/**
 * Core binary PDF importer used by both File upload and URL fetch.
 */
async function importPdfBytes(
  data: Uint8Array,
  fileName: string,
  fileSizeBytes: number,
  sourceUrl: string | undefined,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<PdfInspectionResult> {
  // Always clean old PDF import & stale temp caches BEFORE parsing
  await cleanOldCachesBeforePdfImport(false);

  const headerSample = new TextDecoder('latin1').decode(data.slice(0, 1024));
  const headerMatch = headerSample.match(/%PDF-(\d\.\d)/);
  if (!headerMatch) {
    return {
      fileName,
      fileSizeBytes,
      pdfVersion: 'Unknown',
      isValidPdf: false,
      pageCount: 0,
      extractedText: '',
      extractedHtml: '',
      isCompressedOrEncrypted: false,
      imageCount: 0,
      sourceUrl,
      usedPdfJs: false,
    };
  }

  const headerVersion = headerMatch[1];

  // 1. Primary Method: 100% browser-native, zero-worker PDF stream & image parser
  const nativeDoc = await parsePdfWithNativeEngine(data);
  if (nativeDoc.pageCount > 0) {
    onProgress?.(nativeDoc.pageCount, nativeDoc.pageCount);
  }

  let pdfVersion = nativeDoc.pdfVersion || headerVersion;
  let title = nativeDoc.title;
  let author = nativeDoc.author;
  let creator = nativeDoc.creator;
  let producer = nativeDoc.producer;
  let pageCount = nativeDoc.pageCount;

  const pagesLines: RichTextLine[][] = nativeDoc.pages.map((p) =>
    groupPageItemsIntoRichLines(p.items, p.pageWidth)
  );
  const pagesWidths: number[] = nativeDoc.pages.map((p) => p.pageWidth || 595);
  const pagesImages: NativePdfImageItem[][] = nativeDoc.pages.map((p) => [...p.images]);

  const nativeHasText = pagesLines.some((l) => l.length > 0);
  const unsupportedImagePages = new Set<number>();
  nativeDoc.pages.forEach((p, idx) => {
    if (p.hasUnsupportedImages) {
      unsupportedImagePages.add(idx);
    }
  });

  let usedPdfJsFallback = false;

  // 2. Workerless PDF.js fallback if PDF is encrypted/CJK-empty OR contains JPX/JBIG2/CCITT images
  if (nativeDoc.isEncrypted || !nativeHasText || unsupportedImagePages.size > 0) {
    const needTextFallback = nativeDoc.isEncrypted || !nativeHasText;
    const pdfjsRes = await tryWorkerlessPdfJs(
      data,
      needTextFallback,
      !nativeHasText ? 'all' : unsupportedImagePages,
      onProgress
    );

    if (pdfjsRes) {
      usedPdfJsFallback = true;
      pageCount = pdfjsRes.pageCount || pageCount;
      pdfVersion = pdfjsRes.pdfVersion || pdfVersion;
      title = title || pdfjsRes.title;
      author = author || pdfjsRes.author;
      creator = creator || pdfjsRes.creator;
      producer = producer || pdfjsRes.producer;

      if (needTextFallback && pdfjsRes.pagesText.length > 0) {
        pagesLines.length = 0;
        pagesWidths.length = 0;
        for (const pt of pdfjsRes.pagesText) {
          pagesLines.push(pt.lines);
          pagesWidths.push(pt.width);
        }
      }

      pdfjsRes.pagesImages.forEach((imgs, pageIdx) => {
        if (!pagesImages[pageIdx]) pagesImages[pageIdx] = [];
        if (pagesImages[pageIdx].length === 0) {
          pagesImages[pageIdx].push(...imgs);
        } else {
          // Append fallback images that don't overlap already-decoded native images
          for (const candidate of imgs) {
            const overlaps = pagesImages[pageIdx].some(
              (existing) =>
                Math.abs(existing.x - candidate.x) < 12 &&
                Math.abs(existing.y - candidate.y) < 12
            );
            if (!overlaps) {
              pagesImages[pageIdx].push(candidate);
            }
          }
        }
      });
    }
  }

  // Build formatted HTML across pages (with images interleaved at true Y coordinates)
  const medianFontHeight = computeMedianFontHeight(pagesLines);
  const pageHtmlChunks: string[] = [];
  const plainTextPages: string[] = [];
  let totalImages = 0;

  const totalPageSlots = Math.max(pagesLines.length, pagesImages.length);
  for (let i = 0; i < totalPageSlots; i++) {
    const lines = pagesLines[i] || [];
    const imgs = pagesImages[i] || [];
    const pageW = pagesWidths[i] || 595;
    totalImages += imgs.length;

    const pageHtml = buildPageHtml(lines, imgs, pageW, medianFontHeight);
    if (pageHtml) {
      pageHtmlChunks.push(pageHtml);
      if (lines.length > 0) {
        plainTextPages.push(lines.map((l) => l.text).join('\n'));
      }
    }
  }

  if (pageHtmlChunks.length > 0 || !nativeDoc.isEncrypted) {
    const extractedText = plainTextPages.join('\n\n').trim();
    const wordCount = extractedText ? extractedText.split(/\s+/).filter(Boolean).length : 0;
    const cleanTitle = title || fileName.replace(/\.[^/.]+$/, '');

    const extractedHtml =
      pageHtmlChunks.length > 0
        ? pageHtmlChunks.join('<hr class="word-page-break" />')
        : [
            `<h1>${escapeHtmlText(cleanTitle)}</h1>`,
            `<blockquote>This PDF (${pageCount} ${
              pageCount === 1 ? 'page' : 'pages'
            }) contains vector outlines or encrypted streams with no selectable text layer.</blockquote>`,
          ].join('');

    const result: PdfInspectionResult = {
      fileName,
      fileSizeBytes,
      pdfVersion,
      isValidPdf: true,
      pageCount: pageCount || 1,
      title,
      author,
      creator,
      producer,
      extractedText,
      extractedHtml,
      isCompressedOrEncrypted: nativeDoc.isEncrypted,
      wordCount,
      imageCount: totalImages,
      sourceUrl,
      usedPdfJs: usedPdfJsFallback,
      importedAt: Date.now(),
    };

    await savePdfImportCache(result);
    return result;
  }

  if (nativeDoc.isEncrypted) {
    throw new Error(
      `"${fileName}" is encrypted/password-protected and could not be unlocked locally.`
    );
  }

  const fakeFile = new File([data.slice()], fileName, { type: 'application/pdf' });
  const fallback = await inspectPdfFile(fakeFile);
  fallback.usedPdfJs = false;
  fallback.imageCount = 0;
  fallback.sourceUrl = sourceUrl;
  fallback.importedAt = Date.now();
  fallback.wordCount = fallback.extractedText
    ? fallback.extractedText.split(/\s+/).filter(Boolean).length
    : 0;
  await savePdfImportCache(fallback);
  return fallback;
}

/**
 * Import a local .pdf File immediately without confirmation dialogs.
 */
export async function importPdfFile(
  file: File,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<PdfInspectionResult> {
  const buffer = await file.arrayBuffer();
  return importPdfBytes(new Uint8Array(buffer), file.name, file.size, undefined, onProgress);
}

function normalizePdfShareUrl(rawUrl: string): string {
  let url = rawUrl.trim();
  if (!url) return url;
  if (!/^(https?:\/\/|blob:|data:)/i.test(url)) {
    url = `https://${url}`;
  }
  if (/^https?:\/\/(www\.)?dropbox\.com\//i.test(url)) {
    return url.includes('dl=0')
      ? url.replace(/dl=0/i, 'dl=1')
      : url.includes('?')
      ? `${url}&dl=1`
      : `${url}?dl=1`;
  }
  const ghBlob = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (ghBlob) {
    return `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
  }
  const gdrive = url.match(/^https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (gdrive) {
    return `https://drive.google.com/uc?export=download&id=${gdrive[1]}`;
  }
  return url;
}

/**
 * Import a remote web .pdf link (http/https/blob/data) and save the link to localStorage.
 */
export async function importPdfFromUrl(
  rawUrl: string,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<PdfInspectionResult> {
  const inputTrimmed = (rawUrl || '').trim();
  if (!inputTrimmed) {
    throw new Error('Please enter a valid PDF web link.');
  }

  const trimmed = normalizePdfShareUrl(inputTrimmed);

  if (!/^(https?:\/\/|blob:|data:application\/pdf)/i.test(trimmed)) {
    throw new Error('Only http://, https://, blob:, or PDF data links are supported.');
  }

  savePdfImportUrl(inputTrimmed);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), URL_FETCH_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(trimmed, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err?.name === 'AbortError') {
      throw new Error('Timed out while downloading the PDF link (20s limit).');
    }
    throw new Error(
      'Could not download PDF link directly due to browser CORS or network restrictions. Download the .pdf file and drop it in instead.'
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new Error(`PDF link returned HTTP ${response.status} (${response.statusText || 'Error'}).`);
  }

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const headSample = new TextDecoder('latin1').decode(bytes.slice(0, 512)).trimStart();
  if (/^<!doctype\s+html|^<html\b/i.test(headSample)) {
    throw new Error(
      'The link returned an HTML web page instead of a raw .pdf file. Use a direct PDF URL ending in .pdf.'
    );
  }

  if (!/%PDF-\d\.\d/.test(headSample) && !/%PDF-/.test(new TextDecoder('latin1').decode(bytes.slice(0, 1024)))) {
    throw new Error('The downloaded link does not contain valid %PDF file data.');
  }

  let derivedName = 'web-document.pdf';
  if (!trimmed.startsWith('data:')) {
    try {
      const parsed = new URL(trimmed);
      const lastSeg = parsed.pathname.split('/').filter(Boolean).pop();
      if (lastSeg) {
        const cleanSeg = decodeURIComponent(lastSeg).replace(/[?#].*$/, '');
        derivedName = cleanSeg.toLowerCase().endsWith('.pdf') ? cleanSeg : `${cleanSeg}.pdf`;
      }
    } catch {
      // keep default filename
    }
  }

  return importPdfBytes(bytes, derivedName, bytes.byteLength, trimmed, onProgress);
}
