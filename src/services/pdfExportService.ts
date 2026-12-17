import { triggerFileDownload } from './excelService';

export interface PdfTableExportOptions {
  fileName: string;
  title: string;
  subtitle?: string;
  projectLabel?: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

function escapePdfText(text: string): string {
  // Strip non-ASCII characters to safe printable ASCII for Type1 Helvetica/Courier PDF streams
  const ascii = text.replace(/[^\x20-\x7E]/g, ' ');
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function padClip(val: string, width: number, rightAlign = false): string {
  const s = val.length > width ? `${val.slice(0, Math.max(1, width - 1))}~` : val;
  return rightAlign ? s.padStart(width, ' ') : s.padEnd(width, ' ');
}

/**
 * Generates a genuine multi-page PDF 1.4 binary document with monospaced tabular columns
 * and clean engineering header/footer metadata without external dependencies.
 */
export function buildTablePdfBlob(opts: PdfTableExportOptions): Blob {
  const headers = opts.headers.length > 0 ? opts.headers : ['Column 1'];
  const colCount = headers.length;
  const maxLineChars = 108;
  const colSep = ' | ';
  const usableChars = Math.max(colCount * 6, maxLineChars - (colCount - 1) * colSep.length);
  const colWidth = Math.max(8, Math.floor(usableChars / colCount));

  const headerLine = headers.map((h) => padClip(String(h), colWidth)).join(colSep);
  const dividerLine = headers.map(() => '-'.repeat(colWidth)).join('-+-');

  const bodyLines = opts.rows.map((r) =>
    headers
      .map((_, idx) => {
        const raw = r[idx];
        const str = raw === null || raw === undefined ? '' : String(raw);
        const isNum = typeof raw === 'number' || /^-?\d+(\.\d+)?$/.test(str.trim());
        return padClip(str, colWidth, isNum);
      })
      .join(colSep)
  );

  const linesPerPage = 48;
  const rowChunks: string[][] = [];
  for (let i = 0; i < Math.max(1, bodyLines.length); i += linesPerPage) {
    rowChunks.push(bodyLines.slice(i, i + linesPerPage));
  }

  const totalPages = rowChunks.length;
  const timestamp = new Date().toLocaleString();

  // Build PDF object tree
  // 1: Catalog, 2: Pages, 3: Font Helvetica-Bold, 4: Font Courier
  // Then per page: Page obj + Content stream obj
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let p = 0; p < totalPages; p++) {
    const pageObjNum = 5 + p * 2;
    const contentObjNum = 6 + p * 2;
    pageObjNums.push(pageObjNum);

    const cmds: string[] = [];
    // Landscape Letter: 792 x 612 pt
    cmds.push('BT');
    cmds.push('/F1 13 Tf');
    cmds.push('36 576 Td');
    cmds.push(`(${escapePdfText(opts.title)}) Tj`);
    cmds.push('ET');

    if (opts.subtitle || opts.projectLabel) {
      cmds.push('BT');
      cmds.push('/F1 8.5 Tf');
      cmds.push('36 560 Td');
      const meta = [opts.projectLabel, opts.subtitle].filter(Boolean).join('  |  ');
      cmds.push(`(${escapePdfText(meta)}) Tj`);
      cmds.push('ET');
    }

    // Header rule
    cmds.push('0.2 w');
    cmds.push('36 552 m 756 552 l S');

    // Table header + divider + rows in Courier 7.8pt
    let y = 538;
    cmds.push('BT');
    cmds.push('/F2 7.8 Tf');
    cmds.push(`36 ${y} Td`);
    cmds.push(`(${escapePdfText(headerLine)}) Tj`);
    cmds.push('ET');
    y -= 10;

    cmds.push('BT');
    cmds.push('/F2 7.8 Tf');
    cmds.push(`36 ${y} Td`);
    cmds.push(`(${escapePdfText(dividerLine)}) Tj`);
    cmds.push('ET');
    y -= 11;

    for (const line of rowChunks[p]) {
      cmds.push('BT');
      cmds.push('/F2 7.8 Tf');
      cmds.push(`36 ${y} Td`);
      cmds.push(`(${escapePdfText(line)}) Tj`);
      cmds.push('ET');
      y -= 10.2;
    }

    // Footer
    cmds.push('36 34 m 756 34 l S');
    cmds.push('BT');
    cmds.push('/F1 8 Tf');
    cmds.push('36 22 Td');
    cmds.push(
      `(${escapePdfText(`Engineering Survey Suite v1.0  |  Generated: ${timestamp}  |  Page ${p + 1} of ${totalPages}`)}) Tj`
    );
    cmds.push('ET');

    const streamStr = cmds.join('\n');
    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream\nendobj\n`
    );
  }

  const fixedObjs = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`,
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`,
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`,
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n`,
  ];

  const allObjs = [...fixedObjs, ...objects];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of allObjs) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${allObjs.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= allObjs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${allObjs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function exportTableToPdf(opts: PdfTableExportOptions): string {
  const safeName = opts.fileName.toLowerCase().endsWith('.pdf') ? opts.fileName : `${opts.fileName}.pdf`;
  const blob = buildTablePdfBlob({ ...opts, fileName: safeName });
  triggerFileDownload(blob, safeName);
  return safeName;
}
