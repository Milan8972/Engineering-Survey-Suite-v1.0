export type ToolId =
  | 'tool-01'
  | 'tool-02'
  | 'tool-03'
  | 'tool-04'
  | 'tool-05'
  | 'tool-06'
  | 'tool-07'
  | 'tool-08'
  | 'tool-09'
  | 'tool-10'
  | 'tool-11'
  | 'tool-12'
  | 'tool-13';

export type AppRoute =
  | 'dashboard'
  | 'bulk-processing'
  | 'autodesk-status'
  | 'autolisp-manager'
  | 'excel-workspace'
  | 'import-export'
  | 'build-status'
  | 'all-tools'
  | 'favorites'
  | 'recent'
  | 'reports'
  | 'settings'
  | ToolId;

export type CadColorName =
  | 'Yellow'
  | 'Red'
  | 'Cyan'
  | 'Green'
  | 'White'
  | 'Magenta'
  | 'Blue'
  | 'Orange';

export const CAD_COLOR_MAP: Record<CadColorName, { hex: string; aci: number }> = {
  Yellow: { hex: '#facc15', aci: 2 },
  Red: { hex: '#ef4444', aci: 1 },
  Cyan: { hex: '#22d3ee', aci: 4 },
  Green: { hex: '#22c55e', aci: 3 },
  White: { hex: '#f8fafc', aci: 7 },
  Magenta: { hex: '#e879f9', aci: 6 },
  Blue: { hex: '#3b82f6', aci: 5 },
  Orange: { hex: '#fb923c', aci: 30 },
};

export interface ToolDefinition {
  id: ToolId;
  number: string; // '01' .. '13'
  name: string;
  shortName: string;
  subtitle: string;
  cardDescription: string;
  category: 'AutoCAD' | 'Survey' | 'GIS' | 'Excel' | 'Project';
  badgeBg: string;
  buttonGradient: string;
  helpSummary: string;
  helpSteps: string[];
  limitations?: string;
}

export interface Point2D {
  x: number; // Easting
  y: number; // Northing
}

export interface Point3D extends Point2D {
  z?: number; // Elevation / RL
}

export type CadEntityType = 'POINT' | 'LINE' | 'LWPOLYLINE' | 'TEXT' | 'CIRCLE' | 'SPLINE';

export interface CadVertex {
  x: number;
  y: number;
  z?: number;
}

export interface CadEntity {
  id: string;
  handle: string;
  type: CadEntityType;
  layer: string;
  color: CadColorName;
  batchId?: string;
  // POINT / TEXT / CIRCLE
  x?: number;
  y?: number;
  z?: number;
  text?: string;
  textHeight?: number;
  rotation?: number;
  radius?: number;
  // LINE
  x1?: number;
  y1?: number;
  z1?: number;
  x2?: number;
  y2?: number;
  z2?: number;
  // LWPOLYLINE / SPLINE
  vertices?: CadVertex[];
  closed?: boolean;
  is3D?: boolean;
  name?: string;
}

export interface CadDrawing {
  fileName: string;
  lastModified: string;
  source: 'Sample Drawing' | 'Imported DXF' | 'Created in Suite';
  entities: CadEntity[];
}

export interface GeneratedReport {
  id: string;
  timestamp: string;
  toolId: ToolId | 'suite';
  toolName: string;
  title: string;
  summary: string;
  recordCount: number;
  status: 'Success' | 'Warning' | 'Error';
  details: string[];
  outputFile?: string;
}

export interface SuiteSettings {
  defaultPrecision: number;
  defaultUtmZone: number;
  defaultHemisphere: 'N' | 'S';
  defaultLayerPrefix: string;
  defaultTextHeight: number;
  defaultTextStyle: string;
  confirmDestructiveActions: boolean;
  autoSaveReports: boolean;
  unitLabel: 'm';
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message: string;
}

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => void;
}
