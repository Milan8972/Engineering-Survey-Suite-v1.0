import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownAZ,
  ArrowUpZA,
  BarChart3,
  BookTemplate,
  CheckCircle2,
  ClipboardCopy,
  ClipboardPaste,
  Download,
  FilePlus2,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  Lock,
  Play,
  Plus,
  Printer,
  Redo2,
  Replace,
  Save,
  Scissors,
  Search,
  ShieldCheck,
  Table2,
  Undo2,
  Upload,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import {
  cellKey,
  colIndexToLetters,
  ENGINEERING_EXCEL_TEMPLATES,
  ExcelCellFormattingService,
  ExcelChartService,
  ExcelConditionalFormattingService,
  ExcelDataValidationService,
  ExcelExportService,
  ExcelFilterService,
  ExcelHyperlinkService,
  ExcelImportService,
  ExcelIntegrationManager,
  ExcelNamedRangeService,
  ExcelPerformanceService,
  ExcelPivotDataService,
  ExcelPrintService,
  ExcelProtectionService,
  ExcelTableService,
  ExcelVerificationService,
  ExcelWorkbookService,
  ExcelWorksheetService,
  SUPPORTED_EXCEL_FUNCTIONS,
  toA1Ref,
} from '../../services/excel';
import { ExcelVerificationSuiteResult } from '../../services/excel/ExcelVerificationService';
import {
  ConditionalRuleType,
  ExcelChartType,
  ExcelImportOptions,
  ExcelImportResult,
  ExcelWorkbookModel,
  ValidationRuleType,
} from '../../services/excel/types';
import { ExcelChartRenderer } from './ExcelChartRenderer';
import { VirtualizedExcelGrid } from './VirtualizedExcelGrid';

type StudioTab = 'grid' | 'rules' | 'charts' | 'print' | 'templates' | 'large-qa';

export const ExcelWorkspaceView: React.FC = () => {
  const { activeProject, registerProjectFile, notify, requestConfirm, addReport, navigate } = useSuite();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [workbooks, setWorkbooks] = useState<ExcelWorkbookModel[]>(() => ExcelIntegrationManager.getOpenWorkbooks());
  const [wb, setWb] = useState<ExcelWorkbookModel>(() => ExcelIntegrationManager.getActiveWorkbook());
  const [undoStack, setUndoStack] = useState<ExcelWorkbookModel[]>([]);
  const [redoStack, setRedoStack] = useState<ExcelWorkbookModel[]>([]);

  useEffect(() => {
    return ExcelIntegrationManager.subscribe(() => {
      setWorkbooks([...ExcelIntegrationManager.getOpenWorkbooks()]);
      setWb(ExcelIntegrationManager.getActiveWorkbook());
    });
  }, []);

  const commitWb = (next: ExcelWorkbookModel, pushUndo = true) => {
    if (pushUndo) {
      setUndoStack((prev) => [...prev.slice(-24), wb]);
      setRedoStack([]);
    }
    ExcelIntegrationManager.updateActiveWorkbook(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, wb]);
    ExcelIntegrationManager.updateActiveWorkbook(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, wb]);
    ExcelIntegrationManager.updateActiveWorkbook(next);
  };

  const activeSheet = useMemo(
    () => wb.sheets.find((s) => s.id === wb.activeSheetId) || wb.sheets[0],
    [wb]
  );

  const [studioTab, setStudioTab] = useState<StudioTab>('grid');
  const [activeCell, setActiveCell] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [selectionEnd, setSelectionEnd] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [formulaInput, setFormulaInput] = useState<string>('');
  const [filterQuery, setFilterQuery] = useState<string>('');
  const [clipboard, setClipboard] = useState<string[][] | null>(null);

  // Find / Replace & Sheet rename state
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showFindBar, setShowFindBar] = useState(false);
  const [renameSheetInput, setRenameSheetInput] = useState('');
  const [showPropertiesModal, setShowPropertiesModal] = useState(false);
  const [showSaveAsBar, setShowSaveAsBar] = useState(false);
  const [saveAsName, setSaveAsName] = useState('');

  // Sync formula bar with selected cell
  useEffect(() => {
    const cell = activeSheet.cells[cellKey(activeCell.row, activeCell.col)];
    setFormulaInput(cell?.formula || cell?.rawInput || '');
  }, [activeCell, activeSheet]);

  const selectionRefString = useMemo(() => {
    const r1 = Math.min(activeCell.row, selectionEnd.row);
    const c1 = Math.min(activeCell.col, selectionEnd.col);
    const r2 = Math.max(activeCell.row, selectionEnd.row);
    const c2 = Math.max(activeCell.col, selectionEnd.col);
    const a1 = toA1Ref(r1, c1);
    const a2 = toA1Ref(r2, c2);
    return a1 === a2 ? a1 : `${a1}:${a2}`;
  }, [activeCell, selectionEnd]);

  const activeCellModel = activeSheet.cells[cellKey(activeCell.row, activeCell.col)];

  // Import/Export/Performance & QA state
  const [importDelim, setImportDelim] = useState<ExcelImportOptions['delimiter']>(',');
  const [importHeaderRow, setImportHeaderRow] = useState(1);
  const [importStartRow, setImportStartRow] = useState(2);
  const [lastImportStats, setLastImportStats] = useState<ExcelImportResult | null>(null);
  const [perfProgress, setPerfProgress] = useState<{ pct: number; msg: string } | null>(null);
  const abortCtrlRef = useRef<AbortController | null>(null);
  const [splitThreshold, setSplitThreshold] = useState(25000);
  const [qaResult, setQaResult] = useState<ExcelVerificationSuiteResult | null>(null);
  const [qaRunning, setQaRunning] = useState(false);

  // Rule builders state
  const [cfSqref, setCfSqref] = useState('D2:D50');
  const [cfType, setCfType] = useState<ConditionalRuleType>('greaterThan');
  const [cfVal1, setCfVal1] = useState('52.5');
  const [cfColor, setCfColor] = useState('#DCFCE7');

  const [dvSqref, setDvSqref] = useState('E2:E50');
  const [dvType, setDvType] = useState<ValidationRuleType>('list');
  const [dvVal1, setDvVal1] = useState('Valid,Warning,Error');

  const [nrName, setNrName] = useState('Survey_Elevations');
  const [nrRef, setNrRef] = useState('$D$2:$D$20');
  const [hlCell, setHlCell] = useState('A1');
  const [hlTarget, setHlTarget] = useState('https://epsg.io/32645');

  const [chartTitle, setChartTitle] = useState('Station Profile Comparison');
  const [chartType, setChartType] = useState<ExcelChartType>('column');
  const [chartCatRange, setChartCatRange] = useState('A2:A10');
  const [chartValRange, setChartValRange] = useState('D2:D10');

  const sheetMatrix = useMemo(() => ExcelWorkbookService.extractSheetMatrix(activeSheet, 1500), [activeSheet]);
  const [pivotGroupCol, setPivotGroupCol] = useState<string>('');
  const [pivotValCol, setPivotValCol] = useState<string>('');

  useEffect(() => {
    if (sheetMatrix.headers.length > 0) {
      if (!sheetMatrix.headers.includes(pivotGroupCol)) {
        setPivotGroupCol(sheetMatrix.headers[0]);
      }
      const numCandidate = sheetMatrix.headers.find((h) => /east|north|elev|rl|len|dist|vol|cut|fill/i.test(h));
      if (!sheetMatrix.headers.includes(pivotValCol)) {
        setPivotValCol(numCandidate || sheetMatrix.headers[Math.min(1, sheetMatrix.headers.length - 1)]);
      }
    }
  }, [pivotGroupCol, pivotValCol, sheetMatrix.headers]);

  const pivotSummary = useMemo(() => {
    if (!pivotGroupCol || sheetMatrix.rows.length === 0) return null;
    return ExcelPivotDataService.buildSummaryByGroup(activeSheet, pivotGroupCol, pivotValCol ? [pivotValCol] : []);
  }, [activeSheet, pivotGroupCol, pivotValCol, sheetMatrix.rows.length]);

  // Handlers
  const handleCommitCell = (row: number, col: number, rawInput: string) => {
    const protCheck = ExcelProtectionService.canEditCell(wb, activeSheet, row, col);
    if (!protCheck.allowed) {
      notify('warning', 'Protected Cell', protCheck.reason || 'Editing blocked by worksheet protection.');
      return;
    }
    const next = ExcelWorkbookService.setCellInput(wb, activeSheet.id, row, col, rawInput);
    const updatedCell = next.sheets.find((s) => s.id === activeSheet.id)?.cells[cellKey(row, col)];
    if (updatedCell && !updatedCell.formula) {
      const dv = ExcelDataValidationService.validateCellValue(activeSheet, row, col, updatedCell.value);
      if (!dv.valid) {
        notify('warning', dv.rule?.errorTitle || 'Data Validation Alert', dv.message || 'Value outside rule.');
      }
    }
    commitWb(next);
  };

  const handleSaveWorkbook = async (askOverwrite = true) => {
    const runSave = async () => {
      const savedWb: ExcelWorkbookModel = {
        ...wb,
        dirty: false,
        lastSavedAt: new Date().toLocaleTimeString(),
      };
      ExcelIntegrationManager.updateActiveWorkbook(savedWb);
      await ExcelExportService.downloadWorkbook(savedWb);
      registerProjectFile({
        fileName: savedWb.fileName,
        folderPath: '03_Output/Excel',
        sizeBytes: Object.keys(activeSheet.cells).length * 48 + 4096,
        sourceTool: 'Central Excel Engine',
        note: `Saved formatted .xlsx workbook (${savedWb.sheets.length} sheet(s)).`,
      });
      addReport({
        toolId: 'suite',
        toolName: 'Central Microsoft Excel Engine',
        title: `Exported Formatted Workbook "${savedWb.fileName}"`,
        summary: `${savedWb.sheets.length} sheet(s) | Named Ranges: ${savedWb.namedRanges.length} | Charts: ${savedWb.sheets.reduce((a, s) => a + s.charts.length, 0)}`,
        recordCount: sheetMatrix.rows.length,
        status: 'Success',
        details: [
          `Generated real OOXML .xlsx with styles, formulas, CF, Data Validation, Excel Tables & Print Setup.`,
        ],
        outputFile: savedWb.fileName,
      });
      notify('success', 'Excel Workbook Saved', `Downloaded OOXML workbook "${savedWb.fileName}".`);
    };

    if (askOverwrite && wb.lastSavedAt) {
      requestConfirm({
        title: `Overwrite / Export "${wb.fileName}"?`,
        message: `This workbook was previously saved at ${wb.lastSavedAt}. Export updated .xlsx package and record version in Project "${activeProject.projectId}"?`,
        confirmLabel: 'Save & Export .XLSX',
        variant: 'primary',
        onConfirm: () => {
          void runSave();
        },
      });
    } else {
      await runSave();
    }
  };

  const handleCopyRange = (cut = false) => {
    const r1 = Math.min(activeCell.row, selectionEnd.row);
    const c1 = Math.min(activeCell.col, selectionEnd.col);
    const r2 = Math.max(activeCell.row, selectionEnd.row);
    const c2 = Math.max(activeCell.col, selectionEnd.col);
    const mat: string[][] = [];
    for (let r = r1; r <= r2; r++) {
      const rowArr: string[] = [];
      for (let c = c1; c <= c2; c++) {
        const cell = activeSheet.cells[cellKey(r, c)];
        rowArr.push(cell?.formula || cell?.rawInput || '');
      }
      mat.push(rowArr);
    }
    setClipboard(mat);
    if (cut) {
      let next = wb;
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          next = ExcelWorkbookService.setCellInput(next, activeSheet.id, r, c, '');
        }
      }
      commitWb(next);
    }
    notify('info', cut ? 'Cut Range' : 'Copied Range', `Stored ${(r2 - r1 + 1) * (c2 - c1 + 1)} cell(s) in clipboard.`);
  };

  const handlePasteRange = () => {
    if (!clipboard || clipboard.length === 0) return;
    let next = wb;
    clipboard.forEach((rArr, dr) => {
      rArr.forEach((val, dc) => {
        next = ExcelWorkbookService.setCellInput(next, activeSheet.id, activeCell.row + dr, activeCell.col + dc, val);
      });
    });
    commitWb(next);
    notify('success', 'Pasted Cells', `Pasted ${clipboard.length}x${clipboard[0].length} block at ${toA1Ref(activeCell.row, activeCell.col)}.`);
  };

  const handleFindReplace = () => {
    if (!findText) return;
    let count = 0;
    const nextSheets = wb.sheets.map((s) => {
      if (s.id !== activeSheet.id) return s;
      const nextCells = { ...s.cells };
      for (const [k, cell] of Object.entries(nextCells)) {
        if (cell.rawInput.includes(findText)) {
          count++;
          const updated = cell.rawInput.split(findText).join(replaceText);
          nextCells[k] = {
            ...cell,
            rawInput: updated,
            value: updated,
            formula: updated.startsWith('=') ? updated : undefined,
          };
        }
      }
      return { ...s, cells: nextCells };
    });
    commitWb(ExcelWorkbookService.recalculateAll({ ...wb, dirty: true, sheets: nextSheets }));
    notify('success', 'Find & Replace Complete', `Replaced ${count} cell occurrence(s).`);
  };

  const handleInsertRowAbove = () => {
    const insertAt = activeCell.row;
    const nextSheets = wb.sheets.map((s) => {
      if (s.id !== activeSheet.id) return s;
      const shifted: typeof s.cells = {};
      for (const [k, cell] of Object.entries(s.cells)) {
        const [r, c] = k.split(',').map(Number);
        shifted[cellKey(r >= insertAt ? r + 1 : r, c)] = cell;
      }
      return { ...s, rowCount: s.rowCount + 1, cells: shifted };
    });
    commitWb(ExcelWorkbookService.recalculateAll({ ...wb, dirty: true, sheets: nextSheets }));
    notify('info', 'Row Inserted', `Inserted blank row above Row ${insertAt + 1}.`);
  };

  const handleDeleteSelectedRows = () => {
    const rMin = Math.min(activeCell.row, selectionEnd.row);
    const rMax = Math.max(activeCell.row, selectionEnd.row);
    const span = rMax - rMin + 1;
    const nextSheets = wb.sheets.map((s) => {
      if (s.id !== activeSheet.id) return s;
      const shifted: typeof s.cells = {};
      for (const [k, cell] of Object.entries(s.cells)) {
        const [r, c] = k.split(',').map(Number);
        if (r >= rMin && r <= rMax) continue;
        shifted[cellKey(r > rMax ? r - span : r, c)] = cell;
      }
      return { ...s, cells: shifted };
    });
    commitWb(ExcelWorkbookService.recalculateAll({ ...wb, dirty: true, sheets: nextSheets }));
    notify('warning', 'Rows Deleted', `Removed ${span} row(s) cleanly.`);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    abortCtrlRef.current = new AbortController();
    try {
      const res = await ExcelImportService.parseFile(file, {
        delimiter: importDelim,
        headerRowIndex: importHeaderRow,
        dataStartRowIndex: importStartRow,
        detectDuplicates: true,
        onProgress: (pct, msg) => setPerfProgress({ pct, msg }),
        abortSignal: abortCtrlRef.current.signal,
      });
      setLastImportStats(res);
      ExcelIntegrationManager.addAndActivateWorkbook(res.workbook);
      setPerfProgress(null);
      notify(
        'success',
        'Excel/CSV Imported',
        `Loaded ${res.totalRowsImported.toLocaleString()} rows across ${res.sheetNames.length} worksheet(s) in ${res.durationMs} ms.`
      );
    } catch (err) {
      setPerfProgress(null);
      notify('error', 'Import Error', err instanceof Error ? err.message : 'Unable to read workbook.');
    }
  };

  const handleGenerateLargeStressTest = async (rowCountTarget: number) => {
    abortCtrlRef.current = new AbortController();
    try {
      setPerfProgress({ pct: 10, msg: `Generating ${rowCountTarget.toLocaleString()} synthetic survey records...` });
      const lines = ['PointID,Easting,Northing,Elevation,Code,Layer'];
      for (let i = 1; i <= rowCountTarget; i++) {
        lines.push(
          `PT-${i},${(567000 + i * 0.45).toFixed(3)},${(2468000 + i * 0.32).toFixed(3)},${(50 + (i % 120) * 0.08).toFixed(3)},SURV,SURVEY_PTS`
        );
      }
      const csvFile = new File([lines.join('\n')], `Survey_${rowCountTarget}_Rows.csv`, { type: 'text/csv' });
      const res = await ExcelImportService.parseFile(csvFile, {
        detectDuplicates: false,
        onProgress: (pct, msg) => setPerfProgress({ pct, msg }),
        abortSignal: abortCtrlRef.current.signal,
      });
      setLastImportStats(res);
      ExcelIntegrationManager.addAndActivateWorkbook(res.workbook);
      setPerfProgress(null);
      setStudioTab('grid');
      notify('success', 'Virtualized Grid Benchmark Ready', `Loaded ${res.totalRowsImported.toLocaleString()} rows into virtualized grid in ${res.durationMs} ms.`);
    } catch (err) {
      setPerfProgress(null);
      notify('warning', 'Stress Test Stopped', err instanceof Error ? err.message : 'Cancelled.');
    }
  };

  const handleLargeSplitExport = async () => {
    abortCtrlRef.current = new AbortController();
    try {
      const { headers, rows } = ExcelWorkbookService.extractSheetMatrix(activeSheet);
      const artifacts = await ExcelPerformanceService.runLargeDatasetExport(headers, rows, {
        fileName: wb.fileName,
        maxRowsPerSheet: splitThreshold,
        onProgress: (pct, msg) => setPerfProgress({ pct, msg }),
        abortSignal: abortCtrlRef.current.signal,
      });
      for (const art of artifacts) {
        const url = URL.createObjectURL(art.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = art.fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setPerfProgress(null);
      notify(
        'success',
        'Large Split Export Finished',
        `Downloaded ${artifacts.length} .xlsx file(s) preserving all ${rows.length.toLocaleString()} rows cleanly.`
      );
    } catch (err) {
      setPerfProgress(null);
      notify('error', 'Export Stopped', err instanceof Error ? err.message : 'Cancelled');
    }
  };

  return (
    <div className="flex flex-col h-full gap-2 overflow-hidden text-xs">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.txt"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Header Banner */}
      <div className="ess-tool-header px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 text-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-600 border border-emerald-300/60 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold leading-tight truncate">
              Central Microsoft Excel Engine (.XLSX Studio)
            </div>
            <div className="text-[11px] text-sky-200 truncate">
              Shared Across All 13 Tools · OOXML Styles, 32+ Formulas, Conditional Formatting, Data Validation, Tables, Charts &amp; 17 Templates
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const created = ExcelWorkbookService.createWorkbook(`Project_${activeProject.projectId}_Workbook.xlsx`);
              ExcelIntegrationManager.addAndActivateWorkbook(created);
              notify('success', 'New Workbook', `Created "${created.fileName}".`);
            }}
            className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-blue-700" /> New
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="ess-btn-blue px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <FolderOpen className="w-3.5 h-3.5" /> Open XLSX/CSV
          </button>
          <button
            type="button"
            onClick={() => void handleSaveWorkbook(true)}
            className="ess-btn-green px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5" /> Save .XLSX
          </button>
          <button
            type="button"
            onClick={() => {
              setSaveAsName(wb.fileName.replace(/\.xlsx$/i, '_Copy.xlsx'));
              setShowSaveAsBar((v) => !v);
            }}
            className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-bold"
          >
            Save As
          </button>
          <button
            type="button"
            onClick={() => setShowPropertiesModal((v) => !v)}
            className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-bold"
          >
            Properties
          </button>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="ess-btn-red px-2.5 py-1 rounded text-[11px] font-bold"
          >
            Close
          </button>
        </div>
      </div>

      {/* Open Workbooks Switcher + Primary Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0c2d62] border border-blue-400/30 rounded-lg p-1.5 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['grid', '1. Spreadsheet Grid', Table2],
              ['rules', '2. Rules, CF & Links', ShieldCheck],
              ['charts', '3. Charts & Pivot Summary', BarChart3],
              ['print', '4. Print & Protection', Printer],
              ['templates', '5. 17 Templates', BookTemplate],
              ['large-qa', '6. 10K Import & 21 Tests', Play],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStudioTab(key)}
              className={`px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap ${
                studioTab === key ? 'bg-[#1f78e8] text-white shadow' : 'text-sky-100 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-sky-100">
          <span className="font-semibold">Workbook:</span>
          <select
            value={wb.id}
            onChange={(e) => ExcelIntegrationManager.setActiveWorkbookId(e.target.value)}
            className="bg-[#081d42] text-white border border-sky-400/50 rounded px-2 py-0.5 font-mono text-[11px] max-w-[210px]"
          >
            {workbooks.map((w) => (
              <option key={w.id} value={w.id}>
                {w.fileName} {w.dirty ? '*' : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => ExcelIntegrationManager.closeWorkbookById(wb.id)}
            className="px-2 py-0.5 rounded bg-red-700/80 hover:bg-red-600 text-white text-[10px] font-bold"
            title="Close active workbook tab"
          >
            Close Book
          </button>
        </div>
      </div>

      {/* Inline Save As Bar */}
      {showSaveAsBar && (
        <div className="ess-panel px-3 py-2 bg-[#edf4fc] shrink-0 flex flex-wrap items-center gap-2">
          <span className="font-bold text-blue-950">Save Workbook Copy As:</span>
          <input
            type="text"
            value={saveAsName}
            onChange={(e) => setSaveAsName(e.target.value)}
            className="ess-input font-mono text-xs w-64"
            placeholder="Workbook_Copy.xlsx"
          />
          <button
            type="button"
            onClick={() => {
              const trimmed = saveAsName.trim();
              if (!trimmed) return;
              const copy = { ...wb, fileName: trimmed.endsWith('.xlsx') ? trimmed : `${trimmed}.xlsx`, lastSavedAt: null };
              ExcelIntegrationManager.updateActiveWorkbook(copy);
              setShowSaveAsBar(false);
              void handleSaveWorkbook(false);
            }}
            className="ess-btn-green px-3 py-1 rounded text-xs font-bold"
          >
            Export .XLSX Copy
          </button>
          <button
            type="button"
            onClick={() => setShowSaveAsBar(false)}
            className="ess-btn-white px-2.5 py-1 rounded text-xs font-semibold"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Properties Drawer (optional) */}
      {showPropertiesModal && (
        <div className="ess-panel p-3 bg-white shrink-0 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div>
            <label className="block text-[10px] font-bold text-slate-600">Title</label>
            <input
              type="text"
              value={wb.properties.title}
              onChange={(e) => commitWb(ExcelWorkbookService.updateProperties(wb, { title: e.target.value }), false)}
              className="ess-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-600">Author</label>
            <input
              type="text"
              value={wb.properties.author}
              onChange={(e) => commitWb(ExcelWorkbookService.updateProperties(wb, { author: e.target.value }), false)}
              className="ess-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-600">Company</label>
            <input
              type="text"
              value={wb.properties.company}
              onChange={(e) => commitWb(ExcelWorkbookService.updateProperties(wb, { company: e.target.value }), false)}
              className="ess-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-600">Subject / Keywords</label>
            <input
              type="text"
              value={wb.properties.subject}
              onChange={(e) => commitWb(ExcelWorkbookService.updateProperties(wb, { subject: e.target.value }), false)}
              className="ess-input w-full text-xs"
            />
          </div>
        </div>
      )}

      {/* Animated Progress Banner for Large 10K-50K Dataset Operations */}
      <AnimatePresence>
        {perfProgress && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="ess-panel px-3 py-2 bg-blue-50 border-blue-300 flex items-center justify-between gap-3 shrink-0"
          >
            <div className="flex-1">
              <div className="flex justify-between font-bold text-blue-950 mb-1">
                <span>{perfProgress.msg}</span>
                <span className="font-mono tabular-nums">{perfProgress.pct}%</span>
              </div>
              <div className="h-2.5 bg-blue-200 rounded-full overflow-hidden relative">
                <motion.div
                  className="h-full w-full origin-left bg-gradient-to-r from-blue-700 to-emerald-500"
                  initial={false}
                  animate={{ scaleX: Math.max(0.02, Math.min(1, perfProgress.pct / 100)) }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                />
                <div className="ess-progress-shimmer absolute inset-0 pointer-events-none" />
              </div>
            </div>
            <button
              type="button"
              onClick={() => abortCtrlRef.current?.abort()}
              className="ess-btn-red px-2.5 py-1 rounded text-[11px] font-bold"
            >
              Cancel
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MAIN STUDIO CONTENT */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-2">
        {/* TAB 1: VIRTUALIZED EXCEL GRID */}
        {studioTab === 'grid' && (
          <div className="ess-panel p-2.5 space-y-2 bg-white">
            {/* Ribbon Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-slate-200">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  title="Undo"
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold disabled:opacity-40"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  title="Redo"
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold disabled:opacity-40"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => handleCopyRange(false)} title="Copy" className="ess-btn-white px-2 py-1 rounded text-[11px]">
                  <ClipboardCopy className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => handleCopyRange(true)} title="Cut" className="ess-btn-white px-2 py-1 rounded text-[11px]">
                  <Scissors className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={handlePasteRange} disabled={!clipboard} title="Paste" className="ess-btn-white px-2 py-1 rounded text-[11px] disabled:opacity-40">
                  <ClipboardPaste className="w-3.5 h-3.5" />
                </button>

                <span className="text-slate-300">|</span>

                <button
                  type="button"
                  onClick={() =>
                    commitWb(
                      ExcelCellFormattingService.applyStyleToRange(wb, activeSheet.id, selectionRefString, {
                        bold: !activeCellModel?.style?.bold,
                      })
                    )
                  }
                  className={`px-2 py-1 rounded border text-[11px] font-black ${
                    activeCellModel?.style?.bold ? 'bg-blue-700 text-white border-blue-800' : 'bg-white border-slate-300'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitWb(
                      ExcelCellFormattingService.applyStyleToRange(wb, activeSheet.id, selectionRefString, {
                        italic: !activeCellModel?.style?.italic,
                      })
                    )
                  }
                  className={`px-2 py-1 rounded border text-[11px] italic font-serif ${
                    activeCellModel?.style?.italic ? 'bg-blue-700 text-white border-blue-800' : 'bg-white border-slate-300'
                  }`}
                >
                  I
                </button>
                <select
                  value={activeCellModel?.style?.numberFormat || 'General'}
                  onChange={(e) =>
                    commitWb(ExcelCellFormattingService.setNumberFormat(wb, activeSheet.id, selectionRefString, e.target.value))
                  }
                  className="ess-input py-0.5 text-[11px] font-mono"
                >
                  <option value="General">General</option>
                  <option value="0.000">0.000 (3 Dec)</option>
                  <option value="#,##0.00">#,##0.00</option>
                  <option value="0.00%">0.00%</option>
                  <option value="yyyy-mm-dd">YYYY-MM-DD</option>
                  <option value="$#,##0.00">$#,##0.00</option>
                  <option value="0.00E+00">Scientific</option>
                </select>
                <input
                  type="color"
                  title="Cell Fill Color"
                  value={activeCellModel?.style?.fillColor || '#ffffff'}
                  onChange={(e) =>
                    commitWb(ExcelCellFormattingService.applyStyleToRange(wb, activeSheet.id, selectionRefString, { fillColor: e.target.value }))
                  }
                  className="w-7 h-6 rounded border border-slate-300 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => commitWb(ExcelCellFormattingService.setBorders(wb, activeSheet.id, selectionRefString, 'thin'))}
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-semibold"
                >
                  Borders
                </button>
                <button
                  type="button"
                  onClick={() => commitWb(ExcelCellFormattingService.mergeRange(wb, activeSheet.id, selectionRefString))}
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-semibold"
                >
                  Merge
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => commitWb(ExcelFilterService.sortSheetByColumns(wb, activeSheet.id, [{ colIdx: activeCell.col, asc: true }]))}
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                  title="Sort selected column ascending"
                >
                  <ArrowDownAZ className="w-3.5 h-3.5" /> Sort A-Z
                </button>
                <button
                  type="button"
                  onClick={() => commitWb(ExcelFilterService.sortSheetByColumns(wb, activeSheet.id, [{ colIdx: activeCell.col, asc: false }]))}
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                >
                  <ArrowUpZA className="w-3.5 h-3.5" /> Z-A
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitWb(ExcelFilterService.setFreezePanes(wb, activeSheet.id, activeSheet.freezePanes.row ? 0 : 1, 0))
                  }
                  className={`px-2 py-1 rounded border text-[11px] font-bold ${
                    activeSheet.freezePanes.row > 0 ? 'bg-sky-700 text-white border-sky-800' : 'bg-white border-slate-300'
                  }`}
                >
                  {activeSheet.freezePanes.row > 0 ? 'Frozen Row 1' : 'Freeze Row 1'}
                </button>
                <button type="button" onClick={handleInsertRowAbove} className="ess-btn-white px-2 py-1 rounded text-[11px] font-semibold">
                  + Row
                </button>
                <button type="button" onClick={handleDeleteSelectedRows} className="ess-btn-red px-2 py-1 rounded text-[11px] font-semibold">
                  - Row(s)
                </button>
                <button
                  type="button"
                  onClick={() => setShowFindBar((s) => !s)}
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                >
                  <Replace className="w-3.5 h-3.5" /> Find/Replace
                </button>
              </div>
            </div>

            {showFindBar && (
              <div className="p-2 rounded bg-blue-50 border border-blue-200 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={findText}
                  onChange={(e) => setFindText(e.target.value)}
                  placeholder="Find text..."
                  className="ess-input py-1 w-40"
                />
                <input
                  type="text"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Replace with..."
                  className="ess-input py-1 w-40"
                />
                <button type="button" onClick={handleFindReplace} className="ess-btn-blue px-3 py-1 rounded text-[11px] font-bold">
                  Replace All in Sheet
                </button>
              </div>
            )}

            {/* Formula Bar + Live Filter Input */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="px-2.5 py-1 rounded bg-[#e6f0fc] border border-blue-300 font-mono font-extrabold text-blue-950 min-w-[80px] text-center">
                {selectionRefString}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCommitCell(activeCell.row, activeCell.col, formulaInput);
                }}
                className="flex-1 flex items-center gap-1.5 min-w-[260px]"
              >
                <span className="font-mono font-bold text-slate-500">fx</span>
                <input
                  type="text"
                  value={formulaInput}
                  onChange={(e) => setFormulaInput(e.target.value)}
                  placeholder={`Enter value or formula (supported: ${SUPPORTED_EXCEL_FUNCTIONS.slice(0, 6).join(', ')}...)`}
                  className="ess-input flex-1 font-mono text-xs"
                />
                <button type="submit" className="ess-btn-green px-2.5 py-1 rounded text-[11px] font-bold">
                  Apply
                </button>
              </form>

              {activeCellModel?.formula && (
                <span
                  className={`px-2 py-0.5 rounded font-bold text-[10px] border ${
                    activeCellModel.formulaStatus === 'verified'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : activeCellModel.formulaStatus === 'deferred'
                      ? 'bg-amber-50 text-amber-900 border-amber-300'
                      : 'bg-red-50 text-red-800 border-red-300'
                  }`}
                >
                  {activeCellModel.formulaStatus === 'verified'
                    ? `Verified Result: ${activeCellModel.value}`
                    : activeCellModel.formulaStatus === 'deferred'
                    ? 'Excel-Deferred (Requires Desktop Excel)'
                    : `Formula Error: ${activeCellModel.value}`}
                </span>
              )}

              <div className="relative w-48">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Quick row filter..."
                  className="ess-input w-full pl-7 py-1 text-[11px]"
                />
              </div>
            </div>

            {/* Virtualized Spreadsheet Grid */}
            <VirtualizedExcelGrid
              sheet={activeSheet}
              activeCell={activeCell}
              selectionEnd={selectionEnd}
              filterQuery={filterQuery}
              onSelectRange={(start, end) => {
                setActiveCell(start);
                setSelectionEnd(end);
              }}
              onCommitCell={handleCommitCell}
              onResizeCol={(colIdx, w) => commitWb(ExcelCellFormattingService.setColumnWidth(wb, activeSheet.id, colIdx, w), false)}
            />

            {/* Worksheet Tabs & Management Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-1">
                {wb.sheets.map((s) => {
                  const isActive = s.id === activeSheet.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => commitWb(ExcelWorkbookService.setActiveSheet(wb, s.id), false)}
                      style={{ borderBottom: s.tabColor ? `3px solid ${s.tabColor}` : undefined }}
                      className={`px-3 py-1 rounded-t border text-[11px] font-bold flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-blue-700 text-white border-blue-800'
                          : s.hiddenState !== 'visible'
                          ? 'bg-slate-200 text-slate-500 border-slate-300 italic'
                          : 'bg-[#eef4fc] text-blue-950 border-blue-200 hover:bg-blue-100'
                      }`}
                    >
                      {s.name}
                      {s.hiddenState !== 'visible' && <span className="text-[9px]">({s.hiddenState})</span>}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => commitWb(ExcelWorksheetService.addSheet(wb))}
                  className="ess-btn-green px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Sheet
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <input
                  type="text"
                  value={renameSheetInput}
                  onChange={(e) => setRenameSheetInput(e.target.value)}
                  placeholder={activeSheet.name}
                  className="ess-input py-0.5 w-28 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!renameSheetInput.trim()) return;
                    const res = ExcelWorksheetService.renameSheet(wb, activeSheet.id, renameSheetInput);
                    if (res.error) notify('error', 'Rename Blocked', res.error);
                    else {
                      commitWb(res.workbook);
                      setRenameSheetInput('');
                    }
                  }}
                  className="ess-btn-white px-2 py-0.5 rounded text-[10px] font-bold"
                >
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => commitWb(ExcelWorksheetService.copySheet(wb, activeSheet.id))}
                  className="ess-btn-white px-2 py-0.5 rounded text-[10px] font-bold"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => commitWb(ExcelWorksheetService.moveSheet(wb, activeSheet.id, -1))}
                  className="ess-btn-white px-1.5 py-0.5 rounded text-[10px] font-bold"
                >
                  ◀
                </button>
                <button
                  type="button"
                  onClick={() => commitWb(ExcelWorksheetService.moveSheet(wb, activeSheet.id, 1))}
                  className="ess-btn-white px-1.5 py-0.5 rounded text-[10px] font-bold"
                >
                  ▶
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitWb(
                      ExcelWorksheetService.setHiddenState(
                        wb,
                        activeSheet.id,
                        activeSheet.hiddenState === 'visible' ? 'hidden' : 'visible'
                      )
                    )
                  }
                  className="ess-btn-white px-2 py-0.5 rounded text-[10px] font-bold"
                >
                  {activeSheet.hiddenState === 'visible' ? 'Hide' : 'Unhide'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = ExcelWorksheetService.deleteSheet(wb, activeSheet.id);
                    if (res.error) notify('warning', 'Cannot Delete', res.error);
                    else commitWb(res.workbook);
                  }}
                  className="ess-btn-red px-2 py-0.5 rounded text-[10px] font-bold"
                >
                  Delete Sheet
                </button>
              </div>
            </div>

            <div className="px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>
                Embedded Grid Note: Interactive virtualized sheet for high-speed engineering review (supports 10,000–50,000+ rows). Advanced Excel visual fidelity exports via OOXML `.xlsx`.
              </span>
              <span className="font-mono font-semibold text-blue-900">
                Rows: {activeSheet.rowCount.toLocaleString()} · Populated Cells: {Object.keys(activeSheet.cells).length.toLocaleString()}
              </span>
            </div>
          </div>
        )}

        {/* TAB 2: CONDITIONAL FORMATTING, DATA VALIDATION, TABLES, NAMED RANGES & HYPERLINKS */}
        {studioTab === 'rules' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {/* Conditional Formatting */}
            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-3 py-1.5 font-bold">Conditional Formatting Rules ({activeSheet.conditionalFormats.length})</div>
              <div className="p-3 space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <input type="text" value={cfSqref} onChange={(e) => setCfSqref(e.target.value)} placeholder="Range e.g. D2:D50" className="ess-input font-mono" />
                  <select value={cfType} onChange={(e) => setCfType(e.target.value as ConditionalRuleType)} className="ess-input">
                    <option value="greaterThan">Greater Than</option>
                    <option value="lessThan">Less Than</option>
                    <option value="equal">Equal To</option>
                    <option value="duplicateValues">Duplicate Values</option>
                    <option value="containsBlanks">Blank Cells</option>
                    <option value="containsText">Contains Text</option>
                    <option value="dataBar">Data Bar</option>
                    <option value="colorScale">Color Scale</option>
                  </select>
                  <input type="text" value={cfVal1} onChange={(e) => setCfVal1(e.target.value)} placeholder="Threshold / Text" className="ess-input font-mono" />
                  <div className="flex gap-1">
                    <input type="color" value={cfColor} onChange={(e) => setCfColor(e.target.value)} className="w-8 h-7 rounded border border-slate-300" />
                    <button
                      type="button"
                      onClick={() => {
                        commitWb(
                          ExcelConditionalFormattingService.addRule(wb, activeSheet.id, {
                            sqref: cfSqref,
                            type: cfType,
                            formula1: cfVal1,
                            text: cfVal1,
                            priority: activeSheet.conditionalFormats.length + 1,
                            fillColor: cfColor,
                            barColor: '#2563EB',
                            bold: true,
                          })
                        );
                        notify('success', 'Rule Added', `Added Conditional Formatting on ${cfSqref}.`);
                      }}
                      className="ess-btn-green flex-1 rounded font-bold text-[11px]"
                    >
                      Add CF
                    </button>
                  </div>
                </div>
                <div className="max-h-40 overflow-auto divide-y divide-slate-100 border border-slate-200 rounded">
                  {activeSheet.conditionalFormats.map((r) => (
                    <div key={r.id} className="px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                      <span className="font-mono">
                        <strong>{r.sqref}</strong> · {r.type} {r.formula1 ? `(${r.formula1})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => commitWb(ExcelConditionalFormattingService.removeRule(wb, activeSheet.id, r.id))}
                        className="text-red-700 hover:underline font-bold"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  {activeSheet.conditionalFormats.length === 0 && (
                    <div className="p-3 text-center text-slate-500">No conditional formatting rules on this sheet yet.</div>
                  )}
                </div>
              </div>
            </div>

            {/* Data Validation */}
            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-3 py-1.5 font-bold">Data Validation Rules ({activeSheet.dataValidations.length})</div>
              <div className="p-3 space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <input type="text" value={dvSqref} onChange={(e) => setDvSqref(e.target.value)} placeholder="Range E2:E50" className="ess-input font-mono" />
                  <select value={dvType} onChange={(e) => setDvType(e.target.value as ValidationRuleType)} className="ess-input">
                    <option value="list">Dropdown List</option>
                    <option value="whole">Whole Number</option>
                    <option value="decimal">Decimal Range</option>
                    <option value="date">Date</option>
                    <option value="textLength">Text Length</option>
                  </select>
                  <input type="text" value={dvVal1} onChange={(e) => setDvVal1(e.target.value)} placeholder="Options or Min" className="ess-input font-mono" />
                  <button
                    type="button"
                    onClick={() => {
                      commitWb(
                        ExcelDataValidationService.addRule(wb, activeSheet.id, {
                          sqref: dvSqref,
                          type: dvType,
                          operator: dvType === 'list' ? undefined : 'greaterThanOrEqual',
                          formula1: dvVal1,
                          allowBlank: true,
                          showErrorMessage: true,
                        })
                      );
                      notify('success', 'Validation Added', `Added ${dvType} validation on ${dvSqref}.`);
                    }}
                    className="ess-btn-blue rounded font-bold text-[11px]"
                  >
                    Add Rule
                  </button>
                </div>
                <div className="max-h-40 overflow-auto divide-y divide-slate-100 border border-slate-200 rounded">
                  {activeSheet.dataValidations.map((dv) => (
                    <div key={dv.id} className="px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                      <span className="font-mono">
                        <strong>{dv.sqref}</strong> · {dv.type}: {dv.formula1}
                      </span>
                      <button
                        type="button"
                        onClick={() => commitWb(ExcelDataValidationService.removeRule(wb, activeSheet.id, dv.id))}
                        className="text-red-700 hover:underline font-bold"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  {activeSheet.dataValidations.length === 0 && (
                    <div className="p-3 text-center text-slate-500">No data validation rules configured.</div>
                  )}
                </div>
              </div>
            </div>

            {/* Named Ranges & Excel Tables */}
            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-3 py-1.5 font-bold">Named Ranges &amp; Excel Tables</div>
              <div className="p-3 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  <input type="text" value={nrName} onChange={(e) => setNrName(e.target.value)} placeholder="Named Range" className="ess-input flex-1 font-mono" />
                  <input type="text" value={nrRef} onChange={(e) => setNrRef(e.target.value)} placeholder="$D$2:$D$20" className="ess-input w-32 font-mono" />
                  <button
                    type="button"
                    onClick={() => {
                      commitWb(ExcelNamedRangeService.upsertNamedRange(wb, { name: nrName, sheetName: activeSheet.name, ref: nrRef }));
                      notify('success', 'Named Range Saved', `${nrName} -> ${activeSheet.name}!${nrRef}`);
                    }}
                    className="ess-btn-green px-3 py-1 rounded font-bold text-[11px]"
                  >
                    Save Range
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ref = selectionRefString.includes(':') ? selectionRefString : `A1:${colIndexToLetters(Math.max(1, sheetMatrix.headers.length - 1))}${Math.max(2, sheetMatrix.rows.length + 1)}`;
                      commitWb(
                        ExcelTableService.createTable(wb, activeSheet.id, {
                          name: `Table_${activeSheet.tables.length + 1}`,
                          displayName: `Table_${activeSheet.tables.length + 1}`,
                          ref,
                          styleName: 'TableStyleMedium2',
                          showRowStripes: true,
                          showColumnStripes: false,
                          totalsRowShown: false,
                        })
                      );
                      notify('success', 'Excel Table Created', `Formatted ${ref} as OOXML Excel Table.`);
                    }}
                    className="ess-btn-blue px-3 py-1 rounded font-bold text-[11px]"
                  >
                    + Create Table
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="border border-slate-200 rounded p-2 space-y-1 max-h-32 overflow-auto">
                    <div className="font-bold text-blue-950">Named Ranges ({wb.namedRanges.length})</div>
                    {wb.namedRanges.map((n) => (
                      <div key={n.id} className="flex justify-between font-mono">
                        <span>{n.name} = {n.sheetName}!{n.ref}</span>
                        <button type="button" onClick={() => commitWb(ExcelNamedRangeService.deleteNamedRange(wb, n.id))} className="text-red-700">×</button>
                      </div>
                    ))}
                  </div>
                  <div className="border border-slate-200 rounded p-2 space-y-1 max-h-32 overflow-auto">
                    <div className="font-bold text-blue-950">Excel Tables ({activeSheet.tables.length})</div>
                    {activeSheet.tables.map((t) => (
                      <div key={t.id} className="flex justify-between font-mono">
                        <span>{t.name} ({t.ref})</span>
                        <button type="button" onClick={() => commitWb(ExcelTableService.deleteTable(wb, activeSheet.id, t.id))} className="text-red-700">×</button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Hyperlinks */}
            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" /> Hyperlinks (Internal &amp; External)
              </div>
              <div className="p-3 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  <input type="text" value={hlCell} onChange={(e) => setHlCell(e.target.value)} placeholder="Cell A1" className="ess-input w-20 font-mono" />
                  <input type="text" value={hlTarget} onChange={(e) => setHlTarget(e.target.value)} placeholder="https://... or #Sheet2!A1" className="ess-input flex-1 font-mono" />
                  <button
                    type="button"
                    onClick={() => {
                      const res = ExcelHyperlinkService.addHyperlink(wb, activeSheet.id, hlCell, hlTarget, 'Engineering Link');
                      if (res.error) notify('error', 'Invalid Hyperlink', res.error);
                      else {
                        commitWb(res.workbook);
                        notify('success', 'Hyperlink Added', `Linked ${hlCell} -> ${hlTarget}`);
                      }
                    }}
                    className="ess-btn-green px-3 py-1 rounded font-bold text-[11px]"
                  >
                    Add Link
                  </button>
                </div>
                <div className="max-h-32 overflow-auto border border-slate-200 rounded divide-y divide-slate-100 text-[11px]">
                  {activeSheet.hyperlinks.map((h) => (
                    <div key={h.id} className="px-2.5 py-1.5 flex items-center justify-between font-mono">
                      <span>
                        <strong>{h.cellRef}</strong> → {h.target} ({h.isInternal ? 'Internal Sheet' : 'External URL'})
                      </span>
                      <button type="button" onClick={() => commitWb(ExcelHyperlinkService.removeHyperlink(wb, activeSheet.id, h.id))} className="text-red-700 font-bold">
                        Remove
                      </button>
                    </div>
                  ))}
                  {activeSheet.hyperlinks.length === 0 && <div className="p-3 text-center text-slate-500">No hyperlinks added to this sheet.</div>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: CHARTS & PIVOT-READY SUMMARY */}
        {studioTab === 'charts' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
            <div className="lg:col-span-6 ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-3 py-1.5 font-bold">OOXML Excel Charts ({activeSheet.charts.length})</div>
              <div className="p-3 space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <input type="text" value={chartTitle} onChange={(e) => setChartTitle(e.target.value)} placeholder="Chart Title" className="ess-input col-span-2" />
                  <select value={chartType} onChange={(e) => setChartType(e.target.value as ExcelChartType)} className="ess-input">
                    <option value="column">Column</option>
                    <option value="bar">Bar</option>
                    <option value="line">Line</option>
                    <option value="pie">Pie</option>
                    <option value="doughnut">Doughnut</option>
                    <option value="scatter">Scatter</option>
                    <option value="area">Area</option>
                    <option value="combo">Combo</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      commitWb(
                        ExcelChartService.addChart(wb, activeSheet.id, {
                          title: chartTitle,
                          type: chartType,
                          categoryRange: `${activeSheet.name}!${chartCatRange}`,
                          xAxisTitle: 'Category',
                          yAxisTitle: 'Value',
                          showLegend: true,
                          showDataLabels: true,
                          position: { fromCol: 6, fromRow: 1, toCol: 13, toRow: 16 },
                          series: [{ name: 'Series 1', valuesRange: `${activeSheet.name}!${chartValRange}`, colorHex: '#1D4ED8' }],
                        })
                      );
                      notify('success', 'Chart Added', `Added ${chartType} chart embedded into .xlsx drawing XML.`);
                    }}
                    className="ess-btn-green rounded font-bold text-[11px]"
                  >
                    + Add Chart
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input type="text" value={chartCatRange} onChange={(e) => setChartCatRange(e.target.value)} placeholder="Categories A2:A10" className="ess-input font-mono" />
                  <input type="text" value={chartValRange} onChange={(e) => setChartValRange(e.target.value)} placeholder="Values D2:D10" className="ess-input font-mono" />
                </div>
                <div className="space-y-2.5 max-h-[340px] overflow-auto">
                  {activeSheet.charts.map((ch) => (
                    <ExcelChartRenderer
                      key={ch.id}
                      workbook={wb}
                      sheet={activeSheet}
                      chart={ch}
                      onRemove={() => commitWb(ExcelChartService.removeChart(wb, activeSheet.id, ch.id))}
                    />
                  ))}
                  {activeSheet.charts.length === 0 && (
                    <div className="p-6 text-center text-slate-500 border border-dashed border-slate-300 rounded">
                      No charts on "{activeSheet.name}". Configure ranges above to add a live OOXML chart.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center justify-between">
                <span>Pivot-Ready Grouping &amp; Summary Report</span>
                <span className="text-[10px] text-amber-200 font-normal">Formula-driven COUNTIF / SUMIF (Not native PivotTable XML)</span>
              </div>
              <div className="p-3 space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">Group By Column</label>
                    <select value={pivotGroupCol} onChange={(e) => setPivotGroupCol(e.target.value)} className="ess-input w-full">
                      {sheetMatrix.headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600">Summarize Numeric Column</label>
                    <select value={pivotValCol} onChange={(e) => setPivotValCol(e.target.value)} className="ess-input w-full">
                      {sheetMatrix.headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (!pivotGroupCol) return;
                        commitWb(
                          ExcelPivotDataService.addSummarySheetToWorkbook(
                            wb,
                            activeSheet.id,
                            pivotGroupCol,
                            pivotValCol ? [pivotValCol] : []
                          )
                        );
                        notify('success', 'Summary Sheet Generated', `Added Pivot-Ready Summary worksheet using SUMIF/COUNTIF formulas.`);
                      }}
                      className="ess-btn-blue w-full py-1.5 rounded font-bold text-[11px]"
                    >
                      Generate Summary Sheet
                    </button>
                  </div>
                </div>

                {pivotSummary ? (
                  <div className="max-h-[280px] overflow-auto border border-blue-200 rounded">
                    <table className="ess-grid">
                      <thead>
                        <tr>
                          <th>{pivotSummary.groupColumn}</th>
                          <th className="text-right">Count</th>
                          {pivotSummary.valueColumns.map((vc) => (
                            <React.Fragment key={vc}>
                              <th className="text-right">{vc} Sum</th>
                              <th className="text-right">{vc} Avg</th>
                              <th className="text-right">{vc} Min / Max</th>
                            </React.Fragment>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {pivotSummary.rows.map((r) => (
                          <tr key={r.groupKey}>
                            <td className="font-bold">{r.groupKey}</td>
                            <td className="text-right font-mono">{r.count}</td>
                            {pivotSummary.valueColumns.map((vc) => (
                              <React.Fragment key={vc}>
                                <td className="text-right font-mono">{r.sums[vc].toFixed(3)}</td>
                                <td className="text-right font-mono">{r.averages[vc].toFixed(3)}</td>
                                <td className="text-right font-mono">{r.mins[vc].toFixed(2)} / {r.maxs[vc].toFixed(2)}</td>
                              </React.Fragment>
                            ))}
                          </tr>
                        ))}
                        <tr className="bg-amber-50 font-extrabold">
                          <td>GRAND TOTAL</td>
                          <td className="text-right font-mono">{pivotSummary.grandTotalCount}</td>
                          {pivotSummary.valueColumns.map((vc) => (
                            <td key={vc} colSpan={3} className="text-right font-mono">
                              Sum = {pivotSummary.grandSums[vc].toFixed(3)}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-4 text-center text-slate-500">Add tabular rows on the active sheet to build grouped summaries.</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: PRINT, PAGE SETUP & PROTECTION */}
        {studioTab === 'print' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-3 py-1.5 font-bold">Page Setup, Margins, Print Area &amp; Headers</div>
              <div className="p-3 grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700">Paper Size</label>
                  <select
                    value={activeSheet.pageSetup.paperSize}
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { paperSize: e.target.value as 'A4' | 'A3' | 'Letter' | 'Legal' }))}
                    className="ess-input w-full"
                  >
                    <option value="A4">A4</option>
                    <option value="A3">A3</option>
                    <option value="Letter">Letter</option>
                    <option value="Legal">Legal</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Orientation</label>
                  <select
                    value={activeSheet.pageSetup.orientation}
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { orientation: e.target.value as 'portrait' | 'landscape' }))}
                    className="ess-input w-full"
                  >
                    <option value="landscape">Landscape</option>
                    <option value="portrait">Portrait</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Print Area (Optional)</label>
                  <input
                    type="text"
                    value={activeSheet.pageSetup.printArea || ''}
                    placeholder="e.g. A1:H40"
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { printArea: e.target.value || undefined }))}
                    className="ess-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Repeat Header Rows</label>
                  <input
                    type="text"
                    value={activeSheet.pageSetup.printTitleRows || ''}
                    placeholder="1:1"
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { printTitleRows: e.target.value || undefined }))}
                    className="ess-input w-full font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700">Header Text</label>
                  <input
                    type="text"
                    value={activeSheet.pageSetup.headerText}
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { headerText: e.target.value }))}
                    className="ess-input w-full font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700">Footer Text (&amp;P=Page, &amp;N=Pages, &amp;D=Date)</label>
                  <input
                    type="text"
                    value={activeSheet.pageSetup.footerText}
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { footerText: e.target.value }))}
                    className="ess-input w-full font-mono"
                  />
                </div>
                <div className="col-span-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="ess-btn-blue px-3 py-1.5 rounded font-bold flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" /> Browser Print Preview
                  </button>
                </div>
              </div>
            </div>

            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" /> Worksheet &amp; Workbook Protection
              </div>
              <div className="p-3 space-y-2.5">
                <div className="p-2.5 rounded bg-amber-50 border border-amber-300 text-amber-950 text-[11px] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Security Honesty Notice:</strong> Worksheet and workbook structure protection (`&lt;sheetProtection&gt;` / `&lt;workbookProtection&gt;`) prevents accidental edits in Excel UI, NOT cryptographic encryption or strong security.
                  </span>
                </div>
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeSheet.protection.sheetProtected}
                    onChange={(e) => commitWb(ExcelProtectionService.setSheetProtection(wb, activeSheet.id, { sheetProtected: e.target.checked }))}
                  />
                  Protect Active Worksheet ("{activeSheet.name}")
                </label>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeSheet.protection.protectFormulas}
                    onChange={(e) => commitWb(ExcelProtectionService.setSheetProtection(wb, activeSheet.id, { protectFormulas: e.target.checked }))}
                  />
                  Lock &amp; Protect Formula Cells
                </label>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wb.workbookStructureLocked}
                    onChange={(e) => commitWb(ExcelProtectionService.setWorkbookStructureLock(wb, e.target.checked))}
                  />
                  Lock Workbook Structure (Prevent Sheet Rename / Delete / Move)
                </label>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: ALL 17 ENGINEERING EXCEL TEMPLATES */}
        {studioTab === 'templates' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {ENGINEERING_EXCEL_TEMPLATES.map((tpl) => (
              <div key={tpl.id} className="ess-panel p-3 bg-white flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono font-extrabold text-blue-900">Template #{String(tpl.number).padStart(2, '0')}</span>
                    <span className="text-[10px] font-semibold text-slate-500">{tpl.category} · {tpl.toolRef}</span>
                  </div>
                  <div className="font-extrabold text-slate-900 text-xs">{tpl.name}</div>
                  <p className="text-[11px] text-slate-600 mt-1">{tpl.description}</p>
                  <div className="text-[10px] font-mono text-teal-800 mt-1.5">
                    Includes: {tpl.featuresIncluded.join(' · ')}
                  </div>
                </div>
                <div className="flex gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const opened = ExcelIntegrationManager.openTemplate(tpl.id);
                      setStudioTab('grid');
                      notify('success', 'Template Loaded', `Opened "${opened.fileName}" in Excel Studio.`);
                    }}
                    className="ess-btn-blue flex-1 py-1.5 rounded font-bold text-[11px]"
                  >
                    Open in Grid
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const opened = ExcelIntegrationManager.openTemplate(tpl.id);
                      await ExcelExportService.downloadWorkbook(opened);
                      notify('success', 'Template Exported', `Downloaded "${opened.fileName}".`);
                    }}
                    className="ess-btn-green px-2.5 py-1.5 rounded font-bold text-[11px] flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" /> .XLSX
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 6: 10,000+ ROW IMPORT / SPLIT EXPORT & 21-POINT QA SUITE */}
        {studioTab === 'large-qa' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {/* Configurable Import & 10K Benchmark */}
              <div className="ess-panel overflow-hidden bg-white">
                <div className="ess-panel-header px-3 py-1.5 font-bold">High-Volume Import (XLSX / XLS / CSV / TXT)</div>
                <div className="p-3 space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600">CSV/TXT Delimiter</label>
                      <select
                        value={importDelim}
                        onChange={(e) => setImportDelim(e.target.value as ExcelImportOptions['delimiter'])}
                        className="ess-input w-full font-mono"
                      >
                        <option value=",">Comma (,)</option>
                        <option value={'\t'}>Tab (\t)</option>
                        <option value=";">Semicolon (;)</option>
                        <option value="|">Pipe (|)</option>
                        <option value=" ">Whitespace</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600">Header Row #</label>
                      <input type="number" min={1} value={importHeaderRow} onChange={(e) => setImportHeaderRow(Math.max(1, Number(e.target.value)))} className="ess-input w-full font-mono" />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600">Data Start Row #</label>
                      <input type="number" min={1} value={importStartRow} onChange={(e) => setImportStartRow(Math.max(1, Number(e.target.value)))} className="ess-input w-full font-mono" />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="ess-btn-blue px-3 py-1.5 rounded font-bold flex items-center gap-1">
                      <Upload className="w-3.5 h-3.5" /> Import File
                    </button>
                    <button type="button" onClick={() => void handleGenerateLargeStressTest(10000)} className="ess-btn-green px-3 py-1.5 rounded font-bold">
                      Benchmark 10,000 Rows
                    </button>
                    <button type="button" onClick={() => void handleGenerateLargeStressTest(25000)} className="ess-btn-purple px-3 py-1.5 rounded font-bold">
                      Benchmark 25,000 Rows
                    </button>
                  </div>

                  {lastImportStats && (
                    <div className="p-2 rounded bg-emerald-50 border border-emerald-300 text-[11px] space-y-0.5 font-mono">
                      <div>File: <strong>{lastImportStats.fileName}</strong> ({lastImportStats.format})</div>
                      <div>Rows: <strong>{lastImportStats.totalRowsImported.toLocaleString()}</strong> in {lastImportStats.durationMs} ms · Duplicates: {lastImportStats.duplicateRowIndices.length} · Formulas: {lastImportStats.formulaCellsDetected}</div>
                    </div>
                  )}
                </div>
              </div>

              {/* Large Auto-Split Export */}
              <div className="ess-panel overflow-hidden bg-white">
                <div className="ess-panel-header px-3 py-1.5 font-bold">Large Dataset Export &amp; Auto-Split Guard</div>
                <div className="p-3 space-y-2">
                  <p className="text-[11px] text-slate-600">
                    Never silently truncates rows. Automatically splits datasets across multiple worksheets or workbook files once row threshold or Excel limit (1,048,576 rows) is reached.
                  </p>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="block text-[10px] font-bold text-slate-600">Rows Per Sheet Split Threshold</label>
                      <input
                        type="number"
                        min={500}
                        max={1048575}
                        value={splitThreshold}
                        onChange={(e) => setSplitThreshold(Math.max(500, Number(e.target.value)))}
                        className="ess-input w-full font-mono"
                      />
                    </div>
                    <button type="button" onClick={() => void handleLargeSplitExport()} className="ess-btn-green px-3.5 py-1.5 rounded font-bold">
                      Export Active Sheet (Auto-Split)
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 21-Point Verification Test Suite */}
            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-3 py-2 flex items-center justify-between">
                <span className="font-bold">Section 21 — Complete Excel Engine Verification Suite (21 Checks)</span>
                <button
                  type="button"
                  disabled={qaRunning}
                  onClick={async () => {
                    setQaRunning(true);
                    const res = await ExcelVerificationService.runAll21Checks();
                    setQaResult(res);
                    setQaRunning(false);
                    notify(
                      res.failedChecks === 0 ? 'success' : 'error',
                      'Excel 21-Point QA Finished',
                      `${res.passedChecks}/${res.totalChecks} checks passed.`
                    );
                  }}
                  className="ess-btn-green px-3 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                >
                  <Play className="w-3.5 h-3.5" /> {qaRunning ? 'Running...' : 'Run All 21 Excel Tests'}
                </button>
              </div>

              {qaResult ? (
                <div className="p-3 space-y-2.5">
                  <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-[11px] text-blue-950">
                    <strong>Honesty &amp; Architecture Report:</strong> {qaResult.capabilityHonestyNote}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-[300px] overflow-auto">
                    {qaResult.checks.map((c) => (
                      <div
                        key={c.id}
                        className={`p-2 rounded border text-[11px] ${
                          c.passed ? 'bg-emerald-50/70 border-emerald-300' : 'bg-red-50 border-red-300'
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold">
                          <span className="inline-flex items-center gap-1">
                            {c.passed ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> : <AlertTriangle className="w-3.5 h-3.5 text-red-700" />}
                            #{c.id} {c.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">{c.durationMs}ms</span>
                        </div>
                        <div className="text-[10px] text-slate-700 mt-0.5">{c.details}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-6 text-center text-slate-500">
                  Click &ldquo;Run All 21 Excel Tests&rdquo; to verify workbook creation, loading, 10,000-row import, OOXML ZIP XML parts (styles, CF, DV, tables, charts, named ranges, hyperlinks, page setup, protection), and honest formula deferral.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
