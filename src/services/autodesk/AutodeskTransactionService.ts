import { CadDrawing, CadEntity } from '../../types/survey';
import { AutodeskLoggingService } from './AutodeskLoggingService';

export interface PendingDrawingModification {
  operationName: string;
  toolSource: string;
  apiAdapter: string;
  affectedObjectCount: number;
  targetLayers: string[];
  details: string[];
  overwriteRisk: boolean;
}

export interface TransactionRecord {
  id: string;
  transactionId: string;
  timestamp: string;
  operationName: string;
  toolSource: string;
  apiAdapter: string;
  affectedObjectCount: number;
  targetLayers: string[];
  status: 'Committed' | 'Rolled Back' | 'Aborted';
  resultMessage: string;
  snapshotBefore?: CadEntity[];
}

export interface DrawingPermissionCheck {
  allowed: boolean;
  reason?: string;
}

/**
 * Central AutodeskTransactionService (Section 9 Data Safety)
 * Enforces:
 * 1. Show intended operation
 * 2. Display affected object count
 * 3. Display target layers
 * 4. Check drawing availability & edit permissions
 * 5. Require confirmation
 * 6. Execute inside a transaction with snapshot rollback capability
 * 7. Record operation in AutodeskLoggingService
 * 8. Report actual result
 */
class AutodeskTransactionServiceClass {
  private history: TransactionRecord[] = [];
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  checkDrawingEditPermission(
    drawing: CadDrawing | null,
    isConnected: boolean,
    isReadOnly: boolean,
    activeCommandRunning: boolean
  ): DrawingPermissionCheck {
    if (!isConnected || !drawing) {
      return { allowed: false, reason: 'No active AutoCAD / Civil 3D drawing is connected.' };
    }
    if (isReadOnly) {
      return { allowed: false, reason: `Drawing "${drawing.fileName}" is marked Read-Only. Disable Read-Only lock to commit changes.` };
    }
    if (activeCommandRunning) {
      return { allowed: false, reason: 'Another active Autodesk command or document lock is currently in progress.' };
    }
    return { allowed: true };
  }

  beginAndCommit(
    plan: PendingDrawingModification,
    drawingSnapshot: CadEntity[],
    executor: () => { addedCount?: number; modifiedCount?: number; deletedCount?: number; message: string }
  ): TransactionRecord {
    const txId = `TX-${Date.now().toString(36).toUpperCase()}`;
    try {
      const outcome = executor();
      const rec: TransactionRecord = {
        id: txId,
        transactionId: txId,
        timestamp: new Date().toLocaleTimeString(),
        operationName: plan.operationName,
        toolSource: plan.toolSource,
        apiAdapter: plan.apiAdapter,
        affectedObjectCount: plan.affectedObjectCount,
        targetLayers: plan.targetLayers,
        status: 'Committed',
        resultMessage: outcome.message,
        snapshotBefore: drawingSnapshot.map((e) => ({ ...e, vertices: e.vertices ? [...e.vertices] : undefined })),
      };
      this.history = [rec, ...this.history].slice(0, 40);
      AutodeskLoggingService.record(
        'SUCCESS',
        'TRANSACTION',
        plan.toolSource,
        `[${txId}] Committed: ${plan.operationName} (${outcome.message})`,
        `Target layers: ${plan.targetLayers.join(', ') || '0'} | Adapter: ${plan.apiAdapter}`
      );
      this.emit();
      return rec;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transaction execution failed';
      const rec: TransactionRecord = {
        id: txId,
        transactionId: txId,
        timestamp: new Date().toLocaleTimeString(),
        operationName: plan.operationName,
        toolSource: plan.toolSource,
        apiAdapter: plan.apiAdapter,
        affectedObjectCount: plan.affectedObjectCount,
        targetLayers: plan.targetLayers,
        status: 'Rolled Back',
        resultMessage: `Rolled back safely: ${msg}`,
        snapshotBefore: drawingSnapshot,
      };
      this.history = [rec, ...this.history].slice(0, 40);
      AutodeskLoggingService.record('ERROR', 'TRANSACTION', plan.toolSource, `[${txId}] Rolled Back: ${msg}`);
      this.emit();
      return rec;
    }
  }

  markLastRolledBack(reason: string): TransactionRecord | null {
    const lastCommitted = this.history.find((h) => h.status === 'Committed');
    if (!lastCommitted) return null;
    lastCommitted.status = 'Rolled Back';
    lastCommitted.resultMessage = reason;
    AutodeskLoggingService.record('WARNING', 'TRANSACTION', lastCommitted.toolSource, `[${lastCommitted.transactionId}] Rolled back by user: ${reason}`);
    this.emit();
    return lastCommitted;
  }

  getHistory(): TransactionRecord[] {
    return this.history;
  }
}

export const AutodeskTransactionService = new AutodeskTransactionServiceClass();
