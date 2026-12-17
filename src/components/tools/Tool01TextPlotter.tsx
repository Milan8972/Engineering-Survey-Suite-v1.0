import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  FolderOpen,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { SAMPLE_TEXT_POINTS } from '../../data/toolsCatalog';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { AutoLispIntegrationManager } from '../../services/autolisp/AutoLispIntegrationManager';
import { ExcelExportService, ExcelImportService } from '../../services/autodesk/CentralImportExportService';
import {
  downloadTextFile,
  generateDxfFromEntities,
  nextCadHandle,
} from '../../services/cadService';
import {
  guessColumn,
  ParsedWorkbook,
} from '../../services/excelService';
import { processInChunks } from '../../services/progressUtils';
import { CAD_COLOR_MAP, CadColorName, CadEntity } from '../../types/survey';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { CadCanvas, CadPreviewPoint } from '../CadCanvas';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

interface TextPointRow {
  id: string;
  pointId: string;
  easting: string;
  northing: string;
  elevation: string;
}

const TOOL01_SETTINGS_KEY = 'ess_tool01_settings';

export const Tool01TextPlotter: React.FC = () => {
  const {
    settings,
    navigate,
    executeSafeDrawingModification,
    undoLastCadBatch,
    canUndoCadBatch,
    addReport,
    notify,
    requestConfirm,
    setCodeModal,
    startOperation,
    updateOperation,
    finishOperation,
  } = useSuite();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState('Sample_Control_Points.xlsx');
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [selectedSheet, setSelectedSheet] = useState('Sheet1');
  const [headers, setHeaders] = useState<string[]>(['PointID', 'Easting', 'Northing', 'Elevation']);
  const [colEasting, setColEasting] = useState('Easting');
  const [colNorthing, setColNorthing] = useState('Northing');
  const [colText, setColText] = useState('PointID');
  const [colElevation, setColElevation] = useState('Elevation');

  const [rows, setRows] = useState<TextPointRow[]>(() =>
    SAMPLE_TEXT_POINTS.map((p) => ({
      id: p.id,
      pointId: p.pointId,
      easting: p.easting.toFixed(3),
      northing: p.northing.toFixed(3),
      elevation: p.elevation.toFixed(3),
    }))
  );
  const [selectedRowId, setSelectedRowId] = useState<string | null>('1');

  // Text settings
  const savedCfg = (() => {
    try {
      const raw = localStorage.getItem(TOOL01_SETTINGS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [textStyle, setTextStyle] = useState<string>(savedCfg?.textStyle || settings.defaultTextStyle);
  const [textHeight, setTextHeight] = useState<number>(savedCfg?.textHeight ?? settings.defaultTextHeight);
  const [rotation, setRotation] = useState<number>(savedCfg?.rotation ?? 0);
  const [layer, setLayer] = useState<string>(savedCfg?.layer || 'POINT_TEXT');
  const [color, setColor] = useState<CadColorName>(savedCfg?.color || 'Yellow');

  // Options
  const [createLayer, setCreateLayer] = useState<boolean>(savedCfg?.createLayer ?? true);
  const [plotElevation, setPlotElevation] = useState<boolean>(savedCfg?.plotElevation ?? true);
  const [overwriteText, setOverwriteText] = useState<boolean>(savedCfg?.overwriteText ?? true);
  const [addCoordAsText, setAddCoordAsText] = useState<boolean>(savedCfg?.addCoordAsText ?? false);
  const [usePrefix, setUsePrefix] = useState<boolean>(savedCfg?.usePrefix ?? false);
  const [prefix, setPrefix] = useState<string>(savedCfg?.prefix ?? 'CP-');
  const [useSuffix, setUseSuffix] = useState<boolean>(savedCfg?.useSuffix ?? false);
  const [suffix, setSuffix] = useState<string>(savedCfg?.suffix ?? '');
  const [plotPointMarker, setPlotPointMarker] = useState<boolean>(savedCfg?.plotPointMarker ?? true);
  const [zoomExtents, setZoomExtents] = useState<boolean>(savedCfg?.zoomExtents ?? true);

  useEffect(() => {
    const pts = rows
      .map((r) => ({
        pointId: r.pointId || 'PT',
        x: parseFloat(r.easting),
        y: parseFloat(r.northing),
        z: parseFloat(r.elevation) || 0,
        label: `${usePrefix ? prefix : ''}${r.pointId}${useSuffix ? suffix : ''}`,
        layer,
      }))
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    AutoLispIntegrationManager.setToolContext('tool-01', {
      points: pts,
      layer,
      color,
      textHeight,
      rotationDeg: rotation,
      textStyle,
    });
  }, [rows, layer, color, textHeight, rotation, textStyle, usePrefix, prefix, useSuffix, suffix]);

  const applyWorkbookSheet = (
    wb: ParsedWorkbook,
    sheetName: string,
    overrideCols?: { e: string; n: string; t: string; z: string }
  ) => {
    const sh = wb.sheets[sheetName];
    if (!sh) return;
    setSelectedSheet(sheetName);
    setHeaders(sh.headers);

    const eCol = overrideCols?.e || guessColumn(sh.headers, [/^easting/i, /^x$/i, /\(x\)/i, /^e$/i]);
    const nCol = overrideCols?.n || guessColumn(sh.headers, [/^northing/i, /^y$/i, /\(y\)/i, /^n$/i]);
    const tCol = overrideCols?.t || guessColumn(sh.headers, [/point/i, /text/i, /label/i, /id/i, /name/i, /chainage/i]);
    const zCol = overrideCols?.z || guessColumn(sh.headers, [/elev/i, /^z$/i, /^rl/i, /level/i]);

    setColEasting(eCol);
    setColNorthing(nCol);
    setColText(tCol);
    setColElevation(sh.headers.includes(zCol) ? zCol : '');

    const mapped: TextPointRow[] = sh.rows.map((r, idx) => ({
      id: `imp-${Date.now()}-${idx}`,
      pointId: String(r[tCol] ?? `P${idx + 1}`),
      easting: String(r[eCol] ?? ''),
      northing: String(r[nCol] ?? ''),
      elevation: zCol ? String(r[zCol] ?? '') : '',
    }));
    setRows(mapped);
    setSelectedRowId(mapped[0]?.id ?? null);
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const signal = startOperation({
      title: `Tool 01 — Importing Coordinates (${file.name})`,
      stage: 'Reading Workbook File',
      cancellable: true,
    });
    try {
      const parsed = await ExcelImportService.parse(file, {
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
      const sheetName = parsed.sheetNames[0];
      const sh = parsed.sheets[sheetName];
      const eCol = guessColumn(sh.headers, [/^easting/i, /^x$/i, /\(x\)/i, /^e$/i]);
      const nCol = guessColumn(sh.headers, [/^northing/i, /^y$/i, /\(y\)/i, /^n$/i]);
      const tCol = guessColumn(sh.headers, [/point/i, /text/i, /label/i, /id/i, /name/i, /chainage/i]);
      const zCol = guessColumn(sh.headers, [/elev/i, /^z$/i, /^rl/i, /level/i]);

      const stamp = Date.now();
      const mapped = await processInChunks(
        sh.rows,
        {
          chunkSize: 3000,
          stageLabel: 'Mapping Coordinate Columns',
          signal,
          onProgress: (pct, _msg, metrics) => {
            updateOperation({
              pct: 65 + Math.round(pct * 0.35),
              stage: metrics?.stage || 'Mapping Coordinate Columns',
              processedRecords: metrics?.processed ?? sh.rows.length,
              totalRecords: metrics?.total ?? sh.rows.length,
            });
          },
        },
        (r, idx): TextPointRow => ({
          id: `imp-${stamp}-${idx}`,
          pointId: String(r[tCol] ?? `P${idx + 1}`),
          easting: String(r[eCol] ?? ''),
          northing: String(r[nCol] ?? ''),
          elevation: zCol ? String(r[zCol] ?? '') : '',
        })
      );

      setFileName(parsed.fileName);
      setWorkbook(parsed);
      setSelectedSheet(sheetName);
      setHeaders(sh.headers);
      setColEasting(eCol);
      setColNorthing(nCol);
      setColText(tCol);
      setColElevation(sh.headers.includes(zCol) ? zCol : '');
      setRows(mapped);
      setSelectedRowId(mapped[0]?.id ?? null);

      AutodeskIntegrationManager.logging.record('SUCCESS', 'IMPORT_EXPORT', 'Tool 01', `Imported "${parsed.fileName}" (${mapped.length} rows).`);
      notify('success', 'Data Imported', `Loaded ${mapped.length.toLocaleString()} points from "${parsed.fileName}".`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        notify('warning', 'Import Cancelled', `Cancelled coordinate import from "${file.name}".`);
      } else {
        notify('error', 'Import Error', err instanceof Error ? err.message : 'Unable to parse file.');
      }
    } finally {
      finishOperation();
    }
  };

  const handleColumnRemap = (which: 'e' | 'n' | 't' | 'z', val: string) => {
    const next = {
      e: which === 'e' ? val : colEasting,
      n: which === 'n' ? val : colNorthing,
      t: which === 't' ? val : colText,
      z: which === 'z' ? val : colElevation,
    };
    setColEasting(next.e);
    setColNorthing(next.n);
    setColText(next.t);
    setColElevation(next.z);
    if (workbook) {
      applyWorkbookSheet(workbook, selectedSheet, next);
    }
  };

  // Validate records & detect duplicate coordinates / duplicate labels
  const validation = useMemo(() => {
    const valid: Array<{ id: string; x: number; y: number; z?: number; label: string }> = [];
    const invalidIds = new Set<string>();
    const dupCoordIds = new Set<string>();
    const dupLabelIds = new Set<string>();

    const coordSeen = new Map<string, string>();
    const labelSeen = new Map<string, string>();

    for (const r of rows) {
      const x = parseFloat(r.easting);
      const y = parseFloat(r.northing);
      const z = r.elevation.trim() === '' ? undefined : parseFloat(r.elevation);

      let txt = r.pointId.trim();
      if (usePrefix) txt = `${prefix}${txt}`;
      if (useSuffix) txt = `${txt}${suffix}`;
      if (addCoordAsText && Number.isFinite(x) && Number.isFinite(y)) {
        txt = `${txt} (${x.toFixed(settings.defaultPrecision)}, ${y.toFixed(settings.defaultPrecision)})`;
      }
      if (plotElevation && z !== undefined && Number.isFinite(z)) {
        txt = `${txt} RL:${z.toFixed(settings.defaultPrecision)}`;
      }

      if (!Number.isFinite(x) || !Number.isFinite(y) || !r.pointId.trim()) {
        invalidIds.add(r.id);
        continue;
      }

      const coordKey = `${x.toFixed(3)},${y.toFixed(3)}`;
      if (coordSeen.has(coordKey)) {
        dupCoordIds.add(r.id);
        dupCoordIds.add(coordSeen.get(coordKey)!);
      } else {
        coordSeen.set(coordKey, r.id);
      }

      const labelKey = r.pointId.trim().toLowerCase();
      if (labelSeen.has(labelKey)) {
        dupLabelIds.add(r.id);
        dupLabelIds.add(labelSeen.get(labelKey)!);
      } else {
        labelSeen.set(labelKey, r.id);
      }

      valid.push({ id: r.id, x, y, z: z !== undefined && Number.isFinite(z) ? z : undefined, label: txt });
    }

    return { valid, invalidIds, dupCoordIds, dupLabelIds };
  }, [rows, usePrefix, prefix, useSuffix, suffix, addCoordAsText, plotElevation, settings.defaultPrecision]);

  const previewPoints: CadPreviewPoint[] = useMemo(
    () =>
      validation.valid.map((v) => ({
        x: v.x,
        y: v.y,
        label: v.label,
        color,
        rotation,
        marker: plotPointMarker ? 'circle' : 'dot',
      })),
    [validation.valid, color, rotation, plotPointMarker]
  );

  const handleAddRow = () => {
    const last = validation.valid[validation.valid.length - 1];
    const nextIdx = rows.length + 1;
    const newRow: TextPointRow = {
      id: `row-${Date.now()}`,
      pointId: `CP${nextIdx}`,
      easting: last ? (last.x + 45).toFixed(3) : '631250.000',
      northing: last ? (last.y + 25).toFixed(3) : '2578900.000',
      elevation: last?.z !== undefined ? (last.z + 0.25).toFixed(3) : '42.500',
    };
    setRows((prev) => [...prev, newRow]);
    setSelectedRowId(newRow.id);
  };

  const handleUpdateCell = (id: string, field: keyof TextPointRow, value: string) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const handleDeleteRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
    if (selectedRowId === id) setSelectedRowId(null);
  };

  const buildScr = () =>
    AutodeskIntegrationManager.autocad.text.generateScr(
      validation.valid.map((v) => ({ x: v.x, y: v.y, z: v.z, text: v.label })),
      {
        layer: layer.trim() || 'POINT_TEXT',
        color,
        textHeight: Number(textHeight) || 2.5,
        rotation: Number(rotation) || 0,
        textStyle,
        createLayer,
        plotPointMarker,
        zoomExtents,
      }
    );

  const handlePlotToAutoCad = () => {
    if (validation.valid.length === 0) {
      notify('error', 'No Valid Records', 'Please enter or import at least one valid coordinate row before plotting.');
      return;
    }

    const targetLayer = layer.trim() || 'POINT_TEXT';
    const cadEntities = AutodeskIntegrationManager.autocad.text.buildTextEntities(
      validation.valid.map((v) => ({ x: v.x, y: v.y, z: v.z, text: v.label })),
      {
        layer: targetLayer,
        color,
        textHeight: Number(textHeight) || 2.5,
        rotation: Number(rotation) || 0,
        plotPointMarker,
      }
    );
    const scr = buildScr();

    executeSafeDrawingModification(
      {
        operationName: 'Plot Text Labels to CAD',
        toolSource: 'Tool 01 — AutoCAD Text Plotter',
        affectedObjectCount: cadEntities.length,
        targetLayers: [targetLayer],
        details: [
          `Valid points: ${validation.valid.length}`,
          `Text height: ${Number(textHeight).toFixed(2)}, Style: ${textStyle}`,
        ],
        overwriteRisk: overwriteText,
      },
      cadEntities,
      'tool01-text',
      (tx) => {
        addReport({
          toolId: 'tool-01',
          toolName: 'Tool 01 — AutoCAD Text Plotter',
          title: `Plotted ${validation.valid.length} Text Labels on Layer "${targetLayer}"`,
          summary: `Transaction ${tx.id}: Valid ${validation.valid.length}, Skipped ${validation.invalidIds.size}, Duplicate Warnings: ${validation.dupCoordIds.size + validation.dupLabelIds.size}.`,
          recordCount: validation.valid.length,
          status: validation.invalidIds.size > 0 ? 'Warning' : 'Success',
          details: [
            `Adapter: ${tx.apiAdapter} | Layer: ${targetLayer} (${color}) | Text Height: ${textHeight} | Rotation: ${rotation}°`,
            `Overwrite Mode: ${overwriteText ? 'Enabled' : 'Disabled'} | AutoCAD SCR generated (${scr.split('\n').length} lines)`,
          ],
          outputFile: `${targetLayer}_TextPlot.scr`,
        });

        notify(
          'success',
          'Plotted to CAD Workspace',
          `Transaction ${tx.id}: Added ${cadEntities.length} entities and prepared AutoCAD SCR.`
        );

        setCodeModal({
          title: 'AutoCAD Text Plotter — Generated Script (.SCR)',
          subtitle: `${validation.valid.length} text records prepared for AutoCAD layer "${targetLayer}"`,
          content: scr,
          fileName: `${targetLayer}_TextPlot.scr`,
          language: 'SCR',
        });
      }
    );
  };

  const handleExportDxf = () => {
    if (validation.valid.length === 0) {
      notify('error', 'No Valid Records', 'Add valid coordinates before exporting DXF.');
      return;
    }
    const entities: CadEntity[] = validation.valid.map((v) => ({
      id: v.id,
      handle: nextCadHandle(),
      type: 'TEXT',
      layer: layer.trim() || 'POINT_TEXT',
      color,
      x: v.x,
      y: v.y,
      z: v.z ?? 0,
      text: v.label,
      textHeight: Number(textHeight) || 2.5,
      rotation: Number(rotation) || 0,
    }));
    const dxf = generateDxfFromEntities(entities);
    downloadTextFile(dxf, `${layer}_TextPlot.dxf`);
    notify('success', 'DXF Exported', `Downloaded "${layer}_TextPlot.dxf".`);
  };

  const handleExportExcel = () => {
    if (rows.length === 0) {
      notify('error', 'No Data', 'Table is empty.');
      return;
    }
    ExcelExportService.exportWorkbook('TextPlotter_Processed.xlsx', [
      {
        name: 'Plotted_Text_Data',
        headers: ['#', 'Point ID', 'Formatted Text', 'Easting (X)', 'Northing (Y)', 'Elevation (Z)', 'Layer', 'Status'],
        rows: rows.map((r, idx) => {
          const validMatch = validation.valid.find((v) => v.id === r.id);
          const status = validation.invalidIds.has(r.id)
            ? 'Invalid'
            : validation.dupCoordIds.has(r.id)
            ? 'Duplicate Coordinate'
            : validation.dupLabelIds.has(r.id)
            ? 'Duplicate Label'
            : 'Valid';
          return [
            idx + 1,
            r.pointId,
            validMatch?.label ?? '',
            r.easting,
            r.northing,
            r.elevation,
            layer,
            status,
          ];
        }),
      },
    ]);
    notify('success', 'Excel Exported', 'Saved "TextPlotter_Processed.xlsx".');
  };

  const handleUndoPlot = () => {
    const res = undoLastCadBatch();
    if (res.undoneCount > 0) {
      notify('info', 'Batch Undone', `Removed ${res.undoneCount} entities from the last CAD plotting batch.`);
    } else {
      notify('warning', 'Nothing to Undo', 'No plotted CAD batch available to undo.');
    }
  };

  const handleSaveSettings = () => {
    localStorage.setItem(
      TOOL01_SETTINGS_KEY,
      JSON.stringify({
        textStyle,
        textHeight,
        rotation,
        layer,
        color,
        createLayer,
        plotElevation,
        overwriteText,
        addCoordAsText,
        usePrefix,
        prefix,
        useSuffix,
        suffix,
        plotPointMarker,
        zoomExtents,
      })
    );
    notify('success', 'Tool Settings Saved', 'Tool 01 Text Plotter settings stored.');
  };

  const handleReset = () => {
    setTextStyle('Standard');
    setTextHeight(2.5);
    setRotation(0);
    setLayer('POINT_TEXT');
    setColor('Yellow');
    setCreateLayer(true);
    setPlotElevation(true);
    setOverwriteText(true);
    setAddCoordAsText(false);
    setUsePrefix(false);
    setUseSuffix(false);
    setPlotPointMarker(true);
    setZoomExtents(true);
    notify('info', 'Settings Reset', 'Restored default Text Plotter settings.');
  };

  const handleClear = () => {
    requestConfirm({
      title: 'Clear All Text Plotter Records?',
      message: `This will clear all ${rows.length} rows from the coordinate table.`,
      confirmLabel: 'Clear Records',
      variant: 'danger',
      onConfirm: () => {
        setRows([]);
        setSelectedRowId(null);
        notify('info', 'Cleared', 'Coordinate table cleared.');
      },
    });
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-01" variant="highway" />
      <ActiveProjectBar
        toolNumber="01"
        suggestedInputSubfolder="01_Input/Excel"
        suggestedOutputSubfolder="03_Output/DWG"
        onLoadValidatedData={(ds) => {
          setRows(
            ds.validRecords.map((r, i) => ({
              id: `val-${i}`,
              pointId: r.current.pointId || r.current.pointName || `PT-${i + 1}`,
              easting: r.parsedEasting !== null ? r.parsedEasting.toFixed(3) : r.current.easting,
              northing: r.parsedNorthing !== null ? r.parsedNorthing.toFixed(3) : r.current.northing,
              elevation: r.parsedElevation !== null ? r.parsedElevation.toFixed(3) : r.current.elevation || '0.000',
            }))
          );
          setFileName(`${ds.sourceFileName} (Validated)`);
          notify('success', 'Loaded Validated Data', `Loaded ${ds.validRecords.length} clean records from Tool 13.`);
        }}
      />

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT COLUMN: Input Data, Column Mapping, Text Settings, Options */}
          <div className="xl:col-span-4 flex flex-col gap-2.5">
            {/* 1. Input Data */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">1. Input Data</div>
              <div className="p-3 space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.txt"
                  onChange={handleFileImport}
                  className="hidden"
                />
                <div className="flex items-center gap-1.5">
                  <label className="text-xs font-semibold text-slate-700 w-20 shrink-0">Data File :</label>
                  <input
                    type="text"
                    readOnly
                    value={fileName}
                    className="ess-input flex-1 min-w-0 bg-slate-50 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Browse Excel / CSV File"
                    className="px-2.5 py-1.5 rounded bg-amber-400 hover:bg-amber-500 border border-amber-600 text-slate-900 shrink-0"
                  >
                    <FolderOpen className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <label className="text-xs font-semibold text-slate-700 w-20 shrink-0">Sheet :</label>
                  <select
                    value={selectedSheet}
                    onChange={(e) => workbook && applyWorkbookSheet(workbook, e.target.value)}
                    className="ess-input flex-1 min-w-0 text-xs"
                  >
                    {(workbook ? workbook.sheetNames : ['Sheet1']).map((sh) => (
                      <option key={sh} value={sh}>
                        {sh}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="ess-btn-green px-2.5 py-1.5 rounded text-xs font-semibold flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Row
                  </button>
                </div>
              </div>
            </div>

            {/* 2. Column Mapping */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. Column Mapping</div>
              <div className="p-3 grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Easting (X) :</label>
                  <select
                    value={colEasting}
                    onChange={(e) => handleColumnRemap('e', e.target.value)}
                    className="ess-input w-full text-xs"
                  >
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Northing (Y) :</label>
                  <select
                    value={colNorthing}
                    onChange={(e) => handleColumnRemap('n', e.target.value)}
                    className="ess-input w-full text-xs"
                  >
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Text / Point ID :</label>
                  <select
                    value={colText}
                    onChange={(e) => handleColumnRemap('t', e.target.value)}
                    className="ess-input w-full text-xs"
                  >
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Elevation (Z) :</label>
                  <select
                    value={colElevation}
                    onChange={(e) => handleColumnRemap('z', e.target.value)}
                    className="ess-input w-full text-xs"
                  >
                    <option value="">(None / Optional)</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* 3. Text Settings */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">3. Text Settings</div>
              <div className="p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Text Style :</label>
                    <select
                      value={textStyle}
                      onChange={(e) => setTextStyle(e.target.value)}
                      className="ess-input w-full text-xs"
                    >
                      <option value="Standard">Standard</option>
                      <option value="Annotative">Annotative</option>
                      <option value="RomanS">RomanS</option>
                      <option value="Arial">Arial</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Layer :</label>
                    <input
                      type="text"
                      value={layer}
                      onChange={(e) => setLayer(e.target.value)}
                      className="ess-input w-full text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Height :</label>
                    <input
                      type="number"
                      step="0.25"
                      min="0.1"
                      value={textHeight}
                      onChange={(e) => setTextHeight(parseFloat(e.target.value) || 1)}
                      className="ess-input w-full text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Rotation (°) :</label>
                    <input
                      type="number"
                      step="5"
                      value={rotation}
                      onChange={(e) => setRotation(parseFloat(e.target.value) || 0)}
                      className="ess-input w-full text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Color :</label>
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-4 h-4 rounded border border-slate-500 shrink-0"
                        style={{ backgroundColor: CAD_COLOR_MAP[color].hex }}
                      />
                      <select
                        value={color}
                        onChange={(e) => setColor(e.target.value as CadColorName)}
                        className="ess-input w-full text-xs"
                      >
                        {(Object.keys(CAD_COLOR_MAP) as CadColorName[]).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Options */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">4. Options</div>
              <div className="p-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-slate-800">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={createLayer} onChange={(e) => setCreateLayer(e.target.checked)} />
                  <span>Create Layer if missing</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={plotElevation} onChange={(e) => setPlotElevation(e.target.checked)} />
                  <span>Plot Elevation (Z)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={overwriteText} onChange={(e) => setOverwriteText(e.target.checked)} />
                  <span>Overwrite existing text</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={addCoordAsText} onChange={(e) => setAddCoordAsText(e.target.checked)} />
                  <span>Add coordinate as text</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={plotPointMarker} onChange={(e) => setPlotPointMarker(e.target.checked)} />
                  <span>Plot POINT markers</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={zoomExtents} onChange={(e) => setZoomExtents(e.target.checked)} />
                  <span>Zoom to plotted text</span>
                </label>
                <div className="flex items-center gap-1.5 col-span-1">
                  <input type="checkbox" checked={usePrefix} onChange={(e) => setUsePrefix(e.target.checked)} />
                  <span className="shrink-0">Prefix:</span>
                  <input
                    type="text"
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value)}
                    disabled={!usePrefix}
                    className="ess-input w-full py-0.5 text-xs font-mono disabled:opacity-50"
                  />
                </div>
                <div className="flex items-center gap-1.5 col-span-1">
                  <input type="checkbox" checked={useSuffix} onChange={(e) => setUseSuffix(e.target.checked)} />
                  <span className="shrink-0">Suffix:</span>
                  <input
                    type="text"
                    value={suffix}
                    onChange={(e) => setSuffix(e.target.value)}
                    disabled={!useSuffix}
                    className="ess-input w-full py-0.5 text-xs font-mono disabled:opacity-50"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* CENTER & RIGHT COLUMNS: Data Preview Table + AutoCAD Plot Preview + Statistics */}
          <div className="xl:col-span-8 flex flex-col gap-2.5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
              {/* Data Preview Table */}
              <div className="lg:col-span-7 ess-panel flex flex-col overflow-hidden">
                <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold">
                    Preview Data ({selectedSheet}) — {rows.length} Records
                  </span>
                  <span className="text-[11px] text-sky-200 font-mono">
                    Valid: {validation.valid.length}
                  </span>
                </div>

                {/* Validation / Duplicate Alert Strip */}
                {(validation.invalidIds.size > 0 ||
                  validation.dupCoordIds.size > 0 ||
                  validation.dupLabelIds.size > 0) && (
                  <div className="px-3 py-1.5 bg-amber-50 border-b border-amber-300 text-[11px] text-amber-900 flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      {validation.invalidIds.size > 0 && `${validation.invalidIds.size} invalid row(s). `}
                      {validation.dupCoordIds.size > 0 && `${validation.dupCoordIds.size} duplicate coordinate(s) detected. `}
                      {validation.dupLabelIds.size > 0 && `${validation.dupLabelIds.size} duplicate label(s) detected.`}
                    </span>
                  </div>
                )}

                <div className="overflow-auto h-[320px]">
                  <table className="ess-grid">
                    <thead>
                      <tr>
                        <th className="w-8 text-center">#</th>
                        <th>Point ID</th>
                        <th>Easting (X)</th>
                        <th>Northing (Y)</th>
                        <th>Elev (Z)</th>
                        <th className="w-9 text-center">Del</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, idx) => {
                        const isInvalid = validation.invalidIds.has(r.id);
                        const isDup = validation.dupCoordIds.has(r.id) || validation.dupLabelIds.has(r.id);
                        return (
                          <tr
                            key={r.id}
                            onClick={() => setSelectedRowId(r.id)}
                            className={selectedRowId === r.id ? 'ess-row-selected' : ''}
                          >
                            <td className="text-center font-mono text-[11px]">{idx + 1}</td>
                            <td>
                              <input
                                type="text"
                                value={r.pointId}
                                onChange={(e) => handleUpdateCell(r.id, 'pointId', e.target.value)}
                                className={`w-full bg-transparent outline-none font-mono text-xs ${
                                  isDup && selectedRowId !== r.id ? 'text-amber-700 font-semibold' : ''
                                }`}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                value={r.easting}
                                onChange={(e) => handleUpdateCell(r.id, 'easting', e.target.value)}
                                className={`w-full bg-transparent outline-none font-mono text-xs ${
                                  isInvalid && selectedRowId !== r.id ? 'text-red-600 font-bold' : ''
                                }`}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                value={r.northing}
                                onChange={(e) => handleUpdateCell(r.id, 'northing', e.target.value)}
                                className={`w-full bg-transparent outline-none font-mono text-xs ${
                                  isInvalid && selectedRowId !== r.id ? 'text-red-600 font-bold' : ''
                                }`}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                value={r.elevation}
                                onChange={(e) => handleUpdateCell(r.id, 'elevation', e.target.value)}
                                className="w-full bg-transparent outline-none font-mono text-xs"
                              />
                            </td>
                            <td className="text-center">
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  handleDeleteRow(r.id);
                                }}
                                title="Delete row"
                                className="p-0.5 rounded hover:bg-red-500/20 text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {rows.length === 0 && (
                        <tr>
                          <td colSpan={6} className="text-center py-8 text-slate-500 text-xs">
                            No coordinate records. Import Excel/CSV or click Add Row.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Plot Preview (AutoCAD View) */}
              <div className="lg:col-span-5">
                <CadCanvas
                  title="Plot Preview (AutoCAD View)"
                  points={previewPoints}
                  heightClass="h-[346px]"
                />
              </div>
            </div>

            {/* Statistics Panel */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">Statistics & Validation Summary</div>
              <div className="p-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="flex items-center gap-2.5 bg-white border border-blue-200 rounded-lg px-3 py-2">
                  <CheckCircle2 className="w-6 h-6 text-blue-600 shrink-0" />
                  <div>
                    <div className="text-[11px] text-slate-500">Valid Points</div>
                    <div className="text-base font-extrabold font-mono text-slate-900">
                      {validation.valid.length} / {rows.length}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 bg-white border border-blue-200 rounded-lg px-3 py-2">
                  <div
                    className="w-6 h-6 rounded border border-slate-400 shrink-0"
                    style={{ backgroundColor: CAD_COLOR_MAP[color].hex }}
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500">Target Layer</div>
                    <div className="text-sm font-bold font-mono text-slate-900 truncate">{layer || '0'}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 bg-white border border-blue-200 rounded-lg px-3 py-2">
                  <div className="w-6 h-6 rounded bg-purple-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    A
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Text Height / Rot</div>
                    <div className="text-sm font-bold font-mono text-slate-900">
                      {Number(textHeight).toFixed(2)} / {Number(rotation).toFixed(1)}°
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 bg-white border border-blue-200 rounded-lg px-3 py-2">
                  <AlertTriangle
                    className={`w-6 h-6 shrink-0 ${
                      validation.dupCoordIds.size + validation.dupLabelIds.size > 0
                        ? 'text-amber-500'
                        : 'text-emerald-600'
                    }`}
                  />
                  <div>
                    <div className="text-[11px] text-slate-500">Duplicates</div>
                    <div className="text-sm font-bold font-mono text-slate-900">
                      {validation.dupCoordIds.size} coords / {validation.dupLabelIds.size} labels
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="ess-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePlotToAutoCad}
            disabled={validation.valid.length === 0}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            Plot to AutoCAD (SCR)
          </button>
          <button
            type="button"
            onClick={handleExportDxf}
            disabled={validation.valid.length === 0}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export DXF
          </button>
          <button
            type="button"
            onClick={() =>
              setCodeModal({
                title: 'AutoCAD Text Plotter — SCR Script Preview',
                subtitle: `${validation.valid.length} text entities on layer ${layer}`,
                content: buildScr(),
                fileName: `${layer}_TextPlot.scr`,
                language: 'SCR',
              })
            }
            disabled={validation.valid.length === 0}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Preview SCR
          </button>
          <button
            type="button"
            onClick={handleUndoPlot}
            disabled={!canUndoCadBatch}
            className="ess-btn-white px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo Plot Batch
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={handleSaveSettings}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Save Settings
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="ess-btn-white px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="ess-btn-red px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="ess-btn-red px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" />
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
