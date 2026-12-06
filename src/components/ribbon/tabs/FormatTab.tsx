import React from 'react';
import { Editor } from '@tiptap/react';
import { DocumentSettings } from '../../../types';
import { CopiedWordFormat, describeFormat } from '../../../utils/formatPainter';
import { cleanAllSpacing } from '../../../utils/spacingUtils';
import { RibbonIcon } from '../RibbonIcons';

export interface FormatTabProps {
  editor: Editor | null;
  settings: DocumentSettings;
  onUpdateSettings: (settings: Partial<DocumentSettings>) => void;
  isDarkUi: boolean;
  isSepiaUi: boolean;
  activeFormatPainter: CopiedWordFormat | null;
  onFormatPainterAction: (mode?: 'single' | 'persistent') => void;
  onPasteFormatAction: () => void;
}

export const FormatTab: React.FC<FormatTabProps> = ({
  editor,
  settings,
  onUpdateSettings,
  isDarkUi,
  isSepiaUi,
  activeFormatPainter,
  onFormatPainterAction,
  onPasteFormatAction,
}) => {
  return (
    <div className="flex items-start space-x-0 w-full select-none pt-0.5">
      {/* GROUP 1: Ultimate Formatter */}
      <div className="flex items-start pr-1.5">
        <button
          onClick={() => onUpdateSettings({ showFormatterPane: !settings.showFormatterPane })}
          title="Ultimate Formatter — Open/Close Ultimate Formatter Right Sidebar"
          className={`flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border cursor-pointer min-w-[66px] transition-all ${
            settings.showFormatterPane
              ? isDarkUi
                ? 'bg-[#1e3a5f] border-[#0078d4] text-[#60a5fa] shadow-xs'
                : isSepiaUi
                ? 'bg-[#ece3d0] border-[#7c4a1e] text-[#7c4a1e] shadow-xs'
                : 'bg-blue-100 border-[#185abd] text-[#185abd] shadow-xs'
              : isDarkUi
              ? 'border-transparent hover:bg-white/10 text-neutral-300'
              : isSepiaUi
              ? 'border-transparent hover:bg-[#ece3d0] text-[#4a3525]'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="wand-2"
            size={22}
            className={`mb-1 ${
              settings.showFormatterPane
                ? isDarkUi
                  ? 'text-[#60a5fa]'
                  : isSepiaUi
                  ? 'text-[#7c4a1e]'
                  : 'text-[#185abd]'
                : isDarkUi
                ? 'text-neutral-300'
                : isSepiaUi
                ? 'text-[#7c4a1e]'
                : 'text-[#185abd]'
            }`}
          />
          <span
            className={`text-[10px] font-semibold leading-tight text-center ${
              isDarkUi ? 'text-neutral-200' : isSepiaUi ? 'text-[#4a3525]' : 'text-neutral-800'
            }`}
          >
            Ultimate<br />Formatter
          </span>
        </button>
      </div>

      <div className="h-12 w-px bg-[#dad9d8] mr-1.5 shrink-0 self-start mt-0.5" />

      {/* GROUP 2: Format Painter & Paste Format */}
      <div className="flex items-start space-x-1 pr-1.5">
        <button
          onClick={(e) => {
            const isDoubleClick = e.detail === 2;
            onFormatPainterAction(isDoubleClick ? 'persistent' : 'single');
          }}
          title={
            activeFormatPainter
              ? `Format Painter Active (${activeFormatPainter.mode}) — Click or select text to apply, or click here / Esc to cancel`
              : 'Format Painter — Click to copy format for 1 use; Double-click for persistent multi-use. Copies character & paragraph styles safely in memory without clipboard!'
          }
          className={`flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border cursor-pointer min-w-[58px] transition-all ${
            activeFormatPainter
              ? 'bg-amber-100 border-amber-400 text-amber-900 shadow-xs ring-1 ring-amber-400'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="paintbrush"
            size={22}
            className={`text-[#ea580c] mb-1 ${activeFormatPainter ? 'animate-bounce' : ''}`}
          />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-800">
            Format<br />Painter
          </span>
        </button>

        <button
          onClick={onPasteFormatAction}
          title={
            activeFormatPainter
              ? `Paste Format — Apply ${describeFormat(activeFormatPainter)} to selection`
              : 'Paste Format (Apply formatting to current selection)'
          }
          className="flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 cursor-pointer min-w-[58px] transition-all"
        >
          <RibbonIcon name="clipboard-paste" size={22} className="text-[#c2410c] mb-1" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-800">
            Paste<br />Format
          </span>
        </button>
      </div>

      <div className="h-12 w-px bg-[#dad9d8] mr-1.5 shrink-0 self-start mt-0.5" />

      {/* GROUP 3: Clear Formatting & Spacing */}
      <div className="flex items-start space-x-1 pr-1.5">
        <button
          onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}
          title="Clear All Formatting"
          className="flex flex-col items-center justify-start px-3 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 cursor-pointer min-w-[66px] transition-all"
        >
          <RibbonIcon name="eraser" size={22} className="text-[#e11d48] mb-1" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-800">
            Clear<br />Formatting
          </span>
        </button>

        <button
          onClick={() => {
            if (editor) cleanAllSpacing(editor);
          }}
          title="no spacing"
          className="flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border border-transparent hover:bg-amber-50 hover:border-amber-300 text-neutral-700 cursor-pointer min-w-[62px] transition-all group"
        >
          <RibbonIcon name="sparkles" size={22} className="text-amber-600 mb-1 group-hover:scale-110 transition-transform" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-800 group-hover:text-amber-800">
            Spacing
          </span>
        </button>
      </div>

      <div className="h-12 w-px bg-[#dad9d8] mr-1.5 shrink-0 self-start mt-0.5" />

      {/* GROUP 4: Case */}
      <div className="flex flex-col items-center pr-1.5">
        <div className="flex items-start space-x-2">
          <button
            onClick={() => {
              if (!editor) return;
              const { from, to } = editor.state.selection;
              const text = editor.state.doc.textBetween(from, to);
              if (text) editor.chain().focus().insertContent(text.toUpperCase()).run();
            }}
            title="UPPERCASE"
            className="flex flex-col items-center justify-start px-2 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 cursor-pointer min-w-[42px] transition-all"
          >
            <span className="text-base font-bold text-neutral-800 tracking-tight leading-none h-5 flex items-center justify-center">
              AA
            </span>
            <span className="text-[10px] text-neutral-700 font-medium leading-none mt-1.5">UPPER</span>
          </button>

          <button
            onClick={() => {
              if (!editor) return;
              const { from, to } = editor.state.selection;
              const text = editor.state.doc.textBetween(from, to);
              if (text) editor.chain().focus().insertContent(text.toLowerCase()).run();
            }}
            title="lowercase"
            className="flex flex-col items-center justify-start px-2 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 cursor-pointer min-w-[42px] transition-all"
          >
            <span className="text-base font-bold text-neutral-800 tracking-tight leading-none h-5 flex items-center justify-center">
              aa
            </span>
            <span className="text-[10px] text-neutral-700 font-medium leading-none mt-1.5">lower</span>
          </button>

          <button
            onClick={() => {
              if (!editor) return;
              const { from, to } = editor.state.selection;
              const text = editor.state.doc.textBetween(from, to);
              if (text) {
                const sentenceCased = text.toLowerCase().replace(/(^\s*\w|[.!?]\s*\w)/g, (c) => c.toUpperCase());
                editor.chain().focus().insertContent(sentenceCased).run();
              }
            }}
            title="Sentence case"
            className="flex flex-col items-center justify-start px-2 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 cursor-pointer min-w-[48px] transition-all"
          >
            <span className="text-base font-bold text-neutral-800 tracking-tight leading-none h-5 flex items-center justify-center">
              Aa
            </span>
            <span className="text-[10px] text-neutral-700 font-medium leading-none mt-1.5">Sentence</span>
          </button>

          <button
            onClick={() => {
              if (!editor) return;
              const { from, to } = editor.state.selection;
              const text = editor.state.doc.textBetween(from, to);
              if (text) {
                const titleCased = text.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.substr(1).toLowerCase());
                editor.chain().focus().insertContent(titleCased).run();
              }
            }}
            title="Title Case"
            className="flex flex-col items-center justify-start px-2 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 cursor-pointer min-w-[42px] transition-all"
          >
            <span className="text-base font-bold text-neutral-800 tracking-tight leading-none h-5 flex items-center justify-center">
              Tt
            </span>
            <span className="text-[10px] text-neutral-700 font-medium leading-none mt-1.5">Title</span>
          </button>

          <button
            onClick={() => {
              if (!editor) return;
              const { from, to } = editor.state.selection;
              const text = editor.state.doc.textBetween(from, to);
              if (text) {
                const toggled = text
                  .split('')
                  .map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()))
                  .join('');
                editor.chain().focus().insertContent(toggled).run();
              }
            }}
            title="tOGGLE cASE"
            className="flex flex-col items-center justify-start px-2 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 cursor-pointer min-w-[42px] transition-all"
          >
            <span className="text-base font-bold text-neutral-800 tracking-tight leading-none h-5 flex items-center justify-center">
              aA
            </span>
            <span className="text-[10px] text-neutral-700 font-medium leading-none mt-1.5">Toggle</span>
          </button>
        </div>

        <span className="text-[10px] text-center text-neutral-500 font-normal mt-1.5 tracking-wide">Case</span>
      </div>

      <div className="h-12 w-px bg-[#dad9d8] mr-1.5 shrink-0 self-start mt-0.5" />

      {/* GROUP 5: Script */}
      <div className="flex flex-col items-center pr-1.5">
        <div className="flex items-start space-x-2">
          <button
            onClick={() => editor?.chain().focus().toggleSuperscript().run()}
            title="Superscript"
            className={`flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border cursor-pointer min-w-[42px] transition-all ${
              editor?.isActive('superscript')
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <span className="text-base font-bold text-neutral-800 tracking-tight leading-none h-5 flex items-center justify-center">
              x²
            </span>
            <span className="text-[10px] text-neutral-700 font-medium leading-none mt-1.5">Super</span>
          </button>

          <button
            onClick={() => editor?.chain().focus().toggleSubscript().run()}
            title="Subscript"
            className={`flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border cursor-pointer min-w-[42px] transition-all ${
              editor?.isActive('subscript')
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <span className="text-base font-bold text-neutral-800 tracking-tight leading-none h-5 flex items-center justify-center">
              x₂
            </span>
            <span className="text-[10px] text-neutral-700 font-medium leading-none mt-1.5">Sub</span>
          </button>
        </div>

        <span className="text-[10px] text-center text-neutral-500 font-normal mt-1.5 tracking-wide">Script</span>
      </div>

      <div className="h-12 w-px bg-[#dad9d8] mr-1.5 shrink-0 self-start mt-0.5" />

      {/* GROUP 6: Math */}
      <div className="flex flex-col items-center pr-1.5">
        <button
          onClick={() =>
            onUpdateSettings({
              showFxWizardPane: !settings.showFxWizardPane,
              fxWizardLatex: '',
              fxWizardIsBlock: false,
            })
          }
          title={`Fx Wizard — ${settings.showFxWizardPane ? 'Close' : 'Open'} Fx Mathematical Equation Right Toolbar`}
          className={`flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border cursor-pointer min-w-[48px] transition-all ${
            settings.showFxWizardPane
              ? isDarkUi
                ? 'bg-[#1e3a5f] border-[#0078d4] text-[#60a5fa]'
                : 'bg-[#cde4f7] border-[#185abd] text-[#185abd] shadow-xs'
              : isDarkUi
              ? 'border-transparent hover:bg-white/10 text-neutral-300'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <span className="text-base font-serif italic font-extrabold text-[#0284c7] dark:text-[#38bdf8] tracking-tight leading-none h-5 flex items-center justify-center">
            Fx
          </span>
          <span className="text-[10px] text-neutral-700 dark:text-neutral-300 font-medium leading-none mt-1.5">
            Equation
          </span>
        </button>

        <span className="text-[10px] text-center text-neutral-500 font-normal mt-1.5 tracking-wide">Math</span>
      </div>
    </div>
  );
};

export default FormatTab;
