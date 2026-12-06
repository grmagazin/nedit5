import React from 'react';

export type RibbonIconName =
  | 'alert-circle'
  | 'align-center'
  | 'align-justify'
  | 'align-left'
  | 'align-right'
  | 'bar-chart-3'
  | 'bold'
  | 'book-open'
  | 'calculator'
  | 'calendar'
  | 'camera'
  | 'check'
  | 'check-check'
  | 'check-square'
  | 'chevron-down'
  | 'chevron-up'
  | 'clipboard-paste'
  | 'code'
  | 'columns'
  | 'combine'
  | 'copy'
  | 'download'
  | 'eraser'
  | 'external-link'
  | 'eye'
  | 'file-plus-2'
  | 'file-spreadsheet'
  | 'file-text'
  | 'fold-vertical'
  | 'gauge'
  | 'globe'
  | 'grid'
  | 'heading'
  | 'headphones'
  | 'highlighter'
  | 'history'
  | 'image'
  | 'image-off'
  | 'images'
  | 'indent'
  | 'info'
  | 'italic'
  | 'keyboard'
  | 'languages'
  | 'layout-grid'
  | 'link'
  | 'link-2'
  | 'list'
  | 'list-ordered'
  | 'maximize-2'
  | 'message-square'
  | 'message-square-plus'
  | 'mic'
  | 'monitor'
  | 'moon'
  | 'outdent'
  | 'paintbrush'
  | 'palette'
  | 'pause'
  | 'pilcrow'
  | 'play'
  | 'presentation'
  | 'quote'
  | 'remove-formatting'
  | 'replace'
  | 'rotate-ccw'
  | 'rotate-cw'
  | 'rows'
  | 'ruler'
  | 'scan'
  | 'scissors'
  | 'search'
  | 'search-check'
  | 'shield-check'
  | 'sigma'
  | 'smile'
  | 'space'
  | 'sparkles'
  | 'spell-check'
  | 'split-square-vertical'
  | 'split-table'
  | 'square'
  | 'stamp'
  | 'strikethrough'
  | 'subscript'
  | 'sun'
  | 'superscript'
  | 'table'
  | 'table-properties'
  | 'tag'
  | 'target'
  | 'text-quote'
  | 'trash-2'
  | 'underline'
  | 'unlink'
  | 'volume-2'
  | 'wand-2'
  | 'x'
  | 'zap'
  | 'zoom-in'
  | 'zoom-out';

interface RibbonIconProps {
  name: RibbonIconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
  style?: React.CSSProperties;
}

export const RibbonIcon: React.FC<RibbonIconProps> = ({
  name,
  size = 16,
  className = '',
  strokeWidth = 2,
  style,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`shrink-0 ${className}`.trim()}
    style={style}
    aria-hidden="true"
  >
    <use href={`#ri-${name}`} />
  </svg>
);

/**
 * Local inline SVG sprite sheet rendered once inside RibbonToolbar.
 * Deduplicates repeated SVG geometry across all ribbon tabs without external requests.
 */
export const RibbonIconSprite: React.FC = () => (
  <svg
    aria-hidden="true"
    width="0"
    height="0"
    style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', display: 'none' }}
  >
    <defs>
      <symbol id="ri-alert-circle" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </symbol>
      <symbol id="ri-align-center" viewBox="0 0 24 24">
        <path d="M17 12H7M19 18H5M21 6H3" />
      </symbol>
      <symbol id="ri-align-justify" viewBox="0 0 24 24">
        <path d="M3 12h18M3 18h18M3 6h18" />
      </symbol>
      <symbol id="ri-align-left" viewBox="0 0 24 24">
        <path d="M15 12H3M17 18H3M21 6H3" />
      </symbol>
      <symbol id="ri-align-right" viewBox="0 0 24 24">
        <path d="M21 12H9M21 18H7M21 6H3" />
      </symbol>
      <symbol id="ri-bar-chart-3" viewBox="0 0 24 24">
        <path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3" />
      </symbol>
      <symbol id="ri-bold" viewBox="0 0 24 24">
        <path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8" />
      </symbol>
      <symbol id="ri-calculator" viewBox="0 0 24 24">
        <rect x="4" y="2" width="16" height="20" rx="2" />
        <line x1="8" y1="6" x2="16" y2="6" />
        <path d="M16 14v4M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01" />
      </symbol>
      <symbol id="ri-calendar" viewBox="0 0 24 24">
        <path d="M8 2v4M16 2v4M3 10h18" />
        <rect x="3" y="4" width="18" height="18" rx="2" />
      </symbol>
      <symbol id="ri-camera" viewBox="0 0 24 24">
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
        <circle cx="12" cy="13" r="3" />
      </symbol>
      <symbol id="ri-check" viewBox="0 0 24 24">
        <path d="M20 6 9 17l-5-5" />
      </symbol>
      <symbol id="ri-check-check" viewBox="0 0 24 24">
        <path d="M18 6 7 17l-5-5M22 10l-7.5 7.5L13 16" />
      </symbol>
      <symbol id="ri-check-square" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="m9 12 2 2 4-4" />
      </symbol>
      <symbol id="ri-chevron-down" viewBox="0 0 24 24">
        <path d="m6 9 6 6 6-6" />
      </symbol>
      <symbol id="ri-chevron-up" viewBox="0 0 24 24">
        <path d="m18 15-6-6-6 6" />
      </symbol>
      <symbol id="ri-clipboard-paste" viewBox="0 0 24 24">
        <path d="M15 2H9a1 1 0 0 0-1 1v2c0 .6.4 1 1 1h6c.6 0 1-.4 1-1V3c0-.6-.4-1-1-1z" />
        <path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2M16 4h2a2 2 0 0 1 2 2v2M11 14h10M17 10l4 4-4 4" />
      </symbol>
      <symbol id="ri-code" viewBox="0 0 24 24">
        <polyline points="16 18 22 12 16 6" />
        <polyline points="8 6 2 12 8 18" />
      </symbol>
      <symbol id="ri-columns" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M12 3v18" />
      </symbol>
      <symbol id="ri-copy" viewBox="0 0 24 24">
        <rect x="8" y="8" width="14" height="14" rx="2" />
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      </symbol>
      <symbol id="ri-download" viewBox="0 0 24 24">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
      </symbol>
      <symbol id="ri-eraser" viewBox="0 0 24 24">
        <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21M22 21H7M5 11l9 9" />
      </symbol>
      <symbol id="ri-eye" viewBox="0 0 24 24">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </symbol>
      <symbol id="ri-file-plus-2" viewBox="0 0 24 24">
        <path d="M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4M14 2v4a2 2 0 0 0 2 2h4M3 15h6M6 12v6" />
      </symbol>
      <symbol id="ri-file-text" viewBox="0 0 24 24">
        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
        <path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8" />
      </symbol>
      <symbol id="ri-grid" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
      </symbol>
      <symbol id="ri-highlighter" viewBox="0 0 24 24">
        <path d="m9 11-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
      </symbol>
      <symbol id="ri-history" viewBox="0 0 24 24">
        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5M12 7v5l4 2" />
      </symbol>
      <symbol id="ri-image" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
      </symbol>
      <symbol id="ri-indent" viewBox="0 0 24 24">
        <polyline points="3 8 7 12 3 16" />
        <path d="M21 12H11M21 6H11M21 18H11" />
      </symbol>
      <symbol id="ri-italic" viewBox="0 0 24 24">
        <line x1="19" y1="4" x2="10" y2="4" />
        <line x1="14" y1="20" x2="5" y2="20" />
        <line x1="15" y1="4" x2="9" y2="20" />
      </symbol>
      <symbol id="ri-keyboard" viewBox="0 0 24 24">
        <path d="M10 8h.01M12 12h.01M14 8h.01M16 12h.01M18 8h.01M6 8h.01M7 16h10M8 12h.01" />
        <rect x="2" y="4" width="20" height="16" rx="2" />
      </symbol>
      <symbol id="ri-languages" viewBox="0 0 24 24">
        <path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6" />
      </symbol>
      <symbol id="ri-layout-grid" viewBox="0 0 24 24">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
      </symbol>
      <symbol id="ri-link" viewBox="0 0 24 24">
        <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
      </symbol>
      <symbol id="ri-link-2" viewBox="0 0 24 24">
        <path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 1 1 0 10h-2M8 12h8" />
      </symbol>
      <symbol id="ri-list" viewBox="0 0 24 24">
        <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
      </symbol>
      <symbol id="ri-list-ordered" viewBox="0 0 24 24">
        <path d="M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />
      </symbol>
      <symbol id="ri-maximize-2" viewBox="0 0 24 24">
        <polyline points="15 3 21 3 21 9" />
        <polyline points="9 21 3 21 3 15" />
        <line x1="21" y1="3" x2="14" y2="10" />
        <line x1="3" y1="21" x2="10" y2="14" />
      </symbol>
      <symbol id="ri-message-square" viewBox="0 0 24 24">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </symbol>
      <symbol id="ri-message-square-plus" viewBox="0 0 24 24">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM12 7v6M9 10h6" />
      </symbol>
      <symbol id="ri-mic" viewBox="0 0 24 24">
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
      </symbol>
      <symbol id="ri-monitor" viewBox="0 0 24 24">
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
      </symbol>
      <symbol id="ri-moon" viewBox="0 0 24 24">
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </symbol>
      <symbol id="ri-outdent" viewBox="0 0 24 24">
        <polyline points="7 8 3 12 7 16" />
        <path d="M21 12H11M21 6H11M21 18H11" />
      </symbol>
      <symbol id="ri-paintbrush" viewBox="0 0 24 24">
        <path d="m14.6 17.6 4.7-4.7M18.4 2.6a2.1 2.1 0 0 1 3 3L16 11l-4-4 6.4-4.4Z" />
        <path d="m9.5 11.5 3 3-4.6 4.6a2 2 0 0 1-2.8 0l-.2-.2a2 2 0 0 0-2.5-.3L2 19l1.3-3.5a2 2 0 0 1 .5-.7l5.7-3.3Z" />
      </symbol>
      <symbol id="ri-palette" viewBox="0 0 24 24">
        <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
        <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
        <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
        <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
        <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.1-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.6-10-8.6Z" />
      </symbol>
      <symbol id="ri-pilcrow" viewBox="0 0 24 24">
        <path d="M13 4v16M17 4v16M19 4H9.5a4.5 4.5 0 0 0 0 9H13" />
      </symbol>
      <symbol id="ri-quote" viewBox="0 0 24 24">
        <path d="M3 21c3 0 7-1 7-8V5c0-1.2-1-2-2-2H4c-1.2 0-2 .8-2 2v6c0 1.2.8 2 2 2h4c0 2-1 4-5 4v4ZM15 21c3 0 7-1 7-8V5c0-1.2-1-2-2-2h-4c-1.2 0-2 .8-2 2v6c0 1.2.8 2 2 2h4c0 2-1 4-5 4v4Z" />
      </symbol>
      <symbol id="ri-replace" viewBox="0 0 24 24">
        <path d="M14 4c0-1.1.9-2 2-2M20 2c1.1 0 2 .9 2 2M22 8c0 1.1-.9 2-2 2M16 10c-1.1 0-2-.9-2-2M3 7l3 3 3-3M6 10V5a3 3 0 0 1 3-3h1" />
        <rect x="2" y="14" width="8" height="8" rx="2" />
      </symbol>
      <symbol id="ri-rotate-ccw" viewBox="0 0 24 24">
        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
      </symbol>
      <symbol id="ri-rotate-cw" viewBox="0 0 24 24">
        <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5" />
      </symbol>
      <symbol id="ri-rows" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 12h18" />
      </symbol>
      <symbol id="ri-ruler" viewBox="0 0 24 24">
        <path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0Z" />
        <path d="m14.5 12.5 2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2" />
      </symbol>
      <symbol id="ri-scan" viewBox="0 0 24 24">
        <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
      </symbol>
      <symbol id="ri-scissors" viewBox="0 0 24 24">
        <circle cx="6" cy="6" r="3" />
        <path d="M8.1 8.1 12 12M20 4 8.1 15.9" />
        <circle cx="6" cy="18" r="3" />
        <path d="M14.8 14.8 20 20" />
      </symbol>
      <symbol id="ri-search" viewBox="0 0 24 24">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </symbol>
      <symbol id="ri-smile" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" />
        <path d="M8 14s1.5 2 4 2 4-2 4-2" />
        <line x1="9" y1="9" x2="9.01" y2="9" />
        <line x1="15" y1="9" x2="15.01" y2="9" />
      </symbol>
      <symbol id="ri-sparkles" viewBox="0 0 24 24">
        <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z" />
        <path d="M5 3v4M19 17v4M3 5h4M17 19h4" />
      </symbol>
      <symbol id="ri-spell-check" viewBox="0 0 24 24">
        <path d="m6 16 6-12 6 12M8 12h8M16 20l2 2 4-4" />
      </symbol>
      <symbol id="ri-split-square-vertical" viewBox="0 0 24 24">
        <path d="M5 8V5c0-1 1-2 2-2h10c1 0 2 1 2 2v3M19 16v3c0 1-1 2-2 2H7c-1 0-2-1-2-2v-3M4 12h16" />
      </symbol>
      <symbol id="ri-split-table" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="6.5" rx="1.5" />
        <line x1="3" y1="6.5" x2="21" y2="6.5" strokeWidth="1.2" />
        <line x1="12" y1="3" x2="12" y2="9.5" strokeWidth="1.2" />
        <line x1="2" y1="12" x2="22" y2="12" strokeDasharray="2 2" strokeWidth="1.5" />
        <rect x="3" y="14.5" width="18" height="6.5" rx="1.5" />
        <line x1="3" y1="18" x2="21" y2="18" strokeWidth="1.2" />
        <line x1="12" y1="14.5" x2="12" y2="21" strokeWidth="1.2" />
      </symbol>
      <symbol id="ri-square" viewBox="0 0 24 24">
        <rect x="3" y="3" width="18" height="18" rx="2" />
      </symbol>
      <symbol id="ri-stamp" viewBox="0 0 24 24">
        <path d="M5 22h14M19.3 13.7A2 2 0 0 1 20 15.2V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-1.8a2 2 0 0 1 .7-1.5l1.8-1.5a2 2 0 0 0 .7-1.5v-.4a4.5 4.5 0 0 1 9 0v.4a2 2 0 0 0 .7 1.5l2.4 2Z" />
        <path d="M12 6V4a2 2 0 0 1 4 0v2" />
      </symbol>
      <symbol id="ri-strikethrough" viewBox="0 0 24 24">
        <path d="M16 4H9a3 3 0 0 0-2.8 4M14 12a4 4 0 0 1 0 8H6M4 12h16" />
      </symbol>
      <symbol id="ri-subscript" viewBox="0 0 24 24">
        <path d="m4 5 8 8M12 5l-8 8M20 19h-4c0-1.5.4-2 1.5-2.5S20 15.3 20 14a2 2 0 0 0-4 0" />
      </symbol>
      <symbol id="ri-sun" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4" />
      </symbol>
      <symbol id="ri-superscript" viewBox="0 0 24 24">
        <path d="m4 19 8-8M12 19l-8-8M20 12h-4c0-1.5.4-2 1.5-2.5S20 8.3 20 7a2 2 0 0 0-4 0" />
      </symbol>
      <symbol id="ri-table" viewBox="0 0 24 24">
        <path d="M12 3v18M3 9h18M3 15h18" />
        <rect x="3" y="3" width="18" height="18" rx="2" />
      </symbol>
      <symbol id="ri-table-properties" viewBox="0 0 24 24">
        <path d="M15 3v18M21 9H3M21 15H3" />
        <rect x="3" y="3" width="18" height="18" rx="2" />
      </symbol>
      <symbol id="ri-text-quote" viewBox="0 0 24 24">
        <path d="M17 6H3M21 12H8M21 18H8M3 12v6" />
      </symbol>
      <symbol id="ri-trash-2" viewBox="0 0 24 24">
        <path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11v6M14 11v6" />
      </symbol>
      <symbol id="ri-underline" viewBox="0 0 24 24">
        <path d="M6 4v6a6 6 0 0 0 12 0V4M4 20h16" />
      </symbol>
      <symbol id="ri-wand-2" viewBox="0 0 24 24">
        <path d="m21.6 14.3-1.4 1.4M17.7 10.7l-1.4 1.4M14 4l1.4-1.4M19.3 8.3l1.4-1.4M2 21l10-10M15 6l3 3-9.5 9.5-3-3L15 6Z" />
      </symbol>
      <symbol id="ri-x" viewBox="0 0 24 24">
        <path d="M18 6 6 18M6 6l12 12" />
      </symbol>
      <symbol id="ri-zoom-in" viewBox="0 0 24 24">
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
        <line x1="11" y1="8" x2="11" y2="14" />
        <line x1="8" y1="11" x2="14" y2="11" />
      </symbol>
      <symbol id="ri-zoom-out" viewBox="0 0 24 24">
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
        <line x1="8" y1="11" x2="14" y2="11" />
      </symbol>
      <symbol id="ri-book-open" viewBox="0 0 24 24">
        <path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
      </symbol>
      <symbol id="ri-combine" viewBox="0 0 24 24">
        <path d="M10 18H5a3 3 0 0 1-3-3v-1M14 2a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2M20 2a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2M7 21l3-3-3-3" />
        <rect x="14" y="14" width="8" height="8" rx="2" />
        <rect x="2" y="2" width="8" height="8" rx="2" />
      </symbol>
      <symbol id="ri-external-link" viewBox="0 0 24 24">
        <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      </symbol>
      <symbol id="ri-file-spreadsheet" viewBox="0 0 24 24">
        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
        <path d="M14 2v4a2 2 0 0 0 2 2h4M8 13h2M14 13h2M8 17h2M14 17h2" />
      </symbol>
      <symbol id="ri-fold-vertical" viewBox="0 0 24 24">
        <path d="M12 22v-6M12 8V2M4 12H2M10 12H8M16 12h-2M22 12h-2M15 19l-3-3-3 3M15 5l-3 3-3-3" />
      </symbol>
      <symbol id="ri-gauge" viewBox="0 0 24 24">
        <path d="m12 14 4-4M3.34 19a10 10 0 1 1 17.32 0" />
      </symbol>
      <symbol id="ri-globe" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20" />
      </symbol>
      <symbol id="ri-heading" viewBox="0 0 24 24">
        <path d="M6 12h12M6 20V4M18 20V4" />
      </symbol>
      <symbol id="ri-headphones" viewBox="0 0 24 24">
        <path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" />
      </symbol>
      <symbol id="ri-image-off" viewBox="0 0 24 24">
        <line x1="2" x2="22" y1="2" y2="22" />
        <path d="M10.4 10.4a2 2 0 1 0 2.8 2.8M13.5 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 .4-1.2M21 15V5a2 2 0 0 0-2-2H9M21 15l-3.1-3.1a2 2 0 0 0-2.8 0l-.6.6" />
      </symbol>
      <symbol id="ri-images" viewBox="0 0 24 24">
        <path d="M18 22H4a2 2 0 0 1-2-2V6M22 13l-1.3-1.3a2 2 0 0 0-2.8 0L11 18" />
        <circle cx="12" cy="8" r="2" />
        <rect width="16" height="16" x="6" y="2" rx="2" />
      </symbol>
      <symbol id="ri-info" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4M12 8h.01" />
      </symbol>
      <symbol id="ri-pause" viewBox="0 0 24 24">
        <rect x="6" y="4" width="4" height="16" rx="1" />
        <rect x="14" y="4" width="4" height="16" rx="1" />
      </symbol>
      <symbol id="ri-play" viewBox="0 0 24 24">
        <polygon points="6 3 20 12 6 21 6 3" />
      </symbol>
      <symbol id="ri-presentation" viewBox="0 0 24 24">
        <path d="M2 3h20M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3M7 21l5-5 5 5" />
      </symbol>
      <symbol id="ri-remove-formatting" viewBox="0 0 24 24">
        <path d="M4 7V4h16v3M5 20h6M13 4 8 20M15 15l5 5M20 15l-5 5" />
      </symbol>
      <symbol id="ri-search-check" viewBox="0 0 24 24">
        <path d="m8 11 2 2 4-4M21 21l-4.3-4.3" />
        <circle cx="11" cy="11" r="8" />
      </symbol>
      <symbol id="ri-shield-check" viewBox="0 0 24 24">
        <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
        <path d="m9 12 2 2 4-4" />
      </symbol>
      <symbol id="ri-sigma" viewBox="0 0 24 24">
        <path d="M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2" />
      </symbol>
      <symbol id="ri-space" viewBox="0 0 24 24">
        <path d="M22 17v1c0 .5-.5 1-1 1H3c-.5 0-1-.5-1-1v-1" />
      </symbol>
      <symbol id="ri-tag" viewBox="0 0 24 24">
        <path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4Z" />
        <circle cx="7.5" cy="7.5" r=".5" fill="currentColor" />
      </symbol>
      <symbol id="ri-target" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="2" />
      </symbol>
      <symbol id="ri-unlink" viewBox="0 0 24 24">
        <path d="m18.8 13.2 1.1-1.1a2 2 0 0 0-2.8-2.8l-1.1 1.1M5.2 10.8 4.1 11.9a2 2 0 0 0 2.8 2.8l1.1-1.1M8 2v3M2 8h3M16 19v3M19 16h3" />
      </symbol>
      <symbol id="ri-volume-2" viewBox="0 0 24 24">
        <path d="M11 4.7a.7.7 0 0 0-1.2-.5L5.8 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.8l4 3.8A.7.7 0 0 0 11 19.3z" />
        <path d="M16 9a5 5 0 0 1 0 6M19.36 18.36a9 9 0 0 0 0-12.73" />
      </symbol>
      <symbol id="ri-zap" viewBox="0 0 24 24">
        <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
      </symbol>
    </defs>
  </svg>
);
