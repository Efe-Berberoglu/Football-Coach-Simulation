import { memo, useId } from 'react';
import type { BadgeSpec } from '../../core/types';
import type { ClubRef } from '../../worker/views';

const WHITE = '#ffffff';
const NEAR_BLACK = '#111827';

export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mixHash(h: number, salt: number): number {
  let x = (h ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

function pick<T>(items: readonly [T, ...T[]], hash: number): T {
  return items[hash % items.length] ?? items[0];
}

function parseHex(hex: string): readonly [number, number, number] | null {
  const raw = hex.startsWith('#') ? hex.slice(1) : hex;
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return [
      Number.parseInt(raw.charAt(0).repeat(2), 16),
      Number.parseInt(raw.charAt(1).repeat(2), 16),
      Number.parseInt(raw.charAt(2).repeat(2), 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(raw)) {
    return [
      Number.parseInt(raw.slice(0, 2), 16),
      Number.parseInt(raw.slice(2, 4), 16),
      Number.parseInt(raw.slice(4, 6), 16),
    ];
  }
  return null;
}

function toHexChannel(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
}

function mixColor(hexA: string, hexB: string, t: number): string {
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  if (!a || !b) return hexA;
  const clamped = Math.max(0, Math.min(1, t));
  const inv = 1 - clamped;
  return `#${toHexChannel(a[0] * inv + b[0] * clamped)}${toHexChannel(a[1] * inv + b[1] * clamped)}${toHexChannel(a[2] * inv + b[2] * clamped)}`;
}

function darken(hex: string, amount: number): string {
  return mixColor(hex, '#090d16', amount);
}

function lighten(hex: string, amount: number): string {
  return mixColor(hex, WHITE, amount);
}

function luminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0.5;
  const linear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = luminance(hexA);
  const lumB = luminance(hexB);
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

function pickSymbolColor(primary: string, secondary: string): string {
  const base = luminance(primary);
  let best = WHITE;
  let bestRatio = -1;
  for (const candidate of [primary, secondary, WHITE, NEAR_BLACK]) {
    const lum = luminance(candidate);
    const ratio = (Math.max(base, lum) + 0.05) / (Math.min(base, lum) + 0.05);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      best = candidate;
    }
  }
  return best;
}

function pickContrastText(bg: string): string {
  return contrastRatio(bg, WHITE) >= contrastRatio(bg, NEAR_BLACK) ? WHITE : NEAR_BLACK;
}

// ---------------------------------------------------------------- Crest data

interface ShapeGeometry {
  readonly path: string;
  readonly cy: number;
}

const SHAPES: Record<BadgeSpec['shape'], ShapeGeometry> = {
  shield: {
    path: 'M11 8.5Q32 5.5 53 8.5V28.5C53 43.5 42.5 53.5 32 58.5C21.5 53.5 11 43.5 11 28.5Z',
    cy: 32.5,
  },
  circle: {
    path: 'M32 6.5A25.5 25.5 0 1 1 32 57.5A25.5 25.5 0 1 1 32 6.5Z',
    cy: 32,
  },
  diamond: {
    path: 'M32 5.5L57.5 32L32 58.5L6.5 32Z',
    cy: 32,
  },
  crest: {
    path: 'M32 6Q42.5 11.5 53.5 8.5C54.5 18.5 51.5 24.5 52.5 32.5C53.5 44 43.5 53 32 58.5C20.5 53 10.5 44 11.5 32.5C12.5 24.5 9.5 18.5 10.5 8.5Q21.5 11.5 32 6Z',
    cy: 32.25,
  },
};

const PATTERN_PATHS: Partial<Record<BadgeSpec['pattern'], string>> = {
  stripes: 'M14 0H21.5V64H14ZM28.25 0H35.75V64H28.25ZM42.5 0H50V64H42.5Z',
  halves: 'M32 0H64V64H32Z',
  sash: 'M0 0H10L64 54V64H54L0 10Z',
  quarters: 'M32 0H64V32H32ZM0 32H32V64H0Z',
};

const STAR_PATH =
  'M12 2.8L14.4 9.4L21.3 9.6L15.8 13.8L17.8 20.5L12 16.6L6.2 20.5L8.2 13.8L2.7 9.6L9.6 9.4Z';

const SYMBOLS: Readonly<Record<string, string>> = {
  anchor:
    'M12 2A2.5 2.5 0 0 1 13.2 6.7V8.8H16.5V11H13.2V18.8Q16 18.2 17.4 15.3L16.1 14.7L19.8 12.4L19.6 16.5L18.5 15.9C17.6 19.6 15.1 21.8 12 22C8.9 21.8 6.4 19.6 5.5 15.9L4.4 16.5L4.2 12.4L7.9 14.7L6.6 15.3Q8 18.2 10.8 18.8V11H7.5V8.8H10.8V6.7A2.5 2.5 0 0 1 12 2ZM12 3.3A1.2 1.2 0 1 0 12 5.7A1.2 1.2 0 1 0 12 3.3Z',
  anvil:
    'M2 8.2L7 6H21V9.5H18C16.8 10.8 16.2 12.5 16.2 14.5L19 17V19H5V17L7.8 14.5C7.8 12 6.2 10 2 8.2Z',
  bell:
    'M12 3C10.8 3 10.2 3.8 10.2 4.8C7.2 5.6 5.8 8.4 5.8 12.5C5.8 15.2 4.6 16.8 3.5 17.8V19H20.5V17.8C19.4 16.8 18.2 15.2 18.2 12.5C18.2 8.4 16.8 5.6 13.8 4.8C13.8 3.8 13.2 3 12 3ZM9.8 20A2.2 2.2 0 0 0 14.2 20Z',
  bolt: 'M14.2 2L5.2 13.2H11.4L9.6 22L18.8 10.6H12.6Z',
  bridge:
    'M2 7H22V18H20V14.5A1.7 1.7 0 0 0 16.6 14.5V18H15V14A3 3 0 0 0 9 14V18H7.4V14.5A1.7 1.7 0 0 0 4 14.5V18H2Z',
  castle:
    'M3 6H6.5V9H9.5V4.5H14.5V9H17.5V6H21V20H14.6V15.6A2.6 2.6 0 0 0 9.4 15.6V20H3ZM11 8H13V11H11Z',
  chevron:
    'M3 11.2L12 3.5L21 11.2L18.8 13.6L12 7.8L5.2 13.6ZM3 17.7L12 10L21 17.7L18.8 20.1L12 14.3L5.2 20.1Z',
  compass:
    'M12 2L13.8 8.6L17.8 6.2L15.4 10.2L22 12L15.4 13.8L17.8 17.8L13.8 15.4L12 22L10.2 15.4L6.2 17.8L8.6 13.8L2 12L8.6 10.2L6.2 6.2L10.2 8.6ZM12 9.8A2.2 2.2 0 1 0 12 14.2A2.2 2.2 0 1 0 12 9.8Z',
  crescent: 'M19.1 4.3A9.2 9.2 0 1 0 19.1 19.7A7.7 7.7 0 0 1 19.1 4.3Z',
  crown: 'M4.5 16L3 7.2L8.2 11.8L12 5L15.8 11.8L21 7.2L19.5 16ZM4.5 17.4H19.5V19.6H4.5Z',
  falcon:
    'M12 3.5C13.3 3.5 14 4.2 14.3 5L15.8 5.5L14.2 6.4L14.4 8L22 5.2L20.2 10L17.6 11.6L19 13.4L14.2 14.2L15 20.5L12 18.2L9 20.5L9.8 14.2L5 13.4L6.4 11.6L3.8 10L2 5.2L9.6 8L9.8 6.4C9.8 4.6 10.7 3.5 12 3.5Z',
  feather:
    'M3.8 19.6L7.8 15.6C7.4 13.4 8 11 9.5 8.8L11.8 9.6L11 7.2C13.6 4.8 17.2 3.4 20.4 3.6C20.6 6.8 19.2 10.4 16.8 13L14.4 12.2L15.2 14.5C13 16 10.6 16.6 8.4 16.2L4.4 20.2Z',
  flame:
    'M12.6 2.5C13.2 6.8 18.8 9.4 18.8 14.6C18.8 18.5 15.8 21.5 12 21.5C8.2 21.5 5.2 18.5 5.2 14.6C5.2 11.4 7 9 8.6 7.4C8.4 9.2 9.4 10.2 10.2 10.4C9.6 7.4 10.8 4.4 12.6 2.5ZM12.2 12.5C13.8 14.2 14.8 15.6 14.8 17C14.8 18.6 13.5 19.8 12 19.8C10.5 19.8 9.2 18.6 9.2 17C9.2 15.4 10.6 14 12.2 12.5Z',
  gate:
    'M3 6.5L5.5 4H18.5L21 6.5V20H17V12.5A5 5 0 0 0 7 12.5V20H3ZM8.5 11.2H15.5V12.6H15.1V15.4L14.5 16.8L13.9 15.4V12.6H12.6V15.4L12 16.8L11.4 15.4V12.6H10.1V15.4L9.5 16.8L8.9 15.4V12.6H8.5Z',
  griffin:
    'M11 2.8L14.8 3.8L18.5 5.2L16 6.6L15.2 8.4L19.2 9L18.6 11L15.8 11.2L15.4 13.8L18.2 19.6L15.8 20.4L13.4 16L10.2 16.4L10.8 20.4L8.4 20.4L7.6 15.6L4.4 17L3.4 14.8L6.8 13.2L7.6 11.6L3 7.6L4.8 6L6.8 7.6L5.4 4.2L7.8 4.4L10.2 8L11.6 6Z',
  key:
    'M12 2.4A4.6 4.6 0 0 1 13.2 11.4V15.4H17.4V17.2H13.2V18.4H16.6V20.2H13.2V21.4H10.8V11.4A4.6 4.6 0 0 1 12 2.4ZM12 4.9A2.1 2.1 0 1 0 12 9.1A2.1 2.1 0 1 0 12 4.9Z',
  laurel:
    'M11.5 20.5L7.5 19.6L4 17L5.8 15.6L2.8 13L5.4 12.2L3.4 8.6L6.4 8.8L6.2 4.4L9.4 5.4L8.6 8C7.4 11.2 7.8 14.8 11.5 18.4ZM12.5 20.5L16.5 19.6L20 17L18.2 15.6L21.2 13L18.6 12.2L20.6 8.6L17.6 8.8L17.8 4.4L14.6 5.4L15.4 8C16.6 11.2 16.2 14.8 12.5 18.4Z',
  lighthouse:
    'M12 2.5L15.5 5.5H14.8V9H16V10.4H14.6L16.4 19.6H18V21.4H6V19.6H7.6L9.4 10.4H8V9H9.2V5.5H8.5ZM10.6 6.2H13.4V8.4H10.6ZM7.6 6.2L2.5 4.4V9.8L7.6 8.2ZM16.4 6.2L21.5 4.4V9.8L16.4 8.2Z',
  mountain:
    'M14.8 4.8L12.7 9.8L14 8.8L15.2 10.2L17 9.2ZM2 19.5L8.2 9.2L11.2 13.4L12 11.4L14 10.4L15.2 11.8L17.6 10.6L22 19.5Z',
  oak:
    'M12 3C14.6 3 16.2 4.6 16.4 6.2C19.2 6.4 20.8 8.6 20.6 11.2C20.4 13.8 18.4 15.6 15.8 15.6C15 15.6 14.2 15.4 13.6 15.2V18.2L15.8 21H8.2L10.4 18.2V15.2C9.8 15.4 9 15.6 8.2 15.6C5.6 15.6 3.6 13.8 3.4 11.2C3.2 8.6 4.8 6.4 7.6 6.2C7.8 4.6 9.4 3 12 3Z',
  phoenix:
    'M12 2.5L13.4 5.4L13.2 8.2L20.8 3.6L18.4 8.2L21.4 9.6L17.6 12.4L19.2 14.4L13.8 14.8L16.2 19.8L13.6 18.2L12 21.6L10.4 18.2L7.8 19.8L10.2 14.8L4.8 14.4L6.4 12.4L2.6 9.6L5.6 8.2L3.2 3.6L10.8 8.2L10.6 5.4Z',
  pine:
    'M12 2.5L16.8 8.6H14.2L18.6 13.4H15.4L20.4 18.2H13.5V21.5H10.5V18.2H3.6L8.6 13.4H5.4L9.8 8.6H7.2Z',
  'shield-crest':
    'M4.5 3.5H19.5V11C19.5 16.2 16 19.6 12 21.5C8 19.6 4.5 16.2 4.5 11ZM7.2 12.4L12 8.2L16.8 12.4L15.4 14L12 11L8.6 14Z',
  ship:
    'M3 15.6H21C19.8 18.8 17.8 20.4 15.2 20.4H8.8C6.2 20.4 4.2 18.8 3 15.6ZM12.6 4.2C16.6 6.8 18.8 10.6 19.2 14.2H12.6ZM11 6.2V14.2H5.4C6.4 10.8 8.2 8 11 6.2Z',
  stag:
    'M12 10.6L13.2 10.2L15.2 6.8L16.4 3L17.6 6L20.6 3.6L18.4 7.6L21 8.6L17.6 9.6L14.2 11.4L14.8 12.4L17.8 13.6L14.5 15L14 18.8L12 21.2L10 18.8L9.5 15L6.2 13.6L9.2 12.4L9.8 11.4L6.4 9.6L3 8.6L5.6 7.6L3.4 3.6L6.4 6L7.6 3L8.8 6.8L10.8 10.2Z',
  star: STAR_PATH,
  sun:
    'M12 7.4A4.6 4.6 0 1 1 12 16.6A4.6 4.6 0 1 1 12 7.4ZM12 1.8L13.4 6.2H10.6ZM12 22.2L10.6 17.8H13.4ZM22.2 12L17.8 13.4V10.6ZM1.8 12L6.2 10.6V13.4ZM19.2 4.8L17.1 8.7L15.3 6.9ZM19.2 19.2L15.3 17.1L17.1 15.3ZM4.8 19.2L6.9 15.3L8.7 17.1ZM4.8 4.8L8.7 6.9L6.9 8.7Z',
  sword:
    'M12 2L13.6 5.2V14.4H18V16.6H13.2V19.4L14.2 20.6L12 22L9.8 20.6L10.8 19.4V16.6H6V14.4H10.4V5.2Z',
  tower:
    'M7 3.5H9.4V6H10.8V3.5H13.2V6H14.6V3.5H17V8.2L15.8 9.6L16.8 19.4H18V21H6V19.4H7.2L8.2 9.6L7 8.2ZM11 11H13V15.2H11Z',
  wave:
    'M2.5 8.4C5 4.4 8.6 4.4 12 7.4C15.4 10.4 19 10.4 21.5 6.4V9.8C19 13.8 15.4 13.8 12 10.8C8.6 7.8 5 7.8 2.5 11.8ZM2.5 14.8C5 10.8 8.6 10.8 12 13.8C15.4 16.8 19 16.8 21.5 12.8V16.2C19 20.2 15.4 20.2 12 17.2C8.6 14.2 5 14.2 2.5 18.2Z',
  wheat:
    'M12 2.2C13.4 4.2 13.4 6.2 12 7.8C10.6 6.2 10.6 4.2 12 2.2ZM17.2 5.4C17.4 8.2 15.8 9.8 13.4 10.2C13.2 7.4 14.8 5.8 17.2 5.4ZM6.8 5.4C6.6 8.2 8.2 9.8 10.6 10.2C10.8 7.4 9.2 5.8 6.8 5.4ZM17.6 9.4C17.8 12.2 16.2 13.8 13.4 14.2C13.2 11.4 14.8 9.8 17.6 9.4ZM6.4 9.4C6.2 12.2 7.8 13.8 10.6 14.2C10.8 11.4 9.2 9.8 6.4 9.4ZM17.6 13.4C17.8 16.2 16.2 17.8 13.4 18.2C13.2 15.4 14.8 13.8 17.6 13.4ZM6.4 13.4C6.2 16.2 7.8 17.8 10.6 18.2C10.8 15.4 9.2 13.8 6.4 13.4ZM11.3 8.4H12.7V21.8H11.3Z',
  wheel:
    'M12 2.5A9.5 9.5 0 1 1 12 21.5A9.5 9.5 0 1 1 12 2.5ZM12 10.7A1.3 1.3 0 1 0 12 13.3A1.3 1.3 0 1 0 12 10.7ZM19 12.9A7.1 7.1 0 0 1 16.3 17.7L14.3 14.2A3.2 3.2 0 0 0 15.1 12.9ZM14.7 18.6A7.1 7.1 0 0 1 9.3 18.6L11.2 15.1A3.2 3.2 0 0 0 12.8 15.1ZM7.7 17.7A7.1 7.1 0 0 1 5 12.9L8.9 12.9A3.2 3.2 0 0 0 9.7 14.2ZM5 11.1A7.1 7.1 0 0 1 7.7 6.3L9.7 9.8A3.2 3.2 0 0 0 8.9 11.1ZM9.3 5.4A7.1 7.1 0 0 1 14.7 5.4L12.8 8.9A3.2 3.2 0 0 0 11.2 8.9ZM16.3 6.3A7.1 7.1 0 0 1 19 11.1L15.1 11.1A3.2 3.2 0 0 0 14.3 9.8Z',
};

type FrameKind = 'single' | 'double' | 'notched' | 'laurel';
const FRAME_KINDS: readonly [FrameKind, ...FrameKind[]] = [
  'single',
  'double',
  'notched',
  'laurel',
];

const LAUREL_LEAVES_LEFT =
  'M8.5 18.5C5.2 20.6 4.4 24.4 6.2 27.6C8.8 25.4 9.4 21.6 8.5 18.5ZM6.2 28.4C3.1 31.2 3.2 35.4 5.8 38.4C8.2 35.6 8.3 31.4 6.2 28.4ZM6.6 39.2C4.2 42.6 5.2 46.8 8.6 49C10.5 45.8 9.6 41.6 6.6 39.2ZM10.4 49.4C9.2 53.2 11.4 56.8 15.2 57.8C16.2 54 14 50.4 10.4 49.4ZM17.6 56.2C17.8 59.6 21 61.6 24.8 61.2C24.2 57.8 21.2 55.8 17.6 56.2Z';

const LAUREL_STEM_LEFT = 'M9.8 17.2C4.2 29.2 5.4 48.2 27.2 60.4';

const STAR_COORDS: Readonly<Record<1 | 2 | 3, readonly (readonly [number, number])[]>> = {
  1: [[32, 6.2]],
  2: [
    [25.2, 6.8],
    [38.8, 6.8],
  ],
  3: [
    [22.4, 7.6],
    [32, 5.2],
    [41.6, 7.6],
  ],
};

function getStarCount(hash: number): 0 | 1 | 2 | 3 {
  const bucket = hash % 10;
  if (bucket < 5) return 0;
  if (bucket < 8) return 1;
  if (bucket === 8) return 2;
  return 3;
}

export const Crest = memo(function Crest({ club, size = 24 }: { club: ClubRef; size?: number }) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const clipId = `${uid}-clip`;
  const baseGradId = `${uid}-base`;
  const sheenId = `${uid}-sheen`;
  const metalId = `${uid}-metal`;
  const ribbonGradId = `${uid}-ribbon`;

  const { primary, secondary } = club.colors;
  const { shape, pattern, symbol } = club.badge;
  const { path: outline, cy } = SHAPES[shape];
  const patternPath = PATTERN_PATHS[pattern];
  const symbolPath = SYMBOLS[symbol] ?? STAR_PATH;

  const h = hashString(club.id);
  const frame: FrameKind = pick(FRAME_KINDS, mixHash(h, 1));
  const isGold = (mixHash(h, 2) & 1) === 0;
  const starCount = getStarCount(mixHash(h, 3));
  const hasRibbon = (mixHash(h, 4) & 1) === 0;

  const abbr = club.abbr.trim().slice(0, 4).toUpperCase();
  const showDetailFrame = size >= 20;
  const showStars = size >= 28 && starCount > 0;
  const showRibbon = size >= 28 && hasRibbon && abbr.length > 0;

  const primaryTop = lighten(primary, 0.14);
  const primaryBottom = darken(primary, 0.24);
  const outerBorderColor = darken(primary, 0.42);
  const symbolColor = pickSymbolColor(primary, secondary);
  const symbolHalo = luminance(symbolColor) > 0.45 ? '#0b1220' : WHITE;

  const ribbonMid = darken(primary, 0.24);
  const ribbonEdge = darken(primary, 0.42);
  const ribbonFold = darken(primary, 0.58);
  const ribbonTextColor = pickContrastText(ribbonMid);

  const metalStops = isGold
    ? ['#fae7a8', '#d6a43a', '#8c6114', '#ecd074']
    : ['#f8fafc', '#cbd5e1', '#64748b', '#e2e8f0'];

  const bodyTransform = showStars
    ? `translate(32 36) scale(0.86) translate(-32 -${cy})`
    : frame === 'laurel' && showDetailFrame
      ? `translate(32 31.5) scale(0.92) translate(-32 -${cy})`
      : undefined;

  const innerRimTransform = `translate(32 ${cy}) scale(0.88) translate(-32 -${cy})`;
  const doubleFrameTransform = `translate(32 ${cy}) scale(1.06) translate(-32 -${cy})`;

  const symbolTransform = showRibbon
    ? 'translate(32 26.2) scale(0.9) translate(-12 -12)'
    : 'translate(32 32) scale(1.06) translate(-12 -12)';

  const starCoords: readonly (readonly [number, number])[] = showStars && starCount > 0 ? STAR_COORDS[starCount as 1 | 2 | 3] : [];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-labelledby={titleId}
      className="shrink-0"
    >
      <title id={titleId}>{club.name}</title>
      <defs>
        <clipPath id={clipId}>
          <path d={outline} />
        </clipPath>
        <linearGradient id={baseGradId} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor={primaryTop} />
          <stop offset="55%" stopColor={primary} />
          <stop offset="100%" stopColor={primaryBottom} />
        </linearGradient>
        <linearGradient id={sheenId} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor={WHITE} stopOpacity={0.34} />
          <stop offset="42%" stopColor={WHITE} stopOpacity={0.07} />
          <stop offset="52%" stopColor="#000000" stopOpacity={0} />
          <stop offset="100%" stopColor="#000000" stopOpacity={0.28} />
        </linearGradient>
        <linearGradient id={metalId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={metalStops[0]} />
          <stop offset="38%" stopColor={metalStops[1]} />
          <stop offset="72%" stopColor={metalStops[2]} />
          <stop offset="100%" stopColor={metalStops[3]} />
        </linearGradient>
        <linearGradient id={ribbonGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={ribbonEdge} />
          <stop offset="50%" stopColor={ribbonMid} />
          <stop offset="100%" stopColor={ribbonEdge} />
        </linearGradient>
      </defs>

      {showStars && (
        <g>
          {starCoords.map(([sx, sy], index) => (
            <path
              key={index}
              d={STAR_PATH}
              fill={`url(#${metalId})`}
              stroke="#0f172a"
              strokeOpacity={0.45}
              strokeWidth={1.1}
              paintOrder="stroke"
              strokeLinejoin="round"
              transform={`translate(${sx} ${sy}) scale(0.32) translate(-12 -12)`}
            />
          ))}
        </g>
      )}

      <g transform={bodyTransform}>
        {showDetailFrame && frame === 'notched' && (
          <g>
            <circle
              cx={32}
              cy={cy}
              r={29.4}
              fill="none"
              stroke={`url(#${metalId})`}
              strokeWidth={2.2}
              strokeDasharray="2.3 2.9"
              strokeOpacity={0.85}
            />
            <circle
              cx={32}
              cy={cy}
              r={31}
              fill="none"
              stroke={outerBorderColor}
              strokeWidth={0.9}
              strokeOpacity={0.55}
            />
          </g>
        )}

        {showDetailFrame && frame === 'laurel' && (
          <g>
            <path
              d={LAUREL_STEM_LEFT}
              fill="none"
              stroke={`url(#${metalId})`}
              strokeWidth={1.35}
              strokeLinecap="round"
            />
            <path d={LAUREL_LEAVES_LEFT} fill={`url(#${metalId})`} />
            <g transform="translate(64 0) scale(-1 1)">
              <path
                d={LAUREL_STEM_LEFT}
                fill="none"
                stroke={`url(#${metalId})`}
                strokeWidth={1.35}
                strokeLinecap="round"
              />
              <path d={LAUREL_LEAVES_LEFT} fill={`url(#${metalId})`} />
            </g>
            <circle cx={32} cy={60.2} r={2.2} fill={`url(#${metalId})`} />
          </g>
        )}

        {showDetailFrame && frame === 'double' && (
          <path
            d={outline}
            fill="none"
            stroke={`url(#${metalId})`}
            strokeWidth={1.6}
            strokeLinejoin="round"
            transform={doubleFrameTransform}
          />
        )}

        <g clipPath={`url(#${clipId})`}>
          <path d={outline} fill={`url(#${baseGradId})`} />
          {patternPath && <path d={patternPath} fill={secondary} fillOpacity={0.76} />}
          <ellipse cx={32} cy={10} rx={23} ry={11} fill={WHITE} fillOpacity={0.14} />
          <path d={outline} fill={`url(#${sheenId})`} />
          <path
            d={outline}
            fill="none"
            stroke={secondary}
            strokeWidth={4.6}
            strokeLinejoin="round"
          />
        </g>

        <path
          d={outline}
          fill="none"
          stroke={`url(#${metalId})`}
          strokeWidth={1.35}
          strokeLinejoin="round"
          transform={innerRimTransform}
        />

        <path
          d={symbolPath}
          fill={symbolColor}
          fillRule="evenodd"
          stroke={symbolHalo}
          strokeOpacity={0.62}
          strokeWidth={1.7}
          strokeLinejoin="round"
          paintOrder="stroke"
          transform={symbolTransform}
        />

        <path
          d={outline}
          fill="none"
          stroke={outerBorderColor}
          strokeWidth={size < 20 ? 2.4 : 2.1}
          strokeLinejoin="round"
        />
        <path
          d={outline}
          fill="none"
          stroke={`url(#${metalId})`}
          strokeWidth={0.95}
          strokeOpacity={0.85}
          strokeLinejoin="round"
        />

        {showRibbon && (
          <g>
            <path d="M4.5 43.2H13.5V52.4H4.5L7.6 47.8Z" fill={ribbonFold} />
            <path d="M59.5 43.2H50.5V52.4H59.5L56.4 47.8Z" fill={ribbonFold} />
            <path d="M10.5 51.2L13.5 52.4V49.6Z" fill="#000000" fillOpacity={0.35} />
            <path d="M53.5 51.2L50.5 52.4V49.6Z" fill="#000000" fillOpacity={0.35} />
            <path
              d="M10.5 41.2Q32 44.6 53.5 41.2V51.4Q32 54.8 10.5 51.4Z"
              fill={`url(#${ribbonGradId})`}
              stroke={`url(#${metalId})`}
              strokeWidth={1.15}
              strokeLinejoin="round"
            />
            <text
              x={32}
              y={48.1}
              textAnchor="middle"
              dominantBaseline="central"
              fill={ribbonTextColor}
              fontFamily="inherit"
              fontWeight={800}
              fontSize={abbr.length > 3 ? 7.2 : 8.5}
              letterSpacing="0.06em"
            >
              {abbr}
            </text>
          </g>
        )}
      </g>
    </svg>
  );
});

// ---------------------------------------------------------------- Portrait data

interface SkinTone {
  readonly base: string;
  readonly shadow: string;
  readonly lip: string;
}

const SKIN_TONES: readonly [SkinTone, ...SkinTone[]] = [
  { base: '#f9dcc4', shadow: '#e3b896', lip: '#d08e7a' },
  { base: '#f3cab0', shadow: '#d8a382', lip: '#c6836e' },
  { base: '#e9bc96', shadow: '#cb946a', lip: '#b9775e' },
  { base: '#dda87e', shadow: '#bc8157', lip: '#ab6c52' },
  { base: '#ce9466', shadow: '#ac7044', lip: '#9a5e44' },
  { base: '#bc7f52', shadow: '#995e36', lip: '#8a5039' },
  { base: '#a3673f', shadow: '#804b29', lip: '#77422e' },
  { base: '#864f30', shadow: '#65371e', lip: '#623424' },
  { base: '#693b24', shadow: '#4c2817', lip: '#4e281d' },
  { base: '#4d2b1b', shadow: '#351b10', lip: '#3a1d15' },
];

interface HairTone {
  readonly base: string;
  readonly highlight: string;
  readonly shadow: string;
}

const HAIR_TONES: readonly [HairTone, ...HairTone[]] = [
  { base: '#1a1c22', highlight: '#343844', shadow: '#101217' },
  { base: '#342117', highlight: '#513627', shadow: '#22140d' },
  { base: '#643f26', highlight: '#845738', shadow: '#482b18' },
  { base: '#c79c49', highlight: '#e0ba6c', shadow: '#9c7630' },
  { base: '#9b4222', highlight: '#bc5a36', shadow: '#752e15' },
  { base: '#7c8594', highlight: '#a5aebd', shadow: '#5b6370' },
];

const EYE_COLORS: readonly [string, ...string[]] = [
  '#231f20',
  '#3e2a1d',
  '#4f3b24',
  '#35505e',
  '#3d5945',
];

const FACE_SHAPES: readonly [string, ...string[]] = [
  'M21.5 23C21.5 13.2 42.5 13.2 42.5 23V31C42.5 39 37.5 44.5 32 44.5C26.5 44.5 21.5 39 21.5 31Z',
  'M21 23C21 13.5 43 13.5 43 23V33.2C43 38.6 39.2 42.5 35.4 43.8L32 44.6L28.6 43.8C24.8 42.5 21 38.6 21 33.2Z',
  'M20.6 24.8C20.6 14 43.4 14 43.4 24.8V30.4C43.4 39.4 38.2 44.2 32 44.2C25.8 44.2 20.6 39.4 20.6 30.4Z',
];

type HairStyle =
  | 'bald'
  | 'buzz'
  | 'short'
  | 'curly'
  | 'afro'
  | 'long'
  | 'bun'
  | 'mohawk'
  | 'sidePart'
  | 'slicked';

const HAIR_STYLES: readonly [HairStyle, ...HairStyle[]] = [
  'bald',
  'buzz',
  'short',
  'curly',
  'afro',
  'long',
  'bun',
  'mohawk',
  'sidePart',
  'slicked',
];

type FacialHair = 'none' | 'stubble' | 'beard' | 'moustache';
const FACIAL_HAIRS: readonly [FacialHair, ...FacialHair[]] = [
  'none',
  'none',
  'stubble',
  'beard',
  'moustache',
];

type BrowStyle = 'straight' | 'arched' | 'thick';
const BROW_STYLES: readonly [BrowStyle, ...BrowStyle[]] = ['straight', 'arched', 'thick'];

type CollarStyle = 'crew' | 'vneck' | 'polo';
const COLLAR_STYLES: readonly [CollarStyle, ...CollarStyle[]] = ['crew', 'vneck', 'polo'];

const EYE_SPREADS: readonly [number, ...number[]] = [4.2, 4.7, 5.2];

function renderHairBack(style: HairStyle, hair: HairTone, secondary: string) {
  switch (style) {
    case 'afro':
      return <circle cx={32} cy={22.4} r={15.6} fill={hair.base} />;
    case 'long':
      return (
        <path
          d="M18.2 23.5C18.2 11.4 45.8 11.4 45.8 23.5L46.8 44.5C46.8 47.4 43.8 49.2 40.6 48.6L39.2 38.8H24.8L23.4 48.6C20.2 49.2 17.2 47.4 17.2 44.5Z"
          fill={hair.shadow}
        />
      );
    case 'bun':
      return (
        <g>
          <circle cx={32} cy={10.4} r={4.5} fill={hair.base} />
          <path
            d="M29.4 9C30.8 7.6 33.2 7.6 34.6 9"
            fill="none"
            stroke={hair.highlight}
            strokeWidth={0.9}
            strokeLinecap="round"
          />
          <rect x={28.5} y={13.2} width={7} height={1.8} rx={0.9} fill={secondary} />
        </g>
      );
    default:
      return null;
  }
}

function renderHairFront(style: HairStyle, hair: HairTone) {
  switch (style) {
    case 'bald':
      return (
        <ellipse
          cx={28.8}
          cy={18.6}
          rx={4.6}
          ry={2.1}
          fill={WHITE}
          fillOpacity={0.18}
          transform="rotate(-16 28.8 18.6)"
        />
      );
    case 'buzz':
      return (
        <path
          d="M21 25.4V22.4C21 13.6 43 13.6 43 22.4V25.4L41.5 24.4V21.5C38.6 19.2 35.6 18.6 32 18.6C28.4 18.6 25.4 19.2 22.5 21.5V24.4Z"
          fill={hair.base}
          fillOpacity={0.86}
        />
      );
    case 'short':
      return (
        <g>
          <path
            d="M20.6 26.4C20.2 18.8 22.2 12.6 32 12.4C41.8 12.6 43.8 18.8 43.4 26.4L41.7 24.6C41.7 21.2 40.2 19.6 38.2 19.4C35.8 21 32.8 21.4 29.6 20.3C27.2 21.2 24.5 20.6 22.3 21.5V24.6Z"
            fill={hair.base}
          />
          <path
            d="M26 15.6C29.4 14.3 34.4 14.4 37.8 16.2"
            fill="none"
            stroke={hair.highlight}
            strokeWidth={1.1}
            strokeLinecap="round"
          />
        </g>
      );
    case 'curly':
      return (
        <g>
          <path
            d="M20.6 25.6C19.4 22.4 19.6 18.6 21.6 16.6C22 13.4 25 11.4 28.2 11.9C30.3 10.2 33.7 10.2 35.8 11.9C39 11.4 42 13.4 42.4 16.6C44.4 18.6 44.6 22.4 43.4 25.6L41.5 24.4C41.5 21.4 40 19.4 38 19.8C36.2 21 33.8 21 32 19.8C30.2 21 27.8 21 26 19.8C24 19.4 22.5 21.4 22.5 24.4Z"
            fill={hair.base}
          />
          <path
            d="M25.5 15.6A2.2 2.2 0 0 1 29.2 14.6M31.2 14.2A2.2 2.2 0 0 1 35 14.6M36.4 15.8A2 2 0 0 1 39.2 17"
            fill="none"
            stroke={hair.highlight}
            strokeWidth={1}
            strokeLinecap="round"
          />
        </g>
      );
    case 'afro':
      return (
        <g>
          <path
            d="M20.6 25.4C20.6 18.6 24.8 16.4 32 16.4C39.2 16.4 43.4 18.6 43.4 25.4L42 24.4C41.8 20.2 38.4 18.6 32 18.6C25.6 18.6 22.2 20.2 22 24.4Z"
            fill={hair.base}
          />
          <path
            d="M21.8 14.6A12.5 12.5 0 0 1 39.6 12.2"
            fill="none"
            stroke={hair.highlight}
            strokeWidth={1.2}
            strokeLinecap="round"
            strokeOpacity={0.65}
          />
        </g>
      );
    case 'long':
      return (
        <g>
          <path
            d="M20.4 27.6C19.8 18.4 23 12.4 32 12.4C41 12.4 44.2 18.4 43.6 27.6L41.6 25.4C41.5 20.8 38.8 18.4 34 18.2C33.2 20.2 31.6 21.2 30 21.2C26.8 21.2 23.2 21.8 22.4 25.4Z"
            fill={hair.base}
          />
          <path
            d="M25.6 15.6C29.4 14.2 34.8 14.2 38.4 15.8"
            fill="none"
            stroke={hair.highlight}
            strokeWidth={1.1}
            strokeLinecap="round"
          />
        </g>
      );
    case 'bun':
      return (
        <path
          d="M20.8 25.8C20.6 17.8 23.8 13.4 32 13.4C40.2 13.4 43.4 17.8 43.2 25.8L41.6 24.6C41.4 20.4 38 18.2 32 18.2C26 18.2 22.6 20.4 22.4 24.6Z"
          fill={hair.base}
        />
      );
    case 'mohawk':
      return (
        <g>
          <path
            d="M21.2 25V22.2C21.2 18.4 23.8 16.2 27.8 15.4V19.6C24.8 20.2 22.8 21.6 22.4 24.4ZM42.8 25V22.2C42.8 18.4 40.2 16.2 36.2 15.4V19.6C39.2 20.2 41.2 21.6 41.6 24.4Z"
            fill={hair.base}
            fillOpacity={0.28}
          />
          <path
            d="M27.6 19.8C27.2 14.2 28.5 9.2 32 8.4C35.5 9.2 36.8 14.2 36.4 19.8C34.8 19.1 33.4 18.8 32 18.8C30.6 18.8 29.2 19.1 27.6 19.8Z"
            fill={hair.base}
          />
          <path
            d="M32 10.6V17.4"
            stroke={hair.highlight}
            strokeWidth={1.1}
            strokeLinecap="round"
          />
        </g>
      );
    case 'sidePart':
      return (
        <g>
          <path
            d="M20.6 26.2C20.2 17.8 22.6 12.4 32.4 12.2C41.4 12 43.8 17.6 43.4 26.2L41.6 24.6C41.6 20.8 40 19.2 37.8 19.4C33.6 21.2 29.4 21.6 26.6 19.2L25.4 20.8C23.8 21.2 22.6 22.2 22.4 24.6Z"
            fill={hair.base}
          />
          <path
            d="M27.4 15.4C31.4 14.3 36.2 14.8 39.2 16.8"
            fill="none"
            stroke={hair.highlight}
            strokeWidth={1.15}
            strokeLinecap="round"
          />
        </g>
      );
    case 'slicked':
      return (
        <g>
          <path
            d="M20.8 26.2C20.4 18.6 22 11.2 32 10.6C42 11.2 43.6 18.6 43.2 26.2L41.6 24.6C41.4 20.4 39.2 18.2 32 18.2C24.8 18.2 22.6 20.4 22.4 24.6Z"
            fill={hair.base}
          />
          <path
            d="M25.6 14.8C29.4 13.4 34.6 13.4 38.4 14.8M27.6 16.8C30.4 15.9 33.6 15.9 36.4 16.8"
            fill="none"
            stroke={hair.highlight}
            strokeWidth={1}
            strokeLinecap="round"
          />
        </g>
      );
  }
}

function renderEyebrows(style: BrowStyle, leftX: number, rightX: number, color: string) {
  const strokeWidth = style === 'thick' ? 1.75 : 1.25;
  if (style === 'arched') {
    return (
      <g fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
        <path d={`M${leftX - 2.3} 25.8Q${leftX} 24.2 ${leftX + 2.2} 25.5`} />
        <path d={`M${rightX - 2.2} 25.5Q${rightX} 24.2 ${rightX + 2.3} 25.8`} />
      </g>
    );
  }
  return (
    <g fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round">
      <path d={`M${leftX - 2.3} 25.5L${leftX + 2.2} 25.1`} />
      <path d={`M${rightX - 2.2} 25.1L${rightX + 2.3} 25.5`} />
    </g>
  );
}

function renderCollar(style: CollarStyle, secondary: string) {
  switch (style) {
    case 'vneck':
      return (
        <path
          d="M25.6 47.2L32 55.2L38.4 47.2"
          fill="none"
          stroke={secondary}
          strokeWidth={2.3}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      );
    case 'polo':
      return (
        <path
          d="M25.4 47.1L29.6 53.2L32 51.1L34.4 53.2L38.6 47.1L36.2 46.5L32 50L27.8 46.5Z"
          fill={secondary}
          strokeLinejoin="round"
        />
      );
    case 'crew':
      return (
        <path
          d="M25.6 47.2C27.2 51.5 29.4 53.3 32 53.3C34.6 53.3 36.8 51.5 38.4 47.2"
          fill="none"
          stroke={secondary}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
      );
  }
}

export const Portrait = memo(function Portrait({
  seed,
  primary,
  secondary,
  size = 64,
  title,
}: {
  seed: string;
  primary: string;
  secondary: string;
  size?: number;
  title?: string;
}) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const cardClipId = `${uid}-card`;
  const faceClipId = `${uid}-face`;
  const bgGradId = `${uid}-bg`;
  const glowId = `${uid}-glow`;
  const shirtGradId = `${uid}-shirt`;

  const h = hashString(seed);
  const skin = pick(SKIN_TONES, mixHash(h, 1));
  const facePath = pick(FACE_SHAPES, mixHash(h, 2));
  const hairStyle = pick(HAIR_STYLES, mixHash(h, 3));
  const hair = pick(HAIR_TONES, mixHash(h, 4));
  const facialHair = pick(FACIAL_HAIRS, mixHash(h, 5));
  const browStyle = pick(BROW_STYLES, mixHash(h, 6));
  const eyeSpread = pick(EYE_SPREADS, mixHash(h, 7));
  const eyeColor = pick(EYE_COLORS, mixHash(h, 8));
  const collarStyle = pick(COLLAR_STYLES, mixHash(h, 9));
  const hasSmile = (mixHash(h, 10) & 1) === 0;

  const leftEyeX = 32 - eyeSpread;
  const rightEyeX = 32 + eyeSpread;
  const bgDark = darken(primary, 0.52);
  const shirtTop = lighten(primary, 0.08);
  const shirtBottom = darken(primary, 0.2);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : undefined}
      aria-labelledby={title ? titleId : undefined}
      aria-hidden={title ? undefined : true}
      className="shrink-0"
    >
      {title && <title id={titleId}>{title}</title>}
      <defs>
        <clipPath id={cardClipId}>
          <rect x={0} y={0} width={64} height={64} rx={12} />
        </clipPath>
        <clipPath id={faceClipId}>
          <path d={facePath} />
        </clipPath>
        <linearGradient id={bgGradId} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor={primary} />
          <stop offset="100%" stopColor={bgDark} />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="42%" r="48%">
          <stop offset="0%" stopColor={WHITE} stopOpacity={0.22} />
          <stop offset="100%" stopColor={WHITE} stopOpacity={0} />
        </radialGradient>
        <linearGradient id={shirtGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={shirtTop} />
          <stop offset="100%" stopColor={shirtBottom} />
        </linearGradient>
      </defs>

      <g clipPath={`url(#${cardClipId})`}>
        <rect x={0} y={0} width={64} height={64} fill={`url(#${bgGradId})`} />
        <rect x={0} y={0} width={64} height={64} fill={`url(#${glowId})`} />

        {renderHairBack(hairStyle, hair, secondary)}

        {/* Shoulders & jersey */}
        <path
          d="M8 64C9.2 53.4 16.4 48.4 26 47.1H38C47.6 48.4 54.8 53.4 56 64Z"
          fill={`url(#${shirtGradId})`}
          stroke="#000000"
          strokeOpacity={0.24}
          strokeWidth={0.9}
        />
        <path
          d="M14.4 52.3C17.2 50.2 20.6 48.8 24.4 48L23.1 50.4C19.8 51.1 17 52.3 14.8 54Z"
          fill={secondary}
          fillOpacity={0.9}
        />
        <path
          d="M49.6 52.3C46.8 50.2 43.4 48.8 39.6 48L40.9 50.4C44.2 51.1 47 52.3 49.2 54Z"
          fill={secondary}
          fillOpacity={0.9}
        />
        <path
          d="M32 52V64"
          stroke="#000000"
          strokeOpacity={0.1}
          strokeWidth={1.2}
        />

        {/* Neck & collar */}
        <path
          d="M27.2 39.4H36.8V49C36.8 51.3 34.7 53 32 53C29.3 53 27.2 51.3 27.2 49Z"
          fill={skin.base}
        />
        <path
          d="M27.2 40.2H36.8V44.8C35.4 46.2 33.8 46.8 32 46.8C30.2 46.8 28.6 46.2 27.2 44.8Z"
          fill={skin.shadow}
        />
        {renderCollar(collarStyle, secondary)}

        {/* Ears */}
        <ellipse cx={20.8} cy={29.8} rx={2.2} ry={3.3} fill={skin.base} />
        <path
          d="M20.6 28.2C19.8 28.9 19.8 30.8 20.8 31.4"
          fill="none"
          stroke={skin.shadow}
          strokeWidth={0.9}
          strokeLinecap="round"
        />
        <ellipse cx={43.2} cy={29.8} rx={2.2} ry={3.3} fill={skin.base} />
        <path
          d="M43.4 28.2C44.2 28.9 44.2 30.8 43.2 31.4"
          fill="none"
          stroke={skin.shadow}
          strokeWidth={0.9}
          strokeLinecap="round"
        />

        {/* Head & facial shading */}
        <path d={facePath} fill={skin.base} />
        <g clipPath={`url(#${faceClipId})`}>
          <path
            d="M34 13H45V46H34C38.5 41 39.8 34 39.8 27C39.8 21 38 16 34 13Z"
            fill={skin.shadow}
            fillOpacity={0.34}
          />
          {facialHair === 'stubble' && (
            <g fill={hair.base} fillOpacity={0.22}>
              <path d="M19.5 31.6Q25.2 36.2 32 36.2Q38.8 36.2 44.5 31.6V46H19.5Z" />
              <path d="M27.6 35.8Q32 34.5 36.4 35.8Q32 36.9 27.6 35.8Z" />
            </g>
          )}
          {facialHair === 'beard' && (
            <g>
              <path
                d="M19.5 30.8Q23.5 34.4 27.4 36L28.8 35.3Q32 34.2 35.2 35.3L36.6 36Q40.5 34.4 44.5 30.8V46H19.5Z"
                fill={hair.base}
              />
              <path
                d="M29.4 37.1H34.6C34.2 39.2 33.2 39.8 32 39.8C30.8 39.8 29.8 39.2 29.4 37.1Z"
                fill={skin.base}
              />
            </g>
          )}
        </g>

        {facialHair === 'beard' && (
          <path
            d="M24.2 40.6Q32 46.8 39.8 40.6Q36.2 44.8 32 45.2Q27.8 44.8 24.2 40.6Z"
            fill={hair.base}
          />
        )}

        {facialHair === 'moustache' && (
          <path
            d="M27.2 36.2C28.8 34.6 30.8 34.6 32 35.3C33.2 34.6 35.2 34.6 36.8 36.2C35.2 36.9 33.4 36.9 32 36.3C30.6 36.9 28.8 36.9 27.2 36.2Z"
            fill={hair.base}
          />
        )}

        {/* Eyebrows */}
        {renderEyebrows(browStyle, leftEyeX, rightEyeX, hair.base)}

        {/* Eyes */}
        <g>
          <ellipse cx={leftEyeX} cy={28.6} rx={2.05} ry={1.45} fill="#f8fafc" />
          <circle cx={leftEyeX} cy={28.6} r={1.12} fill={eyeColor} />
          <circle cx={leftEyeX - 0.35} cy={28.25} r={0.38} fill={WHITE} />
          <path
            d={`M${leftEyeX - 2.1} 28.2Q${leftEyeX} 26.8 ${leftEyeX + 2.1} 28.2`}
            fill="none"
            stroke="#1e1b18"
            strokeOpacity={0.65}
            strokeWidth={0.75}
            strokeLinecap="round"
          />

          <ellipse cx={rightEyeX} cy={28.6} rx={2.05} ry={1.45} fill="#f8fafc" />
          <circle cx={rightEyeX} cy={28.6} r={1.12} fill={eyeColor} />
          <circle cx={rightEyeX - 0.35} cy={28.25} r={0.38} fill={WHITE} />
          <path
            d={`M${rightEyeX - 2.1} 28.2Q${rightEyeX} 26.8 ${rightEyeX + 2.1} 28.2`}
            fill="none"
            stroke="#1e1b18"
            strokeOpacity={0.65}
            strokeWidth={0.75}
            strokeLinecap="round"
          />
        </g>

        {/* Nose */}
        <path
          d="M32 28.6V32.7Q31.1 33.5 32.8 33.5"
          fill="none"
          stroke={skin.shadow}
          strokeWidth={1.15}
          strokeLinecap="round"
        />

        {/* Mouth */}
        <path
          d={hasSmile ? 'M29.4 37.6Q32 39.2 34.6 37.5' : 'M29.6 38H34.4'}
          fill="none"
          stroke={skin.lip}
          strokeWidth={1.2}
          strokeLinecap="round"
        />

        {/* Front hair */}
        {renderHairFront(hairStyle, hair)}

        {/* Subtle card rim */}
        <rect
          x={0.75}
          y={0.75}
          width={62.5}
          height={62.5}
          rx={11.25}
          fill="none"
          stroke={WHITE}
          strokeOpacity={0.14}
          strokeWidth={1.5}
        />
      </g>
    </svg>
  );
});
