import { createSampleCadDrawing } from '../../data/toolsCatalog';
import { CadVertex } from '../../types/survey';
import { computePolylineLength2D } from '../coordinateMath';
import { AutodeskLoggingService } from './AutodeskLoggingService';

export interface Civil3DCogoPoint {
  id: string;
  pointNumber: number;
  name: string;
  easting: number;
  northing: number;
  elevation: number;
  rawDescription: string;
  pointGroup: string;
}

export interface Civil3DAlignment {
  id: string;
  name: string;
  description: string;
  startStation: number;
  length2D: number;
  vertices: CadVertex[];
  styleName: string;
}

export interface Civil3DSurfaceTriangle {
  p1: number;
  p2: number;
  p3: number;
}

export interface Civil3DSurface {
  id: string;
  name: string;
  description: string;
  points: Array<{ id: number; x: number; y: number; z: number }>;
  triangles: Civil3DSurfaceTriangle[];
  minElevation: number;
  maxElevation: number;
}

export interface Civil3DProfile {
  id: string;
  name: string;
  alignmentId: string;
  alignmentName: string;
  profileType: 'Existing Ground (EG)' | 'Design FG';
  stations: Array<{ station: number; elevation: number }>;
}

export interface Civil3DCorridor {
  id: string;
  name: string;
  alignmentId: string;
  baselineName: string;
  assemblyName: string;
  startStation: number;
  endStation: number;
  frequencyM: number;
}

export interface Civil3DFeatureLine {
  id: string;
  name: string;
  siteName: string;
  styleName: string;
  vertices: CadVertex[];
}

export interface Civil3DDocumentModel {
  cogoPoints: Civil3DCogoPoint[];
  alignments: Civil3DAlignment[];
  surfaces: Civil3DSurface[];
  profiles: Civil3DProfile[];
  corridors: Civil3DCorridor[];
  featureLines: Civil3DFeatureLine[];
}

export function createInitialCivil3DDocument(): Civil3DDocumentModel {
  const sampleDxf = createSampleCadDrawing();
  const centerline = sampleDxf.entities.find((e) => e.id === 'ent-centerline');
  const drain = sampleDxf.entities.find((e) => e.id === 'ent-drain-1');
  const clVerts = centerline?.vertices || [];
  const clLen = computePolylineLength2D(clVerts, false);

  // Build sample TIN points from centerline & edges
  const tinPts: Array<{ id: number; x: number; y: number; z: number }> = [];
  let pid = 1;
  sampleDxf.entities.forEach((e) => {
    if (e.type === 'LWPOLYLINE' && (e.layer === 'ROAD_CENTER' || e.layer === 'ROAD_EDGE') && e.vertices) {
      e.vertices.forEach((v) => {
        tinPts.push({ id: pid++, x: v.x, y: v.y, z: v.z ?? 99.0 });
      });
    }
  });

  // Construct valid non-degenerate TIN strips between Left Edge (11..20), Centerline (1..10), Right Edge (21..30)
  const triangles: Civil3DSurfaceTriangle[] = [];
  if (tinPts.length >= 30) {
    for (let i = 0; i < 9; i++) {
      const c1 = i + 1;
      const c2 = i + 2;
      const l1 = 11 + i;
      const l2 = 12 + i;
      const r1 = 21 + i;
      const r2 = 22 + i;
      triangles.push({ p1: l1, p2: c1, p3: c2 });
      triangles.push({ p1: l1, p2: c2, p3: l2 });
      triangles.push({ p1: c1, p2: r1, p3: r2 });
      triangles.push({ p1: c1, p2: r2, p3: c2 });
    }
  }

  const elevs = tinPts.map((p) => p.z);
  const minZ = elevs.length ? Math.min(...elevs) : 98.0;
  const maxZ = elevs.length ? Math.max(...elevs) : 102.0;

  // Compute stations along centerline for EG Profile
  const profileStations: Array<{ station: number; elevation: number }> = [];
  let acc = 0;
  clVerts.forEach((v, idx) => {
    if (idx > 0) {
      const prev = clVerts[idx - 1];
      acc += Math.hypot(v.x - prev.x, v.y - prev.y);
    }
    profileStations.push({ station: acc, elevation: v.z ?? 99.0 });
  });

  const cogoPoints: Civil3DCogoPoint[] = [
    { id: 'cogo-1', pointNumber: 101, name: 'BM-101', easting: 625432.657, northing: 2578342.119, elevation: 100.0, rawDescription: 'BM START TBM', pointGroup: 'Benchmarks' },
    { id: 'cogo-2', pointNumber: 102, name: 'BM-102', easting: 626248.719, northing: 2578778.646, elevation: 99.316, rawDescription: 'BM CLOSE TBM', pointGroup: 'Benchmarks' },
    { id: 'cogo-3', pointNumber: 201, name: 'EP-01', easting: 625475.420, northing: 2578384.110, elevation: 98.35, rawDescription: 'ELEC POLE', pointGroup: 'Utilities' },
    { id: 'cogo-4', pointNumber: 202, name: 'EP-02', easting: 625595.880, northing: 2578441.730, elevation: 98.98, rawDescription: 'ELEC POLE', pointGroup: 'Utilities' },
    { id: 'cogo-5', pointNumber: 203, name: 'CULV-01', easting: 625622.500, northing: 2578396.250, elevation: 98.40, rawDescription: 'BOX CULVERT', pointGroup: 'Structures' },
  ];

  return {
    cogoPoints,
    alignments: [
      {
        id: 'c3d-aln-nh16',
        name: 'NH-16_Proposed_CL',
        description: 'Primary highway centerline alignment (2D stationing)',
        startStation: 0,
        length2D: clLen,
        vertices: clVerts,
        styleName: 'Proposed Road Centerline',
      },
      {
        id: 'c3d-aln-drain',
        name: 'Stormwater_Drain_East',
        description: 'Parallel stormwater drainage alignment',
        startStation: 0,
        length2D: computePolylineLength2D(drain?.vertices || [], false),
        vertices: drain?.vertices || [],
        styleName: 'Drainage Alignment',
      },
    ],
    surfaces: [
      {
        id: 'c3d-surf-eg',
        name: 'EG_Corridor_Surface',
        description: 'Existing Ground TIN Surface across NH-16 corridor',
        points: tinPts,
        triangles,
        minElevation: minZ,
        maxElevation: maxZ,
      },
    ],
    profiles: [
      {
        id: 'c3d-prof-eg',
        name: 'EG_NH16_Profile',
        alignmentId: 'c3d-aln-nh16',
        alignmentName: 'NH-16_Proposed_CL',
        profileType: 'Existing Ground (EG)',
        stations: profileStations,
      },
      {
        id: 'c3d-prof-fg',
        name: 'Design_FG_NH16',
        alignmentId: 'c3d-aln-nh16',
        alignmentName: 'NH-16_Proposed_CL',
        profileType: 'Design FG',
        stations: profileStations.map((s) => ({ station: s.station, elevation: s.elevation + 0.45 })),
      },
    ],
    corridors: [
      {
        id: 'c3d-cor-1',
        name: 'NH-16_Dual_Carriageway',
        alignmentId: 'c3d-aln-nh16',
        baselineName: 'BL_NH16_Main',
        assemblyName: 'Typical_4Lane_Divided_Carriageway',
        startStation: 0,
        endStation: clLen,
        frequencyM: 20,
      },
    ],
    featureLines: [
      {
        id: 'c3d-fl-1',
        name: 'FL_Right_Shoulder_Breakline',
        siteName: 'NH-16 Grading Site',
        styleName: 'Shoulder Breakline',
        vertices: (sampleDxf.entities.find((e) => e.id === 'ent-edge-right')?.vertices || []),
      },
    ],
  };
}

export const Civil3DConnectionService = {
  detectInstalledVersions(): {
    versions: string[];
    managedApiPresent: boolean;
    note: string;
  } {
    const isBridge = typeof window !== 'undefined' && '__CIVIL3D_HOST_BRIDGE__' in window;
    if (isBridge) {
      return {
        versions: ['Autodesk Civil 3D 2025 (.NET Managed Host)', 'Autodesk Civil 3D 2024 (.NET Managed Host)'],
        managedApiPresent: true,
        note: 'Civil 3D Managed .NET host bridge connected.',
      };
    }
    return {
      versions: [
        'In-App Civil 3D Object Store & LandXML 1.2 Engine',
        'Civil 3D 2022–2026 Managed .NET Plug-in (Host Execution Required)',
      ],
      managedApiPresent: false,
      note: 'Civil 3D Managed .NET objects (COGO Points, Alignments, Surfaces, Profiles, Corridors) require running inside Civil 3D as an external .NET host plug-in; COM alone does not expose full Civil 3D object models. Web workspace provides live object cache & LandXML 1.2 exchange.',
    };
  },
};

export const Civil3DPointService = {
  listCogoPoints(doc: Civil3DDocumentModel): Civil3DCogoPoint[] {
    return doc.cogoPoints;
  },

  upsertCogoPoints(
    doc: Civil3DDocumentModel,
    incoming: Array<Omit<Civil3DCogoPoint, 'id'>>
  ): { nextDoc: Civil3DDocumentModel; added: number; updated: number } {
    const existing = [...doc.cogoPoints];
    let added = 0;
    let updated = 0;

    for (const pt of incoming) {
      const matchIdx = existing.findIndex(
        (e) => e.pointNumber === pt.pointNumber || e.name.toLowerCase() === pt.name.toLowerCase()
      );
      if (matchIdx >= 0) {
        existing[matchIdx] = { ...existing[matchIdx], ...pt };
        updated += 1;
      } else {
        existing.push({ id: `cogo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ...pt });
        added += 1;
      }
    }

    AutodeskLoggingService.record('SUCCESS', 'CIVIL3D', 'Civil3DPointService', `COGO Point sync: ${added} added, ${updated} updated.`);
    return { nextDoc: { ...doc, cogoPoints: existing }, added, updated };
  },
};

export const Civil3DAlignmentService = {
  listAlignments(doc: Civil3DDocumentModel): Civil3DAlignment[] {
    return doc.alignments;
  },

  getAlignmentById(doc: Civil3DDocumentModel, id: string): Civil3DAlignment | undefined {
    return doc.alignments.find((a) => a.id === id);
  },
};

export const Civil3DSurfaceService = {
  listSurfaces(doc: Civil3DDocumentModel): Civil3DSurface[] {
    return doc.surfaces;
  },

  /**
   * Real barycentric TIN triangle elevation query (x, y) -> elevation Z
   */
  findElevationAtXY(
    surface: Civil3DSurface,
    x: number,
    y: number
  ): { elevation: number | null; insideTin: boolean; note: string } {
    const ptMap = new Map(surface.points.map((p) => [p.id, p]));
    for (const tri of surface.triangles) {
      const a = ptMap.get(tri.p1);
      const b = ptMap.get(tri.p2);
      const c = ptMap.get(tri.p3);
      if (!a || !b || !c) continue;

      const denom = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
      if (Math.abs(denom) < 1e-10) continue;

      const w1 = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / denom;
      const w2 = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / denom;
      const w3 = 1 - w1 - w2;

      if (w1 >= -1e-6 && w2 >= -1e-6 && w3 >= -1e-6) {
        const z = w1 * a.z + w2 * b.z + w3 * c.z;
        return { elevation: z, insideTin: true, note: `Interpolated inside TIN triangle (${tri.p1}, ${tri.p2}, ${tri.p3})` };
      }
    }

    return { elevation: null, insideTin: false, note: 'Query point lies outside surface TIN boundary.' };
  },
};

export const Civil3DProfileService = {
  listProfiles(doc: Civil3DDocumentModel, alignmentId?: string): Civil3DProfile[] {
    return alignmentId ? doc.profiles.filter((p) => p.alignmentId === alignmentId) : doc.profiles;
  },
};

export const Civil3DCorridorService = {
  listCorridors(doc: Civil3DDocumentModel): Civil3DCorridor[] {
    return doc.corridors;
  },
};

export const Civil3DFeatureLineService = {
  listFeatureLines(doc: Civil3DDocumentModel): Civil3DFeatureLine[] {
    return doc.featureLines;
  },
};
