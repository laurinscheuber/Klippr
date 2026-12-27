import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type Konva from "konva";
import {
  Arrow,
  Circle,
  Ellipse,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Stage,
  Text as KonvaText,
  Transformer,
} from "react-konva";
import {
  BEAUTIFY_BACKDROPS,
  type Annotation,
  type ArrowAnnotation,
  type BeautifyConfig,
  type BlurAnnotation,
  type CropRect,
  type EllipseAnnotation,
  type ExportFormat,
  type FreehandAnnotation,
  type RectAnnotation,
  type RedactMode,
  type StepAnnotation,
  type TextAnnotation,
  type ToolType,
} from "../types/annotations";
import { PixelatedRegion } from "./PixelatedRegion";
import type { CropAspectRatio } from "./StyleBar";

export interface AnnotationCanvasHandle {
  exportPngDataUrl: () => string | null;
  exportImageDataUrl: (format: ExportFormat, quality?: number) => string | null;
  exportBaseForOcrDataUrl: () => string | null;
  commitPendingText: () => void;
  startEditingSelectedText: () => void;
}

interface AnnotationCanvasProps {
  baseImage: HTMLImageElement;
  scaleFactor: number;
  activeTool: ToolType;
  color: string;
  strokeWidth: number;
  textSize: number;
  textBadge: boolean;
  rectHighlight: boolean;
  redactMode: RedactMode;
  nextStepNumber: number;
  onStepPlaced: () => void;
  beautify: BeautifyConfig;
  zoom: number | null; // null = Fit; 1.0 = 100% logical size
  onEffectiveZoomChange: (percent: number) => void;
  onWheelZoom: (deltaY: number) => void;
  cropRect: CropRect | null;
  cropAspect: CropAspectRatio;
  onCropRectChange: (rect: CropRect) => void;
  annotations: Annotation[];
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onAddAnnotation: (annotation: Annotation) => void;
  onUpdateAnnotation: (annotation: Annotation) => void;
  onDeleteAnnotation: (id: string) => void;
  onEditingTextChange: (isEditing: boolean) => void;
}

interface DraftTextState {
  existingId: string | null;
  x: number;
  y: number;
  value: string;
  color: string;
  fontSize: number;
  badge: boolean;
}

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif';

const CORNER_ANCHORS = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

const ALL_ANCHORS = [
  "top-left",
  "top-center",
  "top-right",
  "middle-left",
  "middle-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
];

function createAnnotationId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `ann-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function hexWithAlpha(hex: string, alphaHex: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return `${hex}${alphaHex}`;
  }
  return "transparent";
}

function isLightColor(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 185;
}

function roundedRectClip(
  ctx: Konva.Context,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.lineTo(w - radius, 0);
  ctx.quadraticCurveTo(w, 0, w, radius);
  ctx.lineTo(w, h - radius);
  ctx.quadraticCurveTo(w, h, w - radius, h);
  ctx.lineTo(radius, h);
  ctx.quadraticCurveTo(0, h, 0, h - radius);
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.closePath();
}

export const AnnotationCanvas = forwardRef<
  AnnotationCanvasHandle,
  AnnotationCanvasProps
>(
  (
    {
      baseImage,
      scaleFactor,
      activeTool,
      color,
      strokeWidth,
      textSize,
      textBadge,
      rectHighlight,
      redactMode,
      nextStepNumber,
      onStepPlaced,
      beautify,
      zoom,
      onEffectiveZoomChange,
      onWheelZoom,
      cropRect,
      cropAspect,
      onCropRectChange,
      annotations,
      selectedId,
      onSelectId,
      onAddAnnotation,
      onUpdateAnnotation,
      onDeleteAnnotation,
      onEditingTextChange,
    },
    ref,
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<Konva.Stage | null>(null);
    const uiLayerRef = useRef<Konva.Layer | null>(null);
    const transformerRef = useRef<Konva.Transformer | null>(null);
    const cropTransformerRef = useRef<Konva.Transformer | null>(null);
    const cropRectNodeRef = useRef<Konva.Rect | null>(null);
    const nodeRefs = useRef<Map<string, Konva.Node>>(new Map());
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const mirrorRef = useRef<HTMLSpanElement | null>(null);

    const [viewport, setViewport] = useState({ width: 800, height: 560 });
    const [draftShape, setDraftShape] = useState<Annotation | null>(null);
    const [draftText, setDraftText] = useState<DraftTextState | null>(null);
    const [textareaSize, setTextareaSize] = useState({ width: 120, height: 28 });

    const drawOriginRef = useRef<{ x: number; y: number } | null>(null);
    const draftShapeRef = useRef<Annotation | null>(null);
    const textFocusGuardUntilRef = useRef<number>(0);
    const prevColorRef = useRef<string>(color);
    const prevTextSizeRef = useRef<number>(textSize);
    const prevTextBadgeRef = useRef<boolean>(textBadge);

    const imgW = baseImage.naturalWidth || baseImage.width || 1;
    const imgH = baseImage.naturalHeight || baseImage.height || 1;
    const dpr = Math.max(1, scaleFactor);

    const padPx = beautify.enabled ? Math.round(beautify.padding * dpr) : 0;
    const radiusPx = beautify.enabled ? Math.round(beautify.radius * dpr) : 0;
    const totalW = imgW + padPx * 2;
    const totalH = imgH + padPx * 2;

    const activeBackdrop =
      BEAUTIFY_BACKDROPS.find((b) => b.id === beautify.backdropId) ??
      BEAUTIFY_BACKDROPS[0];

    // Measure available editor stage area smoothly on resize.
    useLayoutEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const pad = el.clientWidth < 640 ? 28 : 56;
        setViewport({
          width: Math.max(140, el.clientWidth - pad),
          height: Math.max(140, el.clientHeight - pad - 44), // reserve subtle space for bottom StyleBar
        });
      };
      update();
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    // Compute display scale:
    // - zoom === null -> Auto-Fit (scrollable vertically for tall scrolling captures)
    // - zoom !== null -> Explicit logical zoom (1.0 = 100% logical pixels = 1 / dpr physical)
    const logicalTotalW = totalW / dpr;
    const logicalTotalH = totalH / dpr;
    const isTallScrollable =
      zoom === null &&
      logicalTotalH > viewport.height * 1.1 &&
      logicalTotalH / Math.max(1, logicalTotalW) > 1.25;

    const maxAutoScale =
      logicalTotalW < 160 && logicalTotalH < 160 ? 2 / dpr : 1 / dpr;
    const autoFitScale = Math.max(
      0.05,
      isTallScrollable
        ? Math.min(viewport.width / totalW, maxAutoScale)
        : Math.min(viewport.width / totalW, viewport.height / totalH, maxAutoScale),
    );

    const displayScale = zoom === null ? autoFitScale : zoom / dpr;
    const stageWidth = Math.max(1, Math.round(totalW * displayScale));
    const stageHeight = Math.max(1, Math.round(totalH * displayScale));

    useEffect(() => {
      onEffectiveZoomChange(Math.round(displayScale * dpr * 100));
    }, [displayScale, dpr, onEffectiveZoomChange]);

    const registerNode = useCallback((id: string, node: Konva.Node | null) => {
      if (node) {
        nodeRefs.current.set(id, node);
      } else {
        nodeRefs.current.delete(id);
      }
    }, []);

    const selectedAnnotation =
      annotations.find((item) => item.id === selectedId) ?? null;

    // Keep Konva Transformer attached to selected Rect / Text / Blur nodes.
    useEffect(() => {
      const tr = transformerRef.current;
      if (!tr) return;

      if (
        activeTool === "crop" ||
        !selectedAnnotation ||
        selectedAnnotation.type === "arrow" ||
        selectedAnnotation.type === "pen" ||
        selectedAnnotation.type === "highlighter" ||
        selectedAnnotation.type === "step" ||
        draftText?.existingId === selectedAnnotation.id
      ) {
        tr.nodes([]);
        tr.getLayer()?.batchDraw();
        return;
      }

      const node = nodeRefs.current.get(selectedAnnotation.id);
      if (node) {
        tr.nodes([node]);
        tr.getLayer()?.batchDraw();
      } else {
        tr.nodes([]);
      }
    }, [activeTool, selectedAnnotation, annotations, draftText]);

    // Attach dedicated Crop Transformer whenever Crop mode is active.
    useEffect(() => {
      const cropTr = cropTransformerRef.current;
      const cropNode = cropRectNodeRef.current;
      if (!cropTr) return;
      if (activeTool === "crop" && cropRect && cropNode) {
        cropTr.nodes([cropNode]);
        cropTr.getLayer()?.batchDraw();
      } else {
        cropTr.nodes([]);
        cropTr.getLayer()?.batchDraw();
      }
    }, [activeTool, cropRect, cropAspect]);

    useEffect(() => {
      onEditingTextChange(draftText !== null);
    }, [draftText, onEditingTextChange]);

    useEffect(() => {
      if (prevColorRef.current === color) return;
      prevColorRef.current = color;
      setDraftText((prev) => (prev ? { ...prev, color } : null));
    }, [color]);

    useEffect(() => {
      if (prevTextSizeRef.current === textSize) return;
      prevTextSizeRef.current = textSize;
      const nextFontSize = Math.round(textSize * dpr);
      setDraftText((prev) => (prev ? { ...prev, fontSize: nextFontSize } : null));
    }, [textSize, dpr]);

    useEffect(() => {
      if (prevTextBadgeRef.current === textBadge) return;
      prevTextBadgeRef.current = textBadge;
      setDraftText((prev) => (prev ? { ...prev, badge: textBadge } : null));
    }, [textBadge]);

    useEffect(() => {
      if (!draftText) return;
      textFocusGuardUntilRef.current = performance.now() + 180;
      const frame = requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      });
      return () => cancelAnimationFrame(frame);
    }, [draftText?.existingId, draftText?.x, draftText?.y]);

    useLayoutEffect(() => {
      if (!draftText || !mirrorRef.current) return;
      const rect = mirrorRef.current.getBoundingClientRect();
      const displayFontPx = Math.max(10, draftText.fontSize * displayScale);
      const maxWidth = Math.max(
        80,
        (imgW - draftText.x) * displayScale - 8,
      );
      setTextareaSize({
        width: Math.min(Math.max(Math.ceil(rect.width) + 22, 54), maxWidth),
        height: Math.max(
          Math.ceil(rect.height) + 6,
          Math.ceil(displayFontPx * 1.3),
        ),
      });
    }, [draftText, displayScale, imgW]);

    const openTextEditor = useCallback(
      (ann: TextAnnotation) => {
        onSelectId(ann.id);
        setDraftText({
          existingId: ann.id,
          x: ann.x,
          y: ann.y,
          value: ann.text,
          color: ann.fill,
          fontSize: ann.fontSize,
          badge: !!ann.badge,
        });
      },
      [onSelectId],
    );

    const commitDraftText = useCallback(() => {
      if (!draftText) return;
      const trimmed = draftText.value.trim();
      if (trimmed.length > 0) {
        if (draftText.existingId) {
          const existing = annotations.find(
            (a): a is TextAnnotation =>
              a.id === draftText.existingId && a.type === "text",
          );
          if (existing) {
            onUpdateAnnotation({
              ...existing,
              text: trimmed,
              fill: draftText.color,
              fontSize: draftText.fontSize,
              badge: draftText.badge,
            });
            onSelectId(existing.id);
          }
        } else {
          const newId = createAnnotationId();
          onAddAnnotation({
            id: newId,
            type: "text",
            x: Math.round(draftText.x),
            y: Math.round(draftText.y),
            text: trimmed,
            fill: draftText.color,
            fontSize: draftText.fontSize,
            badge: draftText.badge,
          });
          onSelectId(newId);
        }
      } else if (draftText.existingId) {
        onDeleteAnnotation(draftText.existingId);
      }
      setDraftText(null);
    }, [
      annotations,
      draftText,
      onAddAnnotation,
      onDeleteAnnotation,
      onSelectId,
      onUpdateAnnotation,
    ]);

    useImperativeHandle(
      ref,
      () => ({
        commitPendingText: () => {
          commitDraftText();
        },
        startEditingSelectedText: () => {
          if (selectedAnnotation?.type === "text") {
            openTextEditor(selectedAnnotation);
          }
        },
        exportImageDataUrl: (format: ExportFormat, quality = 0.92) => {
          const stage = stageRef.current;
          if (!stage) return null;

          const uiLayer = uiLayerRef.current;
          const prevVisible = uiLayer?.visible() ?? true;
          if (uiLayer) {
            uiLayer.visible(false);
            uiLayer.batchDraw();
          }

          try {
            const mimeType =
              format === "jpeg"
                ? "image/jpeg"
                : format === "webp"
                  ? "image/webp"
                  : "image/png";
            return stage.toDataURL({
              mimeType,
              quality: format === "png" ? 1 : quality,
              pixelRatio: 1 / displayScale,
            });
          } finally {
            if (uiLayer) {
              uiLayer.visible(prevVisible);
              uiLayer.batchDraw();
            }
          }
        },
        exportPngDataUrl: () => {
          const stage = stageRef.current;
          if (!stage) return null;

          const uiLayer = uiLayerRef.current;
          const prevVisible = uiLayer?.visible() ?? true;
          if (uiLayer) {
            uiLayer.visible(false);
            uiLayer.batchDraw();
          }

          try {
            return stage.toDataURL({
              mimeType: "image/png",
              pixelRatio: 1 / displayScale,
            });
          } finally {
            if (uiLayer) {
              uiLayer.visible(prevVisible);
              uiLayer.batchDraw();
            }
          }
        },
        exportBaseForOcrDataUrl: () => {
          const canvas = document.createElement("canvas");
          canvas.width = imgW;
          canvas.height = imgH;
          const ctx = canvas.getContext("2d");
          if (!ctx) return null;
          ctx.drawImage(baseImage, 0, 0, imgW, imgH);
          return canvas.toDataURL("image/png");
        },
      }),
      [baseImage, commitDraftText, displayScale, imgH, imgW, openTextEditor, selectedAnnotation],
    );

    const getImagePointerPos = () => {
      const stage = stageRef.current;
      if (!stage) return null;
      const pos = stage.getRelativePointerPosition();
      if (!pos) return null;
      return {
        x: Math.min(Math.max(pos.x - padPx, 0), imgW),
        y: Math.min(Math.max(pos.y - padPx, 0), imgH),
      };
    };

    const handleStageMouseDown = (
      event: Konva.KonvaEventObject<MouseEvent | TouchEvent>,
    ) => {
      if (activeTool === "crop") return;

      if (draftText) {
        commitDraftText();
        return;
      }

      const stage = stageRef.current;
      const clickedBackground =
        event.target === stage || event.target.name() === "base-screenshot";

      const clickedTransformer =
        event.target.getParent()?.getClassName() === "Transformer";
      if (clickedTransformer) {
        return;
      }

      if (activeTool === "select") {
        if (clickedBackground) {
          onSelectId(null);
        }
        return;
      }

      const pos = getImagePointerPos();
      if (!pos) return;

      if (activeTool === "text") {
        if (event.target.name() === "text-annotation") {
          return;
        }
        event.evt.preventDefault();
        onSelectId(null);
        setDraftText({
          existingId: null,
          x: pos.x,
          y: pos.y,
          value: "",
          color,
          fontSize: Math.round(textSize * dpr),
          badge: textBadge,
        });
        return;
      }

      if (activeTool === "step") {
        // Clicking an existing step badge lets the user drag it instead of spawning on top.
        if (event.target.getParent()?.name() === "step-annotation") {
          return;
        }
        const newStep: StepAnnotation = {
          id: createAnnotationId(),
          type: "step",
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          stepNumber: nextStepNumber,
          fill: color,
          radius: Math.round(15 * dpr),
        };
        onAddAnnotation(newStep);
        onStepPlaced();
        onSelectId(newStep.id);
        return;
      }

      onSelectId(null);
      drawOriginRef.current = pos;

      const scaledStroke = Math.max(1, Math.round(strokeWidth * dpr));

      if (activeTool === "arrow") {
        const draft: ArrowAnnotation = {
          id: createAnnotationId(),
          type: "arrow",
          points: [pos.x, pos.y, pos.x, pos.y],
          stroke: color,
          strokeWidth: scaledStroke,
        };
        draftShapeRef.current = draft;
        setDraftShape(draft);
      } else if (activeTool === "rect") {
        const draft: RectAnnotation = {
          id: createAnnotationId(),
          type: "rect",
          x: pos.x,
          y: pos.y,
          width: 0,
          height: 0,
          stroke: color,
          strokeWidth: scaledStroke,
          fill: rectHighlight ? hexWithAlpha(color, "26") : "transparent",
        };
        draftShapeRef.current = draft;
        setDraftShape(draft);
      } else if (activeTool === "ellipse") {
        const draft: EllipseAnnotation = {
          id: createAnnotationId(),
          type: "ellipse",
          x: pos.x,
          y: pos.y,
          width: 0,
          height: 0,
          stroke: color,
          strokeWidth: scaledStroke,
          fill: rectHighlight ? hexWithAlpha(color, "26") : "transparent",
        };
        draftShapeRef.current = draft;
        setDraftShape(draft);
      } else if (activeTool === "pen" || activeTool === "highlighter") {
        const isHi = activeTool === "highlighter";
        const draft: FreehandAnnotation = {
          id: createAnnotationId(),
          type: activeTool,
          points: [pos.x, pos.y],
          stroke: color,
          strokeWidth: isHi ? Math.round(scaledStroke * 3.8) : scaledStroke,
          opacity: isHi ? 0.38 : 1,
        };
        draftShapeRef.current = draft;
        setDraftShape(draft);
      } else if (activeTool === "blur") {
        const draft: BlurAnnotation = {
          id: createAnnotationId(),
          type: "blur",
          x: pos.x,
          y: pos.y,
          width: 1,
          height: 1,
          pixelSize: Math.round((10 + strokeWidth * 2) * dpr),
          mode: redactMode,
        };
        draftShapeRef.current = draft;
        setDraftShape(draft);
      }
    };

    const handleStageMouseMove = (
      event: Konva.KonvaEventObject<MouseEvent | TouchEvent>,
    ) => {
      if (!drawOriginRef.current || !draftShapeRef.current) return;
      const pos = getImagePointerPos();
      if (!pos) return;

      const origin = drawOriginRef.current;
      const currentDraft = draftShapeRef.current;

      if (currentDraft.type === "arrow") {
        let tx = pos.x;
        let ty = pos.y;
        const shiftHeld = "shiftKey" in event.evt && event.evt.shiftKey;
        if (shiftHeld) {
          const dx = tx - origin.x;
          const dy = ty - origin.y;
          const dist = Math.hypot(dx, dy);
          const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          tx = origin.x + Math.cos(angle) * dist;
          ty = origin.y + Math.sin(angle) * dist;
        }
        const next: ArrowAnnotation = {
          ...currentDraft,
          points: [origin.x, origin.y, tx, ty],
        };
        draftShapeRef.current = next;
        setDraftShape(next);
      } else if (
        currentDraft.type === "pen" ||
        currentDraft.type === "highlighter"
      ) {
        const pts = currentDraft.points;
        const lastX = pts[pts.length - 2] ?? origin.x;
        const lastY = pts[pts.length - 1] ?? origin.y;
        if (Math.hypot(pos.x - lastX, pos.y - lastY) < 2.2 * dpr) {
          return;
        }
        const next: FreehandAnnotation = {
          ...currentDraft,
          points: [...pts, Math.round(pos.x), Math.round(pos.y)],
        };
        draftShapeRef.current = next;
        setDraftShape(next);
      } else if (
        currentDraft.type === "rect" ||
        currentDraft.type === "ellipse" ||
        currentDraft.type === "blur"
      ) {
        const next: RectAnnotation | EllipseAnnotation | BlurAnnotation = {
          ...currentDraft,
          x: Math.min(origin.x, pos.x),
          y: Math.min(origin.y, pos.y),
          width: Math.abs(pos.x - origin.x),
          height: Math.abs(pos.y - origin.y),
        };
        draftShapeRef.current = next;
        setDraftShape(next);
      }
    };

    const commitActiveDraft = useCallback(() => {
      const finished = draftShapeRef.current;
      if (!drawOriginRef.current || !finished) return;
      drawOriginRef.current = null;
      draftShapeRef.current = null;

      const minSpan = 6 * dpr;

      if (finished.type === "arrow") {
        const [x1, y1, x2, y2] = finished.points;
        const length = Math.hypot(x2 - x1, y2 - y1);
        if (length >= minSpan) {
          onAddAnnotation(finished);
        }
      } else if (finished.type === "pen" || finished.type === "highlighter") {
        if (finished.points.length >= 4) {
          onAddAnnotation(finished);
        }
      } else if (
        finished.type === "rect" ||
        finished.type === "ellipse" ||
        finished.type === "blur"
      ) {
        if (finished.width >= minSpan && finished.height >= minSpan) {
          onAddAnnotation({
            ...finished,
            x: Math.round(finished.x),
            y: Math.round(finished.y),
            width: Math.round(finished.width),
            height: Math.round(finished.height),
          });
        }
      }

      setDraftShape(null);
    }, [dpr, onAddAnnotation]);

    useEffect(() => {
      const onWindowMouseUp = () => {
        if (drawOriginRef.current) {
          commitActiveDraft();
        }
      };
      window.addEventListener("mouseup", onWindowMouseUp);
      return () => window.removeEventListener("mouseup", onWindowMouseUp);
    }, [commitActiveDraft]);

    const handleStageMouseUp = () => {
      commitActiveDraft();
    };

    const isSelectMode = activeTool === "select";
    const isTextMode = activeTool === "text";
    const isStepMode = activeTool === "step";
    const isCropMode = activeTool === "crop";

    const renderAnnotation = (ann: Annotation, isDraft: boolean) => {
      const draggable = isSelectMode && !isDraft && !isCropMode;

      if (ann.type === "blur") {
        return (
          <PixelatedRegion
            key={isDraft ? `draft-${ann.id}` : ann.id}
            annotation={ann}
            baseImage={baseImage}
            draggable={draggable}
            isDraft={isDraft}
            onSelect={() => {
              if (isSelectMode) onSelectId(ann.id);
            }}
            onChange={onUpdateAnnotation}
            registerNode={registerNode}
          />
        );
      }

      if (ann.type === "pen" || ann.type === "highlighter") {
        const isSelectedLine = selectedId === ann.id;
        return (
          <Line
            key={isDraft ? `draft-${ann.id}` : ann.id}
            ref={(node) => {
              if (!isDraft) registerNode(ann.id, node);
            }}
            points={ann.points}
            stroke={ann.stroke}
            strokeWidth={ann.strokeWidth}
            opacity={ann.opacity}
            tension={ann.type === "pen" ? 0.35 : 0.22}
            lineCap="round"
            lineJoin="round"
            hitStrokeWidth={Math.max(16 * dpr, ann.strokeWidth * 2)}
            shadowColor={isSelectedLine ? "#38bdf8" : undefined}
            shadowBlur={isSelectedLine ? 8 * dpr : 0}
            listening={!isDraft && !isCropMode}
            draggable={draggable}
            onClick={(e) => {
              if (!isSelectMode) return;
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onTap={(e) => {
              if (!isSelectMode) return;
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onDragEnd={(e) => {
              const node = e.target;
              const dx = node.x();
              const dy = node.y();
              node.position({ x: 0, y: 0 });
              const shifted = ann.points.map((v, i) =>
                Math.round(v + (i % 2 === 0 ? dx : dy)),
              );
              onUpdateAnnotation({ ...ann, points: shifted });
            }}
          />
        );
      }

      if (ann.type === "ellipse") {
        const rx = Math.max(1, ann.width / 2);
        const ry = Math.max(1, ann.height / 2);
        return (
          <Ellipse
            key={isDraft ? `draft-${ann.id}` : ann.id}
            ref={(node) => {
              if (!isDraft) registerNode(ann.id, node);
            }}
            x={ann.x + rx}
            y={ann.y + ry}
            radiusX={rx}
            radiusY={ry}
            stroke={ann.stroke}
            strokeWidth={ann.strokeWidth}
            fill={ann.fill}
            hitStrokeWidth={Math.max(12 * dpr, ann.strokeWidth * 2)}
            listening={!isDraft && !isCropMode}
            draggable={draggable}
            onClick={(e) => {
              if (!isSelectMode) return;
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onTap={(e) => {
              if (!isSelectMode) return;
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onDragEnd={(e) => {
              onUpdateAnnotation({
                ...ann,
                x: Math.round(e.target.x() - rx),
                y: Math.round(e.target.y() - ry),
              });
            }}
            onTransformEnd={(e) => {
              const node = e.target as Konva.Ellipse;
              const sx = Math.abs(node.scaleX());
              const sy = Math.abs(node.scaleY());
              node.scaleX(1);
              node.scaleY(1);
              const nextW = Math.max(8, Math.round(node.radiusX() * 2 * sx));
              const nextH = Math.max(8, Math.round(node.radiusY() * 2 * sy));
              onUpdateAnnotation({
                ...ann,
                x: Math.round(node.x() - nextW / 2),
                y: Math.round(node.y() - nextH / 2),
                width: nextW,
                height: nextH,
              });
            }}
          />
        );
      }

      if (ann.type === "rect") {
        return (
          <Rect
            key={isDraft ? `draft-${ann.id}` : ann.id}
            ref={(node) => {
              if (!isDraft) registerNode(ann.id, node);
            }}
            x={ann.x}
            y={ann.y}
            width={ann.width}
            height={ann.height}
            stroke={ann.stroke}
            strokeWidth={ann.strokeWidth}
            fill={ann.fill}
            cornerRadius={4 * dpr}
            hitStrokeWidth={Math.max(12 * dpr, ann.strokeWidth * 2)}
            listening={!isDraft && !isCropMode}
            draggable={draggable}
            onClick={(e) => {
              if (!isSelectMode) return;
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onTap={(e) => {
              if (!isSelectMode) return;
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onDragEnd={(e) => {
              onUpdateAnnotation({
                ...ann,
                x: Math.round(e.target.x()),
                y: Math.round(e.target.y()),
              });
            }}
            onTransformEnd={(e) => {
              const node = e.target;
              const sx = node.scaleX();
              const sy = node.scaleY();
              node.scaleX(1);
              node.scaleY(1);
              onUpdateAnnotation({
                ...ann,
                x: Math.round(node.x()),
                y: Math.round(node.y()),
                width: Math.max(8, Math.round(node.width() * sx)),
                height: Math.max(8, Math.round(node.height() * sy)),
              });
            }}
          />
        );
      }

      if (ann.type === "arrow") {
        const pointerSize = Math.max(10 * dpr, ann.strokeWidth * 3.1);
        return (
          <Arrow
            key={isDraft ? `draft-${ann.id}` : ann.id}
            ref={(node) => {
              if (!isDraft) registerNode(ann.id, node);
            }}
            points={ann.points}
            stroke={ann.stroke}
            fill={ann.stroke}
            strokeWidth={ann.strokeWidth}
            pointerLength={pointerSize}
            pointerWidth={pointerSize * 0.85}
            lineCap="round"
            lineJoin="round"
            hitStrokeWidth={Math.max(14 * dpr, ann.strokeWidth * 3)}
            shadowColor="rgba(0,0,0,0.45)"
            shadowBlur={4 * dpr}
            shadowOffset={{ x: 0, y: 1 * dpr }}
            listening={!isDraft && !isCropMode}
            draggable={draggable}
            onClick={(e) => {
              if (!isSelectMode) return;
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onTap={(e) => {
              if (!isSelectMode) return;
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onDragEnd={(e) => {
              const node = e.target;
              const dx = node.x();
              const dy = node.y();
              node.position({ x: 0, y: 0 });
              const [x1, y1, x2, y2] = ann.points;
              onUpdateAnnotation({
                ...ann,
                points: [
                  Math.round(x1 + dx),
                  Math.round(y1 + dy),
                  Math.round(x2 + dx),
                  Math.round(y2 + dy),
                ],
              });
            }}
          />
        );
      }

      if (ann.type === "step") {
        const isSelectedStep = selectedId === ann.id;
        const r = ann.radius;
        const label = String(ann.stepNumber);
        const fontSize = Math.round(r * (label.length > 1 ? 0.95 : 1.15));
        const textFill = isLightColor(ann.fill) ? "#09090b" : "#ffffff";

        return (
          <Group
            key={ann.id}
            name="step-annotation"
            x={ann.x}
            y={ann.y}
            draggable={(isSelectMode || isStepMode) && !isCropMode}
            listening={!isCropMode}
            onClick={(e) => {
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onTap={(e) => {
              e.cancelBubble = true;
              onSelectId(ann.id);
            }}
            onDragEnd={(e) => {
              onUpdateAnnotation({
                ...ann,
                x: Math.round(e.target.x()),
                y: Math.round(e.target.y()),
              });
            }}
          >
            {isSelectedStep && (
              <Circle
                radius={r + 4 * dpr}
                stroke="#38bdf8"
                strokeWidth={2 * dpr}
                dash={[4 * dpr, 3 * dpr]}
                listening={false}
              />
            )}
            <Circle
              radius={r}
              fill={ann.fill}
              stroke="#ffffff"
              strokeWidth={2.2 * dpr}
              shadowColor="rgba(0,0,0,0.45)"
              shadowBlur={6 * dpr}
              shadowOffset={{ x: 0, y: 2 * dpr }}
            />
            <KonvaText
              x={-r}
              y={-r}
              width={r * 2}
              height={r * 2}
              text={label}
              fill={textFill}
              fontSize={fontSize}
              fontFamily={FONT_FAMILY}
              fontStyle="700"
              align="center"
              verticalAlign="middle"
              listening={false}
            />
          </Group>
        );
      }

      // Text annotation: hide static node while editing inline
      if (draftText?.existingId === ann.id) {
        return null;
      }

      const isSelectedText = selectedId === ann.id;
      const textDraggable =
        (isSelectMode || isTextMode || isSelectedText) && !isDraft && !isCropMode;

      const badgePadX = ann.badge ? Math.round(ann.fontSize * 0.42) : 0;
      const badgePadY = ann.badge ? Math.round(ann.fontSize * 0.22) : 0;
      const pillBg = isLightColor(ann.fill)
        ? "rgba(11, 14, 22, 0.86)"
        : "rgba(255, 255, 255, 0.92)";

      if (ann.badge) {
        const lines = ann.text.split("\n");
        const longest = Math.max(...lines.map((l) => l.length), 1);
        const approxW = Math.round(longest * ann.fontSize * 0.58 + badgePadX * 2);
        const approxH = Math.round(
          lines.length * ann.fontSize * 1.2 + badgePadY * 2,
        );

        return (
          <Group
            key={ann.id}
            ref={(node) => {
              if (!isDraft) registerNode(ann.id, node);
            }}
            x={ann.x}
            y={ann.y}
            draggable={textDraggable}
            listening={!isCropMode}
            onClick={(e) => {
              e.cancelBubble = true;
              if (isTextMode || isSelectedText) {
                e.evt.preventDefault();
                openTextEditor(ann);
              } else {
                onSelectId(ann.id);
              }
            }}
            onDblClick={(e) => {
              e.cancelBubble = true;
              e.evt.preventDefault();
              openTextEditor(ann);
            }}
            onDragEnd={(e) => {
              onUpdateAnnotation({
                ...ann,
                x: Math.round(e.target.x()),
                y: Math.round(e.target.y()),
              });
            }}
            onTransformEnd={(e) => {
              const node = e.target;
              const scale = (Math.abs(node.scaleX()) + Math.abs(node.scaleY())) / 2;
              node.scaleX(1);
              node.scaleY(1);
              onUpdateAnnotation({
                ...ann,
                x: Math.round(node.x()),
                y: Math.round(node.y()),
                fontSize: Math.max(10 * dpr, Math.round(ann.fontSize * scale)),
              });
            }}
          >
            <Rect
              x={-badgePadX}
              y={-badgePadY}
              width={approxW}
              height={approxH}
              fill={pillBg}
              cornerRadius={Math.round(ann.fontSize * 0.35)}
              shadowColor="rgba(0,0,0,0.35)"
              shadowBlur={8 * dpr}
              shadowOffset={{ x: 0, y: 2 * dpr }}
            />
            <KonvaText
              name="text-annotation"
              x={0}
              y={0}
              text={ann.text}
              fill={ann.fill}
              fontSize={ann.fontSize}
              fontFamily={FONT_FAMILY}
              fontStyle="600"
              lineHeight={1.2}
            />
          </Group>
        );
      }

      return (
        <KonvaText
          key={ann.id}
          name="text-annotation"
          ref={(node) => {
            if (!isDraft) registerNode(ann.id, node);
          }}
          x={ann.x}
          y={ann.y}
          text={ann.text}
          fill={ann.fill}
          fontSize={ann.fontSize}
          fontFamily={FONT_FAMILY}
          fontStyle="600"
          lineHeight={1.2}
          shadowColor="rgba(0,0,0,0.65)"
          shadowBlur={4 * dpr}
          shadowOffset={{ x: 0, y: 1 * dpr }}
          draggable={textDraggable}
          listening={!isCropMode}
          onClick={(e) => {
            e.cancelBubble = true;
            if (isTextMode) {
              e.evt.preventDefault();
              openTextEditor(ann);
            } else if (isSelectMode) {
              if (isSelectedText) {
                e.evt.preventDefault();
                openTextEditor(ann);
              } else {
                onSelectId(ann.id);
              }
            } else {
              onSelectId(ann.id);
            }
          }}
          onTap={(e) => {
            e.cancelBubble = true;
            if (isTextMode || isSelectedText) {
              openTextEditor(ann);
            } else {
              onSelectId(ann.id);
            }
          }}
          onDblClick={(e) => {
            e.cancelBubble = true;
            e.evt.preventDefault();
            openTextEditor(ann);
          }}
          onDragEnd={(e) => {
            onUpdateAnnotation({
              ...ann,
              x: Math.round(e.target.x()),
              y: Math.round(e.target.y()),
            });
          }}
          onTransformEnd={(e) => {
            const node = e.target;
            const scale = (Math.abs(node.scaleX()) + Math.abs(node.scaleY())) / 2;
            node.scaleX(1);
            node.scaleY(1);
            onUpdateAnnotation({
              ...ann,
              x: Math.round(node.x()),
              y: Math.round(node.y()),
              fontSize: Math.max(10 * dpr, Math.round(ann.fontSize * scale)),
            });
          }}
        />
      );
    };

    const cursorClass =
      activeTool === "select" || activeTool === "crop"
        ? "cursor-default"
        : activeTool === "text"
          ? "cursor-text"
          : "cursor-crosshair";

    const handleRadius = Math.max(5 / displayScale, 4 * dpr);
    const isTransformingText = selectedAnnotation?.type === "text";
    const draftDisplayFontPx = draftText
      ? Math.max(10, draftText.fontSize * displayScale)
      : 16;

    const needsScroll =
      isTallScrollable ||
      stageWidth > viewport.width + 8 ||
      stageHeight > viewport.height + 8;

    return (
      <div
        ref={containerRef}
        onWheel={(e) => {
          if (e.metaKey || e.ctrlKey) {
            e.preventDefault();
            onWheelZoom(e.deltaY);
          }
        }}
        className={`relative flex flex-1 justify-center bg-slate-100 p-4 pb-16 select-none sm:p-6 sm:pb-16 dark:bg-[#090c13] ${
          needsScroll
            ? "items-start overflow-auto"
            : "items-center overflow-hidden"
        }`}
        style={{
          backgroundImage:
            "radial-gradient(var(--canvas-dot) 1px, transparent 0)",
          backgroundSize: "20px 20px",
        }}
      >
        <div
          className={`relative shrink-0 overflow-hidden rounded-lg shadow-[0_20px_54px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/10 dark:shadow-[0_26px_68px_rgba(0,0,0,0.7)] dark:ring-white/12 ${cursorClass}`}
          style={{ width: stageWidth, height: stageHeight }}
        >
          <Stage
            ref={stageRef}
            width={stageWidth}
            height={stageHeight}
            scaleX={displayScale}
            scaleY={displayScale}
            onMouseDown={handleStageMouseDown}
            onMouseMove={handleStageMouseMove}
            onMouseUp={handleStageMouseUp}
            onTouchStart={handleStageMouseDown}
            onTouchMove={handleStageMouseMove}
            onTouchEnd={handleStageMouseUp}
          >
            {/* Content Layer: Optional Beautify Backdrop + Screenshot + Annotations */}
            <Layer>
              {beautify.enabled && (
                <>
                  <Rect
                    x={0}
                    y={0}
                    width={totalW}
                    height={totalH}
                    fillLinearGradientStartPoint={{ x: 0, y: 0 }}
                    fillLinearGradientEndPoint={{ x: totalW, y: totalH }}
                    fillLinearGradientColorStops={[
                      0,
                      activeBackdrop.stops[0],
                      0.52,
                      activeBackdrop.stops[1],
                      1,
                      activeBackdrop.stops[2],
                    ]}
                    listening={false}
                  />
                  {beautify.shadow && (
                    <Rect
                      x={padPx}
                      y={padPx}
                      width={imgW}
                      height={imgH}
                      cornerRadius={radiusPx}
                      fill="#000000"
                      shadowColor="rgba(0, 0, 0, 0.52)"
                      shadowBlur={38 * dpr}
                      shadowOffset={{ x: 0, y: 16 * dpr }}
                      listening={false}
                    />
                  )}
                </>
              )}

              {/* Clipped Screenshot + Annotations in native image coordinates */}
              <Group
                x={padPx}
                y={padPx}
                clipFunc={
                  radiusPx > 0
                    ? (ctx) => roundedRectClip(ctx, imgW, imgH, radiusPx)
                    : undefined
                }
              >
                <KonvaImage
                  name="base-screenshot"
                  image={baseImage}
                  x={0}
                  y={0}
                  width={imgW}
                  height={imgH}
                />

                {/* Layer 1: Blur redactions */}
                {annotations
                  .filter((a) => a.type === "blur")
                  .map((ann) => renderAnnotation(ann, false))}
                {draftShape?.type === "blur" &&
                  renderAnnotation(draftShape, true)}

                {/* Layer 2: Highlighter strokes beneath sharp vector overlays */}
                {annotations
                  .filter((a) => a.type === "highlighter")
                  .map((ann) => renderAnnotation(ann, false))}
                {draftShape?.type === "highlighter" &&
                  renderAnnotation(draftShape, true)}

                {/* Layer 3: Sharp vector annotations, step counters & text */}
                {annotations
                  .filter((a) => a.type !== "blur" && a.type !== "highlighter")
                  .map((ann) => renderAnnotation(ann, false))}
                {draftShape &&
                  draftShape.type !== "blur" &&
                  draftShape.type !== "highlighter" &&
                  renderAnnotation(draftShape, true)}
              </Group>

              {/* Subtle glossy glass border rim on beautified card */}
              {beautify.enabled && (
                <Rect
                  x={padPx}
                  y={padPx}
                  width={imgW}
                  height={imgH}
                  cornerRadius={radiusPx}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth={1.2 * dpr}
                  listening={false}
                />
              )}
            </Layer>

            {/* UI Overlay Layer: Selection handles & Crop overlay (hidden automatically on PNG export) */}
            <Layer ref={uiLayerRef}>
              <Group x={padPx} y={padPx}>
                <Transformer
                  ref={transformerRef}
                  rotateEnabled={false}
                  keepRatio={isTransformingText}
                  enabledAnchors={
                    isTransformingText ? CORNER_ANCHORS : ALL_ANCHORS
                  }
                  borderStroke="#38bdf8"
                  borderStrokeWidth={1.5}
                  borderDash={isTransformingText ? [4, 3] : undefined}
                  padding={isTransformingText ? 4 : 0}
                  anchorFill="#ffffff"
                  anchorStroke="#38bdf8"
                  anchorSize={8}
                  anchorCornerRadius={2}
                  boundBoxFunc={(oldBox, newBox) => {
                    if (newBox.width < 12 || newBox.height < 10) {
                      return oldBox;
                    }
                    return newBox;
                  }}
                />

                {/* Visual frame for active blur draft */}
                {draftShape?.type === "blur" && (
                  <Rect
                    x={draftShape.x}
                    y={draftShape.y}
                    width={draftShape.width}
                    height={draftShape.height}
                    stroke="#38bdf8"
                    strokeWidth={1.5 / displayScale}
                    dash={[5 / displayScale, 4 / displayScale]}
                    listening={false}
                  />
                )}

                {/* Draggable endpoint handles when an Arrow is selected */}
                {!isCropMode && selectedAnnotation?.type === "arrow" && (
                  <>
                    <Circle
                      x={selectedAnnotation.points[0]}
                      y={selectedAnnotation.points[1]}
                      radius={handleRadius}
                      fill="#ffffff"
                      stroke="#38bdf8"
                      strokeWidth={2 / displayScale}
                      draggable
                      onDragEnd={(e) => {
                        const [, , x2, y2] = selectedAnnotation.points;
                        onUpdateAnnotation({
                          ...selectedAnnotation,
                          points: [
                            Math.round(e.target.x()),
                            Math.round(e.target.y()),
                            x2,
                            y2,
                          ],
                        });
                      }}
                    />
                    <Circle
                      x={selectedAnnotation.points[2]}
                      y={selectedAnnotation.points[3]}
                      radius={handleRadius}
                      fill="#38bdf8"
                      stroke="#ffffff"
                      strokeWidth={2 / displayScale}
                      draggable
                      onDragEnd={(e) => {
                        const [x1, y1] = selectedAnnotation.points;
                        onUpdateAnnotation({
                          ...selectedAnnotation,
                          points: [
                            x1,
                            y1,
                            Math.round(e.target.x()),
                            Math.round(e.target.y()),
                          ],
                        });
                      }}
                    />
                  </>
                )}

                {/* Interactive Post-Capture Crop Overlay */}
                {isCropMode && cropRect && (
                  <>
                    {/* 4-quadrant dimmed mask outside crop bounds */}
                    <Rect
                      x={0}
                      y={0}
                      width={imgW}
                      height={Math.max(0, cropRect.y)}
                      fill="rgba(5, 8, 15, 0.62)"
                      listening={false}
                    />
                    <Rect
                      x={0}
                      y={cropRect.y + cropRect.height}
                      width={imgW}
                      height={Math.max(0, imgH - (cropRect.y + cropRect.height))}
                      fill="rgba(5, 8, 15, 0.62)"
                      listening={false}
                    />
                    <Rect
                      x={0}
                      y={cropRect.y}
                      width={Math.max(0, cropRect.x)}
                      height={cropRect.height}
                      fill="rgba(5, 8, 15, 0.62)"
                      listening={false}
                    />
                    <Rect
                      x={cropRect.x + cropRect.width}
                      y={cropRect.y}
                      width={Math.max(0, imgW - (cropRect.x + cropRect.width))}
                      height={cropRect.height}
                      fill="rgba(5, 8, 15, 0.62)"
                      listening={false}
                    />

                    {/* Rule-of-thirds subtle crop guides */}
                    <Line
                      points={[
                        cropRect.x + cropRect.width / 3,
                        cropRect.y,
                        cropRect.x + cropRect.width / 3,
                        cropRect.y + cropRect.height,
                      ]}
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth={1 / displayScale}
                      listening={false}
                    />
                    <Line
                      points={[
                        cropRect.x + (cropRect.width * 2) / 3,
                        cropRect.y,
                        cropRect.x + (cropRect.width * 2) / 3,
                        cropRect.y + cropRect.height,
                      ]}
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth={1 / displayScale}
                      listening={false}
                    />
                    <Line
                      points={[
                        cropRect.x,
                        cropRect.y + cropRect.height / 3,
                        cropRect.x + cropRect.width,
                        cropRect.y + cropRect.height / 3,
                      ]}
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth={1 / displayScale}
                      listening={false}
                    />
                    <Line
                      points={[
                        cropRect.x,
                        cropRect.y + (cropRect.height * 2) / 3,
                        cropRect.x + cropRect.width,
                        cropRect.y + (cropRect.height * 2) / 3,
                      ]}
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth={1 / displayScale}
                      listening={false}
                    />

                    {/* Interactive draggable/resizable Crop Frame */}
                    <Rect
                      ref={cropRectNodeRef}
                      x={cropRect.x}
                      y={cropRect.y}
                      width={cropRect.width}
                      height={cropRect.height}
                      stroke="#38bdf8"
                      strokeWidth={2 / displayScale}
                      fill="rgba(56, 189, 248, 0.03)"
                      draggable
                      dragBoundFunc={(pos) => {
                        const stageX = pos.x / displayScale - padPx;
                        const stageY = pos.y / displayScale - padPx;
                        const clampedX = Math.min(
                          Math.max(0, stageX),
                          Math.max(0, imgW - cropRect.width),
                        );
                        const clampedY = Math.min(
                          Math.max(0, stageY),
                          Math.max(0, imgH - cropRect.height),
                        );
                        return {
                          x: (clampedX + padPx) * displayScale,
                          y: (clampedY + padPx) * displayScale,
                        };
                      }}
                      onDragMove={(e) => {
                        onCropRectChange({
                          ...cropRect,
                          x: Math.round(e.target.x()),
                          y: Math.round(e.target.y()),
                        });
                      }}
                      onTransformEnd={(e) => {
                        const node = e.target;
                        const sx = node.scaleX();
                        const sy = node.scaleY();
                        node.scaleX(1);
                        node.scaleY(1);
                        const nx = Math.max(0, Math.round(node.x()));
                        const ny = Math.max(0, Math.round(node.y()));
                        const nw = Math.min(
                          imgW - nx,
                          Math.max(24, Math.round(node.width() * sx)),
                        );
                        const nh = Math.min(
                          imgH - ny,
                          Math.max(24, Math.round(node.height() * sy)),
                        );
                        onCropRectChange({ x: nx, y: ny, width: nw, height: nh });
                      }}
                    />

                    <Transformer
                      ref={cropTransformerRef}
                      rotateEnabled={false}
                      keepRatio={cropAspect !== "free"}
                      enabledAnchors={
                        cropAspect === "free" ? ALL_ANCHORS : CORNER_ANCHORS
                      }
                      borderStroke="#38bdf8"
                      borderStrokeWidth={2}
                      anchorFill="#ffffff"
                      anchorStroke="#38bdf8"
                      anchorSize={10}
                      anchorCornerRadius={3}
                      boundBoxFunc={(oldBox, newBox) => {
                        if (newBox.width < 24 || newBox.height < 24) {
                          return oldBox;
                        }
                        return newBox;
                      }}
                    />
                  </>
                )}
              </Group>
            </Layer>
          </Stage>

          {/* Hidden mirror element for tight auto-sizing of transparent inline text */}
          {draftText && (
            <span
              ref={mirrorRef}
              aria-hidden="true"
              style={{
                fontSize: `${draftDisplayFontPx}px`,
                fontFamily: FONT_FAMILY,
                fontWeight: 600,
                lineHeight: 1.2,
                whiteSpace: "pre",
              }}
              className="pointer-events-none invisible fixed -left-[9999px] top-0"
            >
              {draftText.value || "Type…"}
            </span>
          )}

          {/* Fully transparent direct-on-canvas inline text input */}
          {draftText && (
            <textarea
              ref={textareaRef}
              value={draftText.value}
              placeholder="Type…"
              spellCheck={false}
              onMouseDown={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) =>
                setDraftText((prev) =>
                  prev ? { ...prev, value: e.target.value } : null,
                )
              }
              onBlur={() => {
                if (performance.now() < textFocusGuardUntilRef.current) {
                  textareaRef.current?.focus();
                  return;
                }
                commitDraftText();
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Escape") {
                  e.preventDefault();
                  setDraftText(null);
                } else if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  commitDraftText();
                }
              }}
              style={{
                left: Math.min(
                  (padPx + draftText.x) * displayScale,
                  Math.max(0, stageWidth - 60),
                ),
                top: Math.min(
                  (padPx + draftText.y) * displayScale,
                  Math.max(0, stageHeight - 28),
                ),
                width: `${textareaSize.width}px`,
                height: `${textareaSize.height}px`,
                color: draftText.color,
                caretColor: draftText.color,
                fontSize: `${draftDisplayFontPx}px`,
                fontFamily: FONT_FAMILY,
                fontWeight: 600,
                lineHeight: 1.2,
                textShadow: draftText.badge
                  ? "none"
                  : "0 1px 4px rgba(0, 0, 0, 0.65)",
                backgroundColor: draftText.badge
                  ? isLightColor(draftText.color)
                    ? "rgba(11, 14, 22, 0.86)"
                    : "rgba(255, 255, 255, 0.92)"
                  : "transparent",
                borderRadius: draftText.badge ? "6px" : "0px",
                padding: draftText.badge ? "2px 6px" : "0px",
                userSelect: "text",
                WebkitUserSelect: "text",
              }}
              className="absolute z-30 select-text resize-none overflow-hidden border-0 outline-1 outline-dashed outline-sky-400/55 outline-offset-2 placeholder:text-white/40"
            />
          )}
        </div>
      </div>
    );
  },
);

AnnotationCanvas.displayName = "AnnotationCanvas";
