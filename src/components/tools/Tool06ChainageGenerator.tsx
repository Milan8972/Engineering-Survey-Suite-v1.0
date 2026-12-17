import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  Info,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { ExcelExportService } from '../../services/autodesk/CentralImportExportService';
import {
  downloadTextFile,
  generateDxfFromEntities,
  nextCadHandle,
} from '../../services/cadService';
import {
  computeLongitudinalProfileData,
  computePolylineLength2D,
  formatChainage,
  generateChainageStations,
  parseChainageInput,
} from '../../services/coordinateMath';
import { SurveySheetBridge } from '../../services/excel';
import { exportTableToPdf } from '../../services/pdfExportService';
import { CAD_COLOR_MAP, CadColorName, CadEntity, CadVertex } from '../../types/survey';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { CadCanvas, CadPreviewLine, CadPreviewPoint } from '../CadCanvas';
import { ChainageLongitudinalProfile } from './ChainageLongitudinalProfile';
import { SpreadsheetDataConnector } from '../SpreadsheetDataConnector';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

export const Tool06ChainageGenerator: React.FC = () => {
  const {
    drawing,
    civil3dDoc,
    settings,
    navigate,
    executeSafeDrawingModification,
    addReport,
    notify,
    setCodeModal,
  } = useSuite();

  const cadPolylines = useMemo(
    () => AutodeskIntegrationManager.autocad.selection.selectLightweightPolylines(drawing).supported,
    [drawing]
  );

  const civil3dAlignments = useMemo(
    () => AutodeskIntegrationManager.civil3d.alignments.listAlignments(civil3dDoc),
    [civil3dDoc]
  );

  const [sourceKind, setSourceKind] = useState<'cad' | 'civil3d' | 'imported'>('cad');
  const [selectedPolyId, setSelectedPolyId] = useState<string>(() => cadPolylines[0]?.id || '');
  const [selectedAlignmentId, setSelectedAlignmentId] = useState<string>(() => civil3dAlignments[0]?.id || '');
  const [importedVertices, setImportedVertices] = useState<CadVertex[] | null>(null);
  const [importedName, setImportedName] = useState<string>('');

  const [startChainageStr, setStartChainageStr] = useState('0+000.000');
  const [interval, setInterval] = useState<number>(100);
  const [endMode, setEndMode] = useState<'auto' | 'manual'>('auto');
  const [endChainageStr, setEndChainageStr] = useState('1+000.000');
  const [includeEndPoint, setIncludeEndPoint] = useState<boolean>(true);

  const [createPoints, setCreatePoints] = useState<boolean>(true);
  const [createMarkers, setCreateMarkers] = useState<boolean>(true);
  const [createLabels, setCreateLabels] = useState<boolean>(true);
  const [createTicks, setCreateTicks] = useState<boolean>(true);
  const [tickLength, setTickLength] = useState<number>(6.0);

  const [textHeight, setTextHeight] = useState<number>(settings.defaultTextHeight);
  const [layer, setLayer] = useState<string>('CHAINAGE');
  const [color, setColor] = useState<CadColorName>('Yellow');
  const [rotationMode, setRotationMode] = useState<'Perpendicular' | 'Parallel' | 'Fixed'>('Perpendicular');
  const [fixedAngle, setFixedAngle] = useState<number>(90);
  const [viewMode, setViewMode] = useState<'split' | 'plan' | 'profile'>('split');
  const [selectedStationIndex, setSelectedStationIndex] = useState<number | null>(null);
  const [showDesignLine, setShowDesignLine] = useState<boolean>(false);
  const [designStartRlInput, setDesignStartRlInput] = useState<string>('');
  const [designGradePctInput, setDesignGradePctInput] = useState<string>('0.40');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  const activePoly = cadPolylines.find((p) => p.id === selectedPolyId) || cadPolylines[0];
  const activeC3dAlignment = civil3dAlignments.find((a) => a.id === selectedAlignmentId) || civil3dAlignments[0];
  const alignmentVertices: CadVertex[] =
    sourceKind === 'imported' && importedVertices
      ? importedVertices
      : sourceKind === 'civil3d' && activeC3dAlignment
      ? activeC3dAlignment.vertices
      : activePoly?.vertices ?? [];
  const alignmentClosed = sourceKind === 'cad' ? Boolean(activePoly?.closed) : false;
  const alignmentTitle =
    sourceKind === 'imported' && importedName
      ? importedName
      : sourceKind === 'civil3d' && activeC3dAlignment
      ? activeC3dAlignment.name
      : activePoly?.name || activePoly?.layer || 'Active Alignment';

  const totalPlanLength = useMemo(
    () => computePolylineLength2D(alignmentVertices, alignmentClosed),
    [alignmentVertices, alignmentClosed]
  );

  const startMeters = parseChainageInput(startChainageStr);
  const endMetersManual = parseChainageInput(endChainageStr);

  const stations = useMemo(() => {
    if (!Number.isFinite(startMeters) || !Number.isFinite(interval) || interval <= 0) return [];
    const endLimit = endMode === 'manual' && Number.isFinite(endMetersManual) ? endMetersManual : null;
    return generateChainageStations(
      alignmentVertices,
      startMeters,
      interval,
      endLimit,
      includeEndPoint,
      tickLength,
      alignmentClosed
    );
  }, [alignmentVertices, startMeters, interval, endMode, endMetersManual, includeEndPoint, tickLength, alignmentClosed]);

  const parsedDesignStartRl = parseFloat(designStartRlInput);
  const parsedDesignGradePct = parseFloat(designGradePctInput);

  const longitudinalProfile = useMemo(
    () =>
      computeLongitudinalProfileData(stations, {
        enableDesignLine: showDesignLine,
        designStartRl: Number.isFinite(parsedDesignStartRl) ? parsedDesignStartRl : null,
        designGradePct: Number.isFinite(parsedDesignGradePct) ? parsedDesignGradePct : 0,
      }),
    [stations, showDesignLine, parsedDesignStartRl, parsedDesignGradePct]
  );

  useEffect(() => {
    if (stations.length > 0 && designStartRlInput.trim() === '') {
      setDesignStartRlInput(stations[0].elevation.toFixed(3));
    }
  }, [stations, designStartRlInput]);

  useEffect(() => {
    if (selectedStationIndex !== null && !stations.some((s) => s.index === selectedStationIndex)) {
      setSelectedStationIndex(null);
    }
  }, [stations, selectedStationIndex]);

  const handleLoadAlignmentFromSheet = () => {
    const { sheetName, points } = SurveySheetBridge.extractCoordinatePoints();
    const verts: CadVertex[] = [];
    for (const p of points) {
      const x = parseFloat(p.easting);
      const y = parseFloat(p.northing);
      const z = parseFloat(p.elevation);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        verts.push({ x, y, z: Number.isFinite(z) ? z : 0 });
      }
    }
    if (verts.length < 2) {
      notify('error', 'Insufficient Alignment Points', 'Data Sheet needs at least 2 valid Easting/Northing rows for an alignment.');
      return;
    }
    setImportedVertices(verts);
    setImportedName(`Data Sheet (${sheetName})`);
    setSourceKind('imported');
    AutodeskIntegrationManager.logging.record('SUCCESS', 'IMPORT_EXPORT', 'Tool 06', `Loaded ${verts.length} alignment vertices from Data Sheet "${sheetName}".`);
    notify('success', 'Alignment Loaded', `Loaded ${verts.length} alignment vertices from "${sheetName}".`);
  };

  const handlePasteAlignmentMatrix = (matrix: string[][], hadHeaders: boolean) => {
    const headers = hadHeaders ? matrix[0] : [];
    const dataRows = hadHeaders ? matrix.slice(1) : matrix;
    const findHdr = (re: RegExp, fallback: number) => {
      const idx = headers.findIndex((h) => re.test(h));
      return idx >= 0 ? idx : fallback;
    };
    const colLen = dataRows[0]?.length ?? 0;
    const eCol = hadHeaders ? findHdr(/easting|^x$|^e$/i, 1) : colLen >= 3 ? 1 : 0;
    const nCol = hadHeaders ? findHdr(/northing|^y$|^n$/i, 2) : colLen >= 3 ? 2 : 1;
    const zCol = hadHeaders ? findHdr(/elev|^rl|^z$/i, 3) : colLen >= 4 ? 3 : -1;

    const verts: CadVertex[] = [];
    for (const r of dataRows) {
      const x = parseFloat(String(r[eCol] ?? ''));
      const y = parseFloat(String(r[nCol] ?? ''));
      const z = zCol >= 0 ? parseFloat(String(r[zCol] ?? '0')) : 0;
      if (Number.isFinite(x) && Number.isFinite(y)) {
        verts.push({ x, y, z: Number.isFinite(z) ? z : 0 });
      }
    }
    if (verts.length < 2) {
      notify('error', 'Invalid Alignment Paste', 'Need at least 2 valid Easting/Northing coordinate rows.');
      return;
    }
    setImportedVertices(verts);
    setImportedName('Pasted Alignment');
    setSourceKind('imported');
    notify('success', 'Alignment Pasted', `Loaded ${verts.length} alignment vertices from clipboard.`);
  };

  const buildScr = () =>
    AutodeskIntegrationManager.autocad.polyline.generateChainageScr(stations, {
      layer: layer.trim() || 'CHAINAGE',
      color,
      textHeight,
      createPoints,
      createMarkers,
      createLabels,
      createTicks,
      rotationMode,
      fixedAngle,
    });

  const handleGenerateToAutoCad = () => {
    if (stations.length === 0) {
      notify('error', 'Cannot Generate Chainage', 'Verify alignment selection, valid start chainage, and positive interval.');
      return;
    }

    const targetLayer = layer.trim() || 'CHAINAGE';
    const newEntities: CadEntity[] = [];
    for (const st of stations) {
      if (createPoints) {
        newEntities.push({
          id: `t06-pt-${Date.now()}-${st.index}`,
          handle: nextCadHandle(),
          type: 'POINT',
          layer: targetLayer,
          color,
          x: st.easting,
          y: st.northing,
          z: st.elevation,
        });
      }
      if (createTicks) {
        newEntities.push({
          id: `t06-tk-${Date.now()}-${st.index}`,
          handle: nextCadHandle(),
          type: 'LINE',
          layer: targetLayer,
          color: 'Magenta',
          x1: st.tickStart.x,
          y1: st.tickStart.y,
          z1: st.elevation,
          x2: st.tickEnd.x,
          y2: st.tickEnd.y,
          z2: st.elevation,
        });
      }
      if (createLabels) {
        newEntities.push({
          id: `t06-lb-${Date.now()}-${st.index}`,
          handle: nextCadHandle(),
          type: 'TEXT',
          layer: targetLayer,
          color,
          x: st.tickEnd.x,
          y: st.tickEnd.y,
          z: st.elevation,
          text: st.chainageLabel,
          textHeight,
          rotation: rotationMode === 'Perpendicular' ? st.angleDeg + 90 : rotationMode === 'Parallel' ? st.angleDeg : fixedAngle,
        });
      }
    }

    const scr = buildScr();

    executeSafeDrawingModification(
      {
        operationName: `Generate ${stations.length} Chainage Stations`,
        toolSource: 'Tool 06 — AutoCAD Chainage Generator',
        affectedObjectCount: newEntities.length,
        targetLayers: [targetLayer],
        details: [
          `Stations: ${stations[0].chainageLabel} to ${stations[stations.length - 1].chainageLabel} (2D plan length: ${totalPlanLength.toFixed(3)} m)`,
          sourceKind === 'civil3d' && activeC3dAlignment ? `Source Civil 3D Alignment: ${activeC3dAlignment.name}` : 'Source: CAD Polyline / Imported Alignment',
        ],
        overwriteRisk: false,
      },
      newEntities,
      'tool06-chainage',
      () => {
        addReport({
          toolId: 'tool-06',
          toolName: 'Tool 06 — AutoCAD Chainage Generator',
          title: `Generated ${stations.length} Chainage Stations (${stations[0].chainageLabel} to ${stations[stations.length - 1].chainageLabel})`,
          summary: `2D Plan Length: ${totalPlanLength.toFixed(3)} m | Interval: ${interval} m | Layer: ${targetLayer}.`,
          recordCount: stations.length,
          status: 'Success',
          details: [
            `2D horizontal plan distance used for chainage interpolation.`,
            `Added ${newEntities.length} entities to CAD Workspace.`,
          ],
          outputFile: `${targetLayer}_Chainage.scr`,
        });

        notify('success', 'Chainage Generated', `Created ${stations.length} stations (${newEntities.length} CAD entities).`);

        setCodeModal({
          title: 'AutoCAD Chainage Generator — SCR Script',
          subtitle: `${stations.length} stations · Interval ${interval} m · 2D Plan Distance`,
          content: scr,
          fileName: `${targetLayer}_Chainage.scr`,
          language: 'SCR',
        });
      }
    );
  };

  const handleExportDxf = () => {
    if (stations.length === 0) return;
    const ents: CadEntity[] = [
      {
        id: 'aln',
        handle: nextCadHandle(),
        type: 'LWPOLYLINE',
        layer: 'ALIGNMENT',
        color: 'Yellow',
        vertices: alignmentVertices,
      },
      ...stations.map((st): CadEntity => ({
        id: `lbl-${st.index}`,
        handle: nextCadHandle(),
        type: 'TEXT',
        layer: layer || 'CHAINAGE',
        color,
        x: st.tickEnd.x,
        y: st.tickEnd.y,
        z: st.elevation,
        text: st.chainageLabel,
        textHeight,
        rotation: rotationMode === 'Perpendicular' ? st.angleDeg + 90 : st.angleDeg,
      })),
    ];
    downloadTextFile(generateDxfFromEntities(ents), `${layer}_Chainage.dxf`);
    notify('success', 'DXF Exported', `Downloaded "${layer}_Chainage.dxf".`);
  };

  const handleExportExcel = () => {
    if (stations.length === 0) {
      notify('error', 'No Stations', 'Generate chainage stations before exporting.');
      return;
    }
    const headers = [
      'Sl. No.',
      'Chainage',
      'Chainage (m)',
      'Easting (m)',
      'Northing (m)',
      'Ground RL (m)',
      'Grade (%)',
      'Segment Length (m)',
      'Cumulative Length (m)',
      ...(showDesignLine ? ['Design RL (m)', 'Cut / Fill (m)'] : []),
    ];
    const rows = longitudinalProfile.points.map((pt, idx) => {
      const s = stations[idx];
      return [
        pt.index,
        pt.chainageLabel,
        pt.chainageMeters.toFixed(3),
        pt.easting.toFixed(3),
        pt.northing.toFixed(3),
        pt.groundElevation.toFixed(3),
        pt.gradePct === null ? '-' : `${pt.gradePct >= 0 ? '+' : ''}${pt.gradePct.toFixed(2)}%`,
        pt.index === 1 ? '-' : s.segmentLength.toFixed(3),
        s.cumulativeLength.toFixed(3),
        ...(showDesignLine
          ? [
              pt.designElevation !== null ? pt.designElevation.toFixed(3) : '-',
              pt.cutFillDelta !== null ? pt.cutFillDelta.toFixed(3) : '-',
            ]
          : []),
      ];
    });
    const { summary } = longitudinalProfile;
    ExcelExportService.exportWorkbook('Chainage_Schedule.xlsx', [
      {
        name: 'Chainage_Stations',
        headers,
        rows,
      },
      {
        name: 'Longitudinal_Profile',
        headers: ['Metric', 'Value', 'Unit / Notes'],
        rows: [
          ['Alignment Source', alignmentTitle, 'Active alignment'],
          ['Station Count', summary.stationCount, 'stations'],
          ['Total 2D Plan Length', totalPlanLength.toFixed(3), 'm'],
          ['Start Ground RL', summary.startElevation.toFixed(3), 'm'],
          ['End Ground RL', summary.endElevation.toFixed(3), 'm'],
          ['Minimum Ground RL', summary.minElevation.toFixed(3), 'm'],
          ['Maximum Ground RL', summary.maxElevation.toFixed(3), 'm'],
          ['Elevation Relief Span', summary.elevationSpan.toFixed(3), 'm'],
          ['Total Climb / Drop', `+${summary.totalClimb.toFixed(3)} / -${summary.totalDrop.toFixed(3)}`, 'm'],
          ['Max Segment Grade', summary.maxAbsGradePct.toFixed(2), '%'],
          ...(showDesignLine
            ? [
                ['Design FG Start RL', Number.isFinite(parsedDesignStartRl) ? parsedDesignStartRl.toFixed(3) : '-', 'm'],
                ['Design FG Grade', Number.isFinite(parsedDesignGradePct) ? parsedDesignGradePct.toFixed(2) : '-', '%'],
                ['Section Cut Area', summary.totalCutAreaApprox.toFixed(2), 'm^2'],
                ['Section Fill Area', summary.totalFillAreaApprox.toFixed(2), 'm^2'],
              ]
            : []),
        ],
      },
    ]);
    notify('success', 'Excel Exported', `Saved "Chainage_Schedule.xlsx" (${stations.length} stations + longitudinal profile).`);
  };

  const handleExportPdf = () => {
    if (stations.length === 0) {
      notify('error', 'No Stations', 'Generate chainage stations before exporting PDF.');
      return;
    }
    const name = exportTableToPdf({
      fileName: 'Chainage_Schedule.pdf',
      title: `Alignment Chainage Schedule (${alignmentTitle})`,
      subtitle: `${stations.length} stations | 2D Length: ${totalPlanLength.toFixed(3)} m | Interval: ${interval} m`,
      headers: ['Sl.', 'Chainage', 'Easting (m)', 'Northing (m)', 'Ground RL', 'Grade %', 'Segment', 'Cumul. (m)'],
      rows: longitudinalProfile.points.map((pt, idx) => {
        const s = stations[idx];
        return [
          pt.index,
          pt.chainageLabel,
          pt.easting.toFixed(3),
          pt.northing.toFixed(3),
          pt.groundElevation.toFixed(3),
          pt.gradePct === null ? '-' : `${pt.gradePct.toFixed(2)}%`,
          pt.index === 1 ? '-' : s.segmentLength.toFixed(3),
          s.cumulativeLength.toFixed(3),
        ];
      }),
    });
    notify('success', 'PDF Exported', `Saved "${name}".`);
  };

  // Preview geometry
  const previewTickLines: CadPreviewLine[] = createTicks
    ? stations.map((st) => ({
        x1: st.tickStart.x,
        y1: st.tickStart.y,
        x2: st.tickEnd.x,
        y2: st.tickEnd.y,
        color: 'Magenta',
        strokeWidth: 1.5,
      }))
    : [];

  const previewPoints: CadPreviewPoint[] = stations.map((st) => ({
    x: st.easting,
    y: st.northing,
    label: createLabels ? st.chainageLabel : undefined,
    color: createMarkers ? 'Magenta' : color,
    rotation: rotationMode === 'Perpendicular' ? st.angleDeg + 90 : rotationMode === 'Parallel' ? st.angleDeg : fixedAngle,
    marker: createMarkers || createPoints ? 'dot' : 'none',
    radiusPx: 3.3,
  }));

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-06" variant="highway" />
      <ActiveProjectBar
        toolNumber="06"
        suggestedInputSubfolder="01_Input/DXF"
        suggestedOutputSubfolder="03_Output/DWG"
      />

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT 4 COLS: Alignment & Chainage Settings */}
          <div className="xl:col-span-4 flex flex-col gap-2.5">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">1. Select Alignment (Polyline)</div>
              <div className="p-3 space-y-2 text-xs">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-slate-700">From Active CAD Polyline:</label>
                  <select
                    value={sourceKind === 'cad' ? selectedPolyId : ''}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSourceKind('cad');
                        setSelectedPolyId(e.target.value);
                      }
                    }}
                    className="ess-input w-full text-xs"
                  >
                    {cadPolylines.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name || p.layer} ({p.vertices?.length} pts)
                      </option>
                    ))}
                  </select>

                  {civil3dAlignments.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mt-1.5 mb-0.5">
                        Or Civil 3D Alignment:
                      </label>
                      <select
                        value={sourceKind === 'civil3d' ? selectedAlignmentId : ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            setSourceKind('civil3d');
                            setSelectedAlignmentId(e.target.value);
                            setStartChainageStr(
                              formatChainage(
                                civil3dAlignments.find((a) => a.id === e.target.value)?.startStation ?? 0,
                                3
                              )
                            );
                          }
                        }}
                        className="ess-input w-full text-xs"
                      >
                        <option value="">-- Select Civil 3D Alignment --</option>
                        {civil3dAlignments.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.length2D.toFixed(1)} m · {a.vertices.length} pts)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {sourceKind === 'imported' && importedVertices && (
                    <div className="text-[11px] font-semibold text-blue-900 bg-sky-50 border border-sky-200 rounded px-2 py-1">
                      Using Spreadsheet Source: {importedName} ({importedVertices.length} pts)
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 pt-1">
                  <SpreadsheetDataConnector
                    compact
                    loadLabel="Alignment from Data Sheet"
                    pasteLabel="Paste Alignment"
                    onLoadFromSheet={handleLoadAlignmentFromSheet}
                    onPasteMatrix={handlePasteAlignmentMatrix}
                  />
                  <div className="flex justify-end">
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[11px]">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {alignmentVertices.length} pts
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. Chainage Settings</div>
              <div className="p-3 space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Starting Chainage:</label>
                    <input
                      type="text"
                      value={startChainageStr}
                      onChange={(e) => setStartChainageStr(e.target.value)}
                      className="ess-input w-full font-mono text-xs"
                      placeholder="0+000.000"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Interval (m):</label>
                    <input
                      type="number"
                      min={1}
                      step={10}
                      value={interval}
                      onChange={(e) => setInterval(parseFloat(e.target.value) || 25)}
                      className="ess-input w-full font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-slate-700">End Chainage:</div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" checked={endMode === 'auto'} onChange={() => setEndMode('auto')} />
                    <span>Auto (End of Polyline: {formatChainage((Number.isFinite(startMeters) ? startMeters : 0) + totalPlanLength, 3)})</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 cursor-pointer shrink-0">
                      <input type="radio" checked={endMode === 'manual'} onChange={() => setEndMode('manual')} />
                      <span>Manual:</span>
                    </label>
                    <input
                      type="text"
                      disabled={endMode !== 'manual'}
                      value={endChainageStr}
                      onChange={(e) => setEndChainageStr(e.target.value)}
                      className="ess-input flex-1 font-mono text-xs disabled:opacity-50"
                    />
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={includeEndPoint}
                      onChange={(e) => setIncludeEndPoint(e.target.checked)}
                    />
                    <span>Include Final Endpoint Station</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="ess-panel">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="ess-panel-header w-full px-3 py-1.5 text-xs font-bold flex items-center justify-between"
              >
                <span>Advanced Settings &amp; Label Style</span>
                {showAdvanced ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>

              {showAdvanced && (
                <div className="p-3 space-y-2 text-xs">
                  <div className="p-2 rounded bg-blue-50 border border-blue-200 text-[11px] text-blue-950 flex items-start gap-1.5">
                    <Info className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" />
                    <span>Chainage stations are computed using 2D horizontal plan distance only.</span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={createPoints} onChange={(e) => setCreatePoints(e.target.checked)} />
                      Chainage Points
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={createMarkers} onChange={(e) => setCreateMarkers(e.target.checked)} />
                      Point Markers
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={createLabels} onChange={(e) => setCreateLabels(e.target.checked)} />
                      Text Labels
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={createTicks} onChange={(e) => setCreateTicks(e.target.checked)} />
                      Perpendicular Ticks
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">Tick Len (m)</label>
                      <input
                        type="number"
                        step="1"
                        min="0.5"
                        value={tickLength}
                        onChange={(e) => setTickLength(parseFloat(e.target.value) || 5)}
                        className="ess-input w-full font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">Text Height</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        value={textHeight}
                        onChange={(e) => setTextHeight(parseFloat(e.target.value) || 2.5)}
                        className="ess-input w-full font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">Layer</label>
                      <input
                        type="text"
                        value={layer}
                        onChange={(e) => setLayer(e.target.value)}
                        className="ess-input w-full font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">Label Rotation</label>
                      <select
                        value={rotationMode}
                        onChange={(e) => setRotationMode(e.target.value as 'Perpendicular' | 'Parallel' | 'Fixed')}
                        className="ess-input w-full text-xs"
                      >
                        <option value="Perpendicular">Perpendicular</option>
                        <option value="Parallel">Parallel to Alignment</option>
                        <option value="Fixed">Fixed Angle (°)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        {rotationMode === 'Fixed' ? 'Fixed Angle (°)' : 'Color'}
                      </label>
                      {rotationMode === 'Fixed' ? (
                        <input
                          type="number"
                          value={fixedAngle}
                          onChange={(e) => setFixedAngle(parseFloat(e.target.value) || 0)}
                          className="ess-input w-full font-mono text-xs"
                        />
                      ) : (
                        <select
                          value={color}
                          onChange={(e) => setColor(e.target.value as CadColorName)}
                          className="ess-input w-full text-xs"
                        >
                          {(Object.keys(CAD_COLOR_MAP) as CadColorName[]).map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT 8 COLS: View Switcher + Alignment Preview + Longitudinal Section Profile + Chainage Table */}
          <div className="xl:col-span-8 flex flex-col gap-2.5">
            {/* Compact Desktop View Switcher */}
            <div className="ess-panel px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-700 mr-1">Workspace View:</span>
                <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5">
                  {(
                    [
                      { id: 'split', label: 'Plan + Longitudinal Profile' },
                      { id: 'profile', label: 'Profile Focus' },
                      { id: 'plan', label: '2D Plan Focus' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setViewMode(tab.id)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        viewMode === tab.id
                          ? 'bg-[#0e3875] text-white shadow-xs'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-600">
                {stations.length} stations · {totalPlanLength.toFixed(2)} m plan length
              </span>
            </div>

            {viewMode !== 'profile' && (
              <CadCanvas
                title="Alignment Preview (AutoCAD — 2D Plan Chainage)"
                polylines={
                  alignmentVertices.length >= 2
                    ? [{ points: alignmentVertices, color: 'Yellow', closed: alignmentClosed, strokeWidth: 2.6 }]
                    : []
                }
                lines={previewTickLines}
                points={previewPoints}
                heightClass={viewMode === 'plan' ? 'h-[320px]' : 'h-[205px]'}
              />
            )}

            {viewMode !== 'plan' && (
              <ChainageLongitudinalProfile
                profile={longitudinalProfile}
                alignmentTitle={alignmentTitle}
                heightPx={viewMode === 'profile' ? 320 : 210}
                selectedStationIndex={selectedStationIndex}
                onSelectStationIndex={setSelectedStationIndex}
                showDesignLine={showDesignLine}
                onToggleDesignLine={(enabled) => {
                  setShowDesignLine(enabled);
                  if (enabled && stations.length > 0 && designStartRlInput.trim() === '') {
                    setDesignStartRlInput(stations[0].elevation.toFixed(3));
                  }
                }}
                designStartRlInput={designStartRlInput}
                onDesignStartRlChange={setDesignStartRlInput}
                designGradePctInput={designGradePctInput}
                onDesignGradePctChange={setDesignGradePctInput}
                onSyncDesignToGroundStart={() => {
                  if (stations.length > 0) {
                    setDesignStartRlInput(stations[0].elevation.toFixed(3));
                  }
                }}
              />
            )}

            <div className="ess-panel flex flex-col overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">Generated Chainage Data ({stations.length} Stations)</span>
                <span className="text-[11px] font-mono tabular-nums text-amber-200">
                  Total 2D Plan Length: {totalPlanLength.toFixed(3)} m
                </span>
              </div>
              <div className="overflow-auto h-[215px]">
                <table className="ess-grid">
                  <thead>
                    <tr>
                      <th className="w-12 text-center">Sl. No.</th>
                      <th>Chainage</th>
                      <th className="text-right">Easting (m)</th>
                      <th className="text-right">Northing (m)</th>
                      <th className="text-right">Level (m)</th>
                      <th className="text-right">Grade (%)</th>
                      <th className="text-right">Segment (m)</th>
                      <th className="text-right">Cumulative (m)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {longitudinalProfile.points.map((pt, idx) => {
                      const s = stations[idx];
                      const isSelected = selectedStationIndex === pt.index;
                      return (
                        <tr
                          key={pt.index}
                          onClick={() => setSelectedStationIndex(isSelected ? null : pt.index)}
                          className={`cursor-pointer ${
                            isSelected ? 'bg-amber-50 ring-1 ring-inset ring-amber-400' : ''
                          }`}
                        >
                          <td className="text-center font-mono text-[11px]">{pt.index}</td>
                          <td className="font-mono font-bold text-blue-900">{pt.chainageLabel}</td>
                          <td className="text-right font-mono tabular-nums">{pt.easting.toFixed(3)}</td>
                          <td className="text-right font-mono tabular-nums">{pt.northing.toFixed(3)}</td>
                          <td className="text-right font-mono tabular-nums">{pt.groundElevation.toFixed(3)}</td>
                          <td
                            className={`text-right font-mono tabular-nums ${
                              pt.gradePct === null
                                ? 'text-slate-400'
                                : pt.gradePct > 0
                                ? 'text-emerald-700 font-semibold'
                                : pt.gradePct < 0
                                ? 'text-rose-700 font-semibold'
                                : 'text-slate-600'
                            }`}
                          >
                            {pt.gradePct === null
                              ? '-'
                              : `${pt.gradePct >= 0 ? '+' : ''}${pt.gradePct.toFixed(2)}%`}
                          </td>
                          <td className="text-right font-mono tabular-nums">
                            {pt.index === 1 ? '-' : s.segmentLength.toFixed(3)}
                          </td>
                          <td className="text-right font-mono tabular-nums font-semibold">
                            {s.cumulativeLength.toFixed(3)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="ess-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGenerateToAutoCad}
            disabled={stations.length === 0}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            Generate Chainage (SCR)
          </button>
          <button
            type="button"
            onClick={handleExportDxf}
            disabled={stations.length === 0}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export DXF
          </button>
          <button
            type="button"
            onClick={() =>
              setCodeModal({
                title: 'AutoCAD Chainage Generator — SCR Preview',
                subtitle: `${stations.length} stations along alignment`,
                content: buildScr(),
                fileName: `${layer}_Chainage.scr`,
                language: 'SCR',
              })
            }
            disabled={stations.length === 0}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Preview SCR
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export to Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => {
              setStartChainageStr('0+000.000');
              setInterval(100);
              setEndMode('auto');
              setIncludeEndPoint(true);
              setTickLength(6);
              setImportedVertices(null);
              notify('info', 'Reset', 'Chainage settings restored to defaults.');
            }}
            className="ess-btn-white px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="ess-btn-red px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" />
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
