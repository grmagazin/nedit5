import React, { useState, useEffect } from 'react';
import { Editor } from '@tiptap/react';
import {
  Globe,
  X,
  CheckCircle2,
  HelpCircle,
  Monitor,
  Smartphone,
  Sparkles,
  Languages,
} from 'lucide-react';
import { ThemeMode } from '../types';

interface SpellBrowserSidebarProps {
  editor: Editor | null;
  themeMode?: ThemeMode;
  browserSpellEnabled: boolean;
  onToggleBrowserSpell: (enabled: boolean) => void;
  onOpenSpellCheckV2?: () => void;
  onClose: () => void;
}

type PlatformHelpKey = 'chrome' | 'edge' | 'firefox' | 'android' | 'iphone';

interface PlatformHelpItem {
  id: PlatformHelpKey;
  label: string;
  isMobile?: boolean;
  steps: string[];
  tip: string;
}

const PLATFORM_HELP: PlatformHelpItem[] = [
  {
    id: 'chrome',
    label: 'Chrome',
    steps: [
      'Click ⋮ (top-right) → Settings → Languages.',
      'Turn ON Spell check (Basic or Enhanced).',
      'Enable your languages, then right-click underlined words.',
    ],
    tip: 'Right-click in the doc → Spell check to switch language fast.',
  },
  {
    id: 'edge',
    label: 'Edge',
    steps: [
      'Click ⋯ (top-right) → Settings → Languages.',
      'Turn ON Check spelling (or Microsoft Editor).',
      'Enable your writing languages & right-click red underlines.',
    ],
    tip: 'Enable "Grammar & spelling assistance" for richer fixes.',
  },
  {
    id: 'firefox',
    label: 'Firefox',
    steps: [
      'Click ☰ (top-right) → Settings → General → Language.',
      'Check "Check your spelling as you type".',
      'Right-click the document → Languages to add/pick a dictionary.',
    ],
    tip: 'Firefox checks spelling once a dictionary is selected in right-click.',
  },
  {
    id: 'android',
    label: 'Android',
    isMobile: true,
    steps: [
      'Open phone Settings → System → Keyboard (e.g. Gboard).',
      'Enable Spell checker & Text correction → Show suggestions.',
      'Tap any red-underlined word here to pick a fix.',
    ],
    tip: 'Add extra languages inside Gboard → Languages for multi-language checks.',
  },
  {
    id: 'iphone',
    label: 'iPhone',
    isMobile: true,
    steps: [
      'Open Settings → General → Keyboard.',
      'Turn ON Check Spelling (and Predictive / Auto-Correction).',
      'Tap red-underlined words in the editor to view replacements.',
    ],
    tip: 'iOS Safari checks spelling automatically using your active keyboards.',
  },
];

const BROWSER_SPELL_LANGS = [
  { code: 'auto', label: 'Auto (Browser Default)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'el', label: 'Greek (Ελληνικά)' },
  { code: 'de', label: 'German (Deutsch)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'it', label: 'Italian (Italiano)' },
];

export const SpellBrowserSidebar: React.FC<SpellBrowserSidebarProps> = ({
  editor,
  themeMode = 'light',
  browserSpellEnabled,
  onToggleBrowserSpell,
  onOpenSpellCheckV2,
  onClose,
}) => {
  const [activePlatform, setActivePlatform] = useState<PlatformHelpKey>(() => {
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      if (/iPhone|iPad|iPod/i.test(ua)) return 'iphone';
      if (/Android/i.test(ua)) return 'android';
      if (/Edg\//i.test(ua)) return 'edge';
      if (/Firefox\//i.test(ua)) return 'firefox';
    }
    return 'chrome';
  });

  const [browserLang, setBrowserLang] = useState<string>(() => {
    try {
      return localStorage.getItem('wordpad_browser_spell_lang') || 'auto';
    } catch {
      return 'auto';
    }
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed || !editor.view?.dom) return;
    const dom = editor.view.dom as HTMLElement;
    if (browserLang === 'auto') {
      dom.removeAttribute('lang');
    } else {
      dom.setAttribute('lang', browserLang);
    }
  }, [editor, browserLang]);

  const handleLangChange = (code: string) => {
    setBrowserLang(code);
    try {
      localStorage.setItem('wordpad_browser_spell_lang', code);
    } catch {
      // ignore
    }
  };

  const isDark = themeMode === 'fullDark' || themeMode === 'canvasDark';
  const isSepia = themeMode === 'sepia';

  const currentHelp =
    PLATFORM_HELP.find((p) => p.id === activePlatform) || PLATFORM_HELP[0];

  const shellClass = isDark
    ? 'bg-[#202020] border-[#333333] text-neutral-100'
    : isSepia
    ? 'bg-[#fbf7ec] border-[#d8cbb4] text-[#2c231c]'
    : 'bg-white border-slate-200 text-slate-800';

  const headerClass = isDark
    ? 'bg-[#242424] border-[#333333]'
    : isSepia
    ? 'bg-[#f6efdf] border-[#d8cbb4]'
    : 'bg-white border-slate-200';

  const cardClass = isDark
    ? 'bg-[#282828] border-[#3a3a3a]'
    : isSepia
    ? 'bg-[#f5eedc] border-[#d8cbb4]'
    : 'bg-slate-50 border-slate-200';

  const mutedText = isDark
    ? 'text-neutral-400'
    : isSepia
    ? 'text-[#6e5d4b]'
    : 'text-slate-500';

  return (
    <aside
      aria-label="Spell using browser"
      className={`w-84 sm:w-88 flex-shrink-0 border-l flex flex-col h-full shadow-lg z-30 select-none ${shellClass}`}
    >
      {/* Top Header */}
      <div className={`flex items-center justify-between px-4 py-3 border-b ${headerClass}`}>
        <div className="flex items-center gap-2 font-bold text-sm">
          <span className="p-1.5 rounded-md bg-emerald-600 text-white shadow-2xs">
            <Globe size={16} />
          </span>
          <span>Spell using browser</span>
        </div>
        <button
          onClick={onClose}
          title="Close Spell using browser (Restores document right-click menu)"
          className={`p-1 rounded-md transition-colors cursor-pointer ${
            isDark
              ? 'text-neutral-400 hover:text-white hover:bg-white/10'
              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
          }`}
        >
          <X size={18} />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {/* Green Flashing Message: "condex not active" */}
        <div
          role="status"
          aria-live="polite"
          className="condex-inactive-green-flash rounded-lg border px-3 py-2.5 transition-all"
        >
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
            <span
              className={`text-xs font-extrabold uppercase tracking-wide ${
                isDark ? 'text-emerald-300' : 'text-emerald-800'
              }`}
            >
              condex not active
            </span>
          </div>
          <p
            className={`text-[11px] leading-snug mt-1 ${
              isDark ? 'text-emerald-100/90' : 'text-emerald-900/90'
            }`}
          >
            Document right-click menu is paused while this panel is open so your browser&apos;s spellcheck menu appears on right-click.
          </p>
        </div>

        {/* Enable browser Spell check Toggle */}
        <div className={`rounded-lg border p-3 space-y-2.5 ${cardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2
                  size={14}
                  className={browserSpellEnabled ? 'text-emerald-600' : mutedText}
                />
                <span>Enable browser Spell check</span>
              </div>
              <p className={`text-[11px] mt-0.5 leading-snug ${mutedText}`}>
                {browserSpellEnabled
                  ? 'Active on editor. Right-click underlined words for fixes.'
                  : 'Paused. Turn ON to show browser underlines.'}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={browserSpellEnabled}
              onClick={() => onToggleBrowserSpell(!browserSpellEnabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                browserSpellEnabled ? 'bg-emerald-600' : isDark ? 'bg-neutral-600' : 'bg-slate-300'
              }`}
              title={browserSpellEnabled ? 'Disable browser Spell check' : 'Enable browser Spell check'}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                  browserSpellEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Language Hint for Browser Proofing */}
          <div
            className={`pt-2 border-t flex items-center justify-between gap-2 ${
              isDark ? 'border-[#3a3a3a]' : isSepia ? 'border-[#d8cbb4]' : 'border-slate-200'
            }`}
          >
            <label
              htmlFor="browser-spell-lang-select"
              className={`text-[11px] font-medium flex items-center gap-1 shrink-0 ${mutedText}`}
            >
              <Languages size={12} />
              <span>Doc Lang:</span>
            </label>
            <select
              id="browser-spell-lang-select"
              value={browserLang}
              onChange={(e) => handleLangChange(e.target.value)}
              className={`flex-1 min-w-0 text-[11px] font-medium rounded border px-2 py-1 cursor-pointer ${
                isDark
                  ? 'bg-[#202020] border-[#444] text-neutral-100'
                  : isSepia
                  ? 'bg-[#fbf7ec] border-[#cfc2a8] text-[#2c231c]'
                  : 'bg-white border-slate-300 text-slate-800'
              }`}
            >
              {BROWSER_SPELL_LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Smart Short Help for Chrome / Edge / Firefox / Android / iPhone */}
        <div className={`rounded-lg border p-3 space-y-2.5 ${cardClass}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <HelpCircle size={14} className="text-blue-500" />
              <span>Smart Short Help</span>
            </div>
            <span className={`text-[10px] font-medium ${mutedText}`}>
              Activate in browser
            </span>
          </div>

          {/* Compact Platform Tabs */}
          <div className="grid grid-cols-5 gap-1">
            {PLATFORM_HELP.map((item) => {
              const isSelected = item.id === activePlatform;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePlatform(item.id)}
                  className={`px-1.5 py-1.5 rounded text-[11px] font-semibold transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 border ${
                    isSelected
                      ? 'bg-[#185abd] text-white border-[#185abd] shadow-2xs'
                      : isDark
                      ? 'bg-[#202020] text-neutral-300 border-[#3a3a3a] hover:bg-[#303030]'
                      : isSepia
                      ? 'bg-[#fbf7ec] text-[#4a3b2c] border-[#d8cbb4] hover:bg-[#efe6cf]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {item.isMobile ? <Smartphone size={12} /> : <Monitor size={12} />}
                  <span className="truncate max-w-full">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Active Platform Short Steps */}
          <div
            className={`rounded-md border p-2.5 space-y-2 ${
              isDark
                ? 'bg-[#202020] border-[#383838]'
                : isSepia
                ? 'bg-[#fbf7ec] border-[#d8cbb4]'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="text-xs font-bold flex items-center justify-between">
              <span>{currentHelp.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                  isDark
                    ? 'bg-emerald-950/70 text-emerald-300'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                3 quick steps
              </span>
            </div>

            <ol className="space-y-1.5">
              {currentHelp.steps.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2 text-[11.5px] leading-snug">
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-bold shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            <div
              className={`text-[10.5px] pt-1.5 border-t leading-snug ${mutedText} ${
                isDark ? 'border-[#333333]' : isSepia ? 'border-[#e5dac3]' : 'border-slate-100'
              }`}
            >
              Tip: {currentHelp.tip}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Switch Option */}
      {onOpenSpellCheckV2 && (
        <div className={`px-3.5 py-2.5 border-t flex items-center justify-between gap-2 ${headerClass}`}>
          <span className={`text-[11px] ${mutedText}`}>Need offline dictionary?</span>
          <button
            type="button"
            onClick={onOpenSpellCheckV2}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-[#185abd] hover:bg-[#144a9c] text-white transition-colors cursor-pointer"
          >
            <Sparkles size={12} />
            <span>Spell Check v2</span>
          </button>
        </div>
      )}
    </aside>
  );
};

export default SpellBrowserSidebar;
