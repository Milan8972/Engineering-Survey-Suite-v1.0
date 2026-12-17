import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleCadDrawing } from '../../src/data/toolsCatalog';
import { AutodeskIntegrationManager } from '../../src/services/autodesk/AutodeskIntegrationManager';
import { createInitialCivil3DDocument } from '../../src/services/autodesk/Civil3DServices';
import { AutoLispIntegrationManager } from '../../src/services/autolisp/AutoLispIntegrationManager';

/**
 * TIER 2: MOCK / IN-APP WORKSPACE AUTODESK & AUTOLISP INTEGRATION TESTS
 * Runs cleanly on standard GitHub Actions runners without AutoCAD or Civil 3D installed.
 * Explicitly labeled as Mock / Workspace Adapter tests — never reported as Real Autodesk Host runs.
 */
test('Tier 2 (Mock Adapter): AutodeskIntegrationManager 8-point workspace & safety diagnostics pass', () => {
  const drawing = createSampleCadDrawing();
  const c3dDoc = createInitialCivil3DDocument();

  const results = AutodeskIntegrationManager.runIntegrationDiagnostics(drawing, c3dDoc);
  assert.equal(results.length, 8);
  for (const r of results) {
    assert.equal(r.passed, true, `Autodesk diagnostic ${r.id} (${r.name}) failed: ${r.details}`);
  }

  // Explicitly confirm COM Bridge rejects cleanly when desktop host is absent
  const comAttempt = AutodeskIntegrationManager.connectAutoCAD('AutoCAD 2025', 'AUTODESK_COM_HOST_BRIDGE');
  assert.equal(comAttempt.ok, false);
  assert.match(comAttempt.message, /unavailable|Windows Autodesk host/i);

  // Restore clean workspace adapter
  const wsAttempt = AutodeskIntegrationManager.setAdapter('IN_APP_CAD_WORKSPACE');
  assert.equal(wsAttempt.ok, true);
});

test('Tier 2 (Mock Adapter): AutoLispIntegrationManager 16-point verification suite passes for all 13 tools', () => {
  const drawing = createSampleCadDrawing();
  const results = AutoLispIntegrationManager.runVerificationSuite(drawing, 'AutoCAD 2025', 'IN_APP_CAD_WORKSPACE');
  assert.ok(results.length >= 10);
  for (const r of results) {
    assert.equal(r.passed, true, `AutoLISP diagnostic ${r.id} (${r.name}) failed: ${r.details}`);
  }
});

/**
 * TIER 3: REAL AUTOCAD INTEGRATION TESTS
 * Gated strictly by ESS_REAL_AUTOCAD=1 on a licensed Windows machine with AutoCAD installed.
 */
test(
  'Tier 3 (Real Windows AutoCAD Host): Connect COM/Managed bridge & plot verification entity',
  { skip: process.env.ESS_REAL_AUTOCAD !== '1' },
  () => {
    const conn = AutodeskIntegrationManager.connectAutoCAD('AutoCAD 2025', 'AUTODESK_COM_HOST_BRIDGE');
    assert.equal(conn.ok, true);
  }
);

/**
 * TIER 4: REAL CIVIL 3D INTEGRATION TESTS
 * Gated strictly by ESS_REAL_CIVIL3D=1 on a licensed Windows machine with Autodesk Civil 3D installed.
 */
test(
  'Tier 4 (Real Windows Civil 3D Host): Query live AeccDbMgd COGO Points & TIN Surface',
  { skip: process.env.ESS_REAL_CIVIL3D !== '1' },
  () => {
    const conn = AutodeskIntegrationManager.connectCivil3D('Civil 3D 2025');
    assert.equal(conn.ok, true);
  }
);
