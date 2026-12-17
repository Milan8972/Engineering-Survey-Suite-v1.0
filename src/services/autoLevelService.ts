import { buildMultiSheetExcelBlob, ExcelSheetSpec, exportMultiSheetExcel, guessColumn, parseExcelOrCsvFile } from './excelService';

export type ToleranceStandard = '12_SQRT_K' | '20_SQRT_K' | 'CUSTOM_SQRT_K' | 'CUSTOM_FIXED_MM';

export type AdjustmentMethod =
  | 'EQUAL_PER_SETUP'
  | 'PROPORTIONAL_DISTANCE'
  | 'PROPORTIONAL_SETUPS'
  | 'USER_DEFINED';

export type DistanceInputMode = 'INCREMENTAL' | 'CUMULATIVE';

export interface AutoLevelInputRow {
  id: string;
  station: string;
  bs: string;
  is: string;
  fs: string;
  distance: string;
  remarks: string;
  knownRl?: string; // Optional starting BM RL on row 1 (or entered separately)
  userWeightOrCorrection?: string; // Used when AdjustmentMethod === 'USER_DEFINED'
}

export interface AutoLevelConfig {
  startingBmRl: number;
  knownClosingBmRl: number;
  distanceMode: DistanceInputMode;
  toleranceStandard: ToleranceStandard;
  customToleranceCoeff: number; // used for CUSTOM_SQRT_K (mm/sqrt(km))
  customToleranceFixedMm: number; // used for CUSTOM_FIXED_MM (mm)
  adjustmentMethod: AdjustmentMethod;
  userDistributionMode: 'WEIGHTS' | 'DIRECT_CORRECTIONS';
  precision: number; // 3 or 4 decimal places
}

export type StationRole = 'START_BM' | 'INTERMEDIATE' | 'CHANGE_POINT' | 'CLOSING_BM' | 'INVALID';

export interface AutoLevelComputedRow {
  rowIndex: number; // 0-based
  id: string;
  station: string;
  role: StationRole;
  rawBs: string;
  rawIs: string;
  rawFs: string;
  rawDistance: string;
  remarks: string;
  bs: number | null;
  is: number | null;
  fs: number | null;
  intervalDistance: number;
  cumulativeDistance: number;
  setupNumber: number; // Setup index whose observation produced this station's RL (0 for START_BM)
  setupOpened?: number; // New setup opened at this station (for START_BM or CHANGE_POINT)
  hi: number | null; // Active HI created at this row (START_BM or CHANGE_POINT)
  usedHi: number | null; // HI used to calculate this station's RL
  rlHi: number | null; // RL via Height of Instrument method
  rise: number | null;
  fall: number | null;
  rlRiseFall: number | null; // RL via Rise and Fall method
  riseFallComparison: string; // Transparent trace of Previous Reading - Current Reading
  // Adjustment fields
  setupIncrement: number | null; // Correction increment for this step
  cumulativeCorrection: number | null; // Total correction applied to RL_i
  weightOrRatioLabel: string;
  adjustedRl: number | null;
  // Validation
  errors: string[];
  warnings: string[];
  hasValidCalc: boolean;
}

export interface ArithmeticCheckItem {
  label: string;
  formula: string;
  lhsValue: number | null;
  rhsValue: number | null;
  difference: number | null;
  passed: boolean;
}

export interface AutoLevelAnalysisResult {
  rows: AutoLevelComputedRow[];
  isValidSequence: boolean;
  sequenceHaltedAtRow: number | null; // 1-based row index if halted
  globalErrors: string[];
  globalWarnings: string[];

  // Sums & Arithmetic Verification
  sumBs: number;
  sumFs: number;
  sumRise: number;
  sumFall: number;
  firstRl: number | null;
  lastRlHi: number | null;
  lastRlRiseFall: number | null;
  arithmeticChecks: ArithmeticCheckItem[];
  allArithmeticPassed: boolean;

  // Fly Levelling Closure
  startingBmRl: number;
  knownClosingBmRl: number;
  calculatedClosingRl: number | null;
  signedClosingErrorM: number | null; // Calculated Closing RL - Known Closing RL
  signedClosingErrorMm: number | null;
  absoluteClosingErrorM: number | null;
  absoluteClosingErrorMm: number | null;
  totalDistanceM: number;
  totalDistanceKm: number;
  setupCount: number;

  // Accuracy & Tolerance
  toleranceLabel: string;
  permissibleErrorMm: number | null;
  permissibleErrorM: number | null;
  closurePassed: boolean | null; // null if cannot evaluate (e.g., invalid sequence or K <= 0 for sqrt(K))

  // Adjustment Summary
  adjustmentValid: boolean;
  adjustmentError: string | null;
  totalAppliedCorrectionM: number | null;
  adjustedClosingRl: number | null;
  adjustmentResidualM: number | null; // Adjusted Closing RL - Known Closing RL
}

function parseOptionalStaff(raw: string): { present: boolean; value: number | null; error?: string; warning?: string } {
  const trimmed = raw.trim();
  if (trimmed === '') return { present: false, value: null };
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { present: true, value: null, error: `Non-numeric staff reading "${trimmed}".` };
  }
  if (num < 0) {
    return { present: true, value: null, error: `Negative staff reading (${num}) is invalid on a standard levelling staff.` };
  }
  if (num > 5.5) {
    return { present: true, value: num, warning: `Unusually high staff reading (${num.toFixed(3)} m > 5.5 m). Verify staff height.` };
  }
  return { present: true, value: num };
}

function parseOptionalDistance(raw: string): { present: boolean; value: number; error?: string } {
  const trimmed = raw.trim();
  if (trimmed === '') return { present: false, value: 0 };
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { present: true, value: 0, error: `Invalid numeric distance "${trimmed}".` };
  }
  if (num < 0) {
    return { present: true, value: 0, error: `Distance cannot be negative (${num} m).` };
  }
  return { present: true, value: num };
}

/**
 * Compute and validate a complete Auto Level / Fly Levelling Field Book:
 * 1. Strict Field-Book Sequence Validation (Section 11)
 * 2. Height of Instrument (HI) Method (Section 3)
 * 3. Rise and Fall Method (Section 4)
 * 4. 3-Part Arithmetic Verification (Section 5)
 * 5. Fly Levelling Closure & Tolerance Evaluation (Sections 6 & 7)
 * 6. 4 Adjustment Methods (Section 8)
 */
export function computeAutoLevelFieldBook(
  inputRows: AutoLevelInputRow[],
  config: AutoLevelConfig
): AutoLevelAnalysisResult {
  const globalErrors: string[] = [];
  const globalWarnings: string[] = [];

  if (!Number.isFinite(config.startingBmRl)) {
    globalErrors.push('Starting Benchmark RL must be a valid finite number.');
  }
  if (!Number.isFinite(config.knownClosingBmRl)) {
    globalErrors.push('Known Closing Benchmark RL must be a valid finite number.');
  }
  if (inputRows.length < 2) {
    globalErrors.push('Field book must contain at least 2 stations (Starting BM with BS, and Closing Station with FS).');
  }

  const computed: AutoLevelComputedRow[] = [];

  let activeHi: number | null = null;
  let prevReadingInSetup: number | null = null;
  let prevRlRiseFall: number | null = null;
  let currentSetupNum = 0; // 0 before Row 1, 1 after Row 1 BS, increments at each CP
  let sequenceHalted = false;
  let sequenceHaltedAtRow: number | null = null;

  let prevCumDist = 0;

  let sumBs = 0;
  let sumFs = 0;
  let sumRise = 0;
  let sumFall = 0;

  for (let i = 0; i < inputRows.length; i++) {
    const r = inputRows[i];
    const rowNum = i + 1;
    const isFirst = i === 0;
    const isLast = i === inputRows.length - 1;
    const station = r.station.trim() || `STN-${rowNum}`;

    const bsParsed = parseOptionalStaff(r.bs);
    const isParsed = parseOptionalStaff(r.is);
    const fsParsed = parseOptionalStaff(r.fs);
    const distParsed = parseOptionalDistance(r.distance);

    const rowErrors: string[] = [];
    const rowWarnings: string[] = [];

    if (bsParsed.error) rowErrors.push(`BS: ${bsParsed.error}`);
    if (bsParsed.warning) rowWarnings.push(`BS: ${bsParsed.warning}`);
    if (isParsed.error) rowErrors.push(`IS: ${isParsed.error}`);
    if (isParsed.warning) rowWarnings.push(`IS: ${isParsed.warning}`);
    if (fsParsed.error) rowErrors.push(`FS: ${fsParsed.error}`);
    if (fsParsed.warning) rowWarnings.push(`FS: ${fsParsed.warning}`);
    if (distParsed.error) rowErrors.push(`Distance: ${distParsed.error}`);

    const hasBs = bsParsed.present && bsParsed.value !== null;
    const hasIs = isParsed.present && isParsed.value !== null;
    const hasFs = fsParsed.present && fsParsed.value !== null;

    // Cumulative vs incremental distance tracking
    let intervalDist = 0;
    let cumDist = prevCumDist;
    if (!distParsed.error) {
      if (config.distanceMode === 'CUMULATIVE') {
        if (distParsed.present && distParsed.value < prevCumDist - 1e-9) {
          rowErrors.push(
            `Cumulative distance (${distParsed.value.toFixed(2)} m) cannot be less than previous station distance (${prevCumDist.toFixed(2)} m).`
          );
        } else if (distParsed.present) {
          cumDist = distParsed.value;
          intervalDist = Math.max(0, cumDist - prevCumDist);
        }
      } else {
        intervalDist = distParsed.value;
        cumDist = prevCumDist + intervalDist;
      }
    }
    prevCumDist = cumDist;

    let role: StationRole = 'INVALID';
    let usedHi: number | null = null;
    let newHi: number | null = null;
    let rlHi: number | null = null;
    let rise: number | null = null;
    let fall: number | null = null;
    let rlRiseFall: number | null = null;
    let rfComp = '';
    let setupForRl = currentSetupNum;
    let setupOpened: number | undefined;

    // Validate observation structure per row position & active setup state (Section 11)
    if (!bsParsed.present && !isParsed.present && !fsParsed.present) {
      rowErrors.push(`Row ${rowNum} (${station}) has no staff reading (BS, IS, or FS required).`);
    } else if (hasIs && (hasBs || hasFs)) {
      rowErrors.push(
        `Row ${rowNum} (${station}) combines IS with BS/FS. An Intermediate Sight (IS) must be on its own observation row.`
      );
    }

    if (isFirst) {
      if (hasIs || hasFs) {
        rowErrors.push(
          `Row 1 (${station}) is the Starting Benchmark and must only contain a Back Sight (BS), not IS or FS.`
        );
      }
      if (!hasBs) {
        rowErrors.push(`Row 1 (${station}) is missing a valid Back Sight (BS) to establish the first instrument setup.`);
      }
      // Check optional knownRl cell on Row 1 vs config.startingBmRl
      let startRl = config.startingBmRl;
      if (r.knownRl && r.knownRl.trim() !== '') {
        const parsedRowRl = Number(r.knownRl.trim());
        if (!Number.isFinite(parsedRowRl)) {
          rowErrors.push(`Row 1 (${station}) has an invalid Starting RL "${r.knownRl}".`);
        } else {
          startRl = parsedRowRl;
          if (Math.abs(parsedRowRl - config.startingBmRl) > 1e-6) {
            rowWarnings.push(
              `Row 1 RL (${parsedRowRl.toFixed(config.precision)} m) differs from Starting BM RL setting (${config.startingBmRl.toFixed(config.precision)} m); using Row 1 RL.`
            );
          }
        }
      }
      if (!Number.isFinite(startRl)) {
        rowErrors.push(`Starting Benchmark RL is missing or invalid on Row 1 (${station}).`);
      }

      if (rowErrors.length === 0 && hasBs && bsParsed.value !== null) {
        role = 'START_BM';
        currentSetupNum = 1;
        setupOpened = 1;
        setupForRl = 0; // Starting BM RL is known prior to Setup 1
        rlHi = startRl;
        rlRiseFall = startRl;
        newHi = startRl + bsParsed.value;
        activeHi = newHi;
        prevReadingInSetup = bsParsed.value;
        prevRlRiseFall = startRl;
        sumBs += bsParsed.value;
        rfComp = `Setup 1 Start (BS = ${bsParsed.value.toFixed(3)})`;
      }
    } else if (!sequenceHalted) {
      // Middle or last row while sequence is valid
      if (activeHi === null || prevReadingInSetup === null || prevRlRiseFall === null) {
        rowErrors.push(`No active instrument setup (HI) exists at Row ${rowNum} (${station}). A valid BS is required first.`);
      } else if (isLast) {
        // Closing station must close active setup with FS and must NOT open an unclosed BS
        if (hasBs && !hasFs) {
          rowErrors.push(
            `Final row (${station}) has a Back Sight (BS) without a closing Fore Sight (FS). An instrument setup cannot be left unclosed.`
          );
        } else if (hasBs && hasFs) {
          rowErrors.push(
            `Final row (${station}) has both FS and BS, leaving the new setup unclosed. Add a closing BM/station with FS only.`
          );
        } else if (hasIs) {
          rowErrors.push(
            `Final row (${station}) ends with an Intermediate Sight (IS) instead of a Fore Sight (FS). Close the instrument setup with FS.`
          );
        } else if (!hasFs) {
          rowErrors.push(`Final row (${station}) is missing the closing Fore Sight (FS).`);
        }

        if (rowErrors.length === 0 && hasFs && fsParsed.value !== null) {
          role = 'CLOSING_BM';
          setupForRl = currentSetupNum;
          usedHi = activeHi;
          rlHi = activeHi - fsParsed.value;
          sumFs += fsParsed.value;

          const diff = prevReadingInSetup - fsParsed.value;
          if (diff >= 0) {
            rise = diff;
            fall = 0;
            sumRise += rise;
          } else {
            rise = 0;
            fall = -diff;
            sumFall += fall;
          }
          rlRiseFall = prevRlRiseFall + rise - fall;
          rfComp = `${prevReadingInSetup.toFixed(3)} − ${fsParsed.value.toFixed(3)} (FS) = ${diff >= 0 ? '+' : ''}${diff.toFixed(3)}`;

          activeHi = null;
          prevReadingInSetup = null;
          prevRlRiseFall = rlRiseFall;
        }
      } else {
        // Strictly interior row (1 < row < last)
        if (hasIs && !hasBs && !hasFs) {
          role = 'INTERMEDIATE';
          if (rowErrors.length === 0 && isParsed.value !== null) {
            setupForRl = currentSetupNum;
            usedHi = activeHi;
            rlHi = activeHi - isParsed.value;

            const diff = prevReadingInSetup - isParsed.value;
            if (diff >= 0) {
              rise = diff;
              fall = 0;
              sumRise += rise;
            } else {
              rise = 0;
              fall = -diff;
              sumFall += fall;
            }
            rlRiseFall = prevRlRiseFall + rise - fall;
            rfComp = `${prevReadingInSetup.toFixed(3)} − ${isParsed.value.toFixed(3)} (IS) = ${diff >= 0 ? '+' : ''}${diff.toFixed(3)}`;

            prevReadingInSetup = isParsed.value;
            prevRlRiseFall = rlRiseFall;
          }
        } else if (hasFs && hasBs && !hasIs) {
          // Proper Change Point: FS closes current setup, BS opens next setup
          role = 'CHANGE_POINT';
          if (rowErrors.length === 0 && fsParsed.value !== null && bsParsed.value !== null) {
            setupForRl = currentSetupNum;
            usedHi = activeHi;
            rlHi = activeHi - fsParsed.value;
            sumFs += fsParsed.value;

            const diff = prevReadingInSetup - fsParsed.value;
            if (diff >= 0) {
              rise = diff;
              fall = 0;
              sumRise += rise;
            } else {
              rise = 0;
              fall = -diff;
              sumFall += fall;
            }
            rlRiseFall = prevRlRiseFall + rise - fall;
            rfComp = `${prevReadingInSetup.toFixed(3)} − ${fsParsed.value.toFixed(3)} (FS) = ${diff >= 0 ? '+' : ''}${diff.toFixed(3)} | New Setup BS=${bsParsed.value.toFixed(3)} (excluded from R/F)`;

            // Move instrument: establish new HI from CP RL + new BS
            currentSetupNum += 1;
            setupOpened = currentSetupNum;
            newHi = rlHi + bsParsed.value;
            activeHi = newHi;
            sumBs += bsParsed.value;
            prevReadingInSetup = bsParsed.value;
            prevRlRiseFall = rlRiseFall;
          }
        } else if (hasFs && !hasBs) {
          rowErrors.push(
            `Row ${rowNum} (${station}) has Fore Sight (FS) without a Back Sight (BS) before subsequent stations. A Change Point must record both FS (previous setup) and BS (next setup) on the CP row.`
          );
        } else if (hasBs && !hasFs) {
          rowErrors.push(
            `Row ${rowNum} (${station}) has a Back Sight (BS) without closing the previous setup using a Fore Sight (FS). Enter both FS and BS for a Change Point.`
          );
        }
      }
    }

    if (rowErrors.length > 0 && !sequenceHalted) {
      sequenceHalted = true;
      sequenceHaltedAtRow = rowNum;
      // Clear partial values on the failing row so no misleading RL values are displayed
      usedHi = null;
      newHi = null;
      rlHi = null;
      rise = null;
      fall = null;
      rlRiseFall = null;
      rfComp = 'Calculation halted due to observation error';
    } else if (sequenceHalted) {
      if (rowErrors.length === 0) {
        rowWarnings.push(`Skipped RL calculation because of an earlier sequence error at Row ${sequenceHaltedAtRow}.`);
      }
      rfComp = 'Halted (fix prior row)';
    }

    computed.push({
      rowIndex: i,
      id: r.id,
      station,
      role,
      rawBs: r.bs,
      rawIs: r.is,
      rawFs: r.fs,
      rawDistance: r.distance,
      remarks: r.remarks,
      bs: bsParsed.value,
      is: isParsed.value,
      fs: fsParsed.value,
      intervalDistance: intervalDist,
      cumulativeDistance: cumDist,
      setupNumber: setupForRl,
      setupOpened,
      hi: newHi,
      usedHi,
      rlHi,
      rise,
      fall,
      rlRiseFall,
      riseFallComparison: rfComp,
      setupIncrement: null,
      cumulativeCorrection: null,
      weightOrRatioLabel: '-',
      adjustedRl: null,
      errors: rowErrors,
      warnings: rowWarnings,
      hasValidCalc: !sequenceHalted && rowErrors.length === 0 && rlHi !== null,
    });
  }

  if (sequenceHalted) {
    globalErrors.push(
      `Field-book calculation halted at Row ${sequenceHaltedAtRow} to prevent misleading RL values from incomplete or misordered observations.`
    );
  }

  const isValidSequence = !sequenceHalted && globalErrors.length === 0 && computed.length >= 2 && computed[computed.length - 1].hasValidCalc;

  const firstRow = computed[0];
  const lastRow = computed[computed.length - 1];
  const firstRl = firstRow?.rlHi ?? null;
  const lastRlHi = isValidSequence ? lastRow.rlHi : null;
  const lastRlRiseFall = isValidSequence ? lastRow.rlRiseFall : null;

  // 3-Part Arithmetic Checks (Section 5)
  const eps = 1e-6;
  const bsMinusFs = sumBs - sumFs;
  const riseMinusFall = sumRise - sumFall;
  const lastMinusFirst = firstRl !== null && lastRlHi !== null ? lastRlHi - firstRl : null;

  const arithmeticChecks: ArithmeticCheckItem[] = [
    {
      label: 'Check 1: ΣBS − ΣFS = Last RL − First RL',
      formula: 'ΣBS − ΣFS = Last RL − First RL',
      lhsValue: isValidSequence ? bsMinusFs : null,
      rhsValue: lastMinusFirst,
      difference: isValidSequence && lastMinusFirst !== null ? bsMinusFs - lastMinusFirst : null,
      passed: isValidSequence && lastMinusFirst !== null && Math.abs(bsMinusFs - lastMinusFirst) < eps,
    },
    {
      label: 'Check 2: ΣRise − ΣFall = Last RL − First RL',
      formula: 'ΣRise − ΣFall = Last RL − First RL',
      lhsValue: isValidSequence ? riseMinusFall : null,
      rhsValue: lastMinusFirst,
      difference: isValidSequence && lastMinusFirst !== null ? riseMinusFall - lastMinusFirst : null,
      passed: isValidSequence && lastMinusFirst !== null && Math.abs(riseMinusFall - lastMinusFirst) < eps,
    },
    {
      label: 'Check 3: ΣBS − ΣFS = ΣRise − ΣFall',
      formula: 'ΣBS − ΣFS = ΣRise − ΣFall',
      lhsValue: isValidSequence ? bsMinusFs : null,
      rhsValue: isValidSequence ? riseMinusFall : null,
      difference: isValidSequence ? bsMinusFs - riseMinusFall : null,
      passed: isValidSequence && Math.abs(bsMinusFs - riseMinusFall) < eps,
    },
  ];

  const allArithmeticPassed = isValidSequence && arithmeticChecks.every((c) => c.passed);

  // Fly Levelling Closure (Section 6)
  const totalDistanceM = computed.length > 0 ? computed[computed.length - 1].cumulativeDistance : 0;
  const totalDistanceKm = totalDistanceM / 1000;
  const setupCount = isValidSequence ? currentSetupNum : 0;

  const effectiveStartRl = firstRl ?? config.startingBmRl;
  const calculatedClosingRl = lastRlHi;
  const signedClosingErrorM =
    calculatedClosingRl !== null && Number.isFinite(config.knownClosingBmRl)
      ? calculatedClosingRl - config.knownClosingBmRl
      : null;
  const signedClosingErrorMm = signedClosingErrorM !== null ? signedClosingErrorM * 1000 : null;
  const absoluteClosingErrorM = signedClosingErrorM !== null ? Math.abs(signedClosingErrorM) : null;
  const absoluteClosingErrorMm = signedClosingErrorMm !== null ? Math.abs(signedClosingErrorMm) : null;

  // Accuracy & Permissible Error (Section 7)
  let toleranceLabel = '±12√K mm';
  let permissibleErrorMm: number | null = null;
  if (config.toleranceStandard === '12_SQRT_K') {
    toleranceLabel = '±12√K mm';
    if (totalDistanceKm > 0) permissibleErrorMm = 12 * Math.sqrt(totalDistanceKm);
  } else if (config.toleranceStandard === '20_SQRT_K') {
    toleranceLabel = '±20√K mm';
    if (totalDistanceKm > 0) permissibleErrorMm = 20 * Math.sqrt(totalDistanceKm);
  } else if (config.toleranceStandard === 'CUSTOM_SQRT_K') {
    const c = Number.isFinite(config.customToleranceCoeff) && config.customToleranceCoeff > 0 ? config.customToleranceCoeff : 12;
    toleranceLabel = `±${c}√K mm (Custom)`;
    if (totalDistanceKm > 0) permissibleErrorMm = c * Math.sqrt(totalDistanceKm);
  } else {
    const mm = Number.isFinite(config.customToleranceFixedMm) && config.customToleranceFixedMm >= 0 ? config.customToleranceFixedMm : 10;
    toleranceLabel = `±${mm} mm (Fixed Custom)`;
    permissibleErrorMm = mm;
  }

  if (config.toleranceStandard !== 'CUSTOM_FIXED_MM' && totalDistanceKm <= 0 && isValidSequence) {
    globalWarnings.push(
      'Total levelling distance is 0.000 m (K = 0 km). Enter route distances to evaluate √K permissible closure tolerance.'
    );
  }

  const permissibleErrorM = permissibleErrorMm !== null ? permissibleErrorMm / 1000 : null;
  const closurePassed =
    isValidSequence && absoluteClosingErrorMm !== null && permissibleErrorMm !== null
      ? absoluteClosingErrorMm <= permissibleErrorMm + 1e-6
      : null;

  // Adjustment (Section 8)
  let adjustmentValid = false;
  let adjustmentError: string | null = null;
  let totalAppliedCorrectionM: number | null = null;
  let adjustedClosingRl: number | null = null;
  let adjustmentResidualM: number | null = null;

  if (isValidSequence && signedClosingErrorM !== null) {
    const totalCorrectionNeeded = -signedClosingErrorM;

    if (config.adjustmentMethod === 'EQUAL_PER_SETUP') {
      if (setupCount <= 0) {
        adjustmentError = 'No valid instrument setups available for equal setup adjustment.';
      } else {
        const perSetup = totalCorrectionNeeded / setupCount;
        let prevApplied = 0;
        for (const row of computed) {
          if (row.role === 'START_BM') {
            row.setupIncrement = 0;
            row.cumulativeCorrection = 0;
            row.weightOrRatioLabel = `Setup 0 / ${setupCount}`;
          } else {
            const cumCorr = row.setupNumber * perSetup;
            row.setupIncrement = cumCorr - prevApplied;
            row.cumulativeCorrection = cumCorr;
            row.weightOrRatioLabel = `Setup ${row.setupNumber} / ${setupCount}`;
            prevApplied = cumCorr;
          }
          row.adjustedRl = row.rlHi !== null ? row.rlHi + (row.cumulativeCorrection ?? 0) : null;
        }
        adjustmentValid = true;
      }
    } else if (config.adjustmentMethod === 'PROPORTIONAL_DISTANCE') {
      if (totalDistanceM <= 0) {
        adjustmentError =
          'Distance-proportional adjustment requires positive cumulative distance (D_total > 0 m). Enter station distances or choose Setup-based adjustment.';
      } else {
        let prevApplied = 0;
        for (const row of computed) {
          if (row.role === 'START_BM') {
            row.setupIncrement = 0;
            row.cumulativeCorrection = 0;
            row.weightOrRatioLabel = `0.00 / ${totalDistanceM.toFixed(1)} m`;
          } else {
            const ratio = row.cumulativeDistance / totalDistanceM;
            const cumCorr = totalCorrectionNeeded * ratio;
            row.setupIncrement = cumCorr - prevApplied;
            row.cumulativeCorrection = cumCorr;
            row.weightOrRatioLabel = `${row.cumulativeDistance.toFixed(1)} / ${totalDistanceM.toFixed(1)} m`;
            prevApplied = cumCorr;
          }
          row.adjustedRl = row.rlHi !== null ? row.rlHi + (row.cumulativeCorrection ?? 0) : null;
        }
        adjustmentValid = true;
      }
    } else if (config.adjustmentMethod === 'PROPORTIONAL_SETUPS') {
      if (setupCount <= 0) {
        adjustmentError = 'No valid instrument setups available for setup-proportional adjustment.';
      } else {
        let prevApplied = 0;
        for (const row of computed) {
          const factor = row.role === 'START_BM' ? 0 : row.setupNumber / setupCount;
          const cumCorr = totalCorrectionNeeded * factor;
          row.setupIncrement = row.role === 'START_BM' ? 0 : cumCorr - prevApplied;
          row.cumulativeCorrection = cumCorr;
          row.weightOrRatioLabel = `${(factor * 100).toFixed(1)}% (${row.setupNumber}/${setupCount})`;
          prevApplied = cumCorr;
          row.adjustedRl = row.rlHi !== null ? row.rlHi + cumCorr : null;
        }
        adjustmentValid = true;
      }
    } else {
      // USER_DEFINED
      if (config.userDistributionMode === 'DIRECT_CORRECTIONS') {
        let validNums = true;
        let prevApplied = 0;
        for (let idx = 0; idx < computed.length; idx++) {
          const row = computed[idx];
          const rawVal = (inputRows[idx].userWeightOrCorrection ?? '').trim();
          const num = rawVal === '' ? 0 : Number(rawVal);
          if (!Number.isFinite(num)) {
            validNums = false;
            adjustmentError = `Invalid custom correction "${rawVal}" at Row ${idx + 1} (${row.station}).`;
            break;
          }
          if (row.role === 'START_BM') {
            row.setupIncrement = 0;
            row.cumulativeCorrection = 0;
            row.weightOrRatioLabel = 'Fixed Start BM (0.000)';
          } else {
            row.setupIncrement = num - prevApplied;
            row.cumulativeCorrection = num;
            row.weightOrRatioLabel = `Direct (${(num * 1000).toFixed(1)} mm)`;
            prevApplied = num;
          }
          row.adjustedRl = row.rlHi !== null ? row.rlHi + (row.cumulativeCorrection ?? 0) : null;
        }
        if (validNums) {
          const lastCorr = computed[computed.length - 1]?.cumulativeCorrection ?? 0;
          if (Math.abs(lastCorr - totalCorrectionNeeded) > 1e-4) {
            globalWarnings.push(
              `Custom closing correction (${lastCorr.toFixed(4)} m) does not equal required closure correction (${totalCorrectionNeeded.toFixed(4)} m). Use "Snap Closing Correction" to close exactly onto Known BM RL.`
            );
          }
          adjustmentValid = true;
        }
      } else {
        // WEIGHTS mode: weights define incremental segment weights from Row 2..Last, normalized to sum = 1
        const incWeights = computed.map((row, idx) => {
          if (row.role === 'START_BM') return 0;
          const rawW = (inputRows[idx].userWeightOrCorrection ?? '').trim();
          if (rawW === '') return row.role === 'INTERMEDIATE' ? 0 : 1;
          const w = Number(rawW);
          return Number.isFinite(w) && w >= 0 ? w : NaN;
        });

        if (incWeights.some((w) => Number.isNaN(w))) {
          adjustmentError = 'User-defined distribution weights must be non-negative finite numbers.';
        } else {
          const totalWeight = incWeights.reduce((a, b) => a + b, 0);
          if (totalWeight <= 0) {
            adjustmentError = 'Sum of user-defined weights must be greater than 0.';
          } else {
            let cumWeight = 0;
            let prevApplied = 0;
            for (let idx = 0; idx < computed.length; idx++) {
              const row = computed[idx];
              cumWeight += incWeights[idx];
              const ratio = cumWeight / totalWeight;
              const cumCorr = row.role === 'START_BM' ? 0 : totalCorrectionNeeded * ratio;
              row.setupIncrement = row.role === 'START_BM' ? 0 : cumCorr - prevApplied;
              row.cumulativeCorrection = cumCorr;
              row.weightOrRatioLabel = `w=${incWeights[idx]} (Σ=${cumWeight}/${totalWeight})`;
              prevApplied = cumCorr;
              row.adjustedRl = row.rlHi !== null ? row.rlHi + cumCorr : null;
            }
            adjustmentValid = true;
          }
        }
      }
    }

    if (adjustmentValid && lastRow) {
      totalAppliedCorrectionM = lastRow.cumulativeCorrection ?? 0;
      adjustedClosingRl = lastRow.adjustedRl;
      adjustmentResidualM =
        adjustedClosingRl !== null && Number.isFinite(config.knownClosingBmRl)
          ? adjustedClosingRl - config.knownClosingBmRl
          : null;
    }
  }

  return {
    rows: computed,
    isValidSequence,
    sequenceHaltedAtRow,
    globalErrors,
    globalWarnings,
    sumBs,
    sumFs,
    sumRise,
    sumFall,
    firstRl: effectiveStartRl,
    lastRlHi,
    lastRlRiseFall,
    arithmeticChecks,
    allArithmeticPassed,
    startingBmRl: effectiveStartRl,
    knownClosingBmRl: config.knownClosingBmRl,
    calculatedClosingRl,
    signedClosingErrorM,
    signedClosingErrorMm,
    absoluteClosingErrorM,
    absoluteClosingErrorMm,
    totalDistanceM,
    totalDistanceKm,
    setupCount,
    toleranceLabel,
    permissibleErrorMm,
    permissibleErrorM,
    closurePassed,
    adjustmentValid,
    adjustmentError,
    totalAppliedCorrectionM,
    adjustedClosingRl,
    adjustmentResidualM,
  };
}

/**
 * Parse an uploaded Auto Level field book Excel or CSV file into AutoLevelInputRow[]
 */
export async function importAutoLevelFieldBookFile(file: File): Promise<{
  rows: AutoLevelInputRow[];
  startingBmRl: number | null;
  knownClosingBmRl: number | null;
  sourceSheet: string;
}> {
  const wb = await parseExcelOrCsvFile(file);
  // Prefer "Raw Observations" sheet if re-importing an exported Auto Level workbook
  const preferredSheet =
    wb.sheetNames.find((n) => /raw.*obs|field.*book|level/i.test(n)) || wb.sheetNames[0];
  const sh = wb.sheets[preferredSheet];

  if (!sh || sh.rows.length === 0) {
    throw new Error(`Worksheet "${preferredSheet}" in "${file.name}" contains no field-book rows.`);
  }

  const stnCol = guessColumn(sh.headers, [/^station/i, /^stn/i, /^point/i, /^bm/i, /^id$/i]);
  const bsCol = sh.headers.find((h) => /^bs$|back.*sight/i.test(h.trim()));
  const isCol = sh.headers.find((h) => /^is$|inter.*sight/i.test(h.trim()));
  const fsCol = sh.headers.find((h) => /^fs$|fore.*sight/i.test(h.trim()));
  const rlCol = sh.headers.find((h) => /^rl$|reduced.*level|known.*rl|elev/i.test(h.trim()));
  const distCol = sh.headers.find((h) => /dist|chainage|length/i.test(h.trim()));
  const remCol = sh.headers.find((h) => /remark|note|desc/i.test(h.trim()));

  if (!bsCol && !fsCol && !isCol) {
    throw new Error(
      `Could not find BS, IS, or FS columns in "${file.name}". Found headers: ${sh.headers.join(', ')}.`
    );
  }

  const rows: AutoLevelInputRow[] = sh.rows.map((r, i) => ({
    id: `lvl-imp-${Date.now()}-${i}`,
    station: String(r[stnCol] ?? `STN-${i + 1}`).trim(),
    bs: bsCol ? String(r[bsCol] ?? '').trim() : '',
    is: isCol ? String(r[isCol] ?? '').trim() : '',
    fs: fsCol ? String(r[fsCol] ?? '').trim() : '',
    distance: distCol ? String(r[distCol] ?? '').trim() : '',
    remarks: remCol ? String(r[remCol] ?? '').trim() : '',
    knownRl: i === 0 && rlCol ? String(r[rlCol] ?? '').trim() : undefined,
  }));

  let startingBmRl: number | null = null;
  let knownClosingBmRl: number | null = null;

  if (rlCol) {
    const firstRlVal = Number(String(sh.rows[0]?.[rlCol] ?? '').trim());
    if (Number.isFinite(firstRlVal)) startingBmRl = firstRlVal;

    const lastRlVal = Number(String(sh.rows[sh.rows.length - 1]?.[rlCol] ?? '').trim());
    if (Number.isFinite(lastRlVal) && sh.rows.length > 1) {
      knownClosingBmRl = lastRlVal;
    }
  }

  return { rows, startingBmRl, knownClosingBmRl, sourceSheet: preferredSheet };
}

/**
 * Build the 7 required Excel worksheets specified in Section 10:
 * 1. Raw Observations
 * 2. HI Method
 * 3. Rise and Fall Method
 * 4. Closing Error
 * 5. Adjustment
 * 6. Final Adjusted RL
 * 7. Summary and Arithmetic Checks
 */
export function buildAutoLevelExcelSheets(
  inputRows: AutoLevelInputRow[],
  config: AutoLevelConfig,
  result: AutoLevelAnalysisResult
): ExcelSheetSpec[] {
  const p = config.precision;
  const fmt = (v: number | null | undefined, digits = p) =>
    v !== null && v !== undefined && Number.isFinite(v) ? Number(v.toFixed(digits)) : '';

  const adjMethodLabel =
    config.adjustmentMethod === 'EQUAL_PER_SETUP'
      ? 'Equal Correction per Instrument Setup'
      : config.adjustmentMethod === 'PROPORTIONAL_DISTANCE'
      ? 'Proportional to Cumulative Distance (-E × Di / Dtotal)'
      : config.adjustmentMethod === 'PROPORTIONAL_SETUPS'
      ? 'Proportional to Number of Setups (-E × ni / Nsetups)'
      : `User-Defined (${config.userDistributionMode === 'WEIGHTS' ? 'Weighted' : 'Direct Corrections'})`;

  // 1. Raw Observations (preserves original field inputs)
  const rawSheet: ExcelSheetSpec = {
    name: 'Raw Observations',
    headers: ['Sl.', 'Station', 'BS', 'IS', 'FS', 'Known RL (Start)', 'Distance', 'Remarks'],
    rows: inputRows.map((r, idx) => [
      idx + 1,
      r.station,
      r.bs,
      r.is,
      r.fs,
      idx === 0 ? (r.knownRl?.trim() || config.startingBmRl.toFixed(p)) : '',
      r.distance,
      r.remarks,
    ]),
  };

  // 2. HI Method
  const hiSheet: ExcelSheetSpec = {
    name: 'HI Method',
    headers: ['Sl.', 'Station', 'Role', 'Setup #', 'BS (m)', 'IS (m)', 'FS (m)', 'HI (m)', 'Calculated RL (m)', 'Interval Dist (m)', 'Cum. Dist (m)', 'Remarks'],
    rows: result.rows.map((r) => [
      r.rowIndex + 1,
      r.station,
      r.role,
      r.setupOpened ? `Setup ${r.setupOpened}` : r.setupNumber > 0 ? `Setup ${r.setupNumber}` : '-',
      fmt(r.bs),
      fmt(r.is),
      fmt(r.fs),
      fmt(r.hi ?? r.usedHi),
      fmt(r.rlHi),
      fmt(r.intervalDistance, 2),
      fmt(r.cumulativeDistance, 2),
      r.errors.length > 0 ? `ERROR: ${r.errors.join(' | ')}` : r.remarks,
    ]),
  };

  // 3. Rise and Fall Method
  const rfSheet: ExcelSheetSpec = {
    name: 'Rise and Fall Method',
    headers: ['Sl.', 'Station', 'Role', 'BS (m)', 'IS (m)', 'FS (m)', 'Rise (m)', 'Fall (m)', 'Calculated RL (m)', 'Rise/Fall Calculation Trace', 'Remarks'],
    rows: result.rows.map((r) => [
      r.rowIndex + 1,
      r.station,
      r.role,
      fmt(r.bs),
      fmt(r.is),
      fmt(r.fs),
      fmt(r.rise),
      fmt(r.fall),
      fmt(r.rlRiseFall),
      r.riseFallComparison,
      r.errors.length > 0 ? `ERROR: ${r.errors.join(' | ')}` : r.remarks,
    ]),
  };

  // 4. Closing Error
  const closingSheet: ExcelSheetSpec = {
    name: 'Closing Error',
    headers: ['Parameter', 'Value', 'Unit / Notes'],
    rows: [
      ['Starting Benchmark RL', fmt(result.startingBmRl), 'm'],
      ['Known Closing Benchmark RL', fmt(result.knownClosingBmRl), 'm'],
      ['Calculated Closing RL', fmt(result.calculatedClosingRl), 'm'],
      ['Signed Closing Error (Calc − Known)', fmt(result.signedClosingErrorM, p + 1), 'm'],
      ['Signed Closing Error (mm)', fmt(result.signedClosingErrorMm, 2), 'mm'],
      ['Absolute Closing Error', fmt(result.absoluteClosingErrorM, p + 1), 'm'],
      ['Absolute Closing Error (mm)', fmt(result.absoluteClosingErrorMm, 2), 'mm'],
      ['Total Levelling Distance', fmt(result.totalDistanceM, 2), 'm'],
      ['Total Levelling Distance (K)', fmt(result.totalDistanceKm, 4), 'km'],
      ['Number of Instrument Setups', result.setupCount, 'setups'],
      ['Selected Tolerance Standard', result.toleranceLabel, 'Configurable standard'],
      ['Permissible Error', result.permissibleErrorMm !== null ? `±${result.permissibleErrorMm.toFixed(2)}` : 'N/A', 'mm'],
      ['Permissible Error (m)', result.permissibleErrorM !== null ? `±${result.permissibleErrorM.toFixed(p + 1)}` : 'N/A', 'm'],
      [
        'Closure Verification Status',
        result.closurePassed === null ? 'NOT EVALUATED' : result.closurePassed ? 'PASS (Within Tolerance)' : 'FAIL (Exceeds Permissible Error)',
        'Actual |Error| <= Permissible Error',
      ],
    ],
  };

  // 5. Adjustment
  const adjustmentSheet: ExcelSheetSpec = {
    name: 'Adjustment',
    headers: [
      'Sl.',
      'Station',
      'Method',
      'Setup #',
      'Cum. Dist Di (m)',
      'Weight / Factor',
      'Calculated RL (m)',
      'Step Increment (m)',
      'Cumulative Correction (m)',
      'Cumulative Correction (mm)',
      'Adjusted RL (m)',
    ],
    rows: result.rows.map((r) => [
      r.rowIndex + 1,
      r.station,
      adjMethodLabel,
      r.setupNumber,
      fmt(r.cumulativeDistance, 2),
      r.weightOrRatioLabel,
      fmt(r.rlHi),
      fmt(r.setupIncrement, p + 1),
      fmt(r.cumulativeCorrection, p + 1),
      r.cumulativeCorrection !== null ? Number((r.cumulativeCorrection * 1000).toFixed(2)) : '',
      fmt(r.adjustedRl),
    ]),
  };

  // 6. Final Adjusted RL
  const finalRlSheet: ExcelSheetSpec = {
    name: 'Final Adjusted RL',
    headers: ['Sl.', 'Station', 'Station Type', 'Cum. Distance (m)', 'Calculated RL (m)', 'Applied Correction (m)', 'Final Adjusted RL (m)', 'Remarks'],
    rows: result.rows.map((r) => [
      r.rowIndex + 1,
      r.station,
      r.role,
      fmt(r.cumulativeDistance, 2),
      fmt(r.rlHi),
      fmt(r.cumulativeCorrection, p + 1),
      fmt(r.adjustedRl),
      r.remarks,
    ]),
  };

  // 7. Summary and Arithmetic Checks
  const summarySheet: ExcelSheetSpec = {
    name: 'Summary and Arithmetic Checks',
    headers: ['Section', 'Item / Check', 'Value / LHS', 'Target / RHS', 'Difference', 'Status'],
    rows: [
      ['Totals', 'ΣBS (Sum of Back Sights)', fmt(result.sumBs), '', '', ''],
      ['Totals', 'ΣFS (Sum of Fore Sights)', fmt(result.sumFs), '', '', ''],
      ['Totals', 'ΣRise (Sum of Rises)', fmt(result.sumRise), '', '', ''],
      ['Totals', 'ΣFall (Sum of Falls)', fmt(result.sumFall), '', '', ''],
      ['Totals', 'First RL / Last Calculated RL', fmt(result.firstRl), fmt(result.lastRlHi), '', ''],
      ...result.arithmeticChecks.map((c) => [
        'Arithmetic Check',
        c.label,
        fmt(c.lhsValue, p + 1),
        fmt(c.rhsValue, p + 1),
        fmt(c.difference, 6),
        c.passed ? 'PASS' : 'FAIL',
      ]),
      [
        'Overall Arithmetic',
        'All 3 Levelling Arithmetic Checks',
        result.allArithmeticPassed ? 'Verified' : 'Failed / Incomplete',
        '0.000000 tolerance',
        '',
        result.allArithmeticPassed ? 'PASS' : 'FAIL',
      ],
      [
        'Adjustment Verification',
        'Adjusted Closing RL vs Known Closing RL',
        fmt(result.adjustedClosingRl),
        fmt(result.knownClosingBmRl),
        fmt(result.adjustmentResidualM, 6),
        result.adjustmentValid && result.adjustmentResidualM !== null && Math.abs(result.adjustmentResidualM) < 1e-4
          ? 'MATCHES KNOWN RL'
          : result.adjustmentError || 'CHECK RESIDUAL',
      ],
      ...result.globalErrors.map((err, i) => ['Validation Error', `Error ${i + 1}`, err, '', '', 'ERROR']),
      ...result.globalWarnings.map((w, i) => ['Validation Warning', `Warning ${i + 1}`, w, '', '', 'WARNING']),
    ],
  };

  return [rawSheet, hiSheet, rfSheet, closingSheet, adjustmentSheet, finalRlSheet, summarySheet];
}

export function exportAutoLevelExcelWorkbook(
  fileName: string,
  inputRows: AutoLevelInputRow[],
  config: AutoLevelConfig,
  result: AutoLevelAnalysisResult
): void {
  const sheets = buildAutoLevelExcelSheets(inputRows, config, result);
  exportMultiSheetExcel(fileName, sheets);
}

export function buildAutoLevelExcelBlob(
  inputRows: AutoLevelInputRow[],
  config: AutoLevelConfig,
  result: AutoLevelAnalysisResult
): Blob {
  const sheets = buildAutoLevelExcelSheets(inputRows, config, result);
  return buildMultiSheetExcelBlob(sheets);
}
