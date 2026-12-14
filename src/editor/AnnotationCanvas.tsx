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
  Image as KonvaImage,
  Layer,
  Rect,
  Stage,
  Text as KonvaText,
  Transformer,
} from "react-konva";
import type {
  Annotation,
  ArrowAnnotation,
  BlurAnnotation,
  RectAnnotation,
  TextAnnotation,
  ToolType,
} from "../types/annotations";
import { PixelatedRegion } from "./PixelatedRegion";

export interface AnnotationCanvasHandle {
  exportPngDataUrl: () => string | null;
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
  rectHighlight: boolean;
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
      rectHighlight,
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

    const imgW = baseImage.naturalWidth || baseImage.width || 1;
    const imgH = baseImage.naturalHeight || baseImage.height || 1;
    const dpr = Math.max(1, scaleFactor);

    // Measure available editor stage area smoothly on resize.
    useLayoutEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const pad = el.clientWidth < 640 ? 24 : 48;
        setViewport({
          width: Math.max(120, el.clientWidth - pad),
          height: Math.max(120, el.clientHeight - pad),
        });
      };
      update();
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    // Compute display scale:
    // - Normal screenshots fit completely within the viewport (up to 1:1 logical size).
    // - Tall scrolling captures fit to width and scroll smoothly vertically for easy annotation.
    const logicalW = imgW / dpr;
    const logicalH = imgH / dpr;
    const isTallScrollable =
      logicalH > viewport.height * 1.1 &&
      logicalH / Math.max(1, logicalW) > 1.25;
    const maxDisplayScale =
      logicalW < 160 && logicalH < 160 ? 2 / dpr : 1 / dpr;
    const fitScale = Math.max(
      0.05,
      isTallScrollable
        ? Math.min(viewport.width / imgW, maxDisplayScale)
        : Math.min(viewport.width / imgW, viewport.height / imgH, maxDisplayScale),
    );

    const stageWidth = Math.max(1, Math.round(imgW * fitScale));
    const stageHeight = Math.max(1, Math.round(imgH * fitScale));

    const registerNode = useCallback((id: string, node: Konva.Node | null) => {
      if (node) {
        nodeRefs.current.set(id, node);
      } else {
        nodeRefs.current.delete(id);
      }
    }, []);

    // Keep Konva Transformer attached to the currently selected Rect / Text / Blur node.
    const selectedAnnotation =
      annotations.find((item) => item.id === selectedId) ?? null;

    useEffect(() => {
      const tr = transformerRef.current;
      if (!tr) return;

      if (
        !selectedAnnotation ||
        selectedAnnotation.type === "arrow" ||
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
    }, [selectedAnnotation, annotations, draftText]);

    useEffect(() => {
      onEditingTextChange(draftText !== null);
    }, [draftText, onEditingTextChange]);

    // Live-sync toolbar color changes into the active transparent text draft without altering size.
    useEffect(() => {
      if (prevColorRef.current === color) return;
      prevColorRef.current = color;
      setDraftText((prev) => (prev ? { ...prev, color } : null));
    }, [color]);

    // Live-sync toolbar S/M/L/XL size changes into the active transparent text draft without altering color.
    useEffect(() => {
      if (prevTextSizeRef.current === textSize) return;
      prevTextSizeRef.current = textSize;
      const nextFontSize = Math.round(textSize * dpr);
      setDraftText((prev) => (prev ? { ...prev, fontSize: nextFontSize } : null));
    }, [textSize, dpr]);

    // Focus the transparent inline textarea cleanly after mount.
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

    // Auto-size the transparent textarea to tightly wrap the typed text.
    useLayoutEffect(() => {
      if (!draftText || !mirrorRef.current) return;
      const rect = mirrorRef.current.getBoundingClientRect();
      const displayFontPx = Math.max(10, draftText.fontSize * fitScale);
      const maxWidth = Math.max(80, stageWidth - draftText.x * fitScale - 8);
      setTextareaSize({
        width: Math.min(Math.max(Math.ceil(rect.width) + 18, 48), maxWidth),
        height: Math.max(Math.ceil(rect.height) + 4, Math.ceil(displayFontPx * 1.25)),
      });
    }, [draftText, fitScale, stageWidth]);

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
          });
          // Select immediately so corner resize handles & drag positioning are ready right away.
          onSelectId(newId);
        }
      } else if (draftText.existingId) {
        // Clearing all text from an existing text annotation removes it cleanly.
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
              pixelRatio: 1 / fitScale,
            });
          } finally {
            if (uiLayer) {
              uiLayer.visible(prevVisible);
              uiLayer.batchDraw();
            }
          }
        },
      }),
      [commitDraftText, fitScale, openTextEditor, selectedAnnotation],
    );

    const getImagePointerPos = () => {
      const stage = stageRef.current;
      if (!stage) return null;
      const pos = stage.getRelativePointerPosition();
      if (!pos) return null;
      return {
        x: Math.min(Math.max(pos.x, 0), imgW),
        y: Math.min(Math.max(pos.y, 0), imgH),
      };
    };

    const handleStageMouseDown = (
      event: Konva.KonvaEventObject<MouseEvent | TouchEvent>,
    ) => {
      if (draftText) {
        commitDraftText();
        return;
      }

      const stage = stageRef.current;
      const clickedBackground =
        event.target === stage || event.target.name() === "base-screenshot";

      // Clicking a Transformer handle should never spawn a new shape or text box.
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
        // Clicking an existing text annotation is handled by KonvaText's onClick/onDblClick.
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
        });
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
      } else if (activeTool === "blur") {
        const draft: BlurAnnotation = {
          id: createAnnotationId(),
          type: "blur",
          x: pos.x,
          y: pos.y,
          width: 1,
          height: 1,
          pixelSize: Math.round((10 + strokeWidth * 2) * dpr),
        };
        draftShapeRef.current = draft;
        setDraftShape(draft);
      }
    };

    const handleStageMouseMove = () => {
      if (!drawOriginRef.current || !draftShapeRef.current) return;
      const pos = getImagePointerPos();
      if (!pos) return;

      const origin = drawOriginRef.current;
      const currentDraft = draftShapeRef.current;

      if (currentDraft.type === "arrow") {
        const next: ArrowAnnotation = {
          ...currentDraft,
          points: [origin.x, origin.y, pos.x, pos.y],
        };
        draftShapeRef.current = next;
        setDraftShape(next);
      } else if (currentDraft.type === "rect" || currentDraft.type === "blur") {
        const next: RectAnnotation | BlurAnnotation = {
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
      } else if (finished.type === "rect" || finished.type === "blur") {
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

    const renderAnnotation = (ann: Annotation, isDraft: boolean) => {
      const draggable = isSelectMode && !isDraft;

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
            cornerRadius={3 * dpr}
            hitStrokeWidth={Math.max(12 * dpr, ann.strokeWidth * 2)}
            listening={!isDraft}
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
            listening={!isDraft}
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

      // Text annotation: hide static node while actively editing it inline.
      if (draftText?.existingId === ann.id) {
        return null;
      }

      const isSelectedText = selectedId === ann.id;
      const textDraggable = (isSelectMode || isTextMode || isSelectedText) && !isDraft;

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
          onClick={(e) => {
            e.cancelBubble = true;
            if (isTextMode) {
              // Single click on existing text in Text mode opens transparent inline editing immediately.
              e.evt.preventDefault();
              openTextEditor(ann);
            } else if (isSelectMode) {
              // 1st click selects (shows corner handles + S/M/L/XL); clicking again edits inline.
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
      activeTool === "select"
        ? "cursor-default"
        : activeTool === "text"
          ? "cursor-text"
          : "cursor-crosshair";

    const handleRadius = Math.max(5 / fitScale, 4 * dpr);
    const isTransformingText = selectedAnnotation?.type === "text";
    const draftDisplayFontPx = draftText
      ? Math.max(10, draftText.fontSize * fitScale)
      : 16;

    return (
      <div
        ref={containerRef}
        className={`relative flex flex-1 justify-center bg-slate-100 p-3 select-none sm:p-6 dark:bg-[#0b0d13] ${
          isTallScrollable
            ? "items-start overflow-y-auto overflow-x-hidden"
            : "items-center overflow-hidden"
        }`}
        style={{
          backgroundImage:
            "radial-gradient(var(--canvas-dot) 1px, transparent 0)",
          backgroundSize: "20px 20px",
        }}
      >
        <div
          className={`relative shrink-0 overflow-hidden rounded-md shadow-[0_18px_48px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/10 dark:shadow-[0_24px_60px_rgba(0,0,0,0.65)] dark:ring-white/12 ${cursorClass}`}
          style={{ width: stageWidth, height: stageHeight }}
        >
          <Stage
            ref={stageRef}
            width={stageWidth}
            height={stageHeight}
            scaleX={fitScale}
            scaleY={fitScale}
            onMouseDown={handleStageMouseDown}
            onMouseMove={handleStageMouseMove}
            onMouseUp={handleStageMouseUp}
            onTouchStart={handleStageMouseDown}
            onTouchMove={handleStageMouseMove}
            onTouchEnd={handleStageMouseUp}
          >
            {/* Content Layer: Screenshot + Annotations */}
            <Layer>
              <KonvaImage
                name="base-screenshot"
                image={baseImage}
                x={0}
                y={0}
                width={imgW}
                height={imgH}
              />

              {/* Render Blur redactions beneath vector overlays */}
              {annotations
                .filter((a) => a.type === "blur")
                .map((ann) => renderAnnotation(ann, false))}
              {draftShape?.type === "blur" &&
                renderAnnotation(draftShape, true)}

              {/* Render vector shapes & text above redactions */}
              {annotations
                .filter((a) => a.type !== "blur")
                .map((ann) => renderAnnotation(ann, false))}
              {draftShape &&
                draftShape.type !== "blur" &&
                renderAnnotation(draftShape, true)}
            </Layer>

            {/* UI Overlay Layer: Selection handles (hidden automatically on PNG export) */}
            <Layer ref={uiLayerRef}>
              <Transformer
                ref={transformerRef}
                rotateEnabled={false}
                keepRatio={isTransformingText}
                enabledAnchors={isTransformingText ? CORNER_ANCHORS : ALL_ANCHORS}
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

              {/* Visual frame for active blur draft so user clearly sees redaction bounds */}
              {draftShape?.type === "blur" && (
                <Rect
                  x={draftShape.x}
                  y={draftShape.y}
                  width={draftShape.width}
                  height={draftShape.height}
                  stroke="#38bdf8"
                  strokeWidth={1.5 / fitScale}
                  dash={[5 / fitScale, 4 / fitScale]}
                  listening={false}
                />
              )}

              {/* Draggable endpoint handles when an Arrow is selected */}
              {selectedAnnotation?.type === "arrow" && (
                <>
                  <Circle
                    x={selectedAnnotation.points[0]}
                    y={selectedAnnotation.points[1]}
                    radius={handleRadius}
                    fill="#ffffff"
                    stroke="#38bdf8"
                    strokeWidth={2 / fitScale}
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
                    strokeWidth={2 / fitScale}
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
                left: Math.min(draftText.x * fitScale, Math.max(0, stageWidth - 60)),
                top: Math.min(draftText.y * fitScale, Math.max(0, stageHeight - 28)),
                width: `${textareaSize.width}px`,
                height: `${textareaSize.height}px`,
                color: draftText.color,
                caretColor: draftText.color,
                fontSize: `${draftDisplayFontPx}px`,
                fontFamily: FONT_FAMILY,
                fontWeight: 600,
                lineHeight: 1.2,
                textShadow: "0 1px 4px rgba(0, 0, 0, 0.65)",
                userSelect: "text",
                WebkitUserSelect: "text",
              }}
              className="absolute z-30 select-text resize-none overflow-hidden border-0 bg-transparent p-0 outline-1 outline-dashed outline-sky-400/55 outline-offset-2 placeholder:text-white/40"
            />
          )}
        </div>
      </div>
    );
  },
);

AnnotationCanvas.displayName = "AnnotationCanvas";
