import { Editor } from '@tiptap/react';
import TurndownService from 'turndown';
import { Marked } from 'marked';
import { DocumentSettings, DocumentStats } from '../types';
import { escapeHtmlText, sanitizeImportedHtml } from './htmlSanitizer';
import {
  asyncDeleteCache,
  asyncGetCache,
  asyncPutCache,
  asyncSaveDocumentContent,
  asyncSaveDocumentSettings,
  saveLocalContentSnapshot,
} from './indexedDbStorage';

export interface MarkdownFrontmatter {
  title?: string;
  author?: string;
  date?: string;
  version?: string;
  category?: string;
  tags?: string[];
  description?: string;
  [key: string]: any;
}

export interface MarkdownImageRef {
  alt: string;
  src: string;
  title?: string;
  isBase64: boolean;
  sizeBytes?: number;
}

export interface MarkdownDocumentPackage {
  filename: string;
  markdownContent: string;
  htmlContent: string;
  plainText: string;
  frontmatter: MarkdownFrontmatter;
  images: MarkdownImageRef[];
  stats: {
    words: number;
    characters: number;
    lines: number;
    headingsCount: number;
    tablesCount: number;
    tasksCount: number;
    readingTimeMinutes: number;
  };
  settings: DocumentSettings;
  explicitFrontmatterSettings?: Partial<DocumentSettings>;
  generatedAt: string;
}

export interface MarkdownInspectionResult {
  rawMarkdown: string;
  fileSizeBytes: number;
  packageDoc: MarkdownDocumentPackage;
  validationErrors: string[];
  isValid: boolean;
}

export const STORAGE_KEY_MARKDOWN_CACHE = 'wordpad_markdown_cache';
export const STORAGE_KEY_CONTENT = 'wordpad_document_content';
export const STORAGE_KEY_SETTINGS = 'wordpad_document_settings';

/**
 * Configure Turndown with GFM tables, strikethrough, task lists, and formatting.
 */
export function createConfiguredTurndown(): TurndownService {
  const inlineCellTurndown = new TurndownService({
    headingStyle: 'atx',
    emDelimiter: '*',
    strongDelimiter: '**',
    codeBlockStyle: 'fenced',
  });
  inlineCellTurndown.addRule('mark', {
    filter: ['mark'],
    replacement: (content) => `==${content}==`,
  });
  inlineCellTurndown.addRule('mathInline', {
    filter: (node) =>
      node.nodeName === 'SPAN' &&
      (node.getAttribute('data-type') === 'math-inline' ||
        node.classList.contains('tiptap-math-inline')),
    replacement: (_content, node) => {
      const latex = (node as HTMLElement).getAttribute('data-latex') || node.textContent || '';
      return latex ? `$${latex}$` : '';
    },
  });

  const turndown = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    strongDelimiter: '**',
  });

  // Table rule for GFM markdown tables preserving inline bold/italic/code/links/math
  turndown.addRule('tables', {
    filter: 'table',
    replacement: function (_content, node) {
      const table = node as HTMLTableElement;
      const rows = Array.from(table.rows);
      if (rows.length === 0) return '';

      const tableData: string[][] = [];
      let maxCols = 0;

      rows.forEach((row) => {
        const cells = Array.from(row.cells).map((cell) => {
          const cellMd = inlineCellTurndown
            .turndown(cell.innerHTML || '')
            .trim()
            .replace(/\|/g, '\\|')
            .replace(/\s*\n+\s*/g, ' ');
          return cellMd;
        });
        if (cells.length > maxCols) maxCols = cells.length;
        tableData.push(cells);
      });

      if (tableData.length === 0 || maxCols === 0) return '';

      tableData.forEach((row) => {
        while (row.length < maxCols) row.push('');
      });

      let md = '\n\n';
      const headerRow = tableData[0];
      md += '| ' + headerRow.join(' | ') + ' |\n';
      const sep = headerRow.map(() => '---');
      md += '| ' + sep.join(' | ') + ' |\n';
      for (let i = 1; i < tableData.length; i++) {
        md += '| ' + tableData[i].join(' | ') + ' |\n';
      }

      return md + '\n';
    },
  });

  // Task list rule for TipTap taskItems (collapsing inner wrapper paragraphs)
  turndown.addRule('taskItems', {
    filter: function (node) {
      return (
        node.nodeName === 'LI' &&
        (node.getAttribute('data-type') === 'taskItem' ||
          node.classList.contains('task-item') ||
          node.querySelector('input[type="checkbox"]') !== null)
      );
    },
    replacement: function (content, node) {
      const el = node as HTMLElement;
      const isChecked =
        el.getAttribute('data-checked') === 'true' ||
        (el.querySelector('input[type="checkbox"]') as HTMLInputElement)?.checked === true;
      const cleanContent = content
        .trim()
        .replace(/^\[[ x]\]\s*/i, '')
        .replace(/\s*\n+\s*/g, ' ');
      return `\n- [${isChecked ? 'x' : ' '}] ${cleanContent}\n`;
    },
  });

  // Math Inline & Block rules
  turndown.addRule('mathInline', {
    filter: (node) =>
      node.nodeName === 'SPAN' &&
      (node.getAttribute('data-type') === 'math-inline' ||
        node.classList.contains('tiptap-math-inline')),
    replacement: (_content, node) => {
      const latex = (node as HTMLElement).getAttribute('data-latex') || node.textContent || '';
      return latex ? `$${latex}$` : '';
    },
  });

  turndown.addRule('mathBlock', {
    filter: (node) =>
      node.nodeName === 'DIV' &&
      (node.getAttribute('data-type') === 'math-block' ||
        node.classList.contains('tiptap-math-block')),
    replacement: (_content, node) => {
      const latex = (node as HTMLElement).getAttribute('data-latex') || node.textContent || '';
      return latex ? `\n\n$$\n${latex.trim()}\n$$\n\n` : '';
    },
  });

  // Underline / Highlight / Subscript / Superscript
  turndown.addRule('underline', {
    filter: ['u'],
    replacement: function (content) {
      return `<u>${content}</u>`;
    },
  });

  turndown.addRule('mark', {
    filter: ['mark'],
    replacement: function (content) {
      return `==${content}==`;
    },
  });

  turndown.addRule('subscript', {
    filter: ['sub'],
    replacement: function (content) {
      return `~${content}~`;
    },
  });

  turndown.addRule('superscript', {
    filter: ['sup'],
    replacement: function (content) {
      return `^${content}^`;
    },
  });

  return turndown;
}

/**
 * Converts editor HTML to Markdown with frontmatter and structure analysis.
 */
export function htmlToMarkdownPackage(
  editor: Editor | null,
  settings: DocumentSettings,
  stats: DocumentStats,
  includeFrontmatter: boolean = true
): MarkdownDocumentPackage {
  const htmlContent = editor ? editor.getHTML() : '<p></p>';
  const plainText = editor ? editor.getText() : '';

  // Extract images
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, 'text/html');
  const imgEls = Array.from(doc.querySelectorAll('img'));
  const images: MarkdownImageRef[] = imgEls.map((img) => {
    const src = img.getAttribute('src') || '';
    const alt = img.getAttribute('alt') || 'image';
    const title = img.getAttribute('title') || undefined;
    const isBase64 = src.startsWith('data:');
    const sizeBytes = isBase64 ? Math.round((src.length * 3) / 4) : undefined;
    return { alt, src, title, isBase64, sizeBytes };
  });

  const headingsCount = doc.querySelectorAll('h1, h2, h3, h4, h5, h6').length;
  const tablesCount = doc.querySelectorAll('table').length;
  const tasksCount = doc.querySelectorAll('[data-type="taskItem"], input[type="checkbox"]').length;

  const turndown = createConfiguredTurndown();
  let bodyMarkdown = turndown.turndown(htmlContent);

  // Clean extra blank lines
  bodyMarkdown = bodyMarkdown.replace(/\n{3,}/g, '\n\n').trim();

  // Create frontmatter
  const frontmatter: MarkdownFrontmatter = {
    title: settings.title || 'Untitled Document',
    author: settings.author || 'Author',
    date: settings.createdDate || new Date().toISOString().split('T')[0],
    version: settings.version || '1.0.0',
    pageSize: settings.pageSize || 'letter',
    orientation: settings.orientation || 'portrait',
    margins: settings.margins || 'normal',
    words: stats.words,
    characters: stats.characters,
  };

  let fullMarkdown = bodyMarkdown;

  if (includeFrontmatter) {
    const frontmatterYaml = [
      '---',
      `title: "${(frontmatter.title || 'Document').replace(/"/g, '\\"')}"`,
      `author: "${(frontmatter.author || '').replace(/"/g, '\\"')}"`,
      `date: "${frontmatter.date || ''}"`,
      `version: "${frontmatter.version || '1.0.0'}"`,
      `pageSize: "${frontmatter.pageSize}"`,
      `orientation: "${frontmatter.orientation}"`,
      `margins: "${frontmatter.margins}"`,
      `words: ${stats.words}`,
      'generator: "Office Pro Word Engine - Markdown System (M)"',
      '---',
      '',
      bodyMarkdown,
    ].join('\n');
    fullMarkdown = frontmatterYaml;
  }

  const lines = fullMarkdown.split('\n').length;
  const safeFilename = (settings.title || 'document')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');

  return {
    filename: `${safeFilename}.md`,
    markdownContent: fullMarkdown,
    htmlContent,
    plainText,
    frontmatter,
    images,
    stats: {
      words: stats.words,
      characters: stats.characters,
      lines,
      headingsCount,
      tablesCount,
      tasksCount,
      readingTimeMinutes: stats.readingTimeMinutes,
    },
    settings: { ...settings },
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Triggers browser download of the Markdown file.
 */
export function triggerMarkdownDownload(
  packageDoc: MarkdownDocumentPackage,
  filename?: string
): void {
  const chosenFilename = filename
    ? (filename.endsWith('.md') ? filename : `${filename}.md`)
    : packageDoc.filename;

  const blob = new Blob([packageDoc.markdownContent], {
    type: 'text/markdown;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = chosenFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Parses raw Markdown text (with optional YAML frontmatter) into HTML and inspection metrics.
 */
export function parseMarkdownString(rawText: string): MarkdownInspectionResult {
  const validationErrors: string[] = [];
  let contentWithoutFrontmatter = rawText;
  const frontmatter: MarkdownFrontmatter = {};

  // Check for YAML frontmatter block including empty-body or EOF-terminated frontmatter
  const frontmatterMatch = rawText.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (frontmatterMatch) {
    const yamlContent = frontmatterMatch[1];
    contentWithoutFrontmatter = rawText.slice(frontmatterMatch[0].length);

    yamlContent.split(/\r?\n/).forEach((line) => {
      const colonIndex = line.indexOf(':');
      if (colonIndex > 0) {
        const key = line.slice(0, colonIndex).trim();
        let value = line.slice(colonIndex + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        frontmatter[key] = value;
      }
    });
  }

  // Protect code blocks and inline code while converting extended markdown syntax (math, highlight, sub/sup)
  const codePlaceholders: string[] = [];
  const mathPlaceholders: string[] = [];

  let preparedMd = contentWithoutFrontmatter.replace(/```[\s\S]*?```/g, (m) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(m);
    return `@@NEDIT_CODE_${idx}@@`;
  });
  preparedMd = preparedMd.replace(/`[^`\n]+`/g, (m) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(m);
    return `@@NEDIT_CODE_${idx}@@`;
  });

  // Display math $$...$$
  preparedMd = preparedMd.replace(/\$\$\s*([\s\S]+?)\s*\$\$/g, (_m, latex: string) => {
    const idx = mathPlaceholders.length;
    const escapedLatex = escapeHtmlText(latex.trim());
    mathPlaceholders.push(`<div data-type="math-block" data-latex="${escapedLatex}">${escapedLatex}</div>`);
    return `\n\n@@NEDIT_MATH_${idx}@@\n\n`;
  });

  // Inline math $...$ (avoid currency like "$10 and $20")
  preparedMd = preparedMd.replace(/(^|[^\\$])\$(?!\s)((?:\\\$|[^$\n])+?)(?<!\s)\$(?!\d)/g, (_m, prefix: string, latex: string) => {
    const trimmed = latex.trim();
    if (/^\d[\d,.]*$/.test(trimmed)) return `${prefix}$${latex}$`;
    const idx = mathPlaceholders.length;
    const escapedLatex = escapeHtmlText(trimmed);
    mathPlaceholders.push(`<span data-type="math-inline" data-latex="${escapedLatex}">${escapedLatex}</span>`);
    return `${prefix}@@NEDIT_MATH_${idx}@@`;
  });

  // Highlight, superscript, subscript extensions
  preparedMd = preparedMd
    .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
    .replace(/\^([^\^\s\n]+)\^/g, '<sup>$1</sup>')
    .replace(/(^|[^~])~([^~\s\n]+)~(?!~)/g, '$1<sub>$2</sub>');

  // Restore code snippets so Marked renders fenced & inline code normally
  preparedMd = preparedMd.replace(/@@NEDIT_CODE_(\d+)@@/g, (_m, i) => codePlaceholders[Number(i)] || '');

  // Parse Markdown to HTML using an isolated Marked instance
  let htmlResult = '';
  try {
    const localMarked = new Marked({ gfm: true, breaks: false });
    const parsedHtml = localMarked.parse(preparedMd);
    htmlResult = typeof parsedHtml === 'string' ? parsedHtml : '';
  } catch (err: any) {
    validationErrors.push('Markdown parsing error: ' + err.message);
    htmlResult = `<p>${escapeHtmlText(contentWithoutFrontmatter)}</p>`;
  }

  // Restore math HTML placeholders
  htmlResult = htmlResult.replace(/<p>\s*@@NEDIT_MATH_(\d+)@@\s*<\/p>|@@NEDIT_MATH_(\d+)@@/g, (_m, blockIdx, inlineIdx) => {
    const idx = Number(blockIdx ?? inlineIdx);
    return mathPlaceholders[idx] || '';
  });

  // Post-process HTML for TipTap taskItems and sanitize unsafe HTML
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlResult, 'text/html');

  const listItems = doc.querySelectorAll('li');
  listItems.forEach((li) => {
    const checkbox = li.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    if (checkbox) {
      const isChecked = checkbox.checked || checkbox.hasAttribute('checked');
      li.setAttribute('data-type', 'taskItem');
      li.setAttribute('data-checked', isChecked ? 'true' : 'false');
      checkbox.remove();
      // Trim leading whitespace node left after checkbox removal
      if (li.firstChild && li.firstChild.nodeType === Node.TEXT_NODE) {
        li.firstChild.textContent = (li.firstChild.textContent || '').replace(/^\s+/, '');
      }
      const parentUl = li.parentElement;
      if (parentUl && parentUl.tagName === 'UL') {
        parentUl.setAttribute('data-type', 'taskList');
      }
    }
  });

  const finalHtml = sanitizeImportedHtml(doc.body.innerHTML);
  const sanitizedDoc = parser.parseFromString(finalHtml, 'text/html');

  // Extract images
  const imgEls = Array.from(sanitizedDoc.querySelectorAll('img'));
  const images: MarkdownImageRef[] = imgEls.map((img) => {
    const src = img.getAttribute('src') || '';
    const alt = img.getAttribute('alt') || 'image';
    const isBase64 = src.startsWith('data:');
    const sizeBytes = isBase64 ? Math.round((src.length * 3) / 4) : undefined;
    return { alt, src, isBase64, sizeBytes };
  });

  const plainText = sanitizedDoc.body.textContent || '';
  const words = plainText.trim() ? plainText.trim().split(/\s+/).length : 0;
  const characters = plainText.length;
  const lines = rawText.split('\n').length;
  const headingsCount = sanitizedDoc.querySelectorAll('h1, h2, h3, h4, h5, h6').length;
  const tablesCount = sanitizedDoc.querySelectorAll('table').length;
  const tasksCount = sanitizedDoc.querySelectorAll('li[data-type="taskItem"], input[type="checkbox"]').length;
  const readingTimeMinutes = Math.max(1, Math.ceil(words / 200));

  const resolvedTitle =
    frontmatter.title ||
    sanitizedDoc.querySelector('h1')?.textContent?.trim() ||
    'Imported Markdown Document';

  // Track only settings explicitly present in frontmatter so user's current theme/layout isn't clobbered
  const explicitFrontmatterSettings: Partial<DocumentSettings> = {
    title: resolvedTitle,
  };
  if (frontmatter.author) explicitFrontmatterSettings.author = frontmatter.author;
  if (frontmatter.version) explicitFrontmatterSettings.version = frontmatter.version;
  if (frontmatter.date) explicitFrontmatterSettings.createdDate = frontmatter.date;
  if (frontmatter.margins) explicitFrontmatterSettings.margins = frontmatter.margins as any;
  if (frontmatter.orientation) explicitFrontmatterSettings.orientation = frontmatter.orientation as any;
  if (frontmatter.pageSize) explicitFrontmatterSettings.pageSize = frontmatter.pageSize as any;

  const docSettings: DocumentSettings = {
    title: resolvedTitle,
    author: frontmatter.author || 'Imported Author',
    version: frontmatter.version || '1.0.0',
    createdDate: frontmatter.date || new Date().toISOString().split('T')[0],
    updatedDate: new Date().toLocaleDateString(),
    pageColor: '#ffffff',
    isDarkMode: false,
    margins: (frontmatter.margins as any) || 'normal',
    orientation: (frontmatter.orientation as any) || 'portrait',
    pageSize: (frontmatter.pageSize as any) || 'letter',
    zoom: 100,
    showRuler: true,
    showGridlines: false,
    viewMode: 'print',
  };

  const safeFilename = resolvedTitle
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');

  const packageDoc: MarkdownDocumentPackage = {
    filename: `${safeFilename}.md`,
    markdownContent: rawText,
    htmlContent: finalHtml,
    plainText,
    frontmatter,
    images,
    stats: {
      words,
      characters,
      lines,
      headingsCount,
      tablesCount,
      tasksCount,
      readingTimeMinutes,
    },
    settings: docSettings,
    explicitFrontmatterSettings,
    generatedAt: new Date().toISOString(),
  };

  return {
    rawMarkdown: rawText,
    fileSizeBytes: new Blob([rawText]).size,
    packageDoc,
    validationErrors,
    isValid: validationErrors.length === 0,
  };
}

/**
 * Restores a parsed Markdown document package into the active TipTap editor.
 */
export function restoreMarkdownToEditor(
  packageDoc: MarkdownDocumentPackage,
  editor: Editor | null,
  onUpdateSettings?: (settings: Partial<DocumentSettings>) => void,
  onSaveToLocalStorage?: () => void
): void {
  if (!editor) return;

  const cleanHtml = sanitizeImportedHtml(packageDoc.htmlContent || '');
  editor.commands.setContent(cleanHtml);

  const settingsPatch: Partial<DocumentSettings> = {
    ...(packageDoc.explicitFrontmatterSettings || { title: packageDoc.settings.title }),
    updatedDate: new Date().toLocaleString(),
  };

  if (onUpdateSettings) {
    onUpdateSettings(settingsPatch);
  }

  // Persist to IndexedDB + timestamped localStorage snapshot
  void asyncSaveDocumentContent(cleanHtml);
  try {
    const existingRaw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    const parsedExisting = existingRaw ? JSON.parse(existingRaw) : null;
    const mergedSettings =
      parsedExisting && typeof parsedExisting === 'object' && !Array.isArray(parsedExisting)
        ? { ...parsedExisting, ...settingsPatch }
        : { ...packageDoc.settings, ...settingsPatch };
    void asyncSaveDocumentSettings(mergedSettings);
    saveLocalContentSnapshot(cleanHtml);
    saveMarkdownToLocalCache(packageDoc);
  } catch (err) {
    console.warn('LocalStorage error while restoring Markdown:', err);
  }

  if (onSaveToLocalStorage) {
    onSaveToLocalStorage();
  }
}

const IDB_MARKDOWN_FULL_KEY = 'wordpad_markdown_full';

/**
 * Local cache management for Markdown backups (metadata in localStorage, full payload in IndexedDB).
 */
export function saveMarkdownToLocalCache(packageDoc: MarkdownDocumentPackage): void {
  try {
    const compactMeta = {
      timestamp: packageDoc.generatedAt,
      title: packageDoc.settings.title,
      words: packageDoc.stats.words,
      lines: packageDoc.stats.lines,
      imagesCount: packageDoc.images.length,
      sizeBytes: new Blob([packageDoc.markdownContent]).size,
    };
    localStorage.setItem(STORAGE_KEY_MARKDOWN_CACHE, JSON.stringify(compactMeta));
    void asyncPutCache(IDB_MARKDOWN_FULL_KEY, packageDoc);
  } catch (err) {
    console.warn('Unable to cache Markdown metadata:', err);
  }
}

export function loadMarkdownFromLocalCache(): any | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MARKDOWN_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (err) {
    console.warn('Failed to load Markdown from cache:', err);
    return null;
  }
}

export async function asyncLoadMarkdownFromLocalCache(): Promise<any | null> {
  const meta = loadMarkdownFromLocalCache();
  const fullPkg = await asyncGetCache<MarkdownDocumentPackage>(IDB_MARKDOWN_FULL_KEY);
  if (fullPkg) {
    return {
      ...(meta || {
        timestamp: fullPkg.generatedAt,
        title: fullPkg.settings?.title,
        words: fullPkg.stats?.words || 0,
        lines: fullPkg.stats?.lines || 0,
        imagesCount: fullPkg.images?.length || 0,
        sizeBytes: new Blob([fullPkg.markdownContent || '']).size,
      }),
      packageDoc: fullPkg,
    };
  }
  return meta;
}

export function clearMarkdownLocalCache(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_MARKDOWN_CACHE);
    void asyncDeleteCache(IDB_MARKDOWN_FULL_KEY);
  } catch (err) {
    console.warn('Failed to clear Markdown cache:', err);
  }
}

/**
 * Sample Markdown file for demonstration and quick testing.
 */
export function getSampleMarkdown(): string {
  return `---
title: "Modern Technical Specification & Markdown Engine Guide"
author: "Engineering Lead"
date: "2026-09-24"
version: "2.5.0"
category: "Architecture"
tags: ["markdown", "tiptap", "spec", "gfm"]
pageSize: "letter"
orientation: "portrait"
margins: "normal"
generator: "Office Pro Word Engine - Markdown System (M)"
---

# Modern Technical Specification & Markdown Engine Guide

> *Office Pro Document Suite • Markdown Specification v2.5.0 • GitHub Flavored Markdown (GFM) Compliant*

---

## 1. Executive Overview

This document highlights the capabilities of the **Markdown (.md)** bidirectional serialization engine. It bridges the gap between clean developer-friendly plain text documents and rich typography formatted for executive office reading.

### Key Capabilities
- **Bi-directional conversion**: Seamless conversion between TipTap rich DOM trees and clean Markdown syntax.
- **GFM Table support**: High-fidelity conversion of styled data tables into standard Markdown grid tables.
- **Task checklists**: Interactive checklists (\`- [x]\` and \`- [ ]\`) preserved with status.
- **Frontmatter awareness**: Preserves YAML headers containing document metadata, page setup, and versioning.

---

## 2. Benchmark & Compatibility Grid

| Feature Component | Markdown Syntax | TipTap Node | Fidelity Rating |
| :--- | :--- | :--- | :--- |
| **Section Headings** | \`# H1\`, \`## H2\`, \`### H3\` | Heading Level 1-6 | 100% Native |
| **Bold & Emphasis** | \`**bold**\` & \`*italic*\` | Bold & Italic Marks | 100% Native |
| **Data Tables** | \`| Col1 | Col2 |\` | Table & TableRow | 100% GFM Compliant |
| **Code Blocks** | \`\`\`typescript ... \`\`\` | CodeBlock (Fenced) | 100% Native |
| **Task Lists** | \`- [x] Done\`, \`- [ ] Todo\` | TaskList & TaskItem | 100% Interactive |
| **Blockquotes** | \`> Quote text\` | Blockquote Node | 100% Preserved |

---

## 3. Implementation Verification Checklist

- [x] Full YAML Frontmatter parsing with automatic title extraction
- [x] GFM Table formatting with aligned column pipes
- [x] Embedded Base64 media & image URL preservation
- [x] Sandboxed live visual rendering preview with typography styling
- [ ] Direct export to GitHub Readme and Obsidian Vaults

---

## 4. Code Sample: Markdown Serialization Routine

\`\`\`typescript
import { createConfiguredTurndown } from './markdownHandler';

export function exportDocumentToMarkdown(editor: Editor) {
  const turndown = createConfiguredTurndown();
  const html = editor.getHTML();
  const markdown = turndown.turndown(html);
  return markdown;
}
\`\`\`

---

## 5. Architectural Notes

Markdown documents exported through this engine are immediately usable in:
1. **GitHub Repositories**: Display flawlessly in READMEs, wikis, and PR summaries.
2. **Obsidian & Foam**: Full compatibility with second-brain knowledge management vaults.
3. **Static Site Generators**: Native feed for Astro, Next.js, Hugo, VitePress, and Docusaurus.
`;
}
