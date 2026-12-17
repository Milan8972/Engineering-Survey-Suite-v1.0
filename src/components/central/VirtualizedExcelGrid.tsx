import React, { useMemo, useRef, useState } from 'react';
import { colIndexToLetters, ExcelCellFormattingService, ExcelConditionalFormattingService, ExcelDataValidationService, toA1Ref } from '../../services/excel';
import { cellKey } from '../../services/excel/ExcelFormulaService';
import { ExcelWorksheetModel } from '../../services/excel/types';

interface VirtualizedExcelGridProps {
  sheet: ExcelWorksheetModel;
  activeCell: { row: number; col: number };
  selectionEnd: { row: number; col: number };
  filterQuery: string;
  onSelectRange: (start: { row: number; col: number }, end: { row: number; col: number }) => void;
  onCommitCell: (row: number, col: number, rawInput: string) => void;
  onResizeCol: (colIdx: number, nextWidthChars: number) => void;
}

const DEFAULT_ROW_HEIGHT = 25;
const OVERSCAN_ROWS = 12;

export const VirtualizedExcelGrid: React.FC<VirtualizedExcelGridProps> = ({
  sheet,
  activeCell,
  selectionEnd,
  filterQuery,
  onSelectRange,
  onCommitCell,
  onResizeCol,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [editingCoord, setEditingCoord] = useState<{ row: number; col: number } | null>(null);
  const [editDraft, setEditDraft] = useState('');

  // Compute filtered row indices if filterQuery is active
  const visibleRowIndices = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const total = Math.max(sheet.rowCount, 40);
    if (!q) {
      return null; // fast O(1) virtual index math without allocating 50,000 array items!
    }
    const matched: number[] = [0]; // always keep row 1 header visible
    const rowBuckets = new Map<number, string>();
    for (const [k, cell] of Object.entries(sheet.cells)) {
      const r = parseInt(k.split(',')[0], 10);
      if (r === 0) continue;
      const prev = rowBuckets.get(r) || '';
      rowBuckets.set(r, `${prev} ${String(cell.value ?? '')} ${cell.rawInput}`.toLowerCase());
    }
    for (let r = 1; r < total; r++) {
      if ((rowBuckets.get(r) || '').includes(q)) matched.push(r);
    }
    return matched;
  }, [filterQuery, sheet.cells, sheet.rowCount]);

  const totalLogicalRows = visibleRowIndices ? visibleRowIndices.length : Math.max(sheet.rowCount, 40);
  const totalCols = Math.max(sheet.colCount, 12);

  const viewportHeight = 410;
  const startVIdx = Math.max(0, Math.floor(scrollTop / DEFAULT_ROW_HEIGHT) - OVERSCAN_ROWS);
  const endVIdx = Math.min(totalLogicalRows - 1, Math.ceil((scrollTop + viewportHeight) / DEFAULT_ROW_HEIGHT) + OVERSCAN_ROWS);

  const rSelMin = Math.min(activeCell.row, selectionEnd.row);
  const rSelMax = Math.max(activeCell.row, selectionEnd.row);
  const cSelMin = Math.min(activeCell.col, selectionEnd.col);
  const cSelMax = Math.max(activeCell.col, selectionEnd.col);

  const colsArray = useMemo(() => Array.from({ length: totalCols }, (_, i) => i), [totalCols]);

  const getColPx = (c: number) => {
    const ch = sheet.colWidths[c];
    return ch ? Math.round(ch * 7.8) : 112;
  };

  const beginEdit = (row: number, col: number) => {
    const cell = sheet.cells[cellKey(row, col)];
    setEditingCoord({ row, col });
    setEditDraft(cell?.formula || cell?.rawInput || '');
  };

  const finishEdit = (commit: boolean) => {
    if (!editingCoord) return;
    if (commit) {
      onCommitCell(editingCoord.row, editingCoord.col, editDraft);
    }
    setEditingCoord(null);
  };

  const visibleSlices: number[] = [];
  for (let i = startVIdx; i <= endVIdx; i++) {
    visibleSlices.push(visibleRowIndices ? visibleRowIndices[i] : i);
  }

  const topSpacer = startVIdx * DEFAULT_ROW_HEIGHT;
  const bottomSpacer = Math.max(0, (totalLogicalRows - endVIdx - 1) * DEFAULT_ROW_HEIGHT);

  return (
    <div
      ref={containerRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="h-[410px] overflow-auto border border-blue-300 rounded bg-white relative select-none"
    >
      <table className="border-collapse table-fixed text-[12px]" style={{ width: 52 + colsArray.reduce((s, c) => s + getColPx(c), 0) }}>
        <thead className="sticky top-0 z-20 bg-[#dce9fa] text-blue-950 shadow-[0_1px_0_#94a3b8]">
          <tr>
            <th className="w-[52px] border border-slate-300 bg-[#cbdcf2] text-center font-mono text-[11px] py-1">
              #
            </th>
            {colsArray.map((c) => {
              const colSelected = c >= cSelMin && c <= cSelMax;
              const wPx = getColPx(c);
              return (
                <th
                  key={c}
                  style={{ width: wPx }}
                  onClick={() => onSelectRange({ row: 0, col: c }, { row: Math.min(totalLogicalRows - 1, 50), col: c })}
                  className={`border border-slate-300 px-1.5 py-1 text-center font-mono font-bold relative cursor-pointer ${
                    colSelected ? 'bg-[#1d6ee0] text-white' : 'bg-[#dce9fa] hover:bg-[#cfe2f8]'
                  }`}
                >
                  <span>{colIndexToLetters(c)}</span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      const currentW = sheet.colWidths[c] || 14;
                      onResizeCol(c, currentW >= 24 ? 12 : currentW + 4);
                    }}
                    title="Click edge to widen/reset column width"
                    className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-blue-500/60"
                  />
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody>
          {topSpacer > 0 && (
            <tr style={{ height: topSpacer }}>
              <td colSpan={totalCols + 1} />
            </tr>
          )}

          {visibleSlices.map((r) => {
            const isFrozenTop = r < sheet.freezePanes.row;
            const rowSelected = r >= rSelMin && r <= rSelMax;
            const rowHeightPx = sheet.rowHeights[r] ? Math.max(22, Math.round(sheet.rowHeights[r] * 1.4)) : DEFAULT_ROW_HEIGHT;
            return (
              <tr
                key={r}
                style={{ height: rowHeightPx }}
                className={isFrozenTop ? 'bg-[#f1f6fd]' : 'bg-white'}
              >
                <td
                  onClick={() => onSelectRange({ row: r, col: 0 }, { row: r, col: totalCols - 1 })}
                  className={`border border-slate-300 text-center font-mono text-[11px] cursor-pointer sticky left-0 z-10 ${
                    rowSelected ? 'bg-[#1d6ee0] text-white font-bold' : 'bg-[#eaf2fc] text-slate-600 hover:bg-[#d8e7fa]'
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
                  const display = ExcelCellFormattingService.formatCellDisplayValue(cell);

                  const bg = cfEval.fillColor || cell?.style?.fillColor || (inSelection ? '#eff6ff' : undefined);
                  const fg = cfEval.fontColor || cell?.style?.fontColor;
                  const bold = cfEval.bold || cell?.style?.bold;
                  const hAlign = cell?.style?.hAlign || (typeof cell?.value === 'number' ? 'right' : 'left');

                  return (
                    <td
                      key={c}
                      onClick={(e) => {
                        if (e.shiftKey) {
                          onSelectRange(activeCell, { row: r, col: c });
                        } else {
                          onSelectRange({ row: r, col: c }, { row: r, col: c });
                        }
                      }}
                      onDoubleClick={() => beginEdit(r, c)}
                      title={
                        !dvCheck.valid
                          ? `Validation Error: ${dvCheck.message}`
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
                      className={`border px-1.5 py-0.5 truncate relative text-[11px] tabular-nums ${
                        isActive
                          ? 'border-[#1d6ee0] ring-2 ring-[#1d6ee0] ring-inset z-10'
                          : !dvCheck.valid
                          ? 'border-red-500 bg-red-50'
                          : 'border-slate-200'
                      }`}
                    >
                      {cfEval.dataBarPct !== undefined && (
                        <span
                          className="absolute inset-y-0.5 left-0.5 opacity-25 pointer-events-none rounded-sm"
                          style={{ width: `${cfEval.dataBarPct}%`, backgroundColor: cfEval.dataBarColor || '#2563EB' }}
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
                              onSelectRange({ row: r + 1, col: c }, { row: r + 1, col: c });
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              finishEdit(false);
                            }
                          }}
                          className="w-full h-full bg-white text-slate-900 font-mono text-[11px] outline-none px-0.5"
                        />
                      ) : (
                        <span
                          className={`relative z-[1] ${
                            cell?.formulaStatus === 'deferred'
                              ? 'text-amber-800 font-mono italic'
                              : cell?.formulaStatus === 'error'
                              ? 'text-red-700 font-mono font-bold'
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
          })}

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
