import React, { useState, useRef, useMemo, useCallback } from 'react';
import { Editor } from '@tiptap/react';
import { DocumentSettings } from '../../../types';
import { RibbonIcon } from '../RibbonIcons';
import { useClickOutside } from '../ribbonTypes';

export interface InsertTabProps {
  editor: Editor | null;
  settings: DocumentSettings;
  onUpdateSettings: (settings: Partial<DocumentSettings>) => void;
  showSymbolsPicker: boolean;
  onOpenImageModal: () => void;
  onOpenAiImageModal: () => void;
  onOpenChartModal: () => void;
  onOpenSymbolsPicker: () => void;
  onOpenLinkModal: () => void;
  onCaptureScreenSnapshot: (mode?: 'device' | 'document') => void;
}

export const InsertTab: React.FC<InsertTabProps> = ({
  editor,
  settings,
  onUpdateSettings,
  showSymbolsPicker,
  onOpenImageModal,
  onOpenAiImageModal,
  onOpenChartModal,
  onOpenSymbolsPicker,
  onOpenLinkModal,
  onCaptureScreenSnapshot,
}) => {
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [tableHoverRows, setTableHoverRows] = useState(3);
  const [tableHoverCols, setTableHoverCols] = useState(3);
  const [showScreenshotMenu, setShowScreenshotMenu] = useState(false);

  const tablePickerRef = useRef<HTMLDivElement>(null);
  const screenshotMenuRef = useRef<HTMLDivElement>(null);
  const dropdownRefs = useMemo(() => [tablePickerRef, screenshotMenuRef], []);

  const closeAll = useCallback(() => {
    setShowTablePicker(false);
    setShowScreenshotMenu(false);
  }, []);

  useClickOutside(showTablePicker || showScreenshotMenu, dropdownRefs, closeAll);

  const handleInsertTable = (rows: number, cols: number) => {
    if (!editor) return;
    editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
    setShowTablePicker(false);
  };

  return (
    <>
      {/* Pages Group (Page Break, Blank Page, Line, Divider) */}
      <div className="flex flex-col justify-between pr-1.5 border-r border-[#dad9d8]">
        <div className="flex items-start space-x-1">
          <button
            onClick={() => {
              if (!editor) return;
              editor.chain().focus().insertContent('<hr class="word-page-break" /><p></p>').run();
            }}
            title="Insert Page Break (Ctrl+Enter)"
            className="flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer transition-all group"
          >
            <RibbonIcon name="split-square-vertical" size={20} className="text-[#185abd] mb-1 group-hover:scale-105 transition-transform" />
            <span className="text-[11px] font-medium leading-tight text-center">
              Page<br />Break
            </span>
          </button>

          <button
            onClick={() => {
              if (!editor) return;
              editor
                .chain()
                .focus()
                .insertContent('<hr class="word-page-break" /><p></p><hr class="word-page-break" /><p></p>')
                .run();
            }}
            title="Insert a blank page into the document"
            className="flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer transition-all group"
          >
            <RibbonIcon name="file-plus-2" size={20} className="text-[#3b5998] mb-1 group-hover:scale-105 transition-transform" />
            <span className="text-[11px] font-medium leading-tight text-center">
              Blank<br />Page
            </span>
          </button>

          <button
            onClick={() => {
              if (!editor) return;
              editor.chain().focus().insertContent('<hr class="word-solid-line" /><p></p>').run();
            }}
            title="Insert Crisp Solid Horizontal Line"
            className="flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer transition-all group"
          >
            <div className="w-5 h-5 flex items-center justify-center mb-1 group-hover:scale-105 transition-transform">
              <div className="w-4.5 h-[2px] bg-neutral-900 rounded-xs shadow-2xs" />
            </div>
            <span className="text-[11px] font-medium leading-tight text-center">Line</span>
          </button>

          <button
            onClick={() => {
              if (!editor) return;
              editor.chain().focus().insertContent('<hr class="word-divider" /><p></p>').run();
            }}
            title="Insert Subtle Divider Line"
            className="flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer transition-all group"
          >
            <div className="w-5 h-5 flex items-center justify-center mb-1 group-hover:scale-105 transition-transform">
              <div className="w-4.5 h-[1.5px] bg-[#94a3b8] rounded-xs" />
            </div>
            <span className="text-[11px] font-medium leading-tight text-center">Divider</span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Pages &amp; Lines</span>
      </div>

      {/* Tables Group */}
      <div className="flex flex-col justify-between px-1.5 border-r border-[#dad9d8]">
        <div className="relative" ref={tablePickerRef}>
          <button
            onClick={() => setShowTablePicker(!showTablePicker)}
            className={`flex flex-col items-center justify-start px-2.5 py-1.5 rounded cursor-pointer transition-all border ${
              showTablePicker
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon name="table" size={20} className="text-[#185abd] mb-1" />
            <span className="text-[11px] font-medium flex items-center">
              Table <RibbonIcon name="chevron-down" size={10} className="ml-1" />
            </span>
          </button>

          {showTablePicker && (
            <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded-md shadow-2xl p-3.5 z-50 w-60">
              <div className="text-xs font-semibold text-neutral-700 mb-2 flex items-center justify-between">
                <span>Insert Table</span>
                <span className="font-mono text-[#185abd] bg-blue-50 px-1.5 py-0.5 rounded text-[11px]">
                  {tableHoverCols} &times; {tableHoverRows}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1 bg-neutral-50 p-2.5 rounded border border-neutral-200">
                {Array.from({ length: 36 }).map((_, i) => {
                  const r = Math.floor(i / 6) + 1;
                  const c = (i % 6) + 1;
                  const isHovered = r <= tableHoverRows && c <= tableHoverCols;
                  return (
                    <div
                      key={i}
                      onMouseEnter={() => {
                        setTableHoverRows(r);
                        setTableHoverCols(c);
                      }}
                      onClick={() => handleInsertTable(tableHoverRows, tableHoverCols)}
                      className={`w-5 h-5 rounded-xs border cursor-pointer transition-colors ${
                        isHovered ? 'bg-blue-300 border-[#185abd]' : 'bg-white border-neutral-300'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="mt-2 text-[10px] text-neutral-500 text-center">
                Hover grid to size &bull; Click to create table
              </div>
            </div>
          )}
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Tables</span>
      </div>

      {/* Illustrations / Media Group */}
      <div className="flex flex-col justify-between px-1.5 border-r border-[#dad9d8]">
        <div className="flex items-start space-x-1">
          <button
            onClick={onOpenImageModal}
            title="Insert picture from file or URL"
            className="flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer group"
          >
            <RibbonIcon name="image" size={20} className="text-[#0e705b] mb-1 group-hover:scale-105 transition-transform" />
            <span className="text-[11px] font-medium leading-tight">Pictures</span>
          </button>

          <button
            onClick={onOpenAiImageModal}
            title="Generate AI Image with Gemini or AI Demo Studio"
            className="flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer group"
          >
            <RibbonIcon name="sparkles" size={20} className="text-[#9333ea] mb-1 group-hover:scale-105 transition-transform" />
            <span className="text-[11px] font-medium leading-tight text-center">
              AI<br />Image
            </span>
          </button>

          <button
            onClick={onOpenChartModal}
            title="Insert Chart — Generate Bar, Column, Line, or Pie chart from table values and insert as WebP image"
            className="flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer group"
          >
            <RibbonIcon name="bar-chart-3" size={20} className="text-[#2563eb] mb-1 group-hover:scale-105 transition-transform" />
            <span className="text-[11px] font-medium leading-tight text-center">Chart</span>
          </button>

          <div className="relative" ref={screenshotMenuRef}>
            <button
              onClick={() => setShowScreenshotMenu(!showScreenshotMenu)}
              title="Screenshot — Capture any place on your screen, web browser tab, photo, or document"
              className={`flex flex-col items-center justify-start px-2 py-1.5 rounded cursor-pointer transition-all border ${
                showScreenshotMenu
                  ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                  : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
              }`}
            >
              <RibbonIcon name="camera" size={20} className="text-[#059669] mb-1 group-hover:scale-105 transition-transform" />
              <span className="text-[11px] font-medium leading-tight text-center flex items-center">
                Screen<br />shot <RibbonIcon name="chevron-down" size={10} className="ml-0.5 text-neutral-500" />
              </span>
            </button>

            {showScreenshotMenu && (
              <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded-lg shadow-2xl p-1.5 z-50 w-64 text-xs animate-in fade-in slide-in-from-top-1">
                <div className="px-2 py-1 text-[10px] font-bold text-neutral-500 border-b border-neutral-100 uppercase tracking-wider mb-1">
                  Screen &amp; Window Clipping
                </div>
                <button
                  onClick={() => {
                    setShowScreenshotMenu(false);
                    onCaptureScreenSnapshot('device');
                  }}
                  className="w-full text-left px-2.5 py-2 hover:bg-blue-50 text-neutral-800 rounded flex items-start gap-2.5 cursor-pointer transition-colors group"
                >
                  <RibbonIcon name="monitor" size={16} className="text-[#185abd] mt-0.5" />
                  <div>
                    <div className="font-semibold text-xs group-hover:text-[#185abd]">Device Screen / Browser Tab</div>
                    <div className="text-[10px] text-neutral-500">Capture any tab, external window, or photo</div>
                  </div>
                </button>
                <button
                  onClick={() => {
                    setShowScreenshotMenu(false);
                    onCaptureScreenSnapshot('document');
                  }}
                  className="w-full text-left px-2.5 py-2 hover:bg-emerald-50 text-neutral-800 rounded flex items-start gap-2.5 cursor-pointer transition-colors group mt-0.5"
                >
                  <RibbonIcon name="file-text" size={16} className="text-[#059669] mt-0.5" />
                  <div>
                    <div className="font-semibold text-xs group-hover:text-[#059669]">Document Page Snapshot</div>
                    <div className="text-[10px] text-neutral-500">Snip the current active document sheet</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => onUpdateSettings({ showImageWizardPane: !settings.showImageWizardPane })}
            title="Image Wizard — Open/Close Image Wizard Right Toolbar"
            className={`flex flex-col items-center justify-start px-2 py-1.5 rounded cursor-pointer transition-all border ${
              settings.showImageWizardPane
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd] font-semibold'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon
              name="wand-2"
              size={20}
              className={`mb-1 group-hover:scale-105 transition-transform ${
                settings.showImageWizardPane ? 'text-[#185abd]' : 'text-[#059669]'
              }`}
            />
            <span className="text-[11px] font-medium leading-tight text-center">
              Image<br />Wizard
            </span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Illustrations</span>
      </div>

      {/* Add-ins & Input Group */}
      <div className="flex flex-col justify-between px-1.5 border-r border-[#dad9d8]">
        <div className="flex items-start space-x-1">
          <button
            onClick={() => {
              const now = new Date().toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });
              editor?.chain().focus().insertContent(` <strong>${now}</strong> `).run();
            }}
            title="Insert Current Date and Time"
            className="flex flex-col items-center justify-start px-2 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer group"
          >
            <RibbonIcon name="calendar" size={20} className="text-[#2563eb] mb-1 group-hover:scale-105 transition-transform" />
            <span className="text-[11px] font-medium leading-tight text-center">
              Date &amp;<br />Time
            </span>
          </button>

          <button
            onClick={onOpenSymbolsPicker}
            title="Insert Special Symbol or Character"
            className={`flex flex-col items-center justify-start px-2.5 py-1.5 rounded cursor-pointer transition-all border ${
              showSymbolsPicker
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon name="smile" size={20} className="text-[#6366f1] mb-1" />
            <span className="text-[11px] font-medium leading-tight">Symbols</span>
          </button>

          <button
            onClick={() => onUpdateSettings({ showQuickBlocksPane: !settings.showQuickBlocksPane })}
            title="Quick Blocks — Open/Close Quick Blocks Right Toolbar"
            className={`flex flex-col items-center justify-start px-2 py-1.5 rounded cursor-pointer transition-all border ${
              settings.showQuickBlocksPane
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd] font-semibold'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon
              name="layout-grid"
              size={20}
              className={`mb-1 group-hover:scale-105 transition-transform ${
                settings.showQuickBlocksPane ? 'text-[#185abd]' : 'text-[#b45309]'
              }`}
            />
            <span className="text-[11px] font-medium leading-tight text-center">
              Quick<br />Blocks
            </span>
          </button>

          <button
            onClick={() => onUpdateSettings({ showVoiceCommandPane: !settings.showVoiceCommandPane })}
            title="Voice Command — Open/Close Voice Command Right Toolbar"
            className={`flex flex-col items-center justify-start px-2 py-1.5 rounded cursor-pointer transition-all border ${
              settings.showVoiceCommandPane
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd] font-semibold'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon
              name="mic"
              size={20}
              className={`mb-1 transition-transform group-hover:scale-105 ${
                settings.showVoiceCommandPane ? 'text-[#185abd]' : 'text-[#be123c]'
              }`}
            />
            <span className="text-[11px] font-medium leading-tight">Command</span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Add-ins &amp; Input</span>
      </div>

      {/* Links Group */}
      <div className="flex flex-col justify-between px-1.5 border-r border-[#dad9d8]">
        <div className="flex items-center space-x-1">
          <button
            onClick={onOpenLinkModal}
            title="Insert Hyperlink (Auto-detects URL or email from clipboard)"
            className="flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer"
          >
            <RibbonIcon name="link" size={20} className="text-[#185abd] mb-1" />
            <span className="text-[11px] font-medium">Link</span>
          </button>
          <button
            onClick={() => onUpdateSettings({ showHyperLinkPane: !settings.showHyperLinkPane })}
            title={`Hyperlink Right Toolbar (Current: ${settings.hyperLinkMode === 'edit' ? 'Edit mode' : 'Navigate mode'} - Set URL, open in new tab target="_blank", navigate/edit)`}
            className={`relative flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs cursor-pointer transition-colors ${
              settings.showHyperLinkPane ? 'bg-blue-100/70 text-[#185abd] shadow-xs' : 'text-neutral-700'
            }`}
          >
            <div className="relative">
              <RibbonIcon
                name="link-2"
                size={20}
                className={settings.showHyperLinkPane ? 'text-[#185abd] mb-1 rotate-45' : 'text-indigo-600 mb-1 rotate-45'}
              />
              <span
                className={`absolute -top-0.5 -right-1 w-2 h-2 rounded-full border border-white ${
                  settings.hyperLinkMode === 'edit' ? 'bg-emerald-500' : 'bg-blue-500'
                }`}
              />
            </div>
            <span className="text-[11px] font-medium">Hyperlink</span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Links</span>
      </div>

      {/* Code Block Group */}
      <div className="flex flex-col justify-between pl-1.5 pr-2">
        <button
          onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
          title="Insert Code Block"
          className="flex flex-col items-center justify-start px-2.5 py-1.5 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer"
        >
          <RibbonIcon name="code" size={20} className="text-[#185abd] mb-1" />
          <span className="text-[11px] font-medium">Code</span>
        </button>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Code Block</span>
      </div>
    </>
  );
};

export default InsertTab;
