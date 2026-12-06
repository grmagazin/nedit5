import { sanitizeUrl } from './htmlSanitizer';

/**
 * Opens an external http/https URL in a new browser tab safely without window.open().
 */
export function openExternalUrlSafe(rawUrl: string): void {
  const safeHref = sanitizeUrl(rawUrl, false);
  if (!safeHref || safeHref === '#') return;

  const anchor = document.createElement('a');
  anchor.href = safeHref;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
