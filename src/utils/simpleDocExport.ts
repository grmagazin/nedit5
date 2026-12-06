import { escapeHtmlText, sanitizeImportedHtml } from './htmlSanitizer';

/**
 * Export simple Word-compatible .doc Blob from HTML.
 * Opens natively in Microsoft Word, LibreOffice Writer, Google Docs, and this editor.
 * Kept separate from docxHandler.ts so lightweight panels (like FileBackstage)
 * do not eagerly pull in docx/jszip/mammoth bundles.
 */
export function exportSimpleDocFromHtml(html: string, title = 'Document'): Blob {
  const cleanBody = sanitizeImportedHtml(html);
  const safeTitle = escapeHtmlText(title);

  const docContent = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:w="urn:schemas-microsoft-com:office:word"
xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<title>${safeTitle}</title>
<!--[if gte mso 9]><xml>
<w:WordDocument>
  <w:View>Print</w:View>
  <w:Zoom>100</w:Zoom>
  <w:DoNotOptimizeForBrowser/>
</w:WordDocument>
</xml><![endif]-->
<style>
  @page { size: A4; margin: 25.4mm; }
  body { font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; font-size: 11pt; line-height: 1.5; color: #111827; }
  h1 { color: #185abd; font-size: 22pt; margin: 12pt 0 6pt; }
  h2 { color: #2b579a; font-size: 16pt; margin: 10pt 0 4pt; }
  h3 { color: #1e3a8a; font-size: 13pt; margin: 8pt 0 4pt; }
  p { margin: 0 0 8pt; }
  table { width: 100%; border-collapse: collapse; margin: 12pt 0; }
  th, td { border: 1px solid #cbd5e1; padding: 6pt 8pt; vertical-align: top; }
  th { background-color: #f1f5f9; font-weight: bold; }
  blockquote { border-left: 3pt solid #185abd; padding-left: 10pt; color: #4b5563; font-style: italic; margin: 10pt 0; }
  hr.word-page-break { page-break-after: always; break-after: page; border: 0; }
</style>
</head>
<body>
${cleanBody}
</body>
</html>`;

  return new Blob(['\ufeff', docContent], { type: 'application/msword;charset=utf-8' });
}

/**
 * Trigger browser file download and safely revoke object URL.
 */
export function triggerFileDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const lower = fileName.toLowerCase();
  a.download = lower.endsWith('.docx') || lower.endsWith('.doc') ? fileName : `${fileName}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
