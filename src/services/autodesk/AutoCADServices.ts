import { CadColorName, CadDrawing, CadEntity, CadVertex } from '../../types/survey';
import {
  generateChainageScr,
  generateDimensionScr,
  generateDxfFromEntities,
  generatePatternScr,
  generatePolylineScr,
  generateTextPlotterScr,
  nextCadHandle,
  parseDxfFile,
} from '../cadService';
import {
  ChainageStation,
  computePolylineLength2D,
  DimensionGeometry,
  PatternGeometryResult,
} from '../coordinateMath';
import { AutodeskLoggingService } from './AutodeskLoggingService';
import { CoordinateSystemSpec, CoordinateSystemService, LinearUnit } from './CoordinateAndUnitServices';

export type AutodeskApiAdapter =
  | 'IN_APP_CAD_WORKSPACE'
  | 'AUTODESK_COM_HOST_BRIDGE'
  | 'AUTOCAD_NET_PLUGIN'
  | 'OFFLINE_FILE_EXCHANGE';

export interface AutoCADConnectionState {
  status: 'Connected' | 'Disconnected' | 'Host Unavailable' | 'Error';
  detectedVersions: string[];
  selectedVersion: string;
  adapter: AutodeskApiAdapter;
  hostAvailable: boolean;
  lastChecked: string;
  note: string;
}

export interface AutoCADDrawingMetadata {
  fileName: string;
  source: CadDrawing['source'];
  entityCount: number;
  layerCount: number;
  units: LinearUnit;
  coordinateSystem: CoordinateSystemSpec;
  isReadOnly: boolean;
  isLocked: boolean;
  activeCommand: string | null;
  lastModified: string;
}

export interface ExtractedEntityCoordinateRow {
  entityId: string;
  handle: string;
  entityType: CadEntity['type'];
  layer: string;
  vertexIndex: number;
  x: number;
  y: number;
  z: number;
  label?: string;
}

export const AutoCADConnectionService = {
  detectInstalledVersions(): {
    versions: string[];
    desktopRuntimePresent: boolean;
    note: string;
  } {
    // Browser environment cannot invoke Windows Registry/COM directly without a local Autodesk host bridge.
    const isWindowsDesktopBridge = typeof window !== 'undefined' && '__AUTODESK_HOST_BRIDGE__' in window;
    if (isWindowsDesktopBridge) {
      return {
        versions: ['AutoCAD 2025 (Host Bridge)', 'AutoCAD 2024 (Host Bridge)'],
        desktopRuntimePresent: true,
        note: 'Windows Desktop Autodesk COM/.NET Host Bridge detected.',
      };
    }
    return {
      versions: [
        'In-App CAD Workspace Engine (DXF/SCR Ready)',
        'AutoCAD 2022–2026 (Requires Local Windows Host Plug-in)',
      ],
      desktopRuntimePresent: false,
      note: 'Running in Web Runtime: In-App CAD Workspace is active for live preview, DXF/SCR generation, and entity editing; native Windows AutoCAD COM requires the desktop host bridge.',
    };
  },
};

export const AutoCADDrawingService = {
  readDrawingMetadata(
    drawing: CadDrawing,
    units: LinearUnit,
    crs: CoordinateSystemSpec,
    isReadOnly: boolean,
    activeCommand: string | null
  ): AutoCADDrawingMetadata {
    const layers = new Set(drawing.entities.map((e) => e.layer || '0'));
    return {
      fileName: drawing.fileName,
      source: drawing.source,
      entityCount: drawing.entities.length,
      layerCount: layers.size,
      units,
      coordinateSystem: crs,
      isReadOnly,
      isLocked: Boolean(activeCommand),
      activeCommand,
      lastModified: drawing.lastModified,
    };
  },

  async openDxfFile(file: File): Promise<CadDrawing> {
    const parsed = await parseDxfFile(file);
    AutodeskLoggingService.record('SUCCESS', 'AUTOCAD', 'AutoCADDrawingService', `Opened "${parsed.fileName}" (${parsed.entities.length} entities).`);
    return parsed;
  },

  exportDxfText(entities: CadEntity[]): string {
    return generateDxfFromEntities(entities);
  },

  summarizeDrawingExtents(drawing: CadDrawing): {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    countsByType: Record<string, number>;
  } {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const countsByType: Record<string, number> = {};

    const visit = (x?: number, y?: number) => {
      if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    };

    for (const e of drawing.entities) {
      countsByType[e.type] = (countsByType[e.type] || 0) + 1;
      visit(e.x, e.y);
      visit(e.x1, e.y1);
      visit(e.x2, e.y2);
      e.vertices?.forEach((v) => visit(v.x, v.y));
    }

    return {
      minX: Number.isFinite(minX) ? minX : 0,
      maxX: Number.isFinite(maxX) ? maxX : 0,
      minY: Number.isFinite(minY) ? minY : 0,
      maxY: Number.isFinite(maxY) ? maxY : 0,
      countsByType,
    };
  },
};

export const AutoCADLayerService = {
  getLayers(drawing: CadDrawing): Array<{ name: string; entityCount: number; types: string[] }> {
    const map = new Map<string, { count: number; types: Set<string> }>();
    for (const e of drawing.entities) {
      const layerName = e.layer || '0';
      if (!map.has(layerName)) map.set(layerName, { count: 0, types: new Set() });
      const entry = map.get(layerName)!;
      entry.count += 1;
      entry.types.add(e.type);
    }
    return Array.from(map.entries())
      .map(([name, info]) => ({ name, entityCount: info.count, types: Array.from(info.types) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  ensureLayerCommand(layer: string, color: CadColorName): string {
    return `; Ensure layer "${layer}" (${color})\r\n-LAYER M "${layer}" `;
  },
};

export const AutoCADEntitySelectionService = {
  selectByIds(drawing: CadDrawing, ids: string[]): CadEntity[] {
    const set = new Set(ids);
    return drawing.entities.filter((e) => set.has(e.id));
  },

  selectByLayers(drawing: CadDrawing, layers: string[]): CadEntity[] {
    const set = new Set(layers);
    return drawing.entities.filter((e) => set.has(e.layer));
  },

  selectStraightLines(drawing: CadDrawing, layerFilter?: string): {
    supported: CadEntity[];
    excludedCount: number;
  } {
    const candidates = layerFilter && layerFilter !== 'ALL'
      ? drawing.entities.filter((e) => e.layer === layerFilter)
      : drawing.entities;
    const supported = candidates.filter((e) => e.type === 'LINE' && e.x1 !== undefined && e.x2 !== undefined);
    return { supported, excludedCount: candidates.length - supported.length };
  },

  selectLightweightPolylines(drawing: CadDrawing, layerFilter?: string): {
    supported: CadEntity[];
    unsupportedSplinesOr3D: CadEntity[];
  } {
    const candidates = layerFilter && layerFilter !== 'ALL'
      ? drawing.entities.filter((e) => e.layer === layerFilter)
      : drawing.entities;
    const supported = candidates.filter(
      (e) => e.type === 'LWPOLYLINE' && !e.is3D && e.vertices && e.vertices.length >= 2
    );
    const unsupportedSplinesOr3D = candidates.filter(
      (e) => e.type === 'SPLINE' || (e.type === 'LWPOLYLINE' && Boolean(e.is3D))
    );
    return { supported, unsupportedSplinesOr3D };
  },

  selectPointLocations(drawing: CadDrawing): Array<{ id: string; label: string; layer: string; x: number; y: number; z?: number }> {
    const out: Array<{ id: string; label: string; layer: string; x: number; y: number; z?: number }> = [];
    for (const e of drawing.entities) {
      if ((e.type === 'POINT' || e.type === 'TEXT' || e.type === 'CIRCLE') && e.x !== undefined && e.y !== undefined) {
        out.push({
          id: e.id,
          label: e.text || e.name || `${e.type}_${e.handle}`,
          layer: e.layer,
          x: e.x,
          y: e.y,
          z: e.z,
        });
      } else if (e.type === 'LINE' && e.x1 !== undefined && e.y1 !== undefined && e.x2 !== undefined && e.y2 !== undefined) {
        out.push({ id: `${e.id}-s`, label: `${e.handle}_Start`, layer: e.layer, x: e.x1, y: e.y1, z: e.z1 });
        out.push({ id: `${e.id}-e`, label: `${e.handle}_End`, layer: e.layer, x: e.x2, y: e.y2, z: e.z2 });
      }
    }
    return out;
  },
};

export const AutoCADTextService = {
  buildTextEntities(
    records: Array<{ x: number; y: number; z?: number; text: string }>,
    options: {
      layer: string;
      color: CadColorName;
      textHeight: number;
      rotation: number;
      plotPointMarker?: boolean;
    }
  ): CadEntity[] {
    const entities: CadEntity[] = [];
    records.forEach((r, idx) => {
      if (options.plotPointMarker) {
        entities.push({
          id: `cad-pt-${Date.now()}-${idx}`,
          handle: nextCadHandle(),
          type: 'POINT',
          layer: options.layer,
          color: options.color,
          x: r.x,
          y: r.y,
          z: r.z,
        });
      }
      entities.push({
        id: `cad-txt-${Date.now()}-${idx}`,
        handle: nextCadHandle(),
        type: 'TEXT',
        layer: options.layer,
        color: options.color,
        x: r.x,
        y: r.y,
        z: r.z,
        text: r.text,
        textHeight: options.textHeight,
        rotation: options.rotation,
      });
    });
    return entities;
  },

  generateScr(
    records: Array<{ x: number; y: number; z?: number; text: string }>,
    options: Parameters<typeof generateTextPlotterScr>[1]
  ): string {
    return generateTextPlotterScr(records, options);
  },
};

export const AutoCADPolylineService = {
  buildPolylineEntities(
    vertices: Array<{ id: string; x: number; y: number; z?: number }>,
    options: {
      layer: string;
      color: CadColorName;
      closed: boolean;
      is3D: boolean;
      createVertexPoints?: boolean;
      addPointText?: boolean;
      textHeight?: number;
      textOffset?: number;
      name?: string;
    }
  ): CadEntity[] {
    const entities: CadEntity[] = [
      {
        id: `cad-pl-${Date.now()}`,
        handle: nextCadHandle(),
        type: 'LWPOLYLINE',
        layer: options.layer,
        color: options.color,
        closed: options.closed,
        is3D: options.is3D,
        name: options.name || `${options.layer} Polyline`,
        vertices: vertices.map((v) => ({ x: v.x, y: v.y, z: v.z })),
      },
    ];

    if (options.createVertexPoints) {
      vertices.forEach((v, idx) => {
        entities.push({
          id: `cad-plpt-${Date.now()}-${idx}`,
          handle: nextCadHandle(),
          type: 'POINT',
          layer: options.layer,
          color: options.color,
          x: v.x,
          y: v.y,
          z: v.z,
        });
      });
    }

    if (options.addPointText) {
      const off = options.textOffset ?? 1;
      const th = options.textHeight ?? 2;
      vertices.forEach((v, idx) => {
        entities.push({
          id: `cad-pltxt-${Date.now()}-${idx}`,
          handle: nextCadHandle(),
          type: 'TEXT',
          layer: options.layer,
          color: options.color,
          x: v.x + off,
          y: v.y + off,
          z: v.z,
          text: v.id,
          textHeight: th,
          rotation: 0,
        });
      });
    }

    return entities;
  },

  computeLength2D(vertices: CadVertex[], closed = false): number {
    return computePolylineLength2D(vertices, closed);
  },

  generateScr: generatePolylineScr,
  generateChainageScr,
  generatePatternScr,
};

export const AutoCADDimensionService = {
  generateScr(dims: DimensionGeometry[], options: Parameters<typeof generateDimensionScr>[1]): string {
    return generateDimensionScr(dims, options);
  },

  buildDimensionVisualEntities(
    dims: DimensionGeometry[],
    options: { layer: string; color: CadColorName; textHeight: number; decimals?: number }
  ): CadEntity[] {
    const ents: CadEntity[] = [];
    const dec = options.decimals ?? 3;
    dims.forEach((d, idx) => {
      ents.push({
        id: `cad-dimln-${Date.now()}-${idx}`,
        handle: nextCadHandle(),
        type: 'LINE',
        layer: options.layer,
        color: options.color,
        x1: d.dimX1,
        y1: d.dimY1,
        x2: d.dimX2,
        y2: d.dimY2,
      });
      ents.push({
        id: `cad-dimtxt-${Date.now()}-${idx}`,
        handle: nextCadHandle(),
        type: 'TEXT',
        layer: options.layer,
        color: options.color,
        x: d.midX,
        y: d.midY,
        text: `${d.length.toFixed(dec)} m`,
        textHeight: options.textHeight,
        rotation: d.angleDeg,
      });
    });
    return ents;
  },
};

export const AutoCADEntityCreationService = {
  buildPatternEntities(
    pattern: PatternGeometryResult,
    options: { layer: string; color: CadColorName; patternName: string }
  ): CadEntity[] {
    const out: CadEntity[] = [];
    if (pattern.zigzagPolyline && pattern.zigzagPolyline.length >= 2) {
      out.push({
        id: `cad-patzig-${Date.now()}`,
        handle: nextCadHandle(),
        type: 'LWPOLYLINE',
        layer: options.layer,
        color: options.color,
        closed: false,
        name: `${options.patternName} Pattern`,
        vertices: pattern.zigzagPolyline.map((p) => ({ x: p.x, y: p.y })),
      });
    }
    pattern.lines.forEach((s, idx) => {
      out.push({
        id: `cad-patseg-${Date.now()}-${idx}`,
        handle: nextCadHandle(),
        type: 'LINE',
        layer: options.layer,
        color: options.color,
        x1: s.x1,
        y1: s.y1,
        x2: s.x2,
        y2: s.y2,
      });
    });
    pattern.circles.forEach((c, idx) => {
      out.push({
        id: `cad-patcir-${Date.now()}-${idx}`,
        handle: nextCadHandle(),
        type: 'CIRCLE',
        layer: options.layer,
        color: options.color,
        x: c.x,
        y: c.y,
        radius: c.r,
      });
    });
    pattern.squares.forEach((sq, idx) => {
      out.push({
        id: `cad-patsq-${Date.now()}-${idx}`,
        handle: nextCadHandle(),
        type: 'LWPOLYLINE',
        layer: options.layer,
        color: options.color,
        closed: true,
        vertices: sq.corners.map((pt) => ({ x: pt.x, y: pt.y })),
      });
    });
    pattern.texts.forEach((t, idx) => {
      out.push({
        id: `cad-pattxt-${Date.now()}-${idx}`,
        handle: nextCadHandle(),
        type: 'TEXT',
        layer: options.layer,
        color: options.color,
        x: t.x,
        y: t.y,
        text: t.text,
        textHeight: t.height,
        rotation: t.angleDeg,
      });
    });
    return out;
  },
};

export const AutoCADDataExtractionService = {
  extractEntityCoordinates(entities: CadEntity[]): ExtractedEntityCoordinateRow[] {
    const rows: ExtractedEntityCoordinateRow[] = [];
    for (const e of entities) {
      if ((e.type === 'POINT' || e.type === 'TEXT' || e.type === 'CIRCLE') && e.x !== undefined && e.y !== undefined) {
        rows.push({
          entityId: e.id,
          handle: e.handle,
          entityType: e.type,
          layer: e.layer,
          vertexIndex: 1,
          x: e.x,
          y: e.y,
          z: e.z ?? 0,
          label: e.text || e.name,
        });
      } else if (e.type === 'LINE' && e.x1 !== undefined && e.y1 !== undefined && e.x2 !== undefined && e.y2 !== undefined) {
        rows.push({
          entityId: e.id,
          handle: e.handle,
          entityType: e.type,
          layer: e.layer,
          vertexIndex: 1,
          x: e.x1,
          y: e.y1,
          z: e.z1 ?? 0,
          label: 'Start',
        });
        rows.push({
          entityId: e.id,
          handle: e.handle,
          entityType: e.type,
          layer: e.layer,
          vertexIndex: 2,
          x: e.x2,
          y: e.y2,
          z: e.z2 ?? 0,
          label: 'End',
        });
      } else if (e.vertices && e.vertices.length > 0) {
        e.vertices.forEach((v, idx) => {
          rows.push({
            entityId: e.id,
            handle: e.handle,
            entityType: e.type,
            layer: e.layer,
            vertexIndex: idx + 1,
            x: v.x,
            y: v.y,
            z: v.z ?? 0,
            label: e.name,
          });
        });
      }
    }
    return rows;
  },
};

export const DEFAULT_DRAWING_CRS = CoordinateSystemService.buildWgs84Utm(45, 'N', 'Metres');
