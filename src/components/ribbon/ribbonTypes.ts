import { useEffect, RefObject } from 'react';
import { Editor } from '@tiptap/react';
import { DocumentSettings, PageSize, ThemeMode } from '../../types';
import { CopiedWordFormat } from '../../utils/formatPainter';

export const DOCUMENT_PAGE_SIZES: {
  id: PageSize;
  name: string;
  inches: string;
  metric: string;
}[] = [
  { id: 'a4', name: 'A4', inches: '8,7 × 11,6"', metric: '210 × 297 mm' },
  { id: 'letter', name: 'Letter', inches: '8.5 × 11"', metric: '216 × 279 mm' },
  { id: 'legal', name: 'Legal', inches: '8.5 × 14"', metric: '216 × 356 mm' },
  { id: 'a3', name: 'A3', inches: '11.69 × 16.54"', metric: '297 × 420 mm' },
  { id: 'a5', name: 'A5', inches: '5.83 × 8.27"', metric: '148 × 210 mm' },
  { id: 'executive', name: 'Executive', inches: '7.25 × 10.5"', metric: '184 × 267 mm' },
  { id: 'tabloid', name: 'Tabloid', inches: '11 × 17"', metric: '279 × 432 mm' },
  { id: 'b5', name: 'B5', inches: '6.93 × 9.84"', metric: '176 × 250 mm' },
  { id: 'a6', name: 'A6', inches: '4.13 × 5.83"', metric: '105 × 148 mm' },
  { id: 'folio', name: 'Folio', inches: '8.5 × 13"', metric: '216 × 330 mm' },
  { id: 'statement', name: 'Statement', inches: '5.5 × 8.5"', metric: '140 × 216 mm' },
  { id: 'ledger', name: 'Ledger', inches: '17 × 11"', metric: '432 × 279 mm' },
];

export const REVIEW_LANGUAGES = [
  { label: 'Greek (Ελληνικά)', code: 'el-GR' },
  { label: 'English (United States)', code: 'en-US' },
  { label: 'English (United Kingdom)', code: 'en-GB' },
  { label: 'Spanish (Español)', code: 'es-ES' },
  { label: 'French (Français)', code: 'fr-FR' },
  { label: 'German (Deutsch)', code: 'de-DE' },
  { label: 'Italian (Italiano)', code: 'it-IT' },
  { label: 'Portuguese (Português)', code: 'pt-PT' },
  { label: 'Russian (Русский)', code: 'ru-RU' },
  { label: 'Chinese (中文)', code: 'zh-CN' },
  { label: 'Japanese (日本語)', code: 'ja-JP' },
];

export interface RibbonTabProps {
  editor: Editor | null;
  settings: DocumentSettings;
  onUpdateSettings: (settings: Partial<DocumentSettings>) => void;
  isDarkUi: boolean;
  isSepiaUi: boolean;
  effectiveThemeMode: ThemeMode;
  onNotify: (msg: string) => void;
  activeFormatPainter: CopiedWordFormat | null;
  onFormatPainterAction: (mode?: 'single' | 'persistent') => void;
  onPasteFormatAction: () => void;
}

export function useClickOutside(
  isOpen: boolean,
  refs: RefObject<HTMLElement | null>[],
  onClose: () => void
) {
  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const clickedInside = refs.some((r) => r.current && r.current.contains(target));
      if (!clickedInside) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [isOpen, refs, onClose]);
}
