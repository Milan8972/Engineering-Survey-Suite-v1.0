export interface LispSyntaxIssue {
  line: number;
  column: number;
  severity: 'Error' | 'Warning';
  code: string;
  message: string;
}

export interface LispSyntaxValidationResult {
  valid: boolean;
  lineCount: number;
  defunCommands: string[];
  essFunctions: string[];
  hasErrorHandler: boolean;
  hasUndoGroup: boolean;
  restoresSysvars: boolean;
  issues: LispSyntaxIssue[];
}

export type LispExecutionFailureKind =
  | 'UNTRUSTED_ROUTINE'
  | 'AUTOCAD_DISCONNECTED'
  | 'DESKTOP_HOST_UNAVAILABLE'
  | 'AUTOCAD_LT_RESTRICTED'
  | 'DOCUMENT_READ_ONLY'
  | 'ACTIVE_COMMAND_CONFLICT'
  | 'SYNTAX_ERROR'
  | 'USER_CANCELLED'
  | 'EMPTY_SELECTION';

export interface LispErrorReport {
  kind: LispExecutionFailureKind;
  title: string;
  message: string;
  lineNumber?: number;
  remediation: string;
}

/**
 * Central AutoLISP syntax validator and runtime/session error classifier.
 * Handles balanced parentheses (ignoring comments & string literals),
 * defun inspection, error traps, UNDO wrappers, and sysvar safety checks.
 */
export const AutoLispErrorHandler = {
  validateSyntax(source: string): LispSyntaxValidationResult {
    const issues: LispSyntaxIssue[] = [];
    const lines = source.split(/\r?\n/);

    if (!source.trim()) {
      issues.push({
        line: 1,
        column: 1,
        severity: 'Error',
        code: 'LSP001',
        message: 'AutoLISP source file is empty.',
      });
      return {
        valid: false,
        lineCount: lines.length,
        defunCommands: [],
        essFunctions: [],
        hasErrorHandler: false,
        hasUndoGroup: false,
        restoresSysvars: false,
        issues,
      };
    }

    const parenStack: Array<{ line: number; col: number }> = [];
    let inString = false;
    let stringStartLine = 1;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const lineStr = lines[lineIdx];
      let escaped = false;
      for (let colIdx = 0; colIdx < lineStr.length; colIdx++) {
        const ch = lineStr[colIdx];
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === '\\') {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }

        if (ch === ';') {
          break; // rest of line is comment
        }
        if (ch === '"') {
          inString = true;
          stringStartLine = lineIdx + 1;
          continue;
        }
        if (ch === '(') {
          parenStack.push({ line: lineIdx + 1, col: colIdx + 1 });
        } else if (ch === ')') {
          if (parenStack.length === 0) {
            issues.push({
              line: lineIdx + 1,
              column: colIdx + 1,
              severity: 'Error',
              code: 'LSP002',
              message: `Unexpected closing parenthesis ")" at line ${lineIdx + 1}, column ${colIdx + 1}.`,
            });
          } else {
            parenStack.pop();
          }
        }
      }
    }

    if (inString) {
      issues.push({
        line: stringStartLine,
        column: 1,
        severity: 'Error',
        code: 'LSP003',
        message: `Unterminated string literal starting on line ${stringStartLine}.`,
      });
    }

    if (parenStack.length > 0) {
      const unclosed = parenStack[parenStack.length - 1];
      issues.push({
        line: unclosed.line,
        column: unclosed.col,
        severity: 'Error',
        code: 'LSP004',
        message: `Unclosed "(" opened at line ${unclosed.line}, column ${unclosed.col} (${parenStack.length} unclosed).`,
      });
    }

    const defunMatches = Array.from(source.matchAll(/\(\s*defun\s+([cC]:[A-Za-z0-9_:-]+|[A-Za-z0-9_:-]+)/g));
    const defunCommands: string[] = [];
    const essFunctions: string[] = [];
    for (const m of defunMatches) {
      const sym = m[1];
      if (/^c:/i.test(sym)) {
        defunCommands.push(sym.toUpperCase());
      } else if (/^ESS:/i.test(sym)) {
        essFunctions.push(sym);
      }
    }

    const hasErrorHandler =
      source.includes('*error*') ||
      source.includes('ESS:ErrorTrap') ||
      source.includes('vl-catch-all-apply');
    const hasUndoGroup =
      source.includes('ESS:BeginUndo') ||
      /command[^)]*"UNDO"/i.test(source) ||
      /vla-StartUndoMark/i.test(source);
    const restoresSysvars =
      source.includes('ESS:RestoreSysVars') ||
      (source.includes('getvar') && source.includes('setvar'));

    if (defunCommands.length > 0 && !hasErrorHandler) {
      issues.push({
        line: 1,
        column: 1,
        severity: 'Warning',
        code: 'LSP101',
        message: 'Command routine has no local *error* / ESS:ErrorTrap handler to restore system variables on cancel.',
      });
    }
    if (defunCommands.length > 0 && !restoresSysvars) {
      issues.push({
        line: 1,
        column: 1,
        severity: 'Warning',
        code: 'LSP102',
        message: 'No system variable save/restore detected (e.g. CMDECHO / OSMODE).',
      });
    }

    // Check local variable scope in defuns (warn if defun has no "/" local declaration)
    lines.forEach((ln, idx) => {
      const defunNoLocals = ln.match(/\(\s*defun\s+([A-Za-z0-9_:-]+)\s*\(\s*\)/i);
      if (defunNoLocals && !ln.includes('/')) {
        issues.push({
          line: idx + 1,
          column: 1,
          severity: 'Warning',
          code: 'LSP103',
          message: `Function "${defunNoLocals[1]}" declares empty parameter list without "/" local variables.`,
        });
      }
    });

    const hasError = issues.some((i) => i.severity === 'Error');
    return {
      valid: !hasError,
      lineCount: lines.length,
      defunCommands,
      essFunctions,
      hasErrorHandler,
      hasUndoGroup,
      restoresSysvars,
      issues,
    };
  },

  classifyExecutionFailure(
    kind: LispExecutionFailureKind,
    detail?: string,
    lineNumber?: number
  ): LispErrorReport {
    switch (kind) {
      case 'UNTRUSTED_ROUTINE':
        return {
          kind,
          title: 'Untrusted AutoLISP Execution Blocked',
          message: detail || 'Confirmation is required before loading or executing generated AutoLISP routines.',
          remediation: 'Inspect the .LSP source, confirm trust in the security prompt, and then load/execute.',
        };
      case 'AUTOCAD_DISCONNECTED':
        return {
          kind,
          title: 'No Active AutoCAD Session',
          message: detail || 'AutoCAD is currently disconnected in the Central Autodesk Integration Manager.',
          remediation: 'Connect AutoCAD in Autodesk Status, or use Method B (Save .LSP & load via APPLOAD).',
        };
      case 'DESKTOP_HOST_UNAVAILABLE':
        return {
          kind,
          title: 'Desktop AutoCAD COM/.NET Host Unavailable in Browser',
          message:
            detail ||
            'Cannot inject APPLOAD or (load ...) directly into a desktop AutoCAD.exe process from a sandboxed browser.',
          remediation:
            'Download the .LSP package and run APPLOAD in desktop AutoCAD (Method B), or switch Adapter to In-App CAD Workspace to validate geometry & data exchange.',
        };
      case 'AUTOCAD_LT_RESTRICTED':
        return {
          kind,
          title: 'Restricted AutoCAD Environment Detected',
          message:
            detail ||
            'AutoCAD LT (2023 and earlier) and AutoCAD Web have restricted or disabled AutoLISP / VL-COM support.',
          remediation: 'Use Full AutoCAD 2018–2026, Civil 3D, or AutoCAD LT 2024+ (partial LISP), or export DXF/SCR.',
        };
      case 'DOCUMENT_READ_ONLY':
        return {
          kind,
          title: 'Drawing Document Locked / Read-Only',
          message: detail || 'Cannot run entity-creating AutoLISP commands while the active drawing is Read-Only.',
          remediation: 'Unlock the drawing in Autodesk Integration Status or run read-only extraction commands.',
        };
      case 'ACTIVE_COMMAND_CONFLICT':
        return {
          kind,
          title: 'AutoCAD Active Command Conflict',
          message: detail || 'Another AutoCAD command is currently active and blocks new LISP command dispatch.',
          remediation: 'Press ESC in AutoCAD to return to Command: prompt, then retry execution.',
        };
      case 'SYNTAX_ERROR':
        return {
          kind,
          title: 'AutoLISP Syntax Validation Failed',
          message: detail || 'Parentheses, string literal, or syntax structure error prevented loading.',
          lineNumber,
          remediation: lineNumber
            ? `Fix syntax issue reported near line ${lineNumber} and reload the routine.`
            : 'Inspect highlighted syntax diagnostics and reload the routine.',
        };
      case 'USER_CANCELLED':
        return {
          kind,
          title: 'Operation Cancelled by User',
          message: detail || 'Selection or prompt cancelled; *error* trap restored system variables and rolled back UNDO mark.',
          remediation: 'No drawing changes were committed.',
        };
      case 'EMPTY_SELECTION':
        return {
          kind,
          title: 'Empty Entity Selection',
          message: detail || 'No supported drawing entities matched the selection filter.',
          remediation: 'Verify layer filter or select supported AutoCAD entities.',
        };
    }
  },
};
