export interface CommonLispFileSpec {
  fileName: string;
  folderPath: string;
  description: string;
  exportedFunctions: string[];
  source: string;
}

const HEADER_BANNER = (fileName: string, purpose: string) => `; ============================================================================
; Engineering Survey Suite v1.0 - Central AutoLISP Library
; File: ${fileName}
; Purpose: ${purpose}
; Namespace Prefix: ESS: (avoids conflicts with AutoCAD built-ins)
; Notes: Preserves & restores system variables; uses local variable scopes.
; ============================================================================`;

/**
 * Generates the four shared Common AutoLISP modules placed under
 * EngineeringSurveySuite/AutoLISP/Common/
 */
export const AutoLispTemplateManager = {
  getCommonLibraryFiles(): CommonLispFileSpec[] {
    const commonSource = `${HEADER_BANNER('ESS_Common.lsp', 'Core safety, error trap, UNDO groups, JSON/CSV result reporting & system variables')}

(defun ESS:InitEnvironment ( / )
  ;; Safely load Visual LISP extensions when available (Full AutoCAD / LT 2024+)
  (if (not (member "vl-load-com" (atoms-family 1)))
    nil
    (vl-load-com)
  )
  (princ)
)

(defun ESS:SaveSysVars ( / )
  (list
    (cons "CMDECHO" (getvar "CMDECHO"))
    (cons "OSMODE"  (getvar "OSMODE"))
    (cons "CLAYER"  (getvar "CLAYER"))
    (cons "AUNITS"  (getvar "AUNITS"))
  )
)

(defun ESS:RestoreSysVars (saved / pair)
  (foreach pair saved
    (if (and pair (car pair) (cdr pair))
      (vl-catch-all-apply 'setvar (list (car pair) (cdr pair)))
    )
  )
  (princ)
)

(defun ESS:BeginUndo ( / doc)
  (if (and (vlax-get-acad-object)
           (setq doc (vl-catch-all-apply 'vla-get-ActiveDocument (list (vlax-get-acad-object))))
           (not (vl-catch-all-error-p doc)))
    (vl-catch-all-apply 'vla-StartUndoMark (list doc))
    (command "._UNDO" "_Begin")
  )
  (princ)
)

(defun ESS:EndUndo ( / doc)
  (if (and (vlax-get-acad-object)
           (setq doc (vl-catch-all-apply 'vla-get-ActiveDocument (list (vlax-get-acad-object))))
           (not (vl-catch-all-error-p doc)))
    (vl-catch-all-apply 'vla-EndUndoMark (list doc))
    (command "._UNDO" "_End")
  )
  (princ)
)

(defun ESS:ErrorTrap (msg savedVars / )
  (if (and msg (not (member msg '("Function cancelled" "quit / exit abort"))))
    (princ (strcat "\\n[ESS AutoLISP Error] " msg))
    (princ "\\n[ESS AutoLISP] Operation cancelled safely by user.")
  )
  (ESS:RestoreSysVars savedVars)
  (ESS:EndUndo)
  (princ)
)

(defun ESS:SafeLayerGuard (layerName / curLayer)
  (setq curLayer (tblsearch "LAYER" layerName))
  (if curLayer
    (not (= 4 (logand 4 (cdr (assoc 70 curLayer))))) ; True if not locked
    T
  )
)

(defun ESS:ReportResult (toolName statusStr countVal msgStr / )
  (princ
    (strcat
      "\\n[ESS RESULT] Tool=" toolName
      " | Status=" statusStr
      " | Entities=" (itoa countVal)
      " | " msgStr
    )
  )
  (princ)
)

(princ "\\n[ESS] ESS_Common.lsp loaded.")
(princ)
`;

    const layersSource = `${HEADER_BANNER('ESS_Layers.lsp', 'Layer creation, color assignment, validation & layer filtering')}

(defun ESS:ValidateLayer (layerName / tbl)
  (if (and layerName (= (type layerName) 'STR) (/= (vl-string-trim " " layerName) ""))
    (tblsearch "LAYER" layerName)
    nil
  )
)

(defun ESS:CreateLayer (layerName aciColor lineType / oldCmd)
  (if (not (ESS:ValidateLayer layerName))
    (progn
      (setq oldCmd (getvar "CMDECHO"))
      (setvar "CMDECHO" 0)
      (entmake
        (list
          (cons 0 "LAYER")
          (cons 100 "AcDbSymbolTableRecord")
          (cons 100 "AcDbLayerTableRecord")
          (cons 2 layerName)
          (cons 70 0)
          (cons 62 (if (and aciColor (> aciColor 0) (<= aciColor 255)) aciColor 7))
          (cons 6 (if (and lineType (tblsearch "LTYPE" lineType)) lineType "Continuous"))
        )
      )
      (setvar "CMDECHO" oldCmd)
    )
  )
  (ESS:ValidateLayer layerName)
)

(defun ESS:ListDrawingLayers ( / rec out)
  (setq rec (tblnext "LAYER" T))
  (while rec
    (setq out (cons (cdr (assoc 2 rec)) out))
    (setq rec (tblnext "LAYER"))
  )
  (reverse out)
)

(princ "\\n[ESS] ESS_Layers.lsp loaded.")
(princ)
`;

    const coordsSource = `${HEADER_BANNER('ESS_Coordinates.lsp', 'Coordinate reading, Point/Text/Polyline creation, entity property extraction & 2D distance')}

(defun ESS:CreatePoint (pt layerName aciColor / zVal)
  (if (and pt (listp pt) (>= (length pt) 2))
    (progn
      (ESS:CreateLayer layerName (if aciColor aciColor 3) "Continuous")
      (setq zVal (if (>= (length pt) 3) (caddr pt) 0.0))
      (entmakex
        (list
          (cons 0 "POINT")
          (cons 8 layerName)
          (cons 62 (if aciColor aciColor 256))
          (cons 10 (list (float (car pt)) (float (cadr pt)) (float zVal)))
        )
      )
    )
    nil
  )
)

(defun ESS:CreateText (pt textStr txtHeight rotDeg layerName aciColor styleName / rotRad zVal)
  (if (and pt textStr (/= textStr ""))
    (progn
      (ESS:CreateLayer layerName (if aciColor aciColor 2) "Continuous")
      (setq rotRad (* (/ (if rotDeg rotDeg 0.0) 180.0) pi))
      (setq zVal (if (>= (length pt) 3) (caddr pt) 0.0))
      (entmakex
        (list
          (cons 0 "TEXT")
          (cons 8 layerName)
          (cons 62 (if aciColor aciColor 256))
          (cons 10 (list (float (car pt)) (float (cadr pt)) (float zVal)))
          (cons 40 (if (and txtHeight (> txtHeight 0.0)) (float txtHeight) 2.5))
          (cons 1 textStr)
          (cons 50 rotRad)
          (cons 7 (if (and styleName (tblsearch "STYLE" styleName)) styleName "Standard"))
        )
      )
    )
    nil
  )
)

(defun ESS:CreatePolyline (ptList layerName aciColor isClosed / entData pt)
  (if (and ptList (>= (length ptList) 2))
    (progn
      (ESS:CreateLayer layerName (if aciColor aciColor 2) "Continuous")
      (setq entData
        (list
          (cons 0 "LWPOLYLINE")
          (cons 100 "AcDbEntity")
          (cons 8 layerName)
          (cons 62 (if aciColor aciColor 256))
          (cons 100 "AcDbPolyline")
          (cons 90 (length ptList))
          (cons 70 (if isClosed 1 0))
        )
      )
      (foreach pt ptList
        (setq entData (append entData (list (cons 10 (list (float (car pt)) (float (cadr pt)))))))
      )
      (entmakex entData)
    )
    nil
  )
)

(defun ESS:GetCoordinates (ent / ed etype pts item elev)
  (setq ed (entget ent))
  (setq etype (cdr (assoc 0 ed)))
  (setq pts nil)
  (cond
    ((member etype '("POINT" "TEXT" "MTEXT" "INSERT" "CIRCLE"))
      (setq pts (list (cdr (assoc 10 ed))))
    )
    ((= etype "LINE")
      (setq pts (list (cdr (assoc 10 ed)) (cdr (assoc 11 ed))))
    )
    ((= etype "LWPOLYLINE")
      (setq elev (if (assoc 38 ed) (cdr (assoc 38 ed)) 0.0))
      (foreach item ed
        (if (= (car item) 10)
          (setq pts (append pts (list (list (cadr item) (caddr item) elev))))
        )
      )
    )
  )
  pts
)

(defun ESS:MeasureDistance (p1 p2 / dx dy)
  (setq dx (- (car p2) (car p1)))
  (setq dy (- (cadr p2) (cadr p1)))
  (sqrt (+ (* dx dx) (* dy dy)))
)

(princ "\\n[ESS] ESS_Coordinates.lsp loaded.")
(princ)
`;

    const utilitiesSource = `${HEADER_BANNER('ESS_Utilities.lsp', 'Entity selection, filtering, structured JSON/CSV export & result exchange')}

(defun ESS:GetSelectedEntities (filterList promptMsg / ss i cnt out)
  (princ (strcat "\\n" promptMsg))
  (setq ss (if filterList (ssget filterList) (ssget)))
  (setq out nil)
  (if ss
    (progn
      (setq i 0 cnt (sslength ss))
      (while (< i cnt)
        (setq out (cons (ssname ss i) out))
        (setq i (1+ i))
      )
      (reverse out)
    )
    nil
  )
)

(defun ESS:FilterEntities (entList allowedTypes / out ent etype)
  (setq out nil)
  (foreach ent entList
    (setq etype (cdr (assoc 0 (entget ent))))
    (if (member etype allowedTypes)
      (setq out (cons ent out))
    )
  )
  (reverse out)
)

(defun ESS:EscapeJson (strVal / s)
  (setq s (if strVal (vl-princ-to-string strVal) ""))
  (setq s (vl-string-subst "\\\\\\\\" "\\\\" s))
  (vl-string-subst "\\\\\\"" "\\"" s)
)

(defun ESS:ExportData (filePath rowsJsonLines / fh ln)
  ;; Writes structured UTF-8/ASCII JSON exchange payload for Engineering Survey Suite C#/ResultReader
  (if (and filePath (setq fh (open filePath "w")))
    (progn
      (foreach ln rowsJsonLines
        (write-line ln fh)
      )
      (close fh)
      filePath
    )
    nil
  )
)

(princ "\\n[ESS] ESS_Utilities.lsp loaded.")
(princ)
`;

    return [
      {
        fileName: 'ESS_Common.lsp',
        folderPath: 'EngineeringSurveySuite/AutoLISP/Common',
        description: 'Error traps, UNDO groups, system variable save/restore & status reporting',
        exportedFunctions: [
          'ESS:InitEnvironment',
          'ESS:SaveSysVars',
          'ESS:RestoreSysVars',
          'ESS:BeginUndo',
          'ESS:EndUndo',
          'ESS:ErrorTrap',
          'ESS:SafeLayerGuard',
          'ESS:ReportResult',
        ],
        source: commonSource,
      },
      {
        fileName: 'ESS_Layers.lsp',
        folderPath: 'EngineeringSurveySuite/AutoLISP/Common',
        description: 'Layer validation, creation with ACI color & drawing layer enumeration',
        exportedFunctions: ['ESS:ValidateLayer', 'ESS:CreateLayer', 'ESS:ListDrawingLayers'],
        source: layersSource,
      },
      {
        fileName: 'ESS_Coordinates.lsp',
        folderPath: 'EngineeringSurveySuite/AutoLISP/Common',
        description: 'Point, Text, Polyline creation, vertex extraction & 2D horizontal distance',
        exportedFunctions: [
          'ESS:CreatePoint',
          'ESS:CreateText',
          'ESS:CreatePolyline',
          'ESS:GetCoordinates',
          'ESS:MeasureDistance',
        ],
        source: coordsSource,
      },
      {
        fileName: 'ESS_Utilities.lsp',
        folderPath: 'EngineeringSurveySuite/AutoLISP/Common',
        description: 'Entity selection, type filtering & structured JSON/CSV exchange writer',
        exportedFunctions: ['ESS:GetSelectedEntities', 'ESS:FilterEntities', 'ESS:EscapeJson', 'ESS:ExportData'],
        source: utilitiesSource,
      },
    ];
  },
};
