import {
  CAD_COLOR_MAP,
  CadColorName,
  CadDrawing,
  CadEntity,
  CadVertex,
} from '../types/survey';
import {
  ChainageStation,
  DimensionGeometry,
  PatternGeometryResult,
} from './coordinateMath';
import { triggerFileDownload } from './excelService';

let handleSeq = 500;
export function nextCadHandle(): string {
  handleSeq += 1;
  return handleSeq.toString(16).toUpperCase().padStart(4, '0');
}

function aciToColorName(aci: number): CadColorName {
  switch (aci) {
    case 1:
      return 'Red';
    case 2:
      return 'Yellow';
    case 3:
      return 'Green';
    case 4:
      return 'Cyan';
    case 5:
      return 'Blue';
    case 6:
      return 'Magenta';
    case 30:
      return 'Orange';
    default:
      return 'White';
  }
}

/**
 * Generate AutoCAD .SCR script for Tool 01 (Text Plotter)
 */
export function generateTextPlotterScr(
  records: Array<{ x: number; y: number; z?: number; text: string }>,
  options: {
    layer: string;
    color: CadColorName;
    textHeight: number;
    rotation: number;
    textStyle: string;
    createLayer: boolean;
    plotPointMarker?: boolean;
    zoomExtents?: boolean;
  }
): string {
  const lines: string[] = [
    '; Engineering Survey Suite v1.0 - AutoCAD Text Plotter Script',
    'OSMODE 0',
    'CMDECHO 0',
  ];

  const aci = CAD_COLOR_MAP[options.color]?.aci ?? 2;
  if (options.createLayer) {
    lines.push(`-LAYER M "${options.layer}" C ${aci} "${options.layer}" `);
  } else {
    lines.push(`-LAYER S "${options.layer}" `);
  }

  if (options.textStyle && options.textStyle !== 'Standard') {
    lines.push(`-STYLE "${options.textStyle}" Arial 0 1 0 N N`);
  }

  for (const r of records) {
    const coord = r.z !== undefined && Number.isFinite(r.z)
      ? `${r.x.toFixed(4)},${r.y.toFixed(4)},${r.z.toFixed(4)}`
      : `${r.x.toFixed(4)},${r.y.toFixed(4)}`;

    if (options.plotPointMarker) {
      lines.push(`_POINT ${coord}`);
    }
    lines.push(`-TEXT ${coord} ${options.textHeight.toFixed(3)} ${options.rotation.toFixed(3)} ${r.text}`);
  }

  if (options.zoomExtents) {
    lines.push('_ZOOM _E');
  }
  lines.push('CMDECHO 1');
  return lines.join('\r\n');
}

/**
 * Generate AutoCAD .SCR script for Tool 02 (Polyline Creator)
 */
export function generatePolylineScr(
  vertices: Array<{ id: string; x: number; y: number; z?: number }>,
  options: {
    is3D: boolean;
    closed: boolean;
    layer: string;
    color: CadColorName;
    createVertexPoints: boolean;
    addPointText: boolean;
    textHeight: number;
    textOffset: number;
  }
): string {
  const lines: string[] = [
    '; Engineering Survey Suite v1.0 - AutoCAD Polyline Creator Script',
    'OSMODE 0',
  ];
  const aci = CAD_COLOR_MAP[options.color]?.aci ?? 2;
  lines.push(`-LAYER M "${options.layer}" C ${aci} "${options.layer}" `);

  lines.push(options.is3D ? '_3DPOLY' : '_PLINE');
  for (const v of vertices) {
    if (options.is3D) {
      lines.push(`${v.x.toFixed(4)},${v.y.toFixed(4)},${(v.z ?? 0).toFixed(4)}`);
    } else {
      lines.push(`${v.x.toFixed(4)},${v.y.toFixed(4)}`);
    }
  }
  lines.push(options.closed ? 'C' : '');

  if (options.createVertexPoints) {
    for (const v of vertices) {
      lines.push(`_POINT ${v.x.toFixed(4)},${v.y.toFixed(4)},${(v.z ?? 0).toFixed(4)}`);
    }
  }

  if (options.addPointText) {
    for (const v of vertices) {
      const tx = v.x + options.textOffset;
      const ty = v.y + options.textOffset;
      lines.push(`-TEXT ${tx.toFixed(4)},${ty.toFixed(4)} ${options.textHeight.toFixed(3)} 0 ${v.id}`);
    }
  }

  lines.push('_ZOOM _E');
  return lines.join('\r\n');
}

/**
 * Generate AutoCAD .SCR script for Tool 06 (Chainage Generator)
 */
export function generateChainageScr(
  stations: ChainageStation[],
  options: {
    layer: string;
    color: CadColorName;
    textHeight: number;
    createPoints: boolean;
    createMarkers: boolean;
    createLabels: boolean;
    createTicks: boolean;
    rotationMode: 'Perpendicular' | 'Parallel' | 'Fixed';
    fixedAngle: number;
  }
): string {
  const lines: string[] = [
    '; Engineering Survey Suite v1.0 - AutoCAD Chainage Generator Script (2D Plan Distance)',
    'OSMODE 0',
  ];
  const aci = CAD_COLOR_MAP[options.color]?.aci ?? 2;
  lines.push(`-LAYER M "${options.layer}" C ${aci} "${options.layer}" `);

  for (const st of stations) {
    if (options.createPoints) {
      lines.push(`_POINT ${st.easting.toFixed(4)},${st.northing.toFixed(4)},${st.elevation.toFixed(4)}`);
    }
    if (options.createMarkers) {
      lines.push(`_CIRCLE ${st.easting.toFixed(4)},${st.northing.toFixed(4)} ${(options.textHeight * 0.45).toFixed(3)}`);
    }
    if (options.createTicks) {
      lines.push(
        `_LINE ${st.tickStart.x.toFixed(4)},${st.tickStart.y.toFixed(4)} ${st.tickEnd.x.toFixed(4)},${st.tickEnd.y.toFixed(4)} `
      );
    }
    if (options.createLabels) {
      const rot =
        options.rotationMode === 'Perpendicular'
          ? st.angleDeg + 90
          : options.rotationMode === 'Parallel'
          ? st.angleDeg
          : options.fixedAngle;
      lines.push(
        `-TEXT ${st.tickEnd.x.toFixed(4)},${st.tickEnd.y.toFixed(4)} ${options.textHeight.toFixed(3)} ${rot.toFixed(3)} ${st.chainageLabel}`
      );
    }
  }
  lines.push('_ZOOM _E');
  return lines.join('\r\n');
}

/**
 * Generate AutoCAD .SCR script for Tool 07 (Automatic Line Dimensioning - straight LINE entities only)
 */
export function generateDimensionScr(
  dims: DimensionGeometry[],
  options: {
    layer: string;
    color: CadColorName;
    textHeight: number;
    dimStyle: string;
  }
): string {
  const lines: string[] = [
    '; Engineering Survey Suite v1.0 - Automatic Line Dimensioning Script (Straight LINE entities only)',
    'OSMODE 0',
  ];
  const aci = CAD_COLOR_MAP[options.color]?.aci ?? 4;
  lines.push(`-LAYER M "${options.layer}" C ${aci} "${options.layer}" `);
  lines.push(`DIMTXT ${options.textHeight.toFixed(3)}`);
  if (options.dimStyle) {
    lines.push(`-DIMSTYLE R "${options.dimStyle}"`);
  }

  for (const d of dims) {
    lines.push(
      `_DIMALIGNED ${d.x1.toFixed(4)},${d.y1.toFixed(4)} ${d.x2.toFixed(4)},${d.y2.toFixed(4)} ${d.midX.toFixed(4)},${d.midY.toFixed(4)}`
    );
  }
  lines.push('_ZOOM _E');
  return lines.join('\r\n');
}

/**
 * Generate AutoCAD .SCR script for Tool 09 (Custom Line Patterns Along Polyline)
 */
export function generatePatternScr(
  pattern: PatternGeometryResult,
  options: {
    patternName: string;
    layer: string;
    color: CadColorName;
  }
): string {
  const lines: string[] = [
    `; Engineering Survey Suite v1.0 - Custom Line Pattern (${options.patternName})`,
    'OSMODE 0',
  ];
  const aci = CAD_COLOR_MAP[options.color]?.aci ?? 2;
  lines.push(`-LAYER M "${options.layer}" C ${aci} "${options.layer}" `);

  if (pattern.zigzagPolyline && pattern.zigzagPolyline.length >= 2) {
    lines.push('_PLINE');
    for (const p of pattern.zigzagPolyline) {
      lines.push(`${p.x.toFixed(4)},${p.y.toFixed(4)}`);
    }
    lines.push('');
  }

  for (const ln of pattern.lines) {
    lines.push(`_LINE ${ln.x1.toFixed(4)},${ln.y1.toFixed(4)} ${ln.x2.toFixed(4)},${ln.y2.toFixed(4)} `);
  }

  for (const c of pattern.circles) {
    lines.push(`_CIRCLE ${c.x.toFixed(4)},${c.y.toFixed(4)} ${c.r.toFixed(4)}`);
  }

  for (const sq of pattern.squares) {
    lines.push('_PLINE');
    for (const pt of sq.corners) {
      lines.push(`${pt.x.toFixed(4)},${pt.y.toFixed(4)}`);
    }
    lines.push('C');
  }

  for (const t of pattern.texts) {
    lines.push(`-TEXT J MC ${t.x.toFixed(4)},${t.y.toFixed(4)} ${t.height.toFixed(3)} ${t.angleDeg.toFixed(3)} ${t.text}`);
  }

  lines.push('_ZOOM _E');
  return lines.join('\r\n');
}

/**
 * Generate a valid ASCII AutoCAD R12 DXF file from CadEntity[]
 */
export function generateDxfFromEntities(entities: CadEntity[]): string {
  const out: string[] = [];
  const push = (code: number, val: string | number) => {
    out.push(String(code), String(val));
  };

  // HEADER
  push(0, 'SECTION');
  push(2, 'HEADER');
  push(9, '$ACADVER');
  push(1, 'AC1009');
  push(0, 'ENDSEC');

  // TABLES (LAYERS)
  const layers = new Map<string, number>();
  for (const e of entities) {
    if (!layers.has(e.layer)) {
      layers.set(e.layer, CAD_COLOR_MAP[e.color]?.aci ?? 7);
    }
  }

  push(0, 'SECTION');
  push(2, 'TABLES');
  push(0, 'TABLE');
  push(2, 'LAYER');
  push(70, layers.size);
  layers.forEach((aci, layerName) => {
    push(0, 'LAYER');
    push(2, layerName);
    push(70, 0);
    push(62, aci);
    push(6, 'CONTINUOUS');
  });
  push(0, 'ENDTAB');
  push(0, 'ENDSEC');

  // ENTITIES
  push(0, 'SECTION');
  push(2, 'ENTITIES');

  for (const e of entities) {
    const aci = CAD_COLOR_MAP[e.color]?.aci ?? 7;
    if (e.type === 'POINT' && e.x !== undefined && e.y !== undefined) {
      push(0, 'POINT');
      push(5, e.handle);
      push(8, e.layer);
      push(62, aci);
      push(10, e.x.toFixed(4));
      push(20, e.y.toFixed(4));
      push(30, (e.z ?? 0).toFixed(4));
    } else if (e.type === 'TEXT' && e.x !== undefined && e.y !== undefined) {
      push(0, 'TEXT');
      push(5, e.handle);
      push(8, e.layer);
      push(62, aci);
      push(10, e.x.toFixed(4));
      push(20, e.y.toFixed(4));
      push(30, (e.z ?? 0).toFixed(4));
      push(40, (e.textHeight ?? 2.5).toFixed(3));
      push(50, (e.rotation ?? 0).toFixed(3));
      push(1, e.text ?? '');
    } else if (e.type === 'CIRCLE' && e.x !== undefined && e.y !== undefined) {
      push(0, 'CIRCLE');
      push(5, e.handle);
      push(8, e.layer);
      push(62, aci);
      push(10, e.x.toFixed(4));
      push(20, e.y.toFixed(4));
      push(30, (e.z ?? 0).toFixed(4));
      push(40, (e.radius ?? 1.0).toFixed(4));
    } else if (
      e.type === 'LINE' &&
      e.x1 !== undefined &&
      e.y1 !== undefined &&
      e.x2 !== undefined &&
      e.y2 !== undefined
    ) {
      push(0, 'LINE');
      push(5, e.handle);
      push(8, e.layer);
      push(62, aci);
      push(10, e.x1.toFixed(4));
      push(20, e.y1.toFixed(4));
      push(30, (e.z1 ?? 0).toFixed(4));
      push(11, e.x2.toFixed(4));
      push(21, e.y2.toFixed(4));
      push(31, (e.z2 ?? 0).toFixed(4));
    } else if (e.type === 'LWPOLYLINE' && e.vertices && e.vertices.length >= 2) {
      push(0, 'POLYLINE');
      push(5, e.handle);
      push(8, e.layer);
      push(62, aci);
      push(66, 1);
      push(70, (e.closed ? 1 : 0) | (e.is3D ? 8 : 0));
      for (const v of e.vertices) {
        push(0, 'VERTEX');
        push(8, e.layer);
        push(10, v.x.toFixed(4));
        push(20, v.y.toFixed(4));
        push(30, (v.z ?? 0).toFixed(4));
      }
      push(0, 'SEQEND');
    }
  }

  push(0, 'ENDSEC');
  push(0, 'EOF');
  return out.join('\r\n');
}

/**
 * Parse a real ASCII AutoCAD .DXF file into a CadDrawing
 */
export async function parseDxfFile(file: File): Promise<CadDrawing> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.dxf')) {
    throw new Error(
      `Direct binary "${file.name}" parsing requires AutoCAD desktop COM or DXF export. Please save/export your drawing as ASCII .DXF to import it in web mode.`
    );
  }

  const text = await file.text();
  const rawLines = text.replace(/\r\n/g, '\n').split('\n');
  const pairs: Array<{ code: number; val: string }> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = parseInt(rawLines[i].trim(), 10);
    const val = rawLines[i + 1].trim();
    if (!Number.isNaN(code)) {
      pairs.push({ code, val });
    }
  }

  const entities: CadEntity[] = [];
  let inEntities = false;
  let i = 0;

  while (i < pairs.length) {
    const { code, val } = pairs[i];
    if (code === 0 && val === 'SECTION' && pairs[i + 1]?.code === 2 && pairs[i + 1]?.val === 'ENTITIES') {
      inEntities = true;
      i += 2;
      continue;
    }
    if (inEntities && code === 0 && val === 'ENDSEC') {
      break;
    }

    if (inEntities && code === 0) {
      const entityType = val.toUpperCase();
      i++;
      const props: Array<{ code: number; val: string }> = [];
      while (i < pairs.length && pairs[i].code !== 0) {
        props.push(pairs[i]);
        i++;
      }

      const getStr = (c: number, fb = '') => props.find((p) => p.code === c)?.val ?? fb;
      const getNum = (c: number, fb = 0) => {
        const v = props.find((p) => p.code === c)?.val;
        const n = v !== undefined ? parseFloat(v) : NaN;
        return Number.isFinite(n) ? n : fb;
      };

      const layer = getStr(8, '0');
      const handle = getStr(5, nextCadHandle());
      const color = aciToColorName(getNum(62, 7));

      if (entityType === 'POINT') {
        entities.push({
          id: `dxf-${handle}-${entities.length}`,
          handle,
          type: 'POINT',
          layer,
          color,
          x: getNum(10),
          y: getNum(20),
          z: getNum(30, 0),
        });
      } else if (entityType === 'TEXT' || entityType === 'MTEXT') {
        entities.push({
          id: `dxf-${handle}-${entities.length}`,
          handle,
          type: 'TEXT',
          layer,
          color,
          x: getNum(10),
          y: getNum(20),
          z: getNum(30, 0),
          textHeight: getNum(40, 2.5),
          rotation: getNum(50, 0),
          text: getStr(1, ''),
        });
      } else if (entityType === 'CIRCLE') {
        entities.push({
          id: `dxf-${handle}-${entities.length}`,
          handle,
          type: 'CIRCLE',
          layer,
          color,
          x: getNum(10),
          y: getNum(20),
          z: getNum(30, 0),
          radius: getNum(40, 1),
        });
      } else if (entityType === 'LINE') {
        entities.push({
          id: `dxf-${handle}-${entities.length}`,
          handle,
          type: 'LINE',
          layer,
          color,
          x1: getNum(10),
          y1: getNum(20),
          z1: getNum(30, 0),
          x2: getNum(11),
          y2: getNum(21),
          z2: getNum(31, 0),
        });
      } else if (entityType === 'LWPOLYLINE') {
        const vertices: CadVertex[] = [];
        const elev = getNum(38, 0);
        const closed = (getNum(70, 0) & 1) === 1;
        let curX: number | null = null;
        for (const p of props) {
          if (p.code === 10) {
            curX = parseFloat(p.val);
          } else if (p.code === 20 && curX !== null) {
            const y = parseFloat(p.val);
            if (Number.isFinite(curX) && Number.isFinite(y)) {
              vertices.push({ x: curX, y, z: elev });
            }
            curX = null;
          }
        }
        if (vertices.length >= 2) {
          entities.push({
            id: `dxf-${handle}-${entities.length}`,
            handle,
            type: 'LWPOLYLINE',
            layer,
            color,
            vertices,
            closed,
            name: `${layer} (#${handle})`,
          });
        }
      } else if (entityType === 'POLYLINE') {
        const closed = (getNum(70, 0) & 1) === 1;
        const is3D = (getNum(70, 0) & 8) === 8;
        const vertices: CadVertex[] = [];
        while (i < pairs.length) {
          if (pairs[i].code === 0 && pairs[i].val.toUpperCase() === 'VERTEX') {
            i++;
            let vx = 0, vy = 0, vz = 0;
            while (i < pairs.length && pairs[i].code !== 0) {
              if (pairs[i].code === 10) vx = parseFloat(pairs[i].val);
              if (pairs[i].code === 20) vy = parseFloat(pairs[i].val);
              if (pairs[i].code === 30) vz = parseFloat(pairs[i].val);
              i++;
            }
            vertices.push({ x: vx, y: vy, z: vz });
          } else if (pairs[i].code === 0 && pairs[i].val.toUpperCase() === 'SEQEND') {
            i++;
            while (i < pairs.length && pairs[i].code !== 0) i++;
            break;
          } else {
            break;
          }
        }
        if (vertices.length >= 2) {
          entities.push({
            id: `dxf-${handle}-${entities.length}`,
            handle,
            type: 'LWPOLYLINE',
            layer,
            color,
            vertices,
            closed,
            is3D,
            name: `${layer} (#${handle})`,
          });
        }
      } else if (entityType === 'SPLINE') {
        const vertices: CadVertex[] = [];
        let curX: number | null = null;
        for (const p of props) {
          if (p.code === 10) curX = parseFloat(p.val);
          else if (p.code === 20 && curX !== null) {
            vertices.push({ x: curX, y: parseFloat(p.val), z: 0 });
            curX = null;
          }
        }
        entities.push({
          id: `dxf-${handle}-${entities.length}`,
          handle,
          type: 'SPLINE',
          layer,
          color,
          vertices,
          name: `SPLINE (${layer} #${handle})`,
        });
      }
      continue;
    }
    i++;
  }

  if (entities.length === 0) {
    throw new Error(`No supported CAD entities (POINT, LINE, LWPOLYLINE, TEXT, CIRCLE) were found in "${file.name}".`);
  }

  return {
    fileName: file.name,
    lastModified: new Date().toLocaleTimeString(),
    source: 'Imported DXF',
    entities,
  };
}

export function downloadTextFile(content: string, fileName: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  triggerFileDownload(blob, fileName);
}
