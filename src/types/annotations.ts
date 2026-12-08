export type ToolType = "select" | "arrow" | "rect" | "text" | "blur";

export interface ArrowAnnotation {
  id: string;
  type: "arrow";
  points: [number, number, number, number];
  stroke: string;
  strokeWidth: number;
}

export interface RectAnnotation {
  id: string;
  type: "rect";
  x: number;
  y: number;
  width: number;
  height: number;
  stroke: string;
  strokeWidth: number;
  fill: string;
}

export interface TextAnnotation {
  id: string;
  type: "text";
  x: number;
  y: number;
  text: string;
  fill: string;
  fontSize: number;
}

export interface BlurAnnotation {
  id: string;
  type: "blur";
  x: number;
  y: number;
  width: number;
  height: number;
  pixelSize: number;
}

export type Annotation =
  | ArrowAnnotation
  | RectAnnotation
  | TextAnnotation
  | BlurAnnotation;

export interface ColorSwatch {
  name: string;
  value: string;
}

export const COLOR_SWATCHES: readonly ColorSwatch[] = [
  { name: "Red", value: "#ef4444" },
  { name: "Amber", value: "#f59e0b" },
  { name: "Emerald", value: "#10b981" },
  { name: "Sky", value: "#38bdf8" },
  { name: "Violet", value: "#a855f7" },
  { name: "White", value: "#f8fafc" },
  { name: "Ink", value: "#09090b" },
] as const;

export const STROKE_WIDTHS: readonly number[] = [2, 4, 6, 10] as const;

export type TextSizePresetId = "S" | "M" | "L" | "XL";

export interface TextSizePreset {
  id: TextSizePresetId;
  label: string;
  fontSize: number;
}

export const TEXT_SIZE_PRESETS: readonly TextSizePreset[] = [
  { id: "S", label: "S", fontSize: 14 },
  { id: "M", label: "M", fontSize: 20 },
  { id: "L", label: "L", fontSize: 28 },
  { id: "XL", label: "XL", fontSize: 40 },
] as const;
