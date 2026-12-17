import React from 'react';
import { ArrowLeft, HelpCircle } from 'lucide-react';
import { TOOLS_CATALOG } from '../data/toolsCatalog';
import { useSuite } from '../context/SuiteContext';
import { ToolId } from '../types/survey';

interface ToolHeaderBannerProps {
  toolId: ToolId;
  variant?: 'highway' | 'gis';
}

export const ToolHeaderBanner: React.FC<ToolHeaderBannerProps> = ({ toolId }) => {
  const { goBack, setActiveModal } = useSuite();
  const tool = TOOLS_CATALOG.find((t) => t.id === toolId)!;

  return (
    <div className="ess-tool-header px-3.5 py-2 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={goBack}
          title="Back to previous screen"
          className="p-1.5 rounded bg-[var(--cad-card-alt)] hover:bg-[var(--cad-card-hover)] border border-[var(--cad-border)] text-[var(--cad-text)] transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div
          className={`w-8 h-8 rounded ${tool.badgeBg} text-white font-mono font-bold text-sm flex items-center justify-center shrink-0`}
        >
          {tool.number}
        </div>

        <div className="min-w-0">
          <h1 className="text-sm sm:text-base font-bold text-[var(--cad-text)] tracking-tight truncate">
            <span className="font-mono text-blue-400 mr-1.5">Tool {tool.number}</span>
            {tool.name}
          </h1>
          <p className="text-[11px] text-[var(--cad-text-secondary)] truncate">{tool.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setActiveModal('help')}
          title="Open Tool Help Documentation"
          className="px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 bg-[var(--cad-card-alt)] hover:bg-[var(--cad-card-hover)] border border-[var(--cad-border)] text-[var(--cad-text)] transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5 text-blue-400" />
          <span className="hidden md:inline">Help</span>
        </button>
      </div>
    </div>
  );
};
