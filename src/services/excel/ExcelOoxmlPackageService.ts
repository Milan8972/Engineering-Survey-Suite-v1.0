import JSZip from 'jszip';
import {
  cellKey,
  colIndexToLetters,
  parseA1Ref,
  toA1Ref,
} from './ExcelFormulaService';
import {
  ExcelCellStyle,
  ExcelChartSpec,
  ExcelConditionalFormatRule,
  ExcelDataValidationRule,
  ExcelWorkbookModel,
  ExcelWorksheetModel,
} from './types';

function escXml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toArgb(hex?: string, defaultArgb = 'FF000000'): string {
  if (!hex) return defaultArgb;
  const clean = hex.replace('#', '').trim().toUpperCase();
  if (clean.length === 6) return `FF${clean}`;
  if (clean.length === 8) return clean;
  return defaultArgb;
}

export function sanitizeExcelSheetName(raw: string, usedLower: Set<string>): string {
  let clean = raw.replace(/[\\/?*[\]:]/g, '_').trim() || 'Sheet';
  if (clean.length > 31) clean = clean.slice(0, 31);
  let candidate = clean;
  let n = 1;
  while (usedLower.has(candidate.toLowerCase())) {
    const suffix = `_${n++}`;
    candidate = clean.slice(0, 31 - suffix.length) + suffix;
  }
  usedLower.add(candidate.toLowerCase());
  return candidate;
}

function parseCellCoords(ref: string): { r1: number; c1: number; r2: number; c2: number } | null {
  const parts = ref.split(':');
  const p1 = parseA1Ref(parts[0]);
  if (!p1) return null;
  const p2 = parts[1] ? parseA1Ref(parts[1]) : p1;
  if (!p2) return null;
  return {
    r1: Math.min(p1.row, p2.row),
    c1: Math.min(p1.col, p2.col),
    r2: Math.max(p1.row, p2.row),
    c2: Math.max(p1.col, p2.col),
  };
}

function paperSizeCode(size: ExcelWorksheetModel['pageSetup']['paperSize']): number {
  switch (size) {
    case 'Letter':
      return 1;
    case 'Legal':
      return 5;
    case 'A3':
      return 8;
    case 'A4':
    default:
      return 9;
  }
}

function ooxmlOperator(op?: string): string {
  switch (op) {
    case 'notBetween':
    case 'equal':
    case 'notEqual':
    case 'greaterThan':
    case 'lessThan':
    case 'greaterThanOrEqual':
    case 'lessThanOrEqual':
      return op;
    case 'between':
    default:
      return 'between';
  }
}

interface StyleRegistry {
  fonts: string[];
  fills: string[];
  borders: string[];
  numFmts: Array<{ id: number; code: string }>;
  xfs: string[];
  dxfXmls: string[];
  getStyleIndex: (style?: ExcelCellStyle) => number;
  getDxfIndex: (rule: ExcelConditionalFormatRule) => number;
}

const BUILTIN_NUM_FMTS: Record<string, number> = {
  General: 0,
  '0': 1,
  '0.00': 2,
  '#,##0': 3,
  '#,##0.00': 4,
  '0%': 9,
  '0.00%': 10,
  '0.00E+00': 11,
  'yyyy-mm-dd': 14,
};

function createStyleRegistry(): StyleRegistry {
  const fonts: string[] = [
    `<font><sz val="11"/><name val="Calibri"/><color rgb="FF0F172A"/></font>`,
  ];
  const fontMap = new Map<string, number>([['default', 0]]);

  const fills: string[] = [
    `<fill><patternFill patternType="none"/></fill>`,
    `<fill><patternFill patternType="gray125"/></fill>`,
  ];
  const fillMap = new Map<string, number>([
    ['none', 0],
    ['gray125', 1],
  ]);

  const borders: string[] = [
    `<border><left/><right/><top/><bottom/><diagonal/></border>`,
  ];
  const borderMap = new Map<string, number>([['none', 0]]);

  const numFmts: Array<{ id: number; code: string }> = [];
  const numFmtMap = new Map<string, number>();
  let nextNumFmtId = 164;

  const xfs: string[] = [
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`,
  ];
  const xfMap = new Map<string, number>();

  const dxfXmls: string[] = [];

  const getNumFmtId = (fmt?: string): number => {
    if (!fmt || fmt === 'General') return 0;
    if (BUILTIN_NUM_FMTS[fmt] !== undefined) return BUILTIN_NUM_FMTS[fmt];
    const existing = numFmtMap.get(fmt);
    if (existing !== undefined) return existing;
    const id = nextNumFmtId++;
    numFmtMap.set(fmt, id);
    numFmts.push({ id, code: fmt });
    return id;
  };

  const getFontId = (s?: ExcelCellStyle): number => {
    if (!s || (!s.fontName && !s.fontSize && !s.bold && !s.italic && !s.underline && !s.fontColor)) {
      return 0;
    }
    const sig = `${s.fontName || 'Calibri'}|${s.fontSize || 11}|${s.bold ? 1 : 0}|${s.italic ? 1 : 0}|${s.underline ? 1 : 0}|${s.fontColor || '0F172A'}`;
    const existing = fontMap.get(sig);
    if (existing !== undefined) return existing;
    const xml = `<font>${s.bold ? '<b/>' : ''}${s.italic ? '<i/>' : ''}${s.underline ? '<u/>' : ''}<sz val="${s.fontSize || 11}"/><color rgb="${toArgb(s.fontColor, 'FF0F172A')}"/><name val="${escXml(s.fontName || 'Calibri')}"/></font>`;
    const id = fonts.length;
    fonts.push(xml);
    fontMap.set(sig, id);
    return id;
  };

  const getFillId = (s?: ExcelCellStyle): number => {
    if (!s?.fillColor) return 0;
    const argb = toArgb(s.fillColor);
    const existing = fillMap.get(argb);
    if (existing !== undefined) return existing;
    const xml = `<fill><patternFill patternType="solid"><fgColor rgb="${argb}"/><bgColor indexed="64"/></patternFill></fill>`;
    const id = fills.length;
    fills.push(xml);
    fillMap.set(argb, id);
    return id;
  };

  const getBorderId = (s?: ExcelCellStyle): number => {
    if (!s?.borderStyle || s.borderStyle === 'none') return 0;
    const sig = `${s.borderStyle}|${s.borderColor || '94A3B8'}`;
    const existing = borderMap.get(sig);
    if (existing !== undefined) return existing;
    const col = toArgb(s.borderColor, 'FF94A3B8');
    const side = (tag: string) => `<${tag} style="${s.borderStyle}"><color rgb="${col}"/></${tag}>`;
    const xml = `<border>${side('left')}${side('right')}${side('top')}${side('bottom')}<diagonal/></border>`;
    const id = borders.length;
    borders.push(xml);
    borderMap.set(sig, id);
    return id;
  };

  return {
    fonts,
    fills,
    borders,
    numFmts,
    xfs,
    dxfXmls,
    getStyleIndex(style?: ExcelCellStyle): number {
      if (!style) return 0;
      const numFmtId = getNumFmtId(style.numberFormat);
      const fontId = getFontId(style);
      const fillId = getFillId(style);
      const borderId = getBorderId(style);
      const hAlign = style.hAlign || '';
      const vAlign = style.vAlign === 'middle' ? 'center' : style.vAlign || '';
      const wrap = style.wrapText ? 1 : 0;
      const indent = style.indent || 0;
      const sig = `${numFmtId}|${fontId}|${fillId}|${borderId}|${hAlign}|${vAlign}|${wrap}|${indent}`;
      const existing = xfMap.get(sig);
      if (existing !== undefined) return existing;

      const hasAlign = Boolean(hAlign || vAlign || wrap || indent > 0);
      const alignAttrs = [
        hAlign ? `horizontal="${hAlign}"` : '',
        vAlign ? `vertical="${vAlign}"` : '',
        wrap ? `wrapText="1"` : '',
        indent > 0 ? `indent="${indent}"` : '',
      ]
        .filter(Boolean)
        .join(' ');
      const xml = `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"${
        numFmtId > 0 ? ' applyNumberFormat="1"' : ''
      }${fontId > 0 ? ' applyFont="1"' : ''}${fillId > 0 ? ' applyFill="1"' : ''}${borderId > 0 ? ' applyBorder="1"' : ''}${
        hasAlign ? ' applyAlignment="1"' : ''
      }>${hasAlign ? `<alignment ${alignAttrs}/>` : ''}</xf>`;
      const id = xfs.length;
      xfs.push(xml);
      xfMap.set(sig, id);
      return id;
    },
    getDxfIndex(rule: ExcelConditionalFormatRule): number {
      const idx = dxfXmls.length;
      const fontPart =
        rule.fontColor || rule.bold
          ? `<font>${rule.bold ? '<b/>' : ''}${rule.fontColor ? `<color rgb="${toArgb(rule.fontColor)}"/>` : ''}</font>`
          : '';
      const fillPart = rule.fillColor
        ? `<fill><patternFill patternType="solid"><bgColor rgb="${toArgb(rule.fillColor)}"/></patternFill></fill>`
        : '';
      dxfXmls.push(`<dxf>${fontPart}${fillPart}</dxf>`);
      return idx;
    },
  };
}

function buildStylesXml(reg: StyleRegistry): string {
  const numFmtsXml =
    reg.numFmts.length > 0
      ? `<numFmts count="${reg.numFmts.length}">${reg.numFmts
          .map((n) => `<numFmt numFmtId="${n.id}" formatCode="${escXml(n.code)}"/>`)
          .join('')}</numFmts>`
      : '';
  const dxfsXml =
    reg.dxfXmls.length > 0
      ? `<dxfs count="${reg.dxfXmls.length}">${reg.dxfXmls.join('')}</dxfs>`
      : `<dxfs count="0"/>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${numFmtsXml}
  <fonts count="${reg.fonts.length}">${reg.fonts.join('')}</fonts>
  <fills count="${reg.fills.length}">${reg.fills.join('')}</fills>
  <borders count="${reg.borders.length}">${reg.borders.join('')}</borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="${reg.xfs.length}">${reg.xfs.join('')}</cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  ${dxfsXml}
</styleSheet>`;
}

function buildChartXml(chart: ExcelChartSpec, sheetName: string): string {
  const safeSheet = sheetName.includes(' ') ? `'${sheetName}'` : sheetName;
  const ensureSheetFormula = (range: string) => (range.includes('!') ? range : `${safeSheet}!${range}`);
  const catFormula = ensureSheetFormula(chart.categoryRange || '$A$2:$A$10');
  const legendXml = chart.showLegend
    ? `<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>`
    : '';
  const dLblsXml = `<c:dLbls><c:showVal val="${chart.showDataLabels ? 1 : 0}"/><c:showCatName val="0"/><c:showSerName val="0"/></c:dLbls>`;

  const buildSer = (serIdx: number, ser: ExcelChartSpec['series'][number], isScatter = false) => {
    const valFormula = ensureSheetFormula(ser.valuesRange || '$B$2:$B$10');
    const color = (ser.colorHex || '#1D4ED8').replace('#', '').toUpperCase();
    const spPr = `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr>`;
    if (isScatter) {
      return `<c:ser>
        <c:idx val="${serIdx}"/><c:order val="${serIdx}"/>
        <c:tx><c:v>${escXml(ser.name)}</c:v></c:tx>
        <c:xVal><c:numRef><c:f>${escXml(catFormula)}</c:f></c:numRef></c:xVal>
        <c:yVal><c:numRef><c:f>${escXml(valFormula)}</c:f></c:numRef></c:yVal>
      </c:ser>`;
    }
    return `<c:ser>
      <c:idx val="${serIdx}"/><c:order val="${serIdx}"/>
      <c:tx><c:v>${escXml(ser.name)}</c:v></c:tx>
      ${spPr}
      <c:cat><c:strRef><c:f>${escXml(catFormula)}</c:f></c:strRef></c:cat>
      <c:val><c:numRef><c:f>${escXml(valFormula)}</c:f></c:numRef></c:val>
    </c:ser>`;
  };

  let plotAreaInner = '';
  const hasAxes = !['pie', 'doughnut'].includes(chart.type);

  if (chart.type === 'pie' || chart.type === 'doughnut') {
    const tag = chart.type === 'doughnut' ? 'c:doughnutChart' : 'c:pieChart';
    plotAreaInner = `<${tag}>
      <c:varyColors val="1"/>
      ${chart.series.map((s, idx) => buildSer(idx, s)).join('')}
      ${dLblsXml}
      ${chart.type === 'doughnut' ? '<c:holeSize val="50"/>' : ''}
    </${tag}>`;
  } else if (chart.type === 'line') {
    plotAreaInner = `<c:lineChart>
      <c:grouping val="standard"/>
      ${chart.series.map((s, idx) => buildSer(idx, s)).join('')}
      ${dLblsXml}
      <c:axId val="1001"/><c:axId val="1002"/>
    </c:lineChart>`;
  } else if (chart.type === 'area') {
    plotAreaInner = `<c:areaChart>
      <c:grouping val="standard"/>
      ${chart.series.map((s, idx) => buildSer(idx, s)).join('')}
      ${dLblsXml}
      <c:axId val="1001"/><c:axId val="1002"/>
    </c:areaChart>`;
  } else if (chart.type === 'scatter') {
    plotAreaInner = `<c:scatterChart>
      <c:scatterStyle val="lineMarker"/>
      ${chart.series.map((s, idx) => buildSer(idx, s, true)).join('')}
      ${dLblsXml}
      <c:axId val="1001"/><c:axId val="1002"/>
    </c:scatterChart>`;
  } else if (chart.type === 'combo' && chart.series.length >= 2) {
    plotAreaInner = `<c:barChart>
      <c:barDir val="col"/><c:grouping val="clustered"/>
      ${buildSer(0, chart.series[0])}
      ${dLblsXml}
      <c:axId val="1001"/><c:axId val="1002"/>
    </c:barChart>
    <c:lineChart>
      <c:grouping val="standard"/>
      ${chart.series.slice(1).map((s, idx) => buildSer(idx + 1, s)).join('')}
      <c:axId val="1001"/><c:axId val="1002"/>
    </c:lineChart>`;
  } else {
    const dir = chart.type === 'bar' ? 'bar' : 'col';
    plotAreaInner = `<c:barChart>
      <c:barDir val="${dir}"/><c:grouping val="clustered"/>
      ${chart.series.map((s, idx) => buildSer(idx, s)).join('')}
      ${dLblsXml}
      <c:axId val="1001"/><c:axId val="1002"/>
    </c:barChart>`;
  }

  const axesXml = hasAxes
    ? `<c:${chart.type === 'scatter' ? 'valAx' : 'catAx'}>
        <c:axId val="1001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>
        ${chart.xAxisTitle ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${escXml(chart.xAxisTitle)}</a:t></a:r></a:p></c:rich></c:tx></c:title>` : ''}
        <c:crossAx val="1002"/>
      </c:${chart.type === 'scatter' ? 'valAx' : 'catAx'}>
      <c:valAx>
        <c:axId val="1002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>
        ${chart.yAxisTitle ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${escXml(chart.yAxisTitle)}</a:t></a:r></a:p></c:rich></c:tx></c:title>` : ''}
        <c:crossAx val="1001"/>
      </c:valAx>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"
              xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
              xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:chart>
    <c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${escXml(chart.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
    <c:plotArea>
      <c:layout/>
      ${plotAreaInner}
      ${axesXml}
    </c:plotArea>
    ${legendXml}
    <c:plotVisOnly val="1"/>
  </c:chart>
</c:chartSpace>`;
}

export const ExcelOoxmlPackageService = {
  async buildXlsxBlob(workbook: ExcelWorkbookModel): Promise<Blob> {
    const zip = new JSZip();
    const reg = createStyleRegistry();
    const usedSheetNames = new Set<string>();
    const normalizedSheets = workbook.sheets.map((s) => ({
      sheet: s,
      safeName: sanitizeExcelSheetName(s.name, usedSheetNames),
    }));

    const contentTypesOverrides: string[] = [
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`,
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`,
      `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`,
      `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>`,
    ];

    const workbookRels: string[] = [];
    let tableGlobalIdx = 1;
    let chartGlobalIdx = 1;
    let drawingGlobalIdx = 1;

    const definedNamesXml: string[] = [];
    for (const nr of workbook.namedRanges) {
      const safeTargetSheet = nr.sheetName.includes(' ') ? `'${nr.sheetName}'` : nr.sheetName;
      definedNamesXml.push(
        `<definedName name="${escXml(nr.name)}">${escXml(`${safeTargetSheet}!${nr.ref}`)}</definedName>`
      );
    }

    for (let sIdx = 0; sIdx < normalizedSheets.length; sIdx++) {
      const sheetNo = sIdx + 1;
      const { sheet, safeName } = normalizedSheets[sIdx];
      contentTypesOverrides.push(
        `<Override PartName="/xl/worksheets/sheet${sheetNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      );
      workbookRels.push(
        `<Relationship Id="rId${sheetNo}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNo}.xml"/>`
      );

      if (sheet.pageSetup.printArea) {
        const quoted = safeName.includes(' ') ? `'${safeName}'` : safeName;
        definedNamesXml.push(
          `<definedName name="_xlnm.Print_Area" localSheetId="${sIdx}">${escXml(`${quoted}!${sheet.pageSetup.printArea}`)}</definedName>`
        );
      }
      if (sheet.pageSetup.printTitleRows) {
        const quoted = safeName.includes(' ') ? `'${safeName}'` : safeName;
        definedNamesXml.push(
          `<definedName name="_xlnm.Print_Titles" localSheetId="${sIdx}">${escXml(`${quoted}!$${sheet.pageSetup.printTitleRows.replace(':', ':$')}`)}</definedName>`
        );
      }

      // Organize populated cells by row
      const rowMap = new Map<number, Array<{ col: number; ref: string }>>();
      let maxRow = 0;
      let maxCol = 0;

      for (const [k] of Object.entries(sheet.cells)) {
        const [rStr, cStr] = k.split(',');
        const r = parseInt(rStr, 10);
        const c = parseInt(cStr, 10);
        if (!Number.isFinite(r) || !Number.isFinite(c)) continue;
        if (r > maxRow) maxRow = r;
        if (c > maxCol) maxCol = c;
        if (!rowMap.has(r)) rowMap.set(r, []);
        rowMap.get(r)!.push({ col: c, ref: toA1Ref(r, c) });
      }

      const sheetRels: string[] = [];
      let nextSheetRelId = 1;

      // Hyperlinks relationships (external)
      const hyperlinkElements: string[] = [];
      for (const hl of sheet.hyperlinks) {
        if (hl.isInternal) {
          const loc = hl.target.replace(/^#/, '');
          hyperlinkElements.push(
            `<hyperlink ref="${escXml(hl.cellRef)}" location="${escXml(loc)}"${
              hl.tooltip ? ` tooltip="${escXml(hl.tooltip)}"` : ''
            }/>`
          );
        } else {
          const rId = `rId${nextSheetRelId++}`;
          sheetRels.push(
            `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escXml(hl.target)}" TargetMode="External"/>`
          );
          hyperlinkElements.push(
            `<hyperlink ref="${escXml(hl.cellRef)}" r:id="${rId}"${hl.tooltip ? ` tooltip="${escXml(hl.tooltip)}"` : ''}/>`
          );
        }
      }

      // Tables
      const tablePartElements: string[] = [];
      for (const tbl of sheet.tables) {
        const coords = parseCellCoords(tbl.ref);
        if (!coords) continue;
        const tIdx = tableGlobalIdx++;
        const rId = `rId${nextSheetRelId++}`;
        const colsXml: string[] = [];
        for (let c = coords.c1; c <= coords.c2; c++) {
          const hdrCell = sheet.cells[cellKey(coords.r1, c)];
          const hdrName = hdrCell?.value ? String(hdrCell.value) : `Column${c - coords.c1 + 1}`;
          colsXml.push(`<tableColumn id="${c - coords.c1 + 1}" name="${escXml(hdrName)}"/>`);
        }
        const tblXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${tIdx}" name="${escXml(tbl.name)}" displayName="${escXml(tbl.displayName)}" ref="${escXml(tbl.ref)}" totalsRowShown="${tbl.totalsRowShown ? 1 : 0}">
  <autoFilter ref="${escXml(tbl.ref)}"/>
  <tableColumns count="${colsXml.length}">${colsXml.join('')}</tableColumns>
  <tableStyleInfo name="${escXml(tbl.styleName)}" showFirstColumn="0" showLastColumn="0" showRowStripes="${tbl.showRowStripes ? 1 : 0}" showColumnStripes="${tbl.showColumnStripes ? 1 : 0}"/>
</table>`;
        zip.file(`xl/tables/table${tIdx}.xml`, tblXml);
        contentTypesOverrides.push(
          `<Override PartName="/xl/tables/table${tIdx}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>`
        );
        sheetRels.push(
          `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table${tIdx}.xml"/>`
        );
        tablePartElements.push(`<tablePart r:id="${rId}"/>`);
      }

      // Drawings + Charts
      let drawingElement = '';
      if (sheet.charts.length > 0) {
        const dIdx = drawingGlobalIdx++;
        const drawingRels: string[] = [];
        const anchorsXml: string[] = [];

        sheet.charts.forEach((ch, idx) => {
          const cIdx = chartGlobalIdx++;
          const cRelId = `rId${idx + 1}`;
          zip.file(`xl/charts/chart${cIdx}.xml`, buildChartXml(ch, safeName));
          contentTypesOverrides.push(
            `<Override PartName="/xl/charts/chart${cIdx}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`
          );
          drawingRels.push(
            `<Relationship Id="${cRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${cIdx}.xml"/>`
          );
          anchorsXml.push(`<xdr:twoCellAnchor>
            <xdr:from><xdr:col>${ch.position.fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${ch.position.fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
            <xdr:to><xdr:col>${ch.position.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${ch.position.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
            <xdr:graphicFrame macro="">
              <xdr:nvGraphicFramePr><xdr:cNvPr id="${idx + 2}" name="${escXml(ch.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
              <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
              <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${cRelId}"/></a:graphicData></a:graphic>
            </xdr:graphicFrame>
            <xdr:clientData/>
          </xdr:twoCellAnchor>`);
        });

        const drawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
          xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  ${anchorsXml.join('')}
</xdr:wsDr>`;
        zip.file(`xl/drawings/drawing${dIdx}.xml`, drawingXml);
        zip.file(
          `xl/drawings/_rels/drawing${dIdx}.xml.rels`,
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drawingRels.join('')}</Relationships>`
        );
        contentTypesOverrides.push(
          `<Override PartName="/xl/drawings/drawing${dIdx}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`
        );
        const sDrawingRelId = `rId${nextSheetRelId++}`;
        sheetRels.push(
          `<Relationship Id="${sDrawingRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${dIdx}.xml"/>`
        );
        drawingElement = `<drawing r:id="${sDrawingRelId}"/>`;
      }

      // Col widths XML
      const colEntries = Object.entries(sheet.colWidths)
        .map(([cStr, width]) => ({ col: parseInt(cStr, 10) + 1, width }))
        .filter((x) => Number.isFinite(x.col) && x.width > 0)
        .sort((a, b) => a.col - b.col);
      const colsXml =
        colEntries.length > 0
          ? `<cols>${colEntries
              .map((c) => `<col min="${c.col}" max="${c.col}" width="${c.width.toFixed(2)}" customWidth="1"/>`)
              .join('')}</cols>`
          : '';

      // Rows & Cells XML
      const sortedRowIndices = Array.from(rowMap.keys()).sort((a, b) => a - b);
      const rowsXml = sortedRowIndices
        .map((r) => {
          const rowCells = rowMap.get(r)!.sort((a, b) => a.col - b.col);
          const customHt = sheet.rowHeights[r];
          const htAttr = customHt ? ` ht="${customHt}" customHeight="1"` : '';
          const cellsXml = rowCells
            .map(({ col, ref }) => {
              const cell = sheet.cells[cellKey(r, col)];
              if (!cell) return '';
              const sIdxAttr = cell.style ? ` s="${reg.getStyleIndex(cell.style)}"` : '';
              if (cell.formula) {
                const fText = cell.formula.startsWith('=') ? cell.formula.slice(1) : cell.formula;
                // Only write cached <v> if verified; Excel-deferred formulas omit cached value so desktop Excel computes cleanly
                const vXml =
                  cell.formulaStatus === 'verified' && typeof cell.value === 'number'
                    ? `<v>${cell.value}</v>`
                    : cell.formulaStatus === 'verified' && typeof cell.value === 'boolean'
                    ? `<v>${cell.value ? 1 : 0}</v>`
                    : '';
                return `<c r="${ref}"${sIdxAttr}><f>${escXml(fText)}</f>${vXml}</c>`;
              }
              const val = cell.value;
              if (val === null || val === undefined || val === '') {
                return cell.style ? `<c r="${ref}"${sIdxAttr}/>` : '';
              }
              if (typeof val === 'number' && Number.isFinite(val)) {
                return `<c r="${ref}"${sIdxAttr}><v>${val}</v></c>`;
              }
              if (typeof val === 'boolean') {
                return `<c r="${ref}" t="b"${sIdxAttr}><v>${val ? 1 : 0}</v></c>`;
              }
              return `<c r="${ref}" t="inlineStr"${sIdxAttr}><is><t xml:space="preserve">${escXml(String(val))}</t></is></c>`;
            })
            .join('');
          return `<row r="${r + 1}"${htAttr}>${cellsXml}</row>`;
        })
        .join('');

      // Freeze panes
      const fp = sheet.freezePanes;
      const paneXml =
        fp.row > 0 || fp.col > 0
          ? `<pane${fp.col > 0 ? ` xSplit="${fp.col}"` : ''}${fp.row > 0 ? ` ySplit="${fp.row}"` : ''} topLeftCell="${colIndexToLetters(fp.col)}${fp.row + 1}" activePane="bottomRight" state="frozen"/>`
          : '';

      // Merge cells
      const mergeCellsXml =
        sheet.mergedRanges.length > 0
          ? `<mergeCells count="${sheet.mergedRanges.length}">${sheet.mergedRanges
              .map((m) => `<mergeCell ref="${escXml(m)}"/>`)
              .join('')}</mergeCells>`
          : '';

      // Sheet protection
      const prot = sheet.protection;
      const protectionXml = prot.sheetProtected
        ? `<sheetProtection sheet="1" objects="1" scenarios="1" sort="${prot.allowSort ? 0 : 1}" autoFilter="${
            prot.allowAutoFilter ? 0 : 1
          }" formatCells="${prot.allowFormatCells ? 0 : 1}" selectLockedCells="${
            prot.allowSelectLockedCells ? 0 : 1
          }" selectUnlockedCells="${prot.allowSelectUnlockedCells ? 0 : 1}"/>`
        : '';

      // AutoFilter (skip if already represented by table on same range)
      const autoFilterXml = sheet.autoFilter?.ref ? `<autoFilter ref="${escXml(sheet.autoFilter.ref)}"/>` : '';

      // Data Validations
      const dvXml =
        sheet.dataValidations.length > 0
          ? `<dataValidations count="${sheet.dataValidations.length}">${sheet.dataValidations
              .map((dv: ExcelDataValidationRule) => {
                const f1 = dv.type === 'list' ? `"${dv.formula1.replace(/"/g, '')}"` : dv.formula1;
                return `<dataValidation type="${dv.type}"${
                  dv.operator ? ` operator="${ooxmlOperator(dv.operator)}"` : ''
                } allowBlank="${dv.allowBlank !== false ? 1 : 0}" showInputMessage="${
                  dv.showInputMessage ? 1 : 0
                }" showErrorMessage="${dv.showErrorMessage !== false ? 1 : 0}" errorStyle="${
                  dv.errorStyle || 'stop'
                }"${dv.inputTitle ? ` promptTitle="${escXml(dv.inputTitle)}"` : ''}${
                  dv.inputMessage ? ` prompt="${escXml(dv.inputMessage)}"` : ''
                }${dv.errorTitle ? ` errorTitle="${escXml(dv.errorTitle)}"` : ''}${
                  dv.errorMessage ? ` error="${escXml(dv.errorMessage)}"` : ''
                } sqref="${escXml(dv.sqref)}"><formula1>${escXml(f1)}</formula1>${
                  dv.formula2 ? `<formula2>${escXml(dv.formula2)}</formula2>` : ''
                }</dataValidation>`;
              })
              .join('')}</dataValidations>`
          : '';

      // Conditional Formatting
      const cfXml = sheet.conditionalFormats
        .map((cf: ExcelConditionalFormatRule) => {
          let cfRuleXml = '';
          if (cf.type === 'dataBar') {
            cfRuleXml = `<cfRule type="dataBar" priority="${cf.priority}"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="${toArgb(
              cf.barColor || '#2563EB'
            )}"/></dataBar></cfRule>`;
          } else if (cf.type === 'colorScale') {
            cfRuleXml = `<cfRule type="colorScale" priority="${cf.priority}"><colorScale><cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/><color rgb="${toArgb(
              cf.scaleMinColor || '#EF4444'
            )}"/><color rgb="${toArgb(cf.scaleMidColor || '#FACC15')}"/><color rgb="${toArgb(
              cf.scaleMaxColor || '#22C55E'
            )}"/></colorScale></cfRule>`;
          } else if (cf.type === 'duplicateValues' || cf.type === 'uniqueValues') {
            const dxfId = reg.getDxfIndex(cf);
            cfRuleXml = `<cfRule type="${cf.type}" dxfId="${dxfId}" priority="${cf.priority}"/>`;
          } else if (cf.type === 'containsBlanks' || cf.type === 'notContainsBlanks') {
            const dxfId = reg.getDxfIndex(cf);
            cfRuleXml = `<cfRule type="${cf.type}" dxfId="${dxfId}" priority="${cf.priority}"/>`;
          } else if (cf.type === 'containsText') {
            const dxfId = reg.getDxfIndex(cf);
            cfRuleXml = `<cfRule type="containsText" dxfId="${dxfId}" priority="${cf.priority}" operator="containsText" text="${escXml(
              cf.text || ''
            )}"><formula>NOT(ISERROR(SEARCH("${escXml(cf.text || '')}",A1)))</formula></cfRule>`;
          } else if (cf.type === 'expression') {
            const dxfId = reg.getDxfIndex(cf);
            cfRuleXml = `<cfRule type="expression" dxfId="${dxfId}" priority="${cf.priority}"><formula>${escXml(
              (cf.formula1 || '').replace(/^=/, '')
            )}</formula></cfRule>`;
          } else {
            const dxfId = reg.getDxfIndex(cf);
            const op = cf.type === 'greaterThan' || cf.type === 'lessThan' || cf.type === 'equal' || cf.type === 'between' ? cf.type : 'equal';
            cfRuleXml = `<cfRule type="cellIs" dxfId="${dxfId}" priority="${cf.priority}" operator="${op}"><formula>${escXml(
              cf.formula1 || '0'
            )}</formula>${cf.formula2 ? `<formula>${escXml(cf.formula2)}</formula>` : ''}</cfRule>`;
          }
          return `<conditionalFormatting sqref="${escXml(cf.sqref)}">${cfRuleXml}</conditionalFormatting>`;
        })
        .join('');

      // Page Setup & Breaks
      const ps = sheet.pageSetup;
      const rowBreaksXml =
        ps.rowPageBreaks.length > 0
          ? `<rowBreaks count="${ps.rowPageBreaks.length}" manualBreakCount="${ps.rowPageBreaks.length}">${ps.rowPageBreaks
              .map((rb) => `<brk id="${rb}" max="16383" man="1"/>`)
              .join('')}</rowBreaks>`
          : '';

      const sheetPrXml = sheet.tabColor
        ? `<sheetPr><tabColor rgb="${toArgb(sheet.tabColor)}"/>${
            ps.fitToWidth > 0 || ps.fitToHeight > 0 ? '<pageSetUpPr fitToPage="1"/>' : ''
          }</sheetPr>`
        : ps.fitToWidth > 0 || ps.fitToHeight > 0
        ? `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>`
        : '';

      const dimRef = `A1:${toA1Ref(Math.max(0, maxRow), Math.max(0, maxCol))}`;
      const worksheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
           xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${sheetPrXml}
  <dimension ref="${dimRef}"/>
  <sheetViews><sheetView${sIdx === 0 ? ' tabSelected="1"' : ''} showGridLines="${ps.gridLines ? 1 : 0}" workbookViewId="0">${paneXml}</sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="16"/>
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
  ${protectionXml}
  ${autoFilterXml}
  ${mergeCellsXml}
  ${cfXml}
  ${dvXml}
  ${hyperlinkElements.length > 0 ? `<hyperlinks>${hyperlinkElements.join('')}</hyperlinks>` : ''}
  <pageMargins left="${ps.marginLeftIn}" right="${ps.marginRightIn}" top="${ps.marginTopIn}" bottom="${ps.marginBottomIn}" header="${ps.marginHeaderIn}" footer="${ps.marginFooterIn}"/>
  <pageSetup paperSize="${paperSizeCode(ps.paperSize)}" orientation="${ps.orientation}" fitToWidth="${ps.fitToWidth}" fitToHeight="${ps.fitToHeight}"/>
  <headerFooter><oddHeader>${escXml(ps.headerText)}</oddHeader><oddFooter>${escXml(ps.footerText)}</oddFooter></headerFooter>
  ${rowBreaksXml}
  ${drawingElement}
  ${tablePartElements.length > 0 ? `<tableParts count="${tablePartElements.length}">${tablePartElements.join('')}</tableParts>` : ''}
</worksheet>`;

      zip.file(`xl/worksheets/sheet${sheetNo}.xml`, worksheetXml);
      if (sheetRels.length > 0) {
        zip.file(
          `xl/worksheets/_rels/sheet${sheetNo}.xml.rels`,
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetRels.join('')}</Relationships>`
        );
      }
    }

    const stylesRelId = `rId${normalizedSheets.length + 1}`;
    workbookRels.push(
      `<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
    );

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${workbook.workbookStructureLocked ? '<workbookProtection lockStructure="1"/>' : ''}
  <sheets>
    ${normalizedSheets
      .map(
        ({ sheet, safeName }, i) =>
          `<sheet name="${escXml(safeName)}" sheetId="${i + 1}"${
            sheet.hiddenState !== 'visible' ? ` state="${sheet.hiddenState}"` : ''
          } r:id="rId${i + 1}"/>`
      )
      .join('\n    ')}
  </sheets>
  ${definedNamesXml.length > 0 ? `<definedNames>${definedNamesXml.join('')}</definedNames>` : ''}
  <calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`;

    const props = workbook.properties;
    const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
                   xmlns:dc="http://purl.org/dc/elements/1.1/"
                   xmlns:dcterms="http://purl.org/dc/terms/"
                   xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escXml(props.title || workbook.fileName)}</dc:title>
  <dc:subject>${escXml(props.subject || 'Engineering Survey Suite Workbook')}</dc:subject>
  <dc:creator>${escXml(props.author || 'Engineering Survey Suite v1.0')}</dc:creator>
  <cp:keywords>${escXml(props.keywords || 'Survey,AutoCAD,GIS,Excel')}</cp:keywords>
  <dc:description>${escXml(props.comments || '')}</dc:description>
</cp:coreProperties>`;

    const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Engineering Survey Suite v1.0 Excel Engine</Application>
  <Company>${escXml(props.company || 'Engineering Survey Suite')}</Company>
</Properties>`;

    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/package/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${contentTypesOverrides.join('\n  ')}
</Types>`;

    zip.file('[Content_Types].xml', contentTypesXml);
    zip.file('_rels/.rels', rootRelsXml);
    zip.file('docProps/core.xml', coreXml);
    zip.file('docProps/app.xml', appXml);
    zip.file('xl/styles.xml', buildStylesXml(reg));
    zip.file('xl/workbook.xml', workbookXml);
    zip.file(
      'xl/_rels/workbook.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRels.join('')}</Relationships>`
    );

    return zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  },
};
