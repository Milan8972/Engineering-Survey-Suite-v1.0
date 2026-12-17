export type AutoLispLogLevel = 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';

export interface AutoLispLogEntry {
  id: string;
  timestamp: string;
  level: AutoLispLogLevel;
  fileName: string;
  commandName?: string;
  lineNumber?: number;
  message: string;
  details?: string;
}

const AUTOLISP_LOG_KEY = 'ess_v1_autolisp_logs';

class AutoLispLoggingServiceClass {
  private logs: AutoLispLogEntry[] = [];
  private listeners = new Set<() => void>();

  constructor() {
    try {
      const raw = localStorage.getItem(AUTOLISP_LOG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.logs = parsed.slice(0, 250);
      }
    } catch {
      this.logs = [];
    }
    if (this.logs.length === 0) {
      this.record(
        'INFO',
        'ESS_Common.lsp',
        'AutoLISP engine initialized (Common library + Tool 01-13 templates ready).'
      );
    }
  }

  private persist() {
    try {
      localStorage.setItem(AUTOLISP_LOG_KEY, JSON.stringify(this.logs.slice(0, 250)));
    } catch {
      // ignore storage quota errors
    }
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  record(
    level: AutoLispLogLevel,
    fileName: string,
    message: string,
    options?: { commandName?: string; lineNumber?: number; details?: string }
  ): AutoLispLogEntry {
    const entry: AutoLispLogEntry = {
      id: `lsp-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString(),
      level,
      fileName,
      commandName: options?.commandName,
      lineNumber: options?.lineNumber,
      message,
      details: options?.details,
    };
    this.logs = [entry, ...this.logs].slice(0, 250);
    this.persist();
    this.emit();
    return entry;
  }

  getLogs(): AutoLispLogEntry[] {
    return this.logs;
  }

  clearLogs(): void {
    this.logs = [];
    this.persist();
    this.emit();
  }
}

export const AutoLispLoggingService = new AutoLispLoggingServiceClass();
