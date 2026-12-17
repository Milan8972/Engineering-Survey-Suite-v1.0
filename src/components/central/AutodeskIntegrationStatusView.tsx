import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Database,
  FileCode2,
  FolderOpen,
  Layers,
  Lock,
  Play,
  Plug,
  PowerOff,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Unlock,
  XCircle,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import {
  AutodeskIntegrationManager,
  IntegrationTestResult,
} from '../../services/autodesk/AutodeskIntegrationManager';
import { AutodeskApiAdapter } from '../../services/autodesk/AutoCADServices';
import { AutodeskLogEntry } from '../../services/autodesk/AutodeskLoggingService';
import { TransactionRecord } from '../../services/autodesk/AutodeskTransactionService';
import { CoordinateSystemService, LinearUnit, UnitConversionService } from '../../services/autodesk/CoordinateAndUnitServices';
import { Civil3DSurfaceService } from '../../services/autodesk/Civil3DServices';

export const AutodeskIntegrationStatusView: React.FC = () => {
  const {
    autodeskStatus,
    drawing,
    civil3dDoc,
    setActiveModal,
    notify,
    navigate,
  } = useSuite();

  const [logs, setLogs] = useState<AutodeskLogEntry[]>(() => AutodeskIntegrationManager.logging.getLogs());
  const [txHistory, setTxHistory] = useState<TransactionRecord[]>(() => AutodeskIntegrationManager.transactions.getHistory());
  const [diagResults, setDiagResults] = useState<IntegrationTestResult[] | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'civil3d' | 'api' | 'tests' | 'logs'>('overview');

  // Interactive Civil 3D Surface Elevation Query
  const [queryX, setQueryX] = useState('625525.000');
  const [queryY, setQueryY] = useState('2578376.000');
  const [surfQueryResult, setSurfQueryResult] = useState<string>('');

  useEffect(() => {
    const unsub1 = AutodeskIntegrationManager.logging.subscribe(() => {
      setLogs([...AutodeskIntegrationManager.logging.getLogs()]);
    });
    const unsub2 = AutodeskIntegrationManager.transactions.subscribe(() => {
      setTxHistory([...AutodeskIntegrationManager.transactions.getHistory()]);
    });
    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  const drawingMeta = AutodeskIntegrationManager.autocad.drawing.readDrawingMetadata(
    drawing,
    autodeskStatus.drawingUnits,
    autodeskStatus.coordinateSystem,
    autodeskStatus.isReadOnly,
    autodeskStatus.activeCommand
  );
  const layers = AutodeskIntegrationManager.autocad.layers.getLayers(drawing);
  const extents = AutodeskIntegrationManager.autocad.drawing.summarizeDrawingExtents(drawing);
  const capabilities = AutodeskIntegrationManager.getCapabilitiesMatrix();

  const handleConnectAutoCAD = () => {
    const res = AutodeskIntegrationManager.connectAutoCAD();
    notify(res.ok ? 'success' : 'warning', res.ok ? 'AutoCAD Connected' : 'Host Bridge Required', res.message);
  };

  const handleConnectCivil3D = () => {
    const res = AutodeskIntegrationManager.connectCivil3D();
    notify(res.ok ? 'success' : 'warning', res.ok ? 'Civil 3D Connected' : 'Host Plug-in Required', res.message);
  };

  const handleDisconnect = () => {
    AutodeskIntegrationManager.disconnectAll();
    notify('info', 'Autodesk Disconnected', 'Safely released active CAD & Civil 3D connections.');
  };

  const handleRefresh = () => {
    AutodeskIntegrationManager.detectApplications();
    notify('info', 'Connection Refreshed', 'Re-scanned AutoCAD & Civil 3D adapters, active drawing, units, and CRS.');
  };

  const handleRunTests = () => {
    const res = AutodeskIntegrationManager.runIntegrationDiagnostics(drawing, civil3dDoc);
    setDiagResults(res);
    setActiveSubTab('tests');
    const passed = res.filter((r) => r.passed).length;
    notify(
      passed === res.length ? 'success' : 'warning',
      'Integration Diagnostics Complete',
      `${passed} / ${res.length} tests passed across Unit, Mocked Adapter, and Workspace Integration suites.`
    );
  };

  const handleQuerySurface = () => {
    const surf = civil3dDoc.surfaces[0];
    if (!surf) return;
    const x = parseFloat(queryX);
    const y = parseFloat(queryY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      setSurfQueryResult('Enter valid Easting (X) and Northing (Y) numbers.');
      return;
    }
    const q = Civil3DSurfaceService.findElevationAtXY(surf, x, y);
    if (q.insideTin && q.elevation !== null) {
      setSurfQueryResult(`Surface "${surf.name}" Elevation = ${q.elevation.toFixed(3)} m (${q.note})`);
    } else {
      setSurfQueryResult(q.note);
    }
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      {/* Header */}
      <div className="ess-tool-header px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-lg font-extrabold text-white flex items-center gap-2">
            <Plug className="w-5 h-5 text-sky-300" />
            Autodesk Integration Status — Central AutoCAD &amp; Civil 3D Architecture
          </h1>
          <p className="text-xs text-sky-200">
            Shared application-level CAD, Civil 3D, CRS/Units, Safe Transaction &amp; Diagnostics Engine consumed by all 13 tools (01–13)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleConnectAutoCAD}
            className="ess-btn-green px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1"
          >
            <Plug className="w-3.5 h-3.5" /> Connect AutoCAD
          </button>
          <button
            type="button"
            onClick={handleConnectCivil3D}
            className="ess-btn-blue px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1"
          >
            <Layers className="w-3.5 h-3.5" /> Connect Civil 3D
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            className="ess-btn-white px-2.5 py-1.5 rounded text-xs font-bold flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5 text-blue-700" /> Refresh
          </button>
          <button
            type="button"
            onClick={handleDisconnect}
            className="ess-btn-red px-2.5 py-1.5 rounded text-xs font-bold flex items-center gap-1"
          >
            <PowerOff className="w-3.5 h-3.5" /> Disconnect
          </button>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['overview', 'Connection & Active Drawing', Activity],
              ['civil3d', `Civil 3D Objects (${civil3dDoc.cogoPoints.length} Pts / ${civil3dDoc.alignments.length} Aln)`, Layers],
              ['api', 'API Compatibility & Host Plug-in', Cpu],
              ['tests', 'Verification Test Suite', ShieldCheck],
              ['logs', `Integration Logs (${logs.length})`, Terminal],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSubTab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 border ${
                activeSubTab === id
                  ? 'bg-gradient-to-b from-[#1e74e6] to-[#114ea8] text-white border-sky-300 shadow-sm'
                  : 'bg-white text-blue-950 border-blue-200 hover:bg-blue-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('autolisp-manager')}
            className="ess-btn-white px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5 text-blue-950"
          >
            <FileCode2 className="w-3.5 h-3.5 text-blue-700" /> AutoLISP Engine
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('open-dxf')}
            className="ess-btn-blue px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-300" /> Open Active Drawing (DXF)
          </button>
          <button
            type="button"
            onClick={handleRunTests}
            className="ess-btn-green px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" /> Run Verification Tests
          </button>
        </div>
      </div>

      {/* BODY */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3">
        {activeSubTab === 'overview' && (
          <>
            {/* Status Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5 text-xs">
              <div className="ess-panel p-3 bg-white space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600">AutoCAD Connection</span>
                  <span
                    className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                      autodeskStatus.autocadConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {autodeskStatus.autocadConnected ? 'CONNECTED' : 'DISCONNECTED'}
                  </span>
                </div>
                <div className="font-extrabold text-blue-950 text-sm truncate">{autodeskStatus.autocadVersion}</div>
                <div className="text-[11px] text-slate-500">
                  Adapter: {AutodeskIntegrationManager.getAdapterLabel(autodeskStatus.selectedAdapter)}
                </div>
              </div>

              <div className="ess-panel p-3 bg-white space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600">Civil 3D Connection</span>
                  <span
                    className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                      autodeskStatus.civil3dConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {autodeskStatus.civil3dConnected ? 'CONNECTED' : 'HOST REQUIRED'}
                  </span>
                </div>
                <div className="font-extrabold text-blue-950 text-sm truncate">{autodeskStatus.civil3dVersion}</div>
                <div className="text-[11px] text-slate-500">
                  {civil3dDoc.cogoPoints.length} COGO Pts · {civil3dDoc.alignments.length} Alignments · {civil3dDoc.surfaces.length} Surface
                </div>
              </div>

              <div className="ess-panel p-3 bg-white space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600">Active Drawing</span>
                  <button
                    type="button"
                    onClick={() => AutodeskIntegrationManager.setReadOnly(!autodeskStatus.isReadOnly)}
                    className={`px-2 py-0.5 rounded font-bold text-[10px] flex items-center gap-1 ${
                      autodeskStatus.isReadOnly ? 'bg-red-100 text-red-800' : 'bg-sky-100 text-sky-900'
                    }`}
                  >
                    {autodeskStatus.isReadOnly ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    {autodeskStatus.isReadOnly ? 'READ-ONLY' : 'EDITABLE'}
                  </button>
                </div>
                <div className="font-extrabold text-blue-950 text-sm truncate">{drawingMeta.fileName}</div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {drawingMeta.entityCount} Entities · {drawingMeta.layerCount} Layers · {drawingMeta.source}
                </div>
              </div>

              <div className="ess-panel p-3 bg-white space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600">Coordinate System &amp; Units</span>
                  <span className="px-2 py-0.5 rounded font-mono font-bold text-[10px] bg-blue-100 text-blue-900">
                    {autodeskStatus.coordinateSystem.code}
                  </span>
                </div>
                <div className="font-extrabold text-blue-950 text-sm truncate">{autodeskStatus.coordinateSystem.name}</div>
                <div className="text-[11px] text-slate-500">
                  Linear Units: <strong className="text-blue-900">{autodeskStatus.drawingUnits}</strong> · Datum: {autodeskStatus.coordinateSystem.datum}
                </div>
              </div>
            </div>

            {/* Adapter & Drawing Units / CRS Configuration */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div className="ess-panel overflow-hidden">
                <div className="ess-panel-header px-3 py-2 font-bold">
                  1. Adapter Selection &amp; Environment Transparency
                </div>
                <div className="p-3 bg-white space-y-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Active Autodesk Execution Adapter</label>
                    <select
                      value={autodeskStatus.selectedAdapter}
                      onChange={(e) => {
                        const res = AutodeskIntegrationManager.setAdapter(e.target.value as AutodeskApiAdapter);
                        notify(res.ok ? 'info' : 'warning', 'Adapter Updated', res.message);
                      }}
                      className="ess-input w-full font-semibold"
                    >
                      <option value="IN_APP_CAD_WORKSPACE">In-App CAD &amp; Civil 3D Workspace (Active Web Engine)</option>
                      <option value="OFFLINE_FILE_EXCHANGE">Offline File Exchange (DXF / SCR / LandXML 1.2)</option>
                      <option value="AUTODESK_COM_HOST_BRIDGE">AutoCAD COM Automation Bridge (Requires Windows Host)</option>
                      <option value="AUTOCAD_NET_PLUGIN">AutoCAD / Civil 3D Managed .NET Plug-in (Requires Host Process)</option>
                    </select>
                  </div>

                  <div className="p-2.5 rounded bg-sky-50 border border-sky-200 text-[11px] text-sky-950 space-y-1">
                    <div><strong>AutoCAD Detection:</strong> {autodeskStatus.autocadAvailabilityNote}</div>
                    <div><strong>Civil 3D Detection:</strong> {autodeskStatus.civil3dAvailabilityNote}</div>
                  </div>
                </div>
              </div>

              <div className="ess-panel overflow-hidden">
                <div className="ess-panel-header px-3 py-2 font-bold">
                  2. Central Drawing Units &amp; Coordinate System (Shared Across Tools 01–11)
                </div>
                <div className="p-3 bg-white grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Drawing Linear Units</label>
                    <select
                      value={autodeskStatus.drawingUnits}
                      onChange={(e) => {
                        const u = e.target.value as LinearUnit;
                        AutodeskIntegrationManager.setDrawingUnits(u);
                        notify('info', 'Units Updated', `Drawing linear units set to ${u}.`);
                      }}
                      className="ess-input w-full"
                    >
                      {UnitConversionService.supportedUnits.map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Active CRS Zone (WGS84 UTM)</label>
                    <div className="flex gap-1.5">
                      <select
                        value={autodeskStatus.coordinateSystem.utmZone || 45}
                        onChange={(e) => {
                          const z = parseInt(e.target.value, 10);
                          AutodeskIntegrationManager.setCoordinateSystem(
                            CoordinateSystemService.buildWgs84Utm(
                              z,
                              autodeskStatus.coordinateSystem.hemisphere || 'N',
                              autodeskStatus.drawingUnits
                            )
                          );
                        }}
                        className="ess-input flex-1 font-mono"
                      >
                        {Array.from({ length: 60 }, (_, i) => i + 1).map((z) => (
                          <option key={z} value={z}>Zone {z}</option>
                        ))}
                      </select>
                      <select
                        value={autodeskStatus.coordinateSystem.hemisphere || 'N'}
                        onChange={(e) => {
                          const h = e.target.value as 'N' | 'S';
                          AutodeskIntegrationManager.setCoordinateSystem(
                            CoordinateSystemService.buildWgs84Utm(
                              autodeskStatus.coordinateSystem.utmZone || 45,
                              h,
                              autodeskStatus.drawingUnits
                            )
                          );
                        }}
                        className="ess-input w-16 font-mono"
                      >
                        <option value="N">N</option>
                        <option value="S">S</option>
                      </select>
                    </div>
                  </div>

                  <div className="col-span-2 p-2.5 rounded bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-700 flex flex-wrap justify-between gap-2">
                    <span>Extents X: {extents.minX.toFixed(2)} .. {extents.maxX.toFixed(2)}</span>
                    <span>Extents Y: {extents.minY.toFixed(2)} .. {extents.maxY.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Active Layers & Transaction History */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div className="ess-panel overflow-hidden">
                <div className="ess-panel-header px-3 py-2 font-bold flex items-center justify-between">
                  <span>Active Drawing Layer Inventory ({layers.length} Layers)</span>
                  <button type="button" onClick={() => navigate('tool-10')} className="text-[11px] underline text-sky-200">
                    Open Tool 10 →
                  </button>
                </div>
                <div className="bg-white max-h-56 overflow-y-auto">
                  <table className="w-full text-[11px] border-collapse">
                    <thead className="bg-[#dceaf9] text-blue-950 font-bold sticky top-0">
                      <tr>
                        <th className="px-2.5 py-1.5 text-left">Layer Name</th>
                        <th className="px-2.5 py-1.5 text-left">Entity Types</th>
                        <th className="px-2.5 py-1.5 text-right">Count</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono">
                      {layers.map((l) => (
                        <tr key={l.name}>
                          <td className="px-2.5 py-1.5 font-bold text-blue-950">{l.name}</td>
                          <td className="px-2.5 py-1.5 font-sans text-slate-600">{l.types.join(', ')}</td>
                          <td className="px-2.5 py-1.5 text-right">{l.entityCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="ess-panel overflow-hidden">
                <div className="ess-panel-header px-3 py-2 font-bold">
                  Transaction Safety Audit ({txHistory.length} Recorded Transactions)
                </div>
                <div className="bg-white max-h-56 overflow-y-auto p-2.5 space-y-1.5">
                  {txHistory.length === 0 ? (
                    <div className="text-slate-500 text-center py-6">
                      No drawing modification transactions committed yet in this session.
                    </div>
                  ) : (
                    txHistory.map((tx) => (
                      <div key={tx.transactionId} className="p-2 rounded border border-slate-200 bg-slate-50 text-[11px]">
                        <div className="flex items-center justify-between font-bold text-blue-950">
                          <span>{tx.transactionId} — {tx.operationName}</span>
                          <span className={tx.status === 'Committed' ? 'text-emerald-700' : 'text-amber-700'}>
                            {tx.status}
                          </span>
                        </div>
                        <div className="text-slate-600 mt-0.5">{tx.resultMessage}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {activeSubTab === 'civil3d' && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* COGO Points */}
              <div className="ess-panel overflow-hidden">
                <div className="ess-panel-header px-3 py-2 font-bold flex items-center justify-between">
                  <span>Civil3DPointService — COGO Points ({civil3dDoc.cogoPoints.length})</span>
                  <button type="button" onClick={() => navigate('tool-11')} className="text-[11px] underline text-sky-200">
                    Exchange with Tool 11 →
                  </button>
                </div>
                <div className="bg-white max-h-60 overflow-y-auto">
                  <table className="w-full text-[11px]">
                    <thead className="bg-[#dceaf9] text-blue-950 font-bold sticky top-0">
                      <tr>
                        <th className="px-2 py-1.5 text-left">Pt #</th>
                        <th className="px-2 py-1.5 text-left">Name</th>
                        <th className="px-2 py-1.5 text-right">Easting</th>
                        <th className="px-2 py-1.5 text-right">Northing</th>
                        <th className="px-2 py-1.5 text-right">Elev (RL)</th>
                        <th className="px-2 py-1.5 text-left">Group</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono">
                      {civil3dDoc.cogoPoints.map((pt) => (
                        <tr key={pt.id}>
                          <td className="px-2 py-1">{pt.pointNumber}</td>
                          <td className="px-2 py-1 font-sans font-bold text-blue-950">{pt.name}</td>
                          <td className="px-2 py-1 text-right">{pt.easting.toFixed(3)}</td>
                          <td className="px-2 py-1 text-right">{pt.northing.toFixed(3)}</td>
                          <td className="px-2 py-1 text-right font-bold text-emerald-800">{pt.elevation.toFixed(3)}</td>
                          <td className="px-2 py-1 font-sans">{pt.pointGroup}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Alignments, Profiles, Corridors */}
              <div className="ess-panel overflow-hidden">
                <div className="ess-panel-header px-3 py-2 font-bold flex items-center justify-between">
                  <span>Civil 3D Alignments, Profiles, Corridors &amp; Feature Lines</span>
                  <button type="button" onClick={() => navigate('tool-06')} className="text-[11px] underline text-sky-200">
                    Chainage Tool 06 →
                  </button>
                </div>
                <div className="p-3 bg-white space-y-2.5 text-[11px]">
                  <div>
                    <div className="font-bold text-blue-950 mb-1">Alignments ({civil3dDoc.alignments.length})</div>
                    {civil3dDoc.alignments.map((a) => (
                      <div key={a.id} className="p-2 rounded bg-slate-50 border border-slate-200 mb-1 flex justify-between">
                        <span className="font-bold text-slate-800">{a.name}</span>
                        <span className="font-mono">{a.vertices.length} pts · {a.length2D.toFixed(2)} m</span>
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="font-bold text-blue-950 mb-1">Profiles ({civil3dDoc.profiles.length}) &amp; Corridors ({civil3dDoc.corridors.length})</div>
                    {civil3dDoc.profiles.map((pr) => (
                      <div key={pr.id} className="p-1.5 rounded bg-sky-50 border border-sky-200 mb-1 flex justify-between">
                        <span>{pr.name} ({pr.profileType})</span>
                        <span className="font-mono">{pr.stations.length} stations</span>
                      </div>
                    ))}
                    {civil3dDoc.corridors.map((c) => (
                      <div key={c.id} className="p-1.5 rounded bg-amber-50 border border-amber-200 flex justify-between">
                        <span>Corridor: {c.name}</span>
                        <span className="font-mono">Freq {c.frequencyM} m</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Surface Elevation Query */}
            <div className="ess-panel overflow-hidden">
              <div className="ess-panel-header px-3 py-2 font-bold">
                Civil3DSurfaceService — Live TIN Surface Elevation Query
              </div>
              <div className="p-3 bg-white flex flex-wrap items-end gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Surface</label>
                  <div className="ess-input bg-slate-100 font-semibold">
                    {civil3dDoc.surfaces[0]?.name} ({civil3dDoc.surfaces[0]?.triangles.length} TIN faces)
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Query Easting (X)</label>
                  <input type="text" value={queryX} onChange={(e) => setQueryX(e.target.value)} className="ess-input w-36 font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Query Northing (Y)</label>
                  <input type="text" value={queryY} onChange={(e) => setQueryY(e.target.value)} className="ess-input w-36 font-mono" />
                </div>
                <button type="button" onClick={handleQuerySurface} className="ess-btn-green px-3.5 py-1.5 rounded font-bold">
                  Query TIN Elevation
                </button>
                {surfQueryResult && (
                  <div className="px-3 py-1.5 rounded bg-emerald-50 border border-emerald-300 font-mono font-bold text-emerald-900">
                    {surfQueryResult}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeSubTab === 'api' && (
          <div className="ess-panel overflow-hidden text-xs">
            <div className="ess-panel-header px-4 py-2 font-bold">
              Autodesk API Compatibility Matrix (COM vs AutoCAD .NET vs Civil 3D Managed .NET Host Plug-in)
            </div>
            <div className="p-3 bg-white space-y-3">
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-[11px] space-y-1">
                <div className="font-extrabold">Architectural Rule (Section 8):</div>
                <p>
                  AutoCAD COM automation provides basic document/entity dispatch on Windows but does <strong>not</strong> expose full Civil 3D object models. Full Civil 3D COGO Point, Alignment, TIN Surface, Profile, and Corridor APIs require executing inside an Autodesk-hosted Managed .NET plug-in compiled against matching version assemblies (never loading incompatible versions in one process).
                </p>
              </div>
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-[#dceaf9] text-blue-950 font-bold">
                  <tr>
                    <th className="px-3 py-2 text-left">Capability</th>
                    <th className="px-3 py-2 text-left">API Layer</th>
                    <th className="px-3 py-2 text-center">Web Workspace</th>
                    <th className="px-3 py-2 text-center">Host Plug-in</th>
                    <th className="px-3 py-2 text-left">Implementation Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {capabilities.map((cap) => (
                    <tr key={cap.feature}>
                      <td className="px-3 py-2 font-bold text-blue-950">{cap.feature}</td>
                      <td className="px-3 py-2 font-mono">{cap.apiLayer}</td>
                      <td className="px-3 py-2 text-center font-bold">
                        {cap.availableInWebWorkspace ? (
                          <span className="text-emerald-700">Available</span>
                        ) : (
                          <span className="text-slate-400">Host Only</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center font-bold">
                        {cap.requiresHostPlugin ? (
                          <span className="text-blue-700">Supported</span>
                        ) : (
                          <span className="text-slate-500">Optional</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{cap.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeSubTab === 'tests' && (
          <div className="ess-panel overflow-hidden text-xs">
            <div className="ess-panel-header px-4 py-2 font-bold flex items-center justify-between">
              <span>Section 10 — Integration &amp; Service Verification Test Suite</span>
              <button type="button" onClick={handleRunTests} className="ess-btn-green px-3 py-1 rounded text-[11px] font-bold">
                Run All Tests
              </button>
            </div>
            <div className="p-3 bg-white">
              {!diagResults ? (
                <div className="text-center py-8 space-y-2">
                  <Database className="w-8 h-8 text-blue-600 mx-auto" />
                  <p className="text-slate-600 font-semibold">
                    Click &ldquo;Run All Tests&rdquo; to execute separated Unit, Mocked Adapter, and Workspace Integration checks across coordinate math, transaction locks, CAD extraction, Civil 3D objects, and DXF serialization.
                  </p>
                </div>
              ) : (
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-[#dceaf9] text-blue-950 font-bold">
                    <tr>
                      <th className="px-2.5 py-2 text-left">ID</th>
                      <th className="px-2.5 py-2 text-left">Category</th>
                      <th className="px-2.5 py-2 text-left">Test Case</th>
                      <th className="px-2.5 py-2 text-center">Status</th>
                      <th className="px-2.5 py-2 text-right">Time</th>
                      <th className="px-2.5 py-2 text-left">Verification Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {diagResults.map((r) => (
                      <tr key={r.id}>
                        <td className="px-2.5 py-2 font-mono font-bold">{r.id}</td>
                        <td className="px-2.5 py-2 font-semibold text-blue-900">{r.category}</td>
                        <td className="px-2.5 py-2 font-bold text-slate-800">{r.name}</td>
                        <td className="px-2.5 py-2 text-center">
                          {r.passed ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-700 font-bold">
                              <XCircle className="w-3.5 h-3.5" /> FAIL
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">{r.durationMs} ms</td>
                        <td className="px-2.5 py-2 font-mono text-slate-600">{r.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {activeSubTab === 'logs' && (
          <div className="ess-panel overflow-hidden text-xs">
            <div className="ess-panel-header px-4 py-2 font-bold flex items-center justify-between">
              <span>AutodeskIntegrationManager &amp; Service Logs</span>
              <button
                type="button"
                onClick={() => AutodeskIntegrationManager.logging.clearLogs()}
                className="ess-btn-red px-2.5 py-1 rounded text-[11px] font-bold"
              >
                Clear Logs
              </button>
            </div>
            <div className="bg-[#091526] text-sky-100 p-3 font-mono text-[11px] max-h-[55vh] overflow-y-auto space-y-1.5">
              {logs.map((l) => (
                <div key={l.id} className="border-b border-slate-800 pb-1">
                  <span className="text-slate-400">[{l.timestamp}]</span>{' '}
                  <span
                    className={
                      l.level === 'ERROR'
                        ? 'text-red-400 font-bold'
                        : l.level === 'WARNING'
                        ? 'text-amber-300 font-bold'
                        : l.level === 'SUCCESS'
                        ? 'text-emerald-400 font-bold'
                        : 'text-sky-300 font-bold'
                    }
                  >
                    [{l.level}]
                  </span>{' '}
                  <span className="text-cyan-300">[{l.category}]</span>{' '}
                  <span className="text-white">{l.source}:</span> {l.message}
                  {l.details && <div className="text-slate-400 pl-4">{l.details}</div>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
