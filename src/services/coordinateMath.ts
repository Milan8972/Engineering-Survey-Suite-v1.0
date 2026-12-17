import { CadVertex, Point2D, Point3D } from '../types/survey';

/**
 * Tool 03: Strict Horizontal Distance Calculation ONLY
 * Distance = SQRT(ΔE² + ΔN²)
 */
export interface HorizontalDistanceResult {
  deltaE: number;
  deltaN: number;
  horizontalDistance: number;
}

export function calculateHorizontalDistance(
  e1: number,
  n1: number,
  e2: number,
  n2: number
): HorizontalDistanceResult {
  const deltaE = e2 - e1;
  const deltaN = n2 - n1;
  const horizontalDistance = Math.sqrt(deltaE * deltaE + deltaN * deltaN);
  return { deltaE, deltaN, horizontalDistance };
}

/**
 * WGS84 Ellipsoid Constants for exact UTM <-> Geographic conversion
 */
const WGS84_A = 6378137.0; // Semi-major axis (m)
const WGS84_F = 1 / 298.257223563; // Flattening
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F; // First eccentricity squared
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2); // Second eccentricity squared
const UTM_K0 = 0.9996; // Scale factor at central meridian

export interface UtmCoordinate {
  easting: number;
  northing: number;
  zone: number;
  hemisphere: 'N' | 'S';
  epsg: string;
}

export interface GeoCoordinate {
  latitude: number;
  longitude: number;
  latDms: string;
  lonDms: string;
  epsg: string;
}

export function decimalDegreesToDms(deg: number, isLat: boolean): string {
  const dir = isLat ? (deg >= 0 ? 'N' : 'S') : deg >= 0 ? 'E' : 'W';
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const minFloat = (abs - d) * 60;
  const m = Math.floor(minFloat);
  const s = (minFloat - m) * 60;
  return `${d}° ${String(m).padStart(2, '0')}' ${s.toFixed(3)}" ${dir}`;
}

export function parseDmsOrDecimal(input: string): number {
  const trimmed = input.trim();
  if (!trimmed) return NaN;
  const numeric = Number(trimmed);
  if (!Number.isNaN(numeric)) return numeric;

  const dmsRegex = /^([+-]?\d+(?:\.\d+)?)\s*[°d]\s*(\d+(?:\.\d+)?)?\s*['′m]?\s*(\d+(?:\.\d+)?)?\s*["″s]?\s*([NSEWnsew])?$/;
  const match = trimmed.match(dmsRegex);
  if (!match) return NaN;

  const d = parseFloat(match[1]);
  const m = match[2] ? parseFloat(match[2]) : 0;
  const s = match[3] ? parseFloat(match[3]) : 0;
  const dir = match[4]?.toUpperCase();

  let val = Math.abs(d) + m / 60 + s / 3600;
  if (d < 0 || dir === 'S' || dir === 'W') {
    val = -val;
  }
  return val;
}

export function validateLatLon(lat: number, lon: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return 'Latitude and Longitude must be valid numbers.';
  if (lat < -80 || lat > 84) return 'WGS84 UTM projection is valid for Latitude between -80° and +84°.';
  if (lon < -180 || lon > 180) return 'Longitude must be between -180° and +180°.';
  return null;
}

export function validateUtm(easting: number, northing: number, zone: number): string | null {
  if (!Number.isFinite(easting) || !Number.isFinite(northing)) return 'Easting and Northing must be valid numbers.';
  if (!Number.isInteger(zone) || zone < 1 || zone > 60) return 'UTM Zone must be an integer between 1 and 60.';
  if (easting < 100000 || easting > 999999) return 'UTM Easting must be within valid range (100,000 m to 999,999 m).';
  if (northing < 0 || northing > 10000000) return 'UTM Northing must be within valid range (0 m to 10,000,000 m).';
  return null;
}

/**
 * Convert WGS84 Geographic (Latitude, Longitude) to WGS84 UTM
 */
export function latLonToUtm(
  latitude: number,
  longitude: number,
  forcedZone?: number
): UtmCoordinate {
  const zone = forcedZone && forcedZone >= 1 && forcedZone <= 60
    ? forcedZone
    : Math.min(60, Math.max(1, Math.floor((longitude + 180) / 6) + 1));

  const hemisphere: 'N' | 'S' = latitude >= 0 ? 'N' : 'S';

  const latRad = (latitude * Math.PI) / 180;
  const lonRad = (longitude * Math.PI) / 180;
  const lonOrigin = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const tanLat = Math.tan(latRad);

  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = WGS84_EP2 * cosLat * cosLat;
  const A = cosLat * (lonRad - lonOrigin);

  const e4 = WGS84_E2 * WGS84_E2;
  const e6 = e4 * WGS84_E2;

  const M =
    WGS84_A *
    ((1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * latRad -
      ((3 * WGS84_E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * latRad) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * latRad) -
      ((35 * e6) / 3072) * Math.sin(6 * latRad));

  const easting =
    UTM_K0 *
      N *
      (A +
        ((1 - T + C) * Math.pow(A, 3)) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * WGS84_EP2) * Math.pow(A, 5)) / 120) +
    500000.0;

  let northing =
    UTM_K0 *
    (M +
      N *
        tanLat *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * WGS84_EP2) * Math.pow(A, 6)) / 720));

  if (latitude < 0) {
    northing += 10000000.0;
  }

  const epsg = hemisphere === 'N' ? `EPSG:326${String(zone).padStart(2, '0')}` : `EPSG:327${String(zone).padStart(2, '0')}`;

  return { easting, northing, zone, hemisphere, epsg };
}

/**
 * Convert WGS84 UTM (Easting, Northing, Zone, Hemisphere) to WGS84 Geographic (Latitude, Longitude)
 */
export function utmToLatLon(
  easting: number,
  northing: number,
  zone: number,
  hemisphere: 'N' | 'S'
): GeoCoordinate {
  const x = easting - 500000.0;
  const y = hemisphere === 'S' ? northing - 10000000.0 : northing;

  const e4 = WGS84_E2 * WGS84_E2;
  const e6 = e4 * WGS84_E2;
  const e1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2));

  const M = y / UTM_K0;
  const mu =
    M / (WGS84_A * (1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));

  const phi1Rad =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

  const sinPhi1 = Math.sin(phi1Rad);
  const cosPhi1 = Math.cos(phi1Rad);
  const tanPhi1 = Math.tan(phi1Rad);

  const N1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi1 * sinPhi1);
  const T1 = tanPhi1 * tanPhi1;
  const C1 = WGS84_EP2 * cosPhi1 * cosPhi1;
  const R1 = (WGS84_A * (1 - WGS84_E2)) / Math.pow(1 - WGS84_E2 * sinPhi1 * sinPhi1, 1.5);
  const D = x / (N1 * UTM_K0);

  const latRad =
    phi1Rad -
    ((N1 * tanPhi1) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * WGS84_EP2) * Math.pow(D, 4)) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * WGS84_EP2 - 3 * C1 * C1) *
          Math.pow(D, 6)) /
          720);

  const lonOriginDeg = (zone - 1) * 6 - 180 + 3;
  const lonRadOffset =
    (D -
      ((1 + 2 * T1 + C1) * Math.pow(D, 3)) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * WGS84_EP2 + 24 * T1 * T1) *
        Math.pow(D, 5)) /
        120) /
    cosPhi1;

  const latitude = (latRad * 180) / Math.PI;
  const longitude = lonOriginDeg + (lonRadOffset * 180) / Math.PI;

  return {
    latitude,
    longitude,
    latDms: decimalDegreesToDms(latitude, true),
    lonDms: decimalDegreesToDms(longitude, false),
    epsg: 'EPSG:4326',
  };
}

/**
 * Polyline Geometry Utilities (2D plan lengths & Shoelace area)
 */
export function computePolylineSegmentLengths(vertices: Point2D[], closed = false): number[] {
  if (vertices.length < 2) return [];
  const lengths: number[] = [];
  for (let i = 0; i < vertices.length - 1; i++) {
    const dx = vertices[i + 1].x - vertices[i].x;
    const dy = vertices[i + 1].y - vertices[i].y;
    lengths.push(Math.sqrt(dx * dx + dy * dy));
  }
  if (closed && vertices.length >= 3) {
    const first = vertices[0];
    const last = vertices[vertices.length - 1];
    lengths.push(Math.sqrt((first.x - last.x) ** 2 + (first.y - last.y) ** 2));
  }
  return lengths;
}

export function computePolylineLength2D(vertices: Point2D[], closed = false): number {
  return computePolylineSegmentLengths(vertices, closed).reduce((a, b) => a + b, 0);
}

export function computePolygonArea(vertices: Point2D[]): number {
  if (vertices.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < vertices.length; i++) {
    const curr = vertices[i];
    const next = vertices[(i + 1) % vertices.length];
    sum += curr.x * next.y - next.x * curr.y;
  }
  return Math.abs(sum) / 2;
}

/**
 * Format station/chainage as e.g. 0+100.000 or 1+250.500
 */
export function formatChainage(meters: number, decimals = 3): string {
  const negative = meters < 0;
  const abs = Math.abs(meters);
  const km = Math.floor(abs / 1000);
  const rem = abs - km * 1000;
  const remFormatted = rem.toFixed(decimals).padStart(decimals > 0 ? 4 + decimals : 3, '0');
  return `${negative ? '-' : ''}${km}+${remFormatted}`;
}

export function parseChainageInput(val: string): number {
  const trimmed = val.trim();
  if (!trimmed) return NaN;
  if (trimmed.includes('+')) {
    const parts = trimmed.split('+');
    if (parts.length !== 2) return NaN;
    const km = parseFloat(parts[0]);
    const m = parseFloat(parts[1]);
    if (Number.isNaN(km) || Number.isNaN(m)) return NaN;
    return km * 1000 + m;
  }
  return parseFloat(trimmed);
}

/**
 * Sample a point and unit tangent along a 2D polyline at distance `d` from start
 */
export interface SampledAlignmentPoint {
  x: number;
  y: number;
  z: number;
  tangentX: number;
  tangentY: number;
  normalX: number; // Left-hand perpendicular (-ty, tx)
  normalY: number;
  angleDeg: number; // AutoCAD CCW angle from +X axis
}

export function sampleAlongPolyline2D(
  vertices: CadVertex[],
  distanceFromStart: number,
  closed = false
): SampledAlignmentPoint | null {
  if (vertices.length < 2) return null;
  const pts: CadVertex[] = closed ? [...vertices, vertices[0]] : vertices;
  let acc = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const segLen = Math.sqrt(dx * dx + dy * dy);
    if (segLen < 1e-9) continue;

    if (distanceFromStart <= acc + segLen + 1e-7 || i === pts.length - 2) {
      const local = Math.min(Math.max(distanceFromStart - acc, 0), segLen);
      const t = local / segLen;
      const tx = dx / segLen;
      const ty = dy / segLen;
      const z1 = p1.z ?? 0;
      const z2 = p2.z ?? 0;
      return {
        x: p1.x + dx * t,
        y: p1.y + dy * t,
        z: z1 + (z2 - z1) * t,
        tangentX: tx,
        tangentY: ty,
        normalX: -ty,
        normalY: tx,
        angleDeg: (Math.atan2(ty, tx) * 180) / Math.PI,
      };
    }
    acc += segLen;
  }
  return null;
}

export interface ChainageStation {
  index: number;
  chainageMeters: number;
  chainageLabel: string;
  easting: number;
  northing: number;
  elevation: number;
  segmentLength: number;
  cumulativeLength: number;
  angleDeg: number;
  tickStart: Point2D;
  tickEnd: Point2D;
}

/**
 * Tool 06: Generate 2D Plan Chainage Stations along an Alignment Polyline
 */
export function generateChainageStations(
  vertices: CadVertex[],
  startChainage: number,
  interval: number,
  endChainageLimit: number | null,
  includeEndPoint: boolean,
  tickLength: number,
  closed = false
): ChainageStation[] {
  if (vertices.length < 2 || interval <= 0) return [];
  const totalPlanLength = computePolylineLength2D(vertices, closed);
  if (totalPlanLength <= 0) return [];

  const maxOffset =
    endChainageLimit !== null && endChainageLimit > startChainage
      ? Math.min(totalPlanLength, endChainageLimit - startChainage)
      : totalPlanLength;

  const offsets: number[] = [];
  for (let d = 0; d <= maxOffset + 1e-7; d += interval) {
    offsets.push(Math.min(d, maxOffset));
    if (offsets.length > 5000) break; // Safety guard
  }

  if (includeEndPoint && offsets.length > 0 && Math.abs(offsets[offsets.length - 1] - maxOffset) > 1e-4) {
    offsets.push(maxOffset);
  }

  const stations: ChainageStation[] = [];
  const halfTick = tickLength / 2;

  offsets.forEach((dist, idx) => {
    const sampled = sampleAlongPolyline2D(vertices, dist, closed);
    if (!sampled) return;
    const prevDist = idx === 0 ? 0 : offsets[idx - 1];
    const chVal = startChainage + dist;
    stations.push({
      index: idx + 1,
      chainageMeters: chVal,
      chainageLabel: formatChainage(chVal, 3),
      easting: sampled.x,
      northing: sampled.y,
      elevation: sampled.z,
      segmentLength: idx === 0 ? 0 : dist - prevDist,
      cumulativeLength: dist,
      angleDeg: sampled.angleDeg,
      tickStart: {
        x: sampled.x - sampled.normalX * halfTick,
        y: sampled.y - sampled.normalY * halfTick,
      },
      tickEnd: {
        x: sampled.x + sampled.normalX * halfTick,
        y: sampled.y + sampled.normalY * halfTick,
      },
    });
  });

  return stations;
}

export interface LongitudinalProfilePoint {
  index: number;
  chainageMeters: number;
  chainageLabel: string;
  easting: number;
  northing: number;
  groundElevation: number;
  segmentLength: number;
  deltaElevation: number;
  gradePct: number | null;
  designElevation: number | null;
  cutFillDelta: number | null; // Positive = Fill (Design > Ground), Negative = Cut (Design < Ground)
}

export interface LongitudinalProfileSummary {
  stationCount: number;
  startElevation: number;
  endElevation: number;
  minElevation: number;
  maxElevation: number;
  elevationSpan: number;
  netElevationChange: number;
  totalClimb: number;
  totalDrop: number;
  maxAbsGradePct: number;
  hasNonZeroElevation: boolean;
  totalCutAreaApprox: number;
  totalFillAreaApprox: number;
}

export interface LongitudinalProfileOptions {
  enableDesignLine?: boolean;
  designStartRl?: number | null;
  designGradePct?: number | null;
}

export interface LongitudinalProfileResult {
  points: LongitudinalProfilePoint[];
  summary: LongitudinalProfileSummary;
  yDomain: [number, number];
}

/**
 * Compute engineering longitudinal section profile telemetry, segment gradients (%),
 * optional uniform Design FG line, and trapezoidal cut/fill profile areas from chainage stations.
 */
export function computeLongitudinalProfileData(
  stations: ChainageStation[],
  options: LongitudinalProfileOptions = {}
): LongitudinalProfileResult {
  if (stations.length === 0) {
    return {
      points: [],
      summary: {
        stationCount: 0,
        startElevation: 0,
        endElevation: 0,
        minElevation: 0,
        maxElevation: 0,
        elevationSpan: 0,
        netElevationChange: 0,
        totalClimb: 0,
        totalDrop: 0,
        maxAbsGradePct: 0,
        hasNonZeroElevation: false,
        totalCutAreaApprox: 0,
        totalFillAreaApprox: 0,
      },
      yDomain: [0, 1],
    };
  }

  const enableDesignLine = Boolean(options.enableDesignLine);
  const startCh = stations[0].chainageMeters;
  const designStartRl =
    options.designStartRl !== null && options.designStartRl !== undefined && Number.isFinite(options.designStartRl)
      ? options.designStartRl
      : stations[0].elevation;
  const designGradePct =
    options.designGradePct !== null && options.designGradePct !== undefined && Number.isFinite(options.designGradePct)
      ? options.designGradePct
      : 0;

  let minVal = Infinity;
  let maxVal = -Infinity;
  let groundMin = Infinity;
  let groundMax = -Infinity;
  let totalClimb = 0;
  let totalDrop = 0;
  let maxAbsGradePct = 0;
  let hasNonZeroElevation = false;
  let totalCutAreaApprox = 0;
  let totalFillAreaApprox = 0;

  const points: LongitudinalProfilePoint[] = stations.map((st, idx) => {
    const prev = idx > 0 ? stations[idx - 1] : null;
    const deltaElevation = prev ? st.elevation - prev.elevation : 0;
    const segLen = idx === 0 ? 0 : st.segmentLength > 0 ? st.segmentLength : st.chainageMeters - (prev?.chainageMeters ?? st.chainageMeters);
    const gradePct = prev && segLen > 1e-6 ? (deltaElevation / segLen) * 100 : null;

    if (Math.abs(st.elevation) > 1e-9) {
      hasNonZeroElevation = true;
    }
    if (deltaElevation > 0) totalClimb += deltaElevation;
    if (deltaElevation < 0) totalDrop += Math.abs(deltaElevation);
    if (gradePct !== null && Math.abs(gradePct) > maxAbsGradePct) {
      maxAbsGradePct = Math.abs(gradePct);
    }

    const designElevation = enableDesignLine
      ? designStartRl + (st.chainageMeters - startCh) * (designGradePct / 100)
      : null;
    const cutFillDelta = designElevation !== null ? designElevation - st.elevation : null;

    groundMin = Math.min(groundMin, st.elevation);
    groundMax = Math.max(groundMax, st.elevation);
    minVal = Math.min(minVal, st.elevation);
    maxVal = Math.max(maxVal, st.elevation);
    if (designElevation !== null) {
      minVal = Math.min(minVal, designElevation);
      maxVal = Math.max(maxVal, designElevation);
    }

    return {
      index: st.index,
      chainageMeters: st.chainageMeters,
      chainageLabel: st.chainageLabel,
      easting: st.easting,
      northing: st.northing,
      groundElevation: st.elevation,
      segmentLength: segLen,
      deltaElevation,
      gradePct,
      designElevation,
      cutFillDelta,
    };
  });

  if (enableDesignLine) {
    for (let i = 1; i < points.length; i++) {
      const p1 = points[i - 1];
      const p2 = points[i];
      const segLen = p2.segmentLength;
      if (segLen <= 1e-6 || p1.cutFillDelta === null || p2.cutFillDelta === null) continue;
      const d1 = p1.cutFillDelta;
      const d2 = p2.cutFillDelta;
      if (d1 >= 0 && d2 >= 0) {
        totalFillAreaApprox += 0.5 * (d1 + d2) * segLen;
      } else if (d1 <= 0 && d2 <= 0) {
        totalCutAreaApprox += 0.5 * (Math.abs(d1) + Math.abs(d2)) * segLen;
      } else {
        const abs1 = Math.abs(d1);
        const abs2 = Math.abs(d2);
        const tZero = abs1 / (abs1 + abs2);
        const len1 = segLen * tZero;
        const len2 = segLen * (1 - tZero);
        if (d1 > 0) {
          totalFillAreaApprox += 0.5 * abs1 * len1;
          totalCutAreaApprox += 0.5 * abs2 * len2;
        } else {
          totalCutAreaApprox += 0.5 * abs1 * len1;
          totalFillAreaApprox += 0.5 * abs2 * len2;
        }
      }
    }
  }

  const span = Math.max(0, maxVal - minVal);
  const pad = span > 0.05 ? Math.max(0.15, span * 0.16) : 0.5;
  const yMin = Number((minVal - pad).toFixed(3));
  const yMax = Number((maxVal + pad).toFixed(3));

  return {
    points,
    summary: {
      stationCount: stations.length,
      startElevation: stations[0].elevation,
      endElevation: stations[stations.length - 1].elevation,
      minElevation: groundMin,
      maxElevation: groundMax,
      elevationSpan: Math.max(0, groundMax - groundMin),
      netElevationChange: stations[stations.length - 1].elevation - stations[0].elevation,
      totalClimb,
      totalDrop,
      maxAbsGradePct,
      hasNonZeroElevation,
      totalCutAreaApprox,
      totalFillAreaApprox,
    },
    yDomain: [yMin, yMax],
  };
}

/**
 * Tool 09: Custom Line Patterns Along Polyline
 * Supports all 6 required patterns:
 * 1. Zigzag
 * 2. Circle Markers
 * 3. Square Markers
 * 4. GAS Text
 * 5. HV Text
 * 6. Perpendicular Ticks
 */
export type CustomPatternType =
  | 'Zigzag'
  | 'Circle Markers'
  | 'Square Markers'
  | 'GAS Text'
  | 'HV Text'
  | 'Perpendicular Ticks';

export interface PatternGeometryResult {
  lines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  circles: Array<{ x: number; y: number; r: number }>;
  squares: Array<{ corners: Point2D[] }>;
  texts: Array<{ x: number; y: number; text: string; angleDeg: number; height: number }>;
  zigzagPolyline?: Point2D[];
  elementCount: number;
  polylineLength: number;
}

export function generatePatternAlongPolyline(
  rawVertices: CadVertex[],
  patternType: CustomPatternType,
  spacing: number,
  size: number,
  startDistance: number,
  lateralOffset: number,
  direction: 'Forward' | 'Reverse',
  closed = false
): PatternGeometryResult {
  const vertices = direction === 'Reverse' ? [...rawVertices].reverse() : rawVertices;
  const totalLen = computePolylineLength2D(vertices, closed);
  const result: PatternGeometryResult = {
    lines: [],
    circles: [],
    squares: [],
    texts: [],
    elementCount: 0,
    polylineLength: totalLen,
  };

  if (vertices.length < 2 || spacing <= 0 || size <= 0 || totalLen <= 0) return result;

  const start = Math.max(0, Math.min(startDistance, totalLen));

  if (patternType === 'Zigzag') {
    const zigPts: Point2D[] = [];
    const halfStep = spacing / 2;
    let side = 1;
    let idx = 0;
    for (let d = start; d <= totalLen + 1e-6; d += halfStep) {
      const s = sampleAlongPolyline2D(vertices, Math.min(d, totalLen), closed);
      if (!s) continue;
      const amp = idx === 0 ? 0 : side * (size / 2);
      zigPts.push({
        x: s.x + s.normalX * (lateralOffset + amp),
        y: s.y + s.normalY * (lateralOffset + amp),
      });
      if (idx > 0) side *= -1;
      idx++;
      if (idx > 4000) break;
    }
    result.zigzagPolyline = zigPts;
    result.elementCount = Math.max(0, zigPts.length - 1);
    return result;
  }

  for (let d = start; d <= totalLen + 1e-6; d += spacing) {
    const s = sampleAlongPolyline2D(vertices, Math.min(d, totalLen), closed);
    if (!s) continue;
    const cx = s.x + s.normalX * lateralOffset;
    const cy = s.y + s.normalY * lateralOffset;

    if (patternType === 'Circle Markers') {
      result.circles.push({ x: cx, y: cy, r: size / 2 });
      result.elementCount++;
    } else if (patternType === 'Square Markers') {
      const h = size / 2;
      const tx = s.tangentX * h;
      const ty = s.tangentY * h;
      const nx = s.normalX * h;
      const ny = s.normalY * h;
      result.squares.push({
        corners: [
          { x: cx - tx - nx, y: cy - ty - ny },
          { x: cx + tx - nx, y: cy + ty - ny },
          { x: cx + tx + nx, y: cy + ty + ny },
          { x: cx - tx + nx, y: cy - ty + ny },
        ],
      });
      result.elementCount++;
    } else if (patternType === 'GAS Text' || patternType === 'HV Text') {
      const label = patternType === 'GAS Text' ? 'GAS' : 'HV';
      // Keep text upright for readability
      let angle = s.angleDeg;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      result.texts.push({ x: cx, y: cy, text: label, angleDeg: angle, height: size });
      result.elementCount++;
    } else if (patternType === 'Perpendicular Ticks') {
      const h = size / 2;
      result.lines.push({
        x1: cx - s.normalX * h,
        y1: cy - s.normalY * h,
        x2: cx + s.normalX * h,
        y2: cy + s.normalY * h,
      });
      result.elementCount++;
    }

    if (result.elementCount > 3000) break;
  }

  return result;
}

/**
 * Tool 07: Compute Offset Dimension Geometry for a Straight LINE entity
 */
export interface DimensionGeometry {
  id: string;
  handle: string;
  layer: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  dimX1: number;
  dimY1: number;
  dimX2: number;
  dimY2: number;
  midX: number;
  midY: number;
  angleDeg: number;
}

export function computeLineDimension(
  id: string,
  handle: string,
  layer: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  offsetDistance: number
): DimensionGeometry {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.sqrt(dx * dx + dy * dy);
  const nx = length > 1e-9 ? -dy / length : 0;
  const ny = length > 1e-9 ? dx / length : 1;

  const dimX1 = x1 + nx * offsetDistance;
  const dimY1 = y1 + ny * offsetDistance;
  const dimX2 = x2 + nx * offsetDistance;
  const dimY2 = y2 + ny * offsetDistance;

  let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angleDeg > 90) angleDeg -= 180;
  if (angleDeg < -90) angleDeg += 180;

  return {
    id,
    handle,
    layer,
    x1,
    y1,
    x2,
    y2,
    length,
    dimX1,
    dimY1,
    dimX2,
    dimY2,
    midX: (dimX1 + dimX2) / 2,
    midY: (dimY1 + dimY2) / 2,
    angleDeg,
  };
}
