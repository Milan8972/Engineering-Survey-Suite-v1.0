import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  FileSpreadsheet,
  FolderOpen,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { SAMPLE_CONVERTER_POINTS } from '../../data/toolsCatalog';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { CSVExportService, ExcelExportService, ExcelImportService } from '../../services/autodesk/CentralImportExportService';
import {
  latLonToUtm,
  parseDmsOrDecimal,
  utmToLatLon,
  validateLatLon,
  validateUtm,
} from '../../services/coordinateMath';
import { guessColumn } from '../../services/excelService';
import { processInChunks } from '../../services/progressUtils';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { CadCanvas } from '../CadCanvas';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

interface ConvInputRow {
  id: string;
  pointId: string;
  v1: string; // Easting or Latitude
  v2: string; // Northing or Longitude
}

export const Tool04CoordinateConverter: React.FC = () => {
  const { autodeskStatus, settings, navigate, addReport, notify, requestConfirm, startOperation, updateOperation, finishOperation } = useSuite();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<'UTM_TO_GEO' | 'GEO_TO_UTM'>('UTM_TO_GEO');
  const [geoFormat, setGeoFormat] = useState<'DD' | 'DMS'>('DD');
  const [zone, setZone] = useState<number>(settings.defaultUtmZone);
  const [hemisphere, setHemisphere] = useState<'N' | 'S'>(settings.defaultHemisphere);
  const [autoZoneFromLon, setAutoZoneFromLon] = useState<boolean>(true);
  const [decimals, setDecimals] = useState<number>(6);
  const [includePointId, setIncludePointId] = useState<boolean>(true);
  const [includeZone, setIncludeZone] = useState<boolean>(true);

  const [rows, setRows] = useState<ConvInputRow[]>(() =>
    SAMPLE_CONVERTER_POINTS.map((p) => ({ ...p }))
  );
  const [selectedId, setSelectedId] = useState<string | null>('cc1');

  const crsInspection = useMemo(() => {
    const utmSpec = AutodeskIntegrationManager.crs.buildWgs84Utm(zone, hemisphere, autodeskStatus.drawingUnits);
    const geoSpec = AutodeskIntegrationManager.crs.buildWgs84Geographic();
    return mode === 'UTM_TO_GEO'
      ? AutodeskIntegrationManager.crs.inspectTransfer(utmSpec, geoSpec)
      : AutodeskIntegrationManager.crs.inspectTransfer(geoSpec, utmSpec);
  }, [mode, zone, hemisphere, autodeskStatus.drawingUnits]);

  const handleSwitchMode = (next: 'UTM_TO_GEO' | 'GEO_TO_UTM') => {
    if (next === mode) return;
    // Flip current valid converted values into the new input columns for seamless round-trip testing
    const swapped: ConvInputRow[] = converted.map((c) => {
      if (!c.error && c.out1Num !== undefined && c.out2Num !== undefined) {
        return {
          id: c.row.id,
          pointId: c.row.pointId,
          v1: next === 'GEO_TO_UTM' ? c.out1Num.toFixed(6) : c.out1Num.toFixed(3),
          v2: next === 'GEO_TO_UTM' ? c.out2Num.toFixed(6) : c.out2Num.toFixed(3),
        };
      }
      return c.row;
    });
    setMode(next);
    setRows(swapped);
  };

  interface ConvertedItem {
    row: ConvInputRow;
    error: string | null;
    out1Display?: string;
    out2Display?: string;
    out1Num?: number;
    out2Num?: number;
    latDms?: string;
    lonDms?: string;
    outZone?: string;
    plotX?: number;
    plotY?: number;
    epsgIn: string;
    epsgOut: string;
  }

  const convertOneRow = (row: ConvInputRow): ConvertedItem => {
    if (mode === 'UTM_TO_GEO') {
      const e = parseFloat(row.v1);
      const n = parseFloat(row.v2);
      const err = validateUtm(e, n, zone);
      if (err) return { row, error: err, epsgIn: '', epsgOut: '' };
      const res = utmToLatLon(e, n, zone, hemisphere);
      const epsgIn = hemisphere === 'N' ? `EPSG:326${String(zone).padStart(2, '0')}` : `EPSG:327${String(zone).padStart(2, '0')}`;
      return {
        row,
        error: null,
        out1Display: geoFormat === 'DD' ? res.latitude.toFixed(decimals) : res.latDms,
        out2Display: geoFormat === 'DD' ? res.longitude.toFixed(decimals) : res.lonDms,
        out1Num: res.latitude,
        out2Num: res.longitude,
        latDms: res.latDms,
        lonDms: res.lonDms,
        outZone: `${zone}${hemisphere}`,
        plotX: e,
        plotY: n,
        epsgIn,
        epsgOut: res.epsg,
      };
    }
    const lat = parseDmsOrDecimal(row.v1);
    const lon = parseDmsOrDecimal(row.v2);
    const err = validateLatLon(lat, lon);
    if (err) return { row, error: err, epsgIn: '', epsgOut: '' };
    const res = latLonToUtm(lat, lon, autoZoneFromLon ? undefined : zone);
    return {
      row,
      error: null,
      out1Display: res.easting.toFixed(Math.min(decimals, 4)),
      out2Display: res.northing.toFixed(Math.min(decimals, 4)),
      out1Num: res.easting,
      out2Num: res.northing,
      outZone: `${res.zone}${res.hemisphere}`,
      plotX: res.easting,
      plotY: res.northing,
      epsgIn: 'EPSG:4326',
      epsgOut: res.epsg,
    };
  };

  const syncConverted = useMemo(() => {
    if (rows.length >= 2500) return [];
    return rows.map(convertOneRow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, mode, zone, hemisphere, geoFormat, decimals, autoZoneFromLon]);

  const [asyncConverted, setAsyncConverted] = useState<ConvertedItem[]>([]);

  useEffect(() => {
    if (rows.length < 2500) {
      setAsyncConverted([]);
      return;
    }
    let active = true;
    const signal = startOperation({
      title: `Tool 04 — Batch Coordinate Projection (${rows.length.toLocaleString()} pts)`,
      stage: mode === 'UTM_TO_GEO' ? 'UTM → WGS84 Lat/Lon' : 'WGS84 Lat/Lon → UTM',
      totalRecords: rows.length,
      cancellable: true,
    });
    void processInChunks(
      rows,
      {
        chunkSize: 2500,
        stageLabel: mode === 'UTM_TO_GEO' ? 'UTM → WGS84 Lat/Lon' : 'WGS84 Lat/Lon → UTM',
        signal,
        onProgress: (pct, _msg, metrics) => {
          if (!active) return;
          updateOperation({
            pct,
            stage: metrics?.stage || 'Transforming Coordinates',
            processedRecords: metrics?.processed ?? 0,
            totalRecords: metrics?.total ?? rows.length,
            ratePerSec: metrics?.ratePerSec,
          });
        },
      },
      convertOneRow
    )
      .then((out) => {
        if (active) setAsyncConverted(out);
      })
      .catch(() => {
        // Cancelled cleanly
      })
      .finally(() => {
        if (active) finishOperation();
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, mode, zone, hemisphere, geoFormat, decimals, autoZoneFromLon]);

  const converted = rows.length >= 2500 ? asyncConverted : syncConverted;

  const validItems = converted.filter((c) => !c.error);
  const errorCount = converted.length - validItems.length;
  const activeItem = converted.find((c) => c.row.id === selectedId) || converted[0];

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const signal = startOperation({
      title: `Tool 04 — Importing Coordinates (${file.name})`,
      stage: 'Reading Workbook File',
      cancellable: true,
    });
    try {
      const wb = await ExcelImportService.parse(file, {
        signal,
        onProgress: (pct, detail, metrics) => {
          updateOperation({
            pct: Math.round(pct * 0.7),
            stage: metrics?.stage || detail,
            processedRecords: metrics?.processed ?? 0,
            totalRecords: metrics?.total ?? 0,
          });
        },
      });
      const sh = wb.sheets[wb.sheetNames[0]];
      const pCol = guessColumn(sh.headers, [/point|id|name/i]);
      const c1 =
        mode === 'UTM_TO_GEO'
          ? guessColumn(sh.headers, [/easting|^x$|^e$/i])
          : guessColumn(sh.headers, [/lat/i]);
      const c2 =
        mode === 'UTM_TO_GEO'
          ? guessColumn(sh.headers, [/northing|^y$|^n$/i])
          : guessColumn(sh.headers, [/lon|lng/i]);

      const stamp = Date.now();
      const loaded = await processInChunks(
        sh.rows,
        {
          chunkSize: 3000,
          stageLabel: 'Preparing Coordinate Queue',
          signal,
          onProgress: (pct, _msg, metrics) => {
            updateOperation({
              pct: 70 + Math.round(pct * 0.3),
              stage: metrics?.stage || 'Preparing Coordinate Queue',
              processedRecords: metrics?.processed ?? sh.rows.length,
              totalRecords: metrics?.total ?? sh.rows.length,
            });
          },
        },
        (r, i): ConvInputRow => ({
          id: `imp-${stamp}-${i}`,
          pointId: String(r[pCol] ?? `P${String(i + 1).padStart(3, '0')}`),
          v1: String(r[c1] ?? ''),
          v2: String(r[c2] ?? ''),
        })
      );
      setRows(loaded);
      setSelectedId(loaded[0]?.id ?? null);
      notify('success', 'Batch Imported', `Loaded ${loaded.length.toLocaleString()} coordinates from "${file.name}".`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        notify('warning', 'Import Cancelled', `Cancelled coordinate import from "${file.name}".`);
      } else {
        notify('error', 'Import Failed', err instanceof Error ? err.message : 'Unable to parse file.');
      }
    } finally {
      finishOperation();
    }
  };

  const buildExportTable = () => {
    const headers: string[] = [];
    if (includePointId) headers.push('Point ID');
    if (mode === 'UTM_TO_GEO') {
      headers.push('Input Easting (m)', 'Input Northing (m)');
      if (includeZone) headers.push('UTM Zone');
      headers.push('Latitude (DD)', 'Longitude (DD)', 'Latitude (DMS)', 'Longitude (DMS)', 'CRS / Datum', 'Status');
    } else {
      headers.push('Input Latitude', 'Input Longitude', 'Output Easting (m)', 'Output Northing (m)');
      if (includeZone) headers.push('UTM Zone');
      headers.push('CRS / Datum', 'Status');
    }

    const dataRows = converted.map((c) => {
      const r: (string | number)[] = [];
      if (includePointId) r.push(c.row.pointId);
      if (mode === 'UTM_TO_GEO') {
        r.push(c.row.v1, c.row.v2);
        if (includeZone) r.push(`${zone}${hemisphere}`);
        r.push(
          c.out1Num !== undefined ? c.out1Num.toFixed(decimals) : 'INVALID',
          c.out2Num !== undefined ? c.out2Num.toFixed(decimals) : 'INVALID',
          c.latDms ?? '',
          c.lonDms ?? '',
          `WGS84 (${c.epsgIn} -> EPSG:4326)`,
          c.error ?? 'Valid'
        );
      } else {
        r.push(c.row.v1, c.row.v2, c.out1Display ?? 'INVALID', c.out2Display ?? 'INVALID');
        if (includeZone) r.push(c.outZone ?? '');
        r.push(`WGS84 (EPSG:4326 -> ${c.epsgOut})`, c.error ?? 'Valid');
      }
      return r;
    });

    return { headers, dataRows };
  };

  const handleExport = (fmt: 'xlsx' | 'csv') => {
    const { headers, dataRows } = buildExportTable();
    const fname = mode === 'UTM_TO_GEO' ? 'UTM_to_WGS84_LatLon' : 'WGS84_LatLon_to_UTM';
    if (fmt === 'xlsx') {
      ExcelExportService.exportWorkbook(`${fname}.xlsx`, [{ name: 'Converted_Coordinates', headers, rows: dataRows }]);
    } else {
      CSVExportService.exportCsv(`${fname}.csv`, headers, dataRows);
    }
    AutodeskIntegrationManager.coordinates.logTransformation('Tool 04', crsInspection, validItems.length);
    addReport({
      toolId: 'tool-04',
      toolName: 'Tool 04 — Coordinate Converter',
      title: `Converted ${validItems.length} Coordinates (${mode === 'UTM_TO_GEO' ? 'UTM → Lat/Lon' : 'Lat/Lon → UTM'})`,
      summary: `Datum: WGS84 | Zone: ${zone}${hemisphere} | Valid: ${validItems.length}, Errors: ${errorCount}.`,
      recordCount: validItems.length,
      status: errorCount > 0 ? 'Warning' : 'Success',
      details: [`Exported to ${fname}.${fmt}`],
      outputFile: `${fname}.${fmt}`,
    });
    notify('success', `Exported ${fmt.toUpperCase()}`, `Saved "${fname}.${fmt}".`);
  };

  const handleCopy = async () => {
    const { headers, dataRows } = buildExportTable();
    const tsv = [headers.join('\t'), ...dataRows.map((r) => r.join('\t'))].join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      notify('success', 'Copied Results', `Copied ${dataRows.length} converted rows to clipboard.`);
    } catch {
      notify('error', 'Clipboard Blocked', 'Unable to copy to clipboard.');
    }
  };

  const handleAddRow = () => {
    const nextIdx = rows.length + 1;
    const newRow: ConvInputRow = {
      id: `cc-${Date.now()}`,
      pointId: `P${String(nextIdx).padStart(3, '0')}`,
      v1: mode === 'UTM_TO_GEO' ? '625750.000' : '23.578500',
      v2: mode === 'UTM_TO_GEO' ? '2609650.000' : '87.138200',
    };
    setRows((prev) => [...prev, newRow]);
    setSelectedId(newRow.id);
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-04" variant="gis" />
      <ActiveProjectBar
        toolNumber="04"
        suggestedInputSubfolder="01_Input/Excel"
        suggestedOutputSubfolder="03_Output/Excel"
        onApplyProjectContext={(proj) => {
          setZone(proj.utmZone);
          setHemisphere(proj.hemisphere);
          notify('info', 'Project CRS Synced', `Applied UTM Zone ${proj.utmZone}${proj.hemisphere} from project ${proj.projectId}.`);
        }}
        onLoadValidatedData={(ds) => {
          setRows(
            ds.validRecords.map((r, i) => ({
              id: `vc-${i}`,
              pointId: r.current.pointId || `PT-${i + 1}`,
              v1: r.parsedEasting !== null ? r.parsedEasting.toFixed(3) : r.current.easting,
              v2: r.parsedNorthing !== null ? r.parsedNorthing.toFixed(3) : r.current.northing,
            }))
          );
          notify('success', 'Loaded Validated Coordinates', `Loaded ${ds.validRecords.length} clean records from Tool 13.`);
        }}
      />

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT COLUMN: CRS & Conversion Settings */}
          <div className="xl:col-span-3 flex flex-col gap-2.5">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">1. Conversion Type</div>
              <div className="p-3 space-y-2 text-xs">
                <select
                  value={mode}
                  onChange={(e) => handleSwitchMode(e.target.value as 'UTM_TO_GEO' | 'GEO_TO_UTM')}
                  className="ess-input w-full font-semibold text-xs"
                >
                  <option value="UTM_TO_GEO">UTM → Latitude / Longitude</option>
                  <option value="GEO_TO_UTM">Latitude / Longitude → UTM</option>
                </select>
                <div className="p-2 rounded bg-blue-50 border border-blue-200 text-[11px] text-blue-950">
                  <strong>Datum:</strong> WGS84 (EPSG:4326 / UTM). Local datums are never silently assumed.
                </div>
              </div>
            </div>

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. UTM & CRS Settings</div>
              <div className="p-3 space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">UTM Zone (1–60)</label>
                    <select
                      value={zone}
                      onChange={(e) => setZone(parseInt(e.target.value, 10))}
                      disabled={mode === 'GEO_TO_UTM' && autoZoneFromLon}
                      className="ess-input w-full text-xs font-mono disabled:opacity-50"
                    >
                      {Array.from({ length: 60 }, (_, i) => i + 1).map((z) => (
                        <option key={z} value={z}>
                          Zone {z}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Hemisphere</label>
                    <select
                      value={hemisphere}
                      onChange={(e) => setHemisphere(e.target.value as 'N' | 'S')}
                      disabled={mode === 'GEO_TO_UTM'}
                      className="ess-input w-full text-xs disabled:opacity-50"
                    >
                      <option value="N">Northern (N)</option>
                      <option value="S">Southern (S)</option>
                    </select>
                  </div>
                </div>

                {mode === 'GEO_TO_UTM' && (
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoZoneFromLon}
                      onChange={(e) => setAutoZoneFromLon(e.target.checked)}
                    />
                    <span>Auto-detect UTM Zone from Longitude</span>
                  </label>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Ellipsoid / Datum</label>
                  <input type="text" readOnly value="WGS 84 (GRS80 / EPSG:4326)" className="ess-input w-full bg-slate-50 text-xs font-mono" />
                </div>

                <div className="p-2 rounded bg-sky-50 border border-sky-200 text-[10px] space-y-1">
                  <div className="font-bold text-blue-900">Central CRS Check ({autodeskStatus.coordinateSystem.code}):</div>
                  <div className="font-mono text-slate-700">{crsInspection.summaryText}</div>
                  {autodeskStatus.coordinateSystem.utmZone && (
                    <button
                      type="button"
                      onClick={() => {
                        setZone(autodeskStatus.coordinateSystem.utmZone!);
                        setHemisphere(autodeskStatus.coordinateSystem.hemisphere || 'N');
                        notify('info', 'Synced Drawing CRS', `Matched UTM Zone ${autodeskStatus.coordinateSystem.utmZone}${autodeskStatus.coordinateSystem.hemisphere || 'N'}.`);
                      }}
                      className="ess-btn-white px-2 py-0.5 rounded text-[10px] font-bold"
                    >
                      Sync Zone from Active CAD Drawing
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">3. Output Format & Options</div>
              <div className="p-3 space-y-2 text-xs">
                {mode === 'UTM_TO_GEO' && (
                  <div className="space-y-1">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="radio" checked={geoFormat === 'DD'} onChange={() => setGeoFormat('DD')} />
                      Decimal Degrees (DD)
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="radio" checked={geoFormat === 'DMS'} onChange={() => setGeoFormat('DMS')} />
                      Degrees Minutes Seconds (DMS)
                    </label>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <label className="font-semibold text-slate-700">Decimal Places :</label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={decimals}
                    onChange={(e) => setDecimals(Math.min(8, Math.max(1, parseInt(e.target.value, 10) || 6)))}
                    className="ess-input w-16 text-center font-mono text-xs"
                  />
                </div>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={includePointId} onChange={(e) => setIncludePointId(e.target.checked)} />
                  Include Point ID
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={includeZone} onChange={(e) => setIncludeZone(e.target.checked)} />
                  Include UTM Zone
                </label>
              </div>
            </div>
          </div>

          {/* RIGHT 9 COLS: Batch Conversion Grid + Plot Preview + Selected Details */}
          <div className="xl:col-span-9 flex flex-col gap-2.5">
            <div className="ess-panel flex flex-col overflow-hidden">
              <div className="px-3 py-2 bg-[#dfecfa] border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv,.txt" onChange={handleImport} className="hidden" />
                  <button type="button" onClick={handleAddRow} className="ess-btn-green px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" /> Add Row
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="ess-btn-purple px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1"
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> Import Excel/CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => selectedId && setRows((prev) => prev.filter((r) => r.id !== selectedId))}
                    disabled={!selectedId}
                    className="ess-btn-red px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 disabled:opacity-45"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Row
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirm({
                        title: 'Clear All Coordinates?',
                        message: 'Remove all rows from the coordinate converter table?',
                        confirmLabel: 'Clear All',
                        variant: 'danger',
                        onConfirm: () => setRows([]),
                      })
                    }
                    className="ess-btn-red px-2.5 py-1 rounded text-xs font-semibold"
                  >
                    Clear All
                  </button>
                </div>

                <div className="text-xs font-bold text-blue-950 font-mono">
                  Total Points: {rows.length} {errorCount > 0 && <span className="text-red-600">({errorCount} invalid)</span>}
                </div>
              </div>

              <div className="overflow-auto h-[235px]">
                <table className="ess-grid">
                  <thead>
                    <tr>
                      <th className="w-9 text-center">No.</th>
                      <th className="w-20">Point ID</th>
                      <th>{mode === 'UTM_TO_GEO' ? `Input Easting (m) [${zone}${hemisphere}]` : 'Input Latitude (° or DMS)'}</th>
                      <th>{mode === 'UTM_TO_GEO' ? 'Input Northing (m)' : 'Input Longitude (° or DMS)'}</th>
                      <th className="w-8 text-center">→</th>
                      <th>{mode === 'UTM_TO_GEO' ? `Output Latitude (${geoFormat})` : 'Output Easting (m)'}</th>
                      <th>{mode === 'UTM_TO_GEO' ? `Output Longitude (${geoFormat})` : 'Output Northing (m)'}</th>
                      <th className="w-16 text-center">Zone</th>
                    </tr>
                  </thead>
                  <tbody>
                    {converted.map((c, idx) => (
                      <tr
                        key={c.row.id}
                        onClick={() => setSelectedId(c.row.id)}
                        className={selectedId === c.row.id ? 'ess-row-selected' : ''}
                      >
                        <td className="text-center font-mono text-[11px]">{idx + 1}</td>
                        <td>
                          <input
                            type="text"
                            value={c.row.pointId}
                            onChange={(e) =>
                              setRows((prev) => prev.map((r) => (r.id === c.row.id ? { ...r, pointId: e.target.value } : r)))
                            }
                            className="w-full bg-transparent outline-none font-mono text-xs"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={c.row.v1}
                            onChange={(e) =>
                              setRows((prev) => prev.map((r) => (r.id === c.row.id ? { ...r, v1: e.target.value } : r)))
                            }
                            className="w-full bg-transparent outline-none font-mono text-xs"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={c.row.v2}
                            onChange={(e) =>
                              setRows((prev) => prev.map((r) => (r.id === c.row.id ? { ...r, v2: e.target.value } : r)))
                            }
                            className="w-full bg-transparent outline-none font-mono text-xs"
                          />
                        </td>
                        <td className="text-center font-bold text-emerald-600">→</td>
                        {c.error ? (
                          <td colSpan={3} className="text-red-600 text-[11px] font-semibold">
                            <span className="inline-flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              {c.error}
                            </span>
                          </td>
                        ) : (
                          <>
                            <td className="font-mono font-semibold">{c.out1Display}</td>
                            <td className="font-mono font-semibold">{c.out2Display}</td>
                            <td className="text-center font-mono font-bold">{c.outZone}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
              <div className="lg:col-span-7">
                <CadCanvas
                  title="Preview (Plot — UTM Plan Projection)"
                  polylines={
                    validItems.length >= 2
                      ? [
                          {
                            points: validItems.map((v) => ({ x: v.plotX!, y: v.plotY! })),
                            color: 'Yellow',
                            showVertices: true,
                            vertexLabels: validItems.map((v) => v.row.pointId),
                          },
                        ]
                      : []
                  }
                  points={
                    validItems.length === 1
                      ? [{ x: validItems[0].plotX!, y: validItems[0].plotY!, label: validItems[0].row.pointId, color: 'Yellow' }]
                      : []
                  }
                  heightClass="h-[215px]"
                />
              </div>

              <div className="lg:col-span-5 ess-panel">
                <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">Selected Point CRS Details</div>
                <div className="p-3 space-y-1.5 text-xs">
                  {activeItem && !activeItem.error ? (
                    <>
                      <div className="flex justify-between border-b border-blue-100 pb-1">
                        <span className="text-slate-600">Point ID :</span>
                        <span className="font-mono font-bold">{activeItem.row.pointId}</span>
                      </div>
                      <div className="flex justify-between border-b border-blue-100 pb-1">
                        <span className="text-slate-600">Easting (X) :</span>
                        <span className="font-mono font-bold">
                          {mode === 'UTM_TO_GEO' ? `${parseFloat(activeItem.row.v1).toFixed(3)} m` : `${activeItem.out1Display} m`}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-blue-100 pb-1">
                        <span className="text-slate-600">Northing (Y) :</span>
                        <span className="font-mono font-bold">
                          {mode === 'UTM_TO_GEO' ? `${parseFloat(activeItem.row.v2).toFixed(3)} m` : `${activeItem.out2Display} m`}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-blue-100 pb-1">
                        <span className="text-slate-600">Latitude :</span>
                        <span className="font-mono font-bold text-blue-800">
                          {mode === 'UTM_TO_GEO' ? `${activeItem.out1Num!.toFixed(decimals)}°` : activeItem.row.v1}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-blue-100 pb-1">
                        <span className="text-slate-600">Longitude :</span>
                        <span className="font-mono font-bold text-blue-800">
                          {mode === 'UTM_TO_GEO' ? `${activeItem.out2Num!.toFixed(decimals)}°` : activeItem.row.v2}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-blue-100 pb-1">
                        <span className="text-slate-600">UTM Zone :</span>
                        <span className="font-mono font-bold">{activeItem.outZone}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">CRS / EPSG :</span>
                        <span className="font-mono font-bold text-emerald-700">
                          WGS84 ({activeItem.epsgIn} → {activeItem.epsgOut})
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="text-red-700 text-xs flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {activeItem?.error || 'Select a valid point to inspect CRS details.'}
                    </div>
                  )}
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
            onClick={() => {
              AutodeskIntegrationManager.coordinates.logTransformation('Tool 04', crsInspection, validItems.length);
              notify(
                errorCount > 0 ? 'warning' : 'success',
                'Conversion Complete',
                `Converted ${validItems.length} point(s) (${crsInspection.sourceCrs.code} → ${crsInspection.destinationCrs.code})${errorCount > 0 ? `; ${errorCount} row(s) have range/format errors.` : '.'}`
              );
            }}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Convert
          </button>
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export to Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold"
          >
            Export to CSV
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Results
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigate('dashboard')}
          className="ess-btn-red px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
        >
          <X className="w-3.5 h-3.5" />
          Close
        </button>
      </div>
    </div>
  );
};
