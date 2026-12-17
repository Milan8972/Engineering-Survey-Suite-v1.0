import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FileSpreadsheet,
  FolderOpen,
  Globe2,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { SAMPLE_KML_UTM_POINTS } from '../../data/toolsCatalog';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { ExcelExportService } from '../../services/autodesk/CentralImportExportService';
import { utmToLatLon, validateLatLon, validateUtm } from '../../services/coordinateMath';
import { SurveySheetBridge } from '../../services/excel';
import {
  exportKmlOrKmz,
  generateKmlXml,
  KmlFeaturePoint,
  parseKmlXml,
  readKmlOrKmzFile,
} from '../../services/kmlService';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { GeoMapPreview } from '../GeoMapPreview';
import { SpreadsheetDataConnector } from '../SpreadsheetDataConnector';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

type KmlTab = 'excel-to-kml' | 'cad-to-kml' | 'kml-to-excel' | 'kml-to-kmz' | 'kmz-to-kml';

interface RawKmlRow {
  id: string;
  pointId: string;
  x: string;
  y: string;
  z: string;
  desc: string;
}

export const Tool05KmlKmzConverter: React.FC = () => {
  const { drawing, autodeskStatus, settings, navigate, addReport, notify, setCodeModal } = useSuite();

  const kmlFileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<KmlTab>('excel-to-kml');
  const [sourceFile, setSourceFile] = useState('Active Survey Data Sheet');
  const [outputName, setOutputName] = useState('Road_Alignment');
  const [outputFormat, setOutputFormat] = useState<'KML' | 'KMZ'>('KMZ');

  // CRS Handling (Strictly requires WGS84 Geographic before KML generation)
  const [inputCrs, setInputCrs] = useState<'WGS84_UTM' | 'WGS84_GEO'>('WGS84_UTM');
  const [utmZone, setUtmZone] = useState<number>(settings.defaultUtmZone);
  const [hemisphere, setHemisphere] = useState<'N' | 'S'>(settings.defaultHemisphere);

  // Styles & Geometry Options
  const [pointColor, setPointColor] = useState('#ef4444');
  const [lineColor, setLineColor] = useState('#facc15');
  const [lineWidth, setLineWidth] = useState(3);
  const [polygonFill, setPolygonFill] = useState('#22c55e');
  const [exportPoints, setExportPoints] = useState(true);
  const [exportLine, setExportLine] = useState(true);
  const [exportPolygon, setExportPolygon] = useState(false);
  const [includeElevation, setIncludeElevation] = useState(true);
  const [showAdvancedStyling, setShowAdvancedStyling] = useState(false);

  const [rows, setRows] = useState<RawKmlRow[]>(() =>
    SAMPLE_KML_UTM_POINTS.map((p) => ({
      id: p.id,
      pointId: p.pointId,
      x: p.x.toFixed(3),
      y: p.y.toFixed(3),
      z: p.z.toFixed(3),
      desc: p.desc,
    }))
  );

  // For KML <-> KMZ direct conversion & KML/KMZ -> Excel
  const [loadedKmlXml, setLoadedKmlXml] = useState<string>('');
  const [loadedKmlFileName, setLoadedKmlFileName] = useState<string>('');
  const [parsedKmlFeatures, setParsedKmlFeatures] = useState<KmlFeaturePoint[]>([]);

  // Transform current rows into WGS84 Geographic KmlFeaturePoint[]
  const geoTransformation = useMemo(() => {
    if (tab === 'kml-to-excel' || tab === 'kml-to-kmz' || tab === 'kmz-to-kml') {
      return { features: parsedKmlFeatures, errors: [] as string[] };
    }

    const features: KmlFeaturePoint[] = [];
    const errors: string[] = [];

    for (const r of rows) {
      const a = parseFloat(r.x);
      const b = parseFloat(r.y);
      const z = parseFloat(r.z);
      if (!Number.isFinite(a) || !Number.isFinite(b)) {
        errors.push(`${r.pointId || 'Row'}: Missing or non-numeric coordinates.`);
        continue;
      }

      if (inputCrs === 'WGS84_UTM') {
        const err = validateUtm(a, b, utmZone);
        if (err) {
          errors.push(`${r.pointId}: ${err}`);
          continue;
        }
        const geo = utmToLatLon(a, b, utmZone, hemisphere);
        features.push({
          id: r.id,
          name: r.pointId || 'Point',
          description: r.desc,
          lat: geo.latitude,
          lon: geo.longitude,
          elevation: Number.isFinite(z) ? z : 0,
          geometryType: 'Point',
        });
      } else {
        // Expecting X=Lon, Y=Lat (or detect clearly)
        const err = validateLatLon(b, a);
        if (err) {
          errors.push(`${r.pointId}: ${err} (Ensure X = Longitude, Y = Latitude in WGS84 degrees)`);
          continue;
        }
        features.push({
          id: r.id,
          name: r.pointId || 'Point',
          description: r.desc,
          lat: b,
          lon: a,
          elevation: Number.isFinite(z) ? z : 0,
          geometryType: 'Point',
        });
      }
    }

    return { features, errors };
  }, [tab, rows, inputCrs, utmZone, hemisphere, parsedKmlFeatures]);

  const handleLoadFromSheet = () => {
    const { sheetName, points } = SurveySheetBridge.extractCoordinatePoints();
    if (points.length === 0) {
      notify('warning', 'Data Sheet Empty', 'Enter or paste coordinate points into the Excel Data Sheet first.');
      return;
    }
    const useGeo =
      points[0] &&
      points[0].latitude &&
      points[0].longitude &&
      Math.abs(parseFloat(points[0].longitude)) <= 180 &&
      Math.abs(parseFloat(points[0].latitude)) <= 90;

    if (useGeo) {
      setInputCrs('WGS84_GEO');
    } else {
      const fx = parseFloat(points[0].easting);
      const fy = parseFloat(points[0].northing);
      if (Number.isFinite(fx) && Number.isFinite(fy) && Math.abs(fx) <= 180 && Math.abs(fy) <= 90) {
        setInputCrs('WGS84_GEO');
      } else {
        setInputCrs('WGS84_UTM');
      }
    }

    const stamp = Date.now();
    const loaded: RawKmlRow[] = points.map((p, i) => ({
      id: `kml-ss-${stamp}-${i}`,
      pointId: p.pointId || `P${i + 1}`,
      x: useGeo ? p.longitude : p.easting,
      y: useGeo ? p.latitude : p.northing,
      z: p.elevation || '0',
      desc: p.description || '',
    }));
    setRows(loaded);
    setSourceFile(`Data Sheet (${sheetName})`);
    notify('success', 'Loaded from Data Sheet', `Loaded ${loaded.length} coordinates directly from "${sheetName}".`);
  };

  const handlePasteMatrix = (matrix: string[][], hadHeaders: boolean) => {
    const headers = hadHeaders ? matrix[0] : [];
    const dataRows = hadHeaders ? matrix.slice(1) : matrix;
    if (dataRows.length === 0) {
      notify('error', 'No Rows Found', 'Clipboard contained headers only.');
      return;
    }
    const findHdr = (re: RegExp, fallback: number) => {
      const idx = headers.findIndex((h) => re.test(h));
      return idx >= 0 ? idx : fallback;
    };
    const pCol = hadHeaders ? findHdr(/point|id|name/i, 0) : 0;
    const xCol = hadHeaders ? findHdr(/easting|lon|lng|^x$/i, 1) : 1;
    const yCol = hadHeaders ? findHdr(/northing|lat|^y$/i, 2) : 2;
    const zCol = hadHeaders ? findHdr(/elev|^rl|^z$/i, 3) : 3;
    const dCol = hadHeaders ? findHdr(/desc|remark|note|type/i, 4) : 4;

    const firstX = parseFloat(String(dataRows[0]?.[xCol] ?? ''));
    const firstY = parseFloat(String(dataRows[0]?.[yCol] ?? ''));
    if (Number.isFinite(firstX) && Number.isFinite(firstY) && Math.abs(firstX) <= 180 && Math.abs(firstY) <= 90) {
      setInputCrs('WGS84_GEO');
    } else {
      setInputCrs('WGS84_UTM');
    }

    const stamp = Date.now();
    const loaded: RawKmlRow[] = dataRows.map((r, i) => ({
      id: `kml-pst-${stamp}-${i}`,
      pointId: String(r[pCol] ?? `P${i + 1}`).trim(),
      x: String(r[xCol] ?? '').trim(),
      y: String(r[yCol] ?? '').trim(),
      z: String(r[zCol] ?? '0').trim() || '0',
      desc: String(r[dCol] ?? '').trim(),
    }));
    setRows(loaded);
    setSourceFile('Pasted from Clipboard');
    notify('success', 'Data Pasted', `Loaded ${loaded.length} records from clipboard.`);
  };

  const handleLoadFromCadWorkspace = () => {
    const rowsFromCad = AutodeskIntegrationManager.autocad.extraction.extractEntityCoordinates(drawing.entities);
    const extracted: RawKmlRow[] = rowsFromCad.map((r, idx) => ({
      id: `cad-${r.entityId}-${r.vertexIndex}-${idx}`,
      pointId: r.label ? `${r.layer}_${r.label}` : `${r.layer}_${r.handle}_V${r.vertexIndex}`,
      x: r.x.toFixed(3),
      y: r.y.toFixed(3),
      z: r.z.toFixed(3),
      desc: `${r.entityType} (${r.layer} · Handle ${r.handle})`,
    }));

    if (extracted.length === 0) {
      notify('warning', 'No CAD Coordinates', 'Active CAD workspace has no supported entities.');
      return;
    }

    if (autodeskStatus.coordinateSystem.utmZone) {
      setInputCrs('WGS84_UTM');
      setUtmZone(autodeskStatus.coordinateSystem.utmZone);
      setHemisphere(autodeskStatus.coordinateSystem.hemisphere || 'N');
    }
    setRows(extracted);
    setSourceFile(drawing.fileName);
    AutodeskIntegrationManager.logging.record('INFO', 'AUTOCAD', 'Tool 05', `Extracted ${extracted.length} coordinates from "${drawing.fileName}".`);
    notify('success', 'CAD Geometry Loaded', `Extracted ${extracted.length} coordinate vertices from "${drawing.fileName}".`);
  };

  const handleImportKmlOrKmz = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { kmlXml, sourceFormat } = await readKmlOrKmzFile(file);
      const parsed = parseKmlXml(kmlXml);
      setLoadedKmlXml(kmlXml);
      setLoadedKmlFileName(file.name);
      setParsedKmlFeatures(parsed);
      setOutputName(file.name.replace(/\.(kml|kmz)$/i, ''));
      notify('success', `${sourceFormat} Loaded`, `Parsed ${parsed.length} WGS84 coordinates from "${file.name}".`);
    } catch (err) {
      notify('error', 'KML/KMZ Parse Error', err instanceof Error ? err.message : 'Unable to read KML/KMZ.');
    }
  };

  const handleGenerateAndDownload = async () => {
    try {
      if (tab === 'kml-to-kmz') {
        if (!loadedKmlXml) {
          notify('error', 'No KML Loaded', 'Please select a .kml file to convert to .kmz.');
          return;
        }
        await exportKmlOrKmz(loadedKmlXml, outputName || 'Converted', 'KMZ');
        notify('success', 'Converted KML → KMZ', `Downloaded compressed "${outputName}.kmz".`);
        return;
      }

      if (tab === 'kmz-to-kml') {
        if (!loadedKmlXml) {
          notify('error', 'No KMZ Loaded', 'Please select a .kmz file to extract to .kml.');
          return;
        }
        await exportKmlOrKmz(loadedKmlXml, outputName || 'Extracted', 'KML');
        notify('success', 'Converted KMZ → KML', `Downloaded extracted "${outputName}.kml".`);
        return;
      }

      if (tab === 'kml-to-excel') {
        if (parsedKmlFeatures.length === 0) {
          notify('error', 'No KML/KMZ Data', 'Please import a .kml or .kmz file first.');
          return;
        }
        ExcelExportService.exportWorkbook(`${outputName || 'KML_Export'}.xlsx`, [
          {
            name: 'KML_WGS84_Points',
            headers: ['#', 'Name', 'Geometry', 'Latitude (WGS84)', 'Longitude (WGS84)', 'Elevation (m)', 'Description'],
            rows: parsedKmlFeatures.map((f, i) => [
              i + 1,
              f.name,
              f.geometryType,
              f.lat.toFixed(7),
              f.lon.toFixed(7),
              f.elevation.toFixed(3),
              f.description,
            ]),
          },
        ]);
        notify('success', 'Exported KML to Excel', `Saved "${outputName}.xlsx" with ${parsedKmlFeatures.length} features.`);
        return;
      }

      if (geoTransformation.features.length === 0) {
        notify('error', 'No Valid WGS84 Data', 'Fix coordinate validation errors before generating KML/KMZ.');
        return;
      }

      const srcSpec =
        inputCrs === 'WGS84_UTM'
          ? AutodeskIntegrationManager.crs.buildWgs84Utm(utmZone, hemisphere, autodeskStatus.drawingUnits)
          : AutodeskIntegrationManager.crs.buildWgs84Geographic();
      const inspection = AutodeskIntegrationManager.crs.inspectTransfer(
        srcSpec,
        AutodeskIntegrationManager.crs.buildWgs84Geographic()
      );
      AutodeskIntegrationManager.coordinates.logTransformation('Tool 05 KML/KMZ', inspection, geoTransformation.features.length);

      const xml = generateKmlXml(geoTransformation.features, {
        documentName: outputName || 'Engineering_Survey_Export',
        pointColorHex: pointColor,
        lineColorHex: lineColor,
        lineWidth,
        polygonFillHex: polygonFill,
        polygonOpacity: 0.35,
        exportPoints,
        exportLine,
        exportPolygon,
        includeElevation,
      });

      await exportKmlOrKmz(xml, outputName || 'Engineering_Survey_Export', outputFormat);

      addReport({
        toolId: 'tool-05',
        toolName: 'Tool 05 — KML/KMZ Converter & Generator',
        title: `Generated ${outputFormat} (${geoTransformation.features.length} Features)`,
        summary: `Input CRS: ${inputCrs === 'WGS84_UTM' ? `WGS84 UTM Zone ${utmZone}${hemisphere} → Transformed to EPSG:4326` : 'WGS84 Geographic (EPSG:4326)'}.`,
        recordCount: geoTransformation.features.length,
        status: geoTransformation.errors.length > 0 ? 'Warning' : 'Success',
        details: [
          `Geometries: ${[exportPoints && 'Points', exportLine && 'LineString', exportPolygon && 'Polygon'].filter(Boolean).join(', ')}`,
          `Skipped errors: ${geoTransformation.errors.length}`,
        ],
        outputFile: `${outputName}.${outputFormat.toLowerCase()}`,
      });

      notify('success', `${outputFormat} Generated`, `Downloaded "${outputName}.${outputFormat.toLowerCase()}".`);
    } catch (err) {
      notify('error', 'Generation Failed', err instanceof Error ? err.message : 'Unable to generate output.');
    }
  };

  const handlePreviewXml = () => {
    try {
      const xml =
        tab === 'kml-to-kmz' || tab === 'kmz-to-kml' || tab === 'kml-to-excel'
          ? loadedKmlXml
          : generateKmlXml(geoTransformation.features, {
              documentName: outputName || 'Survey_Export',
              pointColorHex: pointColor,
              lineColorHex: lineColor,
              lineWidth,
              polygonFillHex: polygonFill,
              polygonOpacity: 0.35,
              exportPoints,
              exportLine,
              exportPolygon,
              includeElevation,
            });
      if (!xml) {
        notify('warning', 'Nothing to Preview', 'Load or enter coordinates first.');
        return;
      }
      setCodeModal({
        title: 'OGC KML 2.2 XML Preview',
        subtitle: `WGS84 Geographic Output (${geoTransformation.features.length} features)`,
        content: xml,
        fileName: `${outputName || 'Survey_Export'}.kml`,
        language: 'KML',
      });
    } catch (err) {
      notify('error', 'Preview Error', err instanceof Error ? err.message : 'Cannot generate XML.');
    }
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-05" variant="gis" />
      <ActiveProjectBar
        toolNumber="05"
        suggestedInputSubfolder="01_Input/Excel"
        suggestedOutputSubfolder="03_Output/KML_KMZ"
        onApplyProjectContext={(proj) => {
          setUtmZone(proj.utmZone);
          setHemisphere(proj.hemisphere);
          notify('info', 'Project CRS Synced', `Applied UTM Zone ${proj.utmZone}${proj.hemisphere} from "${proj.projectName}".`);
        }}
      />

      {/* 5 Mode Tabs matching reference Image 6 & Prompt */}
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {(
          [
            ['excel-to-kml', 'Data Sheet to KML/KMZ'],
            ['cad-to-kml', 'AutoCAD (DXF) to KML/KMZ'],
            ['kml-to-excel', 'KML/KMZ to Excel'],
            ['kml-to-kmz', 'KML → KMZ'],
            ['kmz-to-kml', 'KMZ → KML'],
          ] as Array<[KmlTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              if (key === 'cad-to-kml') handleLoadFromCadWorkspace();
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-bold border transition-colors whitespace-nowrap ${
              tab === key
                ? 'bg-[#1a73e8] text-white border-[#0c4aa6] shadow-sm'
                : 'bg-[#0e3269] text-sky-100 border-[#255ca8] hover:bg-[#16468f]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT 4 COLS: Input & Settings */}
          <div className="xl:col-span-4 flex flex-col gap-2.5">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">1. Input Source</div>
              <div className="p-3 space-y-2 text-xs">
                <input ref={kmlFileInputRef} type="file" accept=".kml,.kmz" onChange={handleImportKmlOrKmz} className="hidden" />

                {tab === 'excel-to-kml' && (
                  <div className="space-y-2">
                    <div className="text-[11px] text-slate-600 font-mono truncate">
                      Source: <strong className="text-slate-900">{sourceFile}</strong>
                    </div>
                    <SpreadsheetDataConnector
                      compact
                      onLoadFromSheet={handleLoadFromSheet}
                      onPasteMatrix={handlePasteMatrix}
                    />
                  </div>
                )}

                {tab === 'cad-to-kml' && (
                  <div className="space-y-2">
                    <div className="text-[11px] text-slate-700">
                      Active CAD Workspace: <strong className="font-mono">{drawing.fileName}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={handleLoadFromCadWorkspace}
                      className="ess-btn-blue w-full py-1.5 rounded text-xs font-semibold"
                    >
                      Reload Geometry from CAD Workspace
                    </button>
                  </div>
                )}

                {(tab === 'kml-to-excel' || tab === 'kml-to-kmz' || tab === 'kmz-to-kml') && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={loadedKmlFileName || 'No KML/KMZ file selected...'}
                        className="ess-input flex-1 bg-slate-50 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => kmlFileInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded bg-amber-400 hover:bg-amber-500 border border-amber-600 text-slate-900"
                      >
                        <FolderOpen className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {tab === 'kml-to-kmz'
                        ? 'Select a .kml file to compress into a Google Earth .kmz ZIP package.'
                        : tab === 'kmz-to-kml'
                        ? 'Select a .kmz archive to extract its uncompressed .kml document.'
                        : 'Select any .kml or .kmz file to inspect placemarks and export to Excel.'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {(tab === 'excel-to-kml' || tab === 'cad-to-kml') && (
              <div className="ess-panel">
                <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. CRS & Styling Options</div>
                <div className="p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Output Format:</span>
                    <div className="flex gap-3">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input type="radio" checked={outputFormat === 'KML'} onChange={() => setOutputFormat('KML')} /> KML
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input type="radio" checked={outputFormat === 'KMZ'} onChange={() => setOutputFormat('KMZ')} /> KMZ
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Input Coordinate System (KML requires WGS84 Lat/Lon):
                    </label>
                    <select
                      value={inputCrs}
                      onChange={(e) => setInputCrs(e.target.value as 'WGS84_UTM' | 'WGS84_GEO')}
                      className="ess-input w-full text-xs"
                    >
                      <option value="WGS84_UTM">WGS84 UTM (Auto-Transform to Lat/Lon)</option>
                      <option value="WGS84_GEO">WGS84 Geographic (Lon=X, Lat=Y)</option>
                    </select>
                  </div>

                  {inputCrs === 'WGS84_UTM' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">UTM Zone</label>
                        <select
                          value={utmZone}
                          onChange={(e) => setUtmZone(parseInt(e.target.value, 10))}
                          className="ess-input w-full text-xs font-mono"
                        >
                          {Array.from({ length: 60 }, (_, i) => i + 1).map((z) => (
                            <option key={z} value={z}>
                              Zone {z}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">Hemisphere</label>
                        <select
                          value={hemisphere}
                          onChange={(e) => setHemisphere(e.target.value as 'N' | 'S')}
                          className="ess-input w-full text-xs"
                        >
                          <option value="N">North (N)</option>
                          <option value="S">South (S)</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="pt-1 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedStyling((v) => !v)}
                      className="flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline"
                    >
                      {showAdvancedStyling ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      Advanced Styling &amp; Geometry
                    </button>

                    {showAdvancedStyling && (
                      <div className="mt-2 space-y-2">
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600">Point Color</label>
                            <input type="color" value={pointColor} onChange={(e) => setPointColor(e.target.value)} className="w-full h-7 rounded cursor-pointer" />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600">Line Color</label>
                            <input type="color" value={lineColor} onChange={(e) => setLineColor(e.target.value)} className="w-full h-7 rounded cursor-pointer" />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600">Poly Fill</label>
                            <input type="color" value={polygonFill} onChange={(e) => setPolygonFill(e.target.value)} className="w-full h-7 rounded cursor-pointer" />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={exportPoints} onChange={(e) => setExportPoints(e.target.checked)} />
                            Export Points
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={exportLine} onChange={(e) => setExportLine(e.target.checked)} />
                            Connect Line
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={exportPolygon} onChange={(e) => setExportPolygon(e.target.checked)} />
                            Closed Polygon
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={includeElevation} onChange={(e) => setIncludeElevation(e.target.checked)} />
                            Elevation (Z)
                          </label>
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-semibold text-slate-700 shrink-0">Line Width:</label>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={lineWidth}
                            onChange={(e) => setLineWidth(parseFloat(e.target.value) || 3)}
                            className="ess-input w-20 text-xs font-mono"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">3. Output File Name</div>
              <div className="p-3 flex items-center gap-1.5 text-xs">
                <input
                  type="text"
                  value={outputName}
                  onChange={(e) => setOutputName(e.target.value)}
                  className="ess-input flex-1 font-mono text-xs"
                />
                <span className="font-mono font-bold text-blue-900">
                  .{tab === 'kml-to-excel' ? 'xlsx' : tab === 'kml-to-kmz' ? 'kmz' : tab === 'kmz-to-kml' ? 'kml' : outputFormat.toLowerCase()}
                </span>
              </div>
            </div>
          </div>

          {/* CENTER 4 COLS: Data Preview Table */}
          <div className="xl:col-span-4 ess-panel flex flex-col overflow-hidden">
            <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
              <span className="text-xs font-bold">
                WGS84 Preview Table ({geoTransformation.features.length} Features)
              </span>
              <Globe2 className="w-3.5 h-3.5 text-sky-200" />
            </div>

            {geoTransformation.errors.length > 0 && (
              <div className="px-3 py-1.5 bg-red-50 border-b border-red-200 text-[11px] text-red-700 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{geoTransformation.errors[0]}</span>
              </div>
            )}

            <div className="overflow-auto h-[370px]">
              <table className="ess-grid">
                <thead>
                  <tr>
                    <th className="w-8 text-center">#</th>
                    <th>Name</th>
                    <th className="text-right">Lat (°)</th>
                    <th className="text-right">Lon (°)</th>
                    <th className="text-right">Z (m)</th>
                  </tr>
                </thead>
                <tbody>
                  {geoTransformation.features.map((f, idx) => (
                    <tr key={f.id}>
                      <td className="text-center font-mono text-[11px]">{idx + 1}</td>
                      <td className="font-mono font-semibold">{f.name}</td>
                      <td className="text-right font-mono">{f.lat.toFixed(6)}</td>
                      <td className="text-right font-mono">{f.lon.toFixed(6)}</td>
                      <td className="text-right font-mono">{f.elevation.toFixed(2)}</td>
                    </tr>
                  ))}
                  {geoTransformation.features.length === 0 && (
                    <tr>
                      <td colSpan={5} className="text-center py-8 text-slate-500 text-xs">
                        {tab.startsWith('km')
                          ? 'Click the folder button to import a .kml or .kmz file.'
                          : 'No valid coordinates available.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT 4 COLS: Interactive Geographic Map Preview */}
          <div className="xl:col-span-4">
            <GeoMapPreview
              points={geoTransformation.features}
              showPoints={exportPoints || tab.startsWith('km')}
              showLine={exportLine || tab.startsWith('km')}
              showPolygon={exportPolygon}
              pointColor={pointColor}
              lineColor={lineColor}
              polygonFill={polygonFill}
              heightClass="h-[370px]"
            />
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="ess-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGenerateAndDownload}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
          >
            {tab === 'kml-to-excel' ? (
              <>
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export KML/KMZ to Excel
              </>
            ) : tab === 'kml-to-kmz' ? (
              <>
                <Archive className="w-3.5 h-3.5" /> Convert KML → KMZ
              </>
            ) : tab === 'kmz-to-kml' ? (
              <>
                <Download className="w-3.5 h-3.5" /> Extract KMZ → KML
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-white" /> Generate {outputFormat} File
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handlePreviewXml}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Preview KML XML
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setRows([]);
              setParsedKmlFeatures([]);
              setLoadedKmlXml('');
              setLoadedKmlFileName('');
              notify('info', 'Cleared', 'Cleared KML/KMZ workspace.');
            }}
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
