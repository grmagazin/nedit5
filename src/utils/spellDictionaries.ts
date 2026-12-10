/**
 * spellDictionaries.ts
 * Manages Spell Check v2 smart local dictionaries:
 * - spell.json  (auto-learned typo -> correction mappings & custom accepted corrections)
 * - ignore.json (auto-learned ignored words & domain exceptions)
 * Includes localStorage persistence, auto-learning, pre-API matching, and JSON backup/restore.
 */

export interface SpellDictionaryEntry {
  correction: string;
  suggestions: string[];
  count: number;
  source: 'system' | 'learned' | 'restored';
  updatedAt: string;
}

export interface SpellJsonFile {
  version: 2;
  type: 'spell-dictionary';
  updatedAt: string;
  entries: Record<string, SpellDictionaryEntry>;
}

export interface IgnoreJsonFile {
  version: 2;
  type: 'ignore-dictionary';
  updatedAt: string;
  words: string[];
}

export interface SpellBackupBundle {
  version: 2;
  type: 'spell-check-v2-backup';
  exportedAt: string;
  spell: SpellJsonFile;
  ignore: IgnoreJsonFile;
}

export const SPELL_JSON_STORAGE_KEY = 'word_spell_v2_spell_json';
export const IGNORE_JSON_STORAGE_KEY = 'word_spell_v2_ignore_json';
export const LEGACY_IGNORED_WORDS_KEY = 'word_spell_ignored_words';
export const VERIFIED_CLEAN_STORAGE_KEY = 'word_spell_v2_verified_clean_v1';

const MAX_VERIFIED_CLEAN_PER_LANG = 2500;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const SEED_TIMESTAMP = '2026-11-27T00:00:00.000Z';

const DEFAULT_SPELL_PAIRS: Record<string, string[]> = {
  targer: ['larger', 'target', 'Target', 'tagger', 'tarter'],
  comand: ['command', 'common'],
  paragrap: ['paragraph', 'paragraphs', 'paragraphic'],
  pargrgraph: ['paragraph', 'paragraphs'],
  paragrph: ['paragraph', 'paragraphs'],
  paragraf: ['paragraph', 'paragraphs'],
  selecton: ['selection', 'selections', 'section'],
  selecction: ['selection', 'selections'],
  selectin: ['selection', 'select in'],
  seletion: ['selection', 'sedition', 'section'],
  teaget: ['target', 'tea get'],
  lemect: ['select', 'detect'],
  foculed: ['focused', 'fouled'],
  ech: ['each', 'echo'],
  exelent: ['excellent'],
  libraies: ['libraries'],
  cheker: ['checker'],
  aligment: ['alignment'],
  sute: ['sure', 'suite'],
  ececute: ['execute'],
  dont: ["don't"],
  wont: ["won't"],
  recieve: ['receive'],
  seperate: ['separate'],
  untill: ['until'],
  occured: ['occurred'],
  truely: ['truly'],
  wich: ['which'],
  definately: ['definitely'],
};

export function createDefaultSpellDictionary(): SpellJsonFile {
  const entries: Record<string, SpellDictionaryEntry> = {};
  for (const [typo, sugs] of Object.entries(DEFAULT_SPELL_PAIRS)) {
    entries[typo] = {
      correction: sugs[0],
      suggestions: [...sugs],
      count: 1,
      source: 'system',
      updatedAt: SEED_TIMESTAMP,
    };
  }
  return {
    version: 2,
    type: 'spell-dictionary',
    updatedAt: SEED_TIMESTAMP,
    entries,
  };
}

export function createDefaultIgnoreDictionary(): IgnoreJsonFile {
  return {
    version: 2,
    type: 'ignore-dictionary',
    updatedAt: SEED_TIMESTAMP,
    words: [],
  };
}

function sanitizeSpellEntries(rawEntries: unknown): Record<string, SpellDictionaryEntry> {
  const clean: Record<string, SpellDictionaryEntry> = {};
  if (!rawEntries || typeof rawEntries !== 'object' || Array.isArray(rawEntries)) {
    return clean;
  }

  for (const [rawKey, rawVal] of Object.entries(rawEntries as Record<string, unknown>)) {
    const key = String(rawKey).toLowerCase().trim();
    if (!key || key.length > 100 || FORBIDDEN_KEYS.has(key)) continue;

    if (typeof rawVal === 'string') {
      const corr = rawVal.trim();
      if (!corr || corr.length > 120) continue;
      clean[key] = {
        correction: corr,
        suggestions: [corr],
        count: 1,
        source: 'restored',
        updatedAt: new Date().toISOString(),
      };
      continue;
    }

    if (Array.isArray(rawVal)) {
      const sugs = rawVal
        .map((s) => String(s).trim())
        .filter((s) => Boolean(s) && s.length <= 120);
      if (sugs.length === 0) continue;
      clean[key] = {
        correction: sugs[0],
        suggestions: Array.from(new Set(sugs)).slice(0, 8),
        count: 1,
        source: 'restored',
        updatedAt: new Date().toISOString(),
      };
      continue;
    }

    if (rawVal && typeof rawVal === 'object') {
      const obj = rawVal as Record<string, unknown>;
      const correction = typeof obj.correction === 'string' ? obj.correction.trim() : '';
      const rawSugs = Array.isArray(obj.suggestions)
        ? obj.suggestions.map((s) => String(s).trim()).filter((s) => Boolean(s) && s.length <= 120)
        : [];
      const mergedSugs = Array.from(
        new Set(correction ? [correction, ...rawSugs] : rawSugs)
      ).slice(0, 8);
      if (mergedSugs.length === 0) continue;

      const sourceVal =
        obj.source === 'system' || obj.source === 'learned' || obj.source === 'restored'
          ? obj.source
          : 'restored';

      clean[key] = {
        correction: mergedSugs[0],
        suggestions: mergedSugs,
        count: typeof obj.count === 'number' && obj.count > 0 ? Math.floor(obj.count) : 1,
        source: sourceVal,
        updatedAt:
          typeof obj.updatedAt === 'string' && obj.updatedAt
            ? obj.updatedAt
            : new Date().toISOString(),
      };
    }
  }

  return clean;
}

function sanitizeIgnoreWords(rawWords: unknown): string[] {
  if (!Array.isArray(rawWords)) return [];
  const set = new Set<string>();
  for (const item of rawWords) {
    if (typeof item !== 'string') continue;
    const w = item.toLowerCase().trim();
    if (!w || w.length > 100 || FORBIDDEN_KEYS.has(w)) continue;
    set.add(w);
  }
  return Array.from(set).sort();
}

export function loadSpellDictionary(): SpellJsonFile {
  try {
    const raw = localStorage.getItem(SPELL_JSON_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const entries = sanitizeSpellEntries(parsed.entries ?? parsed);
        return {
          version: 2,
          type: 'spell-dictionary',
          updatedAt:
            typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
          entries,
        };
      }
    }
  } catch (err) {
    console.warn('Failed to load spell.json from localStorage:', err);
  }
  const defaults = createDefaultSpellDictionary();
  saveSpellDictionary(defaults);
  return defaults;
}

export function saveSpellDictionary(dict: SpellJsonFile): void {
  try {
    const payload: SpellJsonFile = {
      version: 2,
      type: 'spell-dictionary',
      updatedAt: dict.updatedAt || new Date().toISOString(),
      entries: dict.entries,
    };
    localStorage.setItem(SPELL_JSON_STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('Failed to save spell.json to localStorage:', err);
  }
}

export function loadIgnoreDictionary(): IgnoreJsonFile {
  const merged = new Set<string>();
  let updatedAt = SEED_TIMESTAMP;

  try {
    const raw = localStorage.getItem(IGNORE_JSON_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const w of sanitizeIgnoreWords(parsed.words ?? (Array.isArray(parsed) ? parsed : []))) {
          merged.add(w);
        }
        if (typeof parsed.updatedAt === 'string') {
          updatedAt = parsed.updatedAt;
        }
      }
    }
  } catch (err) {
    console.warn('Failed to load ignore.json from localStorage:', err);
  }

  // Merge any legacy ignored words seamlessly
  try {
    const legacyRaw = localStorage.getItem(LEGACY_IGNORED_WORDS_KEY);
    if (legacyRaw) {
      const parsedLegacy = JSON.parse(legacyRaw);
      for (const w of sanitizeIgnoreWords(parsedLegacy)) {
        merged.add(w);
      }
    }
  } catch {
    // Ignore malformed legacy storage
  }

  return {
    version: 2,
    type: 'ignore-dictionary',
    updatedAt,
    words: Array.from(merged).sort(),
  };
}

export function saveIgnoreDictionary(dict: IgnoreJsonFile): void {
  const words = sanitizeIgnoreWords(dict.words);
  const payload: IgnoreJsonFile = {
    version: 2,
    type: 'ignore-dictionary',
    updatedAt: dict.updatedAt || new Date().toISOString(),
    words,
  };
  try {
    localStorage.setItem(IGNORE_JSON_STORAGE_KEY, JSON.stringify(payload));
    localStorage.setItem(LEGACY_IGNORED_WORDS_KEY, JSON.stringify(words));
  } catch (err) {
    console.warn('Failed to save ignore.json to localStorage:', err);
  }
}

/**
 * Auto-learn when the user clicks Accept on a spell issue:
 * Adds or updates the typo -> correction mapping in spell.json.
 */
export function learnAcceptedCorrection(
  current: SpellJsonFile,
  typoWord: string,
  chosenCorrection: string,
  allSuggestions: string[] = []
): { nextDict: SpellJsonFile; learned: boolean } {
  const key = typoWord.toLowerCase().trim();
  const correction = chosenCorrection.trim();

  if (
    !key ||
    !correction ||
    FORBIDDEN_KEYS.has(key) ||
    correction === 'Correction unavailable' ||
    key.length > 100 ||
    correction.length > 120
  ) {
    return { nextDict: current, learned: false };
  }

  // Only learn when the user picked an actual spelling correction (never case-only sentence-start variants)
  if (typoWord.trim() === correction || key === correction.toLowerCase()) {
    return { nextDict: current, learned: false };
  }

  const now = new Date().toISOString();
  const existing = current.entries[key];
  const mergedSuggestions = Array.from(
    new Set([
      correction,
      ...allSuggestions.filter((s) => s && s !== 'Correction unavailable'),
      ...(existing?.suggestions || []),
    ])
  ).slice(0, 8);

  const nextEntries: Record<string, SpellDictionaryEntry> = {
    ...current.entries,
    [key]: {
      correction,
      suggestions: mergedSuggestions,
      count: (existing?.count || 0) + 1,
      source: 'learned',
      updatedAt: now,
    },
  };

  const nextDict: SpellJsonFile = {
    version: 2,
    type: 'spell-dictionary',
    updatedAt: now,
    entries: nextEntries,
  };
  removeWordsFromVerifiedClean([key]);
  saveSpellDictionary(nextDict);
  return { nextDict, learned: true };
}

/**
 * Batch auto-learn multiple accepted corrections into spell.json.
 */
export function learnAcceptedCorrectionsBatch(
  current: SpellJsonFile,
  items: { word: string; correction: string; suggestions?: string[] }[]
): { nextDict: SpellJsonFile; learnedCount: number } {
  const now = new Date().toISOString();
  const nextEntries: Record<string, SpellDictionaryEntry> = { ...current.entries };
  let learnedCount = 0;

  for (const item of items) {
    const key = item.word.toLowerCase().trim();
    const correction = item.correction.trim();
    if (
      !key ||
      !correction ||
      FORBIDDEN_KEYS.has(key) ||
      correction === 'Correction unavailable' ||
      key.length > 100 ||
      correction.length > 120 ||
      item.word.trim() === correction ||
      key === correction.toLowerCase()
    ) {
      continue;
    }

    const existing = nextEntries[key];
    const mergedSuggestions = Array.from(
      new Set([
        correction,
        ...(item.suggestions || []).filter((s) => s && s !== 'Correction unavailable'),
        ...(existing?.suggestions || []),
      ])
    ).slice(0, 8);

    nextEntries[key] = {
      correction,
      suggestions: mergedSuggestions,
      count: (existing?.count || 0) + 1,
      source: 'learned',
      updatedAt: now,
    };
    learnedCount++;
  }

  if (learnedCount === 0) {
    return { nextDict: current, learnedCount: 0 };
  }

  const nextDict: SpellJsonFile = {
    version: 2,
    type: 'spell-dictionary',
    updatedAt: now,
    entries: nextEntries,
  };
  removeWordsFromVerifiedClean(items.map((it) => it.word));
  saveSpellDictionary(nextDict);
  return { nextDict, learnedCount };
}

/**
 * Auto-learn when the user clicks Ignore on a word:
 * Adds word to ignore.json (and syncs legacy ignored words).
 */
export function learnIgnoredWord(
  current: IgnoreJsonFile,
  word: string
): { nextDict: IgnoreJsonFile; added: boolean } {
  const clean = word.toLowerCase().trim();
  if (!clean || clean.length > 100 || FORBIDDEN_KEYS.has(clean)) {
    return { nextDict: current, added: false };
  }

  const set = new Set(current.words);
  const alreadyHas = set.has(clean);
  set.add(clean);

  const nextDict: IgnoreJsonFile = {
    version: 2,
    type: 'ignore-dictionary',
    updatedAt: new Date().toISOString(),
    words: Array.from(set).sort(),
  };
  saveIgnoreDictionary(nextDict);
  return { nextDict, added: !alreadyHas };
}

/**
 * Batch auto-learn multiple words into ignore.json.
 */
export function learnIgnoredWordsBatch(
  current: IgnoreJsonFile,
  words: string[]
): { nextDict: IgnoreJsonFile; addedCount: number } {
  const set = new Set(current.words);
  let addedCount = 0;

  for (const raw of words) {
    const clean = raw.toLowerCase().trim();
    if (!clean || clean.length > 100 || FORBIDDEN_KEYS.has(clean)) continue;
    if (!set.has(clean)) {
      set.add(clean);
      addedCount++;
    }
  }

  const nextDict: IgnoreJsonFile = {
    version: 2,
    type: 'ignore-dictionary',
    updatedAt: new Date().toISOString(),
    words: Array.from(set).sort(),
  };
  saveIgnoreDictionary(nextDict);
  return { nextDict, addedCount };
}

/**
 * Add or update a single typo -> correction rule in spell.json from the inline rule manager.
 */
export function upsertSpellDictionaryEntry(
  current: SpellJsonFile,
  typoWord: string,
  correction: string
): { nextDict: SpellJsonFile; saved: boolean } {
  const key = typoWord.toLowerCase().trim();
  const cleanCorr = correction.trim();
  if (
    !key ||
    !cleanCorr ||
    FORBIDDEN_KEYS.has(key) ||
    cleanCorr === 'Correction unavailable' ||
    key.length > 100 ||
    cleanCorr.length > 120 ||
    key === cleanCorr.toLowerCase()
  ) {
    return { nextDict: current, saved: false };
  }

  const now = new Date().toISOString();
  const existing = current.entries[key];
  const mergedSuggestions = Array.from(
    new Set([cleanCorr, ...(existing?.suggestions || [])])
  ).slice(0, 8);

  const nextDict: SpellJsonFile = {
    version: 2,
    type: 'spell-dictionary',
    updatedAt: now,
    entries: {
      ...current.entries,
      [key]: {
        correction: cleanCorr,
        suggestions: mergedSuggestions,
        count: (existing?.count || 0) + 1,
        source: 'learned',
        updatedAt: now,
      },
    },
  };
  removeWordsFromVerifiedClean([key]);
  saveSpellDictionary(nextDict);
  return { nextDict, saved: true };
}

/**
 * Remove a single rule from spell.json.
 */
export function removeSpellDictionaryEntry(
  current: SpellJsonFile,
  typoWord: string
): { nextDict: SpellJsonFile; removed: boolean } {
  const key = typoWord.toLowerCase().trim();
  if (!key || !Object.prototype.hasOwnProperty.call(current.entries, key)) {
    return { nextDict: current, removed: false };
  }
  const nextEntries = { ...current.entries };
  delete nextEntries[key];
  const nextDict: SpellJsonFile = {
    version: 2,
    type: 'spell-dictionary',
    updatedAt: new Date().toISOString(),
    entries: nextEntries,
  };
  saveSpellDictionary(nextDict);
  return { nextDict, removed: true };
}

/**
 * Remove a single word from ignore.json.
 */
export function removeIgnoredWord(
  current: IgnoreJsonFile,
  word: string
): { nextDict: IgnoreJsonFile; removed: boolean } {
  const clean = word.toLowerCase().trim();
  if (!clean || !current.words.includes(clean)) {
    return { nextDict: current, removed: false };
  }
  const nextDict: IgnoreJsonFile = {
    version: 2,
    type: 'ignore-dictionary',
    updatedAt: new Date().toISOString(),
    words: current.words.filter((w) => w !== clean),
  };
  saveIgnoreDictionary(nextDict);
  return { nextDict, removed: true };
}

/**
 * Extract accepted target words from spell.json so Spell Check API does not re-flag
 * custom/learned corrections the user explicitly approved.
 */
export function getAcceptedTargetWords(spellDict: SpellJsonFile): Set<string> {
  const targets = new Set<string>();
  const entryKeys = new Set(Object.keys(spellDict.entries));

  for (const entry of Object.values(spellDict.entries)) {
    const corrLower = entry.correction.toLowerCase().trim();
    // Only add standalone single tokens that are not themselves marked as typos
    if (corrLower && !/\s/.test(corrLower) && !entryKeys.has(corrLower)) {
      targets.add(corrLower);
    }
  }
  return targets;
}

function triggerJsonDownload(filename: string, data: unknown): void {
  const jsonText = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSpellJson(dict: SpellJsonFile): void {
  triggerJsonDownload('spell.json', dict);
}

export function exportIgnoreJson(dict: IgnoreJsonFile): void {
  triggerJsonDownload('ignore.json', dict);
}

export function exportCombinedBackup(
  spellDict: SpellJsonFile,
  ignoreDict: IgnoreJsonFile
): void {
  const bundle: SpellBackupBundle = {
    version: 2,
    type: 'spell-check-v2-backup',
    exportedAt: new Date().toISOString(),
    spell: spellDict,
    ignore: ignoreDict,
  };
  triggerJsonDownload('spell-check-v2-backup.json', bundle);
}

export interface RestoreResult {
  restoredTarget: 'spell' | 'ignore' | 'both';
  spellCount: number;
  ignoreCount: number;
  spell: SpellJsonFile;
  ignore: IgnoreJsonFile;
}

/**
 * Parse and restore user-uploaded spell.json, ignore.json, or combined backup JSON.
 */
export function parseAndRestoreDictionaryJson(
  rawJsonText: string,
  mode: 'merge' | 'replace',
  currentSpell: SpellJsonFile,
  currentIgnore: IgnoreJsonFile
): RestoreResult {
  let parsed: any;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid spell.json or ignore.json backup.');
  }

  const now = new Date().toISOString();
  let nextSpell = currentSpell;
  let nextIgnore = currentIgnore;
  let restoredSpell = false;
  let restoredIgnore = false;
  let spellCount = 0;
  let ignoreCount = 0;

  // Case 1: Combined backup bundle ({ spell: ..., ignore: ... })
  if (
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    (parsed.type === 'spell-check-v2-backup' || (parsed.spell && parsed.ignore))
  ) {
    if (parsed.spell) {
      const incomingEntries = sanitizeSpellEntries(parsed.spell.entries ?? parsed.spell);
      spellCount = Object.keys(incomingEntries).length;
      const entries =
        mode === 'replace'
          ? incomingEntries
          : { ...currentSpell.entries, ...incomingEntries };
      nextSpell = { version: 2, type: 'spell-dictionary', updatedAt: now, entries };
      saveSpellDictionary(nextSpell);
      restoredSpell = true;
    }
    if (parsed.ignore) {
      const incomingWords = sanitizeIgnoreWords(
        Array.isArray(parsed.ignore) ? parsed.ignore : parsed.ignore.words
      );
      ignoreCount = incomingWords.length;
      const mergedWords =
        mode === 'replace'
          ? incomingWords
          : Array.from(new Set([...currentIgnore.words, ...incomingWords])).sort();
      nextIgnore = { version: 2, type: 'ignore-dictionary', updatedAt: now, words: mergedWords };
      saveIgnoreDictionary(nextIgnore);
      restoredIgnore = true;
    }
  }
  // Case 2: ignore.json array OR { type: 'ignore-dictionary', words: [...] } OR { words: [...] }
  else if (
    Array.isArray(parsed) ||
    (parsed &&
      typeof parsed === 'object' &&
      (parsed.type === 'ignore-dictionary' || Array.isArray(parsed.words)))
  ) {
    const incomingWords = sanitizeIgnoreWords(Array.isArray(parsed) ? parsed : parsed.words);
    ignoreCount = incomingWords.length;
    const mergedWords =
      mode === 'replace'
        ? incomingWords
        : Array.from(new Set([...currentIgnore.words, ...incomingWords])).sort();
    nextIgnore = { version: 2, type: 'ignore-dictionary', updatedAt: now, words: mergedWords };
    saveIgnoreDictionary(nextIgnore);
    restoredIgnore = true;
  }
  // Case 3: spell.json ({ entries: ... } or flat { "typo": "correction" })
  else if (parsed && typeof parsed === 'object') {
    const incomingEntries = sanitizeSpellEntries(parsed.entries ?? parsed);
    spellCount = Object.keys(incomingEntries).length;
    if (spellCount === 0 && parsed.type !== 'spell-dictionary') {
      throw new Error('JSON file does not contain recognizable spell.json or ignore.json entries.');
    }
    const entries =
      mode === 'replace'
        ? incomingEntries
        : { ...currentSpell.entries, ...incomingEntries };
    nextSpell = { version: 2, type: 'spell-dictionary', updatedAt: now, entries };
    saveSpellDictionary(nextSpell);
    restoredSpell = true;
  } else {
    throw new Error('Unrecognized JSON backup structure.');
  }

  if (!restoredSpell && !restoredIgnore) {
    throw new Error('No valid entries found in the selected JSON file.');
  }

  return {
    restoredTarget: restoredSpell && restoredIgnore ? 'both' : restoredSpell ? 'spell' : 'ignore',
    spellCount,
    ignoreCount,
    spell: nextSpell,
    ignore: nextIgnore,
  };
}

/**
 * Preserve original document casing (ALL CAPS / Capitalized) when applying a learned suggestion,
 * unless the suggestion itself carries intentional mixed/brand casing (e.g. "JavaScript", "iOS").
 */
export function applyWordCasing(sourceWord: string, suggestion: string): string {
  if (!sourceWord || !suggestion) return suggestion;
  // Preserve intentional mixed/brand casing (e.g. iPhone, JavaScript)
  if (/[a-z][A-Z]/.test(suggestion)) return suggestion;

  const srcLetters = sourceWord.match(/\p{L}/gu);
  if (!srcLetters || srcLetters.length === 0) return suggestion;

  if (srcLetters.length >= 2 && srcLetters.every((c) => c === c.toUpperCase() && c !== c.toLowerCase())) {
    return suggestion.toUpperCase();
  }
  const firstSrc = sourceWord[0];
  if (firstSrc === firstSrc.toUpperCase() && firstSrc !== firstSrc.toLowerCase()) {
    return suggestion[0].toUpperCase() + suggestion.slice(1);
  }
  return suggestion;
}

/**
 * Fast bounded Damerau-Levenshtein distance (<= maxDist) for offline / cooldown fallback.
 */
function boundedEditDistance(a: string, b: string, maxDist = 1): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  if (maxDist === 1 && lenA === lenB) {
    let diffs = 0;
    let firstDiff = -1;
    for (let i = 0; i < lenA; i++) {
      if (a[i] !== b[i]) {
        diffs++;
        if (firstDiff === -1) firstDiff = i;
        else if (
          diffs === 2 &&
          i === firstDiff + 1 &&
          a[firstDiff] === b[i] &&
          a[i] === b[firstDiff]
        ) {
          return 1; // Adjacent transposition
        }
        if (diffs > 1) return 2;
      }
    }
    return diffs;
  }

  // Standard 1-insertion/deletion check for maxDist === 1
  if (maxDist === 1 && Math.abs(lenA - lenB) === 1) {
    const shorter = lenA < lenB ? a : b;
    const longer = lenA < lenB ? b : a;
    let i = 0;
    let j = 0;
    let skipped = false;
    while (i < shorter.length && j < longer.length) {
      if (shorter[i] !== longer[j]) {
        if (skipped) return 2;
        skipped = true;
        j++;
      } else {
        i++;
        j++;
      }
    }
    return 1;
  }

  return maxDist + 1;
}

/**
 * Suggest fuzzy corrections from learned/accepted spell.json targets when API is offline or in cooldown.
 */
export function suggestFuzzyLocalCorrections(
  word: string,
  spellDict: SpellJsonFile
): string[] {
  const lower = word.toLowerCase();
  if (lower.length < 4) return [];

  const candidates = new Set<string>();
  for (const entry of Object.values(spellDict.entries)) {
    const corr = entry.correction.trim();
    if (corr && !/\s/.test(corr)) {
      candidates.add(corr);
    }
  }

  const hits: string[] = [];
  for (const cand of candidates) {
    const candLower = cand.toLowerCase();
    if (candLower === lower) continue;
    if (boundedEditDistance(lower, candLower, 1) === 1) {
      hits.push(applyWordCasing(word, cand));
      if (hits.length >= 3) break;
    }
  }
  return hits;
}

// ============================================================================
// Persistent Local Verified-Clean Vocabulary (Reduces API calls over time)
// ============================================================================

let verifiedCleanMem: Record<string, string[]> | null = null;
let verifiedCleanSets: Map<string, Set<string>> = new Map();

function ensureVerifiedCleanLoaded(): Record<string, string[]> {
  if (verifiedCleanMem) return verifiedCleanMem;
  verifiedCleanMem = {};
  verifiedCleanSets.clear();
  try {
    const raw = localStorage.getItem(VERIFIED_CLEAN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [lang, arr] of Object.entries(parsed as Record<string, unknown>)) {
          if (!Array.isArray(arr) || FORBIDDEN_KEYS.has(lang)) continue;
          const cleanArr = arr
            .filter((w): w is string => typeof w === 'string' && w.length >= 2 && w.length <= 80)
            .slice(-MAX_VERIFIED_CLEAN_PER_LANG);
          verifiedCleanMem[lang] = cleanArr;
          verifiedCleanSets.set(lang, new Set(cleanArr));
        }
      }
    }
  } catch {
    verifiedCleanMem = {};
  }
  return verifiedCleanMem;
}

function persistVerifiedClean(): void {
  if (!verifiedCleanMem) return;
  try {
    localStorage.setItem(VERIFIED_CLEAN_STORAGE_KEY, JSON.stringify(verifiedCleanMem));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function loadVerifiedCleanWords(lang: string): Set<string> {
  const store = ensureVerifiedCleanLoaded();
  let set = verifiedCleanSets.get(lang);
  if (!set) {
    set = new Set(store[lang] || []);
    verifiedCleanSets.set(lang, set);
  }
  return set;
}

export function learnVerifiedCleanWords(
  lang: string,
  words: string[],
  excludeLower?: Set<string>
): number {
  if (words.length === 0) return 0;
  const store = ensureVerifiedCleanLoaded();
  const set = loadVerifiedCleanWords(lang);
  let added = 0;

  for (const raw of words) {
    const clean = raw.toLowerCase().trim();
    if (
      clean.length < 2 ||
      clean.length > 80 ||
      FORBIDDEN_KEYS.has(clean) ||
      !/^[\p{L}'-]+$/u.test(clean)
    ) {
      continue;
    }
    if (excludeLower?.has(clean)) continue;
    if (!set.has(clean)) {
      set.add(clean);
      added++;
    }
  }

  if (added === 0) return 0;

  let arr = Array.from(set);
  if (arr.length > MAX_VERIFIED_CLEAN_PER_LANG) {
    arr = arr.slice(arr.length - MAX_VERIFIED_CLEAN_PER_LANG);
    verifiedCleanSets.set(lang, new Set(arr));
  }
  store[lang] = arr;
  persistVerifiedClean();
  return added;
}

export function removeWordsFromVerifiedClean(words: string[]): void {
  if (words.length === 0) return;
  const store = ensureVerifiedCleanLoaded();
  const targets = new Set(words.map((w) => w.toLowerCase().trim()).filter(Boolean));
  if (targets.size === 0) return;

  let changed = false;
  for (const lang of Object.keys(store)) {
    const set = verifiedCleanSets.get(lang);
    if (!set) continue;
    let langChanged = false;
    for (const t of targets) {
      if (set.delete(t)) {
        langChanged = true;
      }
    }
    if (langChanged) {
      store[lang] = Array.from(set);
      changed = true;
    }
  }
  if (changed) {
    persistVerifiedClean();
  }
}

export function clearVerifiedCleanWords(): void {
  verifiedCleanMem = {};
  verifiedCleanSets.clear();
  try {
    localStorage.removeItem(VERIFIED_CLEAN_STORAGE_KEY);
  } catch {
    // ignore
  }
}


