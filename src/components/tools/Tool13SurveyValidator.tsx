import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  Plug,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sliders,
  Upload,
  XCircle,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { AutoLispIntegrationManager } from '../../services/autolisp/AutoLispIntegrationManager';
import { LandXMLImportService } from '../../services/autodesk/CentralImportExportService';
import { ExcelIntegrationManager } from '../../services/excel';
import { parseExcelOrCsvFile } from '../../services/excelService';
import { processInChunks } from '../../services/progressUtils';
import {
  autoGuessValidatorMapping,
  buildRawRecordsFromTable,
  CorrectionHistoryEntry,
  createSampleValidationDataset,
  DEFAULT_VALIDATION_CONFIG,
  exportCleanSurveyData,
  exportTextValidationReport,
  exportValidationExcelReport,
  parseDelimitedSurveyText,
  runSurveyValidation,
  ValidatedRecordResult,
  ValidationConfig,
  ValidationErrorCategory,
  ValidationSeverity,
  VALIDATOR_FIELD_LABELS,
  ValidatorColumnMapping,
  ValidatorFieldKey,
  ValidatorRawRecord,
} from '../../services/surveyValidatorService';
import { CadEntity } from '../../types/survey';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

type ValidatorTab = 'results' | 'mapping' | 'history' | 'export';

export const Tool13SurveyValidator: React.FC = () => {
  const {
    activeProject,
    drawing,
    civil3dDoc,
    autodeskStatus,
    executeSafeDrawingModification,
    upsertCivil3dCogoPoints,
    setValidatedDataset,
    registerProjectFile,
    addReport,
    navigate,
    notify,
    requestConfirm,
    startOperation,
    updateOperation,
    finishOperation,
  } = useSuite();

  const excelCsvInputRef = useRef<HTMLInputElement | null>(null);
  const txtInputRef = useRef<HTMLInputElement | null>(null);
  const xmlInputRef = useRef<HTMLInputElement | null>(null);

  const [initialSample] = useState(() => createSampleValidationDataset());
  const [sourceFileName, setSourceFileName] = useState<string>(initialSample.fileName);
  const [sourceOrigin, setSourceOrigin] = useState<'File' | 'AutoCAD' | 'Civil 3D' | 'LandXML'>('File');
  const [rawHeaders, setRawHeaders] = useState<string[]>(initialSample.headers);
  const [rawRows, setRawRows] = useState<Record<string, string>[]>(initialSample.rows);
  const [mapping, setMapping] = useState<ValidatorColumnMapping>(() => autoGuessValidatorMapping(initialSample.headers));
  const [txtDelimiter, setTxtDelimiter] = useState<',' | '\t' | ';' | '|' | ' '>('\t');

  const [config, setConfig] = useState<ValidationConfig>(() => ({
    ...DEFAULT_VALIDATION_CONFIG,
    crsLabel: `${activeProject.crs} (${activeProject.epsgCode})`,
    utmZone: activeProject.utmZone,
    hemisphere: activeProject.hemisphere,
    linearUnits: activeProject.linearUnits,
  }));

  const [records, setRecords] = useState<ValidatorRawRecord[]>(() =>
    buildRawRecordsFromTable(initialSample.rows, autoGuessValidatorMapping(initialSample.headers))
  );
  const [correctionHistory, setCorrectionHistory] = useState<CorrectionHistoryEntry[]>([]);
  const [revalidateTick, setRevalidateTick] = useState(0);

  // Table & filter state
  const [activeTab, setActiveTab] = useState<ValidatorTab>('results');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ValidationSeverity>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ValidationErrorCategory>('All');
  const [sortField, setSortField] = useState<'rowIndex' | 'pointId' | 'status' | 'easting' | 'elevation'>('rowIndex');
  const [sortAsc, setSortAsc] = useState(true);
  const [showOriginalValues, setShowOriginalValues] = useState(false);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());

  // Correction editor drawer state
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editField, setEditField] = useState<keyof ValidatorRawRecord['current']>('easting');
  const [editValue, setEditValue] = useState('');
  const [editReason, setEditReason] = useState('Field verification / transcription fix');
  const [changedBy, setChangedBy] = useState(activeProject.surveyEngineer || 'Survey Engineer');

  const { results, summary } = useMemo(() => {
    void revalidateTick;
    return runSurveyValidation(records, mapping, config, `${activeProject.crs} (${activeProject.epsgCode})`);
  }, [activeProject.crs, activeProject.epsgCode, config, mapping, records, revalidateTick]);

  useEffect(() => {
    AutoLispIntegrationManager.setToolContext('tool-13', {
      validatorCorrections: results
        .filter((r) => r.status === 'Valid' && r.parsedEasting !== null && r.parsedNorthing !== null)
        .slice(0, 60)
        .map((r) => ({
          rowIndex: r.rowIndex,
          pointId: r.current.pointId || `PT_${r.rowIndex}`,
          easting: r.parsedEasting!,
          northing: r.parsedNorthing!,
          elevation: r.parsedElevation ?? 0,
          reason: r.isModified ? 'Corrected & Validated' : 'Validated',
        })),
    });
  }, [results]);

  const activeCategories = useMemo(() => {
    const set = new Set<ValidationErrorCategory>();
    results.forEach((r) => r.issues.forEach((i) => set.add(i.category)));
    return Array.from(set);
  }, [results]);

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = results.filter((r) => {
      const matchStatus = statusFilter === 'All' || r.status === statusFilter;
      const matchCat = categoryFilter === 'All' || r.issues.some((i) => i.category === categoryFilter);
      const matchQ =
        !q ||
        r.current.pointId.toLowerCase().includes(q) ||
        r.current.easting.toLowerCase().includes(q) ||
        r.current.northing.toLowerCase().includes(q) ||
        r.current.description.toLowerCase().includes(q) ||
        r.summaryMessage.toLowerCase().includes(q);
      return matchStatus && matchCat && matchQ;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'rowIndex') cmp = a.rowIndex - b.rowIndex;
      else if (sortField === 'pointId') cmp = a.current.pointId.localeCompare(b.current.pointId);
      else if (sortField === 'status') cmp = a.status.localeCompare(b.status);
      else if (sortField === 'easting') cmp = (a.parsedEasting ?? -1) - (b.parsedEasting ?? -1);
      else if (sortField === 'elevation') cmp = (a.parsedElevation ?? -1) - (b.parsedElevation ?? -1);
      return sortAsc ? cmp : -cmp;
    });
  }, [categoryFilter, results, searchQuery, sortAsc, sortField, statusFilter]);

  const selectedDetailRow = useMemo(
    () => results.find((r) => r.rowId === editingRowId) || null,
    [editingRowId, results]
  );

  const loadParsedTable = (
    fileName: string,
    headers: string[],
    rows: Record<string, string>[],
    origin: 'File' | 'AutoCAD' | 'Civil 3D' | 'LandXML'
  ) => {
    const guessed = autoGuessValidatorMapping(headers);
    setSourceFileName(fileName);
    setSourceOrigin(origin);
    setRawHeaders(headers);
    setRawRows(rows);
    setMapping(guessed);
    setRecords(buildRawRecordsFromTable(rows, guessed));
    setCorrectionHistory([]);
    setSelectedRowIds(new Set());
    setEditingRowId(null);
    setRevalidateTick((t) => t + 1);
    AutodeskIntegrationManager.logging.record(
      'INFO',
      origin === 'AutoCAD' ? 'AUTOCAD' : origin === 'Civil 3D' ? 'CIVIL3D' : 'IMPORT_EXPORT',
      'Tool 13',
      `Loaded ${rows.length} survey rows from "${fileName}" (${origin}).`
    );
  };

  const handleImportExcelOrCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const signal = startOperation({
      title: `Tool 13 — Importing Survey Dataset (${file.name})`,
      stage: 'Reading Survey File',
      cancellable: true,
    });
    try {
      const wb = await parseExcelOrCsvFile(file, {
        signal,
        onProgress: (pct, detail, metrics) => {
          updateOperation({
            pct: Math.round(pct * 0.65),
            stage: metrics?.stage || detail,
            processedRecords: metrics?.processed ?? 0,
            totalRecords: metrics?.total ?? 0,
          });
        },
      });
      const sheet = wb.sheets[wb.sheetNames[0]];
      const stringRows = await processInChunks(
        sheet.rows,
        {
          chunkSize: 3000,
          stageLabel: 'Preparing QC Records',
          signal,
          onProgress: (pct, _msg, metrics) => {
            updateOperation({
              pct: 65 + Math.round(pct * 0.35),
              stage: metrics?.stage || 'Preparing QC Records',
              processedRecords: metrics?.processed ?? sheet.rows.length,
              totalRecords: metrics?.total ?? sheet.rows.length,
            });
          },
        },
        (r) => {
          const obj: Record<string, string> = {};
          for (let hIdx = 0; hIdx < sheet.headers.length; hIdx++) {
            const h = sheet.headers[hIdx];
            obj[h] = r[h] !== undefined && r[h] !== null ? String(r[h]) : '';
          }
          return obj;
        }
      );
      loadParsedTable(wb.fileName, sheet.headers, stringRows, 'File');
      notify('success', 'Dataset Loaded', `Imported ${stringRows.length.toLocaleString()} rows from "${wb.fileName}".`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        notify('warning', 'Import Cancelled', `Cancelled survey import from "${file.name}".`);
      } else {
        notify('error', 'Import Failed', err instanceof Error ? err.message : 'Unable to parse file.');
      }
    } finally {
      finishOperation();
    }
  };

  const handleImportTxt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseDelimitedSurveyText(text, txtDelimiter);
      if (parsed.headers.length === 0) {
        notify('error', 'Empty TXT File', 'No header row found in delimited text file.');
        return;
      }
      loadParsedTable(file.name, parsed.headers, parsed.rows, 'File');
      notify('success', 'TXT Loaded', `Parsed ${parsed.rows.length} rows from "${file.name}".`);
    } catch (err) {
      notify('error', 'TXT Import Error', err instanceof Error ? err.message : 'Failed to read TXT file.');
    }
  };

  const handleImportLandXml = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const xml = await file.text();
      const imported = LandXMLImportService.parseLandXmlText(xml);
      const headers = ['PointNo', 'PointID', 'Easting', 'Northing', 'Elevation', 'Description'];
      const rows = imported.cogoPoints.map((c) => ({
        PointNo: String(c.pointNumber),
        PointID: c.name,
        Easting: String(c.easting),
        Northing: String(c.northing),
        Elevation: String(c.elevation),
        Description: c.rawDescription || 'LandXML Point',
      }));
      loadParsedTable(file.name, headers, rows, 'LandXML');
      notify('success', 'LandXML Loaded', `Imported ${rows.length} COGO points from "${file.name}".`);
    } catch (err) {
      notify('error', 'LandXML Error', err instanceof Error ? err.message : 'Invalid LandXML 1.2 file.');
    }
  };

  const handleImportFromAutoCAD = () => {
    if (!autodeskStatus.autocadConnected) {
      notify('error', 'AutoCAD Disconnected', 'Connect AutoCAD in Central Autodesk Status before importing CAD coordinates.');
      return;
    }
    const extracted = AutodeskIntegrationManager.autocad.extraction.extractEntityCoordinates(drawing.entities);
    const headers = ['PointNo', 'PointID', 'Easting', 'Northing', 'Elevation', 'Layer', 'Description'];
    const rows = extracted.map((pt, idx) => ({
      PointNo: String(idx + 1),
      PointID: pt.label || `${pt.handle}_${idx + 1}`,
      Easting: String(pt.x),
      Northing: String(pt.y),
      Elevation: String(pt.z ?? ''),
      Layer: pt.layer,
      Description: `${pt.entityType} (${pt.handle})`,
    }));
    loadParsedTable(drawing.fileName, headers, rows, 'AutoCAD');
    notify('success', 'Imported AutoCAD Coordinates', `Extracted ${rows.length} CAD points/vertices (read-only audit; drawing untouched).`);
  };

  const handleImportFromCivil3D = () => {
    if (!autodeskStatus.civil3dConnected) {
      notify('error', 'Civil 3D Disconnected', 'Connect Civil 3D in Central Autodesk Status before importing COGO points.');
      return;
    }
    const pts = AutodeskIntegrationManager.civil3d.points.listCogoPoints(civil3dDoc);
    const headers = ['PointNo', 'PointID', 'Easting', 'Northing', 'Elevation', 'Code', 'PointGroup', 'Description'];
    const rows = pts.map((c) => ({
      PointNo: String(c.pointNumber),
      PointID: c.name,
      Easting: String(c.easting),
      Northing: String(c.northing),
      Elevation: String(c.elevation),
      Code: c.rawDescription,
      PointGroup: c.pointGroup,
      Description: c.rawDescription,
    }));
    loadParsedTable('Civil3D_COGO_Store.dwg', headers, rows, 'Civil 3D');
    notify('success', 'Imported Civil 3D COGO Points', `Loaded ${rows.length} COGO points for QC validation (read-only).`);
  };

  const handleApplyMapping = (nextMap: ValidatorColumnMapping) => {
    setMapping(nextMap);
    const read = (raw: Record<string, string>, colName: string) =>
      colName && raw[colName] !== undefined ? String(raw[colName]).trim() : '';

    setRecords(
      rawRows.map((raw, idx) => {
        const mapped = {
          pointNumber: read(raw, nextMap.pointNumber),
          pointId: read(raw, nextMap.pointId),
          pointName: read(raw, nextMap.pointName),
          easting: read(raw, nextMap.easting),
          northing: read(raw, nextMap.northing),
          elevation: read(raw, nextMap.elevation),
          description: read(raw, nextMap.description),
          code: read(raw, nextMap.code),
          layer: read(raw, nextMap.layer),
          pointGroup: read(raw, nextMap.pointGroup),
          station: read(raw, nextMap.station),
          offset: read(raw, nextMap.offset),
          chainage: read(raw, nextMap.chainage),
        };
        return {
          rowId: `val-row-${idx + 1}`,
          rowIndex: idx + 1,
          rawValues: { ...raw },
          original: mapped,
          current: { ...mapped },
        };
      })
    );
    setCorrectionHistory([]);
    setRevalidateTick((t) => t + 1);
  };

  const handleApplyCorrection = () => {
    if (!selectedDetailRow) return;
    if (!editReason.trim()) {
      notify('error', 'Reason Required', 'Provide a brief correction reason for the engineering audit trail.');
      return;
    }

    const prevVal = selectedDetailRow.current[editField];
    const nextVal = editValue.trim();
    if (prevVal === nextVal) {
      notify('info', 'No Change', 'Value matches existing field value.');
      return;
    }

    const logEntry: CorrectionHistoryEntry = {
      id: `corr-${Date.now()}`,
      rowId: selectedDetailRow.rowId,
      rowIndex: selectedDetailRow.rowIndex,
      pointId: selectedDetailRow.current.pointId || `Row ${selectedDetailRow.rowIndex}`,
      field: editField,
      originalValue: selectedDetailRow.original[editField],
      correctedValue: nextVal,
      reason: editReason.trim(),
      changedBy: changedBy.trim() || 'Survey Engineer',
      timestamp: new Date().toLocaleString(),
    };

    setRecords((prev) =>
      prev.map((r) =>
        r.rowId === selectedDetailRow.rowId
          ? { ...r, current: { ...r.current, [editField]: nextVal } }
          : r
      )
    );
    setCorrectionHistory((prev) => [logEntry, ...prev]);
    setRevalidateTick((t) => t + 1);
    notify('success', 'Correction Logged & Revalidated', `Updated ${editField} on ${logEntry.pointId}. Original value preserved.`);
  };

  const handleRestoreOriginalRow = (rowId: string) => {
    setRecords((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, current: { ...r.original } } : r))
    );
    setRevalidateTick((t) => t + 1);
    notify('info', 'Original Restored', 'Restored record to original imported values.');
  };

  const handlePublishToTools = () => {
    const clean = results.filter((r) => r.status === 'Valid');
    if (clean.length === 0) {
      notify('error', 'No Valid Records', 'Resolve errors before publishing clean validated survey data to Tools 01–12.');
      return;
    }
    setValidatedDataset({
      sourceFileName,
      surveyType: config.surveyType,
      crsLabel: config.crsLabel,
      validatedAt: summary.timestamp,
      validRecords: clean,
    });
    notify('success', 'Published Validated Dataset', `${clean.length} clean records ready for Tools 01–11 via Active Project Bar.`);
  };

  const handleTransferCleanToAutoCAD = () => {
    const clean = results.filter((r) => r.status === 'Valid' && r.parsedEasting !== null && r.parsedNorthing !== null);
    if (clean.length === 0) {
      notify('error', 'No Clean Points', 'No valid coordinates ready for CAD transfer.');
      return;
    }
    const entities: CadEntity[] = clean.map((r, i) => ({
      id: `val-cad-${Date.now()}-${i}`,
      handle: (9000 + i).toString(16).toUpperCase(),
      type: 'POINT',
      layer: r.current.layer || 'VALIDATED_SURVEY',
      color: 'Green',
      x: r.parsedEasting!,
      y: r.parsedNorthing!,
      z: r.parsedElevation ?? 0,
      text: r.current.pointId || `V${i + 1}`,
    }));
    executeSafeDrawingModification(
      {
        operationName: 'Transfer Validated Survey Points to AutoCAD',
        toolSource: 'Tool 13 — Survey Data Validator',
        affectedObjectCount: entities.length,
        targetLayers: Array.from(new Set(entities.map((e) => e.layer))),
        details: [
          `Source: ${sourceFileName}`,
          `Excluded Error/Warning rows: ${results.length - clean.length}`,
          `CRS: ${config.crsLabel}`,
        ],
        overwriteRisk: false,
      },
      entities,
      'tool13-validated',
      (tx) => {
        notify('success', 'Transferred to AutoCAD', `Transaction ${tx.transactionId}: Added ${entities.length} validated POINT entities.`);
      }
    );
  };

  const handleTransferCleanToCivil3D = () => {
    const clean = results.filter((r) => r.status === 'Valid' && r.parsedEasting !== null && r.parsedNorthing !== null);
    if (clean.length === 0) {
      notify('error', 'No Clean Points', 'No valid records available for Civil 3D COGO transfer.');
      return;
    }
    requestConfirm({
      title: 'Transfer Clean Survey Data to Civil 3D COGO Points?',
      message: `Upsert ${clean.length} validated point(s) from "${sourceFileName}" into Civil 3D Document Store (${config.crsLabel})? Unvalidated/Error records (${summary.errorRecords}) will NOT be transferred.`,
      confirmLabel: `Transfer ${clean.length} COGO Points`,
      variant: 'primary',
      onConfirm: () => {
        const res = upsertCivil3dCogoPoints(
          clean.map((r, idx) => ({
            pointNumber: r.parsedPointNumber ?? 500 + idx + 1,
            name: r.current.pointId || `VAL-${idx + 1}`,
            easting: r.parsedEasting!,
            northing: r.parsedNorthing!,
            elevation: r.parsedElevation ?? 0,
            rawDescription: r.current.code || r.current.description || 'VALIDATED',
            pointGroup: r.current.pointGroup || 'Validated_QC',
          }))
        );
        notify('success', 'Civil 3D COGO Updated', `Added ${res.added}, updated ${res.updated} validated COGO point(s).`);
      },
    });
  };

  const handleSort = (field: typeof sortField) => {
    if (sortField === field) setSortAsc((s) => !s);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const toggleSelectRow = (rowId: string) => {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  const revalidateSelectedOnly = () => {
    if (selectedRowIds.size === 0) {
      notify('info', 'Select Rows', 'Select one or more rows in the table to revalidate.');
      return;
    }
    setRevalidateTick((t) => t + 1);
    notify('success', 'Selected Records Revalidated', `Re-checked ${selectedRowIds.size} selected record(s) at ${new Date().toLocaleTimeString()}.`);
  };

  const handleOpenInExcelStudio = () => {
    ExcelIntegrationManager.openFromToolPayload({
      title: `Tool 13 — Validation Results (${sourceFileName})`,
      fileName: `${sourceFileName.replace(/\.[^.]+$/, '')}_Validated_QC.xlsx`,
      sourceTool: 'Tool 13 (Survey Data Validator)',
      sheetName: 'Validation_Results',
      headers: ['Row #', 'Point ID', 'Easting (X)', 'Northing (Y)', 'Elevation (Z)', 'Code', 'Status', 'Validation Summary'],
      rows: results.map((r) => [
        r.rowIndex,
        r.current.pointId,
        r.parsedEasting ?? r.current.easting,
        r.parsedNorthing ?? r.current.northing,
        r.parsedElevation ?? r.current.elevation,
        r.current.code,
        r.status,
        r.summaryMessage,
      ]),
      groupByColumn: 'Status',
      numericColumn: 'Elevation (Z)',
    });
    navigate('excel-workspace');
    notify('success', 'Opened in Excel Studio', `Loaded ${results.length} validation rows with Status breakdown into Central Excel Engine.`);
  };

  return (
    <div className="flex flex-col h-full gap-2 overflow-hidden">
      <ToolHeaderBanner toolId="tool-13" />
      <ActiveProjectBar
        toolNumber="13"
        suggestedInputSubfolder="01_Input/CSV"
        suggestedOutputSubfolder="04_Reports/Validation"
        onOpenInExcel={handleOpenInExcelStudio}
        onApplyProjectContext={(proj) => {
          setConfig((prev) => ({
            ...prev,
            crsMode: 'WGS84 UTM',
            crsLabel: `${proj.crs} (${proj.epsgCode})`,
            utmZone: proj.utmZone,
            hemisphere: proj.hemisphere,
            linearUnits: proj.linearUnits,
          }));
          notify('info', 'Project CRS Applied', `Validation CRS updated to ${proj.crs} (${proj.epsgCode}).`);
        }}
      />

      <input ref={excelCsvInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleImportExcelOrCsv} className="hidden" />
      <input ref={txtInputRef} type="file" accept=".txt,.csv" onChange={handleImportTxt} className="hidden" />
      <input ref={xmlInputRef} type="file" accept=".xml,.landxml" onChange={handleImportLandXml} className="hidden" />

      {/* Sub-navigation & Import bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0c2d62] border border-blue-400/30 rounded-lg p-1.5 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['results', `Validation Results (${results.length})`],
              ['mapping', 'Column Mapping & Rules'],
              ['history', `Correction History (${correctionHistory.length})`],
              ['export', 'Export & AutoCAD/Civil 3D'],
            ] as Array<[ValidatorTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`px-3 py-1 rounded text-xs font-bold transition-colors ${
                activeTab === key ? 'bg-[#d97706] text-white shadow' : 'text-sky-100 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => excelCsvInputRef.current?.click()} className="ess-btn-blue px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1">
            <Upload className="w-3 h-3" /> XLSX / CSV
          </button>
          <button type="button" onClick={() => txtInputRef.current?.click()} className="ess-btn-blue px-2.5 py-1 rounded text-[11px] font-bold">
            TXT
          </button>
          <button type="button" onClick={() => xmlInputRef.current?.click()} className="ess-btn-blue px-2.5 py-1 rounded text-[11px] font-bold">
            LandXML
          </button>
          <button type="button" onClick={handleImportFromAutoCAD} className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-bold">
            From AutoCAD
          </button>
          <button type="button" onClick={handleImportFromCivil3D} className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-bold">
            From Civil 3D
          </button>
          <button
            type="button"
            onClick={() => {
              const s = createSampleValidationDataset();
              loadParsedTable(s.fileName, s.headers, s.rows, 'File');
              notify('info', 'Sample Field Survey Loaded', 'Loaded sample dataset containing deliberate survey QC errors.');
            }}
            className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <Database className="w-3 h-3 text-amber-700" /> Sample Test Data
          </button>
        </div>
      </div>

      {/* CRS Conflict Warning Banner */}
      {summary.crsConflictWarning && (
        <div className="px-3 py-1.5 rounded bg-amber-50 border border-amber-400 text-amber-950 text-[11px] flex items-center gap-2 shrink-0">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <span className="font-bold">{summary.crsConflictWarning}</span>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 text-xs">
        {activeTab === 'results' && (
          <div className="space-y-2.5">
            {/* Validation Dashboard KPIs */}
            <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-1.5">
              {[
                { label: 'Total', val: summary.totalRecords, cls: 'bg-white border-blue-200 text-blue-950' },
                { label: 'Valid', val: summary.validRecords, cls: 'bg-emerald-50 border-emerald-300 text-emerald-800' },
                { label: 'Warning', val: summary.warningRecords, cls: 'bg-amber-50 border-amber-300 text-amber-900' },
                { label: 'Invalid/Err', val: summary.errorRecords, cls: 'bg-red-50 border-red-300 text-red-800' },
                { label: 'Dup IDs', val: summary.duplicateIds, cls: 'bg-white border-slate-200 text-slate-800' },
                { label: 'Dup Coords', val: summary.duplicateCoords, cls: 'bg-white border-slate-200 text-slate-800' },
                { label: 'Missing XY', val: summary.missingCoords, cls: 'bg-white border-slate-200 text-slate-800' },
                { label: 'Elev Issues', val: summary.invalidElevations, cls: 'bg-white border-slate-200 text-slate-800' },
                { label: 'Total Issues', val: summary.totalIssues, cls: 'bg-white border-slate-200 text-red-700' },
              ].map((k) => (
                <div key={k.label} className={`rounded-lg border p-2 ${k.cls}`}>
                  <div className="text-[10px] font-bold opacity-75 truncate">{k.label}</div>
                  <div className="text-lg font-extrabold font-mono tabular-nums leading-tight">{k.val}</div>
                </div>
              ))}
            </div>

            {/* Filter & Action Toolbar */}
            <div className="ess-panel p-2.5 bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Point ID, coord, error..."
                  className="ess-input py-1 w-48"
                />
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'All' | ValidationSeverity)} className="ess-input py-1">
                  <option value="All">All Status</option>
                  <option value="Valid">Valid (Green)</option>
                  <option value="Warning">Warning (Yellow)</option>
                  <option value="Error">Error (Red)</option>
                </select>
                <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value as 'All' | ValidationErrorCategory)} className="ess-input py-1">
                  <option value="All">All Error Types</option>
                  {activeCategories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-100 border border-slate-300 font-semibold cursor-pointer">
                  <input type="checkbox" checked={showOriginalValues} onChange={(e) => setShowOriginalValues(e.target.checked)} />
                  Show Original Unedited Values
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={revalidateSelectedOnly} className="ess-btn-white px-2.5 py-1 rounded font-bold">
                  Revalidate Selected ({selectedRowIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRevalidateTick((t) => t + 1);
                    notify('info', 'Revalidated All', `Audited ${records.length} records in ${summary.durationMs} ms.`);
                  }}
                  className="ess-btn-blue px-2.5 py-1 rounded font-bold flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Revalidate All
                </button>
                <button type="button" onClick={handlePublishToTools} className="ess-btn-green px-3 py-1 rounded font-bold flex items-center gap-1">
                  <Send className="w-3 h-3" /> Use Clean Data in Tools 01–12 ({summary.validRecords})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
              {/* Validation Table */}
              <div className={`${selectedDetailRow ? 'lg:col-span-8' : 'lg:col-span-12'} ess-panel overflow-hidden bg-white`}>
                <div className="ess-panel-header px-3 py-1.5 font-bold flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span>
                    Source: {sourceFileName} ({sourceOrigin}) · {config.surveyType} · Last Audited: {summary.timestamp} ({summary.durationMs} ms)
                  </span>
                  <span className="font-mono">Showing {filteredResults.length} / {results.length}</span>
                </div>
                <div className="overflow-x-auto max-h-[360px]">
                  <table className="ess-table w-full text-left">
                    <thead>
                      <tr>
                        <th className="w-7">
                          <input
                            type="checkbox"
                            checked={filteredResults.length > 0 && filteredResults.every((r) => selectedRowIds.has(r.rowId))}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedRowIds(new Set(filteredResults.map((r) => r.rowId)));
                              else setSelectedRowIds(new Set());
                            }}
                          />
                        </th>
                        <th>
                          <button type="button" onClick={() => handleSort('rowIndex')} className="inline-flex items-center gap-1 font-bold">
                            # <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th>
                          <button type="button" onClick={() => handleSort('pointId')} className="inline-flex items-center gap-1 font-bold">
                            Point ID <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th>
                          <button type="button" onClick={() => handleSort('easting')} className="inline-flex items-center gap-1 font-bold">
                            Easting <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th>Northing</th>
                        <th>
                          <button type="button" onClick={() => handleSort('elevation')} className="inline-flex items-center gap-1 font-bold">
                            Elevation <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th>
                          <button type="button" onClick={() => handleSort('status')} className="inline-flex items-center gap-1 font-bold">
                            Status <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th>Validation Message</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredResults.map((r) => {
                        const vals = showOriginalValues ? r.original : r.current;
                        const rowBg =
                          r.status === 'Error'
                            ? 'bg-red-50/70'
                            : r.status === 'Warning'
                            ? 'bg-amber-50/70'
                            : 'bg-emerald-50/25';
                        return (
                          <tr key={r.rowId} className={rowBg}>
                            <td>
                              <input
                                type="checkbox"
                                checked={selectedRowIds.has(r.rowId)}
                                onChange={() => toggleSelectRow(r.rowId)}
                              />
                            </td>
                            <td className="font-mono text-[10px]">{r.rowIndex}</td>
                            <td className="font-mono font-bold text-blue-950">
                              {vals.pointId || <span className="text-red-600 italic">(missing)</span>}
                              {r.isModified && <span className="ml-1 text-[9px] text-blue-700 font-sans">[Edited]</span>}
                            </td>
                            <td className="font-mono">{vals.easting || <span className="text-red-500">-</span>}</td>
                            <td className="font-mono">{vals.northing || <span className="text-red-500">-</span>}</td>
                            <td className="font-mono">{vals.elevation || <span className="text-amber-700">-</span>}</td>
                            <td>
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold text-[10px] ${
                                  r.status === 'Valid'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : r.status === 'Warning'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {r.status === 'Valid' ? (
                                  <CheckCircle2 className="w-3 h-3" />
                                ) : r.status === 'Warning' ? (
                                  <AlertTriangle className="w-3 h-3" />
                                ) : (
                                  <XCircle className="w-3 h-3" />
                                )}
                                {r.status}
                              </span>
                            </td>
                            <td className="text-[11px] max-w-[300px] truncate" title={r.summaryMessage}>
                              {r.summaryMessage}
                            </td>
                            <td className="text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRowId(r.rowId);
                                  setEditField('easting');
                                  setEditValue(r.current.easting);
                                }}
                                className="ess-btn-blue px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1"
                              >
                                <Edit3 className="w-3 h-3" /> Inspect / Edit
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Correction Workspace Drawer */}
              {selectedDetailRow && (
                <div className="lg:col-span-4 ess-panel overflow-hidden bg-white flex flex-col">
                  <div className="ess-panel-header px-3 py-2 font-bold flex items-center justify-between">
                    <span>Correction Workspace — Row #{selectedDetailRow.rowIndex}</span>
                    <button type="button" onClick={() => setEditingRowId(null)} className="text-sky-200 hover:text-white text-[10px]">
                      Close
                    </button>
                  </div>
                  <div className="p-3 space-y-2.5 overflow-y-auto max-h-[360px]">
                    <div className="p-2 rounded bg-slate-50 border border-slate-200 space-y-1">
                      <div className="font-bold text-blue-950">Detected Issues ({selectedDetailRow.issues.length})</div>
                      {selectedDetailRow.issues.length === 0 ? (
                        <div className="text-emerald-700 font-semibold">All validation checks passed.</div>
                      ) : (
                        selectedDetailRow.issues.map((iss, i) => (
                          <div key={i} className={`text-[11px] ${iss.severity === 'Error' ? 'text-red-700' : 'text-amber-800'}`}>
                            • [{iss.category}] {iss.message}
                          </div>
                        ))
                      )}
                    </div>

                    <div className="p-2 rounded bg-[#edf4fc] border border-blue-200 text-[11px] space-y-1 font-mono">
                      <div className="font-sans font-bold text-blue-950">Original Imported Values (Immutable)</div>
                      <div>ID: {selectedDetailRow.original.pointId || '-'} | Pt#: {selectedDetailRow.original.pointNumber || '-'}</div>
                      <div>E: {selectedDetailRow.original.easting || '-'} | N: {selectedDetailRow.original.northing || '-'}</div>
                      <div>Z: {selectedDetailRow.original.elevation || '-'} | Code: {selectedDetailRow.original.code || '-'}</div>
                    </div>

                    <div className="space-y-2 pt-1 border-t border-slate-200">
                      <div className="font-bold text-slate-800">Edit Correctable Field (Tracked Audit)</div>
                      <select
                        value={editField}
                        onChange={(e) => {
                          const f = e.target.value as keyof ValidatorRawRecord['current'];
                          setEditField(f);
                          setEditValue(selectedDetailRow.current[f]);
                        }}
                        className="ess-input w-full"
                      >
                        {VALIDATOR_FIELD_LABELS.map((f) => (
                          <option key={f.key} value={f.key}>{f.label}</option>
                        ))}
                      </select>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Corrected Value</label>
                        <input type="text" value={editValue} onChange={(e) => setEditValue(e.target.value)} className="ess-input w-full font-mono" />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Correction Reason *</label>
                        <input type="text" value={editReason} onChange={(e) => setEditReason(e.target.value)} className="ess-input w-full" />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">Changed By</label>
                        <input type="text" value={changedBy} onChange={(e) => setChangedBy(e.target.value)} className="ess-input w-full" />
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={handleApplyCorrection} className="ess-btn-green flex-1 py-1.5 rounded font-bold">
                          Apply &amp; Revalidate
                        </button>
                        {selectedDetailRow.isModified && (
                          <button type="button" onClick={() => handleRestoreOriginalRow(selectedDetailRow.rowId)} className="ess-btn-white px-2.5 py-1.5 rounded font-bold flex items-center gap-1">
                            <RotateCcw className="w-3 h-3" /> Revert
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'mapping' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Column Mapping */}
            <div className="lg:col-span-6 ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-4 py-2 font-bold flex items-center justify-between">
                <span>1. Configurable Source Column Mapping</span>
                <button
                  type="button"
                  onClick={() => handleApplyMapping(autoGuessValidatorMapping(rawHeaders))}
                  className="ess-btn-white px-2.5 py-0.5 rounded text-[10px] font-bold text-blue-900"
                >
                  Auto-Detect Columns
                </button>
              </div>
              <div className="p-3.5 space-y-2.5">
                {summary.mappingErrors.length > 0 && (
                  <div className="p-2 rounded bg-red-50 border border-red-300 text-red-800 font-semibold">
                    {summary.mappingErrors.join(' ')}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {VALIDATOR_FIELD_LABELS.map((fld) => (
                    <div key={fld.key}>
                      <label className="block font-bold text-slate-700 mb-0.5">
                        {fld.label} {fld.required && <span className="text-red-600">*</span>}
                      </label>
                      <select
                        value={mapping[fld.key]}
                        onChange={(e) => handleApplyMapping({ ...mapping, [fld.key]: e.target.value })}
                        className="ess-input w-full font-mono"
                      >
                        <option value="">-- (Unmapped) --</option>
                        {rawHeaders.map((h) => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-700">TXT Delimiter:</span>
                  {([
                    [',', 'Comma (,)'],
                    ['\t', 'Tab (\\t)'],
                    [';', 'Semicolon (;)'],
                    ['|', 'Pipe (|)'],
                    [' ', 'Space'],
                  ] as const).map(([delim, lbl]) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setTxtDelimiter(delim)}
                      className={`px-2 py-1 rounded text-[10px] font-bold border ${
                        txtDelimiter === delim ? 'bg-blue-700 text-white border-blue-800' : 'bg-slate-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Rules & CRS Context */}
            <div className="lg:col-span-6 ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-4 py-2 font-bold flex items-center gap-1.5">
                <Sliders className="w-4 h-4" /> 2. Survey Context, CRS Bounds &amp; Thresholds
              </div>
              <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Survey Type</label>
                  <select
                    value={config.surveyType}
                    onChange={(e) => setConfig({ ...config, surveyType: e.target.value as ValidationConfig['surveyType'] })}
                    className="ess-input w-full"
                  >
                    <option>Road Survey</option>
                    <option>Highway Survey</option>
                    <option>Topographic Survey</option>
                    <option>DGPS Survey</option>
                    <option>Total Station Survey</option>
                    <option>Control Survey</option>
                    <option>Setting-Out Survey</option>
                    <option>Construction Survey</option>
                    <option>As-Built Survey</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Coordinate System Mode</label>
                  <select
                    value={config.crsMode}
                    onChange={(e) => {
                      const mode = e.target.value as ValidationConfig['crsMode'];
                      setConfig({
                        ...config,
                        crsMode: mode,
                        allowNegativeCoordinates: mode === 'WGS84 Geographic (Lat/Lon)' ? true : false,
                        crsLabel:
                          mode === 'WGS84 Geographic (Lat/Lon)'
                            ? 'WGS84 Geographic (EPSG:4326)'
                            : mode === 'Local Engineering Grid'
                            ? 'Local Engineering Grid (XY)'
                            : `${activeProject.crs} (${activeProject.epsgCode})`,
                      });
                    }}
                    className="ess-input w-full"
                  >
                    <option value="WGS84 UTM">WGS84 UTM (Projected Meters)</option>
                    <option value="WGS84 Geographic (Lat/Lon)">WGS84 Geographic (Lat/Lon Degrees)</option>
                    <option value="Local Engineering Grid">Local Engineering Grid</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Elevation Min (m)</label>
                  <input type="number" value={config.minElevation} onChange={(e) => setConfig({ ...config, minElevation: Number(e.target.value) })} className="ess-input w-full font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Elevation Max (m)</label>
                  <input type="number" value={config.maxElevation} onChange={(e) => setConfig({ ...config, maxElevation: Number(e.target.value) })} className="ess-input w-full font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Max Elevation Jump (m)</label>
                  <input type="number" value={config.maxElevationJump} onChange={(e) => setConfig({ ...config, maxElevationJump: Number(e.target.value) })} className="ess-input w-full font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Max Consecutive Distance (m)</label>
                  <input type="number" value={config.maxConsecutiveJumpMeters} onChange={(e) => setConfig({ ...config, maxConsecutiveJumpMeters: Number(e.target.value) })} className="ess-input w-full font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Duplicate XY Tolerance (m)</label>
                  <input type="number" step="0.001" value={config.duplicateCoordTolerance} onChange={(e) => setConfig({ ...config, duplicateCoordTolerance: Number(e.target.value) })} className="ess-input w-full font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Point ID Naming Regex</label>
                  <input type="text" value={config.expectedPointIdPattern} onChange={(e) => setConfig({ ...config, expectedPointIdPattern: e.target.value })} className="ess-input w-full font-mono" />
                </div>

                <div className="sm:col-span-2 grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-200">
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input type="checkbox" checked={config.requireElevation} onChange={(e) => setConfig({ ...config, requireElevation: e.target.checked })} />
                    Flag Missing Elevation
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input type="checkbox" checked={config.allowNegativeElevation} onChange={(e) => setConfig({ ...config, allowNegativeElevation: e.target.checked })} />
                    Allow Negative Elevations
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input type="checkbox" checked={config.checkSequentialPointNumbers} onChange={(e) => setConfig({ ...config, checkSequentialPointNumbers: e.target.checked })} />
                    Check Sequential Pt Numbers
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input type="checkbox" checked={config.detectStatisticalOutliers} onChange={(e) => setConfig({ ...config, detectStatisticalOutliers: e.target.checked })} />
                    Flag Statistical Outliers (Warning)
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="ess-panel overflow-hidden bg-white">
            <div className="ess-panel-header px-4 py-2 font-bold flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <History className="w-4 h-4" /> Audit Correction History ({correctionHistory.length} change(s))
              </span>
              <span className="text-[11px] font-normal text-sky-200">Original imported dataset is always preserved</span>
            </div>
            {correctionHistory.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                No manual edits recorded yet. Click "Inspect / Edit" on any row in Validation Results to make tracked corrections.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="ess-table w-full text-left">
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>Row #</th>
                      <th>Point ID</th>
                      <th>Field</th>
                      <th>Original Value</th>
                      <th>Corrected Value</th>
                      <th>Reason</th>
                      <th>Changed By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {correctionHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="font-mono text-[10px]">{h.timestamp}</td>
                        <td className="font-mono">{h.rowIndex}</td>
                        <td className="font-mono font-bold text-blue-950">{h.pointId}</td>
                        <td className="font-bold">{h.field}</td>
                        <td className="font-mono text-red-700">{h.originalValue || '(blank)'}</td>
                        <td className="font-mono text-emerald-700 font-bold">{h.correctedValue || '(blank)'}</td>
                        <td>{h.reason}</td>
                        <td>{h.changedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'export' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-4 py-2 font-bold flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4" /> 1. Clean Data &amp; 7-Sheet Validation Reports
              </div>
              <div className="p-4 space-y-3">
                <div className="p-2.5 rounded bg-[#edf4fc] border border-blue-200 text-[11px]">
                  <div className="font-bold text-blue-950">Clean Export Summary</div>
                  <div className="text-slate-700 mt-0.5">
                    Included Clean Valid Records: <span className="font-mono font-bold text-emerald-700">{summary.validRecords}</span> · Excluded Error Records:{' '}
                    <span className="font-mono font-bold text-red-700">{summary.errorRecords}</span> · Active Project Folder:{' '}
                    <span className="font-mono">{activeProject.projectId}/03_Output &amp; 04_Reports</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const clean = results.filter((r) => r.status === 'Valid');
                      const fn = exportCleanSurveyData('XLSX', sourceFileName, clean, summary.errorRecords, config.crsLabel);
                      registerProjectFile({ fileName: fn, folderPath: '03_Output/Excel', sourceTool: 'Tool 13 — Survey Data Validator' });
                      addReport({
                        toolId: 'tool-13',
                        toolName: 'Tool 13 — Survey Data Validator',
                        title: `Exported Clean Survey Dataset (${clean.length} Valid)`,
                        summary: `Excluded ${summary.errorRecords} error records. Saved "${fn}".`,
                        recordCount: clean.length,
                        status: 'Success',
                        details: [`CRS: ${config.crsLabel}`, `Active Project: ${activeProject.projectId}`],
                        outputFile: fn,
                      });
                      notify('success', 'Clean XLSX Exported', `Saved "${fn}" (${clean.length} valid records).`);
                    }}
                    className="ess-btn-green py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Clean Survey XLSX
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const clean = results.filter((r) => r.status === 'Valid');
                      const fn = exportCleanSurveyData('CSV', sourceFileName, clean, summary.errorRecords, config.crsLabel);
                      registerProjectFile({ fileName: fn, folderPath: '03_Output/CSV', sourceTool: 'Tool 13 — Survey Data Validator' });
                      notify('success', 'Clean CSV Exported', `Saved "${fn}".`);
                    }}
                    className="ess-btn-blue py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Clean Survey CSV
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const clean = results.filter((r) => r.status === 'Valid');
                      const fn = exportCleanSurveyData('TXT', sourceFileName, clean, summary.errorRecords, config.crsLabel);
                      notify('success', 'Clean TXT Exported', `Saved "${fn}".`);
                    }}
                    className="ess-btn-blue py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" /> Clean Tab-Delimited TXT
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const fn = exportValidationExcelReport(sourceFileName, sourceFileName, config, summary, results, correctionHistory);
                      registerProjectFile({ fileName: fn, folderPath: '04_Reports/Validation', sourceTool: 'Tool 13 — Survey Data Validator' });
                      addReport({
                        toolId: 'tool-13',
                        toolName: 'Tool 13 — Survey Data Validator',
                        title: `7-Sheet Validation Report (${sourceFileName})`,
                        summary: `Valid: ${summary.validRecords}, Warning: ${summary.warningRecords}, Error: ${summary.errorRecords}.`,
                        recordCount: results.length,
                        status: summary.errorRecords > 0 ? 'Warning' : 'Success',
                        details: [`Corrections logged: ${correctionHistory.length}`, `CRS: ${config.crsLabel}`],
                        outputFile: fn,
                      });
                      notify('success', '7-Sheet Excel Report Exported', `Saved "${fn}" & logged to Project 04_Reports/Validation.`);
                    }}
                    className="ess-btn-purple py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" /> Full 7-Sheet Validation XLSX
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const fn = exportTextValidationReport('full', sourceFileName, sourceFileName, config, summary, results);
                      registerProjectFile({ fileName: fn, folderPath: '04_Reports/Validation', sourceTool: 'Tool 13' });
                      notify('info', 'Full Text Report', `Downloaded "${fn}".`);
                    }}
                    className="ess-btn-white py-2 px-3 rounded font-bold"
                  >
                    Full Validation Report (.TXT)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const fn = exportTextValidationReport('errors-only', sourceFileName, sourceFileName, config, summary, results);
                      notify('info', 'Error-Only Report', `Downloaded "${fn}".`);
                    }}
                    className="ess-btn-white py-2 px-3 rounded font-bold text-red-700"
                  >
                    Error-Only Report (.TXT)
                  </button>
                </div>
              </div>
            </div>

            {/* AutoCAD & Civil 3D Transfer */}
            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-4 py-2 font-bold flex items-center gap-1.5">
                <Plug className="w-4 h-4" /> 2. Approved AutoCAD, Civil 3D &amp; Suite Handoff
              </div>
              <div className="p-4 space-y-3">
                <p className="text-slate-600 leading-relaxed">
                  Survey Data Validator never modifies CAD drawings during validation. Transferring clean validated points into AutoCAD or Civil 3D requires explicit confirmation and excludes all invalid Error records.
                </p>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleTransferCleanToAutoCAD}
                    className="ess-btn-green w-full py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5"
                  >
                    <Layers className="w-4 h-4" /> Plot Approved Clean Points to AutoCAD (Safe Confirmation)
                  </button>

                  <button
                    type="button"
                    onClick={handleTransferCleanToCivil3D}
                    className="ess-btn-blue w-full py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-4 h-4" /> Transfer Clean Points to Civil 3D COGO Store (Confirmation)
                  </button>

                  <button
                    type="button"
                    onClick={handlePublishToTools}
                    className="ess-btn-white w-full py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5 text-blue-950"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Publish Clean Dataset for Tools 01–12 ({summary.validRecords} records)
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('autodesk-status')}
                    className="ess-btn-white w-full py-1.5 px-3 rounded font-bold text-[11px]"
                  >
                    Inspect Central Autodesk Integration Manager →
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
