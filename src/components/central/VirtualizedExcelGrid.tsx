import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  colIndexToLetters,
  ExcelCellFormattingService,
  ExcelConditionalFormattingService,
  ExcelDataValidationService,
  toA1Ref,
} from '../../services/excel';
import { cellKey } from '../../services/excel/ExcelFormulaService';
import { ExcelWorksheetModel } from '../../services/excel/types';

interface VirtualizedExcelGridProps {
  sheet: ExcelWorksheetModel;
  activeCell: { row: number; col: number };
  selectionEnd: { row: number; col: number };
  filterQuery: string;
  errorsOnlyFilter?: boolean;
  validationErrors?: Record<string, string>;
  errorRowsSet?: Set<number>;
  scrollToRow?: number | null;
  onSelectRange: (start: { row: number; col: number }, end: { row: number; col: number }) => void;
  onCommitCell: (row: number, col: number, rawInput: string) => void;
  onResizeCol: (colIdx: number, nextWidthChars: number) => void;
  onCopy?: () => void;
  onCut?: () => void;
  onPasteText?: (rawText: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onClearSelection?: () => void;
}

const DEFAULT_ROW_HEIGHT = 26;
const OVERSCAN_ROWS = 14;

export const VirtualizedExcelGrid: React.FC<VirtualizedExcelGridProps> = ({
  sheet,
  activeCell,
  selectionEnd,
  filterQuery,
  errorsOnlyFilter = false,
  validationErrors,
  errorRowsSet,
  scrollToRow,
  onSelectRange,
  onCommitCell,
  onResizeCol,
  onCopy,
  onCut,
  onPasteText,
  onUndo,
  onRedo,
  onClearSelection,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [editingCoord, setEditingCoord] = useState<{ row: number; col: number } | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const dragAnchorRef = useRef<{ row: number; col: number } | null>(null);
  const draggingRef = useRef<'cell' | 'row' | 'col' | null>(null);

  const totalCols = Math.max(sheet.colCount, 10);
  const freezeTopCount = Math.min(2, Math.max(0, sheet.freezePanes.row));

  // Scroll to target row when jumping to validation issue
  useEffect(() => {
    if (scrollToRow === null || scrollToRow === undefined || !containerRef.current) return;
    const targetTop = Math.max(0, (scrollToRow - freezeTopCount - 3) * DEFAULT_ROW_HEIGHT);
    containerRef.current.scrollTop = targetTop;
    setScrollTop(targetTop);
  }, [scrollToRow, freezeTopCount]);

  // Global mouseup to end drag-selection cleanly
  useEffect(() => {
    const onUp = () => {
      draggingRef.current = null;
      dragAnchorRef.current = null;
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, []);

  // Compute filtered body row indices (excluding frozen header row 0 when frozen)
  const visibleBodyIndices = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const total = Math.max(sheet.rowCount, 100);
    if (!q && !errorsOnlyFilter) {
      return null; // O(1) virtual index math for 10,000–50,000+ rows!
    }
    const matched: number[] = [];
    const rowBuckets = q ? new Map<number, string>() : null;
    if (rowBuckets) {
      for (const [k, cell] of Object.entries(sheet.cells)) {
        const comma = k.indexOf(',');
        const r = Number(k.slice(0, comma));
        if (r < freezeTopCount) continue;
        const prev = rowBuckets.get(r) || '';
        rowBuckets.set(r, `${prev} ${String(cell.value ?? '')} ${cell.rawInput}`.toLowerCase());
      }
    }
    for (let r = freezeTopCount; r < total; r++) {
      if (errorsOnlyFilter && !errorRowsSet?.has(r)) continue;
      if (rowBuckets && !(rowBuckets.get(r) || '').includes(q)) continue;
      matched.push(r);
    }
    return matched;
  }, [filterQuery, errorsOnlyFilter, errorRowsSet, sheet.cells, sheet.rowCount, freezeTopCount]);

  const totalBodyLogicalRows = visibleBodyIndices
    ? visibleBodyIndices.length
    : Math.max(0, Math.max(sheet.rowCount, 100) - freezeTopCount);

  const viewportHeight = 430;
  const startVIdx = Math.max(0, Math.floor(scrollTop / DEFAULT_ROW_HEIGHT) - OVERSCAN_ROWS);
  const endVIdx = Math.min(
    Math.max(0, totalBodyLogicalRows - 1),
    Math.ceil((scrollTop + viewportHeight) / DEFAULT_ROW_HEIGHT) + OVERSCAN_ROWS
  );

  const rSelMin = Math.min(activeCell.row, selectionEnd.row);
  const rSelMax = Math.max(activeCell.row, selectionEnd.row);
  const cSelMin = Math.min(activeCell.col, selectionEnd.col);
  const cSelMax = Math.max(activeCell.col, selectionEnd.col);

  const colsArray = useMemo(() => Array.from({ length: totalCols }, (_, i) => i), [totalCols]);

  const getColPx = (c: number) => {
    const ch = sheet.colWidths[c];
    return ch ? Math.round(ch * 8.2) : 122;
  };

  const beginEdit = (row: number, col: number, seedText?: string) => {
    const cell = sheet.cells[cellKey(row, col)];
    setEditingCoord({ row, col });
    setEditDraft(seedText !== undefined ? seedText : cell?.formula || cell?.rawInput || '');
  };

  const finishEdit = (commit: boolean) => {
    if (!editingCoord) return;
    if (commit) {
      onCommitCell(editingCoord.row, editingCoord.col, editDraft);
    }
    setEditingCoord(null);
  };

  const startResizeDrag = (colIdx: number, startClientX: number) => {
    const initialChars = sheet.colWidths[colIdx] || 15;
    const onMove = (ev: MouseEvent) => {
      const deltaChars = Math.round((ev.clientX - startClientX) / 8.2);
      const next = Math.max(7, Math.min(48, initialChars + deltaChars));
      onResizeCol(colIdx, next);
    };
    const onEnd = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
  };

  const visibleSlices: number[] = [];
  if (totalBodyLogicalRows > 0) {
    for (let i = startVIdx; i <= endVIdx; i++) {
      visibleSlices.push(visibleBodyIndices ? visibleBodyIndices[i] : i + freezeTopCount);
    }
  }

  const frozenRowIndices = useMemo(
    () => Array.from({ length: freezeTopCount }, (_, i) => i),
    [freezeTopCount]
  );

  const topSpacer = startVIdx * DEFAULT_ROW_HEIGHT;
  const bottomSpacer = Math.max(0, (totalBodyLogicalRows - endVIdx - 1) * DEFAULT_ROW_HEIGHT);
  const maxSelectableRow = Math.max(sheet.rowCount, 100) - 1;

  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingCoord) return; // inline input handles keys
    const ctrl = e.ctrlKey || e.metaKey;

    if (ctrl && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      onCopy?.();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      onCut?.();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      onUndo?.();
      return;
    }
    if (ctrl && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      onRedo?.();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      onSelectRange({ row: 0, col: 0 }, { row: maxSelectableRow, col: totalCols - 1 });
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onClearSelection?.();
      return;
    }
    if (e.key === 'F2' || e.key === 'Enter') {
      e.preventDefault();
      beginEdit(activeCell.row, activeCell.col);
      return;
    }

    const move = (dr: number, dc: number) => {
      e.preventDefault();
      const nr = Math.max(0, Math.min(maxSelectableRow, (e.shiftKey ? selectionEnd.row : activeCell.row) + dr));
      const nc = Math.max(0, Math.min(totalCols - 1, (e.shiftKey ? selectionEnd.col : activeCell.col) + dc));
      if (e.shiftKey) {
        onSelectRange(activeCell, { row: nr, col: nc });
      } else {
        onSelectRange({ row: nr, col: nc }, { row: nr, col: nc });
      }
    };

    if (e.key === 'ArrowUp') return move(-1, 0);
    if (e.key === 'ArrowDown') return move(1, 0);
    if (e.key === 'ArrowLeft') return move(0, -1);
    if (e.key === 'ArrowRight') return move(0, 1);
    if (e.key === 'Tab') return move(0, e.shiftKey ? -1 : 1);

    // Printable character typed directly onto cell starts editing immediately (Excel-native behavior)
    if (!ctrl && !e.altKey && e.key.length === 1) {
      e.preventDefault();
      beginEdit(activeCell.row, activeCell.col, e.key);
    }
  };

  const handleGridPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editingCoord) return; // normal input paste when editing single cell
    const text = e.clipboardData.getData('text/plain');
    if (text && onPasteText) {
      e.preventDefault();
      onPasteText(text);
    }
  };

  const renderRow = (r: number, isStickyHeaderRow: boolean) => {
    const rowSelected = r >= rSelMin && r <= rSelMax;
    const rowHeightPx = sheet.rowHeights[r] ? Math.max(24, Math.round(sheet.rowHeights[r] * 1.4)) : DEFAULT_ROW_HEIGHT;
    return (
      <tr
        key={r}
        style={{ height: rowHeightPx }}
        className={isStickyHeaderRow ? 'bg-[#134B96]' : r % 2 === 0 ? 'bg-[#101C2B]' : 'bg-[#132133]'}
      >
        <td
          onMouseDown={(e) => {
            draggingRef.current = 'row';
            dragAnchorRef.current = { row: r, col: 0 };
            if (e.shiftKey) {
              onSelectRange({ row: activeCell.row, col: 0 }, { row: r, col: totalCols - 1 });
            } else {
              onSelectRange({ row: r, col: 0 }, { row: r, col: totalCols - 1 });
            }
          }}
          onMouseEnter={() => {
            if (draggingRef.current === 'row' && dragAnchorRef.current) {
              onSelectRange({ row: dragAnchorRef.current.row, col: 0 }, { row: r, col: totalCols - 1 });
            }
          }}
          className={`border border-[#2A3B4D] text-center font-mono text-[11px] cursor-pointer sticky left-0 z-10 tabular-nums ${
            rowSelected
              ? 'bg-[#078BEE] text-white font-bold'
              : 'bg-[#172636] text-[#9EB2C6] hover:bg-[#22364A]'
          }`}
        >
          {r + 1}
        </td>

        {colsArray.map((c) => {
          const k = cellKey(r, c);
          const cell = sheet.cells[k];
          const isActive = activeCell.row === r && activeCell.col === c;
          const inSelection = r >= rSelMin && r <= rSelMax && c >= cSelMin && c <= cSelMax;
          const isEditing = editingCoord?.row === r && editingCoord?.col === c;
          const cfEval = ExcelConditionalFormattingService.evaluateCellFormatting(sheet, r, c, cell);
          const dvCheck = cell ? ExcelDataValidationService.validateCellValue(sheet, r, c, cell.value) : { valid: true };
          const surveyErr = validationErrors?.[k];
          const hasError = !dvCheck.valid || Boolean(surveyErr);
          const display = ExcelCellFormattingService.formatCellDisplayValue(cell);

          const customBg = cfEval.fillColor || cell?.style?.fillColor;
          const bg = isStickyHeaderRow
            ? '#15437D'
            : customBg || (hasError ? 'rgba(220, 38, 38, 0.20)' : inSelection ? 'rgba(7, 139, 238, 0.22)' : undefined);
          const fg = isStickyHeaderRow
            ? '#F5F7FA'
            : cfEval.fontColor || cell?.style?.fontColor || (customBg ? '#0f172a' : '#E2E8F0');
          const bold = isStickyHeaderRow || cfEval.bold || cell?.style?.bold;
          const hAlign = cell?.style?.hAlign || (typeof cell?.value === 'number' ? 'right' : 'left');

          return (
            <td
              key={c}
              onMouseDown={(e) => {
                if (isEditing) return;
                containerRef.current?.focus();
                if (e.shiftKey) {
                  onSelectRange(activeCell, { row: r, col: c });
                } else {
                  draggingRef.current = 'cell';
                  dragAnchorRef.current = { row: r, col: c };
                  onSelectRange({ row: r, col: c }, { row: r, col: c });
                }
              }}
              onMouseEnter={() => {
                if (draggingRef.current === 'cell' && dragAnchorRef.current) {
                  onSelectRange(dragAnchorRef.current, { row: r, col: c });
                }
              }}
              onDoubleClick={() => beginEdit(r, c)}
              title={
                surveyErr
                  ? `Validation Alert: ${surveyErr}`
                  : !dvCheck.valid
                  ? `Rule Alert: ${dvCheck.message}`
                  : cell?.formula
                  ? `${cell.formula} [${cell.formulaStatus?.toUpperCase()}] ${cell.formulaMessage || ''}`
                  : toA1Ref(r, c)
              }
              style={{
                backgroundColor: bg,
                color: fg,
                fontWeight: bold ? 700 : undefined,
                fontStyle: cell?.style?.italic ? 'italic' : undefined,
                textDecoration: cell?.style?.underline ? 'underline' : undefined,
                textAlign: hAlign,
              }}
              className={`border px-1.5 py-0.5 truncate relative text-[11.5px] tabular-nums ${
                isActive
                  ? 'border-[#38A5FF] ring-2 ring-[#078BEE] ring-inset z-10'
                  : hasError
                  ? 'border-red-500/90 ring-1 ring-red-500/60 ring-inset'
                  : isStickyHeaderRow
                  ? 'border-[#2D5E9E]'
                  : 'border-[#223447]'
              }`}
            >
              {cfEval.dataBarPct !== undefined && (
                <span
                  className="absolute inset-y-0.5 left-0.5 opacity-25 pointer-events-none rounded-sm"
                  style={{ width: `${cfEval.dataBarPct}%`, backgroundColor: cfEval.dataBarColor || '#3b82f6' }}
                />
              )}

              {isEditing ? (
                <input
                  type="text"
                  autoFocus
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onBlur={() => finishEdit(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      finishEdit(true);
                      onSelectRange({ row: Math.min(maxSelectableRow, r + 1), col: c }, { row: Math.min(maxSelectableRow, r + 1), col: c });
                      containerRef.current?.focus();
                    } else if (e.key === 'Tab') {
                      e.preventDefault();
                      finishEdit(true);
                      const nc = Math.max(0, Math.min(totalCols - 1, c + (e.shiftKey ? -1 : 1)));
                      onSelectRange({ row: r, col: nc }, { row: r, col: nc });
                      containerRef.current?.focus();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      finishEdit(false);
                      containerRef.current?.focus();
                    }
                  }}
                  className="w-full h-full bg-[#091522] text-white font-mono text-[11.5px] outline-none px-1"
                />
              ) : (
                <span
                  className={`relative z-[1] ${
                    cell?.formulaStatus === 'deferred'
                      ? 'text-amber-300 font-mono italic'
                      : cell?.formulaStatus === 'error'
                      ? 'text-red-400 font-mono font-bold'
                      : ''
                  }`}
                >
                  {display}
                </span>
              )}
            </td>
          );
        })}
      </tr>
    );
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleGridKeyDown}
      onPaste={handleGridPaste}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="h-[430px] overflow-auto border border-[#34495C] rounded bg-[#0E1926] relative select-none outline-none focus:ring-1 focus:ring-[#078BEE]"
    >
      <table
        className="border-collapse table-fixed text-[12px]"
        style={{ width: 54 + colsArray.reduce((s, c) => s + getColPx(c), 0) }}
      >
        <thead className="sticky top-0 z-20 bg-[#172636] text-[#DCE5EE] shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
          <tr>
            <th
              onClick={() => onSelectRange({ row: 0, col: 0 }, { row: maxSelectableRow, col: totalCols - 1 })}
              title="Click to select all cells"
              className="w-[54px] border border-[#2A3B4D] bg-[#142231] text-center font-mono text-[11px] py-1 cursor-pointer hover:bg-[#22364A]"
            >
              #
            </th>
            {colsArray.map((c) => {
              const colSelected = c >= cSelMin && c <= cSelMax;
              const wPx = getColPx(c);
              return (
                <th
                  key={c}
                  style={{ width: wPx }}
                  onMouseDown={(e) => {
                    draggingRef.current = 'col';
                    dragAnchorRef.current = { row: 0, col: c };
                    if (e.shiftKey) {
                      onSelectRange({ row: 0, col: activeCell.col }, { row: maxSelectableRow, col: c });
                    } else {
                      onSelectRange({ row: 0, col: c }, { row: maxSelectableRow, col: c });
                    }
                  }}
                  onMouseEnter={() => {
                    if (draggingRef.current === 'col' && dragAnchorRef.current) {
                      onSelectRange({ row: 0, col: dragAnchorRef.current.col }, { row: maxSelectableRow, col: c });
                    }
                  }}
                  className={`border border-[#2A3B4D] px-1.5 py-1 text-center font-mono font-bold relative cursor-pointer ${
                    colSelected ? 'bg-[#078BEE] text-white' : 'bg-[#172636] hover:bg-[#22364A]'
                  }`}
                >
                  <span>{colIndexToLetters(c)}</span>
                  <span
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      startResizeDrag(c, e.clientX);
                    }}
                    title="Drag to resize column width"
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#38A5FF]/70"
                  />
                </th>
              );
            })}
          </tr>
          {frozenRowIndices.map((r) => renderRow(r, true))}
        </thead>

        <tbody>
          {topSpacer > 0 && (
            <tr style={{ height: topSpacer }}>
              <td colSpan={totalCols + 1} />
            </tr>
          )}

          {visibleSlices.map((r) => renderRow(r, false))}

          {bottomSpacer > 0 && (
            <tr style={{ height: bottomSpacer }}>
              <td colSpan={totalCols + 1} />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
