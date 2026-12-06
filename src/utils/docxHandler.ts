import JSZip from 'jszip';
import mammoth from 'mammoth';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  ImageRun,
  AlignmentType,
  UnderlineType,
  ShadingType,
  ExternalHyperlink,
  LevelFormat,
  PageBreak,
} from 'docx';
import {
  base64ToUint8Array,
  escapeHtmlText,
  sanitizeImportedHtml,
  sanitizeUrl,
} from './htmlSanitizer';

export interface DocxZipEntry {
  name: string;
  size: number;
  compressedSize?: number;
  isDir: boolean;
  date?: Date;
}

export interface DocxExtractedMedia {
  name: string;
  dataUrl: string;
  sizeBytes: number;
  mimeType: string;
  width?: number;
  height?: number;
}

export interface DocxInspectionResult {
  fileName: string;
  fileSizeBytes: number;
  totalEntries: number;
  entries: DocxZipEntry[];
  media: DocxExtractedMedia[];
  documentXmlSnippet: string;
  htmlContent: string;
  sourceFormat?: 'docx' | 'doc-ole2' | 'doc-rtf' | 'doc-html' | 'doc-xml' | 'doc-text';
  extractedStylesCount?: {
    coloredRuns: number;
    customSizedRuns: number;
    boldRuns: number;
    imagesCount: number;
    tablesCount: number;
    emptyLinesCollapsed?: number;
  };
}

/**
 * Word w:highlight named color palette -> valid CSS hex colors
 */
const WORD_HIGHLIGHT_COLOR_MAP: Record<string, string> = {
  yellow: '#fef08a',
  green: '#86efac',
  cyan: '#67e8f9',
  magenta: '#f0abfc',
  blue: '#93c5fd',
  red: '#fca5a5',
  darkblue: '#1e3a8a',
  darkcyan: '#155e75',
  darkgreen: '#166534',
  darkmagenta: '#86198f',
  darkred: '#991b1b',
  darkyellow: '#a16207',
  darkgray: '#4b5563',
  lightgray: '#e5e7eb',
  black: '#000000',
  white: '#ffffff',
};

function mapWordHighlightToCss(val?: string | null): string | null {
  if (!val) return null;
  const clean = val.trim().toLowerCase();
  if (!clean || clean === 'none') return null;
  return WORD_HIGHLIGHT_COLOR_MAP[clean] || clean;
}

/**
 * CSS Color to 6-character Hex string (e.g. "185ABD") for DOCX
 */
export function cssColorToHex(colorStr?: string | null): string | undefined {
  if (!colorStr) return undefined;
  const c = colorStr.trim();
  if (!c || c === 'inherit' || c === 'transparent' || c === 'initial') return undefined;

  if (c.startsWith('#')) {
    let hex = c.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((ch) => ch + ch)
        .join('');
    }
    if (/^[0-9a-fA-F]{6}$/.test(hex.slice(0, 6))) {
      return hex.slice(0, 6).toUpperCase();
    }
    return undefined;
  }

  const rgbMatch = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
  if (rgbMatch) {
    if (rgbMatch[4] !== undefined && parseFloat(rgbMatch[4]) === 0) {
      return undefined;
    }
    const r = Math.min(255, parseInt(rgbMatch[1], 10)).toString(16).padStart(2, '0');
    const g = Math.min(255, parseInt(rgbMatch[2], 10)).toString(16).padStart(2, '0');
    const b = Math.min(255, parseInt(rgbMatch[3], 10)).toString(16).padStart(2, '0');
    return (r + g + b).toUpperCase();
  }

  const namedColors: Record<string, string> = {
    black: '000000',
    white: 'FFFFFF',
    red: 'DC2626',
    blue: '185ABD',
    green: '16A34A',
    yellow: 'FACC15',
    orange: 'EA580C',
    purple: '9333EA',
    pink: 'EC4899',
    gray: '6B7280',
    grey: '6B7280',
    slate: '475569',
  };
  return namedColors[c.toLowerCase()];
}

/**
 * Convert CSS font size string (e.g. "14pt", "24px", "1.5rem") to DOCX half-points (e.g. 28)
 */
export function fontSizeToHalfPoints(sizeStr?: string | null): number | undefined {
  if (!sizeStr) return undefined;
  const s = sizeStr.trim().toLowerCase();
  if (s.endsWith('pt')) {
    const val = parseFloat(s);
    return isNaN(val) ? undefined : Math.round(val * 2);
  }
  if (s.endsWith('px')) {
    const px = parseFloat(s);
    return isNaN(px) ? undefined : Math.round(((px * 72) / 96) * 2);
  }
  if (s.endsWith('rem') || s.endsWith('em')) {
    const em = parseFloat(s);
    return isNaN(em) ? undefined : Math.round(em * 12 * 2);
  }
  const num = parseFloat(s);
  return isNaN(num) ? undefined : Math.round(num * 2);
}

/**
 * Convert image (data URL or URL) to a standard DOCX-compatible binary format and detect type
 */
async function processImageForDocx(
  src: string
): Promise<{ bytes: Uint8Array; type: 'png' | 'jpg' | 'gif' } | null> {
  try {
    if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) {
      return { bytes: base64ToUint8Array(src), type: 'jpg' };
    }
    if (src.startsWith('data:image/gif')) {
      return { bytes: base64ToUint8Array(src), type: 'gif' };
    }
    if (src.startsWith('data:image/png')) {
      return { bytes: base64ToUint8Array(src), type: 'png' };
    }

    // Try rasterizing to PNG via Canvas with timeout
    const rasterized = await new Promise<{ bytes: Uint8Array; type: 'png' } | null>((resolve) => {
      let settled = false;
      const done = (val: { bytes: Uint8Array; type: 'png' } | null) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      };
      const timer = setTimeout(() => done(null), 6000);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const w = img.naturalWidth || 450;
          const h = img.naturalHeight || 300;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            const pngUrl = canvas.toDataURL('image/png');
            done({ bytes: base64ToUint8Array(pngUrl), type: 'png' });
            return;
          }
        } catch {
          // fallback below
        }
        done(null);
      };
      img.onerror = () => done(null);
      img.src = src;
    });

    if (rasterized) return rasterized;

    // Fallback: direct fetch if HTTP/blob (with timeout so offline URLs don't stall export)
    if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      try {
        const resp = await fetch(src, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (resp.ok) {
          const blob = await resp.blob();
          const buf = await blob.arrayBuffer();
          const bytes = new Uint8Array(buf);
          const type =
            blob.type === 'image/jpeg' || blob.type === 'image/jpg'
              ? 'jpg'
              : blob.type === 'image/gif'
              ? 'gif'
              : 'png';
          return { bytes, type };
        }
      } catch {
        clearTimeout(timeoutId);
      }
    }

    return null;
  } catch (err) {
    console.warn('Could not process image for DOCX export:', err);
    return null;
  }
}

/**
 * Measure image intrinsic and scaled dimensions preserving aspect ratio
 * Max page printable width is ~580px
 */
export async function getImageDimensions(
  src: string,
  imgEl?: HTMLImageElement
): Promise<{ width: number; height: number }> {
  let width = 0;
  let height = 0;

  if (imgEl) {
    const attrW = imgEl.getAttribute('width');
    const attrH = imgEl.getAttribute('height');
    if (attrW && !attrW.includes('%')) width = parseInt(attrW, 10) || 0;
    if (attrH && !attrH.includes('%')) height = parseInt(attrH, 10) || 0;

    if (!width && imgEl.style.width && imgEl.style.width.endsWith('px')) {
      width = parseInt(imgEl.style.width, 10) || 0;
    }
    if (!height && imgEl.style.height && imgEl.style.height.endsWith('px')) {
      height = parseInt(imgEl.style.height, 10) || 0;
    }

    if (imgEl.naturalWidth && !width) width = imgEl.naturalWidth;
    if (imgEl.naturalHeight && !height) height = imgEl.naturalHeight;
  }

  if (width > 0 && height > 0) {
    const maxWidth = 580;
    if (width > maxWidth) {
      height = Math.round((height * maxWidth) / width);
      width = maxWidth;
    }
    return { width, height };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (w: number, h: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const maxWidth = 580;
      let finalW = w;
      let finalH = h;
      if (finalW > maxWidth) {
        finalH = Math.round((finalH * maxWidth) / finalW);
        finalW = maxWidth;
      }
      resolve({ width: finalW, height: finalH });
    };
    const timer = setTimeout(() => finish(450, 280), 4000);

    const img = new Image();
    img.onload = () => {
      finish(img.naturalWidth || 450, img.naturalHeight || 300);
    };
    img.onerror = () => {
      finish(450, 280);
    };
    img.src = src;
  });
}

// Namespace-safe XML traversal helpers
function getXmlLocalName(node: Element): string {
  return (node.localName || node.tagName.split(':').pop() || '').toLowerCase();
}

function getDirectXmlChildren(parent: Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  return Array.from(parent.children).filter((c) => getXmlLocalName(c) === target);
}

function findDirectXmlChild(parent: Element, localName: string): Element | undefined {
  const target = localName.toLowerCase();
  return Array.from(parent.children).find((c) => getXmlLocalName(c) === target);
}

function findDescendantXml(parent: Element, localName: string): Element | undefined {
  const target = localName.toLowerCase();
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (getXmlLocalName(all[i]) === target) return all[i];
  }
  return undefined;
}

function findDescendantsXml(parent: Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  const matches: Element[] = [];
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (getXmlLocalName(all[i]) === target) matches.push(all[i]);
  }
  return matches;
}

function getXmlAttr(el: Element | undefined | null, attrLocalName: string): string | null {
  if (!el) return null;
  const direct = el.getAttribute(`w:${attrLocalName}`) || el.getAttribute(`r:${attrLocalName}`) || el.getAttribute(attrLocalName);
  if (direct !== null) return direct;
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    const local = (attr.localName || attr.name.split(':').pop() || '').toLowerCase();
    if (local === attrLocalName.toLowerCase()) return attr.value;
  }
  return null;
}

/**
 * Parses word/numbering.xml to map numId -> 'ol' | 'ul'
 */
function parseNumberingXml(numberingXmlText: string): Map<string, 'ol' | 'ul'> {
  const numMap = new Map<string, 'ol' | 'ul'>();
  if (!numberingXmlText) return numMap;

  try {
    const doc = new DOMParser().parseFromString(numberingXmlText, 'application/xml');
    const abstractFormats = new Map<string, 'ol' | 'ul'>();

    const abstractNums = findDescendantsXml(doc.documentElement, 'abstractNum');
    for (const abs of abstractNums) {
      const absId = getXmlAttr(abs, 'abstractNumId');
      if (!absId) continue;
      const lvl = findDescendantXml(abs, 'lvl');
      const numFmt = lvl ? findDescendantXml(lvl, 'numFmt') : undefined;
      const val = getXmlAttr(numFmt, 'val')?.toLowerCase() || 'bullet';
      abstractFormats.set(absId, val === 'bullet' ? 'ul' : 'ol');
    }

    const nums = findDescendantsXml(doc.documentElement, 'num');
    for (const num of nums) {
      const numId = getXmlAttr(num, 'numId');
      const absRef = findDescendantXml(num, 'abstractNumId');
      const absId = getXmlAttr(absRef, 'val');
      if (numId && absId && abstractFormats.has(absId)) {
        numMap.set(numId, abstractFormats.get(absId)!);
      }
    }
  } catch (err) {
    console.warn('Could not parse numbering.xml:', err);
  }

  return numMap;
}

/**
 * Check whether an HTML fragment contains visible text or non-empty media (img/hr/table).
 * Prevents whitespace, &nbsp;, and lone <br/> runs from masquerading as content.
 */
function hasVisibleHtmlContent(fragment: string): boolean {
  if (!fragment) return false;
  if (/<img\b|<hr\b|<table\b/i.test(fragment)) return true;
  const plainText = fragment
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&#160;|&#xa0;|\u00a0|\u200b|\ufeff/gi, '')
    .trim();
  return plainText.length > 0;
}

/**
 * Post-import DOM normalizer that prevents stacked empty lines when loading
 * .docx or .doc files into TipTap:
 * - Converts <p><br/></p> spacer paragraphs to <p></p>
 * - Drops leading/trailing empty paragraphs and empty spacers inside table cells
 * - Drops empty spacer paragraphs immediately adjacent to headings, tables, lists, blockquotes, and hr
 * - Collapses consecutive empty spacer paragraphs into at most 1 clean <p></p>
 */
export function normalizeImportedDocHtml(rawHtml: string): {
  html: string;
  emptyLinesCollapsed: number;
} {
  const sanitized = sanitizeImportedHtml(rawHtml);
  if (typeof DOMParser === 'undefined') {
    return { html: sanitized, emptyLinesCollapsed: 0 };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(sanitized, 'text/html');
  const body = doc.body;
  if (!body) return { html: sanitized, emptyLinesCollapsed: 0 };

  let emptyLinesCollapsed = 0;

  const isEmptyBlockEl = (el: Element): boolean => {
    const tag = el.tagName.toLowerCase();
    if (tag !== 'p' && tag !== 'div') return false;
    if (el.querySelector('img, table, hr, iframe, svg, video, audio')) return false;
    const text = (el.textContent || '').replace(/[\u00a0\u200b\ufeff\s]+/g, '');
    return text.length === 0;
  };

  // 1. Clean empty paragraphs inside table cells & normalize soft <br> runs inside content paragraphs
  for (const cell of Array.from(body.querySelectorAll('td, th'))) {
    const cellBlocks = Array.from(cell.children);
    let nonEmptyRemaining = cellBlocks.filter((c) => !isEmptyBlockEl(c)).length;
    for (const child of cellBlocks) {
      if (isEmptyBlockEl(child) && nonEmptyRemaining > 0) {
        child.remove();
        emptyLinesCollapsed++;
      } else if (child.tagName.toLowerCase() === 'p' && isEmptyBlockEl(child)) {
        child.innerHTML = '';
      }
    }
  }

  // 2. Clean leading/trailing/duplicate <br> inside non-empty paragraphs
  for (const p of Array.from(body.querySelectorAll('p, div, li, blockquote p'))) {
    if (p.querySelector('table, img, hr, svg')) continue;
    if (isEmptyBlockEl(p)) {
      if (p.innerHTML !== '') {
        p.innerHTML = '';
      }
      continue;
    }
    const cleanedInner = p.innerHTML
      .replace(/^(?:<br\s*\/?>|\s|&nbsp;)+/i, '')
      .replace(/(?:<br\s*\/?>|\s|&nbsp;)+$/i, '')
      .replace(/(?:<br\s*\/?>\s*){2,}/gi, '<br />');
    if (cleanedInner !== p.innerHTML) {
      p.innerHTML = cleanedInner;
    }
  }

  // 3. Collapse leading, trailing, consecutive, and structural-adjacent empty blocks
  const isStructuralBlock = (el: Element): boolean => {
    const t = el.tagName.toLowerCase();
    return (
      t === 'h1' ||
      t === 'h2' ||
      t === 'h3' ||
      t === 'h4' ||
      t === 'h5' ||
      t === 'h6' ||
      t === 'table' ||
      t === 'hr' ||
      t === 'ul' ||
      t === 'ol' ||
      t === 'blockquote'
    );
  };

  const topChildren = Array.from(body.children);
  let prevWasBlank = true; // true so leading empty paragraphs are dropped
  let prevWasStructural = true;

  for (let i = 0; i < topChildren.length; i++) {
    const el = topChildren[i];
    if (isEmptyBlockEl(el)) {
      // Find next non-empty sibling
      let nextReal: Element | null = null;
      for (let j = i + 1; j < topChildren.length; j++) {
        if (!isEmptyBlockEl(topChildren[j])) {
          nextReal = topChildren[j];
          break;
        }
      }

      if (
        prevWasBlank ||
        prevWasStructural ||
        !nextReal ||
        isStructuralBlock(nextReal)
      ) {
        el.remove();
        emptyLinesCollapsed++;
      } else {
        el.innerHTML = '';
        prevWasBlank = true;
        prevWasStructural = false;
      }
    } else {
      prevWasBlank = false;
      prevWasStructural = isStructuralBlock(el);
    }
  }

  const finalHtml = body.innerHTML.trim();
  return {
    html: finalHtml || '<p></p>',
    emptyLinesCollapsed,
  };
}

/**
 * High-Fidelity OpenXML to HTML Converter
 */
export function openXmlToHtml(
  xmlString: string,
  relMap: Map<string, string>,
  mediaMap: Map<string, DocxExtractedMedia>,
  numberingMap?: Map<string, 'ol' | 'ul'>
): {
  html: string;
  stats: {
    coloredRuns: number;
    customSizedRuns: number;
    boldRuns: number;
    imagesCount: number;
    tablesCount: number;
    emptyLinesCollapsed: number;
  };
} {
  const stats = {
    coloredRuns: 0,
    customSizedRuns: 0,
    boldRuns: 0,
    imagesCount: 0,
    tablesCount: 0,
    emptyLinesCollapsed: 0,
  };

  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlString, 'application/xml');
  const body = findDescendantXml(xmlDoc.documentElement, 'body');

  if (!body) {
    return { html: '', stats };
  }

  const escapeHtml = (text: string) =>
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

  // Parse a single run (w:r)
  const parseRun = (rNode: Element): string => {
    // Images inside w:drawing or w:pict
    const drawing = findDescendantXml(rNode, 'drawing') || findDescendantXml(rNode, 'pict');
    if (drawing) {
      const blip = findDescendantXml(drawing, 'blip');
      const imagedata = findDescendantXml(drawing, 'imagedata');
      const rId = getXmlAttr(blip, 'embed') || getXmlAttr(imagedata, 'id');

      if (rId && relMap.has(rId)) {
        const mediaPath = relMap.get(rId)!;
        const normalizedName = mediaPath.replace(/^.*[\\/]/, '');
        const media = mediaMap.get(normalizedName) || mediaMap.get(mediaPath);

        if (media) {
          stats.imagesCount++;
          const extent = findDescendantXml(drawing, 'extent');
          let widthStyle = 'max-width: 100%; height: auto;';
          let widthAttr = '';
          let heightAttr = '';

          if (extent) {
            const cx = parseInt(extent.getAttribute('cx') || '0', 10);
            const cy = parseInt(extent.getAttribute('cy') || '0', 10);
            if (cx > 0 && cy > 0) {
              const wPx = Math.round(cx / 9525);
              const hPx = Math.round(cy / 9525);
              widthAttr = ` width="${wPx}"`;
              heightAttr = ` height="${hPx}"`;
              widthStyle = `width: ${wPx}px; max-width: 100%; height: auto;`;
            }
          }

          return `<img src="${media.dataUrl}" alt="${escapeHtml(media.name)}"${widthAttr}${heightAttr} style="${widthStyle} border-radius: 4px; margin: 8px 0; display: inline-block;" />`;
        }
      }
    }

    // Sequential text, breaks, tabs inside run
    let textHtml = '';
    for (const child of Array.from(rNode.children)) {
      const local = getXmlLocalName(child);
      if (local === 't' || local === 'deltext') {
        textHtml += escapeHtml(child.textContent || '');
      } else if (local === 'br') {
        const brType = getXmlAttr(child, 'type');
        if (brType === 'page') {
          return '<hr class="word-page-break" />';
        }
        textHtml += '<br/>';
      } else if (local === 'tab') {
        textHtml += '&nbsp;&nbsp;&nbsp;&nbsp;';
      }
    }

    if (!textHtml) return '';

    const rPr = findDirectXmlChild(rNode, 'rPr');
    let isBold = false;
    let isItalic = false;
    let isUnderline = false;
    let isStrike = false;
    let vertAlign: 'superscript' | 'subscript' | null = null;
    let color: string | null = null;
    let fontSizePt: number | null = null;
    let fontFamily: string | null = null;
    let highlight: string | null = null;

    if (rPr) {
      const bNode = findDirectXmlChild(rPr, 'b');
      if (bNode) {
        const val = getXmlAttr(bNode, 'val');
        if (val !== '0' && val !== 'false') {
          isBold = true;
          stats.boldRuns++;
        }
      }

      const iNode = findDirectXmlChild(rPr, 'i');
      if (iNode) {
        const val = getXmlAttr(iNode, 'val');
        if (val !== '0' && val !== 'false') isItalic = true;
      }

      const uNode = findDirectXmlChild(rPr, 'u');
      if (uNode) {
        const val = getXmlAttr(uNode, 'val');
        if (val && val !== 'none') isUnderline = true;
      }

      if (findDirectXmlChild(rPr, 'strike') || findDirectXmlChild(rPr, 'dstrike')) {
        isStrike = true;
      }

      const vaNode = findDirectXmlChild(rPr, 'vertAlign');
      const vaVal = getXmlAttr(vaNode, 'val')?.toLowerCase();
      if (vaVal === 'superscript') vertAlign = 'superscript';
      else if (vaVal === 'subscript') vertAlign = 'subscript';

      const colorNode = findDirectXmlChild(rPr, 'color');
      if (colorNode) {
        const val = getXmlAttr(colorNode, 'val');
        if (val && val !== 'auto' && val !== '000000') {
          color = `#${val}`;
          stats.coloredRuns++;
        }
      }

      const szNode = findDirectXmlChild(rPr, 'sz');
      if (szNode) {
        const val = getXmlAttr(szNode, 'val');
        if (val) {
          const halfPoints = parseInt(val, 10);
          if (!isNaN(halfPoints) && halfPoints > 0) {
            fontSizePt = halfPoints / 2;
            stats.customSizedRuns++;
          }
        }
      }

      const fontsNode = findDirectXmlChild(rPr, 'rFonts');
      if (fontsNode) {
        fontFamily =
          getXmlAttr(fontsNode, 'ascii') ||
          getXmlAttr(fontsNode, 'hAnsi') ||
          getXmlAttr(fontsNode, 'cs');
      }

      const hlNode = findDirectXmlChild(rPr, 'highlight');
      if (hlNode) {
        highlight = mapWordHighlightToCss(getXmlAttr(hlNode, 'val'));
      }
      if (!highlight) {
        const shdNode = findDirectXmlChild(rPr, 'shd');
        const fill = getXmlAttr(shdNode, 'fill');
        if (fill && fill !== 'auto' && fill.toLowerCase() !== 'ffffff') {
          highlight = `#${fill}`;
        }
      }
    }

    let inner = textHtml;
    if (vertAlign === 'superscript') inner = `<sup>${inner}</sup>`;
    else if (vertAlign === 'subscript') inner = `<sub>${inner}</sub>`;
    if (isStrike) inner = `<s>${inner}</s>`;
    if (isUnderline) inner = `<u>${inner}</u>`;
    if (isItalic) inner = `<em>${inner}</em>`;
    if (isBold) inner = `<strong>${inner}</strong>`;

    const styles: string[] = [];
    if (color) styles.push(`color: ${color}`);
    if (fontSizePt) styles.push(`font-size: ${fontSizePt}pt`);
    if (fontFamily) styles.push(`font-family: '${escapeHtml(fontFamily)}', sans-serif`);
    if (highlight) styles.push(`background-color: ${highlight}`);

    if (styles.length > 0) {
      return `<span style="${styles.join('; ')}">${inner}</span>`;
    }
    return inner;
  };

  interface ParsedParagraphMeta {
    html: string;
    listType: 'ul' | 'ol' | null;
    numId: string | null;
    contentHtml: string;
    isEmptySpacer: boolean;
    isStructural: boolean;
  }

  const parseParagraphMeta = (pNode: Element): ParsedParagraphMeta => {
    const pPr = findDirectXmlChild(pNode, 'pPr');

    let align = 'left';
    const jc = pPr ? findDirectXmlChild(pPr, 'jc') : undefined;
    if (jc) {
      const val = getXmlAttr(jc, 'val');
      if (val === 'center') align = 'center';
      else if (val === 'right') align = 'right';
      else if (val === 'both') align = 'justify';
    }

    let tagName = 'p';
    let isBlockquote = false;
    const pStyle = pPr ? findDirectXmlChild(pPr, 'pStyle') : undefined;
    if (pStyle) {
      const val = getXmlAttr(pStyle, 'val')?.toLowerCase() || '';
      if (val.includes('heading1') || val === 'title') tagName = 'h1';
      else if (val.includes('heading2') || val === 'subtitle') tagName = 'h2';
      else if (val.includes('heading3')) tagName = 'h3';
      else if (val.includes('heading4')) tagName = 'h4';
      else if (val.includes('quote')) isBlockquote = true;
    }

    const numPr = pPr ? findDirectXmlChild(pPr, 'numPr') : undefined;
    let listType: 'ul' | 'ol' | null = null;
    let numId: string | null = null;
    if (numPr) {
      const numIdNode = findDirectXmlChild(numPr, 'numId');
      numId = getXmlAttr(numIdNode, 'val');
      if (numId !== '0') {
        listType = (numId && numberingMap?.get(numId)) || 'ul';
      }
    }

    // Parse children runs in sequential order
    let content = '';
    for (const child of Array.from(pNode.children)) {
      const name = getXmlLocalName(child);
      if (name === 'r' || name === 'drawing') {
        content += parseRun(child);
      } else if (name === 'hyperlink') {
        const rId = getXmlAttr(child, 'id');
        const anchor = getXmlAttr(child, 'anchor');
        let resolvedHref = '#';
        if (rId && relMap.has(rId)) {
          resolvedHref = sanitizeUrl(relMap.get(rId)!, false);
        } else if (anchor) {
          resolvedHref = `#${anchor}`;
        }

        const subRuns = getDirectXmlChildren(child, 'r');
        let linkText = '';
        for (const sr of subRuns) linkText += parseRun(sr);
        content += `<a href="${escapeHtml(resolvedHref)}">${linkText}</a>`;
      } else if (name === 'ins') {
        for (const sub of getDirectXmlChildren(child, 'r')) {
          content += parseRun(sub);
        }
      }
    }

    if (content === '<hr class="word-page-break" />') {
      return {
        html: content,
        listType: null,
        numId: null,
        contentHtml: content,
        isEmptySpacer: false,
        isStructural: true,
      };
    }

    // Strip redundant leading/trailing <br/> and collapse duplicate <br/> inside runs
    if (!/<img\b|<hr\b/i.test(content)) {
      content = content
        .replace(/^(?:<br\s*\/?>|\s|&nbsp;)+/i, '')
        .replace(/(?:<br\s*\/?>|\s|&nbsp;)+$/i, '')
        .replace(/(?:<br\s*\/?>\s*){2,}/gi, '<br/>');
    }

    if (!hasVisibleHtmlContent(content)) {
      return {
        html: '<p></p>',
        listType: null,
        numId: null,
        contentHtml: '',
        isEmptySpacer: true,
        isStructural: false,
      };
    }

    const pStyles: string[] = [];
    if (align !== 'left') pStyles.push(`text-align: ${align}`);
    const pBdr = pPr ? findDirectXmlChild(pPr, 'pBdr') : undefined;
    if (pBdr && findDirectXmlChild(pBdr, 'left')) {
      isBlockquote = true;
    }

    const styleAttr = pStyles.length > 0 ? ` style="${pStyles.join('; ')}"` : '';

    if (listType) {
      return {
        html: `<li>${content}</li>`,
        listType,
        numId,
        contentHtml: content,
        isEmptySpacer: false,
        isStructural: true,
      };
    }

    if (isBlockquote) {
      return {
        html: `<blockquote><p${styleAttr}>${content}</p></blockquote>`,
        listType: null,
        numId: null,
        contentHtml: content,
        isEmptySpacer: false,
        isStructural: true,
      };
    }

    return {
      html: `<${tagName}${styleAttr}>${content}</${tagName}>`,
      listType: null,
      numId: null,
      contentHtml: content,
      isEmptySpacer: false,
      isStructural: tagName !== 'p',
    };
  };

  // Helper to group consecutive list items and collapse excessive blank spacer paragraphs
  const renderBlockSequence = (elements: Element[], insideTableCell = false): string => {
    let out = '';
    let activeListType: 'ul' | 'ol' | null = null;
    let activeNumId: string | null = null;
    let listItemsBuffer: string[] = [];
    let pendingBlankSpacer = false;
    let previousWasStructural = true; // Drop leading empty spacer paragraphs at document/cell start

    const flushList = () => {
      if (activeListType && listItemsBuffer.length > 0) {
        out += `<${activeListType}>${listItemsBuffer.join('')}</${activeListType}>`;
        previousWasStructural = true;
      }
      activeListType = null;
      activeNumId = null;
      listItemsBuffer = [];
    };

    const flushPendingBlank = (nextIsStructural: boolean) => {
      if (!pendingBlankSpacer) return;
      pendingBlankSpacer = false;
      if (insideTableCell || nextIsStructural) {
        stats.emptyLinesCollapsed++;
      } else {
        out += '<p></p>';
      }
    };

    for (const node of elements) {
      const name = getXmlLocalName(node);
      if (name === 'p') {
        const meta = parseParagraphMeta(node);
        if (meta.isEmptySpacer) {
          flushList();
          if (insideTableCell || previousWasStructural || pendingBlankSpacer) {
            stats.emptyLinesCollapsed++;
          } else {
            pendingBlankSpacer = true;
          }
        } else if (meta.listType) {
          flushPendingBlank(true);
          if (
            activeListType &&
            (activeListType !== meta.listType ||
              (activeNumId && meta.numId && activeNumId !== meta.numId))
          ) {
            flushList();
          }
          activeListType = meta.listType;
          activeNumId = meta.numId;
          listItemsBuffer.push(meta.html);
          previousWasStructural = true;
        } else {
          flushList();
          flushPendingBlank(meta.isStructural);
          out += meta.html;
          previousWasStructural = meta.isStructural;
        }
      } else if (name === 'tbl') {
        flushList();
        flushPendingBlank(true);
        out += parseTable(node);
        previousWasStructural = true;
      }
    }

    flushList();
    if (pendingBlankSpacer) {
      // Drop trailing empty spacer paragraph at document/cell end
      stats.emptyLinesCollapsed++;
      pendingBlankSpacer = false;
    }
    return out;
  };

  // Helper to parse a table (w:tbl) safely handling direct rows/cells without nested table leaks
  const parseTable = (tblNode: Element): string => {
    stats.tablesCount++;
    let tableHtml = '<table style="width: 100%; border-collapse: collapse; margin: 16px 0;"><tbody>';

    const rows = getDirectXmlChildren(tblNode, 'tr');
    for (const tr of rows) {
      const trPr = findDirectXmlChild(tr, 'trPr');
      const isHeaderRow = Boolean(trPr && findDirectXmlChild(trPr, 'tblHeader'));

      tableHtml += '<tr>';
      const cells = getDirectXmlChildren(tr, 'tc');
      for (const tc of cells) {
        const tcPr = findDirectXmlChild(tc, 'tcPr');
        const vMerge = tcPr ? findDirectXmlChild(tcPr, 'vMerge') : undefined;
        // Skip vertically merged continuation cells
        if (vMerge && getXmlAttr(vMerge, 'val') !== 'restart') {
          continue;
        }

        const gridSpan = tcPr ? findDirectXmlChild(tcPr, 'gridSpan') : undefined;
        const colspan = parseInt(getXmlAttr(gridSpan, 'val') || '1', 10) || 1;
        const colspanAttr = colspan > 1 ? ` colspan="${colspan}"` : '';

        const shd = tcPr ? findDirectXmlChild(tcPr, 'shd') : undefined;
        const fill = getXmlAttr(shd, 'fill');

        const cellStyles: string[] = [
          'border: 1px solid #cbd5e1',
          'padding: 8px 12px',
          'vertical-align: top',
        ];

        if (fill && fill !== 'auto') {
          cellStyles.push(`background-color: #${fill}`);
        }

        const cellContent = renderBlockSequence(Array.from(tc.children), true);
        const cellTag = isHeaderRow ? 'th' : 'td';
        tableHtml += `<${cellTag}${colspanAttr} style="${cellStyles.join('; ')}">${cellContent || '&nbsp;'}</${cellTag}>`;
      }
      tableHtml += '</tr>';
    }

    tableHtml += '</tbody></table>';
    return tableHtml;
  };

  const rawRendered = renderBlockSequence(Array.from(body.children), false);
  const normalized = normalizeImportedDocHtml(rawRendered);
  stats.emptyLinesCollapsed += normalized.emptyLinesCollapsed;
  return { html: normalized.html, stats };
}

/**
 * Parse an uploaded .docx file in-memory using JSZip + High-Fidelity OpenXML Engine
 * with fallback to Mammoth.js
 */
export async function parseDocxFile(
  file: File | ArrayBuffer,
  fileName = 'document.docx'
): Promise<DocxInspectionResult> {
  const arrayBuffer = file instanceof File ? await file.arrayBuffer() : file;
  const fileSizeBytes = arrayBuffer.byteLength;

  const zip = await JSZip.loadAsync(arrayBuffer);
  const entries: DocxZipEntry[] = [];
  const media: DocxExtractedMedia[] = [];
  const mediaMap = new Map<string, DocxExtractedMedia>();
  const relMap = new Map<string, string>();
  let documentXmlText = '';
  let numberingXmlText = '';
  let documentXmlSnippet = '';

  const filePromises: Promise<void>[] = [];

  zip.forEach((relativePath, zipEntry) => {
    const rawUncomp = (zipEntry as any)._data?.uncompressedSize;
    const rawComp = (zipEntry as any)._data?.compressedSize;

    const entryRecord: DocxZipEntry = {
      name: relativePath,
      size: typeof rawUncomp === 'number' ? rawUncomp : 0,
      compressedSize: typeof rawComp === 'number' ? rawComp : 0,
      isDir: zipEntry.dir,
      date: zipEntry.date,
    };
    entries.push(entryRecord);

    if (relativePath === 'word/document.xml') {
      filePromises.push(
        zipEntry.async('text').then((text) => {
          documentXmlText = text;
          documentXmlSnippet = text.slice(0, 3000);
          if (!entryRecord.size) entryRecord.size = new Blob([text]).size;
        })
      );
    }

    if (relativePath === 'word/numbering.xml') {
      filePromises.push(
        zipEntry.async('text').then((text) => {
          numberingXmlText = text;
        })
      );
    }

    if (relativePath === 'word/_rels/document.xml.rels') {
      filePromises.push(
        zipEntry.async('text').then((relsText) => {
          const parser = new DOMParser();
          const relsDoc = parser.parseFromString(relsText, 'application/xml');
          const relElements = findDescendantsXml(relsDoc.documentElement, 'relationship');
          for (const rel of relElements) {
            const id = rel.getAttribute('Id') || rel.getAttribute('id');
            const target = rel.getAttribute('Target') || rel.getAttribute('target');
            if (id && target) {
              relMap.set(id, target);
            }
          }
        })
      );
    }

    if (relativePath.startsWith('word/media/') && !zipEntry.dir) {
      const fileNameOnly = relativePath.replace('word/media/', '');
      const ext = fileNameOnly.split('.').pop()?.toLowerCase() || 'png';
      let mimeType = 'image/png';
      if (ext === 'jpg' || ext === 'jpeg') mimeType = 'image/jpeg';
      else if (ext === 'gif') mimeType = 'image/gif';
      else if (ext === 'svg') mimeType = 'image/svg+xml';
      else if (ext === 'webp') mimeType = 'image/webp';

      filePromises.push(
        zipEntry.async('base64').then((base64) => {
          const dataUrl = `data:${mimeType};base64,${base64}`;
          const approxSize = Math.round((base64.length * 3) / 4);
          if (!entryRecord.size) entryRecord.size = approxSize;
          const item: DocxExtractedMedia = {
            name: fileNameOnly,
            dataUrl,
            sizeBytes: approxSize,
            mimeType,
          };
          media.push(item);
          mediaMap.set(fileNameOnly, item);
          mediaMap.set(relativePath, item);
          mediaMap.set(`media/${fileNameOnly}`, item);
        })
      );
    }
  });

  await Promise.all(filePromises);

  let htmlContent = '';
  let extractedStats = {
    coloredRuns: 0,
    customSizedRuns: 0,
    boldRuns: 0,
    imagesCount: 0,
    tablesCount: 0,
    emptyLinesCollapsed: 0,
  };

  if (documentXmlText) {
    try {
      const numberingMap = parseNumberingXml(numberingXmlText);
      const openXmlResult = openXmlToHtml(documentXmlText, relMap, mediaMap, numberingMap);
      if (openXmlResult.html && hasVisibleHtmlContent(openXmlResult.html)) {
        htmlContent = openXmlResult.html;
        extractedStats = openXmlResult.stats;
      }
    } catch (err) {
      console.warn('OpenXML custom parser warning, falling back to Mammoth:', err);
    }
  }

  if (!htmlContent) {
    try {
      const mammothResult = await (mammoth as any).convertToHtml(
        { arrayBuffer },
        {
          ignoreEmptyParagraphs: true,
          styleMap: ['u => u', 'strike => s', 'highlight => mark'],
          convertImage: (mammoth as any).images.imgElement((image: any) => {
            return image.read('base64').then((imageBuffer: string) => {
              return {
                src: `data:${image.contentType};base64,${imageBuffer}`,
              };
            });
          }),
        }
      );
      const normalized = normalizeImportedDocHtml(mammothResult.value || '');
      htmlContent = normalized.html;
      extractedStats.emptyLinesCollapsed += normalized.emptyLinesCollapsed;
    } catch (err) {
      console.error('Mammoth conversion error:', err);
      htmlContent = `<p>Document parsed (${entries.length} files in archive).</p>`;
    }
  }

  entries.sort((a, b) => {
    if (a.isDir && !b.isDir) return -1;
    if (!a.isDir && b.isDir) return 1;
    return a.name.localeCompare(b.name);
  });

  return {
    fileName,
    fileSizeBytes,
    totalEntries: entries.length,
    entries,
    media,
    documentXmlSnippet,
    htmlContent,
    sourceFormat: 'docx',
    extractedStylesCount: extractedStats,
  };
}

/**
 * High-Fidelity Export from HTML string to real ECMA-376 .docx file
 */
export async function exportDocxFromHtml(html: string, title = 'Document'): Promise<Blob> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const body = doc.body;

  const docxChildren: any[] = [];

  interface InlineStyleState {
    bold?: boolean;
    italics?: boolean;
    underline?: boolean;
    strike?: boolean;
    subScript?: boolean;
    superScript?: boolean;
    color?: string;
    size?: number;
    font?: string;
    shading?: string;
  }

  const processInlineNodes = async (
    parentElement: HTMLElement | ChildNode,
    inheritedStyles: InlineStyleState = {}
  ): Promise<any[]> => {
    const runs: any[] = [];

    for (const child of Array.from(parentElement.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent;
        if (text) {
          const runOptions: any = {
            text,
            bold: inheritedStyles.bold,
            italics: inheritedStyles.italics,
            strike: inheritedStyles.strike,
            subScript: inheritedStyles.subScript,
            superScript: inheritedStyles.superScript,
          };
          if (inheritedStyles.underline) {
            runOptions.underline = { type: UnderlineType.SINGLE };
          }
          if (inheritedStyles.color) runOptions.color = inheritedStyles.color;
          if (inheritedStyles.size) runOptions.size = inheritedStyles.size;
          if (inheritedStyles.font) runOptions.font = inheritedStyles.font;
          if (inheritedStyles.shading) {
            runOptions.shading = {
              fill: inheritedStyles.shading,
              type: ShadingType.CLEAR,
            };
          }
          runs.push(new TextRun(runOptions));
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        const tagName = el.tagName.toLowerCase();

        // Skip raw checkbox inputs inside task lists
        if (tagName === 'input' && (el as HTMLInputElement).type === 'checkbox') {
          continue;
        }

        if (tagName === 'br') {
          runs.push(new TextRun({ break: 1 }));
          continue;
        }

        // TipTap inline Math node
        if (
          (tagName === 'span' && el.getAttribute('data-type') === 'math-inline') ||
          el.classList.contains('tiptap-math-inline')
        ) {
          const latex = el.getAttribute('data-latex') || el.textContent || '';
          if (latex) {
            runs.push(
              new TextRun({
                text: latex,
                font: 'Cambria Math',
                italics: true,
                color: inheritedStyles.color || '1E3A8A',
              })
            );
          }
          continue;
        }

        // Inline image
        if (tagName === 'img') {
          const imgEl = el as HTMLImageElement;
          const src = imgEl.getAttribute('src') || imgEl.src;
          if (src) {
            const imgData = await processImageForDocx(src);
            if (imgData && imgData.bytes.length > 0) {
              const dims = await getImageDimensions(src, imgEl);
              runs.push(
                new ImageRun({
                  data: imgData.bytes,
                  transformation: {
                    width: dims.width,
                    height: dims.height,
                  },
                  type: imgData.type,
                })
              );
            }
          }
          continue;
        }

        // Hyperlink
        if (tagName === 'a') {
          const href = sanitizeUrl(el.getAttribute('href'), false);
          const linkRuns = await processInlineNodes(el, {
            ...inheritedStyles,
            color: inheritedStyles.color || '185ABD',
            underline: true,
          });
          if (href && href !== '#' && (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:'))) {
            runs.push(
              new ExternalHyperlink({
                link: href,
                children: linkRuns.length > 0 ? linkRuns : [new TextRun({ text: href })],
              })
            );
          } else {
            runs.push(...linkRuns);
          }
          continue;
        }

        const currentStyles: InlineStyleState = { ...inheritedStyles };

        if (
          tagName === 'strong' ||
          tagName === 'b' ||
          el.style.fontWeight === 'bold' ||
          parseInt(el.style.fontWeight || '0', 10) >= 600
        ) {
          currentStyles.bold = true;
        }
        if (tagName === 'em' || tagName === 'i' || el.style.fontStyle === 'italic') {
          currentStyles.italics = true;
        }
        if (tagName === 'u' || el.style.textDecoration?.includes('underline')) {
          currentStyles.underline = true;
        }
        if (
          tagName === 's' ||
          tagName === 'del' ||
          tagName === 'strike' ||
          el.style.textDecoration?.includes('line-through')
        ) {
          currentStyles.strike = true;
        }
        if (tagName === 'sub') {
          currentStyles.subScript = true;
          currentStyles.superScript = false;
        }
        if (tagName === 'sup') {
          currentStyles.superScript = true;
          currentStyles.subScript = false;
        }
        if (tagName === 'code') {
          currentStyles.font = 'Courier New';
          currentStyles.shading = currentStyles.shading || 'F1F5F9';
        }

        const hexColor = cssColorToHex(el.style.color);
        if (hexColor) currentStyles.color = hexColor;

        const halfPts = fontSizeToHalfPoints(el.style.fontSize);
        if (halfPts) currentStyles.size = halfPts;

        if (el.style.fontFamily) {
          currentStyles.font = el.style.fontFamily.replace(/['"]/g, '').split(',')[0].trim();
        }

        const bgHex = cssColorToHex(el.style.backgroundColor);
        if (bgHex) currentStyles.shading = bgHex;
        if (tagName === 'mark') currentStyles.shading = currentStyles.shading || 'FEF08A';

        const subRuns = await processInlineNodes(el, currentStyles);
        runs.push(...subRuns);
      }
    }

    return runs;
  };

  const getAlignment = (el: HTMLElement): (typeof AlignmentType)[keyof typeof AlignmentType] => {
    const align = (el.style.textAlign || el.getAttribute('align') || '').toLowerCase();
    if (align === 'center') return AlignmentType.CENTER;
    if (align === 'right') return AlignmentType.RIGHT;
    if (align === 'justify') return AlignmentType.JUSTIFIED;
    return AlignmentType.LEFT;
  };

  // Helper: collect inline runs for a list item excluding nested <ul>/<ol>
  const collectLiOwnInlineRuns = async (li: HTMLElement, prefixText?: string): Promise<any[]> => {
    const runs: any[] = [];
    if (prefixText) {
      runs.push(new TextRun({ text: prefixText, bold: true }));
    }

    for (const child of Array.from(li.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.textContent) {
          runs.push(new TextRun({ text: child.textContent }));
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        const tag = el.tagName.toLowerCase();
        if (tag === 'ul' || tag === 'ol' || tag === 'label') continue;
        if (tag === 'div' || tag === 'p') {
          const innerRuns = await processInlineNodes(el);
          runs.push(...innerRuns);
        } else {
          const singleWrapperRuns = await processInlineNodes(el.parentElement ? el : li);
          if (tag === 'img' || tag === 'a' || tag === 'strong' || tag === 'em' || tag === 'u' || tag === 's' || tag === 'span' || tag === 'code' || tag === 'mark' || tag === 'sub' || tag === 'sup') {
            // Process directly using temporary fragment parent semantics
            const frag = document.createElement('span');
            frag.appendChild(el.cloneNode(true));
            const sub = await processInlineNodes(frag);
            runs.push(...sub);
          } else {
            runs.push(...singleWrapperRuns);
          }
        }
      }
    }

    return runs;
  };

  const processList = async (listEl: HTMLElement, isOrdered: boolean, level = 0) => {
    const isTaskList =
      listEl.getAttribute('data-type') === 'taskList' ||
      listEl.querySelector(':scope > li[data-type="taskItem"]') !== null;

    const directLis = Array.from(listEl.children).filter(
      (c) => c.tagName.toLowerCase() === 'li'
    ) as HTMLElement[];

    for (const li of directLis) {
      const isTaskItem =
        isTaskList ||
        li.getAttribute('data-type') === 'taskItem' ||
        li.querySelector(':scope > label input[type="checkbox"]') !== null;

      let prefix: string | undefined;
      if (isTaskItem) {
        const checked =
          li.getAttribute('data-checked') === 'true' ||
          (li.querySelector('input[type="checkbox"]') as HTMLInputElement)?.checked === true;
        prefix = checked ? '☑ ' : '☐ ';
      }

      const runs = await collectLiOwnInlineRuns(li, prefix);

      const paragraphOpts: any = {
        children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
        spacing: { after: 60 },
      };

      if (isTaskItem) {
        paragraphOpts.indent = { left: 360 * (level + 1) };
      } else if (isOrdered) {
        paragraphOpts.numbering = { reference: 'nedit-ordered-list', level: Math.min(4, level) };
      } else {
        paragraphOpts.bullet = { level: Math.min(4, level) };
      }

      docxChildren.push(new Paragraph(paragraphOpts));

      // Recurse into nested lists inside this <li>
      const nestedLists = Array.from(li.children).filter((c) => {
        const t = c.tagName.toLowerCase();
        return t === 'ul' || t === 'ol';
      }) as HTMLElement[];

      for (const nested of nestedLists) {
        await processList(nested, nested.tagName.toLowerCase() === 'ol', level + 1);
      }
    }
  };

  const processBlock = async (el: HTMLElement) => {
    const tagName = el.tagName.toLowerCase();

    // 0. Page breaks & horizontal rules
    if (tagName === 'hr') {
      if (el.classList.contains('word-page-break')) {
        docxChildren.push(new Paragraph({ children: [new PageBreak()] }));
      } else {
        docxChildren.push(
          new Paragraph({
            border: {
              bottom: { color: 'CBD5E1', space: 1, style: BorderStyle.SINGLE, size: 6 },
            },
            spacing: { before: 120, after: 120 },
          })
        );
      }
      return;
    }

    // TipTap Math Block
    if (
      (tagName === 'div' && el.getAttribute('data-type') === 'math-block') ||
      el.classList.contains('tiptap-math-block')
    ) {
      const latex = el.getAttribute('data-latex') || el.textContent || '';
      docxChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({
              text: latex,
              font: 'Cambria Math',
              italics: true,
              size: 24,
              color: '1E3A8A',
            }),
          ],
          spacing: { before: 160, after: 160 },
        })
      );
      return;
    }

    // Preformatted code blocks
    if (tagName === 'pre') {
      const codeText = el.textContent || '';
      const lines = codeText.split('\n');
      const codeRuns: any[] = [];
      lines.forEach((line, idx) => {
        codeRuns.push(
          new TextRun({
            text: line,
            font: 'Courier New',
            size: 20,
            color: '0F172A',
          })
        );
        if (idx < lines.length - 1) {
          codeRuns.push(new TextRun({ break: 1 }));
        }
      });
      docxChildren.push(
        new Paragraph({
          children: codeRuns,
          shading: { fill: 'F1F5F9', type: ShadingType.CLEAR },
          indent: { left: 240, right: 240 },
          spacing: { before: 120, after: 120 },
        })
      );
      return;
    }

    // 1. Standalone Images
    if (tagName === 'img') {
      const imgEl = el as HTMLImageElement;
      const src = imgEl.getAttribute('src') || imgEl.src;
      if (src) {
        const imgData = await processImageForDocx(src);
        if (imgData && imgData.bytes.length > 0) {
          const dims = await getImageDimensions(src, imgEl);
          docxChildren.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new ImageRun({
                  data: imgData.bytes,
                  transformation: {
                    width: dims.width,
                    height: dims.height,
                  },
                  type: imgData.type,
                }),
              ],
              spacing: { before: 180, after: 180 },
            })
          );
        }
      }
      return;
    }

    // 2. Headings
    if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tagName)) {
      let level: (typeof HeadingLevel)[keyof typeof HeadingLevel] = HeadingLevel.HEADING_1;
      let defaultSize = 36;
      if (tagName === 'h2') {
        level = HeadingLevel.HEADING_2;
        defaultSize = 30;
      } else if (tagName === 'h3') {
        level = HeadingLevel.HEADING_3;
        defaultSize = 26;
      } else if (tagName === 'h4') {
        level = HeadingLevel.HEADING_4;
        defaultSize = 24;
      }

      const alignment = getAlignment(el);
      const runs = await processInlineNodes(el, {
        bold: true,
        size: fontSizeToHalfPoints(el.style.fontSize) || defaultSize,
        color: cssColorToHex(el.style.color),
      });

      docxChildren.push(
        new Paragraph({
          heading: level,
          alignment,
          children: runs.length > 0 ? runs : [new TextRun({ text: el.textContent || '', bold: true })],
          spacing: { before: 240, after: 120 },
        })
      );
      return;
    }

    // 3. Blockquotes (preserve child paragraphs if present)
    if (tagName === 'blockquote') {
      const childParagraphs = Array.from(el.children).filter(
        (c) => c.tagName.toLowerCase() === 'p'
      ) as HTMLElement[];

      if (childParagraphs.length > 0) {
        for (const p of childParagraphs) {
          const runs = await processInlineNodes(p, {
            italics: true,
            color: cssColorToHex(p.style.color) || cssColorToHex(el.style.color) || '4B5563',
          });
          docxChildren.push(
            new Paragraph({
              alignment: getAlignment(p),
              children: runs,
              indent: { left: 720 },
              border: {
                left: { color: '185ABD', space: 12, style: BorderStyle.SINGLE, size: 18 },
              },
              spacing: { before: 100, after: 100 },
            })
          );
        }
      } else {
        const runs = await processInlineNodes(el, {
          italics: true,
          color: cssColorToHex(el.style.color) || '4B5563',
        });
        docxChildren.push(
          new Paragraph({
            children: runs,
            indent: { left: 720 },
            border: {
              left: { color: '185ABD', space: 12, style: BorderStyle.SINGLE, size: 18 },
            },
            spacing: { before: 140, after: 140 },
          })
        );
      }
      return;
    }

    // 4. Tables (direct row/cell traversal preserving spans)
    if (tagName === 'table') {
      const rows: TableRow[] = [];
      const trElements: HTMLElement[] = [];

      for (const child of Array.from(el.children)) {
        const t = child.tagName.toLowerCase();
        if (t === 'tr') {
          trElements.push(child as HTMLElement);
        } else if (t === 'thead' || t === 'tbody' || t === 'tfoot') {
          for (const sub of Array.from(child.children)) {
            if (sub.tagName.toLowerCase() === 'tr') {
              trElements.push(sub as HTMLElement);
            }
          }
        }
      }

      for (const tr of trElements) {
        const cells: TableCell[] = [];
        const cellElements = Array.from(tr.children).filter((c) => {
          const t = c.tagName.toLowerCase();
          return t === 'th' || t === 'td';
        }) as HTMLElement[];

        for (const cellEl of cellElements) {
          const isHeader = cellEl.tagName.toLowerCase() === 'th';
          const bgHex = cssColorToHex(cellEl.style.backgroundColor);
          const colspan = parseInt(cellEl.getAttribute('colspan') || '1', 10) || 1;
          const rowspan = parseInt(cellEl.getAttribute('rowspan') || '1', 10) || 1;

          const cellParagraphs: Paragraph[] = [];
          const cellBlocks = Array.from(cellEl.children).filter((c) =>
            ['p', 'h1', 'h2', 'h3', 'h4'].includes(c.tagName.toLowerCase())
          ) as HTMLElement[];

          if (cellBlocks.length > 0) {
            for (const block of cellBlocks) {
              const cellRuns = await processInlineNodes(block, {
                bold: isHeader || block.style.fontWeight === 'bold' || cellEl.style.fontWeight === 'bold',
                color: cssColorToHex(block.style.color) || cssColorToHex(cellEl.style.color),
              });
              cellParagraphs.push(
                new Paragraph({
                  children:
                    cellRuns.length > 0
                      ? cellRuns
                      : [new TextRun({ text: block.textContent?.trim() || '' })],
                  alignment: getAlignment(block),
                })
              );
            }
          } else {
            const cellRuns = await processInlineNodes(cellEl, {
              bold: isHeader || cellEl.style.fontWeight === 'bold',
              color: cssColorToHex(cellEl.style.color),
            });
            cellParagraphs.push(
              new Paragraph({
                children:
                  cellRuns.length > 0
                    ? cellRuns
                    : [new TextRun({ text: cellEl.textContent?.trim() || '' })],
                alignment: getAlignment(cellEl),
              })
            );
          }

          const cellOptions: any = {
            children: cellParagraphs,
            width: {
              size: Math.floor((100 * colspan) / Math.max(1, cellElements.length)),
              type: WidthType.PERCENTAGE,
            },
          };

          if (colspan > 1) cellOptions.columnSpan = colspan;
          if (rowspan > 1) cellOptions.rowSpan = rowspan;

          if (bgHex) {
            cellOptions.shading = {
              fill: bgHex,
              type: ShadingType.CLEAR,
            };
          } else if (isHeader) {
            cellOptions.shading = {
              fill: 'F1F5F9',
              type: ShadingType.CLEAR,
            };
          }

          cells.push(new TableCell(cellOptions));
        }

        if (cells.length > 0) {
          rows.push(new TableRow({ children: cells }));
        }
      }

      if (rows.length > 0) {
        docxChildren.push(
          new Table({
            rows,
            width: { size: 100, type: WidthType.PERCENTAGE },
          })
        );
      }
      return;
    }

    // 5. Lists (ul, ol, taskList)
    if (tagName === 'ul' || tagName === 'ol') {
      await processList(el, tagName === 'ol', 0);
      return;
    }

    // 6. Containers like <div class="tableWrapper"> or <section>
    if (
      (tagName === 'div' || tagName === 'section' || tagName === 'article') &&
      el.querySelector(':scope > table, :scope > p, :scope > h1, :scope > h2, :scope > ul, :scope > ol')
    ) {
      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          await processBlock(child as HTMLElement);
        }
      }
      return;
    }

    // 7. Standard Paragraph / Div
    const alignment = getAlignment(el);
    const runs = await processInlineNodes(el, {
      color: cssColorToHex(el.style.color),
      size: fontSizeToHalfPoints(el.style.fontSize),
    });

    if (runs.length > 0) {
      docxChildren.push(
        new Paragraph({
          alignment,
          children: runs,
          spacing: { after: 120, line: 276 },
        })
      );
    }
  };

  for (const node of Array.from(body.childNodes)) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      await processBlock(node as HTMLElement);
    } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      docxChildren.push(
        new Paragraph({
          children: [new TextRun({ text: node.textContent.trim() })],
          spacing: { after: 120 },
        })
      );
    }
  }

  if (docxChildren.length === 0) {
    docxChildren.push(new Paragraph({ text: body.textContent || title }));
  }

  const docxDocument = new Document({
    title,
    numbering: {
      config: [
        {
          reference: 'nedit-ordered-list',
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: '%1.',
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { left: 720, hanging: 360 } } },
            },
            {
              level: 1,
              format: LevelFormat.LOWER_LETTER,
              text: '%2.',
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { left: 1440, hanging: 360 } } },
            },
            {
              level: 2,
              format: LevelFormat.LOWER_ROMAN,
              text: '%3.',
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { left: 2160, hanging: 360 } } },
            },
            {
              level: 3,
              format: LevelFormat.DECIMAL,
              text: '%4.',
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { left: 2880, hanging: 360 } } },
            },
            {
              level: 4,
              format: LevelFormat.LOWER_LETTER,
              text: '%5.',
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { left: 3600, hanging: 360 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {},
        children: docxChildren,
      },
    ],
  });

  return await Packer.toBlob(docxDocument);
}

/**
 * Convert RTF string (simple Word .doc exported as RTF or RTF-saved .doc) to sanitized HTML
 */
function rtfToHtml(rtf: string): string {
  // Map codepage number if declared
  let codePage = 'windows-1252';
  const cpgMatch = rtf.match(/\\ansicpg(\d+)/);
  if (cpgMatch) {
    const cpg = cpgMatch[1];
    if (cpg === '1253') codePage = 'windows-1253';
    else if (cpg === '1251') codePage = 'windows-1251';
    else if (cpg === '1250') codePage = 'windows-1250';
    else if (cpg === '1254') codePage = 'windows-1254';
    else if (cpg === '1256') codePage = 'windows-1256';
    else if (cpg === '1255') codePage = 'windows-1255';
  }
  let ansiDecoder: TextDecoder | null = null;
  try {
    ansiDecoder = new TextDecoder(codePage);
  } catch {
    ansiDecoder = null;
  }

  const SKIP_DESTINATIONS = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'object',
    'header',
    'footer',
    'headerl',
    'headerr',
    'headerf',
    'footerl',
    'footerr',
    'footerf',
    'footnote',
    'listtable',
    'listoverridetable',
    'revtbl',
    'rsidtbl',
    'generator',
    'xmlnstbl',
    'fldinst',
    'themedata',
    'colorschememapping',
    'datastore',
    'latentstyles',
  ]);

  interface RtfState {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    skip: boolean;
    ucSkip: number;
  }

  const stack: RtfState[] = [];
  let state: RtfState = { bold: false, italic: false, underline: false, skip: false, ucSkip: 1 };

  const paragraphs: string[] = [];
  let currentPara = '';
  let ansiByteQueue: number[] = [];

  const flushAnsiBytes = () => {
    if (ansiByteQueue.length === 0) return;
    const bytes = new Uint8Array(ansiByteQueue);
    ansiByteQueue = [];
    const decoded = ansiDecoder
      ? ansiDecoder.decode(bytes)
      : Array.from(bytes, (b) => String.fromCharCode(b)).join('');
    appendStyledText(decoded);
  };

  const appendStyledText = (txt: string) => {
    if (!txt || state.skip) return;
    let out = escapeHtmlText(txt);
    if (state.underline) out = `<u>${out}</u>`;
    if (state.italic) out = `<em>${out}</em>`;
    if (state.bold) out = `<strong>${out}</strong>`;
    currentPara += out;
  };

  const pushParagraph = () => {
    flushAnsiBytes();
    paragraphs.push(`<p>${currentPara}</p>`);
    currentPara = '';
  };

  let i = 0;
  let pendingUnicodeSkip = 0;

  while (i < rtf.length) {
    const ch = rtf[i];

    if (pendingUnicodeSkip > 0 && ch !== '\\' && ch !== '{' && ch !== '}' && ch !== '\r' && ch !== '\n') {
      pendingUnicodeSkip--;
      i++;
      continue;
    }

    if (ch === '{') {
      flushAnsiBytes();
      stack.push({ ...state });
      i++;
      continue;
    }

    if (ch === '}') {
      flushAnsiBytes();
      state = stack.pop() || { bold: false, italic: false, underline: false, skip: false, ucSkip: 1 };
      pendingUnicodeSkip = 0;
      i++;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    if (ch === '\\') {
      i++;
      if (i >= rtf.length) break;
      const next = rtf[i];

      if (next === '\\' || next === '{' || next === '}') {
        flushAnsiBytes();
        appendStyledText(next);
        i++;
        continue;
      }
      if (next === '*') {
        state.skip = true;
        i++;
        continue;
      }
      if (next === "'") {
        const hex = rtf.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          if (!state.skip) {
            ansiByteQueue.push(parseInt(hex, 16));
          }
          i += 3;
          continue;
        }
      }
      if (next === '~') {
        flushAnsiBytes();
        if (!state.skip) currentPara += '&nbsp;';
        i++;
        continue;
      }
      if (next === '-' || next === '_') {
        flushAnsiBytes();
        if (next === '_' && !state.skip) currentPara += '-';
        i++;
        continue;
      }

      // Control word
      const cwMatch = rtf.slice(i).match(/^([a-zA-Z]+)(-?\d+)? ?/);
      if (cwMatch) {
        const word = cwMatch[1];
        const param = cwMatch[2] !== undefined ? parseInt(cwMatch[2], 10) : undefined;
        i += cwMatch[0].length;

        if (word === 'uc' && param !== undefined) {
          state.ucSkip = Math.max(0, param);
          continue;
        }

        if (word === 'u' && param !== undefined) {
          flushAnsiBytes();
          const code = param < 0 ? 65536 + param : param;
          appendStyledText(String.fromCharCode(code));
          pendingUnicodeSkip = state.ucSkip;
          continue;
        }

        flushAnsiBytes();

        if (SKIP_DESTINATIONS.has(word)) {
          state.skip = true;
          continue;
        }

        if (state.skip) continue;

        if (word === 'par') {
          pushParagraph();
        } else if (word === 'line') {
          currentPara += '<br/>';
        } else if (word === 'tab') {
          currentPara += '&nbsp;&nbsp;&nbsp;&nbsp;';
        } else if (word === 'page') {
          pushParagraph();
          paragraphs.push('<hr class="word-page-break" />');
        } else if (word === 'b') {
          state.bold = param !== 0;
        } else if (word === 'i') {
          state.italic = param !== 0;
        } else if (word === 'ul') {
          state.underline = true;
        } else if (word === 'ulnone') {
          state.underline = false;
        } else if (word === 'plain') {
          state.bold = false;
          state.italic = false;
          state.underline = false;
        } else if (word === 'emdash') {
          appendStyledText('—');
        } else if (word === 'endash') {
          appendStyledText('–');
        } else if (word === 'lquote') {
          appendStyledText('‘');
        } else if (word === 'rquote') {
          appendStyledText('’');
        } else if (word === 'ldblquote') {
          appendStyledText('“');
        } else if (word === 'rdblquote') {
          appendStyledText('”');
        } else if (word === 'bullet') {
          appendStyledText('• ');
        }
        continue;
      }

      i++;
      continue;
    }

    flushAnsiBytes();
    appendStyledText(ch);
    i++;
  }

  flushAnsiBytes();
  if (currentPara) {
    paragraphs.push(`<p>${currentPara}</p>`);
  }

  return paragraphs.join('\n') || '<p></p>';
}

/**
 * Minimal OLE2 / CFBF Compound File Binary Format reader for legacy binary .doc files.
 * Extracts directory streams and reconstructs text from WordDocument + Piece Table (PlcPcd)
 * when unencrypted, or falls back cleanly to raw FIB fcMin..fcMac stream text.
 */
function extractTextFromLegacyOle2Doc(buffer: ArrayBuffer): {
  paragraphs: string[];
  streams: { name: string; size: number }[];
} {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (bytes.length < 512) {
    throw new Error('Legacy .doc file is truncated or incomplete.');
  }

  const sectorShift = view.getUint16(0x1e, true);
  const miniSectorShift = view.getUint16(0x20, true) || 6;
  const sectorSize = 1 << (sectorShift || 9);
  const miniSectorSize = 1 << miniSectorShift;
  const firstFatSectorsCount = view.getUint32(0x2c, true);
  const firstDirSector = view.getUint32(0x30, true);
  const miniStreamCutoff = view.getUint32(0x38, true) || 4096;
  const firstMiniFatSector = view.getUint32(0x3c, true);
  const firstDifatSector = view.getUint32(0x44, true);

  const FREE_SECT = 0xffffffff;
  const END_OF_CHAIN = 0xfffffffe;
  const MAX_REG_SECT = 0xfffffffa;

  const getSectorSlice = (sectId: number): Uint8Array => {
    const start = (sectId + 1) * sectorSize;
    if (start >= bytes.length) return new Uint8Array(0);
    return bytes.subarray(start, Math.min(bytes.length, start + sectorSize));
  };

  // Build FAT sector index list from header DIFAT + overflow DIFAT chain
  const fatSectorIds: number[] = [];
  for (let i = 0; i < 109 && fatSectorIds.length < firstFatSectorsCount; i++) {
    const sid = view.getUint32(0x4c + i * 4, true);
    if (sid <= MAX_REG_SECT) fatSectorIds.push(sid);
  }

  let difatSect = firstDifatSector;
  let difatGuard = 0;
  while (difatSect <= MAX_REG_SECT && fatSectorIds.length < firstFatSectorsCount && difatGuard < 512) {
    difatGuard++;
    const slice = getSectorSlice(difatSect);
    if (slice.length < sectorSize) break;
    const dView = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
    const entriesPerSect = Math.floor(sectorSize / 4) - 1;
    for (let i = 0; i < entriesPerSect && fatSectorIds.length < firstFatSectorsCount; i++) {
      const sid = dView.getUint32(i * 4, true);
      if (sid <= MAX_REG_SECT) fatSectorIds.push(sid);
    }
    difatSect = dView.getUint32(entriesPerSect * 4, true);
  }

  // Assemble FAT table
  const entriesPerFatSect = Math.floor(sectorSize / 4);
  const fat = new Uint32Array(fatSectorIds.length * entriesPerFatSect);
  for (let f = 0; f < fatSectorIds.length; f++) {
    const slice = getSectorSlice(fatSectorIds[f]);
    const fView = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
    const count = Math.floor(slice.byteLength / 4);
    for (let j = 0; j < count; j++) {
      fat[f * entriesPerFatSect + j] = fView.getUint32(j * 4, true);
    }
  }

  const readChain = (startSect: number, expectedSize?: number): Uint8Array => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let cur = startSect;
    const seen = new Set<number>();
    while (cur <= MAX_REG_SECT && !seen.has(cur)) {
      seen.add(cur);
      const slice = getSectorSlice(cur);
      if (slice.length === 0) break;
      chunks.push(slice);
      total += slice.length;
      if (expectedSize !== undefined && total >= expectedSize) break;
      cur = cur < fat.length ? fat[cur] : END_OF_CHAIN;
    }
    const targetLen = expectedSize !== undefined ? Math.min(total, expectedSize) : total;
    const out = new Uint8Array(targetLen);
    let offset = 0;
    for (const c of chunks) {
      const copyLen = Math.min(c.length, targetLen - offset);
      if (copyLen <= 0) break;
      out.set(c.subarray(0, copyLen), offset);
      offset += copyLen;
    }
    return out;
  };

  // Parse Directory entries
  const dirBytes = readChain(firstDirSector);
  const dirView = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);

  interface OleDirEntry {
    name: string;
    type: number;
    startSector: number;
    size: number;
  }

  const dirEntries: OleDirEntry[] = [];
  for (let off = 0; off + 128 <= dirBytes.length; off += 128) {
    const nameBytesLen = dirView.getUint16(off + 0x40, true);
    const objType = dirBytes[off + 0x42];
    if (objType === 0 || nameBytesLen < 2 || nameBytesLen > 64) continue;
    let name = '';
    for (let k = 0; k + 1 < nameBytesLen - 2; k += 2) {
      name += String.fromCharCode(dirView.getUint16(off + k, true));
    }
    const startSector = dirView.getUint32(off + 0x74, true);
    const size = dirView.getUint32(off + 0x78, true);
    dirEntries.push({ name, type: objType, startSector, size });
  }

  const rootEntry = dirEntries.find((e) => e.type === 5);
  const miniStreamBytes =
    rootEntry && rootEntry.startSector <= MAX_REG_SECT && rootEntry.size > 0
      ? readChain(rootEntry.startSector, rootEntry.size)
      : new Uint8Array(0);

  let miniFat = new Uint32Array(0);
  if (firstMiniFatSector <= MAX_REG_SECT && firstMiniFatSector !== FREE_SECT) {
    const mfBytes = readChain(firstMiniFatSector);
    const mfView = new DataView(mfBytes.buffer, mfBytes.byteOffset, mfBytes.byteLength);
    miniFat = new Uint32Array(Math.floor(mfBytes.length / 4));
    for (let i = 0; i < miniFat.length; i++) {
      miniFat[i] = mfView.getUint32(i * 4, true);
    }
  }

  const readMiniChain = (startSect: number, size: number): Uint8Array => {
    const out = new Uint8Array(size);
    let offset = 0;
    let cur = startSect;
    const seen = new Set<number>();
    while (cur <= MAX_REG_SECT && offset < size && !seen.has(cur)) {
      seen.add(cur);
      const start = cur * miniSectorSize;
      if (start >= miniStreamBytes.length) break;
      const copyLen = Math.min(miniSectorSize, miniStreamBytes.length - start, size - offset);
      out.set(miniStreamBytes.subarray(start, start + copyLen), offset);
      offset += copyLen;
      cur = cur < miniFat.length ? miniFat[cur] : END_OF_CHAIN;
    }
    return out;
  };

  const readStream = (entry?: OleDirEntry): Uint8Array => {
    if (!entry || entry.size === 0) return new Uint8Array(0);
    if (entry.type !== 5 && entry.size < miniStreamCutoff && miniStreamBytes.length > 0) {
      return readMiniChain(entry.startSector, entry.size);
    }
    return readChain(entry.startSector, entry.size);
  };

  const streams = dirEntries
    .filter((e) => e.type === 2)
    .map((e) => ({ name: e.name, size: e.size }));

  const wordDocEntry = dirEntries.find((e) => e.name === 'WordDocument');
  if (!wordDocEntry) {
    throw new Error('This Compound Binary (.doc) file does not contain a WordDocument stream.');
  }

  const wordDoc = readStream(wordDocEntry);
  if (wordDoc.length < 32) {
    throw new Error('WordDocument stream is too short to be a valid .doc file.');
  }

  const fibView = new DataView(wordDoc.buffer, wordDoc.byteOffset, wordDoc.byteLength);
  const wIdent = fibView.getUint16(0x00, true);
  if (wIdent !== 0xa5ec && wIdent !== 0xa5dc && wIdent !== 0xfe37) {
    // Allow non-standard magic only if FIB structure looks valid, else warn
    console.warn('Unusual WordDocument FIB signature:', wIdent.toString(16));
  }

  const flags = fibView.getUint16(0x0a, true);
  const isEncrypted = (flags & 0x0100) !== 0;
  if (isEncrypted) {
    throw new Error(
      'This legacy .doc file is password-protected or encrypted and cannot be decrypted in the browser.'
    );
  }

  const useTable1 = (flags & 0x0200) !== 0;
  const tableName = useTable1 ? '1Table' : '0Table';
  const tableEntry =
    dirEntries.find((e) => e.name === tableName) ||
    dirEntries.find((e) => e.name === '1Table' || e.name === '0Table');
  const tableStream = readStream(tableEntry);

  const decodeCp1252Or1253 = (slice: Uint8Array): string => {
    try {
      return new TextDecoder('windows-1252').decode(slice);
    } catch {
      return Array.from(slice, (b) => String.fromCharCode(b)).join('');
    }
  };

  let rawDocText = '';

  // Attempt Word 97-2003 Clx / PlcPcd piece table extraction from table stream
  if (tableStream.length > 0 && wordDoc.length >= 0x01aa) {
    const fcClx = fibView.getUint32(0x01a2, true);
    const lcbClx = fibView.getUint32(0x01a6, true);
    if (lcbClx > 0 && fcClx + lcbClx <= tableStream.length) {
      let pos = fcClx;
      const clxEnd = fcClx + lcbClx;
      const tblView = new DataView(tableStream.buffer, tableStream.byteOffset, tableStream.byteLength);

      // Skip any Prc records (clxt === 0x01)
      while (pos < clxEnd && tableStream[pos] === 0x01) {
        if (pos + 3 > clxEnd) break;
        const cbGrpprl = tblView.getUint16(pos + 1, true);
        pos += 3 + cbGrpprl;
      }

      // Pcdt record (clxt === 0x02)
      if (pos + 5 <= clxEnd && tableStream[pos] === 0x02) {
        const lcbPcd = tblView.getUint32(pos + 1, true);
        const plcStart = pos + 5;
        if (lcbPcd >= 12 && plcStart + lcbPcd <= clxEnd) {
          // n pieces satisfies (n + 1) * 4 + n * 8 = lcbPcd => 12*n + 4 = lcbPcd
          const pieceCount = Math.floor((lcbPcd - 4) / 12);
          const cpOffset = plcStart;
          const pcdOffset = plcStart + (pieceCount + 1) * 4;

          for (let p = 0; p < pieceCount; p++) {
            const cpStart = tblView.getUint32(cpOffset + p * 4, true);
            const cpEnd = tblView.getUint32(cpOffset + (p + 1) * 4, true);
            const charCount = cpEnd - cpStart;
            if (charCount <= 0) continue;

            const fcVal = tblView.getUint32(pcdOffset + p * 8 + 2, true);
            const isCompressedAnsi = (fcVal & 0x40000000) !== 0;
            if (isCompressedAnsi) {
              const byteStart = (fcVal & ~0x40000000) >>> 1;
              const byteEnd = Math.min(wordDoc.length, byteStart + charCount);
              if (byteStart < wordDoc.length) {
                rawDocText += decodeCp1252Or1253(wordDoc.subarray(byteStart, byteEnd));
              }
            } else {
              const byteStart = fcVal;
              const byteEnd = Math.min(wordDoc.length, byteStart + charCount * 2);
              if (byteStart + 1 < wordDoc.length) {
                const slice = wordDoc.subarray(byteStart, byteEnd);
                rawDocText += new TextDecoder('utf-16le').decode(slice);
              }
            }
          }
        }
      }
    }
  }

  // Fallback for Word 6.0 / 95 or files without Clx piece table: read fcMin..fcMac
  if (!rawDocText.trim() && wordDoc.length >= 0x20) {
    const fcMin = fibView.getUint32(0x18, true);
    const fcMac = fibView.getUint32(0x1c, true);
    if (fcMin >= 0x20 && fcMac > fcMin && fcMac <= wordDoc.length) {
      rawDocText = decodeCp1252Or1253(wordDoc.subarray(fcMin, fcMac));
    }
  }

  // Clean Word field instructions (\x13 ... \x14 visible \x15) and special delimiters
  let cleaned = '';
  let fieldDepth = 0;
  let showFieldResult = false;
  for (let i = 0; i < rawDocText.length; i++) {
    const c = rawDocText[i];
    const code = c.charCodeAt(0);
    if (code === 0x13) {
      fieldDepth++;
      showFieldResult = false;
      continue;
    }
    if (code === 0x14) {
      if (fieldDepth > 0) showFieldResult = true;
      continue;
    }
    if (code === 0x15) {
      if (fieldDepth > 0) fieldDepth--;
      showFieldResult = fieldDepth === 0 ? false : showFieldResult;
      continue;
    }
    if (fieldDepth > 0 && !showFieldResult) continue;

    if (code === 0x07) {
      cleaned += '\t';
    } else if (code === 0x0b) {
      cleaned += '\n';
    } else if (code === 0x0c) {
      cleaned += '\r\n---PAGEBREAK---\r\n';
    } else if (code === 0x0d || code === 0x0a) {
      cleaned += '\r';
    } else if (code >= 0x20 || code === 0x09) {
      cleaned += c;
    }
  }

  const lines = cleaned
    .split(/\r+/)
    .map((line) => line.replace(/\t+/g, '    ').trimEnd());

  const paragraphs: string[] = [];
  for (const line of lines) {
    if (line === '---PAGEBREAK---') {
      paragraphs.push('<hr class="word-page-break" />');
    } else if (line.trim().length > 0) {
      paragraphs.push(`<p>${escapeHtmlText(line).replace(/\n/g, '<br/>')}</p>`);
    }
  }

  return {
    paragraphs: paragraphs.length > 0 ? paragraphs : ['<p></p>'],
    streams,
  };
}

/**
 * Decode Quoted-Printable text commonly found inside Word MHTML (.doc) saves
 */
function decodeQuotedPrintable(input: string): string {
  const joined = input.replace(/=\r?\n/g, '');
  const byteList: number[] = [];
  for (let i = 0; i < joined.length; i++) {
    if (joined[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
      byteList.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = joined.charCodeAt(i);
      if (code < 128) {
        byteList.push(code);
      } else {
        const utf8 = new TextEncoder().encode(joined[i]);
        for (const b of utf8) byteList.push(b);
      }
    }
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(byteList));
}

/**
 * Parse legacy or simple .doc files client-side:
 * Supports ZIP-renamed .docx, OLE2 Binary .doc, RTF .doc, Word HTML / MHTML .doc,
 * Word 2003 XML .doc, and Plain Text .doc.
 */
export async function parseLegacyDocFile(
  file: File | ArrayBuffer,
  fileName = 'document.doc'
): Promise<DocxInspectionResult> {
  const arrayBuffer = file instanceof File ? await file.arrayBuffer() : file;
  const bytes = new Uint8Array(arrayBuffer);
  const fileSizeBytes = arrayBuffer.byteLength;

  // 1. PKZip magic bytes -> actually a .docx archive renamed to .doc
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return await parseDocxFile(arrayBuffer, fileName);
  }

  // 2. OLE2 Compound Binary magic bytes (D0 CF 11 E0 A1 B1 1A E1)
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  ) {
    const { paragraphs, streams } = extractTextFromLegacyOle2Doc(arrayBuffer);
    const normalized = normalizeImportedDocHtml(paragraphs.join('\n'));
    return {
      fileName,
      fileSizeBytes,
      totalEntries: streams.length,
      entries: streams.map((s) => ({
        name: s.name,
        size: s.size,
        isDir: false,
      })),
      media: [],
      documentXmlSnippet: `<!-- Legacy OLE2 Compound Binary Word Document (.doc) -->\n<!-- Extracted ${streams.length} internal streams: ${streams.map((s) => s.name).join(', ')} -->`,
      htmlContent: normalized.html,
      sourceFormat: 'doc-ole2',
      extractedStylesCount: {
        coloredRuns: 0,
        customSizedRuns: 0,
        boldRuns: 0,
        imagesCount: 0,
        tablesCount: 0,
        emptyLinesCollapsed: normalized.emptyLinesCollapsed,
      },
    };
  }

  // Decode text header for RTF / HTML / MHTML / Word 2003 XML / Plain Text
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const trimmedStart = text.trimStart();
  const lowerHead = trimmedStart.slice(0, 1024).toLowerCase();

  // 3. RTF (.doc saved as Rich Text Format)
  if (trimmedStart.startsWith('{\\rtf')) {
    const rtfHtml = rtfToHtml(text);
    const normalized = normalizeImportedDocHtml(rtfHtml);
    return {
      fileName,
      fileSizeBytes,
      totalEntries: 1,
      entries: [{ name: fileName, size: fileSizeBytes, isDir: false }],
      media: [],
      documentXmlSnippet: text.slice(0, 3000),
      htmlContent: normalized.html,
      sourceFormat: 'doc-rtf',
      extractedStylesCount: {
        coloredRuns: 0,
        customSizedRuns: 0,
        boldRuns: 0,
        imagesCount: 0,
        tablesCount: 0,
        emptyLinesCollapsed: normalized.emptyLinesCollapsed,
      },
    };
  }

  // 4. Word MHTML single-file web archive
  if (lowerHead.includes('mime-version:') && lowerHead.includes('boundary=')) {
    let htmlPart = text;
    const qpHtmlMatch = text.match(
      /Content-Type:\s*text\/html[\s\S]*?\r?\n\r?\n([\s\S]*?)(?:\r?\n--|\s*$)/i
    );
    if (qpHtmlMatch) {
      htmlPart = decodeQuotedPrintable(qpHtmlMatch[1]);
    }
    const normalized = normalizeImportedDocHtml(htmlPart);
    return {
      fileName,
      fileSizeBytes,
      totalEntries: 1,
      entries: [{ name: fileName, size: fileSizeBytes, isDir: false }],
      media: [],
      documentXmlSnippet: htmlPart.slice(0, 3000),
      htmlContent: normalized.html,
      sourceFormat: 'doc-html',
      extractedStylesCount: {
        coloredRuns: 0,
        customSizedRuns: 0,
        boldRuns: 0,
        imagesCount: 0,
        tablesCount: 0,
        emptyLinesCollapsed: normalized.emptyLinesCollapsed,
      },
    };
  }

  // 5. Word-compatible HTML saved as .doc
  if (
    lowerHead.includes('<html') ||
    lowerHead.includes('<!doctype') ||
    lowerHead.includes('<w:worddocument') ||
    lowerHead.includes('<body')
  ) {
    const normalized = normalizeImportedDocHtml(text);
    const parsedDoc = new DOMParser().parseFromString(normalized.html, 'text/html');
    const tablesCount = parsedDoc.querySelectorAll('table').length;
    const imgs = Array.from(parsedDoc.querySelectorAll('img')).map((img, idx) => ({
      name: img.getAttribute('alt') || `image_${idx + 1}`,
      dataUrl: img.getAttribute('src') || '',
      sizeBytes: Math.round(((img.getAttribute('src') || '').length * 3) / 4),
      mimeType: 'image/png',
    }));

    return {
      fileName,
      fileSizeBytes,
      totalEntries: 1,
      entries: [{ name: fileName, size: fileSizeBytes, isDir: false }],
      media: imgs.filter((m) => m.dataUrl.startsWith('data:')),
      documentXmlSnippet: text.slice(0, 3000),
      htmlContent: normalized.html,
      sourceFormat: 'doc-html',
      extractedStylesCount: {
        coloredRuns: 0,
        customSizedRuns: 0,
        boldRuns: parsedDoc.querySelectorAll('strong, b').length,
        imagesCount: imgs.length,
        tablesCount,
        emptyLinesCollapsed: normalized.emptyLinesCollapsed,
      },
    };
  }

  // 6. Word 2003 XML (.doc)
  if (lowerHead.includes('<w:worddocument') || (lowerHead.startsWith('<?xml') && text.includes('w:body'))) {
    const openXmlResult = openXmlToHtml(text, new Map(), new Map());
    return {
      fileName,
      fileSizeBytes,
      totalEntries: 1,
      entries: [{ name: 'WordprocessingML.xml', size: fileSizeBytes, isDir: false }],
      media: [],
      documentXmlSnippet: text.slice(0, 3000),
      htmlContent: openXmlResult.html,
      sourceFormat: 'doc-xml',
      extractedStylesCount: openXmlResult.stats,
    };
  }

  // 7. Plain text fallback
  const plainHtml = text
    .split(/\r?\n\r?\n/)
    .map((p) => `<p>${escapeHtmlText(p).replace(/\r?\n/g, '<br/>')}</p>`)
    .join('\n');
  const normalized = normalizeImportedDocHtml(plainHtml);

  return {
    fileName,
    fileSizeBytes,
    totalEntries: 1,
    entries: [{ name: fileName, size: fileSizeBytes, isDir: false }],
    media: [],
    documentXmlSnippet: text.slice(0, 3000),
    htmlContent: normalized.html,
    sourceFormat: 'doc-text',
    extractedStylesCount: {
      coloredRuns: 0,
      customSizedRuns: 0,
      boldRuns: 0,
      imagesCount: 0,
      tablesCount: 0,
      emptyLinesCollapsed: normalized.emptyLinesCollapsed,
    },
  };
}

/**
 * Unified Word document loader supporting both .docx and simple .doc files
 */
export async function parseWordFile(
  file: File | ArrayBuffer,
  fileName = 'document.docx'
): Promise<DocxInspectionResult> {
  const arrayBuffer = file instanceof File ? await file.arrayBuffer() : file;
  const bytes = new Uint8Array(arrayBuffer);
  const isZip =
    bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

  if (isZip) {
    return await parseDocxFile(arrayBuffer, fileName);
  }
  return await parseLegacyDocFile(arrayBuffer, fileName);
}

export { exportSimpleDocFromHtml, triggerFileDownload } from './simpleDocExport';
