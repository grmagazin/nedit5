/**
 * spellCheckEngine.ts
 * Modular, delta-cached Spell Check v2 engine:
 * - Local-first execution: ignore.json + pre-filters + spell.json + verifiedClean BEFORE any API call
 * - Invariant base-paragraph LRU response cache (learning/ignoring words never busts cache!)
 * - Paragraph local-coverage skip (if all words in a paragraph are known locally, 0 API calls)
 * - Multi-occurrence ProseMirror range tracking for inline wavy underlines & right-click menu
 * - HTTP 429 cooldown guard + fuzzy local fallback
 */

import { Editor } from '@tiptap/react';
import {
  buildFilteredPayload,
  mapFilteredSpanToRaw,
  shouldSuppressApiMatch,
  chunkFilteredText,
  detectGreeklish,
  extractProseMirrorTextWithMap,
  mapRawRangeToPmRange,
  shouldSkipToken,
  hashTextFNV1a,
  splitParagraphBlocks,
  RangeSpan,
  TextSegment,
} from './smartSpellFilter';
import {
  SpellJsonFile,
  IgnoreJsonFile,
  getAcceptedTargetWords,
  applyWordCasing,
  suggestFuzzyLocalCorrections,
  loadVerifiedCleanWords,
  learnVerifiedCleanWords,
} from './spellDictionaries';

export interface SpellOccurrence {
  offset: number;
  length: number;
  pmFrom: number;
  pmTo: number;
  word: string;
}

export interface SpellIssue {
  id: string;
  word: string;
  message: string;
  suggestions: string[];
  selectedSuggestion: string;
  source: 'spell.json' | 'fuzzy-local' | 'api';
  learnedFromUser?: boolean;
  offset?: number;
  length?: number;
  pmFrom?: number;
  pmTo?: number;
  occurrences?: SpellOccurrence[];
}

export interface SpellCheckRunParams {
  editor: Editor;
  selectedLang: string;
  ignoreSymbols: boolean;
  ignoreUppercase: boolean;
  spellDict: SpellJsonFile;
  ignoreDict: IgnoreJsonFile;
  signal: AbortSignal;
  forceRefresh?: boolean;
}

export interface SpellCheckRunResult {
  issues: SpellIssue[];
  skippedRanges: RangeSpan[];
  warningNotice: string | null;
  statusNotification: string;
  apiCallsMade: number;
  cacheHits: number;
  localCoveredBlocks?: number;
  aborted?: boolean;
}

interface CachedMatchItem {
  relRawOffset: number;
  length: number;
  message: string;
  ruleId: string;
  categoryId?: string;
  issueType?: string;
  replacements: string[];
}

interface NeedApiBlock {
  baseText: string;
  hash: string;
  rawStart: number;
  rawEnd: number;
  rawSliceLen: number;
  filteredText: string;
  offsetMap: number[];
  dispatchStart: number;
  dispatchEnd: number;
  matches: CachedMatchItem[];
  flaggedWordsLower: Set<string>;
}

const MAX_PARAGRAPH_CACHE = 350;
const RATE_LIMIT_COOLDOWN_MS = 45000;
const EMPTY_WORD_SET = new Set<string>();

// Session-scoped LRU paragraph match cache: key = `${lang}::${baseBlockHash}`
// Stores offsets relative to the paragraph's rawStart so ignore.json/spell.json updates never invalidate it.
const paragraphMatchCache = new Map<string, CachedMatchItem[]>();

// Last full document run cache for instant re-open / filter toggles
let lastDocCache: {
  key: string;
  result: SpellCheckRunResult;
} | null = null;

let rateLimitUntilMs = 0;

function setParagraphCache(key: string, matches: CachedMatchItem[]): void {
  if (paragraphMatchCache.has(key)) {
    paragraphMatchCache.delete(key);
  } else if (paragraphMatchCache.size >= MAX_PARAGRAPH_CACHE) {
    const oldestKey = paragraphMatchCache.keys().next().value;
    if (oldestKey !== undefined) {
      paragraphMatchCache.delete(oldestKey);
    }
  }
  paragraphMatchCache.set(key, matches);
}

export function clearSpellEngineCache(): void {
  paragraphMatchCache.clear();
  lastDocCache = null;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function addOrAppendIssue(
  issueByLowerKey: Map<string, SpellIssue>,
  lowerKey: string,
  candidate: SpellIssue,
  occ: SpellOccurrence | null
): void {
  const existing = issueByLowerKey.get(lowerKey);
  if (existing) {
    if (occ) {
      if (!existing.occurrences) existing.occurrences = [];
      const dup = existing.occurrences.some(
        (o) => o.pmFrom === occ.pmFrom && o.pmTo === occ.pmTo
      );
      if (!dup) {
        existing.occurrences.push(occ);
      }
    }
    return;
  }

  if (occ) {
    candidate.occurrences = [occ];
  }
  issueByLowerKey.set(lowerKey, candidate);
}

function resolveWithLocalSpellJson(
  filteredText: string,
  offsetMap: number[],
  rawText: string,
  segments: TextSegment[],
  skippedRanges: RangeSpan[],
  spellDict: SpellJsonFile,
  options: {
    ignoreSymbols: boolean;
    ignoreUppercase: boolean;
    ignoredWords: Set<string>;
    extraAllowedWords: Set<string>;
  }
): {
  localIssuesMap: Map<string, SpellIssue>;
  handledSpans: RangeSpan[];
} {
  const localIssuesMap = new Map<string, SpellIssue>();
  const handledSpans: RangeSpan[] = [];
  const wordRegex = /[\p{L}\p{N}'-]+/gu;
  let m: RegExpExecArray | null;

  while ((m = wordRegex.exec(filteredText)) !== null) {
    const w = m[0];
    const lower = w.toLowerCase();

    if (shouldSkipToken(w, options)) continue;

    const entry = spellDict.entries[lower];
    if (!entry) continue;

    const casedCorrection = applyWordCasing(w, entry.correction);
    if (casedCorrection === w || casedCorrection.toLowerCase() === lower) continue;

    const rawRange = mapFilteredSpanToRaw(offsetMap, rawText.length, m.index, w.length);
    if (!rawRange) continue;

    if (
      shouldSuppressApiMatch(
        w,
        rawText,
        rawRange.start,
        rawRange.end,
        'LOCAL_SPELL_JSON',
        skippedRanges,
        options
      )
    ) {
      continue;
    }

    handledSpans.push({
      start: rawRange.start,
      end: rawRange.end,
      reason: 'local-spell-json',
    });

    const pmRange = mapRawRangeToPmRange(segments, rawRange.start, rawRange.end);
    const occ: SpellOccurrence | null = pmRange
      ? {
          offset: rawRange.start,
          length: rawRange.end - rawRange.start,
          pmFrom: pmRange.from,
          pmTo: pmRange.to,
          word: w,
        }
      : null;

    if (localIssuesMap.has(lower)) {
      addOrAppendIssue(localIssuesMap, lower, localIssuesMap.get(lower)!, occ);
      continue;
    }

    const rawSugs = entry.suggestions?.length ? entry.suggestions : [entry.correction];
    const suggestions = Array.from(
      new Set(
        rawSugs
          .map((s) => applyWordCasing(w, s))
          .filter((s) => s !== w && s.toLowerCase() !== lower)
      )
    );

    if (suggestions.length === 0) continue;

    addOrAppendIssue(
      localIssuesMap,
      lower,
      {
        id: `local-${rawRange.start}-${w}`,
        word: w,
        message:
          entry.source === 'learned'
            ? 'Auto-learned rule from spell.json'
            : 'Matched in local spell.json',
        suggestions,
        selectedSuggestion: suggestions[0],
        source: 'spell.json',
        learnedFromUser: entry.source === 'learned',
        offset: rawRange.start,
        length: rawRange.end - rawRange.start,
        pmFrom: pmRange?.from,
        pmTo: pmRange?.to,
      },
      occ
    );
  }

  return { localIssuesMap, handledSpans };
}

function runFuzzyLocalFallback(
  blocks: NeedApiBlock[],
  rawText: string,
  segments: TextSegment[],
  skippedRanges: RangeSpan[],
  spellDict: SpellJsonFile,
  options: {
    ignoreSymbols: boolean;
    ignoreUppercase: boolean;
    ignoredWords: Set<string>;
    extraAllowedWords: Set<string>;
  },
  issueByLowerKey: Map<string, SpellIssue>
): void {
  const wordRegex = /[\p{L}]{4,}/gu;

  for (const block of blocks) {
    let m: RegExpExecArray | null;
    wordRegex.lastIndex = 0;
    while ((m = wordRegex.exec(block.filteredText)) !== null) {
      const w = m[0];
      const lower = w.toLowerCase();
      if (shouldSkipToken(w, options)) continue;

      const relRange = mapFilteredSpanToRaw(
        block.offsetMap,
        block.rawSliceLen,
        m.index,
        w.length
      );
      if (!relRange) continue;

      const rawStart = block.rawStart + relRange.start;
      const rawEnd = block.rawStart + relRange.end;

      if (
        shouldSuppressApiMatch(
          w,
          rawText,
          rawStart,
          rawEnd,
          'FUZZY_LOCAL',
          skippedRanges,
          options
        )
      ) {
        continue;
      }

      const existing = issueByLowerKey.get(lower);
      if (existing) {
        const pmRange = mapRawRangeToPmRange(segments, rawStart, rawEnd);
        if (pmRange) {
          addOrAppendIssue(issueByLowerKey, lower, existing, {
            offset: rawStart,
            length: rawEnd - rawStart,
            pmFrom: pmRange.from,
            pmTo: pmRange.to,
            word: w,
          });
        }
        continue;
      }

      const fuzzyHits = suggestFuzzyLocalCorrections(w, spellDict);
      if (fuzzyHits.length === 0) continue;

      const pmRange = mapRawRangeToPmRange(segments, rawStart, rawEnd);
      const occ: SpellOccurrence | null = pmRange
        ? {
            offset: rawStart,
            length: rawEnd - rawStart,
            pmFrom: pmRange.from,
            pmTo: pmRange.to,
            word: w,
          }
        : null;

      addOrAppendIssue(
        issueByLowerKey,
        lower,
        {
          id: `fuzzy-${rawStart}-${w}`,
          word: w,
          message: 'Local spell.json similarity match',
          suggestions: fuzzyHits,
          selectedSuggestion: fuzzyHits[0],
          source: 'fuzzy-local',
          offset: rawStart,
          length: rawEnd - rawStart,
          pmFrom: pmRange?.from,
          pmTo: pmRange?.to,
        },
        occ
      );
    }
  }
}

export async function runSmartSpellCheck(
  params: SpellCheckRunParams
): Promise<SpellCheckRunResult> {
  const {
    editor,
    selectedLang,
    ignoreSymbols,
    ignoreUppercase,
    spellDict,
    ignoreDict,
    signal,
    forceRefresh = false,
  } = params;

  const { rawText, segments, markProtectedRanges } = extractProseMirrorTextWithMap(
    editor.state.doc
  );

  if (!rawText.trim()) {
    return {
      issues: [],
      skippedRanges: [],
      warningNotice: null,
      statusNotification: 'Document is empty',
      apiCallsMade: 0,
      cacheHits: 0,
      localCoveredBlocks: 0,
    };
  }

  const snapshotKey = [
    hashTextFNV1a(rawText),
    selectedLang,
    ignoreSymbols ? '1' : '0',
    ignoreUppercase ? '1' : '0',
    spellDict.updatedAt,
    ignoreDict.updatedAt,
    String(ignoreDict.words.length),
    String(Object.keys(spellDict.entries).length),
  ].join('|');

  if (!forceRefresh && lastDocCache && lastDocCache.key === snapshotKey) {
    return {
      ...lastDocCache.result,
      apiCallsMade: 0,
      statusNotification:
        lastDocCache.result.issues.length === 0
          ? 'No spelling mistakes found (cached · 0 API calls)'
          : `${lastDocCache.result.issues.length} issue${
              lastDocCache.result.issues.length > 1 ? 's' : ''
            } (instant cache · 0 API calls)`,
    };
  }

  const activeIgnoredWords = new Set(ignoreDict.words);
  const acceptedTargets = getAcceptedTargetWords(spellDict);
  const verifiedClean = loadVerifiedCleanWords(selectedLang);

  const filterOptions = {
    ignoreSymbols,
    ignoreUppercase,
    ignoredWords: activeIgnoredWords,
    extraAllowedWords: acceptedTargets,
  };

  // Step 1: Invariant base masking (only code/HTML/URL/email/marks; keeps prose words intact so sentence boundaries never break)
  const basePayload = buildFilteredPayload(rawText, {
    ignoreSymbols,
    ignoreUppercase,
    ignoredWords: EMPTY_WORD_SET,
    extraAllowedWords: EMPTY_WORD_SET,
    extraProtectedRanges: markProtectedRanges,
    preserveProseTokens: true,
  });

  if (!basePayload.filteredText.trim()) {
    const emptyRes: SpellCheckRunResult = {
      issues: [],
      skippedRanges: basePayload.skippedRanges,
      warningNotice: null,
      statusNotification: 'No spelling mistakes found (filtered locally)',
      apiCallsMade: 0,
      cacheHits: 0,
      localCoveredBlocks: 0,
    };
    lastDocCache = { key: snapshotKey, result: emptyRes };
    return emptyRes;
  }

  // Step 2: Check local spell.json BEFORE API calls
  const { localIssuesMap, handledSpans } = resolveWithLocalSpellJson(
    basePayload.filteredText,
    basePayload.offsetMap,
    rawText,
    segments,
    basePayload.skippedRanges,
    spellDict,
    filterOptions
  );

  const combinedProtectedSpans: RangeSpan[] = [
    ...basePayload.skippedRanges,
    ...handledSpans,
  ].sort((a, b) => a.start - b.start || a.end - b.end);

  // Merge all issues by lowercase word so sidebar shows clean cards while occurrences highlight every instance
  const issueByLowerKey = new Map<string, SpellIssue>(localIssuesMap);

  const convertRawMatchToIssue = (
    rawStart: number,
    rawEnd: number,
    message: string,
    ruleId: string,
    replacements: string[],
    idPrefix: string,
    categoryId?: string,
    issueType?: string
  ): string | null => {
    const rawWord = rawText.slice(rawStart, rawEnd).trim();
    if (!rawWord) return null;

    if (
      shouldSuppressApiMatch(
        rawWord,
        rawText,
        rawStart,
        rawEnd,
        ruleId,
        combinedProtectedSpans,
        filterOptions,
        { categoryId, issueType, replacements }
      )
    ) {
      return null;
    }

    const lowerKey = rawWord.toLowerCase();
    const pmRange = mapRawRangeToPmRange(segments, rawStart, rawEnd);
    const occ: SpellOccurrence | null = pmRange
      ? {
          offset: rawStart,
          length: rawEnd - rawStart,
          pmFrom: pmRange.from,
          pmTo: pmRange.to,
          word: rawWord,
        }
      : null;

    const existing = issueByLowerKey.get(lowerKey);
    if (existing) {
      addOrAppendIssue(issueByLowerKey, lowerKey, existing, occ);
      return lowerKey;
    }

    const filteredSugs = replacements
      .filter((v) => v && v.trim() !== rawWord && v.trim().toLowerCase() !== lowerKey)
      .slice(0, 5);
    addOrAppendIssue(
      issueByLowerKey,
      lowerKey,
      {
        id: `${idPrefix}-${rawStart}-${rawWord}`,
        word: rawWord,
        message: message || 'Possible spelling mistake found.',
        suggestions: filteredSugs.length > 0 ? filteredSugs : ['Correction unavailable'],
        selectedSuggestion: filteredSugs[0] || rawWord,
        source: 'api',
        offset: rawStart,
        length: rawEnd - rawStart,
        pmFrom: pmRange?.from,
        pmTo: pmRange?.to,
      },
      occ
    );
    return lowerKey;
  };

  // Step 3: Evaluate base paragraph blocks against:
  // (a) Invariant paragraph LRU cache
  // (b) Local learned coverage (ignore.json + spell.json + verifiedClean)
  const baseBlocks = splitParagraphBlocks(basePayload.filteredText);
  const needApiBlocks: NeedApiBlock[] = [];
  let cacheHits = 0;
  let localCoveredBlocks = 0;
  let dispatchCursor = 0;
  const wordScanRegex = /[\p{L}\p{N}'-]+/gu;

  for (const block of baseBlocks) {
    if (!/[\p{L}]/u.test(block.text)) continue;

    const rawSpan = mapFilteredSpanToRaw(
      basePayload.offsetMap,
      rawText.length,
      block.start,
      block.text.length
    );
    if (!rawSpan) continue;

    const pCacheKey = `v2::${selectedLang}::${block.hash}`;
    const cachedMatches = !forceRefresh ? paragraphMatchCache.get(pCacheKey) : undefined;

    if (cachedMatches) {
      cacheHits++;
      for (let i = 0; i < cachedMatches.length; i++) {
        const cm = cachedMatches[i];
        const mStart = rawSpan.start + cm.relRawOffset;
        const mEnd = Math.min(rawText.length, mStart + cm.length);
        convertRawMatchToIssue(
          mStart,
          mEnd,
          cm.message,
          cm.ruleId,
          cm.replacements,
          `cache-${cacheHits}-${i}`,
          cm.categoryId,
          cm.issueType
        );
      }
      continue;
    }

    // Check if every linguistic token in this paragraph is already covered locally!
    let hasUnknownToken = false;
    wordScanRegex.lastIndex = 0;
    let wm: RegExpExecArray | null;
    while ((wm = wordScanRegex.exec(block.text)) !== null) {
      const token = wm[0];
      const lower = token.toLowerCase();
      if (shouldSkipToken(token, filterOptions)) continue;
      if (spellDict.entries[lower]) continue; // Already resolved by spell.json
      if (!forceRefresh && verifiedClean.has(lower)) continue; // Already learned clean locally
      hasUnknownToken = true;
      break;
    }

    if (!hasUnknownToken) {
      localCoveredBlocks++;
      continue;
    }

    // Keep prose tokens intact (ignore/uppercase/spell spans are suppressed post-API) so sentences are never mutilated
    const rawSlice = rawText.slice(rawSpan.start, rawSpan.end);
    const localExtraProtected: RangeSpan[] = [];
    for (const r of markProtectedRanges) {
      if (r.end > rawSpan.start && r.start < rawSpan.end) {
        localExtraProtected.push({
          start: Math.max(0, r.start - rawSpan.start),
          end: Math.min(rawSlice.length, r.end - rawSpan.start),
          reason: r.reason,
        });
      }
    }

    const blockApiPayload = buildFilteredPayload(rawSlice, {
      ...filterOptions,
      extraProtectedRanges: localExtraProtected,
      preserveProseTokens: true,
    });

    if (!blockApiPayload.filteredText.trim() || !/[\p{L}]/u.test(blockApiPayload.filteredText)) {
      localCoveredBlocks++;
      continue;
    }

    const dispatchStart = dispatchCursor;
    const dispatchEnd = dispatchStart + blockApiPayload.filteredText.length;
    needApiBlocks.push({
      baseText: block.text,
      hash: block.hash,
      rawStart: rawSpan.start,
      rawEnd: rawSpan.end,
      rawSliceLen: rawSlice.length,
      filteredText: blockApiPayload.filteredText,
      offsetMap: blockApiPayload.offsetMap,
      dispatchStart,
      dispatchEnd,
      matches: [],
      flaggedWordsLower: new Set<string>(),
    });
    dispatchCursor = dispatchEnd + 2; // "\n\n" separator
  }

  // Zero API calls if every paragraph hit cache or was 100% covered by local learning!
  if (needApiBlocks.length === 0) {
    const merged = Array.from(issueByLowerKey.values()).sort(
      (a, b) => (a.offset ?? 0) - (b.offset ?? 0)
    );
    const localReason =
      localCoveredBlocks > 0 && cacheHits === 0
        ? 'learned local dictionaries'
        : 'local cache & dictionaries';
    const cachedResult: SpellCheckRunResult = {
      issues: merged,
      skippedRanges: combinedProtectedSpans,
      warningNotice: null,
      statusNotification:
        merged.length === 0
          ? `No spelling mistakes found (${localReason} · 0 API calls)`
          : `Found ${merged.length} issue${merged.length > 1 ? 's' : ''} (${localReason} · 0 API calls)`,
      apiCallsMade: 0,
      cacheHits,
      localCoveredBlocks,
    };
    lastDocCache = { key: snapshotKey, result: cachedResult };
    return cachedResult;
  }

  // Step 4: Greeklish warning BEFORE API dispatch (only on uncached/unknown text)
  const dispatchText = needApiBlocks.map((b) => b.filteredText).join('\n\n');
  const greeklish = detectGreeklish(dispatchText);
  let warningNotice: string | null = null;
  if (greeklish.isGreeklish) {
    const sampleStr =
      greeklish.sampleTokens.length > 0
        ? ` (${greeklish.sampleTokens.join(', ')})`
        : '';
    warningNotice = `Greeklish detected${sampleStr}: switch to Greek script (Ελληνικά) for accurate spell checking.`;
  }

  // Respect HTTP 429 cooldown before calling API
  let apiCallsMade = 0;
  let apiFailed = false;

  if (Date.now() < rateLimitUntilMs) {
    apiFailed = true;
    if (!warningNotice) {
      warningNotice = 'Spell Check API cooling down after rate limit. Using local dictionaries.';
    }
  } else {
    const { chunks, truncated } = chunkFilteredText(dispatchText, 4500, 2500, 6);
    let coveredUntilDispatchOffset = 0;

    for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
      if (signal.aborted) {
        return {
          issues: [],
          skippedRanges: combinedProtectedSpans,
          warningNotice: null,
          statusNotification: 'Cancelled',
          apiCallsMade,
          cacheHits,
          localCoveredBlocks,
          aborted: true,
        };
      }

      const chunk = chunks[cIdx];
      let timeoutId: number | null = null;

      try {
        const chunkController = new AbortController();
        const abortFromParent = () => chunkController.abort();
        signal.addEventListener('abort', abortFromParent, { once: true });
        timeoutId = window.setTimeout(() => chunkController.abort(), 8000);

        const bodyParams = new URLSearchParams();
        bodyParams.append('text', chunk.text);
        bodyParams.append('language', selectedLang);
        bodyParams.append(
          'disabledRules',
          'WHITESPACE_RULE,UNPAIRED_BRACKETS,COMMA_PARENTHESIS_WHITESPACE,EN_QUOTES,UPPERCASE_SENTENCE_START'
        );
        bodyParams.append('disabledCategories', 'CASING');

        apiCallsMade++;
        const response = await fetch('https://api.languagetool.org/v2/check', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: bodyParams.toString(),
          signal: chunkController.signal,
        });

        window.clearTimeout(timeoutId);
        signal.removeEventListener('abort', abortFromParent);

        if (response.status === 429) {
          rateLimitUntilMs = Date.now() + RATE_LIMIT_COOLDOWN_MS;
          apiFailed = true;
          if (!warningNotice) {
            warningNotice = 'LanguageTool rate limit (HTTP 429). Using local dictionaries cleanly.';
          }
          break;
        }

        if (!response.ok) {
          apiFailed = true;
          if (!warningNotice) {
            warningNotice = `Spell Check API returned HTTP ${response.status}. Using local fallback.`;
          }
          continue;
        }

        const data = await response.json();
        const matches: any[] = data.matches || [];

        for (let i = 0; i < matches.length; i++) {
          const match = matches[i];
          const dispatchOffset = chunk.filteredOffset + (match.offset ?? 0);
          const matchLen = match.length ?? 0;

          const owner = needApiBlocks.find(
            (b) => dispatchOffset >= b.dispatchStart && dispatchOffset < b.dispatchEnd
          );
          if (!owner) continue;

          const localFilteredOffset = dispatchOffset - owner.dispatchStart;
          const relRawRange = mapFilteredSpanToRaw(
            owner.offsetMap,
            owner.rawSliceLen,
            localFilteredOffset,
            matchLen
          );
          if (!relRawRange) continue;

          const rawStart = owner.rawStart + relRawRange.start;
          const rawEnd = owner.rawStart + relRawRange.end;
          const rawFlagged = rawText.slice(rawStart, rawEnd).trim().toLowerCase();
          if (rawFlagged) {
            owner.flaggedWordsLower.add(rawFlagged);
          }

          const cachedItem: CachedMatchItem = {
            relRawOffset: relRawRange.start,
            length: relRawRange.end - relRawRange.start,
            message: String(match.message || 'Possible spelling mistake found.'),
            ruleId: String(match.rule?.id || ''),
            categoryId: String(match.rule?.category?.id || ''),
            issueType: String(match.rule?.issueType || ''),
            replacements: (match.replacements || []).map((r: any) => String(r.value || '')),
          };
          owner.matches.push(cachedItem);

          convertRawMatchToIssue(
            rawStart,
            rawEnd,
            cachedItem.message,
            cachedItem.ruleId,
            cachedItem.replacements,
            `api-${cIdx}-${i}`,
            cachedItem.categoryId,
            cachedItem.issueType
          );
        }

        coveredUntilDispatchOffset = chunk.filteredOffset + chunk.text.length;
      } catch (err: any) {
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        if (signal.aborted) {
          return {
            issues: [],
            skippedRanges: combinedProtectedSpans,
            warningNotice: null,
            statusNotification: 'Cancelled',
            apiCallsMade,
            cacheHits,
            localCoveredBlocks,
            aborted: true,
          };
        }
        apiFailed = true;
        if (!warningNotice) {
          warningNotice =
            err?.name === 'AbortError'
              ? 'Spell Check API timed out. Using local spell.json fallback.'
              : 'Spell Check API unavailable. Using local spell.json fallback.';
        }
        break;
      }
    }

    // Cache every uncached block completely covered & learn verified-clean words into localStorage
    const knownTypoKeys = new Set(Object.keys(spellDict.entries));
    const cleanWordsBatch: string[] = [];
    const excludedFromClean = new Set<string>(knownTypoKeys);

    for (const block of needApiBlocks) {
      if (block.dispatchEnd <= coveredUntilDispatchOffset) {
        setParagraphCache(`v2::${selectedLang}::${block.hash}`, block.matches);

        for (const fw of block.flaggedWordsLower) {
          excludedFromClean.add(fw);
        }

        wordScanRegex.lastIndex = 0;
        let wm: RegExpExecArray | null;
        while ((wm = wordScanRegex.exec(block.filteredText)) !== null) {
          const w = wm[0];
          const lower = w.toLowerCase();
          if (
            !block.flaggedWordsLower.has(lower) &&
            !excludedFromClean.has(lower) &&
            !shouldSkipToken(w, filterOptions)
          ) {
            cleanWordsBatch.push(lower);
          }
        }
      }
    }

    if (cleanWordsBatch.length > 0) {
      learnVerifiedCleanWords(selectedLang, cleanWordsBatch, excludedFromClean);
    }

    if (truncated && !warningNotice) {
      warningNotice =
        'Large document: checked local dictionaries + first 6 filtered chunks (up to 15,000 characters).';
    }
  }

  // Supplement with fuzzy local spell.json matching only if API failed/cooled down
  if (apiFailed) {
    runFuzzyLocalFallback(
      needApiBlocks,
      rawText,
      segments,
      combinedProtectedSpans,
      spellDict,
      filterOptions,
      issueByLowerKey
    );
  }

  const finalIssues = Array.from(issueByLowerKey.values()).sort(
    (a, b) => (a.offset ?? 0) - (b.offset ?? 0)
  );

  const localCount = finalIssues.filter((i) => i.source !== 'api').length;
  const savedInfo =
    localCoveredBlocks > 0 || cacheHits > 0
      ? ` · ${localCoveredBlocks + cacheHits} local skip${localCoveredBlocks + cacheHits > 1 ? 's' : ''}`
      : '';

  const statusNotification =
    finalIssues.length === 0
      ? `No spelling mistakes found (${apiCallsMade} API call${apiCallsMade === 1 ? '' : 's'}${savedInfo})`
      : `Found ${finalIssues.length} issue${finalIssues.length > 1 ? 's' : ''} (${
          localCount > 0 ? `${localCount} local · ` : ''
        }${apiCallsMade} API call${apiCallsMade === 1 ? '' : 's'}${savedInfo})`;

  const result: SpellCheckRunResult = {
    issues: finalIssues,
    skippedRanges: combinedProtectedSpans,
    warningNotice,
    statusNotification,
    apiCallsMade,
    cacheHits,
    localCoveredBlocks,
  };

  if (!apiFailed) {
    lastDocCache = { key: snapshotKey, result };
  }

  return result;
}

/**
 * Replace all unprotected occurrences of a word in ProseMirror document and adjust remaining issue positions.
 */
export function applySpellReplacementToEditor(
  editor: Editor,
  issue: SpellIssue,
  skippedRanges: RangeSpan[]
): { replacedCount: number; delta: number; matches: { from: number; to: number }[] } {
  const oldWord = issue.word;
  const newWord = issue.selectedSuggestion;
  const doc = editor.state.doc;
  const tr = editor.state.tr;
  const matches: { from: number; to: number }[] = [];

  const { rawText, segments, markProtectedRanges } = extractProseMirrorTextWithMap(doc);
  const activeProtected = skippedRanges.length ? skippedRanges : markProtectedRanges;

  const unicodeWordRegex = new RegExp(
    `(^|[^\\p{L}\\p{N}_])(${escapeRegExp(oldWord)})(?=$|[^\\p{L}\\p{N}_])`,
    'giu'
  );

  let m: RegExpExecArray | null;
  while ((m = unicodeWordRegex.exec(rawText)) !== null) {
    const start = m.index + m[1].length;
    const end = start + m[2].length;
    if (activeProtected.some((r) => start < r.end && end > r.start)) continue;

    const pmRange = mapRawRangeToPmRange(segments, start, end);
    if (pmRange) matches.push(pmRange);
  }

  if (matches.length === 0 && issue.pmFrom !== undefined && issue.pmTo !== undefined) {
    try {
      const currentSlice = doc.textBetween(issue.pmFrom, issue.pmTo);
      if (currentSlice.toLowerCase() === oldWord.toLowerCase()) {
        matches.push({ from: issue.pmFrom, to: issue.pmTo });
      }
    } catch {
      // Ignore stale range
    }
  }

  if (matches.length > 0) {
    for (let i = matches.length - 1; i >= 0; i--) {
      tr.insertText(newWord, matches[i].from, matches[i].to);
    }
    editor.view.dispatch(tr);
  }

  return {
    replacedCount: matches.length,
    delta: newWord.length - oldWord.length,
    matches,
  };
}

/**
 * Replace only a single specific occurrence (by index) of a SpellIssue in ProseMirror.
 */
export function applySingleSpellOccurrenceToEditor(
  editor: Editor,
  issue: SpellIssue,
  occIndex = 0
): { replaced: boolean; delta: number; pmFrom: number; pmTo: number } {
  const newWord = issue.selectedSuggestion;
  if (!newWord || newWord === 'Correction unavailable' || newWord.trim() === issue.word.trim()) {
    return { replaced: false, delta: 0, pmFrom: -1, pmTo: -1 };
  }

  const doc = editor.state.doc;
  const occs =
    issue.occurrences && issue.occurrences.length > 0
      ? issue.occurrences
      : issue.pmFrom !== undefined && issue.pmTo !== undefined
      ? [
          {
            offset: issue.offset ?? 0,
            length: issue.length ?? issue.word.length,
            pmFrom: issue.pmFrom,
            pmTo: issue.pmTo,
            word: issue.word,
          },
        ]
      : [];

  if (occs.length === 0) {
    return { replaced: false, delta: 0, pmFrom: -1, pmTo: -1 };
  }

  const safeIdx = ((occIndex % occs.length) + occs.length) % occs.length;
  const targetOcc = occs[safeIdx];

  try {
    const slice = doc.textBetween(targetOcc.pmFrom, targetOcc.pmTo);
    if (slice.trim().toLowerCase() !== issue.word.trim().toLowerCase()) {
      return { replaced: false, delta: 0, pmFrom: -1, pmTo: -1 };
    }
  } catch {
    return { replaced: false, delta: 0, pmFrom: -1, pmTo: -1 };
  }

  const tr = editor.state.tr.insertText(newWord, targetOcc.pmFrom, targetOcc.pmTo);
  editor.view.dispatch(tr);

  return {
    replaced: true,
    delta: newWord.length - (targetOcc.pmTo - targetOcc.pmFrom),
    pmFrom: targetOcc.pmFrom,
    pmTo: targetOcc.pmTo,
  };
}

/**
 * Jump to and select a specific occurrence index of a SpellIssue (or fallback to first match).
 */
export function locateSpellOccurrenceInEditor(
  editor: Editor,
  issue: SpellIssue,
  occIndex = 0
): number {
  const occs = issue.occurrences;
  if (occs && occs.length > 0) {
    const safeIdx = ((occIndex % occs.length) + occs.length) % occs.length;
    const occ = occs[safeIdx];
    try {
      const slice = editor.state.doc.textBetween(occ.pmFrom, occ.pmTo);
      if (slice.trim().toLowerCase() === issue.word.trim().toLowerCase()) {
        editor
          .chain()
          .focus()
          .setTextSelection({ from: occ.pmFrom, to: occ.pmTo })
          .scrollIntoView()
          .run();
        return safeIdx;
      }
    } catch {
      // Fall through to general locate
    }
  }
  locateSpellIssueInEditor(editor, issue);
  return 0;
}

/**
 * Jump to and select an issue occurrence inside the ProseMirror document.
 */
export function locateSpellIssueInEditor(editor: Editor, issue: SpellIssue): void {
  if (issue.pmFrom !== undefined && issue.pmTo !== undefined) {
    try {
      const slice = editor.state.doc.textBetween(issue.pmFrom, issue.pmTo);
      if (slice.trim().toLowerCase() === issue.word.toLowerCase()) {
        editor
          .chain()
          .focus()
          .setTextSelection({ from: issue.pmFrom, to: issue.pmTo })
          .scrollIntoView()
          .run();
        return;
      }
    } catch {
      // Fall through to text scan
    }
  }

  const doc = editor.state.doc;
  let foundPos = -1;
  let foundLen = 0;
  const unicodeRegex = new RegExp(
    `(^|[^\\p{L}\\p{N}_])(${escapeRegExp(issue.word)})(?=$|[^\\p{L}\\p{N}_])`,
    'iu'
  );

  doc.descendants((node, pos) => {
    if (foundPos !== -1) return false;
    if (node.isText && node.text) {
      const match = unicodeRegex.exec(node.text);
      if (match) {
        foundPos = pos + match.index + match[1].length;
        foundLen = match[2].length;
        return false;
      }
    }
  });

  if (foundPos !== -1) {
    editor
      .chain()
      .focus()
      .setTextSelection({ from: foundPos, to: foundPos + foundLen })
      .scrollIntoView()
      .run();
  }
}
