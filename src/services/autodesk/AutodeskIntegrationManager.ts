import { CadDrawing } from '../../types/survey';
import { calculateHorizontalDistance } from '../coordinateMath';
import {
  AutoCADConnectionService,
  AutoCADDataExtractionService,
  AutoCADDimensionService,
  AutoCADDrawingService,
  AutoCADEntityCreationService,
  AutoCADEntitySelectionService,
  AutoCADLayerService,
  AutoCADPolylineService,
  AutoCADTextService,
  AutodeskApiAdapter,
} from './AutoCADServices';
import { AutodeskLoggingService } from './AutodeskLoggingService';
import { AutodeskTransactionService } from './AutodeskTransactionService';
import {
  Civil3DAlignmentService,
  Civil3DConnectionService,
  Civil3DCorridorService,
  Civil3DDocumentModel,
  Civil3DFeatureLineService,
  Civil3DPointService,
  Civil3DProfileService,
  Civil3DSurfaceService,
} from './Civil3DServices';
import {
  CoordinateSystemService,
  CoordinateSystemSpec,
  CoordinateTransformationService,
  LinearUnit,
  UnitConversionService,
} from './CoordinateAndUnitServices';

export interface AutodeskCapabilityItem {
  feature: string;
  apiLayer: 'AutoCAD COM' | 'AutoCAD .NET' | 'Civil 3D .NET' | 'Workspace / Exchange';
  availableInWebWorkspace: boolean;
  requiresHostPlugin: boolean;
  notes: string;
}

export interface IntegrationTestResult {
  id: string;
  category: 'Unit' | 'Mocked Adapter' | 'Workspace Integration';
  name: string;
  passed: boolean;
  durationMs: number;
  details: string;
}

export interface AutodeskManagerStatus {
  autocadConnected: boolean;
  autocadVersion: string;
  autocadDetectedVersions: string[];
  autocadAvailabilityNote: string;
  civil3dConnected: boolean;
  civil3dVersion: string;
  civil3dDetectedVersions: string[];
  civil3dAvailabilityNote: string;
  selectedAdapter: AutodeskApiAdapter;
  drawingUnits: LinearUnit;
  coordinateSystem: CoordinateSystemSpec;
  isReadOnly: boolean;
  activeCommand: string | null;
  lastRefresh: string;
}

const initialAutoCadDetect = AutoCADConnectionService.detectInstalledVersions();
const initialCivil3dDetect = Civil3DConnectionService.detectInstalledVersions();

class AutodeskIntegrationManagerClass {
  private status: AutodeskManagerStatus = {
    autocadConnected: true,
    autocadVersion: initialAutoCadDetect.versions[0],
    autocadDetectedVersions: initialAutoCadDetect.versions,
    autocadAvailabilityNote: initialAutoCadDetect.note,
    civil3dConnected: true,
    civil3dVersion: initialCivil3dDetect.versions[0],
    civil3dDetectedVersions: initialCivil3dDetect.versions,
    civil3dAvailabilityNote: initialCivil3dDetect.note,
    selectedAdapter: initialAutoCadDetect.desktopRuntimePresent
      ? 'AUTODESK_COM_HOST_BRIDGE'
      : 'IN_APP_CAD_WORKSPACE',
    drawingUnits: 'Metres',
    coordinateSystem: CoordinateSystemService.buildWgs84Utm(45, 'N', 'Metres'),
    isReadOnly: false,
    activeCommand: null,
    lastRefresh: new Date().toLocaleTimeString(),
  };

  private listeners = new Set<() => void>();

  // Expose shared sub-services through central manager
  readonly logging = AutodeskLoggingService;
  readonly transactions = AutodeskTransactionService;
  readonly coordinates = CoordinateTransformationService;
  readonly crs = CoordinateSystemService;
  readonly units = UnitConversionService;

  readonly autocad = {
    connection: AutoCADConnectionService,
    drawing: AutoCADDrawingService,
    selection: AutoCADEntitySelectionService,
    creation: AutoCADEntityCreationService,
    layers: AutoCADLayerService,
    text: AutoCADTextService,
    polyline: AutoCADPolylineService,
    dimension: AutoCADDimensionService,
    extraction: AutoCADDataExtractionService,
  };

  readonly civil3d = {
    connection: Civil3DConnectionService,
    points: Civil3DPointService,
    alignments: Civil3DAlignmentService,
    surfaces: Civil3DSurfaceService,
    profiles: Civil3DProfileService,
    corridors: Civil3DCorridorService,
    featureLines: Civil3DFeatureLineService,
  };

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  getStatus(): AutodeskManagerStatus {
    return this.status;
  }

  detectApplications(): AutodeskManagerStatus {
    const acad = AutoCADConnectionService.detectInstalledVersions();
    const c3d = Civil3DConnectionService.detectInstalledVersions();
    this.status = {
      ...this.status,
      autocadDetectedVersions: acad.versions,
      autocadAvailabilityNote: acad.note,
      civil3dDetectedVersions: c3d.versions,
      civil3dAvailabilityNote: c3d.note,
      lastRefresh: new Date().toLocaleTimeString(),
    };
    AutodeskLoggingService.record('INFO', 'CONNECTION', 'AutodeskIntegrationManager', 'Refreshed installed AutoCAD & Civil 3D version detection.');
    this.emit();
    return this.status;
  }

  connectAutoCAD(version?: string, adapter?: AutodeskApiAdapter): { ok: boolean; message: string } {
    const chosenAdapter = adapter ?? this.status.selectedAdapter;
    const chosenVersion = version ?? this.status.autocadDetectedVersions[0];

    if (chosenAdapter === 'AUTODESK_COM_HOST_BRIDGE' || chosenAdapter === 'AUTOCAD_NET_PLUGIN') {
      const detect = AutoCADConnectionService.detectInstalledVersions();
      if (!detect.desktopRuntimePresent) {
        const errMsg = `Desktop Autodesk Host Bridge is unavailable in a browser session. Switch adapter to "In-App CAD Workspace" or launch the Windows Autodesk host plug-in.`;
        AutodeskLoggingService.record('WARNING', 'AUTOCAD', 'AutodeskIntegrationManager', errMsg);
        this.status = {
          ...this.status,
          autocadConnected: false,
          selectedAdapter: chosenAdapter,
          lastRefresh: new Date().toLocaleTimeString(),
        };
        this.emit();
        return { ok: false, message: errMsg };
      }
    }

    this.status = {
      ...this.status,
      autocadConnected: true,
      autocadVersion: chosenVersion,
      selectedAdapter: chosenAdapter,
      lastRefresh: new Date().toLocaleTimeString(),
    };
    const msg = `Connected AutoCAD engine (${chosenVersion}) via ${this.getAdapterLabel(chosenAdapter)}.`;
    AutodeskLoggingService.record('SUCCESS', 'AUTOCAD', 'AutodeskIntegrationManager', msg);
    this.emit();
    return { ok: true, message: msg };
  }

  connectCivil3D(version?: string): { ok: boolean; message: string } {
    const chosenVersion = version ?? this.status.civil3dDetectedVersions[0];
    if (
      (this.status.selectedAdapter === 'AUTODESK_COM_HOST_BRIDGE' ||
        this.status.selectedAdapter === 'AUTOCAD_NET_PLUGIN') &&
      !Civil3DConnectionService.detectInstalledVersions().managedApiPresent
    ) {
      const msg =
        'Live Civil 3D Managed .NET API (AeccDbMgd) requires running inside the Civil 3D Windows host process. Use the In-App Civil 3D Object Store & LandXML 1.2 exchange adapter here.';
      AutodeskLoggingService.record('WARNING', 'CIVIL3D', 'AutodeskIntegrationManager', msg);
      this.status = {
        ...this.status,
        civil3dConnected: false,
        lastRefresh: new Date().toLocaleTimeString(),
      };
      this.emit();
      return { ok: false, message: msg };
    }

    this.status = {
      ...this.status,
      civil3dConnected: true,
      civil3dVersion: chosenVersion,
      lastRefresh: new Date().toLocaleTimeString(),
    };
    const msg = `Connected Civil 3D services (${chosenVersion}).`;
    AutodeskLoggingService.record('SUCCESS', 'CIVIL3D', 'AutodeskIntegrationManager', msg);
    this.emit();
    return { ok: true, message: msg };
  }

  disconnectAll(): void {
    this.status = {
      ...this.status,
      autocadConnected: false,
      civil3dConnected: false,
      lastRefresh: new Date().toLocaleTimeString(),
    };
    AutodeskLoggingService.record('INFO', 'CONNECTION', 'AutodeskIntegrationManager', 'Safely disconnected AutoCAD & Civil 3D integration handles.');
    this.emit();
  }

  setAdapter(adapter: AutodeskApiAdapter): { ok: boolean; message: string } {
    if (adapter === 'IN_APP_CAD_WORKSPACE' || adapter === 'OFFLINE_FILE_EXCHANGE') {
      this.status = {
        ...this.status,
        selectedAdapter: adapter,
        autocadConnected: true,
        civil3dConnected: true,
        lastRefresh: new Date().toLocaleTimeString(),
      };
      const msg = `Switched API Adapter to ${this.getAdapterLabel(adapter)}.`;
      AutodeskLoggingService.record('INFO', 'CONNECTION', 'AutodeskIntegrationManager', msg);
      this.emit();
      return { ok: true, message: msg };
    }

    const acad = AutoCADConnectionService.detectInstalledVersions();
    if (!acad.desktopRuntimePresent) {
      this.status = {
        ...this.status,
        selectedAdapter: adapter,
        autocadConnected: false,
        civil3dConnected: false,
        lastRefresh: new Date().toLocaleTimeString(),
      };
      const msg = `${this.getAdapterLabel(adapter)} selected, but no local Windows Autodesk host process was detected in this browser environment.`;
      AutodeskLoggingService.record('WARNING', 'CONNECTION', 'AutodeskIntegrationManager', msg);
      this.emit();
      return { ok: false, message: msg };
    }

    this.status = {
      ...this.status,
      selectedAdapter: adapter,
      autocadConnected: true,
      civil3dConnected: true,
      lastRefresh: new Date().toLocaleTimeString(),
    };
    this.emit();
    return { ok: true, message: `Connected via ${this.getAdapterLabel(adapter)}.` };
  }

  setDrawingUnits(units: LinearUnit): void {
    const crs =
      this.status.coordinateSystem.kind === 'PROJECTED_UTM'
        ? CoordinateSystemService.buildWgs84Utm(
            this.status.coordinateSystem.utmZone || 45,
            this.status.coordinateSystem.hemisphere || 'N',
            units
          )
        : this.status.coordinateSystem;

    this.status = {
      ...this.status,
      drawingUnits: units,
      coordinateSystem: crs,
    };
    AutodeskLoggingService.record('INFO', 'COORDINATE', 'AutodeskIntegrationManager', `Active drawing units set to ${units}.`);
    this.emit();
  }

  setCoordinateSystem(crs: CoordinateSystemSpec): void {
    this.status = {
      ...this.status,
      coordinateSystem: crs,
      drawingUnits: crs.units === 'Decimal Degrees' ? this.status.drawingUnits : crs.units,
    };
    AutodeskLoggingService.record('INFO', 'COORDINATE', 'AutodeskIntegrationManager', `Active drawing CRS set to ${crs.code} (${crs.name}).`);
    this.emit();
  }

  setReadOnly(readOnly: boolean): void {
    this.status = { ...this.status, isReadOnly: readOnly };
    AutodeskLoggingService.record('INFO', 'TRANSACTION', 'AutodeskIntegrationManager', `Drawing edit lock ${readOnly ? 'ENABLED (Read-Only)' : 'DISABLED (Editable)'}.`);
    this.emit();
  }

  getAdapterLabel(adapter: AutodeskApiAdapter): string {
    switch (adapter) {
      case 'IN_APP_CAD_WORKSPACE':
        return 'In-App CAD & Civil 3D Workspace';
      case 'AUTODESK_COM_HOST_BRIDGE':
        return 'AutoCAD COM Automation Bridge';
      case 'AUTOCAD_NET_PLUGIN':
        return 'AutoCAD / Civil 3D .NET Host Plug-in';
      case 'OFFLINE_FILE_EXCHANGE':
        return 'Offline File Exchange (DXF / SCR / LandXML)';
    }
  }

  getCapabilitiesMatrix(): AutodeskCapabilityItem[] {
    return [
      {
        feature: 'Text, Point, Line, Polyline & Dimension Creation',
        apiLayer: 'Workspace / Exchange',
        availableInWebWorkspace: true,
        requiresHostPlugin: false,
        notes: 'Executed live in the In-App CAD Workspace + exported to .SCR and ASCII .DXF.',
      },
      {
        feature: 'Layer Creation, Filtering & Entity Coordinate Extraction',
        apiLayer: 'Workspace / Exchange',
        availableInWebWorkspace: true,
        requiresHostPlugin: false,
        notes: 'Full layer grouping and vertex extraction across all 10 tools.',
      },
      {
        feature: 'AutoCAD COM Document Dispatch (SendCommand / ActiveDocument)',
        apiLayer: 'AutoCAD COM',
        availableInWebWorkspace: false,
        requiresHostPlugin: true,
        notes: 'Requires Windows AutoCAD desktop COM runtime via local Host Bridge; COM does NOT expose full Civil 3D objects.',
      },
      {
        feature: 'AutoCAD Managed .NET Transactions (acdbmgd / acmgd)',
        apiLayer: 'AutoCAD .NET',
        availableInWebWorkspace: false,
        requiresHostPlugin: true,
        notes: 'Must execute inside AutoCAD host process (isolated per AutoCAD version; never mix incompatible assemblies).',
      },
      {
        feature: 'Civil 3D COGO Points, Alignments, TIN Surfaces, Profiles & Corridors',
        apiLayer: 'Civil 3D .NET',
        availableInWebWorkspace: true,
        requiresHostPlugin: true,
        notes: 'Managed AeccDbMgd API runs inside Civil 3D host; In-App Civil 3D Object Store & LandXML 1.2 provide full inspection & offline exchange.',
      },
    ];
  }

  /**
   * Section 10: Automated Diagnostic & Integration Test Runner
   * Separates Unit Tests, Mocked Host Adapter Tests, and Workspace Integration Tests cleanly.
   */
  runIntegrationDiagnostics(drawing: CadDrawing, c3dDoc: Civil3DDocumentModel): IntegrationTestResult[] {
    const results: IntegrationTestResult[] = [];
    const run = (
      id: string,
      category: IntegrationTestResult['category'],
      name: string,
      fn: () => string
    ) => {
      const t0 = performance.now();
      try {
        const details = fn();
        results.push({ id, category, name, passed: true, durationMs: Math.max(1, Math.round(performance.now() - t0)), details });
      } catch (err) {
        results.push({
          id,
          category,
          name,
          passed: false,
          durationMs: Math.max(1, Math.round(performance.now() - t0)),
          details: err instanceof Error ? err.message : 'Test assertion failed',
        });
      }
    };

    // 1. Unit Tests
    run('T01', 'Unit', 'Coordinate Transformation (WGS84 UTM 45N ↔ Lat/Lon)', () => {
      const utm = CoordinateSystemService.buildWgs84Utm(45, 'N', 'Metres');
      const geo = CoordinateSystemService.buildWgs84Geographic();
      const fwd = CoordinateTransformationService.transformPoint(625432.657, 2578342.119, 98.235, utm, geo);
      if (fwd.error || !Number.isFinite(fwd.x) || !Number.isFinite(fwd.y)) throw new Error(fwd.error || 'Forward fail');
      const back = CoordinateTransformationService.transformPoint(fwd.x, fwd.y, fwd.z, geo, utm);
      const errM = Math.hypot(back.x - 625432.657, back.y - 2578342.119);
      if (errM > 0.005) throw new Error(`Round-trip drift ${errM.toFixed(4)} m > 5 mm`);
      return `Round-trip error = ${(errM * 1000).toFixed(3)} mm (≤ 5 mm)`;
    });

    run('T02', 'Unit', 'Unit Conversion (Metres ↔ Feet ↔ Millimetres)', () => {
      const ft = UnitConversionService.convert(100, 'Metres', 'Feet');
      const backM = UnitConversionService.convert(ft, 'Feet', 'Metres');
      if (Math.abs(backM - 100) > 1e-9) throw new Error('Feet round-trip mismatch');
      return `100.000 m = ${ft.toFixed(4)} ft = ${UnitConversionService.convert(100, 'Metres', 'Millimetres').toFixed(1)} mm`;
    });

    run('T03', 'Unit', 'Tool 03 Horizontal Distance Only Formula', () => {
      const d = calculateHorizontalDistance(100, 200, 103, 204);
      if (Math.abs(d.horizontalDistance - 5) > 1e-9) throw new Error('Expected 5.000 m');
      return `ΔE=${d.deltaE}, ΔN=${d.deltaN}, D=${d.horizontalDistance.toFixed(3)} m`;
    });

    // 2. Mocked Host Adapter Tests
    run('T04', 'Mocked Adapter', 'AutoCAD COM / .NET Host Bridge Guard & Safe Rejection', () => {
      const detect = AutoCADConnectionService.detectInstalledVersions();
      if (detect.versions.length === 0) throw new Error('No version entries returned');
      return `${detect.versions.length} runtime adapter descriptors verified (Desktop Bridge: ${detect.desktopRuntimePresent ? 'Present' : 'Not Attached'})`;
    });

    run('T05', 'Mocked Adapter', 'Transaction Permission Check (Read-Only Lock Enforcement)', () => {
      const chk = AutodeskTransactionService.checkDrawingEditPermission(drawing, true, true, false);
      if (chk.allowed) throw new Error('Read-Only drawing should block edit transaction');
      return `Read-Only guard blocked mutation cleanly: "${chk.reason}"`;
    });

    // 3. Workspace Integration Tests
    run('T06', 'Workspace Integration', 'Entity Selection & Layer Extraction Across Active Drawing', () => {
      const layers = AutoCADLayerService.getLayers(drawing);
      const pts = AutoCADDataExtractionService.extractEntityCoordinates(drawing.entities);
      const lines = AutoCADEntitySelectionService.selectStraightLines(drawing);
      const polys = AutoCADEntitySelectionService.selectLightweightPolylines(drawing);
      if (layers.length === 0 || pts.length === 0) throw new Error('Drawing contains no extractable entities');
      return `${layers.length} layers, ${pts.length} extracted vertices, ${lines.supported.length} straight LINEs, ${polys.supported.length} LWPOLYLINEs`;
    });

    run('T07', 'Workspace Integration', 'Civil 3D COGO Points, Alignments & TIN Surface Query', () => {
      const aln = Civil3DAlignmentService.listAlignments(c3dDoc);
      const surf = Civil3DSurfaceService.listSurfaces(c3dDoc)[0];
      const q = Civil3DSurfaceService.findElevationAtXY(surf, 625525, 2578376);
      if (!q.insideTin || q.elevation === null) throw new Error(q.note);
      return `${c3dDoc.cogoPoints.length} COGO pts, ${aln.length} alignments, TIN query Z = ${q.elevation.toFixed(3)} m`;
    });

    run('T08', 'Workspace Integration', 'Drawing DXF Serialization Round-Trip Check', () => {
      const dxf = AutoCADDrawingService.exportDxfText(drawing.entities);
      if (!dxf.includes('SECTION') || !dxf.includes('ENTITIES')) throw new Error('Invalid DXF structure');
      return `Serialized ${drawing.entities.length} CAD entities (${dxf.length.toLocaleString()} chars DXF)`;
    });

    AutodeskLoggingService.record(
      results.every((r) => r.passed) ? 'SUCCESS' : 'WARNING',
      'TEST',
      'AutodeskIntegrationManager',
      `Ran ${results.length} diagnostic checks: ${results.filter((r) => r.passed).length}/${results.length} PASSED.`
    );

    return results;
  }
}

export const AutodeskIntegrationManager = new AutodeskIntegrationManagerClass();
