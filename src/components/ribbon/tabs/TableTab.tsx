import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Editor } from '@tiptap/react';
import { findTable } from '@tiptap/pm/tables';
import { TextSelection } from '@tiptap/pm/state';
import { DocumentSettings } from '../../../types';
import { RibbonIcon } from '../RibbonIcons';
import { useClickOutside } from '../ribbonTypes';

const TABLE_STYLE_PRESETS = [
  { name: 'Slate Blue', class: 'theme-slate-blue', color: '#3b5998' },
  { name: 'Charcoal', class: 'theme-charcoal', color: '#2d3748' },
  { name: 'Olive Green', class: 'theme-olive', color: '#658a24' },
  { name: 'Warm Orange', class: 'theme-orange', color: '#e67e22' },
  { name: 'Pure White', class: 'theme-white', color: '#ffffff', border: '#cbd5e1' },
  { name: 'Azure Blue', class: 'theme-azure', color: '#185abd' },
  { name: 'Emerald Green', class: 'theme-green', color: '#10b981' },
  { name: 'Coral Red', class: 'theme-red', color: '#ef4444' },
  { name: 'Amber Gold', class: 'theme-amber', color: '#f59e0b' },
];

const getContrastTextColor = (hex: string): string => {
  const clean = hex.replace('#', '').trim();
  const fullHex = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = parseInt(fullHex.substring(0, 2), 16) || 0;
  const g = parseInt(fullHex.substring(2, 4), 16) || 0;
  const b = parseInt(fullHex.substring(4, 6), 16) || 0;
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 155 ? '#0f172a' : '#ffffff';
};

const getTableSoftTint = (hex: string, factor = 0.94): string => {
  const clean = hex.replace('#', '').trim();
  const fullHex = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = parseInt(fullHex.substring(0, 2), 16) || 0;
  const g = parseInt(fullHex.substring(2, 4), 16) || 0;
  const b = parseInt(fullHex.substring(4, 6), 16) || 0;
  const tr = Math.round(r + (255 - r) * factor);
  const tg = Math.round(g + (255 - g) * factor);
  const tb = Math.round(b + (255 - b) * factor);
  return `#${tr.toString(16).padStart(2, '0')}${tg.toString(16).padStart(2, '0')}${tb.toString(16).padStart(2, '0')}`;
};

const getTableBorderColor = (hex: string, darkenFactor = 0.82): string => {
  const clean = hex.replace('#', '').trim();
  const fullHex = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = parseInt(fullHex.substring(0, 2), 16) || 0;
  const g = parseInt(fullHex.substring(2, 4), 16) || 0;
  const b = parseInt(fullHex.substring(4, 6), 16) || 0;
  const dr = Math.round(r * darkenFactor);
  const dg = Math.round(g * darkenFactor);
  const db = Math.round(b * darkenFactor);
  return `#${dr.toString(16).padStart(2, '0')}${dg.toString(16).padStart(2, '0')}${db.toString(16).padStart(2, '0')}`;
};

export interface TableTabProps {
  editor: Editor | null;
  settings: DocumentSettings;
  onUpdateSettings: (settings: Partial<DocumentSettings>) => void;
  onNotify?: (msg: string) => void;
}

export const TableTab: React.FC<TableTabProps> = ({
  editor,
  settings,
  onUpdateSettings,
  onNotify,
}) => {
  const [showTableTabPicker, setShowTableTabPicker] = useState(false);
  const [tableHoverRows, setTableHoverRows] = useState(3);
  const [tableHoverCols, setTableHoverCols] = useState(3);
  const [selectedTableTheme, setSelectedTableTheme] = useState(0);
  const [selectedTableColor, setSelectedTableColor] = useState('#3b5998');
  const [isSplittingTable, setIsSplittingTable] = useState(false);

  const tableTabPickerRef = useRef<HTMLDivElement>(null);
  const tableColorPickerInputRef = useRef<HTMLInputElement>(null);
  const tableThemeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dropdownRefs = useMemo(() => [tableTabPickerRef], []);

  const closeAll = useCallback(() => setShowTableTabPicker(false), []);
  useClickOutside(showTableTabPicker, dropdownRefs, closeAll);

  useEffect(() => {
    return () => {
      if (tableThemeTimerRef.current) {
        clearTimeout(tableThemeTimerRef.current);
      }
    };
  }, []);

  const handleInsertTable = (rows: number, cols: number) => {
    if (!editor) return;
    editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
    setShowTableTabPicker(false);
  };

  const handleApplySmartTableTheme = (color: string, themeIndex: number = -1) => {
    if (!editor) return;

    if (!editor.isActive('table')) {
      editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    }

    const headerColor = color;
    const headerTextColor = getContrastTextColor(headerColor);
    const headerBorderColor = getTableBorderColor(headerColor, 0.82);
    const zebraColor = getTableSoftTint(headerColor, 0.94);
    const cellBorderColor = '#cbd5e1';

    if (tableThemeTimerRef.current) clearTimeout(tableThemeTimerRef.current);
    tableThemeTimerRef.current = setTimeout(() => {
      if ((editor as any)?.isDestroyed) return;
      try {
        const { state, view } = editor;
        const tableInfo = findTable(state.selection.$from);
        if (tableInfo) {
          const tr = state.tr;
          let rowIndex = 0;

          tableInfo.node.forEach((rowNode: any, rowOffset: number) => {
            const isHeaderRow = rowIndex === 0;

            rowNode.forEach((cellNode: any, cellOffset: number) => {
              const absCellPos = tableInfo.pos + 1 + rowOffset + 1 + cellOffset;
              let currentStyle = (cellNode.attrs.style || '') as string;
              currentStyle = currentStyle
                .replace(/background(-color)?:\s*[^;]+;?/gi, '')
                .replace(/color:\s*[^;]+;?/gi, '')
                .replace(/border-color:\s*[^;]+;?/gi, '')
                .trim();

              let newStyle = '';
              if (isHeaderRow) {
                newStyle = `${currentStyle} background-color: ${headerColor}; color: ${headerTextColor}; border-color: ${headerBorderColor}; font-weight: 600;`.trim();
              } else {
                const isEvenDataRow = (rowIndex - 1) % 2 === 1;
                const bg = isEvenDataRow ? zebraColor : '#ffffff';
                newStyle = `${currentStyle} background-color: ${bg}; border-color: ${cellBorderColor};`.trim();
              }

              tr.setNodeMarkup(absCellPos, undefined, {
                ...cellNode.attrs,
                style: newStyle,
                backgroundColor: isHeaderRow ? headerColor : (rowIndex - 1) % 2 === 1 ? zebraColor : '#ffffff',
              });
            });

            rowIndex++;
          });

          view.dispatch(tr);
        }
      } catch {
        // ProseMirror markup skipped if selection left table
      }

      const proseMirrorDom = editor.view.dom;
      const tables = proseMirrorDom.querySelectorAll('table');
      if (tables.length > 0) {
        let targetTable: HTMLTableElement = tables[tables.length - 1] as HTMLTableElement;
        tables.forEach((t) => {
          if (t.contains(document.activeElement) || window.getSelection()?.containsNode(t, true)) {
            targetTable = t as HTMLTableElement;
          }
        });

        TABLE_STYLE_PRESETS.forEach((p) => targetTable.classList.remove(p.class));
        targetTable.classList.remove('theme-purple', 'theme-teal');

        if (themeIndex >= 0 && TABLE_STYLE_PRESETS[themeIndex]) {
          targetTable.classList.add(TABLE_STYLE_PRESETS[themeIndex].class);
        }

        targetTable.dataset.customTheme = headerColor;
        targetTable.style.setProperty('--table-header-bg', headerColor);
        targetTable.style.setProperty('--table-header-color', headerTextColor);
        targetTable.style.setProperty('--table-header-border', headerBorderColor);
        targetTable.style.setProperty('--table-zebra-bg', zebraColor);

        const rows = targetTable.querySelectorAll('tr');
        let dataRowIdx = 0;
        rows.forEach((row, rIdx) => {
          const isHeader = rIdx === 0 || row.querySelector('th') !== null;
          if (isHeader) {
            const cells = row.querySelectorAll('th, td');
            cells.forEach((cell) => {
              const el = cell as HTMLElement;
              el.style.backgroundColor = headerColor;
              el.style.color = headerTextColor;
              el.style.borderColor = headerBorderColor;
              el.style.fontWeight = '600';
              el.querySelectorAll('p, span, strong').forEach((child) => {
                (child as HTMLElement).style.color = headerTextColor;
              });
            });
          } else {
            const bg = dataRowIdx % 2 === 1 ? zebraColor : '#ffffff';
            const cells = row.querySelectorAll('td');
            cells.forEach((cell) => {
              const el = cell as HTMLElement;
              el.style.backgroundColor = bg;
              el.style.borderColor = cellBorderColor;
            });
            dataRowIdx++;
          }
        });
      }

      editor.commands.focus();
    }, 40);
  };

  const handleToggleTableFullWidth = () => {
    if (!editor) return;
    const { state, view } = editor;
    const table = findTable(state.selection.$from);
    if (!table) return;

    const currentStyle = (table.node.attrs.style || '') as string;
    const isCurrentlyFull =
      currentStyle.includes('width: 100%') ||
      currentStyle.includes('width:100%') ||
      table.node.attrs.fullWidth === true;

    let newStyle = currentStyle
      .replace(/width:\s*[^;]+;?/gi, '')
      .replace(/table-layout:\s*[^;]+;?/gi, '')
      .trim();
    const nextFullWidth = !isCurrentlyFull;

    if (nextFullWidth) {
      newStyle = `${newStyle} width: 100%; table-layout: fixed;`.trim();
    } else {
      newStyle = `${newStyle} width: auto; table-layout: auto;`.trim();
    }

    const tr = state.tr;
    tr.setNodeMarkup(table.pos, undefined, {
      ...table.node.attrs,
      style: newStyle,
      fullWidth: nextFullWidth,
    });

    view.dispatch(tr);

    const domTables = view.dom.querySelectorAll('table');
    domTables.forEach((t: HTMLTableElement) => {
      if (t.contains(document.activeElement) || window.getSelection()?.containsNode(t, true)) {
        if (nextFullWidth) {
          t.style.width = '100%';
          t.style.tableLayout = 'fixed';
        } else {
          t.style.width = 'auto';
          t.style.tableLayout = 'auto';
        }
      }
    });
  };

  const handleInsertParagraphAboveTable = () => {
    if (!editor) return;
    const { state, view } = editor;
    const table = findTable(state.selection.$from);
    if (!table) return;

    const tablePos = table.pos;
    const tr = state.tr;
    const pNode = state.schema.nodes.paragraph.create();
    tr.insert(tablePos, pNode);

    const targetPos = Math.max(1, tablePos + 1);
    const resolved = tr.doc.resolve(targetPos);
    tr.setSelection(TextSelection.near(resolved));

    view.dispatch(tr);
    editor.commands.focus();
  };

  const handleInsertParagraphBelowTable = () => {
    if (!editor) return;
    const { state, view } = editor;
    const table = findTable(state.selection.$from);
    if (!table) return;

    const insertPos = table.pos + table.node.nodeSize;
    const tr = state.tr;
    const pNode = state.schema.nodes.paragraph.create();
    tr.insert(insertPos, pNode);

    const targetPos = Math.min(tr.doc.content.size - 1, insertPos + 1);
    const resolved = tr.doc.resolve(targetPos);
    tr.setSelection(TextSelection.near(resolved));

    view.dispatch(tr);
    editor.commands.focus();
  };

  const handleSplitTableAndRepeatHeader = useCallback(async () => {
    if (!editor || !editor.isActive('table')) return;

    try {
      setIsSplittingTable(true);
      const { safeImport } = await import('../../../utils/safeLazyLoad');
      const { splitTableAndRepeatHeader } = await safeImport(
        () => import('../../../utils/tableSplitUtils'),
        { name: 'tableSplitUtils', timeoutMs: 8000 }
      );
      const res = splitTableAndRepeatHeader(editor);
      if (!res.success && res.message && onNotify) {
        onNotify(res.message);
      }
    } catch {
      onNotify?.('❌ Could not split table at the current cursor position.');
    } finally {
      setIsSplittingTable(false);
    }
  }, [editor, onNotify]);

  const isTableActive = editor?.isActive('table') ?? false;
  let isTableFullWidth = false;
  if (editor && isTableActive) {
    const table = findTable(editor.state.selection.$from);
    if (table) {
      const s = (table.node.attrs.style || '') as string;
      isTableFullWidth =
        s.includes('width: 100%') || s.includes('width:100%') || table.node.attrs.fullWidth === true;
    }
  }

  return (
    <>
      {/* Group 1: Table, Table Edit, Borders, Tools */}
      <div className="flex items-start space-x-1.5 pr-1.5 border-r border-[#dad9d8]">
        <div className="relative" ref={tableTabPickerRef}>
          <button
            onClick={() => setShowTableTabPicker(!showTableTabPicker)}
            title="Insert table by dimension grid"
            className={`flex flex-col items-center justify-start px-2.5 py-1 rounded cursor-pointer transition-all border ${
              showTableTabPicker
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
            }`}
          >
            <RibbonIcon name="table" size={22} className="text-[#185abd] mb-0.5" />
            <span className="text-[11px] font-medium leading-tight flex items-center">
              Table <RibbonIcon name="chevron-down" size={11} className="ml-0.5 text-neutral-500" />
            </span>
          </button>

          {showTableTabPicker && (
            <div className="absolute top-full left-0 mt-1 bg-white border border-neutral-300 rounded-md shadow-2xl p-3 z-50 w-52">
              <div className="text-xs font-semibold text-neutral-700 mb-2">
                Insert Table ({tableHoverRows}x{tableHoverCols})
              </div>
              <div
                className="grid grid-cols-6 gap-1 mb-2"
                onMouseLeave={() => {
                  setTableHoverRows(3);
                  setTableHoverCols(3);
                }}
              >
                {Array.from({ length: 36 }).map((_, i) => {
                  const r = Math.floor(i / 6) + 1;
                  const c = (i % 6) + 1;
                  const isHovered = r <= tableHoverRows && c <= tableHoverCols;
                  return (
                    <div
                      key={i}
                      onMouseEnter={() => {
                        setTableHoverRows(r);
                        setTableHoverCols(c);
                      }}
                      onClick={() => handleInsertTable(r, c)}
                      className={`w-5 h-5 border cursor-pointer transition-colors ${
                        isHovered
                          ? 'bg-[#cde4f7] border-[#185abd]'
                          : 'bg-white border-neutral-300 hover:border-neutral-400'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="pt-2 border-t border-neutral-100 flex justify-between">
                <button
                  onClick={() => handleInsertTable(3, 3)}
                  className="text-[11px] text-[#185abd] hover:underline cursor-pointer"
                >
                  Quick 3x3 Table
                </button>
                <button
                  onClick={() => handleInsertTable(4, 5)}
                  className="text-[11px] text-[#185abd] hover:underline cursor-pointer"
                >
                  4x5 Table
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          onClick={() => onUpdateSettings({ showTableEditPane: !settings.showTableEditPane })}
          title="Table Edit — Open/Close Table Edit Right Toolbar"
          className={`flex flex-col items-center justify-start self-start px-2 py-1 rounded cursor-pointer transition-all border ${
            settings.showTableEditPane
              ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd] font-semibold'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="table-properties"
            size={22}
            className={`mb-0.5 ${settings.showTableEditPane ? 'text-[#185abd]' : 'text-neutral-700'}`}
          />
          <span className="text-[11px] font-medium leading-tight text-center">
            Table<br />Edit
          </span>
        </button>

        <button
          onClick={() => onUpdateSettings({ showBorderEditPane: !settings.showBorderEditPane })}
          title="Borders — Open/Close Border Edit Right Toolbar"
          className={`flex flex-col items-center justify-start self-start px-2 py-1 rounded cursor-pointer transition-all border ${
            settings.showBorderEditPane
              ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd] font-semibold'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="grid"
            size={22}
            className={`mb-0.5 ${settings.showBorderEditPane ? 'text-[#185abd]' : 'text-neutral-700'}`}
          />
          <span className="text-[11px] font-medium leading-tight">Borders</span>
        </button>

        <button
          onClick={() => onUpdateSettings({ showTableToolsPane: !settings.showTableToolsPane })}
          title="Table Tools — Smart Calculations & Data Tools"
          aria-label="Table Tools"
          className={`flex flex-col items-center justify-start self-start px-2 py-1 rounded cursor-pointer transition-all border ${
            settings.showTableToolsPane
              ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd] font-semibold'
              : 'border-transparent hover:bg-white hover:border-neutral-300 text-neutral-700'
          }`}
        >
          <RibbonIcon
            name="calculator"
            size={22}
            className={`mb-0.5 ${settings.showTableToolsPane ? 'text-[#185abd]' : 'text-neutral-700'}`}
          />
          <span className="text-[11px] font-medium leading-tight text-center">Tools</span>
        </button>
      </div>

      {/* Group 2: Table Style Palette */}
      <div className="flex flex-col justify-between px-1.5 border-r border-[#dad9d8]">
        <div className="grid grid-cols-5 gap-1.5 py-1">
          {TABLE_STYLE_PRESETS.map((preset, index) => {
            const isSelected = selectedTableTheme === index;
            return (
              <button
                key={preset.name}
                onClick={() => {
                  setSelectedTableTheme(index);
                  setSelectedTableColor(preset.color);
                  handleApplySmartTableTheme(preset.color, index);
                }}
                title={`Table Theme: ${preset.name} (${preset.color})`}
                className={`w-[22px] h-[22px] rounded-xs cursor-pointer transition-all hover:scale-105 relative flex items-center justify-center ${
                  isSelected ? 'ring-2 ring-[#185abd] ring-offset-1 scale-105 shadow-xs' : 'hover:opacity-90'
                }`}
                style={{
                  backgroundColor: preset.color,
                  border: preset.border ? `1px solid ${preset.border}` : '1px solid rgba(0,0,0,0.2)',
                }}
              >
                {isSelected && (
                  <RibbonIcon
                    name="check"
                    size={11}
                    className={
                      preset.color === '#ffffff' || preset.color === '#e2e8f0' || preset.color === '#cbd5e1'
                        ? 'text-neutral-800'
                        : 'text-white'
                    }
                  />
                )}
              </button>
            );
          })}

          <div className="relative">
            <button
              type="button"
              onClick={() => tableColorPickerInputRef.current?.click()}
              title={`Custom Header Color Picker (Current: ${selectedTableColor}) — Click to choose custom header color`}
              className={`w-[22px] h-[22px] rounded-xs cursor-pointer transition-all hover:scale-105 relative flex items-center justify-center ${
                selectedTableTheme === -1 ? 'ring-2 ring-[#185abd] ring-offset-1 scale-105 shadow-xs' : 'hover:opacity-90'
              }`}
              style={{
                backgroundColor: selectedTableColor,
                border: '1px solid rgba(0,0,0,0.25)',
              }}
            >
              <RibbonIcon
                name="paintbrush"
                size={12}
                style={{ color: getContrastTextColor(selectedTableColor) }}
                className="drop-shadow-xs"
              />
            </button>
            <input
              ref={tableColorPickerInputRef}
              type="color"
              value={selectedTableColor}
              onChange={(e) => {
                const newColor = e.target.value;
                setSelectedTableColor(newColor);
                setSelectedTableTheme(-1);
                handleApplySmartTableTheme(newColor, -1);
              }}
              className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
              tabIndex={-1}
              title="Pick custom header row color"
            />
          </div>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Table Styles</span>
      </div>

      {/* Group 3: Rows */}
      <div className="flex flex-col justify-between px-1.5 border-r border-[#dad9d8]">
        <div className="flex items-start space-x-1.5">
          <button
            onClick={() => {
              if (!editor) return;
              if (!editor.isActive('table')) handleInsertTable(3, 3);
              else editor.chain().focus().addRowAfter().run();
            }}
            title="Insert Row Below current position"
            className="flex flex-col items-center justify-start px-2 py-1 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer group"
          >
            <div className="relative mb-0.5">
              <RibbonIcon name="rows" size={18} className="text-neutral-700" />
            </div>
            <span className="text-[11px] font-medium leading-tight text-center">
              +Row<br />Below
            </span>
          </button>

          <button
            onClick={() => {
              if (!editor) return;
              if (!editor.isActive('table')) handleInsertTable(3, 3);
              else editor.chain().focus().addRowBefore().run();
            }}
            title="Insert Row Above current position"
            className="flex flex-col items-center justify-start px-2 py-1 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer group"
          >
            <div className="relative mb-0.5">
              <RibbonIcon name="rows" size={18} className="text-neutral-700" />
            </div>
            <span className="text-[11px] font-medium leading-tight text-center">
              +Row<br />Above
            </span>
          </button>

          <button
            onClick={() => editor?.chain().focus().deleteRow().run()}
            title="Delete current Row"
            className="flex flex-col items-center justify-start px-2 py-1 rounded hover:bg-rose-50 hover:shadow-xs text-[#be123c] cursor-pointer group"
          >
            <div className="relative mb-0.5">
              <RibbonIcon name="rows" size={18} className="text-[#be123c]" />
            </div>
            <span className="text-[11px] font-semibold leading-tight text-center text-[#be123c]">
              Del<br />Row
            </span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Rows</span>
      </div>

      {/* Group 4: Columns */}
      <div className="flex flex-col justify-between px-1.5 border-r border-[#dad9d8]">
        <div className="flex items-start space-x-1.5">
          <button
            onClick={() => {
              if (!editor) return;
              if (!editor.isActive('table')) handleInsertTable(3, 3);
              else editor.chain().focus().addColumnAfter().run();
            }}
            title="Insert Column to the Right"
            className="flex flex-col items-center justify-start px-2 py-1 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer group"
          >
            <div className="relative mb-0.5">
              <RibbonIcon name="columns" size={18} className="text-neutral-700" />
            </div>
            <span className="text-[11px] font-medium leading-tight text-center">
              +Col<br />Right
            </span>
          </button>

          <button
            onClick={() => {
              if (!editor) return;
              if (!editor.isActive('table')) handleInsertTable(3, 3);
              else editor.chain().focus().addColumnBefore().run();
            }}
            title="Insert Column to the Left"
            className="flex flex-col items-center justify-start px-2 py-1 rounded hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer group"
          >
            <div className="relative mb-0.5">
              <RibbonIcon name="columns" size={18} className="text-neutral-700" />
            </div>
            <span className="text-[11px] font-medium leading-tight text-center">
              +Col<br />Left
            </span>
          </button>

          <button
            onClick={() => editor?.chain().focus().deleteColumn().run()}
            title="Delete current Column"
            className="flex flex-col items-center justify-start px-2 py-1 rounded hover:bg-rose-50 hover:shadow-xs text-[#be123c] cursor-pointer group"
          >
            <div className="relative mb-0.5">
              <RibbonIcon name="columns" size={18} className="text-[#be123c]" />
            </div>
            <span className="text-[11px] font-semibold leading-tight text-center text-[#be123c]">
              Del<br />Col
            </span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Columns</span>
      </div>

      {/* Group 5: Table Actions */}
      <div className="flex flex-col justify-between pl-1.5 pr-2">
        <div className="flex items-start space-x-2">
          <button
            onClick={handleToggleTableFullWidth}
            disabled={!isTableActive}
            title={
              isTableFullWidth
                ? 'Table Full Width (Active: 100%) — Click to set to Auto / Normal width'
                : 'Set Active Table to Full Width (100%)'
            }
            className={`flex flex-col items-center justify-start px-2 py-1 rounded cursor-pointer transition-all border ${
              isTableFullWidth
                ? 'bg-[#cde4f7] border-[#185abd] text-[#185abd]'
                : 'border-transparent hover:bg-white hover:shadow-xs text-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed'
            }`}
          >
            <div className="flex items-center space-x-1.5 mb-0.5 mt-0.5">
              <RibbonIcon name="scan" size={16} className={isTableFullWidth ? 'text-[#185abd]' : 'text-neutral-700'} />
              <div
                className={`w-6 h-3 rounded-full transition-colors relative flex items-center p-0.5 ${
                  isTableFullWidth ? 'bg-[#185abd]' : 'bg-neutral-400'
                }`}
              >
                <div
                  className={`w-2 h-2 rounded-full bg-white shadow-xs transform transition-transform ${
                    isTableFullWidth ? 'translate-x-3' : 'translate-x-0'
                  }`}
                />
              </div>
            </div>
            <span className="text-[11px] font-medium leading-tight select-none">Full width</span>
          </button>

          <div className="h-8 w-px bg-[#dad9d8] self-center my-auto" />

          <button
            onClick={handleInsertParagraphAboveTable}
            disabled={!isTableActive}
            title="Insert Text Paragraph Above Active Table"
            className="flex flex-col items-center justify-start px-2 py-1 rounded border border-transparent hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            <RibbonIcon name="pilcrow" size={18} className="text-neutral-700 mb-0.5" />
            <span className="text-[11px] font-medium leading-tight">above</span>
          </button>

          <button
            onClick={handleInsertParagraphBelowTable}
            disabled={!isTableActive}
            title="Insert Text Paragraph Below Active Table"
            className="flex flex-col items-center justify-start px-2 py-1 rounded border border-transparent hover:bg-white hover:shadow-xs text-neutral-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            <RibbonIcon name="pilcrow" size={18} className="text-neutral-700 mb-0.5" />
            <span className="text-[11px] font-medium leading-tight">below</span>
          </button>

          <div className="h-8 w-px bg-[#dad9d8] self-center my-auto" />

          <button
            onClick={handleSplitTableAndRepeatHeader}
            disabled={!isTableActive || isSplittingTable}
            title="Split Table & Repeat Header"
            aria-label="Split Table & Repeat Header"
            className="h-[38px] px-2.5 flex items-center justify-center self-start mt-0.5 rounded border border-transparent hover:bg-white hover:border-neutral-300 hover:shadow-xs text-neutral-700 hover:text-[#185abd] active:bg-blue-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all group"
          >
            {isSplittingTable ? (
              <RibbonIcon name="rotate-cw" size={18} className="animate-spin text-[#185abd]" />
            ) : (
              <RibbonIcon
                name="split-table"
                size={20}
                strokeWidth={1.9}
                className="group-hover:scale-105 transition-transform"
              />
            )}
          </button>

          <div className="h-8 w-px bg-[#dad9d8] self-center my-auto" />

          <button
            onClick={() => editor?.chain().focus().deleteTable().run()}
            title="Delete entire Table"
            className="flex flex-col items-center justify-start px-2 py-1 rounded hover:bg-rose-50 hover:shadow-xs text-[#be123c] cursor-pointer group"
          >
            <RibbonIcon name="trash-2" size={18} className="text-[#be123c] mb-0.5" />
            <span className="text-[11px] font-semibold leading-tight text-center text-[#be123c]">
              Delete<br />Table
            </span>
          </button>
        </div>
        <span className="text-[10px] text-center text-neutral-400 font-medium tracking-wide">Table</span>
      </div>
    </>
  );
};

export default TableTab;
