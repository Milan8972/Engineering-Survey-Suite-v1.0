import JSZip from 'jszip';
import {
  createSampleCadDrawing,
  SAMPLE_CONVERTER_POINTS,
  SAMPLE_DISTANCE_PAIRS,
  SAMPLE_KML_UTM_POINTS,
  SAMPLE_POLYLINE_VERTICES,
  SAMPLE_TEXT_POINTS,
  TOOLS_CATALOG,
} from '../data/toolsCatalog';
import { CadColorName, CadEntity, CadVertex, ToolId } from '../types/survey';
import {
  AdjustmentMethod,
  AutoLevelConfig,
  buildAutoLevelExcelBlob,
  computeAutoLevelFieldBook,
  DistanceInputMode,
  importAutoLevelFieldBookFile,
  ToleranceStandard,
} from './autoLevelService';
import {
  generateChainageScr,
  generateDimensionScr,
  generateDxfFromEntities,
  generatePatternScr,
  generatePolylineScr,
  generateTextPlotterScr,
  nextCadHandle,
  parseDxfFile,
} from './cadService';
import {
  calculateHorizontalDistance,
  computeLineDimension,
  computePolygonArea,
  computePolylineLength2D,
  computePolylineSegmentLengths,
  CustomPatternType,
  generateChainageStations,
  generatePatternAlongPolyline,
  latLonToUtm,
  parseChainageInput,
  parseDmsOrDecimal,
  utmToLatLon,
  validateLatLon,
  validateUtm,
} from './coordinateMath';
import {
  buildMultiSheetExcelBlob,
  ExcelSheetSpec,
  exportMultiSheetExcel,
  guessColumn,
  parseExcelOrCsvFile,
  triggerFileDownload,
} from './excelService';
import {
  createKmzBlob,
  generateKmlXml,
  KmlFeaturePoint,
  parseKmlXml,
  readKmlOrKmzFile,
} from './kmlService';
import { processInChunks } from './progressUtils';

export type BulkJobStatus = 'Pending' | 'Running' | 'Completed' | 'Failed' | 'Skipped' | 'Cancelled';

export interface BulkOutputArtifact {
  id: string;
  jobId: string;
  toolId: ToolId;
  sourceFile: string;
  folderPath: string;
  fileName: string;
  format: 'SCR' | 'DXF' | 'XLSX' | 'CSV' | 'KML' | 'KMZ';
  sizeBytes: number;
  blob: Blob;
  textPreview?: string;
  summary: string;
  createdAt: string;
}

export interface BulkJob {
  jobId: string;
  file: File;
  fileName: string;
  fileSize: number;
  toolId: ToolId;
  status: BulkJobStatus;
  progress: number;
  stageLabel?: string;
  processedRecords?: number;
  totalRecords?: number;
  outputs: BulkOutputArtifact[];
  error?: string;
  warning?: string;
  recordCount: number;
  durationMs: number;
  startedAt?: string;
  completedAt?: string;
  // Structured summary payload used for combined multi-file Excel reports (Tools 03, 04, 08, 10)
  combinedRows?: (string | number)[][];
  combinedHeaders?: string[];
  layerSummaryRows?: (string | number)[][];
}

export interface BulkToolSettings {
  // General batch settings
  outputFolder: string;
  workerLimit: number;
  serializeCadOps: boolean;
  allowOverwriteConfirmed: boolean;
  exportCombinedWorkbook: boolean;
  includeDxfWithScr: boolean;

  // Tool 01: Text Plotter
  t01Layer: string;
  t01Color: CadColorName;
  t01TextHeight: number;
  t01Rotation: number;
  t01TextStyle: string;
  t01PlotElevation: boolean;
  t01Prefix: string;

  // Tool 02: Polyline Creator
  t02PolyType: '2D' | '3D';
  t02Closed: boolean;
  t02Layer: string;
  t02Color: CadColorName;
  t02CreateVertexPoints: boolean;
  t02AddPointText: boolean;

  // Tool 03: Distance Calculator (Horizontal Distance Only)
  t03Decimals: number;

  // Tool 04: Coordinate Converter
  t04Direction: 'UTM_TO_GEO' | 'GEO_TO_UTM';
  t04Zone: number;
  t04Hemisphere: 'N' | 'S';
  t04AutoZone: boolean;
  t04Decimals: number;
  t04ExportMode: 'individual' | 'combined' | 'both';

  // Tool 05: KML/KMZ Converter
  t05Mode: 'coords-to-kml' | 'kml-to-kmz' | 'kmz-to-kml' | 'kml-to-excel';
  t05OutputFormat: 'KML' | 'KMZ';
  t05InputCrs: 'WGS84_UTM' | 'WGS84_GEO';
  t05UtmZone: number;
  t05Hemisphere: 'N' | 'S';
  t05ExportPoints: boolean;
  t05ExportLine: boolean;
  t05ExportPolygon: boolean;
  t05LineColor: string;

  // Tool 06: Chainage Generator
  t06StartChainage: string;
  t06Interval: number;
  t06IncludeEndPoint: boolean;
  t06TickLength: number;
  t06TextHeight: number;
  t06Layer: string;
  t06Color: CadColorName;

  // Tool 07: Line Dimensioning (Straight LINE only)
  t07DimStyle: string;
  t07TextHeight: number;
  t07OffsetDistance: number;
  t07Layer: string;
  t07Color: CadColorName;
  t07Decimals: number;

  // Tool 08: Polyline Coordinates to Excel
  t08Precision: number;
  t08IncludeSegmentLengths: boolean;
  t08SeparateSheetPerPolyline: boolean;

  // Tool 09: Custom Line Patterns
  t09PatternType: CustomPatternType;
  t09Spacing: number;
  t09Size: number;
  t09StartDistance: number;
  t09LateralOffset: number;
  t09Direction: 'Forward' | 'Reverse';
  t09Layer: string;
  t09Color: CadColorName;

  // Tool 10: Layer-Wise Coordinate Export
  t10Precision: number;
  t10IncludeElevation: boolean;
  t10SeparateSheetPerLayer: boolean;

  // Tool 11: Auto Level Fly Levelling
  t11DefaultStartRl: number;
  t11DefaultClosingRl: number;
  t11DistanceMode: DistanceInputMode;
  t11ToleranceStandard: ToleranceStandard;
  t11CustomToleranceCoeff: number;
  t11AdjustmentMethod: AdjustmentMethod;
  t11Precision: number;
}

export function createDefaultBulkSettings(defaultPrecision = 3, defaultUtmZone = 45, defaultHemisphere: 'N' | 'S' = 'N'): BulkToolSettings {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  return {
    outputFolder: `ESS_Batch_Output_${stamp}`,
    workerLimit: 2,
    serializeCadOps: true,
    allowOverwriteConfirmed: false,
    exportCombinedWorkbook: true,
    includeDxfWithScr: true,

    t01Layer: 'POINT_TEXT',
    t01Color: 'Yellow',
    t01TextHeight: 2.5,
    t01Rotation: 0,
    t01TextStyle: 'Standard',
    t01PlotElevation: true,
    t01Prefix: '',

    t02PolyType: '2D',
    t02Closed: false,
    t02Layer: 'SURVEY_PL',
    t02Color: 'Yellow',
    t02CreateVertexPoints: false,
    t02AddPointText: true,

    t03Decimals: defaultPrecision,

    t04Direction: 'UTM_TO_GEO',
    t04Zone: defaultUtmZone,
    t04Hemisphere: defaultHemisphere,
    t04AutoZone: true,
    t04Decimals: 6,
    t04ExportMode: 'both',

    t05Mode: 'coords-to-kml',
    t05OutputFormat: 'KMZ',
    t05InputCrs: 'WGS84_UTM',
    t05UtmZone: defaultUtmZone,
    t05Hemisphere: defaultHemisphere,
    t05ExportPoints: true,
    t05ExportLine: true,
    t05ExportPolygon: false,
    t05LineColor: '#facc15',

    t06StartChainage: '0+000.000',
    t06Interval: 100,
    t06IncludeEndPoint: true,
    t06TickLength: 6.0,
    t06TextHeight: 2.5,
    t06Layer: 'CHAINAGE',
    t06Color: 'Yellow',

    t07DimStyle: 'Standard',
    t07TextHeight: 2.5,
    t07OffsetDistance: 4.5,
    t07Layer: 'DIMENSION',
    t07Color: 'Cyan',
    t07Decimals: defaultPrecision,

    t08Precision: defaultPrecision,
    t08IncludeSegmentLengths: true,
    t08SeparateSheetPerPolyline: false,

    t09PatternType: 'Zigzag',
    t09Spacing: 35,
    t09Size: 12,
    t09StartDistance: 0,
    t09LateralOffset: 0,
    t09Direction: 'Forward',
    t09Layer: 'PATTERN_LINE',
    t09Color: 'Yellow',

    t10Precision: defaultPrecision,
    t10IncludeElevation: true,
    t10SeparateSheetPerLayer: true,

    t11DefaultStartRl: 100.0,
    t11DefaultClosingRl: 99.316,
    t11DistanceMode: 'INCREMENTAL',
    t11ToleranceStandard: '12_SQRT_K',
    t11CustomToleranceCoeff: 12,
    t11AdjustmentMethod: 'PROPORTIONAL_DISTANCE',
    t11Precision: defaultPrecision,
  };
}

export function getToolInputSpec(toolId: ToolId, t05Mode?: BulkToolSettings['t05Mode']): {
  accept: string;
  label: string;
  isCadDrawingTool: boolean;
} {
  switch (toolId) {
    case 'tool-01':
    case 'tool-02':
    case 'tool-03':
    case 'tool-04':
      return { accept: '.xlsx,.xls,.csv,.txt', label: 'Excel (.xlsx, .xls) or CSV (.csv)', isCadDrawingTool: false };
    case 'tool-05':
      if (t05Mode === 'kml-to-kmz') return { accept: '.kml', label: 'Google Earth KML (.kml)', isCadDrawingTool: false };
      if (t05Mode === 'kmz-to-kml') return { accept: '.kmz', label: 'Compressed KMZ (.kmz)', isCadDrawingTool: false };
      if (t05Mode === 'kml-to-excel') return { accept: '.kml,.kmz', label: 'KML or KMZ (.kml, .kmz)', isCadDrawingTool: false };
      return { accept: '.xlsx,.xls,.csv,.kml,.kmz', label: 'Excel/CSV or KML/KMZ', isCadDrawingTool: false };
    case 'tool-06':
      return { accept: '.xlsx,.xls,.csv,.dxf', label: 'Alignment Excel/CSV or ASCII DXF (.dxf)', isCadDrawingTool: false };
    case 'tool-07':
    case 'tool-08':
    case 'tool-09':
    case 'tool-10':
      return { accept: '.dxf,.dwg', label: 'AutoCAD ASCII DXF (.dxf) [DWG requires DXF export]', isCadDrawingTool: true };
    case 'tool-11':
      return { accept: '.xlsx,.xls,.csv,.txt', label: 'Auto Level Field Book (.xlsx, .xls, .csv)', isCadDrawingTool: false };
    case 'tool-12':
    case 'tool-13':
      return { accept: '.xlsx,.xls,.csv', label: 'Open Tool 12 / Tool 13 directly', isCadDrawingTool: false };
  }
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}

function sanitizeFolder(folder: string): string {
  return (folder.trim().replace(/[<>:"|?*]/g, '_') || 'ESS_Batch_Output').replace(/^\/+|\/+$/g, '');
}

/**
 * Guarantee unique non-colliding output filenames inside the batch output folder
 */
export function allocateUniqueFileName(base: string, ext: string, usedNames: Set<string>): string {
  const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
  const cleanBase = base.replace(/[<>:"/\\|?*]/g, '_');
  let candidate = `${cleanBase}${cleanExt}`;
  let idx = 1;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${cleanBase}_${idx++}${cleanExt}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function makeArtifact(
  jobId: string,
  toolId: ToolId,
  sourceFile: string,
  folderPath: string,
  fileName: string,
  format: BulkOutputArtifact['format'],
  blob: Blob,
  summary: string,
  textPreview?: string
): BulkOutputArtifact {
  return {
    id: `art-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    jobId,
    toolId,
    sourceFile,
    folderPath,
    fileName,
    format,
    sizeBytes: blob.size,
    blob,
    textPreview,
    summary,
    createdAt: new Date().toLocaleTimeString(),
  };
}

// Small async yield so progress bars and Pause/Cancel buttons remain 100% responsive even on large queues
const yieldUi = (ms = 45) => new Promise<void>((res) => setTimeout(res, ms));

export interface SingleJobResult {
  outputs: BulkOutputArtifact[];
  recordCount: number;
  warning?: string;
  combinedHeaders?: string[];
  combinedRows?: (string | number)[][];
  layerSummaryRows?: (string | number)[][];
}

export type BulkProgressCallback = (
  pct: number,
  meta?: { stage?: string; processedRecords?: number; totalRecords?: number }
) => void;

async function parseBulkWorkbook(file: File, onProgress: BulkProgressCallback) {
  return parseExcelOrCsvFile(file, {
    onProgress: (pct, _detail, metrics) => {
      const scaled = 10 + Math.round((pct / 100) * 35);
      onProgress(scaled, {
        stage: metrics?.stage || 'Parsing Input File',
        processedRecords: metrics?.processed,
        totalRecords: metrics?.total,
      });
    },
  });
}

/**
 * Execute one Bulk Job using the EXACT underlying tool services & math engines
 */
export async function processSingleBulkJob(
  job: BulkJob,
  cfg: BulkToolSettings,
  usedOutputNames: Set<string>,
  onProgress: BulkProgressCallback
): Promise<SingleJobResult> {
  const folder = sanitizeFolder(cfg.outputFolder);
  const baseName = stripExt(job.fileName);

  onProgress(8, { stage: 'Validating Input File' });
  await yieldUi(16);

  // Basic file validation
  if (!job.file || job.file.size === 0) {
    throw new Error(`Input file "${job.fileName}" is empty (0 bytes) and cannot be processed.`);
  }

  switch (job.toolId) {
    // =========================================================================
    // TOOL 01 – AutoCAD Text Plotter
    // =========================================================================
    case 'tool-01': {
      const wb = await parseBulkWorkbook(job.file, onProgress);
      onProgress(45, { stage: 'Validating Point Coordinates' });
      await yieldUi(16);

      const sh = wb.sheets[wb.sheetNames[0]];
      if (!sh || sh.rows.length === 0) {
        throw new Error(`Worksheet "${wb.sheetNames[0]}" contains no coordinate records.`);
      }

      const eCol = guessColumn(sh.headers, [/^easting/i, /^x$/i, /\(x\)/i, /^e$/i]);
      const nCol = guessColumn(sh.headers, [/^northing/i, /^y$/i, /\(y\)/i, /^n$/i]);
      const tCol = guessColumn(sh.headers, [/point/i, /text/i, /label/i, /id/i, /name/i]);
      const zCol = guessColumn(sh.headers, [/elev/i, /^z$/i, /^rl/i, /level/i]);

      const records: Array<{ x: number; y: number; z?: number; text: string }> = [];
      let skipped = 0;
      const seenCoords = new Set<string>();
      let dupCoords = 0;

      const parsedRows = await processInChunks(
        sh.rows,
        {
          chunkSize: 3000,
          stageLabel: 'Validating Coordinates',
          onProgress: (pct, _msg, metrics) => {
            onProgress(45 + Math.round((pct / 100) * 30), {
              stage: 'Validating & Formatting Labels',
              processedRecords: metrics?.processed,
              totalRecords: metrics?.total,
            });
          },
        },
        (r) => {
          const x = parseFloat(String(r[eCol] ?? ''));
          const y = parseFloat(String(r[nCol] ?? ''));
          const z = zCol ? parseFloat(String(r[zCol] ?? '')) : NaN;
          const rawText = String(r[tCol] ?? '').trim();
          if (!Number.isFinite(x) || !Number.isFinite(y) || !rawText) {
            return null;
          }
          let text = `${cfg.t01Prefix}${rawText}`;
          if (cfg.t01PlotElevation && Number.isFinite(z)) {
            text = `${text} RL:${z.toFixed(3)}`;
          }
          return { x, y, z: Number.isFinite(z) ? z : undefined, text };
        }
      );

      for (const rec of parsedRows) {
        if (!rec) {
          skipped++;
          continue;
        }
        const key = `${rec.x.toFixed(3)},${rec.y.toFixed(3)}`;
        if (seenCoords.has(key)) dupCoords++;
        seenCoords.add(key);
        records.push(rec);
      }

      if (records.length === 0) {
        throw new Error(`No valid numeric Easting/Northing/Text rows found in "${job.fileName}".`);
      }

      onProgress(78, { stage: 'Generating AutoCAD SCR & DXF', processedRecords: records.length, totalRecords: records.length });
      await yieldUi(16);

      const scr = generateTextPlotterScr(records, {
        layer: cfg.t01Layer || 'POINT_TEXT',
        color: cfg.t01Color,
        textHeight: cfg.t01TextHeight,
        rotation: cfg.t01Rotation,
        textStyle: cfg.t01TextStyle,
        createLayer: true,
        plotPointMarker: true,
        zoomExtents: true,
      });

      const outputs: BulkOutputArtifact[] = [];
      const scrName = allocateUniqueFileName(`${baseName}_TextPlot`, '.scr', usedOutputNames);
      outputs.push(
        makeArtifact(
          job.jobId,
          job.toolId,
          job.fileName,
          folder,
          scrName,
          'SCR',
          new Blob([scr], { type: 'text/plain;charset=utf-8' }),
          `${records.length} text labels on layer ${cfg.t01Layer}`,
          scr
        )
      );

      if (cfg.includeDxfWithScr) {
        const ents: CadEntity[] = records.map((r, i) => ({
          id: `b01-${i}`,
          handle: nextCadHandle(),
          type: 'TEXT',
          layer: cfg.t01Layer || 'POINT_TEXT',
          color: cfg.t01Color,
          x: r.x,
          y: r.y,
          z: r.z ?? 0,
          text: r.text,
          textHeight: cfg.t01TextHeight,
          rotation: cfg.t01Rotation,
        }));
        const dxf = generateDxfFromEntities(ents);
        const dxfName = allocateUniqueFileName(`${baseName}_TextPlot`, '.dxf', usedOutputNames);
        outputs.push(
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            dxfName,
            'DXF',
            new Blob([dxf], { type: 'application/dxf;charset=utf-8' }),
            `${records.length} CAD TEXT entities`,
            dxf
          )
        );
      }

      onProgress(100);
      const warns: string[] = [];
      if (skipped > 0) warns.push(`${skipped} invalid row(s) skipped`);
      if (dupCoords > 0) warns.push(`${dupCoords} duplicate coordinate(s) detected`);
      return { outputs, recordCount: records.length, warning: warns.join('; ') || undefined };
    }

    // =========================================================================
    // TOOL 02 – AutoCAD Polyline Creator
    // =========================================================================
    case 'tool-02': {
      const wb = await parseExcelOrCsvFile(job.file);
      onProgress(35);
      await yieldUi();

      const sh = wb.sheets[wb.sheetNames[0]];
      const eCol = guessColumn(sh.headers, [/^easting/i, /^x$/i, /\(x\)/i, /^e$/i]);
      const nCol = guessColumn(sh.headers, [/^northing/i, /^y$/i, /\(y\)/i, /^n$/i]);
      const zCol = guessColumn(sh.headers, [/elev/i, /^z$/i, /^rl/i]);
      const pCol = guessColumn(sh.headers, [/point/i, /id/i, /name/i]);

      const verts: Array<{ id: string; x: number; y: number; z: number }> = [];
      let skipped = 0;
      sh.rows.forEach((r, idx) => {
        const x = parseFloat(String(r[eCol] ?? ''));
        const y = parseFloat(String(r[nCol] ?? ''));
        const z = zCol ? parseFloat(String(r[zCol] ?? '0')) : 0;
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          skipped++;
          return;
        }
        verts.push({
          id: String(r[pCol] ?? `P${idx + 1}`),
          x,
          y,
          z: Number.isFinite(z) ? z : 0,
        });
      });

      if (verts.length < 2) {
        throw new Error(`"${job.fileName}" has fewer than 2 valid coordinate vertices (${verts.length} valid).`);
      }

      const len = computePolylineLength2D(verts, cfg.t02Closed);
      const area = cfg.t02Closed && verts.length >= 3 ? computePolygonArea(verts) : 0;

      onProgress(70);
      await yieldUi();

      const scr = generatePolylineScr(verts, {
        is3D: cfg.t02PolyType === '3D',
        closed: cfg.t02Closed,
        layer: cfg.t02Layer || 'SURVEY_PL',
        color: cfg.t02Color,
        createVertexPoints: cfg.t02CreateVertexPoints,
        addPointText: cfg.t02AddPointText,
        textHeight: 2.0,
        textOffset: 1.0,
      });

      const outputs: BulkOutputArtifact[] = [];
      const scrName = allocateUniqueFileName(`${baseName}_Polyline`, '.scr', usedOutputNames);
      outputs.push(
        makeArtifact(
          job.jobId,
          job.toolId,
          job.fileName,
          folder,
          scrName,
          'SCR',
          new Blob([scr], { type: 'text/plain;charset=utf-8' }),
          `${cfg.t02PolyType} ${cfg.t02Closed ? 'Closed' : 'Open'} Polyline · ${verts.length} pts · ${len.toFixed(3)} m${area ? ` · Area ${area.toFixed(2)} m²` : ''}`,
          scr
        )
      );

      if (cfg.includeDxfWithScr) {
        const dxf = generateDxfFromEntities([
          {
            id: `b02-${job.jobId}`,
            handle: nextCadHandle(),
            type: 'LWPOLYLINE',
            layer: cfg.t02Layer || 'SURVEY_PL',
            color: cfg.t02Color,
            closed: cfg.t02Closed,
            is3D: cfg.t02PolyType === '3D',
            vertices: verts.map((v) => ({ x: v.x, y: v.y, z: v.z })),
          },
        ]);
        const dxfName = allocateUniqueFileName(`${baseName}_Polyline`, '.dxf', usedOutputNames);
        outputs.push(
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            dxfName,
            'DXF',
            new Blob([dxf], { type: 'application/dxf;charset=utf-8' }),
            `${verts.length} vertex CAD Polyline (${len.toFixed(3)} m)`,
            dxf
          )
        );
      }

      onProgress(100);
      return {
        outputs,
        recordCount: verts.length,
        warning: skipped > 0 ? `${skipped} invalid vertex row(s) skipped` : undefined,
      };
    }

    // =========================================================================
    // TOOL 03 – Coordinate Distance Calculator (STRICTLY Horizontal Distance Only)
    // =========================================================================
    case 'tool-03': {
      const wb = await parseExcelOrCsvFile(job.file);
      onProgress(40);
      await yieldUi();

      const sh = wb.sheets[wb.sheetNames[0]];
      if (!sh || sh.rows.length === 0) {
        throw new Error(`No coordinate records found in "${job.fileName}".`);
      }

      const hasPairs = sh.headers.some((h) => /e2|x2|easting.*2/i.test(h));
      const rowsOut: (string | number)[][] = [];
      let skipped = 0;

      if (hasPairs) {
        const e1c = guessColumn(sh.headers, [/e1|x1|easting.*1/i]);
        const n1c = guessColumn(sh.headers, [/n1|y1|northing.*1/i]);
        const e2c = guessColumn(sh.headers, [/e2|x2|easting.*2/i]);
        const n2c = guessColumn(sh.headers, [/n2|y2|northing.*2/i]);
        const f1c = guessColumn(sh.headers, [/from|p1|point.*1/i]);
        const f2c = guessColumn(sh.headers, [/to|p2|point.*2/i]);

        sh.rows.forEach((r, idx) => {
          const e1 = parseFloat(String(r[e1c] ?? ''));
          const n1 = parseFloat(String(r[n1c] ?? ''));
          const e2 = parseFloat(String(r[e2c] ?? ''));
          const n2 = parseFloat(String(r[n2c] ?? ''));
          if (!Number.isFinite(e1) || !Number.isFinite(n1) || !Number.isFinite(e2) || !Number.isFinite(n2)) {
            skipped++;
            return;
          }
          const d = calculateHorizontalDistance(e1, n1, e2, n2);
          rowsOut.push([
            job.fileName,
            idx + 1,
            String(r[f1c] ?? `P${idx * 2 + 1}`),
            e1.toFixed(cfg.t03Decimals),
            n1.toFixed(cfg.t03Decimals),
            String(r[f2c] ?? `P${idx * 2 + 2}`),
            e2.toFixed(cfg.t03Decimals),
            n2.toFixed(cfg.t03Decimals),
            d.deltaE.toFixed(cfg.t03Decimals),
            d.deltaN.toFixed(cfg.t03Decimals),
            d.horizontalDistance.toFixed(cfg.t03Decimals),
          ]);
        });
      } else {
        const ec = guessColumn(sh.headers, [/easting|^x$|^e$/i]);
        const nc = guessColumn(sh.headers, [/northing|^y$|^n$/i]);
        const pc = guessColumn(sh.headers, [/point|id|name/i]);
        for (let i = 0; i < sh.rows.length - 1; i++) {
          const e1 = parseFloat(String(sh.rows[i][ec] ?? ''));
          const n1 = parseFloat(String(sh.rows[i][nc] ?? ''));
          const e2 = parseFloat(String(sh.rows[i + 1][ec] ?? ''));
          const n2 = parseFloat(String(sh.rows[i + 1][nc] ?? ''));
          if (!Number.isFinite(e1) || !Number.isFinite(n1) || !Number.isFinite(e2) || !Number.isFinite(n2)) {
            skipped++;
            continue;
          }
          const d = calculateHorizontalDistance(e1, n1, e2, n2);
          rowsOut.push([
            job.fileName,
            i + 1,
            String(sh.rows[i][pc] ?? `P${i + 1}`),
            e1.toFixed(cfg.t03Decimals),
            n1.toFixed(cfg.t03Decimals),
            String(sh.rows[i + 1][pc] ?? `P${i + 2}`),
            e2.toFixed(cfg.t03Decimals),
            n2.toFixed(cfg.t03Decimals),
            d.deltaE.toFixed(cfg.t03Decimals),
            d.deltaN.toFixed(cfg.t03Decimals),
            d.horizontalDistance.toFixed(cfg.t03Decimals),
          ]);
        }
      }

      if (rowsOut.length === 0) {
        throw new Error(`No valid coordinate pairs found in "${job.fileName}" for horizontal distance calculation.`);
      }

      const headers = [
        'Source File',
        'Pair #',
        'From',
        'E1 (m)',
        'N1 (m)',
        'To',
        'E2 (m)',
        'N2 (m)',
        'ΔE (m)',
        'ΔN (m)',
        'Horizontal Distance (m)',
      ];

      onProgress(80);
      await yieldUi();

      const blob = buildMultiSheetExcelBlob([{ name: 'Horizontal_Distances', headers, rows: rowsOut }]);
      const outName = allocateUniqueFileName(`${baseName}_Distances`, '.xlsx', usedOutputNames);

      onProgress(100);
      return {
        outputs: [
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            outName,
            'XLSX',
            blob,
            `${rowsOut.length} horizontal distance pair(s) computed`
          ),
        ],
        recordCount: rowsOut.length,
        warning: skipped > 0 ? `${skipped} invalid pair(s) skipped` : undefined,
        combinedHeaders: headers,
        combinedRows: rowsOut,
      };
    }

    // =========================================================================
    // TOOL 04 – Coordinate Converter (WGS84 UTM <-> Lat/Lon)
    // =========================================================================
    case 'tool-04': {
      const wb = await parseBulkWorkbook(job.file, onProgress);
      onProgress(45, { stage: 'Transforming WGS84 / UTM Coordinates' });
      await yieldUi(16);

      const sh = wb.sheets[wb.sheetNames[0]];
      const pCol = guessColumn(sh.headers, [/point|id|name/i]);
      const c1 =
        cfg.t04Direction === 'UTM_TO_GEO'
          ? guessColumn(sh.headers, [/easting|^x$|^e$/i])
          : guessColumn(sh.headers, [/lat/i]);
      const c2 =
        cfg.t04Direction === 'UTM_TO_GEO'
          ? guessColumn(sh.headers, [/northing|^y$|^n$/i])
          : guessColumn(sh.headers, [/lon|lng/i]);

      const headers =
        cfg.t04Direction === 'UTM_TO_GEO'
          ? ['Source File', 'Point ID', 'Input Easting (m)', 'Input Northing (m)', 'UTM Zone', 'Latitude (WGS84)', 'Longitude (WGS84)', 'Latitude (DMS)', 'Longitude (DMS)', 'CRS']
          : ['Source File', 'Point ID', 'Input Latitude', 'Input Longitude', 'Output Easting (m)', 'Output Northing (m)', 'UTM Zone', 'CRS'];

      const rowsOut: (string | number)[][] = [];
      let skipped = 0;

      const convertedRows = await processInChunks(
        sh.rows,
        {
          chunkSize: 2500,
          stageLabel: cfg.t04Direction === 'UTM_TO_GEO' ? 'UTM → WGS84 Lat/Lon' : 'WGS84 Lat/Lon → UTM',
          onProgress: (pct, _msg, metrics) => {
            onProgress(45 + Math.round((pct / 100) * 35), {
              stage: metrics?.stage,
              processedRecords: metrics?.processed,
              totalRecords: metrics?.total,
            });
          },
        },
        (r, idx): (string | number)[] | null => {
          const ptId = String(r[pCol] ?? `P${idx + 1}`);
          if (cfg.t04Direction === 'UTM_TO_GEO') {
            const e = parseFloat(String(r[c1] ?? ''));
            const n = parseFloat(String(r[c2] ?? ''));
            if (validateUtm(e, n, cfg.t04Zone)) {
              return null;
            }
            const geo = utmToLatLon(e, n, cfg.t04Zone, cfg.t04Hemisphere);
            return [
              job.fileName,
              ptId,
              e.toFixed(3),
              n.toFixed(3),
              `${cfg.t04Zone}${cfg.t04Hemisphere}`,
              geo.latitude.toFixed(cfg.t04Decimals),
              geo.longitude.toFixed(cfg.t04Decimals),
              geo.latDms,
              geo.lonDms,
              `WGS84 (EPSG:4326)`,
            ];
          }
          const lat = parseDmsOrDecimal(String(r[c1] ?? ''));
          const lon = parseDmsOrDecimal(String(r[c2] ?? ''));
          if (validateLatLon(lat, lon)) {
            return null;
          }
          const utm = latLonToUtm(lat, lon, cfg.t04AutoZone ? undefined : cfg.t04Zone);
          return [
            job.fileName,
            ptId,
            lat.toFixed(cfg.t04Decimals),
            lon.toFixed(cfg.t04Decimals),
            utm.easting.toFixed(3),
            utm.northing.toFixed(3),
            `${utm.zone}${utm.hemisphere}`,
            `WGS84 (${utm.epsg})`,
          ];
        }
      );

      for (const row of convertedRows) {
        if (!row) {
          skipped++;
        } else {
          rowsOut.push(row);
        }
      }

      if (rowsOut.length === 0) {
        throw new Error(`No valid coordinates found in "${job.fileName}" for WGS84 ${cfg.t04Direction} conversion.`);
      }

      onProgress(84, { stage: 'Building Converted XLSX', processedRecords: rowsOut.length, totalRecords: rowsOut.length });
      await yieldUi(16);

      const outputs: BulkOutputArtifact[] = [];
      if (cfg.t04ExportMode === 'individual' || cfg.t04ExportMode === 'both') {
        const blob = buildMultiSheetExcelBlob([{ name: 'Converted_WGS84', headers, rows: rowsOut }]);
        const outName = allocateUniqueFileName(`${baseName}_Converted`, '.xlsx', usedOutputNames);
        outputs.push(
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            outName,
            'XLSX',
            blob,
            `${rowsOut.length} coordinates converted (WGS84 Zone ${cfg.t04Zone}${cfg.t04Hemisphere})`
          )
        );
      }

      onProgress(100);
      return {
        outputs,
        recordCount: rowsOut.length,
        warning: skipped > 0 ? `${skipped} out-of-range coordinate row(s) skipped` : undefined,
        combinedHeaders: headers,
        combinedRows: rowsOut,
      };
    }

    // =========================================================================
    // TOOL 05 – KML / KMZ Converter & Generator
    // =========================================================================
    case 'tool-05': {
      const lower = job.fileName.toLowerCase();
      if (cfg.t05Mode === 'kml-to-kmz') {
        const { kmlXml } = await readKmlOrKmzFile(job.file);
        const feats = parseKmlXml(kmlXml);
        onProgress(65);
        await yieldUi();
        const blob = await createKmzBlob(kmlXml);
        const outName = allocateUniqueFileName(baseName, '.kmz', usedOutputNames);
        onProgress(100);
        return {
          outputs: [
            makeArtifact(
              job.jobId,
              job.toolId,
              job.fileName,
              folder,
              outName,
              'KMZ',
              blob,
              `Compressed KML → KMZ (${feats.length} features)`
            ),
          ],
          recordCount: feats.length,
        };
      }

      if (cfg.t05Mode === 'kmz-to-kml') {
        const { kmlXml } = await readKmlOrKmzFile(job.file);
        const feats = parseKmlXml(kmlXml);
        onProgress(65);
        await yieldUi();
        const outName = allocateUniqueFileName(baseName, '.kml', usedOutputNames);
        onProgress(100);
        return {
          outputs: [
            makeArtifact(
              job.jobId,
              job.toolId,
              job.fileName,
              folder,
              outName,
              'KML',
              new Blob([kmlXml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }),
              `Extracted KMZ → KML (${feats.length} features)`,
              kmlXml
            ),
          ],
          recordCount: feats.length,
        };
      }

      if (cfg.t05Mode === 'kml-to-excel' || lower.endsWith('.kml') || lower.endsWith('.kmz')) {
        const { kmlXml } = await readKmlOrKmzFile(job.file);
        const feats = parseKmlXml(kmlXml);
        onProgress(65);
        await yieldUi();
        const headers = ['#', 'Name', 'Geometry', 'Latitude (WGS84)', 'Longitude (WGS84)', 'Elevation (m)', 'Description'];
        const data = feats.map((f, i) => [
          i + 1,
          f.name,
          f.geometryType,
          f.lat.toFixed(7),
          f.lon.toFixed(7),
          f.elevation.toFixed(3),
          f.description,
        ]);
        const blob = buildMultiSheetExcelBlob([{ name: 'KML_Coordinates', headers, rows: data }]);
        const outName = allocateUniqueFileName(`${baseName}_Extracted`, '.xlsx', usedOutputNames);
        onProgress(100);
        return {
          outputs: [
            makeArtifact(
              job.jobId,
              job.toolId,
              job.fileName,
              folder,
              outName,
              'XLSX',
              blob,
              `Extracted ${feats.length} WGS84 placemark coordinates to Excel`
            ),
          ],
          recordCount: feats.length,
        };
      }

      // Excel/CSV -> KML/KMZ
      const wb = await parseExcelOrCsvFile(job.file);
      onProgress(40);
      await yieldUi();

      const sh = wb.sheets[wb.sheetNames[0]];
      const pCol = guessColumn(sh.headers, [/point|id|name/i]);
      const xCol = guessColumn(sh.headers, [/easting|lon|lng|^x$/i]);
      const yCol = guessColumn(sh.headers, [/northing|lat|^y$/i]);
      const zCol = guessColumn(sh.headers, [/elev|^rl|^z$/i]);
      const dCol = guessColumn(sh.headers, [/desc|remark|note/i]);

      const features: KmlFeaturePoint[] = [];
      let skipped = 0;

      sh.rows.forEach((r, idx) => {
        const a = parseFloat(String(r[xCol] ?? ''));
        const b = parseFloat(String(r[yCol] ?? ''));
        const z = zCol ? parseFloat(String(r[zCol] ?? '0')) : 0;
        if (!Number.isFinite(a) || !Number.isFinite(b)) {
          skipped++;
          return;
        }
        if (cfg.t05InputCrs === 'WGS84_UTM') {
          if (validateUtm(a, b, cfg.t05UtmZone)) {
            skipped++;
            return;
          }
          const geo = utmToLatLon(a, b, cfg.t05UtmZone, cfg.t05Hemisphere);
          features.push({
            id: `f-${idx}`,
            name: String(r[pCol] ?? `P${idx + 1}`),
            description: dCol ? String(r[dCol] ?? '') : '',
            lat: geo.latitude,
            lon: geo.longitude,
            elevation: Number.isFinite(z) ? z : 0,
            geometryType: 'Point',
          });
        } else {
          if (validateLatLon(b, a)) {
            skipped++;
            return;
          }
          features.push({
            id: `f-${idx}`,
            name: String(r[pCol] ?? `P${idx + 1}`),
            description: dCol ? String(r[dCol] ?? '') : '',
            lat: b,
            lon: a,
            elevation: Number.isFinite(z) ? z : 0,
            geometryType: 'Point',
          });
        }
      });

      if (features.length === 0) {
        throw new Error(`No valid WGS84 coordinates found in "${job.fileName}".`);
      }

      const xml = generateKmlXml(features, {
        documentName: baseName,
        pointColorHex: '#ef4444',
        lineColorHex: cfg.t05LineColor,
        lineWidth: 3,
        polygonFillHex: '#22c55e',
        polygonOpacity: 0.35,
        exportPoints: cfg.t05ExportPoints,
        exportLine: cfg.t05ExportLine,
        exportPolygon: cfg.t05ExportPolygon,
        includeElevation: true,
      });

      onProgress(80);
      await yieldUi();

      const blob =
        cfg.t05OutputFormat === 'KMZ'
          ? await createKmzBlob(xml)
          : new Blob([xml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' });
      const outName = allocateUniqueFileName(
        `${baseName}_GIS`,
        cfg.t05OutputFormat === 'KMZ' ? '.kmz' : '.kml',
        usedOutputNames
      );

      onProgress(100);
      return {
        outputs: [
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            outName,
            cfg.t05OutputFormat,
            blob,
            `${features.length} WGS84 features exported to ${cfg.t05OutputFormat}`,
            cfg.t05OutputFormat === 'KML' ? xml : undefined
          ),
        ],
        recordCount: features.length,
        warning: skipped > 0 ? `${skipped} invalid coordinate row(s) skipped` : undefined,
      };
    }

    // =========================================================================
    // TOOL 06 – AutoCAD Chainage Generator
    // =========================================================================
    case 'tool-06': {
      let verts: CadVertex[] = [];
      let closed = false;

      if (job.fileName.toLowerCase().endsWith('.dxf')) {
        const dxf = await parseDxfFile(job.file);
        const poly = dxf.entities.find((e) => e.type === 'LWPOLYLINE' && e.vertices && e.vertices.length >= 2);
        if (!poly || !poly.vertices) {
          throw new Error(`No supported LWPOLYLINE alignment found in "${job.fileName}".`);
        }
        verts = poly.vertices;
        closed = Boolean(poly.closed);
      } else {
        const wb = await parseExcelOrCsvFile(job.file);
        const sh = wb.sheets[wb.sheetNames[0]];
        const eCol = guessColumn(sh.headers, [/easting|^x$|^e$/i]);
        const nCol = guessColumn(sh.headers, [/northing|^y$|^n$/i]);
        const zCol = guessColumn(sh.headers, [/elev|^rl|^z$/i]);
        for (const r of sh.rows) {
          const x = parseFloat(String(r[eCol] ?? ''));
          const y = parseFloat(String(r[nCol] ?? ''));
          const z = zCol ? parseFloat(String(r[zCol] ?? '0')) : 0;
          if (Number.isFinite(x) && Number.isFinite(y)) {
            verts.push({ x, y, z: Number.isFinite(z) ? z : 0 });
          }
        }
      }

      if (verts.length < 2) {
        throw new Error(`Alignment "${job.fileName}" has fewer than 2 valid coordinates.`);
      }

      onProgress(45);
      await yieldUi();

      const startM = parseChainageInput(cfg.t06StartChainage);
      if (!Number.isFinite(startM) || cfg.t06Interval <= 0) {
        throw new Error('Invalid Starting Chainage or Interval setting.');
      }

      const stations = generateChainageStations(
        verts,
        startM,
        cfg.t06Interval,
        null,
        cfg.t06IncludeEndPoint,
        cfg.t06TickLength,
        closed
      );

      if (stations.length === 0) {
        throw new Error(`Alignment "${job.fileName}" has zero 2D plan length.`);
      }

      onProgress(75);
      await yieldUi();

      const scr = generateChainageScr(stations, {
        layer: cfg.t06Layer || 'CHAINAGE',
        color: cfg.t06Color,
        textHeight: cfg.t06TextHeight,
        createPoints: true,
        createMarkers: true,
        createLabels: true,
        createTicks: true,
        rotationMode: 'Perpendicular',
        fixedAngle: 90,
      });

      const excelBlob = buildMultiSheetExcelBlob([
        {
          name: 'Chainage_Stations',
          headers: ['Sl. No.', 'Chainage', 'Easting (m)', 'Northing (m)', 'Level (m)', 'Segment (m)', 'Cumulative (m)'],
          rows: stations.map((s) => [
            s.index,
            s.chainageLabel,
            s.easting.toFixed(3),
            s.northing.toFixed(3),
            s.elevation.toFixed(3),
            s.index === 1 ? '-' : s.segmentLength.toFixed(3),
            s.cumulativeLength.toFixed(3),
          ]),
        },
      ]);

      const scrName = allocateUniqueFileName(`${baseName}_Chainage`, '.scr', usedOutputNames);
      const xlsName = allocateUniqueFileName(`${baseName}_Chainage`, '.xlsx', usedOutputNames);

      onProgress(100);
      return {
        outputs: [
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            scrName,
            'SCR',
            new Blob([scr], { type: 'text/plain;charset=utf-8' }),
            `${stations.length} stations (${stations[0].chainageLabel} → ${stations[stations.length - 1].chainageLabel})`,
            scr
          ),
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            xlsName,
            'XLSX',
            excelBlob,
            `Chainage schedule Excel (${stations.length} stations, 2D plan distance)`
          ),
        ],
        recordCount: stations.length,
      };
    }

    // =========================================================================
    // TOOL 07 – Automatic Line Dimensioning (Straight LINE entities only)
    // =========================================================================
    case 'tool-07': {
      const dxf = await parseDxfFile(job.file);
      onProgress(40);
      await yieldUi();

      const straightLines = dxf.entities.filter(
        (e) => e.type === 'LINE' && e.x1 !== undefined && e.y1 !== undefined && e.x2 !== undefined && e.y2 !== undefined
      );
      const excluded = dxf.entities.length - straightLines.length;

      if (straightLines.length === 0) {
        throw new Error(
          `No straight LINE entities found in "${job.fileName}" (${excluded} non-LINE entities are outside Tool 07's supported scope).`
        );
      }

      const dims = straightLines.map((l) =>
        computeLineDimension(l.id, l.handle, l.layer, l.x1!, l.y1!, l.x2!, l.y2!, cfg.t07OffsetDistance)
      );

      onProgress(75);
      await yieldUi();

      const scr = generateDimensionScr(dims, {
        layer: cfg.t07Layer || 'DIMENSION',
        color: cfg.t07Color,
        textHeight: cfg.t07TextHeight,
        dimStyle: cfg.t07DimStyle,
      });

      const outEntities: CadEntity[] = [
        ...dxf.entities,
        ...dims.flatMap((d): CadEntity[] => [
          {
            id: `bd-l-${d.handle}`,
            handle: nextCadHandle(),
            type: 'LINE',
            layer: cfg.t07Layer || 'DIMENSION',
            color: cfg.t07Color,
            x1: d.dimX1,
            y1: d.dimY1,
            x2: d.dimX2,
            y2: d.dimY2,
          },
          {
            id: `bd-t-${d.handle}`,
            handle: nextCadHandle(),
            type: 'TEXT',
            layer: cfg.t07Layer || 'DIMENSION',
            color: 'Yellow',
            x: d.midX,
            y: d.midY,
            text: `${d.length.toFixed(cfg.t07Decimals)} m`,
            textHeight: cfg.t07TextHeight,
            rotation: d.angleDeg,
          },
        ]),
      ];

      const outDxf = generateDxfFromEntities(outEntities);
      const scrName = allocateUniqueFileName(`${baseName}_Dimensions`, '.scr', usedOutputNames);
      const dxfName = allocateUniqueFileName(`${baseName}_Dimensioned`, '.dxf', usedOutputNames);

      onProgress(100);
      return {
        outputs: [
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            scrName,
            'SCR',
            new Blob([scr], { type: 'text/plain;charset=utf-8' }),
            `${dims.length} aligned LINE dimensions`,
            scr
          ),
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            dxfName,
            'DXF',
            new Blob([outDxf], { type: 'application/dxf;charset=utf-8' }),
            `Separate dimensioned drawing (original preserved)`,
            outDxf
          ),
        ],
        recordCount: dims.length,
        warning: excluded > 0 ? `${excluded} non-LINE entities excluded (straight LINE scope only)` : undefined,
      };
    }

    // =========================================================================
    // TOOL 08 – Selected Polyline Coordinates to Excel
    // =========================================================================
    case 'tool-08': {
      const dxf = await parseDxfFile(job.file);
      onProgress(40);
      await yieldUi();

      const supported = dxf.entities.filter((e) => e.type === 'LWPOLYLINE' && !e.is3D && e.vertices && e.vertices.length >= 2);
      const unsupported = dxf.entities.filter((e) => e.type === 'SPLINE' || (e.type === 'LWPOLYLINE' && e.is3D));

      if (supported.length === 0) {
        throw new Error(
          `No supported lightweight 2D polylines (LWPOLYLINE) found in "${job.fileName}". (${unsupported.length} unsupported curve/3D entities skipped).`
        );
      }

      const headers = ['Source File', 'Polyline #', 'Vertex #', 'Easting (X)', 'Northing (Y)', 'Elevation (Z)'];
      if (cfg.t08IncludeSegmentLengths) headers.push('Segment Length (m)');
      headers.push('Layer', 'Handle', 'Status');

      const allRows: (string | number)[][] = [];
      const sheets: ExcelSheetSpec[] = [];

      supported.forEach((poly, pIdx) => {
        const verts = poly.vertices || [];
        const segs = computePolylineSegmentLengths(verts, Boolean(poly.closed));
        const polyRows: (string | number)[][] = verts.map((v, vIdx) => {
          const r: (string | number)[] = [
            job.fileName,
            pIdx + 1,
            vIdx + 1,
            v.x.toFixed(cfg.t08Precision),
            v.y.toFixed(cfg.t08Precision),
            (v.z ?? 0).toFixed(cfg.t08Precision),
          ];
          if (cfg.t08IncludeSegmentLengths) {
            r.push(vIdx === 0 ? '-' : (segs[vIdx - 1] ?? 0).toFixed(cfg.t08Precision));
          }
          r.push(poly.layer, poly.handle, poly.closed ? 'Closed' : 'Open');
          return r;
        });
        allRows.push(...polyRows);
        if (cfg.t08SeparateSheetPerPolyline) {
          sheets.push({ name: `${poly.layer}_${poly.handle}`, headers, rows: polyRows });
        }
      });

      if (!cfg.t08SeparateSheetPerPolyline) {
        sheets.push({ name: 'Polyline_Vertices', headers, rows: allRows });
      }

      onProgress(80);
      await yieldUi();

      const blob = buildMultiSheetExcelBlob(sheets);
      const outName = allocateUniqueFileName(`${baseName}_Polylines`, '.xlsx', usedOutputNames);

      onProgress(100);
      return {
        outputs: [
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            outName,
            'XLSX',
            blob,
            `${allRows.length} vertices from ${supported.length} LWPOLYLINE(s)`
          ),
        ],
        recordCount: allRows.length,
        warning: unsupported.length > 0 ? `${unsupported.length} unsupported SPLINE/3D polyline entity skipped` : undefined,
        combinedHeaders: headers,
        combinedRows: allRows,
      };
    }

    // =========================================================================
    // TOOL 09 – Custom Line Patterns Along Polyline
    // =========================================================================
    case 'tool-09': {
      const dxf = await parseDxfFile(job.file);
      onProgress(40);
      await yieldUi();

      const polys = dxf.entities.filter((e) => e.type === 'LWPOLYLINE' && !e.is3D && e.vertices && e.vertices.length >= 2);
      if (polys.length === 0) {
        throw new Error(`No supported lightweight 2D polylines found in "${job.fileName}" for custom pattern generation.`);
      }

      let totalElements = 0;
      const scrParts: string[] = [];
      const createdEntities: CadEntity[] = [...dxf.entities];

      for (const poly of polys) {
        const res = generatePatternAlongPolyline(
          poly.vertices!,
          cfg.t09PatternType,
          cfg.t09Spacing,
          cfg.t09Size,
          cfg.t09StartDistance,
          cfg.t09LateralOffset,
          cfg.t09Direction,
          Boolean(poly.closed)
        );
        totalElements += res.elementCount;
        scrParts.push(
          generatePatternScr(res, {
            patternName: `${cfg.t09PatternType} (${poly.layer})`,
            layer: cfg.t09Layer || 'PATTERN_LINE',
            color: cfg.t09Color,
          })
        );

        if (res.zigzagPolyline && res.zigzagPolyline.length >= 2) {
          createdEntities.push({
            id: `bp-z-${poly.handle}`,
            handle: nextCadHandle(),
            type: 'LWPOLYLINE',
            layer: cfg.t09Layer,
            color: cfg.t09Color,
            vertices: res.zigzagPolyline.map((p) => ({ x: p.x, y: p.y, z: 0 })),
          });
        }
        res.lines.forEach((l, i) =>
          createdEntities.push({
            id: `bp-l-${poly.handle}-${i}`,
            handle: nextCadHandle(),
            type: 'LINE',
            layer: cfg.t09Layer,
            color: cfg.t09Color,
            ...l,
          })
        );
        res.circles.forEach((c, i) =>
          createdEntities.push({
            id: `bp-c-${poly.handle}-${i}`,
            handle: nextCadHandle(),
            type: 'CIRCLE',
            layer: cfg.t09Layer,
            color: cfg.t09Color,
            x: c.x,
            y: c.y,
            radius: c.r,
          })
        );
        res.squares.forEach((sq, i) =>
          createdEntities.push({
            id: `bp-s-${poly.handle}-${i}`,
            handle: nextCadHandle(),
            type: 'LWPOLYLINE',
            layer: cfg.t09Layer,
            color: cfg.t09Color,
            closed: true,
            vertices: sq.corners.map((p) => ({ x: p.x, y: p.y, z: 0 })),
          })
        );
        res.texts.forEach((t, i) =>
          createdEntities.push({
            id: `bp-t-${poly.handle}-${i}`,
            handle: nextCadHandle(),
            type: 'TEXT',
            layer: cfg.t09Layer,
            color: cfg.t09Color,
            x: t.x,
            y: t.y,
            text: t.text,
            textHeight: t.height,
            rotation: t.angleDeg,
          })
        );
      }

      onProgress(75);
      await yieldUi();

      const fullScr = scrParts.join('\r\n\r\n');
      const fullDxf = generateDxfFromEntities(createdEntities);
      const patternSlug = cfg.t09PatternType.replace(/\s+/g, '_');

      const scrName = allocateUniqueFileName(`${baseName}_${patternSlug}`, '.scr', usedOutputNames);
      const dxfName = allocateUniqueFileName(`${baseName}_${patternSlug}`, '.dxf', usedOutputNames);

      onProgress(100);
      return {
        outputs: [
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            scrName,
            'SCR',
            new Blob([fullScr], { type: 'text/plain;charset=utf-8' }),
            `${cfg.t09PatternType}: ${totalElements} elements across ${polys.length} polyline(s)`,
            fullScr
          ),
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            dxfName,
            'DXF',
            new Blob([fullDxf], { type: 'application/dxf;charset=utf-8' }),
            `Patterned DXF drawing (${totalElements} generated entities)`,
            fullDxf
          ),
        ],
        recordCount: totalElements,
      };
    }

    // =========================================================================
    // TOOL 10 – Layer-Wise Coordinate Export to Excel
    // =========================================================================
    case 'tool-10': {
      const dxf = await parseDxfFile(job.file);
      onProgress(40);
      await yieldUi();

      const byLayer = new Map<string, { entityCount: number; types: Set<string>; rows: (string | number)[][] }>();

      for (const e of dxf.entities) {
        if (!byLayer.has(e.layer)) {
          byLayer.set(e.layer, { entityCount: 0, types: new Set(), rows: [] });
        }
        const bucket = byLayer.get(e.layer)!;
        bucket.entityCount++;
        bucket.types.add(e.type);

        const pushRec = (entType: string, ptNo: number, x: number, y: number, z: number) => {
          const row: (string | number)[] = [e.layer, entType, e.handle, ptNo, x.toFixed(cfg.t10Precision), y.toFixed(cfg.t10Precision)];
          if (cfg.t10IncludeElevation) row.push(z.toFixed(cfg.t10Precision));
          bucket.rows.push(row);
        };

        if ((e.type === 'POINT' || e.type === 'TEXT' || e.type === 'CIRCLE') && e.x !== undefined && e.y !== undefined) {
          pushRec(e.type, 1, e.x, e.y, e.z ?? 0);
        } else if (e.type === 'LINE' && e.x1 !== undefined && e.y1 !== undefined && e.x2 !== undefined && e.y2 !== undefined) {
          pushRec('LINE (Start)', 1, e.x1, e.y1, e.z1 ?? 0);
          pushRec('LINE (End)', 2, e.x2, e.y2, e.z2 ?? 0);
        } else if ((e.type === 'LWPOLYLINE' || e.type === 'SPLINE') && e.vertices) {
          e.vertices.forEach((v, idx) => pushRec(e.type, idx + 1, v.x, v.y, v.z ?? 0));
        }
      }

      const layerHeaders = ['Layer', 'Entity Type', 'Handle', 'Pt / Vtx #', 'Easting (X)', 'Northing (Y)'];
      if (cfg.t10IncludeElevation) layerHeaders.push('Elevation (Z)');

      const summaryRows: (string | number)[][] = [];
      const combinedSummaryRows: (string | number)[][] = [];
      let totalCoords = 0;

      byLayer.forEach((data, layerName) => {
        totalCoords += data.rows.length;
        const typeStr = Array.from(data.types).join(', ');
        summaryRows.push([layerName, typeStr, data.entityCount, data.rows.length]);
        combinedSummaryRows.push([job.fileName, layerName, typeStr, data.entityCount, data.rows.length]);
      });

      if (totalCoords === 0) {
        throw new Error(`No extractable entity coordinates found in "${job.fileName}".`);
      }

      const sheets: ExcelSheetSpec[] = [
        {
          name: 'Layer_Summary',
          headers: ['Layer Name', 'Entity Types', 'Entity Count', 'Extracted Coordinates'],
          rows: [...summaryRows, ['TOTAL', '', dxf.entities.length, totalCoords]],
        },
      ];

      if (cfg.t10SeparateSheetPerLayer) {
        byLayer.forEach((data, layerName) => {
          if (data.rows.length > 0) {
            sheets.push({ name: layerName, headers: layerHeaders, rows: data.rows });
          }
        });
      } else {
        const flat: (string | number)[][] = [];
        byLayer.forEach((d) => flat.push(...d.rows));
        sheets.push({ name: 'All_Layer_Coordinates', headers: layerHeaders, rows: flat });
      }

      onProgress(80);
      await yieldUi();

      const blob = buildMultiSheetExcelBlob(sheets);
      const outName = allocateUniqueFileName(`${baseName}_LayerWise`, '.xlsx', usedOutputNames);

      onProgress(100);
      return {
        outputs: [
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            outName,
            'XLSX',
            blob,
            `${totalCoords} coordinates across ${byLayer.size} layer(s) (${sheets.length} sheets)`
          ),
        ],
        recordCount: totalCoords,
        layerSummaryRows: combinedSummaryRows,
      };
    }

    // =========================================================================
    // TOOL 11 – Auto Level Fly Levelling Calculation & Adjustment
    // =========================================================================
    case 'tool-11': {
      const imported = await importAutoLevelFieldBookFile(job.file);
      onProgress(45);
      await yieldUi();

      const levelCfg: AutoLevelConfig = {
        startingBmRl: imported.startingBmRl ?? cfg.t11DefaultStartRl,
        knownClosingBmRl: imported.knownClosingBmRl ?? cfg.t11DefaultClosingRl,
        distanceMode: cfg.t11DistanceMode,
        toleranceStandard: cfg.t11ToleranceStandard,
        customToleranceCoeff: cfg.t11CustomToleranceCoeff,
        customToleranceFixedMm: 10,
        adjustmentMethod: cfg.t11AdjustmentMethod,
        userDistributionMode: 'WEIGHTS',
        precision: cfg.t11Precision,
      };

      const analysis = computeAutoLevelFieldBook(imported.rows, levelCfg);
      if (!analysis.isValidSequence) {
        throw new Error(analysis.globalErrors[0] || `Invalid Auto Level sequence in "${job.fileName}".`);
      }

      onProgress(80);
      await yieldUi();

      const blob = buildAutoLevelExcelBlob(imported.rows, levelCfg, analysis);
      const outName = allocateUniqueFileName(`${baseName}_AutoLevel_FieldBook`, '.xlsx', usedOutputNames);

      onProgress(100);
      return {
        outputs: [
          makeArtifact(
            job.jobId,
            job.toolId,
            job.fileName,
            folder,
            outName,
            'XLSX',
            blob,
            `7-sheet Auto Level book: ${imported.rows.length} stns, ${analysis.setupCount} setups, Error ${analysis.signedClosingErrorMm?.toFixed(2) ?? '0'} mm (${analysis.closurePassed ? 'PASS' : 'FAIL'})`
          ),
        ],
        recordCount: imported.rows.length,
        warning: analysis.closurePassed === false ? `Closure exceeds ${analysis.toleranceLabel}` : undefined,
        combinedHeaders: [
          'File Name',
          'Stations',
          'Setups',
          'Distance (m)',
          'Start BM RL',
          'Known Close RL',
          'Calc Close RL',
          'Closing Error (mm)',
          'Permissible (mm)',
          'Arithmetic Checks',
          'Closure Status',
          'Adjusted Close RL',
        ],
        combinedRows: [
          [
            job.fileName,
            imported.rows.length,
            analysis.setupCount,
            Number(analysis.totalDistanceM.toFixed(2)),
            Number(analysis.startingBmRl.toFixed(cfg.t11Precision)),
            Number(analysis.knownClosingBmRl.toFixed(cfg.t11Precision)),
            analysis.calculatedClosingRl !== null ? Number(analysis.calculatedClosingRl.toFixed(cfg.t11Precision)) : '',
            analysis.signedClosingErrorMm !== null ? Number(analysis.signedClosingErrorMm.toFixed(2)) : '',
            analysis.permissibleErrorMm !== null ? Number(analysis.permissibleErrorMm.toFixed(2)) : '',
            analysis.allArithmeticPassed ? '3/3 PASS' : 'FAIL',
            analysis.closurePassed === null ? 'N/A' : analysis.closurePassed ? 'PASS' : 'FAIL',
            analysis.adjustedClosingRl !== null ? Number(analysis.adjustedClosingRl.toFixed(cfg.t11Precision)) : '',
          ],
        ],
      };
    }

    case 'tool-12':
    case 'tool-13':
      throw new Error('Tool 12 (Project Manager) and Tool 13 (Survey Data Validator) operate interactively without Global Bulk Processing.');
  }
}

/**
 * Generate combined multi-file Excel artifacts where specified (Tools 03, 04, 08, 10)
 */
export function buildCombinedBatchArtifact(
  toolId: ToolId,
  completedJobs: BulkJob[],
  cfg: BulkToolSettings,
  usedOutputNames: Set<string>
): BulkOutputArtifact | null {
  if (completedJobs.length === 0) return null;
  const folder = sanitizeFolder(cfg.outputFolder);

  if (toolId === 'tool-03' && cfg.exportCombinedWorkbook) {
    const headers = completedJobs.find((j) => j.combinedHeaders)?.combinedHeaders;
    const rows = completedJobs.flatMap((j) => j.combinedRows || []);
    if (headers && rows.length > 0) {
      const blob = buildMultiSheetExcelBlob([{ name: 'Combined_Distances', headers, rows }]);
      const name = allocateUniqueFileName('Combined_Horizontal_Distances', '.xlsx', usedOutputNames);
      return makeArtifact('BATCH', toolId, `${completedJobs.length} files`, folder, name, 'XLSX', blob, `Combined ${rows.length} horizontal distance pairs`);
    }
  }

  if (toolId === 'tool-04' && (cfg.t04ExportMode === 'combined' || cfg.t04ExportMode === 'both')) {
    const headers = completedJobs.find((j) => j.combinedHeaders)?.combinedHeaders;
    const rows = completedJobs.flatMap((j) => j.combinedRows || []);
    if (headers && rows.length > 0) {
      const blob = buildMultiSheetExcelBlob([{ name: 'Combined_Converted_WGS84', headers, rows }]);
      const name = allocateUniqueFileName('Combined_Converted_Coordinates', '.xlsx', usedOutputNames);
      return makeArtifact('BATCH', toolId, `${completedJobs.length} files`, folder, name, 'XLSX', blob, `Combined ${rows.length} converted WGS84 coordinates`);
    }
  }

  if (toolId === 'tool-08' && cfg.exportCombinedWorkbook) {
    const headers = completedJobs.find((j) => j.combinedHeaders)?.combinedHeaders;
    const rows = completedJobs.flatMap((j) => j.combinedRows || []);
    if (headers && rows.length > 0) {
      const blob = buildMultiSheetExcelBlob([{ name: 'Combined_Polyline_Vertices', headers, rows }]);
      const name = allocateUniqueFileName('Combined_Polyline_Coordinates', '.xlsx', usedOutputNames);
      return makeArtifact('BATCH', toolId, `${completedJobs.length} drawings`, folder, name, 'XLSX', blob, `Combined ${rows.length} extracted polyline vertices`);
    }
  }

  if (toolId === 'tool-10') {
    const rows = completedJobs.flatMap((j) => j.layerSummaryRows || []);
    if (rows.length > 0) {
      const totalEnt = rows.reduce((acc, r) => acc + Number(r[3] || 0), 0);
      const totalCoords = rows.reduce((acc, r) => acc + Number(r[4] || 0), 0);
      const blob = buildMultiSheetExcelBlob([
        {
          name: 'Combined_Layer_Summary',
          headers: ['Drawing File', 'Layer Name', 'Entity Types', 'Entity Count', 'Extracted Coordinates'],
          rows: [...rows, ['ALL DRAWINGS TOTAL', '', '', totalEnt, totalCoords]],
        },
      ]);
      const name = allocateUniqueFileName('Combined_LayerWise_Summary_Report', '.xlsx', usedOutputNames);
      return makeArtifact('BATCH', toolId, `${completedJobs.length} drawings`, folder, name, 'XLSX', blob, `Combined layer summary across ${completedJobs.length} drawings (${totalCoords} coords)`);
    }
  }

  if (toolId === 'tool-11' && cfg.exportCombinedWorkbook) {
    const headers = completedJobs.find((j) => j.combinedHeaders)?.combinedHeaders;
    const rows = completedJobs.flatMap((j) => j.combinedRows || []);
    if (headers && rows.length > 0) {
      const blob = buildMultiSheetExcelBlob([{ name: 'Combined_Levelling_Closure', headers, rows }]);
      const name = allocateUniqueFileName('Combined_AutoLevel_Closure_Report', '.xlsx', usedOutputNames);
      return makeArtifact('BATCH', toolId, `${completedJobs.length} level books`, folder, name, 'XLSX', blob, `Combined fly levelling closure across ${completedJobs.length} field books`);
    }
  }

  return null;
}

/**
 * Generate the official 8-Sheet Batch Report Excel Workbook required by Section 7:
 * 1. Batch Summary
 * 2. Completed Jobs
 * 3. Failed Jobs
 * 4. Skipped Files
 * 5. Input Files
 * 6. Output Files
 * 7. Processing Duration
 * 8. Error Details
 */
export function exportBatchExcelReport(
  jobs: BulkJob[],
  allOutputs: BulkOutputArtifact[],
  outputFolder: string,
  totalDurationMs: number
): string {
  const completed = jobs.filter((j) => j.status === 'Completed');
  const failed = jobs.filter((j) => j.status === 'Failed');
  const skipped = jobs.filter((j) => j.status === 'Skipped' || j.status === 'Cancelled');
  const pending = jobs.filter((j) => j.status === 'Pending' || j.status === 'Running');

  const toolName = (id: ToolId) => {
    const def = TOOLS_CATALOG.find((t) => t.id === id);
    return def ? `Tool ${def.number} - ${def.name}` : id;
  };

  const overallState =
    pending.length > 0
      ? 'Unfinished (Pending/Running Jobs Remain)'
      : failed.length > 0
      ? 'Completed With Errors'
      : skipped.length > 0
      ? 'Cancelled / Partially Skipped'
      : 'All Jobs Completed Successfully';

  const sheets: ExcelSheetSpec[] = [
    {
      name: '1_Batch_Summary',
      headers: ['Metric', 'Value'],
      rows: [
        ['Application', 'Engineering Survey Suite v1.0 — Global Bulk Processing'],
        ['Report Generated At', new Date().toLocaleString()],
        ['Batch Status', overallState],
        ['Output Folder', outputFolder],
        ['Total Queued Jobs', jobs.length],
        ['Completed Jobs', completed.length],
        ['Failed Jobs', failed.length],
        ['Skipped / Cancelled Jobs', skipped.length],
        ['Unfinished (Pending/Running)', pending.length],
        ['Total Output Files Generated', allOutputs.length],
        ['Total Records Processed', completed.reduce((a, b) => a + b.recordCount, 0)],
        ['Total Elapsed Duration (s)', (totalDurationMs / 1000).toFixed(2)],
      ],
    },
    {
      name: '2_Completed_Jobs',
      headers: ['Job ID', 'Input File', 'Tool', 'Records Processed', 'Outputs Generated', 'Duration (ms)', 'Warnings'],
      rows: completed.map((j) => [
        j.jobId,
        j.fileName,
        toolName(j.toolId),
        j.recordCount,
        j.outputs.map((o) => o.fileName).join('; '),
        j.durationMs,
        j.warning || 'None',
      ]),
    },
    {
      name: '3_Failed_Jobs',
      headers: ['Job ID', 'Input File', 'Tool', 'Status', 'Duration (ms)', 'Error Reason'],
      rows: failed.map((j) => [
        j.jobId,
        j.fileName,
        toolName(j.toolId),
        j.status,
        j.durationMs,
        j.error || 'Unknown error',
      ]),
    },
    {
      name: '4_Skipped_Files',
      headers: ['Job ID', 'Input File', 'Tool', 'Status', 'Reason'],
      rows: skipped.map((j) => [
        j.jobId,
        j.fileName,
        toolName(j.toolId),
        j.status,
        j.error || 'Cancelled or skipped by user',
      ]),
    },
    {
      name: '5_Input_Files',
      headers: ['Job ID', 'File Name', 'Size (Bytes)', 'Assigned Tool', 'Final Status'],
      rows: jobs.map((j) => [j.jobId, j.fileName, j.fileSize, toolName(j.toolId), j.status]),
    },
    {
      name: '6_Output_Files',
      headers: ['Output Folder', 'Output File Name', 'Format', 'Size (Bytes)', 'Source Input File', 'Job ID', 'Summary'],
      rows: allOutputs.map((o) => [
        o.folderPath,
        o.fileName,
        o.format,
        o.sizeBytes,
        o.sourceFile,
        o.jobId,
        o.summary,
      ]),
    },
    {
      name: '7_Processing_Duration',
      headers: ['Job ID', 'File Name', 'Status', 'Started At', 'Completed At', 'Duration (ms)', 'Duration (s)'],
      rows: jobs.map((j) => [
        j.jobId,
        j.fileName,
        j.status,
        j.startedAt || '-',
        j.completedAt || '-',
        j.durationMs,
        (j.durationMs / 1000).toFixed(3),
      ]),
    },
    {
      name: '8_Error_Details',
      headers: ['Job ID', 'File Name', 'Tool', 'Severity', 'Detailed Diagnostic Message'],
      rows: [
        ...failed.map((j) => [j.jobId, j.fileName, toolName(j.toolId), 'ERROR', j.error || 'Processing failed']),
        ...completed
          .filter((j) => Boolean(j.warning))
          .map((j) => [j.jobId, j.fileName, toolName(j.toolId), 'WARNING', j.warning!]),
      ],
    },
  ];

  const reportName = `${sanitizeFolder(outputFolder)}_Batch_Report.xlsx`;
  exportMultiSheetExcel(reportName, sheets);
  return reportName;
}

/**
 * Package every generated file in the Output Folder into one downloadable .zip archive
 */
export async function downloadOutputFolderZip(outputFolder: string, outputs: BulkOutputArtifact[]): Promise<string> {
  const folder = sanitizeFolder(outputFolder);
  const zip = new JSZip();
  const dir = zip.folder(folder)!;
  for (const art of outputs) {
    dir.file(art.fileName, art.blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const zipName = `${folder}.zip`;
  triggerFileDownload(zipBlob, zipName);
  return zipName;
}

/**
 * Create realistic in-memory sample batch File[] sets for ANY of Tools 01–10
 * (optionally includes 1 deliberately corrupt file so users can test error recovery & Retry Failed!)
 */
export async function createSampleBatchFilesForTool(
  toolId: ToolId,
  includeCorruptTestFile = false
): Promise<File[]> {
  const files: File[] = [];

  if (toolId === 'tool-01') {
    for (let s = 1; s <= 3; s++) {
      const shift = (s - 1) * 650;
      const csv = [
        'PointID,Easting,Northing,Elevation',
        ...SAMPLE_TEXT_POINTS.map(
          (p) => `S${s}_${p.pointId},${(p.easting + shift).toFixed(3)},${(p.northing + shift * 0.4).toFixed(3)},${(p.elevation + s * 0.5).toFixed(3)}`
        ),
      ].join('\r\n');
      files.push(new File([csv], `Sector_0${s}_ControlPoints.csv`, { type: 'text/csv' }));
    }
  } else if (toolId === 'tool-02' || toolId === 'tool-06') {
    for (let s = 1; s <= 3; s++) {
      const shift = (s - 1) * 420;
      const csv = [
        'PointID,Easting,Northing,Elevation',
        ...SAMPLE_POLYLINE_VERTICES.map(
          (v) => `A${s}_${v.pointId},${(v.easting + shift).toFixed(3)},${(v.northing + shift * 0.5).toFixed(3)},${(v.elevation + s).toFixed(3)}`
        ),
      ].join('\r\n');
      files.push(
        new File(
          [csv],
          toolId === 'tool-06' ? `Highway_Alignment_Pkg0${s}.csv` : `Corridor_Polyline_0${s}.csv`,
          { type: 'text/csv' }
        )
      );
    }
  } else if (toolId === 'tool-03') {
    for (let s = 1; s <= 3; s++) {
      const shift = (s - 1) * 180;
      const csv = [
        'From,E1,N1,To,E2,N2',
        ...SAMPLE_DISTANCE_PAIRS.map(
          (d) => `${d.fromId},${(d.e1 + shift).toFixed(3)},${(d.n1 + shift).toFixed(3)},${d.toId},${(d.e2 + shift).toFixed(3)},${(d.n2 + shift).toFixed(3)}`
        ),
      ].join('\r\n');
      files.push(new File([csv], `Traverse_Pairs_Block0${s}.csv`, { type: 'text/csv' }));
    }
  } else if (toolId === 'tool-04') {
    for (let s = 1; s <= 3; s++) {
      const shift = (s - 1) * 1200;
      const csv = [
        'PointID,Easting,Northing',
        ...SAMPLE_CONVERTER_POINTS.map(
          (c) => `Z${s}_${c.pointId},${(parseFloat(c.v1) + shift).toFixed(3)},${(parseFloat(c.v2) + shift).toFixed(3)}`
        ),
      ].join('\r\n');
      files.push(new File([csv], `UTM45N_Batch_Sheet0${s}.csv`, { type: 'text/csv' }));
    }
  } else if (toolId === 'tool-05') {
    for (let s = 1; s <= 3; s++) {
      const shift = (s - 1) * 900;
      const csv = [
        'PointID,Easting,Northing,Elevation,Description',
        ...SAMPLE_KML_UTM_POINTS.map(
          (k) => `R${s}_${k.pointId},${(k.x + shift).toFixed(3)},${(k.y + shift * 0.6).toFixed(3)},${k.z.toFixed(3)},${k.desc}`
        ),
      ].join('\r\n');
      files.push(new File([csv], `GIS_Route_Section0${s}.csv`, { type: 'text/csv' }));
    }
  } else if (toolId === 'tool-11') {
    for (let s = 1; s <= 3; s++) {
      const startRl = 100 + (s - 1) * 10;
      const closeKnown = startRl - 0.684;
      const csv = [
        'Station,BS,IS,FS,RL,Distance,Remarks',
        `BM${s}A,1.250,,,${startRl.toFixed(3)},0,Starting BM`,
        `CP1,1.450,,1.850,,250,Change Point 1`,
        `P1,,1.625,,,150,Intermediate`,
        `CP2,1.325,,1.725,,200,Change Point 2`,
        `BM${s}B,,,1.492,${closeKnown.toFixed(3)},250,Closing BM`,
      ].join('\r\n');
      files.push(new File([csv], `Fly_Level_Run_0${s}.csv`, { type: 'text/csv' }));
    }
  } else {
    // CAD DXF Tools 07, 08, 09, 10
    for (let s = 1; s <= 3; s++) {
      const baseDrawing = createSampleCadDrawing();
      const shift = (s - 1) * 500;
      const shiftedEntities = baseDrawing.entities.map((e) => ({
        ...e,
        x: e.x !== undefined ? e.x + shift : undefined,
        y: e.y !== undefined ? e.y + shift * 0.3 : undefined,
        x1: e.x1 !== undefined ? e.x1 + shift : undefined,
        y1: e.y1 !== undefined ? e.y1 + shift * 0.3 : undefined,
        x2: e.x2 !== undefined ? e.x2 + shift : undefined,
        y2: e.y2 !== undefined ? e.y2 + shift * 0.3 : undefined,
        vertices: e.vertices?.map((v) => ({ x: v.x + shift, y: v.y + shift * 0.3, z: v.z })),
      }));
      const dxfText = generateDxfFromEntities(shiftedEntities);
      files.push(new File([dxfText], `NH16_Package_0${s}.dxf`, { type: 'application/dxf' }));
    }
  }

  if (includeCorruptTestFile) {
    const ext = ['tool-07', 'tool-08', 'tool-09', 'tool-10'].includes(toolId) ? '.dxf' : '.csv';
    files.push(
      new File(
        ['CORRUPT_HEADER_ONLY\r\nBAD_DATA,NaN,NaN'],
        `Corrupt_Test_Sample${ext}`,
        { type: 'text/plain' }
      )
    );
  }

  return files;
}
