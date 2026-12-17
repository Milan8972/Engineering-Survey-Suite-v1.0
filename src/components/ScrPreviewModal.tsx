import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2, X } from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { downloadTextFile } from '../services/cadService';

export const ScrPreviewModal: React.FC = () => {
  const { codeModal, setCodeModal, notify } = useSuite();
  const [copied, setCopied] = useState(false);

  if (!codeModal) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeModal.content);
      setCopied(true);
      notify('success', 'Copied to Clipboard', `${codeModal.fileName} content copied.`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('error', 'Copy Failed', 'Browser clipboard permission was denied.');
    }
  };

  const handleDownload = () => {
    downloadTextFile(codeModal.content, codeModal.fileName);
    notify('success', 'File Exported', `Downloaded "${codeModal.fileName}".`);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-3xl ess-panel overflow-hidden shadow-2xl">
        <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode2 className="w-4 h-4 text-blue-400 shrink-0" />
            <div className="truncate">
              <div className="text-sm font-bold leading-tight truncate">{codeModal.title}</div>
              <div className="text-[11px] text-[var(--cad-text-secondary)] truncate">{codeModal.subtitle}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCodeModal(null)}
            className="p-1 rounded hover:bg-[var(--cad-card-hover)]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 bg-[var(--cad-card)]">
          <div className="flex items-center justify-between mb-2 text-xs text-[var(--cad-text-secondary)]">
            <span>
              Output File: <strong className="font-mono text-[var(--cad-text)]">{codeModal.fileName}</strong> ({codeModal.language})
            </span>
            <span className="font-mono text-[var(--cad-text-muted)] tabular-nums">
              {codeModal.content.split(/\r?\n/).length} lines
            </span>
          </div>

          <pre className="w-full h-[360px] overflow-auto rounded bg-[#151A22] text-slate-100 p-3 text-xs font-mono border border-[var(--cad-border)] leading-relaxed">
            {codeModal.content}
          </pre>

          <div className="mt-3 flex items-center justify-between gap-2">
            <p className="text-[11px] text-[var(--cad-text-muted)]">
              {codeModal.language === 'SCR'
                ? 'Drag and drop this .scr file directly into an open AutoCAD drawing window or run SCRIPT.'
                : codeModal.language === 'DXF'
                ? 'Open directly in AutoCAD, Civil 3D, BricsCAD, or QGIS.'
                : 'Ready to save or inspect.'}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="ess-btn-white px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="ess-btn-blue px-3.5 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download {codeModal.language}
              </button>
              <button
                type="button"
                onClick={() => setCodeModal(null)}
                className="ess-btn-white px-3 py-1.5 rounded text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
