import JSZip from 'jszip';
import {
  base64ToUint8Array,
  uint8ArrayToBase64,
  sanitizeImportedHtml,
  sanitizeUrl,
} from './htmlSanitizer';

export interface OdfEntry {
  name: string;
  size: number;
  compressedSize?: number;
  isDir: boolean;
  date?: Date;
}

export interface OdfExtractedPicture {
  name: string;
  relativePath: string;
  dataUrl: string;
  sizeBytes: number;
  mimeType: string;
  width?: number;
  height?: number;
}

export interface OdfInspectionResult {
  archiveName: string;
  projectName: string;
  fileSizeBytes: number;
  uncompressedSizeBytes: number;
  compressionRatio: string;
  totalEntries: number;
  entries: OdfEntry[];
  pictures: OdfExtractedPicture[];
  contentXml: string;
  stylesXml: string;
  metaXml: string;
  manifestXml: string;
  editorHtml: string;
  title: string;
  author: string;
  createdDate: string;
  updatedDate: string;
  cachedAt?: string;
}

export interface OdfExportOptions {
  title?: string;
  author?: string;
  projectName?: string;
  version?: string;
  createdDate?: string;
  updatedDate?: string;
}

export interface OdfCachedMeta {
  archiveName: string;
  projectName: string;
  fileSizeBytes: number;
  uncompressedSizeBytes: number;
  compressionRatio: string;
  pictureCount: number;
  entriesCount: number;
  title: string;
  author: string;
  cachedAt: string;
  picturesSummary: { name: string; sizeBytes: number; mimeType: string }[];
  snippetHtml: string;
}

const LOCAL_STORAGE_ODF_CACHE = 'office_web_odf_cache';

function detectMimeType(src: string): string {
  if (src.startsWith('data:')) {
    const match = src.match(/data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64/);
    if (match && match[1]) return match[1];
  }
  if (/\.jpe?g($|\?)/i.test(src)) return 'image/jpeg';
  if (/\.png($|\?)/i.test(src)) return 'image/png';
  if (/\.gif($|\?)/i.test(src)) return 'image/gif';
  if (/\.webp($|\?)/i.test(src)) return 'image/webp';
  if (/\.svg($|\?)/i.test(src)) return 'image/svg+xml';
  return 'image/png';
}

function getExtensionForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/gif':
      return 'gif';
    case 'image/webp':
      return 'webp';
    case 'image/svg+xml':
      return 'svg';
    case 'image/png':
    default:
      return 'png';
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cssColorToHexCss(colorStr?: string | null): string | null {
  if (!colorStr) return null;
  const c = colorStr.trim();
  if (!c || c === 'inherit' || c === 'transparent' || c === 'initial') return null;
  if (c.startsWith('#')) {
    if (c.length === 4) {
      return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`.toLowerCase();
    }
    return c.slice(0, 7).toLowerCase();
  }
  const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
  if (m) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
    const r = Math.min(255, parseInt(m[1], 10)).toString(16).padStart(2, '0');
    const g = Math.min(255, parseInt(m[2], 10)).toString(16).padStart(2, '0');
    const b = Math.min(255, parseInt(m[3], 10)).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  return null;
}

async function getImageDimensions(
  src: string,
  existingImg?: HTMLImageElement
): Promise<{ width: number; height: number }> {
  if (existingImg && existingImg.naturalWidth > 0 && existingImg.naturalHeight > 0) {
    return { width: existingImg.naturalWidth, height: existingImg.naturalHeight };
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ width: 600, height: 400 });
      }
    }, 4000);

    const imgObj = new Image();
    imgObj.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ width: imgObj.naturalWidth || 600, height: imgObj.naturalHeight || 400 });
      }
    };
    imgObj.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ width: 600, height: 400 });
      }
    };
    imgObj.src = src;
  });
}

function computeOdfImageDimensions(
  naturalWidth: number,
  naturalHeight: number,
  explicitWidth?: number,
  explicitHeight?: number
): { widthCm: string; heightCm: string } {
  const w = explicitWidth || naturalWidth || 600;
  const h = explicitHeight || naturalHeight || 400;
  const aspect =
    naturalWidth > 0 && naturalHeight > 0 ? naturalWidth / naturalHeight : w / (h || 1);

  const MAX_WIDTH_CM = 15.5;
  const MAX_HEIGHT_CM = 21.0;

  let widthCm = w * (2.54 / 96);
  let heightCm = widthCm / (aspect || 1.5);

  if (widthCm > MAX_WIDTH_CM) {
    widthCm = MAX_WIDTH_CM;
    heightCm = widthCm / (aspect || 1.5);
  }
  if (heightCm > MAX_HEIGHT_CM) {
    heightCm = MAX_HEIGHT_CM;
    widthCm = heightCm * (aspect || 1.5);
  }

  widthCm = Math.max(1.5, Number(widthCm.toFixed(2)));
  heightCm = Math.max(1.5, Number(heightCm.toFixed(2)));

  return {
    widthCm: `${widthCm.toFixed(2)}cm`,
    heightCm: `${heightCm.toFixed(2)}cm`,
  };
}

/**
 * Dynamic Automatic Styles registry for exact inline colors, fonts, alignments, cell shading, and page breaks
 */
interface OdfStyleRegistry {
  styles: Map<string, string>;
  registerTextStyle: (props: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strike?: boolean;
    color?: string | null;
    bgColor?: string | null;
    fontSize?: string | null;
    fontFamily?: string | null;
    textPosition?: string | null;
  }) => string;
  registerParagraphStyle: (props: {
    parent?: string;
    align?: string | null;
    breakBefore?: boolean;
  }) => string;
  registerCellStyle: (bgColor?: string | null, isHeader?: boolean) => string;
}

function createOdfStyleRegistry(): OdfStyleRegistry {
  const styles = new Map<string, string>();
  const keyToName = new Map<string, string>();
  let counter = 1;

  return {
    styles,
    registerTextStyle(props) {
      const key = `T:${JSON.stringify(props)}`;
      if (keyToName.has(key)) return keyToName.get(key)!;
      const name = `T_Auto_${counter++}`;
      keyToName.set(key, name);

      const attrs: string[] = [];
      if (props.bold) attrs.push('fo:font-weight="bold"');
      if (props.italic) attrs.push('fo:font-style="italic"');
      if (props.underline) {
        attrs.push(
          'style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"'
        );
      }
      if (props.strike) attrs.push('style:text-line-through-style="solid"');
      if (props.color) attrs.push(`fo:color="${escapeXml(props.color)}"`);
      if (props.bgColor) attrs.push(`fo:background-color="${escapeXml(props.bgColor)}"`);
      if (props.fontSize) attrs.push(`fo:font-size="${escapeXml(props.fontSize)}"`);
      if (props.fontFamily) {
        const cleanFont = props.fontFamily.replace(/['"]/g, '').split(',')[0].trim();
        if (cleanFont) attrs.push(`fo:font-family="${escapeXml(cleanFont)}"`);
      }
      if (props.textPosition) attrs.push(`style:text-position="${props.textPosition}"`);

      const xml = `    <style:style style:name="${name}" style:family="text">\n      <style:text-properties ${attrs.join(' ')}/>\n    </style:style>`;
      styles.set(name, xml);
      return name;
    },
    registerParagraphStyle(props) {
      const key = `P:${JSON.stringify(props)}`;
      if (keyToName.has(key)) return keyToName.get(key)!;
      const name = `P_Auto_${counter++}`;
      keyToName.set(key, name);

      const parent = props.parent || 'Standard';
      const pAttrs: string[] = [];
      if (props.align) {
        const mapped = props.align === 'justify' ? 'justify' : props.align;
        pAttrs.push(`fo:text-align="${escapeXml(mapped)}"`);
      }
      if (props.breakBefore) {
        pAttrs.push('fo:break-before="page"');
      }

      const xml = `    <style:style style:name="${name}" style:family="paragraph" style:parent-style-name="${parent}">\n      <style:paragraph-properties ${pAttrs.join(' ')}/>\n    </style:style>`;
      styles.set(name, xml);
      return name;
    },
    registerCellStyle(bgColor, isHeader) {
      if (!bgColor) return isHeader ? 'Table_Header_Cell' : 'Table_Cell_Standard';
      const key = `C:${bgColor}:${Boolean(isHeader)}`;
      if (keyToName.has(key)) return keyToName.get(key)!;
      const name = `TC_Auto_${counter++}`;
      keyToName.set(key, name);
      const xml = `    <style:style style:name="${name}" style:family="table-cell">\n      <style:table-cell-properties fo:padding="0.2cm" fo:border="0.05pt solid #111827" fo:background-color="${escapeXml(bgColor)}"/>\n    </style:style>`;
      styles.set(name, xml);
      return name;
    },
  };
}

type ImageMapEntry = {
  odfPath: string;
  mimeType: string;
  widthCm?: string;
  heightCm?: string;
};

/**
 * Converts HTML <table> elements into valid OASIS OpenDocument <table:table> XML
 */
function convertTableToOdfXml(
  tableEl: HTMLElement,
  imageMap: Map<string, ImageMapEntry>,
  styleRegistry: OdfStyleRegistry
): string {
  // Collect only direct table rows (thead > tr, tbody > tr, tfoot > tr, :scope > tr)
  const headerRows: HTMLElement[] = [];
  const bodyRows: HTMLElement[] = [];

  for (const child of Array.from(tableEl.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === 'thead') {
      Array.from(child.children).forEach((r) => {
        if (r.tagName.toLowerCase() === 'tr') headerRows.push(r as HTMLElement);
      });
    } else if (tag === 'tbody' || tag === 'tfoot') {
      Array.from(child.children).forEach((r) => {
        if (r.tagName.toLowerCase() === 'tr') bodyRows.push(r as HTMLElement);
      });
    } else if (tag === 'tr') {
      bodyRows.push(child as HTMLElement);
    }
  }

  // If no explicit thead, promote first row containing <th>
  if (headerRows.length === 0 && bodyRows.length > 0 && bodyRows[0].querySelector(':scope > th')) {
    headerRows.push(bodyRows.shift()!);
  }

  const allDirectRows = [...headerRows, ...bodyRows];
  let maxCols = 0;
  allDirectRows.forEach((tr) => {
    let rowCols = 0;
    Array.from(tr.children).forEach((cell) => {
      const tag = cell.tagName.toLowerCase();
      if (tag === 'td' || tag === 'th') {
        const colspan = parseInt(cell.getAttribute('colspan') || '1', 10);
        rowCols += isNaN(colspan) ? 1 : Math.max(1, colspan);
      }
    });
    if (rowCols > maxCols) maxCols = rowCols;
  });

  const colElements = tableEl.querySelectorAll(':scope > colgroup > col, :scope > col');
  if (colElements.length > maxCols) {
    maxCols = colElements.length;
  }
  if (maxCols <= 0) maxCols = 1;

  let columnsXml = '';
  for (let c = 0; c < maxCols; c++) {
    columnsXml += `  <table:table-column table:style-name="Table_Col_Standard"/>\n`;
  }

  const renderRow = (tr: HTMLElement, isHeaderRow: boolean): string => {
    let rowXml = `    <table:table-row>\n`;
    const cells = Array.from(tr.children).filter(
      (c) => c.tagName.toLowerCase() === 'td' || c.tagName.toLowerCase() === 'th'
    ) as HTMLElement[];

    cells.forEach((cell) => {
      const isHeaderCell = isHeaderRow || cell.tagName.toLowerCase() === 'th';
      const bgHex = cssColorToHexCss(cell.style.backgroundColor);
      const cellStyle = styleRegistry.registerCellStyle(bgHex, isHeaderCell);
      const pStyle = isHeaderCell ? 'Table_Header_Contents' : 'Table_Contents';

      const colspan = parseInt(cell.getAttribute('colspan') || '1', 10) || 1;
      const rowspan = parseInt(cell.getAttribute('rowspan') || '1', 10) || 1;

      let spanAttr = '';
      if (colspan > 1) spanAttr += ` table:number-columns-spanned="${colspan}"`;
      if (rowspan > 1) spanAttr += ` table:number-rows-spanned="${rowspan}"`;

      let cellBody = Array.from(cell.childNodes)
        .map((child) => htmlElementToOdfXml(child, imageMap, styleRegistry))
        .join('');

      if (!cellBody.trim().startsWith('<text:p') && !cellBody.trim().startsWith('<text:h')) {
        cellBody = `<text:p text:style-name="${pStyle}">${cellBody || ' '}</text:p>`;
      }

      rowXml += `      <table:table-cell table:style-name="${cellStyle}" office:value-type="string"${spanAttr}>\n        ${cellBody}\n      </table:table-cell>\n`;

      if (colspan > 1) {
        for (let s = 1; s < colspan; s++) {
          rowXml += `      <table:covered-table-cell/>\n`;
        }
      }
    });

    rowXml += `    </table:table-row>\n`;
    return rowXml;
  };

  let headerXml = '';
  headerRows.forEach((tr) => {
    headerXml += renderRow(tr, true);
  });

  let bodyXml = '';
  bodyRows.forEach((tr) => {
    bodyXml += renderRow(tr, false);
  });

  const tableId = Math.floor(Math.random() * 1000000);
  let tableContent = columnsXml;
  if (headerXml) {
    tableContent += `  <table:table-header-rows>\n${headerXml}  </table:table-header-rows>\n`;
  }
  tableContent += bodyXml;

  return `<table:table table:name="Table_${tableId}" table:style-name="Table_Standard">\n${tableContent}</table:table>\n`;
}

/**
 * Convert DOM nodes inside HTML into OASIS OpenDocument XML tags
 */
function htmlElementToOdfXml(
  node: Node,
  imageMap: Map<string, ImageMapEntry>,
  styleRegistry: OdfStyleRegistry
): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    if (!text) return '';
    return escapeXml(text);
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  // Skip raw checkbox inputs in TipTap TaskLists (handled by li)
  if (tag === 'input' && (el as HTMLInputElement).type === 'checkbox') {
    return '';
  }

  // Handle TipTap Math nodes
  if (
    (tag === 'span' && el.getAttribute('data-type') === 'math-inline') ||
    el.classList.contains('tiptap-math-inline')
  ) {
    const latex = el.getAttribute('data-latex') || el.textContent || '';
    const styleName = styleRegistry.registerTextStyle({ italic: true, color: '#1e3a8a' });
    return `<text:span text:style-name="${styleName}">${escapeXml(latex)}</text:span>`;
  }
  if (
    (tag === 'div' && el.getAttribute('data-type') === 'math-block') ||
    el.classList.contains('tiptap-math-block')
  ) {
    const latex = el.getAttribute('data-latex') || el.textContent || '';
    const pStyle = styleRegistry.registerParagraphStyle({ align: 'center' });
    const tStyle = styleRegistry.registerTextStyle({ italic: true, color: '#1e3a8a' });
    return `<text:p text:style-name="${pStyle}"><text:span text:style-name="${tStyle}">${escapeXml(latex)}</text:span></text:p>\n`;
  }

  const childrenXml = Array.from(el.childNodes)
    .map((child) => htmlElementToOdfXml(child, imageMap, styleRegistry))
    .join('');

  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = Math.min(5, Math.max(1, parseInt(tag.slice(1), 10) || 1));
      const baseStyle = `Heading_20_${level}`;
      const align = el.style.textAlign || el.getAttribute('align');
      const styleName = align
        ? styleRegistry.registerParagraphStyle({ parent: baseStyle, align })
        : baseStyle;
      return `<text:h text:style-name="${styleName}" text:outline-level="${level}">${childrenXml}</text:h>\n`;
    }

    case 'p': {
      const align = el.style.textAlign || el.getAttribute('align');
      const styleName = align
        ? styleRegistry.registerParagraphStyle({ parent: 'Standard', align })
        : 'Standard';
      return `<text:p text:style-name="${styleName}">${childrenXml || ' '}</text:p>\n`;
    }

    case 'strong':
    case 'b':
      return `<text:span text:style-name="T_Bold">${childrenXml}</text:span>`;

    case 'em':
    case 'i':
      return `<text:span text:style-name="T_Italic">${childrenXml}</text:span>`;

    case 'u':
      return `<text:span text:style-name="T_Underline">${childrenXml}</text:span>`;

    case 's':
    case 'del':
    case 'strike':
      return `<text:span text:style-name="T_Strike">${childrenXml}</text:span>`;

    case 'sub': {
      const sName = styleRegistry.registerTextStyle({ textPosition: 'sub 58%' });
      return `<text:span text:style-name="${sName}">${childrenXml}</text:span>`;
    }

    case 'sup': {
      const sName = styleRegistry.registerTextStyle({ textPosition: 'super 58%' });
      return `<text:span text:style-name="${sName}">${childrenXml}</text:span>`;
    }

    case 'mark': {
      const bg = cssColorToHexCss(el.style.backgroundColor) || '#fef08a';
      const sName = styleRegistry.registerTextStyle({ bgColor: bg });
      return `<text:span text:style-name="${sName}">${childrenXml}</text:span>`;
    }

    case 'code':
      return `<text:span text:style-name="T_Source_Code">${childrenXml}</text:span>`;

    case 'span': {
      const color = cssColorToHexCss(el.style.color);
      const bgColor = cssColorToHexCss(el.style.backgroundColor);
      const fontSize = el.style.fontSize || null;
      const fontFamily = el.style.fontFamily || null;
      const bold = el.style.fontWeight === 'bold' || parseInt(el.style.fontWeight || '0', 10) >= 600;
      const italic = el.style.fontStyle === 'italic';

      if (color || bgColor || fontSize || fontFamily || bold || italic) {
        const sName = styleRegistry.registerTextStyle({
          color,
          bgColor,
          fontSize,
          fontFamily,
          bold,
          italic,
        });
        return `<text:span text:style-name="${sName}">${childrenXml}</text:span>`;
      }
      return childrenXml;
    }

    case 'a': {
      const href = sanitizeUrl(el.getAttribute('href'), false);
      return `<text:a xlink:type="simple" xlink:href="${escapeXml(href)}">${childrenXml}</text:a>`;
    }

    case 'ul':
      return `<text:list text:style-name="L_Bullet">${childrenXml}</text:list>\n`;

    case 'ol':
      return `<text:list text:style-name="L_Number">${childrenXml}</text:list>\n`;

    case 'li': {
      const isTaskItem =
        el.getAttribute('data-type') === 'taskItem' ||
        el.querySelector('input[type="checkbox"]') !== null;
      const checked =
        el.getAttribute('data-checked') === 'true' ||
        (el.querySelector('input[type="checkbox"]') as HTMLInputElement)?.checked === true;
      const prefix = isTaskItem ? (checked ? '☑ ' : '☐ ') : '';

      // Separate child lists vs item content
      let ownContent = '';
      let nestedListXml = '';
      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const childTag = (child as HTMLElement).tagName.toLowerCase();
          if (childTag === 'ul' || childTag === 'ol') {
            nestedListXml += htmlElementToOdfXml(child, imageMap, styleRegistry);
            continue;
          }
          if (childTag === 'label') continue;
        }
        ownContent += htmlElementToOdfXml(child, imageMap, styleRegistry);
      }

      let content = ownContent.trim();
      if (!content.startsWith('<text:p') && !content.startsWith('<text:h')) {
        content = `<text:p text:style-name="Standard">${prefix}${content}</text:p>`;
      } else if (prefix) {
        content = content.replace(/(<text:p[^>]*>)/, `$1${prefix}`);
      }
      return `<text:list-item>${content}${nestedListXml}</text:list-item>\n`;
    }

    case 'blockquote': {
      const pNodes = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'p');
      if (pNodes.length > 0) {
        return pNodes
          .map((p) => {
            const inner = Array.from(p.childNodes)
              .map((c) => htmlElementToOdfXml(c, imageMap, styleRegistry))
              .join('');
            return `<text:p text:style-name="Quotations">${inner}</text:p>\n`;
          })
          .join('');
      }
      return `<text:p text:style-name="Quotations">${childrenXml}</text:p>\n`;
    }

    case 'pre':
      return `<text:p text:style-name="Preformatted_20_Text">${childrenXml}</text:p>\n`;

    case 'table':
      return convertTableToOdfXml(el, imageMap, styleRegistry);

    case 'colgroup':
    case 'col':
      return '';

    case 'thead':
    case 'tbody':
    case 'tfoot':
      return childrenXml;

    case 'tr':
      return `<table:table-row>\n${childrenXml}</table:table-row>\n`;

    case 'th':
    case 'td': {
      let cellContent = childrenXml;
      if (!cellContent.trim().startsWith('<text:p') && !cellContent.trim().startsWith('<text:h')) {
        cellContent = `<text:p text:style-name="Table_Contents">${cellContent || ' '}</text:p>`;
      }
      return `<table:table-cell table:style-name="Table_Cell_Standard" office:value-type="string">\n${cellContent}\n</table:table-cell>\n`;
    }

    case 'hr': {
      if (el.classList.contains('word-page-break')) {
        const pbStyle = styleRegistry.registerParagraphStyle({ breakBefore: true });
        return `<text:p text:style-name="${pbStyle}"> </text:p>\n`;
      }
      return `<text:p text:style-name="Horizontal_Line">________________________________________</text:p>\n`;
    }

    case 'br':
      return `<text:line-break/>`;

    case 'img': {
      const src = el.getAttribute('src') || '';
      const mapped = imageMap.get(src);
      if (mapped) {
        const alt = el.getAttribute('alt') || 'Embedded Picture';
        const width = mapped.widthCm || '15cm';
        const height = mapped.heightCm || '10cm';
        return `<draw:frame draw:name="${escapeXml(alt)}" draw:style-name="fr1" text:anchor-type="as-char" svg:width="${width}" svg:height="${height}">
  <draw:image xlink:href="${mapped.odfPath}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>
</draw:frame>\n`;
      }
      return '';
    }

    case 'div':
    case 'section':
    case 'article':
    default:
      return childrenXml;
  }
}

/**
 * Generate standard OASIS OpenDocument meta.xml with accurate counts
 */
function generateMetaXml(options: {
  title: string;
  author: string;
  createdDate: string;
  updatedDate: string;
  wordCount: number;
  paraCount: number;
  charCount: number;
  tableCount: number;
  imageCount: number;
}): string {
  const isoCreated = new Date().toISOString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:xlink="http://www.w3.org/1999/xlink"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"
  xmlns:ooo="http://openoffice.org/2004/office"
  xmlns:grddl="http://www.w3.org/2003/g/data-view#"
  office:version="1.3">
  <office:meta>
    <meta:generator>OpenDocument Engine (ISO/IEC 26300 &amp; OASIS Compliant)</meta:generator>
    <dc:title>${escapeXml(options.title)}</dc:title>
    <dc:creator>${escapeXml(options.author)}</dc:creator>
    <meta:initial-creator>${escapeXml(options.author)}</meta:initial-creator>
    <dc:date>${isoCreated}</dc:date>
    <meta:creation-date>${isoCreated}</meta:creation-date>
    <meta:editing-cycles>1</meta:editing-cycles>
    <meta:editing-duration>PT15M</meta:editing-duration>
    <meta:document-statistic
      meta:paragraph-count="${options.paraCount}"
      meta:word-count="${options.wordCount}"
      meta:character-count="${options.charCount}"
      meta:table-count="${options.tableCount}"
      meta:image-count="${options.imageCount}"/>
  </office:meta>
</office:document-meta>`;
}

/**
 * Generate standard OASIS OpenDocument styles.xml including list definitions
 */
function generateStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  xmlns:xlink="http://www.w3.org/1999/xlink"
  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
  office:version="1.3">
  <office:font-face-decls>
    <style:font-face style:name="Calibri" svg:font-family="Calibri" style:font-family-generic="swiss" style:font-pitch="variable"/>
    <style:font-face style:name="Segoe UI" svg:font-family="'Segoe UI'" style:font-family-generic="swiss" style:font-pitch="variable"/>
    <style:font-face style:name="Times New Roman" svg:font-family="'Times New Roman'" style:font-family-generic="roman" style:font-pitch="variable"/>
    <style:font-face style:name="Courier New" svg:font-family="'Courier New'" style:font-family-generic="modern" style:font-pitch="fixed"/>
  </office:font-face-decls>
  <office:styles>
    <style:default-style style:family="paragraph">
      <style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0.25cm" fo:line-height="115%"/>
      <style:text-properties style:font-name="Calibri" fo:font-size="11pt" fo:color="#1e293b"/>
    </style:default-style>
    <style:style style:name="Standard" style:family="paragraph" style:class="text"/>
    <style:style style:name="Heading_20_1" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard">
      <style:paragraph-properties fo:margin-top="0.4cm" fo:margin-bottom="0.2cm"/>
      <style:text-properties style:font-name="Segoe UI" fo:font-size="18pt" fo:font-weight="bold" fo:color="#0f172a"/>
    </style:style>
    <style:style style:name="Heading_20_2" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard">
      <style:paragraph-properties fo:margin-top="0.35cm" fo:margin-bottom="0.15cm"/>
      <style:text-properties style:font-name="Segoe UI" fo:font-size="14pt" fo:font-weight="bold" fo:color="#1e3a8a"/>
    </style:style>
    <style:style style:name="Heading_20_3" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard">
      <style:paragraph-properties fo:margin-top="0.3cm" fo:margin-bottom="0.15cm"/>
      <style:text-properties style:font-name="Segoe UI" fo:font-size="12pt" fo:font-weight="bold" fo:color="#334155"/>
    </style:style>
    <style:style style:name="Heading_20_4" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard">
      <style:paragraph-properties fo:margin-top="0.25cm" fo:margin-bottom="0.12cm"/>
      <style:text-properties style:font-name="Segoe UI" fo:font-size="11pt" fo:font-weight="bold" fo:color="#475569"/>
    </style:style>
    <text:list-style style:name="L_Bullet">
      <text:list-level-style-bullet text:level="1" text:bullet-char="•"/>
    </text:list-style>
    <text:list-style style:name="L_Number">
      <text:list-level-style-number text:level="1" style:num-format="1" style:num-suffix="."/>
    </text:list-style>
  </office:styles>
  <office:master-styles>
    <style:master-page style:name="Standard" style:page-layout-name="Mpm1"/>
  </office:master-styles>
</office:document-styles>`;
}

function generateManifestXml(files: { path: string; mimeType: string }[]): string {
  const entries = files
    .map(
      (f) =>
        `  <manifest:file-entry manifest:full-path="${escapeXml(f.path)}" manifest:media-type="${escapeXml(f.mimeType)}"/>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
${entries}
</manifest:manifest>`;
}

function generateContentXml(bodyTextXml: string, dynamicAutoStylesXml = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  xmlns:xlink="http://www.w3.org/1999/xlink"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"
  xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"
  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
  xmlns:chart="urn:oasis:names:tc:opendocument:xmlns:chart:1.0"
  xmlns:dr3d="urn:oasis:names:tc:opendocument:xmlns:dr3d:1.0"
  xmlns:math="http://www.w3.org/1998/Math/MathML"
  xmlns:form="urn:oasis:names:tc:opendocument:xmlns:form:1.0"
  xmlns:script="urn:oasis:names:tc:opendocument:xmlns:script:1.0"
  xmlns:ooo="http://openoffice.org/2004/office"
  xmlns:ooow="http://openoffice.org/2004/writer"
  xmlns:oooc="http://openoffice.org/2004/calc"
  xmlns:dom="http://www.w3.org/2001/xml-events"
  xmlns:xforms="http://www.w3.org/2002/xforms"
  xmlns:xsd="http://www.w3.org/2001/XMLSchema"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:rpt="http://openoffice.org/2005/report"
  xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2"
  xmlns:xhtml="http://www.w3.org/1999/xhtml"
  xmlns:grddl="http://www.w3.org/2003/g/data-view#"
  xmlns:tableooo="http://openoffice.org/2009/table"
  xmlns:drawooo="http://openoffice.org/2010/draw"
  xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0"
  xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0"
  xmlns:field="urn:openoffice:names:experimental:ooo-ms-interop:xmlns:field:1.0"
  xmlns:formx="urn:openoffice:names:experimental:ooxml-odf-interop:xmlns:form:1.0"
  xmlns:css3t="http://www.w3.org/TR/css3-text/"
  office:version="1.3">
  <office:automatic-styles>
    <style:style style:name="T_Bold" style:family="text">
      <style:text-properties fo:font-weight="bold"/>
    </style:style>
    <style:style style:name="T_Italic" style:family="text">
      <style:text-properties fo:font-style="italic"/>
    </style:style>
    <style:style style:name="T_Underline" style:family="text">
      <style:text-properties style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/>
    </style:style>
    <style:style style:name="T_Strike" style:family="text">
      <style:text-properties style:text-line-through-style="solid"/>
    </style:style>
    <style:style style:name="T_Source_Code" style:family="text">
      <style:text-properties style:font-name="Courier New" fo:font-family="'Courier New'" fo:background-color="#f1f5f9" fo:color="#0f172a"/>
    </style:style>
    <style:style style:name="Table_Standard" style:family="table">
      <style:table-properties style:width="17cm" table:align="margins" fo:margin-top="0.3cm" fo:margin-bottom="0.3cm"/>
    </style:style>
    <style:style style:name="Table_Col_Standard" style:family="table-column">
      <style:table-column-properties style:column-width="auto" style:rel-column-width="1*"/>
    </style:style>
    <style:style style:name="Table_Cell_Standard" style:family="table-cell">
      <style:table-cell-properties fo:padding="0.2cm" fo:border="0.05pt solid #111827" fo:background-color="#ffffff"/>
    </style:style>
    <style:style style:name="Table_Header_Cell" style:family="table-cell">
      <style:table-cell-properties fo:padding="0.2cm" fo:border="0.05pt solid #111827" fo:background-color="#f1f5f9"/>
    </style:style>
    <style:style style:name="Table_Contents" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0cm"/>
      <style:text-properties fo:font-size="10pt" fo:color="#0f172a"/>
    </style:style>
    <style:style style:name="Table_Header_Contents" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0cm"/>
      <style:text-properties fo:font-size="10.5pt" fo:font-weight="bold" fo:color="#0f172a"/>
    </style:style>
    <style:style style:name="Quotations" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:margin-left="1cm" fo:margin-right="1cm" fo:margin-top="0.25cm" fo:margin-bottom="0.25cm" fo:border-left="0.1cm solid #cbd5e1" fo:padding-left="0.3cm"/>
      <style:text-properties fo:font-style="italic" fo:color="#475569"/>
    </style:style>
    <style:style style:name="Preformatted_20_Text" style:family="paragraph" style:parent-style-name="Standard">
      <style:paragraph-properties fo:background-color="#f1f5f9" fo:padding="0.25cm"/>
      <style:text-properties style:font-name="Courier New" fo:font-family="'Courier New'" fo:font-size="10pt"/>
    </style:style>
    <style:style style:name="Horizontal_Line" style:family="paragraph" style:parent-style-name="Standard">
      <style:text-properties fo:color="#94a3b8"/>
    </style:style>
    <style:style style:name="fr1" style:family="graphic" style:parent-style-name="Graphics">
      <style:graphic-properties style:wrap="parallel" style:number-wrapped-paragraphs="no-limit" style:vertical-pos="top" style:vertical-rel="paragraph" style:horizontal-pos="center" style:horizontal-rel="paragraph" fo:clip="rect(0cm, 0cm, 0cm, 0cm)" draw:luminance="0%" draw:contrast="0%" draw:red="0%" draw:green="0%" draw:blue="0%" draw:gamma="100%" draw:color-inversion="false" draw:image-opacity="100%" draw:color-mode="standard"/>
    </style:style>
${dynamicAutoStylesXml}
  </office:automatic-styles>
  <office:body>
    <office:text>
${bodyTextXml}
    </office:text>
  </office:body>
</office:document-content>`;
}

/**
 * EXPORT: Converts current editor HTML into an OASIS OpenDocument (.odt / .odf) package
 */
export async function exportOdfPackage(
  editorHtml: string,
  options: OdfExportOptions = {}
): Promise<{ blob: Blob; fileName: string; inspection: OdfInspectionResult }> {
  const docTitle = options.title || 'Untitled Document';
  const authorName = options.author || 'OpenDocument Editor';
  const rawProjectName = options.projectName || docTitle.replace(/\.[^.]+$/, '');
  const safeProjectName =
    rawProjectName.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'document';
  const fileName = `${safeProjectName}.odt`;

  const parser = new DOMParser();
  const doc = parser.parseFromString(editorHtml || '<p>Empty Document</p>', 'text/html');

  const images = Array.from(doc.querySelectorAll('img'));
  const imageMap = new Map<
    string,
    { odfPath: string; mimeType: string; bytes: Uint8Array; widthCm: string; heightCm: string }
  >();
  const extractedPictures: OdfExtractedPicture[] = [];

  let imgCounter = 1;
  for (const img of images) {
    const src = img.getAttribute('src');
    if (!src) continue;

    if (!imageMap.has(src)) {
      let mimeType = detectMimeType(src);
      let bytes: Uint8Array;
      if (src.startsWith('data:')) {
        bytes = base64ToUint8Array(src);
      } else {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 7000);
        try {
          const resp = await fetch(src, { signal: controller.signal });
          clearTimeout(timeoutId);
          if (!resp.ok) throw new Error('HTTP error');
          const blob = await resp.blob();
          if (blob.type && blob.type.startsWith('image/')) {
            mimeType = blob.type;
          }
          const buf = await blob.arrayBuffer();
          bytes = new Uint8Array(buf);
        } catch {
          clearTimeout(timeoutId);
          bytes = base64ToUint8Array(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
          );
          mimeType = 'image/png';
        }
      }

      const ext = getExtensionForMime(mimeType);
      const odfPath = `Pictures/image${imgCounter}.${ext}`;
      const picName = `image${imgCounter}.${ext}`;
      imgCounter++;

      const dims = await getImageDimensions(src, img);
      const explicitWidth =
        parseInt(img.getAttribute('width') || img.style.width || '0', 10) || undefined;
      const explicitHeight =
        parseInt(img.getAttribute('height') || img.style.height || '0', 10) || undefined;
      const { widthCm, heightCm } = computeOdfImageDimensions(
        dims.width,
        dims.height,
        explicitWidth,
        explicitHeight
      );

      imageMap.set(src, { odfPath, mimeType, bytes, widthCm, heightCm });
      extractedPictures.push({
        name: picName,
        relativePath: odfPath,
        dataUrl: src.startsWith('data:')
          ? src
          : `data:${mimeType};base64,${uint8ArrayToBase64(bytes)}`,
        sizeBytes: bytes.byteLength,
        mimeType,
        width: dims.width,
        height: dims.height,
      });
    }
  }

  const styleRegistry = createOdfStyleRegistry();
  let bodyXml = '';
  Array.from(doc.body.childNodes).forEach((node) => {
    bodyXml += htmlElementToOdfXml(node, imageMap, styleRegistry);
  });

  if (!bodyXml.trim()) {
    bodyXml = `<text:p text:style-name="Standard">${escapeXml(doc.body.textContent || ' ')}</text:p>`;
  }

  const dynamicStylesXml = Array.from(styleRegistry.styles.values()).join('\n');

  const textContent = doc.body.textContent || '';
  const words = textContent.trim().split(/\s+/).filter(Boolean).length;
  const chars = textContent.length;
  const paras = doc.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, tr').length || 1;
  const tableCount = doc.querySelectorAll('table').length;
  const imageCount = extractedPictures.length;

  const contentXml = generateContentXml(bodyXml, dynamicStylesXml);
  const stylesXml = generateStylesXml();
  const metaXml = generateMetaXml({
    title: docTitle,
    author: authorName,
    createdDate: options.createdDate || new Date().toLocaleString(),
    updatedDate: options.updatedDate || new Date().toLocaleString(),
    wordCount: words,
    charCount: chars,
    paraCount: paras,
    tableCount,
    imageCount,
  });

  const manifestFiles: { path: string; mimeType: string }[] = [];
  imageMap.forEach((val) => {
    manifestFiles.push({ path: val.odfPath, mimeType: val.mimeType });
  });
  const manifestXml = generateManifestXml(manifestFiles);

  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
  zip.file('content.xml', contentXml);
  zip.file('styles.xml', stylesXml);
  zip.file('meta.xml', metaXml);
  zip.file('META-INF/manifest.xml', manifestXml);

  imageMap.forEach((val) => {
    zip.file(val.odfPath, val.bytes);
  });

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.oasis.opendocument.text',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  const knownSizes = new Map<string, number>([
    ['mimetype', 'application/vnd.oasis.opendocument.text'.length],
    ['content.xml', new Blob([contentXml]).size],
    ['styles.xml', new Blob([stylesXml]).size],
    ['meta.xml', new Blob([metaXml]).size],
    ['META-INF/manifest.xml', new Blob([manifestXml]).size],
  ]);
  imageMap.forEach((val) => knownSizes.set(val.odfPath, val.bytes.byteLength));

  const entries: OdfEntry[] = [];
  let uncompressedSize = 0;
  zip.forEach((relPath, entry) => {
    const size =
      knownSizes.get(relPath) ??
      ((entry as any)._data?.uncompressedSize || 0);
    uncompressedSize += size;
    entries.push({
      name: relPath,
      size,
      isDir: entry.dir,
      date: entry.date,
    });
  });

  const fileSizeBytes = blob.size;
  const ratioNum =
    uncompressedSize > 0
      ? Math.max(0, Math.round((1 - fileSizeBytes / uncompressedSize) * 100))
      : 0;
  const compressionRatio = `${ratioNum}%`;

  const inspection: OdfInspectionResult = {
    archiveName: fileName,
    projectName: safeProjectName,
    fileSizeBytes,
    uncompressedSizeBytes: uncompressedSize,
    compressionRatio,
    totalEntries: entries.length,
    entries,
    pictures: extractedPictures,
    contentXml,
    stylesXml,
    metaXml,
    manifestXml,
    editorHtml,
    title: docTitle,
    author: authorName,
    createdDate: options.createdDate || new Date().toLocaleString(),
    updatedDate: options.updatedDate || new Date().toLocaleString(),
    cachedAt: new Date().toISOString(),
  };

  saveOdfToLocalCache({
    archiveName: fileName,
    projectName: safeProjectName,
    fileSizeBytes,
    uncompressedSizeBytes: uncompressedSize,
    compressionRatio,
    pictureCount: extractedPictures.length,
    entriesCount: entries.length,
    title: docTitle,
    author: authorName,
    cachedAt: new Date().toLocaleString(),
    picturesSummary: extractedPictures.map((p) => ({
      name: p.name,
      sizeBytes: p.sizeBytes,
      mimeType: p.mimeType,
    })),
    snippetHtml: editorHtml.substring(0, 500),
  });

  return { blob, fileName, inspection };
}

interface ParsedOdfStyleDef {
  parent?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  bgColor?: string;
  fontSize?: string;
  fontFamily?: string;
  textAlign?: string;
  subScript?: boolean;
  superScript?: boolean;
}

function getOdfLocalName(el: Element): string {
  return (el.localName || el.nodeName.split(':').pop() || '').toLowerCase();
}

function getOdfAttr(el: Element, localAttrName: string): string | null {
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i];
    const local = (a.localName || a.name.split(':').pop() || '').toLowerCase();
    if (local === localAttrName.toLowerCase()) return a.value;
  }
  return null;
}

function collectOdfStylesAndLists(
  xmlDocs: Document[]
): {
  styleMap: Map<string, ParsedOdfStyleDef>;
  listTypeMap: Map<string, 'ol' | 'ul'>;
} {
  const styleMap = new Map<string, ParsedOdfStyleDef>();
  const listTypeMap = new Map<string, 'ol' | 'ul'>();

  for (const doc of xmlDocs) {
    if (!doc?.documentElement) continue;
    const allEls = doc.documentElement.getElementsByTagName('*');

    for (let i = 0; i < allEls.length; i++) {
      const el = allEls[i];
      const local = getOdfLocalName(el);

      if (local === 'style') {
        const name = getOdfAttr(el, 'name');
        if (!name) continue;
        const parent = getOdfAttr(el, 'parent-style-name') || undefined;
        const def: ParsedOdfStyleDef = { parent };

        for (const child of Array.from(el.children)) {
          const cLocal = getOdfLocalName(child);
          if (cLocal === 'text-properties') {
            if (getOdfAttr(child, 'font-weight') === 'bold') def.bold = true;
            if (getOdfAttr(child, 'font-style') === 'italic') def.italic = true;
            const u = getOdfAttr(child, 'text-underline-style');
            if (u && u !== 'none') def.underline = true;
            const s = getOdfAttr(child, 'text-line-through-style');
            if (s && s !== 'none') def.strike = true;
            const color = getOdfAttr(child, 'color');
            if (color) def.color = color;
            const bg = getOdfAttr(child, 'background-color');
            if (bg && bg !== 'transparent') def.bgColor = bg;
            const fs = getOdfAttr(child, 'font-size');
            if (fs) def.fontSize = fs;
            const ff = getOdfAttr(child, 'font-family') || getOdfAttr(child, 'font-name');
            if (ff) def.fontFamily = ff;
            const pos = getOdfAttr(child, 'text-position');
            if (pos) {
              if (pos.toLowerCase().startsWith('sub') || pos.startsWith('-')) def.subScript = true;
              else if (pos.toLowerCase().startsWith('super') || /^\d/.test(pos)) def.superScript = true;
            }
          } else if (cLocal === 'paragraph-properties') {
            const align = getOdfAttr(child, 'text-align');
            if (align) {
              def.textAlign = align === 'start' ? 'left' : align === 'end' ? 'right' : align;
            }
          } else if (cLocal === 'table-cell-properties') {
            const bg = getOdfAttr(child, 'background-color');
            if (bg && bg !== 'transparent') def.bgColor = bg;
          }
        }
        styleMap.set(name, def);
      } else if (local === 'list-style') {
        const name = getOdfAttr(el, 'name');
        if (!name) continue;
        const firstLevel = Array.from(el.children)[0];
        if (firstLevel) {
          const flName = getOdfLocalName(firstLevel);
          if (flName === 'list-level-style-number') {
            listTypeMap.set(name, 'ol');
          } else {
            listTypeMap.set(name, 'ul');
          }
        }
      }
    }
  }

  return { styleMap, listTypeMap };
}

/**
 * PARSE: Reads an OASIS OpenDocument (.odt / .odf) file, extracts embedded pictures, and reconstructs HTML
 */
export async function parseOdfPackage(
  fileOrBuffer: File | Blob | ArrayBuffer
): Promise<{
  html: string;
  inspection: OdfInspectionResult;
  metadata: { title: string; author: string; createdDate: string; updatedDate: string };
}> {
  let buffer: ArrayBuffer;
  let archiveName = 'document.odt';

  if (fileOrBuffer instanceof File) {
    archiveName = fileOrBuffer.name;
    buffer = await fileOrBuffer.arrayBuffer();
  } else if (fileOrBuffer instanceof Blob) {
    buffer = await fileOrBuffer.arrayBuffer();
  } else {
    buffer = fileOrBuffer;
  }

  const zip = await JSZip.loadAsync(buffer);

  const hasContentXml = zip.file('content.xml') !== null;
  if (!hasContentXml) {
    throw new Error('Not a valid OpenDocument archive: missing content.xml');
  }

  const contentXml = await zip.file('content.xml')!.async('text');
  const stylesXml = zip.file('styles.xml') ? await zip.file('styles.xml')!.async('text') : '';
  const metaXml = zip.file('meta.xml') ? await zip.file('meta.xml')!.async('text') : '';
  const manifestXml = zip.file('META-INF/manifest.xml')
    ? await zip.file('META-INF/manifest.xml')!.async('text')
    : '';

  const extractedPictures: OdfExtractedPicture[] = [];
  const pictureDataMap = new Map<string, string>();

  const pictureEntries = Object.keys(zip.files).filter((path) => {
    return (
      (path.startsWith('Pictures/') || path.startsWith('media/') || path.startsWith('Images/')) &&
      !zip.files[path].dir
    );
  });

  for (const picPath of pictureEntries) {
    const file = zip.files[picPath];
    const mimeType = detectMimeType(picPath);
    const base64Data = await file.async('base64');
    const dataUrl = `data:${mimeType};base64,${base64Data}`;
    const name = picPath.split('/').pop() || picPath;

    pictureDataMap.set(picPath, dataUrl);
    pictureDataMap.set(picPath.replace(/^\//, ''), dataUrl);

    extractedPictures.push({
      name,
      relativePath: picPath,
      dataUrl,
      sizeBytes: Math.round((base64Data.length * 3) / 4),
      mimeType,
    });
  }

  let title = archiveName.replace(/\.[^.]+$/, '');
  let author = 'OpenDocument Author';
  let createdDate = new Date().toLocaleString();
  let updatedDate = new Date().toLocaleString();

  if (metaXml) {
    try {
      const metaDoc = new DOMParser().parseFromString(metaXml, 'text/xml');
      const allMeta = metaDoc.documentElement.getElementsByTagName('*');
      for (let i = 0; i < allMeta.length; i++) {
        const el = allMeta[i];
        const local = getOdfLocalName(el);
        const val = el.textContent?.trim();
        if (!val) continue;
        if (local === 'title') title = val;
        else if (local === 'creator' || local === 'initial-creator') author = val;
        else if (local === 'date' || local === 'creation-date') {
          const parsedDate = new Date(val);
          if (!isNaN(parsedDate.getTime())) {
            createdDate = parsedDate.toLocaleString();
            updatedDate = createdDate;
          }
        }
      }
    } catch (e) {
      console.warn('Failed to parse meta.xml in ODF archive', e);
    }
  }

  const xmlParser = new DOMParser();
  const contentDoc = xmlParser.parseFromString(contentXml, 'text/xml');
  const stylesDoc = stylesXml ? xmlParser.parseFromString(stylesXml, 'text/xml') : null;
  const { styleMap, listTypeMap } = collectOdfStylesAndLists(
    stylesDoc ? [stylesDoc, contentDoc] : [contentDoc]
  );

  const escapeHtml = (text: string) =>
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

  function findDescendantImage(el: Element): Element | undefined {
    const all = el.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      if (getOdfLocalName(all[i]) === 'image') return all[i];
    }
    return undefined;
  }

  function odfNodeToHtml(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return escapeHtml(node.textContent || '');
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as Element;
    const localName = getOdfLocalName(el);

    if (localName === 'covered-table-cell') return '';
    if (localName === 's') {
      const count = parseInt(getOdfAttr(el, 'c') || '1', 10) || 1;
      return ' ' + '&nbsp;'.repeat(Math.max(0, count - 1));
    }
    if (localName === 'tab') {
      return '&nbsp;&nbsp;&nbsp;&nbsp;';
    }
    if (localName === 'line-break') {
      return '<br/>';
    }
    if (localName === 'note') {
      const body = Array.from(el.children).find((c) => getOdfLocalName(c) === 'note-body');
      const noteText = body?.textContent?.trim();
      return noteText ? ` <sup>[${escapeHtml(noteText)}]</sup>` : '';
    }

    const children = Array.from(el.childNodes).map(odfNodeToHtml).join('');

    switch (localName) {
      case 'h': {
        const level = getOdfAttr(el, 'outline-level') || '1';
        const hTag = `h${Math.min(6, Math.max(1, parseInt(level, 10) || 1))}`;
        const styleName = getOdfAttr(el, 'style-name') || '';
        const def = styleMap.get(styleName);
        const alignAttr = def?.textAlign ? ` style="text-align: ${def.textAlign}"` : '';
        return `<${hTag}${alignAttr}>${children || '&nbsp;'}</${hTag}>`;
      }

      case 'p': {
        const styleName = getOdfAttr(el, 'style-name') || '';
        const def = styleMap.get(styleName);
        if (/quotation/i.test(styleName)) {
          return `<blockquote><p>${children || '&nbsp;'}</p></blockquote>`;
        }
        if (/preformatted/i.test(styleName)) {
          return `<pre><code>${children}</code></pre>`;
        }
        const alignAttr = def?.textAlign ? ` style="text-align: ${def.textAlign}"` : '';
        return `<p${alignAttr}>${children || '&nbsp;'}</p>`;
      }

      case 'span': {
        const styleName = getOdfAttr(el, 'style-name') || '';
        const def = styleMap.get(styleName);
        let wrap = children;

        if (def?.subScript) wrap = `<sub>${wrap}</sub>`;
        else if (def?.superScript) wrap = `<sup>${wrap}</sup>`;

        if (def?.strike || /strike/i.test(styleName)) wrap = `<s>${wrap}</s>`;
        if (def?.underline || /underline/i.test(styleName)) wrap = `<u>${wrap}</u>`;
        if (def?.italic || /italic/i.test(styleName)) wrap = `<em>${wrap}</em>`;
        if (def?.bold || /bold/i.test(styleName)) wrap = `<strong>${wrap}</strong>`;

        const styles: string[] = [];
        if (def?.color) styles.push(`color: ${def.color}`);
        if (def?.bgColor) styles.push(`background-color: ${def.bgColor}`);
        if (def?.fontSize) styles.push(`font-size: ${def.fontSize}`);
        if (def?.fontFamily) styles.push(`font-family: '${escapeHtml(def.fontFamily)}', sans-serif`);

        if (/source_code/i.test(styleName)) {
          return `<code>${wrap}</code>`;
        }
        if (styles.length > 0) {
          return `<span style="${styles.join('; ')}">${wrap}</span>`;
        }
        return wrap;
      }

      case 'a': {
        const href = sanitizeUrl(getOdfAttr(el, 'href'), false);
        return `<a href="${escapeHtml(href)}">${children}</a>`;
      }

      case 'list': {
        const styleName = getOdfAttr(el, 'style-name') || '';
        const resolved =
          listTypeMap.get(styleName) || (/number|num/i.test(styleName) ? 'ol' : 'ul');
        return `<${resolved}>${children}</${resolved}>`;
      }

      case 'list-item':
        return `<li>${children}</li>`;

      case 'table':
        return `<table style="width: 100%; border-collapse: collapse;"><tbody>${children}</tbody></table>`;

      case 'table-header-rows':
      case 'table-rows':
        return children;

      case 'table-row':
        return `<tr>${children}</tr>`;

      case 'table-cell': {
        const parentName = el.parentElement?.parentElement ? getOdfLocalName(el.parentElement.parentElement) : '';
        const isHeader = parentName === 'table-header-rows';
        const styleName = getOdfAttr(el, 'style-name') || '';
        const def = styleMap.get(styleName);
        const colspan = parseInt(getOdfAttr(el, 'number-columns-spanned') || '1', 10) || 1;
        const rowspan = parseInt(getOdfAttr(el, 'number-rows-spanned') || '1', 10) || 1;
        const attrs: string[] = [];
        if (colspan > 1) attrs.push(`colspan="${colspan}"`);
        if (rowspan > 1) attrs.push(`rowspan="${rowspan}"`);
        const styles = ['border: 1px solid #cbd5e1', 'padding: 8px 12px'];
        if (def?.bgColor) styles.push(`background-color: ${def.bgColor}`);
        const tag = isHeader ? 'th' : 'td';
        return `<${tag} ${attrs.join(' ')} style="${styles.join('; ')}">${children || '&nbsp;'}</${tag}>`;
      }

      case 'frame': {
        const imgEl = findDescendantImage(el);
        if (imgEl) {
          const href = getOdfAttr(imgEl, 'href') || '';
          const cleanHref = href.replace(/^(\.\/|\/)/, '');
          const dataUrl = pictureDataMap.get(cleanHref) || pictureDataMap.get(href) || '';
          if (dataUrl) {
            return `<img src="${dataUrl}" alt="Embedded ODF Picture" style="max-width: 100%; height: auto; border-radius: 4px;" />`;
          }
        }
        return children;
      }

      case 'image': {
        const href = getOdfAttr(el, 'href') || '';
        const cleanHref = href.replace(/^(\.\/|\/)/, '');
        const dataUrl = pictureDataMap.get(cleanHref) || pictureDataMap.get(href) || '';
        if (dataUrl) {
          return `<img src="${dataUrl}" alt="Embedded ODF Picture" style="max-width: 100%; height: auto;" />`;
        }
        return '';
      }

      case 'body':
      case 'text':
      case 'document-content':
      default:
        return children;
    }
  }

  let officeText: Element | undefined;
  const allContentEls = contentDoc.documentElement.getElementsByTagName('*');
  for (let i = 0; i < allContentEls.length; i++) {
    if (getOdfLocalName(allContentEls[i]) === 'text') {
      officeText = allContentEls[i];
      break;
    }
  }

  let finalHtml = '';
  if (officeText) {
    finalHtml = Array.from(officeText.childNodes).map(odfNodeToHtml).join('\n');
  } else {
    finalHtml = Array.from(contentDoc.childNodes).map(odfNodeToHtml).join('\n');
  }

  finalHtml = sanitizeImportedHtml(finalHtml);

  if (!finalHtml.trim()) {
    finalHtml = `<p>${escapeHtml(contentDoc.textContent || 'Empty document')}</p>`;
  }

  const entries: OdfEntry[] = [];
  let uncompressedBytes = 0;
  zip.forEach((path, entry) => {
    const size = (entry as any)._data?.uncompressedSize || 0;
    entries.push({
      name: path,
      size,
      isDir: entry.dir,
      date: entry.date,
    });
  });

  uncompressedBytes =
    new Blob([contentXml]).size +
    new Blob([stylesXml]).size +
    new Blob([metaXml]).size +
    new Blob([manifestXml]).size;
  extractedPictures.forEach((p) => (uncompressedBytes += p.sizeBytes));

  const fileSizeBytes = buffer.byteLength;
  const ratioNum =
    uncompressedBytes > 0
      ? Math.max(0, Math.round((1 - fileSizeBytes / uncompressedBytes) * 100))
      : 0;
  const compressionRatio = `${ratioNum}%`;

  const inspection: OdfInspectionResult = {
    archiveName,
    projectName: title.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
    fileSizeBytes,
    uncompressedSizeBytes: uncompressedBytes,
    compressionRatio,
    totalEntries: entries.length,
    entries,
    pictures: extractedPictures,
    contentXml,
    stylesXml,
    metaXml,
    manifestXml,
    editorHtml: finalHtml,
    title,
    author,
    createdDate,
    updatedDate,
    cachedAt: new Date().toISOString(),
  };

  saveOdfToLocalCache({
    archiveName,
    projectName: title.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
    fileSizeBytes,
    uncompressedSizeBytes: uncompressedBytes,
    compressionRatio,
    pictureCount: extractedPictures.length,
    entriesCount: entries.length,
    title,
    author,
    cachedAt: new Date().toLocaleString(),
    picturesSummary: extractedPictures.map((p) => ({
      name: p.name,
      sizeBytes: p.sizeBytes,
      mimeType: p.mimeType,
    })),
    snippetHtml: finalHtml.substring(0, 500),
  });

  return {
    html: finalHtml,
    inspection,
    metadata: { title, author, createdDate, updatedDate },
  };
}

export function saveOdfToLocalCache(data: OdfCachedMeta): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_ODF_CACHE, JSON.stringify(data));
  } catch (e) {
    console.warn('Failed to cache ODF metadata in localStorage', e);
  }
}

export function loadOdfFromLocalCache(): OdfCachedMeta | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_ODF_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearOdfLocalCache(): void {
  localStorage.removeItem(LOCAL_STORAGE_ODF_CACHE);
}

export function triggerOdfDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function getSampleOdfHtml(): string {
  return `<h1>Global Climate &amp; Renewable Energy Report 2026</h1>
<p>This document is authored and compiled in strict compliance with the <strong>OASIS OpenDocument Format (ISO/IEC 26300)</strong> standard. The OpenDocument specification defines a vendor-neutral, XML-based file format for office applications.</p>
<h2>1. Executive Summary &amp; Key Findings</h2>
<p>Rapid advances in solar photovoltaic technology, offshore wind farms, and grid-scale lithium-iron-phosphate battery storage systems have reduced global clean energy generation costs by <em>42% over the last five years</em>.</p>
<p><img src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='600' height='260' viewBox='0 0 600 260'><rect width='600' height='260' fill='%230e7490' rx='12'/><text x='300' y='50' fill='white' font-family='sans-serif' font-size='20' font-weight='bold' text-anchor='middle'>Global Renewable Capacity Growth</text><rect x='60' y='160' width='80' height='60' fill='%2338bdf8' rx='4'/><rect x='160' y='130' width='80' height='90' fill='%2338bdf8' rx='4'/><rect x='260' y='100' width='80' height='120' fill='%2338bdf8' rx='4'/><rect x='360' y='70' width='80' height='150' fill='%2338bdf8' rx='4'/><rect x='460' y='40' width='80' height='180' fill='%23f59e0b' rx='4'/><text x='100' y='240' fill='white' font-family='sans-serif' font-size='12' text-anchor='middle'>2022</text><text x='200' y='240' fill='white' font-family='sans-serif' font-size='12' text-anchor='middle'>2023</text><text x='300' y='240' fill='white' font-family='sans-serif' font-size='12' text-anchor='middle'>2024</text><text x='400' y='240' fill='white' font-family='sans-serif' font-size='12' text-anchor='middle'>2025</text><text x='500' y='240' fill='%23f59e0b' font-family='sans-serif' font-size='12' font-weight='bold' text-anchor='middle'>2026 (Target)</text></svg>" alt="Clean Energy Trends Diagram" /></p>
<h2>2. Technical Performance Matrix</h2>
<p>Below is the comparative breakdown of generation efficiency across key energy vectors:</p>
<table border="1">
  <thead>
    <tr>
      <th><strong>Energy Sector</strong></th>
      <th><strong>2024 Capacity (GW)</strong></th>
      <th><strong>2026 Forecast (GW)</strong></th>
      <th><strong>YoY Growth</strong></th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Utility Solar PV</td>
      <td>1,420</td>
      <td>2,150</td>
      <td>+51.4%</td>
    </tr>
    <tr>
      <td>Offshore Wind</td>
      <td>380</td>
      <td>620</td>
      <td>+63.1%</td>
    </tr>
    <tr>
      <td>Grid Battery Storage</td>
      <td>190</td>
      <td>480</td>
      <td>+152.6%</td>
    </tr>
  </tbody>
</table>
<blockquote><p>"The transition to open document standards guarantees archival stability and digital longevity across decades without fear of proprietary lock-in." — OASIS Technical Committee</p></blockquote>
<p>Every element in this file is structured into clean <code>office:body</code>, <code>office:text</code>, and <code>Pictures/</code> parts ready for LibreOffice Writer, Google Docs, and Microsoft Word.</p>`;
}
