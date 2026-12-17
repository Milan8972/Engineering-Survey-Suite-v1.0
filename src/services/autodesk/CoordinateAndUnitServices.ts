import { latLonToUtm, utmToLatLon, validateLatLon, validateUtm } from '../coordinateMath';
import { AutodeskLoggingService } from './AutodeskLoggingService';

export type LinearUnit = 'Metres' | 'Millimetres' | 'Feet';

export interface CoordinateSystemSpec {
  code: string; // e.g. EPSG:4326, EPSG:32645
  name: string;
  kind: 'GEOGRAPHIC' | 'PROJECTED_UTM' | 'CUSTOM_PROJECTED';
  datum: 'WGS84';
  projection: 'Geographic (Lat/Lon)' | 'Transverse Mercator (UTM)';
  utmZone?: number;
  hemisphere?: 'N' | 'S';
  units: LinearUnit | 'Decimal Degrees';
}

export interface TransferInspectionReport {
  valid: boolean;
  requiresExplicitConfirmation: boolean;
  sourceCrs: CoordinateSystemSpec;
  destinationCrs: CoordinateSystemSpec;
  issues: string[];
  summaryText: string;
}

const UNIT_TO_METRES: Record<LinearUnit, number> = {
  Metres: 1.0,
  Millimetres: 0.001,
  Feet: 0.3048,
};

/**
 * Shared UnitConversionService (Section 6)
 * Converts explicitly between Metres, Millimetres, and International Feet (1 ft = 0.3048 m).
 */
export const UnitConversionService = {
  supportedUnits: ['Metres', 'Millimetres', 'Feet'] as LinearUnit[],

  getFactorToMetres(unit: LinearUnit): number {
    return UNIT_TO_METRES[unit];
  },

  convert(value: number, fromUnit: LinearUnit, toUnit: LinearUnit): number {
    if (!Number.isFinite(value)) return NaN;
    if (fromUnit === toUnit) return value;
    const inMetres = value * UNIT_TO_METRES[fromUnit];
    return inMetres / UNIT_TO_METRES[toUnit];
  },

  formatWithUnit(value: number, unit: LinearUnit, precision = 3): string {
    const abbr = unit === 'Metres' ? 'm' : unit === 'Millimetres' ? 'mm' : 'ft';
    return `${value.toFixed(precision)} ${abbr}`;
  },
};

/**
 * Shared CoordinateSystemService (Section 6)
 * Inspects, builds, and compares Coordinate System metadata cleanly without silent assumptions.
 */
export const CoordinateSystemService = {
  buildWgs84Geographic(): CoordinateSystemSpec {
    return {
      code: 'EPSG:4326',
      name: 'WGS84 Geographic (Latitude / Longitude)',
      kind: 'GEOGRAPHIC',
      datum: 'WGS84',
      projection: 'Geographic (Lat/Lon)',
      units: 'Decimal Degrees',
    };
  },

  buildWgs84Utm(zone: number, hemisphere: 'N' | 'S', linearUnit: LinearUnit = 'Metres'): CoordinateSystemSpec {
    const safeZone = Math.min(60, Math.max(1, Math.round(zone)));
    const epsgNum = hemisphere === 'N' ? 32600 + safeZone : 32700 + safeZone;
    return {
      code: `EPSG:${epsgNum}`,
      name: `WGS84 / UTM Zone ${safeZone}${hemisphere}`,
      kind: 'PROJECTED_UTM',
      datum: 'WGS84',
      projection: 'Transverse Mercator (UTM)',
      utmZone: safeZone,
      hemisphere,
      units: linearUnit,
    };
  },

  inspectTransfer(
    sourceCrs: CoordinateSystemSpec | null,
    destinationCrs: CoordinateSystemSpec | null
  ): TransferInspectionReport {
    const issues: string[] = [];

    if (!sourceCrs) {
      issues.push('Source CRS is unspecified. Select an explicit Source CRS rather than assuming coordinates.');
    }
    if (!destinationCrs) {
      issues.push('Destination CRS is unspecified. Select an explicit Destination CRS before transferring.');
    }

    const src = sourceCrs || this.buildWgs84Utm(45, 'N', 'Metres');
    const dst = destinationCrs || this.buildWgs84Geographic();

    // Check linear unit incompatibility (e.g. Geographic degrees vs Metres/Feet without transformation)
    if (src.kind === 'GEOGRAPHIC' && dst.kind !== 'GEOGRAPHIC') {
      if (!dst.utmZone || !dst.hemisphere) {
        issues.push('Destination UTM Zone/Hemisphere is required to project WGS84 Geographic coordinates.');
      }
    }
    if (src.kind !== 'GEOGRAPHIC' && dst.kind === 'GEOGRAPHIC') {
      if (!src.utmZone || !src.hemisphere) {
        issues.push('Source UTM Zone/Hemisphere is required to inverse-project coordinates to WGS84 Geographic.');
      }
    }

    const unitMismatch = src.units !== dst.units && !(src.kind === 'GEOGRAPHIC' || dst.kind === 'GEOGRAPHIC');
    const crsMismatch = src.code !== dst.code;

    if (unitMismatch) {
      issues.push(`Unit conversion required: ${src.units} → ${dst.units}. Explicit scale factor will be applied.`);
    }

    const summaryText = `Source: ${src.code} (${src.name}, ${src.units}) → Destination: ${dst.code} (${dst.name}, ${dst.units})`;

    return {
      valid: Boolean(sourceCrs && destinationCrs && (!src.kind.includes('UTM') || (src.utmZone && src.hemisphere)) && (!dst.kind.includes('UTM') || (dst.utmZone && dst.hemisphere))),
      requiresExplicitConfirmation: crsMismatch || unitMismatch,
      sourceCrs: src,
      destinationCrs: dst,
      issues,
      summaryText,
    };
  },
};

/**
 * Shared CoordinateTransformationService (Section 3 & 6)
 * Uses coordinateMath.ts rigorously and logs transformation parameters transparently.
 */
export const CoordinateTransformationService = {
  transformPoint(
    x: number,
    y: number,
    z: number | undefined,
    sourceCrs: CoordinateSystemSpec,
    destinationCrs: CoordinateSystemSpec
  ): { x: number; y: number; z?: number; error?: string } {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { x: NaN, y: NaN, error: 'Non-finite input coordinate.' };
    }

    // Same CRS + Same Unit -> pass-through
    if (sourceCrs.code === destinationCrs.code && sourceCrs.units === destinationCrs.units) {
      return { x, y, z };
    }

    // Geographic -> UTM
    if (sourceCrs.kind === 'GEOGRAPHIC' && destinationCrs.kind === 'PROJECTED_UTM') {
      const err = validateLatLon(y, x); // note: x = lon, y = lat
      if (err) return { x: NaN, y: NaN, error: err };
      const utm = latLonToUtm(y, x, destinationCrs.utmZone);
      const outUnit = (destinationCrs.units === 'Decimal Degrees' ? 'Metres' : destinationCrs.units) as LinearUnit;
      return {
        x: UnitConversionService.convert(utm.easting, 'Metres', outUnit),
        y: UnitConversionService.convert(utm.northing, 'Metres', outUnit),
        z: z !== undefined ? UnitConversionService.convert(z, 'Metres', outUnit) : undefined,
      };
    }

    // UTM -> Geographic
    if (sourceCrs.kind === 'PROJECTED_UTM' && destinationCrs.kind === 'GEOGRAPHIC') {
      const srcUnit = (sourceCrs.units === 'Decimal Degrees' ? 'Metres' : sourceCrs.units) as LinearUnit;
      const eMetres = UnitConversionService.convert(x, srcUnit, 'Metres');
      const nMetres = UnitConversionService.convert(y, srcUnit, 'Metres');
      const zone = sourceCrs.utmZone || 45;
      const hemi = sourceCrs.hemisphere || 'N';
      const err = validateUtm(eMetres, nMetres, zone);
      if (err) return { x: NaN, y: NaN, error: err };
      const geo = utmToLatLon(eMetres, nMetres, zone, hemi);
      return {
        x: geo.longitude,
        y: geo.latitude,
        z,
      };
    }

    // UTM Zone A -> UTM Zone B (via WGS84 Geographic pivot) or Unit Scale
    if (sourceCrs.kind === 'PROJECTED_UTM' && destinationCrs.kind === 'PROJECTED_UTM') {
      const srcUnit = (sourceCrs.units === 'Decimal Degrees' ? 'Metres' : sourceCrs.units) as LinearUnit;
      const dstUnit = (destinationCrs.units === 'Decimal Degrees' ? 'Metres' : destinationCrs.units) as LinearUnit;
      const eMetres = UnitConversionService.convert(x, srcUnit, 'Metres');
      const nMetres = UnitConversionService.convert(y, srcUnit, 'Metres');
      const zMetres = z !== undefined ? UnitConversionService.convert(z, srcUnit, 'Metres') : undefined;

      if (sourceCrs.code === destinationCrs.code) {
        return {
          x: UnitConversionService.convert(eMetres, 'Metres', dstUnit),
          y: UnitConversionService.convert(nMetres, 'Metres', dstUnit),
          z: zMetres !== undefined ? UnitConversionService.convert(zMetres, 'Metres', dstUnit) : undefined,
        };
      }

      const err = validateUtm(eMetres, nMetres, sourceCrs.utmZone || 45);
      if (err) return { x: NaN, y: NaN, error: err };
      const geo = utmToLatLon(eMetres, nMetres, sourceCrs.utmZone || 45, sourceCrs.hemisphere || 'N');
      const utmOut = latLonToUtm(geo.latitude, geo.longitude, destinationCrs.utmZone);
      return {
        x: UnitConversionService.convert(utmOut.easting, 'Metres', dstUnit),
        y: UnitConversionService.convert(utmOut.northing, 'Metres', dstUnit),
        z: zMetres !== undefined ? UnitConversionService.convert(zMetres, 'Metres', dstUnit) : undefined,
      };
    }

    return { x: NaN, y: NaN, error: `Unsupported CRS transformation: ${sourceCrs.code} → ${destinationCrs.code}.` };
  },

  logTransformation(sourceName: string, report: TransferInspectionReport, pointCount: number): void {
    AutodeskLoggingService.record(
      report.valid ? 'INFO' : 'WARNING',
      'COORDINATE',
      sourceName,
      `Coordinate Check (${pointCount} pts): ${report.summaryText}`,
      report.issues.length > 0 ? report.issues.join(' | ') : 'CRS and units verified cleanly.'
    );
  },
};
