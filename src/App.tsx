/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import CharacterCount from '@tiptap/extension-character-count';
import { TextSelection, NodeSelection } from '@tiptap/pm/state';
import { findTable } from '@tiptap/pm/tables';

import {
  FontSize,
  FontFamily,
  LineHeight,
  LetterSpacing,
  TextEffects,
  ParagraphFormatting,
  CustomHorizontalRule,
  CustomTable,
  CustomTableCell,
  CustomTableHeader,
  CustomDiv,
  CustomImage,
} from './extensions/customExtensions';
import { MathInline, MathBlock } from './extensions/mathExtension';
import { SpellCheckHighlight } from './extensions/SpellCheckHighlight';
import {
  CopiedWordFormat,
  copyFormatFromEditor,
  applyFormatToEditor,
  describeFormat,
} from './utils/formatPainter';
import { initialDocumentContent } from './utils/initialContent';
import { RibbonTab, DocumentSettings, DocumentStats, DocumentComment } from './types';
import { calculateDocumentPages } from './utils/pageCalculator';

import { RibbonHeader } from './components/RibbonHeader';
import { RibbonToolbar } from './components/RibbonToolbar';
import { DocumentCanvas } from './components/DocumentCanvas';
import { StatusBar } from './components/StatusBar';
import { TableContextMenu } from './components/TableContextMenu';
import { AutoCorrectIndicator } from './components/AutoCorrectIndicator';
import {
  isAutoCorrectEnabled,
  setAutoCorrectEnabledStorage,
  scanCompletedParagraph,
  scanCompletedSentence,
  applyAutoCorrection,
  applyAllAutoCorrections,
  AutoCorrectionItem,
} from './utils/AutoCorrect';
import type { BackstageTab } from './components/FileBackstage';
import type { AboutTab } from './components/AboutSuiteModal';
import { Maximize2 } from 'lucide-react';
import { compressImageToDataUrl } from './utils/imageCompressor';
import {
  asyncSaveDocumentContent,
  asyncLoadDocumentContent,
  asyncSaveDocumentSettings,
  asyncLoadDocumentSettings,
  clearStorageCache,
  saveLocalContentSnapshot,
  cleanAllLocalDocumentCaches,
} from './utils/indexedDbStorage';
import { openExternalUrlSafe } from './utils/externalLink';
import { safeLazy, LazyModuleBoundary } from './utils/safeLazyLoad';
import { EditorErrorBoundary } from './components/EditorErrorBoundary';
import {
  normalizeLoadedDocumentSettings,
  normalizeThemeSettingsPatch,
} from './utils/themeUtils';

const FindReplaceModal = safeLazy(
  () => import('./components/FindReplaceModal').then((m) => ({ default: m.FindReplaceModal })),
  { name: 'FindReplaceModal', timeoutMs: 12000 }
);
const DocumentStatsModal = safeLazy(
  () => import('./components/DocumentStatsModal').then((m) => ({ default: m.DocumentStatsModal })),
  { name: 'DocumentStatsModal', timeoutMs: 12000 }
);
const FileBackstage = safeLazy(
  () => import('./components/FileBackstage').then((m) => ({ default: m.FileBackstage })),
  { name: 'FileBackstage', timeoutMs: 15000 }
);
const NavigationPane = safeLazy(
  () => import('./components/NavigationPane').then((m) => ({ default: m.NavigationPane })),
  { name: 'NavigationPane', timeoutMs: 12000 }
);
const SeoCheckSidebar = safeLazy(
  () => import('./components/SeoCheckSidebar').then((m) => ({ default: m.SeoCheckSidebar })),
  { name: 'SeoCheckSidebar', timeoutMs: 12000 }
);
const TableEditSidebar = safeLazy(
  () => import('./components/TableEditSidebar').then((m) => ({ default: m.TableEditSidebar })),
  { name: 'TableEditSidebar', timeoutMs: 12000 }
);
const TableToolsSidebar = safeLazy(
  () => import('./components/TableToolsSidebar').then((m) => ({ default: m.TableToolsSidebar })),
  { name: 'TableToolsSidebar', timeoutMs: 12000 }
);
const BorderEditSidebar = safeLazy(
  () => import('./components/BorderEditSidebar').then((m) => ({ default: m.BorderEditSidebar })),
  { name: 'BorderEditSidebar', timeoutMs: 12000 }
);
const ImageWizardSidebar = safeLazy(
  () => import('./components/ImageWizardSidebar').then((m) => ({ default: m.ImageWizardSidebar })),
  { name: 'ImageWizardSidebar', timeoutMs: 12000 }
);
const QuickBlocksSidebar = safeLazy(
  () => import('./components/QuickBlocksSidebar').then((m) => ({ default: m.QuickBlocksSidebar })),
  { name: 'QuickBlocksSidebar', timeoutMs: 12000 }
);
const FormatterSidebar = safeLazy(
  () => import('./components/FormatterSidebar').then((m) => ({ default: m.FormatterSidebar })),
  { name: 'FormatterSidebar', timeoutMs: 12000 }
);
const AiAssistantSidebar = safeLazy(
  () => import('./components/AiAssistantSidebar').then((m) => ({ default: m.AiAssistantSidebar })),
  { name: 'AiAssistantSidebar', timeoutMs: 12000 }
);
const HyperLinkSidebar = safeLazy(
  () => import('./components/HyperLinkSidebar').then((m) => ({ default: m.HyperLinkSidebar })),
  { name: 'HyperLinkSidebar', timeoutMs: 12000 }
);

const VoiceCommandSidebar = safeLazy(
  () => import('./components/VoiceCommandSidebar').then((m) => ({ default: m.VoiceCommandSidebar })),
  { name: 'VoiceCommandSidebar', timeoutMs: 12000 }
);
const SpellCheckSidebar = safeLazy(
  () => import('./components/SpellCheckSidebar').then((m) => ({ default: m.SpellCheckSidebar })),
  { name: 'SpellCheckSidebar', timeoutMs: 12000 }
);
const SpellBrowserSidebar = safeLazy(
  () => import('./components/SpellBrowserSidebar').then((m) => ({ default: m.SpellBrowserSidebar })),
  { name: 'SpellBrowserSidebar', timeoutMs: 12000 }
);
const TranslateSidebar = safeLazy(
  () => import('./components/TranslateSidebar').then((m) => ({ default: m.TranslateSidebar })),
  { name: 'TranslateSidebar', timeoutMs: 12000 }
);
const CommentsSidebar = safeLazy(
  () => import('./components/CommentsSidebar').then((m) => ({ default: m.CommentsSidebar })),
  { name: 'CommentsSidebar', timeoutMs: 12000 }
);
const FxWizardSidebar = safeLazy(
  () => import('./components/FxWizardSidebar').then((m) => ({ default: m.FxWizardSidebar })),
  { name: 'FxWizardSidebar', timeoutMs: 12000 }
);
const AboutSuiteModal = safeLazy(
  () => import('./components/AboutSuiteModal'),
  { name: 'AboutSuiteModal', timeoutMs: 12000 }
);

const SidebarLoadingFallback = () => (
  <div className="w-84 sm:w-88 flex-shrink-0 bg-white dark:bg-neutral-800 border-l border-slate-200 dark:border-neutral-700 flex items-center justify-center p-8 text-xs text-slate-400 dark:text-neutral-400">
    <div className="flex items-center gap-2">
      <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      <span>Loading...</span>
    </div>
  </div>
);

const NavPaneLoadingFallback = () => (
  <div className="w-64 flex-shrink-0 bg-white dark:bg-neutral-800 border-r border-slate-200 dark:border-neutral-700 flex items-center justify-center p-8 text-xs text-slate-400 dark:text-neutral-400">
    <div className="flex items-center gap-2">
      <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      <span>Loading...</span>
    </div>
  </div>
);

const BackstageLoadingFallback = () => (
  <div
    id="word-file-backstage-loading"
    className="fixed inset-0 z-[99990] bg-[#185abd] flex items-center justify-center text-white"
    style={{ position: 'fixed', zIndex: 99990 }}
  >
    <div className="flex flex-col items-center gap-3">
      <div className="w-8 h-8 border-3 border-white border-t-transparent rounded-full animate-spin" />
      <span className="text-sm font-medium tracking-wide">Loading File Menu...</span>
    </div>
  </div>
);

const STORAGE_KEY_CONTENT = 'wordpad_document_content';
const STORAGE_KEY_SETTINGS = 'wordpad_document_settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<RibbonTab>('home');
  const [showBackstage, setShowBackstage] = useState(false);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [aboutSuiteTab, setAboutSuiteTab] = useState<AboutTab | null>(null);
  const [isSaved, setIsSaved] = useState(true);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const pendingDocRevisionRef = useRef<number>(0);
  const lastSavedRevisionRef = useRef<number>(0);
  const lastAutoSaveTimestampRef = useRef<number>(Date.now());
  const [backstageInitialTab, setBackstageInitialTab] = useState<BackstageTab>('info');
  const [showCommentsPanel, setShowCommentsPanel] = useState(false);
  const [comments, setComments] = useState<DocumentComment[]>(() => {
    try {
      const raw = localStorage.getItem('wordpad_document_comments');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [
      {
        id: 'comment-1',
        author: 'Editorial Review',
        text: 'Please verify section metrics, key citations, and executive bibliography before final export.',
        timestamp: 'Today, 10:45 AM',
        selectedText: 'Executive Summary',
        resolved: false,
      },
    ];
  });

  useEffect(() => {
    try {
      localStorage.setItem('wordpad_document_comments', JSON.stringify(comments));
    } catch {
      // ignore
    }
  }, [comments]);

  const handleOpenThemes = useCallback(() => {
    setBackstageInitialTab('new');
    setShowBackstage(true);
  }, []);

  const handleOpenBackstageNormal = useCallback(() => {
    setBackstageInitialTab('info');
    setShowBackstage(true);
  }, []);

  useEffect(() => {
    const handleOpenAboutSuite = (event: Event) => {
      const customEvent = event as CustomEvent<{ tab?: AboutTab }>;
      setAboutSuiteTab(customEvent.detail?.tab || 'futures');
    };
    window.addEventListener('nedit:open-about-suite', handleOpenAboutSuite);
    return () => {
      window.removeEventListener('nedit:open-about-suite', handleOpenAboutSuite);
    };
  }, []);

  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem('wordpad_autosave_enabled');
      if (val !== null) return val === 'true';
    } catch {
      // fallback
    }
    return true; // Default to AutoSave ON
  });

  const autoSaveEnabledRef = useRef(autoSaveEnabled);
  useEffect(() => {
    autoSaveEnabledRef.current = autoSaveEnabled;
  }, [autoSaveEnabled]);

  const handleToggleAutoSave = useCallback((enabled: boolean) => {
    setAutoSaveEnabled(enabled);
    try {
      localStorage.setItem('wordpad_autosave_enabled', String(enabled));
    } catch {
      // ignore
    }
  }, []);

  // Smart AutoCorrect State (Default: OFF, stored in localStorage 'nedit_autocorrect_enabled')
  const [autoCorrectEnabled, setAutoCorrectEnabled] = useState<boolean>(() => isAutoCorrectEnabled());
  const [autoCorrectSuggestions, setAutoCorrectSuggestions] = useState<AutoCorrectionItem[]>([]);

  const handleToggleAutoCorrect = useCallback(() => {
    setAutoCorrectEnabled((prev) => {
      const next = !prev;
      setAutoCorrectEnabledStorage(next);
      if (!next) {
        setAutoCorrectSuggestions([]);
      }
      return next;
    });
  }, []);

  // Settings initial state with local storage fallback
  const [settings, setSettings] = useState<DocumentSettings>(() => {
    const defaultMeta = {
      author: 'Alexander Morgan',
      tags: 'Personal',
      version: '1.0.0',
      createdDate: '9/17/2026, 9:08:44 AM',
      updatedDate: '9/23/2026, 4:36:34 PM',
      headerLeft: '',
      headerRight: '',
      headerShowPages: false,
      headerPageStart: 1,
      headerPageTotal: 1,
      headerPageSeparator: '-',
      footerLeft: '',
      footerRight: '',
      footerShowPages: true,
      footerPageStart: 1,
      footerPageTotal: 1,
      footerPageSeparator: '-',
      showHeaderFooter: true,
    };
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          if (parsed.headerPageTotal === 44) parsed.headerPageTotal = 1;
          if (parsed.footerPageTotal === 44) parsed.footerPageTotal = 1;
          return normalizeLoadedDocumentSettings({ ...defaultMeta, ...parsed } as DocumentSettings);
        }
      }
    } catch {
      // ignore
    }
    return {
      title: 'Untitled Document.docx',
      ...defaultMeta,
      orientation: 'portrait',
      pageSize: 'a4',
      margins: 'narrow',
      pageColor: '#ffffff',
      zoom: 100,
      showRuler: true,
      rulerUnit: (() => {
        try {
          const val = localStorage.getItem('wordpad_ruler_unit');
          if (val === 'cm' || val === 'inches') return val;
        } catch {
          // ignore
        }
        return 'inches';
      })(),
      showGridlines: false,
      showParagraphMarks: true,
      showNavigationPane: false,
      showSeoPane: false,
      showTableEditPane: false,
      showTableToolsPane: false,
      enableTableHandle: (() => {
        try {
          const val = localStorage.getItem('wordpad_enable_table_handle');
          if (val !== null) return val === 'true';
        } catch {
          // ignore
        }
        return true;
      })(),
      showBorderEditPane: false,
      enableBorderHandle: (() => {
        try {
          const val = localStorage.getItem('wordpad_enable_border_handle');
          if (val !== null) return val === 'true';
        } catch {
          // ignore
        }
        return false;
      })(),
      showHyperLinkPane: false,
      hyperLinkMode: (() => {
        try {
          const val = localStorage.getItem('wordpad_hyperlink_mode');
          if (val === 'edit' || val === 'navigate') return val;
        } catch {
          // ignore
        }
        return 'navigate';
      })(),
      linkedImageMode: false,
      showImageWizardPane: false,
      showFxWizardPane: false,
      showFormatterPane: false,
      showQuickBlocksPane: false,
      showVoiceCommandPane: false,
      showSpellCheckPane: false,
      showSpellBrowserPane: false,
      browserSpellCheckEnabled: false,
      isFocusMode: false,
      isRibbonCollapsed: false,
      viewMode: 'print',
      themeMode: (() => {
        try {
          const val = localStorage.getItem('wordpad_theme_mode');
          if (val === 'light' || val === 'canvasDark' || val === 'fullDark' || val === 'sepia') {
            return val;
          }
        } catch {
          // ignore
        }
        return 'light';
      })(),
      isDarkMode: false,
      columns: 1,
      showShadow: true,
      pageBorderStyle: 'simple-shadow',
      watermark: '',
      customWatermark: 'CONFIDENTIAL',
    };
  });

  const [stats, setStats] = useState<DocumentStats>({
    words: 0,
    characters: 0,
    charactersNoSpaces: 0,
    paragraphs: 0,
    readingTimeMinutes: 1,
  });

  const [activePageNumber, setActivePageNumber] = useState(1);
  const [totalPagesCount, setTotalPagesCount] = useState(1);

  const handlePageCountChange = useCallback((total: number, active: number) => {
    setTotalPagesCount(total);
    setActivePageNumber(active);
  }, []);

  // Timer refs for smart debouncing
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const heavyStatsTimerRef = useRef<NodeJS.Timeout | null>(null);
  const autoCorrectTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pageCalcTimerRef = useRef<NodeJS.Timeout | null>(null);

  // 1. Fast, instant character & word count on every keystroke
  const updateLightStats = useCallback((editorInstance: any) => {
    if (!editorInstance) return;
    const text = editorInstance.getText();
    const words = editorInstance.storage.characterCount?.words() ?? (text.trim() ? text.trim().split(/\s+/).length : 0);
    const characters = editorInstance.storage.characterCount?.characters() ?? text.length;
    const charactersNoSpaces = text.replace(/\s/g, '').length;
    const readingTimeMinutes = Math.max(1, Math.ceil(words / 200));

    setStats((prev) => ({
      ...prev,
      words,
      characters,
      charactersNoSpaces,
      readingTimeMinutes,
    }));
  }, []);

  // 2. Heavy DOM & AST structure calculations (paragraphs & multi-page DOM measuring)
  const updateHeavyStats = useCallback((editorInstance: any, forceRecalc: boolean = false) => {
    if (!editorInstance || editorInstance.isDestroyed) return;

    // Count non-empty paragraphs from JSON AST
    const json = editorInstance.getJSON();
    let paragraphs = 0;
    if (json.content) {
      paragraphs = json.content.filter((n: any) => n.type === 'paragraph' || n.type === 'heading').length;
    }

    setStats((prev) => ({
      ...prev,
      paragraphs: Math.max(1, paragraphs),
    }));

    // Smart / Manual Page Calculation:
    // If in manual mode (or doc has >= 20 pages), skip heavy layout DOM queries unless forceRecalc is true!
    const isManualMode = settingsRef.current.pageCalcMode === 'manual' || totalPagesCount >= 20;
    if (!isManualMode || forceRecalc) {
      const pmEl = document.querySelector('.ProseMirror');
      if (pmEl) {
        const docPages = calculateDocumentPages(
          editorInstance,
          settingsRef.current.pageSize,
          settingsRef.current.orientation
        );
        setTotalPagesCount(docPages.length);

        // If newly calculated pages >= 20 and mode not explicitly configured, default to manual
        if (docPages.length >= 20 && !settingsRef.current.pageCalcMode) {
          setSettings((prev) => ({ ...prev, pageCalcMode: 'manual' }));
        }
      }
    }
  }, [totalPagesCount]);

  // Coordinated stats scheduler: instant light stats + 400ms deferred heavy stats
  const scheduleStatsUpdate = useCallback((editorInstance: any, immediateHeavy: boolean = false) => {
    updateLightStats(editorInstance);
    if (heavyStatsTimerRef.current) {
      clearTimeout(heavyStatsTimerRef.current);
    }
    if (immediateHeavy) {
      updateHeavyStats(editorInstance, true);
    } else {
      heavyStatsTimerRef.current = setTimeout(() => {
        updateHeavyStats(editorInstance, false);
      }, 400);
    }
  }, [updateLightStats, updateHeavyStats]);

  // Settings ref to access current mode inside callbacks without stale closures
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const spellManagerRef = useRef<typeof import('./utils/spellHighlightManager') | null>(null);
  const isHydratingFromStorageRef = useRef(false);
  const pendingSettingsRevisionRef = useRef<number>(0);

  // Persist settings and keep themeMode / pageColor synchronized
  const handleUpdateSettings = useCallback((newPartial: Partial<DocumentSettings>) => {
    pendingSettingsRevisionRef.current += 1;
    setSettings((prev) => {
      const updatedPartial = normalizeThemeSettingsPatch(prev, newPartial);
      const next = { ...prev, ...updatedPartial };
      if (next.themeMode) {
        try {
          localStorage.setItem('wordpad_theme_mode', next.themeMode);
        } catch {
          // ignore
        }
      }
      if (autoSaveEnabledRef.current) {
        asyncSaveDocumentSettings(next);
      } else {
        setIsSaved(false);
      }
      return next;
    });
  }, []);

  // Initialize Tiptap Editor
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
        horizontalRule: false,
        link: false,
        underline: false,
        undoRedo: {
          depth: 50,
          newGroupDelay: 800,
        },
      }),
      CustomHorizontalRule,
      CustomDiv,
      Underline,
      TextStyle,
      FontSize,
      FontFamily,
      LineHeight,
      LetterSpacing,
      TextEffects,
      ParagraphFormatting,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      CustomTable.configure({
        resizable: true,
      }),
      TableRow,
      CustomTableHeader,
      CustomTableCell,
      CustomImage.configure({
        inline: true,
        allowBase64: true,
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'tiptap-hyperlink',
        },
      }),
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      Subscript,
      Superscript,
      MathInline,
      MathBlock,
      CharacterCount,
      SpellCheckHighlight,
    ],
    content: (() => {
      try {
        const savedContent = localStorage.getItem(STORAGE_KEY_CONTENT);
        if (savedContent && savedContent.trim() !== '') {
          return savedContent;
        }
      } catch {
        // fallback
      }
      return initialDocumentContent;
    })(),
    editable: settings.viewMode !== 'read',
    editorProps: {
      handlePaste: (view, event) => {
        const items = event.clipboardData?.items;
        if (!items || items.length === 0) return false;

        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.indexOf('image') !== -1) {
            const file = item.getAsFile();
            if (file) {
              event.preventDefault();
              compressImageToDataUrl(file).then((compressedUrl) => {
                const { state } = view;
                const node = state.schema.nodes.image?.create({ src: compressedUrl });
                if (node) {
                  const table = findTable(state.selection.$from);
                  if (table) {
                    // Safe table handling: never delete table cells or paste image inside cell!
                    // Insert a paragraph above the table and place the image there:
                    const tablePos = table.pos;
                    const tr = state.tr;
                    const pNode = state.schema.nodes.paragraph.create();
                    tr.insert(tablePos, pNode);
                    const targetPos = Math.max(1, tablePos + 1);
                    const resolved = tr.doc.resolve(targetPos);
                    tr.setSelection(TextSelection.near(resolved));
                    tr.replaceSelectionWith(node);
                    view.dispatch(tr);
                  } else {
                    const transaction = state.tr.replaceSelectionWith(node);
                    view.dispatch(transaction);
                  }
                }
              }).catch(() => {
                // Ignore fallback
              });
              return true;
            }
          }
        }
        return false;
      },
      handleClick: (view, _pos, event) => {
        const targetNode = event.target as Node | null;
        const target = (targetNode instanceof Element ? targetNode : targetNode?.parentElement) as HTMLElement | null;
        const link = target?.closest ? (target.closest('a') as HTMLAnchorElement | null) : null;
        const isImage = target?.tagName === 'IMG' || !!(target?.closest ? target.closest('img') : null);

        // CRITICAL: Linked Image Edit Mode!
        // When the clicked/selected element is an image inside <a>:
        // 1. Link Manager recognizes the link contains an image and does NOT block editing.
        // 2. Image Mode is activated: NodeSelection is set on the image node, allowing
        //    image context menu, Image Wizard, right toolbar resize/alignment.
        // 3. Link Wizard is put in standby: href stays intact, browser does not navigate,
        //    text selection does not hijack the image, and Link Wizard does not open.
        if (isImage) {
          event.preventDefault();
          event.stopPropagation();

          // Set linkedImageMode to true and put Link Wizard in standby
          handleUpdateSettings({ linkedImageMode: true, showHyperLinkPane: false });

          // Select the image as NodeSelection in TipTap ProseMirror
          const imgEl = (target?.tagName === 'IMG' ? target : (target?.closest ? target.closest('img') : null)) as HTMLImageElement;
          if (imgEl) {
            let imgPos: number | null = null;
            try {
              const rawPos = view.posAtDOM(imgEl, 0);
              if (view.state.doc.nodeAt(rawPos)?.type.name === 'image') {
                imgPos = rawPos;
              } else if (rawPos > 0 && view.state.doc.nodeAt(rawPos - 1)?.type.name === 'image') {
                imgPos = rawPos - 1;
              }
            } catch {}

            if (imgPos === null) {
              const targetSrc = imgEl.getAttribute('src');
              view.state.doc.descendants((node, pos) => {
                if (node.type.name === 'image') {
                  if (!targetSrc || node.attrs.src === targetSrc) {
                    imgPos = pos;
                    return false;
                  }
                }
              });
            }

            if (imgPos !== null && imgPos >= 0) {
              try {
                const tr = view.state.tr.setSelection(NodeSelection.create(view.state.doc, imgPos));
                view.dispatch(tr);
              } catch {}
            }
          }

          return true;
        }

        // Clicked outside or on a regular text link: deactivate linkedImageMode
        if (settingsRef.current.linkedImageMode) {
          handleUpdateSettings({ linkedImageMode: false });
        }

        if (!link) return false;

        const currentMode = settingsRef.current.hyperLinkMode || 'navigate';

        if (currentMode === 'navigate') {
          // Navigate mode: follow the link normally
          const href = link.getAttribute('href');
          if (href) {
            if (href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('#')) {
              window.location.href = href;
            } else {
              const targetAttr = link.getAttribute('target');
              const fullUrl = href.startsWith('http://') || href.startsWith('https://') ? href : `https://${href}`;
              if (targetAttr === '_blank') {
                openExternalUrlSafe(fullUrl);
              } else {
                window.location.href = fullUrl;
              }
            }
          }
          event.preventDefault();
          event.stopPropagation();
          return true;
        }

        // EDIT MODE:
        // Prevent browser navigation completely!
        event.preventDefault();
        event.stopPropagation();

        // Select the hyperlink in TipTap
        const fromPos = view.posAtDOM(link, 0);
        const linkLength = link.textContent?.length || 0;
        if (typeof fromPos === 'number') {
          try {
            view.dispatch(
              view.state.tr.setSelection(
                TextSelection.create(view.state.doc, fromPos, fromPos + linkLength)
              )
            );
          } catch {
            // fallback
          }
        }

        // Open Hyper right toolbar
        handleUpdateSettings({ showHyperLinkPane: true });

        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      // 1. Instant light stats + 400ms deferred heavy stats
      scheduleStatsUpdate(ed, false);

      // Skip dirtying/autosave churn while hydrating startup content from local storage
      if (isHydratingFromStorageRef.current) {
        return;
      }

      // 2. Lazy Spell Check v2 background re-check ONLY when user has Spell Check v2 open
      if (settingsRef.current.showSpellCheckPane) {
        if (spellManagerRef.current) {
          spellManagerRef.current.scheduleBackgroundSpellCheck(ed, 1300);
        } else {
          import('./utils/spellHighlightManager')
            .then((mod) => {
              spellManagerRef.current = mod;
              if (settingsRef.current.showSpellCheckPane) {
                mod.scheduleBackgroundSpellCheck(ed, 1300);
              }
            })
            .catch(() => {});
        }
      }

      // 3. High-performance, async Auto-save with exact revision tracking & max-wait
      pendingDocRevisionRef.current += 1;
      const updateRevision = pendingDocRevisionRef.current;

      if (autoSaveEnabledRef.current) {
        setSaveStatus('saving');
        setIsSaved(false);

        if (autoSaveTimerRef.current) {
          clearTimeout(autoSaveTimerRef.current);
        }

        const flushSave = async () => {
          if (ed.isDestroyed) return;
          const targetRevision = pendingDocRevisionRef.current;

          // Skip only if no new document transactions occurred since the last persisted revision
          if (targetRevision === lastSavedRevisionRef.current) {
            setSaveStatus('saved');
            setIsSaved(true);
            return;
          }

          try {
            const html = ed.getHTML();
            const success = await asyncSaveDocumentContent(html);
            if (success) {
              lastSavedRevisionRef.current = targetRevision;
              lastAutoSaveTimestampRef.current = Date.now();
              setSaveStatus('saved');
              setIsSaved(true);
              setSaveErrorMessage(null);
            } else {
              throw new Error('Save failed');
            }
          } catch (err: any) {
            console.error('AutoSave failed:', err);
            setSaveStatus('failed');
            setIsSaved(false);
            setSaveErrorMessage('Storage limit reached or disk write failed');
          }
        };

        // If continuous typing exceeded 12s without pause, flush save immediately
        if (Date.now() - lastAutoSaveTimestampRef.current > 12000 && updateRevision > lastSavedRevisionRef.current) {
          flushSave();
        } else {
          autoSaveTimerRef.current = setTimeout(flushSave, 1500);
        }
      } else {
        setIsSaved(false);
        setSaveStatus('saved');
      }
    },
    onCreate: ({ editor: ed }) => {
      // Immediate full stats calculation on initial load
      scheduleStatsUpdate(ed, true);
    },
  });

  // Smart lazy activation / deactivation of Spell Check v2 highlighter & context menu
  useEffect(() => {
    let cancelled = false;
    if (settings.showSpellCheckPane) {
      import('./utils/spellHighlightManager')
        .then((mod) => {
          if (cancelled) return;
          spellManagerRef.current = mod;
          mod.activateSpellChecker();
        })
        .catch(() => {});
    } else if (spellManagerRef.current) {
      spellManagerRef.current.deactivateSpellChecker(editor);
    }
    return () => {
      cancelled = true;
    };
  }, [editor, settings.showSpellCheckPane]);

  // Sync native browser spellcheck attribute on ProseMirror editable root
  useEffect(() => {
    if (!editor || editor.isDestroyed || !editor.view?.dom) return;
    const dom = editor.view.dom as HTMLElement;
    const shouldEnableBrowserSpell =
      !settings.showSpellCheckPane &&
      (settings.showSpellBrowserPane
        ? (settings.browserSpellCheckEnabled ?? true)
        : Boolean(settings.browserSpellCheckEnabled));
    dom.setAttribute('spellcheck', shouldEnableBrowserSpell ? 'true' : 'false');
    dom.spellcheck = shouldEnableBrowserSpell;
  }, [
    editor,
    settings.showSpellCheckPane,
    settings.showSpellBrowserPane,
    settings.browserSpellCheckEnabled,
  ]);

  // Flush pending auto-save immediately if user closes or reloads page
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (
        editor &&
        !editor.isDestroyed &&
        autoSaveEnabledRef.current &&
        pendingDocRevisionRef.current !== lastSavedRevisionRef.current
      ) {
        if (autoSaveTimerRef.current) {
          clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }
        saveLocalContentSnapshot(editor.getHTML());
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      if (heavyStatsTimerRef.current) clearTimeout(heavyStatsTimerRef.current);
      if (autoCorrectTimerRef.current) clearTimeout(autoCorrectTimerRef.current);
      if (pageCalcTimerRef.current) clearTimeout(pageCalcTimerRef.current);
      spellManagerRef.current?.deactivateSpellChecker(editor);
    };
  }, [editor]);

  // Keep editable state synced with read mode
  useEffect(() => {
    if (editor) {
      editor.setEditable(settings.viewMode !== 'read');
    }
  }, [editor, settings.viewMode]);

  // Sync document.title with document name and NEDIT V5.6 branding
  useEffect(() => {
    const docName = settings.title?.trim();
    document.title = docName ? `${docName} - NEDIT V5.6` : 'NEDIT V5.6';
  }, [settings.title]);

  // Listen for open-fx-wizard dispatched from math extension node clicks
  useEffect(() => {
    const handleOpenFx = (e: any) => {
      handleUpdateSettings({
        showFxWizardPane: true,
        fxWizardLatex: e.detail?.latex || '',
        fxWizardIsBlock: !!e.detail?.isBlock,
      });
    };
    window.addEventListener('open-fx-wizard', handleOpenFx);
    return () => {
      window.removeEventListener('open-fx-wizard', handleOpenFx);
    };
  }, [handleUpdateSettings]);

  // Startup sync: Load document content & settings asynchronously from IndexedDB (or newer local unload snapshot)
  useEffect(() => {
    let cancelled = false;
    asyncLoadDocumentContent().then((content) => {
      if (
        cancelled ||
        !editor ||
        editor.isDestroyed ||
        pendingDocRevisionRef.current > 0
      ) {
        return;
      }
      if (content && content.trim() !== '' && editor.getHTML() !== content) {
        isHydratingFromStorageRef.current = true;
        try {
          editor.commands.setContent(content);
        } finally {
          isHydratingFromStorageRef.current = false;
        }
        lastSavedRevisionRef.current = pendingDocRevisionRef.current;
        setIsSaved(true);
        setSaveStatus('saved');
        scheduleStatsUpdate(editor, true);
      }
    });
    asyncLoadDocumentSettings().then((savedSettings) => {
      if (!cancelled && savedSettings && pendingSettingsRevisionRef.current === 0) {
        setSettings((prev) => normalizeLoadedDocumentSettings({ ...prev, ...savedSettings }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [editor, scheduleStatsUpdate]);

  // Smart Format Painter State (In-Memory, strictly avoiding clipboard)
  const [formatPainter, setFormatPainter] = useState<CopiedWordFormat | null>(null);

  const handleToggleFormatPainter = useCallback((mode: 'single' | 'persistent' = 'single') => {
    if (!editor) return;
    if (formatPainter) {
      setFormatPainter(null);
    } else {
      const copied = copyFormatFromEditor(editor, mode);
      if (copied) {
        setFormatPainter(copied);
      }
    }
  }, [editor, formatPainter]);

  const handleApplyFormatPainter = useCallback(() => {
    if (!editor || !formatPainter) return;
    applyFormatToEditor(editor, formatPainter);
    if (formatPainter.mode === 'single') {
      setFormatPainter(null);
    }
  }, [editor, formatPainter]);

  const handleClearFormatPainter = useCallback(() => {
    setFormatPainter(null);
  }, []);

  // Cancel format painter on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && formatPainter) {
        setFormatPainter(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [formatPainter]);

  // Auto-activate Table Edit / Border Edit Right Toolbar when a table is focused
  useEffect(() => {
    if (!editor) return;

    const handleSelection = () => {
      if (editor.isActive('table')) {
        const isTableAuto = settings.enableTableHandle ?? true;
        const isBorderAuto = settings.enableBorderHandle ?? false;

        setSettings((prev) => {
          let updated = false;
          const next = { ...prev };
          if (isTableAuto && !prev.showTableEditPane) {
            next.showTableEditPane = true;
            updated = true;
          }
          if (isBorderAuto && !prev.showBorderEditPane) {
            next.showBorderEditPane = true;
            updated = true;
          }
          if (updated) {
            try {
              localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(next));
            } catch {
              // ignore
            }
            return next;
          }
          return prev;
        });
      }
    };

    editor.on('selectionUpdate', handleSelection);
    return () => {
      editor.off('selectionUpdate', handleSelection);
    };
  }, [editor, settings.enableTableHandle, settings.enableBorderHandle]);

  // AutoCorrect Action Handlers
  const handleApplyAutoCorrection = useCallback(
    (item: AutoCorrectionItem) => {
      if (editor) {
        applyAutoCorrection(editor, item);
        setAutoCorrectSuggestions((prev) => prev.filter((s) => s.id !== item.id));
      }
    },
    [editor]
  );

  const handleIgnoreAutoCorrection = useCallback((item: AutoCorrectionItem) => {
    setAutoCorrectSuggestions((prev) => prev.filter((s) => s.id !== item.id));
  }, []);

  const handleApplyAllAutoCorrections = useCallback(() => {
    if (editor && autoCorrectSuggestions.length > 0) {
      applyAllAutoCorrections(editor, autoCorrectSuggestions);
      setAutoCorrectSuggestions([]);
    }
  }, [editor, autoCorrectSuggestions]);

  // AutoCorrect Event Listener: Attached ONLY when autoCorrectEnabled is true
  useEffect(() => {
    if (!editor || !autoCorrectEnabled) {
      return; // When OFF, perform zero processing and do not attach listeners
    }

    const dom = editor.view?.dom;
    if (!dom) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        if (autoCorrectTimerRef.current) clearTimeout(autoCorrectTimerRef.current);
        autoCorrectTimerRef.current = setTimeout(() => {
          if (!editor.isDestroyed) {
            const found = scanCompletedParagraph(editor);
            if (found.length > 0) {
              setAutoCorrectSuggestions(found);
            }
          }
        }, 25);
      } else if (e.key === ' ' || e.key === 'Space') {
        const { from } = editor.state.selection;
        if (from > 1) {
          const charBefore = editor.state.doc.textBetween(Math.max(0, from - 1), from);
          if (charBefore === '.' || charBefore === '!' || charBefore === '?') {
            if (autoCorrectTimerRef.current) clearTimeout(autoCorrectTimerRef.current);
            autoCorrectTimerRef.current = setTimeout(() => {
              if (!editor.isDestroyed) {
                const found = scanCompletedSentence(editor);
                if (found.length > 0) {
                  setAutoCorrectSuggestions(found);
                }
              }
            }, 25);
          }
        }
      }
    };

    dom.addEventListener('keydown', handleKeyDown);

    return () => {
      dom.removeEventListener('keydown', handleKeyDown);
      if (autoCorrectTimerRef.current) {
        clearTimeout(autoCorrectTimerRef.current);
        autoCorrectTimerRef.current = null;
      }
    };
  }, [editor, autoCorrectEnabled]);

  const handleSaveToLocalStorage = useCallback(async () => {
    if (!editor) return;
    setSaveStatus('saving');
    const targetRevision = pendingDocRevisionRef.current;
    try {
      const html = editor.getHTML();
      await asyncSaveDocumentContent(html);
      await asyncSaveDocumentSettings(settings);
      lastSavedRevisionRef.current = targetRevision;
      setIsSaved(true);
      setSaveStatus('saved');
      setSaveErrorMessage(null);
    } catch {
      setSaveStatus('failed');
      setIsSaved(false);
      setSaveErrorMessage('Failed to save document. Storage limit reached.');
    }
  }, [editor, settings]);

  const handleClearCache = useCallback(async () => {
    try {
      await clearStorageCache();
      setSaveErrorMessage(null);
      setSaveStatus('saving');
      if (editor && !editor.isDestroyed) {
        const html = editor.getHTML();
        await asyncSaveDocumentContent(html);
        setSaveStatus('saved');
        setIsSaved(true);
      }
    } catch (err) {
      console.error('Clear cache error:', err);
      setSaveStatus('failed');
      setSaveErrorMessage('Could not clear cache.');
    }
  }, [editor]);

  const handleRetrySave = useCallback(async () => {
    if (!editor || editor.isDestroyed) return;
    setSaveStatus('saving');
    const targetRevision = pendingDocRevisionRef.current;
    try {
      await asyncSaveDocumentContent(editor.getHTML());
      await asyncSaveDocumentSettings(settings);
      lastSavedRevisionRef.current = targetRevision;
      setSaveStatus('saved');
      setIsSaved(true);
      setSaveErrorMessage(null);
    } catch {
      setSaveStatus('failed');
      setIsSaved(false);
      setSaveErrorMessage('Storage full.');
    }
  }, [editor, settings]);

  const handleRecalculatePages = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    const pmEl = document.querySelector('.ProseMirror');
    if (pmEl) {
      const docPages = calculateDocumentPages(
        editor,
        settingsRef.current.pageSize,
        settingsRef.current.orientation
      );
      setTotalPagesCount(docPages.length);
    }
  }, [editor]);

  const handleTogglePageCalcMode = useCallback(() => {
    const current = settings.pageCalcMode || (totalPagesCount >= 20 ? 'manual' : 'auto');
    const next = current === 'auto' ? 'manual' : 'auto';
    handleUpdateSettings({ pageCalcMode: next });
    if (next === 'auto') {
      if (pageCalcTimerRef.current) clearTimeout(pageCalcTimerRef.current);
      pageCalcTimerRef.current = setTimeout(() => {
        handleRecalculatePages();
      }, 50);
    }
  }, [settings.pageCalcMode, totalPagesCount, handleUpdateSettings, handleRecalculatePages]);

  const handleCleanLocalStorage = useCallback(async () => {
    try {
      cleanAllLocalDocumentCaches();
      await clearStorageCache();
      setIsSaved(false);
    } catch {
      // ignore
    }
  }, []);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  // Global Keyboard Shortcuts (Ctrl+S, Ctrl+P, Ctrl+F, Ctrl+H)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSaveToLocalStorage();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
        e.preventDefault();
        handlePrint();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'h')) {
        e.preventDefault();
        setShowFindReplace(true);
      } else if (e.key === 'Escape' && settings.isFocusMode) {
        handleUpdateSettings({ isFocusMode: false });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSaveToLocalStorage, handlePrint, settings.isFocusMode, handleUpdateSettings]);

  // Stable callbacks for modals and panels to prevent unnecessary re-renders
  const handleOpenFindReplace = useCallback(() => setShowFindReplace(true), []);
  const handleCloseFindReplace = useCallback(() => {
    setShowFindReplace(false);
    editor?.commands.focus();
  }, [editor]);

  const handleOpenStatsModal = useCallback(() => setShowStatsModal(true), []);
  const handleCloseStatsModal = useCallback(() => {
    setShowStatsModal(false);
    editor?.commands.focus();
  }, [editor]);

  const handleToggleCommentsPanel = useCallback((show?: boolean) => {
    setShowCommentsPanel((prev) => (show !== undefined ? show : !prev));
  }, []);

  const handleCloseBackstage = useCallback(() => {
    setShowBackstage(false);
    editor?.commands.focus();
  }, [editor]);

  const effectiveThemeMode = settings.themeMode || (settings.isDarkMode ? 'fullDark' : 'light');
  const isDarkUi = effectiveThemeMode === 'fullDark' || effectiveThemeMode === 'canvasDark';
  const isSepiaUi = effectiveThemeMode === 'sepia';

  return (
    <div
      className={`h-screen flex flex-col overflow-hidden theme-${effectiveThemeMode} ${
        isDarkUi ? 'dark' : ''
      } ${isSepiaUi ? 'sepia-theme' : ''}`}
    >
      {/* Focus Mode Distraction-Free Floating Header */}
      {settings.isFocusMode && (
        <div
          className={`px-4 py-1.5 flex items-center justify-between text-xs z-50 shrink-0 select-none ${
            isDarkUi
              ? 'bg-[#1f1f1f] text-neutral-100 border-b border-[#2d2d2d] shadow-md'
              : isSepiaUi
              ? 'bg-[#3f2e22] text-[#fbf8ee] border-b border-[#302218] shadow-md'
              : 'bg-[#185abd] text-white shadow-md'
          }`}
        >
          <div className="flex items-center space-x-2">
            <Maximize2
              size={15}
              className={
                isDarkUi
                  ? 'text-purple-400'
                  : isSepiaUi
                  ? 'text-amber-300'
                  : 'text-purple-300'
              }
            />
            <span className="font-semibold">Focus Mode</span>
            <span
              className={`text-[11px] ${
                isDarkUi
                  ? 'text-neutral-400'
                  : isSepiaUi
                  ? 'text-[#d4be9b]'
                  : 'text-blue-200'
              }`}
            >
              — Distraction-free editing canvas
            </span>
          </div>
          <button
            onClick={() => handleUpdateSettings({ isFocusMode: false })}
            className={`px-3 py-1 rounded text-xs cursor-pointer font-medium transition-colors ${
              isDarkUi
                ? 'bg-white/10 hover:bg-white/20 text-neutral-100 border border-neutral-700/60'
                : isSepiaUi
                ? 'bg-white/15 hover:bg-white/25 text-[#fbf8ee] border border-amber-900/40'
                : 'bg-white/20 hover:bg-white/30 text-white'
            }`}
          >
            Exit Focus Mode (Esc)
          </button>
        </div>
      )}

      {/* Microsoft Word Top Header Ribbon (Hidden in Focus Mode) */}
      {!settings.isFocusMode && (
        <div className="relative z-[200] shrink-0" style={{ position: 'relative', zIndex: 200 }}>
          <RibbonHeader
            editor={editor}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onOpenBackstage={(tab?: any) => {
              setBackstageInitialTab(tab || 'info');
              setShowBackstage(true);
            }}
            onOpenFindReplace={handleOpenFindReplace}
            onOpenStats={handleOpenStatsModal}
            onSelectTab={setActiveTab}
            onSave={handleSaveToLocalStorage}
            onPrint={handlePrint}
            isSaved={isSaved}
            autoSaveEnabled={autoSaveEnabled}
            onToggleAutoSave={handleToggleAutoSave}
            onOpenThemes={handleOpenThemes}
            commentsCount={comments.length}
            onToggleComments={handleToggleCommentsPanel}
            isCommentsOpen={showCommentsPanel}
          />
        </div>
      )}

      {/* Office Ribbon Toolbar (Hidden in Focus Mode) */}
      {!settings.isFocusMode && (
        <div className="relative z-50 shrink-0" style={{ position: 'relative', zIndex: 50 }}>
          <RibbonToolbar
            editor={editor}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onOpenBackstage={handleOpenBackstageNormal}
            onOpenFindReplace={handleOpenFindReplace}
            onOpenStats={handleOpenStatsModal}
            comments={comments}
            onSetComments={setComments}
            showCommentsPanel={showCommentsPanel}
            onToggleCommentsPanel={handleToggleCommentsPanel}
            formatPainter={formatPainter}
            onToggleFormatPainter={handleToggleFormatPainter}
            onClearFormatPainter={handleClearFormatPainter}
            onApplyFormatPainter={handleApplyFormatPainter}
            autoCorrectEnabled={autoCorrectEnabled}
            onToggleAutoCorrect={handleToggleAutoCorrect}
            totalPages={totalPagesCount}
          />
        </div>
      )}

      {/* Main Workspace Body: Navigation Pane + Document Canvas */}
      <EditorErrorBoundary>
      <div className="flex-1 flex overflow-hidden relative z-0" style={{ position: 'relative', zIndex: 0 }}>
        {settings.showNavigationPane && (
          <LazyModuleBoundary
            moduleName="NavigationPane"
            onClose={() => handleUpdateSettings({ showNavigationPane: false })}
            variant="sidebar"
            fallbackTitle="Navigation Pane"
          >
            <Suspense fallback={<NavPaneLoadingFallback />}>
              <NavigationPane
                editor={editor}
                onClose={() => handleUpdateSettings({ showNavigationPane: false })}
                wordCount={stats.words}
                themeMode={effectiveThemeMode}
                pageSize={settings.pageSize}
                orientation={settings.orientation}
                onPageCountChange={handlePageCountChange}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Page Workspace Canvas */}
        <DocumentCanvas
          editor={editor}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          formatPainter={formatPainter}
          onApplyFormatPainter={handleApplyFormatPainter}
          onCancelFormatPainter={handleClearFormatPainter}
          onFocusLayoutTab={() => {
            setActiveTab('layout');
            if (settings.isFocusMode) {
              handleUpdateSettings({ isFocusMode: false });
            }
          }}
          totalPages={totalPagesCount}
          activePage={activePageNumber}
        />

        {/* SEO Check Sidebar (Toggled via Analyze SEO button) */}
        {settings.showSeoPane && (
          <LazyModuleBoundary
            moduleName="SeoCheckSidebar"
            onClose={() => handleUpdateSettings({ showSeoPane: false })}
            variant="sidebar"
            fallbackTitle="SEO Analyzer"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <SeoCheckSidebar
                editor={editor}
                onClose={() => handleUpdateSettings({ showSeoPane: false })}
                wordCount={stats.words}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Table Edit Right Toolbar (Toggled via Table Edit button or auto when table focused) */}
        {settings.showTableEditPane && (
          <LazyModuleBoundary
            moduleName="TableEditSidebar"
            onClose={() => handleUpdateSettings({ showTableEditPane: false })}
            variant="sidebar"
            fallbackTitle="Table Edit"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <TableEditSidebar
                editor={editor}
                themeMode={effectiveThemeMode}
                onClose={() => handleUpdateSettings({ showTableEditPane: false })}
                enableTableHandle={settings.enableTableHandle ?? true}
                onToggleEnableHandle={(enabled: boolean) => {
                  try {
                    localStorage.setItem('wordpad_enable_table_handle', String(enabled));
                  } catch {
                    // ignore
                  }
                  handleUpdateSettings({ enableTableHandle: enabled });
                }}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Table Tools Right Toolbar (Toggled via Table Tools button in Table tab) */}
        {settings.showTableToolsPane && (
          <LazyModuleBoundary
            moduleName="TableToolsSidebar"
            onClose={() => handleUpdateSettings({ showTableToolsPane: false })}
            variant="sidebar"
            fallbackTitle="Table Tools"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <TableToolsSidebar
                editor={editor}
                themeMode={effectiveThemeMode}
                onClose={() => handleUpdateSettings({ showTableToolsPane: false })}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Border Edit Right Toolbar (Toggled via Borders button or auto when table focused) */}
        {settings.showBorderEditPane && (
          <LazyModuleBoundary
            moduleName="BorderEditSidebar"
            onClose={() => handleUpdateSettings({ showBorderEditPane: false })}
            variant="sidebar"
            fallbackTitle="Borders & Shading"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <BorderEditSidebar
                editor={editor}
                themeMode={effectiveThemeMode}
                onClose={() => handleUpdateSettings({ showBorderEditPane: false })}
                enableBorderHandle={settings.enableBorderHandle ?? false}
                onToggleEnableHandle={(enabled: boolean) => {
                  try {
                    localStorage.setItem('wordpad_enable_border_handle', String(enabled));
                  } catch {
                    // ignore
                  }
                  handleUpdateSettings({ enableBorderHandle: enabled });
                }}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Image Wizard Right Toolbar (Toggled via Image Wizard button) */}
        {settings.showImageWizardPane && (
          <LazyModuleBoundary
            moduleName="ImageWizardSidebar"
            onClose={() => handleUpdateSettings({ showImageWizardPane: false })}
            variant="sidebar"
            fallbackTitle="Image Wizard"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <ImageWizardSidebar
                editor={editor}
                onClose={() => handleUpdateSettings({ showImageWizardPane: false })}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Formatter Right Toolbar (Toggled via Formatter button in Format tab) */}
        {settings.showFormatterPane && (
          <LazyModuleBoundary
            moduleName="FormatterSidebar"
            onClose={() => handleUpdateSettings({ showFormatterPane: false })}
            variant="sidebar"
            fallbackTitle="Format Inspector"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <FormatterSidebar
                editor={editor}
                onClose={() => handleUpdateSettings({ showFormatterPane: false })}
                formatPainter={formatPainter}
                onToggleFormatPainter={handleToggleFormatPainter}
                onClearFormatPainter={handleClearFormatPainter}
                onApplyFormatPainter={handleApplyFormatPainter}
                themeMode={effectiveThemeMode}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Quick Blocks Right Toolbar (Toggled via Quick Blocks button) */}
        {settings.showQuickBlocksPane && (
          <LazyModuleBoundary
            moduleName="QuickBlocksSidebar"
            onClose={() => handleUpdateSettings({ showQuickBlocksPane: false })}
            variant="sidebar"
            fallbackTitle="Quick Blocks"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <QuickBlocksSidebar
                editor={editor}
                themeMode={effectiveThemeMode}
                onClose={() => handleUpdateSettings({ showQuickBlocksPane: false })}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Voice Command Right Toolbar (Toggled via Command button) */}
        {settings.showVoiceCommandPane && (
          <LazyModuleBoundary
            moduleName="VoiceCommandSidebar"
            onClose={() => handleUpdateSettings({ showVoiceCommandPane: false })}
            variant="sidebar"
            fallbackTitle="Voice Command"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <VoiceCommandSidebar
                editor={editor}
                onClose={() => handleUpdateSettings({ showVoiceCommandPane: false })}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Spell Check v2 Right Toolbar (Toggled via Spell Check v2 button in Review tab) */}
        {settings.showSpellCheckPane && (
          <LazyModuleBoundary
            moduleName="SpellCheckSidebar"
            onClose={() => handleUpdateSettings({ showSpellCheckPane: false })}
            variant="sidebar"
            fallbackTitle="Spell Check v2"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <SpellCheckSidebar
                editor={editor}
                onClose={() => handleUpdateSettings({ showSpellCheckPane: false })}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Spell using browser Right Toolbar (Toggled via Spell Browser button in Review tab) */}
        {settings.showSpellBrowserPane && (
          <LazyModuleBoundary
            moduleName="SpellBrowserSidebar"
            onClose={() => handleUpdateSettings({ showSpellBrowserPane: false })}
            variant="sidebar"
            fallbackTitle="Spell using browser"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <SpellBrowserSidebar
                editor={editor}
                themeMode={effectiveThemeMode}
                browserSpellEnabled={settings.browserSpellCheckEnabled ?? true}
                onToggleBrowserSpell={(enabled: boolean) =>
                  handleUpdateSettings({ browserSpellCheckEnabled: enabled })
                }
                onOpenSpellCheckV2={() =>
                  handleUpdateSettings({
                    showSpellBrowserPane: false,
                    showSpellCheckPane: true,
                  })
                }
                onClose={() => handleUpdateSettings({ showSpellBrowserPane: false })}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Hyper Link Right Toolbar (Toggled via Hyper button in Insert tab) */}
        {settings.showHyperLinkPane && (
          <LazyModuleBoundary
            moduleName="HyperLinkSidebar"
            onClose={() => handleUpdateSettings({ showHyperLinkPane: false })}
            variant="sidebar"
            fallbackTitle="HyperLink Manager"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <HyperLinkSidebar
                editor={editor}
                onClose={() => handleUpdateSettings({ showHyperLinkPane: false })}
                mode={settings.hyperLinkMode || 'navigate'}
                onToggleMode={(newMode: any) => handleUpdateSettings({ hyperLinkMode: newMode })}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* AI Writing Assistant Right Toolbar (Toggled via Help Tab AI Assistant button or Review Tab Spelling & Grammar) */}
        {settings.showAiAssistantPane && (
          <LazyModuleBoundary
            moduleName="AiAssistantSidebar"
            onClose={() => handleUpdateSettings({ showAiAssistantPane: false, aiAssistantIntent: null })}
            variant="sidebar"
            fallbackTitle="AI Writing Assistant"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <AiAssistantSidebar
                editor={editor}
                themeMode={effectiveThemeMode}
                initialIntent={settings.aiAssistantIntent}
                triggerTimestamp={settings.aiAssistantTriggerTimestamp}
                onClose={() => handleUpdateSettings({ showAiAssistantPane: false, aiAssistantIntent: null })}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Smart Translate Right Toolbar (Toggled via Review Tab Translate button) */}
        {settings.showTranslatePane && (
          <LazyModuleBoundary
            moduleName="TranslateSidebar"
            onClose={() => handleUpdateSettings({ showTranslatePane: false })}
            variant="sidebar"
            fallbackTitle="Smart Translate"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <TranslateSidebar
                editor={editor}
                onClose={() => handleUpdateSettings({ showTranslatePane: false })}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Comments Toolbar / Floating Panel (Toggled via Comments button in RibbonHeader or Review tab) */}
        {showCommentsPanel && (
          <LazyModuleBoundary
            moduleName="CommentsSidebar"
            onClose={() => handleToggleCommentsPanel(false)}
            variant="sidebar"
            fallbackTitle="Document Comments"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <CommentsSidebar
                editor={editor}
                comments={comments}
                onSetComments={setComments}
                onClose={() => handleToggleCommentsPanel(false)}
                themeMode={effectiveThemeMode}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}

        {/* Fx Equation Wizard Right Toolbar (Toggled via Fx button in Insert tab or clicking math nodes) */}
        {settings.showFxWizardPane && (
          <LazyModuleBoundary
            moduleName="FxWizardSidebar"
            onClose={() => handleUpdateSettings({ showFxWizardPane: false })}
            variant="sidebar"
            fallbackTitle="Fx Equation Wizard"
          >
            <Suspense fallback={<SidebarLoadingFallback />}>
              <FxWizardSidebar
                editor={editor}
                onClose={() => handleUpdateSettings({ showFxWizardPane: false })}
                initialLatex={settings.fxWizardLatex}
                isBlockDefault={settings.fxWizardIsBlock}
                themeMode={effectiveThemeMode}
              />
            </Suspense>
          </LazyModuleBoundary>
        )}
      </div>
      </EditorErrorBoundary>

      {/* Table Context Bar (Floats when selection is inside a table) */}
      <TableContextMenu
        editor={editor}
        themeMode={effectiveThemeMode}
        isTableEditOpen={!!settings.showTableEditPane}
        isBorderEditOpen={!!settings.showBorderEditPane}
        onOpenTableEdit={() => handleUpdateSettings({ showTableEditPane: !settings.showTableEditPane })}
        onOpenBorderEdit={() => handleUpdateSettings({ showBorderEditPane: !settings.showBorderEditPane })}
      />

      {/* Microsoft Word Bottom Status Bar */}
      <StatusBar
        stats={stats}
        settings={settings}
        totalPages={totalPagesCount}
        activePage={activePageNumber}
        onUpdateSettings={handleUpdateSettings}
        onOpenStats={handleOpenStatsModal}
        onToggleNavigation={() =>
          handleUpdateSettings({ showNavigationPane: !settings.showNavigationPane })
        }
        isSaved={isSaved}
        saveStatus={saveStatus}
        saveErrorMessage={saveErrorMessage}
        onClearCache={handleClearCache}
        onRetrySave={handleRetrySave}
        onTogglePageCalcMode={handleTogglePageCalcMode}
        onRecalculatePages={handleRecalculatePages}
      />

      {/* Modals */}
      {showFindReplace && (
        <LazyModuleBoundary
          moduleName="FindReplaceModal"
          onClose={handleCloseFindReplace}
          variant="modal"
          fallbackTitle="Find & Replace"
        >
          <Suspense fallback={null}>
            <FindReplaceModal
              editor={editor}
              onClose={handleCloseFindReplace}
            />
          </Suspense>
        </LazyModuleBoundary>
      )}

      {showStatsModal && (
        <LazyModuleBoundary
          moduleName="DocumentStatsModal"
          onClose={handleCloseStatsModal}
          variant="modal"
          fallbackTitle="Document Statistics"
        >
          <Suspense fallback={null}>
            <DocumentStatsModal
              stats={stats}
              onClose={handleCloseStatsModal}
            />
          </Suspense>
        </LazyModuleBoundary>
      )}

      {aboutSuiteTab !== null && (
        <LazyModuleBoundary
          moduleName="AboutSuiteModal"
          onClose={() => setAboutSuiteTab(null)}
          variant="modal"
          fallbackTitle="Nedit v5.6 Suite Guide"
        >
          <Suspense fallback={null}>
            <AboutSuiteModal
              isOpen={true}
              initialTab={aboutSuiteTab}
              onClose={() => {
                setAboutSuiteTab(null);
                editor?.commands.focus();
              }}
            />
          </Suspense>
        </LazyModuleBoundary>
      )}

      {showBackstage && typeof document !== 'undefined' && createPortal(
        <LazyModuleBoundary
          moduleName="FileBackstage"
          onClose={handleCloseBackstage}
          variant="fullscreen"
          fallbackTitle="File Backstage"
        >
          <Suspense fallback={<BackstageLoadingFallback />}>
            <FileBackstage
              editor={editor}
              settings={settings}
              stats={stats}
              onUpdateSettings={handleUpdateSettings}
              onClose={handleCloseBackstage}
              onSaveToLocalStorage={handleSaveToLocalStorage}
              onPrint={handlePrint}
              autoSaveEnabled={autoSaveEnabled}
              onToggleAutoSave={handleToggleAutoSave}
              onCleanLocalStorage={handleCleanLocalStorage}
              initialTab={backstageInitialTab}
              totalPages={totalPagesCount}
            />
          </Suspense>
        </LazyModuleBoundary>,
        document.body
      )}

      {/* Smart AutoCorrect Unobtrusive Indicator & Popover */}
      {autoCorrectEnabled && (
        <AutoCorrectIndicator
          suggestions={autoCorrectSuggestions}
          onApply={handleApplyAutoCorrection}
          onIgnore={handleIgnoreAutoCorrection}
          onApplyAll={handleApplyAllAutoCorrections}
          onClose={() => setAutoCorrectSuggestions([])}
        />
      )}
    </div>
  );
}
