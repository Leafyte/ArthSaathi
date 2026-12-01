/**
 * ArthSaathi Neo-Brutalist Design System — Single Source of Truth
 * Vivid 5-color fintech palette + solid #000000 borders + zero-blur hard shadows.
 * All semantic text/surface pairs meet WCAG AA (>= 4.5:1).
 */

export const brutal = {
  // Core Neutrals
  ink: '#000000',
  dark: '#0A0A0A',
  canvas: '#FAF9F5',
  card: '#FFFFFF',
  muted: '#E8E6DF',

  // Curated 5-Color Vivid Fintech Palette (mix of Mint + Electric Yellow + Teal + Coral + Sky + Lilac)
  mint: '#64E78E',      // Primary money / income / safe-to-spend / primary CTA
  yellow: '#F9FF73',    // Electric yellow highlights, stickers, active tabs, mic
  teal: '#2DD4BF',      // ArthSaathi signature teal (Total Balance, voice)
  coral: '#FF8A7A',     // Salmon-coral expenses, bills, urgency
  sky: '#70A1FF',       // Cornflower sky blue (UPI/digital, forecast, goals)
  lilac: '#DDA0FF',     // Playful violet sticker accent

  // Geometry (Rounded Neo-Brutalist — smooth cards + full pill controls)
  border: 2.5,
  borderThick: 3,
  shadow: 4,
  shadowSm: 2,
  shadowLg: 6,
  radiusCard: 22,
  radiusInput: 16,
  radiusPill: 999,
} as const;

export const colors = {
  // Brand / High-Contrast Ink & Electric Highlight (WCAG AA verified >= 4.5:1)
  primary: '#0A0A0A',
  primaryDark: '#000000',
  primaryLight: '#F9FF73',
  onPrimary: '#FFFFFF',

  // Status: Green (On Track)
  success: '#065F46',
  successLight: '#B8F7CC',
  onSuccess: '#FFFFFF',

  // Status: Amber (Tight Margin)
  amber: '#78350F',
  amberRing: '#F59E0B',
  amberLight: '#F9FF73',
  onAmber: '#FFFFFF',

  // Status: Coral Red (Bill Deficit Risk)
  danger: '#B91C1C',
  dangerRing: '#EF4444',
  dangerLight: '#FFD2CC',
  onDanger: '#FFFFFF',

  // Surfaces & Neutrals
  background: '#FAF9F5',
  surface: '#FFFFFF',
  surfaceAlt: '#ECEAE3',
  border: '#000000',

  // Typography
  textPrimary: '#0A0A0A',
  textSecondary: '#27272A',
  textMuted: '#52525B',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/**
 * Rounded Neo-Brutalist geometry: friendly rounded cards and full pill buttons/chips.
 */
export const radii = {
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  full: 999,
} as const;

export const typography = {
  fontRegular: 'Nunito_500Medium',
  fontMedium: 'Nunito_600SemiBold',
  fontSemiBold: 'Nunito_700Bold',
  fontBold: 'Nunito_700Bold',
  fontKannadaRegular: 'NotoSansKannada_400Regular',
  fontKannadaSemiBold: 'NotoSansKannada_600SemiBold',
  fontKannadaBold: 'NotoSansKannada_700Bold',

  sizes: {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 18,
    xl: 22,
    xxl: 28,
    hero: 38,
  },
} as const;

export const MIN_TOUCH_TARGET = 48;

export function getFontFamily(
  lang: string,
  weight: 'regular' | 'medium' | 'semibold' | 'bold' = 'regular',
): string {
  if (lang === 'kn') {
    if (weight === 'bold') return typography.fontKannadaBold;
    if (weight === 'semibold' || weight === 'medium') return typography.fontKannadaSemiBold;
    return typography.fontKannadaRegular;
  }
  switch (weight) {
    case 'bold':
      return typography.fontBold;
    case 'semibold':
      return typography.fontSemiBold;
    case 'medium':
      return typography.fontMedium;
    default:
      return typography.fontRegular;
  }
}

export function headingCaps(lang: string): 'uppercase' | 'none' {
  return lang === 'kn' ? 'none' : 'uppercase';
}

/**
 * WCAG 2.1 relative luminance & contrast ratio helpers (verified in unit tests).
 */
export function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = hexToRelativeLuminance(foregroundHex);
  const l2 = hexToRelativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}
