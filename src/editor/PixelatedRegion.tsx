import React, { useEffect, useMemo, useRef } from "react";
import type Konva from "konva";
import { Image as KonvaImage } from "react-konva";
import type { BlurAnnotation } from "../types/annotations";

interface PixelatedRegionProps {
  annotation: BlurAnnotation;
  baseImage: HTMLImageElement;
  draggable: boolean;
  isDraft?: boolean;
  onSelect: () => void;
  onChange: (next: BlurAnnotation) => void;
  registerNode: (id: string, node: Konva.Node | null) => void;
}

export const PixelatedRegion: React.FC<PixelatedRegionProps> = ({
  annotation,
  baseImage,
  draggable,
  isDraft = false,
  onSelect,
  onChange,
  registerNode,
}) => {
  const { id, x, y, width, height, pixelSize, mode } = annotation;
  const imageNodeRef = useRef<Konva.Image | null>(null);

  // Deterministic box-averaged mosaic pixelation or crisp solid redaction bar.
  // Immune to Safari/WKWebView `imageSmoothingEnabled` quirks and exports identically to PNG.
  const pixelatedCanvas = useMemo(() => {
    const imgW = baseImage.naturalWidth || baseImage.width;
    const imgH = baseImage.naturalHeight || baseImage.height;

    const srcX = Math.max(0, Math.min(Math.floor(x), Math.max(0, imgW - 1)));
    const srcY = Math.max(0, Math.min(Math.floor(y), Math.max(0, imgH - 1)));
    const safeW = Math.max(1, Math.min(Math.round(width), imgW - srcX));
    const safeH = Math.max(1, Math.min(Math.round(height), imgH - srcY));

    const canvas = document.createElement("canvas");
    canvas.width = safeW;
    canvas.height = safeH;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return canvas;

    if (mode === "solid") {
      ctx.fillStyle = "#090b10";
      ctx.fillRect(0, 0, safeW, safeH);
      return canvas;
    }

    // Copy the exact underlying screenshot slice into our local canvas.
    ctx.drawImage(baseImage, srcX, srcY, safeW, safeH, 0, 0, safeW, safeH);

    const block = Math.max(6, Math.round(pixelSize));
    const imageData = ctx.getImageData(0, 0, safeW, safeH);
    const data = imageData.data;

    for (let by = 0; by < safeH; by += block) {
      const yEnd = Math.min(by + block, safeH);
      for (let bx = 0; bx < safeW; bx += block) {
        const xEnd = Math.min(bx + block, safeW);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let aSum = 0;
        let count = 0;

        // Sample pixels in this block (step 2 on larger blocks for extra speed).
        const step = block >= 16 ? 2 : 1;
        for (let py = by; py < yEnd; py += step) {
          const rowOffset = py * safeW;
          for (let px = bx; px < xEnd; px += step) {
            const idx = (rowOffset + px) * 4;
            rSum += data[idx];
            gSum += data[idx + 1];
            bSum += data[idx + 2];
            aSum += data[idx + 3];
            count++;
          }
        }

        if (count === 0) continue;
        const r = Math.round(rSum / count);
        const g = Math.round(gSum / count);
        const b = Math.round(bSum / count);
        const a = Math.round(aSum / count);

        for (let py = by; py < yEnd; py++) {
          const rowOffset = py * safeW;
          for (let px = bx; px < xEnd; px++) {
            const idx = (rowOffset + px) * 4;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = a;
          }
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas;
  }, [baseImage, x, y, width, height, pixelSize, mode]);

  useEffect(() => {
    const node = imageNodeRef.current;
    if (node) {
      node.getLayer()?.batchDraw();
    }
  }, [pixelatedCanvas]);

  return (
    <KonvaImage
      ref={(node) => {
        imageNodeRef.current = node;
        if (!isDraft) {
          registerNode(id, node);
        }
      }}
      image={pixelatedCanvas}
      x={x}
      y={y}
      width={width}
      height={height}
      listening={!isDraft}
      draggable={draggable}
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect();
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect();
      }}
      onDragEnd={(e) => {
        onChange({
          ...annotation,
          x: Math.round(e.target.x()),
          y: Math.round(e.target.y()),
        });
      }}
      onTransformEnd={(e) => {
        const node = e.target;
        const scaleX = node.scaleX();
        const scaleY = node.scaleY();
        node.scaleX(1);
        node.scaleY(1);
        onChange({
          ...annotation,
          x: Math.round(node.x()),
          y: Math.round(node.y()),
          width: Math.max(8, Math.round(node.width() * scaleX)),
          height: Math.max(8, Math.round(node.height() * scaleY)),
        });
      }}
    />
  );
};
