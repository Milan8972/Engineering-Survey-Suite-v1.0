import React, { useEffect, useState } from 'react';
import { ClipboardPaste, FileSpreadsheet, Table2, X } from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import {
  ExcelIntegrationManager,
  parseTabularClipboardText,
  SurveySheetBridge,
} from '../services/excel';

interface SpreadsheetDataConnectorProps {
  /** Called when the user clicks "Load from Survey Data Sheet" */
  onLoadFromSheet: () => void;
  /** Called when the user pastes tabular Excel data directly inside the tool */
  onPasteMatrix: (rows: string[][], hadHeaders: boolean) => void;
  /** Optional custom button label */
  loadLabel?: string;
  pasteLabel?: string;
  compact?: boolean;
}

/**
 * Reusable direct spreadsheet data connector bar for calculation & CAD tools.
 * Replaces legacy Excel/CSV file import buttons without requiring export/re-import.
 */
export const SpreadsheetDataConnector: React.FC<SpreadsheetDataConnectorProps> = ({
  onLoadFromSheet,
  onPasteMatrix,
  loadLabel = 'Load from Data Sheet',
  pasteLabel = 'Paste from Excel',
  compact = false,
}) => {
  const { navigate, notify } = useSuite();
  const [sheetRowCount, setSheetRowCount] = useState<number>(() => SurveySheetBridge.getActiveSummary().dataRowCount);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteDraft, setPasteDraft] = useState('');
  const [syncToCentralSheet, setSyncToCentralSheet] = useState(true);

  useEffect(() => {
    return ExcelIntegrationManager.subscribe(() => {
      setSheetRowCount(SurveySheetBridge.getActiveSummary().dataRowCount);
    });
  }, []);

  const applyPastedText = (text: string) => {
    const parsed = parseTabularClipboardText(text);
    if (parsed.rows.length === 0) {
      notify('warning', 'Nothing to Paste', 'Clipboard does not contain tabular survey rows.');
      return;
    }
    if (syncToCentralSheet) {
      SurveySheetBridge.pasteTabularTextIntoActiveSheet(text, { replaceExistingRows: false });
    }
    onPasteMatrix(parsed.rows, parsed.hasHeaderRow);
    setShowPasteBox(false);
    setPasteDraft('');
  };

  const handleQuickPasteClick = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const clip = await navigator.clipboard.readText();
        if (clip && clip.trim()) {
          applyPastedText(clip);
          return;
        }
      }
    } catch {
      // Fallback to inline Ctrl+V modal/drawer when browser restricts silent clipboard read
    }
    setShowPasteBox((v) => !v);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onLoadFromSheet}
          className={`ess-btn-blue rounded font-semibold flex items-center gap-1.5 ${
            compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
          }`}
          title="Load coordinates/rows directly from the active Excel Data Sheet without exporting or re-importing"
        >
          <Table2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            {loadLabel} ({sheetRowCount.toLocaleString()})
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleQuickPasteClick()}
          className={`ess-btn-green rounded font-semibold flex items-center gap-1.5 ${
            compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
          }`}
          title="Paste rows copied directly from Microsoft Excel, LibreOffice Calc, or Google Sheets"
        >
          <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
          <span>{pasteLabel}</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('excel-workspace')}
          className={`ess-btn-white rounded font-semibold flex items-center gap-1 ${
            compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
          }`}
          title="Open integrated Excel-style Data Sheet"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>Open Sheet</span>
        </button>
      </div>

      {showPasteBox && (
        <div className="p-2.5 rounded border border-blue-400/50 bg-[#10243A] text-[#E2E8F0] space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#7CC4FA]">
              Paste Survey Data from Excel (Press Ctrl+V below)
            </span>
            <button
              type="button"
              onClick={() => setShowPasteBox(false)}
              className="p-0.5 rounded hover:bg-[#1E3A5A] text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <textarea
            rows={4}
            autoFocus
            value={pasteDraft}
            onChange={(e) => setPasteDraft(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text/plain');
              if (pasted && pasted.includes('\n')) {
                e.preventDefault();
                applyPastedText(pasted);
              }
            }}
            placeholder={'Point No.\tEasting\tNorthing\tElevation\tDescription\nP1\t500000.000\t2500000.000\t25.500\tCP'}
            className="w-full rounded border border-[#34495C] bg-[#0B1724] text-[#F5F7FA] p-2 font-mono text-[11px] outline-none focus:border-[#078BEE]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-[#A9BCCF] cursor-pointer">
              <input
                type="checkbox"
                checked={syncToCentralSheet}
                onChange={(e) => setSyncToCentralSheet(e.target.checked)}
              />
              Also sync pasted rows to Excel Data Sheet
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPastedText(pasteDraft)}
                className="ess-btn-green px-3 py-1 rounded text-[11px] font-bold"
              >
                Apply Pasted Rows
              </button>
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
