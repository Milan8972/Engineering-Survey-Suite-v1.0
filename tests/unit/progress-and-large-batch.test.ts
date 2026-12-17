import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultBulkSettings, processSingleBulkJob } from '../../src/services/bulkProcessingService';
import { utmToLatLon } from '../../src/services/coordinateMath';
import { parseExcelOrCsvFile } from '../../src/services/excelService';
import {
  computeOperationTelemetry,
  formatDurationMs,
  formatEtrLabel,
  OperationProgressSnapshot,
  processInChunks,
} from '../../src/services/progressUtils';

test('Large 12,000-record coordinate CSV import streams granular progress & supports AbortSignal', async () => {
  const lines = ['PointID,Easting,Northing,Elevation'];
  for (let i = 1; i <= 12000; i++) {
    lines.push(`PT-${i},${(567000 + i * 0.5).toFixed(3)},${(2468000 + i * 0.4).toFixed(3)},${(100 + (i % 50) * 0.1).toFixed(3)}`);
  }
  const file = new File([lines.join('\n')], 'Large_12k_Coordinates.csv', { type: 'text/csv' });

  const progressTicks: Array<{ pct: number; stage?: string; processed?: number }> = [];
  const wb = await parseExcelOrCsvFile(file, {
    chunkSize: 3000,
    onProgress: (pct, _detail, metrics) => {
      progressTicks.push({ pct, stage: metrics?.stage, processed: metrics?.processed });
    },
  });

  const sheet = wb.sheets[wb.sheetNames[0]];
  assert.equal(sheet.rows.length, 12000);
  assert.ok(progressTicks.length >= 5, `Expected >= 5 progress updates, got ${progressTicks.length}`);
  assert.equal(progressTicks[progressTicks.length - 1].pct, 100);
  assert.equal(progressTicks[progressTicks.length - 1].processed, 12000);

  for (let i = 1; i < progressTicks.length; i++) {
    assert.ok(
      progressTicks[i].pct >= progressTicks[i - 1].pct,
      `Progress went backward: ${progressTicks[i - 1].pct} -> ${progressTicks[i].pct}`
    );
  }

  // Verify cancellation abort works immediately
  const ctrl = new AbortController();
  ctrl.abort();
  await assert.rejects(
    () => parseExcelOrCsvFile(file, { signal: ctrl.signal }),
    (err: Error) => err.name === 'AbortError'
  );
});

test('Chunked async engine processes 15,000 WGS84 UTM -> Lat/Lon conversions with progress telemetry', async () => {
  const inputs = Array.from({ length: 15000 }, (_, idx) => ({
    easting: 625000 + idx * 0.5,
    northing: 2609000 + idx * 0.25,
  }));

  const updates: number[] = [];
  const chunkReports: Array<{ idx?: number; total?: number }> = [];
  const converted = await processInChunks(
    inputs,
    {
      chunkSize: 3000,
      stageLabel: 'UTM -> WGS84 Lat/Lon',
      onProgress: (pct, _detail, metrics) => {
        updates.push(pct);
        chunkReports.push({ idx: metrics?.chunkIndex, total: metrics?.chunkCount });
      },
    },
    (pt) => utmToLatLon(pt.easting, pt.northing, 45, 'N')
  );

  assert.equal(converted.length, 15000);
  assert.ok(converted[0].latitude > 23 && converted[0].longitude > 87);
  assert.deepEqual(updates, [20, 40, 60, 80, 100]);
  assert.deepEqual(chunkReports, [
    { idx: 1, total: 5 },
    { idx: 2, total: 5 },
    { idx: 3, total: 5 },
    { idx: 4, total: 5 },
    { idx: 5, total: 5 },
  ]);
});

test('Bulk Processing streams continuous stage & record telemetry on 10,000-row Tool 04 batch job', async () => {
  const lines = ['PointID,Easting,Northing'];
  for (let i = 1; i <= 10000; i++) {
    lines.push(`P-${i},${(625750 + i * 0.2).toFixed(3)},${(2609650 + i * 0.1).toFixed(3)}`);
  }
  const file = new File([lines.join('\n')], 'Batch_10k_UTM.csv', { type: 'text/csv' });

  const cfg = createDefaultBulkSettings();
  cfg.t04ExportMode = 'individual';
  const ticks: Array<{ pct: number; stage?: string }> = [];

  const result = await processSingleBulkJob(
    {
      jobId: 'JOB-10K',
      file,
      fileName: file.name,
      fileSize: file.size,
      toolId: 'tool-04',
      status: 'Running',
      progress: 0,
      outputs: [],
      recordCount: 0,
      durationMs: 0,
    },
    cfg,
    new Set<string>(),
    (pct, meta) => {
      ticks.push({ pct, stage: meta?.stage });
    }
  );

  assert.equal(result.recordCount, 10000);
  assert.equal(result.outputs.length, 1);
  assert.ok(ticks.length >= 6, `Expected >= 6 bulk progress ticks, got ${ticks.length}`);
  assert.equal(ticks[ticks.length - 1].pct, 100);
  assert.ok(ticks.some((t) => (t.stage || '').includes('UTM')));
});

test('Dual-stage telemetry computes smoothed & peak velocity (records/sec) and ETR counters', () => {
  const base: OperationProgressSnapshot = {
    id: 'op-dual-1',
    title: 'Tool 01 — Importing Coordinates',
    stage: 'Read & Parse Workbook',
    phaseLabel: 'Workbook Ingestion',
    pct: 4,
    stagePct: 4,
    stageIndex: 1,
    stageCount: 2,
    stages: [
      { id: 'read', label: 'Read & Parse Workbook', status: 'active', pct: 4 },
      { id: 'map', label: 'Map Coordinate Columns', status: 'pending', pct: 0 },
    ],
    processedRecords: 0,
    totalRecords: 20000,
    startedAtMs: 1000,
    elapsedMs: 0,
    etaMs: null,
    ratePerSec: 0,
    instantRatePerSec: 0,
    peakRatePerSec: 0,
    lastSampleAtMs: 1000,
    lastSampleProcessed: 0,
    cancellable: true,
    phaseState: 'running',
  };

  assert.equal(formatEtrLabel(base.etaMs, base.phaseState, base.pct), 'Calculating...');

  const s1 = computeOperationTelemetry(
    base,
    {
      stageIndex: 1,
      stagePct: 60,
      pct: 39,
      processedRecords: 10000,
      totalRecords: 20000,
      chunkIndex: 2,
      chunkCount: 4,
      statusDetail: 'Parsing rows: 10,000 / 20,000 records',
    },
    2000
  );

  assert.equal(s1.elapsedMs, 1000);
  assert.equal(s1.ratePerSec, 10000);
  assert.equal(s1.peakRatePerSec, 10000);
  assert.ok(s1.etaMs !== null && s1.etaMs >= 1000);
  assert.equal(formatDurationMs(s1.elapsedMs), '1.0s');
  assert.equal(s1.stages[0].status, 'active');
  assert.equal(s1.stages[0].pct, 60);
  assert.equal(s1.stages[1].status, 'pending');
  assert.equal(s1.chunkIndex, 2);
  assert.equal(s1.chunkCount, 4);

  const s2 = computeOperationTelemetry(
    s1,
    {
      stageIndex: 2,
      stagePct: 50,
      pct: 82,
      stage: 'Map Coordinate Columns',
      processedRecords: 15000,
      ratePerSec: 16000,
      statusDetail: 'Mapping columns chunk 2 / 3',
    },
    2500
  );

  assert.equal(s2.stages[0].status, 'completed');
  assert.equal(s2.stages[0].pct, 100);
  assert.equal(s2.stages[1].status, 'active');
  assert.equal(s2.stages[1].pct, 50);
  assert.equal(s2.instantRatePerSec, 16000);
  assert.equal(s2.peakRatePerSec, 16000);
  assert.ok(s2.ratePerSec > 10000 && s2.ratePerSec <= 16000);
  assert.ok(s2.etaMs !== null && s2.etaMs > 0);

  const done = computeOperationTelemetry(
    s2,
    {
      pct: 100,
      stagePct: 100,
      processedRecords: 20000,
      phaseState: 'completing',
    },
    3000
  );

  assert.equal(done.etaMs, 0);
  assert.equal(formatEtrLabel(done.etaMs, done.phaseState, done.pct), '0.0s');
  assert.equal(done.stages[0].status, 'completed');
  assert.equal(done.stages[1].status, 'completed');
  assert.equal(done.stages[1].pct, 100);
});
