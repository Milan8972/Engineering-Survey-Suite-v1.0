import JSZip from 'jszip';
import { CadEntity } from '../../types/survey';
import { generateDxfFromEntities, parseDxfFile } from '../cadService';
import {
  buildMultiSheetExcelBlob,
  ExcelSheetSpec,
  exportMultiSheetExcel,
  exportToCsv,
  triggerFileDownload,
} from '../excelService';
import { createKmzBlob, generateKmlXml, KmlFeaturePoint, readKmlOrKmzFile } from '../kmlService';
import { AutodeskLoggingService } from './AutodeskLoggingService';
import { Civil3DAlignment, Civil3DCogoPoint, Civil3DDocumentModel, Civil3DSurface } from './Civil3DServices';
import { CoordinateSystemSpec, CoordinateTransformationService } from './CoordinateAndUnitServices';

export type ExchangeFormat =
  | 'DXF'
  | 'XLSX'
  | 'CSV'
  | 'TXT'
  | 'SCR'
  | 'LandXML'
  | 'KML'
  | 'KMZ'
  | 'GeoJSON';

export interface CentralExchangeRecord {
  id: string;
  label: string;
  x: number; // Easting or Lon
  y: number; // Northing or Lat
  z: number;
  layer: string;
  entityType: string;
  description?: string;
}

export interface TransferHistoryEntry {
  id: string;
  timestamp: string;
  direction: 'IMPORT' | 'EXPORT';
  format: ExchangeFormat;
  fileName: string;
  recordCount: number;
  sourceCrs: string;
  destinationCrs: string;
  status: 'Success' | 'Warning' | 'Failed';
  notes: string;
}

export const ExcelExportService = {
  exportWorkbook: exportMultiSheetExcel,
  buildBlob: buildMultiSheetExcelBlob,
};

export const CSVExportService = {
  exportCsv: exportToCsv,
};

export const LandXMLImportService = {
  parseLandXmlText(xmlText: string): {
    cogoPoints: Array<Omit<Civil3DCogoPoint, 'id'>>;
    alignments: Array<{ name: string; vertices: Array<{ x: number; y: number; z?: number }> }>;
    surfaces: Array<{ name: string; pointCount: number; faceCount: number }>;
    warnings: string[];
  } {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('Malformed LandXML document: XML parsing failed.');
    }

    const warnings: string[] = [];
    const cogoPoints: Array<Omit<Civil3DCogoPoint, 'id'>> = [];

    // LandXML <CgPoint name="101" desc="BM">Northing Easting Elev</CgPoint>
    doc.querySelectorAll('CgPoint').forEach((el, idx) => {
      const nums = (el.textContent || '')
        .trim()
        .split(/\s+/)
        .map(Number)
        .filter((n) => Number.isFinite(n));
      if (nums.length >= 2) {
        const [northing, easting, elev] = nums;
        const name = el.getAttribute('name') || `CG-${idx + 1}`;
        const pNum = parseInt(name.replace(/\D/g, ''), 10);
        cogoPoints.push({
          pointNumber: Number.isFinite(pNum) ? pNum : 100 + idx + 1,
          name,
          easting,
          northing,
          elevation: elev ?? 0,
          rawDescription: el.getAttribute('desc') || 'LandXML CgPoint',
          pointGroup: 'LandXML_Import',
        });
      }
    });

    const alignments: Array<{ name: string; vertices: Array<{ x: number; y: number; z?: number }> }> = [];
    doc.querySelectorAll('Alignment').forEach((alnEl, idx) => {
      const name = alnEl.getAttribute('name') || `Alignment_${idx + 1}`;
      const vertices: Array<{ x: number; y: number; z?: number }> = [];
      alnEl.querySelectorAll('CoordGeom Line Start, CoordGeom Line End').forEach((ptEl) => {
        const parts = (ptEl.textContent || '').trim().split(/\s+/).map(Number);
        if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
          const last = vertices[vertices.length - 1];
          if (!last || Math.hypot(last.x - parts[1], last.y - parts[0]) > 1e-4) {
            vertices.push({ x: parts[1], y: parts[0], z: 0 });
          }
        }
      });
      if (vertices.length >= 2) alignments.push({ name, vertices });
    });

    const surfaces: Array<{ name: string; pointCount: number; faceCount: number }> = [];
    doc.querySelectorAll('Surface').forEach((surfEl, idx) => {
      const name = surfEl.getAttribute('name') || `Surface_${idx + 1}`;
      const pointCount = surfEl.querySelectorAll('Pnts P').length;
      const faceCount = surfEl.querySelectorAll('Faces F').length;
      surfaces.push({ name, pointCount, faceCount });
    });

    if (cogoPoints.length === 0 && alignments.length === 0 && surfaces.length === 0) {
      warnings.push('No <CgPoint>, <Alignment>, or <Surface> elements detected in LandXML file.');
    }

    return { cogoPoints, alignments, surfaces, warnings };
  },
};

export const LandXMLExportService = {
  generateLandXml(docModel: Civil3DDocumentModel, units: string = 'Metres'): string {
    const unitTag = units === 'Feet' ? 'foot' : 'meter';
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const cgPointsXml = docModel.cogoPoints
      .map(
        (p) =>
          `      <CgPoint name="${esc(String(p.pointNumber))}" desc="${esc(p.rawDescription)}" code="${esc(p.name)}">${p.northing.toFixed(4)} ${p.easting.toFixed(4)} ${p.elevation.toFixed(4)}</CgPoint>`
      )
      .join('\n');

    const alnXml = docModel.alignments
      .map((a: Civil3DAlignment) => {
        const segs: string[] = [];
        for (let i = 0; i < a.vertices.length - 1; i++) {
          const p1 = a.vertices[i];
          const p2 = a.vertices[i + 1];
          segs.push(
            `        <Line>\n          <Start>${p1.y.toFixed(4)} ${p1.x.toFixed(4)}</Start>\n          <End>${p2.y.toFixed(4)} ${p2.x.toFixed(4)}</End>\n        </Line>`
          );
        }
        return `    <Alignment name="${esc(a.name)}" length="${a.length2D.toFixed(3)}" staStart="${a.startStation.toFixed(3)}" desc="${esc(a.description)}">\n      <CoordGeom>\n${segs.join('\n')}\n      </CoordGeom>\n    </Alignment>`;
      })
      .join('\n');

    const surfXml = docModel.surfaces
      .map((s: Civil3DSurface) => {
        const pnts = s.points
          .map((pt) => `          <P id="${pt.id}">${pt.y.toFixed(4)} ${pt.x.toFixed(4)} ${pt.z.toFixed(4)}</P>`)
          .join('\n');
        const faces = s.triangles.map((t) => `          <F>${t.p1} ${t.p2} ${t.p3}</F>`).join('\n');
        return `    <Surface name="${esc(s.name)}" desc="${esc(s.description)}">\n      <Definition surfType="TIN">\n        <Pnts>\n${pnts}\n        </Pnts>\n        <Faces>\n${faces}\n        </Faces>\n      </Definition>\n    </Surface>`;
      })
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" date="${new Date().toISOString().slice(0, 10)}" time="${new Date().toTimeString().slice(0, 8)}" version="1.2">
  <Units>
    <Metric linearUnit="${unitTag}" areaUnit="squareMeter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars" angularUnit="decimal degrees" directionUnit="decimal degrees"/>
  </Units>
  <Application name="Engineering Survey Suite v1.0" desc="Central Autodesk Integration LandXML Exchange" version="1.0"/>
  <CgPoints>
${cgPointsXml}
  </CgPoints>
  <Alignments>
${alnXml}
  </Alignments>
  <Surfaces>
${surfXml}
  </Surfaces>
</LandXML>`;
  },
};

export const Civil3DLandXMLService = {
  importFile: async (file: File) => {
    const text = await file.text();
    return LandXMLImportService.parseLandXmlText(text);
  },
  exportDocument: LandXMLExportService.generateLandXml,
};

export const DrawingPreviewService = {
  summarize(entities: CadEntity[]) {
    const layers = new Set(entities.map((e) => e.layer));
    return { entityCount: entities.length, layerCount: layers.size };
  },
};

const HISTORY_KEY = 'ess_v1_transfer_history';

class CentralImportExportEngineClass {
  private history: TransferHistoryEntry[] = [];
  private listeners = new Set<() => void>();

  constructor() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.history = parsed.slice(0, 50);
      }
    } catch {
      this.history = [];
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  recordTransfer(entry: Omit<TransferHistoryEntry, 'id' | 'timestamp'>): TransferHistoryEntry {
    const rec: TransferHistoryEntry = {
      ...entry,
      id: `TRF-${Date.now().toString(36).toUpperCase()}`,
      timestamp: new Date().toLocaleTimeString(),
    };
    this.history = [rec, ...this.history].slice(0, 50);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(this.history));
    } catch {
      // ignore
    }
    AutodeskLoggingService.record(
      rec.status === 'Failed' ? 'ERROR' : rec.status === 'Warning' ? 'WARNING' : 'SUCCESS',
      'IMPORT_EXPORT',
      'CentralImportExportEngine',
      `${rec.direction} ${rec.format}: ${rec.fileName} (${rec.recordCount} records)`,
      rec.notes
    );
    this.emit();
    return rec;
  }

  getHistory(): TransferHistoryEntry[] {
    return this.history;
  }

  clearHistory(): void {
    this.history = [];
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // ignore
    }
    this.emit();
  }

  /**
   * Format support matrix with complete honesty about Civil 3D object fidelity & binary formats
   */
  getFormatSupportInfo(fmt: ExchangeFormat): {
    canImportInWeb: boolean;
    canExportInWeb: boolean;
    fidelityWarning?: string;
  } {
    switch (fmt) {
      case 'LandXML':
        return {
          canImportInWeb: true,
          canExportInWeb: true,
          fidelityWarning:
            'LandXML 1.2 transfers COGO Points, Alignments, and TIN Surfaces cleanly, though Civil 3D label styles, corridor assemblies, and custom property sets are not preserved by LandXML.',
        };
      default:
        return {
          canImportInWeb: true,
          canExportInWeb: true,
          fidelityWarning:
            'File exchange formats preserve geometry/coordinates and attributes; Civil 3D-specific dynamic object relationships require native .DWG via the Civil 3D host plug-in.',
        };
    }
  }

  async parseGeoJsonFile(file: File): Promise<CentralExchangeRecord[]> {
    const text = await file.text();
    const json = JSON.parse(text);
    const features = Array.isArray(json?.features) ? json.features : [];
    const out: CentralExchangeRecord[] = [];
    features.forEach((f: { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }, idx: number) => {
      const props = f.properties || {};
      const label = String(props.name || props.PointID || props.id || `GJ-${idx + 1}`);
      const layer = String(props.layer || 'GEOJSON_IMPORT');
      const geom = f.geometry;
      if (!geom || !geom.coordinates) return;

      if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
        const [x, y, z] = geom.coordinates as number[];
        if (Number.isFinite(x) && Number.isFinite(y)) {
          out.push({ id: `gj-${idx}`, label, x, y, z: Number.isFinite(z) ? z : 0, layer, entityType: 'POINT' });
        }
      } else if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
        (geom.coordinates as number[][]).forEach((pt, vIdx) => {
          if (Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
            out.push({
              id: `gj-${idx}-${vIdx}`,
              label: `${label}_V${vIdx + 1}`,
              x: pt[0],
              y: pt[1],
              z: Number.isFinite(pt[2]) ? pt[2] : 0,
              layer,
              entityType: 'LWPOLYLINE',
            });
          }
        });
      }
    });
    return out;
  }

  buildGeoJson(records: CentralExchangeRecord[]): string {
    const fc = {
      type: 'FeatureCollection',
      features: records.map((r) => ({
        type: 'Feature',
        properties: {
          name: r.label,
          layer: r.layer,
          entityType: r.entityType,
          description: r.description || '',
        },
        geometry: {
          type: 'Point',
          coordinates: [r.x, r.y, r.z],
        },
      })),
    };
    return JSON.stringify(fc, null, 2);
  }

  async exportRecordsToFormat(
    format: ExchangeFormat,
    baseName: string,
    records: CentralExchangeRecord[],
    sourceCrs: CoordinateSystemSpec,
    destinationCrs: CoordinateSystemSpec,
    c3dDoc: Civil3DDocumentModel
  ): Promise<{ fileName: string; warnings: string[] }> {
    const warnings: string[] = [];
    const transformed: CentralExchangeRecord[] = [];

    for (const r of records) {
      const res = CoordinateTransformationService.transformPoint(r.x, r.y, r.z, sourceCrs, destinationCrs);
      if (res.error) {
        warnings.push(`${r.label}: ${res.error}`);
      } else {
        transformed.push({ ...r, x: res.x, y: res.y, z: res.z ?? r.z });
      }
    }

    if (format === 'XLSX') {
      const fn = `${baseName}.xlsx`;
      const sheets: ExcelSheetSpec[] = [
        {
          name: 'Exported_Survey_Data',
          headers: ['Label', 'X / Easting / Lon', 'Y / Northing / Lat', 'Z / Elevation', 'Layer', 'Entity Type', 'Destination CRS'],
          rows: transformed.map((r) => [r.label, r.x, r.y, r.z, r.layer, r.entityType, destinationCrs.code]),
        },
      ];
      ExcelExportService.exportWorkbook(fn, sheets);
      return { fileName: fn, warnings };
    }

    if (format === 'CSV' || format === 'TXT') {
      const ext = format === 'TXT' ? 'txt' : 'csv';
      const fn = `${baseName}.${ext}`;
      CSVExportService.exportCsv(
        fn,
        ['Label', 'X', 'Y', 'Z', 'Layer', 'EntityType', 'CRS'],
        transformed.map((r) => [r.label, r.x, r.y, r.z, r.layer, r.entityType, destinationCrs.code])
      );
      return { fileName: fn, warnings };
    }

    if (format === 'GeoJSON') {
      const fn = `${baseName}.geojson`;
      triggerFileDownload(new Blob([this.buildGeoJson(transformed)], { type: 'application/geo+json' }), fn);
      return { fileName: fn, warnings };
    }

    if (format === 'LandXML') {
      const fn = `${baseName}.xml`;
      const augmentedDoc: Civil3DDocumentModel = {
        ...c3dDoc,
        cogoPoints: transformed.map((r, i) => ({
          id: r.id,
          pointNumber: 100 + i + 1,
          name: r.label,
          easting: r.x,
          northing: r.y,
          elevation: r.z,
          rawDescription: r.description || r.layer,
          pointGroup: r.layer,
        })),
      };
      const xml = LandXMLExportService.generateLandXml(augmentedDoc, String(destinationCrs.units));
      triggerFileDownload(new Blob([xml], { type: 'application/xml' }), fn);
      return { fileName: fn, warnings };
    }

    if (format === 'DXF') {
      const fn = `${baseName}.dxf`;
      const ents: CadEntity[] = transformed.map((r, idx) => ({
        id: `exp-${idx}`,
        handle: (1000 + idx).toString(16).toUpperCase(),
        type: 'POINT',
        layer: r.layer || 'SURVEY_EXPORT',
        color: 'Yellow',
        x: r.x,
        y: r.y,
        z: r.z,
      }));
      const dxf = generateDxfFromEntities(ents);
      triggerFileDownload(new Blob([dxf], { type: 'application/dxf' }), fn);
      return { fileName: fn, warnings };
    }

    if (format === 'SCR') {
      const fn = `${baseName}.scr`;
      const lines = [
        '; Engineering Survey Suite v1.0 - Central SCR Export',
        'OSMODE 0',
        ...transformed.map((r) => `_POINT ${r.x.toFixed(4)},${r.y.toFixed(4)},${r.z.toFixed(4)}\r\n-TEXT ${r.x.toFixed(4)},${r.y.toFixed(4)} 2.5 0 ${r.label}`),
        '_ZOOM _E',
      ];
      triggerFileDownload(new Blob([lines.join('\r\n')], { type: 'text/plain' }), fn);
      return { fileName: fn, warnings };
    }

    if (format === 'KML' || format === 'KMZ') {
      const kmlPts: KmlFeaturePoint[] = transformed.map((r) => ({
        id: r.id,
        name: r.label,
        description: `${r.layer} (${r.entityType})`,
        lat: r.y,
        lon: r.x,
        elevation: r.z,
        geometryType: 'Point',
        groupName: r.layer,
      }));
      const kml = generateKmlXml(kmlPts, {
        documentName: baseName,
        exportPoints: true,
        exportLine: false,
        exportPolygon: false,
        includeElevation: true,
        pointColorHex: '#38bdf8',
        lineColorHex: '#facc15',
        lineWidth: 2.5,
        polygonFillHex: '#22c55e',
        polygonOpacity: 0.35,
      });
      if (format === 'KML') {
        const fn = `${baseName}.kml`;
        triggerFileDownload(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' }), fn);
        return { fileName: fn, warnings };
      } else {
        const fn = `${baseName}.kmz`;
        const blob = await createKmzBlob(kml);
        triggerFileDownload(blob, fn);
        return { fileName: fn, warnings };
      }
    }

    throw new Error(`Export to "${format}" requires the desktop Autodesk/GDAL bridge.`);
  }

  async parseDxfToRecords(file: File): Promise<CentralExchangeRecord[]> {
    const drawing = await parseDxfFile(file);
    const out: CentralExchangeRecord[] = [];
    drawing.entities.forEach((e, idx) => {
      if (e.x !== undefined && e.y !== undefined) {
        out.push({ id: `dxf-${idx}`, label: e.text || e.handle, x: e.x, y: e.y, z: e.z ?? 0, layer: e.layer, entityType: e.type });
      } else if (e.vertices) {
        e.vertices.forEach((v, vIdx) => {
          out.push({ id: `dxf-${idx}-${vIdx}`, label: `${e.handle}_V${vIdx + 1}`, x: v.x, y: v.y, z: v.z ?? 0, layer: e.layer, entityType: e.type });
        });
      }
    });
    return out;
  }

  async parseTxtToRecords(file: File): Promise<CentralExchangeRecord[]> {
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && !l.startsWith('//'));
    const out: CentralExchangeRecord[] = [];
    lines.forEach((line, idx) => {
      const cols = line.includes('\t')
        ? line.split('\t').map((c) => c.trim())
        : line.includes(';')
        ? line.split(';').map((c) => c.trim())
        : line.includes(',')
        ? line.split(',').map((c) => c.trim())
        : line.split(/\s+/).map((c) => c.trim());
      if (cols.length < 2) return;
      const c0 = Number(cols[0]);
      const c1 = Number(cols[1]);
      if (idx === 0 && !Number.isFinite(c0) && !Number.isFinite(c1)) {
        // Header row
        return;
      }
      if (Number.isFinite(c0) && Number.isFinite(c1)) {
        const z = Number.isFinite(Number(cols[2])) ? Number(cols[2]) : 0;
        const label = cols[3] || `PT-${out.length + 1}`;
        out.push({ id: `txt-${idx}`, label, x: c0, y: c1, z, layer: 'TXT_IMPORT', entityType: 'POINT' });
      } else if (cols.length >= 3 && Number.isFinite(c1) && Number.isFinite(Number(cols[2]))) {
        const z = Number.isFinite(Number(cols[3])) ? Number(cols[3]) : 0;
        out.push({
          id: `txt-${idx}`,
          label: cols[0] || `PT-${out.length + 1}`,
          x: c1,
          y: Number(cols[2]),
          z,
          layer: 'TXT_IMPORT',
          entityType: 'POINT',
        });
      }
    });
    if (out.length === 0) {
      throw new Error(`No valid numeric coordinate rows were found in "${file.name}".`);
    }
    return out;
  }

  async parseKmlKmzToRecords(file: File): Promise<CentralExchangeRecord[]> {
    const { kmlXml } = await readKmlOrKmzFile(file);
    const parser = new DOMParser();
    const doc = parser.parseFromString(kmlXml, 'application/xml');
    const out: CentralExchangeRecord[] = [];
    doc.querySelectorAll('Placemark').forEach((pm, idx) => {
      const name = pm.querySelector('name')?.textContent?.trim() || `PM-${idx + 1}`;
      const coordsText = pm.querySelector('coordinates')?.textContent?.trim() || '';
      const firstCoord = coordsText.split(/\s+/)[0];
      if (!firstCoord) return;
      const [lon, lat, elev] = firstCoord.split(',').map(Number);
      if (Number.isFinite(lon) && Number.isFinite(lat)) {
        out.push({ id: `kml-${idx}`, label: name, x: lon, y: lat, z: Number.isFinite(elev) ? elev : 0, layer: 'KML_IMPORT', entityType: 'POINT' });
      }
    });
    return out;
  }

  async exportProjectSnapshotZip(projectName: string, drawing: CadEntity[], c3d: Civil3DDocumentModel): Promise<string> {
    const zip = new JSZip();
    zip.file(`${projectName}_Drawing.dxf`, generateDxfFromEntities(drawing));
    zip.file(`${projectName}_Civil3D.xml`, LandXMLExportService.generateLandXml(c3d));
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const fn = `${projectName.replace(/\s+/g, '_')}_ProjectBundle.zip`;
    triggerFileDownload(blob, fn);
    return fn;
  }
}

export const CentralImportExportEngine = new CentralImportExportEngineClass();
