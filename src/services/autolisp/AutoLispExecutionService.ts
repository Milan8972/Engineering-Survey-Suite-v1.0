import { CadDrawing, CadEntity } from '../../types/survey';
import { AutodeskApiAdapter } from '../autodesk/AutoCADServices';
import { nextCadHandle } from '../cadService';
import { AutoLispCommandManager } from './AutoLispCommandManager';
import { AutoLispExchangeEnvelope } from './AutoLispDataExchangeService';
import { AutoLispErrorHandler, LispErrorReport } from './AutoLispErrorHandler';
import { AutoLispFileManager, ManagedLispFile } from './AutoLispFileManager';
import { AutoLispLoggingService } from './AutoLispLoggingService';
import { AutoLispResultReader, ParsedAutoLispResult } from './AutoLispResultReader';

export interface AutoLispCompatibilityReport {
  autoLispSupported: boolean;
  visualLispSupported: boolean;
  environmentLabel: string;
  supportedVersions: string[];
  restrictedNotes: string[];
  civil3dBoundaryNote: string;
}

export interface AutoLispExecutionOutcome {
  ok: boolean;
  mode: 'METHOD_A_WORKSPACE' | 'METHOD_A_DESKTOP_BLOCKED' | 'METHOD_B_MANUAL';
  message: string;
  errorReport?: LispErrorReport;
  createdEntities: CadEntity[];
  resultJson?: string;
  parsedResult?: ParsedAutoLispResult;
}

export const AutoLispExecutionService = {
  detectCompatibility(
    autocadVersion: string,
    adapter: AutodeskApiAdapter
  ): AutoLispCompatibilityReport {
    const isLtLegacy = /LT/i.test(autocadVersion) && !/2024|2025|2026/i.test(autocadVersion);
    const isWeb = /Web/i.test(autocadVersion);
    const restricted = isLtLegacy || isWeb;

    return {
      autoLispSupported: !restricted,
      visualLispSupported: !restricted && !/LT/i.test(autocadVersion),
      environmentLabel: `${autocadVersion} (${adapter})`,
      supportedVersions: [
        'AutoCAD 2018 – 2026 (Full AutoLISP + Visual LISP COM)',
        'Autodesk Civil 3D 2020 – 2026 (Drawing-level AutoLISP + AeccDbMgd .NET)',
        'AutoCAD LT 2024+ (Partial LISP; limited ActiveX/COM)',
      ],
      restrictedNotes: [
        'AutoCAD LT 2023 and earlier: AutoLISP disabled.',
        'AutoCAD Web / Browser Runtime: No direct desktop APPLOAD host.',
        'TRUSTEDPATHS confirmation required before loading unsigned .LSP files.',
      ],
      civil3dBoundaryNote:
        'Standard AutoLISP supports AutoCAD points, polylines, layers, dimensions, and text inside Civil 3D DWG. Civil 3D COGO Points, Alignments, TIN Surfaces, Profiles & Corridors require the managed Civil 3D .NET API (AeccDbMgd).',
    };
  },

  loadRoutine(params: {
    file: ManagedLispFile;
    trustedConfirmed: boolean;
    autocadConnected: boolean;
    autocadVersion: string;
    adapter: AutodeskApiAdapter;
    activeCommand: string | null;
  }): { ok: boolean; message: string; errorReport?: LispErrorReport } {
    const { file, trustedConfirmed, autocadConnected, autocadVersion, adapter, activeCommand } = params;

    if (!trustedConfirmed) {
      const rep = AutoLispErrorHandler.classifyExecutionFailure('UNTRUSTED_ROUTINE');
      AutoLispLoggingService.record('WARNING', file.fileName, rep.message);
      return { ok: false, message: rep.message, errorReport: rep };
    }

    const syntax = AutoLispErrorHandler.validateSyntax(file.source);
    if (!syntax.valid) {
      const firstErr = syntax.issues.find((i) => i.severity === 'Error');
      const rep = AutoLispErrorHandler.classifyExecutionFailure(
        'SYNTAX_ERROR',
        firstErr?.message,
        firstErr?.line
      );
      AutoLispFileManager.setFileStatuses(file.id, {
        lastError: rep.message,
        executionStatus: 'Blocked / Error',
      });
      AutoLispLoggingService.record('ERROR', file.fileName, rep.message, {
        lineNumber: firstErr?.line,
      });
      return { ok: false, message: rep.message, errorReport: rep };
    }

    const compat = this.detectCompatibility(autocadVersion, adapter);
    if (!compat.autoLispSupported) {
      const rep = AutoLispErrorHandler.classifyExecutionFailure('AUTOCAD_LT_RESTRICTED');
      AutoLispFileManager.setFileStatuses(file.id, {
        lastError: rep.message,
        executionStatus: 'Blocked / Error',
      });
      return { ok: false, message: rep.message, errorReport: rep };
    }

    if (!autocadConnected) {
      const rep = AutoLispErrorHandler.classifyExecutionFailure('AUTOCAD_DISCONNECTED');
      return { ok: false, message: rep.message, errorReport: rep };
    }

    const conflict = AutoLispCommandManager.checkCommandConflict(file.commandName, activeCommand);
    if (conflict.conflict) {
      const rep = AutoLispErrorHandler.classifyExecutionFailure('ACTIVE_COMMAND_CONFLICT', conflict.message);
      return { ok: false, message: rep.message, errorReport: rep };
    }

    AutoLispFileManager.setFileStatuses(file.id, {
      loadStatus: 'Loaded in Workspace',
      lastError: null,
    });
    const msg = `Syntax checked (${syntax.lineCount} lines) & loaded ${file.fileName} (v${file.version}) into active CAD workspace.`;
    AutoLispLoggingService.record('SUCCESS', file.fileName, msg, { commandName: file.commandName });
    return { ok: true, message: msg };
  },

  executeRoutine(params: {
    file: ManagedLispFile;
    envelope: AutoLispExchangeEnvelope;
    drawing: CadDrawing;
    trustedConfirmed: boolean;
    autocadConnected: boolean;
    autocadVersion: string;
    adapter: AutodeskApiAdapter;
    isReadOnly: boolean;
    activeCommand: string | null;
  }): AutoLispExecutionOutcome {
    const {
      file,
      envelope,
      drawing,
      trustedConfirmed,
      autocadConnected,
      autocadVersion,
      adapter,
      isReadOnly,
      activeCommand,
    } = params;

    const loadRes = this.loadRoutine({
      file,
      trustedConfirmed,
      autocadConnected,
      autocadVersion,
      adapter,
      activeCommand,
    });
    if (!loadRes.ok) {
      return {
        ok: false,
        mode: 'METHOD_A_DESKTOP_BLOCKED',
        message: loadRes.message,
        errorReport: loadRes.errorReport,
        createdEntities: [],
      };
    }

    // Check desktop COM/.NET adapter honesty: browser cannot dispatch live desktop AutoCAD.exe COM directly
    if (adapter === 'AUTODESK_COM_HOST_BRIDGE' || adapter === 'AUTOCAD_NET_PLUGIN') {
      const rep = AutoLispErrorHandler.classifyExecutionFailure('DESKTOP_HOST_UNAVAILABLE');
      AutoLispFileManager.setFileStatuses(file.id, {
        executionStatus: 'Awaiting Desktop AutoCAD',
        lastError: rep.message,
      });
      AutoLispLoggingService.record('WARNING', file.fileName, rep.message, {
        commandName: file.commandName,
      });
      return {
        ok: false,
        mode: 'METHOD_A_DESKTOP_BLOCKED',
        message: rep.message,
        errorReport: rep,
        createdEntities: [],
      };
    }

    const spec = file.toolId ? AutoLispCommandManager.getCommandSpec(file.toolId) : null;
    if (isReadOnly && spec && !spec.readOnlySafe) {
      const rep = AutoLispErrorHandler.classifyExecutionFailure('DOCUMENT_READ_ONLY');
      AutoLispFileManager.setFileStatuses(file.id, {
        executionStatus: 'Blocked / Error',
        lastError: rep.message,
      });
      return {
        ok: false,
        mode: 'METHOD_A_WORKSPACE',
        message: rep.message,
        errorReport: rep,
        createdEntities: [],
      };
    }

    // Execute structured exchange against In-App CAD Workspace
    const createdEntities: CadEntity[] = [];
    const layerName = envelope.textSettings?.layer || envelope.layers[0] || 'ESS_AUTOLISP';

    if (file.toolId === 'tool-01' || file.toolId === 'tool-04' || file.toolId === 'tool-05' || file.toolId === 'tool-11' || file.toolId === 'tool-13') {
      envelope.points.forEach((pt, idx) => {
        createdEntities.push({
          id: `lsp-pt-${Date.now()}-${idx}`,
          handle: nextCadHandle(),
          type: 'POINT',
          layer: pt.layer || layerName,
          color: 'Green',
          x: pt.x,
          y: pt.y,
          z: pt.z ?? 0,
        });
        createdEntities.push({
          id: `lsp-txt-${Date.now()}-${idx}`,
          handle: nextCadHandle(),
          type: 'TEXT',
          layer: pt.layer || layerName,
          color: 'Yellow',
          x: pt.x + 1.5,
          y: pt.y + 1.0,
          z: pt.z ?? 0,
          text: pt.label || pt.pointId,
          textHeight: envelope.textSettings?.textHeight || 2.5,
          rotation: envelope.textSettings?.rotationDeg || 0,
        });
      });
    } else if (file.toolId === 'tool-02' || file.toolId === 'tool-06' || file.toolId === 'tool-09') {
      envelope.polylines.forEach((pl, idx) => {
        if (pl.vertices.length >= 2) {
          createdEntities.push({
            id: `lsp-pl-${Date.now()}-${idx}`,
            handle: nextCadHandle(),
            type: 'LWPOLYLINE',
            layer: pl.layer || layerName,
            color: 'Cyan',
            closed: pl.closed,
            vertices: pl.vertices,
            name: pl.name,
          });
        }
      });
    }

    // Produce structured JSON result payload (simulating ESS:ExportData / ResultReader handshake)
    const extracted = drawing.entities
      .filter((e) => e.x !== undefined && e.y !== undefined)
      .slice(0, 25)
      .map((e, i) => ({
        pointId: e.text || e.handle || `DWG_${i + 1}`,
        entityType: e.type,
        layer: e.layer,
        handle: e.handle,
        x: e.x!,
        y: e.y!,
        z: e.z ?? 0,
      }));

    const resultPayload = {
      schemaVersion: '1.0',
      toolId: file.toolId || 'tool-01',
      commandName: file.commandName,
      status: 'Success',
      entityCount: createdEntities.length > 0 ? createdEntities.length : extracted.length,
      unsupportedCount: drawing.entities.filter((e) => e.type === 'SPLINE').length,
      drawingMetadata: {
        drawingName: drawing.fileName,
        units: envelope.drawingSettings.units,
        entityTotal: drawing.entities.length + createdEntities.length,
      },
      points:
        createdEntities.length > 0
          ? envelope.points.map((pt, i) => ({
              pointId: pt.pointId || `LSP_${i + 1}`,
              entityType: 'TEXT',
              layer: pt.layer || layerName,
              handle: createdEntities[i]?.handle || `H${i + 1}`,
              x: pt.x,
              y: pt.y,
              z: pt.z ?? 0,
            }))
          : extracted,
    };

    const resultJson = JSON.stringify(resultPayload, null, 2);
    const parsedResult = AutoLispResultReader.parseStructuredResult(resultJson);

    AutoLispFileManager.setFileStatuses(file.id, {
      loadStatus: 'Loaded in Workspace',
      executionStatus: 'Verified in Workspace',
      lastError: null,
    });

    const msg = `Verified ${file.commandName} in In-App CAD Workspace (${createdEntities.length > 0 ? `${createdEntities.length} entities plotted` : `${extracted.length} entities extracted`}). Desktop AutoCAD execution still requires Method B APPLOAD in Windows AutoCAD.`;
    AutoLispLoggingService.record('SUCCESS', file.fileName, msg, { commandName: file.commandName });

    return {
      ok: true,
      mode: 'METHOD_A_WORKSPACE',
      message: msg,
      createdEntities,
      resultJson,
      parsedResult,
    };
  },
};
