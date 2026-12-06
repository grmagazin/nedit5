import React, { useState, useRef, useMemo, useCallback } from 'react';
import {
  DocumentSettings,
  PageBorderStyle,
  PageMargin,
  PageOrientation,
  PageSize,
} from '../../../types';
import { RibbonIcon } from '../RibbonIcons';
import { DOCUMENT_PAGE_SIZES, useClickOutside } from '../ribbonTypes';
import {
  getDefaultPageColorForTheme,
  isThemeManagedPageColor,
  resolvePageBgColor,
  resolveThemeMode,
} from '../../../utils/themeUtils';

export interface LayoutTabProps {
  settings: DocumentSettings;
  onUpdateSettings: (settings: Partial<DocumentSettings>) => void;
  isDarkUi: boolean;
}

export const LayoutTab: React.FC<LayoutTabProps> = ({
  settings,
  onUpdateSettings,
  isDarkUi,
}) => {
  const [showMarginsDropdown, setShowMarginsDropdown] = useState(false);
  const [showOrientationDropdown, setShowOrientationDropdown] = useState(false);
  const [showSizeDropdown, setShowSizeDropdown] = useState(false);
  const [showColorDropdown, setShowColorDropdown] = useState(false);
  const [showWatermarkDropdown, setShowWatermarkDropdown] = useState(false);
  const [showShadowDropdown, setShowShadowDropdown] = useState(false);

  const marginsDropdownRef = useRef<HTMLDivElement>(null);
  const orientationDropdownRef = useRef<HTMLDivElement>(null);
  const sizeDropdownRef = useRef<HTMLDivElement>(null);
  const moreSizeBtnRef = useRef<HTMLButtonElement>(null);
  const colorDropdownRef = useRef<HTMLDivElement>(null);
  const watermarkDropdownRef = useRef<HTMLDivElement>(null);
  const shadowDropdownRef = useRef<HTMLDivElement>(null);

  const dropdownRefs = useMemo(
    () => [
      marginsDropdownRef,
      orientationDropdownRef,
      sizeDropdownRef,
      moreSizeBtnRef,
      colorDropdownRef,
      watermarkDropdownRef,
      shadowDropdownRef,
    ],
    []
  );

  const closeAll = useCallback(() => {
    setShowMarginsDropdown(false);
    setShowOrientationDropdown(false);
    setShowSizeDropdown(false);
    setShowColorDropdown(false);
    setShowWatermarkDropdown(false);
    setShowShadowDropdown(false);
  }, []);

  useClickOutside(
    showMarginsDropdown ||
      showOrientationDropdown ||
      showSizeDropdown ||
      showColorDropdown ||
      showWatermarkDropdown ||
      showShadowDropdown,
    dropdownRefs,
    closeAll
  );

  return (
    <>
      {/* Photo Layout Section (Left): Margins, Orientation, Size, Columns */}
      <div className="flex items-start space-x-1.5 pr-1.5 border-r border-[#dad9d8]">
        {/* 1. Margins */}
        <div className="relative" ref={marginsDropdownRef}>
          <button
            onClick={() => setShowMarginsDropdown(!showMarginsDropdown)}
            title="Document Margins"
            className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border ${
              showMarginsDropdown
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon name="scan" size={22} className="text-[#185abd] mb-0.5" />
            <span className="text-[11px] font-medium leading-tight flex items-center">
              Margins <RibbonIcon name="chevron-down" size={11} className="ml-0.5 text-neutral-500" />
            </span>
          </button>

          {showMarginsDropdown && (
            <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded-md shadow-2xl p-2 z-50 w-52 text-left">
              <div className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider pb-1 mb-1 border-b border-neutral-100">
                Margin Presets
              </div>
              {[
                { id: 'normal', name: 'Normal', topBottom: '1"', leftRight: '1"' },
                { id: 'narrow', name: 'Narrow', topBottom: '0.5"', leftRight: '0.5"' },
                { id: 'moderate', name: 'Mod', topBottom: '1"', leftRight: '0.75"' },
                { id: 'wide', name: 'Wide', topBottom: '1"', leftRight: '1.5"' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    onUpdateSettings({ margins: m.id as PageMargin, customMargins: undefined });
                    setShowMarginsDropdown(false);
                  }}
                  title={m.id === 'moderate' ? 'Moderate' : m.name}
                  className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer flex justify-between items-center ${
                    settings.margins === m.id
                      ? 'bg-blue-50 text-[#185abd] font-semibold'
                      : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <div>
                    <div className="font-medium">{m.name}</div>
                    <div className="text-[10px] text-neutral-400">
                      Top/Bot: {m.topBottom} | Left/Right: {m.leftRight}
                    </div>
                  </div>
                  {settings.margins === m.id && <RibbonIcon name="check" size={14} className="text-[#185abd]" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 2. Orientation */}
        <div className="relative" ref={orientationDropdownRef}>
          <button
            onClick={() => setShowOrientationDropdown(!showOrientationDropdown)}
            title="Page Orientation"
            className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border ${
              showOrientationDropdown
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon name="rotate-cw" size={22} className="text-[#185abd] mb-0.5" />
            <span className="text-[11px] font-medium leading-tight flex items-center">
              {settings.orientation === 'portrait' ? 'Portr...' : 'Land'}{' '}
              <RibbonIcon name="chevron-down" size={11} className="ml-0.5 text-neutral-500" />
            </span>
          </button>

          {showOrientationDropdown && (
            <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded-md shadow-2xl p-2 z-50 w-44 text-left">
              <div className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider pb-1 mb-1 border-b border-neutral-100">
                Page Orientation
              </div>
              <button
                onClick={() => {
                  onUpdateSettings({ orientation: 'portrait' });
                  setShowOrientationDropdown(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer flex justify-between items-center ${
                  settings.orientation === 'portrait'
                    ? 'bg-blue-50 text-[#185abd] font-semibold'
                    : 'text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                <span>Portrait (Vertical)</span>
                {settings.orientation === 'portrait' && <RibbonIcon name="check" size={14} className="text-[#185abd]" />}
              </button>
              <button
                onClick={() => {
                  onUpdateSettings({ orientation: 'landscape' });
                  setShowOrientationDropdown(false);
                }}
                title="Landscape"
                className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer flex justify-between items-center ${
                  settings.orientation === 'landscape'
                    ? 'bg-blue-50 text-[#185abd] font-semibold'
                    : 'text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                <span>Land (Horizontal)</span>
                {settings.orientation === 'landscape' && <RibbonIcon name="check" size={14} className="text-[#185abd]" />}
              </button>
            </div>
          )}
        </div>

        {/* 3. Paper Size + 4. Columns + Right Size Selector Dropdown Wrapper */}
        <div className="relative" ref={sizeDropdownRef}>
          <div className="flex items-start space-x-1.5">
            <button
              onClick={() => setShowSizeDropdown(!showSizeDropdown)}
              title="Paper Page Size"
              className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border ${
                showSizeDropdown
                  ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                  : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
              }`}
            >
              <RibbonIcon name="file-text" size={22} className="text-[#185abd] mb-0.5" />
              <span className="text-[11px] font-medium leading-tight flex items-center">
                Size <RibbonIcon name="chevron-down" size={11} className="ml-0.5 text-neutral-500" />
              </span>
            </button>
          </div>

          {showSizeDropdown && (
            <div
              className={`absolute top-full left-0 mt-1 border rounded-md shadow-2xl p-2 z-50 w-64 max-h-[380px] overflow-y-auto text-left ${
                isDarkUi ? 'bg-[#222] border-neutral-700 text-neutral-200' : 'bg-white border-neutral-300 text-neutral-800'
              }`}
            >
              <div className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider pb-1 mb-1 border-b border-neutral-200 dark:border-neutral-700 flex justify-between items-center">
                <span>Paper Dimensions</span>
                <span className="text-[9px] text-neutral-400 font-normal">Default: A4</span>
              </div>
              {DOCUMENT_PAGE_SIZES.map((s) => {
                const isSelected = settings.pageSize === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => {
                      onUpdateSettings({ pageSize: s.id });
                      setShowSizeDropdown(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer flex justify-between items-center ${
                      isSelected
                        ? isDarkUi
                          ? 'bg-blue-950/60 text-blue-300 font-semibold'
                          : 'bg-blue-50 text-[#185abd] font-semibold'
                        : isDarkUi
                        ? 'text-neutral-300 hover:bg-neutral-800'
                        : 'text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    <div>
                      <div className="font-medium flex items-center space-x-1.5">
                        <span className={isSelected ? 'font-bold' : ''}>{s.name}</span>
                        <span className="text-[11px] text-neutral-500 dark:text-neutral-400 font-normal">— {s.inches}</span>
                      </div>
                      <div className="text-[10px] text-neutral-400 dark:text-neutral-500">{s.metric}</div>
                    </div>
                    {isSelected && (
                      <RibbonIcon name="check" size={14} className={isDarkUi ? 'text-blue-400' : 'text-[#185abd]'} />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Columns */}
        <div className="flex flex-col space-y-1 shrink-0">
          <button
            onClick={() => onUpdateSettings({ columns: 1 })}
            title="1 Column Layout"
            className={`flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer border whitespace-nowrap shrink-0 ${
              (settings.columns ?? 1) === 1
                ? isDarkUi
                  ? 'bg-[#1e3a5f] text-[#60a5fa] border-[#0078d4] font-semibold shadow-2xs'
                  : 'bg-[#dbeafe] text-[#185abd] border-transparent font-semibold shadow-2xs'
                : isDarkUi
                ? 'border-transparent hover:bg-white/10 text-neutral-300'
                : 'border-transparent hover:bg-white text-neutral-700'
            }`}
          >
            <RibbonIcon
              name="columns"
              size={13}
              className={
                (settings.columns ?? 1) === 1
                  ? isDarkUi
                    ? 'text-[#60a5fa]'
                    : 'text-[#185abd]'
                  : isDarkUi
                  ? 'text-neutral-300'
                  : 'text-neutral-700'
              }
            />
            <span className="whitespace-nowrap">1 Col</span>
          </button>
          <button
            onClick={() => onUpdateSettings({ columns: 2 })}
            title="2 Columns Layout"
            className={`flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer border whitespace-nowrap shrink-0 ${
              settings.columns === 2
                ? isDarkUi
                  ? 'bg-[#1e3a5f] text-[#60a5fa] border-[#0078d4] font-semibold shadow-2xs'
                  : 'bg-[#dbeafe] text-[#185abd] border-transparent font-semibold shadow-2xs'
                : isDarkUi
                ? 'border-transparent hover:bg-white/10 text-neutral-300'
                : 'border-transparent hover:bg-white text-neutral-700'
            }`}
          >
            <RibbonIcon
              name="columns"
              size={13}
              className={
                settings.columns === 2
                  ? isDarkUi
                    ? 'text-[#60a5fa]'
                    : 'text-[#185abd]'
                  : isDarkUi
                  ? 'text-neutral-300'
                  : 'text-neutral-700'
              }
            />
            <span className="whitespace-nowrap">2 Col</span>
          </button>
        </div>
      </div>

      {/* Color, Shadow, Watermark */}
      <div className="flex items-start space-x-2 px-1.5 border-r border-[#dad9d8]">
        {/* 5. Color */}
        <div className="relative" ref={colorDropdownRef}>
          <button
            onClick={() => setShowColorDropdown(!showColorDropdown)}
            title="Page Background Color"
            className={`flex flex-col items-center justify-start px-1.5 py-0.5 rounded cursor-pointer transition-all border ${
              showColorDropdown
                ? 'bg-[#ede9fe] border-[#7c3aed] text-[#7c3aed]'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon name="palette" size={20} className="text-[#7c3aed] mb-0.5" />
            <span className="text-[10.5px] font-medium leading-tight flex items-center">
              Color <RibbonIcon name="chevron-down" size={10} className="ml-0.5 text-neutral-500" />
            </span>
          </button>

          {showColorDropdown && (() => {
            const activeMode = resolveThemeMode(settings);
            const themeDefaultHex = getDefaultPageColorForTheme(activeMode);
            const resolvedPageHex = resolvePageBgColor(settings);
            const hasCustomTint = !isThemeManagedPageColor(settings.pageColor);
            const isAtThemeDefault = !hasCustomTint;

            return (
              <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded-md shadow-2xl p-3 z-50 w-60 text-left">
                <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-neutral-100">
                  <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">
                    Page Color
                  </span>
                  <span
                    className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded ${
                      hasCustomTint
                        ? 'bg-purple-100 text-purple-800'
                        : 'bg-neutral-100 text-neutral-600'
                    }`}
                  >
                    {hasCustomTint ? 'Custom Tint' : 'Theme Default'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 mb-3">
                  {[
                    { name: 'White', hex: '#ffffff' },
                    { name: 'Cream', hex: '#fefcf6' },
                    { name: 'Soft Blue', hex: '#f0f7ff' },
                    { name: 'Ice Gray', hex: '#f8fafc' },
                    { name: 'Parchment', hex: '#fbf0d9' },
                    { name: 'Light Mint', hex: '#f0fdf4' },
                    { name: 'Lavender', hex: '#faf5ff' },
                    { name: 'Slate Dark', hex: '#1e293b' },
                  ].map((c) => {
                    const isSelected = resolvedPageHex.toLowerCase() === c.hex.toLowerCase();
                    return (
                      <button
                        key={c.name}
                        onClick={() => {
                          onUpdateSettings({ pageColor: c.hex });
                          setShowColorDropdown(false);
                        }}
                        title={c.name}
                        className={`w-9 h-9 rounded border cursor-pointer hover:scale-105 transition-transform relative flex items-center justify-center ${
                          isSelected ? 'ring-2 ring-[#7c3aed]' : 'border-neutral-300'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      >
                        {isSelected && (
                          <RibbonIcon
                            name="check"
                            size={14}
                            className={c.hex === '#1e293b' ? 'text-white' : 'text-neutral-800'}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="pt-2 border-t border-neutral-100 flex items-center justify-between">
                  <span className="text-[11px] text-neutral-500">Custom Color:</span>
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(resolvedPageHex) ? resolvedPageHex : '#ffffff'}
                    onChange={(e) => onUpdateSettings({ pageColor: e.target.value })}
                    className="w-7 h-7 rounded border border-neutral-300 cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  disabled={isAtThemeDefault}
                  onClick={() => {
                    onUpdateSettings({ pageColor: themeDefaultHex });
                    setShowColorDropdown(false);
                  }}
                  className={`mt-2 w-full py-1 px-2 rounded text-[11px] font-medium border transition-colors ${
                    isAtThemeDefault
                      ? 'bg-neutral-50 text-neutral-400 border-neutral-200 cursor-default'
                      : 'bg-neutral-50 hover:bg-purple-50 text-neutral-700 hover:text-[#7c3aed] border-neutral-300 hover:border-[#7c3aed] cursor-pointer'
                  }`}
                >
                  Reset to Theme Default
                </button>
              </div>
            );
          })()}
        </div>

        {/* 6. Shadow & Borders */}
        <div className="relative" ref={shadowDropdownRef}>
          <button
            onClick={() => setShowShadowDropdown(!showShadowDropdown)}
            title="Page Shadow & Borders"
            className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border ${
              showShadowDropdown
                ? isDarkUi
                  ? 'bg-[#1e3a5f] border-[#0078d4] text-[#60a5fa]'
                  : 'bg-[#f0f7ff] border-[#cde4f7] text-[#185abd]'
                : settings.pageBorderStyle && settings.pageBorderStyle !== 'none' && settings.showShadow !== false
                ? isDarkUi
                  ? 'bg-[#1e3a5f] border-[#0078d4] text-[#60a5fa]'
                  : 'bg-[#f0f7ff] border-[#cde4f7] text-[#185abd]'
                : isDarkUi
                ? 'border-transparent hover:bg-white/10 text-neutral-400'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-600'
            }`}
          >
            <RibbonIcon name="square" size={22} className="mb-0.5" />
            <span className="text-[11px] font-medium leading-tight flex items-center">
              Shadow <RibbonIcon name="chevron-down" size={11} className="ml-0.5 text-neutral-500" />
            </span>
          </button>

          {showShadowDropdown && (
            <div
              className={`absolute top-full left-0 mt-1 border rounded-md shadow-2xl p-2 z-50 w-56 text-left ${
                isDarkUi ? 'bg-[#222] border-neutral-700 text-neutral-200' : 'bg-white border-neutral-300 text-neutral-800'
              }`}
            >
              <div className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider pb-1 mb-1 border-b border-neutral-200 dark:border-neutral-700">
                Page Shadow &amp; Borders
              </div>
              {[
                { id: 'simple-shadow', label: 'Simple Shadow', desc: 'Soft ambient drop shadow' },
                { id: 'deep-shadow', label: 'Deep Shadow', desc: 'Prominent executive shadow' },
                { id: 'box-border', label: 'Box Border (1px)', desc: 'Clean 1px solid frame' },
                { id: 'thick-border', label: 'Thick Border (2px)', desc: 'Solid 2px bold outline' },
                { id: 'dots-border', label: 'Dots Border', desc: 'Dotted boundary frame' },
                { id: 'double-border', label: 'Double Border', desc: 'Classic double line border' },
                { id: 'none', label: 'None', desc: 'Borderless flat sheet' },
              ].map((opt) => {
                const currentStyle = settings.pageBorderStyle || (settings.showShadow === false ? 'none' : 'simple-shadow');
                const isSelected = currentStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => {
                      onUpdateSettings({
                        pageBorderStyle: opt.id as PageBorderStyle,
                        showShadow: opt.id !== 'none',
                      });
                      setShowShadowDropdown(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer flex justify-between items-center ${
                      isSelected
                        ? isDarkUi
                          ? 'bg-blue-950/60 text-blue-300 font-semibold'
                          : 'bg-blue-50 text-[#185abd] font-semibold'
                        : isDarkUi
                        ? 'hover:bg-neutral-800 text-neutral-300'
                        : 'hover:bg-neutral-100 text-neutral-700'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="font-medium text-xs">{opt.label}</span>
                      <span className="text-[10px] text-neutral-400">{opt.desc}</span>
                    </div>
                    {isSelected && (
                      <RibbonIcon name="check" size={14} className={isDarkUi ? 'text-blue-400' : 'text-[#185abd]'} />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 7. Watermark */}
        <div className="relative" ref={watermarkDropdownRef}>
          <button
            onClick={() => setShowWatermarkDropdown(!showWatermarkDropdown)}
            title="Document Watermark"
            className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border ${
              showWatermarkDropdown || settings.watermark
                ? 'bg-[#ffedd5] border-[#c2410c] text-[#c2410c]'
                : isDarkUi
                ? 'border-transparent hover:bg-white/10 text-neutral-300'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon name="stamp" size={22} className="text-[#c2410c] mb-0.5" />
            <span className="text-[11px] font-medium leading-tight flex items-center">
              Watermark <RibbonIcon name="chevron-down" size={11} className="ml-0.5 text-neutral-500" />
            </span>
          </button>

          {showWatermarkDropdown && (
            <div
              className={`absolute top-full left-0 mt-1 border rounded-md shadow-2xl p-2 z-50 w-56 text-left ${
                isDarkUi ? 'bg-[#222] border-neutral-700 text-neutral-200' : 'bg-white border-neutral-300 text-neutral-800'
              }`}
            >
              <div className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider pb-1 mb-1 border-b border-neutral-200 dark:border-neutral-700">
                Page Watermarks
              </div>
              {['CONFIDENTIAL', 'DRAFT', 'URGENT', 'SAMPLE', 'TOP SECRET', 'Your Mark'].map((w) => {
                const isSelected = settings.watermark === w;
                return (
                  <button
                    key={w}
                    onClick={() => {
                      onUpdateSettings({
                        watermark: w,
                        ...(w === 'Your Mark' ? { customWatermark: settings.customWatermark || 'YOUR MARK' } : {}),
                      });
                      setShowWatermarkDropdown(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 text-xs rounded transition-colors cursor-pointer flex justify-between items-center ${
                      isSelected
                        ? 'bg-amber-50 text-[#c2410c] font-semibold'
                        : isDarkUi
                        ? 'text-neutral-300 hover:bg-neutral-800'
                        : 'text-neutral-700 hover:bg-neutral-100'
                    }`}
                  >
                    {w === 'Your Mark' ? (
                      <div className="flex flex-col">
                        <div className="flex items-center space-x-1.5">
                          <span className="font-semibold">Your Mark</span>
                          <span className="text-[9px] px-1 py-0.2 bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 rounded font-bold">
                            Custom
                          </span>
                        </div>
                        <span className="text-[10px] text-neutral-400 italic truncate max-w-[150px]">
                          "{settings.customWatermark || 'Set in Info & Setup'}"
                        </span>
                      </div>
                    ) : (
                      <span>{w}</span>
                    )}
                    {isSelected && <RibbonIcon name="check" size={14} className="text-[#c2410c]" />}
                  </button>
                );
              })}
              {settings.watermark && (
                <div className="pt-1 mt-1 border-t border-neutral-200 dark:border-neutral-700">
                  <button
                    onClick={() => {
                      onUpdateSettings({ watermark: '' });
                      setShowWatermarkDropdown(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition-colors cursor-pointer font-medium"
                  >
                    Remove Watermark
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Margins Group */}
      <div className="flex flex-col justify-between px-1.5 border-r border-[#dad9d8]">
        <div className="flex items-start space-x-1">
          {(['normal', 'narrow', 'moderate', 'wide'] as PageMargin[]).map((margin) => (
            <button
              key={margin}
              onClick={() => onUpdateSettings({ margins: margin, customMargins: undefined })}
              title={margin === 'moderate' ? 'Moderate' : margin.charAt(0).toUpperCase() + margin.slice(1)}
              className={`px-2.5 py-1.5 rounded capitalize text-xs cursor-pointer flex flex-col items-center border transition-all ${
                settings.margins === margin
                  ? isDarkUi
                    ? 'bg-[#1e3a5f] text-[#60a5fa] font-semibold border-[#0078d4] shadow-xs'
                    : 'bg-[#cde4f7] text-[#185abd] font-semibold border-[#185abd] shadow-xs'
                  : isDarkUi
                  ? 'border-transparent hover:bg-white/10 text-neutral-300'
                  : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
              }`}
            >
              <span className="font-semibold">{margin === 'moderate' ? 'Mod' : margin}</span>
              <span className="text-[9px] text-neutral-400">
                {margin === 'normal'
                  ? '1 inch'
                  : margin === 'narrow'
                  ? '0.5 inch'
                  : margin === 'moderate'
                  ? '0.75 inch'
                  : '1.5 inch'}
              </span>
            </button>
          ))}
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Margins</span>
      </div>

      {/* Orientation Group */}
      <div className="flex flex-col justify-between px-1.5 border-r border-[#dad9d8]">
        <div className="flex items-start space-x-1.5">
          {(['portrait', 'landscape'] as PageOrientation[]).map((orient) => (
            <button
              key={orient}
              onClick={() => onUpdateSettings({ orientation: orient })}
              title={orient === 'landscape' ? 'Landscape' : 'Portrait'}
              className={`px-2.5 py-1.5 rounded capitalize text-xs cursor-pointer flex flex-col items-center border transition-all ${
                settings.orientation === orient
                  ? isDarkUi
                    ? 'bg-[#1e3a5f] text-[#60a5fa] font-semibold border-[#0078d4] shadow-xs'
                    : 'bg-[#cde4f7] text-[#185abd] font-semibold border-[#185abd] shadow-xs'
                  : isDarkUi
                  ? 'border-transparent hover:bg-white/10 text-neutral-300'
                  : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
              }`}
            >
              <span className="font-semibold">{orient === 'landscape' ? 'Land' : orient}</span>
              <span className="text-[9px] text-neutral-400">
                {orient === 'portrait' ? 'Vertical' : 'Horizontal'}
              </span>
            </button>
          ))}
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Orientation</span>
      </div>

      {/* Page Paper Size */}
      <div className="flex flex-col justify-between pl-1.5 pr-2">
        <div className="flex items-start space-x-1.5">
          {[
            { id: 'a4' as PageSize, name: 'A4', desc: '8,7 × 11,6"' },
            { id: 'letter' as PageSize, name: 'Letter', desc: '8.5 × 11"' },
            { id: 'legal' as PageSize, name: 'Legal', desc: '8.5 × 14"' },
          ].map((s) => (
            <button
              key={s.id}
              onClick={() => onUpdateSettings({ pageSize: s.id })}
              className={`px-2.5 py-1.5 rounded text-xs cursor-pointer flex flex-col items-center border transition-all ${
                settings.pageSize === s.id
                  ? isDarkUi
                    ? 'bg-[#1e3a5f] text-[#60a5fa] font-semibold border-[#0078d4] shadow-xs'
                    : 'bg-[#cde4f7] text-[#185abd] font-semibold border-[#185abd] shadow-xs'
                  : isDarkUi
                  ? 'border-transparent hover:bg-white/10 text-neutral-300'
                  : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
              }`}
            >
              <span className="font-semibold">{s.name}</span>
              <span className="text-[9px] text-neutral-400">{s.desc}</span>
            </button>
          ))}
          {!['a4', 'letter', 'legal'].includes(settings.pageSize) && (
            <button
              className={`px-2.5 py-1.5 rounded text-xs cursor-pointer flex flex-col items-center border transition-all ${
                isDarkUi
                  ? 'bg-[#1e3a5f] text-[#60a5fa] font-semibold border-[#0078d4] shadow-xs'
                  : 'bg-[#cde4f7] text-[#185abd] font-semibold border-[#185abd] shadow-xs'
              }`}
            >
              <span className="font-semibold">
                {DOCUMENT_PAGE_SIZES.find((p) => p.id === settings.pageSize)?.name || settings.pageSize}
              </span>
              <span className="text-[9px] text-neutral-400">
                {DOCUMENT_PAGE_SIZES.find((p) => p.id === settings.pageSize)?.inches || ''}
              </span>
            </button>
          )}
          <button
            ref={moreSizeBtnRef}
            onClick={() => setShowSizeDropdown(!showSizeDropdown)}
            className={`px-2 py-1.5 rounded text-xs cursor-pointer flex flex-col items-center border transition-all ${
              showSizeDropdown
                ? isDarkUi
                  ? 'bg-[#1e3a5f] text-[#60a5fa] border-[#0078d4]'
                  : 'bg-[#cde4f7] text-[#185abd] border-[#185abd]'
                : isDarkUi
                ? 'border-transparent hover:bg-white/10 text-neutral-300'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
            title="All 12 Paper Sizes"
          >
            <span className="font-semibold flex items-center">
              More <RibbonIcon name="chevron-down" size={10} className="ml-0.5" />
            </span>
            <span className="text-[9px] text-neutral-400">12 sizes</span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Size</span>
      </div>
    </>
  );
};

export default LayoutTab;
