import React from 'react';
import { Code2, FileSpreadsheet, FolderKanban, ShieldCheck } from 'lucide-react';
import { SharedValidatedDataset, useSuite } from '../context/SuiteContext';
import { EngineeringProject } from '../services/projectManagerService';
import { ToolId } from '../types/survey';

interface ActiveProjectBarProps {
  toolNumber: string;
  suggestedInputSubfolder?: string;
  suggestedOutputSubfolder?: string;
  onApplyProjectContext?: (proj: EngineeringProject) => void;
  onLoadValidatedData?: (dataset: SharedValidatedDataset) => void;
  onOpenInExcel?: () => void;
}

export const ActiveProjectBar: React.FC<ActiveProjectBarProps> = ({
  toolNumber,
  suggestedInputSubfolder = '01_Input/Excel',
  suggestedOutputSubfolder = '03_Output/Excel',
  onApplyProjectContext,
  onLoadValidatedData,
  onOpenInExcel,
}) => {
  const { activeProject, validatedDataset, navigate, openAutoLispForTool } = useSuite();
  const currentToolId = `tool-${toolNumber.padStart(2, '0')}` as ToolId;

  return (
    <div className="px-3 py-1.5 rounded-lg bg-[#e8f2fc] border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
        <button
          type="button"
          onClick={() => navigate('tool-12')}
          className="inline-flex items-center gap-1.5 font-extrabold text-blue-950 hover:text-blue-700"
          title="Open Tool 12 — Project Manager"
        >
          <FolderKanban className="w-3.5 h-3.5 text-teal-700 shrink-0" />
          <span className="truncate max-w-[220px]">{activeProject.projectName}</span>
          <span className="font-mono text-teal-800">({activeProject.projectId})</span>
        </button>
        <span className="text-slate-400">·</span>
        <span className="font-mono text-slate-700">
          {activeProject.crs} ({activeProject.epsgCode})
        </span>
        <span className="text-slate-400">·</span>
        <span className="font-mono text-slate-700">{activeProject.linearUnits}</span>
        <span className="hidden xl:inline text-slate-400">·</span>
        <span className="hidden xl:inline font-mono text-slate-500">
          In: {suggestedInputSubfolder} → Out: {suggestedOutputSubfolder}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {onApplyProjectContext && (
          <button
            type="button"
            onClick={() => onApplyProjectContext(activeProject)}
            className="ess-btn-white px-2 py-1 rounded text-[10px] font-bold text-blue-900"
            title={`Apply Tool ${toolNumber} project CRS & unit settings without silent override`}
          >
            Sync Project CRS/Units
          </button>
        )}
        {onLoadValidatedData && validatedDataset && validatedDataset.validRecords.length > 0 && (
          <button
            type="button"
            onClick={() => onLoadValidatedData(validatedDataset)}
            className="ess-btn-green px-2.5 py-1 rounded text-[10px] font-bold flex items-center gap-1"
            title={`Import ${validatedDataset.validRecords.length} clean records validated by Tool 13 (${validatedDataset.sourceFileName})`}
          >
            <ShieldCheck className="w-3 h-3" />
            Use Validated Data ({validatedDataset.validRecords.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (onOpenInExcel) onOpenInExcel();
            else navigate('excel-workspace');
          }}
          className="ess-btn-white px-2 py-1 rounded text-[10px] font-bold text-emerald-900 flex items-center gap-1"
          title="Open Central Microsoft Excel Studio (.XLSX) — Alt+X"
        >
          <FileSpreadsheet className="w-3 h-3 text-emerald-700" />
          Excel Studio
        </button>
        <button
          type="button"
          onClick={() => openAutoLispForTool(currentToolId)}
          className="ess-btn-white px-2 py-1 rounded text-[10px] font-bold text-blue-950 flex items-center gap-1"
          title={`Generate, inspect, save, or execute AutoLISP (.LSP) for Tool ${toolNumber}`}
        >
          <Code2 className="w-3 h-3 text-blue-700" />
          AutoLISP (.LSP)
        </button>
        <button
          type="button"
          onClick={() => navigate('tool-13')}
          className="ess-btn-blue px-2 py-1 rounded text-[10px] font-bold"
          title="Open Tool 13 — Survey Data Validator"
        >
          Validator
        </button>
      </div>
    </div>
  );
};
