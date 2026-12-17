import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Layers,
  Trash2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { ExcelExportService } from '../../services/autodesk/CentralImportExportService';
import { ExcelIntegrationManager } from '../../services/excel';
import { ExcelSheetSpec } from '../../services/excelService';
import { CAD_COLOR_MAP, CadEntity } from '../../types/survey';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

interface LayerCoordRecord {
  layer: string;
  entityType: string;
  handle: string;
  ptNum: number;
  x: number;
  y: number;
  z: number;
}

/**
 * TOOL 10 – Layer-Wise Coordinate Export to Excel
 * Preserves core purpose: group selected/drawing AutoCAD entity coordinates by layer
 * and export separate Excel worksheets per layer + a Layer Summary worksheet.
 */
export const Tool10LayerWiseExport: React.FC = () => {
  const { drawing, settings, navigate, addReport, notify } = useSuite();

  const [selectionMode, setSelectionMode] = useState<'entire' | 'objects'>('entire');
  const [selectedEntityIds, setSelectedEntityIds] = useState<string[]>(() =>
    drawing.entities.map((e) => e.id)
  );

  const allLayers = useMemo(
    () => AutodeskIntegrationManager.autocad.layers.getLayers(drawing).map((l) => l.name),
    [drawing]
  );
  const [selectedLayers, setSelectedLayers] = useState<string[]>(() => allLayers);

  const [precision, setPrecision] = useState<number>(settings.defaultPrecision);
  const [includeLayerName, setIncludeLayerName] = useState<boolean>(true);
  const [includeEntityType, setIncludeEntityType] = useState<boolean>(true);
  const [includeElevation, setIncludeElevation] = useState<boolean>(true);
  const [includeHandle, setIncludeHandle] = useState<boolean>(true);
  const [separateSheetPerLayer, setSeparateSheetPerLayer] = useState<boolean>(true);
  const [outputFileName, setOutputFileName] = useState<string>('LayerWise_Coordinates.xlsx');
  const [previewLayerFilter, setPreviewLayerFilter] = useState<string>('ALL');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  const activeEntities = useMemo(() => {
    return drawing.entities.filter((e) => {
      if (!selectedLayers.includes(e.layer)) return false;
      if (selectionMode === 'objects' && !selectedEntityIds.includes(e.id)) return false;
      return true;
    });
  }, [drawing.entities, selectedLayers, selectionMode, selectedEntityIds]);

  const extractedByLayer = useMemo(() => {
    const map = new Map<string, { entities: CadEntity[]; records: LayerCoordRecord[]; types: Set<string> }>();

    for (const e of activeEntities) {
      if (!map.has(e.layer)) {
        map.set(e.layer, { entities: [], records: [], types: new Set() });
      }
      const bucket = map.get(e.layer)!;
      bucket.entities.push(e);
      bucket.types.add(e.type);

      const extracted = AutodeskIntegrationManager.autocad.extraction.extractEntityCoordinates([e]);
      extracted.forEach((row) => {
        bucket.records.push({
          layer: row.layer,
          entityType:
            row.entityType === 'LINE' && row.label
              ? `LINE (${row.label})`
              : row.entityType,
          handle: row.handle,
          ptNum: row.vertexIndex,
          x: row.x,
          y: row.y,
          z: row.z,
        });
      });
    }

    return map;
  }, [activeEntities]);

  const layerSummary = useMemo(() => {
    return Array.from(extractedByLayer.entries()).map(([layerName, data]) => ({
      layerName,
      entityCount: data.entities.length,
      coordCount: data.records.length,
      types: Array.from(data.types).join(', '),
      color: data.entities[0]?.color || 'White',
    }));
  }, [extractedByLayer]);

  const allRecords = useMemo(() => {
    const out: LayerCoordRecord[] = [];
    extractedByLayer.forEach((data) => out.push(...data.records));
    return out;
  }, [extractedByLayer]);

  const filteredPreviewRecords = useMemo(
    () => (previewLayerFilter === 'ALL' ? allRecords : allRecords.filter((r) => r.layer === previewLayerFilter)),
    [allRecords, previewLayerFilter]
  );

  const toggleLayer = (l: string) => {
    setSelectedLayers((prev) => (prev.includes(l) ? prev.filter((x) => x !== l) : [...prev, l]));
  };

  const toggleEntity = (id: string) => {
    setSelectedEntityIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleExportExcel = () => {
    if (allRecords.length === 0) {
      notify('error', 'No Coordinates Extracted', 'Select at least one layer with supported entities before exporting.');
      return;
    }

    const sheets: ExcelSheetSpec[] = [];

    // Always include Layer Summary worksheet first
    sheets.push({
      name: 'Layer_Summary',
      headers: ['Layer Name', 'Entity Types', 'Entity Count', 'Extracted Coordinates'],
      rows: [
        ...layerSummary.map((s) => [s.layerName, s.types, s.entityCount, s.coordCount]),
        ['TOTAL', '', activeEntities.length, allRecords.length],
      ],
    });

    const buildHeaders = () => {
      const h: string[] = [];
      if (includeLayerName) h.push('Layer');
      if (includeEntityType) h.push('Entity Type');
      if (includeHandle) h.push('Handle');
      h.push('Pt / Vtx #', 'Easting (X)', 'Northing (Y)');
      if (includeElevation) h.push('Elevation (Z)');
      return h;
    };

    const mapRec = (r: LayerCoordRecord) => {
      const row: (string | number)[] = [];
      if (includeLayerName) row.push(r.layer);
      if (includeEntityType) row.push(r.entityType);
      if (includeHandle) row.push(r.handle);
      row.push(r.ptNum, r.x.toFixed(precision), r.y.toFixed(precision));
      if (includeElevation) row.push(r.z.toFixed(precision));
      return row;
    };

    const headers = buildHeaders();

    if (separateSheetPerLayer) {
      extractedByLayer.forEach((data, layerName) => {
        if (data.records.length > 0) {
          sheets.push({
            name: layerName,
            headers,
            rows: data.records.map(mapRec),
          });
        }
      });
    } else {
      sheets.push({
        name: 'All_Layer_Coordinates',
        headers,
        rows: allRecords.map(mapRec),
      });
    }

    ExcelExportService.exportWorkbook(outputFileName || 'LayerWise_Coordinates.xlsx', sheets);
    AutodeskIntegrationManager.logging.record(
      'SUCCESS',
      'IMPORT_EXPORT',
      'Tool 10',
      `Exported ${allRecords.length} layer-wise coordinates across ${layerSummary.length} layer(s) to "${outputFileName}".`
    );

    addReport({
      toolId: 'tool-10',
      toolName: 'Tool 10 — Layer-Wise Coordinate Export to Excel',
      title: `Exported ${allRecords.length} Coordinates across ${layerSummary.length} Layer(s)`,
      summary: `Generated ${sheets.length} Excel worksheets (${separateSheetPerLayer ? 'Layer_Summary + 1 sheet per layer' : 'Layer_Summary + Combined'}).`,
      recordCount: allRecords.length,
      status: 'Success',
      details: layerSummary.map((s) => `Layer ${s.layerName}: ${s.entityCount} entities (${s.coordCount} coordinates) [${s.types}]`),
      outputFile: outputFileName,
    });

    notify(
      'success',
      'Layer-Wise Excel Exported',
      `Downloaded "${outputFileName}" with ${sheets.length} worksheet(s).`
    );
  };

  const handleOpenInExcelStudio = () => {
    if (allRecords.length === 0) {
      navigate('excel-workspace');
      return;
    }
    const headers: string[] = [];
    if (includeLayerName) headers.push('Layer');
    if (includeEntityType) headers.push('Entity Type');
    if (includeHandle) headers.push('Handle');
    headers.push('Pt / Vtx #', 'Easting (X)', 'Northing (Y)');
    if (includeElevation) headers.push('Elevation (Z)');

    const rows = allRecords.map((r) => {
      const row: (string | number)[] = [];
      if (includeLayerName) row.push(r.layer);
      if (includeEntityType) row.push(r.entityType);
      if (includeHandle) row.push(r.handle);
      row.push(r.ptNum, Number(r.x.toFixed(precision)), Number(r.y.toFixed(precision)));
      if (includeElevation) row.push(Number(r.z.toFixed(precision)));
      return row;
    });

    ExcelIntegrationManager.openFromToolPayload({
      title: `Tool 10 — Layer-Wise Coordinates (${drawing.fileName})`,
      fileName: outputFileName || 'LayerWise_Coordinates.xlsx',
      sourceTool: 'Tool 10 (Layer-Wise Export)',
      sheetName: 'Layer_Coordinates',
      headers,
      rows,
      groupByColumn: includeLayerName ? 'Layer' : undefined,
      numericColumn: includeElevation ? 'Elevation (Z)' : 'Easting (X)',
    });
    navigate('excel-workspace');
    notify('success', 'Opened in Excel Studio', `Loaded ${allRecords.length} coordinates with Layer Summary & Chart.`);
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-10" variant="highway" />
      <ActiveProjectBar
        toolNumber="10"
        suggestedInputSubfolder="01_Input/DXF"
        suggestedOutputSubfolder="03_Output/Excel"
        onOpenInExcel={handleOpenInExcelStudio}
        onApplyProjectContext={(proj) => {
          setPrecision(proj.coordinatePrecision);
          notify('info', 'Project Precision Applied', `Layer export precision set to ${proj.coordinatePrecision} decimals from "${proj.projectName}".`);
        }}
      />

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT 5 COLS: Selection Mode, Layer Filter, Export Settings */}
          <div className="xl:col-span-5 flex flex-col gap-2.5">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">1. Selection Scope & Layer Filter</div>
              <div className="p-3 space-y-2.5 text-xs">
                <div className="flex items-center gap-4 font-semibold text-slate-800">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={selectionMode === 'entire'}
                      onChange={() => setSelectionMode('entire')}
                    />
                    Entire Drawing (All Layers)
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={selectionMode === 'objects'}
                      onChange={() => setSelectionMode('objects')}
                    />
                    Select Objects
                  </label>
                </div>

                {/* Layer Filter List */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700 flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-blue-700" /> Layers in {drawing.fileName}
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedLayers(allLayers)}
                        className="text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        All
                      </button>
                      <span className="text-slate-400">|</span>
                      <button
                        type="button"
                        onClick={() => setSelectedLayers([])}
                        className="text-[11px] font-semibold text-red-700 hover:underline"
                      >
                        None
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-2 bg-white border border-blue-200 rounded max-h-[120px] overflow-auto">
                    {allLayers.map((l) => (
                      <label key={l} className="flex items-center gap-1.5 cursor-pointer font-mono text-[11px]">
                        <input
                          type="checkbox"
                          checked={selectedLayers.includes(l)}
                          onChange={() => toggleLayer(l)}
                        />
                        <span className="truncate">{l}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {selectionMode === 'objects' && (
                  <div className="max-h-[130px] overflow-auto border border-blue-200 rounded">
                    <table className="ess-grid">
                      <thead>
                        <tr>
                          <th className="w-8 text-center">Sel</th>
                          <th>Type</th>
                          <th>Layer</th>
                          <th>Handle</th>
                        </tr>
                      </thead>
                      <tbody>
                        {drawing.entities.map((e) => (
                          <tr key={e.id} onClick={() => toggleEntity(e.id)} className="cursor-pointer">
                            <td className="text-center">
                              <input type="checkbox" checked={selectedEntityIds.includes(e.id)} onChange={() => {}} />
                            </td>
                            <td className="font-mono text-[11px] font-semibold">{e.type}</td>
                            <td className="font-mono text-[11px]">{e.layer}</td>
                            <td className="font-mono text-[11px]">{e.handle}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. Export Settings</div>
              <div className="p-3 space-y-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Output Excel File</label>
                  <input
                    type="text"
                    value={outputFileName}
                    onChange={(e) => setOutputFileName(e.target.value)}
                    className="ess-input w-full font-mono text-xs"
                  />
                </div>

                <div className="pt-1 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline"
                  >
                    {showAdvanced ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    Advanced Export Options
                  </button>

                  {showAdvanced && (
                    <div className="mt-2 space-y-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={separateSheetPerLayer}
                            onChange={(e) => setSeparateSheetPerLayer(e.target.checked)}
                          />
                          <span className="font-semibold text-blue-900">Separate Sheet Per Layer</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={includeLayerName} onChange={(e) => setIncludeLayerName(e.target.checked)} />
                          Include Layer Name
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={includeEntityType} onChange={(e) => setIncludeEntityType(e.target.checked)} />
                          Include Entity Type
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={includeElevation} onChange={(e) => setIncludeElevation(e.target.checked)} />
                          Include Elevation (Z)
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={includeHandle} onChange={(e) => setIncludeHandle(e.target.checked)} />
                          Include Entity Handle
                        </label>
                      </div>
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-semibold text-slate-700">Precision</label>
                        <select
                          value={precision}
                          onChange={(e) => setPrecision(parseInt(e.target.value, 10))}
                          className="ess-input w-24 font-mono text-xs"
                        >
                          {[1, 2, 3, 4, 5, 6].map((d) => (
                            <option key={d} value={d}>
                              {d} dec
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT 7 COLS: Layer Summary + Extracted Coordinates Table */}
          <div className="xl:col-span-7 flex flex-col gap-2.5">
            <div className="ess-panel flex flex-col overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">Layer Summary ({layerSummary.length} Active Layers)</span>
                <span className="text-[11px] font-mono text-amber-200">
                  Total Entities: {activeEntities.length} · Coordinates: {allRecords.length}
                </span>
              </div>
              <div className="overflow-auto max-h-[195px]">
                <table className="ess-grid">
                  <thead>
                    <tr>
                      <th>Layer Name</th>
                      <th>Entity Types</th>
                      <th className="text-right">Entities</th>
                      <th className="text-right">Coordinates</th>
                    </tr>
                  </thead>
                  <tbody>
                    {layerSummary.map((s) => (
                      <tr
                        key={s.layerName}
                        onClick={() =>
                          setPreviewLayerFilter((prev) => (prev === s.layerName ? 'ALL' : s.layerName))
                        }
                        className={`cursor-pointer ${previewLayerFilter === s.layerName ? 'ess-row-selected' : ''}`}
                      >
                        <td className="font-mono font-bold">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2.5 h-2.5 rounded-sm border border-slate-500 inline-block"
                              style={{ backgroundColor: CAD_COLOR_MAP[s.color]?.hex }}
                            />
                            {s.layerName}
                          </span>
                        </td>
                        <td className="font-mono text-[11px]">{s.types}</td>
                        <td className="text-right font-mono">{s.entityCount}</td>
                        <td className="text-right font-mono font-bold">{s.coordCount}</td>
                      </tr>
                    ))}
                    <tr className="bg-amber-100/80 font-extrabold">
                      <td colSpan={2}>Total</td>
                      <td className="text-right font-mono">{activeEntities.length}</td>
                      <td className="text-right font-mono">{allRecords.length}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="ess-panel flex flex-col overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">
                  Extracted Coordinates Preview ({filteredPreviewRecords.length} Rows)
                </span>
                <select
                  value={previewLayerFilter}
                  onChange={(e) => setPreviewLayerFilter(e.target.value)}
                  className="bg-[#0c2d61] text-white text-[11px] rounded px-2 py-0.5 border border-blue-400/40"
                >
                  <option value="ALL">All Selected Layers</option>
                  {layerSummary.map((s) => (
                    <option key={s.layerName} value={s.layerName}>
                      Filter: {s.layerName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="overflow-auto h-[230px]">
                <table className="ess-grid">
                  <thead>
                    <tr>
                      {includeLayerName && <th>Layer</th>}
                      {includeEntityType && <th>Entity Type</th>}
                      {includeHandle && <th>Handle</th>}
                      <th className="text-center">Pt #</th>
                      <th className="text-right">Easting (X)</th>
                      <th className="text-right">Northing (Y)</th>
                      {includeElevation && <th className="text-right">Elev (Z)</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPreviewRecords.map((r, i) => (
                      <tr key={`${r.handle}-${r.ptNum}-${i}`}>
                        {includeLayerName && <td className="font-mono text-[11px] font-semibold">{r.layer}</td>}
                        {includeEntityType && <td className="font-mono text-[11px]">{r.entityType}</td>}
                        {includeHandle && <td className="font-mono text-[11px]">{r.handle}</td>}
                        <td className="text-center font-mono">{r.ptNum}</td>
                        <td className="text-right font-mono">{r.x.toFixed(precision)}</td>
                        <td className="text-right font-mono">{r.y.toFixed(precision)}</td>
                        {includeElevation && <td className="text-right font-mono">{r.z.toFixed(precision)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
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
            onClick={handleExportExcel}
            disabled={allRecords.length === 0}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export to Excel ({separateSheetPerLayer ? `${layerSummary.length + 1} Sheets` : '2 Sheets'})
          </button>
          <button
            type="button"
            onClick={() => navigate('reports')}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" />
            View Report
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedLayers([])}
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
