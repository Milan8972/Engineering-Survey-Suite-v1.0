import { ToolId } from '../../types/survey';

export interface LispPointTransferItem {
  pointId: string;
  x: number;
  y: number;
  z?: number;
  label?: string;
  layer?: string;
  code?: string;
}

export interface LispPolylineTransferItem {
  name: string;
  layer: string;
  colorAci: number;
  closed: boolean;
  vertices: Array<{ x: number; y: number; z?: number }>;
}

export interface LispTextSettingsPayload {
  layer: string;
  colorAci: number;
  textHeight: number;
  textStyle: string;
  rotationDeg: number;
  alignment: 'Left' | 'Center' | 'Middle-Center' | 'Right';
  useMText: boolean;
}

export interface AutoLispExchangeEnvelope {
  schemaVersion: '1.0';
  toolId: ToolId;
  commandName: string;
  generatedAt: string;
  exchangeFormat: 'JSON' | 'CSV';
  drawingSettings: {
    drawingName: string;
    units: string;
    coordinateSystemCode: string;
    precision: number;
    readOnly: boolean;
  };
  layers: string[];
  textSettings?: LispTextSettingsPayload;
  points: LispPointTransferItem[];
  polylines: LispPolylineTransferItem[];
  metadata?: Record<string, string | number | boolean>;
}

export interface ExchangeValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export const AutoLispDataExchangeService = {
  validateOutgoing(envelope: AutoLispExchangeEnvelope): ExchangeValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!envelope.toolId || !envelope.commandName) {
      errors.push('Missing toolId or registered AutoLISP commandName.');
    }
    if (!envelope.drawingSettings?.drawingName) {
      errors.push('Active drawing metadata is missing.');
    }

    for (let i = 0; i < envelope.points.length; i++) {
      const p = envelope.points[i];
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        errors.push(`Invalid coordinate at point index ${i} (${p.pointId || 'unnamed'}).`);
        break;
      }
    }

    for (let i = 0; i < envelope.polylines.length; i++) {
      const pl = envelope.polylines[i];
      if (pl.vertices.length < 2) {
        warnings.push(`Polyline "${pl.name}" has fewer than 2 vertices and will be skipped.`);
      }
      if (pl.vertices.some((v) => !Number.isFinite(v.x) || !Number.isFinite(v.y))) {
        errors.push(`Non-finite vertex coordinate inside polyline "${pl.name}".`);
      }
    }

    if (envelope.points.length === 0 && envelope.polylines.length === 0) {
      warnings.push('No explicit coordinates attached; generated AutoLISP routine will prompt interactively in AutoCAD.');
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  },

  serializeToJson(envelope: AutoLispExchangeEnvelope): string {
    return JSON.stringify(envelope, null, 2);
  },

  serializeToCsv(envelope: AutoLispExchangeEnvelope): string {
    const lines = ['RecordType,GroupOrLayer,PointID,EastingX,NorthingY,ElevationZ,LabelOrClosed'];
    envelope.points.forEach((p) => {
      lines.push(
        `POINT,"${p.layer || 'ESS_POINTS'}","${(p.pointId || '').replace(/"/g, '""')}",${p.x},${p.y},${p.z ?? 0},"${(p.label || '').replace(/"/g, '""')}"`
      );
    });
    envelope.polylines.forEach((pl) => {
      pl.vertices.forEach((v, idx) => {
        lines.push(
          `VERTEX,"${pl.layer}","${pl.name}_V${idx + 1}",${v.x},${v.y},${v.z ?? 0},"${pl.closed ? 'CLOSED' : 'OPEN'}"`
        );
      });
    });
    return lines.join('\n');
  },
};
