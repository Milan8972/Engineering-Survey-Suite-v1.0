import { ToolId } from '../../types/survey';

export interface ParsedAutoLispResult {
  valid: boolean;
  format: 'JSON' | 'CSV';
  toolId?: ToolId;
  commandName?: string;
  status: 'Success' | 'Warning' | 'Error' | 'Cancelled';
  entityCount: number;
  unsupportedCount: number;
  extractedPoints: Array<{
    pointId: string;
    x: number;
    y: number;
    z: number;
    layer: string;
    handle: string;
    entityType: string;
    closed?: boolean;
  }>;
  layerSummary: Array<{ layer: string; count: number }>;
  drawingMetadata?: {
    drawingName: string;
    units: string;
    entityTotal: number;
  };
  warnings: string[];
  errors: string[];
}

/**
 * Parses and validates structured JSON or CSV return payloads produced by
 * AutoLISP routines (ESS:ExportData), replacing fragile stdout text scraping.
 */
export const AutoLispResultReader = {
  parseStructuredResult(rawText: string): ParsedAutoLispResult {
    const trimmed = rawText.trim();
    if (!trimmed) {
      return {
        valid: false,
        format: 'JSON',
        status: 'Error',
        entityCount: 0,
        unsupportedCount: 0,
        extractedPoints: [],
        layerSummary: [],
        warnings: [],
        errors: ['Result payload is empty.'],
      };
    }

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        const arr = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed.entities)
            ? parsed.entities
            : Array.isArray(parsed.points)
              ? parsed.points
              : [];

        const extractedPoints = arr
          .map((item, idx) => {
            const rec = item as Record<string, unknown>;
            const x = Number(rec.x ?? rec.easting ?? rec.Easting ?? 0);
            const y = Number(rec.y ?? rec.northing ?? rec.Northing ?? 0);
            const z = Number(rec.z ?? rec.elevation ?? rec.Elevation ?? 0);
            if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
            return {
              pointId: String(rec.pointId ?? rec.id ?? rec.handle ?? `LSP_${idx + 1}`),
              x,
              y,
              z: Number.isFinite(z) ? z : 0,
              layer: String(rec.layer ?? '0'),
              handle: String(rec.handle ?? `H${idx + 1}`),
              entityType: String(rec.entityType ?? rec.type ?? 'POINT'),
              closed: rec.closed === undefined ? undefined : Boolean(rec.closed),
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        const layerCounts = new Map<string, number>();
        extractedPoints.forEach((p) => {
          layerCounts.set(p.layer, (layerCounts.get(p.layer) || 0) + 1);
        });

        const rawLayers = Array.isArray(parsed.layerSummary)
          ? (parsed.layerSummary as Array<Record<string, unknown>>).map((l) => ({
              layer: String(l.layer ?? '0'),
              count: Number(l.count ?? 0),
            }))
          : Array.from(layerCounts.entries()).map(([layer, count]) => ({ layer, count }));

        const rawMeta = parsed.drawingMetadata as Record<string, unknown> | undefined;

        return {
          valid: true,
          format: 'JSON',
          toolId: typeof parsed.toolId === 'string' ? (parsed.toolId as ToolId) : undefined,
          commandName: typeof parsed.commandName === 'string' ? parsed.commandName : undefined,
          status:
            parsed.status === 'Error' || parsed.status === 'Warning' || parsed.status === 'Cancelled'
              ? parsed.status
              : 'Success',
          entityCount: Number(parsed.entityCount ?? extractedPoints.length),
          unsupportedCount: Number(parsed.unsupportedCount ?? 0),
          extractedPoints,
          layerSummary: rawLayers,
          drawingMetadata: rawMeta
            ? {
                drawingName: String(rawMeta.drawingName ?? 'Unknown.dwg'),
                units: String(rawMeta.units ?? 'Metres'),
                entityTotal: Number(rawMeta.entityTotal ?? extractedPoints.length),
              }
            : undefined,
          warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String) : [],
          errors: Array.isArray(parsed.errors) ? parsed.errors.map(String) : [],
        };
      } catch (err) {
        return {
          valid: false,
          format: 'JSON',
          status: 'Error',
          entityCount: 0,
          unsupportedCount: 0,
          extractedPoints: [],
          layerSummary: [],
          warnings: [],
          errors: [err instanceof Error ? `Invalid JSON result: ${err.message}` : 'Invalid JSON result.'],
        };
      }
    }

    // Parse CSV structured output
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      return {
        valid: false,
        format: 'CSV',
        status: 'Error',
        entityCount: 0,
        unsupportedCount: 0,
        extractedPoints: [],
        layerSummary: [],
        warnings: [],
        errors: ['CSV result requires a header row and at least one coordinate row.'],
      };
    }

    const extractedPoints: ParsedAutoLispResult['extractedPoints'] = [];
    const warnings: string[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const x = Number(cols[3] ?? cols[1]);
      const y = Number(cols[4] ?? cols[2]);
      const z = Number(cols[5] ?? cols[3] ?? 0);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        warnings.push(`Skipped non-numeric CSV result row ${i + 1}.`);
        continue;
      }
      extractedPoints.push({
        pointId: cols[2] || `CSV_${i}`,
        x,
        y,
        z: Number.isFinite(z) ? z : 0,
        layer: cols[1] || '0',
        handle: `CSV${i}`,
        entityType: cols[0] || 'POINT',
      });
    }

    const layerMap = new Map<string, number>();
    extractedPoints.forEach((p) => layerMap.set(p.layer, (layerMap.get(p.layer) || 0) + 1));

    return {
      valid: extractedPoints.length > 0,
      format: 'CSV',
      status: extractedPoints.length > 0 ? 'Success' : 'Warning',
      entityCount: extractedPoints.length,
      unsupportedCount: 0,
      extractedPoints,
      layerSummary: Array.from(layerMap.entries()).map(([layer, count]) => ({ layer, count })),
      warnings,
      errors: extractedPoints.length === 0 ? ['No valid numeric coordinates found in CSV payload.'] : [],
    };
  },
};
