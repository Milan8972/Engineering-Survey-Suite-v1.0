import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  FileText,
  Filter,
  FolderOpen,
  History,
  ShieldAlert,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import {
  CentralExchangeRecord,
  CentralImportExportEngine,
  Civil3DLandXMLService,
  ExchangeFormat,
  TransferHistoryEntry,
} from '../../services/autodesk/CentralImportExportService';
import {
  CoordinateSystemService,
  CoordinateSystemSpec,
  CoordinateTransformationService,
  LinearUnit,
} from '../../services/autodesk/CoordinateAndUnitServices';
import { SurveySheetBridge } from '../../services/excel';
import { exportTableToPdf } from '../../services/pdfExportService';

const ALL_FORMATS: ExchangeFormat[] = [
  'DXF',
  'XLSX',
  'CSV',
  'TXT',
  'SCR',
  'LandXML',
  'KML',
  'KMZ',
  'GeoJSON',
];

export const CentralImportExportView: React.FC = () => {
  const { drawing, civil3dDoc, setCivil3dDoc, autodeskStatus, addCadEntities, notify, requestConfirm } = useSuite();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [selectedFormat, setSelectedFormat] = useState<ExchangeFormat>('DXF');
  const [layerFilter, setLayerFilter] = useState<string>('ALL');
  const [objectTypeFilter, setObjectTypeFilter] = useState<string>('ALL');
  const [outputName, setOutputName] = useState<string>('NH16_Central_Export');

  // Explicit Source & Destination CRS Inspection (Section 6)
  const [srcKind, setSrcKind] = useState<'UTM' | 'GEO'>('UTM');
  const [srcZone, setSrcZone] = useState<number>(autodeskStatus.coordinateSystem.utmZone || 45);
  const [srcHemi, setSrcHemi] = useState<'N' | 'S'>(autodeskStatus.coordinateSystem.hemisphere || 'N');
  const [srcUnit, setSrcUnit] = useState<LinearUnit>(autodeskStatus.drawingUnits);

  const [dstKind, setDstKind] = useState<'UTM' | 'GEO'>('UTM');
  const [dstZone, setDstZone] = useState<number>(autodeskStatus.coordinateSystem.utmZone || 45);
  const [dstHemi, setDstHemi] = useState<'N' | 'S'>(autodeskStatus.coordinateSystem.hemisphere || 'N');
  const [dstUnit, setDstUnit] = useState<LinearUnit>(autodeskStatus.drawingUnits);

  // Import Preview state
  const [importedRecords, setImportedRecords] = useState<CentralExchangeRecord[] | null>(null);
  const [importedSourceFile, setImportedSourceFile] = useState<string>('');
  const [importedFormat, setImportedFormat] = useState<ExchangeFormat>('XLSX');

  const [history, setHistory] = useState<TransferHistoryEntry[]>(() => CentralImportExportEngine.getHistory());

  useEffect(() => {
    return CentralImportExportEngine.subscribe(() => {
      setHistory([...CentralImportExportEngine.getHistory()]);
    });
  }, []);

  const sourceCrs: CoordinateSystemSpec = useMemo(
    () =>
      srcKind === 'GEO'
        ? CoordinateSystemService.buildWgs84Geographic()
        : CoordinateSystemService.buildWgs84Utm(srcZone, srcHemi, srcUnit),
    [srcKind, srcZone, srcHemi, srcUnit]
  );

  const destCrs: CoordinateSystemSpec = useMemo(
    () =>
      dstKind === 'GEO'
        ? CoordinateSystemService.buildWgs84Geographic()
        : CoordinateSystemService.buildWgs84Utm(dstZone, dstHemi, dstUnit),
    [dstKind, dstZone, dstHemi, dstUnit]
  );

  const crsInspection = useMemo(
    () => CoordinateSystemService.inspectTransfer(sourceCrs, destCrs),
    [sourceCrs, destCrs]
  );

  const formatInfo = useMemo(
    () => CentralImportExportEngine.getFormatSupportInfo(selectedFormat),
    [selectedFormat]
  );

  // Live Active Drawing records filtered by Layer and Object Type
  const activeDrawingRecords = useMemo<CentralExchangeRecord[]>(() => {
    const extracted = AutodeskIntegrationManager.autocad.extraction.extractEntityCoordinates(drawing.entities);
    return extracted
      .filter((r) => (layerFilter === 'ALL' || r.layer === layerFilter) && (objectTypeFilter === 'ALL' || r.entityType === objectTypeFilter))
      .map((r, i) => ({
        id: `${r.entityId}-${i}`,
        label: r.label || `${r.entityType}_${r.handle}`,
        x: r.x,
        y: r.y,
        z: r.z,
        layer: r.layer,
        entityType: r.entityType,
      }));
  }, [drawing.entities, layerFilter, objectTypeFilter]);

  const previewRecords = importedRecords ?? activeDrawingRecords;

  // Duplicate Coordinate & Invalid Record Detection
  const validationSummary = useMemo(() => {
    const seen = new Set<string>();
    let duplicates = 0;
    let invalid = 0;
    for (const r of previewRecords) {
      if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) {
        invalid++;
        continue;
      }
      const key = `${r.x.toFixed(3)},${r.y.toFixed(3)}`;
      if (seen.has(key)) duplicates++;
      seen.add(key);
    }
    return { total: previewRecords.length, duplicates, invalid };
  }, [previewRecords]);

  const layersList = useMemo(
    () => Array.from(new Set(drawing.entities.map((e) => e.layer))).sort(),
    [drawing.entities]
  );

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lower = file.name.toLowerCase();
    try {
      setImportedSourceFile(file.name);
      if (lower.endsWith('.xml') || lower.endsWith('.landxml')) {
        setImportedFormat('LandXML');
        const parsed = await Civil3DLandXMLService.importFile(file);
        const recs: CentralExchangeRecord[] = parsed.cogoPoints.map((p, idx) => ({
          id: `lxml-${idx}`,
          label: p.name,
          x: p.easting,
          y: p.northing,
          z: p.elevation,
          layer: p.pointGroup,
          entityType: 'COGO_POINT',
        }));
        setImportedRecords(recs);
        if (parsed.cogoPoints.length > 0) {
          setCivil3dDoc((prev) => ({
            ...prev,
            cogoPoints: [
              ...prev.cogoPoints,
              ...parsed.cogoPoints.map((c, i) => ({ ...c, id: `lxml-pt-${Date.now()}-${i}` })),
            ],
          }));
        }
        CentralImportExportEngine.recordTransfer({
          direction: 'IMPORT',
          format: 'LandXML',
          fileName: file.name,
          recordCount: recs.length,
          sourceCrs: sourceCrs.code,
          destinationCrs: destCrs.code,
          status: parsed.warnings.length > 0 ? 'Warning' : 'Success',
          notes: `${parsed.cogoPoints.length} CgPoints, ${parsed.alignments.length} Alignments, ${parsed.surfaces.length} Surfaces.`,
        });
        notify('success', 'LandXML Imported', `Parsed ${recs.length} COGO points & ${parsed.alignments.length} alignments.`);
      } else if (lower.endsWith('.dxf')) {
        setImportedFormat('DXF');
        const recs = await CentralImportExportEngine.parseDxfToRecords(file);
        setImportedRecords(recs);
        CentralImportExportEngine.recordTransfer({
          direction: 'IMPORT',
          format: 'DXF',
          fileName: file.name,
          recordCount: recs.length,
          sourceCrs: sourceCrs.code,
          destinationCrs: destCrs.code,
          status: 'Success',
          notes: `Extracted ${recs.length} DXF entity vertices.`,
        });
        notify('success', 'DXF Preview Ready', `Parsed ${recs.length} entity coordinates from "${file.name}".`);
      } else if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
        setImportedFormat('GeoJSON');
        const recs = await CentralImportExportEngine.parseGeoJsonFile(file);
        setImportedRecords(recs);
        CentralImportExportEngine.recordTransfer({
          direction: 'IMPORT',
          format: 'GeoJSON',
          fileName: file.name,
          recordCount: recs.length,
          sourceCrs: sourceCrs.code,
          destinationCrs: destCrs.code,
          status: 'Success',
          notes: `Parsed ${recs.length} GeoJSON feature vertices.`,
        });
        notify('success', 'GeoJSON Imported', `Loaded ${recs.length} coordinates.`);
      } else if (lower.endsWith('.kml') || lower.endsWith('.kmz')) {
        const fmt: ExchangeFormat = lower.endsWith('.kmz') ? 'KMZ' : 'KML';
        setImportedFormat(fmt);
        const recs = await CentralImportExportEngine.parseKmlKmzToRecords(file);
        setImportedRecords(recs);
        setSrcKind('GEO');
        CentralImportExportEngine.recordTransfer({
          direction: 'IMPORT',
          format: fmt,
          fileName: file.name,
          recordCount: recs.length,
          sourceCrs: 'EPSG:4326',
          destinationCrs: destCrs.code,
          status: 'Success',
          notes: `Parsed ${recs.length} Placemark coordinates (WGS84).`,
        });
        notify('success', `${fmt} Imported`, `Loaded ${recs.length} placemarks.`);
      } else if (lower.endsWith('.txt')) {
        setImportedFormat('TXT');
        const recs = await CentralImportExportEngine.parseTxtToRecords(file);
        setImportedRecords(recs);
        CentralImportExportEngine.recordTransfer({
          direction: 'IMPORT',
          format: 'TXT',
          fileName: file.name,
          recordCount: recs.length,
          sourceCrs: sourceCrs.code,
          destinationCrs: destCrs.code,
          status: 'Success',
          notes: `Parsed ${recs.length} ASCII TXT coordinate records.`,
        });
        notify('success', 'TXT Imported', `Loaded ${recs.length} survey coordinates from "${file.name}".`);
      } else {
        throw new Error(`Unsupported file "${file.name}". Select a .dxf, .xml/.landxml, .kml/.kmz, .geojson, or .txt file.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Import failed.';
      CentralImportExportEngine.recordTransfer({
        direction: 'IMPORT',
        format: selectedFormat,
        fileName: file.name,
        recordCount: 0,
        sourceCrs: sourceCrs.code,
        destinationCrs: destCrs.code,
        status: 'Failed',
        notes: msg,
      });
      notify('error', 'Import Failed', msg);
    }
  };

  const handleExportConfirmed = async () => {
    if (!formatInfo.canExportInWeb) {
      notify('warning', 'Desktop Bridge Required', formatInfo.fidelityWarning || 'Format requires host bridge.');
      return;
    }
    if (previewRecords.length === 0) {
      notify('error', 'Nothing to Export', 'No records match the current layer/object filters.');
      return;
    }

    const doRun = async () => {
      try {
        CoordinateTransformationService.logTransformation('CentralImportExportView', crsInspection, previewRecords.length);
        const res = await CentralImportExportEngine.exportRecordsToFormat(
          selectedFormat,
          outputName.trim() || 'Survey_Export',
          previewRecords,
          sourceCrs,
          destCrs,
          civil3dDoc
        );
        CentralImportExportEngine.recordTransfer({
          direction: 'EXPORT',
          format: selectedFormat,
          fileName: res.fileName,
          recordCount: previewRecords.length,
          sourceCrs: sourceCrs.code,
          destinationCrs: destCrs.code,
          status: res.warnings.length > 0 ? 'Warning' : 'Success',
          notes: res.warnings.length > 0 ? res.warnings.slice(0, 2).join('; ') : `Exported cleanly to ${destCrs.code}.`,
        });
        notify('success', 'Export Completed', `Saved "${res.fileName}" (${previewRecords.length} records).`);
      } catch (err) {
        notify('error', 'Export Error', err instanceof Error ? err.message : 'Unable to export.');
      }
    };

    requestConfirm({
      title: `Confirm ${selectedFormat} Export & CRS Transfer`,
      message: `Export ${previewRecords.length} record(s) to "${outputName}.${selectedFormat.toLowerCase()}"? ${crsInspection.summaryText}. Existing output files with the same name in your download folder will be overwritten if confirmed.`,
      confirmLabel: `Export ${selectedFormat}`,
      variant: 'primary',
      onConfirm: () => {
        void doRun();
      },
    });
  };

  const handlePushImportedToCad = () => {
    if (!importedRecords || importedRecords.length === 0) return;
    const entities = importedRecords
      .filter((r) => Number.isFinite(r.x) && Number.isFinite(r.y))
      .map((r, i) => {
        const pt = CoordinateTransformationService.transformPoint(r.x, r.y, r.z, sourceCrs, autodeskStatus.coordinateSystem);
        return {
          id: `cie-${Date.now()}-${i}`,
          handle: (2000 + i).toString(16).toUpperCase(),
          type: 'POINT' as const,
          layer: r.layer || 'IMPORTED_SURVEY',
          color: 'Cyan' as const,
          x: pt.x,
          y: pt.y,
          z: pt.z ?? r.z,
          text: r.label,
        };
      });
    addCadEntities(entities, 'central-import');
    notify('success', 'Pushed to Active CAD Drawing', `Added ${entities.length} transformed points to "${drawing.fileName}".`);
  };

  const handleLoadFromDataSheet = () => {
    const recs = SurveySheetBridge.extractExchangeRecords();
    if (recs.length === 0) {
      notify('warning', 'Data Sheet Empty', 'Enter or paste rows in the Integrated Survey Data Sheet first.');
      return;
    }
    const summary = SurveySheetBridge.getActiveSummary();
    setImportedSourceFile(`${summary.workbookFileName} (${summary.sheetName})`);
    setImportedFormat('XLSX');
    setImportedRecords(recs);
    notify('success', 'Loaded from Data Sheet', `Staged ${recs.length} row(s) directly from Spreadsheet Data Sheet.`);
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <input
        ref={fileRef}
        type="file"
        accept=".dxf,.xml,.landxml,.kml,.kmz,.geojson,.json,.txt"
        onChange={handleImportFile}
        className="hidden"
      />

      <div className="ess-tool-header px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-lg font-extrabold text-white flex items-center gap-2">
            <ArrowRightLeft className="w-5 h-5 text-sky-300" />
            Import &amp; Export Data
          </h1>
          <p className="text-xs text-sky-200">
            Import CAD/GIS files or spreadsheet data, verify coordinate systems and units, and export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLoadFromDataSheet}
            className="ess-btn-green px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5"
          >
            <Table2 className="w-3.5 h-3.5" /> Load from Data Sheet
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="ess-btn-blue px-3.5 py-1.5 rounded text-xs font-bold flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-amber-300" /> Import CAD / GIS File
          </button>
          {importedRecords && (
            <button
              type="button"
              onClick={() => {
                setImportedRecords(null);
                setImportedSourceFile('');
              }}
              className="ess-btn-white px-3 py-1.5 rounded text-xs font-bold"
            >
              Switch to Active Drawing Data
            </button>
          )}
        </div>
      </div>

      {/* Main Layout */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 overflow-hidden">
        {/* LEFT CONTROLS */}
        <div className="lg:col-span-5 flex flex-col gap-2.5 overflow-y-auto pr-0.5 text-xs">
          {/* Format & Filtering */}
          <div className="ess-panel overflow-hidden shrink-0">
            <div className="ess-panel-header px-3 py-1.5 font-bold">
              1. Target Format &amp; Layer / Object Filters
            </div>
            <div className="p-3 bg-white space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Export Format</label>
                  <select
                    value={selectedFormat}
                    onChange={(e) => setSelectedFormat(e.target.value as ExchangeFormat)}
                    className="ess-input w-full font-bold"
                  >
                    {ALL_FORMATS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Output Base Name</label>
                  <input
                    type="text"
                    value={outputName}
                    onChange={(e) => setOutputName(e.target.value)}
                    className="ess-input w-full font-mono"
                  />
                </div>
              </div>

              {formatInfo.fidelityWarning && (
                <div
                  className={`p-2 rounded border text-[11px] flex items-start gap-2 ${
                    formatInfo.canExportInWeb
                      ? 'bg-sky-50 border-sky-200 text-sky-950'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                  }`}
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{formatInfo.fidelityWarning}</span>
                </div>
              )}

              {!importedRecords && (
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200">
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5 flex items-center gap-1">
                      <Filter className="w-3 h-3" /> Layer Filter
                    </label>
                    <select value={layerFilter} onChange={(e) => setLayerFilter(e.target.value)} className="ess-input w-full">
                      <option value="ALL">All Layers ({layersList.length})</option>
                      {layersList.map((l) => (
                        <option key={l} value={l}>{l}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Object Type Filter</label>
                    <select value={objectTypeFilter} onChange={(e) => setObjectTypeFilter(e.target.value)} className="ess-input w-full">
                      <option value="ALL">All CAD Objects</option>
                      <option value="POINT">POINT</option>
                      <option value="LINE">LINE</option>
                      <option value="LWPOLYLINE">LWPOLYLINE</option>
                      <option value="TEXT">TEXT</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section 6: Explicit CRS & Unit Pre-Transfer Inspection */}
          <div className="ess-panel overflow-hidden shrink-0">
            <div className="ess-panel-header px-3 py-1.5 font-bold">
              2. Coordinate System &amp; Unit Validation
            </div>
            <div className="p-3 bg-white space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2 rounded bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-blue-950">Source CRS</div>
                  <select value={srcKind} onChange={(e) => setSrcKind(e.target.value as 'UTM' | 'GEO')} className="ess-input w-full">
                    <option value="UTM">WGS84 UTM</option>
                    <option value="GEO">WGS84 Lat/Lon (EPSG:4326)</option>
                  </select>
                  {srcKind === 'UTM' && (
                    <div className="flex gap-1">
                      <input type="number" min={1} max={60} value={srcZone} onChange={(e) => setSrcZone(parseInt(e.target.value, 10) || 45)} className="ess-input w-16 font-mono" />
                      <select value={srcHemi} onChange={(e) => setSrcHemi(e.target.value as 'N' | 'S')} className="ess-input w-14">
                        <option value="N">N</option>
                        <option value="S">S</option>
                      </select>
                      <select value={srcUnit} onChange={(e) => setSrcUnit(e.target.value as LinearUnit)} className="ess-input flex-1">
                        <option value="Metres">Metres</option>
                        <option value="Millimetres">mm</option>
                        <option value="Feet">Feet</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="p-2 rounded bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-blue-950">Destination CRS</div>
                  <select value={dstKind} onChange={(e) => setDstKind(e.target.value as 'UTM' | 'GEO')} className="ess-input w-full">
                    <option value="UTM">WGS84 UTM</option>
                    <option value="GEO">WGS84 Lat/Lon (EPSG:4326)</option>
                  </select>
                  {dstKind === 'UTM' && (
                    <div className="flex gap-1">
                      <input type="number" min={1} max={60} value={dstZone} onChange={(e) => setDstZone(parseInt(e.target.value, 10) || 45)} className="ess-input w-16 font-mono" />
                      <select value={dstHemi} onChange={(e) => setDstHemi(e.target.value as 'N' | 'S')} className="ess-input w-14">
                        <option value="N">N</option>
                        <option value="S">S</option>
                      </select>
                      <select value={dstUnit} onChange={(e) => setDstUnit(e.target.value as LinearUnit)} className="ess-input flex-1">
                        <option value="Metres">Metres</option>
                        <option value="Millimetres">mm</option>
                        <option value="Feet">Feet</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              <div className="p-2 rounded bg-blue-50 border border-blue-200 text-[11px] font-mono text-blue-950">
                <div><strong>Inspect:</strong> {crsInspection.summaryText}</div>
                {crsInspection.issues.map((iss, i) => (
                  <div key={i} className="text-amber-800 mt-0.5">• {iss}</div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportConfirmed}
                  className="ess-btn-green flex-1 py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> Export {selectedFormat} ({previewRecords.length} rows)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (previewRecords.length === 0) return;
                    exportTableToPdf({
                      fileName: `${outputName.trim() || 'Survey_Export'}.pdf`,
                      title: `Coordinate Schedule — ${outputName.trim() || 'Survey Export'}`,
                      subtitle: `${previewRecords.length} Records | CRS: ${destCrs.code}`,
                      headers: ['Label', 'Type', 'Layer', 'X / Easting', 'Y / Northing', 'Z / Elev'],
                      rows: previewRecords.map((r) => [
                        r.label,
                        r.entityType,
                        r.layer,
                        Number.isFinite(r.x) ? r.x.toFixed(3) : 'INVALID',
                        Number.isFinite(r.y) ? r.y.toFixed(3) : 'INVALID',
                        r.z.toFixed(3),
                      ]),
                    });
                    notify('success', 'PDF Exported', `Saved "${outputName.trim() || 'Survey_Export'}.pdf".`);
                  }}
                  className="ess-btn-white py-2 px-3 rounded font-bold flex items-center gap-1"
                >
                  <FileText className="w-4 h-4 text-red-700" /> .PDF
                </button>
                {importedRecords && (
                  <button
                    type="button"
                    onClick={handlePushImportedToCad}
                    className="ess-btn-blue py-2 px-3 rounded font-bold flex items-center gap-1.5"
                  >
                    <FolderOpen className="w-4 h-4" /> Push to CAD
                  </button>
                )}
              </div>
            </div>
          </div>

        </div>

        {/* RIGHT 7 COLS: IMPORT/EXPORT PREVIEW + TRANSFER HISTORY */}
        <div className="lg:col-span-7 flex flex-col gap-2.5 overflow-hidden">
          {/* Preview Table */}
          <div className="flex-1 min-h-0 ess-panel overflow-hidden flex flex-col">
            <div className="ess-panel-header px-3 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span>
                {importedRecords
                  ? `Import Preview: "${importedSourceFile}" (${importedFormat})`
                  : `Export Preview: Active Drawing "${drawing.fileName}"`}
              </span>
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span>Records: {validationSummary.total}</span>
                <span className={validationSummary.duplicates > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                  Duplicates: {validationSummary.duplicates}
                </span>
                <span className={validationSummary.invalid > 0 ? 'text-red-300' : 'text-emerald-300'}>
                  Invalid: {validationSummary.invalid}
                </span>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-auto bg-white">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-[#dceaf9] text-blue-950 font-bold sticky top-0 border-b border-blue-200">
                  <tr>
                    <th className="px-2 py-1.5 text-center">#</th>
                    <th className="px-2 py-1.5 text-left">Label</th>
                    <th className="px-2 py-1.5 text-left">Type</th>
                    <th className="px-2 py-1.5 text-left">Layer</th>
                    <th className="px-2 py-1.5 text-right">X / E / Lon</th>
                    <th className="px-2 py-1.5 text-right">Y / N / Lat</th>
                    <th className="px-2 py-1.5 text-right">Z / Elev</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono">
                  {previewRecords.slice(0, 150).map((r, i) => (
                    <tr key={r.id} className={!Number.isFinite(r.x) || !Number.isFinite(r.y) ? 'bg-red-50' : ''}>
                      <td className="px-2 py-1 text-center text-slate-500">{i + 1}</td>
                      <td className="px-2 py-1 font-sans font-bold text-blue-950">{r.label}</td>
                      <td className="px-2 py-1">{r.entityType}</td>
                      <td className="px-2 py-1">{r.layer}</td>
                      <td className="px-2 py-1 text-right">{Number.isFinite(r.x) ? r.x.toFixed(srcKind === 'GEO' ? 6 : 3) : 'INVALID'}</td>
                      <td className="px-2 py-1 text-right">{Number.isFinite(r.y) ? r.y.toFixed(srcKind === 'GEO' ? 6 : 3) : 'INVALID'}</td>
                      <td className="px-2 py-1 text-right">{r.z.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Transfer History */}
          <div className="h-44 ess-panel overflow-hidden flex flex-col shrink-0">
            <div className="ess-panel-header px-3 py-1.5 text-xs font-bold flex items-center justify-between shrink-0">
              <span className="flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" /> Transfer History ({history.length})
              </span>
              <button
                type="button"
                onClick={() => CentralImportExportEngine.clearHistory()}
                disabled={history.length === 0}
                className="text-[11px] text-sky-200 hover:text-white flex items-center gap-1 disabled:opacity-40"
              >
                <Trash2 className="w-3 h-3" /> Clear
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto bg-white p-2 space-y-1 text-[11px]">
              {history.length === 0 ? (
                <div className="text-slate-500 text-center py-4">No file imports or exports recorded yet.</div>
              ) : (
                history.map((h) => (
                  <div key={h.id} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-50 border border-slate-200">
                    <div className="flex items-center gap-2 min-w-0">
                      {h.status === 'Success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      )}
                      <span className="font-mono font-bold text-blue-900">{h.direction} {h.format}</span>
                      <span className="truncate font-semibold">{h.fileName}</span>
                      <span className="text-slate-500 truncate">({h.sourceCrs} → {h.destinationCrs})</span>
                    </div>
                    <span className="font-mono text-slate-500 shrink-0">{h.timestamp}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
