import JSZip from 'jszip';
import { triggerFileDownload } from './excelService';

export type ProjectStatus = 'Active' | 'Completed' | 'Archived';

export type ProjectFileExtension =
  | 'DWG'
  | 'DXF'
  | 'XLSX'
  | 'XLS'
  | 'CSV'
  | 'TXT'
  | 'PDF'
  | 'KML'
  | 'KMZ'
  | 'LandXML'
  | 'SHP'
  | 'GeoJSON'
  | 'GeoPackage'
  | 'JSON';

export const SUPPORTED_PROJECT_EXTENSIONS: ProjectFileExtension[] = [
  'DWG',
  'DXF',
  'XLSX',
  'XLS',
  'CSV',
  'TXT',
  'PDF',
  'KML',
  'KMZ',
  'LandXML',
  'SHP',
  'GeoJSON',
  'GeoPackage',
  'JSON',
];

export interface ProjectFileHistoryEntry {
  timestamp: string;
  action: 'Added' | 'Imported' | 'Versioned' | 'Tool Output' | 'Verified Missing' | 'Restored Reference';
  version: number;
  note: string;
}

export interface ProjectFileEntry {
  id: string;
  fileName: string;
  extension: ProjectFileExtension;
  folderPath: string;
  sizeBytes: number;
  modifiedAt: string;
  version: number;
  isMissing: boolean;
  sourceTool?: string;
  checksum?: string;
  notes?: string;
  textContent?: string;
  history: ProjectFileHistoryEntry[];
}

export interface ProjectCadAttachment {
  id: string;
  drawingName: string;
  filePath: string;
  application: 'AutoCAD' | 'Civil 3D';
  detectedVersion: string;
  drawingUnits: string;
  coordinateSystem: string;
  epsgCode: string;
  attachedAt: string;
  isMissingReference: boolean;
  isActiveWorkspace: boolean;
  notes?: string;
}

export interface EngineeringProject {
  id: string;
  // General Information
  projectName: string;
  projectId: string;
  client: string;
  contractor: string;
  consultant: string;
  projectManager: string;
  surveyEngineer: string;
  location: string;
  state: string;
  district: string;
  country: string;

  // Road & Highway Information
  roadName: string;
  highwayNumber: string;
  projectType: string;
  packageNumber: string;
  startingChainage: string;
  endingChainage: string;
  projectLengthKm: number;
  projectDescription: string;

  // Survey Settings
  crs: string;
  epsgCode: string;
  datum: string;
  projection: string;
  utmZone: number;
  hemisphere: 'N' | 'S';
  linearUnits: 'Meters (m)' | 'Millimeters (mm)' | 'Feet (ft)';
  elevationUnits: 'Meters (m)' | 'Feet (ft)';
  coordinatePrecision: number;
  verticalDatum: string;

  // Project Dates & Status
  startDate: string;
  expectedCompletionDate: string;
  actualCompletionDate: string;
  status: ProjectStatus;
  createdAt: string;
  lastModifiedAt: string;

  // Folder Hierarchy & Assets
  rootFolderPath: string;
  folders: string[];
  files: ProjectFileEntry[];
  cadAttachments: ProjectCadAttachment[];
}

export const DEFAULT_PROJECT_FOLDERS: string[] = [
  '01_Input',
  '01_Input/DWG',
  '01_Input/DXF',
  '01_Input/Excel',
  '01_Input/CSV',
  '01_Input/LandXML',
  '01_Input/Other',
  '02_Working',
  '02_Working/AutoCAD',
  '02_Working/Civil3D',
  '02_Working/Survey',
  '02_Working/Coordinates',
  '02_Working/Calculations',
  '03_Output',
  '03_Output/DWG',
  '03_Output/DXF',
  '03_Output/Excel',
  '03_Output/CSV',
  '03_Output/KML_KMZ',
  '03_Output/LandXML',
  '04_Reports',
  '04_Reports/Survey',
  '04_Reports/Validation',
  '04_Reports/Levelling',
  '04_Reports/Engineering',
  '05_Backup',
];

export function sanitizeFolderName(name: string): string {
  return (name || 'ESS_Project')
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_');
}

export function detectExtensionFromFilename(fileName: string): ProjectFileExtension {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'dwg':
      return 'DWG';
    case 'dxf':
      return 'DXF';
    case 'xlsx':
      return 'XLSX';
    case 'xls':
      return 'XLS';
    case 'csv':
      return 'CSV';
    case 'txt':
      return 'TXT';
    case 'pdf':
      return 'PDF';
    case 'kml':
      return 'KML';
    case 'kmz':
      return 'KMZ';
    case 'xml':
    case 'landxml':
      return 'LandXML';
    case 'shp':
      return 'SHP';
    case 'geojson':
      return 'GeoJSON';
    case 'gpkg':
      return 'GeoPackage';
    case 'json':
      return 'JSON';
    default:
      return 'TXT';
  }
}

export function buildCrsFromUtm(zone: number, hemisphere: 'N' | 'S'): { crs: string; epsgCode: string } {
  const z = Math.min(60, Math.max(1, Math.round(zone)));
  const epsg = hemisphere === 'N' ? 32600 + z : 32700 + z;
  return {
    crs: `WGS84 UTM Zone ${z}${hemisphere}`,
    epsgCode: `EPSG:${epsg}`,
  };
}

export function createInitialProjectsRepository(): EngineeringProject[] {
  const nowIso = new Date().toISOString().slice(0, 10);
  const nowStamp = new Date().toLocaleString();

  const nh16: EngineeringProject = {
    id: 'proj-nh16-2026',
    projectName: 'NH-16 Highway Widening & Bypass Survey',
    projectId: 'ESS-2026-NH16',
    client: 'National Highways Authority Division',
    contractor: 'Apex Infrastructure & EPC Ltd.',
    consultant: 'Meridian Geo-Engineering Consultants',
    projectManager: 'R. K. Sharma, PE',
    surveyEngineer: 'M. Mondal, Sr. Survey Eng.',
    location: 'Kharagpur – Balasore Section',
    state: 'West Bengal / Odisha',
    district: 'Paschim Medinipur',
    country: 'India',
    roadName: 'NH-16 Trunk Corridor',
    highwayNumber: 'NH-16',
    projectType: 'Highway 6-Laning & Flyover',
    packageNumber: 'PKG-IV-02',
    startingChainage: '0+000.000',
    endingChainage: '18+450.000',
    projectLengthKm: 18.45,
    projectDescription:
      'Topographic DGPS & Total Station corridor survey, Auto Level fly levelling benchmark network, Civil 3D alignment & TIN surface modeling, and CAD construction deliverables.',
    crs: 'WGS84 UTM Zone 45N',
    epsgCode: 'EPSG:32645',
    datum: 'WGS 84',
    projection: 'Transverse Mercator (UTM)',
    utmZone: 45,
    hemisphere: 'N',
    linearUnits: 'Meters (m)',
    elevationUnits: 'Meters (m)',
    coordinatePrecision: 3,
    verticalDatum: 'GTS Benchmark / EGM2008 MSL',
    startDate: '2026-01-12',
    expectedCompletionDate: '2026-11-30',
    actualCompletionDate: '',
    status: 'Active',
    createdAt: '2026-01-12 09:15',
    lastModifiedAt: nowStamp,
    rootFolderPath: 'C:/EngineeringSurveySuite/Projects/NH-16_Highway_Widening_&_Bypass_Survey',
    folders: [...DEFAULT_PROJECT_FOLDERS],
    files: [
      {
        id: 'pf-1',
        fileName: 'NH-16_Survey_Corridor.dxf',
        extension: 'DXF',
        folderPath: '01_Input/DXF',
        sizeBytes: 248640,
        modifiedAt: nowStamp,
        version: 2,
        isMissing: false,
        sourceTool: 'Sample Corridor Workspace',
        notes: 'Primary multi-layer road corridor DXF with CENTER, EDGE, DRAIN, CULVERT, and BENCHMARK layers.',
        history: [
          { timestamp: '2026-01-14 10:20', action: 'Added', version: 1, note: 'Initial baseline DXF registered.' },
          { timestamp: nowStamp, action: 'Versioned', version: 2, note: 'Updated CULVERT_STRUCT and BENCHMARK points.' },
        ],
      },
      {
        id: 'pf-2',
        fileName: 'NH16_Control_Benchmarks_UTM45N.xlsx',
        extension: 'XLSX',
        folderPath: '01_Input/Excel',
        sizeBytes: 42180,
        modifiedAt: '2026-02-04 14:05',
        version: 1,
        isMissing: false,
        sourceTool: 'Field Survey Import',
        notes: 'DGPS + Fly Levelling BM control table.',
        history: [{ timestamp: '2026-02-04 14:05', action: 'Imported', version: 1, note: 'Imported primary BM schedule.' }],
      },
      {
        id: 'pf-3',
        fileName: 'NH16_Alignment_Civil3D.xml',
        extension: 'LandXML',
        folderPath: '01_Input/LandXML',
        sizeBytes: 118400,
        modifiedAt: '2026-02-10 16:40',
        version: 1,
        isMissing: false,
        sourceTool: 'Civil 3D',
        notes: 'LandXML 1.2 alignments, COGO points, and Existing Ground TIN surface.',
        history: [{ timestamp: '2026-02-10 16:40', action: 'Added', version: 1, note: 'Attached Civil 3D XML package.' }],
      },
      {
        id: 'pf-4',
        fileName: 'Project.json',
        extension: 'JSON',
        folderPath: 'Root',
        sizeBytes: 6420,
        modifiedAt: nowStamp,
        version: 1,
        isMissing: false,
        notes: 'Project metadata & folder index schema.',
        history: [{ timestamp: nowStamp, action: 'Added', version: 1, note: 'Created Project.json metadata.' }],
      },
    ],
    cadAttachments: [
      {
        id: 'cad-1',
        drawingName: 'NH-16_Survey_Corridor.dxf',
        filePath: '01_Input/DXF/NH-16_Survey_Corridor.dxf',
        application: 'AutoCAD',
        detectedVersion: 'Web CAD Workspace (AutoCAD 2018–2026 DXF/SCR)',
        drawingUnits: 'Meters',
        coordinateSystem: 'WGS84 UTM Zone 45N',
        epsgCode: 'EPSG:32645',
        attachedAt: nowStamp,
        isMissingReference: false,
        isActiveWorkspace: true,
        notes: 'Loaded in active CAD Workspace.',
      },
      {
        id: 'cad-2',
        drawingName: 'NH-16_Civil3D_CorridorModel.dwg',
        filePath: '02_Working/Civil3D/NH-16_Civil3D_CorridorModel.dwg',
        application: 'Civil 3D',
        detectedVersion: 'Civil 3D 2024 Object Model (Web Store / .NET Bridge)',
        drawingUnits: 'Meters',
        coordinateSystem: 'WGS84 UTM Zone 45N',
        epsgCode: 'EPSG:32645',
        attachedAt: nowStamp,
        isMissingReference: false,
        isActiveWorkspace: true,
        notes: 'Contains 5 COGO points, 2 Alignments, 1 TIN Surface (36 triangles), 2 Profiles, 1 Corridor.',
      },
    ],
  };

  const ringRoad: EngineeringProject = {
    id: 'proj-orr-2025',
    projectName: 'Outer Ring Road Interchange Topo Survey',
    projectId: 'ESS-2025-ORR08',
    client: 'State Urban Development Authority',
    contractor: 'Metro Civil Constructors',
    consultant: 'GeoGrid Design Associates',
    projectManager: 'S. Bhattacharya',
    surveyEngineer: 'A. Sen',
    location: 'New Town Sector IV Interchange',
    state: 'West Bengal',
    district: 'North 24 Parganas',
    country: 'India',
    roadName: 'Outer Ring Connector',
    highwayNumber: 'SH-12',
    projectType: 'Grade-Separated Interchange',
    packageNumber: 'PKG-ORR-01',
    startingChainage: '2+100.000',
    endingChainage: '6+850.000',
    projectLengthKm: 4.75,
    projectDescription: 'Completed as-built topographic verification & utility corridor survey.',
    crs: 'WGS84 UTM Zone 45N',
    epsgCode: 'EPSG:32645',
    datum: 'WGS 84',
    projection: 'Transverse Mercator (UTM)',
    utmZone: 45,
    hemisphere: 'N',
    linearUnits: 'Meters (m)',
    elevationUnits: 'Meters (m)',
    coordinatePrecision: 3,
    verticalDatum: 'Municipal Benchmark Datum',
    startDate: '2025-04-01',
    expectedCompletionDate: '2025-12-15',
    actualCompletionDate: '2025-12-10',
    status: 'Completed',
    createdAt: '2025-04-01 08:30',
    lastModifiedAt: '2025-12-10 17:45',
    rootFolderPath: 'C:/EngineeringSurveySuite/Projects/Outer_Ring_Road_Interchange_Topo_Survey',
    folders: [...DEFAULT_PROJECT_FOLDERS],
    files: [
      {
        id: 'pf-orr-1',
        fileName: 'ORR_AsBuilt_Final.xlsx',
        extension: 'XLSX',
        folderPath: '03_Output/Excel',
        sizeBytes: 98400,
        modifiedAt: '2025-12-10 17:30',
        version: 3,
        isMissing: false,
        history: [{ timestamp: '2025-12-10 17:30', action: 'Tool Output', version: 3, note: 'Final verified coordinate export.' }],
      },
    ],
    cadAttachments: [],
  };

  const canalArchive: EngineeringProject = {
    id: 'proj-canal-2024',
    projectName: 'Damodar Canal Embankment Realignment',
    projectId: 'ESS-2024-DCE03',
    client: 'Irrigation & Waterways Directorate',
    contractor: 'Eastern Hydro Works',
    consultant: 'SurveyTech India',
    projectManager: 'P. Chatterjee',
    surveyEngineer: 'M. Mondal',
    location: 'Bardhaman Canal Reach 3',
    state: 'West Bengal',
    district: 'Purba Bardhaman',
    country: 'India',
    roadName: 'Canal Inspection Road',
    highwayNumber: 'MDR-19',
    projectType: 'Embankment & Service Road',
    packageNumber: 'PKG-IRR-03',
    startingChainage: '0+000.000',
    endingChainage: '11+200.000',
    projectLengthKm: 11.2,
    projectDescription: `Archived baseline cross-section and fly levelling survey (archived ${nowIso}).`,
    crs: 'WGS84 UTM Zone 45N',
    epsgCode: 'EPSG:32645',
    datum: 'WGS 84',
    projection: 'Transverse Mercator (UTM)',
    utmZone: 45,
    hemisphere: 'N',
    linearUnits: 'Meters (m)',
    elevationUnits: 'Meters (m)',
    coordinatePrecision: 3,
    verticalDatum: 'GTS MSL',
    startDate: '2024-03-10',
    expectedCompletionDate: '2024-11-20',
    actualCompletionDate: '2024-11-18',
    status: 'Archived',
    createdAt: '2024-03-10 10:00',
    lastModifiedAt: '2024-11-25 11:20',
    rootFolderPath: 'C:/EngineeringSurveySuite/Projects/Damodar_Canal_Embankment_Realignment',
    folders: [...DEFAULT_PROJECT_FOLDERS],
    files: [],
    cadAttachments: [],
  };

  return [nh16, ringRoad, canalArchive];
}

export function validateProjectFields(
  draft: Partial<EngineeringProject>,
  existingProjects: EngineeringProject[],
  ignoreInternalId?: string
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!draft.projectName || !draft.projectName.trim()) {
    errors.push('Project Name is required.');
  }
  const cleanId = (draft.projectId || '').trim();
  if (!cleanId) {
    errors.push('Unique Project ID is required.');
  } else {
    const duplicate = existingProjects.find(
      (p) => p.projectId.trim().toLowerCase() === cleanId.toLowerCase() && p.id !== ignoreInternalId
    );
    if (duplicate) {
      errors.push(`Project ID "${cleanId}" is already assigned to "${duplicate.projectName}".`);
    }
  }
  if (!draft.client || !draft.client.trim()) {
    errors.push('Client name is required.');
  }
  if (!draft.location || !draft.location.trim()) {
    errors.push('Location is required.');
  }
  if (draft.utmZone !== undefined && (draft.utmZone < 1 || draft.utmZone > 60 || !Number.isFinite(draft.utmZone))) {
    errors.push('UTM Zone must be between 1 and 60.');
  }
  if (draft.projectLengthKm !== undefined && (draft.projectLengthKm < 0 || !Number.isFinite(draft.projectLengthKm))) {
    errors.push('Project Length must be 0 or greater.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateProjectJsonPayload(rawJson: string): {
  ok: boolean;
  project?: EngineeringProject;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawJson) as Partial<EngineeringProject>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'JSON root is not a valid project object.' };
    }
    if (!parsed.projectName || typeof parsed.projectName !== 'string') {
      return { ok: false, error: 'Missing required string field: "projectName".' };
    }
    if (!parsed.projectId || typeof parsed.projectId !== 'string') {
      return { ok: false, error: 'Missing required string field: "projectId".' };
    }
    const now = new Date().toLocaleString();
    const utmZone = typeof parsed.utmZone === 'number' && parsed.utmZone >= 1 && parsed.utmZone <= 60 ? parsed.utmZone : 45;
    const hemisphere: 'N' | 'S' = parsed.hemisphere === 'S' ? 'S' : 'N';
    const crsInfo = buildCrsFromUtm(utmZone, hemisphere);

    const normalized: EngineeringProject = {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : `proj-${Date.now()}`,
      projectName: parsed.projectName.trim(),
      projectId: parsed.projectId.trim(),
      client: String(parsed.client || 'Unspecified Client'),
      contractor: String(parsed.contractor || ''),
      consultant: String(parsed.consultant || ''),
      projectManager: String(parsed.projectManager || ''),
      surveyEngineer: String(parsed.surveyEngineer || ''),
      location: String(parsed.location || 'Corridor Site'),
      state: String(parsed.state || ''),
      district: String(parsed.district || ''),
      country: String(parsed.country || ''),
      roadName: String(parsed.roadName || ''),
      highwayNumber: String(parsed.highwayNumber || ''),
      projectType: String(parsed.projectType || 'Highway / Survey'),
      packageNumber: String(parsed.packageNumber || ''),
      startingChainage: String(parsed.startingChainage || '0+000.000'),
      endingChainage: String(parsed.endingChainage || '0+000.000'),
      projectLengthKm: Number(parsed.projectLengthKm) || 0,
      projectDescription: String(parsed.projectDescription || ''),
      crs: String(parsed.crs || crsInfo.crs),
      epsgCode: String(parsed.epsgCode || crsInfo.epsgCode),
      datum: String(parsed.datum || 'WGS 84'),
      projection: String(parsed.projection || 'Transverse Mercator (UTM)'),
      utmZone,
      hemisphere,
      linearUnits: parsed.linearUnits || 'Meters (m)',
      elevationUnits: parsed.elevationUnits || 'Meters (m)',
      coordinatePrecision: Number(parsed.coordinatePrecision) || 3,
      verticalDatum: String(parsed.verticalDatum || 'MSL / EGM2008'),
      startDate: String(parsed.startDate || new Date().toISOString().slice(0, 10)),
      expectedCompletionDate: String(parsed.expectedCompletionDate || ''),
      actualCompletionDate: String(parsed.actualCompletionDate || ''),
      status: parsed.status === 'Completed' || parsed.status === 'Archived' ? parsed.status : 'Active',
      createdAt: String(parsed.createdAt || now),
      lastModifiedAt: now,
      rootFolderPath: String(parsed.rootFolderPath || `C:/EngineeringSurveySuite/Projects/${sanitizeFolderName(parsed.projectName)}`),
      folders: Array.isArray(parsed.folders) && parsed.folders.length > 0 ? parsed.folders : [...DEFAULT_PROJECT_FOLDERS],
      files: Array.isArray(parsed.files) ? parsed.files : [],
      cadAttachments: Array.isArray(parsed.cadAttachments) ? parsed.cadAttachments : [],
    };
    return { ok: true, project: normalized };
  } catch (err) {
    return {
      ok: false,
      error: `Corrupted Project.json syntax: ${err instanceof Error ? err.message : 'Unable to parse JSON'}`,
    };
  }
}

export async function exportProjectStructureZip(project: EngineeringProject): Promise<string> {
  const zip = new JSZip();
  const rootName = sanitizeFolderName(project.projectName);
  const root = zip.folder(rootName)!;

  // Create every folder in project.folders with a .gitkeep / folder readme
  project.folders.forEach((folder) => {
    root.folder(folder);
  });

  // Write Project.json inside root
  root.file('Project.json', JSON.stringify(project, null, 2));

  // Include any text-backed files tracked in the workspace
  project.files.forEach((f) => {
    if (f.fileName === 'Project.json') return;
    if (f.textContent) {
      const targetFolder = f.folderPath === 'Root' ? '' : `${f.folderPath}/`;
      root.file(`${targetFolder}${f.fileName}`, f.textContent);
    }
  });

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const fileName = `${rootName}_ProjectStructure.zip`;
  triggerFileDownload(blob, fileName);
  return fileName;
}

export function exportProjectJsonFile(project: EngineeringProject): string {
  const fileName = `${sanitizeFolderName(project.projectId)}_Project.json`;
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  triggerFileDownload(blob, fileName);
  return fileName;
}
