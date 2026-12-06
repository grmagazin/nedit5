import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Upload, Shield, Plus, Trash2, Search } from 'lucide-react';
import {
  SpellJsonFile,
  IgnoreJsonFile,
  exportSpellJson,
  exportIgnoreJson,
  exportCombinedBackup,
  parseAndRestoreDictionaryJson,
} from '../utils/spellDictionaries';

interface SpellDictionaryBackupPanelProps {
  spellDict: SpellJsonFile;
  ignoreDict: IgnoreJsonFile;
  onRestored: (
    nextSpell: SpellJsonFile,
    nextIgnore: IgnoreJsonFile,
    summary: string
  ) => void;
  onAddSpellRule: (typo: string, correction: string) => boolean;
  onDeleteSpellRule: (typo: string) => boolean;
  onAddIgnoreWord: (word: string) => boolean;
  onDeleteIgnoreWord: (word: string) => boolean;
  onResetSpellJson: () => void;
  onResetIgnoreJson: () => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

const MAX_VISIBLE_RULES = 60;

export const SpellDictionaryBackupPanel: React.FC<SpellDictionaryBackupPanelProps> = ({
  spellDict,
  ignoreDict,
  onRestored,
  onAddSpellRule,
  onDeleteSpellRule,
  onAddIgnoreWord,
  onDeleteIgnoreWord,
  onResetSpellJson,
  onResetIgnoreJson,
  onNotify,
  onError,
}) => {
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [showRuleManager, setShowRuleManager] = useState(false);
  const [activeTab, setActiveTab] = useState<'spell' | 'ignore'>('spell');
  const [ruleQuery, setRuleQuery] = useState('');
  const [newTypo, setNewTypo] = useState('');
  const [newCorrection, setNewCorrection] = useState('');
  const [newIgnoreWord, setNewIgnoreWord] = useState('');
  const [confirmResetTarget, setConfirmResetTarget] = useState<'spell' | 'ignore' | null>(null);

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const confirmTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
      }
    };
  }, []);

  const spellEntries = useMemo(
    () =>
      Object.entries(spellDict.entries).sort(([a], [b]) => a.localeCompare(b)),
    [spellDict.entries]
  );

  const spellCount = spellEntries.length;
  const ignoreCount = ignoreDict.words.length;

  const normalizedQuery = ruleQuery.trim().toLowerCase();

  const filteredSpellEntries = useMemo(() => {
    if (!normalizedQuery) return spellEntries;
    return spellEntries.filter(
      ([typo, entry]) =>
        typo.includes(normalizedQuery) ||
        entry.correction.toLowerCase().includes(normalizedQuery)
    );
  }, [spellEntries, normalizedQuery]);

  const filteredIgnoreWords = useMemo(() => {
    if (!normalizedQuery) return ignoreDict.words;
    return ignoreDict.words.filter((w) => w.includes(normalizedQuery));
  }, [ignoreDict.words, normalizedQuery]);

  const handleRestoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseAndRestoreDictionaryJson(text, restoreMode, spellDict, ignoreDict);

      const summary =
        result.restoredTarget === 'both'
          ? `Restored spell.json (${result.spellCount}) & ignore.json (${result.ignoreCount})`
          : result.restoredTarget === 'spell'
          ? `Restored spell.json (${result.spellCount} entries, ${restoreMode})`
          : `Restored ignore.json (${result.ignoreCount} words, ${restoreMode})`;

      onRestored(result.spell, result.ignore, summary);
    } catch (err: any) {
      onError(err?.message || 'Failed to restore JSON dictionary file.');
    }
  };

  const handleAddSpellSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTypo.trim() || !newCorrection.trim()) return;
    if (onAddSpellRule(newTypo, newCorrection)) {
      setNewTypo('');
      setNewCorrection('');
    } else {
      onError('Enter a valid typo and different correction.');
    }
  };

  const handleAddIgnoreSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIgnoreWord.trim()) return;
    if (onAddIgnoreWord(newIgnoreWord)) {
      setNewIgnoreWord('');
    } else {
      onError('Word is already in ignore.json or invalid.');
    }
  };

  const handleResetClick = (target: 'spell' | 'ignore') => {
    if (confirmResetTarget === target) {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = null;
      }
      setConfirmResetTarget(null);
      if (target === 'spell') onResetSpellJson();
      else onResetIgnoreJson();
      return;
    }

    setConfirmResetTarget(target);
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    confirmTimerRef.current = window.setTimeout(() => {
      setConfirmResetTarget(null);
      confirmTimerRef.current = null;
    }, 3000);
  };

  return (
    <div className="px-3.5 py-2.5 bg-white border-b border-slate-200 space-y-2.5 text-[11px]">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
          Backup Local Dictionaries
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              exportSpellJson(spellDict);
              onNotify(`Downloaded spell.json (${spellCount} rules)`);
            }}
            className="flex items-center justify-center space-x-1 py-1.5 px-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-md font-semibold cursor-pointer transition-colors"
            title="Download spell.json"
          >
            <Download size={11} className="text-[#185abd]" />
            <span>spell.json</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportIgnoreJson(ignoreDict);
              onNotify(`Downloaded ignore.json (${ignoreCount} words)`);
            }}
            className="flex items-center justify-center space-x-1 py-1.5 px-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-md font-semibold cursor-pointer transition-colors"
            title="Download ignore.json"
          >
            <Download size={11} className="text-[#185abd]" />
            <span>ignore.json</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportCombinedBackup(spellDict, ignoreDict);
              onNotify('Downloaded full Spell Check v2 JSON backup');
            }}
            className="flex items-center justify-center space-x-1 py-1.5 px-2 bg-[#185abd] hover:bg-[#114b9c] text-white rounded-md font-semibold cursor-pointer transition-colors"
            title="Download combined backup (spell.json + ignore.json)"
          >
            <Download size={11} />
            <span>All JSON</span>
          </button>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Restore Local JSON
          </p>
          <div className="flex items-center bg-slate-100 rounded p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setRestoreMode('merge')}
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                restoreMode === 'merge'
                  ? 'bg-white text-[#1e295d] shadow-2xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Merge
            </button>
            <button
              type="button"
              onClick={() => setRestoreMode('replace')}
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                restoreMode === 'replace'
                  ? 'bg-white text-[#1e295d] shadow-2xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Replace
            </button>
          </div>
        </div>
        <input
          ref={restoreInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleRestoreFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => restoreInputRef.current?.click()}
          className="w-full flex items-center justify-center space-x-1.5 py-1.5 px-3 bg-white hover:bg-blue-50/70 text-[#1e295d] border border-slate-300 rounded-md font-semibold cursor-pointer transition-colors"
          title="Upload spell.json, ignore.json, or combined backup JSON"
        >
          <Upload size={12} className="text-[#185abd]" />
          <span>Restore spell.json / ignore.json</span>
        </button>
      </div>

      {/* Inline Rule Manager */}
      <div className="pt-1 border-t border-slate-100">
        <button
          type="button"
          onClick={() => setShowRuleManager((prev) => !prev)}
          className="w-full flex items-center justify-between py-1 text-[10.5px] font-bold text-[#185abd] hover:underline cursor-pointer"
        >
          <span>Manage Local Rules</span>
          <span className="text-slate-400 font-semibold">
            {showRuleManager ? 'Hide' : `${spellCount + ignoreCount} entries`}
          </span>
        </button>

        {showRuleManager && (
          <div className="mt-1.5 space-y-2 bg-slate-50/80 border border-slate-200/80 rounded-lg p-2">
            <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-0.5 rounded-md">
              <button
                type="button"
                onClick={() => setActiveTab('spell')}
                className={`py-1 rounded text-[10.5px] font-semibold cursor-pointer transition-colors ${
                  activeTab === 'spell'
                    ? 'bg-white text-[#1e295d] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                spell.json ({spellCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ignore')}
                className={`py-1 rounded text-[10.5px] font-semibold cursor-pointer transition-colors ${
                  activeTab === 'ignore'
                    ? 'bg-white text-[#1e295d] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                ignore.json ({ignoreCount})
              </button>
            </div>

            <div className="relative">
              <Search
                size={11}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                value={ruleQuery}
                onChange={(e) => setRuleQuery(e.target.value)}
                placeholder={
                  activeTab === 'spell' ? 'Search typo or correction...' : 'Search ignored words...'
                }
                className="w-full pl-6 pr-2 py-1 bg-white border border-slate-200 rounded text-[11px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#185abd]"
              />
            </div>

            {activeTab === 'spell' ? (
              <form onSubmit={handleAddSpellSubmit} className="flex items-center gap-1">
                <input
                  type="text"
                  value={newTypo}
                  onChange={(e) => setNewTypo(e.target.value)}
                  placeholder="Typo"
                  className="w-1/2 px-2 py-1 bg-white border border-slate-200 rounded text-[11px] text-slate-700 focus:outline-none focus:border-[#185abd]"
                />
                <input
                  type="text"
                  value={newCorrection}
                  onChange={(e) => setNewCorrection(e.target.value)}
                  placeholder="Fix"
                  className="w-1/2 px-2 py-1 bg-white border border-slate-200 rounded text-[11px] text-slate-700 focus:outline-none focus:border-[#185abd]"
                />
                <button
                  type="submit"
                  title="Add spell.json rule"
                  className="p-1.5 bg-[#185abd] hover:bg-[#114b9c] text-white rounded cursor-pointer shrink-0"
                >
                  <Plus size={12} />
                </button>
              </form>
            ) : (
              <form onSubmit={handleAddIgnoreSubmit} className="flex items-center gap-1">
                <input
                  type="text"
                  value={newIgnoreWord}
                  onChange={(e) => setNewIgnoreWord(e.target.value)}
                  placeholder="Word to ignore..."
                  className="flex-1 px-2 py-1 bg-white border border-slate-200 rounded text-[11px] text-slate-700 focus:outline-none focus:border-[#185abd]"
                />
                <button
                  type="submit"
                  title="Add word to ignore.json"
                  className="p-1.5 bg-[#185abd] hover:bg-[#114b9c] text-white rounded cursor-pointer shrink-0"
                >
                  <Plus size={12} />
                </button>
              </form>
            )}

            <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200 rounded">
              {activeTab === 'spell' ? (
                filteredSpellEntries.length === 0 ? (
                  <p className="py-3 text-center text-[10.5px] text-slate-400">
                    No matching rules
                  </p>
                ) : (
                  filteredSpellEntries.slice(0, MAX_VISIBLE_RULES).map(([typo, entry]) => (
                    <div
                      key={typo}
                      className="flex items-center justify-between gap-1.5 px-2 py-1 text-[10.5px] hover:bg-slate-50"
                    >
                      <span className="truncate text-slate-700">
                        <span className="font-semibold text-rose-700">{typo}</span>
                        <span className="text-slate-400 mx-1">→</span>
                        <span className="font-semibold text-[#185abd]">{entry.correction}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteSpellRule(typo)}
                        title={`Delete "${typo}" rule`}
                        className="text-slate-400 hover:text-red-600 p-0.5 rounded cursor-pointer shrink-0"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))
                )
              ) : filteredIgnoreWords.length === 0 ? (
                <p className="py-3 text-center text-[10.5px] text-slate-400">
                  No ignored words
                </p>
              ) : (
                filteredIgnoreWords.slice(0, MAX_VISIBLE_RULES).map((word) => (
                  <div
                    key={word}
                    className="flex items-center justify-between gap-1.5 px-2 py-1 text-[10.5px] hover:bg-slate-50"
                  >
                    <span className="truncate font-medium text-slate-700">{word}</span>
                    <button
                      type="button"
                      onClick={() => onDeleteIgnoreWord(word)}
                      title={`Remove "${word}" from ignore.json`}
                      className="text-slate-400 hover:text-red-600 p-0.5 rounded cursor-pointer shrink-0"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))
              )}
              {((activeTab === 'spell' && filteredSpellEntries.length > MAX_VISIBLE_RULES) ||
                (activeTab === 'ignore' && filteredIgnoreWords.length > MAX_VISIBLE_RULES)) && (
                <p className="px-2 py-1 text-[9.5px] text-slate-400 text-center bg-slate-50">
                  Showing first {MAX_VISIBLE_RULES} — type above to filter more
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[10px] text-slate-500">
        <span className="flex items-center space-x-1">
          <Shield size={11} className="text-[#185abd]" />
          <span>Auto-learn ON</span>
        </span>
        <div className="flex items-center space-x-2.5">
          <button
            type="button"
            onClick={() => handleResetClick('spell')}
            className={`font-semibold cursor-pointer ${
              confirmResetTarget === 'spell'
                ? 'text-red-600 underline'
                : 'text-slate-500 hover:text-red-600 hover:underline'
            }`}
          >
            {confirmResetTarget === 'spell' ? 'Confirm Reset?' : 'Reset spell.json'}
          </button>
          <button
            type="button"
            onClick={() => handleResetClick('ignore')}
            className={`font-semibold cursor-pointer ${
              confirmResetTarget === 'ignore'
                ? 'text-red-600 underline'
                : 'text-slate-500 hover:text-red-600 hover:underline'
            }`}
          >
            {confirmResetTarget === 'ignore' ? 'Confirm Reset?' : 'Reset ignore.json'}
          </button>
        </div>
      </div>
    </div>
  );
};
