import React, { useState, useRef, useMemo, useCallback } from 'react';
import { Editor } from '@tiptap/react';
import { DocumentSettings } from '../../../types';
import { RibbonIcon } from '../RibbonIcons';
import { REVIEW_LANGUAGES, useClickOutside } from '../ribbonTypes';

export interface ReviewTabProps {
  editor: Editor | null;
  settings: DocumentSettings;
  onUpdateSettings: (settings: Partial<DocumentSettings>) => void;
  isDarkUi: boolean;
  onOpenStats: () => void;
  selectedLanguage: string;
  onSelectLanguage: (langLabel: string) => void;
  isListening: boolean;
  onToggleVoiceDictation: () => void;
  commentsCount: number;
  showCommentsPanel: boolean;
  onToggleCommentsPanel: (show?: boolean) => void;
  onOpenNewCommentModal: (selectedText: string) => void;
  isCapturingSnapshot: boolean;
  onCaptureScreenSnapshot: (mode?: 'device' | 'document') => void;
  onOpenVersionHistoryModal: () => void;
  onNotify: (msg: string) => void;
}

export const ReviewTab: React.FC<ReviewTabProps> = ({
  editor,
  settings,
  onUpdateSettings,
  isDarkUi,
  onOpenStats,
  selectedLanguage,
  onSelectLanguage,
  isListening,
  onToggleVoiceDictation,
  commentsCount,
  showCommentsPanel,
  onToggleCommentsPanel,
  onOpenNewCommentModal,
  isCapturingSnapshot,
  onCaptureScreenSnapshot,
  onOpenVersionHistoryModal,
  onNotify,
}) => {
  const [showLanguageDropdown, setShowLanguageDropdown] = useState(false);
  const languageDropdownRef = useRef<HTMLDivElement>(null);
  const dropdownRefs = useMemo(() => [languageDropdownRef], []);
  const closeDropdown = useCallback(() => setShowLanguageDropdown(false), []);

  useClickOutside(showLanguageDropdown, dropdownRefs, closeDropdown);

  return (
    <div className="flex items-start space-x-0 w-full select-none pt-0.5">
      {/* SECTION 1: Proofing, AI Rewrite, Spell Check v2, Translate, Language, Dictate */}
      <div className="flex items-start space-x-1 pr-1.5 border-r border-[#dad9d8]">
        {/* 1. Spelling & Grammar */}
        <button
          onClick={() => {
            const isAlreadyOpenForGrammar =
              settings.showAiAssistantPane && settings.aiAssistantIntent === 'grammar';
            if (isAlreadyOpenForGrammar) {
              onUpdateSettings({
                showAiAssistantPane: false,
                aiAssistantIntent: null,
              });
            } else {
              onUpdateSettings({
                showAiAssistantPane: true,
                aiAssistantIntent: 'grammar',
                aiAssistantTriggerTimestamp: Date.now(),
                showSpellCheckPane: false,
                showSpellBrowserPane: false,
                showTranslatePane: false,
                showQuickBlocksPane: false,
                showFormatterPane: false,
                showVoiceCommandPane: false,
              });
            }
          }}
          title="Check Spelling & Grammar with Gemini AI in selected text or document"
          className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border min-w-[62px] ${
            settings.showAiAssistantPane && settings.aiAssistantIntent === 'grammar'
              ? isDarkUi
                ? 'bg-[#064e3b] border-[#059669] text-[#34d399] shadow-xs'
                : 'bg-[#e6f4ea] border-[#059669] text-[#059669] shadow-xs'
              : isDarkUi
              ? 'border-transparent hover:bg-white/10 text-neutral-300'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="check-check"
            size={22}
            className={`mb-0.5 ${
              settings.showAiAssistantPane && settings.aiAssistantIntent === 'grammar'
                ? isDarkUi
                  ? 'text-[#34d399]'
                  : 'text-[#059669]'
                : 'text-[#059669]'
            }`}
          />
          <span className="text-[11px] font-medium leading-tight text-center">
            Spelling &amp;<br />Grammar
          </span>
        </button>

        {/* 2. Word Count */}
        <button
          onClick={onOpenStats}
          title="Word Count & Statistics"
          className="flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 min-w-[52px]"
        >
          <RibbonIcon name="bar-chart-3" size={22} className="text-[#2563eb] mb-0.5" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">
            Word<br />Count
          </span>
        </button>

        {/* 3. AI Rewrite */}
        <button
          onClick={() => {
            const isAlreadyOpenOnRewrite =
              settings.showAiAssistantPane && settings.aiAssistantIntent === 'rewrite';
            if (isAlreadyOpenOnRewrite) {
              onUpdateSettings({
                showAiAssistantPane: false,
                aiAssistantIntent: null,
              });
            } else {
              onUpdateSettings({
                showAiAssistantPane: true,
                aiAssistantIntent: 'rewrite',
                aiAssistantTriggerTimestamp: Date.now(),
              });
            }
          }}
          title="AI Document & Selection Rewrite / Tone Optimizer (Opens Assistant Toolbar)"
          className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border min-w-[54px] ${
            settings.showAiAssistantPane && settings.aiAssistantIntent === 'rewrite'
              ? 'bg-purple-100 border-[#9333ea] text-[#9333ea] shadow-xs'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon name="sparkles" size={22} className="text-[#9333ea] mb-0.5" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">
            AI<br />Rewrite
          </span>
        </button>

        {/* 4. Spell Check v2 */}
        <button
          onClick={() => {
            const nextOpen = !settings.showSpellCheckPane;
            onUpdateSettings({
              showSpellCheckPane: nextOpen,
              ...(nextOpen ? { showSpellBrowserPane: false } : {}),
            });
          }}
          title="Toggle Spell Check v2 Panel"
          className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border min-w-[56px] ${
            settings.showSpellCheckPane
              ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd] shadow-xs'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="spell-check"
            size={22}
            className={`mb-0.5 ${settings.showSpellCheckPane ? 'text-[#185abd]' : 'text-[#e11d48]'}`}
          />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">
            Spell<br />Check v2
          </span>
        </button>

        {/* 5. Spell Browser (Uses native browser spellcheck & disables document context menu) */}
        <button
          onClick={() => {
            const nextOpen = !settings.showSpellBrowserPane;
            onUpdateSettings({
              showSpellBrowserPane: nextOpen,
              ...(nextOpen
                ? {
                    browserSpellCheckEnabled: settings.browserSpellCheckEnabled ?? true,
                    showSpellCheckPane: false,
                  }
                : {}),
            });
          }}
          title="Open Spell using browser (Disables document right-click menu so browser spellcheck menu works)"
          className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border min-w-[56px] ${
            settings.showSpellBrowserPane
              ? isDarkUi
                ? 'bg-[#064e3b] border-[#10b981] text-[#34d399] shadow-xs'
                : 'bg-[#e6f4ea] border-[#059669] text-[#059669] shadow-xs'
              : isDarkUi
              ? 'border-transparent hover:bg-white/10 text-neutral-300'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="globe"
            size={22}
            className={`mb-0.5 ${
              settings.showSpellBrowserPane
                ? isDarkUi
                  ? 'text-[#34d399]'
                  : 'text-[#059669]'
                : 'text-[#059669]'
            }`}
          />
          <span className="text-[11px] font-medium leading-tight text-center">
            Spell<br />Browser
          </span>
        </button>

        {/* 5. Translate */}
        <button
          onClick={() => onUpdateSettings({ showTranslatePane: !settings.showTranslatePane })}
          title="Translate Selection / Document (Open/Close Translate Toolbar)"
          className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border min-w-[54px] ${
            settings.showTranslatePane
              ? 'bg-[#cde4f7] text-[#185abd] font-semibold border-[#185abd] shadow-xs'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="languages"
            size={22}
            className={`${settings.showTranslatePane ? 'text-[#185abd]' : 'text-[#6366f1]'} mb-0.5`}
          />
          <span className="text-[11px] font-medium leading-tight text-center">Translate</span>
        </button>

        {/* 6. Language Dropdown */}
        <div className="relative mx-1.5" ref={languageDropdownRef}>
          <button
            onClick={() => setShowLanguageDropdown(!showLanguageDropdown)}
            title="Change Proofing Language"
            className={`flex items-center justify-between px-3 py-1.5 border rounded-md text-xs font-medium transition-colors cursor-pointer min-w-[155px] shadow-2xs ${
              isDarkUi
                ? 'bg-[#282828] border-[#404040] text-neutral-200 hover:border-neutral-500'
                : 'bg-white border-neutral-300 text-neutral-800 hover:border-neutral-400'
            }`}
          >
            <span className="truncate">{selectedLanguage}</span>
            <RibbonIcon
              name="chevron-down"
              size={13}
              className={`ml-2 ${isDarkUi ? 'text-neutral-400' : 'text-neutral-500'}`}
            />
          </button>

          {showLanguageDropdown && (
            <div
              className={`absolute top-full left-0 mt-1 border rounded-md shadow-2xl p-1.5 z-50 w-56 text-left max-h-60 overflow-y-auto ${
                isDarkUi
                  ? 'bg-[#282828] border-[#404040] text-neutral-200'
                  : 'bg-white border-neutral-300 text-neutral-800'
              }`}
            >
              <div
                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 border-b mb-1 ${
                  isDarkUi ? 'text-neutral-400 border-[#383838]' : 'text-neutral-500 border-neutral-100'
                }`}
              >
                Proofing Languages
              </div>
              {REVIEW_LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  onClick={() => {
                    onSelectLanguage(lang.label);
                    setShowLanguageDropdown(false);
                    onNotify(`Proofing language set to ${lang.label}`);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer flex justify-between items-center ${
                    selectedLanguage === lang.label
                      ? isDarkUi
                        ? 'bg-[#1e3a5f] text-[#60a5fa] font-semibold'
                        : 'bg-blue-50 text-[#185abd] font-semibold'
                      : isDarkUi
                      ? 'text-neutral-300 hover:bg-[#333333]'
                      : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <span>{lang.label}</span>
                  {selectedLanguage === lang.label && (
                    <RibbonIcon name="check" size={13} className={isDarkUi ? 'text-[#60a5fa]' : 'text-[#185abd]'} />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 7. Dictate */}
        <div className="flex flex-col items-center justify-start pl-1">
          <div className="flex items-center">
            <button
              onClick={onToggleVoiceDictation}
              title={isListening ? 'Click to Stop Dictation' : 'Click to Start Voice Dictation'}
              className={`px-3 py-1 border rounded-md flex flex-col items-center justify-start cursor-pointer transition-all shadow-2xs ${
                isListening
                  ? isDarkUi
                    ? 'border-red-500 bg-red-950/60 text-red-400 animate-pulse ring-1 ring-red-400'
                    : 'border-red-500 bg-red-50 text-red-600 animate-pulse ring-1 ring-red-400'
                  : isDarkUi
                  ? 'border-[#404040] bg-[#282828] hover:bg-[#333333] hover:border-neutral-500 text-neutral-200'
                  : 'border-neutral-300 bg-white hover:bg-neutral-50 hover:border-neutral-400 text-neutral-800'
              }`}
            >
              <RibbonIcon
                name="mic"
                size={18}
                className={isListening ? 'text-red-500' : isDarkUi ? 'text-neutral-200' : 'text-neutral-800'}
              />
              <span className={`text-[11px] font-medium leading-tight ${isDarkUi ? 'text-neutral-200' : 'text-neutral-800'}`}>
                Dictate
              </span>
            </button>
            <span
              className={`text-xs ml-2 font-normal ${
                isListening ? 'text-red-500 font-semibold animate-pulse' : 'text-neutral-400'
              }`}
            >
              {isListening ? 'Listening...' : 'Idle'}
            </span>
          </div>
          <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide mt-0.5">
            Dictate
          </span>
        </div>
      </div>

      {/* SECTION 2: Comments */}
      <div className="flex items-start space-x-2 px-1.5 border-r border-[#dad9d8]">
        <button
          onClick={() => {
            const sel =
              editor?.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, ' ') || '';
            onOpenNewCommentModal(sel);
          }}
          title="Insert a New Comment"
          className="flex flex-col items-center justify-start px-2.5 py-1 rounded cursor-pointer transition-all border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 min-w-[58px]"
        >
          <RibbonIcon name="message-square-plus" size={22} className="text-[#ea580c] mb-0.5" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">
            New<br />Comment
          </span>
        </button>

        <button
          onClick={() => onToggleCommentsPanel(!showCommentsPanel)}
          title={showCommentsPanel ? 'Close Comments Toolbar' : 'Open Comments Toolbar'}
          className={`flex flex-col items-center justify-start px-2.5 py-1 rounded cursor-pointer transition-all border min-w-[58px] ${
            showCommentsPanel
              ? 'bg-[#dbeafe] border-[#185abd] text-[#185abd]'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <div className="relative">
            <RibbonIcon name="message-square" size={22} className="text-[#2563eb] mb-0.5" />
            {commentsCount > 0 && (
              <span className="absolute -top-1.5 -right-2 bg-[#ea580c] text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center shadow-xs">
                {commentsCount}
              </span>
            )}
          </div>
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">Comments</span>
        </button>
      </div>

      {/* SECTION 3: History & Snapshots */}
      <div className="flex items-start space-x-2 px-1.5">
        <button
          onClick={() => onCaptureScreenSnapshot('device')}
          disabled={isCapturingSnapshot}
          title="Capture Device Screen, Browser Tab, Photo or Document Snapshot"
          className="flex flex-col items-center justify-start px-2.5 py-1 rounded cursor-pointer transition-all border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 min-w-[58px] disabled:opacity-50"
        >
          <div className="relative">
            <RibbonIcon
              name="camera"
              size={22}
              className={`text-[#059669] mb-0.5 ${isCapturingSnapshot ? 'animate-pulse' : ''}`}
            />
            {isCapturingSnapshot && (
              <span className="absolute -top-1 -right-1 flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
            )}
          </div>
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">
            {isCapturingSnapshot ? (
              <span className="text-emerald-700 font-bold">Capturing...</span>
            ) : (
              <>
                Save<br />Snapshot
              </>
            )}
          </span>
        </button>

        <button
          onClick={onOpenVersionHistoryModal}
          title="Open Document Version History"
          className="flex flex-col items-center justify-start px-2.5 py-1 rounded cursor-pointer transition-all border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 min-w-[58px]"
        >
          <RibbonIcon name="history" size={22} className="text-[#2563eb] mb-0.5" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">
            Version<br />History
          </span>
        </button>
      </div>
    </div>
  );
};

export default ReviewTab;
