import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Editor } from '@tiptap/react';
import {
  CopiedWordFormat,
  copyFormatFromEditor,
  applyFormatToEditor,
} from '../utils/formatPainter';
import {
  asyncSaveSnapshot,
  asyncGetAllSnapshots,
  SNAPSHOTS_UPDATED_EVENT,
} from '../utils/indexedDbStorage';
import {
  RibbonTab,
  DocumentSettings,
  DocumentComment,
  DocumentSnapshot,
} from '../types';
import { snapshotStore } from '../utils/snapshotStore';
import { RibbonIcon, RibbonIconSprite } from './ribbon/RibbonIcons';
import { REVIEW_LANGUAGES } from './ribbon/ribbonTypes';
import { HomeTab } from './ribbon/tabs/HomeTab';

export { DOCUMENT_PAGE_SIZES } from './ribbon/ribbonTypes';

const InsertTab = React.lazy(() => import('./ribbon/tabs/InsertTab'));
const TableTab = React.lazy(() => import('./ribbon/tabs/TableTab'));
const LayoutTab = React.lazy(() => import('./ribbon/tabs/LayoutTab'));
const ReviewTab = React.lazy(() => import('./ribbon/tabs/ReviewTab'));
const ViewTab = React.lazy(() => import('./ribbon/tabs/ViewTab'));
const FormatTab = React.lazy(() => import('./ribbon/tabs/FormatTab'));
const SeoTab = React.lazy(() => import('./ribbon/tabs/SeoTab'));
const PluginTab = React.lazy(() => import('./ribbon/tabs/PluginTab'));
const HelpTab = React.lazy(() => import('./ribbon/tabs/HelpTab'));
const ConvertTab = React.lazy(() => import('./ribbon/tabs/ConvertTab'));

const InsertPictureModal = React.lazy(() => import('./InsertPictureModal'));
const SymbolsPickerModal = React.lazy(() => import('./SymbolsPickerModal'));
const InsertLinkModal = React.lazy(() =>
  import('./InsertLinkModal').then((m) => ({ default: m.InsertLinkModal }))
);
const AiImageModal = React.lazy(() => import('./AiImageModal'));
const ScreenCaptureTool = React.lazy(() =>
  import('./ScreenCaptureTool').then((m) => ({ default: m.ScreenCaptureTool }))
);
const AiRewriteModal = React.lazy(() => import('./modals/AiRewriteModal'));
const VersionHistoryModal = React.lazy(() => import('./modals/VersionHistoryModal'));
const ChartGeneratorModal = React.lazy(() => import('./modals/ChartGeneratorModal'));

interface RibbonToolbarProps {
  editor: Editor | null;
  activeTab: RibbonTab;
  onSelectTab: (tab: RibbonTab) => void;
  settings: DocumentSettings;
  onUpdateSettings: (settings: Partial<DocumentSettings>) => void;
  onOpenBackstage: () => void;
  onOpenFindReplace: () => void;
  onOpenStats: () => void;
  comments?: DocumentComment[];
  onSetComments?: React.Dispatch<React.SetStateAction<DocumentComment[]>>;
  showCommentsPanel?: boolean;
  onToggleCommentsPanel?: (show?: boolean) => void;
  formatPainter?: CopiedWordFormat | null;
  onToggleFormatPainter?: (mode?: 'single' | 'persistent') => void;
  onClearFormatPainter?: () => void;
  onApplyFormatPainter?: () => void;
  autoCorrectEnabled?: boolean;
  onToggleAutoCorrect?: () => void;
  totalPages?: number;
}

const TabLoadingFallback: React.FC<{ label?: string }> = ({ label = 'Loading...' }) => (
  <div className="min-h-[82px] flex items-center space-x-2 px-4 text-xs text-neutral-500">
    <div className="w-4 h-4 border-2 border-[#185abd] border-t-transparent rounded-full animate-spin" />
    <span>{label}</span>
  </div>
);

const RibbonToolbarComponent: React.FC<RibbonToolbarProps> = ({
  editor,
  activeTab,
  onSelectTab,
  settings,
  onUpdateSettings,
  onOpenBackstage,
  onOpenFindReplace,
  onOpenStats,
  comments: propComments,
  onSetComments,
  showCommentsPanel: propShowCommentsPanel,
  onToggleCommentsPanel,
  formatPainter: propFormatPainter,
  onToggleFormatPainter,
  onClearFormatPainter,
  onApplyFormatPainter,
  autoCorrectEnabled = false,
  onToggleAutoCorrect,
  totalPages,
}) => {
  const isRibbonCollapsed = settings.isRibbonCollapsed ?? false;
  const setIsRibbonCollapsed = (val: boolean | ((prev: boolean) => boolean)) => {
    const nextVal = typeof val === 'function' ? val(isRibbonCollapsed) : val;
    onUpdateSettings({ isRibbonCollapsed: nextVal });
  };

  // Modals & Popovers owned by Ribbon Shell
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [showAiImageModal, setShowAiImageModal] = useState(false);
  const [showChartModal, setShowChartModal] = useState(false);
  const [showSymbolsPicker, setShowSymbolsPicker] = useState(false);
  const [showAiRewriteModal, setShowAiRewriteModal] = useState(false);
  const [showVersionHistoryModal, setShowVersionHistoryModal] = useState(false);

  // Voice dictation
  const [selectedLanguage, setSelectedLanguage] = useState('Greek (Ελληνικά)');
  const [isListening, setIsListening] = useState(false);
  const speechSessionRef = useRef<{ stop: () => void; abort: () => void } | null>(null);

  // Notification toast with automatic timeout & cleanup
  const [reviewNotification, setReviewNotification] = useState<string | null>(null);
  const notify = useCallback((msg: string) => {
    setReviewNotification(msg);
  }, []);

  useEffect(() => {
    if (!reviewNotification) return;
    const t = setTimeout(() => setReviewNotification(null), 3500);
    return () => clearTimeout(t);
  }, [reviewNotification]);

  // Comments
  const [internalComments, setInternalComments] = useState<DocumentComment[]>([
    {
      id: 'comment-1',
      author: 'Editorial Review',
      text: 'Please verify section metrics, key citations, and executive bibliography before final export.',
      timestamp: 'Today, 10:45 AM',
      selectedText: 'Executive Summary',
      resolved: false,
    },
  ]);
  const comments = propComments ?? internalComments;
  const setComments = onSetComments ?? setInternalComments;

  const [internalShowCommentsPanel, setInternalShowCommentsPanel] = useState(false);
  const showCommentsPanel = propShowCommentsPanel ?? internalShowCommentsPanel;
  const setShowCommentsPanel = (val: boolean | ((prev: boolean) => boolean)) => {
    const nextVal = typeof val === 'function' ? val(showCommentsPanel) : val;
    setInternalShowCommentsPanel(nextVal);
    if (onToggleCommentsPanel) {
      onToggleCommentsPanel(nextVal);
    }
  };
  const [showNewCommentModal, setShowNewCommentModal] = useState(false);
  const [newCommentAuthor, setNewCommentAuthor] = useState('Reviewer');
  const [newCommentText, setNewCommentText] = useState('');
  const [commentTargetSelection, setCommentTargetSelection] = useState('');

  // Snapshots & Screen Capture (IndexedDB only, capped at 6)
  const [snapshots, setSnapshots] = useState<DocumentSnapshot[]>([]);
  const [showSaveSnapshotModal, setShowSaveSnapshotModal] = useState(false);
  const [snapshotTitle, setSnapshotTitle] = useState('');
  const [isCapturingSnapshot, setIsCapturingSnapshot] = useState(false);
  const [capturedSnapshotImage, setCapturedSnapshotImage] = useState<string | null>(null);
  const [showScreenCaptureTool, setShowScreenCaptureTool] = useState(false);
  const [screenCaptureBaseImage, setScreenCaptureBaseImage] = useState<string | null>(null);
  const [screenCaptureSource, setScreenCaptureSource] = useState<'device_screen' | 'document_page' | 'photo_file' | 'clipboard'>('device_screen');

  useEffect(() => {
    let active = true;
    const load = () => {
      asyncGetAllSnapshots().then((list) => {
        if (active && list) setSnapshots(list);
      });
    };
    load();
    window.addEventListener(SNAPSHOTS_UPDATED_EVENT, load);
    return () => {
      active = false;
      window.removeEventListener(SNAPSHOTS_UPDATED_EVENT, load);
    };
  }, []);

  // Cleanup speech session on unmount
  useEffect(() => {
    return () => {
      if (speechSessionRef.current) {
        speechSessionRef.current.abort();
        speechSessionRef.current = null;
      }
    };
  }, []);

  // Re-render on editor selection/transaction updates so active ribbon states stay synced
  const [, setEditorUpdateTrigger] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const handleUpdate = () => setEditorUpdateTrigger((prev) => (prev + 1) % 10000);
    editor.on('selectionUpdate', handleUpdate);
    editor.on('transaction', handleUpdate);
    editor.on('update', handleUpdate);
    return () => {
      editor.off('selectionUpdate', handleUpdate);
      editor.off('transaction', handleUpdate);
      editor.off('update', handleUpdate);
    };
  }, [editor]);

  useEffect(() => {
    const handleOpenChart = () => setShowChartModal(true);
    window.addEventListener('open-chart-modal', handleOpenChart);
    return () => window.removeEventListener('open-chart-modal', handleOpenChart);
  }, []);

  // Format Painter (in-memory)
  const [internalFormatPainter, setInternalFormatPainter] = useState<CopiedWordFormat | null>(null);
  const activeFormatPainter = propFormatPainter !== undefined ? propFormatPainter : internalFormatPainter;

  const handleFormatPainterAction = useCallback(
    (mode: 'single' | 'persistent' = 'single') => {
      if (!editor) return;
      if (activeFormatPainter) {
        if (onClearFormatPainter) onClearFormatPainter();
        else setInternalFormatPainter(null);
      } else if (onToggleFormatPainter) {
        onToggleFormatPainter(mode);
      } else {
        setInternalFormatPainter(copyFormatFromEditor(editor, mode));
      }
    },
    [editor, activeFormatPainter, onClearFormatPainter, onToggleFormatPainter]
  );

  const handlePasteFormatAction = useCallback(() => {
    if (!editor) return;
    if (activeFormatPainter) {
      if (onApplyFormatPainter) {
        onApplyFormatPainter();
      } else {
        applyFormatToEditor(editor, activeFormatPainter);
        if (activeFormatPainter.mode === 'single') {
          setInternalFormatPainter(null);
        }
      }
    } else {
      editor.chain().focus().setColor('#1f2937').setFontSize('11pt').run();
    }
  }, [editor, activeFormatPainter, onApplyFormatPainter]);

  // Lazy-loaded screen capture workflow
  const handleCaptureScreenSnapshot = useCallback(
    async (mode: 'device' | 'document' = 'device') => {
      setIsCapturingSnapshot(true);
      notify(
        mode === 'device'
          ? '🖥️ Initializing Device Screen / Browser Tab Capture...'
          : '📸 Capturing Document Page Snapshot...'
      );
      try {
        const { captureDeviceScreenSnapshot, captureDocumentScreenSnapshot } = await import(
          '../utils/screenSnapshot'
        );

        let result;
        if (mode === 'device') {
          result = await captureDeviceScreenSnapshot();
          if (
            !result.success &&
            result.error &&
            !result.error.includes('cancelled') &&
            !result.error.includes('denied')
          ) {
            notify('⚠️ Device screen not available, falling back to document page...');
            result = await captureDocumentScreenSnapshot({ pixelRatio: 1.5 });
          }
        } else {
          result = await captureDocumentScreenSnapshot({ pixelRatio: 1.5 });
        }

        if (!result.success || !result.dataUrl) {
          if (result.error?.includes('cancelled') || result.error?.includes('denied')) {
            notify('Screen capture was cancelled.');
            return;
          }
          throw new Error(result.error || 'Failed to capture screen');
        }

        setScreenCaptureBaseImage(result.dataUrl);
        setScreenCaptureSource(result.source || (mode === 'device' ? 'device_screen' : 'document_page'));
        setShowScreenCaptureTool(true);
        notify('✂️ Screen Capture Tool ready! Drag to select an area to snip.');
      } catch (err: any) {
        notify(`❌ ${err?.message || 'Screen capture failed.'}`);
      } finally {
        setIsCapturingSnapshot(false);
      }
    },
    [notify]
  );

  const handleInsertCapturedImageToDocument = useCallback(
    (capturedAreaUrl: string) => {
      setShowScreenCaptureTool(false);
      setCapturedSnapshotImage(capturedAreaUrl);
      snapshotStore.setLatestSnapshot(capturedAreaUrl, 'snip');
      if (editor) {
        editor.chain().focus().setImage({ src: capturedAreaUrl }).run();
        notify('✅ Screenshot inserted directly into document!');
      }
    },
    [editor, notify]
  );

  const handleConfirmAreaCapture = useCallback(
    (capturedAreaUrl: string) => {
      setShowScreenCaptureTool(false);
      setCapturedSnapshotImage(capturedAreaUrl);
      snapshotStore.setLatestSnapshot(capturedAreaUrl, 'snip');
      setShowSaveSnapshotModal(true);
      onUpdateSettings({ showImageWizardPane: true });

      if (editor) {
        const text = editor.getText();
        const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const newSnap: DocumentSnapshot = {
          id: `snap-${Date.now()}`,
          name: `Snip - ${now}`,
          timestamp: new Date().toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
          htmlContent: editor.getHTML(),
          wordCount,
          previewImage: capturedAreaUrl,
        };
        const updated = [newSnap, ...snapshots].slice(0, 6);
        setSnapshots(updated);
        void asyncSaveSnapshot(newSnap, 6);
      }

      notify('📸 Area captured & sent to Image Wizard! Ready to resize & paste.');
    },
    [editor, onUpdateSettings, snapshots, notify]
  );

  // Voice Dictation (lazy-loaded)
  const handleToggleVoiceDictation = useCallback(async () => {
    if (!editor) return;

    if (isListening || speechSessionRef.current) {
      speechSessionRef.current?.stop();
      speechSessionRef.current = null;
      setIsListening(false);
      return;
    }

    try {
      const { isSpeechRecognitionSupported, startSpeechSession } = await import(
        '../utils/speechRecognition'
      );

      if (!isSpeechRecognitionSupported()) {
        notify('Speech Recognition is not supported in this browser. Please use Google Chrome or Microsoft Edge.');
        return;
      }

      const langObj = REVIEW_LANGUAGES.find((l) => l.label === selectedLanguage);
      const session = startSpeechSession({
        lang: langObj?.code || 'el-GR',
        continuous: false,
        interimResults: false,
        onStart: () => setIsListening(true),
        onResult: (transcript) => {
          if (transcript) {
            editor.chain().focus().insertContent(` ${transcript} `).run();
          }
        },
        onError: (errCode) => {
          speechSessionRef.current = null;
          setIsListening(false);
          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            notify('Microphone permission was denied. Enable microphone access to use Dictate.');
          }
        },
        onEnd: () => {
          speechSessionRef.current = null;
          setIsListening(false);
        },
      });

      if (!session) {
        setIsListening(false);
        return;
      }
      speechSessionRef.current = session;
    } catch {
      speechSessionRef.current = null;
      setIsListening(false);
      notify('Could not start microphone dictation.');
    }
  }, [editor, isListening, selectedLanguage, notify]);

  const effectiveThemeMode = settings.themeMode || (settings.isDarkMode ? 'fullDark' : 'light');
  const isDarkUi = effectiveThemeMode === 'fullDark' || effectiveThemeMode === 'canvasDark';
  const isSepiaUi = effectiveThemeMode === 'sepia';

  const ribbonContainerBg = isDarkUi
    ? 'bg-[#202020] border-b border-[#333333] text-neutral-200'
    : isSepiaUi
    ? 'bg-[#ede5d5] border-b border-[#d8ccb8] text-[#362b24]'
    : 'bg-[#f3f2f1] border-b border-[#dad9d8] text-neutral-900';

  const tabStripBg = isDarkUi
    ? 'border-b border-[#2d2d2d] bg-[#1a1a1a]'
    : isSepiaUi
    ? 'border-b border-[#ded4c1] bg-[#f8f3e9]'
    : 'border-b border-[#e1dfdd] bg-white';

  // Smart background preloading for lazy tabs on hover/focus
  const preloadTab = useCallback((tab: RibbonTab) => {
    switch (tab) {
      case 'insert':
        void import('./ribbon/tabs/InsertTab');
        break;
      case 'table':
        void import('./ribbon/tabs/TableTab');
        break;
      case 'layout':
        void import('./ribbon/tabs/LayoutTab');
        break;
      case 'review':
        void import('./ribbon/tabs/ReviewTab');
        break;
      case 'view':
        void import('./ribbon/tabs/ViewTab');
        break;
      case 'format':
        void import('./ribbon/tabs/FormatTab');
        break;
      case 'convert':
        void import('./ribbon/tabs/ConvertTab');
        break;
      case 'seo':
        void import('./ribbon/tabs/SeoTab');
        break;
      case 'plugin':
        void import('./ribbon/tabs/PluginTab');
        break;
      case 'help':
        void import('./ribbon/tabs/HelpTab');
        break;
    }
  }, []);

  return (
    <div
      id="word-ribbon-toolbar"
      className={`${ribbonContainerBg} select-none no-print relative z-50`}
      style={{ position: 'relative', zIndex: 100 }}
    >
      <RibbonIconSprite />

      {/* Top Tab Strip */}
      <div className={`flex items-center justify-between px-3 pt-1 ${tabStripBg}`}>
        <div className="flex items-center space-x-1 text-xs font-medium">
          <button
            onClick={onOpenBackstage}
            className="px-4 py-1.5 bg-[#0b3877] text-white font-bold text-xs rounded-t hover:bg-[#082855] transition-colors cursor-pointer mr-1.5 shadow-xs"
          >
            File
          </button>

          {(['home', 'insert', 'table', 'layout', 'review', 'view', 'format', 'convert', 'seo', 'plugin', 'help'] as RibbonTab[]).map((tab) => {
            const isActive = activeTab === tab;
            const activeTabClass = isDarkUi
              ? 'text-blue-400 font-semibold bg-[#202020] border-t-2 border-blue-500 border-x border-[#333333] shadow-2xs'
              : isSepiaUi
              ? 'text-[#92400e] font-semibold bg-[#ede5d5] border-t-2 border-[#b45309] border-x border-[#d8ccb8] shadow-2xs'
              : 'text-[#185abd] font-semibold bg-white border-t-2 border-[#185abd] border-x border-[#dad9d8] shadow-2xs';

            const inactiveTabClass = isDarkUi
              ? 'text-neutral-300 hover:bg-neutral-800 hover:text-white font-normal'
              : isSepiaUi
              ? 'text-[#6b5847] hover:bg-[#e6dccb] hover:text-[#2d2116] font-normal'
              : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 font-normal';

            return (
              <button
                key={tab}
                onMouseEnter={() => preloadTab(tab)}
                onFocus={() => preloadTab(tab)}
                onClick={() => {
                  onSelectTab(tab);
                  if (isRibbonCollapsed) setIsRibbonCollapsed(false);
                }}
                className={`px-3.5 py-1.5 text-xs rounded-t transition-all cursor-pointer relative ${
                  isActive ? activeTabClass : inactiveTabClass
                }`}
              >
                {tab === 'seo' ? 'SEO' : tab === 'plugin' ? 'Plugin' : tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => setIsRibbonCollapsed(!isRibbonCollapsed)}
          title={isRibbonCollapsed ? 'Expand the ribbon' : 'Collapse the ribbon'}
          className="p-1 text-neutral-500 hover:text-neutral-800 hover:bg-neutral-100 rounded transition-colors cursor-pointer"
        >
          <RibbonIcon name={isRibbonCollapsed ? 'chevron-down' : 'chevron-up'} size={14} />
        </button>
      </div>

      {/* Main Ribbon Command Bar */}
      {!isRibbonCollapsed && (
        <div
          className={`min-h-24 px-3 pt-1.5 pb-1 flex items-start space-x-0 relative z-50 ${
            isDarkUi
              ? 'bg-[#202020] text-neutral-100'
              : isSepiaUi
              ? 'bg-[#ede5d5] text-[#362b24]'
              : 'bg-[#f3f2f1] text-neutral-800'
          }`}
          style={{ position: 'relative', zIndex: 100 }}
        >
          {activeTab === 'home' && (
            <HomeTab
              editor={editor}
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              isDarkUi={isDarkUi}
              activeFormatPainter={activeFormatPainter}
              onFormatPainterAction={handleFormatPainterAction}
              onOpenFindReplace={onOpenFindReplace}
            />
          )}

          {activeTab === 'insert' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading Insert Tools..." />}>
              <InsertTab
                editor={editor}
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                showSymbolsPicker={showSymbolsPicker}
                onOpenImageModal={() => setShowImageModal(true)}
                onOpenAiImageModal={() => setShowAiImageModal(true)}
                onOpenChartModal={() => setShowChartModal(true)}
                onOpenSymbolsPicker={() => setShowSymbolsPicker(true)}
                onOpenLinkModal={() => setShowLinkModal(true)}
                onCaptureScreenSnapshot={handleCaptureScreenSnapshot}
              />
            </React.Suspense>
          )}

          {activeTab === 'table' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading Table Tools..." />}>
              <TableTab
                editor={editor}
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                onNotify={notify}
              />
            </React.Suspense>
          )}

          {activeTab === 'layout' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading Layout Tools..." />}>
              <LayoutTab
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                isDarkUi={isDarkUi}
              />
            </React.Suspense>
          )}

          {activeTab === 'review' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading Review Tools..." />}>
              <ReviewTab
                editor={editor}
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                isDarkUi={isDarkUi}
                onOpenStats={onOpenStats}
                selectedLanguage={selectedLanguage}
                onSelectLanguage={setSelectedLanguage}
                isListening={isListening}
                onToggleVoiceDictation={handleToggleVoiceDictation}
                commentsCount={comments.length}
                showCommentsPanel={showCommentsPanel}
                onToggleCommentsPanel={(show) =>
                  setShowCommentsPanel((prev) => (show !== undefined ? show : !prev))
                }
                onOpenNewCommentModal={(sel) => {
                  setCommentTargetSelection(sel);
                  setNewCommentText('');
                  setShowNewCommentModal(true);
                }}
                isCapturingSnapshot={isCapturingSnapshot}
                onCaptureScreenSnapshot={handleCaptureScreenSnapshot}
                onOpenVersionHistoryModal={() => setShowVersionHistoryModal(true)}
                onNotify={notify}
              />
            </React.Suspense>
          )}

          {activeTab === 'view' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading View Tools..." />}>
              <ViewTab
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                isDarkUi={isDarkUi}
                effectiveThemeMode={effectiveThemeMode}
                autoCorrectEnabled={autoCorrectEnabled}
                onToggleAutoCorrect={onToggleAutoCorrect}
              />
            </React.Suspense>
          )}

          {activeTab === 'format' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading Format Tools..." />}>
              <FormatTab
                editor={editor}
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                isDarkUi={isDarkUi}
                isSepiaUi={isSepiaUi}
                activeFormatPainter={activeFormatPainter}
                onFormatPainterAction={handleFormatPainterAction}
                onPasteFormatAction={handlePasteFormatAction}
              />
            </React.Suspense>
          )}

          {activeTab === 'convert' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading Convert Toolkit..." />}>
              <ConvertTab
                editor={editor}
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                isDarkUi={isDarkUi}
                onNotify={notify}
              />
            </React.Suspense>
          )}

          {activeTab === 'seo' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading SEO Toolkit..." />}>
              <SeoTab
                editor={editor}
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                isDarkUi={isDarkUi}
                onNotify={notify}
              />
            </React.Suspense>
          )}

          {activeTab === 'plugin' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading Plugins..." />}>
              <PluginTab
                editor={editor}
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                isDarkUi={isDarkUi}
                isSepiaUi={isSepiaUi}
                onNotify={notify}
              />
            </React.Suspense>
          )}

          {activeTab === 'help' && (
            <React.Suspense fallback={<TabLoadingFallback label="Loading Help & Guides..." />}>
              <HelpTab
                editor={editor}
                settings={settings}
                onUpdateSettings={onUpdateSettings}
                isDarkUi={isDarkUi}
                onNotify={notify}
              />
            </React.Suspense>
          )}
        </div>
      )}

      {/* Lazy-Loaded Modals */}
      {showLinkModal && (
        <React.Suspense fallback={null}>
          <InsertLinkModal editor={editor} onClose={() => setShowLinkModal(false)} />
        </React.Suspense>
      )}

      {showImageModal && (
        <React.Suspense fallback={null}>
          <InsertPictureModal
            isOpen={showImageModal}
            onClose={() => {
              setShowImageModal(false);
              editor?.commands.focus();
            }}
            editor={editor}
            onNotify={notify}
          />
        </React.Suspense>
      )}

      {showSymbolsPicker && (
        <React.Suspense fallback={null}>
          <SymbolsPickerModal
            isOpen={showSymbolsPicker}
            onClose={() => {
              setShowSymbolsPicker(false);
              editor?.commands.focus();
            }}
            editor={editor}
            themeMode={effectiveThemeMode}
            onNotify={notify}
          />
        </React.Suspense>
      )}

      {showAiImageModal && (
        <React.Suspense fallback={null}>
          <AiImageModal
            isOpen={showAiImageModal}
            onClose={() => {
              setShowAiImageModal(false);
              editor?.commands.focus();
            }}
            editor={editor}
            onNotify={notify}
          />
        </React.Suspense>
      )}

      {showChartModal && (
        <React.Suspense fallback={null}>
          <ChartGeneratorModal
            isOpen={showChartModal}
            onClose={() => {
              setShowChartModal(false);
              editor?.commands.focus();
            }}
            editor={editor}
            onNotify={notify}
          />
        </React.Suspense>
      )}

      {reviewNotification && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-lg shadow-xl border flex items-center space-x-2.5 text-xs animate-in fade-in duration-200 ${
            reviewNotification.startsWith('❌')
              ? 'bg-[#1e1414] text-red-100 border-red-500/80 shadow-red-950/40'
              : 'bg-[#1e293b] text-white border-neutral-700'
          }`}
        >
          <RibbonIcon
            name={reviewNotification.startsWith('❌') ? 'alert-circle' : 'check-check'}
            size={16}
            className={reviewNotification.startsWith('❌') ? 'text-red-400' : 'text-emerald-400'}
          />
          <span>{reviewNotification}</span>
        </div>
      )}

      {showNewCommentModal &&
        createPortal(
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-[99999] p-4 word-modal-backdrop"
            data-word-modal="true"
          >
            <div className="bg-white rounded-xl shadow-2xl border border-neutral-200 p-5 w-full max-w-md">
              <div className="flex items-start space-x-2 text-[#ea580c] mb-2 font-semibold">
                <RibbonIcon name="message-square-plus" size={20} />
                <h3 className="text-sm text-neutral-800 font-bold">Add New Comment</h3>
              </div>

              {commentTargetSelection && (
                <div className="mb-3 p-2 bg-amber-50/70 border border-amber-200 rounded text-xs text-neutral-600 italic">
                  Target text: "{commentTargetSelection}"
                </div>
              )}

              <div className="mb-3">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Author Name</label>
                <input
                  type="text"
                  value={newCommentAuthor}
                  onChange={(e) => setNewCommentAuthor(e.target.value)}
                  className="w-full text-xs px-3 py-1.5 border border-neutral-300 rounded focus:outline-none focus:ring-1 focus:ring-[#185abd]"
                />
              </div>

              <div className="mb-4">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Comment</label>
                <textarea
                  rows={3}
                  placeholder="Type your review observation, feedback, or suggestion..."
                  value={newCommentText}
                  onChange={(e) => setNewCommentText(e.target.value)}
                  className="w-full text-xs p-2.5 border border-neutral-300 rounded focus:outline-none focus:ring-1 focus:ring-[#185abd] resize-none"
                />
              </div>

              <div className="flex justify-end space-x-2">
                <button
                  onClick={() => {
                    setShowNewCommentModal(false);
                    setNewCommentText('');
                  }}
                  className="px-3.5 py-1.5 text-xs text-neutral-600 hover:bg-neutral-100 rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (!newCommentText.trim()) return;
                    const newC: DocumentComment = {
                      id: `comment-${Date.now()}`,
                      author: newCommentAuthor.trim() || 'Reviewer',
                      text: newCommentText.trim(),
                      timestamp: 'Just now',
                      selectedText: commentTargetSelection || undefined,
                      resolved: false,
                    };
                    setComments((prev) => [newC, ...prev]);
                    setShowNewCommentModal(false);
                    setNewCommentText('');
                    setShowCommentsPanel(true);
                    notify('Comment created');
                  }}
                  disabled={!newCommentText.trim()}
                  className="px-4 py-1.5 text-xs bg-[#ea580c] hover:bg-[#c2410c] disabled:opacity-50 text-white rounded font-medium cursor-pointer"
                >
                  Post Comment
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {showScreenCaptureTool && screenCaptureBaseImage && (
        <React.Suspense fallback={null}>
          <ScreenCaptureTool
            isOpen={showScreenCaptureTool}
            baseImageUrl={screenCaptureBaseImage}
            initialSource={screenCaptureSource}
            onClose={() => setShowScreenCaptureTool(false)}
            onConfirmCapture={handleConfirmAreaCapture}
            onInsertToDocument={handleInsertCapturedImageToDocument}
          />
        </React.Suspense>
      )}

      {showSaveSnapshotModal &&
        createPortal(
          <div
            id="word-snapshot-modal"
            data-snapshot-modal="true"
            className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-[99999] p-4 word-modal-backdrop"
            data-word-modal="true"
            style={{ position: 'fixed', zIndex: 99999 }}
          >
            <div className="bg-white rounded-xl shadow-2xl border border-neutral-200 p-5 w-full max-w-md">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center space-x-2 text-[#059669] font-semibold">
                  <RibbonIcon name="camera" size={20} />
                  <h3 className="text-sm text-neutral-800 font-bold">Document Screen Snapshot</h3>
                </div>
                <button
                  onClick={() => setShowSaveSnapshotModal(false)}
                  className="text-neutral-400 hover:text-neutral-600 cursor-pointer"
                >
                  <RibbonIcon name="x" size={16} />
                </button>
              </div>

              <p className="text-xs text-neutral-500 mb-3">
                Screen snapshot captured and sent to the Image Wizard right toolbar. You can resize it, paste it into the document, or record it as a version milestone.
              </p>

              {capturedSnapshotImage && (
                <div className="mb-3 p-2 bg-emerald-50/70 border border-emerald-200 rounded-lg">
                  <div className="text-[11px] font-semibold text-emerald-800 flex items-center justify-between mb-1.5">
                    <span className="flex items-center gap-1">
                      <RibbonIcon name="check" size={13} className="text-emerald-600" />
                      Sent to Image Wizard (Right Toolbar)
                    </span>
                    <button
                      onClick={() => {
                        if (capturedSnapshotImage) {
                          snapshotStore.setLatestSnapshot(capturedSnapshotImage, 'milestone');
                        }
                        onUpdateSettings({ showImageWizardPane: true });
                        setShowSaveSnapshotModal(false);
                      }}
                      className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                    >
                      Open Image Wizard →
                    </button>
                  </div>
                  <div className="max-h-36 overflow-hidden rounded border border-emerald-200/80 bg-white flex items-center justify-center">
                    <img
                      src={capturedSnapshotImage}
                      alt="Captured Snapshot"
                      className="max-h-36 w-auto object-contain"
                    />
                  </div>
                </div>
              )}

              <div className="mb-4">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Milestone Label (Optional)</label>
                <input
                  type="text"
                  value={snapshotTitle}
                  onChange={(e) => setSnapshotTitle(e.target.value)}
                  placeholder="e.g. Draft Milestone v1.0, Prior to Client Review"
                  className="w-full text-xs px-3 py-2 border border-neutral-300 rounded focus:outline-none focus:ring-1 focus:ring-[#059669]"
                />
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-neutral-100">
                {capturedSnapshotImage ? (
                  <button
                    onClick={() => {
                      const a = document.createElement('a');
                      a.href = capturedSnapshotImage;
                      a.download = `document-snapshot-${Date.now()}.png`;
                      a.click();
                    }}
                    className="px-2.5 py-1.5 text-xs text-neutral-700 hover:bg-neutral-100 border border-neutral-300 rounded font-medium cursor-pointer flex items-center gap-1.5"
                    title="Download screen snapshot as PNG file"
                  >
                    <RibbonIcon name="download" size={13} />
                    <span>Download PNG</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex space-x-2">
                  <button
                    onClick={() => setShowSaveSnapshotModal(false)}
                    className="px-3 py-1.5 text-xs text-neutral-600 hover:bg-neutral-100 rounded cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    onClick={() => {
                      if (!editor) return;
                      const html = editor.getHTML();
                      const text = editor.getText();
                      const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
                      const newSnap: DocumentSnapshot = {
                        id: `snap-${Date.now()}`,
                        name: snapshotTitle.trim() || `Snapshot ${snapshots.length + 1}`,
                        timestamp: new Date().toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        }),
                        htmlContent: html,
                        wordCount,
                        previewImage: capturedSnapshotImage || undefined,
                      };
                      const updated = [newSnap, ...snapshots].slice(0, 6);
                      setSnapshots(updated);
                      void asyncSaveSnapshot(newSnap, 6);
                      setShowSaveSnapshotModal(false);
                      notify(`Milestone "${newSnap.name}" saved!`);
                    }}
                    className="px-3.5 py-1.5 text-xs bg-[#059669] hover:bg-[#047857] text-white rounded font-medium cursor-pointer"
                  >
                    Save Milestone
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {showVersionHistoryModal && (
        <React.Suspense fallback={null}>
          <VersionHistoryModal
            isOpen={showVersionHistoryModal}
            onClose={() => {
              setShowVersionHistoryModal(false);
              editor?.commands.focus();
            }}
            editor={editor}
            snapshots={snapshots}
            onUpdateSnapshots={(updated) => setSnapshots(updated)}
            onNotify={notify}
            totalPages={totalPages}
          />
        </React.Suspense>
      )}

      {showAiRewriteModal && (
        <React.Suspense fallback={null}>
          <AiRewriteModal
            isOpen={showAiRewriteModal}
            onClose={() => {
              setShowAiRewriteModal(false);
              editor?.commands.focus();
            }}
            onDockToSidebar={() => {
              setShowAiRewriteModal(false);
              onUpdateSettings({
                showAiAssistantPane: true,
                aiAssistantIntent: 'rewrite',
                aiAssistantTriggerTimestamp: Date.now(),
              });
            }}
            editor={editor}
            onNotify={notify}
          />
        </React.Suspense>
      )}
    </div>
  );
};

export const RibbonToolbar = React.memo(RibbonToolbarComponent);
