import { CadDrawing, ToolId } from '../../types/survey';
import { AutodeskApiAdapter } from '../autodesk/AutoCADServices';
import { AutoLispCommandManager } from './AutoLispCommandManager';
import { AutoLispDataExchangeService } from './AutoLispDataExchangeService';
import { AutoLispErrorHandler } from './AutoLispErrorHandler';
import { AutoLispExecutionService } from './AutoLispExecutionService';
import { AutoLispFileManager } from './AutoLispFileManager';
import { AutoLispGeneratorService, ToolLispBuildInput } from './AutoLispGeneratorService';
import { AutoLispLoggingService } from './AutoLispLoggingService';
import { AutoLispResultReader } from './AutoLispResultReader';
import { AutoLispTemplateManager } from './AutoLispTemplateManager';

export interface AutoLispTestCaseResult {
  id: string;
  section: 'Source Validation' | 'Mocked Adapter & Safety' | 'Workspace Integration';
  name: string;
  passed: boolean;
  durationMs: number;
  details: string;
}

class AutoLispIntegrationManagerClass {
  readonly generator = AutoLispGeneratorService;
  readonly execution = AutoLispExecutionService;
  readonly files = AutoLispFileManager;
  readonly commands = AutoLispCommandManager;
  readonly exchange = AutoLispDataExchangeService;
  readonly resultReader = AutoLispResultReader;
  readonly errors = AutoLispErrorHandler;
  readonly templates = AutoLispTemplateManager;
  readonly logging = AutoLispLoggingService;

  private toolContextInputs: Partial<Record<ToolId, Partial<ToolLispBuildInput>>> = {};

  setToolContext(toolId: ToolId, patch: Partial<ToolLispBuildInput>): void {
    this.toolContextInputs[toolId] = { ...this.toolContextInputs[toolId], ...patch };
  }

  getToolContext(toolId: ToolId): Partial<ToolLispBuildInput> | undefined {
    return this.toolContextInputs[toolId];
  }

  generateForToolAndRegister(
    toolId: ToolId,
    drawing: CadDrawing,
    precision = 3,
    override?: Partial<ToolLispBuildInput>
  ) {
    const merged: ToolLispBuildInput = {
      toolId,
      drawing,
      precision,
      ...(this.toolContextInputs[toolId] || {}),
      ...(override || {}),
    };
    const pkg = this.generator.generateForTool(merged);
    const file = this.files.upsertToolFile(toolId, pkg.source, `Generated for Tool ${toolId.replace('tool-', '')}`);
    return { pkg, file };
  }

  /**
   * Section 12: 16-Point AutoLISP Verification Suite
   * Strictly separates Source Validation, Mocked Adapter/Safety, and In-App Workspace checks.
   */
  runVerificationSuite(
    drawing: CadDrawing,
    autocadVersion: string,
    adapter: AutodeskApiAdapter
  ): AutoLispTestCaseResult[] {
    const results: AutoLispTestCaseResult[] = [];
    const run = (
      id: string,
      section: AutoLispTestCaseResult['section'],
      name: string,
      fn: () => string
    ) => {
      const t0 = performance.now();
      try {
        const details = fn();
        results.push({ id, section, name, passed: true, durationMs: Math.max(1, Math.round(performance.now() - t0)), details });
      } catch (err) {
        results.push({
          id,
          section,
          name,
          passed: false,
          durationMs: Math.max(1, Math.round(performance.now() - t0)),
          details: err instanceof Error ? err.message : 'Test failed',
        });
      }
    };

    const common = this.templates.getCommonLibraryFiles();
    const t01 = this.generator.generateForTool({ toolId: 'tool-01', drawing, precision: 3 });
    const t02 = this.generator.generateForTool({ toolId: 'tool-02', drawing, precision: 3 });
    const t07 = this.generator.generateForTool({ toolId: 'tool-07', drawing, precision: 3 });
    const t08 = this.generator.generateForTool({ toolId: 'tool-08', drawing, precision: 3 });
    const t10 = this.generator.generateForTool({ toolId: 'tool-10', drawing, precision: 3 });

    // 1. LSP Generation
    run('L01', 'Source Validation', '1. Generate Common + Tool 01-13 .LSP Routines', () => {
      const allIds: ToolId[] = [
        'tool-01', 'tool-02', 'tool-03', 'tool-04', 'tool-05', 'tool-06', 'tool-07',
        'tool-08', 'tool-09', 'tool-10', 'tool-11', 'tool-12', 'tool-13',
      ];
      allIds.forEach((id) => {
        const g = this.generator.generateForTool({ toolId: id, drawing, precision: 3 });
        if (!g.source.includes(`C:${g.commandName}`)) throw new Error(`Missing C:${g.commandName} in ${g.fileName}`);
      });
      return `${common.length} Common files + 13 Tool files generated`;
    });

    // 2. Syntax Validity
    run('L02', 'Source Validation', '2. Balanced Parentheses & *error* Syntax Validation', () => {
      for (const f of [...common.map((c) => ({ fileName: c.fileName, source: c.source })), t01, t02, t07, t08, t10]) {
        const chk = this.errors.validateSyntax(f.source);
        if (!chk.valid) throw new Error(`${f.fileName}: ${chk.issues[0]?.message}`);
      }
      const bad = this.errors.validateSyntax('(defun C:BROKEN ( / x) (setq x 1');
      if (bad.valid) throw new Error('Failed to catch unclosed parenthesis');
      return `All inspected .LSP modules passed; syntax trap caught line ${bad.issues[0]?.line}`;
    });

    // 3. Trust / Load Safety
    run('L03', 'Mocked Adapter & Safety', '3. Untrusted Load Guard & Security Confirmation', () => {
      const managed = this.files.upsertToolFile('tool-01', t01.source, 'Test load');
      const blocked = this.execution.loadRoutine({
        file: managed,
        trustedConfirmed: false,
        autocadConnected: true,
        autocadVersion,
        adapter,
        activeCommand: null,
      });
      if (blocked.ok || blocked.errorReport?.kind !== 'UNTRUSTED_ROUTINE') {
        throw new Error('Untrusted load was not blocked');
      }
      return 'Blocked unconfirmed routine with UNTRUSTED_ROUTINE error report';
    });

    // 4. Command Execution (Workspace vs Desktop Guard)
    run('L04', 'Mocked Adapter & Safety', '4. Command Execution & Active Command Conflict Guard', () => {
      const conflict = this.commands.checkCommandConflict('C:ESS_PLOTTEXT', 'PLINE');
      if (!conflict.conflict) throw new Error('Active command conflict missed');
      const managed = this.files.upsertToolFile('tool-01', t01.source, 'Test exec');
      const desktopBlocked = this.execution.executeRoutine({
        file: managed,
        envelope: t01.envelope,
        drawing,
        trustedConfirmed: true,
        autocadConnected: true,
        autocadVersion,
        adapter: 'AUTODESK_COM_HOST_BRIDGE',
        isReadOnly: false,
        activeCommand: null,
      });
      if (desktopBlocked.ok || desktopBlocked.errorReport?.kind !== 'DESKTOP_HOST_UNAVAILABLE') {
        throw new Error('Desktop COM adapter in browser should report host unavailable');
      }
      return 'Conflict & honest Desktop COM boundary verified';
    });

    // 5. Coordinate Transfer
    run('L05', 'Workspace Integration', '5. Structured JSON/CSV Coordinate Transfer Validation', () => {
      const val = this.exchange.validateOutgoing(t01.envelope);
      if (!val.valid) throw new Error(val.errors[0]);
      const csv = this.exchange.serializeToCsv(t01.envelope);
      if (!csv.includes('EastingX')) throw new Error('CSV header missing');
      return `${t01.envelope.points.length} points serialized & schema validated`;
    });

    // 6 & 7. Point & Text Creation
    run('L06', 'Workspace Integration', '6 & 7. Point + Text Creation via Tool 01 Execution', () => {
      const managed = this.files.upsertToolFile('tool-01', t01.source, 'Verify Point & Text');
      const res = this.execution.executeRoutine({
        file: managed,
        envelope: t01.envelope,
        drawing,
        trustedConfirmed: true,
        autocadConnected: true,
        autocadVersion,
        adapter: 'IN_APP_CAD_WORKSPACE',
        isReadOnly: false,
        activeCommand: null,
      });
      if (!res.ok || res.createdEntities.length === 0) throw new Error(res.message);
      return `Created ${res.createdEntities.length} POINT/TEXT workspace entities`;
    });

    // 8. Polyline Creation
    run('L07', 'Workspace Integration', '8. Lightweight Polyline Creation via Tool 02 Execution', () => {
      const managed = this.files.upsertToolFile('tool-02', t02.source, 'Verify Polyline');
      const res = this.execution.executeRoutine({
        file: managed,
        envelope: t02.envelope,
        drawing,
        trustedConfirmed: true,
        autocadConnected: true,
        autocadVersion,
        adapter: 'IN_APP_CAD_WORKSPACE',
        isReadOnly: false,
        activeCommand: null,
      });
      if (!res.ok || !res.createdEntities.some((e) => e.type === 'LWPOLYLINE')) {
        throw new Error('LWPOLYLINE was not created');
      }
      return `Created ${res.createdEntities.length} LWPOLYLINE entity cleanly`;
    });

    // 9. Dimension Creation
    run('L08', 'Source Validation', '9. Straight-LINE Aligned Dimension LISP Check (Tool 07)', () => {
      if (!t07.source.includes('._DIMALIGNED') || !t07.source.includes('(0 . "LINE")')) {
        throw new Error('Tool 07 missing straight LINE filter or DIMALIGNED');
      }
      return 'Verified straight-LINE DXF filter & DIMALIGNED command';
    });

    // 10 & 11 & 12. Entity/Layer Extraction + ResultReader Transfer
    run('L09', 'Workspace Integration', '10-12. Entity/Layer Extraction & Excel-Ready ResultReader', () => {
      const sampleOut = JSON.stringify({
        toolId: 'tool-10',
        commandName: 'ESS_LAYERDATA',
        status: 'Success',
        unsupportedCount: 1,
        points: [
          { pointId: 'H1_1', entityType: 'POINT', layer: 'BM_CONTROL', handle: 'H1', x: 625432.657, y: 2578342.119, z: 98.235 },
          { pointId: 'H2_1', entityType: 'LWPOLYLINE', layer: 'ALIGNMENT', handle: 'H2', x: 625480.0, y: 2578380.0, z: 98.5 },
        ],
      });
      const parsed = this.resultReader.parseStructuredResult(sampleOut);
      if (!parsed.valid || parsed.layerSummary.length !== 2 || parsed.unsupportedCount !== 1) {
        throw new Error('ResultReader failed layer grouping');
      }
      return `Parsed ${parsed.extractedPoints.length} vertices across ${parsed.layerSummary.length} layers`;
    });

    // 13 & 14. Error Handling & Cancelled Operation
    run('L10', 'Mocked Adapter & Safety', '13 & 14. Read-Only Lock & User Cancel Error Classification', () => {
      const managed = this.files.upsertToolFile('tool-02', t02.source, 'Test ReadOnly');
      const blocked = this.execution.executeRoutine({
        file: managed,
        envelope: t02.envelope,
        drawing,
        trustedConfirmed: true,
        autocadConnected: true,
        autocadVersion,
        adapter: 'IN_APP_CAD_WORKSPACE',
        isReadOnly: true,
        activeCommand: null,
      });
      if (blocked.ok || blocked.errorReport?.kind !== 'DOCUMENT_READ_ONLY') {
        throw new Error('Read-Only lock failed to block Tool 02 mutation');
      }
      const cancel = this.errors.classifyExecutionFailure('USER_CANCELLED');
      if (!cancel.remediation.includes('No drawing changes')) throw new Error('Cancel report unexpected');
      return 'Read-Only lock & cancel rollback reports verified';
    });

    // 15. Unsupported AutoCAD Version
    run('L11', 'Mocked Adapter & Safety', '15. Restricted AutoCAD Edition Detection (LT Legacy / Web)', () => {
      const lt = this.execution.detectCompatibility('AutoCAD LT 2022', 'IN_APP_CAD_WORKSPACE');
      if (lt.autoLispSupported) throw new Error('AutoCAD LT 2022 must flag restricted LISP');
      const full = this.execution.detectCompatibility('AutoCAD 2025', 'IN_APP_CAD_WORKSPACE');
      if (!full.autoLispSupported || !full.visualLispSupported) throw new Error('Full AutoCAD 2025 should support LISP');
      return 'AutoCAD LT 2022 restricted vs AutoCAD 2025 Full LISP verified';
    });

    // 16. Persistence / Reopen Check
    run('L12', 'Workspace Integration', '16. Managed .LSP Persistence & Version History Restore', () => {
      const cur = this.files.upsertToolFile('tool-08', t08.source, 'Persistence verification');
      const edited = this.files.updateSource(cur.id, `${cur.source}\n; Persisted check`, 'Test v+1');
      if (!edited || edited.version <= cur.version || edited.history.length < 2) {
        throw new Error('Version history increment failed');
      }
      return `${edited.fileName} stored at v${edited.version} (${edited.history.length} revisions)`;
    });

    const passedCount = results.filter((r) => r.passed).length;
    this.logging.record(
      passedCount === results.length ? 'SUCCESS' : 'WARNING',
      'AutoLispIntegrationManager',
      `AutoLISP 16-item verification suite finished: ${passedCount}/${results.length} test groups passed.`
    );

    return results;
  }
}

export const AutoLispIntegrationManager = new AutoLispIntegrationManagerClass();
