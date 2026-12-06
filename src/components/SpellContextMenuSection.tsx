import React from 'react';
import { Editor } from '@tiptap/react';
import { Check, CheckCheck, EyeOff, Sparkles, BookOpenCheck } from 'lucide-react';
import {
  ClickedSpellTarget,
  acceptSpellContextSuggestion,
  acceptSpellContextSuggestionAll,
  ignoreSpellContextWord,
} from '../utils/spellHighlightManager';

interface SpellContextMenuSectionProps {
  editor: Editor;
  spellTarget: ClickedSpellTarget;
  onClose: () => void;
  onOpenSpellCheckPane?: () => void;
}

export const SpellContextMenuSection: React.FC<SpellContextMenuSectionProps> = ({
  editor,
  spellTarget,
  onClose,
  onOpenSpellCheckPane,
}) => {
  const validSpellSuggestions = spellTarget.issue.suggestions.filter(
    (s) => Boolean(s) && s !== 'Correction unavailable' && s.trim() !== spellTarget.word.trim()
  );
  const occCount = spellTarget.issue.occurrences?.length || 1;

  return (
    <div className="px-3 py-2.5 bg-rose-50/70 border-b border-rose-200/80 rounded-t-xl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <BookOpenCheck size={14} className="text-rose-600 shrink-0" />
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-rose-800">
            Spelling:
          </span>
          <span className="text-xs font-bold text-rose-700 truncate">
            &ldquo;{spellTarget.word}&rdquo;
          </span>
          {occCount > 1 && (
            <span
              className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-rose-200/70 text-rose-900 shrink-0"
              title={`${occCount} occurrences in document`}
            >
              {occCount}×
            </span>
          )}
          {spellTarget.issue.source !== 'api' && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-blue-100/80 text-[#185abd] shrink-0">
              <Sparkles size={9} />
              spell.json
            </span>
          )}
        </div>
        {onOpenSpellCheckPane && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSpellCheckPane();
            }}
            className="text-[10.5px] font-semibold text-[#185abd] hover:underline cursor-pointer shrink-0"
          >
            Spell Check v2
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 mt-2">
        {validSpellSuggestions.length > 0 ? (
          validSpellSuggestions.slice(0, 5).map((sug) => (
            <button
              key={sug}
              type="button"
              onClick={() => {
                acceptSpellContextSuggestion(editor, spellTarget, sug);
                onClose();
              }}
              title={`Replace this "${spellTarget.word}" with "${sug}" & learn in spell.json`}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#185abd] hover:bg-[#114b9c] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
            >
              <Check size={12} className="shrink-0" />
              <span>{sug}</span>
            </button>
          ))
        ) : (
          <span className="text-[11px] text-neutral-500 italic pr-1">
            No automatic suggestions
          </span>
        )}

        <button
          type="button"
          onClick={() => {
            ignoreSpellContextWord(editor, spellTarget);
            onClose();
          }}
          title={`Add "${spellTarget.word}" to ignore.json & hide highlights`}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-neutral-100 text-neutral-700 border border-neutral-300 text-xs font-semibold transition-colors cursor-pointer ml-auto"
        >
          <EyeOff size={12} className="text-neutral-500 shrink-0" />
          <span>Ignore (ignore.json)</span>
        </button>
      </div>

      {occCount > 1 && validSpellSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-1.5 border-t border-rose-200/70">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-rose-800/80">
            <CheckCheck size={11} className="text-rose-600" />
            <span>Replace all ({occCount}×):</span>
          </span>
          {validSpellSuggestions.slice(0, 3).map((sug) => (
            <button
              key={`all-${sug}`}
              type="button"
              onClick={() => {
                void acceptSpellContextSuggestionAll(editor, spellTarget, sug);
                onClose();
              }}
              title={`Replace all ${occCount} occurrences of "${spellTarget.word}" with "${sug}"`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white hover:bg-blue-50 text-[#185abd] border border-blue-200/90 text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <span>{sug}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
