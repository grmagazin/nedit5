import React, { useState, useEffect, useLayoutEffect, useRef, Suspense, lazy } from 'react';
import { createPortal } from 'react-dom';
import { Editor } from '@tiptap/react';
import { cleanAllSpacing } from '../utils/spacingUtils';
import { escapeHtmlText } from '../utils/htmlSanitizer';
import {
  Undo2,
  Redo2,
  Scissors,
  Copy,
  Clipboard,
  ClipboardCheck,
  CheckSquare,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Type,
  List,
  Menu,
  Trash2,
  Clock,
  Minus,
  Bookmark,
  Info,
  ChevronsUpDown,
  Eraser,
  ChevronRight,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Link2,
  Wand2,
  Image as ImageIcon,
} from 'lucide-react';
import type { ClickedSpellTarget } from '../utils/spellHighlightManager';

const SpellContextMenuSection = lazy(() =>
  import('./SpellContextMenuSection').then((m) => ({ default: m.SpellContextMenuSection }))
);

interface EditorContextMenuProps {
  editor: Editor | null;
  isOpen: boolean;
  position: { x: number; y: number };
  isSpellCheckActive?: boolean;
  spellTarget?: ClickedSpellTarget | null;
  onClose: () => void;
  onOpenLinkModal?: () => void;
  onOpenImageWizard?: () => void;
  onOpenSpellCheckPane?: () => void;
  linkedImageMode?: boolean;
}

type SubmenuType = 'format' | 'list' | 'spacing' | 'fontSize' | 'typography' | null;

export const EditorContextMenu: React.FC<EditorContextMenuProps> = ({
  editor,
  isOpen,
  position,
  isSpellCheckActive,
  spellTarget,
  onClose,
  onOpenLinkModal,
  onOpenImageWizard,
  onOpenSpellCheckPane,
  linkedImageMode,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuType>(null);
  const [showBookmarkInput, setShowBookmarkInput] = useState(false);
  const [bookmarkName, setBookmarkName] = useState('section-anchor');
  const [confirmReset, setConfirmReset] = useState(false);

  // Reset transient inline states whenever menu closes
  useEffect(() => {
    if (!isOpen) {
      setActiveSubmenu(null);
      setShowBookmarkInput(false);
      setConfirmReset(false);
    }
  }, [isOpen]);

  // Click outside and escape key handling
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', onClose);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', onClose);
    };
  }, [isOpen, onClose]);

  const activeSpellTarget = isSpellCheckActive ? spellTarget : null;
  const padding = 8;
  const estimatedWidth = 470;
  const estimatedHeight = activeSpellTarget ? 590 : 440;
  const initialLeft = Math.min(
    position.x,
    Math.max(padding, window.innerWidth - estimatedWidth - padding)
  );
  const initialTop = Math.min(
    position.y,
    Math.max(padding, window.innerHeight - estimatedHeight - padding)
  );

  const [measuredCoords, setMeasuredCoords] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!isOpen || !editor) {
      setMeasuredCoords(null);
      return;
    }

    const recalcPosition = () => {
      const el = menuRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = rect.width || estimatedWidth;
      const height = rect.height || estimatedHeight;
      const clampedLeft = Math.max(
        padding,
        Math.min(position.x, window.innerWidth - width - padding)
      );
      const clampedTop = Math.max(
        padding,
        Math.min(position.y, window.innerHeight - height - padding)
      );
      setMeasuredCoords((prev) =>
        prev && prev.left === clampedLeft && prev.top === clampedTop
          ? prev
          : { left: clampedLeft, top: clampedTop }
      );
    };

    recalcPosition();

    const el = menuRef.current;
    if (el && typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(recalcPosition);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [
    isOpen,
    editor,
    position.x,
    position.y,
    activeSpellTarget,
    showBookmarkInput,
    linkedImageMode,
    estimatedWidth,
    estimatedHeight,
  ]);

  if (!isOpen || !editor) return null;

  const left = measuredCoords ? measuredCoords.left : initialLeft;
  const top = measuredCoords ? measuredCoords.top : initialTop;

  // Actions
  const handleCut = () => {
    document.execCommand('cut');
    onClose();
  };

  const handleCopy = () => {
    document.execCommand('copy');
    onClose();
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        editor.commands.insertContent(text);
      }
    } catch {
      document.execCommand('paste');
    }
    onClose();
  };

  const handlePastePlainText = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        editor.commands.insertContent(text);
      }
    } catch {
      document.execCommand('paste');
    }
    onClose();
  };

  const handleSelectAll = () => {
    editor.chain().focus().selectAll().run();
    onClose();
  };

  const handleDeleteBlock = () => {
    editor.chain().focus().deleteNode('paragraph').run();
    onClose();
  };

  const handleInsertDateTime = () => {
    const dateStr = new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    editor.chain().focus().insertContent(` ${dateStr} `).run();
    onClose();
  };

  const handleInsertHorizontalRule = () => {
    editor.chain().focus().setHorizontalRule().run();
    onClose();
  };

  const handleInsertBookmark = () => {
    const cleanName = bookmarkName.trim();
    if (!cleanName) return;
    const id = cleanName.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    const safeLabel = escapeHtmlText(cleanName);
    editor
      .chain()
      .focus()
      .insertContent(`<span id="${id}" class="anchor-bookmark text-[#185abd] font-medium" title="Bookmark: #${id}">🔖 [${safeLabel}]</span> `)
      .run();
    setShowBookmarkInput(false);
    onClose();
  };

  const handleInsertCallout = () => {
    editor
      .chain()
      .focus()
      .insertContent(
        `<blockquote class="p-3 my-2 border-l-4 border-blue-500 bg-blue-50/70 text-blue-950 rounded-r text-sm"><p><strong>Note:</strong> Enter important callout information here...</p></blockquote>`
      )
      .run();
    onClose();
  };

  const handleInsertCollapsible = () => {
    editor
      .chain()
      .focus()
      .insertContent(
        `<details class="my-2 p-2.5 bg-neutral-50/80 border border-neutral-200 rounded-md"><summary class="cursor-pointer font-semibold text-neutral-800">Collapsible Section Title</summary><p class="mt-2 text-neutral-600 text-sm">Detailed collapsible content goes here...</p></details>`
      )
      .run();
    onClose();
  };

  const handleInsertTypography = (char: string) => {
    editor.chain().focus().insertContent(char).run();
    onClose();
  };

  const handleClearFormatting = () => {
    editor.chain().focus().unsetAllMarks().clearNodes().run();
    onClose();
  };

  const handleResetToEmpty = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    editor.commands.setContent('<p></p>');
    setConfirmReset(false);
    onClose();
  };

  const typographyList = [
    { label: 'Copyright', symbol: '©' },
    { label: 'Registered', symbol: '®' },
    { label: 'Trademark', symbol: '™' },
    { label: 'Section', symbol: '§' },
    { label: 'Pilcrow', symbol: '¶' },
    { label: 'Em Dash', symbol: '—' },
    { label: 'En Dash', symbol: '–' },
    { label: 'Bullet', symbol: '•' },
    { label: 'Ellipsis', symbol: '…' },
    { label: 'Degree', symbol: '°' },
    { label: 'Euro', symbol: '€' },
    { label: 'Pound', symbol: '£' },
  ];

  const isCol1Active = activeSubmenu && activeSubmenu !== 'typography';
  const isCol2Active = activeSubmenu === 'typography';

  return createPortal(
    <div
      ref={menuRef}
      className="fixed flex flex-col bg-white rounded-xl shadow-[0_20px_60px_rgba(0,0,0,0.25)] border border-neutral-300 text-[#374151] select-none no-print font-sans text-[13px] animate-in fade-in zoom-in-95 duration-75"
      style={{
        position: 'fixed',
        top: `${top}px`,
        left: `${left}px`,
        width: '470px',
        zIndex: 1000000,
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* ========================================================= */}
      {/* LAZY-LOADED RIGHT-CLICK SPELLING MENU (ONLY WHEN ACTIVE)  */}
      {/* ========================================================= */}
      {activeSpellTarget && (
        <Suspense fallback={null}>
          <SpellContextMenuSection
            editor={editor}
            spellTarget={activeSpellTarget}
            onClose={onClose}
            onOpenSpellCheckPane={onOpenSpellCheckPane}
          />
        </Suspense>
      )}

      <div className="flex flex-row divide-x divide-neutral-100">
        {/* ========================================================= */}
        {/* COLUMN 1: LEFT COLUMN                                      */}
        {/* ========================================================= */}
        <div className={`w-[235px] p-2 flex flex-col justify-start relative ${isCol1Active ? 'z-30' : 'z-10'}`}>
        {/* IMAGE ACTIONS (when image is active or linkedImageMode) */}
        {(editor.isActive('image') || linkedImageMode) && (
          <div className="mb-2 pb-2 border-b border-neutral-100 bg-emerald-50/50 p-1.5 rounded-md border border-emerald-200/60">
            <div className="px-1 pb-1 text-[10px] font-bold text-emerald-800 tracking-wider uppercase flex items-center space-x-1">
              <ImageIcon size={12} className="text-emerald-600" />
              <span>Image Options</span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenImageWizard?.();
              }}
              className="flex items-center space-x-2 w-full px-2 py-1.5 rounded hover:bg-emerald-100/60 text-emerald-900 transition-colors text-left cursor-pointer text-xs font-medium"
            >
              <Wand2 size={13} className="text-emerald-600" />
              <span>Open Image Wizard</span>
            </button>
            {editor.isActive('link') && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLinkModal?.();
                }}
                className="flex items-center space-x-2 w-full px-2 py-1.5 rounded hover:bg-blue-100/60 text-blue-900 transition-colors text-left cursor-pointer text-xs font-medium mt-0.5"
              >
                <Link2 size={13} className="text-blue-600" />
                <span>Edit Image Link</span>
              </button>
            )}
          </div>
        )}

        {/* Undo / Redo Header */}
        <div className="flex items-center justify-between px-2 py-1 pb-2 border-b border-neutral-100">
          <button
            onClick={() => {
              editor.chain().focus().undo().run();
              onClose();
            }}
            disabled={!editor.can().undo()}
            className="flex items-center space-x-1.5 text-neutral-700 hover:text-neutral-900 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <Undo2 size={14} className="text-neutral-500" />
            <span className="font-normal text-xs text-neutral-800">Undo</span>
            <span className="text-[10px] text-neutral-400 font-mono ml-0.5">Ctrl+Z</span>
          </button>

          <button
            onClick={() => {
              editor.chain().focus().redo().run();
              onClose();
            }}
            disabled={!editor.can().redo()}
            className="flex items-center space-x-1.5 text-neutral-700 hover:text-neutral-900 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <Redo2 size={14} className="text-neutral-500" />
            <span className="font-normal text-xs text-neutral-800">Redo</span>
            <span className="text-[10px] text-neutral-400 font-mono ml-0.5">Ctrl+Y</span>
          </button>
        </div>

        {/* CLIPBOARD Header */}
        <div className="px-2 pt-2 pb-1 text-[10px] font-bold text-neutral-400 tracking-wider uppercase">
          Clipboard
        </div>

        {/* Cut */}
        <button
          onClick={handleCut}
          className="flex items-center justify-between w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
        >
          <div className="flex items-center space-x-2.5">
            <Scissors size={14} className="text-neutral-500 group-hover:text-neutral-800" />
            <span className="text-neutral-700 font-normal">Cut</span>
          </div>
          <span className="text-[10px] text-neutral-400 font-mono">Ctrl+X</span>
        </button>

        {/* Copy */}
        <button
          onClick={handleCopy}
          className="flex items-center justify-between w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
        >
          <div className="flex items-center space-x-2.5">
            <Copy size={14} className="text-neutral-500 group-hover:text-neutral-800" />
            <span className="text-neutral-700 font-normal">Copy</span>
          </div>
          <span className="text-[10px] text-neutral-400 font-mono">Ctrl+C</span>
        </button>

        {/* Paste */}
        <button
          onClick={handlePaste}
          className="flex items-center justify-between w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
        >
          <div className="flex items-center space-x-2.5">
            <Clipboard size={14} className="text-neutral-500 group-hover:text-neutral-800" />
            <span className="text-neutral-700 font-normal">Paste</span>
          </div>
          <span className="text-[10px] text-neutral-400 font-mono">Ctrl+V</span>
        </button>

        {/* Paste Without Formatting */}
        <button
          onClick={handlePastePlainText}
          className="flex items-center space-x-2.5 w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
        >
          <ClipboardCheck size={14} className="text-neutral-500 group-hover:text-neutral-800" />
          <span className="text-neutral-700 font-normal">Paste Without Formatting</span>
        </button>

        {/* Select All */}
        <button
          onClick={handleSelectAll}
          className="flex items-center space-x-2.5 w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
        >
          <CheckSquare size={14} className="text-neutral-500 group-hover:text-neutral-800" />
          <span className="text-neutral-700 font-normal">Select All</span>
        </button>

        {/* PARAGRAPH Header */}
        <div className="border-t border-neutral-100 pt-1.5 mt-1">
          <div className="px-2 pt-0.5 pb-1 text-[10px] font-bold text-neutral-400 tracking-wider uppercase">
            Paragraph
          </div>

          {/* 4 Alignment buttons */}
          <div className="flex items-center space-x-1 px-1 pb-1.5">
            <button
              onClick={() => {
                editor.chain().focus().setTextAlign('left').run();
                onClose();
              }}
              title="Align Left"
              className={`flex-1 h-7 rounded border flex justify-center items-center transition-colors cursor-pointer ${
                editor.isActive({ textAlign: 'left' })
                  ? 'border-[#185abd] bg-blue-50 text-[#185abd]'
                  : 'border-neutral-200 hover:border-[#185abd] hover:bg-neutral-50 text-neutral-600'
              }`}
            >
              <AlignLeft size={14} />
            </button>
            <button
              onClick={() => {
                editor.chain().focus().setTextAlign('center').run();
                onClose();
              }}
              title="Align Center"
              className={`flex-1 h-7 rounded border flex justify-center items-center transition-colors cursor-pointer ${
                editor.isActive({ textAlign: 'center' })
                  ? 'border-[#185abd] bg-blue-50 text-[#185abd]'
                  : 'border-neutral-200 hover:border-[#185abd] hover:bg-neutral-50 text-neutral-600'
              }`}
            >
              <AlignCenter size={14} />
            </button>
            <button
              onClick={() => {
                editor.chain().focus().setTextAlign('right').run();
                onClose();
              }}
              title="Align Right"
              className={`flex-1 h-7 rounded border flex justify-center items-center transition-colors cursor-pointer ${
                editor.isActive({ textAlign: 'right' })
                  ? 'border-[#185abd] bg-blue-50 text-[#185abd]'
                  : 'border-neutral-200 hover:border-[#185abd] hover:bg-neutral-50 text-neutral-600'
              }`}
            >
              <AlignRight size={14} />
            </button>
            <button
              onClick={() => {
                editor.chain().focus().setTextAlign('justify').run();
                onClose();
              }}
              title="Justify"
              className={`flex-1 h-7 rounded border flex justify-center items-center transition-colors cursor-pointer ${
                editor.isActive({ textAlign: 'justify' })
                  ? 'border-[#185abd] bg-blue-50 text-[#185abd]'
                  : 'border-neutral-200 hover:border-[#185abd] hover:bg-neutral-50 text-neutral-600'
              }`}
            >
              <AlignJustify size={14} />
            </button>
          </div>

          {/* Format As... */}
          <div
            className="relative"
            onMouseEnter={() => setActiveSubmenu('format')}
            onMouseLeave={() => setActiveSubmenu((curr) => (curr === 'format' ? null : curr))}
          >
            <button
              onClick={() => setActiveSubmenu(activeSubmenu === 'format' ? null : 'format')}
              className={`flex items-center justify-between w-full px-2 py-1.5 rounded transition-colors text-left group cursor-pointer ${
                activeSubmenu === 'format' ? 'bg-neutral-100 text-neutral-900' : 'hover:bg-neutral-100/80 text-neutral-700'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <Type size={14} className="text-neutral-500 group-hover:text-neutral-800" />
                <span>Format As...</span>
              </div>
              <ChevronRight size={13} className="text-neutral-400" />
            </button>

            {activeSubmenu === 'format' && (
              <div className="absolute left-[95%] top-0 w-44 bg-white rounded-lg shadow-xl border border-neutral-200 p-1.5 z-[100] flex flex-col space-y-0.5 animate-in fade-in duration-75" style={{ zIndex: 100 }}>
                <button
                  onClick={() => {
                    editor.chain().focus().setParagraph().run();
                    onClose();
                  }}
                  className="px-2 py-1.5 rounded text-left hover:bg-neutral-100 text-xs text-neutral-700"
                >
                  Normal (Paragraph)
                </button>
                <button
                  onClick={() => {
                    editor.chain().focus().toggleHeading({ level: 1 }).run();
                    onClose();
                  }}
                  className="px-2 py-1.5 rounded text-left hover:bg-neutral-100 text-xs font-bold text-[#185abd]"
                >
                  Heading 1
                </button>
                <button
                  onClick={() => {
                    editor.chain().focus().toggleHeading({ level: 2 }).run();
                    onClose();
                  }}
                  className="px-2 py-1.5 rounded text-left hover:bg-neutral-100 text-xs font-semibold text-[#2b579a]"
                >
                  Heading 2
                </button>
                <button
                  onClick={() => {
                    editor.chain().focus().toggleHeading({ level: 3 }).run();
                    onClose();
                  }}
                  className="px-2 py-1.5 rounded text-left hover:bg-neutral-100 text-xs font-medium text-[#3b82f6]"
                >
                  Heading 3
                </button>
                <button
                  onClick={() => {
                    editor.chain().focus().toggleBlockquote().run();
                    onClose();
                  }}
                  className="px-2 py-1.5 rounded text-left hover:bg-neutral-100 text-xs italic text-neutral-600"
                >
                  Quote
                </button>
              </div>
            )}
          </div>

          {/* List */}
          <div
            className="relative"
            onMouseEnter={() => setActiveSubmenu('list')}
            onMouseLeave={() => setActiveSubmenu((curr) => (curr === 'list' ? null : curr))}
          >
            <button
              onClick={() => setActiveSubmenu(activeSubmenu === 'list' ? null : 'list')}
              className={`flex items-center justify-between w-full px-2 py-1.5 rounded transition-colors text-left group cursor-pointer ${
                activeSubmenu === 'list' ? 'bg-neutral-100 text-neutral-900' : 'hover:bg-neutral-100/80 text-neutral-700'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <List size={14} className="text-neutral-500 group-hover:text-neutral-800" />
                <span>List</span>
              </div>
              <ChevronRight size={13} className="text-neutral-400" />
            </button>

            {activeSubmenu === 'list' && (
              <div className="absolute left-[95%] top-0 w-44 bg-white rounded-lg shadow-xl border border-neutral-200 p-1.5 z-[100] flex flex-col space-y-0.5 animate-in fade-in duration-75" style={{ zIndex: 100 }}>
                <button
                  onClick={() => {
                    editor.chain().focus().toggleBulletList().run();
                    onClose();
                  }}
                  className="px-2 py-1.5 rounded text-left hover:bg-neutral-100 text-xs text-neutral-700"
                >
                  • Bulleted List
                </button>
                <button
                  onClick={() => {
                    editor.chain().focus().toggleOrderedList().run();
                    onClose();
                  }}
                  className="px-2 py-1.5 rounded text-left hover:bg-neutral-100 text-xs text-neutral-700"
                >
                  1. Numbered List
                </button>
                <button
                  onClick={() => {
                    editor.chain().focus().toggleTaskList().run();
                    onClose();
                  }}
                  className="px-2 py-1.5 rounded text-left hover:bg-neutral-100 text-xs text-neutral-700"
                >
                  ☑ Task List
                </button>
              </div>
            )}
          </div>

          {/* Line Spacing */}
          <div
            className="relative"
            onMouseEnter={() => setActiveSubmenu('spacing')}
            onMouseLeave={() => setActiveSubmenu((curr) => (curr === 'spacing' ? null : curr))}
          >
            <button
              onClick={() => setActiveSubmenu(activeSubmenu === 'spacing' ? null : 'spacing')}
              className={`flex items-center justify-between w-full px-2 py-1.5 rounded transition-colors text-left group cursor-pointer ${
                activeSubmenu === 'spacing' ? 'bg-neutral-100 text-neutral-900' : 'hover:bg-neutral-100/80 text-neutral-700'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <Menu size={14} className="text-neutral-500 group-hover:text-neutral-800" />
                <span>Line Spacing</span>
              </div>
              <ChevronRight size={13} className="text-neutral-400" />
            </button>

            {activeSubmenu === 'spacing' && (
              <div className="absolute left-[95%] top-0 w-36 bg-white rounded-lg shadow-xl border border-neutral-200 p-1.5 z-[100] flex flex-col space-y-0.5 animate-in fade-in duration-75" style={{ zIndex: 100 }}>
                {[
                  { val: '0', label: '0' },
                  { val: '0.5', label: '0,5' },
                  { val: '1.0', label: '1.0' },
                  { val: '1.15', label: '1.15 (Default)' },
                  { val: '1.5', label: '1.5' },
                  { val: '2.0', label: '2.0' },
                  { val: '2.5', label: '2.5' },
                  { val: '3', label: '3' },
                ].map(({ val, label }) => (
                  <button
                    key={val}
                    onClick={() => {
                      editor.chain().focus().setLineHeight(val).run();
                      onClose();
                    }}
                    className="px-2 py-1 rounded text-left hover:bg-neutral-100 text-xs text-neutral-700 flex items-center justify-between"
                  >
                    <span>{label}</span>
                    <span className="text-[10px] text-neutral-400">lines</span>
                  </button>
                ))}
                <div className="border-t border-neutral-100 my-0.5" />
                <button
                  onClick={() => {
                    cleanAllSpacing(editor);
                    onClose();
                  }}
                  className="px-2 py-1 rounded text-left hover:bg-amber-50 text-xs text-amber-700 font-semibold flex items-center justify-between"
                  title="Clean all spacing (line, paragraph, and table spacing) to 'no spacing'"
                >
                  <span>Clean</span>
                  <span className="text-[10px] text-neutral-400">lines</span>
                </button>
              </div>
            )}
          </div>

          {/* Font Size */}
          <div
            className="relative"
            onMouseEnter={() => setActiveSubmenu('fontSize')}
            onMouseLeave={() => setActiveSubmenu((curr) => (curr === 'fontSize' ? null : curr))}
          >
            <button
              onClick={() => setActiveSubmenu(activeSubmenu === 'fontSize' ? null : 'fontSize')}
              className={`flex items-center justify-between w-full px-2 py-1.5 rounded transition-colors text-left group cursor-pointer ${
                activeSubmenu === 'fontSize' ? 'bg-neutral-100 text-neutral-900' : 'hover:bg-neutral-100/80 text-neutral-700'
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <Type size={14} className="text-neutral-500 group-hover:text-neutral-800" />
                <span>Font Size</span>
              </div>
              <ChevronRight size={13} className="text-neutral-400" />
            </button>

            {activeSubmenu === 'fontSize' && (
              <div className="absolute left-[95%] top-0 w-32 bg-white rounded-lg shadow-xl border border-neutral-200 p-1.5 z-[100] flex flex-col space-y-0.5 max-h-48 overflow-y-auto animate-in fade-in duration-75" style={{ zIndex: 100 }}>
                {[9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36].map((sz) => (
                  <button
                    key={sz}
                    onClick={() => {
                      editor.chain().focus().setFontSize(`${sz}px`).run();
                      onClose();
                    }}
                    className="px-2 py-1 rounded text-left hover:bg-neutral-100 text-xs text-neutral-700"
                  >
                    {sz} pt
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* COLUMN 2: RIGHT COLUMN                                     */}
      {/* ========================================================= */}
      <div className={`w-[235px] p-2 flex flex-col justify-start relative ${isCol2Active ? 'z-30' : 'z-10'}`}>
        {/* INSERT Header */}
        <div className="px-2 pt-1 pb-1 text-[10px] font-bold text-neutral-400 tracking-wider uppercase">
          Insert
        </div>

        {/* Date & Time */}
        <button
          onClick={handleInsertDateTime}
          className="flex items-center space-x-2.5 w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
        >
          <Clock size={14} className="text-neutral-500 group-hover:text-neutral-800" />
          <span className="text-neutral-700">Date &amp; Time</span>
        </button>

        {/* Horizontal Rule */}
        <button
          onClick={handleInsertHorizontalRule}
          className="flex items-center space-x-2.5 w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
        >
          <Minus size={14} className="text-neutral-500 group-hover:text-neutral-800" />
          <span className="text-neutral-700">Horizontal Rule</span>
        </button>

        {/* Bookmark / Anchor... */}
        {!showBookmarkInput ? (
          <button
            type="button"
            onClick={() => {
              setBookmarkName('section-anchor');
              setShowBookmarkInput(true);
            }}
            className="flex items-center space-x-2.5 w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
          >
            <Bookmark size={14} className="text-neutral-500 group-hover:text-neutral-800" />
            <span className="text-neutral-700">Bookmark / Anchor...</span>
          </button>
        ) : (
          <div className="px-2 py-1.5 bg-blue-50/70 border border-blue-200 rounded my-1 space-y-1">
            <input
              type="text"
              autoFocus
              value={bookmarkName}
              onChange={(e) => setBookmarkName(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') handleInsertBookmark();
                if (e.key === 'Escape') setShowBookmarkInput(false);
              }}
              placeholder="section-anchor"
              className="w-full px-1.5 py-0.5 text-[11px] border border-blue-300 rounded bg-white text-neutral-800 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => setShowBookmarkInput(false)}
                className="px-1.5 py-0.5 text-[10px] text-neutral-600 hover:bg-neutral-200 rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleInsertBookmark}
                className="px-2 py-0.5 text-[10px] bg-[#185abd] text-white font-semibold rounded hover:bg-blue-700 cursor-pointer"
              >
                Insert
              </button>
            </div>
          </div>
        )}

        {/* Callout Box with NEW badge */}
        <button
          onClick={handleInsertCallout}
          className="flex items-center justify-between w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
        >
          <div className="flex items-center space-x-2.5">
            <Info size={14} className="text-neutral-500 group-hover:text-neutral-800" />
            <span className="text-neutral-700">Callout Box</span>
          </div>
          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-blue-100 text-[#185abd] tracking-wider">
            NEW
          </span>
        </button>

        {/* Collapsible Section... */}
        <button
          onClick={handleInsertCollapsible}
          className="flex items-center space-x-2.5 w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
        >
          <ChevronsUpDown size={14} className="text-neutral-500 group-hover:text-neutral-800" />
          <span className="text-neutral-700">Collapsible Section...</span>
        </button>

        {/* Typography with 12 badge */}
        <div
          className="relative"
          onMouseEnter={() => setActiveSubmenu('typography')}
          onMouseLeave={() => setActiveSubmenu((curr) => (curr === 'typography' ? null : curr))}
        >
          <button
            onClick={() => setActiveSubmenu(activeSubmenu === 'typography' ? null : 'typography')}
            className={`flex items-center justify-between w-full px-2 py-1.5 rounded transition-colors text-left group cursor-pointer ${
              activeSubmenu === 'typography' ? 'bg-neutral-100 text-neutral-900' : 'hover:bg-neutral-100/80 text-neutral-700'
            }`}
          >
            <div className="flex items-center space-x-2.5">
              <Type size={14} className="text-neutral-500 group-hover:text-neutral-800" />
              <span className="text-neutral-700">Typography</span>
            </div>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-blue-100 text-[#185abd] min-w-[18px] text-center">
              12
            </span>
          </button>

          {activeSubmenu === 'typography' && (
            <div className="absolute right-[95%] top-0 w-48 bg-white rounded-lg shadow-xl border border-neutral-200 p-1.5 z-[100] grid grid-cols-2 gap-1 animate-in fade-in duration-75" style={{ zIndex: 100 }}>
              {typographyList.map((item) => (
                <button
                  key={item.symbol}
                  onClick={() => handleInsertTypography(item.symbol)}
                  className="flex items-center justify-between px-2 py-1 rounded hover:bg-blue-50 hover:text-[#185abd] text-xs text-neutral-700"
                  title={item.label}
                >
                  <span className="font-bold text-sm">{item.symbol}</span>
                  <span className="text-[10px] text-neutral-400 truncate max-w-[55px]">{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* FORMAT Header & Fast Inline Actions (B, I, U, S) on the next line */}
        <div className="border-t border-neutral-100 pt-1.5 mt-1">
          <div className="px-2 pt-0.5 pb-1 text-[10px] font-bold text-neutral-400 tracking-wider uppercase">
            Format
          </div>
          <div className="flex items-center space-x-1 px-1 pb-1">
            {/* Bold */}
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().toggleBold().run();
                onClose();
              }}
              className={`flex-1 h-7 rounded border flex items-center justify-center font-bold text-xs transition-colors cursor-pointer ${
                editor.isActive('bold')
                  ? 'border-[#185abd] bg-[#185abd] text-white shadow-2xs'
                  : 'border-neutral-200 hover:border-[#185abd] hover:bg-neutral-50 text-neutral-800'
              }`}
              title="Bold (Ctrl+B)"
            >
              <Bold size={13} strokeWidth={2.8} />
            </button>
            {/* Italic */}
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().toggleItalic().run();
                onClose();
              }}
              className={`flex-1 h-7 rounded border flex items-center justify-center text-xs transition-colors cursor-pointer ${
                editor.isActive('italic')
                  ? 'border-[#185abd] bg-[#185abd] text-white shadow-2xs'
                  : 'border-neutral-200 hover:border-[#185abd] hover:bg-neutral-50 text-neutral-800'
              }`}
              title="Italic (Ctrl+I)"
            >
              <Italic size={13} strokeWidth={2.8} />
            </button>
            {/* Underline */}
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().toggleUnderline().run();
                onClose();
              }}
              className={`flex-1 h-7 rounded border flex items-center justify-center text-xs transition-colors cursor-pointer ${
                editor.isActive('underline')
                  ? 'border-[#185abd] bg-[#185abd] text-white shadow-2xs'
                  : 'border-neutral-200 hover:border-[#185abd] hover:bg-neutral-50 text-neutral-800'
              }`}
              title="Underline (Ctrl+U)"
            >
              <UnderlineIcon size={13} strokeWidth={2.8} />
            </button>
            {/* Strike */}
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().toggleStrike().run();
                onClose();
              }}
              className={`flex-1 h-7 rounded border flex items-center justify-center text-xs transition-colors cursor-pointer ${
                editor.isActive('strike')
                  ? 'border-[#185abd] bg-[#185abd] text-white shadow-2xs'
                  : 'border-neutral-200 hover:border-[#185abd] hover:bg-neutral-50 text-neutral-800'
              }`}
              title="Strikethrough"
            >
              <Strikethrough size={13} strokeWidth={2.8} />
            </button>
          </div>
        </div>

        {/* CLEAR & RESET Header */}
        <div className="border-t border-neutral-100 pt-1.5 mt-1">
          {/* Link button to trigger Link popup */}
          <button
            onClick={() => {
              onClose();
              onOpenLinkModal?.();
            }}
            className="flex items-center space-x-2.5 w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
            title="Insert or Edit Hyperlink"
          >
            <Link2 size={14} className="text-[#185abd] group-hover:text-blue-700" />
            <span className="text-neutral-700 font-normal">Link</span>
          </button>

          <button
            onClick={handleClearFormatting}
            className="flex items-center space-x-2.5 w-full px-2 py-1.5 rounded hover:bg-neutral-100/80 transition-colors text-left group cursor-pointer"
          >
            <Eraser size={14} className="text-neutral-500 group-hover:text-neutral-800" />
            <span className="text-neutral-700">Clear All Formatting</span>
          </button>

          <button
            type="button"
            onClick={handleResetToEmpty}
            className={`flex items-center space-x-2.5 w-full px-2 py-1.5 rounded transition-colors text-left group cursor-pointer ${
              confirmReset ? 'bg-red-600 text-white hover:bg-red-700' : 'hover:bg-red-50 text-red-500'
            }`}
          >
            <Trash2 size={14} className={confirmReset ? 'text-white' : 'text-red-500'} />
            <span className={`font-normal ${confirmReset ? 'text-white font-semibold' : 'text-red-500'}`}>
              {confirmReset ? 'Confirm Clear All?' : 'Reset to Empty'}
            </span>
          </button>

          {/* Delete Block (Last in list on right side) */}
          <button
            onClick={handleDeleteBlock}
            className="flex items-center space-x-2.5 w-full px-2 py-1.5 rounded hover:bg-red-50 text-red-500 transition-colors text-left group cursor-pointer"
          >
            <Trash2 size={14} className="text-red-500" />
            <span className="font-normal text-red-500">Delete Block</span>
          </button>
        </div>
      </div>
      </div>
    </div>,
    document.body
  );
};
