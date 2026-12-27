import React, { useId } from "react";

export interface KlipprIconProps {
  className?: string;
  active?: boolean;
}

/**
 * Official Klippr viewfinder squircle mark — matches the app icon, tray icon, and favicon.
 */
export const KlipprLogoMark: React.FC<{ className?: string }> = ({
  className = "h-6 w-6",
}) => {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={`${uid}-bg`}
          x1="32"
          y1="3"
          x2="32"
          y2="61"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#1b2438" />
          <stop offset="55%" stopColor="#111624" />
          <stop offset="100%" stopColor="#090c14" />
        </linearGradient>
        <radialGradient
          id={`${uid}-glow`}
          cx="32"
          cy="32"
          r="20"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id={`${uid}-rim`}
          x1="32"
          y1="3"
          x2="32"
          y2="61"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient
          id={`${uid}-lens`}
          x1="27"
          y1="27"
          x2="37"
          y2="37"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="50%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="58" height="58" rx="14" fill={`url(#${uid}-bg)`} />
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="14"
        fill={`url(#${uid}-glow)`}
      />
      <rect
        x="3.75"
        y="3.75"
        width="56.5"
        height="56.5"
        rx="13.25"
        stroke={`url(#${uid}-rim)`}
        strokeWidth="1.5"
      />
      <path
        d="M16 25V19.5C16 17.567 17.567 16 19.5 16H25M48 25V19.5C48 17.567 46.433 16 44.5 16H39M16 39V44.5C16 46.433 17.567 48 19.5 48H25M48 39V44.5C48 46.433 46.433 48 44.5 48H39"
        stroke="#f8fafc"
        strokeWidth="3.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 19.5V24M32 40V44.5M19.5 32H24M40 32H44.5"
        stroke="#7dd3fc"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <circle cx="32" cy="32" r="4.6" fill={`url(#${uid}-lens)`} />
      <circle cx="30.8" cy="30.8" r="1.2" fill="#e0f2fe" fillOpacity="0.9" />
    </svg>
  );
};

/** Precision reticle glyph used for active badges & Scroll HUD */
export const KlipprReticleIcon: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <path
      d="M3.5 7V4.75C3.5 4.06 4.06 3.5 4.75 3.5H7M16.5 7V4.75C16.5 4.06 15.94 3.5 15.25 3.5H13M3.5 13V15.25C3.5 15.94 4.06 16.5 4.75 16.5H7M16.5 13V15.25C16.5 15.94 15.94 16.5 15.25 16.5H13"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="10" cy="10" r="2.3" fill="#38bdf8" />
  </svg>
);

/** Select / Move cursor with subtle cyan precision focal dot */
export const IconSelect: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <path
      d="M4.5 3.5L15.8 9.2L10.7 10.9L8.9 16L4.5 3.5Z"
      fill={active ? "rgba(56,189,248,0.18)" : "none"}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <circle
      cx="15.2"
      cy="15.2"
      r="1.5"
      fill={active ? "#38bdf8" : "currentColor"}
      fillOpacity={active ? 1 : 0.45}
    />
  </svg>
);

/** Tapered Klippr annotation arrow */
export const IconArrow: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <path
      d="M4.5 15.5L15.2 4.8"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <path
      d="M8.5 4.5H15.5V11.5"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle
      cx="4.5"
      cy="15.5"
      r="1.6"
      fill={active ? "#38bdf8" : "currentColor"}
      fillOpacity={active ? 1 : 0.45}
    />
  </svg>
);

/** Viewfinder-inspired Rectangle / Highlight Frame echoing the Klippr logo */
export const IconRect: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <rect
      x="3.5"
      y="4.5"
      width="13"
      height="11"
      rx="2.6"
      fill={active ? "rgba(56,189,248,0.16)" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path
      d="M6.2 7.2H8M12 12.8H13.8"
      stroke={active ? "#38bdf8" : "currentColor"}
      strokeOpacity={active ? 1 : 0.45}
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

/** Crisp Circle / Ellipse callout shape */
export const IconEllipse: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <ellipse
      cx="10"
      cy="10"
      rx="6.7"
      ry="5.5"
      fill={active ? "rgba(56,189,248,0.16)" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <circle
      cx="10"
      cy="10"
      r="1.4"
      fill={active ? "#38bdf8" : "currentColor"}
      fillOpacity={active ? 1 : 0.4}
    />
  </svg>
);

/** Smooth freehand precision pen */
export const IconPen: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <path
      d="M13.6 3.7L16.3 6.4L7.4 15.3L3.8 16.2L4.7 12.6L13.6 3.7Z"
      fill={active ? "rgba(56,189,248,0.16)" : "none"}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path
      d="M11.6 5.7L14.3 8.4"
      stroke={active ? "#38bdf8" : "currentColor"}
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

/** Chisel-tip highlighter marker */
export const IconHighlighter: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <rect
      x="3.2"
      y="14"
      width="13.6"
      height="3"
      rx="1.2"
      fill={active ? "#38bdf8" : "currentColor"}
      fillOpacity={active ? 0.55 : 0.25}
    />
    <path
      d="M11.5 3.6L15.4 7.5L9.1 13.8L5.2 13.8L5.2 9.9L11.5 3.6Z"
      fill={active ? "rgba(56,189,248,0.16)" : "none"}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
  </svg>
);

/** Numbered Step Counter badge (1, 2, 3…) */
export const IconStepCounter: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <circle
      cx="10"
      cy="10"
      r="6.75"
      fill={active ? "rgba(56,189,248,0.2)" : "none"}
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <path
      d="M8.7 7.8L10.3 6.5V13.5M8.8 13.5H11.8"
      stroke={active ? "#38bdf8" : "currentColor"}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Inline typographic text tool with cyan cursor bar */
export const IconText: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <path
      d="M4.2 5.2H14.2M9.2 5.2V15.4M7 15.4H11.4"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M16 7.5V14.5"
      stroke={active ? "#38bdf8" : "currentColor"}
      strokeOpacity={active ? 1 : 0.45}
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

/** Custom 3x3 staggered mosaic pixelation icon (far clearer than a droplet!) */
export const IconMosaicBlur: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <rect x="3.5" y="3.5" width="3.8" height="3.8" rx="0.9" fill="currentColor" />
    <rect
      x="8.1"
      y="3.5"
      width="3.8"
      height="3.8"
      rx="0.9"
      fill={active ? "#38bdf8" : "currentColor"}
      fillOpacity={active ? 0.95 : 0.42}
    />
    <rect x="12.7" y="3.5" width="3.8" height="3.8" rx="0.9" fill="currentColor" fillOpacity="0.72" />

    <rect
      x="3.5"
      y="8.1"
      width="3.8"
      height="3.8"
      rx="0.9"
      fill={active ? "#38bdf8" : "currentColor"}
      fillOpacity={active ? 0.85 : 0.35}
    />
    <rect x="8.1" y="8.1" width="3.8" height="3.8" rx="0.9" fill="currentColor" />
    <rect
      x="12.7"
      y="8.1"
      width="3.8"
      height="3.8"
      rx="0.9"
      fill={active ? "#38bdf8" : "currentColor"}
      fillOpacity={active ? 0.9 : 0.4}
    />

    <rect x="3.5" y="12.7" width="3.8" height="3.8" rx="0.9" fill="currentColor" fillOpacity="0.72" />
    <rect
      x="8.1"
      y="12.7"
      width="3.8"
      height="3.8"
      rx="0.9"
      fill={active ? "#38bdf8" : "currentColor"}
      fillOpacity={active ? 0.95 : 0.42}
    />
    <rect x="12.7" y="12.7" width="3.8" height="3.8" rx="0.9" fill="currentColor" />
  </svg>
);

/** Interlocking viewfinder crop brackets */
export const IconCrop: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <path
      d="M6.2 3.2V13.8H16.8"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.2 6.2H13.8V16.8"
      stroke={active ? "#38bdf8" : "currentColor"}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Beautify backdrop frame + sparkle */
export const IconBeautify: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <rect
      x="2.8"
      y="3.3"
      width="14.4"
      height="13.4"
      rx="3"
      fill={active ? "rgba(56,189,248,0.18)" : "none"}
      stroke="currentColor"
      strokeWidth="1.65"
    />
    <rect
      x="5.8"
      y="6.3"
      width="8.4"
      height="7.4"
      rx="1.5"
      fill={active ? "#38bdf8" : "currentColor"}
      fillOpacity={active ? 0.85 : 0.3}
    />
  </svg>
);

/** On-device OCR text scan inside Klippr viewfinder brackets */
export const IconOcr: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <path
      d="M3.5 6.8V4.8C3.5 4.08 4.08 3.5 4.8 3.5H6.8M16.5 6.8V4.8C16.5 4.08 15.92 3.5 15.2 3.5H13.2M3.5 13.2V15.2C3.5 15.92 4.08 16.5 4.8 16.5H6.8M16.5 13.2V15.2C16.5 15.92 15.92 16.5 15.2 16.5H13.2"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path
      d="M6.8 7.8H13.2M6.8 10.2H11.6M6.8 12.6H12.5"
      stroke={active ? "#38bdf8" : "currentColor"}
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </svg>
);

/** Pin floating on top of windows */
export const IconPin: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
  active,
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <path
      d="M7.2 4.2H12.8L12 8.8L14.5 11.3H5.5L8 8.8L7.2 4.2Z"
      fill={active ? "rgba(56,189,248,0.22)" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path
      d="M10 11.3V16.5"
      stroke={active ? "#38bdf8" : "currentColor"}
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

/** Capture Area viewfinder icon */
export const IconCaptureArea: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <path
      d="M3.5 7V4.8C3.5 4.08 4.08 3.5 4.8 3.5H7M16.5 7V4.8C16.5 4.08 15.92 3.5 15.2 3.5H13M3.5 13V15.2C3.5 15.92 4.08 16.5 4.8 16.5H7M16.5 13V15.2C16.5 15.92 15.92 16.5 15.2 16.5H13"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <circle cx="10" cy="10" r="2.2" fill="#38bdf8" />
  </svg>
);

/** Capture Scrolling Snip icon */
export const IconCaptureScroll: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <rect
      x="4.5"
      y="2.8"
      width="11"
      height="14.4"
      rx="2.6"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <path
      d="M10 6.5V13.5M7.5 11.2L10 13.7L12.5 11.2"
      stroke="#38bdf8"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Capture Fullscreen icon */
export const IconCaptureFull: React.FC<KlipprIconProps> = ({
  className = "h-4 w-4",
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <rect
      x="2.8"
      y="4"
      width="14.4"
      height="10.2"
      rx="2.2"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <path
      d="M7.2 16.8H12.8M10 14.2V16.8"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <circle cx="10" cy="9.1" r="1.8" fill="#38bdf8" />
  </svg>
);
