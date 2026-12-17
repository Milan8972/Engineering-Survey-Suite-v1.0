import { ToolId } from '../../types/survey';

export interface AutoLispCommandSpec {
  toolId: ToolId;
  toolNumber: string;
  toolName: string;
  fileName: string;
  primaryCommand: string;
  interactiveCommand: string;
  roleBoundaryNote: string;
  readOnlySafe: boolean;
  civil3dManagedRequired: boolean;
}

export const AUTOLISP_TOOL_COMMANDS: Record<ToolId, AutoLispCommandSpec> = {
  'tool-01': {
    toolId: 'tool-01',
    toolNumber: '01',
    toolName: 'AutoCAD Text Plotter',
    fileName: 'Tool01_TextPlotter.lsp',
    primaryCommand: 'ESS_PLOTTEXT',
    interactiveCommand: 'ESS_PLOTTEXT_SEL',
    roleBoundaryNote: 'Creates TEXT/MTEXT entities with layer, style, rotation, alignment & report.',
    readOnlySafe: false,
    civil3dManagedRequired: false,
  },
  'tool-02': {
    toolId: 'tool-02',
    toolNumber: '02',
    toolName: 'AutoCAD Polyline Creator',
    fileName: 'Tool02_PolylineCreator.lsp',
    primaryCommand: 'ESS_CREATEPLINE',
    interactiveCommand: 'ESS_MULTIPLINE',
    roleBoundaryNote: 'Creates open/closed/multi polylines with layer & elevation validation.',
    readOnlySafe: false,
    civil3dManagedRequired: false,
  },
  'tool-03': {
    toolId: 'tool-03',
    toolNumber: '03',
    toolName: 'Coordinate Distance Calculator',
    fileName: 'Tool03_DistancePicker.lsp',
    primaryCommand: 'ESS_DISTPICK',
    interactiveCommand: 'ESS_DISTANNOTATE',
    roleBoundaryNote: 'Picks 2 AutoCAD points, exports coordinates to Suite (2D horizontal distance only).',
    readOnlySafe: true,
    civil3dManagedRequired: false,
  },
  'tool-04': {
    toolId: 'tool-04',
    toolNumber: '04',
    toolName: 'Coordinate Converter',
    fileName: 'Tool04_CoordConverterIO.lsp',
    primaryCommand: 'ESS_COORDEXTRACT',
    interactiveCommand: 'ESS_COORDIMPORT',
    roleBoundaryNote: 'Extracts/plots points & labels only; geodetic UTM <-> Lat/Long runs strictly in Suite.',
    readOnlySafe: false,
    civil3dManagedRequired: false,
  },
  'tool-05': {
    toolId: 'tool-05',
    toolNumber: '05',
    toolName: 'KML / KMZ Converter',
    fileName: 'Tool05_KmlDraw.lsp',
    primaryCommand: 'ESS_KMLDRAW',
    interactiveCommand: 'ESS_KMLEXTRACT',
    roleBoundaryNote: 'Plots converted points/polylines/polygons in AutoCAD; KML/KMZ parsing stays in Suite.',
    readOnlySafe: false,
    civil3dManagedRequired: false,
  },
  'tool-06': {
    toolId: 'tool-06',
    toolNumber: '06',
    toolName: 'AutoCAD Chainage Generator',
    fileName: 'Tool06_Chainage.lsp',
    primaryCommand: 'ESS_CHAINAGE',
    interactiveCommand: 'ESS_CHAINAGE_PICK',
    roleBoundaryNote: 'Creates perpendicular ticks & rotated chainage labels from validated Suite chainages.',
    readOnlySafe: false,
    civil3dManagedRequired: false,
  },
  'tool-07': {
    toolId: 'tool-07',
    toolNumber: '07',
    toolName: 'Automatic Line Dimensioning',
    fileName: 'Tool07_Dimensioning.lsp',
    primaryCommand: 'ESS_AUTODIM',
    interactiveCommand: 'ESS_AUTODIM_BATCH',
    roleBoundaryNote: 'Selects straight LINE entities only and creates aligned dimensions.',
    readOnlySafe: false,
    civil3dManagedRequired: false,
  },
  'tool-08': {
    toolId: 'tool-08',
    toolNumber: '08',
    toolName: 'Selected Polyline Coordinates to Excel',
    fileName: 'Tool08_PolylineExport.lsp',
    primaryCommand: 'ESS_PLINE2DATA',
    interactiveCommand: 'ESS_PLINE2JSON',
    roleBoundaryNote: 'Extracts LWPOLYLINE vertices, Z, layer, handle & closed flag for Suite Excel export.',
    readOnlySafe: true,
    civil3dManagedRequired: false,
  },
  'tool-09': {
    toolId: 'tool-09',
    toolNumber: '09',
    toolName: 'Custom Line Patterns Along Polyline',
    fileName: 'Tool09_LinePatterns.lsp',
    primaryCommand: 'ESS_LINEPATTERN',
    interactiveCommand: 'ESS_PATTERNPICK',
    roleBoundaryNote: 'Draws Zigzag, Circle/Square markers, GAS/HV text & ticks along polylines.',
    readOnlySafe: false,
    civil3dManagedRequired: false,
  },
  'tool-10': {
    toolId: 'tool-10',
    toolNumber: '10',
    toolName: 'Layer-Wise Coordinate Export',
    fileName: 'Tool10_LayerExport.lsp',
    primaryCommand: 'ESS_LAYERDATA',
    interactiveCommand: 'ESS_LAYERDATA_SEL',
    roleBoundaryNote: 'Groups supported AutoCAD entities by layer & flags unsupported entities for Suite Excel.',
    readOnlySafe: true,
    civil3dManagedRequired: false,
  },
  'tool-11': {
    toolId: 'tool-11',
    toolNumber: '11',
    toolName: 'Auto Level Fly Levelling',
    fileName: 'Tool11_AutoLevelPlot.lsp',
    primaryCommand: 'ESS_LEVELPLOT',
    interactiveCommand: 'ESS_LEVELPROFILE',
    roleBoundaryNote: 'Plots BM markers, RL & adjusted RL labels only; HI / Rise-Fall math stays in Suite.',
    readOnlySafe: false,
    civil3dManagedRequired: false,
  },
  'tool-12': {
    toolId: 'tool-12',
    toolNumber: '12',
    toolName: 'Project Manager',
    fileName: 'Tool12_ProjectInventory.lsp',
    primaryCommand: 'ESS_PROJINVENTORY',
    interactiveCommand: 'ESS_PROJMETA',
    roleBoundaryNote: 'Reads active DWG metadata, layer table & entity counts for Project JSON records.',
    readOnlySafe: true,
    civil3dManagedRequired: false,
  },
  'tool-13': {
    toolId: 'tool-13',
    toolNumber: '13',
    toolName: 'Survey Data Validator',
    fileName: 'Tool13_ValidatorSync.lsp',
    primaryCommand: 'ESS_VALEXTRACT',
    interactiveCommand: 'ESS_VALAPPLY',
    roleBoundaryNote: 'Extracts CAD coords for validation & applies approved corrections with UNDO.',
    readOnlySafe: false,
    civil3dManagedRequired: true,
  },
};

export const AutoLispCommandManager = {
  getCommandSpec(toolId: ToolId): AutoLispCommandSpec {
    return AUTOLISP_TOOL_COMMANDS[toolId];
  },

  listAllSpecs(): AutoLispCommandSpec[] {
    return Object.values(AUTOLISP_TOOL_COMMANDS);
  },

  checkCommandConflict(
    commandName: string,
    activeCommand: string | null
  ): { conflict: boolean; message: string } {
    if (activeCommand && activeCommand.trim() !== '') {
      return {
        conflict: true,
        message: `AutoCAD command "${activeCommand}" is active and blocks "${commandName}". Cancel active command first.`,
      };
    }
    return { conflict: false, message: `Command "${commandName}" ready for dispatch.` };
  },

  buildManualApploadInstructions(fileName: string, commandName: string): string {
    return [
      '; --- Method B: Manual Load in Desktop AutoCAD / Civil 3D ---',
      '; 1. Load common dependencies once (in order):',
      '(load "C:/EngineeringSurveySuite/AutoLISP/Common/ESS_Common.lsp")',
      '(load "C:/EngineeringSurveySuite/AutoLISP/Common/ESS_Layers.lsp")',
      '(load "C:/EngineeringSurveySuite/AutoLISP/Common/ESS_Coordinates.lsp")',
      '(load "C:/EngineeringSurveySuite/AutoLISP/Common/ESS_Utilities.lsp")',
      `; 2. Load ${fileName} (or use APPLOAD command):`,
      `(load "C:/EngineeringSurveySuite/AutoLISP/${fileName}")`,
      '; 3. Run command at AutoCAD Command prompt:',
      commandName,
    ].join('\n');
  },
};
