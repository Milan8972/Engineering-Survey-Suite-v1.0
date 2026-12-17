import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownAZ,
  ArrowUpZA,
  BarChart3,
  BookTemplate,
  CheckCircle2,
  ClipboardCopy,
  ClipboardPaste,
  Columns3,
  Download,
  Eraser,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Link2,
  Lock,
  Plus,
  Printer,
  Redo2,
  Replace,
  Save,
  Scissors,
  Search,
  Send,
  ShieldCheck,
  Table2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import {
  applyWorkflowPresetColumns,
  cellKey,
  colIndexToLetters,
  createCleanSurveyWorkbook,
  ENGINEERING_EXCEL_TEMPLATES,
  ExcelCellFormattingService,
  ExcelChartService,
  ExcelConditionalFormattingService,
  ExcelDataValidationService,
  ExcelExportService,
  ExcelFilterService,
  ExcelHyperlinkService,
  ExcelIntegrationManager,
  ExcelNamedRangeService,
  ExcelPerformanceService,
  ExcelPivotDataService,
  ExcelPrintService,
  ExcelProtectionService,
  ExcelTableService,
  ExcelWorkbookService,
  ExcelWorksheetService,
  formatMatrixAsTsv,
  parseTabularClipboardText,
  SUPPORTED_EXCEL_FUNCTIONS,
  SURVEY_WORKFLOW_PRESETS,
  SurveySheetBridge,
  SurveyWorkflowPreset,
  toA1Ref,
  validateSurveyWorksheet,
} from '../../services/excel';
import {
  ConditionalRuleType,
  ExcelChartType,
  ExcelWorkbookModel,
  ValidationRuleType,
} from '../../services/excel/types';
import { nextCadHandle } from '../../services/cadService';
import { triggerFileDownload } from '../../services/excelService';
import { exportTableToPdf } from '../../services/pdfExportService';
import { ExcelChartRenderer } from './ExcelChartRenderer';
import { VirtualizedExcelGrid } from './VirtualizedExcelGrid';

type StudioTab = 'grid' | 'rules' | 'charts' | 'print' | 'templates';

export const ExcelWorkspaceView: React.FC = () => {
  const {
    activeProject,
    registerProjectFile,
    notify,
    requestConfirm,
    addReport,
    navigate,
    addCadEntities,
    upsertCivil3dCogoPoints,
    startOperation,
    updateOperation,
    finishOperation,
  } = useSuite();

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
  const [activeCell, setActiveCell] = useState<{ row: number; col: number }>({ row: 1, col: 0 });
  const [selectionEnd, setSelectionEnd] = useState<{ row: number; col: number }>({ row: 1, col: 0 });
  const [formulaInput, setFormulaInput] = useState<string>('');
  const [filterQuery, setFilterQuery] = useState<string>('');
  const [errorsOnlyFilter, setErrorsOnlyFilter] = useState<boolean>(false);
  const [scrollToRow, setScrollToRow] = useState<number | null>(null);
  const [clipboard, setClipboard] = useState<string[][] | null>(null);

  // Paste from Excel modal
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteModalText, setPasteModalText] = useState('');
  const [pasteReplaceMode, setPasteReplaceMode] = useState<'append' | 'replace' | 'atCell'>('atCell');
  const [selectedPreset, setSelectedPreset] = useState<SurveyWorkflowPreset['id']>('standard');

  // Column customization modal / bar
  const [showColumnBar, setShowColumnBar] = useState(false);
  const [newColTitle, setNewColTitle] = useState('Code');
  const [renameColTitle, setRenameColTitle] = useState('');

  // Find / Replace & Sheet rename state
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showFindBar, setShowFindBar] = useState(false);
  const [renameSheetInput, setRenameSheetInput] = useState('');
  const [showPropertiesModal, setShowPropertiesModal] = useState(false);
  const [showSaveAsBar, setShowSaveAsBar] = useState(false);
  const [saveAsName, setSaveAsName] = useState('');

  const [splitThreshold, setSplitThreshold] = useState(25000);

  // Rule builders state
  const [cfSqref, setCfSqref] = useState('D2:D50');
  const [cfType, setCfType] = useState<ConditionalRuleType>('greaterThan');
  const [cfVal1, setCfVal1] = useState('25.0');
  const [cfColor, setCfColor] = useState('#DCFCE7');

  const [dvSqref, setDvSqref] = useState('E2:E50');
  const [dvType, setDvType] = useState<ValidationRuleType>('list');
  const [dvVal1, setDvVal1] = useState('Valid,Warning,Error');

  const [nrName, setNrName] = useState('Survey_Elevations');
  const [nrRef, setNrRef] = useState('$D$2:$D$50');
  const [hlCell, setHlCell] = useState('A1');
  const [hlTarget, setHlTarget] = useState('https://epsg.io/32645');

  const [chartTitle, setChartTitle] = useState('Station Profile Comparison');
  const [chartType, setChartType] = useState<ExcelChartType>('column');
  const [chartCatRange, setChartCatRange] = useState('A2:A20');
  const [chartValRange, setChartValRange] = useState('D2:D20');

  useEffect(() => {
    const cell = activeSheet.cells[cellKey(activeCell.row, activeCell.col)];
    setFormulaInput(cell?.formula || cell?.rawInput || '');
    const hdr = activeSheet.cells[cellKey(0, activeCell.col)]?.value;
    setRenameColTitle(hdr !== null && hdr !== undefined ? String(hdr) : '');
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

  const sheetMatrix = useMemo(() => ExcelWorkbookService.extractSheetMatrix(activeSheet, 50000), [activeSheet]);
  const surveyValidation = useMemo(() => validateSurveyWorksheet(activeSheet), [activeSheet]);
  const errorRowsSet = useMemo(() => new Set(surveyValidation.errorRowIndices), [surveyValidation.errorRowIndices]);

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
    const tsv = formatMatrixAsTsv(mat);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        void navigator.clipboard.writeText(tsv);
      }
    } catch {
      // internal clipboard remains active
    }
    if (cut) {
      const cleared = ExcelWorkbookService.clearRange(wb, activeSheet.id, r1, c1, r2, c2);
      commitWb(cleared);
    }
    notify('info', cut ? 'Cut Range' : 'Copied Range', `Copied ${(r2 - r1 + 1) * (c2 - c1 + 1)} cell(s) (Excel TSV compatible).`);
  };

  const applyTabularPaste = (rawText: string, mode: 'atCell' | 'append' | 'replace' = 'atCell') => {
    const parsed = parseTabularClipboardText(rawText);
    if (parsed.rows.length === 0) {
      notify('warning', 'Nothing Pasted', 'Clipboard did not contain valid tabular data.');
      return;
    }

    const runPaste = () => {
      if (mode === 'append' || mode === 'replace') {
        const prevSnap = wb;
        const summary = SurveySheetBridge.pasteTabularTextIntoActiveSheet(rawText, {
          replaceExistingRows: mode === 'replace',
        });
        setUndoStack((prev) => [...prev.slice(-24), prevSnap]);
        setRedoStack([]);
        notify(
          'success',
          'Pasted Survey Table',
          `${mode === 'replace' ? 'Replaced sheet with' : 'Appended'} ${summary.rowCount.toLocaleString()} row(s) × ${summary.columnCount} column(s).`
        );
        return;
      }

      // Paste starting at activeCell (or row 0 if activeCell.row === 0 && parsed.hasHeaderRow)
      const targetStartRow = parsed.hasHeaderRow && activeCell.row <= 1 ? 0 : activeCell.row;
      const targetStartCol = parsed.hasHeaderRow && activeCell.row <= 1 ? 0 : activeCell.col;
      const next = ExcelWorkbookService.setCellBlock(wb, activeSheet.id, targetStartRow, targetStartCol, parsed.rows);
      commitWb(next);
      setSelectionEnd({
        row: targetStartRow + parsed.rows.length - 1,
        col: targetStartCol + parsed.columnCount - 1,
      });
      notify(
        'success',
        'Pasted Spreadsheet Data',
        `Pasted ${parsed.rows.length.toLocaleString()} row(s) × ${parsed.columnCount} column(s) at ${toA1Ref(targetStartRow, targetStartCol)}.`
      );
    };

    if (parsed.rows.length >= 3000) {
      startOperation({
        title: `Pasting ${parsed.rows.length.toLocaleString()} Survey Rows`,
        stage: 'Populate Virtualized Grid',
        totalRecords: parsed.rows.length,
        statusDetail: `Writing ${parsed.rows.length.toLocaleString()} rows × ${parsed.columnCount} columns...`,
        cancellable: false,
      });
      setTimeout(() => {
        runPaste();
        updateOperation({ pct: 100, processedRecords: parsed.rows.length, totalRecords: parsed.rows.length });
        finishOperation();
      }, 20);
    } else {
      runPaste();
    }
  };

  const handlePasteFromClipboardButton = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          applyTabularPaste(text, 'atCell');
          return;
        }
      }
    } catch {
      // fallback to Paste dialog or internal clipboard
    }
    if (clipboard && clipboard.length > 0) {
      const next = ExcelWorkbookService.setCellBlock(wb, activeSheet.id, activeCell.row, activeCell.col, clipboard);
      commitWb(next);
      notify('success', 'Pasted Cells', `Pasted ${clipboard.length}×${clipboard[0].length} block at ${toA1Ref(activeCell.row, activeCell.col)}.`);
      return;
    }
    setShowPasteModal(true);
  };

  const handleClearSelection = () => {
    const r1 = Math.min(activeCell.row, selectionEnd.row);
    const c1 = Math.min(activeCell.col, selectionEnd.col);
    const r2 = Math.max(activeCell.row, selectionEnd.row);
    const c2 = Math.max(activeCell.col, selectionEnd.col);
    commitWb(ExcelWorkbookService.clearRange(wb, activeSheet.id, r1, c1, r2, c2));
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
    const insertAt = Math.max(1, activeCell.row);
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
    const rMin = Math.max(1, Math.min(activeCell.row, selectionEnd.row));
    const rMax = Math.max(1, Math.max(activeCell.row, selectionEnd.row));
    const span = rMax - rMin + 1;
    const nextSheets = wb.sheets.map((s) => {
      if (s.id !== activeSheet.id) return s;
      const shifted: typeof s.cells = {};
      for (const [k, cell] of Object.entries(s.cells)) {
        const [r, c] = k.split(',').map(Number);
        if (r >= rMin && r <= rMax) continue;
        shifted[cellKey(r > rMax ? r - span : r, c)] = cell;
      }
      return { ...s, rowCount: Math.max(50, s.rowCount - span), cells: shifted };
    });
    commitWb(ExcelWorkbookService.recalculateAll({ ...wb, dirty: true, sheets: nextSheets }));
    notify('warning', 'Rows Deleted', `Removed ${span} data row(s) cleanly (header row 1 preserved).`);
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
        sourceTool: 'Integrated Survey Data Sheet',
        note: `Exported .xlsx workbook (${savedWb.sheets.length} sheet(s), ${sheetMatrix.rows.length} rows).`,
      });
      addReport({
        toolId: 'suite',
        toolName: 'Integrated Survey Data Sheet',
        title: `Exported Workbook "${savedWb.fileName}" (.XLSX)`,
        summary: `${sheetMatrix.rows.length} data rows across ${sheetMatrix.headers.length} columns | Charts: ${savedWb.sheets.reduce((a, s) => a + s.charts.length, 0)}`,
        recordCount: sheetMatrix.rows.length,
        status: 'Success',
        details: [`Exported formatted .xlsx workbook with styles, formulas, validation rules & print setup.`],
        outputFile: savedWb.fileName,
      });
      notify('success', 'Exported .XLSX', `Downloaded "${savedWb.fileName}" (${sheetMatrix.rows.length} rows).`);
    };

    if (askOverwrite && wb.lastSavedAt) {
      requestConfirm({
        title: `Export Updated "${wb.fileName}"?`,
        message: `Previously exported at ${wb.lastSavedAt}. Download updated .xlsx file and update "${activeProject.projectName}"?`,
        confirmLabel: 'Export .XLSX',
        variant: 'primary',
        onConfirm: () => {
          void runSave();
        },
      });
    } else {
      await runSave();
    }
  };

  const handleExportCsv = () => {
    const blob = ExcelExportService.exportSheetToCsvBlob(activeSheet, ',');
    const outName = `${wb.fileName.replace(/\.xlsx$/i, '')}_${activeSheet.name}.csv`;
    triggerFileDownload(blob, outName);
    registerProjectFile({
      fileName: outName,
      folderPath: '03_Output/CSV',
      sizeBytes: blob.size,
      sourceTool: 'Integrated Survey Data Sheet',
      note: `Exported CSV (${sheetMatrix.rows.length} rows).`,
    });
    notify('success', 'Exported .CSV', `Downloaded "${outName}".`);
  };

  const handleExportPdf = () => {
    const outName = exportTableToPdf({
      fileName: `${wb.fileName.replace(/\.xlsx$/i, '')}_${activeSheet.name}.pdf`,
      title: `Engineering Survey Data Sheet — ${activeSheet.name}`,
      subtitle: `${sheetMatrix.rows.length} Record(s) | ${sheetMatrix.headers.length} Column(s)`,
      projectLabel: activeProject.projectName,
      headers: sheetMatrix.headers,
      rows: sheetMatrix.rows,
    });
    registerProjectFile({
      fileName: outName,
      folderPath: '03_Output/Reports',
      sizeBytes: Math.max(4096, sheetMatrix.rows.length * 64),
      sourceTool: 'Integrated Survey Data Sheet',
      note: `Exported PDF report (${sheetMatrix.rows.length} rows).`,
    });
    notify('success', 'Exported .PDF', `Downloaded "${outName}".`);
  };

  const handleLargeSplitExport = async () => {
    const { headers, rows } = ExcelWorkbookService.extractSheetMatrix(activeSheet);
    const signal = startOperation({
      title: `Multi-Sheet Split Export (${rows.length.toLocaleString()} rows)`,
      stage: 'Format Worksheet Chunks',
      phaseLabel: 'Formatting & Packaging Workbook',
      stages: [
        { id: 'format', label: 'Format Worksheet Chunks' },
        { id: 'zip', label: 'Compress Workbook Package' },
      ],
      totalRecords: rows.length,
      statusDetail: `Splitting ${rows.length.toLocaleString()} rows (${splitThreshold.toLocaleString()} rows/sheet)...`,
      cancellable: true,
    });
    try {
      const artifacts = await ExcelPerformanceService.runLargeDatasetExport(headers, rows, {
        fileName: wb.fileName,
        maxRowsPerSheet: splitThreshold,
        onProgress: (pct, msg, metrics) => {
          const isZipStage = pct >= 80;
          updateOperation({
            stageIndex: isZipStage ? 2 : 1,
            stagePct: isZipStage ? Math.round(((pct - 80) / 20) * 100) : Math.round((pct / 80) * 100),
            pct,
            stage: metrics?.stage || (isZipStage ? 'Compress Workbook Package' : 'Format Worksheet Chunks'),
            statusDetail: msg,
            processedRecords: metrics?.processed,
            totalRecords: metrics?.total ?? rows.length,
            ratePerSec: metrics?.ratePerSec,
            chunkIndex: metrics?.chunkIndex,
            chunkCount: metrics?.chunkCount,
          });
        },
        abortSignal: signal,
      });
      for (const art of artifacts) {
        triggerFileDownload(art.blob, art.fileName);
      }
      notify('success', 'Large Split Export Finished', `Downloaded ${artifacts.length} .xlsx file(s) preserving all ${rows.length.toLocaleString()} rows.`);
    } catch (err) {
      notify('error', 'Export Stopped', err instanceof Error ? err.message : 'Cancelled');
    } finally {
      finishOperation();
    }
  };

  // Direct module integrations (no export + re-import needed!)
  const handleSendToAutoCad = () => {
    const { points } = SurveySheetBridge.extractCoordinatePoints(5000);
    const valid = points.filter((p) => Number.isFinite(Number(p.easting)) && Number.isFinite(Number(p.northing)));
    if (valid.length === 0) {
      notify('warning', 'No Valid Coordinates', 'Enter numeric Easting & Northing coordinates first.');
      return;
    }
    const entities = valid.flatMap((p, idx) => {
      const x = Number(p.easting);
      const y = Number(p.northing);
      const z = Number(p.elevation) || 0;
      return [
        {
          id: `sheet-pt-${Date.now()}-${idx}`,
          handle: nextCadHandle(),
          type: 'POINT' as const,
          layer: 'SURVEY_POINTS',
          color: 'Cyan' as const,
          points: [{ x, y, z }],
        },
        {
          id: `sheet-txt-${Date.now()}-${idx}`,
          handle: nextCadHandle(),
          type: 'TEXT' as const,
          layer: 'SURVEY_LABELS',
          color: 'Yellow' as const,
          points: [{ x: x + 0.5, y: y + 0.5, z }],
          text: p.pointId,
          textHeight: 1.5,
        },
      ];
    });
    addCadEntities(entities, 'Spreadsheet Data Sheet');
    notify('success', 'Sent to AutoCAD Drawing', `Added ${valid.length} coordinate points + labels to "${activeProject.projectName}".`);
    navigate('cad-workspace');
  };

  const handleSendToCivil3d = () => {
    const { points } = SurveySheetBridge.extractCoordinatePoints(5000);
    const valid = points.filter((p) => Number.isFinite(Number(p.easting)) && Number.isFinite(Number(p.northing)));
    if (valid.length === 0) {
      notify('warning', 'No Valid Coordinates', 'Enter numeric Easting & Northing coordinates first.');
      return;
    }
    const res = upsertCivil3dCogoPoints(
      valid.map((p, idx) => ({
        pointNumber: idx + 1,
        name: p.pointId || `PT-${idx + 1}`,
        rawDescription: p.description || 'SURVEY',
        easting: Number(p.easting),
        northing: Number(p.northing),
        elevation: Number(p.elevation) || 0,
        pointGroup: 'Spreadsheet_Data',
      }))
    );
    notify('success', 'Civil 3D COGO Synced', `Added ${res.added} & updated ${res.updated} COGO Point(s) in Autodesk Bridge.`);
    navigate('autodesk-status');
  };

  const handleSaveSnapshotToProject = () => {
    const blob = ExcelExportService.exportSheetToCsvBlob(activeSheet, ',');
    const fileName = `${activeProject.projectId}_${activeSheet.name}_Data.csv`;
    void blob.text().then((txt) => {
      registerProjectFile({
        fileName,
        folderPath: '01_Input/Survey_Data',
        sizeBytes: txt.length,
        sourceTool: 'Integrated Survey Data Sheet',
        note: `Saved live spreadsheet snapshot (${sheetMatrix.rows.length} rows).`,
        textContent: txt,
      });
      notify('success', 'Saved to Active Project', `Registered "${fileName}" inside ${activeProject.projectName}.`);
    });
  };

  const handleAddSummaryReport = () => {
    addReport({
      toolId: 'suite',
      toolName: 'Survey Data Sheet',
      title: `Spreadsheet Summary — ${activeSheet.name} (${sheetMatrix.rows.length} rows)`,
      summary: `Valid Rows: ${surveyValidation.validRowCount}/${surveyValidation.totalDataRows} · Duplicate IDs: ${surveyValidation.duplicatePointCount} · Invalid Values: ${surveyValidation.invalidNumberCount}`,
      recordCount: sheetMatrix.rows.length,
      status: surveyValidation.errorRowIndices.length === 0 ? 'Success' : 'Warning',
      details: [
        `Columns: ${sheetMatrix.headers.join(', ')}`,
        `Duplicate Points: ${surveyValidation.duplicatePointCount}, Missing Fields: ${surveyValidation.missingFieldCount}, Invalid Numbers: ${surveyValidation.invalidNumberCount}`,
      ],
    });
    notify('success', 'Report Logged', 'Saved spreadsheet QC & summary into Reports Center.');
    navigate('reports');
  };

  return (
    <div className="flex flex-col h-full gap-2 overflow-hidden text-xs">
      {/* Header Banner */}
      <div className="ess-tool-header px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-md bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight truncate text-[#F5F7FA]">
              Integrated Survey Data Sheet (Excel-Style Manual Entry &amp; Copy-Paste)
            </div>
            <div className="text-[11px] text-[#9EB2C5] truncate">
              Manual Entry · Ctrl+C / Ctrl+V from Microsoft Excel · 10,000+ Virtual Rows · Live Validation · Export .XLSX / .CSV / .PDF
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const created = createCleanSurveyWorkbook(
                `Project_${activeProject.projectId}_DataSheet.xlsx`,
                selectedPreset
              );
              ExcelIntegrationManager.addAndActivateWorkbook(created);
              notify('success', 'New Survey Sheet', `Created clean workbook "${created.fileName}" with ${selectedPreset} columns.`);
            }}
            className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-blue-700" /> New Sheet
          </button>
          <button
            type="button"
            onClick={() => setShowPasteModal((v) => !v)}
            className="ess-btn-blue px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <ClipboardPaste className="w-3.5 h-3.5" /> Paste from Excel
          </button>
          <button
            type="button"
            onClick={() => void handleSaveWorkbook(true)}
            className="ess-btn-green px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5" /> Export .XLSX
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5 text-emerald-700" /> .CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <FileText className="w-3.5 h-3.5 text-red-700" /> .PDF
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

      {/* Paste from Excel Modal / Inline Drawer */}
      {showPasteModal && (
        <div className="rounded-md border border-[#38A5FF]/60 bg-[#102338] p-3 shrink-0 space-y-2 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#7CC4FA] flex items-center gap-1.5">
              <ClipboardPaste className="w-4 h-4" /> Paste Tabular Data Directly from Microsoft Excel, LibreOffice Calc, or Google Sheets
            </span>
            <button type="button" onClick={() => setShowPasteModal(false)} className="p-0.5 rounded hover:bg-[#1E3A5A] text-slate-300">
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea
            rows={5}
            autoFocus
            value={pasteModalText}
            onChange={(e) => setPasteModalText(e.target.value)}
            onPaste={(e) => {
              const txt = e.clipboardData.getData('text/plain');
              if (txt && txt.includes('\n')) {
                e.preventDefault();
                setPasteModalText(txt);
              }
            }}
            placeholder={'Copy cells in Excel (Ctrl+C) and press Ctrl+V here...\nSupports Tab-separated, Comma-separated, or Semicolon-separated columns & 10,000+ rows.'}
            className="w-full rounded border border-[#34495C] bg-[#0B1724] text-[#F5F7FA] p-2 font-mono text-[11.5px] outline-none focus:border-[#078BEE]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#CBD5E1]">
              <label className="flex items-center gap-1 cursor-pointer">
                <input type="radio" checked={pasteReplaceMode === 'atCell'} onChange={() => setPasteReplaceMode('atCell')} />
                Insert at Active Cell ({toA1Ref(activeCell.row, activeCell.col)})
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input type="radio" checked={pasteReplaceMode === 'append'} onChange={() => setPasteReplaceMode('append')} />
                Append Below Existing Rows
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input type="radio" checked={pasteReplaceMode === 'replace'} onChange={() => setPasteReplaceMode('replace')} />
                Replace All Sheet Data Rows
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  applyTabularPaste(pasteModalText, pasteReplaceMode);
                  setPasteModalText('');
                  setShowPasteModal(false);
                }}
                className="ess-btn-green px-3.5 py-1 rounded text-[11px] font-bold"
              >
                Apply Pasted Rows to Sheet
              </button>
              <button type="button" onClick={() => setShowPasteModal(false)} className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-semibold">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Open Workbooks Switcher + Primary Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#172434] border border-[#2E4255] rounded-md p-1.5 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['grid', '1. Spreadsheet Data Entry', Table2],
              ['rules', '2. Rules, CF & Links', ShieldCheck],
              ['charts', '3. Charts & Pivot Summary', BarChart3],
              ['print', '4. Print, Protection & Split Export', Printer],
              ['templates', '5. Templates', BookTemplate],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStudioTab(key)}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap ${
                studioTab === key
                  ? 'bg-[#078BEE] text-white'
                  : 'text-[#B9C7D6] hover:bg-[#223549] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-[#B9C7D6]">
          <span className="font-semibold">Sheet Book:</span>
          <select
            value={wb.id}
            onChange={(e) => ExcelIntegrationManager.setActiveWorkbookId(e.target.value)}
            className="ess-input py-0.5 font-mono text-[11px] max-w-[210px]"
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
        <div className="rounded border border-[#2E4255] bg-[#162434] px-3 py-2 shrink-0 flex flex-wrap items-center gap-2 text-[#F5F7FA]">
          <span className="font-bold">Save Workbook Copy As:</span>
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
          <button type="button" onClick={() => setShowSaveAsBar(false)} className="ess-btn-white px-2.5 py-1 rounded text-xs font-semibold">
            Cancel
          </button>
        </div>
      )}

      {/* Properties Drawer */}
      {showPropertiesModal && (
        <div className="rounded border border-[#2E4255] bg-[#162434] p-3 shrink-0 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[#E2E8F0]">
          <div>
            <label className="block text-[10px] font-bold text-[#9EB2C5]">Title</label>
            <input
              type="text"
              value={wb.properties.title}
              onChange={(e) => commitWb(ExcelWorkbookService.updateProperties(wb, { title: e.target.value }), false)}
              className="ess-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#9EB2C5]">Author</label>
            <input
              type="text"
              value={wb.properties.author}
              onChange={(e) => commitWb(ExcelWorkbookService.updateProperties(wb, { author: e.target.value }), false)}
              className="ess-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#9EB2C5]">Company</label>
            <input
              type="text"
              value={wb.properties.company}
              onChange={(e) => commitWb(ExcelWorkbookService.updateProperties(wb, { company: e.target.value }), false)}
              className="ess-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#9EB2C5]">Subject / Keywords</label>
            <input
              type="text"
              value={wb.properties.subject}
              onChange={(e) => commitWb(ExcelWorkbookService.updateProperties(wb, { subject: e.target.value }), false)}
              className="ess-input w-full text-xs"
            />
          </div>
        </div>
      )}

      {/* MAIN STUDIO CONTENT */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-2">
        {studioTab === 'grid' && (
          <div className="rounded-md border border-[#2E4255] bg-[#14202E] p-2.5 space-y-2 text-[#E2E8F0]">
            {/* Row 1: Column Workflow Preset + Clipboard + Formatting + Row/Col Controls */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-[#26384B]">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  title="Undo (Ctrl+Z)"
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold disabled:opacity-40"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  title="Redo (Ctrl+Y)"
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold disabled:opacity-40"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => handleCopyRange(false)} title="Copy (Ctrl+C)" className="ess-btn-white px-2 py-1 rounded text-[11px]">
                  <ClipboardCopy className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => handleCopyRange(true)} title="Cut (Ctrl+X)" className="ess-btn-white px-2 py-1 rounded text-[11px]">
                  <Scissors className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboardButton()}
                  title="Paste from Clipboard (Ctrl+V)"
                  className="ess-btn-white px-2 py-1 rounded text-[11px]"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  title="Clear Selected Cells (Delete)"
                  className="ess-btn-white px-2 py-1 rounded text-[11px] flex items-center gap-1"
                >
                  <Eraser className="w-3.5 h-3.5" /> Clear
                </button>

                <span className="text-[#34495C]">|</span>

                {/* Workflow Column Preset */}
                <select
                  value={selectedPreset}
                  onChange={(e) => {
                    const id = e.target.value as SurveyWorkflowPreset['id'];
                    setSelectedPreset(id);
                    commitWb(applyWorkflowPresetColumns(wb, activeSheet.id, id));
                    const preset = SURVEY_WORKFLOW_PRESETS.find((p) => p.id === id);
                    notify('info', 'Column Template Applied', `Row 1 configured for: ${preset?.label}`);
                  }}
                  title="Configure columns for survey workflow"
                  className="ess-input py-0.5 text-[11px] font-semibold max-w-[205px]"
                >
                  {SURVEY_WORKFLOW_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      Columns: {p.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowColumnBar((v) => !v)}
                  className={`px-2 py-1 rounded border text-[11px] font-semibold flex items-center gap-1 ${
                    showColumnBar ? 'bg-[#078BEE] text-white border-[#38A5FF]' : 'ess-btn-white'
                  }`}
                >
                  <Columns3 className="w-3.5 h-3.5" /> Columns
                </button>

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
                    activeCellModel?.style?.bold ? 'bg-[#078BEE] text-white border-[#38A5FF]' : 'ess-btn-white'
                  }`}
                >
                  B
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
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => commitWb(ExcelFilterService.sortSheetByColumns(wb, activeSheet.id, [{ colIdx: activeCell.col, asc: true }]))}
                  className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                  title="Sort selected column ascending"
                >
                  <ArrowDownAZ className="w-3.5 h-3.5" /> A-Z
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
                    activeSheet.freezePanes.row > 0 ? 'bg-[#078BEE] text-white border-[#38A5FF]' : 'ess-btn-white'
                  }`}
                >
                  {activeSheet.freezePanes.row > 0 ? 'Header Frozen' : 'Freeze Row 1'}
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

            {/* Column Customization Drawer */}
            {showColumnBar && (
              <div className="p-2 rounded bg-[#1A2B3D] border border-[#2F465E] flex flex-wrap items-center gap-2">
                <span className="font-bold text-[#7CC4FA]">
                  Column {colIndexToLetters(activeCell.col)}:
                </span>
                <input
                  type="text"
                  value={renameColTitle}
                  onChange={(e) => setRenameColTitle(e.target.value)}
                  placeholder="Column Header Title"
                  className="ess-input py-1 w-40"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!renameColTitle.trim()) return;
                    handleCommitCell(0, activeCell.col, renameColTitle.trim());
                    notify('success', 'Column Renamed', `Column ${colIndexToLetters(activeCell.col)} renamed to "${renameColTitle.trim()}".`);
                  }}
                  className="ess-btn-blue px-2.5 py-1 rounded text-[11px] font-bold"
                >
                  Rename Column
                </button>
                <span className="text-[#34495C]">|</span>
                <input
                  type="text"
                  value={newColTitle}
                  onChange={(e) => setNewColTitle(e.target.value)}
                  placeholder="New column name"
                  className="ess-input py-1 w-36"
                />
                <button
                  type="button"
                  onClick={() => {
                    const name = newColTitle.trim() || `Column ${activeSheet.colCount + 1}`;
                    commitWb(ExcelWorkbookService.insertColumn(wb, activeSheet.id, activeCell.col + 1, name));
                    notify('success', 'Column Inserted', `Added column "${name}" after ${colIndexToLetters(activeCell.col)}.`);
                  }}
                  className="ess-btn-green px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Column After
                </button>
                <button
                  type="button"
                  onClick={() => {
                    commitWb(ExcelWorkbookService.deleteColumn(wb, activeSheet.id, activeCell.col));
                    notify('warning', 'Column Deleted', `Removed column ${colIndexToLetters(activeCell.col)}.`);
                  }}
                  className="ess-btn-red px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Delete Column
                </button>
              </div>
            )}

            {showFindBar && (
              <div className="p-2 rounded bg-[#1A2B3D] border border-[#2F465E] flex flex-wrap items-center gap-2">
                <input type="text" value={findText} onChange={(e) => setFindText(e.target.value)} placeholder="Find text..." className="ess-input py-1 w-40" />
                <input type="text" value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder="Replace with..." className="ess-input py-1 w-40" />
                <button type="button" onClick={handleFindReplace} className="ess-btn-blue px-3 py-1 rounded text-[11px] font-bold">
                  Replace All in Sheet
                </button>
              </div>
            )}

            {/* Formula Bar + Quick Row Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="px-2.5 py-1 rounded bg-[#1C334D] border border-[#38A5FF]/40 font-mono font-extrabold text-[#E2E8F0] min-w-[78px] text-center">
                {selectionRefString}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCommitCell(activeCell.row, activeCell.col, formulaInput);
                }}
                className="flex-1 flex items-center gap-1.5 min-w-[260px]"
              >
                <span className="font-mono font-bold text-[#9EB2C5]">fx</span>
                <input
                  type="text"
                  value={formulaInput}
                  onChange={(e) => setFormulaInput(e.target.value)}
                  placeholder={`Type value or formula (e.g. =SUM(D2:D10), ${SUPPORTED_EXCEL_FUNCTIONS.slice(0, 5).join(', ')})`}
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
                      ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                      : activeCellModel.formulaStatus === 'deferred'
                      ? 'bg-amber-950/70 text-amber-300 border-amber-500/40'
                      : 'bg-red-950/70 text-red-300 border-red-500/40'
                  }`}
                >
                  {activeCellModel.formulaStatus === 'verified'
                    ? `Result: ${activeCellModel.value}`
                    : activeCellModel.formulaStatus === 'deferred'
                    ? 'Excel-Deferred'
                    : `Error: ${activeCellModel.value}`}
                </span>
              )}

              <div className="relative w-48">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Search / filter rows..."
                  className="ess-input w-full pl-7 py-1 text-[11px]"
                />
              </div>
            </div>

            {/* Live Survey Validation Bar (non-destructive) */}
            <div className="px-2.5 py-1.5 rounded bg-[#101B27] border border-[#283B4E] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-[#9EB2C5]">Survey Check:</span>
                <span>
                  Data Rows: <strong className="text-[#F5F7FA] tabular-nums">{surveyValidation.totalDataRows.toLocaleString()}</strong>
                </span>
                <span className="text-emerald-400">
                  Valid: <strong className="tabular-nums">{surveyValidation.validRowCount.toLocaleString()}</strong>
                </span>
                {surveyValidation.duplicatePointCount > 0 && (
                  <span className="text-red-400 font-semibold">
                    Duplicate Point IDs: {surveyValidation.duplicatePointCount}
                  </span>
                )}
                {surveyValidation.missingFieldCount > 0 && (
                  <span className="text-amber-300 font-semibold">
                    Missing Mandatory: {surveyValidation.missingFieldCount}
                  </span>
                )}
                {surveyValidation.invalidNumberCount > 0 && (
                  <span className="text-red-400 font-semibold">
                    Invalid Numeric Values: {surveyValidation.invalidNumberCount}
                  </span>
                )}
                {surveyValidation.duplicateCoordCount > 0 && (
                  <span className="text-amber-300 font-semibold">
                    Duplicate Coordinates: {surveyValidation.duplicateCoordCount}
                  </span>
                )}
                {surveyValidation.totalDataRows > 0 && surveyValidation.errorRowIndices.length === 0 && (
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> All entered rows valid
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {surveyValidation.issues.slice(0, 3).map((iss, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setScrollToRow(iss.row);
                      setActiveCell({ row: iss.row, col: iss.col });
                      setSelectionEnd({ row: iss.row, col: iss.col });
                    }}
                    className="px-2 py-0.5 rounded bg-red-950/70 hover:bg-red-900 border border-red-500/40 text-red-200 text-[10px] font-mono"
                    title="Jump to cell with validation issue"
                  >
                    {toA1Ref(iss.row, iss.col)}: {iss.kind.replace(/_/g, ' ')}
                  </button>
                ))}
                {surveyValidation.errorRowIndices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setErrorsOnlyFilter((v) => !v)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      errorsOnlyFilter
                        ? 'bg-red-600 text-white border-red-400'
                        : 'bg-[#1D2D3E] text-red-300 border-red-500/40 hover:bg-red-950/60'
                    }`}
                  >
                    {errorsOnlyFilter ? 'Show All Rows' : `Errors Only (${surveyValidation.errorRowIndices.length})`}
                  </button>
                )}
              </div>
            </div>

            {/* Virtualized Spreadsheet Grid */}
            <VirtualizedExcelGrid
              sheet={activeSheet}
              activeCell={activeCell}
              selectionEnd={selectionEnd}
              filterQuery={filterQuery}
              errorsOnlyFilter={errorsOnlyFilter}
              validationErrors={surveyValidation.cellErrors}
              errorRowsSet={errorRowsSet}
              scrollToRow={scrollToRow}
              onSelectRange={(start, end) => {
                setActiveCell(start);
                setSelectionEnd(end);
              }}
              onCommitCell={handleCommitCell}
              onResizeCol={(colIdx, w) => commitWb(ExcelCellFormattingService.setColumnWidth(wb, activeSheet.id, colIdx, w), false)}
              onCopy={() => handleCopyRange(false)}
              onCut={() => handleCopyRange(true)}
              onPasteText={(txt) => applyTabularPaste(txt, 'atCell')}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onClearSelection={handleClearSelection}
            />

            {/* Direct Connection to Calculation, Autodesk & Reporting Modules */}
            <div className="p-2 rounded bg-[#101C2A] border border-[#283B4E] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#7CC4FA]">
                <Send className="w-3.5 h-3.5" />
                <span>Use Sheet Data Directly In Module:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" onClick={() => navigate('tool-04')} className="ess-btn-blue px-2 py-1 rounded text-[10.5px] font-semibold">
                  Coord Transform (04)
                </button>
                <button type="button" onClick={() => navigate('tool-01')} className="ess-btn-white px-2 py-1 rounded text-[10.5px] font-semibold">
                  Text Plotter (01)
                </button>
                <button type="button" onClick={() => navigate('tool-02')} className="ess-btn-white px-2 py-1 rounded text-[10.5px] font-semibold">
                  Polyline (02)
                </button>
                <button type="button" onClick={() => navigate('tool-03')} className="ess-btn-white px-2 py-1 rounded text-[10.5px] font-semibold">
                  Distance (03)
                </button>
                <button type="button" onClick={() => navigate('tool-06')} className="ess-btn-white px-2 py-1 rounded text-[10.5px] font-semibold">
                  Alignment (06)
                </button>
                <button type="button" onClick={handleSendToAutoCad} className="ess-btn-green px-2 py-1 rounded text-[10.5px] font-semibold">
                  Send to AutoCAD
                </button>
                <button type="button" onClick={handleSendToCivil3d} className="ess-btn-purple px-2 py-1 rounded text-[10.5px] font-semibold">
                  Sync Civil 3D COGO
                </button>
                <button type="button" onClick={handleSaveSnapshotToProject} className="ess-btn-white px-2 py-1 rounded text-[10.5px] font-semibold flex items-center gap-1">
                  <FolderKanban className="w-3 h-3" /> Save to Project
                </button>
                <button type="button" onClick={handleAddSummaryReport} className="ess-btn-white px-2 py-1 rounded text-[10.5px] font-semibold">
                  Add to Reports
                </button>
              </div>
            </div>

            {/* Worksheet Tabs & Management Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#26384B]">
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
                          ? 'bg-[#078BEE] text-white border-[#38A5FF]'
                          : s.hiddenState !== 'visible'
                          ? 'bg-[#1D2B3A] text-slate-400 border-[#34495C] italic'
                          : 'bg-[#18283A] text-[#CBD5E1] border-[#2E4255] hover:bg-[#22374D]'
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
                <button type="button" onClick={() => commitWb(ExcelWorksheetService.copySheet(wb, activeSheet.id))} className="ess-btn-white px-2 py-0.5 rounded text-[10px] font-bold">
                  Copy
                </button>
                <button type="button" onClick={() => commitWb(ExcelWorksheetService.moveSheet(wb, activeSheet.id, -1))} className="ess-btn-white px-1.5 py-0.5 rounded text-[10px] font-bold">
                  ◀
                </button>
                <button type="button" onClick={() => commitWb(ExcelWorksheetService.moveSheet(wb, activeSheet.id, 1))} className="ess-btn-white px-1.5 py-0.5 rounded text-[10px] font-bold">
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

            <div className="px-2.5 py-1 rounded bg-[#101C2A] border border-[#283B4E] text-[11px] text-[#9EB2C5] flex flex-wrap items-center justify-between gap-2">
              <span>
                Shortcuts: Ctrl+C Copy · Ctrl+V Paste from Excel · Ctrl+X Cut · Ctrl+Z/Y Undo/Redo · Delete Clear · Type directly or double-click any cell to edit
              </span>
              <span className="font-mono font-semibold text-[#7CC4FA]">
                Grid Rows: {activeSheet.rowCount.toLocaleString()} · Data Rows: {surveyValidation.totalDataRows.toLocaleString()}
              </span>
            </div>
          </div>
        )}

        {/* TAB 2: CONDITIONAL FORMATTING, DATA VALIDATION, TABLES, NAMED RANGES & HYPERLINKS */}
        {studioTab === 'rules' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <div className="ess-panel overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 font-bold">Conditional Formatting Rules ({activeSheet.conditionalFormats.length})</div>
              <div className="p-3 space-y-2 bg-[var(--cad-card)]">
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
                    <input type="color" value={cfColor} onChange={(e) => setCfColor(e.target.value)} className="w-8 h-7 rounded border border-slate-500" />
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
                <div className="max-h-40 overflow-auto divide-y divide-[var(--cad-border)] border border-[var(--cad-border)] rounded">
                  {activeSheet.conditionalFormats.map((r) => (
                    <div key={r.id} className="px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                      <span className="font-mono">
                        <strong>{r.sqref}</strong> · {r.type} {r.formula1 ? `(${r.formula1})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => commitWb(ExcelConditionalFormattingService.removeRule(wb, activeSheet.id, r.id))}
                        className="text-red-400 hover:underline font-bold"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  {activeSheet.conditionalFormats.length === 0 && (
                    <div className="p-3 text-center text-[var(--cad-text-secondary)]">No conditional formatting rules on this sheet yet.</div>
                  )}
                </div>
              </div>
            </div>

            <div className="ess-panel overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 font-bold">Data Validation Rules ({activeSheet.dataValidations.length})</div>
              <div className="p-3 space-y-2 bg-[var(--cad-card)]">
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
                <div className="max-h-40 overflow-auto divide-y divide-[var(--cad-border)] border border-[var(--cad-border)] rounded">
                  {activeSheet.dataValidations.map((dv) => (
                    <div key={dv.id} className="px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                      <span className="font-mono">
                        <strong>{dv.sqref}</strong> · {dv.type}: {dv.formula1}
                      </span>
                      <button
                        type="button"
                        onClick={() => commitWb(ExcelDataValidationService.removeRule(wb, activeSheet.id, dv.id))}
                        className="text-red-400 hover:underline font-bold"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  {activeSheet.dataValidations.length === 0 && (
                    <div className="p-3 text-center text-[var(--cad-text-secondary)]">No data validation rules configured.</div>
                  )}
                </div>
              </div>
            </div>

            <div className="ess-panel overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 font-bold">Named Ranges &amp; Excel Tables</div>
              <div className="p-3 space-y-2 bg-[var(--cad-card)]">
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
                      notify('success', 'Excel Table Created', `Formatted ${ref} as an Excel Table.`);
                    }}
                    className="ess-btn-blue px-3 py-1 rounded font-bold text-[11px]"
                  >
                    + Create Table
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="border border-[var(--cad-border)] rounded p-2 space-y-1 max-h-32 overflow-auto">
                    <div className="font-bold text-[#7CC4FA]">Named Ranges ({wb.namedRanges.length})</div>
                    {wb.namedRanges.map((n) => (
                      <div key={n.id} className="flex justify-between font-mono">
                        <span>{n.name} = {n.sheetName}!{n.ref}</span>
                        <button type="button" onClick={() => commitWb(ExcelNamedRangeService.deleteNamedRange(wb, n.id))} className="text-red-400">×</button>
                      </div>
                    ))}
                  </div>
                  <div className="border border-[var(--cad-border)] rounded p-2 space-y-1 max-h-32 overflow-auto">
                    <div className="font-bold text-[#7CC4FA]">Excel Tables ({activeSheet.tables.length})</div>
                    {activeSheet.tables.map((t) => (
                      <div key={t.id} className="flex justify-between font-mono">
                        <span>{t.name} ({t.ref})</span>
                        <button type="button" onClick={() => commitWb(ExcelTableService.deleteTable(wb, activeSheet.id, t.id))} className="text-red-400">×</button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="ess-panel overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" /> Hyperlinks (Internal &amp; External)
              </div>
              <div className="p-3 space-y-2 bg-[var(--cad-card)]">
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
                <div className="max-h-32 overflow-auto border border-[var(--cad-border)] rounded divide-y divide-[var(--cad-border)] text-[11px]">
                  {activeSheet.hyperlinks.map((h) => (
                    <div key={h.id} className="px-2.5 py-1.5 flex items-center justify-between font-mono">
                      <span>
                        <strong>{h.cellRef}</strong> → {h.target} ({h.isInternal ? 'Internal Sheet' : 'External URL'})
                      </span>
                      <button type="button" onClick={() => commitWb(ExcelHyperlinkService.removeHyperlink(wb, activeSheet.id, h.id))} className="text-red-400 font-bold">
                        Remove
                      </button>
                    </div>
                  ))}
                  {activeSheet.hyperlinks.length === 0 && <div className="p-3 text-center text-[var(--cad-text-secondary)]">No hyperlinks added to this sheet.</div>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: CHARTS & PIVOT SUMMARY */}
        {studioTab === 'charts' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
            <div className="lg:col-span-6 ess-panel overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 font-bold">Charts ({activeSheet.charts.length})</div>
              <div className="p-3 space-y-2.5 bg-[var(--cad-card)]">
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
                      notify('success', 'Chart Added', `Added ${chartType} chart to workbook.`);
                    }}
                    className="ess-btn-green rounded font-bold text-[11px]"
                  >
                    + Add Chart
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input type="text" value={chartCatRange} onChange={(e) => setChartCatRange(e.target.value)} placeholder="Categories A2:A20" className="ess-input font-mono" />
                  <input type="text" value={chartValRange} onChange={(e) => setChartValRange(e.target.value)} placeholder="Values D2:D20" className="ess-input font-mono" />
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
                    <div className="p-6 text-center text-[var(--cad-text-secondary)] border border-dashed border-[var(--cad-border)] rounded">
                      Enter or paste rows in the grid first, then add a chart here.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 ess-panel overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center justify-between">
                <span>Pivot-Ready Grouping &amp; Summary Report</span>
                <span className="text-[10px] text-[var(--cad-text-muted)] font-normal">Formula-driven COUNTIF / SUMIF</span>
              </div>
              <div className="p-3 space-y-2.5 bg-[var(--cad-card)]">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--cad-text-secondary)]">Group By Column</label>
                    <select value={pivotGroupCol} onChange={(e) => setPivotGroupCol(e.target.value)} className="ess-input w-full">
                      {sheetMatrix.headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--cad-text-secondary)]">Summarize Numeric Column</label>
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
                        notify('success', 'Summary Sheet Generated', 'Added Pivot-Ready Summary worksheet using SUMIF/COUNTIF.');
                      }}
                      className="ess-btn-blue w-full py-1.5 rounded font-bold text-[11px]"
                    >
                      Generate Summary Sheet
                    </button>
                  </div>
                </div>

                {pivotSummary ? (
                  <div className="max-h-[280px] overflow-auto border border-[var(--cad-border)] rounded">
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
                        <tr className="bg-amber-950/30 font-extrabold">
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
                  <div className="p-4 text-center text-[var(--cad-text-secondary)]">Enter or paste survey rows to inspect grouped summaries.</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: PRINT, PAGE SETUP & PROTECTION */}
        {studioTab === 'print' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <div className="ess-panel overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 font-bold">Page Setup, Margins, Print Area &amp; Headers</div>
              <div className="p-3 grid grid-cols-2 gap-2.5 bg-[var(--cad-card)]">
                <div>
                  <label className="block font-bold text-[var(--cad-text-secondary)]">Paper Size</label>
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
                  <label className="block font-bold text-[var(--cad-text-secondary)]">Orientation</label>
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
                  <label className="block font-bold text-[var(--cad-text-secondary)]">Print Area (Optional)</label>
                  <input
                    type="text"
                    value={activeSheet.pageSetup.printArea || ''}
                    placeholder="e.g. A1:E40"
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { printArea: e.target.value || undefined }))}
                    className="ess-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[var(--cad-text-secondary)]">Repeat Header Rows</label>
                  <input
                    type="text"
                    value={activeSheet.pageSetup.printTitleRows || ''}
                    placeholder="1:1"
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { printTitleRows: e.target.value || undefined }))}
                    className="ess-input w-full font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-[var(--cad-text-secondary)]">Header Text</label>
                  <input
                    type="text"
                    value={activeSheet.pageSetup.headerText}
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { headerText: e.target.value }))}
                    className="ess-input w-full font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-[var(--cad-text-secondary)]">Footer Text</label>
                  <input
                    type="text"
                    value={activeSheet.pageSetup.footerText}
                    onChange={(e) => commitWb(ExcelPrintService.updatePageSetup(wb, activeSheet.id, { footerText: e.target.value }))}
                    className="ess-input w-full font-mono"
                  />
                </div>
                <div className="col-span-2 flex justify-end gap-2">
                  <button type="button" onClick={handleExportPdf} className="ess-btn-green px-3 py-1.5 rounded font-bold flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" /> Export PDF Report
                  </button>
                  <button type="button" onClick={() => window.print()} className="ess-btn-blue px-3 py-1.5 rounded font-bold flex items-center gap-1.5">
                    <Printer className="w-3.5 h-3.5" /> Print Preview
                  </button>
                </div>
              </div>
            </div>

            <div className="ess-panel overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" /> Worksheet &amp; Workbook Protection
              </div>
              <div className="p-3 space-y-2.5 bg-[var(--cad-card)]">
                <div className="p-2.5 rounded bg-amber-950/40 border border-amber-500/40 text-amber-200 text-[11px] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Protection Scope:</strong> Locks cells against accidental UI editing in Excel; not cryptographic encryption.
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
                  Lock Workbook Structure
                </label>

                <div className="pt-3 border-t border-[var(--cad-border)] space-y-2">
                  <div className="font-bold text-[#7CC4FA]">Large Dataset Export &amp; Auto-Split Guard</div>
                  <p className="text-[11px] text-[var(--cad-text-secondary)]">
                    Preserves every row without truncation by automatically splitting large workbooks across multiple sheets or files.
                  </p>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="block text-[10px] font-bold text-[var(--cad-text-secondary)]">Rows Per Sheet Split Threshold</label>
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
          </div>
        )}

        {/* TAB 5: 11 TEMPLATES */}
        {studioTab === 'templates' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {ENGINEERING_EXCEL_TEMPLATES.map((tpl) => (
              <div key={tpl.id} className="ess-panel p-3 bg-[var(--cad-card)] flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono font-extrabold text-[#38A5FF]">Template #{String(tpl.number).padStart(2, '0')}</span>
                    <span className="text-[10px] font-semibold text-[var(--cad-text-secondary)]">{tpl.category} · {tpl.toolRef}</span>
                  </div>
                  <div className="font-extrabold text-[var(--cad-text)] text-xs">{tpl.name}</div>
                  <p className="text-[11px] text-[var(--cad-text-secondary)] mt-1">{tpl.description}</p>
                  <div className="text-[10px] font-mono text-emerald-400 mt-1.5">
                    Includes: {tpl.featuresIncluded.join(' · ')}
                  </div>
                </div>
                <div className="flex gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const opened = ExcelIntegrationManager.openTemplate(tpl.id);
                      setStudioTab('grid');
                      notify('success', 'Template Loaded', `Opened "${opened.fileName}" in Data Sheet.`);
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
      </div>
    </div>
  );
};
