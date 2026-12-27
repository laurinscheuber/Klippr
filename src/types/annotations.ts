export type ToolType =
  | "select"
  | "arrow"
  | "rect"
  | "ellipse"
  | "pen"
  | "highlighter"
  | "step"
  | "text"
  | "blur"
  | "crop";

export type ExportFormat = "png" | "jpeg" | "webp";
export type RedactMode = "mosaic" | "solid";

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

export interface EllipseAnnotation {
  id: string;
  type: "ellipse";
  x: number;
  y: number;
  width: number;
  height: number;
  stroke: string;
  strokeWidth: number;
  fill: string;
}

export interface FreehandBase {
  id: string;
  /** Flat array of [x1, y1, x2, y2, ...] in physical canvas coordinates */
  points: number[];
  stroke: string;
  strokeWidth: number;
  opacity: number;
}

export interface PenAnnotation extends FreehandBase {
  type: "pen";
}

export interface HighlighterAnnotation extends FreehandBase {
  type: "highlighter";
}

export type FreehandAnnotation = PenAnnotation | HighlighterAnnotation;

export interface StepAnnotation {
  id: string;
  type: "step";
  x: number;
  y: number;
  stepNumber: number;
  fill: string;
  radius: number;
}

export interface TextAnnotation {
  id: string;
  type: "text";
  x: number;
  y: number;
  text: string;
  fill: string;
  fontSize: number;
  bold?: boolean;
  badge?: boolean;
}

export interface BlurAnnotation {
  id: string;
  type: "blur";
  x: number;
  y: number;
  width: number;
  height: number;
  pixelSize: number;
  mode?: RedactMode;
}

export type Annotation =
  | ArrowAnnotation
  | RectAnnotation
  | EllipseAnnotation
  | FreehandAnnotation
  | StepAnnotation
  | TextAnnotation
  | BlurAnnotation;

export interface ColorSwatch {
  name: string;
  value: string;
}

export const COLOR_SWATCHES: readonly ColorSwatch[] = [
  { name: "Crimson", value: "#ef4444" },
  { name: "Amber", value: "#f59e0b" },
  { name: "Emerald", value: "#10b981" },
  { name: "Klippr Sky", value: "#38bdf8" },
  { name: "Violet", value: "#a855f7" },
  { name: "White", value: "#f8fafc" },
  { name: "Obsidian", value: "#09090b" },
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

export type BackdropId =
  | "klippr-sky"
  | "midnight"
  | "aurora"
  | "sunset"
  | "emerald"
  | "slate"
  | "mist";

export interface BeautifyBackdrop {
  id: BackdropId;
  name: string;
  stops: [string, string, string];
  css: string;
}

export const BEAUTIFY_BACKDROPS: readonly BeautifyBackdrop[] = [
  {
    id: "klippr-sky",
    name: "Klippr Sky",
    stops: ["#0f172a", "#0369a1", "#38bdf8"],
    css: "linear-gradient(135deg, #0f172a 0%, #0369a1 52%, #38bdf8 100%)",
  },
  {
    id: "midnight",
    name: "Obsidian",
    stops: ["#0b0f1a", "#1e293b", "#334155"],
    css: "linear-gradient(135deg, #0b0f1a 0%, #1e293b 55%, #334155 100%)",
  },
  {
    id: "aurora",
    name: "Aurora",
    stops: ["#1e1b4b", "#4f46e5", "#06b6d4"],
    css: "linear-gradient(135deg, #1e1b4b 0%, #4f46e5 50%, #06b6d4 100%)",
  },
  {
    id: "sunset",
    name: "Sunset",
    stops: ["#4c1d95", "#db2777", "#f59e0b"],
    css: "linear-gradient(135deg, #4c1d95 0%, #db2777 50%, #f59e0b 100%)",
  },
  {
    id: "emerald",
    name: "Emerald",
    stops: ["#064e3b", "#059669", "#34d399"],
    css: "linear-gradient(135deg, #064e3b 0%, #059669 52%, #34d399 100%)",
  },
  {
    id: "slate",
    name: "Graphite",
    stops: ["#18181b", "#27272a", "#3f3f46"],
    css: "linear-gradient(135deg, #18181b 0%, #27272a 50%, #3f3f46 100%)",
  },
  {
    id: "mist",
    name: "Frost",
    stops: ["#e2e8f0", "#f1f5f9", "#dbeafe"],
    css: "linear-gradient(135deg, #e2e8f0 0%, #f1f5f9 52%, #dbeafe 100%)",
  },
] as const;

export interface BeautifyConfig {
  enabled: boolean;
  backdropId: BackdropId;
  /** Logical padding in CSS px (scaled by image scaleFactor) */
  padding: number;
  /** Logical corner radius in CSS px */
  radius: number;
  shadow: boolean;
}

export const DEFAULT_BEAUTIFY: BeautifyConfig = {
  enabled: false,
  backdropId: "klippr-sky",
  padding: 40,
  radius: 14,
  shadow: true,
};

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
