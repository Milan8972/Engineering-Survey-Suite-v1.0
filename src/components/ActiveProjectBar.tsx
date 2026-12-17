import React from 'react';
import { FileSpreadsheet, FolderKanban } from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { EngineeringProject } from '../services/projectManagerService';

interface ActiveProjectBarProps {
  toolNumber: string;
  suggestedInputSubfolder?: string;
  suggestedOutputSubfolder?: string;
  onApplyProjectContext?: (proj: EngineeringProject) => void;
  onOpenInExcel?: () => void;
}

export const ActiveProjectBar: React.FC<ActiveProjectBarProps> = ({
  toolNumber,
  suggestedInputSubfolder = '01_Input/Excel',
  suggestedOutputSubfolder = '03_Output/Excel',
  onApplyProjectContext,
  onOpenInExcel,
}) => {
  const { activeProject, navigate, openProjectManager } = useSuite();

  return (
    <div className="px-3 py-1.5 rounded bg-[var(--cad-sidebar)] border border-[var(--cad-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
        <button
          type="button"
          onClick={() => openProjectManager('dashboard')}
          className="inline-flex items-center gap-1.5 font-semibold text-[var(--cad-text)] hover:text-blue-400"
          title="Switch or create active project"
        >
          <FolderKanban className="w-3.5 h-3.5 text-teal-400 shrink-0" />
          <span className="truncate max-w-[240px]">{activeProject.projectName}</span>
        </button>
        <span className="text-[var(--cad-border)]">·</span>
        <span className="font-mono text-[var(--cad-text-secondary)]">
          {activeProject.crs} ({activeProject.epsgCode})
        </span>
        <span className="text-[var(--cad-border)]">·</span>
        <span className="font-mono text-[var(--cad-text-secondary)]">{activeProject.linearUnits}</span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {onApplyProjectContext && (
          <button
            type="button"
            onClick={() => onApplyProjectContext(activeProject)}
            className="ess-btn-white px-2 py-1 rounded text-[10px] font-semibold"
            title={`Apply Tool ${toolNumber} project CRS & unit settings without silent override`}
          >
            Sync CRS/Units
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (onOpenInExcel) onOpenInExcel();
            else navigate('excel-workspace');
          }}
          className="ess-btn-white px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1"
          title="Open Integrated Excel Data Sheet (.XLSX) — Alt+X"
        >
          <FileSpreadsheet className="w-3 h-3 text-emerald-400" />
          Excel Studio
        </button>
      </div>
    </div>
  );
};
