/**
 * spellHighlightManager.ts
 * Modular, lazy-loaded Spell Check v2 coordinator shared between:
 * - Background idle inline editor highlights (ProseMirror Decorations)
 * - Smart Right-Click Context Menu quick fixes & ignore
 * - Spell Check v2 Sidebar
 */

import type { Editor } from '@tiptap/react';
import type { RangeSpan } from './smartSpellFilter';
import type { SpellIssue, SpellOccurrence } from './spellCheckEngine';
import {
  SpellJsonFile,
  IgnoreJsonFile,
  loadSpellDictionary,
  saveSpellDictionary,
  loadIgnoreDictionary,
  saveIgnoreDictionary,
  createDefaultSpellDictionary,
  createDefaultIgnoreDictionary,
  learnAcceptedCorrection,
  learnAcceptedCorrectionsBatch,
  learnIgnoredWord,
  learnIgnoredWordsBatch,
  upsertSpellDictionaryEntry,
  removeSpellDictionaryEntry,
  removeIgnoredWord,
  clearVerifiedCleanWords,
} from './spellDictionaries';
import {
  spellCheckHighlightPluginKey,
  updateSpellDecorations,
} from '../extensions/SpellCheckHighlight';

const STORAGE_IGNORE_SYMBOLS = 'word_spell_ignore_symbols';
const STORAGE_IGNORE_UPPERCASE = 'word_spell_ignore_uppercase';
const STORAGE_LANG = 'word_spell_v2_lang';

export interface ClickedSpellTarget {
  issue: SpellIssue;
  word: string;
  pmFrom: number;
  pmTo: number;
}

export interface SpellManagerSnapshot {
  isActive: boolean;
  issues: SpellIssue[];
  skippedRanges: RangeSpan[];
  selectedLang: string;
  ignoreSymbols: boolean;
  ignoreUppercase: boolean;
  isChecking: boolean;
  hasChecked: boolean;
  statusNotification: string | null;
  warningNotice: string | null;
  spellDict: SpellJsonFile;
  ignoreDict: IgnoreJsonFile;
}

function readBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    return raw !== null ? raw === 'true' : fallback;
  } catch {
    return fallback;
  }
}

function readLangPref(): string {
  try {
    return localStorage.getItem(STORAGE_LANG) || 'auto';
  } catch {
    return 'auto';
  }
}

const listeners = new Set<() => void>();
let bgDebounceTimer: number | null = null;
let bgIdleCallbackId: number | null = null;
let activeAbortController: AbortController | null = null;
let notifyTimer: number | null = null;

let state: SpellManagerSnapshot = {
  isActive: false,
  issues: [],
  skippedRanges: [],
  selectedLang: readLangPref(),
  ignoreSymbols: readBoolPref(STORAGE_IGNORE_SYMBOLS, true),
  ignoreUppercase: readBoolPref(STORAGE_IGNORE_UPPERCASE, true),
  isChecking: false,
  hasChecked: false,
  statusNotification: null,
  warningNotice: null,
  spellDict: loadSpellDictionary(),
  ignoreDict: loadIgnoreDictionary(),
};

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function setTransientNotification(msg: string | null): void {
  state = { ...state, statusNotification: msg };
  emitChange();

  if (notifyTimer !== null) {
    window.clearTimeout(notifyTimer);
    notifyTimer = null;
  }
  if (msg) {
    notifyTimer = window.setTimeout(() => {
      state = { ...state, statusNotification: null };
      emitChange();
    }, 3400);
  }
}

export function subscribeSpellManager(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSpellManagerState(): SpellManagerSnapshot {
  return state;
}

export function dismissSpellWarningNotice(): void {
  if (!state.warningNotice) return;
  state = { ...state, warningNotice: null };
  emitChange();
}

export function showSpellNotification(msg: string): void {
  setTransientNotification(msg);
}

export function selectIssueSuggestionInStore(issueId: string, suggestion: string): void {
  state = {
    ...state,
    issues: state.issues.map((iss) =>
      iss.id === issueId ? { ...iss, selectedSuggestion: suggestion } : iss
    ),
  };
  emitChange();
}

export function clearSpellIssuesView(editor: Editor | null): void {
  state = { ...state, issues: [] };
  if (editor) {
    updateSpellDecorations(editor, []);
  }
  setTransientNotification('Cleared proofing list from view');
}

export function activateSpellChecker(): void {
  if (state.isActive) return;
  state = { ...state, isActive: true };
  emitChange();
}

export function deactivateSpellChecker(editor: Editor | null): void {
  cancelPendingBackgroundSpellCheck();
  state = {
    ...state,
    isActive: false,
    isChecking: false,
    issues: [],
    statusNotification: null,
  };
  if (editor) {
    updateSpellDecorations(editor, []);
  }
  emitChange();
}

/**
 * Lazy-load the Spell Check v2 engine and run a check (local dictionaries + delta cache + API only if needed).
 * Only activates decorations while Spell Check v2 is open (isActive).
 */
export async function runSpellCheckNow(
  editor: Editor | null,
  overrides?: {
    lang?: string;
    symbols?: boolean;
    uppercase?: boolean;
    spell?: SpellJsonFile;
    ignore?: IgnoreJsonFile;
    forceRefresh?: boolean;
    silentStatus?: boolean;
  }
): Promise<void> {
  if (!editor || editor.isDestroyed) return;

  activeAbortController?.abort();
  const controller = new AbortController();
  activeAbortController = controller;

  const lang = overrides?.lang ?? state.selectedLang;
  const symbols = overrides?.symbols ?? state.ignoreSymbols;
  const uppercase = overrides?.uppercase ?? state.ignoreUppercase;
  const spellDict = overrides?.spell ?? state.spellDict;
  const ignoreDict = overrides?.ignore ?? state.ignoreDict;

  state = {
    ...state,
    isActive: true,
    selectedLang: lang,
    ignoreSymbols: symbols,
    ignoreUppercase: uppercase,
    spellDict,
    ignoreDict,
    isChecking: true,
  };
  emitChange();

  try {
    const { runSmartSpellCheck } = await import('./spellCheckEngine');
    if (controller.signal.aborted || editor.isDestroyed || !state.isActive) return;

    const result = await runSmartSpellCheck({
      editor,
      selectedLang: lang,
      ignoreSymbols: symbols,
      ignoreUppercase: uppercase,
      spellDict,
      ignoreDict,
      signal: controller.signal,
      forceRefresh: overrides?.forceRefresh ?? false,
    });

    if (
      result.aborted ||
      controller.signal.aborted ||
      editor.isDestroyed ||
      !state.isActive
    ) {
      return;
    }

    state = {
      ...state,
      issues: result.issues,
      skippedRanges: result.skippedRanges,
      warningNotice: result.warningNotice,
      hasChecked: true,
      isChecking: false,
    };

    updateSpellDecorations(editor, result.issues);

    if (overrides?.silentStatus) {
      emitChange();
    } else {
      setTransientNotification(result.statusNotification);
    }
  } catch {
    if (!controller.signal.aborted) {
      state = { ...state, isChecking: false };
      emitChange();
    }
  }
}

/**
 * Schedule an idle, lazy-loaded background spell check after typing stops (ONLY when Spell Check v2 is active).
 */
export function scheduleBackgroundSpellCheck(editor: Editor | null, delayMs = 1250): void {
  if (!state.isActive || !editor || editor.isDestroyed || !editor.isEditable) return;

  if (bgDebounceTimer !== null) {
    window.clearTimeout(bgDebounceTimer);
    bgDebounceTimer = null;
  }
  if (bgIdleCallbackId !== null && typeof (window as any).cancelIdleCallback === 'function') {
    (window as any).cancelIdleCallback(bgIdleCallbackId);
    bgIdleCallbackId = null;
  }

  bgDebounceTimer = window.setTimeout(() => {
    bgDebounceTimer = null;
    if (!state.isActive || editor.isDestroyed || !editor.isEditable) return;

    const trigger = () => {
      bgIdleCallbackId = null;
      if (state.isActive && !editor.isDestroyed && editor.isEditable) {
        void runSpellCheckNow(editor, { silentStatus: true });
      }
    };

    if (typeof (window as any).requestIdleCallback === 'function') {
      bgIdleCallbackId = (window as any).requestIdleCallback(trigger, { timeout: 600 });
    } else {
      trigger();
    }
  }, delayMs);
}

export function cancelPendingBackgroundSpellCheck(): void {
  if (bgDebounceTimer !== null) {
    window.clearTimeout(bgDebounceTimer);
    bgDebounceTimer = null;
  }
  if (bgIdleCallbackId !== null && typeof (window as any).cancelIdleCallback === 'function') {
    (window as any).cancelIdleCallback(bgIdleCallbackId);
    bgIdleCallbackId = null;
  }
  activeAbortController?.abort();
}

export function setSpellLanguageAndCheck(editor: Editor | null, lang: string): void {
  try {
    localStorage.setItem(STORAGE_LANG, lang);
  } catch {
    // ignore
  }
  void runSpellCheckNow(editor, { lang });
}

export function toggleSpellIgnoreSymbols(editor: Editor | null): void {
  const nextVal = !state.ignoreSymbols;
  try {
    localStorage.setItem(STORAGE_IGNORE_SYMBOLS, String(nextVal));
  } catch {
    // ignore
  }
  void runSpellCheckNow(editor, { symbols: nextVal });
}

export function toggleSpellIgnoreUppercase(editor: Editor | null): void {
  const nextVal = !state.ignoreUppercase;
  try {
    localStorage.setItem(STORAGE_IGNORE_UPPERCASE, String(nextVal));
  } catch {
    // ignore
  }
  void runSpellCheckNow(editor, { uppercase: nextVal });
}

/**
 * Resolve which highlighted spelling mistake the user right-clicked on (if any).
 */
export function findClickedSpellTarget(
  editor: Editor | null,
  clientX: number,
  clientY: number,
  targetEl: HTMLElement | null
): ClickedSpellTarget | null {
  if (!state.isActive || !editor || editor.isDestroyed || !editor.view || state.issues.length === 0) {
    return null;
  }

  const doc = editor.state.doc;
  const maxSize = doc.content.size;
  const decos = spellCheckHighlightPluginKey.getState(editor.state);

  // 1. Resolve ProseMirror position under cursor
  let clickPos: number | null = null;
  try {
    const coords = editor.view.posAtCoords({ left: clientX, top: clientY });
    if (coords && typeof coords.pos === 'number') {
      clickPos = coords.pos;
    }
  } catch {
    // ignore
  }

  const spanEl = targetEl?.closest?.('[data-spell-issue-id]') as HTMLElement | null;
  const domIssueId = spanEl?.getAttribute('data-spell-issue-id');
  const domWord = spanEl?.getAttribute('data-spell-word');

  // 2. Match exact live ProseMirror Decoration range containing clickPos or matching DOM word
  if (decos) {
    const liveDecos =
      clickPos !== null
        ? decos.find(Math.max(0, clickPos - 1), Math.min(maxSize, clickPos + 1))
        : [];

    for (const d of liveDecos) {
      const issueId = d.spec?.issueId;
      const issue = state.issues.find((i) => i.id === issueId);
      if (!issue) continue;
      if (d.from < 0 || d.to <= d.from || d.to > maxSize) continue;
      try {
        const word = doc.textBetween(d.from, d.to);
        if (word.trim().toLowerCase() === issue.word.toLowerCase()) {
          return {
            issue,
            word,
            pmFrom: d.from,
            pmTo: d.to,
          };
        }
      } catch {
        // continue
      }
    }

    if (domIssueId) {
      const allDecos = decos.find();
      const matchedIssue = state.issues.find((i) => i.id === domIssueId);
      if (matchedIssue) {
        for (const d of allDecos) {
          if (d.spec?.issueId !== domIssueId) continue;
          try {
            const word = doc.textBetween(d.from, d.to);
            if (!domWord || word.trim().toLowerCase() === domWord.trim().toLowerCase()) {
              return {
                issue: matchedIssue,
                word,
                pmFrom: d.from,
                pmTo: d.to,
              };
            }
          } catch {
            // continue
          }
        }
      }
    }
  }

  // 3. Fallback: inspect issue.occurrences directly if clickPos is known
  if (clickPos !== null) {
    for (const issue of state.issues) {
      const occs: SpellOccurrence[] =
        issue.occurrences && issue.occurrences.length > 0
          ? issue.occurrences
          : issue.pmFrom !== undefined && issue.pmTo !== undefined
          ? [
              {
                pmFrom: issue.pmFrom,
                pmTo: issue.pmTo,
                word: issue.word,
                offset: issue.offset ?? 0,
                length: issue.length ?? issue.word.length,
              },
            ]
          : [];

      for (const occ of occs) {
        if (clickPos >= occ.pmFrom && clickPos <= occ.pmTo && occ.pmTo <= maxSize) {
          try {
            const slice = doc.textBetween(occ.pmFrom, occ.pmTo);
            if (slice.trim().toLowerCase() === issue.word.toLowerCase()) {
              return {
                issue,
                word: slice,
                pmFrom: occ.pmFrom,
                pmTo: occ.pmTo,
              };
            }
          } catch {
            // continue
          }
        }
      }
    }
  }

  return null;
}

/**
 * Right-click menu action: Replace clicked spelling mistake, learn rule in spell.json, update highlights immediately.
 */
export function acceptSpellContextSuggestion(
  editor: Editor | null,
  target: ClickedSpellTarget,
  chosenSuggestion: string
): void {
  if (!editor || editor.isDestroyed) return;
  if (!chosenSuggestion || chosenSuggestion === 'Correction unavailable') return;

  let replaceFrom = target.pmFrom;
  let replaceTo = target.pmTo;

  try {
    const slice = editor.state.doc.textBetween(replaceFrom, replaceTo);
    if (slice.trim().toLowerCase() !== target.word.trim().toLowerCase()) {
      return;
    }
  } catch {
    return;
  }

  // Replace exact occurrence in ProseMirror
  const tr = editor.state.tr.insertText(chosenSuggestion, replaceFrom, replaceTo);
  editor.view.dispatch(tr);

  // Learn into spell.json
  const { nextDict: updatedSpell, learned } = learnAcceptedCorrection(
    state.spellDict,
    target.word,
    chosenSuggestion,
    target.issue.suggestions
  );

  const delta = chosenSuggestion.length - (replaceTo - replaceFrom);
  const nextSpellDict = learned ? updatedSpell : state.spellDict;

  // Update remaining occurrences & issues cleanly
  const nextIssues: SpellIssue[] = [];
  for (const iss of state.issues) {
    if (iss.id === target.issue.id) {
      const remainingOccs = (iss.occurrences || [])
        .filter((occ) => !(occ.pmFrom === replaceFrom && occ.pmTo === replaceTo))
        .map((occ) =>
          occ.pmFrom >= replaceTo && delta !== 0
            ? { ...occ, pmFrom: occ.pmFrom + delta, pmTo: occ.pmTo + delta }
            : occ
        );

      if (remainingOccs.length > 0) {
        nextIssues.push({
          ...iss,
          pmFrom: remainingOccs[0].pmFrom,
          pmTo: remainingOccs[0].pmTo,
          occurrences: remainingOccs,
        });
      }
      continue;
    }

    const shiftedOccs = iss.occurrences?.map((occ) =>
      occ.pmFrom >= replaceTo && delta !== 0
        ? { ...occ, pmFrom: occ.pmFrom + delta, pmTo: occ.pmTo + delta }
        : occ
    );
    nextIssues.push({
      ...iss,
      pmFrom:
        iss.pmFrom !== undefined && iss.pmFrom >= replaceTo && delta !== 0
          ? iss.pmFrom + delta
          : iss.pmFrom,
      pmTo:
        iss.pmTo !== undefined && iss.pmTo >= replaceTo && delta !== 0
          ? iss.pmTo + delta
          : iss.pmTo,
      occurrences: shiftedOccs,
    });
  }

  state = {
    ...state,
    spellDict: nextSpellDict,
    issues: nextIssues,
  };
  updateSpellDecorations(editor, nextIssues);
  setTransientNotification(
    learned
      ? `Replaced "${target.word}" → "${chosenSuggestion}" (learned in spell.json)`
      : `Replaced "${target.word}" with "${chosenSuggestion}"`
  );
}

/**
 * Right-click menu action: Replace ALL occurrences of clicked spelling mistake, learn rule in spell.json, update highlights.
 */
export async function acceptSpellContextSuggestionAll(
  editor: Editor | null,
  target: ClickedSpellTarget,
  chosenSuggestion: string
): Promise<void> {
  if (!editor || editor.isDestroyed) return;
  if (
    !chosenSuggestion ||
    chosenSuggestion === 'Correction unavailable' ||
    chosenSuggestion.trim() === target.word.trim()
  ) {
    return;
  }

  const issueForAll: SpellIssue = {
    ...target.issue,
    selectedSuggestion: chosenSuggestion,
  };

  const { applySpellReplacementToEditor } = await import('./spellCheckEngine');
  const { replacedCount, delta, matches } = applySpellReplacementToEditor(
    editor,
    issueForAll,
    state.skippedRanges
  );

  const { nextDict: updatedSpell, learned } = learnAcceptedCorrection(
    state.spellDict,
    target.word,
    chosenSuggestion,
    target.issue.suggestions
  );

  const nextSpellDict = learned ? updatedSpell : state.spellDict;
  const targetLower = target.word.trim().toLowerCase();
  const nextIssues = state.issues
    .filter((i) => i.id !== target.issue.id && i.word.trim().toLowerCase() !== targetLower)
    .map((iss) => {
      if (replacedCount === 0 || delta === 0) return iss;
      const shiftForPos = (p: number) =>
        matches.filter((rep) => rep.to <= p).length * delta;
      return {
        ...iss,
        pmFrom: iss.pmFrom !== undefined ? iss.pmFrom + shiftForPos(iss.pmFrom) : undefined,
        pmTo: iss.pmTo !== undefined ? iss.pmTo + shiftForPos(iss.pmTo) : undefined,
        occurrences: iss.occurrences?.map((occ) => ({
          ...occ,
          pmFrom: occ.pmFrom + shiftForPos(occ.pmFrom),
          pmTo: occ.pmTo + shiftForPos(occ.pmTo),
        })),
      };
    });

  state = {
    ...state,
    spellDict: nextSpellDict,
    issues: nextIssues,
  };
  updateSpellDecorations(editor, nextIssues);
  if (replacedCount > 0) {
    setTransientNotification(
      learned
        ? `Replaced ${replacedCount}× "${target.word}" → "${chosenSuggestion}" (learned in spell.json)`
        : `Replaced ${replacedCount}× "${target.word}" with "${chosenSuggestion}"`
    );
  }
}

/**
 * Right-click menu action: Ignore word, add to ignore.json, strip underlines across document with 0 API calls.
 */
export function ignoreSpellContextWord(
  editor: Editor | null,
  target: ClickedSpellTarget
): void {
  const targetLower = target.word.trim().toLowerCase();
  const { nextDict } = learnIgnoredWord(state.ignoreDict, target.word);
  const nextIssues = state.issues.filter(
    (iss) => iss.id !== target.issue.id && iss.word.trim().toLowerCase() !== targetLower
  );

  state = {
    ...state,
    ignoreDict: nextDict,
    issues: nextIssues,
  };
  if (editor) {
    updateSpellDecorations(editor, nextIssues);
  }
  setTransientNotification(`Ignored "${target.word}" (saved to ignore.json)`);
}

export async function acceptSingleIssueOccurrenceInSidebar(
  editor: Editor | null,
  issue: SpellIssue,
  occIndex = 0
): Promise<void> {
  if (!editor || editor.isDestroyed) return;
  const chosenSuggestion = issue.selectedSuggestion;
  if (
    !chosenSuggestion ||
    chosenSuggestion === 'Correction unavailable' ||
    chosenSuggestion.trim() === issue.word.trim()
  ) {
    return;
  }

  const { applySingleSpellOccurrenceToEditor } = await import('./spellCheckEngine');
  const { replaced, delta, pmFrom, pmTo } = applySingleSpellOccurrenceToEditor(
    editor,
    issue,
    occIndex
  );

  if (!replaced) {
    setTransientNotification(`Occurrence of "${issue.word}" not found`);
    return;
  }

  const { nextDict: updatedSpell, learned } = learnAcceptedCorrection(
    state.spellDict,
    issue.word,
    chosenSuggestion,
    issue.suggestions
  );

  const nextSpellDict = learned ? updatedSpell : state.spellDict;
  const nextIssues: SpellIssue[] = [];

  for (const iss of state.issues) {
    if (iss.id === issue.id) {
      const remainingOccs = (iss.occurrences || [])
        .filter((occ) => !(occ.pmFrom === pmFrom && occ.pmTo === pmTo))
        .map((occ) =>
          occ.pmFrom >= pmTo && delta !== 0
            ? { ...occ, pmFrom: occ.pmFrom + delta, pmTo: occ.pmTo + delta }
            : occ
        );

      if (remainingOccs.length > 0) {
        nextIssues.push({
          ...iss,
          pmFrom: remainingOccs[0].pmFrom,
          pmTo: remainingOccs[0].pmTo,
          occurrences: remainingOccs,
        });
      }
      continue;
    }

    const shiftedOccs = iss.occurrences?.map((occ) =>
      occ.pmFrom >= pmTo && delta !== 0
        ? { ...occ, pmFrom: occ.pmFrom + delta, pmTo: occ.pmTo + delta }
        : occ
    );
    nextIssues.push({
      ...iss,
      pmFrom:
        iss.pmFrom !== undefined && iss.pmFrom >= pmTo && delta !== 0
          ? iss.pmFrom + delta
          : iss.pmFrom,
      pmTo:
        iss.pmTo !== undefined && iss.pmTo >= pmTo && delta !== 0
          ? iss.pmTo + delta
          : iss.pmTo,
      occurrences: shiftedOccs,
    });
  }

  state = {
    ...state,
    spellDict: nextSpellDict,
    issues: nextIssues,
  };
  updateSpellDecorations(editor, nextIssues);
  setTransientNotification(
    learned
      ? `Replaced 1× "${issue.word}" → "${chosenSuggestion}" (learned in spell.json)`
      : `Replaced 1× "${issue.word}" with "${chosenSuggestion}"`
  );
}

export async function acceptIssueInSidebar(
  editor: Editor | null,
  issue: SpellIssue
): Promise<void> {
  if (!editor || editor.isDestroyed) return;
  if (
    !issue.selectedSuggestion ||
    issue.selectedSuggestion === 'Correction unavailable' ||
    issue.selectedSuggestion.trim() === issue.word.trim()
  ) {
    return;
  }
  const { applySpellReplacementToEditor } = await import('./spellCheckEngine');
  const { replacedCount, delta, matches } = applySpellReplacementToEditor(
    editor,
    issue,
    state.skippedRanges
  );

  const { nextDict: updatedSpell, learned } = learnAcceptedCorrection(
    state.spellDict,
    issue.word,
    issue.selectedSuggestion,
    issue.suggestions
  );

  const nextSpellDict = learned ? updatedSpell : state.spellDict;
  const nextIssues = state.issues
    .filter((i) => i.id !== issue.id)
    .map((iss) => {
      if (replacedCount === 0 || delta === 0) return iss;
      const shiftForPos = (p: number) =>
        matches.filter((rep) => rep.to <= p).length * delta;
      return {
        ...iss,
        pmFrom: iss.pmFrom !== undefined ? iss.pmFrom + shiftForPos(iss.pmFrom) : undefined,
        pmTo: iss.pmTo !== undefined ? iss.pmTo + shiftForPos(iss.pmTo) : undefined,
        occurrences: iss.occurrences?.map((occ) => ({
          ...occ,
          pmFrom: occ.pmFrom + shiftForPos(occ.pmFrom),
          pmTo: occ.pmTo + shiftForPos(occ.pmTo),
        })),
      };
    });

  state = {
    ...state,
    spellDict: nextSpellDict,
    issues: nextIssues,
  };
  updateSpellDecorations(editor, nextIssues);

  if (replacedCount > 0) {
    setTransientNotification(
      learned
        ? `Replaced "${issue.word}" → "${issue.selectedSuggestion}" (learned in spell.json)`
        : `Replaced "${issue.word}" with "${issue.selectedSuggestion}"`
    );
  } else {
    setTransientNotification(
      learned
        ? `Learned "${issue.word}" → "${issue.selectedSuggestion}" in spell.json`
        : `Word "${issue.word}" not found`
    );
  }
}

export function ignoreIssueInSidebar(editor: Editor | null, issueId: string): void {
  const target = state.issues.find((i) => i.id === issueId);
  let nextIgnore = state.ignoreDict;
  if (target) {
    const { nextDict } = learnIgnoredWord(state.ignoreDict, target.word);
    nextIgnore = nextDict;
  }

  const nextIssues = state.issues.filter((i) => i.id !== issueId);
  state = {
    ...state,
    ignoreDict: nextIgnore,
    issues: nextIssues,
  };
  if (editor) {
    updateSpellDecorations(editor, nextIssues);
  }
  if (target) {
    setTransientNotification(`Ignored "${target.word}" (saved to ignore.json)`);
  }
}

export function batchIgnoreAllIssues(editor: Editor | null): void {
  if (state.issues.length === 0) return;
  const count = state.issues.length;
  const { nextDict } = learnIgnoredWordsBatch(
    state.ignoreDict,
    state.issues.map((i) => i.word)
  );
  state = {
    ...state,
    ignoreDict: nextDict,
    issues: [],
  };
  if (editor) {
    updateSpellDecorations(editor, []);
  }
  setTransientNotification(`Ignored ${count} word${count > 1 ? 's' : ''} (saved to ignore.json)`);
}

export async function batchLearnAllIssues(editor: Editor | null): Promise<void> {
  if (!editor || editor.isDestroyed || state.issues.length === 0) return;

  const learnable = state.issues.filter(
    (iss) =>
      iss.selectedSuggestion &&
      iss.selectedSuggestion !== 'Correction unavailable' &&
      iss.selectedSuggestion.trim() !== iss.word.trim()
  );

  if (learnable.length === 0) {
    setTransientNotification('No valid suggestions available to learn in spell.json');
    return;
  }

  const { applySpellReplacementToEditor } = await import('./spellCheckEngine');
  let replacedWords = 0;
  for (const iss of learnable) {
    const { replacedCount } = applySpellReplacementToEditor(
      editor,
      iss,
      state.skippedRanges
    );
    if (replacedCount > 0) replacedWords++;
  }

  const { nextDict, learnedCount } = learnAcceptedCorrectionsBatch(
    state.spellDict,
    learnable.map((iss) => ({
      word: iss.word,
      correction: iss.selectedSuggestion,
      suggestions: iss.suggestions,
    }))
  );

  const learnedIds = new Set(learnable.map((iss) => iss.id));
  const nextIssues = state.issues.filter((iss) => !learnedIds.has(iss.id));

  state = {
    ...state,
    spellDict: learnedCount > 0 ? nextDict : state.spellDict,
    issues: nextIssues,
  };
  updateSpellDecorations(editor, nextIssues);
  setTransientNotification(
    `Learned ${learnedCount} rule${learnedCount > 1 ? 's' : ''} in spell.json${
      replacedWords > 0 ? ` · applied ${replacedWords}` : ''
    }`
  );
}

export async function resetIgnoreDictionaryAndRecheck(editor: Editor | null): Promise<void> {
  const count = state.ignoreDict.words.length;
  const resetDict = createDefaultIgnoreDictionary();
  saveIgnoreDictionary(resetDict);
  const { clearSpellEngineCache } = await import('./spellCheckEngine');
  clearSpellEngineCache();
  state = { ...state, ignoreDict: resetDict };
  setTransientNotification(`Reset ${count} word${count !== 1 ? 's' : ''} in ignore.json`);
  void runSpellCheckNow(editor, { ignore: resetDict });
}

export async function resetSpellDictionaryAndRecheck(editor: Editor | null): Promise<void> {
  const resetDict = createDefaultSpellDictionary();
  saveSpellDictionary(resetDict);
  clearVerifiedCleanWords();
  const { clearSpellEngineCache } = await import('./spellCheckEngine');
  clearSpellEngineCache();
  state = { ...state, spellDict: resetDict };
  setTransientNotification('Reset spell.json to default dictionary');
  void runSpellCheckNow(editor, { spell: resetDict });
}

export async function applyRestoredDictionariesAndRecheck(
  editor: Editor | null,
  nextSpell: SpellJsonFile,
  nextIgnore: IgnoreJsonFile,
  summary: string
): Promise<void> {
  const { clearSpellEngineCache } = await import('./spellCheckEngine');
  clearSpellEngineCache();
  state = {
    ...state,
    spellDict: nextSpell,
    ignoreDict: nextIgnore,
    warningNotice: null,
  };
  setTransientNotification(summary);
  void runSpellCheckNow(editor, { spell: nextSpell, ignore: nextIgnore });
}

export function setSpellWarningNotice(msg: string): void {
  state = { ...state, warningNotice: msg };
  emitChange();
}

export function addOrUpdateSpellRuleAndRecheck(
  editor: Editor | null,
  typoWord: string,
  correction: string
): boolean {
  const { nextDict, saved } = upsertSpellDictionaryEntry(
    state.spellDict,
    typoWord,
    correction
  );
  if (!saved) return false;
  state = { ...state, spellDict: nextDict, warningNotice: null };
  setTransientNotification(`Saved rule "${typoWord.trim().toLowerCase()}" → "${correction.trim()}"`);
  if (state.isActive && editor && !editor.isDestroyed) {
    void runSpellCheckNow(editor, { spell: nextDict, silentStatus: true });
  }
  return true;
}

export function deleteSpellRuleAndRecheck(
  editor: Editor | null,
  typoWord: string
): boolean {
  const { nextDict, removed } = removeSpellDictionaryEntry(state.spellDict, typoWord);
  if (!removed) return false;
  state = { ...state, spellDict: nextDict, warningNotice: null };
  setTransientNotification(`Removed "${typoWord}" from spell.json`);
  if (state.isActive && editor && !editor.isDestroyed) {
    void runSpellCheckNow(editor, { spell: nextDict, silentStatus: true });
  }
  return true;
}

export function addIgnoredWordAndRecheck(
  editor: Editor | null,
  word: string
): boolean {
  const { nextDict, added } = learnIgnoredWord(state.ignoreDict, word);
  if (!added) return false;
  const cleanLower = word.toLowerCase().trim();
  const nextIssues = state.issues.filter(
    (iss) => iss.word.trim().toLowerCase() !== cleanLower
  );
  state = { ...state, ignoreDict: nextDict, issues: nextIssues, warningNotice: null };
  if (editor) {
    updateSpellDecorations(editor, nextIssues);
  }
  setTransientNotification(`Added "${cleanLower}" to ignore.json`);
  return true;
}

export function deleteIgnoredWordAndRecheck(
  editor: Editor | null,
  word: string
): boolean {
  const { nextDict, removed } = removeIgnoredWord(state.ignoreDict, word);
  if (!removed) return false;
  state = { ...state, ignoreDict: nextDict, warningNotice: null };
  setTransientNotification(`Removed "${word}" from ignore.json`);
  if (state.isActive && editor && !editor.isDestroyed) {
    void runSpellCheckNow(editor, { ignore: nextDict, silentStatus: true });
  }
  return true;
}
