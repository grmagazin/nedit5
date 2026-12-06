import React from 'react';
import { DocumentSettings, ThemeMode } from '../../../types';
import { RibbonIcon } from '../RibbonIcons';

export interface ViewTabProps {
  settings: DocumentSettings;
  onUpdateSettings: (settings: Partial<DocumentSettings>) => void;
  isDarkUi: boolean;
  effectiveThemeMode: ThemeMode;
  autoCorrectEnabled: boolean;
  onToggleAutoCorrect?: () => void;
}

export const ViewTab: React.FC<ViewTabProps> = ({
  settings,
  onUpdateSettings,
  isDarkUi,
  effectiveThemeMode,
  autoCorrectEnabled,
  onToggleAutoCorrect,
}) => {
  return (
    <div className="flex items-start space-x-0 w-full select-none pt-0.5">
      {/* SECTION 1: Print Layout & Focus Mode */}
      <div className="flex items-start space-x-1 pr-1.5">
        <button
          onClick={() => onUpdateSettings({ viewMode: 'print' })}
          title="Print Layout (Default Document View)"
          className={`flex flex-col items-center justify-start px-3.5 py-1 rounded-lg border cursor-pointer min-w-[62px] transition-all ${
            settings.viewMode === 'print'
              ? isDarkUi
                ? 'border-[#0078d4] bg-[#1e3a5f] text-[#60a5fa] shadow-xs'
                : 'border-[#c5dcfa] bg-[#deebf9] text-[#185abd]'
              : isDarkUi
              ? 'border-transparent hover:bg-white/10 text-neutral-300'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="eye"
            size={20}
            className={
              settings.viewMode === 'print'
                ? isDarkUi
                  ? 'text-[#60a5fa] mb-0.5'
                  : 'text-[#185abd] mb-0.5'
                : isDarkUi
                ? 'text-neutral-300 mb-0.5'
                : 'text-neutral-700 mb-0.5'
            }
          />
          <span
            className={`text-[11px] font-medium leading-tight text-center ${
              settings.viewMode === 'print'
                ? isDarkUi
                  ? 'text-[#60a5fa]'
                  : 'text-[#185abd]'
                : isDarkUi
                ? 'text-neutral-300'
                : 'text-neutral-700'
            }`}
          >
            Print<br />Layout
          </span>
        </button>

        <button
          onClick={() => onUpdateSettings({ isFocusMode: !settings.isFocusMode })}
          title="Focus Mode (Distraction-Free Writing)"
          className={`flex flex-col items-center justify-start px-3 py-1 rounded-lg border transition-all cursor-pointer min-w-[58px] ${
            settings.isFocusMode
              ? isDarkUi
                ? 'bg-purple-950/60 border-purple-500 text-purple-300 shadow-xs'
                : 'bg-purple-100 border-purple-300 text-purple-700'
              : isDarkUi
              ? 'border-transparent hover:bg-white/10 text-neutral-300'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon name="maximize-2" size={20} className="text-[#9333ea] mb-0.5" />
          <span className={`text-[11px] font-medium leading-tight text-center ${isDarkUi ? 'text-neutral-300' : 'text-neutral-700'}`}>
            Focus<br />Mode
          </span>
        </button>
      </div>

      <div className="h-11 w-px bg-[#dad9d8] mr-1.5 shrink-0" />

      {/* SECTION 2: Ruler, Gridlines, ¶ Marks */}
      <div className="flex flex-col justify-start space-y-1.5 pt-0.5 text-xs select-none min-w-[105px]">
        <label onClick={() => onUpdateSettings({ showRuler: !settings.showRuler })} className="flex items-center space-x-2 cursor-pointer group">
          <div
            className={`w-4 h-4 rounded-[2px] flex items-center justify-center transition-colors border ${
              settings.showRuler ? 'bg-[#185abd] border-[#185abd] text-white' : 'bg-white border-neutral-400'
            }`}
          >
            {settings.showRuler && <RibbonIcon name="check" size={11} strokeWidth={3.5} className="text-white" />}
          </div>
          <RibbonIcon name="ruler" size={14} className="text-neutral-600" />
          <span className="text-xs text-neutral-800 font-normal leading-none">Ruler</span>
        </label>

        <label onClick={() => onUpdateSettings({ showGridlines: !settings.showGridlines })} className="flex items-center space-x-2 cursor-pointer group">
          <div
            className={`w-4 h-4 rounded-[2px] flex items-center justify-center transition-colors border ${
              settings.showGridlines ? 'bg-[#185abd] border-[#185abd] text-white' : 'bg-white border-neutral-400'
            }`}
          >
            {settings.showGridlines && <RibbonIcon name="check" size={11} strokeWidth={3.5} className="text-white" />}
          </div>
          <RibbonIcon name="grid" size={14} className="text-neutral-600" />
          <span className="text-xs text-neutral-800 font-normal leading-none">Gridlines</span>
        </label>

        <label
          onClick={() =>
            onUpdateSettings({
              showParagraphMarks: settings.showParagraphMarks === false ? true : false,
            })
          }
          className="flex items-center space-x-2 cursor-pointer group"
        >
          <div
            className={`w-4 h-4 rounded-[2px] flex items-center justify-center transition-colors border ${
              settings.showParagraphMarks !== false
                ? 'bg-[#185abd] border-[#185abd] text-white'
                : 'bg-white border-neutral-400'
            }`}
          >
            {settings.showParagraphMarks !== false && (
              <RibbonIcon name="check" size={11} strokeWidth={3.5} className="text-white" />
            )}
          </div>
          <RibbonIcon name="pilcrow" size={14} className="text-neutral-600" />
          <span className="text-xs text-neutral-800 font-normal leading-none">¶ Marks</span>
        </label>
      </div>

      {/* SECTION 2B: Ruler Unit Selector */}
      <div className="flex items-start px-1">
        <button
          onClick={() => {
            const nextUnit = settings.rulerUnit === 'cm' ? 'inches' : 'cm';
            onUpdateSettings({ rulerUnit: nextUnit });
            try {
              localStorage.setItem('wordpad_ruler_unit', nextUnit);
            } catch {}
          }}
          title={`Ruler Measurement Unit: Currently ${
            settings.rulerUnit === 'cm' ? 'Centimeters (cm)' : 'Inches (in)'
          }. Click to toggle.`}
          className="flex flex-col items-center justify-start px-2 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 dark:hover:bg-neutral-800 transition-all cursor-pointer min-w-[54px]"
        >
          <div className="flex items-center gap-1 mb-0.5">
            <RibbonIcon name="ruler" size={15} className="text-[#185abd]" />
            <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-[#185abd]/10 text-[#185abd]">
              {settings.rulerUnit === 'cm' ? 'cm' : 'in'}
            </span>
          </div>
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700 dark:text-neutral-200">
            Unit<br />
            <span className="text-[9px] text-neutral-500 font-normal">
              {settings.rulerUnit === 'cm' ? 'Metric' : 'Inches'}
            </span>
          </span>
        </button>
      </div>

      <div className="h-11 w-px bg-[#dad9d8] mx-1.5 shrink-0" />

      {/* SECTION 3: Navigation Pane */}
      <div className="flex items-start px-1">
        <button
          onClick={() => onUpdateSettings({ showNavigationPane: !settings.showNavigationPane })}
          title="Navigation Pane (Headings, Pages, Search)"
          className={`flex flex-col items-center justify-start px-3 py-1 rounded-lg border transition-all cursor-pointer min-w-[70px] ${
            settings.showNavigationPane
              ? 'bg-purple-50 border-purple-300 text-purple-700 ring-1 ring-purple-300'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon name="text-quote" size={22} className="text-[#9333ea] mb-0.5" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">
            Navigation<br />Pane
          </span>
        </button>
      </div>

      <div className="h-11 w-px bg-[#dad9d8] mx-1.5 shrink-0" />

      {/* SECTION 4: Zoom Controls */}
      <div className="flex items-start space-x-1 px-1">
        <button
          onClick={() => onUpdateSettings({ zoom: 100 })}
          title="Zoom 100%"
          className="flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 cursor-pointer min-w-[50px] transition-all"
        >
          <RibbonIcon name="rotate-ccw" size={20} className="text-[#2563eb] mb-0.5" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">100%</span>
        </button>

        <button
          onClick={() => onUpdateSettings({ zoom: Math.min(200, settings.zoom + 10) })}
          title="Zoom In (+10%)"
          className="flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 cursor-pointer min-w-[58px] transition-all"
        >
          <RibbonIcon name="zoom-in" size={20} className="text-neutral-700 mb-0.5" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">Zoom In</span>
        </button>

        <button
          onClick={() => onUpdateSettings({ zoom: Math.max(50, settings.zoom - 10) })}
          title="Zoom Out (-10%)"
          className="flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700 cursor-pointer min-w-[58px] transition-all"
        >
          <RibbonIcon name="zoom-out" size={20} className="text-neutral-700 mb-0.5" />
          <span className="text-[11px] font-medium leading-tight text-center text-neutral-700">Zoom Out</span>
        </button>
      </div>

      <div className="h-11 w-px bg-[#dad9d8] mx-1.5 shrink-0" />

      {/* SECTION 5: Dark / Light Switch */}
      <div className="flex flex-col items-center px-1">
        <div className="flex items-center space-x-1.5">
          <button
            onClick={() =>
              onUpdateSettings({
                themeMode: 'light',
                isDarkMode: false,
                pageColor: '#ffffff',
              })
            }
            title="Light Mode — Standard clean office theme (White document, light canvas)"
            className={`flex flex-col items-center justify-center px-2.5 py-1 rounded-lg border transition-all cursor-pointer min-w-[50px] ${
              effectiveThemeMode === 'light'
                ? 'bg-[#0078d4] text-white border-[#0078d4] font-semibold shadow-xs'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon
              name="sun"
              size={20}
              className={effectiveThemeMode === 'light' ? 'text-white mb-0.5' : 'text-amber-500 mb-0.5'}
            />
            <span
              className={`text-[11px] leading-tight text-center font-medium ${
                effectiveThemeMode === 'light' ? 'text-white' : 'text-neutral-700'
              }`}
            >
              Light
            </span>
          </button>

          <button
            onClick={() =>
              onUpdateSettings({
                themeMode: 'canvasDark',
                isDarkMode: true,
                pageColor: '#ffffff',
              })
            }
            title="Canvas Dark — Soothing dark canvas with crisp white document"
            className={`flex flex-col items-center justify-center px-2.5 py-1 rounded-lg border transition-all cursor-pointer min-w-[56px] ${
              effectiveThemeMode === 'canvasDark'
                ? 'bg-[#0078d4] text-white border-[#0078d4] font-semibold shadow-xs'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <div
              className={`w-[19px] h-[19px] rounded-[3px] border flex items-center justify-center mb-0.5 ${
                effectiveThemeMode === 'canvasDark'
                  ? 'bg-neutral-900 border-white/80'
                  : 'bg-neutral-800 border-neutral-700'
              }`}
            >
              <div className="w-[9px] h-[12px] bg-white rounded-[1px] shadow-2xs" />
            </div>
            <span
              className={`text-[11px] leading-tight text-center font-medium ${
                effectiveThemeMode === 'canvasDark' ? 'text-white' : 'text-neutral-700'
              }`}
            >
              Canvas Dark
            </span>
          </button>

          <button
            onClick={() =>
              onUpdateSettings({
                themeMode: 'fullDark',
                isDarkMode: true,
                pageColor: '#282828',
              })
            }
            title="Full Dark — Complete dark mode for canvas, ribbon, and document page"
            className={`flex flex-col items-center justify-center px-2.5 py-1 rounded-lg border transition-all cursor-pointer min-w-[54px] ${
              effectiveThemeMode === 'fullDark'
                ? 'bg-[#0078d4] text-white border-[#0078d4] font-bold shadow-xs'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon
              name="moon"
              size={20}
              className={effectiveThemeMode === 'fullDark' ? 'text-white mb-0.5' : 'text-neutral-700 mb-0.5'}
            />
            <span
              className={`text-[11px] leading-tight text-center font-medium ${
                effectiveThemeMode === 'fullDark' ? 'text-white' : 'text-neutral-700'
              }`}
            >
              Full Dark
            </span>
          </button>

          <button
            onClick={() =>
              onUpdateSettings({
                themeMode: 'sepia',
                isDarkMode: false,
                pageColor: '#fbf8ee',
              })
            }
            title="Sepia — Warm soothing Eye Comfort reading & writing mode"
            className={`flex flex-col items-center justify-center px-2.5 py-1 rounded-lg border transition-all cursor-pointer min-w-[50px] ${
              effectiveThemeMode === 'sepia'
                ? 'bg-[#0078d4] text-white border-[#0078d4] font-semibold shadow-xs'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <div
              className={`w-[18px] h-[18px] rounded-full border mb-0.5 ${
                effectiveThemeMode === 'sepia'
                  ? 'bg-[#fbf8ee] border-white shadow-xs'
                  : 'bg-[#d4a373] border-[#a07a4a]'
              }`}
            />
            <span
              className={`text-[11px] leading-tight text-center font-medium ${
                effectiveThemeMode === 'sepia' ? 'text-white' : 'text-neutral-700'
              }`}
            >
              Sepia
            </span>
          </button>
        </div>

        <span className="text-[11px] font-bold text-amber-500 dark:text-amber-400 tracking-tight mt-1 select-none">
          Dark / Light Switch
        </span>
      </div>

      <div className="h-11 w-px bg-[#dad9d8] mx-1.5 shrink-0" />

      {/* SECTION 6: AutoCorrect */}
      <div className="flex flex-col items-center justify-start px-1">
        <button
          type="button"
          onClick={onToggleAutoCorrect}
          title="Auto Correct"
          className={`flex flex-col items-center justify-center px-2.5 py-1 rounded-lg border transition-all cursor-pointer min-w-[76px] ${
            autoCorrectEnabled
              ? isDarkUi
                ? 'border-emerald-500 bg-emerald-950/60 text-emerald-300 font-semibold shadow-xs'
                : 'border-emerald-300 bg-emerald-50 text-emerald-700 font-semibold shadow-xs'
              : isDarkUi
              ? 'border-transparent hover:bg-white/10 text-neutral-400'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="sparkles"
            size={20}
            className={
              autoCorrectEnabled ? 'text-emerald-600 dark:text-emerald-400 mb-0.5' : 'text-neutral-400 mb-0.5'
            }
          />
          <span className="text-[11px] leading-tight text-center font-medium">
            Corect: <span className="font-bold">{autoCorrectEnabled ? 'ON' : 'OFF'}</span>
          </span>
        </button>
        <span className="text-[10px] text-neutral-400 dark:text-neutral-500 tracking-tight mt-1 select-none">
          Smart Guard
        </span>
      </div>
    </div>
  );
};

export default ViewTab;
