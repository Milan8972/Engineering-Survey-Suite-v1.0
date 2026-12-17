import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleCadDrawing, TOOLS_CATALOG } from '../../src/data/toolsCatalog';
import {
  calculateHorizontalDistance,
  computeLineDimension,
  computePolygonArea,
  computePolylineLength2D,
  computePolylineSegmentLengths,
  formatChainage,
  generateChainageStations,
  generatePatternAlongPolyline,
  latLonToUtm,
  parseChainageInput,
  utmToLatLon,
  validateLatLon,
  validateUtm,
} from '../../src/services/coordinateMath';
import {
  generateChainageScr,
  generateDxfFromEntities,
  generatePolylineScr,
  generateTextPlotterScr,
} from '../../src/services/cadService';
import { createKmzBlob, generateKmlXml, parseKmlXml } from '../../src/services/kmlService';
import { AutoLevelConfig, AutoLevelInputRow, computeAutoLevelFieldBook } from '../../src/services/autoLevelService';
import {
  createInitialProjectsRepository,
  validateProjectFields,
  validateProjectJsonPayload,
} from '../../src/services/projectManagerService';
import {
  autoGuessValidatorMapping,
  buildRawRecordsFromTable,
  createSampleValidationDataset,
  DEFAULT_VALIDATION_CONFIG,
  runSurveyValidation,
} from '../../src/services/surveyValidatorService';

test('Suite Catalog enforces strictly 13 numbered tools (01-13) and no Tool 14', () => {
  assert.equal(TOOLS_CATALOG.length, 13);
  const numbers = TOOLS_CATALOG.map((t) => t.number);
  assert.deepEqual(numbers, ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13']);
  assert.equal(TOOLS_CATALOG.some((t) => t.id === ('tool-14' as string)), false);
});

test('Tool 01 & Tool 02: AutoCAD .SCR & ASCII DXF generation', () => {
  const scrText = generateTextPlotterScr(
    [{ x: 567432.125, y: 2468012.457, z: 52.32, text: 'P1' }],
    { layer: 'POINT_TEXT', color: 'Magenta', textHeight: 2.5, rotation: 0, textStyle: 'Standard', createLayer: true, plotPointMarker: true, zoomExtents: true }
  );
  assert.match(scrText, /-LAYER M "POINT_TEXT"/);
  assert.match(scrText, /-TEXT 567432\.1250,2468012\.4570,52\.3200/);

  const polyScr = generatePolylineScr(
    [
      { id: 'V1', x: 100, y: 200, z: 10 },
      { id: 'V2', x: 130, y: 240, z: 11 },
    ],
    { is3D: false, closed: false, layer: 'ALIGNMENT', color: 'Yellow', createVertexPoints: true, addPointText: true, textHeight: 2, textOffset: 1 }
  );
  assert.match(polyScr, /_PLINE/);

  const sampleDrawing = createSampleCadDrawing();
  const dxf = generateDxfFromEntities(sampleDrawing.entities);
  assert.ok(dxf.includes('SECTION') && dxf.includes('ENTITIES') && dxf.includes('EOF'));
});

test('Tool 02 & Tool 03: Polyline lengths, area & horizontal distance boundary cases', () => {
  const d = calculateHorizontalDistance(500000, 2500000, 500030, 2500040);
  assert.equal(d.deltaE, 30);
  assert.equal(d.deltaN, 40);
  assert.equal(d.horizontalDistance, 50);

  const zero = calculateHorizontalDistance(100, 200, 100, 200);
  assert.equal(zero.horizontalDistance, 0);

  const square = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];
  assert.deepEqual(computePolylineSegmentLengths(square, true), [100, 100, 100, 100]);
  assert.equal(computePolylineLength2D(square, true), 400);
  assert.equal(computePolygonArea(square), 10000);
});

test('Tool 04: WGS84 UTM <-> Lat/Lon round-trip precision & invalid bounds rejection', () => {
  const utm = latLonToUtm(22.572645, 88.363892, 45);
  assert.equal(utm.zone, 45);
  assert.equal(utm.hemisphere, 'N');
  assert.equal(utm.epsg, 'EPSG:32645');

  const back = utmToLatLon(utm.easting, utm.northing, utm.zone, utm.hemisphere);
  assert.ok(Math.abs(back.latitude - 22.572645) < 1e-6);
  assert.ok(Math.abs(back.longitude - 88.363892) < 1e-6);

  // Boundary & invalid inputs
  assert.ok(validateLatLon(85, 88) !== null);
  assert.ok(validateLatLon(22, 181) !== null);
  assert.ok(validateUtm(500000, 2500000, 61) !== null);
  assert.ok(validateUtm(50000, 2500000, 45) !== null);
});

test('Tool 05: KML 2.2 XML & ZIP-compressed KMZ round-trip', async () => {
  const kml = generateKmlXml(
    [{ id: 'k1', name: 'BM-01', description: 'Control Point', lat: 23.308, lon: 87.227, elevation: 98.235, geometryType: 'Point' }],
    {
      documentName: 'Test Survey',
      pointColorHex: '#22c55e',
      lineColorHex: '#facc15',
      lineWidth: 2,
      polygonFillHex: '#38bdf8',
      polygonOpacity: 0.3,
      exportPoints: true,
      exportLine: false,
      exportPolygon: false,
      includeElevation: true,
    }
  );
  assert.ok(kml.includes('<kml') && kml.includes('BM-01'));
  const parsed = parseKmlXml(kml);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'BM-01');
  assert.ok(Math.abs(parsed[0].lat - 23.308) < 1e-6);

  const kmz = await createKmzBlob(kml);
  assert.ok(kmz.size > 100);
});

test('Tool 06, Tool 07 & Tool 09: Chainage stations, line dimensions & all 6 custom line patterns', () => {
  assert.equal(formatChainage(1250.5, 3), '1+250.500');
  assert.equal(parseChainageInput('1+250.500'), 1250.5);

  const stations = generateChainageStations(
    [
      { x: 0, y: 0, z: 10 },
      { x: 250, y: 0, z: 12 },
    ],
    0,
    100,
    null,
    true,
    4
  );
  assert.equal(stations.length, 4); // 0+000, 0+100, 0+200, 0+250
  assert.equal(stations[3].chainageMeters, 250);
  assert.equal(generateChainageStations([{ x: 0, y: 0 }, { x: 10, y: 0 }], 0, 0, null, true, 2).length, 0);

  const chScr = generateChainageScr(stations, {
    textHeight: 2.5,
    layer: 'CHAINAGE',
    color: 'Yellow',
    createPoints: true,
    createMarkers: false,
    createLabels: true,
    createTicks: true,
    rotationMode: 'Perpendicular',
    fixedAngle: 0,
  });
  assert.match(chScr, /0\+100\.000/);

  const dim = computeLineDimension('d1', 'H1', 'DIM', 0, 0, 100, 0, 5);
  assert.equal(dim.length, 100);
  assert.equal(dim.midX, 50);
  assert.equal(dim.midY, 5);

  for (const pat of ['Zigzag', 'Circle Markers', 'Square Markers', 'GAS Text', 'HV Text', 'Perpendicular Ticks'] as const) {
    const res = generatePatternAlongPolyline([{ x: 0, y: 0 }, { x: 100, y: 0 }], pat, 20, 2, 0, 0, 'Forward', false);
    assert.ok(res.elementCount > 0, `Expected elements for pattern ${pat}`);
  }
});

test('Tool 11: Auto Level HI method, Rise & Fall method, arithmetic checks & distance-proportional adjustment', () => {
  const rows: AutoLevelInputRow[] = [
    { id: '1', station: 'BM1', bs: '1.250', is: '', fs: '', distance: '0', remarks: 'Start BM', knownRl: '100.000' },
    { id: '2', station: 'CP1', bs: '1.450', is: '', fs: '1.850', distance: '250', remarks: 'CP 1' },
    { id: '3', station: 'P1', bs: '', is: '1.625', fs: '', distance: '150', remarks: 'Intermediate' },
    { id: '4', station: 'BM2', bs: '', is: '', fs: '1.350', distance: '100', remarks: 'Closing BM' },
  ];
  const cfg: AutoLevelConfig = {
    startingBmRl: 100.0,
    knownClosingBmRl: 99.89,
    distanceMode: 'INCREMENTAL',
    toleranceStandard: '12_SQRT_K',
    customToleranceCoeff: 12,
    customToleranceFixedMm: 10,
    adjustmentMethod: 'PROPORTIONAL_DISTANCE',
    userDistributionMode: 'WEIGHTS',
    precision: 3,
  };
  const res = computeAutoLevelFieldBook(rows, cfg);
  assert.equal(res.isValidSequence, true);
  assert.equal(res.allArithmeticPassed, true);
  assert.equal(res.setupCount, 2);
  assert.equal(res.totalDistanceM, 500);
  // Calculated RL at BM2:
  // HI1 = 100 + 1.250 = 101.250; CP1 RL = 101.250 - 1.850 = 99.400
  // HI2 = 99.400 + 1.450 = 100.850; P1 RL = 100.850 - 1.625 = 99.225; BM2 RL = 100.850 - 1.350 = 99.500
  assert.ok(Math.abs((res.calculatedClosingRl ?? 0) - 99.5) < 1e-6);
  // Rise & Fall matches HI identically
  assert.ok(Math.abs((res.rows[3].rlRiseFall ?? 0) - 99.5) < 1e-6);
  // Adjustment closes cleanly on knownClosingBmRl (99.890)
  assert.ok(Math.abs((res.adjustedClosingRl ?? 0) - 99.89) < 1e-6);

  // Invalid sequence test (missing BS at starting row)
  const badRes = computeAutoLevelFieldBook([{ id: 'b1', station: 'BM1', bs: '', is: '', fs: '', distance: '0', remarks: '' }], cfg);
  assert.equal(badRes.isValidSequence, false);
  assert.ok(badRes.globalErrors.length > 0);
});

test('Tool 12: Project Manager field validation, duplicate ID rejection & corrupt JSON recovery', () => {
  const repo = createInitialProjectsRepository();
  assert.ok(repo.length >= 3);

  const dup = validateProjectFields(
    { projectName: 'New Road', projectId: repo[0].projectId, client: 'NHAI', location: 'Odisha', utmZone: 45, projectLengthKm: 5 },
    repo
  );
  assert.equal(dup.valid, false);
  assert.ok(dup.errors.some((e) => e.includes('already assigned')));

  const corrupt = validateProjectJsonPayload('{ invalid json ');
  assert.equal(corrupt.ok, false);
  assert.match(corrupt.error || '', /Corrupted Project\.json/);

  const validJson = validateProjectJsonPayload(JSON.stringify(repo[0]));
  assert.equal(validJson.ok, true);
  assert.equal(validJson.project?.projectId, repo[0].projectId);
});

test('Tool 13: Survey Data Validator detects duplicate IDs, duplicate XY, missing XY & elevation bounds', () => {
  const sample = createSampleValidationDataset();
  const mapping = autoGuessValidatorMapping(sample.headers);
  const raw = buildRawRecordsFromTable(sample.rows, mapping);
  const { results, summary } = runSurveyValidation(raw, mapping, { ...DEFAULT_VALIDATION_CONFIG });

  assert.equal(results.length, sample.rows.length);
  assert.ok(summary.validRecords > 0);
  assert.ok(summary.errorRecords > 0, 'Expected deliberate errors in sample dataset');
  assert.ok(summary.duplicateIds > 0 || summary.duplicateCoords > 0 || summary.missingCoords > 0);

  // Boundary check: duplicate coordinates & out-of-range elevation
  const edgeRows = [
    { PointID: 'P1', Easting: '500000.000', Northing: '2500000.000', Elevation: '50.000' },
    { PointID: 'P1', Easting: '500000.000', Northing: '2500000.000', Elevation: '9500.000' },
    { PointID: 'P2', Easting: '', Northing: '2500010.000', Elevation: '-500.000' },
  ];
  const map2 = autoGuessValidatorMapping(['PointID', 'Easting', 'Northing', 'Elevation']);
  const val2 = runSurveyValidation(buildRawRecordsFromTable(edgeRows, map2), map2, { ...DEFAULT_VALIDATION_CONFIG });
  assert.ok(val2.summary.duplicateIds >= 1);
  assert.ok(val2.summary.duplicateCoords >= 1);
  assert.ok(val2.summary.missingCoords >= 1);
  assert.ok(val2.summary.invalidElevations >= 1);
});
