import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Editor } from '@tiptap/react';
import { DocumentSettings } from '../../../types';
import { CopiedWordFormat } from '../../../utils/formatPainter';
import { cleanAllSpacing } from '../../../utils/spacingUtils';
import { RibbonIcon } from '../RibbonIcons';
import { useClickOutside } from '../ribbonTypes';

const FONTS = [
  { label: 'Calibri', value: 'Calibri, sans-serif' },
  { label: 'Aptos', value: 'Plus Jakarta Sans, sans-serif' },
  { label: 'Carlito', value: 'Carlito, sans-serif' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Lora', value: 'Lora, serif' },
  { label: 'Garamond', value: 'Garamond, "EB Garamond", serif' },
  { label: 'Inter', value: 'Inter, sans-serif' },
  { label: 'Roboto', value: 'Roboto, sans-serif' },
  { label: 'Open Sans', value: '"Open Sans", sans-serif' },
  { label: 'Montserrat', value: 'Montserrat, sans-serif' },
  { label: 'Playfair Display', value: '"Playfair Display", serif' },
  { label: 'Merriweather', value: 'Merriweather, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: '"Trebuchet MS", sans-serif' },
  { label: 'Tahoma', value: 'Tahoma, Geneva, sans-serif' },
  { label: 'Segoe UI', value: '"Segoe UI", Tahoma, Geneva, sans-serif' },
  { label: 'Courier New', value: '"Source Code Pro", "Courier New", monospace' },
  { label: 'Consolas', value: 'Consolas, "Source Code Pro", monospace' },
  { label: 'Comic Sans MS', value: '"Comic Sans MS", "Comic Sans", cursive' },
];

const FONT_SIZES = ['8', '9', '10', '11', '12', '14', '16', '18', '20', '22', '24', '26', '28', '36', '48', '72'];

const HIGHLIGHT_COLORS = [
  { name: 'Yellow', color: '#fef08a' },
  { name: 'Bright Green', color: '#86efac' },
  { name: 'Cyan', color: '#67e8f9' },
  { name: 'Pink', color: '#f472b6' },
  { name: 'Red', color: '#fca5a5' },
  { name: 'Orange', color: '#fdba74' },
  { name: 'Light Blue', color: '#93c5fd' },
  { name: 'Violet', color: '#d8b4fe' },
];

const TEXT_COLORS = [
  { name: 'Automatic', color: '#1f2937' },
  { name: 'Word Blue', color: '#185abd' },
  { name: 'Dark Blue', color: '#1e3a8a' },
  { name: 'Navy', color: '#0f172a' },
  { name: 'Emerald', color: '#16a34a' },
  { name: 'Ruby Red', color: '#dc2626' },
  { name: 'Amber', color: '#d97706' },
  { name: 'Purple', color: '#7c3aed' },
  { name: 'Slate Gray', color: '#64748b' },
  { name: 'Deep Teal', color: '#0f766e' },
];

export interface HomeTabProps {
  editor: Editor | null;
  settings: DocumentSettings;
  onUpdateSettings: (settings: Partial<DocumentSettings>) => void;
  isDarkUi: boolean;
  activeFormatPainter: CopiedWordFormat | null;
  onFormatPainterAction: (mode?: 'single' | 'persistent') => void;
  onOpenFindReplace: () => void;
}

export const HomeTab: React.FC<HomeTabProps> = ({
  editor,
  settings,
  onUpdateSettings,
  isDarkUi,
  activeFormatPainter,
  onFormatPainterAction,
  onOpenFindReplace,
}) => {
  const [copyPopupVisible, setCopyPopupVisible] = useState(false);
  const [cutPopupVisible, setCutPopupVisible] = useState(false);
  const [pastePopupVisible, setPastePopupVisible] = useState(false);
  const [painterPopupVisible, setPainterPopupVisible] = useState(false);

  const copyPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cutPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pastePopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const painterPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [fontSizeInputText, setFontSizeInputText] = useState<string>('');
  const [isFontSizeEditing, setIsFontSizeEditing] = useState<boolean>(false);
  const [showFontSizeDropdown, setShowFontSizeDropdown] = useState<boolean>(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);
  const [showLineHeightPicker, setShowLineHeightPicker] = useState(false);

  const fontSizeDropdownRef = useRef<HTMLDivElement>(null);
  const highlightPickerRef = useRef<HTMLDivElement>(null);
  const colorPickerRef = useRef<HTMLDivElement>(null);
  const lineHeightPickerRef = useRef<HTMLDivElement>(null);

  const dropdownRefs = useMemo(
    () => [fontSizeDropdownRef, highlightPickerRef, colorPickerRef, lineHeightPickerRef],
    []
  );

  const closeAllDropdowns = useCallback(() => {
    setShowFontSizeDropdown(false);
    setShowHighlightPicker(false);
    setShowColorPicker(false);
    setShowLineHeightPicker(false);
  }, []);

  useClickOutside(
    showFontSizeDropdown || showHighlightPicker || showColorPicker || showLineHeightPicker,
    dropdownRefs,
    closeAllDropdowns
  );

  useEffect(() => {
    return () => {
      if (copyPopupTimerRef.current) clearTimeout(copyPopupTimerRef.current);
      if (cutPopupTimerRef.current) clearTimeout(cutPopupTimerRef.current);
      if (pastePopupTimerRef.current) clearTimeout(pastePopupTimerRef.current);
      if (painterPopupTimerRef.current) clearTimeout(painterPopupTimerRef.current);
    };
  }, []);

  const triggerCopyPopup = useCallback(() => {
    setCopyPopupVisible(true);
    if (copyPopupTimerRef.current) clearTimeout(copyPopupTimerRef.current);
    copyPopupTimerRef.current = setTimeout(() => setCopyPopupVisible(false), 3000);
  }, []);

  const triggerCutPopup = useCallback(() => {
    setCutPopupVisible(true);
    if (cutPopupTimerRef.current) clearTimeout(cutPopupTimerRef.current);
    cutPopupTimerRef.current = setTimeout(() => setCutPopupVisible(false), 3000);
  }, []);

  const triggerPastePopup = useCallback(() => {
    setPastePopupVisible(true);
    if (pastePopupTimerRef.current) clearTimeout(pastePopupTimerRef.current);
    pastePopupTimerRef.current = setTimeout(() => setPastePopupVisible(false), 3000);
  }, []);

  const triggerPainterPopup = useCallback(() => {
    setPainterPopupVisible(true);
    if (painterPopupTimerRef.current) clearTimeout(painterPopupTimerRef.current);
    painterPopupTimerRef.current = setTimeout(() => setPainterPopupVisible(false), 3000);
  }, []);

  const handleIncreaseIndent = useCallback(() => {
    if (!editor) return;
    if (editor.isActive('taskList') && editor.can().sinkListItem('taskItem')) {
      editor.chain().focus().sinkListItem('taskItem').run();
      return;
    }
    if ((editor.isActive('bulletList') || editor.isActive('orderedList')) && editor.can().sinkListItem('listItem')) {
      editor.chain().focus().sinkListItem('listItem').run();
      return;
    }
    editor.chain().focus().increaseParagraphIndent().run();
  }, [editor]);

  const handleDecreaseIndent = useCallback(() => {
    if (!editor) return;
    if (editor.isActive('taskList') && editor.can().liftListItem('taskItem')) {
      editor.chain().focus().liftListItem('taskItem').run();
      return;
    }
    if ((editor.isActive('bulletList') || editor.isActive('orderedList')) && editor.can().liftListItem('listItem')) {
      editor.chain().focus().liftListItem('listItem').run();
      return;
    }
    editor.chain().focus().decreaseParagraphIndent().run();
  }, [editor]);

  const currentFontSize =
    editor?.getAttributes('textStyle')?.fontSize?.replace(/px|pt/gi, '') || '11';
  const currentFontFamily = editor?.getAttributes('textStyle')?.fontFamily || 'Calibri, sans-serif';

  const commitFontSize = useCallback(
    (val: string) => {
      const cleanVal = val.trim().replace(/px|pt/gi, '');
      const num = parseFloat(cleanVal);
      if (!isNaN(num) && num > 0 && num <= 500) {
        editor?.chain().focus().setFontSize(`${num}px`).run();
        setFontSizeInputText(String(num));
      } else {
        setFontSizeInputText(currentFontSize);
      }
      setIsFontSizeEditing(false);
      setShowFontSizeDropdown(false);
    },
    [editor, currentFontSize]
  );

  return (
    <>
      {/* Clipboard Group (2x2 Matrix: Line 1 = Paste, Cut; Line 2 = Painter, Copy) */}
      <div className="flex flex-col justify-between pr-2.5 border-r border-[#dad9d8] relative">
        <div className="flex flex-col space-y-1 relative py-0.5">
          {/* Line 1: Paste & Cut */}
          <div className="flex items-center space-x-1">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  triggerPastePopup();
                  if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
                    navigator.clipboard
                      .readText()
                      .then((clipText) => {
                        if (clipText && editor) {
                          editor.commands.insertContent(clipText);
                        }
                      })
                      .catch(() => {});
                  }
                }}
                title="Paste (Ctrl+V) — Click or press Ctrl+V"
                className="w-7 h-[25px] rounded hover:bg-white hover:shadow-xs transition-all text-neutral-700 hover:text-neutral-900 cursor-pointer flex items-center justify-center border border-transparent"
              >
                <RibbonIcon name="clipboard-paste" size={16} className="text-[#185abd]" />
              </button>

              {pastePopupVisible && (
                <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 z-50 whitespace-nowrap bg-blue-600 text-white text-[11px] font-medium px-2.5 py-1 rounded shadow-lg flex items-center gap-1.5 animate-in fade-in zoom-in-95 duration-150 pointer-events-none">
                  <RibbonIcon name="keyboard" size={13} />
                  <span>You can use CTRL + V buttons</span>
                  <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-blue-600" />
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (editor) {
                    const { from, to, empty } = editor.state.selection;
                    if (!empty) {
                      const text = editor.state.doc.textBetween(from, to, '\n');
                      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                        navigator.clipboard
                          .writeText(text)
                          .then(() => {
                            editor.chain().focus().deleteSelection().run();
                          })
                          .catch(() => {
                            document.execCommand('cut');
                          });
                      } else {
                        document.execCommand('cut');
                      }
                    } else {
                      document.execCommand('cut');
                    }
                  }
                  triggerCutPopup();
                }}
                title="Cut (Ctrl+X)"
                className="h-[25px] px-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer flex items-center space-x-1 border border-transparent min-w-[48px]"
              >
                <RibbonIcon name="scissors" size={12} className="text-neutral-600" />
                <span className="text-[10px]">Cut</span>
              </button>

              {cutPopupVisible && (
                <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 z-50 whitespace-nowrap bg-amber-600 text-white text-[11px] font-medium px-2.5 py-1 rounded shadow-lg flex items-center gap-1.5 animate-in fade-in zoom-in-95 duration-150 pointer-events-none">
                  <RibbonIcon name="scissors" size={13} />
                  <span>Transferred to clipboard</span>
                  <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-amber-600" />
                </div>
              )}
            </div>
          </div>

          {/* Line 2: Painter & Copy */}
          <div className="flex items-center space-x-1">
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  const isDoubleClick = e.detail === 2;
                  if (!activeFormatPainter) {
                    triggerPainterPopup();
                  }
                  onFormatPainterAction(isDoubleClick ? 'persistent' : 'single');
                }}
                title={
                  activeFormatPainter
                    ? `Format Painter Active (${activeFormatPainter.mode}) — Click or select text to apply format, or click here / Esc to cancel`
                    : 'Format Painter — Click to copy format for 1 use; Double-click for persistent multi-use. Copies character & paragraph styles safely without touching clipboard!'
                }
                className={`w-7 h-[25px] rounded cursor-pointer flex items-center justify-center border transition-all ${
                  activeFormatPainter
                    ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd] shadow-xs ring-1 ring-[#185abd]'
                    : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
                }`}
              >
                <RibbonIcon
                  name="paintbrush"
                  size={13}
                  className={activeFormatPainter ? 'text-[#185abd] animate-pulse' : 'text-amber-600'}
                />
              </button>

              {painterPopupVisible && activeFormatPainter && (
                <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 z-50 whitespace-nowrap bg-indigo-600 text-white text-[11px] font-medium px-2.5 py-1 rounded shadow-lg flex items-center gap-1.5 animate-in fade-in zoom-in-95 duration-150 pointer-events-none">
                  <RibbonIcon name="sparkles" size={13} />
                  <span>Format copied in memory ({activeFormatPainter.mode})</span>
                  <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-indigo-600" />
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (editor) {
                    const { from, to, empty } = editor.state.selection;
                    let text = '';
                    if (!empty) {
                      text = editor.state.doc.textBetween(from, to, '\n');
                    } else {
                      text = editor.state.selection.$from.parent.textContent;
                    }
                    if (text && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                      navigator.clipboard.writeText(text).catch(() => {
                        document.execCommand('copy');
                      });
                    } else {
                      document.execCommand('copy');
                    }
                  }
                  triggerCopyPopup();
                }}
                title="Copy (Ctrl+C)"
                className="h-[25px] px-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer flex items-center space-x-1 border border-transparent min-w-[48px]"
              >
                <RibbonIcon name="copy" size={12} className="text-neutral-600" />
                <span className="text-[10px]">Copy</span>
              </button>

              {copyPopupVisible && (
                <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 z-50 whitespace-nowrap bg-emerald-600 text-white text-[11px] font-medium px-2.5 py-1 rounded shadow-lg flex items-center gap-1.5 animate-in fade-in zoom-in-95 duration-150 pointer-events-none">
                  <RibbonIcon name="check" size={13} strokeWidth={3} />
                  <span>Selected area Copyed</span>
                  <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-emerald-600" />
                </div>
              )}
            </div>
          </div>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Clipboard</span>
      </div>

      {/* Font Group */}
      <div className="flex flex-col justify-between px-2.5 border-r border-[#dad9d8]">
        <div className="flex flex-col space-y-1">
          <div className="flex items-start space-x-1">
            <select
              value={currentFontFamily}
              onChange={(e) => editor?.chain().focus().setFontFamily(e.target.value).run()}
              className="h-6 text-xs bg-white border border-[#c8c6c4] hover:border-neutral-400 rounded px-1.5 focus:outline-none focus:ring-1 focus:ring-[#185abd] w-32 truncate"
            >
              {FONTS.map((f) => (
                <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                  {f.label}
                </option>
              ))}
            </select>

            <div className="relative flex items-center" ref={fontSizeDropdownRef}>
              <input
                type="text"
                value={isFontSizeEditing ? fontSizeInputText : currentFontSize}
                onChange={(e) => setFontSizeInputText(e.target.value)}
                onFocus={(e) => {
                  setIsFontSizeEditing(true);
                  setFontSizeInputText(currentFontSize);
                  e.target.select();
                }}
                onBlur={() => {
                  if (isFontSizeEditing) {
                    commitFontSize(fontSizeInputText);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitFontSize(fontSizeInputText);
                    (e.target as HTMLInputElement).blur();
                  } else if (e.key === 'Escape') {
                    setFontSizeInputText(currentFontSize);
                    setIsFontSizeEditing(false);
                    setShowFontSizeDropdown(false);
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                title="Font Size — Click to type custom size (e.g. 19) and press Enter, or pick from dropdown"
                className="h-6 text-xs bg-white border border-r-0 border-[#c8c6c4] hover:border-neutral-400 rounded-l px-1 focus:outline-none focus:ring-1 focus:ring-[#185abd] w-9 text-center font-medium select-all"
              />
              <button
                type="button"
                onClick={() => setShowFontSizeDropdown(!showFontSizeDropdown)}
                title="Font Size Presets"
                className="h-6 px-1 bg-white border border-l-0 border-[#c8c6c4] hover:bg-neutral-100 hover:border-neutral-400 rounded-r flex items-center justify-center cursor-pointer text-neutral-600"
              >
                <RibbonIcon name="chevron-down" size={11} />
              </button>

              {showFontSizeDropdown && (
                <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded shadow-xl py-1 z-50 w-16 max-h-48 overflow-y-auto">
                  {FONT_SIZES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => commitFontSize(s)}
                      className={`w-full text-center px-2 py-0.5 text-xs hover:bg-blue-50 hover:text-[#185abd] cursor-pointer ${
                        currentFontSize === s ? 'bg-blue-100 font-bold text-[#185abd]' : 'text-neutral-700'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => {
                const next = Math.min(72, parseInt(currentFontSize, 10) + 2);
                editor?.chain().focus().setFontSize(`${next}px`).run();
              }}
              title="Increase Font Size (Ctrl+])"
              className="p-1 rounded border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 cursor-pointer font-bold text-xs"
            >
              A<sup>+</sup>
            </button>
            <button
              onClick={() => {
                const prev = Math.max(8, parseInt(currentFontSize, 10) - 2);
                editor?.chain().focus().setFontSize(`${prev}px`).run();
              }}
              title="Decrease Font Size (Ctrl+[)"
              className="p-1 rounded border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 cursor-pointer font-bold text-xs"
            >
              A<sup>-</sup>
            </button>

            <button
              onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}
              title="Clear All Formatting"
              className="p-1 rounded border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-600 cursor-pointer text-xs"
            >
              <RibbonIcon name="rotate-ccw" size={13} />
            </button>
          </div>

          <div className="flex items-start space-x-0.5">
            <button
              onClick={() => editor?.chain().focus().toggleBold().run()}
              title="Bold (Ctrl+B)"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('bold')
                  ? 'bg-[#185abd] border-[#185abd] text-white font-bold shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="bold" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              title="Italic (Ctrl+I)"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('italic')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="italic" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              title="Underline (Ctrl+U)"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('underline')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="underline" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().toggleStrike().run()}
              title="Strikethrough"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('strike')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="strikethrough" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().toggleSubscript().run()}
              title="Subscript"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('subscript')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="subscript" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().toggleSuperscript().run()}
              title="Superscript"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('superscript')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="superscript" size={14} />
            </button>

            <div className="w-px h-4 bg-neutral-300 mx-1" />

            {/* Text Highlight Color Dropdown */}
            <div className="relative" ref={highlightPickerRef}>
              <button
                onClick={() => setShowHighlightPicker(!showHighlightPicker)}
                title="Text Highlight Color"
                className={`p-1 rounded cursor-pointer flex items-center space-x-0.5 border transition-all ${
                  showHighlightPicker
                    ? 'bg-[#185abd] border-[#185abd] text-white'
                    : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700'
                }`}
              >
                <RibbonIcon
                  name="highlighter"
                  size={14}
                  className={showHighlightPicker ? 'text-white' : 'text-amber-500'}
                />
                <RibbonIcon name="chevron-down" size={9} />
              </button>

              {showHighlightPicker && (
                <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded-md shadow-2xl p-2.5 z-50 grid grid-cols-4 gap-2 w-44">
                  <div className="col-span-4 text-[10px] font-semibold text-neutral-500 uppercase tracking-wider pb-1 border-b border-neutral-100 mb-1">
                    Highlight Color
                  </div>
                  {HIGHLIGHT_COLORS.map((h) => (
                    <button
                      key={h.name}
                      onClick={() => {
                        editor?.chain().focus().toggleHighlight({ color: h.color }).run();
                        setShowHighlightPicker(false);
                      }}
                      title={h.name}
                      style={{ backgroundColor: h.color }}
                      className="w-7 h-7 rounded border border-neutral-300 hover:scale-110 transition-transform cursor-pointer shadow-2xs"
                    />
                  ))}
                  <button
                    onClick={() => {
                      editor?.chain().focus().unsetHighlight().run();
                      setShowHighlightPicker(false);
                    }}
                    className="col-span-4 text-xs text-neutral-700 hover:bg-neutral-100 py-1.5 rounded text-center border-t border-neutral-200 mt-1 font-medium cursor-pointer"
                  >
                    No Color
                  </button>
                </div>
              )}
            </div>

            {/* Font Color Dropdown */}
            <div className="relative" ref={colorPickerRef}>
              <button
                onClick={() => setShowColorPicker(!showColorPicker)}
                title="Font Color"
                className={`p-1 rounded cursor-pointer flex items-center space-x-0.5 border transition-all ${
                  showColorPicker
                    ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                    : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
                }`}
              >
                <div className="flex flex-col items-center">
                  <span className="font-bold text-xs leading-none">A</span>
                  <span className="w-3.5 h-0.5 bg-[#185abd] rounded-full mt-0.5" />
                </div>
                <RibbonIcon name="chevron-down" size={9} />
              </button>

              {showColorPicker && (
                <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded-md shadow-2xl p-3 z-50 w-52">
                  <div className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider pb-1 border-b border-neutral-100 mb-2">
                    Theme Colors
                  </div>
                  <div className="grid grid-cols-5 gap-2 mb-3">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c.name}
                        onClick={() => {
                          editor?.chain().focus().setColor(c.color).run();
                          setShowColorPicker(false);
                        }}
                        title={c.name}
                        style={{ backgroundColor: c.color }}
                        className="w-6 h-6 rounded-sm border border-neutral-300 hover:scale-110 transition-transform cursor-pointer shadow-2xs"
                      />
                    ))}
                  </div>
                  <div className="pt-2 border-t border-neutral-200">
                    <label className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider block mb-1.5">
                      Custom Color
                    </label>
                    <div className="flex items-start space-x-2">
                      <input
                        type="color"
                        onChange={(e) => {
                          editor?.chain().focus().setColor(e.target.value).run();
                          setShowColorPicker(false);
                        }}
                        className="w-8 h-8 rounded cursor-pointer border border-neutral-300 p-0.5"
                        title="Custom color picker"
                      />
                      <span className="text-xs text-neutral-600">Pick any color</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Font</span>
      </div>

      {/* Paragraph Group */}
      <div className="flex flex-col justify-between px-2.5 border-r border-[#dad9d8]">
        <div className="flex flex-col space-y-1">
          <div className="flex items-start space-x-0.5">
            <button
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              title="Bullets"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('bulletList')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="list" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              title="Numbering"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('orderedList')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="list-ordered" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().toggleTaskList().run()}
              title="Checklist / Task List"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('taskList')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="check-square" size={14} />
            </button>

            <div className="w-px h-4 bg-neutral-300 mx-0.5" />

            <button
              onClick={handleDecreaseIndent}
              title="Decrease Indent (Shift+Tab in lists, reduces paragraph margin)"
              className="p-1 rounded border border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:bg-neutral-100 cursor-pointer transition-all"
            >
              <RibbonIcon name="outdent" size={14} />
            </button>
            <button
              onClick={handleIncreaseIndent}
              title="Increase Indent (Tab in lists, indents paragraph margin)"
              className="p-1 rounded border border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:bg-neutral-100 cursor-pointer transition-all"
            >
              <RibbonIcon name="indent" size={14} />
            </button>

            <div className="w-px h-4 bg-neutral-300 mx-0.5" />

            <div className="relative" ref={lineHeightPickerRef}>
              <button
                onClick={() => setShowLineHeightPicker(!showLineHeightPicker)}
                title="Line and Paragraph Spacing"
                className={`p-1 rounded cursor-pointer flex items-center space-x-0.5 border transition-all ${
                  showLineHeightPicker
                    ? 'bg-[#185abd] border-[#185abd] text-white'
                    : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700'
                }`}
              >
                <span className="text-[11px] font-semibold">
                  {(() => {
                    const val =
                      editor?.getAttributes('paragraph')?.lineHeight ||
                      editor?.getAttributes('heading')?.lineHeight;
                    if (val === '0.5') return '0,5';
                    return val || '1.15';
                  })()}
                </span>
                <RibbonIcon name="chevron-down" size={9} />
              </button>

              {showLineHeightPicker && (
                <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded-md shadow-2xl py-1 z-50 w-36 text-xs select-none">
                  <div className="px-3 py-1 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider border-b border-neutral-100 mb-0.5">
                    Line Spacing
                  </div>
                  {[
                    { val: '0', label: '0' },
                    { val: '0.5', label: '0,5' },
                    { val: '1.0', label: '1.0' },
                    { val: '1.15', label: '1.15' },
                    { val: '1.5', label: '1.5' },
                    { val: '2.0', label: '2.0' },
                    { val: '2.5', label: '2.5' },
                    { val: '3', label: '3' },
                  ].map(({ val, label }) => {
                    const isCurrent =
                      editor?.getAttributes('paragraph')?.lineHeight === val ||
                      editor?.getAttributes('heading')?.lineHeight === val;
                    return (
                      <button
                        key={val}
                        onClick={() => {
                          editor?.chain().focus().setLineHeight(val).run();
                          setShowLineHeightPicker(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 hover:bg-blue-50 text-neutral-700 flex items-center justify-between cursor-pointer transition-colors ${
                          isCurrent ? 'bg-blue-50/80 font-bold text-[#185abd]' : ''
                        }`}
                      >
                        <span>{label}</span>
                        <span className="text-[10px] text-neutral-400">lines</span>
                      </button>
                    );
                  })}

                  <div className="border-t border-neutral-100 my-1" />

                  <button
                    onClick={() => {
                      if (editor) cleanAllSpacing(editor);
                      setShowLineHeightPicker(false);
                    }}
                    title="Clean all spacing (line, paragraph, and table spacing) to 'no spacing' in selected area"
                    className="w-full text-left px-3 py-1.5 hover:bg-amber-50 text-neutral-800 flex items-center justify-between cursor-pointer transition-colors group"
                  >
                    <span className="font-semibold text-amber-700">Clean</span>
                    <span className="text-[10px] text-neutral-400">lines</span>
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={() => onUpdateSettings({ showParagraphMarks: !settings.showParagraphMarks })}
              title="Show/Hide Paragraph Marks (¶)"
              className={`p-1 rounded cursor-pointer transition-all border ${
                settings.showParagraphMarks
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="pilcrow" size={14} />
            </button>
          </div>

          <div className="flex items-start space-x-0.5">
            <button
              onClick={() => editor?.chain().focus().setTextAlign('left').run()}
              title="Align Left (Ctrl+L)"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive({ textAlign: 'left' }) ||
                (!editor?.isActive({ textAlign: 'center' }) &&
                  !editor?.isActive({ textAlign: 'right' }) &&
                  !editor?.isActive({ textAlign: 'justify' }) &&
                  !editor?.isActive('heading') &&
                  editor?.isActive('paragraph'))
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="align-left" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().setTextAlign('center').run()}
              title="Center (Ctrl+E)"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive({ textAlign: 'center' })
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="align-center" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().setTextAlign('right').run()}
              title="Align Right (Ctrl+R)"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive({ textAlign: 'right' })
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="align-right" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
              title="Justify (Ctrl+J)"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive({ textAlign: 'justify' })
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="align-justify" size={14} />
            </button>

            <div className="w-px h-4 bg-neutral-300 mx-0.5" />

            <button
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
              title="Quote (Blockquote)"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('blockquote')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="quote" size={14} />
            </button>
            <button
              onClick={() => editor?.chain().focus().toggleCode().run()}
              title="Inline Code"
              className={`p-1 rounded cursor-pointer transition-all border ${
                editor?.isActive('code')
                  ? 'bg-[#185abd] border-[#185abd] text-white shadow-xs hover:bg-[#134896]'
                  : 'border-transparent hover:bg-white hover:border-[#185abd] text-neutral-700 active:border-[#185abd]'
              }`}
            >
              <RibbonIcon name="code" size={14} />
            </button>
          </div>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Paragraph</span>
      </div>

      {/* Styles Quick Gallery */}
      <div className="flex flex-col justify-between px-2.5 border-r border-[#dad9d8]">
        <div className="flex items-start space-x-1.5 overflow-x-auto py-0.5 max-w-[340px]">
          <button
            onClick={() => editor?.chain().focus().setParagraph().run()}
            className={`h-11 px-2.5 rounded border text-left flex flex-col justify-center transition-all cursor-pointer min-w-[62px] ${
              editor?.isActive('paragraph') && !editor?.isActive('heading')
                ? isDarkUi
                  ? 'border-[#0078d4] bg-[#0e3a64] ring-1 ring-[#0078d4] shadow-xs'
                  : 'border-[#185abd] bg-blue-50/80 ring-2 ring-[#185abd] shadow-xs'
                : isDarkUi
                ? 'border-[#404040] bg-[#282828] hover:border-[#0078d4] hover:bg-[#333333]'
                : 'border-neutral-200 bg-white hover:border-[#185abd] hover:bg-neutral-50'
            }`}
          >
            <span
              className={`text-xs leading-tight ${
                editor?.isActive('paragraph') && !editor?.isActive('heading')
                  ? isDarkUi
                    ? 'text-[#93c5fd] font-semibold'
                    : 'text-[#185abd] font-semibold'
                  : isDarkUi
                  ? 'text-neutral-200 font-normal'
                  : 'text-neutral-800 font-normal'
              }`}
            >
              AaBbCc
            </span>
            <span className={`text-[9px] ${isDarkUi ? 'text-neutral-400' : 'text-neutral-500'}`}>Normal (p)</span>
          </button>

          <button
            onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
            className={`h-11 px-2.5 rounded border text-left flex flex-col justify-center transition-all cursor-pointer min-w-[62px] ${
              editor?.isActive('heading', { level: 1 })
                ? isDarkUi
                  ? 'border-[#0078d4] bg-[#0e3a64] ring-1 ring-[#0078d4] shadow-xs'
                  : 'border-[#185abd] bg-blue-50/80 ring-2 ring-[#185abd] shadow-xs'
                : isDarkUi
                ? 'border-[#404040] bg-[#282828] hover:border-[#0078d4] hover:bg-[#333333]'
                : 'border-neutral-200 bg-white hover:border-[#185abd] hover:bg-neutral-50'
            }`}
          >
            <span className={`text-xs font-bold leading-tight ${isDarkUi ? 'text-[#60a5fa]' : 'text-[#185abd]'}`}>
              AaBbCc
            </span>
            <span className={`text-[9px] ${isDarkUi ? 'text-neutral-400' : 'text-neutral-500'}`}>Heading 1 (h1)</span>
          </button>

          <button
            onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
            className={`h-11 px-2.5 rounded border text-left flex flex-col justify-center transition-all cursor-pointer min-w-[62px] ${
              editor?.isActive('heading', { level: 2 })
                ? isDarkUi
                  ? 'border-[#0078d4] bg-[#0e3a64] ring-1 ring-[#0078d4] shadow-xs'
                  : 'border-[#185abd] bg-blue-50/80 ring-2 ring-[#185abd] shadow-xs'
                : isDarkUi
                ? 'border-[#404040] bg-[#282828] hover:border-[#0078d4] hover:bg-[#333333]'
                : 'border-neutral-200 bg-white hover:border-[#185abd] hover:bg-neutral-50'
            }`}
          >
            <span className={`text-xs font-semibold leading-tight ${isDarkUi ? 'text-[#93c5fd]' : 'text-[#2b579a]'}`}>
              AaBbCc
            </span>
            <span className={`text-[9px] ${isDarkUi ? 'text-neutral-400' : 'text-neutral-500'}`}>Heading 2 (h2)</span>
          </button>

          <button
            onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
            className={`h-11 px-2.5 rounded border text-left flex flex-col justify-center transition-all cursor-pointer min-w-[62px] ${
              editor?.isActive('heading', { level: 3 })
                ? isDarkUi
                  ? 'border-[#0078d4] bg-[#0e3a64] ring-1 ring-[#0078d4] shadow-xs'
                  : 'border-[#185abd] bg-blue-50/80 ring-2 ring-[#185abd] shadow-xs'
                : isDarkUi
                ? 'border-[#404040] bg-[#282828] hover:border-[#0078d4] hover:bg-[#333333]'
                : 'border-neutral-200 bg-white hover:border-[#185abd] hover:bg-neutral-50'
            }`}
          >
            <span className={`text-xs font-semibold leading-tight ${isDarkUi ? 'text-[#bfdbfe]' : 'text-[#3b82f6]'}`}>
              AaBbCc
            </span>
            <span className={`text-[9px] ${isDarkUi ? 'text-neutral-400' : 'text-neutral-500'}`}>Heading 3 (h3)</span>
          </button>

          <button
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            className={`h-11 px-2.5 rounded border text-left flex flex-col justify-center transition-all cursor-pointer min-w-[62px] ${
              editor?.isActive('blockquote')
                ? isDarkUi
                  ? 'border-[#0078d4] bg-[#0e3a64] ring-1 ring-[#0078d4] shadow-xs'
                  : 'border-[#185abd] bg-blue-50/80 ring-2 ring-[#185abd] shadow-xs'
                : isDarkUi
                ? 'border-[#404040] bg-[#282828] hover:border-[#0078d4] hover:bg-[#333333]'
                : 'border-neutral-200 bg-white hover:border-[#185abd] hover:bg-neutral-50'
            }`}
          >
            <span className={`text-xs italic leading-tight ${isDarkUi ? 'text-neutral-300' : 'text-neutral-600'}`}>
              "AaBb"
            </span>
            <span className={`text-[9px] ${isDarkUi ? 'text-neutral-400' : 'text-neutral-500'}`}>Quote</span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Styles</span>
      </div>

      {/* Editing Group */}
      <div className="flex flex-col justify-between pl-2.5">
        <div className="flex flex-col space-y-1">
          <div className="flex items-center space-x-1">
            <button
              onClick={onOpenFindReplace}
              title="Find (Ctrl+F)"
              className="flex items-center space-x-1 px-2 py-0.5 rounded border border-transparent hover:border-[#185abd] hover:bg-white text-neutral-700 cursor-pointer text-xs transition-all"
            >
              <RibbonIcon name="search" size={13} className="text-[#185abd]" />
              <span className="text-[11px] font-medium">Find</span>
            </button>
            <button
              onClick={onOpenFindReplace}
              title="Replace (Ctrl+H)"
              className="flex items-center space-x-1 px-2 py-0.5 rounded border border-transparent hover:border-[#185abd] hover:bg-white text-neutral-700 cursor-pointer text-xs transition-all"
            >
              <RibbonIcon name="replace" size={13} className="text-[#185abd]" />
              <span className="text-[11px] font-medium">Replace</span>
            </button>
          </div>

          <button
            onClick={() => editor?.chain().focus().selectAll().run()}
            title="Select All (Ctrl+A)"
            className="flex items-center space-x-1.5 px-2 py-0.5 rounded border border-transparent hover:border-[#185abd] hover:bg-white text-neutral-700 cursor-pointer text-xs transition-all"
          >
            <span className="font-mono text-xs font-bold text-neutral-500">⬚</span>
            <span className="text-[11px]">Select All</span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Editing</span>
      </div>
    </>
  );
};

export default HomeTab;
