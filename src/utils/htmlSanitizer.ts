/**
 * htmlSanitizer.ts
 * Shared sanitization, URL safety, and safe chunked UTF-8/Base64 conversion helpers
 * across all document import/export engines.
 */

export function escapeHtmlText(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Chunked Uint8Array -> Base64 encoder avoiding V8 argument stack overflow on large binaries
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    parts.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return btoa(parts.join(''));
}

/**
 * UTF-8 string -> Base64 without deprecated unescape()
 */
export function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return uint8ArrayToBase64(bytes);
}

/**
 * Base64 / Data URL -> Uint8Array
 */
export function base64ToUint8Array(base64Str: string): Uint8Array {
  const pureBase64 = base64Str.includes(',') ? base64Str.split(',')[1] : base64Str;
  const binaryStr = atob(pureBase64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

/**
 * Validates and sanitizes URLs used in href / src attributes.
 */
export function sanitizeUrl(url?: string | null, allowDataImage = false): string {
  if (!url) return '#';
  const trimmed = url.trim();
  if (!trimmed) return '#';

  const normalized = trimmed.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html')
  ) {
    return '#';
  }
  if (normalized.startsWith('data:') && !allowDataImage) {
    return '#';
  }
  if (
    allowDataImage &&
    normalized.startsWith('data:') &&
    !normalized.startsWith('data:image/')
  ) {
    return '#';
  }
  return trimmed;
}

const DANGEROUS_TAGS = new Set([
  'script',
  'noscript',
  'iframe',
  'object',
  'embed',
  'applet',
  'base',
  'meta',
  'link',
  'style',
  'form',
  'svg',
]);

/**
 * Sanitizes imported HTML before loading into TipTap or saving to storage:
 * - Extracts <body> if full HTML document was provided
 * - Strips dangerous executable/embedding tags (preserving SVG data-URI <img>!)
 * - Strips inline event handlers (on*) and unsafe URI schemes
 */
export function sanitizeImportedHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '<p></p>';
  if (typeof DOMParser === 'undefined') {
    return rawHtml.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  const root = doc.body || doc.documentElement;
  if (!root) return '<p></p>';

  // Remove dangerous elements
  const allElements = Array.from(root.querySelectorAll('*'));
  for (const el of allElements) {
    const tag = el.tagName.toLowerCase();
    if (DANGEROUS_TAGS.has(tag)) {
      el.remove();
      continue;
    }

    // Strip dangerous attributes
    const attrs = Array.from(el.attributes);
    for (const attr of attrs) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === 'href' || name === 'xlink:href') {
        el.setAttribute(attr.name, sanitizeUrl(attr.value, false));
      } else if (name === 'src' || name === 'poster') {
        const cleanSrc = sanitizeUrl(attr.value, true);
        if (cleanSrc === '#' && tag === 'img') {
          el.removeAttribute(attr.name);
        } else {
          el.setAttribute(attr.name, cleanSrc);
        }
      } else if (name === 'style') {
        const val = attr.value;
        // Strip CSS expression(), javascript:, vbscript:, non-image url(), @import, fixed-overlay spoofing
        if (
          /expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding|behavior\s*:|@import/i.test(val) ||
          /url\s*\(\s*['"]?\s*(?:javascript:|vbscript:|data:(?!image\/))/i.test(val)
        ) {
          el.removeAttribute('style');
        } else if (/position\s*:\s*fixed/i.test(val)) {
          el.setAttribute('style', val.replace(/position\s*:\s*fixed\s*;?/gi, ''));
        }
      }
    }
  }

  return root.innerHTML;
}

/**
 * Safely truncates sanitized HTML at top-level block boundaries instead of slicing mid-tag.
 */
export function truncateHtmlSafely(rawHtml: string, maxChars = 4000): string {
  const cleanHtml = sanitizeImportedHtml(rawHtml);
  if (cleanHtml.length <= maxChars || typeof DOMParser === 'undefined') {
    return cleanHtml.length <= maxChars ? cleanHtml : cleanHtml;
  }

  const doc = new DOMParser().parseFromString(cleanHtml, 'text/html');
  const root = doc.body;
  if (!root) return '';

  const container = doc.createElement('div');
  let runningLength = 0;

  for (const child of Array.from(root.childNodes)) {
    const htmlChunk =
      child.nodeType === Node.ELEMENT_NODE
        ? (child as Element).outerHTML
        : escapeHtmlText(child.textContent);

    if (runningLength > 0 && runningLength + htmlChunk.length > maxChars) {
      break;
    }

    container.appendChild(child.cloneNode(true));
    runningLength += htmlChunk.length;
    if (runningLength >= maxChars) break;
  }

  return container.innerHTML || '<p></p>';
}
