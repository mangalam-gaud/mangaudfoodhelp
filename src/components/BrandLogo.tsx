import { useId } from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Luxury obsidian, brushed-gold & warm-ivory emblem representing Mangaud-FoodHelp:
 * a symmetrical lotus-dome cloche arch above a shared harvest bowl crowned by a beacon star.
 */
export function BrandLogo({ size = 38, className = '' }: BrandLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `mfh-bg-${uid}`;
  const goldId = `mfh-gold-${uid}`;
  const goldVId = `mfh-gold-v-${uid}`;
  const ivoryId = `mfh-ivory-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 drop-shadow-[0_2px_6px_rgba(22,20,18,0.22)] ${className}`}
    >
      <defs>
        <radialGradient id={bgId} cx="50%" cy="36%" r="74%">
          <stop offset="0%" stopColor="#2A251F" />
          <stop offset="56%" stopColor="#141210" />
          <stop offset="100%" stopColor="#0A0907" />
        </radialGradient>
        <linearGradient id={goldId} x1="14" y1="14" x2="114" y2="114" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4E0A6" />
          <stop offset="32%" stopColor="#D4AF5A" />
          <stop offset="68%" stopColor="#9A722B" />
          <stop offset="100%" stopColor="#E9C97C" />
        </linearGradient>
        <linearGradient id={goldVId} x1="64" y1="22" x2="64" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F7E7B4" />
          <stop offset="50%" stopColor="#C8A252" />
          <stop offset="100%" stopColor="#8B6628" />
        </linearGradient>
        <linearGradient id={ivoryId} x1="64" y1="48" x2="64" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFDF8" />
          <stop offset="100%" stopColor="#ECE3D1" />
        </linearGradient>
      </defs>

      <rect width="128" height="128" rx="29" fill={`url(#${bgId})`} />

      {/* Double-line burnished gold squircle frame */}
      <rect x="9" y="9" width="110" height="110" rx="23" stroke={`url(#${goldId})`} strokeWidth="2.4" />
      <rect
        x="14.5"
        y="14.5"
        width="99"
        height="99"
        rx="18.5"
        stroke={`url(#${goldId})`}
        strokeOpacity="0.68"
        strokeWidth="1.35"
      />

      {/* Apex beacon star */}
      <path
        d="M64 23L66.8 30.2L74 33L66.8 35.8L64 43L61.2 35.8L54 33L61.2 30.2L64 23Z"
        fill={`url(#${goldVId})`}
      />

      {/* Lotus cloche dome arches */}
      <path
        d="M31 73C31 54.5 45.8 45.5 64 45.5C82.2 45.5 97 54.5 97 73"
        stroke={`url(#${goldId})`}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M64 45.5C55.4 52.8 49.4 62 47 73"
        stroke={`url(#${goldId})`}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M64 45.5C72.6 52.8 78.6 62 81 73"
        stroke={`url(#${goldId})`}
        strokeWidth="1.9"
        strokeLinecap="round"
      />

      {/* Warm ivory lotus petals */}
      <path d="M34 73C36 67 42 63.5 49.5 65.5C53 67.2 56 70 58 73H34Z" fill={`url(#${ivoryId})`} />
      <path d="M94 73C92 67 86 63.5 78.5 65.5C75 67.2 72 70 70 73H94Z" fill={`url(#${ivoryId})`} />
      <path d="M43 73C42.5 62.5 47.6 55.5 55.2 54C58.8 59 61.3 65.5 62.3 73H43Z" fill={`url(#${ivoryId})`} />
      <path d="M85 73C85.5 62.5 80.4 55.5 72.8 54C69.2 59 66.7 65.5 65.7 73H85Z" fill={`url(#${ivoryId})`} />
      <path
        d="M64 51.5C57.5 57.6 54.4 65 56 73H72C73.6 65 70.5 57.6 64 51.5Z"
        fill={`url(#${ivoryId})`}
        stroke={`url(#${goldId})`}
        strokeWidth="2.1"
        strokeLinejoin="round"
      />

      {/* Precision gold horizon bar */}
      <rect x="28" y="75.5" width="72" height="2.8" rx="1.4" fill={`url(#${goldId})`} />

      {/* Shared harvest serving bowl & pedestal */}
      <path
        d="M31 80.5H97C94 93.8 80.8 102 64 102C47.2 102 34 93.8 31 80.5Z"
        fill={`url(#${ivoryId})`}
        stroke={`url(#${goldId})`}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path d="M53.5 80.5C52.5 89.2 55.5 96.2 59 101" stroke={`url(#${goldId})`} strokeWidth="1.9" strokeLinecap="round" />
      <path d="M74.5 80.5C75.5 89.2 72.5 96.2 69 101" stroke={`url(#${goldId})`} strokeWidth="1.9" strokeLinecap="round" />
      <path
        d="M51 101.2C53 99 56.5 98.5 64 98.5C71.5 98.5 75 99 77 101.2L78.6 105H49.4L51 101.2Z"
        fill={`url(#${goldVId})`}
      />
    </svg>
  );
}
