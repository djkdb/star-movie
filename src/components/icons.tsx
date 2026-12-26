/**
 * Small drawn marks for the interface.
 *
 * Everything here replaced a character that was standing in for an icon —
 * 🎟️, 🖼️, ✨, ✦, 🎬. A character is not a shape we control: the platform
 * picks the font, so the same mark arrives flat on one phone and as a colour
 * emoji on the next, sits on a baseline instead of centred, and in one case
 * (a note plus a combining slash) rendered as two glyphs side by side.
 *
 * All of these share the dock's 24-unit grid and 1.5 stroke, so a mark dropped
 * into a new surface already matches the rest.
 */

import type { ReactNode } from 'react';

interface MarkProps {
  /** Rendered size in px. Defaults to the inline text size. */
  size?: number;
  children: ReactNode;
}

function Mark({ size = 16, children }: MarkProps) {
  return (
    <svg
      aria-hidden="true"
      className="icon-mark"
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.5"
      viewBox="0 0 24 24"
      width={size}
    >
      {children}
    </svg>
  );
}

/** A torn-edge admission ticket, for the gacha ticket tally. */
export function TicketIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <path d="M3.5 8.5 A2 2 0 0 0 3.5 15.5 V18 a1 1 0 0 0 1 1 h15 a1 1 0 0 0 1-1 v-2.5 a2 2 0 0 1 0-7 V6 a1 1 0 0 0-1-1 h-15 a1 1 0 0 0-1 1 Z" />
      <path d="M14 7.5 V9 M14 11.2 V12.8 M14 15 V16.5" />
    </Mark>
  );
}

/** A framed picture, for the sky-image export. */
export function ImageIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <rect height="15" rx="2.2" width="18" x="3" y="4.5" />
      <circle cx="8.6" cy="10" r="1.6" />
      <path d="M3.4 16.2 L8.8 11.6 L13.2 15.4 L16.4 12.8 L20.6 16.4" />
    </Mark>
  );
}

/** A four-point sparkle with a small companion, for a repeat viewing. */
export function SparkleIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <path d="M10 3.5 L11.6 8.4 L16.5 10 L11.6 11.6 L10 16.5 L8.4 11.6 L3.5 10 L8.4 8.4 Z" />
      <path d="M17.5 14.5 L18.3 16.7 L20.5 17.5 L18.3 18.3 L17.5 20.5 L16.7 18.3 L14.5 17.5 L16.7 16.7 Z" />
    </Mark>
  );
}

/** A filled four-point star, the badge on an unlock announcement. */
export function UnlockBadgeIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <path
        d="M12 2.6 L14.1 9.9 L21.4 12 L14.1 14.1 L12 21.4 L9.9 14.1 L2.6 12 L9.9 9.9 Z"
        fill="currentColor"
        stroke="none"
      />
    </Mark>
  );
}

/** A film frame, standing in for a poster that TMDB does not have. */
export function FilmFrameIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <rect height="15" rx="2.2" width="18" x="3" y="4.5" />
      <path d="M7.6 4.5 V19.5 M16.4 4.5 V19.5 M3 12 H21" />
    </Mark>
  );
}

export function SearchIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="M15.6 15.6 L20.2 20.2" />
    </Mark>
  );
}

export function CloseIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <path d="M6.5 6.5 L17.5 17.5 M17.5 6.5 L6.5 17.5" />
    </Mark>
  );
}

export function PlayIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <path d="M8 5.5 L18.5 12 L8 18.5 Z" fill="currentColor" />
    </Mark>
  );
}

export function PencilIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <path d="M5 19 L6 15 L15.8 5.2 a1.7 1.7 0 0 1 2.4 0 L18.8 5.8 a1.7 1.7 0 0 1 0 2.4 L9 18 Z" />
      <path d="M14.2 6.8 L17.2 9.8" />
    </Mark>
  );
}

/** Round again: the same film on another night. */
export function ReplayIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <path d="M5.2 9.6 A7.4 7.4 0 1 1 4.6 12.9" />
      <path d="M5 5.2 V9.8 H9.6" />
    </Mark>
  );
}

export function ShareIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <path d="M12 14.6 V4 M8.2 7.6 L12 3.8 L15.8 7.6" />
      <path d="M7.4 11 H6 a1.4 1.4 0 0 0-1.4 1.4 V18.6 A1.4 1.4 0 0 0 6 20 H18 a1.4 1.4 0 0 0 1.4-1.4 V12.4 A1.4 1.4 0 0 0 18 11 H16.6" />
    </Mark>
  );
}

/** Three stars joined, for making a constellation. */
export function ConstellationIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <path d="M6.4 16.4 L10.4 8.6 M12.8 7.9 L17.6 14" />
      <circle cx="5.6" cy="18" r="1.8" />
      <circle cx="11.4" cy="6.8" r="1.8" />
      <circle cx="18.6" cy="15.6" r="1.8" />
    </Mark>
  );
}

export function BlackholeIcon({ size }: { size?: number }) {
  return (
    <Mark size={size}>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M8.4 9.8 C4.6 10.4 2.6 11.6 3 13 C3.5 14.8 8 15 12.6 13.9 C17.4 12.8 21.2 10.6 20.8 9 C20.5 7.9 18.4 7.6 15.4 8" />
    </Mark>
  );
}

export function ChevronIcon({ size, direction }: { size?: number; direction: 'left' | 'right' }) {
  return (
    <Mark size={size}>
      <path d={direction === 'left' ? 'M14.5 6 L8.5 12 L14.5 18' : 'M9.5 6 L15.5 12 L9.5 18'} />
    </Mark>
  );
}
