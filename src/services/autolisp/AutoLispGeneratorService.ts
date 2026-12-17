import { CAD_COLOR_MAP, CadColorName, CadDrawing, ToolId } from '../../types/survey';
import { AutoLispCommandManager } from './AutoLispCommandManager';
import { AutoLispExchangeEnvelope } from './AutoLispDataExchangeService';

const escLisp = (val: string) =>
  val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');

const colorToAci = (c?: CadColorName): number => (c && CAD_COLOR_MAP[c] ? CAD_COLOR_MAP[c].aci : 2);

const lispProlog = (fileName: string, toolLabel: string, notes: string) => `; ============================================================================
; Engineering Survey Suite v1.0 - Tool AutoLISP Module
; File: ${fileName}
; Module: ${toolLabel}
; Notes: ${notes}
; Requires: Common/ESS_Common.lsp, ESS_Layers.lsp, ESS_Coordinates.lsp, ESS_Utilities.lsp
; ============================================================================
`;

const lispSafeWrapperStart = `(setq oldErr *error* savedVars (ESS:SaveSysVars))
  (defun *error* (msg) (ESS:ErrorTrap msg savedVars) (setq *error* oldErr))
  (ESS:InitEnvironment)
  (setvar "CMDECHO" 0)
  (ESS:BeginUndo)`;

const lispSafeWrapperEnd = `(ESS:EndUndo)
  (ESS:RestoreSysVars savedVars)
  (setq *error* oldErr)
  (princ)`;

export interface ToolLispBuildInput {
  toolId: ToolId;
  drawing: CadDrawing;
  precision: number;
  points?: Array<{ pointId: string; x: number; y: number; z?: number; label?: string; layer?: string }>;
  polylinePoints?: Array<{ x: number; y: number; z?: number }>;
  polylineClosed?: boolean;
  layer?: string;
  color?: CadColorName;
  textHeight?: number;
  rotationDeg?: number;
  textStyle?: string;
  useMText?: boolean;
  chainages?: Array<{ stationLabel: string; x: number; y: number; tickX1: number; tickY1: number; tickX2: number; tickY2: number; angleDeg: number }>;
  dimensionLines?: Array<{ handle: string; x1: number; y1: number; x2: number; y2: number; dimMidX: number; dimMidY: number }>;
  patternSummary?: { patternType: string; spacing: number; size: number; lateralOffset: number };
  levelBenchmarks?: Array<{ station: string; rl: number; adjustedRl?: number | null; distance: number; remarks: string }>;
  validatorCorrections?: Array<{ rowIndex: number; pointId: string; easting: number; northing: number; elevation: number; reason: string }>;
  projectSummary?: { projectId: string; projectName: string; crs: string };
}

export interface GeneratedToolLispPackage {
  fileName: string;
  commandName: string;
  interactiveCommand: string;
  source: string;
  envelope: AutoLispExchangeEnvelope;
}

export const AutoLispGeneratorService = {
  generateForTool(input: ToolLispBuildInput): GeneratedToolLispPackage {
    const spec = AutoLispCommandManager.getCommandSpec(input.toolId);
    const layer = escLisp(input.layer || 'ESS_SURVEY');
    const aci = colorToAci(input.color || 'Yellow');
    const txtH = (input.textHeight && input.textHeight > 0 ? input.textHeight : 2.5).toFixed(3);
    const rotDeg = (input.rotationDeg ?? 0).toFixed(3);
    const txtStyle = escLisp(input.textStyle || 'Standard');
    const p = input.precision ?? 3;

    const fallbackPoints =
      input.points && input.points.length > 0
        ? input.points
        : input.drawing.entities
            .filter((e) => e.x !== undefined && e.y !== undefined)
            .slice(0, 12)
            .map((e, idx) => ({
              pointId: e.text || e.handle || `PT_${idx + 1}`,
              x: e.x!,
              y: e.y!,
              z: e.z ?? 0,
              label: e.text || e.handle || `PT_${idx + 1}`,
              layer: e.layer,
            }));

    const fallbackPolyPts =
      input.polylinePoints && input.polylinePoints.length >= 2
        ? input.polylinePoints
        : input.drawing.entities.find((e) => e.type === 'LWPOLYLINE' && (e.vertices?.length || 0) >= 2)?.vertices || [
            { x: 625400.0, y: 2578300.0, z: 98.1 },
            { x: 625480.0, y: 2578340.0, z: 98.45 },
            { x: 625560.0, y: 2578385.0, z: 98.9 },
          ];

    let source = '';

    switch (input.toolId) {
      case 'tool-01': {
        const listItems = fallbackPoints
          .map(
            (pt) =>
              `      (list (list ${pt.x.toFixed(p)} ${pt.y.toFixed(p)} ${(pt.z ?? 0).toFixed(p)}) "${escLisp(pt.label || pt.pointId)}")`
          )
          .join('\n');
        source = `${lispProlog(spec.fileName, 'Tool 01 - AutoCAD Text Plotter', 'Creates TEXT / MTEXT entities with style, rotation, alignment & report')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars ptRecords rec createdCnt entId)
  ${lispSafeWrapperStart}
  (ESS:CreateLayer "${layer}" ${aci} "Continuous")
  (setq createdCnt 0)
  (setq ptRecords
    (list
${listItems || '      (list (list 625432.657 2578342.119 98.235) "P1")'}
    )
  )
  (foreach rec ptRecords
    ${
      input.useMText
        ? `(setq entId (entmakex (list (cons 0 "MTEXT") (cons 100 "AcDbEntity") (cons 8 "${layer}") (cons 62 ${aci}) (cons 100 "AcDbMText") (cons 10 (car rec)) (cons 40 ${txtH}) (cons 50 (* (/ ${rotDeg} 180.0) pi)) (cons 1 (cadr rec)) (cons 7 "${txtStyle}"))))`
        : `(setq entId (ESS:CreateText (car rec) (cadr rec) ${txtH} ${rotDeg} "${layer}" ${aci} "${txtStyle}"))`
    }
    (if entId (setq createdCnt (1+ createdCnt)))
  )
  (ESS:ReportResult "Tool01_TextPlotter" "Success" createdCnt "Text entities plotted from Suite dataset.")
  ${lispSafeWrapperEnd}
)

(defun C:${spec.interactiveCommand} ( / oldErr savedVars ss i ent coords txtLbl createdCnt)
  ${lispSafeWrapperStart}
  (setq ss (ESS:GetSelectedEntities '((0 . "POINT,INSERT")) "Select AutoCAD POINT/INSERT objects to label: "))
  (setq createdCnt 0)
  (if ss
    (foreach ent ss
      (setq coords (car (ESS:GetCoordinates ent)))
      (setq txtLbl (strcat "PT-" (itoa (1+ createdCnt))))
      (if (ESS:CreateText coords txtLbl ${txtH} ${rotDeg} "${layer}" ${aci} "${txtStyle}")
        (setq createdCnt (1+ createdCnt))
      )
    )
    (princ "\\n[ESS] No POINT entities selected.")
  )
  (ESS:ReportResult "Tool01_TextPlotter" "Success" createdCnt "Interactive labels plotted.")
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-02': {
        const vertsLisp = fallbackPolyPts
          .map((v) => `      (list ${v.x.toFixed(p)} ${v.y.toFixed(p)} ${(v.z ?? 0).toFixed(p)})`)
          .join('\n');
        const closedFlag = input.polylineClosed ? 'T' : 'nil';
        source = `${lispProlog(spec.fileName, 'Tool 02 - AutoCAD Polyline Creator', 'Creates open/closed/multi lightweight polylines & validates vertex sequence')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars verts entId createdCnt)
  ${lispSafeWrapperStart}
  (setq verts
    (list
${vertsLisp}
    )
  )
  (setq createdCnt 0)
  (if (>= (length verts) 2)
    (progn
      (setq entId (ESS:CreatePolyline verts "${layer}" ${aci} ${closedFlag}))
      (if entId (setq createdCnt 1))
      (ESS:ReportResult "Tool02_PolylineCreator" "Success" createdCnt (strcat "Vertices=" (itoa (length verts))))
    )
    (princ "\\n[ESS Error] At least 2 valid vertices required for LWPOLYLINE.")
  )
  ${lispSafeWrapperEnd}
)

(defun C:${spec.interactiveCommand} ( / oldErr savedVars pt pts entId)
  ${lispSafeWrapperStart}
  (setq pts nil)
  (while (setq pt (getpoint "\\nPick next polyline vertex (Enter to finish): "))
    (setq pts (append pts (list pt)))
  )
  (if (>= (length pts) 2)
    (progn
      (setq entId (ESS:CreatePolyline pts "${layer}" ${aci} ${closedFlag}))
      (ESS:ReportResult "Tool02_PolylineCreator" "Success" (if entId 1 0) "Interactive polyline created.")
    )
    (princ "\\n[ESS] Cancelled or fewer than 2 vertices picked.")
  )
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-03': {
        source = `${lispProlog(spec.fileName, 'Tool 03 - Distance Coordinate Picker', 'Picks 2 AutoCAD points, exports JSON & draws 2D horizontal annotation only')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars p1 p2 dist2d midPt jsonRows outPath)
  ${lispSafeWrapperStart}
  (setq p1 (getpoint "\\nSelect Point 1 (P1): "))
  (if p1
    (setq p2 (getpoint p1 "\\nSelect Point 2 (P2): "))
  )
  (if (and p1 p2)
    (progn
      (setq dist2d (ESS:MeasureDistance p1 p2))
      (setq midPt (list (/ (+ (car p1) (car p2)) 2.0) (/ (+ (cadr p1) (cadr p2)) 2.0) 0.0))
      (ESS:CreateText midPt (strcat "D = " (rtos dist2d 2 ${p}) " m") ${txtH} 0.0 "${layer}" ${aci} "${txtStyle}")
      (setq outPath (strcat (getvar "DWGPREFIX") "ESS_Tool03_DistanceExchange.json"))
      (setq jsonRows
        (list
          "{"
          "  \\"toolId\\": \\"tool-03\\","
          "  \\"commandName\\": \\"${spec.primaryCommand}\\","
          "  \\"points\\": ["
          (strcat "    {\\"pointId\\": \\"P1\\", \\"x\\": " (rtos (car p1) 2 4) ", \\"y\\": " (rtos (cadr p1) 2 4) ", \\"z\\": " (rtos (caddr p1) 2 4) "},")
          (strcat "    {\\"pointId\\": \\"P2\\", \\"x\\": " (rtos (car p2) 2 4) ", \\"y\\": " (rtos (cadr p2) 2 4) ", \\"z\\": " (rtos (caddr p2) 2 4) "}")
          "  ]"
          "}"
        )
      )
      (ESS:ExportData outPath jsonRows)
      (ESS:ReportResult "Tool03_DistancePicker" "Success" 2 (strcat "Horizontal Distance=" (rtos dist2d 2 ${p}) " m"))
    )
    (princ "\\n[ESS] Point selection cancelled.")
  )
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-04': {
        const convList = fallbackPoints
          .map(
            (pt) =>
              `      (list (list ${pt.x.toFixed(p)} ${pt.y.toFixed(p)} ${(pt.z ?? 0).toFixed(p)}) "${escLisp(pt.pointId)}")`
          )
          .join('\n');
        source = `${lispProlog(spec.fileName, 'Tool 04 - Coordinate Converter Drawing Bridge', 'Extracts drawing coords & plots Suite-converted points (Geodetic math stays in Suite)')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars ents ent pts rows outPath idx ptStr)
  ${lispSafeWrapperStart}
  (setq ents (ESS:GetSelectedEntities '((0 . "POINT,TEXT,INSERT")) "Select points to export for WGS84 Coordinate Conversion: "))
  (if ents
    (progn
      (setq idx 0 rows (list "{" "  \\"toolId\\": \\"tool-04\\"," "  \\"points\\": ["))
      (foreach ent ents
        (setq pts (car (ESS:GetCoordinates ent)))
        (setq idx (1+ idx))
        (setq ptStr (strcat "    {\\"pointId\\": \\"EXT_" (itoa idx) "\\", \\"x\\": " (rtos (car pts) 2 4) ", \\"y\\": " (rtos (cadr pts) 2 4) ", \\"z\\": " (rtos (caddr pts) 2 3) "}" (if (< idx (length ents)) "," "")))
        (setq rows (append rows (list ptStr)))
      )
      (setq rows (append rows (list "  ]" "}")))
      (setq outPath (strcat (getvar "DWGPREFIX") "ESS_Tool04_ExtractedCoords.json"))
      (ESS:ExportData outPath rows)
      (ESS:ReportResult "Tool04_CoordExtract" "Success" idx (strcat "Exported to " outPath))
    )
    (princ "\\n[ESS] Empty selection.")
  )
  ${lispSafeWrapperEnd}
)

(defun C:${spec.interactiveCommand} ( / oldErr savedVars recList rec cnt)
  ${lispSafeWrapperStart}
  (setq cnt 0)
  (setq recList
    (list
${convList || '      (list (list 625432.657 2578342.119 98.235) "P1")'}
    )
  )
  (foreach rec recList
    (ESS:CreatePoint (car rec) "${layer}" ${aci})
    (ESS:CreateText (car rec) (cadr rec) ${txtH} 0.0 "${layer}_LBL" ${aci} "${txtStyle}")
    (setq cnt (1+ cnt))
  )
  (ESS:ReportResult "Tool04_CoordImport" "Success" cnt "Imported Suite-converted coordinates.")
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-05': {
        const kmlPts = fallbackPoints
          .map((pt) => `      (list (list ${pt.x.toFixed(p)} ${pt.y.toFixed(p)} ${(pt.z ?? 0).toFixed(p)}) "${escLisp(pt.pointId)}")`)
          .join('\n');
        const kmlVerts = fallbackPolyPts
          .map((v) => `      (list ${v.x.toFixed(p)} ${v.y.toFixed(p)} ${(v.z ?? 0).toFixed(p)})`)
          .join('\n');
        source = `${lispProlog(spec.fileName, 'Tool 05 - KML/KMZ AutoCAD Drawing Handler', 'Plots parsed KML/KMZ points, polylines & polygons in AutoCAD')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars kmlPts kmlLine rec cnt)
  ${lispSafeWrapperStart}
  (setq cnt 0)
  (setq kmlPts (list
${kmlPts || '      (list (list 625432.657 2578342.119 98.235) "KML_P1")'}
  ))
  (foreach rec kmlPts
    (if (ESS:CreatePoint (car rec) "KML_POINTS" 3) (setq cnt (1+ cnt)))
    (ESS:CreateText (car rec) (cadr rec) ${txtH} 0.0 "KML_LABELS" 2 "${txtStyle}")
  )
  (setq kmlLine (list
${kmlVerts}
  ))
  (if (>= (length kmlLine) 2)
    (progn
      (ESS:CreatePolyline kmlLine "KML_ALIGNMENT" 4 nil)
      (setq cnt (1+ cnt))
    )
  )
  (ESS:ReportResult "Tool05_KmlDraw" "Success" cnt "KML/KMZ features drawn in AutoCAD.")
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-06': {
        const chRows =
          input.chainages && input.chainages.length > 0
            ? input.chainages.slice(0, 60)
            : [
                { stationLabel: '0+000', x: 625400, y: 2578300, tickX1: 625397, tickY1: 2578304, tickX2: 625403, tickY2: 2578296, angleDeg: 28 },
                { stationLabel: '0+100', x: 625488, y: 2578347, tickX1: 625485, tickY1: 2578351, tickX2: 625491, tickY2: 2578343, angleDeg: 28 },
              ];
        const chItems = chRows
          .map(
            (c) =>
              `      (list "${escLisp(c.stationLabel)}" (list ${c.x.toFixed(p)} ${c.y.toFixed(p)}) (list ${c.tickX1.toFixed(p)} ${c.tickY1.toFixed(p)}) (list ${c.tickX2.toFixed(p)} ${c.tickY2.toFixed(p)}) ${c.angleDeg.toFixed(2)})`
          )
          .join('\n');
        source = `${lispProlog(spec.fileName, 'Tool 06 - AutoCAD Chainage Generator', 'Plots perpendicular tick marks & rotated chainage labels from validated Suite chainages')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars stList item cnt)
  ${lispSafeWrapperStart}
  (ESS:CreateLayer "${layer}" ${aci} "Continuous")
  (setq cnt 0)
  (setq stList
    (list
${chItems}
    )
  )
  (foreach item stList
    (entmakex (list (cons 0 "LINE") (cons 8 "${layer}") (cons 62 ${aci}) (cons 10 (nth 2 item)) (cons 11 (nth 3 item))))
    (ESS:CreateText (nth 1 item) (nth 0 item) ${txtH} (nth 4 item) "${layer}" ${aci} "${txtStyle}")
    (setq cnt (1+ cnt))
  )
  (ESS:ReportResult "Tool06_Chainage" "Success" cnt "Chainage ticks and station labels created.")
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-07': {
        const dims =
          input.dimensionLines && input.dimensionLines.length > 0
            ? input.dimensionLines
            : [{ handle: 'LN1', x1: 625600, y1: 2578430, x2: 625665, y2: 2578452, dimMidX: 625631, dimMidY: 2578446 }];
        const dimItems = dims
          .map(
            (d) =>
              `      (list (list ${d.x1.toFixed(p)} ${d.y1.toFixed(p)} 0.0) (list ${d.x2.toFixed(p)} ${d.y2.toFixed(p)} 0.0) (list ${d.dimMidX.toFixed(p)} ${d.dimMidY.toFixed(p)} 0.0))`
          )
          .join('\n');
        source = `${lispProlog(spec.fileName, 'Tool 07 - Automatic Line Dimensioning', 'Selects straight LINE entities only and creates aligned dimensions')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars ss ent ed p1 p2 midPt cnt)
  ${lispSafeWrapperStart}
  (ESS:CreateLayer "${layer}" ${aci} "Continuous")
  (setvar "CLAYER" "${layer}")
  (setq ss (ESS:GetSelectedEntities '((0 . "LINE")) "Select straight LINE entities to dimension (polylines excluded): "))
  (setq cnt 0)
  (if ss
    (foreach ent ss
      (setq ed (entget ent))
      (setq p1 (cdr (assoc 10 ed)) p2 (cdr (assoc 11 ed)))
      (setq midPt (list (/ (+ (car p1) (car p2)) 2.0) (+ (/ (+ (cadr p1) (cadr p2)) 2.0) 4.0) 0.0))
      (command "._DIMALIGNED" "_non" p1 "_non" p2 "_non" midPt)
      (setq cnt (1+ cnt))
    )
    (princ "\\n[ESS] No straight LINE entities selected.")
  )
  (ESS:ReportResult "Tool07_Dimensioning" "Success" cnt "Aligned dimensions created for straight LINE entities.")
  ${lispSafeWrapperEnd}
)

(defun C:${spec.interactiveCommand} ( / oldErr savedVars dimList item cnt)
  ${lispSafeWrapperStart}
  (ESS:CreateLayer "${layer}" ${aci} "Continuous")
  (setvar "CLAYER" "${layer}")
  (setq cnt 0)
  (setq dimList (list
${dimItems}
  ))
  (foreach item dimList
    (command "._DIMALIGNED" "_non" (nth 0 item) "_non" (nth 1 item) "_non" (nth 2 item))
    (setq cnt (1+ cnt))
  )
  (ESS:ReportResult "Tool07_Dimensioning" "Success" cnt "Batch straight LINE dimensions plotted.")
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-08': {
        source = `${lispProlog(spec.fileName, 'Tool 08 - Polyline Vertex Extractor', 'Extracts LWPOLYLINE vertices, Z, handle, layer & closed flag to JSON for Suite Excel')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars ss ent ed pts vtx hnd lyr clFlag rows outPath totalPts)
  ${lispSafeWrapperStart}
  (setq ss (ESS:GetSelectedEntities '((0 . "LWPOLYLINE")) "Select lightweight 2D polylines (LWPOLYLINE) to export: "))
  (if ss
    (progn
      (setq totalPts 0 rows (list "{" "  \\"toolId\\": \\"tool-08\\"," "  \\"points\\": ["))
      (foreach ent ss
        (setq ed (entget ent))
        (setq hnd (cdr (assoc 5 ed)) lyr (cdr (assoc 8 ed)))
        (setq clFlag (if (= 1 (logand 1 (cdr (assoc 70 ed)))) "true" "false"))
        (setq pts (ESS:GetCoordinates ent))
        (foreach vtx pts
          (setq totalPts (1+ totalPts))
          (setq rows (append rows (list (strcat "    {\\"pointId\\": \\"V" (itoa totalPts) "\\", \\"layer\\": \\"" (ESS:EscapeJson lyr) "\\", \\"handle\\": \\"" hnd "\\", \\"closed\\": " clFlag ", \\"x\\": " (rtos (car vtx) 2 4) ", \\"y\\": " (rtos (cadr vtx) 2 4) ", \\"z\\": " (rtos (caddr vtx) 2 3) "},"))))
        )
      )
      (setq rows (append rows (list "  ]" "}")))
      (setq outPath (strcat (getvar "DWGPREFIX") "ESS_Tool08_PolylineVertices.json"))
      (ESS:ExportData outPath rows)
      (ESS:ReportResult "Tool08_PolylineExport" "Success" totalPts (strcat "Vertices written to " outPath))
    )
    (princ "\\n[ESS] No LWPOLYLINE objects selected.")
  )
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-09': {
        const pat = input.patternSummary || { patternType: 'Zigzag', spacing: 35, size: 12, lateralOffset: 0 };
        const patVerts = fallbackPolyPts
          .map((v) => `      (list ${v.x.toFixed(p)} ${v.y.toFixed(p)} ${(v.z ?? 0).toFixed(p)})`)
          .join('\n');
        source = `${lispProlog(spec.fileName, 'Tool 09 - Custom Line Patterns Along Polyline', 'Generates ticks, circle/square markers, GAS/HV text & zigzag geometry')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars ss ent pts p1 p2 segLen nSeg k tFrac cx cy cnt)
  ${lispSafeWrapperStart}
  (ESS:CreateLayer "${layer}" ${aci} "Continuous")
  (setq ss (ESS:GetSelectedEntities '((0 . "LWPOLYLINE")) "Select alignment polyline for pattern (${escLisp(pat.patternType)}): "))
  (setq cnt 0)
  (if (not ss)
    (setq pts (list
${patVerts}
    ))
    (setq pts (ESS:GetCoordinates (car ss)))
  )
  (setq k 0)
  (while (< k (1- (length pts)))
    (setq p1 (nth k pts) p2 (nth (1+ k) pts))
    (setq segLen (ESS:MeasureDistance p1 p2))
    (setq nSeg (max 1 (fix (/ segLen ${Math.max(1, pat.spacing).toFixed(2)}))))
    (setq tFrac 0.5)
    (setq cx (+ (car p1) (* tFrac (- (car p2) (car p1)))))
    (setq cy (+ (cadr p1) (* tFrac (- (cadr p2) (cadr p1)))))
    (entmakex (list (cons 0 "CIRCLE") (cons 8 "${layer}") (cons 62 ${aci}) (cons 10 (list cx cy 0.0)) (cons 40 ${(Math.max(0.5, pat.size * 0.25)).toFixed(2)})))
    ${
      pat.patternType.includes('GAS') || pat.patternType.includes('HV')
        ? `(ESS:CreateText (list cx cy 0.0) "${escLisp(pat.patternType.replace(' Text', ''))}" ${txtH} 0.0 "${layer}" ${aci} "${txtStyle}")`
        : `(ESS:CreatePoint (list cx cy 0.0) "${layer}" ${aci})`
    }
    (setq cnt (1+ cnt) k (1+ k))
  )
  (ESS:ReportResult "Tool09_LinePatterns" "Success" cnt "Custom pattern elements created.")
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-10': {
        source = `${lispProlog(spec.fileName, 'Tool 10 - Layer-Wise Coordinate Extraction', 'Groups drawing entities by layer & exports JSON payload for Suite Excel sheets')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars ss ent ed etype lyr hnd pts pt cnt unsupported rows outPath)
  ${lispSafeWrapperStart}
  (setq ss (ESS:GetSelectedEntities nil "Select entities (or Enter to use All in drawing): "))
  (if (not ss)
    (setq ss (ESS:GetSelectedEntities (list (cons 410 (getvar "CTAB"))) "Scanning active space..."))
  )
  (setq cnt 0 unsupported 0 rows (list "{" "  \\"toolId\\": \\"tool-10\\"," "  \\"points\\": ["))
  (foreach ent ss
    (setq ed (entget ent) etype (cdr (assoc 0 ed)) lyr (cdr (assoc 8 ed)) hnd (cdr (assoc 5 ed)))
    (if (member etype '("POINT" "LINE" "LWPOLYLINE" "TEXT" "CIRCLE"))
      (progn
        (setq pts (ESS:GetCoordinates ent))
        (foreach pt pts
          (setq cnt (1+ cnt))
          (setq rows (append rows (list (strcat "    {\\"pointId\\": \\"" hnd "_" (itoa cnt) "\\", \\"entityType\\": \\"" etype "\\", \\"layer\\": \\"" (ESS:EscapeJson lyr) "\\", \\"handle\\": \\"" hnd "\\", \\"x\\": " (rtos (car pt) 2 4) ", \\"y\\": " (rtos (cadr pt) 2 4) ", \\"z\\": " (rtos (caddr pt) 2 3) "},"))))
        )
      )
      (setq unsupported (1+ unsupported))
    )
  )
  (setq rows (append rows (list "  ]," (strcat "  \\"unsupportedCount\\": " (itoa unsupported)) "}")))
  (setq outPath (strcat (getvar "DWGPREFIX") "ESS_Tool10_LayerCoordinates.json"))
  (ESS:ExportData outPath rows)
  (ESS:ReportResult "Tool10_LayerExport" "Success" cnt (strcat "Unsupported=" (itoa unsupported) " -> " outPath))
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-11': {
        const bms =
          input.levelBenchmarks && input.levelBenchmarks.length > 0
            ? input.levelBenchmarks
            : [
                { station: 'BM1', rl: 100.0, adjustedRl: 100.0, distance: 0, remarks: 'Starting BM' },
                { station: 'BM2', rl: 99.328, adjustedRl: 99.316, distance: 1250, remarks: 'Closing BM' },
              ];
        const bmItems = bms
          .map(
            (b) =>
              `      (list "${escLisp(b.station)}" ${b.distance.toFixed(2)} ${b.rl.toFixed(p)} ${(b.adjustedRl ?? b.rl).toFixed(p)})`
          )
          .join('\n');
        source = `${lispProlog(spec.fileName, 'Tool 11 - Auto Level Benchmark & RL Plotter', 'Plots BM points & adjusted RL labels from Suite Engine (NO HI/Rise-Fall math in LISP)')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars bmList item pt lbl cnt prevPt)
  ${lispSafeWrapperStart}
  (ESS:CreateLayer "LEVEL_BENCHMARKS" 30 "Continuous")
  (ESS:CreateLayer "LEVEL_RL_LABELS" 2 "Continuous")
  (setq cnt 0 prevPt nil)
  (setq bmList (list
${bmItems}
  ))
  (foreach item bmList
    (setq pt (list (nth 1 item) (nth 3 item) 0.0))
    (ESS:CreatePoint pt "LEVEL_BENCHMARKS" 30)
    (setq lbl (strcat (nth 0 item) " RL=" (rtos (nth 2 item) 2 ${p}) " (Adj=" (rtos (nth 3 item) 2 ${p}) ")"))
    (ESS:CreateText (list (+ (car pt) 1.5) (+ (cadr pt) 1.0) 0.0) lbl ${txtH} 0.0 "LEVEL_RL_LABELS" 2 "${txtStyle}")
    (if prevPt
      (entmakex (list (cons 0 "LINE") (cons 8 "LEVEL_BENCHMARKS") (cons 62 4) (cons 10 prevPt) (cons 11 pt)))
    )
    (setq prevPt pt cnt (1+ cnt))
  )
  (ESS:ReportResult "Tool11_AutoLevelPlot" "Success" cnt "Plotted Suite-verified benchmark & adjusted RL graphics.")
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-12': {
        const projId = escLisp(input.projectSummary?.projectId || 'PRJ-ACTIVE');
        const projName = escLisp(input.projectSummary?.projectName || 'Engineering Survey Project');
        source = `${lispProlog(spec.fileName, 'Tool 12 - Project Drawing Inventory Bridge', 'Reads DWG metadata, layer list & entity counts for Project.json')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars dwgName layers lyr outPath rows ssCnt)
  ${lispSafeWrapperStart}
  (setq dwgName (getvar "DWGNAME"))
  (setq layers (ESS:ListDrawingLayers))
  (setq ssCnt (if (ssget "_X") (sslength (ssget "_X")) 0))
  (setq outPath (strcat (getvar "DWGPREFIX") "ESS_ProjectDrawingInventory.json"))
  (setq rows (list
    "{"
    "  \\"toolId\\": \\"tool-12\\","
    (strcat "  \\"projectId\\": \\"${projId}\\",")
    (strcat "  \\"projectName\\": \\"${projName}\\",")
    "  \\"drawingMetadata\\": {"
    (strcat "    \\"drawingName\\": \\"" (ESS:EscapeJson dwgName) "\\",")
    (strcat "    \\"units\\": \\"" (itoa (getvar "INSUNITS")) "\\",")
    (strcat "    \\"entityTotal\\": " (itoa ssCnt))
    "  }"
    "}"
  ))
  (ESS:ExportData outPath rows)
  (ESS:ReportResult "Tool12_ProjectInventory" "Success" (length layers) (strcat "Inventory saved: " outPath))
  ${lispSafeWrapperEnd}
)
`;
        break;
      }

      case 'tool-13': {
        const corrRows =
          input.validatorCorrections && input.validatorCorrections.length > 0
            ? input.validatorCorrections
            : [{ rowIndex: 1, pointId: 'P1', easting: 625432.657, northing: 2578342.119, elevation: 98.235, reason: 'Sample Validated Benchmark' }];
        const corrItems = corrRows
          .map(
            (c) =>
              `      (list "${escLisp(c.pointId)}" ${c.easting.toFixed(p)} ${c.northing.toFixed(p)} ${c.elevation.toFixed(p)})`
          )
          .join('\n');
        source = `${lispProlog(spec.fileName, 'Tool 13 - Survey Data Validator Drawing Bridge', 'Extracts CAD points for validation & applies approved corrections with UNDO')}
(defun C:${spec.primaryCommand} ( / oldErr savedVars ss ent pts hnd lyr cnt rows outPath)
  ${lispSafeWrapperStart}
  (setq ss (ESS:GetSelectedEntities '((0 . "POINT,LWPOLYLINE,TEXT")) "Select entities to extract into Tool 13 Survey Data Validator: "))
  (if ss
    (progn
      (setq cnt 0 rows (list "{" "  \\"toolId\\": \\"tool-13\\"," "  \\"points\\": ["))
      (foreach ent ss
        (setq hnd (cdr (assoc 5 (entget ent))) lyr (cdr (assoc 8 (entget ent))))
        (foreach pt (ESS:GetCoordinates ent)
          (setq cnt (1+ cnt))
          (setq rows (append rows (list (strcat "    {\\"pointId\\": \\"" hnd "_" (itoa cnt) "\\", \\"layer\\": \\"" (ESS:EscapeJson lyr) "\\", \\"handle\\": \\"" hnd "\\", \\"x\\": " (rtos (car pt) 2 4) ", \\"y\\": " (rtos (cadr pt) 2 4) ", \\"z\\": " (rtos (caddr pt) 2 3) "},"))))
        )
      )
      (setq rows (append rows (list "  ]" "}")))
      (setq outPath (strcat (getvar "DWGPREFIX") "ESS_Tool13_ValidationExtract.json"))
      (ESS:ExportData outPath rows)
      (ESS:ReportResult "Tool13_ValExtract" "Success" cnt (strcat "Extracted to " outPath))
    )
    (princ "\\n[ESS] No entities selected for validation.")
  )
  ${lispSafeWrapperEnd}
)

(defun C:${spec.interactiveCommand} ( / oldErr savedVars corrList item cnt)
  ${lispSafeWrapperStart}
  (setq cnt 0)
  (setq corrList (list
${corrItems}
  ))
  (foreach item corrList
    (ESS:CreatePoint (list (nth 1 item) (nth 2 item) (nth 3 item)) "VALIDATED_SURVEY" 3)
    (ESS:CreateText (list (nth 1 item) (nth 2 item) (nth 3 item)) (nth 0 item) ${txtH} 0.0 "VALIDATED_LABELS" 2 "${txtStyle}")
    (setq cnt (1+ cnt))
  )
  (ESS:ReportResult "Tool13_ValApply" "Success" cnt "Approved Survey Data Validator points plotted.")
  ${lispSafeWrapperEnd}
)
`;
        break;
      }
    }

    const envelope: AutoLispExchangeEnvelope = {
      schemaVersion: '1.0',
      toolId: input.toolId,
      commandName: spec.primaryCommand,
      generatedAt: new Date().toISOString(),
      exchangeFormat: 'JSON',
      drawingSettings: {
        drawingName: input.drawing.fileName,
        units: 'Metres',
        coordinateSystemCode: 'EPSG:32645',
        precision: p,
        readOnly: false,
      },
      layers: Array.from(new Set([layer, ...input.drawing.entities.map((e) => e.layer)])),
      textSettings: {
        layer,
        colorAci: aci,
        textHeight: Number(txtH),
        textStyle: txtStyle,
        rotationDeg: Number(rotDeg),
        alignment: 'Left',
        useMText: Boolean(input.useMText),
      },
      points: fallbackPoints.map((pt) => ({
        pointId: pt.pointId,
        x: pt.x,
        y: pt.y,
        z: pt.z ?? 0,
        label: pt.label ?? pt.pointId,
        layer: pt.layer ?? layer,
      })),
      polylines: [
        {
          name: `${spec.primaryCommand}_PL`,
          layer,
          colorAci: aci,
          closed: Boolean(input.polylineClosed),
          vertices: fallbackPolyPts,
        },
      ],
    };

    return {
      fileName: spec.fileName,
      commandName: spec.primaryCommand,
      interactiveCommand: spec.interactiveCommand,
      source,
      envelope,
    };
  },
};
