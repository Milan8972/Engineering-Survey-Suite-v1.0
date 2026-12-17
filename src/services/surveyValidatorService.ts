import { exportMultiSheetExcel, exportToCsv, ExcelSheetSpec, triggerFileDownload } from './excelService';

export type ValidatorFieldKey =
  | 'pointNumber'
  | 'pointId'
  | 'pointName'
  | 'easting'
  | 'northing'
  | 'elevation'
  | 'description'
  | 'code'
  | 'layer'
  | 'pointGroup'
  | 'station'
  | 'offset'
  | 'chainage';

export type ValidatorColumnMapping = Record<ValidatorFieldKey, string>;

export type ValidationSeverity = 'Valid' | 'Warning' | 'Error';

export type ValidationErrorCategory =
  | 'Blank Row'
  | 'Missing Column / Mapping'
  | 'Missing Point ID'
  | 'Duplicate Point ID'
  | 'Missing Coordinate'
  | 'Invalid Numeric / Format'
  | 'Duplicate XY'
  | 'Same XY Different Z'
  | 'Duplicate XYZ'
  | 'Elevation Issue'
  | 'CRS / Range Mismatch'
  | 'Coordinate Jump / Distance'
  | 'Statistical Outlier'
  | 'Sequence / Naming'
  | 'Survey / Control'
  | 'Transcription Suspect';

export interface ValidationIssue {
  category: ValidationErrorCategory;
  severity: 'Warning' | 'Error';
  field: string;
  message: string;
}

export interface ValidatorRawRecord {
  rowId: string;
  rowIndex: number; // 1-based source row index
  rawValues: Record<string, string>;
  // Original mapped strings preserved immutably
  original: {
    pointNumber: string;
    pointId: string;
    pointName: string;
    easting: string;
    northing: string;
    elevation: string;
    description: string;
    code: string;
    layer: string;
    pointGroup: string;
    station: string;
    offset: string;
    chainage: string;
  };
  // Current (possibly user-corrected) strings
  current: {
    pointNumber: string;
    pointId: string;
    pointName: string;
    easting: string;
    northing: string;
    elevation: string;
    description: string;
    code: string;
    layer: string;
    pointGroup: string;
    station: string;
    offset: string;
    chainage: string;
  };
}

export interface ValidatedRecordResult extends ValidatorRawRecord {
  parsedEasting: number | null;
  parsedNorthing: number | null;
  parsedElevation: number | null;
  parsedPointNumber: number | null;
  consecutiveDistanceM: number | null;
  elevationDiffM: number | null;
  status: ValidationSeverity;
  issues: ValidationIssue[];
  summaryMessage: string;
  isDuplicateId: boolean;
  isDuplicateCoord: boolean;
  isMissingCoord: boolean;
  isInvalidElevation: boolean;
  isModified: boolean;
}

export interface CorrectionHistoryEntry {
  id: string;
  rowId: string;
  rowIndex: number;
  pointId: string;
  field: keyof ValidatorRawRecord['current'];
  originalValue: string;
  correctedValue: string;
  reason: string;
  changedBy: string;
  timestamp: string;
}

export interface ValidationConfig {
  surveyType:
    | 'Road Survey'
    | 'Highway Survey'
    | 'Topographic Survey'
    | 'DGPS Survey'
    | 'Total Station Survey'
    | 'Control Survey'
    | 'Setting-Out Survey'
    | 'Construction Survey'
    | 'As-Built Survey';
  crsMode: 'WGS84 UTM' | 'WGS84 Geographic (Lat/Lon)' | 'Local Engineering Grid';
  crsLabel: string;
  utmZone: number;
  hemisphere: 'N' | 'S';
  linearUnits: 'Meters (m)' | 'Millimeters (mm)' | 'Feet (ft)';
  allowNegativeElevation: boolean;
  allowNegativeCoordinates: boolean;
  requireElevation: boolean;
  requireDescription: boolean;
  checkSequentialPointNumbers: boolean;
  expectedPointIdPattern: string; // e.g. '^[A-Za-z0-9_-]+$'
  allowedCodes: string[]; // empty = skip strict code list
  minElevation: number;
  maxElevation: number;
  maxElevationJump: number;
  maxConsecutiveJumpMeters: number;
  duplicateCoordTolerance: number;
  sameXyElevationTolerance: number;
  detectStatisticalOutliers: boolean;
}

export interface ValidationSummaryStats {
  timestamp: string;
  durationMs: number;
  totalRecords: number;
  validRecords: number;
  warningRecords: number;
  errorRecords: number;
  duplicateIds: number;
  duplicateCoords: number;
  missingCoords: number;
  invalidElevations: number;
  totalIssues: number;
  mappingErrors: string[];
  crsConflictWarning: string | null;
}

export const DEFAULT_VALIDATION_CONFIG: ValidationConfig = {
  surveyType: 'Highway Survey',
  crsMode: 'WGS84 UTM',
  crsLabel: 'WGS84 UTM Zone 45N (EPSG:32645)',
  utmZone: 45,
  hemisphere: 'N',
  linearUnits: 'Meters (m)',
  allowNegativeElevation: false,
  allowNegativeCoordinates: false,
  requireElevation: true,
  requireDescription: false,
  checkSequentialPointNumbers: true,
  expectedPointIdPattern: '^[A-Za-z0-9_.-]+$',
  allowedCodes: [],
  minElevation: -50,
  maxElevation: 6000,
  maxElevationJump: 25,
  maxConsecutiveJumpMeters: 2500,
  duplicateCoordTolerance: 0.005,
  sameXyElevationTolerance: 0.05,
  detectStatisticalOutliers: true,
};

export const VALIDATOR_FIELD_LABELS: Array<{ key: ValidatorFieldKey; label: string; required?: boolean }> = [
  { key: 'pointNumber', label: 'Point Number' },
  { key: 'pointId', label: 'Point ID', required: true },
  { key: 'pointName', label: 'Point Name' },
  { key: 'easting', label: 'Easting (X)', required: true },
  { key: 'northing', label: 'Northing (Y)', required: true },
  { key: 'elevation', label: 'Elevation (Z / RL)' },
  { key: 'description', label: 'Description' },
  { key: 'code', label: 'Code' },
  { key: 'layer', label: 'Layer' },
  { key: 'pointGroup', label: 'Point Group' },
  { key: 'station', label: 'Station' },
  { key: 'offset', label: 'Offset' },
  { key: 'chainage', label: 'Chainage' },
];

export function autoGuessValidatorMapping(headers: string[]): ValidatorColumnMapping {
  const findCol = (patterns: RegExp[]): string => {
    for (const pat of patterns) {
      const hit = headers.find((h) => pat.test(h.trim().toLowerCase()));
      if (hit) return hit;
    }
    return '';
  };

  return {
    pointNumber: findCol([/^pt[_\s-]*no$/, /^point[_\s-]*num/, /^sl\.?$/, /^no\.?$/]),
    pointId: findCol([/^point[_\s-]*id$/, /^pt[_\s-]*id$/, /^id$/, /^station$/, /^bm/]),
    pointName: findCol([/^point[_\s-]*name$/, /^name$/, /^label$/]),
    easting: findCol([/^easting/, /^x\b/, /^east/, /^lon/]),
    northing: findCol([/^northing/, /^y\b/, /^north/, /^lat/]),
    elevation: findCol([/^elev/, /^rl\b/, /^z\b/, /^height/, /^altitude/]),
    description: findCol([/^desc/, /^remark/, /^note/]),
    code: findCol([/^code$/, /^feat[_\s-]*code$/, /^raw[_\s-]*desc/]),
    layer: findCol([/^layer/]),
    pointGroup: findCol([/^point[_\s-]*group/, /^group$/]),
    station: findCol([/^station/]),
    offset: findCol([/^offset/]),
    chainage: findCol([/^chainage/, /^ch\b/]),
  };
}

export function buildRawRecordsFromTable(
  rows: Record<string, string>[],
  mapping: ValidatorColumnMapping
): ValidatorRawRecord[] {
  return rows.map((raw, idx) => {
    const read = (colName: string) => (colName && raw[colName] !== undefined ? String(raw[colName]).trim() : '');
    const original = {
      pointNumber: read(mapping.pointNumber),
      pointId: read(mapping.pointId),
      pointName: read(mapping.pointName),
      easting: read(mapping.easting),
      northing: read(mapping.northing),
      elevation: read(mapping.elevation),
      description: read(mapping.description),
      code: read(mapping.code),
      layer: read(mapping.layer),
      pointGroup: read(mapping.pointGroup),
      station: read(mapping.station),
      offset: read(mapping.offset),
      chainage: read(mapping.chainage),
    };
    return {
      rowId: `val-row-${idx + 1}`,
      rowIndex: idx + 1,
      rawValues: { ...raw },
      original,
      current: { ...original },
    };
  });
}

/**
 * Strict numeric parser that rejects "NaN", "Infinity", multiple decimals ("123.45.6"), commas in weird positions, or trailing text.
 */
function strictParseNumeric(raw: string): { ok: boolean; value: number | null; reason?: string } {
  const s = raw.trim();
  if (!s) return { ok: false, value: null, reason: 'Empty value' };
  const lower = s.toLowerCase();
  if (lower === 'nan' || lower === 'infinity' || lower === '-infinity' || lower === 'inf' || lower === '-inf') {
    return { ok: false, value: null, reason: `Non-finite literal "${s}"` };
  }
  const dotCount = (s.match(/\./g) || []).length;
  if (dotCount > 1) {
    return { ok: false, value: null, reason: `Invalid decimal formatting "${s}"` };
  }
  // Must match strict finite decimal number
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/.test(s)) {
    return { ok: false, value: null, reason: `Non-numeric value "${s}"` };
  }
  const num = Number(s);
  if (!Number.isFinite(num)) {
    return { ok: false, value: null, reason: `Non-finite numeric value "${s}"` };
  }
  return { ok: true, value: num };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function runSurveyValidation(
  records: ValidatorRawRecord[],
  mapping: ValidatorColumnMapping,
  config: ValidationConfig,
  projectCrsCode?: string
): { results: ValidatedRecordResult[]; summary: ValidationSummaryStats } {
  const start = performance.now();

  const mappingErrors: string[] = [];
  if (!mapping.easting) mappingErrors.push('Easting (X) column is not mapped.');
  if (!mapping.northing) mappingErrors.push('Northing (Y) column is not mapped.');
  if (!mapping.pointId && !mapping.pointNumber && !mapping.pointName) {
    mappingErrors.push('Map at least Point ID, Point Number, or Point Name.');
  }

  // Detect duplicate column mappings across primary numeric/id fields
  const coreCols = [mapping.pointId, mapping.easting, mapping.northing, mapping.elevation].filter(Boolean);
  if (new Set(coreCols).size < coreCols.length) {
    mappingErrors.push('Duplicate column mapping detected across Point ID / Easting / Northing / Elevation.');
  }

  const crsConflictWarning =
    projectCrsCode &&
    config.crsLabel &&
    !config.crsLabel.toLowerCase().includes(projectCrsCode.toLowerCase()) &&
    !projectCrsCode.toLowerCase().includes(config.crsLabel.toLowerCase())
      ? `Active Project CRS ("${projectCrsCode}") differs from validator CRS ("${config.crsLabel}"). Review CRS before exporting.`
      : null;

  // First pass: parse numbers & track occurrences
  const idCount = new Map<string, number>();
  const ptNumCount = new Map<number, number>();
  const coordBuckets = new Map<string, Array<{ idx: number; z: number | null; ptId: string }>>();
  const codeByGroupOrLayer = new Map<string, Set<string>>();

  const parsedCache = records.map((rec, idx) => {
    const c = rec.current;
    const isBlankRow =
      !c.pointId && !c.pointNumber && !c.pointName && !c.easting && !c.northing && !c.elevation && !c.description && !c.code;

    const effectiveId = c.pointId || c.pointName || c.pointNumber;
    if (!isBlankRow && effectiveId) {
      const k = effectiveId.toLowerCase();
      idCount.set(k, (idCount.get(k) || 0) + 1);
    }

    const ptNumParse = c.pointNumber ? strictParseNumeric(c.pointNumber) : { ok: false, value: null };
    if (ptNumParse.ok && ptNumParse.value !== null && Number.isInteger(ptNumParse.value)) {
      ptNumCount.set(ptNumParse.value, (ptNumCount.get(ptNumParse.value) || 0) + 1);
    }

    const eRes = strictParseNumeric(c.easting);
    const nRes = strictParseNumeric(c.northing);
    const zRes = c.elevation ? strictParseNumeric(c.elevation) : { ok: false, value: null, reason: 'Empty elevation' };

    if (!isBlankRow && eRes.ok && nRes.ok && eRes.value !== null && nRes.value !== null) {
      const tol = Math.max(0.0001, config.duplicateCoordTolerance);
      const qx = Math.round(eRes.value / tol);
      const qy = Math.round(nRes.value / tol);
      const bucketKey = `${qx}:${qy}`;
      const arr = coordBuckets.get(bucketKey) || [];
      arr.push({ idx, z: zRes.ok ? zRes.value : null, ptId: effectiveId || `Row ${rec.rowIndex}` });
      coordBuckets.set(bucketKey, arr);
    }

    if (c.layer && c.code) {
      const set = codeByGroupOrLayer.get(c.layer) || new Set<string>();
      set.add(c.code.toUpperCase());
      codeByGroupOrLayer.set(c.layer, set);
    }

    return {
      isBlankRow,
      effectiveId,
      ptNum: ptNumParse.ok ? ptNumParse.value : null,
      ptNumRawRes: ptNumParse,
      eRes,
      nRes,
      zRes,
      bucketKey:
        eRes.ok && nRes.ok && eRes.value !== null && nRes.value !== null
          ? `${Math.round(eRes.value / Math.max(0.0001, config.duplicateCoordTolerance))}:${Math.round(
              nRes.value / Math.max(0.0001, config.duplicateCoordTolerance)
            )}`
          : '',
    };
  });

  // Compute median E & N for statistical outlier detection (Warnings only)
  const validEs = parsedCache.filter((p) => p.eRes.ok && p.eRes.value !== null).map((p) => p.eRes.value!);
  const validNs = parsedCache.filter((p) => p.nRes.ok && p.nRes.value !== null).map((p) => p.nRes.value!);
  const medE = median(validEs);
  const medN = median(validNs);
  const radialDists = parsedCache
    .filter((p) => p.eRes.ok && p.nRes.ok)
    .map((p) => Math.hypot(p.eRes.value! - medE, p.nRes.value! - medN));
  const medRadial = median(radialDists);
  const madRadial = median(radialDists.map((d) => Math.abs(d - medRadial))) || 1;

  // Prepare regex for Point ID check
  let idRegex: RegExp | null = null;
  if (config.expectedPointIdPattern.trim()) {
    try {
      idRegex = new RegExp(config.expectedPointIdPattern.trim());
    } catch {
      idRegex = null;
    }
  }

  let prevValidE: number | null = null;
  let prevValidN: number | null = null;
  let prevValidZ: number | null = null;
  let prevValidPtNum: number | null = null;

  let duplicateIdCount = 0;
  let duplicateCoordCount = 0;
  let missingCoordCount = 0;
  let invalidElevCount = 0;
  let totalIssues = 0;

  const results: ValidatedRecordResult[] = records.map((rec, idx) => {
    const p = parsedCache[idx];
    const c = rec.current;
    const issues: ValidationIssue[] = [];

    const isModified = (Object.keys(rec.original) as Array<keyof typeof rec.original>).some(
      (k) => rec.original[k] !== rec.current[k]
    );

    if (p.isBlankRow) {
      issues.push({
        category: 'Blank Row',
        severity: 'Error',
        field: 'Row',
        message: `Blank row at line ${rec.rowIndex}.`,
      });
    } else {
      if (mappingErrors.length > 0 && idx === 0) {
        mappingErrors.forEach((me) =>
          issues.push({
            category: 'Missing Column / Mapping',
            severity: 'Error',
            field: 'Mapping',
            message: me,
          })
        );
      }

      // Point ID checks
      if (!c.pointId && !c.pointName && !c.pointNumber) {
        issues.push({
          category: 'Missing Point ID',
          severity: 'Error',
          field: 'Point ID',
          message: 'Missing Point ID / Point Name / Point Number.',
        });
      } else if (p.effectiveId) {
        if ((idCount.get(p.effectiveId.toLowerCase()) || 0) > 1) {
          issues.push({
            category: 'Duplicate Point ID',
            severity: 'Error',
            field: 'Point ID',
            message: `Duplicate Point ID "${p.effectiveId}".`,
          });
        }
        if (idRegex && !idRegex.test(p.effectiveId)) {
          issues.push({
            category: 'Sequence / Naming',
            severity: 'Warning',
            field: 'Point ID',
            message: `Point ID "${p.effectiveId}" does not match expected naming pattern.`,
          });
        }
      }

      // Point Number checks
      if (c.pointNumber) {
        if (!p.ptNumRawRes.ok || p.ptNum === null) {
          issues.push({
            category: 'Invalid Numeric / Format',
            severity: 'Error',
            field: 'Point Number',
            message: `Invalid Point Number: ${p.ptNumRawRes.reason || 'non-numeric'}.`,
          });
        } else {
          if ((ptNumCount.get(p.ptNum) || 0) > 1) {
            issues.push({
              category: 'Sequence / Naming',
              severity: 'Error',
              field: 'Point Number',
              message: `Duplicate Point Number ${p.ptNum}.`,
            });
          }
          if (config.checkSequentialPointNumbers && prevValidPtNum !== null && p.ptNum - prevValidPtNum > 1) {
            issues.push({
              category: 'Sequence / Naming',
              severity: 'Warning',
              field: 'Point Number',
              message: `Missing sequential point number(s) between ${prevValidPtNum} and ${p.ptNum}.`,
            });
          }
          prevValidPtNum = p.ptNum;
        }
      }

      // Easting & Northing checks
      if (!c.easting) {
        issues.push({
          category: 'Missing Coordinate',
          severity: 'Error',
          field: 'Easting',
          message: 'Missing Easting (X) coordinate.',
        });
      } else if (!p.eRes.ok) {
        issues.push({
          category: 'Invalid Numeric / Format',
          severity: 'Error',
          field: 'Easting',
          message: `Invalid Easting: ${p.eRes.reason}.`,
        });
      }

      if (!c.northing) {
        issues.push({
          category: 'Missing Coordinate',
          severity: 'Error',
          field: 'Northing',
          message: 'Missing Northing (Y) coordinate.',
        });
      } else if (!p.nRes.ok) {
        issues.push({
          category: 'Invalid Numeric / Format',
          severity: 'Error',
          field: 'Northing',
          message: `Invalid Northing: ${p.nRes.reason}.`,
        });
      }

      // CRS-aware coordinate range & unit mismatch checks
      if (p.eRes.ok && p.nRes.ok && p.eRes.value !== null && p.nRes.value !== null) {
        const E = p.eRes.value;
        const N = p.nRes.value;

        if (config.crsMode === 'WGS84 UTM') {
          if (!config.allowNegativeCoordinates && (E < 0 || N < 0)) {
            issues.push({
              category: 'CRS / Range Mismatch',
              severity: 'Error',
              field: 'Easting/Northing',
              message: 'Negative coordinates are invalid in standard WGS84 UTM Grid.',
            });
          } else if (Math.abs(E) <= 180 && Math.abs(N) <= 90) {
            issues.push({
              category: 'CRS / Range Mismatch',
              severity: 'Warning',
              field: 'Easting/Northing',
              message: `Values (${E.toFixed(4)}, ${N.toFixed(4)}) look like Geographic Lat/Lon degrees inside a UTM meters project (possible CRS mismatch).`,
            });
          } else {
            if (E < 100000 || E > 900000) {
              issues.push({
                category: 'CRS / Range Mismatch',
                severity: 'Warning',
                field: 'Easting',
                message: `UTM Easting ${E.toFixed(3)} is outside standard 100,000–900,000 m corridor (possible adjacent UTM zone mismatch).`,
              });
            }
            if (N < 0 || N > 10000000) {
              issues.push({
                category: 'CRS / Range Mismatch',
                severity: 'Error',
                field: 'Northing',
                message: `UTM Northing ${N.toFixed(3)} exceeds valid 0–10,000,000 m hemisphere range.`,
              });
            }
            // Heuristic transcription/swap check: in Northern hemisphere non-equatorial UTM (>15°N), Northing > 1,500,000 and Easting < 900,000
            if (config.hemisphere === 'N' && E > 1000000 && N < 950000) {
              issues.push({
                category: 'Transcription Suspect',
                severity: 'Warning',
                field: 'Easting/Northing',
                message: 'Possible Easting/Northing column swap or transcription error (Easting > 1,000,000 while Northing < 950,000).',
              });
            }
          }
        } else if (config.crsMode === 'WGS84 Geographic (Lat/Lon)') {
          if (E < -180 || E > 180 || N < -90 || N > 90) {
            issues.push({
              category: 'CRS / Range Mismatch',
              severity: 'Error',
              field: 'Lon/Lat',
              message: `Geographic Lon=${E}, Lat=${N} exceeds [-180..180, -90..90] bounds (check if UTM coordinates were loaded without conversion).`,
            });
          }
        } else {
          // Local Engineering Grid
          if (!config.allowNegativeCoordinates && (E < 0 || N < 0)) {
            issues.push({
              category: 'CRS / Range Mismatch',
              severity: 'Warning',
              field: 'Easting/Northing',
              message: 'Negative local grid coordinate flagged for review.',
            });
          }
        }

        // Duplicate coordinate & Same XY Different Z checks
        const bucket = coordBuckets.get(p.bucketKey) || [];
        if (bucket.length > 1) {
          const sameXyDiffZ = bucket.some(
            (other) =>
              other.idx !== idx &&
              other.z !== null &&
              p.zRes.ok &&
              p.zRes.value !== null &&
              Math.abs(other.z - p.zRes.value) > config.sameXyElevationTolerance
          );
          const sameXyz = bucket.some(
            (other) =>
              other.idx !== idx &&
              other.z !== null &&
              p.zRes.ok &&
              p.zRes.value !== null &&
              Math.abs(other.z - p.zRes.value) <= config.sameXyElevationTolerance
          );

          if (sameXyz) {
            issues.push({
              category: 'Duplicate XYZ',
              severity: 'Warning',
              field: 'XYZ',
              message: `Exact duplicate (E, N, Z) coordinate shared with ${bucket.length - 1} other record(s).`,
            });
          } else if (sameXyDiffZ) {
            issues.push({
              category: 'Same XY Different Z',
              severity: 'Warning',
              field: 'Elevation',
              message: `Duplicate XY coordinate with conflicting Elevation (ΔZ > ${config.sameXyElevationTolerance} m).`,
            });
          } else {
            issues.push({
              category: 'Duplicate XY',
              severity: 'Warning',
              field: 'XY',
              message: `Duplicate (E, N) coordinate pair within ${config.duplicateCoordTolerance} m tolerance.`,
            });
          }
        }

        // Statistical outlier warning (never treated as confirmed error per Spec §18)
        if (config.detectStatisticalOutliers && validEs.length >= 6) {
          const distFromMed = Math.hypot(E - medE, N - medN);
          const robustZ = Math.abs(distFromMed - medRadial) / madRadial;
          if (robustZ > 8 && distFromMed > Math.max(500, medRadial * 4)) {
            issues.push({
              category: 'Statistical Outlier',
              severity: 'Warning',
              field: 'Easting/Northing',
              message: `Potential spatial outlier (${distFromMed.toFixed(1)} units from dataset median). Field verification recommended.`,
            });
          }
        }
      }

      // Elevation checks
      if (!c.elevation) {
        if (config.requireElevation) {
          issues.push({
            category: 'Elevation Issue',
            severity: 'Warning',
            field: 'Elevation',
            message: 'Missing elevation (Z / RL).',
          });
        }
      } else if (!p.zRes.ok || p.zRes.value === null) {
        issues.push({
          category: 'Elevation Issue',
          severity: 'Error',
          field: 'Elevation',
          message: `Invalid elevation value: ${p.zRes.reason}.`,
        });
      } else {
        const Z = p.zRes.value;
        if (!config.allowNegativeElevation && Z < 0) {
          issues.push({
            category: 'Elevation Issue',
            severity: 'Warning',
            field: 'Elevation',
            message: `Negative elevation (${Z.toFixed(3)}) flagged per survey validation settings.`,
          });
        }
        if (Z < config.minElevation || Z > config.maxElevation) {
          issues.push({
            category: 'Elevation Issue',
            severity: 'Warning',
            field: 'Elevation',
            message: `Elevation ${Z.toFixed(3)} outside configured range (${config.minElevation} to ${config.maxElevation}).`,
          });
        }
      }

      // Description & Point Code checks
      if (config.requireDescription && !c.description) {
        issues.push({
          category: 'Survey / Control',
          severity: 'Warning',
          field: 'Description',
          message: 'Missing survey point description.',
        });
      }
      if (config.allowedCodes.length > 0 && c.code) {
        const normCode = c.code.trim().toUpperCase();
        if (!config.allowedCodes.map((x) => x.toUpperCase()).includes(normCode)) {
          issues.push({
            category: 'Survey / Control',
            severity: 'Warning',
            field: 'Code',
            message: `Code "${c.code}" is not in the configured standard survey code list.`,
          });
        }
      }

      // Survey control / BM check
      const isControl = /^(bm|tbm|cp|tp|ctrl)/i.test(p.effectiveId) || /^(bm|tbm|ctrl)/i.test(c.code);
      if (isControl && (!p.zRes.ok || p.zRes.value === null)) {
        issues.push({
          category: 'Survey / Control',
          severity: 'Error',
          field: 'Elevation',
          message: `Control / Benchmark point "${p.effectiveId}" is missing a valid Known RL.`,
        });
      }
      if (isControl && (idCount.get(p.effectiveId.toLowerCase()) || 0) > 1) {
        issues.push({
          category: 'Survey / Control',
          severity: 'Error',
          field: 'Point ID',
          message: `Duplicate Control / Benchmark ID "${p.effectiveId}".`,
        });
      }
    }

    // Consecutive Horizontal Distance & Elevation Jump checks
    let consecutiveDistanceM: number | null = null;
    let elevationDiffM: number | null = null;

    if (!p.isBlankRow && p.eRes.ok && p.nRes.ok && p.eRes.value !== null && p.nRes.value !== null) {
      if (prevValidE !== null && prevValidN !== null) {
        const dE = p.eRes.value - prevValidE;
        const dN = p.nRes.value - prevValidN;
        consecutiveDistanceM = Math.sqrt(dE * dE + dN * dN);
        if (config.crsMode !== 'WGS84 Geographic (Lat/Lon)' && consecutiveDistanceM > config.maxConsecutiveJumpMeters) {
          issues.push({
            category: 'Coordinate Jump / Distance',
            severity: 'Warning',
            field: 'Easting/Northing',
            message: `Large distance from previous point (D = ${consecutiveDistanceM.toFixed(2)} m > ${config.maxConsecutiveJumpMeters} m threshold). Verify if intentional jump.`,
          });
        }
      }
      prevValidE = p.eRes.value;
      prevValidN = p.nRes.value;
    }

    if (!p.isBlankRow && p.zRes.ok && p.zRes.value !== null) {
      if (prevValidZ !== null) {
        elevationDiffM = p.zRes.value - prevValidZ;
        if (Math.abs(elevationDiffM) > config.maxElevationJump) {
          issues.push({
            category: 'Elevation Issue',
            severity: 'Warning',
            field: 'Elevation',
            message: `Sudden elevation change of ${elevationDiffM > 0 ? '+' : ''}${elevationDiffM.toFixed(3)} m from previous point.`,
          });
        }
      }
      prevValidZ = p.zRes.value;
    }

    const hasError = issues.some((i) => i.severity === 'Error');
    const hasWarn = issues.some((i) => i.severity === 'Warning');
    const status: ValidationSeverity = hasError ? 'Error' : hasWarn ? 'Warning' : 'Valid';

    const isDuplicateId = issues.some((i) => i.category === 'Duplicate Point ID');
    const isDuplicateCoord = issues.some(
      (i) => i.category === 'Duplicate XY' || i.category === 'Duplicate XYZ' || i.category === 'Same XY Different Z'
    );
    const isMissingCoord = issues.some((i) => i.category === 'Missing Coordinate');
    const isInvalidElevation = issues.some((i) => i.category === 'Elevation Issue');

    if (isDuplicateId) duplicateIdCount++;
    if (isDuplicateCoord) duplicateCoordCount++;
    if (isMissingCoord) missingCoordCount++;
    if (isInvalidElevation) invalidElevCount++;
    totalIssues += issues.length;

    return {
      ...rec,
      parsedEasting: p.eRes.ok ? p.eRes.value : null,
      parsedNorthing: p.nRes.ok ? p.nRes.value : null,
      parsedElevation: p.zRes.ok ? p.zRes.value : null,
      parsedPointNumber: p.ptNum,
      consecutiveDistanceM,
      elevationDiffM,
      status,
      issues,
      summaryMessage:
        issues.length === 0 ? 'Valid survey record' : issues.map((i) => i.message).join(' | '),
      isDuplicateId,
      isDuplicateCoord,
      isMissingCoord,
      isInvalidElevation,
      isModified,
    };
  });

  const validRecords = results.filter((r) => r.status === 'Valid').length;
  const warningRecords = results.filter((r) => r.status === 'Warning').length;
  const errorRecords = results.filter((r) => r.status === 'Error').length;

  return {
    results,
    summary: {
      timestamp: new Date().toLocaleString(),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      totalRecords: results.length,
      validRecords,
      warningRecords,
      errorRecords,
      duplicateIds: duplicateIdCount,
      duplicateCoords: duplicateCoordCount,
      missingCoords: missingCoordCount,
      invalidElevations: invalidElevCount,
      totalIssues,
      mappingErrors,
      crsConflictWarning,
    },
  };
}

/**
 * Built-in test dataset containing clean survey points alongside real-world field errors
 * (duplicate IDs, missing coordinates, NaN/formatting errors, duplicate XY with Z conflict, elevation spike, spatial jump/outlier)
 */
export function createSampleValidationDataset(): {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
} {
  const headers = ['PointNo', 'PointID', 'Easting', 'Northing', 'Elevation', 'Code', 'Description'];
  const rows: Record<string, string>[] = [
    { PointNo: '1', PointID: 'BM-01', Easting: '625432.657', Northing: '2578342.119', Elevation: '98.235', Code: 'BM', Description: 'Starting Benchmark GTS' },
    { PointNo: '2', PointID: 'CL-001', Easting: '625526.781', Northing: '2578376.400', Elevation: '98.612', Code: 'CL', Description: 'Centerline Ch 0+100' },
    { PointNo: '3', PointID: 'CL-002', Easting: '625619.845', Northing: '2578414.915', Elevation: '99.025', Code: 'CL', Description: 'Centerline Ch 0+200' },
    { PointNo: '4', PointID: 'CL-002', Easting: '625708.624', Northing: '2578469.803', Elevation: '99.480', Code: 'CL', Description: 'Duplicate Point ID test' },
    { PointNo: '5', PointID: 'CL-004', Easting: '', Northing: '2578529.721', Elevation: '99.865', Code: 'CL', Description: 'Missing Easting coordinate' },
    { PointNo: '6', PointID: 'CL-005', Easting: '625881.33.6', Northing: '2578588.245', Elevation: 'NaN', Code: 'CL', Description: 'Invalid decimal & NaN elevation' },
    { PointNo: '7', PointID: 'EP-01', Easting: '625526.781', Northing: '2578376.400', Elevation: '99.950', Code: 'EDGE', Description: 'Duplicate XY with conflicting Z' },
    { PointNo: '9', PointID: 'OUT-99', Easting: '634200.000', Northing: '2584900.000', Elevation: '142.500', Code: 'TOPO', Description: 'Far field point / sequence skip & jump' },
    { PointNo: '10', PointID: '', Easting: '', Northing: '', Elevation: '', Code: '', Description: '' },
    { PointNo: '11', PointID: 'BM-02', Easting: '626248.719', Northing: '2578778.646', Elevation: '101.618', Code: 'BM', Description: 'Closing Benchmark BM-02' },
  ];
  return { fileName: 'NH16_Field_Survey_Raw_Sample.csv', headers, rows };
}

/**
 * Parse delimited TXT / CSV text cleanly into headers & rows
 */
export function parseDelimitedSurveyText(text: string, delimiter: ',' | '\t' | ';' | '|' | ' '): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const nonEmptyFirstIdx = lines.findIndex((l) => l.trim().length > 0);
  if (nonEmptyFirstIdx === -1) return { headers: [], rows: [] };

  const splitLine = (line: string) =>
    delimiter === ' '
      ? line.trim().split(/\s+/)
      : line.split(delimiter).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));

  const headers = splitLine(lines[nonEmptyFirstIdx]).map((h, i) => h || `Col_${i + 1}`);
  const rows: Record<string, string>[] = [];
  for (let i = nonEmptyFirstIdx + 1; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine.trim()) {
      // Preserve explicit blank row so validator catches it!
      const blankObj: Record<string, string> = {};
      headers.forEach((h) => (blankObj[h] = ''));
      rows.push(blankObj);
      continue;
    }
    const cells = splitLine(rawLine);
    const obj: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      obj[h] = cells[colIdx] ?? '';
    });
    rows.push(obj);
  }
  return { headers, rows };
}

/**
 * 7-Sheet Validation Excel Workbook Export (Section 22)
 */
export function exportValidationExcelReport(
  baseName: string,
  sourceFileName: string,
  config: ValidationConfig,
  summary: ValidationSummaryStats,
  results: ValidatedRecordResult[],
  corrections: CorrectionHistoryEntry[]
): string {
  const toRow = (r: ValidatedRecordResult) => [
    r.rowIndex,
    r.current.pointNumber || '-',
    r.current.pointId || '-',
    r.current.easting || '-',
    r.current.northing || '-',
    r.current.elevation || '-',
    r.current.code || '-',
    r.current.description || '-',
    r.consecutiveDistanceM !== null ? Number(r.consecutiveDistanceM.toFixed(3)) : '-',
    r.status,
    r.isModified ? 'YES (Corrected)' : 'Original',
    r.summaryMessage,
  ];

  const headers = [
    'Source Row',
    'Pt No',
    'Point ID',
    'Easting (X)',
    'Northing (Y)',
    'Elevation (Z)',
    'Code',
    'Description',
    'Consec. Dist (m)',
    'Status',
    'Edit State',
    'Validation Details',
  ];

  const validRows = results.filter((r) => r.status === 'Valid').map(toRow);
  const warnRows = results.filter((r) => r.status === 'Warning').map(toRow);
  const errRows = results.filter((r) => r.status === 'Error').map(toRow);
  const dupRows = results.filter((r) => r.isDuplicateId || r.isDuplicateCoord).map(toRow);

  const sheets: ExcelSheetSpec[] = [
    {
      name: '1_Summary',
      headers: ['Validation Parameter / Metric', 'Value'],
      rows: [
        ['Input Source File', sourceFileName],
        ['Validation Date', summary.timestamp],
        ['Survey Type', config.surveyType],
        ['Configured CRS', config.crsLabel],
        ['Linear Units', config.linearUnits],
        ['Total Records', summary.totalRecords],
        ['Valid Records (Included Clean)', summary.validRecords],
        ['Warning Records', summary.warningRecords],
        ['Error Records (Excluded from Clean Export)', summary.errorRecords],
        ['Duplicate IDs', summary.duplicateIds],
        ['Duplicate Coordinates', summary.duplicateCoords],
        ['Missing Coordinates', summary.missingCoords],
        ['Invalid Elevations', summary.invalidElevations],
        ['Max Consecutive Jump Threshold (m)', config.maxConsecutiveJumpMeters],
        ['Elevation Bounds (m)', `${config.minElevation} to ${config.maxElevation}`],
        ['CRS Conflict Warning', summary.crsConflictWarning || 'None'],
      ],
    },
    { name: '2_Valid_Records', headers, rows: validRows.length ? validRows : [['-', 'No valid records']] },
    { name: '3_Warning_Records', headers, rows: warnRows.length ? warnRows : [['-', 'No warning records']] },
    { name: '4_Error_Records', headers, rows: errRows.length ? errRows : [['-', 'No error records']] },
    { name: '5_Duplicate_Records', headers, rows: dupRows.length ? dupRows : [['-', 'No duplicates']] },
    { name: '6_Full_Validation_Details', headers, rows: results.map(toRow) },
    {
      name: '7_Correction_History',
      headers: ['Timestamp', 'Row #', 'Point ID', 'Field', 'Original Value', 'Corrected Value', 'Reason', 'Changed By'],
      rows: corrections.length
        ? corrections.map((c) => [
            c.timestamp,
            c.rowIndex,
            c.pointId,
            c.field,
            c.originalValue,
            c.correctedValue,
            c.reason,
            c.changedBy,
          ])
        : [['-', '-', 'No manual corrections recorded', '-', '-', '-', '-', '-']],
    },
  ];

  const fileName = `${baseName.replace(/\.[^.]+$/, '')}_Validation_Report.xlsx`;
  exportMultiSheetExcel(fileName, sheets);
  return fileName;
}

export function exportCleanSurveyData(
  format: 'XLSX' | 'CSV' | 'TXT',
  baseName: string,
  cleanRecords: ValidatedRecordResult[],
  excludedCount: number,
  crsLabel: string
): string {
  const headers = ['PointNo', 'PointID', 'Easting', 'Northing', 'Elevation', 'Code', 'Description', 'Layer', 'CRS'];
  const rows = cleanRecords.map((r) => [
    r.current.pointNumber || r.rowIndex,
    r.current.pointId || r.current.pointName || `PT-${r.rowIndex}`,
    r.parsedEasting !== null ? r.parsedEasting : r.current.easting,
    r.parsedNorthing !== null ? r.parsedNorthing : r.current.northing,
    r.parsedElevation !== null ? r.parsedElevation : r.current.elevation,
    r.current.code,
    r.current.description,
    r.current.layer,
    crsLabel,
  ]);

  const cleanBase = baseName.replace(/\.[^.]+$/, '');
  if (format === 'XLSX') {
    const fn = `${cleanBase}_Clean_Validated.xlsx`;
    exportMultiSheetExcel(fn, [
      { name: 'Clean_Survey_Data', headers, rows },
      {
        name: 'Exclusion_Notice',
        headers: ['Summary'],
        rows: [
          [`Exported Clean Valid Records: ${cleanRecords.length}`],
          [`Excluded Error Records: ${excludedCount}`],
          [`CRS Context: ${crsLabel}`],
        ],
      },
    ]);
    return fn;
  }

  if (format === 'CSV') {
    const fn = `${cleanBase}_Clean_Validated.csv`;
    exportToCsv(fn, headers, rows);
    return fn;
  }

  const fn = `${cleanBase}_Clean_Validated.txt`;
  const lines = [headers.join('\t'), ...rows.map((r) => r.join('\t'))];
  triggerFileDownload(new Blob([lines.join('\r\n')], { type: 'text/plain' }), fn);
  return fn;
}

export function exportTextValidationReport(
  mode: 'full' | 'errors-only',
  baseName: string,
  sourceFile: string,
  config: ValidationConfig,
  summary: ValidationSummaryStats,
  results: ValidatedRecordResult[]
): string {
  const cleanBase = baseName.replace(/\.[^.]+$/, '');
  const fn = `${cleanBase}_${mode === 'errors-only' ? 'Error_Only_Report' : 'Full_Validation_Report'}.txt`;
  const filtered = mode === 'errors-only' ? results.filter((r) => r.status !== 'Valid') : results;

  const lines = [
    '====================================================================',
    `ENGINEERING SURVEY SUITE v1.0 — TOOL 13 SURVEY DATA VALIDATION REPORT (${mode.toUpperCase()})`,
    '====================================================================',
    `Source File      : ${sourceFile}`,
    `Validation Date  : ${summary.timestamp}`,
    `Survey Type      : ${config.surveyType}`,
    `CRS / Units      : ${config.crsLabel} | ${config.linearUnits}`,
    `Total Records    : ${summary.totalRecords}`,
    `Valid / Warn/Err : ${summary.validRecords} Valid | ${summary.warningRecords} Warning | ${summary.errorRecords} Error`,
    `Excluded Errors  : ${summary.errorRecords} record(s) excluded from Clean Export`,
    '--------------------------------------------------------------------',
    ...filtered.map(
      (r) =>
        `Row ${String(r.rowIndex).padStart(3, '0')} | [${r.status.toUpperCase()}] | ID=${r.current.pointId || '(blank)'} | E=${
          r.current.easting || '-'
        } | N=${r.current.northing || '-'} | Z=${r.current.elevation || '-'} | ${r.summaryMessage}`
    ),
  ];

  triggerFileDownload(new Blob([lines.join('\r\n')], { type: 'text/plain' }), fn);
  return fn;
}
