import { DocumentSettings, ThemeMode } from '../types';

export const THEME_DEFAULT_PAGE_COLORS = new Set<string>([
  '#ffffff',
  '#282828',
  '#fbf8ee',
  '#0f172a',
  '#18181b',
]);

export function resolveThemeMode(settings: Partial<DocumentSettings>): ThemeMode {
  if (settings.themeMode) return settings.themeMode;
  return settings.isDarkMode ? 'fullDark' : 'light';
}

export function getDefaultPageColorForTheme(themeMode: ThemeMode): string {
  switch (themeMode) {
    case 'fullDark':
      return '#282828';
    case 'sepia':
      return '#fbf8ee';
    case 'canvasDark':
    case 'light':
    default:
      return '#ffffff';
  }
}

export function isThemeManagedPageColor(pageColor?: string | null): boolean {
  const normalized = (pageColor || '').trim().toLowerCase();
  if (!normalized) return true;
  return THEME_DEFAULT_PAGE_COLORS.has(normalized);
}

export function resolvePageBgColor(settings: Partial<DocumentSettings>): string {
  const mode = resolveThemeMode(settings);
  if (!isThemeManagedPageColor(settings.pageColor) && settings.pageColor) {
    return settings.pageColor;
  }
  return getDefaultPageColorForTheme(mode);
}

export function isDarkHexColor(hex?: string | null): boolean {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.45;
}

export function normalizeThemeSettingsPatch(
  prev: DocumentSettings,
  partial: Partial<DocumentSettings>
): Partial<DocumentSettings> {
  const updatedPartial: Partial<DocumentSettings> = { ...partial };

  if (updatedPartial.themeMode && updatedPartial.isDarkMode === undefined) {
    updatedPartial.isDarkMode =
      updatedPartial.themeMode === 'canvasDark' || updatedPartial.themeMode === 'fullDark';
  } else if (updatedPartial.isDarkMode !== undefined && !updatedPartial.themeMode) {
    updatedPartial.themeMode = updatedPartial.isDarkMode ? 'fullDark' : 'light';
  }

  const prevMode = resolveThemeMode(prev);
  const nextMode = updatedPartial.themeMode || prevMode;

  if (updatedPartial.themeMode && updatedPartial.pageColor === undefined) {
    if (isThemeManagedPageColor(prev.pageColor) || nextMode !== prevMode) {
      updatedPartial.pageColor = getDefaultPageColorForTheme(nextMode);
    }
  }

  return updatedPartial;
}

export function normalizeLoadedDocumentSettings(settings: DocumentSettings): DocumentSettings {
  const mode = resolveThemeMode(settings);
  const normalized: DocumentSettings = {
    ...settings,
    themeMode: mode,
    isDarkMode: mode === 'canvasDark' || mode === 'fullDark',
    pageColor: resolvePageBgColor({ ...settings, themeMode: mode }),
  };
  return normalized;
}
