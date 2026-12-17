export type AutodeskLogLevel = 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';

export type AutodeskLogCategory =
  | 'CONNECTION'
  | 'TRANSACTION'
  | 'AUTOCAD'
  | 'CIVIL3D'
  | 'COORDINATE'
  | 'IMPORT_EXPORT'
  | 'SYSTEM'
  | 'TEST';

export interface AutodeskLogEntry {
  id: string;
  timestamp: string;
  level: AutodeskLogLevel;
  category: AutodeskLogCategory;
  source: string;
  message: string;
  details?: string;
}

const LOG_STORAGE_KEY = 'ess_v1_autodesk_logs';

class AutodeskLoggingServiceClass {
  private logs: AutodeskLogEntry[] = [];
  private listeners = new Set<() => void>();

  constructor() {
    try {
      const raw = localStorage.getItem(LOG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.logs = parsed.slice(0, 200);
      }
    } catch {
      this.logs = [];
    }
    if (this.logs.length === 0) {
      this.record('INFO', 'CONNECTION', 'AutodeskIntegrationManager', 'Central Autodesk Integration Manager initialized (Web Workspace & Host Bridge Ready).');
    }
  }

  private persist() {
    try {
      localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(this.logs.slice(0, 200)));
    } catch {
      // ignore storage quota
    }
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  record(
    level: AutodeskLogLevel,
    category: AutodeskLogCategory,
    source: string,
    message: string,
    details?: string
  ): AutodeskLogEntry {
    const entry: AutodeskLogEntry = {
      id: `alog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleTimeString(),
      level,
      category,
      source,
      message,
      details,
    };
    this.logs = [entry, ...this.logs].slice(0, 200);
    this.persist();
    this.emit();
    return entry;
  }

  getLogs(): AutodeskLogEntry[] {
    return this.logs;
  }

  clearLogs(): void {
    this.logs = [];
    this.record('INFO', 'CONNECTION', 'AutodeskLoggingService', 'Integration log buffer cleared by user.');
  }
}

export const AutodeskLoggingService = new AutodeskLoggingServiceClass();
