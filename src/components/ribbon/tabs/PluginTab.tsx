import React from 'react';
import { Editor } from '@tiptap/react';
import { RibbonIcon, RibbonIconName } from '../RibbonIcons';
import { DocumentSettings } from '../../../types';
import { openExternalUrlSafe } from '../../../utils/externalLink';

export interface PluginTabProps {
  editor: Editor | null;
  settings: DocumentSettings;
  onUpdateSettings: (newSettings: Partial<DocumentSettings>) => void;
  isDarkUi?: boolean;
  isSepiaUi?: boolean;
  onNotify?: (msg: string) => void;
}

interface PluginItem {
  id: string;
  name: string;
  url: string;
  tooltip: string;
  badge: string;
  icon: RibbonIconName;
  colorGradient: string;
  iconColor: string;
}

const PRODUCTIVITY_PLUGINS: PluginItem[] = [
  {
    id: 'ncalc',
    name: 'ncalc',
    url: 'https://ncalc5.netlify.app/',
    tooltip: 'Spreadsheet',
    badge: 'Spreadsheet',
    icon: 'file-spreadsheet',
    colorGradient: 'from-emerald-600 to-green-700',
    iconColor: '#107c41',
  },
  {
    id: 'slide',
    name: 'Slide',
    url: 'https://nsl.base44.app/',
    tooltip: 'Presentation',
    badge: 'Presentation',
    icon: 'presentation',
    colorGradient: 'from-amber-600 to-orange-700',
    iconColor: '#c43e1c',
  },
  {
    id: 'nspell',
    name: 'nspell',
    url: 'https://nspell.zite.so/',
    tooltip: '1M words spell checker and Paraphraser',
    badge: 'Paraphraser',
    icon: 'spell-check',
    colorGradient: 'from-indigo-600 to-blue-700',
    iconColor: '#4f46e5',
  },
];

const CREATIVE_PLUGINS: PluginItem[] = [
  {
    id: 'npaint',
    name: 'npaint',
    url: 'https://ndraw.base44.app/',
    tooltip: 'Photo Editor',
    badge: 'Photo Editor',
    icon: 'palette',
    colorGradient: 'from-violet-600 to-indigo-700',
    iconColor: '#7c3aed',
  },
];

const SEARCH_PLUGINS: PluginItem[] = [
  {
    id: 'pixfind',
    name: 'PixFind',
    url: 'https://photo.zite.so/',
    tooltip: 'Pics Finder',
    badge: 'Pics Finder',
    icon: 'images',
    colorGradient: 'from-sky-500 to-blue-600',
    iconColor: '#0284c7',
  },
  {
    id: 'engine',
    name: 'Engine',
    url: 'https://engine.zite.so/',
    tooltip: 'Search Engine',
    badge: 'Search Engine',
    icon: 'globe',
    colorGradient: 'from-teal-600 to-cyan-600',
    iconColor: '#0d9488',
  },
  {
    id: 'omniai',
    name: 'OmniAi',
    url: 'https://omn.base44.app/',
    tooltip: 'Ai Web finder',
    badge: 'AI Web finder',
    icon: 'sparkles',
    colorGradient: 'from-fuchsia-600 to-pink-600',
    iconColor: '#9333ea',
  },
];

const MATH_PLUGINS: PluginItem[] = [
  {
    id: 'calcfx',
    name: 'CalcFX',
    url: 'https://calcfx.ai.studio/',
    tooltip: 'Scientific Calculator',
    badge: 'Calculator',
    icon: 'calculator',
    colorGradient: 'from-[#0284c7] to-[#185abd]',
    iconColor: '#0284c7',
  },
  {
    id: 'solver',
    name: 'Solver',
    url: 'https://slv.base44.app/',
    tooltip: 'Math Solver',
    badge: 'Math Solver',
    icon: 'sigma',
    colorGradient: 'from-rose-500 to-red-600',
    iconColor: '#e11d48',
  },
];

export const PluginTab: React.FC<PluginTabProps> = ({
  settings,
  onUpdateSettings,
  isDarkUi = false,
  isSepiaUi = false,
  onNotify,
}) => {
  const notify = (msg: string) => {
    if (onNotify) {
      onNotify(msg);
    }
  };

  const handleOpenPlugin = (plugin: PluginItem) => {
    notify(`Opening ${plugin.name} (${plugin.tooltip}) in new tab...`);
    openExternalUrlSafe(plugin.url);
  };

  const handleOpenFxWizard = () => {
    onUpdateSettings({
      showFxWizardPane: !settings.showFxWizardPane,
      fxWizardLatex: '',
      fxWizardIsBlock: false,
    });
    notify(settings.showFxWizardPane ? 'Closed Fx Wizard' : 'Opened Fx Equation Wizard');
  };

  const buttonSurfaceClass = isDarkUi
    ? 'border-transparent hover:bg-neutral-800 hover:border-neutral-600 text-neutral-200'
    : isSepiaUi
    ? 'border-transparent hover:bg-[#fbf8ee] hover:border-[#cfc4b0] text-[#362b24]'
    : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-800';

  const extBadgeBgClass = isDarkUi
    ? 'bg-neutral-900 border-neutral-700'
    : isSepiaUi
    ? 'bg-[#fbf8ee] border-[#cfc4b0]'
    : 'bg-white border-neutral-200';

  const extIconClass = isDarkUi
    ? 'text-neutral-300'
    : isSepiaUi
    ? 'text-[#6b5847]'
    : 'text-neutral-500';

  const pluginTitleClass = isDarkUi
    ? 'text-neutral-100'
    : isSepiaUi
    ? 'text-[#2c231c]'
    : 'text-neutral-900';

  const pluginSubtitleClass = isDarkUi
    ? 'text-neutral-400'
    : isSepiaUi
    ? 'text-[#6b5847]'
    : 'text-neutral-600';

  const groupBorderClass = isDarkUi
    ? 'border-neutral-700'
    : isSepiaUi
    ? 'border-[#d8ccb8]'
    : 'border-[#dad9d8]';

  const groupLabelClass = isDarkUi
    ? 'text-neutral-400'
    : isSepiaUi
    ? 'text-[#7c6652]'
    : 'text-neutral-500';

  const renderPluginButton = (plugin: PluginItem) => {
    return (
      <button
        key={plugin.id}
        type="button"
        onClick={() => handleOpenPlugin(plugin)}
        title={`${plugin.tooltip} — ${plugin.name} (${plugin.url})`}
        className={`flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border cursor-pointer transition-all min-w-[62px] group active:scale-95 shadow-2xs hover:shadow-xs ${buttonSurfaceClass}`}
      >
        <div className="relative mb-0.5">
          <div
            className={`w-7 h-7 rounded-lg bg-gradient-to-br ${plugin.colorGradient} text-white flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform`}
          >
            <RibbonIcon name={plugin.icon} size={16} className="text-white" />
          </div>
          <span
            className={`absolute -bottom-1 -right-1 rounded-full p-0.5 shadow-2xs border ${extBadgeBgClass}`}
          >
            <RibbonIcon name="external-link" size={8} className={extIconClass} />
          </span>
        </div>
        <span className={`text-[11px] font-semibold text-center leading-tight mt-0.5 ${pluginTitleClass}`}>
          {plugin.name}
        </span>
        <span className={`text-[9px] font-medium leading-none truncate max-w-[70px] text-center ${pluginSubtitleClass}`}>
          {plugin.badge}
        </span>
      </button>
    );
  };

  return (
    <div className="flex items-start space-x-0 w-full select-none pt-0.5 animate-in fade-in duration-150 overflow-x-auto pb-1">
      {/* GROUP 1: Productivity (ncalc, Slide, nspell) */}
      <div className={`flex flex-col items-center pr-3 border-r shrink-0 ${groupBorderClass}`}>
        <div className="flex items-start space-x-1.5">
          {PRODUCTIVITY_PLUGINS.map(renderPluginButton)}
        </div>
        <span className={`text-[10px] text-center font-medium mt-1 tracking-wide ${groupLabelClass}`}>
          Productivity
        </span>
      </div>

      {/* GROUP 2: Creative & Design (npaint) */}
      <div className={`flex flex-col items-center px-3 border-r shrink-0 ${groupBorderClass}`}>
        <div className="flex items-start space-x-1.5">
          {CREATIVE_PLUGINS.map(renderPluginButton)}
        </div>
        <span className={`text-[10px] text-center font-medium mt-1 tracking-wide ${groupLabelClass}`}>
          Creative Tools
        </span>
      </div>

      {/* GROUP 3: Search (PixFind, Engine, OmniAi) */}
      <div className={`flex flex-col items-center px-3 border-r shrink-0 ${groupBorderClass}`}>
        <div className="flex items-start space-x-1.5">
          {SEARCH_PLUGINS.map(renderPluginButton)}
        </div>
        <span className={`text-[10px] text-center font-medium mt-1 tracking-wide ${groupLabelClass}`}>
          Search
        </span>
      </div>

      {/* GROUP 4: Math & Equations (CalcFX, Solver, Fx Wizard) */}
      <div className={`flex flex-col items-center px-3 border-r shrink-0 ${groupBorderClass}`}>
        <div className="flex items-start space-x-1.5">
          {MATH_PLUGINS.map(renderPluginButton)}

          {/* Fx Wizard Equation Sidebar Toggle */}
          <button
            type="button"
            onClick={handleOpenFxWizard}
            title="Fx Wizard — Open/Close Fx Mathematical Equation Right Toolbar"
            className={`flex flex-col items-center justify-start px-2.5 py-1 rounded-lg border cursor-pointer min-w-[56px] transition-all ${
              settings.showFxWizardPane
                ? isDarkUi
                  ? 'bg-[#1e3a5f] border-[#0078d4] text-[#60a5fa]'
                  : isSepiaUi
                  ? 'bg-[#fef3c7] border-[#b45309] text-[#92400e] shadow-xs'
                  : 'bg-[#cde4f7] border-[#185abd] text-[#185abd] shadow-xs'
                : buttonSurfaceClass
            }`}
          >
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center mb-0.5 ${
                isDarkUi
                  ? 'bg-sky-950/60 text-sky-300'
                  : isSepiaUi
                  ? 'bg-[#fef3c7] text-[#92400e] border border-[#e6d5b8]'
                  : 'bg-sky-100 text-[#0284c7]'
              }`}
            >
              <span className="text-xs font-serif italic font-extrabold leading-none">Fx</span>
            </div>
            <span className={`text-[11px] font-medium text-center leading-tight ${pluginTitleClass}`}>
              Fx Wizard
            </span>
            <span
              className={`text-[9px] font-medium leading-none ${
                isDarkUi ? 'text-sky-400' : isSepiaUi ? 'text-[#92400e]' : 'text-[#0284c7]'
              }`}
            >
              Equation
            </span>
          </button>
        </div>
        <span className={`text-[10px] text-center font-medium mt-1 tracking-wide ${groupLabelClass}`}>
          Math Tools
        </span>
      </div>
    </div>
  );
};

export default PluginTab;
