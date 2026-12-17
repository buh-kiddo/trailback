import type { TurnKind } from '../domain/returnRoute.ts';

/**
 * Inline SVG icon set (24×24, stroke-based, inherits text colour).
 * Kept in one file so the app ships no icon font or image requests.
 */
const PATHS = {
  record: <circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" />,
  pin: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  back: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />,
  download: (
    <>
      <path d="M12 4v11" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </>
  ),
  volume: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4 4 0 0 1 0 6" />
      <path d="M18.3 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="m16 9.5 5 5" />
      <path d="m21 9.5-5 5" />
    </>
  ),
  locate: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  flag: (
    <>
      <path d="M5 21V4" />
      <path d="M5 4h11l-2 4 2 4H5" />
    </>
  ),
  arrowUp: (
    <>
      <path d="M12 20V5" />
      <path d="m6 11 6-6 6 6" />
    </>
  ),
  turnLeft: (
    <>
      <path d="M16 20v-7a4 4 0 0 0-4-4H5" />
      <path d="m9 5-4 4 4 4" />
    </>
  ),
  turnRight: (
    <>
      <path d="M8 20v-7a4 4 0 0 1 4-4h7" />
      <path d="m15 5 4 4-4 4" />
    </>
  ),
  keepLeft: (
    <>
      <path d="M15 20v-6L8 7" />
      <path d="M7 12V6h6" />
    </>
  ),
  keepRight: (
    <>
      <path d="M9 20v-6l7-7" />
      <path d="M17 12V6h-6" />
    </>
  ),
  sharpLeft: (
    <>
      <path d="M17 20V8L7 17" />
      <path d="M7 11v6h6" />
    </>
  ),
  sharpRight: (
    <>
      <path d="M7 20V8l10 9" />
      <path d="M17 11v6h-6" />
    </>
  ),
  uTurn: (
    <>
      <path d="M16 20V9a4 4 0 0 0-8 0v4" />
      <path d="m4 10 4 4 4-4" />
    </>
  ),
  compass: <path d="M12 3 18.5 20 12 16.2 5.5 20z" fill="currentColor" stroke="none" />,
  vibrate: (
    <>
      <rect x="8" y="4" width="8" height="16" rx="2" />
      <path d="M4.5 8.5v7M19.5 8.5v7M2 10.5v3M22 10.5v3" />
    </>
  ),
  vibrateOff: (
    <>
      <rect x="8" y="4" width="8" height="16" rx="2" />
      <path d="M3 3l18 18" />
    </>
  ),
  chevronUp: <path d="m6 15 6-6 6 6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  camera: (
    <>
      <path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  note: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M9 11h7M9 15h7" />
    </>
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  share: (
    <>
      <circle cx="18" cy="5.5" r="2.5" />
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="18.5" r="2.5" />
      <path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1" />
    </>
  ),
  pencil: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  scissors: (
    <>
      <circle cx="6" cy="6.5" r="2.5" />
      <circle cx="6" cy="17.5" r="2.5" />
      <path d="M8 8.2 20 18M8 15.8 20 6" />
    </>
  ),
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />,
  road: <path d="M8 3 5 21M16 3l3 18M12 4v3M12 10.5v3M12 17v3" />,
  map: <path d="m3.5 6.5 5.5-2.5 6 2.5 5.5-2.5v13.5l-5.5 2.5-6-2.5-5.5 2.5zM9 4v13.5M15 6.5V20" />,
  mode: (
    <>
      <circle cx="13" cy="4.5" r="2" />
      <path d="m9 21 2.5-6.5 3 2.5V21M8.5 11.5 11 8.5l4 1.5 2.5 3M11 8.5l.5 6" />
    </>
  ),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0L5 13.3a4 4 0 0 0 5.7 5.7l1.3-1.3" />,
  file: <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" />,
  layers: <path d="m12 4 9 5-9 5-9-5zM3 14l9 5 9-5" />,
  /** Two carriageways, one each way: the way back by road. */
  route: <path d="M8 20V5M5 8l3-3 3 3M16 4v15M13 16l3 3 3-3" />,
  north: (
    <>
      <path className="needle-n" d="M12 2.5 15.5 12h-7z" stroke="none" fill="currentColor" />
      <path className="needle-s" d="M12 21.5 8.5 12h7z" stroke="none" fill="currentColor" opacity="0.45" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 22, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

/** The manoeuvre icon for a turn. */
export function turnIconName(kind: TurnKind, side: 'left' | 'right'): IconName {
  if (kind === 'u-turn') return 'uTurn';
  if (kind === 'sharp') return side === 'left' ? 'sharpLeft' : 'sharpRight';
  if (kind === 'keep') return side === 'left' ? 'keepLeft' : 'keepRight';
  return side === 'left' ? 'turnLeft' : 'turnRight';
}
