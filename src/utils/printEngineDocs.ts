/**
 * printEngineDocs.ts
 * Coordinates printing Backstage Engine documentation & inspector reports
 * without hiding #word-file-backstage or clipping scrollable containers.
 */

export function printEngineDocumentation(docTitle?: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const originalTitle = document.title;
  const body = document.body;

  body.classList.add('printing-engine-docs');
  if (docTitle) {
    document.title = docTitle;
  }

  let cleanedUp = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    body.classList.remove('printing-engine-docs');
    document.title = originalTitle;
    window.removeEventListener('afterprint', cleanup);
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  window.addEventListener('afterprint', cleanup, { once: true });
  // Safety fallback in case browser blocks/defers afterprint
  fallbackTimer = setTimeout(cleanup, 60000);

  // Allow React/layout one animation frame to apply printing-engine-docs class cleanly
  requestAnimationFrame(() => {
    window.print();
  });
}
