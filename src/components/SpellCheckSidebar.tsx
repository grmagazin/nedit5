import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { Editor } from '@tiptap/react';
import {
  Search,
  RotateCw,
  X,
  Eraser,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CheckCircle2,
  Database,
  Sparkles,
} from 'lucide-react';
import {
  isSingleCharOrSymbolToken,
  isAllUppercaseWord,
} from '../utils/smartSpellFilter';
import {
  loadIgnoreDictionary,
  saveIgnoreDictionary,
} from '../utils/spellDictionaries';
import {
  SpellIssue,
  locateSpellIssueInEditor,
  locateSpellOccurrenceInEditor,
} from '../utils/spellCheckEngine';
import {
  subscribeSpellManager,
  getSpellManagerState,
  runSpellCheckNow,
  dismissSpellWarningNotice,
  selectIssueSuggestionInStore,
  clearSpellIssuesView,
  setSpellLanguageAndCheck,
  toggleSpellIgnoreSymbols,
  toggleSpellIgnoreUppercase,
  acceptIssueInSidebar,
  acceptSingleIssueOccurrenceInSidebar,
  ignoreIssueInSidebar,
  batchIgnoreAllIssues,
  batchLearnAllIssues,
  resetIgnoreDictionaryAndRecheck,
  resetSpellDictionaryAndRecheck,
  applyRestoredDictionariesAndRecheck,
  addOrUpdateSpellRuleAndRecheck,
  deleteSpellRuleAndRecheck,
  addIgnoredWordAndRecheck,
  deleteIgnoredWordAndRecheck,
  setSpellWarningNotice,
  showSpellNotification,
  activateSpellChecker,
  deactivateSpellChecker,
} from '../utils/spellHighlightManager';

const SpellDictionaryBackupPanel = lazy(() =>
  import('./SpellDictionaryBackupPanel').then((m) => ({
    default: m.SpellDictionaryBackupPanel,
  }))
);

export { isSingleCharOrSymbolToken, isAllUppercaseWord };

interface SpellCheckSidebarProps {
  editor: Editor | null;
  onClose: () => void;
}

export function getStoredIgnoredWords(): Set<string> {
  return new Set(loadIgnoreDictionary().words);
}

export function saveStoredIgnoredWords(words: Set<string>): void {
  const current = loadIgnoreDictionary();
  saveIgnoreDictionary({
    ...current,
    updatedAt: new Date().toISOString(),
    words: Array.from(words).map((w) => w.toLowerCase().trim()).filter(Boolean).sort(),
  });
}

const LANGUAGES = [
  { code: 'auto', label: 'Auto-detect' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'el-GR', label: 'Greek' },
  { code: 'de-DE', label: 'German' },
  { code: 'fr-FR', label: 'French' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'it-IT', label: 'Italian' },
  { code: 'pt-PT', label: 'Portuguese' },
  { code: 'nl-NL', label: 'Dutch' },
  { code: 'ru-RU', label: 'Russian' },
];

export const SpellCheckSidebar: React.FC<SpellCheckSidebarProps> = ({ editor, onClose }) => {
  const [snap, setSnap] = useState(() => getSpellManagerState());
  const [isLangDropdownOpen, setIsLangDropdownOpen] = useState(false);
  const [isBackupDrawerOpen, setIsBackupDrawerOpen] = useState(false);
  const [occCursorByIssueId, setOccCursorByIssueId] = useState<Record<string, number>>({});
  const langDropdownRef = useRef<HTMLDivElement>(null);

  const {
    selectedLang,
    isChecking,
    issues,
    hasChecked,
    statusNotification,
    warningNotice,
    ignoreSymbols,
    ignoreUppercase,
    spellDict,
    ignoreDict,
  } = snap;

  const spellEntryCount = Object.keys(spellDict.entries).length;
  const ignoreWordCount = ignoreDict.words.length;

  useEffect(() => {
    activateSpellChecker();
    const unsub = subscribeSpellManager(() => {
      setSnap(getSpellManagerState());
    });
    const handleClickOutside = (e: MouseEvent) => {
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target as Node)) {
        setIsLangDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    // Run check on open (instant snapshot / local cache -> 0 API calls if already checked!)
    void runSpellCheckNow(editor);
    return () => {
      unsub();
      document.removeEventListener('mousedown', handleClickOutside);
      deactivateSpellChecker(editor);
    };
  }, [editor]);

  const executeCheck = () => {
    void runSpellCheckNow(editor);
  };

  const handleToggleIgnoreSymbols = () => {
    toggleSpellIgnoreSymbols(editor);
  };

  const handleToggleIgnoreUppercase = () => {
    toggleSpellIgnoreUppercase(editor);
  };

  const handleSelectSuggestion = (issueId: string, suggestion: string) => {
    selectIssueSuggestionInStore(issueId, suggestion);
  };

  const handleAccept = (issue: SpellIssue) => {
    void acceptIssueInSidebar(editor, issue);
  };

  const handleAcceptOnce = (issue: SpellIssue, occIndex: number) => {
    void acceptSingleIssueOccurrenceInSidebar(editor, issue, occIndex);
  };

  const handleJumpOccurrence = (issue: SpellIssue, advance: boolean) => {
    if (!editor) return;
    const occCount = issue.occurrences?.length || 1;
    if (occCount <= 1) {
      locateSpellIssueInEditor(editor, issue);
      return;
    }
    const prevIdx = occCursorByIssueId[issue.id];
    const targetIdx =
      prevIdx === undefined ? 0 : advance ? (prevIdx + 1) % occCount : prevIdx % occCount;
    const resolvedIdx = locateSpellOccurrenceInEditor(editor, issue, targetIdx);
    setOccCursorByIssueId((prev) => ({ ...prev, [issue.id]: resolvedIdx }));
  };

  const handleIgnore = (issueId: string) => {
    ignoreIssueInSidebar(editor, issueId);
  };

  const handleBatchIgnore = () => {
    batchIgnoreAllIssues(editor);
  };

  const handleBatchLearn = () => {
    void batchLearnAllIssues(editor);
  };

  const handleClearAll = () => {
    clearSpellIssuesView(editor);
  };

  const handleResetIgnoreJson = () => {
    void resetIgnoreDictionaryAndRecheck(editor);
  };

  const handleResetSpellJson = () => {
    void resetSpellDictionaryAndRecheck(editor);
  };

  const setSelectedLang = (lang: string) => {
    setSpellLanguageAndCheck(editor, lang);
  };

  const setWarningNotice = (msg: string | null) => {
    if (msg === null) dismissSpellWarningNotice();
    else setSpellWarningNotice(msg);
  };

  const currentLangObj =
    LANGUAGES.find((l) => l.code === selectedLang) || LANGUAGES[0];

  return (
    <aside
      aria-label="Spell Check v2 Sidebar"
      className="w-84 flex-shrink-0 bg-white border-l border-slate-200 flex flex-col h-full shadow-lg z-30 select-none"
    >
      {/* Top Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 bg-white">
        <div className="flex items-center space-x-2 text-[#1e295d] font-bold text-base">
          <Search size={19} className="stroke-[2.5]" />
          <span>Spell Check v2</span>
        </div>
        <div className="flex items-center space-x-1">
          <button
            onClick={handleClearAll}
            title="Clear current proofing list"
            className="text-slate-400 hover:text-slate-700 p-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <Eraser size={18} />
          </button>
          <button
            onClick={onClose}
            title="Close Spell Check v2"
            className="text-slate-400 hover:text-slate-700 p-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Language Selector + Check Button */}
      <div className="p-3.5 border-b border-slate-100 bg-[#fafafa]">
        <div className="flex items-center space-x-2">
          <div className="relative flex-1" ref={langDropdownRef}>
            <button
              onClick={() => setIsLangDropdownOpen(!isLangDropdownOpen)}
              className="w-full flex items-center justify-between px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:border-slate-400 transition-colors cursor-pointer shadow-2xs"
            >
              <span className="truncate">{currentLangObj.label}</span>
              <ChevronDown size={14} className="text-slate-500 ml-1 shrink-0" />
            </button>

            {isLangDropdownOpen && (
              <div className="absolute top-full left-0 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-xl z-50 max-h-60 overflow-y-auto py-1">
                {LANGUAGES.map((lang) => {
                  const isSelected = lang.code === selectedLang;
                  return (
                    <button
                      key={lang.code}
                      onClick={() => {
                        setSelectedLang(lang.code);
                        setIsLangDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? 'bg-[#185abd] text-white font-semibold'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>{lang.label}</span>
                      {isSelected && <Check size={13} className="text-white" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            onClick={() => executeCheck()}
            disabled={isChecking}
            className="bg-[#1e295d] hover:bg-[#151f46] active:bg-[#0f1633] text-white px-4 py-2 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-all shadow-xs cursor-pointer shrink-0 disabled:opacity-75"
          >
            <RotateCw size={14} className={isChecking ? 'animate-spin' : ''} />
            <span>Check</span>
          </button>
        </div>

        {statusNotification && (
          <div className="mt-2 text-center text-[11px] font-semibold text-[#1e295d] bg-blue-50/80 border border-blue-100 rounded-md py-1 px-2">
            {statusNotification}
          </div>
        )}

        {warningNotice && (
          <div className="mt-2 flex items-start gap-2 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-md py-1.5 px-2.5">
            <AlertTriangle size={13} className="text-amber-600 shrink-0 mt-0.5" />
            <span className="flex-1 leading-snug">{warningNotice}</span>
            <button
              type="button"
              onClick={() => setWarningNotice(null)}
              title="Dismiss notice"
              className="text-amber-600 hover:text-amber-900 cursor-pointer shrink-0"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* Filter Toggles */}
        <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 space-y-2 text-[11px]">
          <div className="flex items-center justify-between group">
            <div
              onClick={handleToggleIgnoreSymbols}
              className="flex flex-col cursor-pointer select-none pr-2 group-hover:text-slate-900 transition-colors"
            >
              <span className="font-semibold text-slate-800 text-[11.5px]">
                Ignore Single Characters &amp; Symbols
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ignoreSymbols}
              onClick={handleToggleIgnoreSymbols}
              className={`relative inline-flex h-4.5 w-8 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                ignoreSymbols ? 'bg-[#185abd]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                  ignoreSymbols ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between group">
            <div
              onClick={handleToggleIgnoreUppercase}
              className="flex flex-col cursor-pointer select-none pr-2 group-hover:text-slate-900 transition-colors"
            >
              <span className="font-semibold text-slate-800 text-[11.5px]">
                Ignore UPPERCASE Words
              </span>
              <span className="text-[10px] text-slate-500">
                Ignore all-caps words (API, NASA, DOCX, HTML)
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ignoreUppercase}
              onClick={handleToggleIgnoreUppercase}
              className={`relative inline-flex h-4.5 w-8 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                ignoreUppercase ? 'bg-[#185abd]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                  ignoreUppercase ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Issues Count & Batch Actions (Ignore All + Learn All) */}
      {issues.length > 0 && (
        <div className="px-3.5 py-2 bg-slate-100/90 border-b border-slate-200 flex items-center justify-between gap-2 text-xs shrink-0">
          <span className="font-bold text-slate-700 truncate">
            {issues.length} {issues.length === 1 ? 'issue' : 'issues'}
          </span>
          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              onClick={handleBatchIgnore}
              title="Add all currently flagged words to local ignore.json"
              className="flex items-center space-x-1 px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-md text-[11px] font-bold transition-all shadow-2xs cursor-pointer active:scale-98"
            >
              <CheckCheck size={12} className="text-slate-600" />
              <span>Ignore All</span>
            </button>
            <button
              onClick={handleBatchLearn}
              title="Apply suggestions and auto-learn all rules into local spell.json"
              className="flex items-center space-x-1 px-2.5 py-1 bg-[#185abd] hover:bg-[#114b9c] active:bg-[#0f3c80] text-white rounded-md text-[11px] font-bold transition-all shadow-2xs cursor-pointer active:scale-98"
            >
              <Sparkles size={12} className="text-white" />
              <span>Learn All</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Issue Cards Scrollable List */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {isChecking ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-400 space-y-2.5">
            <RotateCw size={24} className="animate-spin text-[#1e295d]" />
            <p className="text-xs font-medium">Checking local dictionaries &amp; cache...</p>
          </div>
        ) : issues.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-500 space-y-2 text-center px-4">
            <CheckCircle2 size={36} className="text-emerald-500 stroke-[1.75]" />
            <p className="text-xs font-semibold text-slate-700">
              {hasChecked ? 'No spelling mistakes found!' : 'Ready to check document'}
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {hasChecked
                ? 'Checked against local dictionaries and Spell Check v2 rules.'
                : 'Click "Check" above to scan with local spell.json, ignore.json & LanguageTool.'}
            </p>
          </div>
        ) : (
          issues.map((issue) => {
            const occCount = issue.occurrences?.length || 1;
            const currentCursor = occCursorByIssueId[issue.id];
            const activeOccIdx =
              currentCursor !== undefined && occCount > 0 ? currentCursor % occCount : 0;
            const validSuggestions = issue.suggestions.filter(
              (s) => Boolean(s) && s !== 'Correction unavailable' && s.trim() !== issue.word.trim()
            );
            const canApply =
              Boolean(issue.selectedSuggestion) &&
              issue.selectedSuggestion !== 'Correction unavailable' &&
              issue.selectedSuggestion.trim() !== issue.word.trim();

            return (
              <div
                key={issue.id}
                className="bg-white border border-slate-200/90 rounded-xl p-3.5 shadow-2xs space-y-2.5 transition-all hover:border-slate-300"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div
                    onClick={() => handleJumpOccurrence(issue, false)}
                    className="cursor-pointer group flex items-baseline flex-wrap text-xs gap-y-1 min-w-0"
                    title="Click to jump to word in document"
                  >
                    <span className="font-bold text-[#e11d48] text-sm group-hover:underline">
                      {issue.word}
                    </span>
                    {(issue.source === 'spell.json' || issue.source === 'fuzzy-local') && (
                      <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-[#185abd] border border-blue-200/80">
                        {issue.learnedFromUser && <Sparkles size={9} />}
                        spell.json
                      </span>
                    )}
                    <span className="text-slate-400 mx-1.5">—</span>
                    <span className="text-slate-500 font-normal leading-tight">
                      {issue.message}
                    </span>
                  </div>

                  {occCount > 1 && (
                    <button
                      type="button"
                      onClick={() => handleJumpOccurrence(issue, true)}
                      title="Jump to next occurrence in document"
                      className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/90 text-[10px] font-bold cursor-pointer transition-colors"
                    >
                      <span>
                        {currentCursor !== undefined
                          ? `${activeOccIdx + 1}/${occCount}`
                          : `${occCount}×`}
                      </span>
                      <span className="text-[9px] uppercase tracking-tight">Next</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {validSuggestions.length > 0 ? (
                    validSuggestions.map((sug) => {
                      const isSelected = issue.selectedSuggestion === sug;
                      return (
                        <button
                          key={sug}
                          onClick={() => handleSelectSuggestion(issue.id, sug)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-[#1e295d] text-white shadow-2xs scale-102'
                              : 'bg-[#e2e8f0] text-slate-700 hover:bg-slate-300'
                          }`}
                        >
                          {sug}
                        </button>
                      );
                    })
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">
                      No automatic suggestions
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    onClick={() => handleIgnore(issue.id)}
                    title="Ignore word & auto-learn into ignore.json"
                    className="flex-1 py-1.5 px-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer transition-colors text-center"
                  >
                    Ignore
                  </button>
                  {occCount > 1 ? (
                    <>
                      <button
                        onClick={() => handleAcceptOnce(issue, activeOccIdx)}
                        disabled={!canApply}
                        title={`Replace occurrence #${activeOccIdx + 1} only`}
                        className="flex-1 py-1.5 px-2 bg-blue-50 hover:bg-blue-100 text-[#185abd] border border-blue-200 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors text-center disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        Replace once
                      </button>
                      <button
                        onClick={() => handleAccept(issue)}
                        disabled={!canApply}
                        title={`Replace all ${occCount} occurrences & auto-learn into spell.json`}
                        className="flex-1 py-1.5 px-2 bg-[#1e295d] hover:bg-[#151f46] text-white rounded-lg text-[11px] font-semibold cursor-pointer transition-colors text-center shadow-xs disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        All ({occCount})
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => handleAccept(issue)}
                      disabled={!canApply}
                      title="Accept correction & auto-learn into spell.json"
                      className="flex-1 py-1.5 px-3 bg-[#1e295d] hover:bg-[#151f46] text-white rounded-lg text-xs font-semibold cursor-pointer transition-colors text-center shadow-xs disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Accept
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer & Lazy-Loaded Backup/Restore Drawer */}
      <div className="border-t border-slate-200 bg-[#fafafa] shrink-0">
        <button
          type="button"
          onClick={() => setIsBackupDrawerOpen((prev) => !prev)}
          className="w-full px-3.5 py-2 bg-slate-100/80 hover:bg-slate-200/70 border-b border-slate-200/80 flex items-center justify-between text-[11px] text-slate-700 transition-colors cursor-pointer"
        >
          <span className="flex items-center space-x-1.5 truncate pr-2">
            <Database size={12} className="text-[#185abd] shrink-0" />
            <span className="font-semibold truncate">
              spell.json ({spellEntryCount}) · ignore.json ({ignoreWordCount})
            </span>
          </span>
          <span className="flex items-center space-x-1 text-[#185abd] font-semibold shrink-0 text-[10.5px]">
            <span>Backup / Restore</span>
            {isBackupDrawerOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </span>
        </button>

        {isBackupDrawerOpen && (
          <Suspense
            fallback={
              <div className="px-3.5 py-3 text-[11px] text-slate-400 text-center bg-white border-b border-slate-200">
                Loading backup controls...
              </div>
            }
          >
            <SpellDictionaryBackupPanel
              spellDict={spellDict}
              ignoreDict={ignoreDict}
              onRestored={(nextSpell, nextIgnore, summary) => {
                void applyRestoredDictionariesAndRecheck(
                  editor,
                  nextSpell,
                  nextIgnore,
                  summary
                );
              }}
              onAddSpellRule={(typo, corr) => addOrUpdateSpellRuleAndRecheck(editor, typo, corr)}
              onDeleteSpellRule={(typo) => deleteSpellRuleAndRecheck(editor, typo)}
              onAddIgnoreWord={(word) => addIgnoredWordAndRecheck(editor, word)}
              onDeleteIgnoreWord={(word) => deleteIgnoredWordAndRecheck(editor, word)}
              onResetSpellJson={handleResetSpellJson}
              onResetIgnoreJson={handleResetIgnoreJson}
              onNotify={(msg) => showSpellNotification(msg)}
              onError={(msg) => setWarningNotice(msg)}
            />
          </Suspense>
        )}
      </div>
    </aside>
  );
};
