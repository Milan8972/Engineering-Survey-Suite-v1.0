import {
  ExcelCellFormattingService,
  ExcelChartService,
  ExcelConditionalFormattingService,
  ExcelDataValidationService,
  ExcelNamedRangeService,
  ExcelPivotDataService,
  ExcelProtectionService,
  ExcelTableService,
  ExcelWorkbookService,
  ExcelWorksheetService,
} from './ExcelCoreServices';
import { colIndexToLetters } from './ExcelFormulaService';
import { ExcelWorkbookModel } from './types';

export interface ExcelTemplateDescriptor {
  id: string;
  number: number;
  name: string;
  category: 'Survey' | 'Road & Alignment' | 'Autodesk';
  toolRef: string;
  description: string;
  featuresIncluded: string[];
}

export const ENGINEERING_EXCEL_TEMPLATES: ExcelTemplateDescriptor[] = [
  {
    id: 'survey-coord-input',
    number: 1,
    name: 'Survey Coordinate Input Template',
    category: 'Survey',
    toolRef: 'Tools 01, 02, 03',
    description: 'Standard ENZ point schedule with data validation dropdowns, 3-decimal coordinate formatting, and duplicate ID highlighting.',
    featuresIncluded: ['Dropdown Validation', 'Duplicate Highlight CF', 'Named Range', 'Excel Table'],
  },
  {
    id: 'gps-dgps-coord',
    number: 2,
    name: 'GPS / DGPS Coordinate Template',
    category: 'Survey',
    toolRef: 'Tool 04, 05',
    description: 'WGS84 Latitude/Longitude, Ellipsoidal height, PDOP quality validation, and RTK Fix status conditional formatting.',
    featuresIncluded: ['Decimal Range Validation', 'Status CF (Green/Yellow/Red)', 'Print Setup'],
  },
  {
    id: 'total-station-raw',
    number: 3,
    name: 'Total Station Raw Data Template',
    category: 'Survey',
    toolRef: 'Tools 01, 03',
    description: 'Station setup, horizontal/vertical angles, slope distance, prism constant, and computed Easting/Northing/RL formulas.',
    featuresIncluded: ['SUM/AVERAGE Formulas', 'Excel Table', 'Freeze Panes'],
  },
  {
    id: 'chainage-calc',
    number: 4,
    name: 'Chainage Calculation Template',
    category: 'Road & Alignment',
    toolRef: 'Tool 06',
    description: 'Cumulative distance, formatted station chainage (0+000.000), Easting/Northing along alignment, and bearing delta.',
    featuresIncluded: ['SQRT/POWER Formulas', 'Scatter Geometry Chart', 'Excel Table'],
  },
  {
    id: 'alignment-geometry',
    number: 5,
    name: 'Alignment Geometry Template',
    category: 'Road & Alignment',
    toolRef: 'Tools 02, 06, 09',
    description: 'PI stationing, tangent lengths, curve radius, deflection angle, superelevation, and EC/BC chainage schedule.',
    featuresIncluded: ['Trigonometric/Length Formulas', 'Validation Rules', 'Landscape Print'],
  },
  {
    id: 'cross-section-data',
    number: 6,
    name: 'Cross-Section Data Template',
    category: 'Road & Alignment',
    toolRef: 'Tools 06, 08',
    description: 'Chainage-wise offset (-12m to +12m), Existing Ground RL, Proposed FRL, and cut/fill depth conditional formatting.',
    featuresIncluded: ['Cut/Fill Color Scale', 'Multi-Sheet', 'Combo Chart'],
  },
  {
    id: 'longitudinal-profile',
    number: 7,
    name: 'Longitudinal Profile Data Template',
    category: 'Road & Alignment',
    toolRef: 'Tools 06, 08',
    description: 'Station chainage, NGL vs Design FRL, grade %, cut/fill depth, and live NGL vs FRL longitudinal profile chart.',
    featuresIncluded: ['Dual-Series Line Chart', 'Grade Formula', 'Data Bars CF'],
  },
  {
    id: 'civil3d-cogo-point',
    number: 8,
    name: 'Civil 3D COGO Point Template',
    category: 'Autodesk',
    toolRef: 'Civil 3D Bridge',
    description: 'PNEZD format (Point Number, Northing, Easting, Elevation, Raw Description, Point Group) ready for Civil 3D import.',
    featuresIncluded: ['Point Group Validation', 'Excel Table', 'Hyperlinks'],
  },
  {
    id: 'layer-wise-export',
    number: 9,
    name: 'Layer-Wise Export Template',
    category: 'Autodesk',
    toolRef: 'Tool 10',
    description: 'Drawing coordinates grouped by AutoCAD Layer with Pivot-Ready Summary Table (COUNTIF/SUMIF) and Bar Chart.',
    featuresIncluded: ['Summary Sheet + Chart', 'COUNTIF Formulas', 'Colored Sheet Tabs'],
  },
  {
    id: 'cut-fill-earthwork',
    number: 10,
    name: 'Cut & Fill / Earthwork Summary Template',
    category: 'Road & Alignment',
    toolRef: 'Tools 06, 08',
    description: 'Average-end-area prismoidal cut and fill volume computation across highway chainages with cumulative mass-haul curve.',
    featuresIncluded: ['Volume Formulas', 'Column Chart', 'Currency/Number Formats'],
  },
  {
    id: 'autodesk-data-exchange',
    number: 11,
    name: 'Autodesk Data Exchange Template',
    category: 'Autodesk',
    toolRef: 'Central Autodesk Bridge',
    description: 'Standardized exchange sheet mapping Layer, Entity Type, Handle, X, Y, Z, Rotation, TextHeight for AutoCAD & Civil 3D.',
    featuresIncluded: ['Entity Type Dropdown', 'Named Range', 'AutoFilter & Table'],
  },
];

function populateAndFormat(
  wb: ExcelWorkbookModel,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null>>,
  options?: {
    tabColor?: string;
    numericCols?: number[];
    decimalFormat?: string;
    tableName?: string;
  }
): ExcelWorkbookModel {
  let next = wb;
  const active = next.sheets[0];
  next = ExcelWorksheetService.renameSheet(next, active.id, sheetName).workbook;
  next.sheets = next.sheets.map((s, i) =>
    i === 0 ? ExcelWorkbookService.populateMatrix(s, headers, rows) : s
  );
  const sheetId = next.sheets[0].id;
  if (options?.tabColor) {
    next = ExcelWorksheetService.setTabColor(next, sheetId, options.tabColor);
  }
  const lastCol = colIndexToLetters(headers.length - 1);
  const lastRow = rows.length + 1;
  next = ExcelTableService.createTable(next, sheetId, {
    name: options?.tableName || 'SurveyDataTable',
    displayName: options?.tableName || 'SurveyDataTable',
    ref: `A1:${lastCol}${lastRow}`,
    styleName: 'TableStyleMedium2',
    showRowStripes: true,
    showColumnStripes: false,
    totalsRowShown: false,
  });

  if (options?.numericCols && options.numericCols.length > 0) {
    const fmt = options.decimalFormat || '0.000';
    for (const cIdx of options.numericCols) {
      const colLet = colIndexToLetters(cIdx);
      next = ExcelCellFormattingService.setNumberFormat(next, sheetId, `${colLet}2:${colLet}${lastRow}`, fmt);
    }
  }
  next = ExcelWorkbookService.recalculateAll(next);
  next.dirty = false;
  return next;
}

export function buildEngineeringExcelTemplate(templateId: string): ExcelWorkbookModel {
  switch (templateId) {
    case 'survey-coord-input': {
      let wb = ExcelWorkbookService.createWorkbook('01_Survey_Coordinate_Input.xlsx');
      wb = populateAndFormat(
        wb,
        'Coordinates',
        ['Point ID', 'Easting (X)', 'Northing (Y)', 'Elevation (Z)', 'Code', 'Layer', 'Remarks'],
        [
          ['BM-01', 567432.122, 2468012.457, 52.32, 'BM', 'BENCHMARK', 'Primary Brass Plug'],
          ['P-101', 567519.346, 2468066.851, 52.47, 'CL', 'ROAD_CENTER', 'Centerline Tangent'],
          ['P-102', 567603.781, 2468128.394, 52.615, 'EDGE', 'ROAD_EDGE', 'Left Carriageway'],
          ['P-103', 567689.406, 2468174.968, 52.78, 'DRN', 'DRAIN', 'Side Drain Top'],
          ['P-104', 567776.237, 2468215.327, 53.12, 'POLE', 'ELECTRIC_POLE', '11kV Utility Pole'],
          ['TOTAL', '=COUNTA(A2:A6)', '=AVERAGE(B2:B6)', '=AVERAGE(C2:C6)', '=MAX(D2:D6)', '', 'Verified Formula Summary'],
        ],
        { tabColor: '#1D4ED8', numericCols: [1, 2, 3], tableName: 'SurveyCoords' }
      );
      const sId = wb.sheets[0].id;
      wb = ExcelDataValidationService.addRule(wb, sId, {
        sqref: 'E2:E200',
        type: 'list',
        formula1: 'BM,CL,EDGE,DRN,POLE,CULV,BOUNDARY',
        allowBlank: true,
        showInputMessage: true,
        inputTitle: 'Survey Code',
        inputMessage: 'Select standardized survey feature code.',
      });
      wb = ExcelConditionalFormattingService.addRule(wb, sId, {
        sqref: 'A2:A200',
        type: 'duplicateValues',
        priority: 1,
        fillColor: '#FECACA',
        fontColor: '#991B1B',
        bold: true,
        label: 'Duplicate Point ID',
      });
      wb = ExcelNamedRangeService.upsertNamedRange(wb, {
        name: 'Elevation_Range',
        sheetName: 'Coordinates',
        ref: '$D$2:$D$6',
      });
      return ExcelWorkbookService.recalculateAll(wb);
    }

    case 'gps-dgps-coord': {
      let wb = ExcelWorkbookService.createWorkbook('02_GPS_DGPS_Coordinates.xlsx');
      wb = populateAndFormat(
        wb,
        'DGPS_Observations',
        ['Station', 'Latitude (deg)', 'Longitude (deg)', 'Ortho Elev (m)', 'PDOP', 'Fix Status', 'UTM Easting', 'UTM Northing'],
        [
          ['GPS-01', 23.378521, 87.451267, 54.12, 1.4, 'RTK_FIX', 546120.412, 2585412.221],
          ['GPS-02', 23.379104, 87.452019, 54.48, 1.8, 'RTK_FIX', 546197.204, 2585476.81],
          ['GPS-03', 23.379882, 87.45291, 55.02, 3.6, 'FLOAT', 546288.09, 2585563.001],
          ['GPS-04', 23.38041, 87.45354, 55.34, 1.3, 'RTK_FIX', 546352.441, 2585621.55],
        ],
        { tabColor: '#0284C7', numericCols: [1, 2], decimalFormat: '0.000000', tableName: 'DgpsPoints' }
      );
      const sId = wb.sheets[0].id;
      wb = ExcelDataValidationService.addRule(wb, sId, {
        sqref: 'F2:F200',
        type: 'list',
        formula1: 'RTK_FIX,FLOAT,AUTONOMOUS,PPK_FIX',
      });
      wb = ExcelConditionalFormattingService.addRule(wb, sId, {
        sqref: 'F2:F200',
        type: 'equal',
        formula1: 'RTK_FIX',
        priority: 1,
        fillColor: '#DCFCE7',
        fontColor: '#166534',
        bold: true,
      });
      wb = ExcelConditionalFormattingService.addRule(wb, sId, {
        sqref: 'E2:E200',
        type: 'greaterThan',
        formula1: '3.0',
        priority: 2,
        fillColor: '#FEF08A',
        fontColor: '#854D0E',
        bold: true,
      });
      return wb;
    }

    case 'longitudinal-profile':
    case 'cross-section-data': {
      const isLs = templateId === 'longitudinal-profile';
      let wb = ExcelWorkbookService.createWorkbook(
        isLs ? '11_Longitudinal_Profile_Data.xlsx' : '10_Cross_Section_Data.xlsx'
      );
      wb = populateAndFormat(
        wb,
        isLs ? 'L_Section_Profile' : 'X_Section_Data',
        ['Chainage (m)', 'Station Label', 'Existing NGL (m)', 'Proposed FRL (m)', 'Cut/Fill (+Cut/-Fill)', 'Remarks'],
        [
          [0, '0+000', 52.32, 52.5, '=C2-D2', 'Start Tie-in'],
          [100, '0+100', 52.84, 52.75, '=C3-D3', 'Minor Cut'],
          [200, '0+200', 53.45, 53.0, '=C4-D4', 'Box Cut Zone'],
          [300, '0+300', 52.95, 53.25, '=C5-D5', 'Embankment Fill'],
          [400, '0+400', 53.1, 53.5, '=C6-D6', 'Embankment Fill'],
        ],
        { tabColor: '#0284C7', numericCols: [2, 3, 4], tableName: 'ProfileTable' }
      );
      const sId = wb.sheets[0].id;
      wb = ExcelChartService.addChart(wb, sId, {
        title: 'NGL vs Proposed Design FRL',
        type: 'line',
        categoryRange: `${wb.sheets[0].name}!$B$2:$B$6`,
        xAxisTitle: 'Chainage',
        yAxisTitle: 'Elevation (m)',
        showLegend: true,
        showDataLabels: false,
        position: { fromCol: 0, fromRow: 8, toCol: 6, toRow: 22 },
        series: [
          { name: 'Existing NGL', valuesRange: `${wb.sheets[0].name}!$C$2:$C$6`, colorHex: '#D97706' },
          { name: 'Proposed FRL', valuesRange: `${wb.sheets[0].name}!$D$2:$D$6`, colorHex: '#1D4ED8' },
        ],
      });
      wb = ExcelConditionalFormattingService.addRule(wb, sId, {
        sqref: 'E2:E6',
        type: 'colorScale',
        priority: 1,
        scaleMinColor: '#BFDBFE',
        scaleMidColor: '#FEF9C3',
        scaleMaxColor: '#FCA5A5',
      });
      return ExcelWorkbookService.recalculateAll(wb);
    }

    case 'layer-wise-export': {
      let wb = ExcelWorkbookService.createWorkbook('13_LayerWise_Export_Template.xlsx');
      wb = populateAndFormat(
        wb,
        'Layer_Coordinates',
        ['Layer', 'Entity Type', 'Handle', 'Pt No', 'Easting (X)', 'Northing (Y)', 'Elevation (Z)'],
        [
          ['ROAD_CENTER', 'LWPOLYLINE', 'A102', 1, 567432.122, 2468012.457, 52.32],
          ['ROAD_CENTER', 'LWPOLYLINE', 'A102', 2, 567519.346, 2468066.851, 52.47],
          ['ROAD_EDGE', 'LWPOLYLINE', 'A104', 1, 567435.122, 2468006.2, 52.28],
          ['DRAIN', 'LINE', 'B201', 1, 567525.0, 2468055.0, 51.85],
          ['ELECTRIC_POLE', 'POINT', 'C305', 1, 567610.5, 2468118.4, 52.95],
        ],
        { tabColor: '#2563EB', numericCols: [4, 5, 6], tableName: 'LayerCoords' }
      );
      wb = ExcelPivotDataService.addSummarySheetToWorkbook(wb, wb.sheets[0].id, 'Layer', ['Elevation (Z)']);
      const sumSheet = wb.sheets[1];
      wb = ExcelChartService.addChart(wb, sumSheet.id, {
        title: 'Extracted Vertex Count by Layer',
        type: 'column',
        categoryRange: `${sumSheet.name}!$A$2:$A$5`,
        xAxisTitle: 'AutoCAD Layer',
        yAxisTitle: 'Record Count',
        showLegend: false,
        showDataLabels: true,
        position: { fromCol: 0, fromRow: 8, toCol: 5, toRow: 21 },
        series: [{ name: 'Count', valuesRange: `${sumSheet.name}!$B$2:$B$5`, colorHex: '#2563EB' }],
      });
      return ExcelWorkbookService.recalculateAll(wb);
    }

    case 'cut-fill-earthwork': {
      let wb = ExcelWorkbookService.createWorkbook('14_Cut_Fill_Earthwork_Summary.xlsx');
      wb = populateAndFormat(
        wb,
        'Earthwork_Volumes',
        ['From Chainage', 'To Chainage', 'Length (m)', 'Cut Area (m2)', 'Fill Area (m2)', 'Cut Vol (m3)', 'Fill Vol (m3)', 'Net Vol (m3)'],
        [
          ['0+000', '0+050', 50, 12.4, 2.1, '=C2*D2', '=C2*E2', '=F2-G2'],
          ['0+050', '0+100', 50, 18.2, 0.8, '=C3*D3', '=C3*E3', '=F3-G3'],
          ['0+100', '0+150', 50, 4.5, 14.6, '=C4*D4', '=C4*E4', '=F4-G4'],
          ['0+150', '0+200', 50, 1.2, 22.4, '=C5*D5', '=C5*E5', '=F5-G5'],
          ['TOTAL', '', '=SUM(C2:C5)', '=AVERAGE(D2:D5)', '=AVERAGE(E2:E5)', '=SUM(F2:F5)', '=SUM(G2:G5)', '=SUM(H2:H5)'],
        ],
        { tabColor: '#16A34A', numericCols: [3, 4, 5, 6, 7], decimalFormat: '#,##0.00', tableName: 'EarthworkSummary' }
      );
      wb = ExcelChartService.addChart(wb, wb.sheets[0].id, {
        title: 'Cut vs Fill Volume by Chainage Reach (m3)',
        type: 'column',
        categoryRange: 'Earthwork_Volumes!$B$2:$B$5',
        xAxisTitle: 'To Chainage',
        yAxisTitle: 'Volume (m3)',
        showLegend: true,
        showDataLabels: false,
        position: { fromCol: 0, fromRow: 8, toCol: 7, toRow: 22 },
        series: [
          { name: 'Cut Vol (m3)', valuesRange: 'Earthwork_Volumes!$F$2:$F$5', colorHex: '#DC2626' },
          { name: 'Fill Vol (m3)', valuesRange: 'Earthwork_Volumes!$G$2:$G$5', colorHex: '#2563EB' },
        ],
      });
      return ExcelWorkbookService.recalculateAll(wb);
    }

    default: {
      const desc = ENGINEERING_EXCEL_TEMPLATES.find((t) => t.id === templateId) || ENGINEERING_EXCEL_TEMPLATES[0];
      let wb = ExcelWorkbookService.createWorkbook(`${String(desc.number).padStart(2, '0')}_${desc.name.replace(/[^A-Za-z0-9]+/g, '_')}.xlsx`);
      const headersByTemplate: Record<string, { h: string[]; rows: Array<Array<string | number>> }> = {
        'total-station-raw': {
          h: ['Station', 'Target', 'Horiz Angle (deg)', 'Vert Angle (deg)', 'Slope Dist (m)', 'Prism (mm)', 'Easting', 'Northing', 'RL'],
          rows: [
            ['STN-1', 'BS-01', 0.0, 90.0, 145.21, 0, 567432.122, 2468012.457, 52.32],
            ['STN-1', 'PT-101', 42.185, 89.42, 98.65, -30, 567498.35, 2468085.51, 53.318],
            ['STN-1', 'PT-102', 65.41, 90.15, 112.4, -30, 567534.31, 2468059.22, 52.025],
          ],
        },
        'chainage-calc': {
          h: ['Vertex', 'Easting (X)', 'Northing (Y)', 'Segment Dist (m)', 'Cumulative Dist (m)', 'Chainage Label'],
          rows: [
            ['V1', 567432.122, 2468012.457, 0, 0, '0+000.000'],
            ['V2', 567519.346, 2468066.851, '=ROUND(SQRT((B3-B2)^2+(C3-C2)^2),3)', '=E2+D3', '0+102.801'],
            ['V3', 567603.781, 2468128.394, '=ROUND(SQRT((B4-B3)^2+(C4-C3)^2),3)', '=E3+D4', '0+207.284'],
          ],
        },
        'alignment-geometry': {
          h: ['PI #', 'Chainage', 'Easting (X)', 'Northing (Y)', 'Deflection Angle (deg)', 'Curve Radius (m)', 'Tangent Length (m)', 'Status'],
          rows: [
            ['PI-1', '0+000.000', 567432.122, 2468012.457, 0, 0, 0, 'Start'],
            ['PI-2', '0+450.250', 567810.5, 2468245.8, 18.42, 450, 72.95, 'Design Curve'],
            ['PI-3', '0+920.000', 568210.0, 2468310.2, 0, 0, 0, 'End'],
          ],
        },
        'civil3d-cogo-point': {
          h: ['Point Number', 'Northing', 'Easting', 'Elevation', 'Raw Description', 'Point Group'],
          rows: [
            [101, 2468012.457, 567432.122, 52.32, 'BM Brass Plug', 'Benchmarks'],
            [102, 2468066.851, 567519.346, 52.47, 'CL Centerline', 'Alignment_CL'],
            [103, 2468128.394, 567603.781, 52.615, 'EDGE Left', 'Road_Edges'],
          ],
        },
        'autodesk-data-exchange': {
          h: ['Layer', 'Entity Type', 'Handle', 'X / Easting', 'Y / Northing', 'Z / Elev', 'Rotation', 'Text / Block'],
          rows: [
            ['ROAD_CENTER', 'POINT', '1A2', 567432.122, 2468012.457, 52.32, 0, 'BM-01'],
            ['TEXT_CHAINAGE', 'TEXT', '1A3', 567519.346, 2468066.851, 52.47, 32.5, '0+100'],
            ['ROAD_EDGE', 'LWPOLYLINE', '1A4', 567603.781, 2468128.394, 52.615, 0, 'Edge Vertex'],
          ],
        },
      };
      const chosen = headersByTemplate[templateId] || headersByTemplate['autodesk-data-exchange'];
      wb = populateAndFormat(wb, 'Template_Sheet', chosen.h, chosen.rows, {
        tabColor: '#1E40AF',
        tableName: `Tpl_${desc.number}`,
      });
      wb = ExcelProtectionService.setSheetProtection(wb, wb.sheets[0].id, { protectFormulas: true });
      return wb;
    }
  }
}
