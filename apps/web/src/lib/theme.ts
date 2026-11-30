import type { PublicSite, SiteTemplateId } from '@loan-pilot/domain';

const HEX = /^#[0-9a-fA-F]{6}$/;
const FALLBACK_ACCENT = '#25397a';
const INK = '#14182b';

/** A lender's accent if it is a plain `#rrggbb`, else a safe default. */
export const accentOf = (site: Pick<PublicSite, 'accent'>): string =>
  HEX.test(site.accent) ? site.accent.toLowerCase() : FALLBACK_ACCENT;

/** WCAG relative luminance of a `#rrggbb` colour (0 = black, 1 = white). */
const luminance = (hex: string): number => {
  const channel = (offset: number): number => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;

    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};

const contrast = (a: string, b: string): number => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);

  return ((light ?? 1) + 0.05) / ((dark ?? 0) + 0.05);
};

/** White or ink, whichever reads better on the colour. */
export const readableOn = (hex: string): string =>
  contrast(hex, '#ffffff') >= contrast(hex, INK) ? '#ffffff' : INK;

/**
 * A lender may pick any colour, including ones too pale to read as text or as a
 * button on a light page. This is the accent darkened just enough to reach
 * 4.5:1 against white; dark accents come back unchanged.
 */
export const accentForLightSurface = (hex: string): string => {
  const mix = (amount: number): string =>
    `#${[1, 3, 5]
      .map((offset) =>
        Math.round(parseInt(hex.slice(offset, offset + 2), 16) * (1 - amount))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`;
  const steps = [0, 0.15, 0.3, 0.45, 0.6, 0.75];

  return steps.map(mix).find((candidate) => contrast(candidate, '#ffffff') >= 4.5) ?? INK;
};

type Tokens = Record<string, string>;

const lightTokens = (
  accent: string,
  surface: {
    background: string;
    muted: string;
    border: string;
    foreground: string;
    mutedForeground: string;
  },
): Tokens => {
  const primary = accentForLightSurface(accent);

  return {
    '--background': surface.background,
    '--foreground': surface.foreground,
    '--card': '#ffffff',
    '--card-foreground': surface.foreground,
    '--popover': '#ffffff',
    '--popover-foreground': surface.foreground,
    '--primary': primary,
    '--primary-foreground': '#ffffff',
    '--secondary': `color-mix(in srgb, ${primary} 8%, #ffffff)`,
    '--secondary-foreground': `color-mix(in srgb, ${primary} 78%, #000000)`,
    '--muted': surface.muted,
    '--muted-foreground': surface.mutedForeground,
    '--accent': `color-mix(in srgb, ${primary} 8%, #ffffff)`,
    '--accent-foreground': `color-mix(in srgb, ${primary} 78%, #000000)`,
    '--border': surface.border,
    '--input': surface.border,
    '--ring': primary,
    // The lender's colour exactly as chosen, for large blocks, with a text
    // colour that reads on it.
    '--brand': accent,
    '--brand-foreground': readableOn(accent),
    '--brand-deep': `color-mix(in srgb, ${primary} 72%, #000000)`,
    '--highlight': `color-mix(in srgb, ${accent} 26%, #ffffff)`,
  };
};

/** Dark surfaces tinted with the accent; the accent itself is lightened to stay legible. */
const darkTokens = (accent: string): Tokens => {
  const bright = `color-mix(in oklch, ${accent} 52%, #ffffff)`;
  const foreground = '#eef0fb';

  return {
    '--background': `color-mix(in srgb, ${accent} 16%, #070912)`,
    '--foreground': foreground,
    '--card': `color-mix(in srgb, ${accent} 24%, #0d1020)`,
    '--card-foreground': foreground,
    '--popover': `color-mix(in srgb, ${accent} 24%, #0d1020)`,
    '--popover-foreground': foreground,
    '--primary': bright,
    '--primary-foreground': '#0b0d1a',
    '--secondary': 'rgb(255 255 255 / 0.08)',
    '--secondary-foreground': foreground,
    '--muted': 'rgb(255 255 255 / 0.07)',
    '--muted-foreground': '#a7adcb',
    '--accent': 'rgb(255 255 255 / 0.1)',
    '--accent-foreground': foreground,
    '--border': 'rgb(255 255 255 / 0.13)',
    '--input': 'rgb(255 255 255 / 0.2)',
    '--ring': bright,
    '--destructive': '#ff8a80',
    '--brand': accent,
    '--brand-foreground': readableOn(accent),
    '--brand-deep': `color-mix(in srgb, ${accent} 45%, #070912)`,
    '--highlight': bright,
  };
};

const tokensFor = (template: SiteTemplateId, accent: string): Tokens | null => {
  switch (template) {
    case 'trust':
      return lightTokens(accent, {
        background: '#f7f6f3',
        foreground: '#16191c',
        muted: '#edebe4',
        mutedForeground: '#61676e',
        border: '#e3e0d9',
      });
    case 'bold':
      return lightTokens(accent, {
        background: '#ffffff',
        foreground: INK,
        muted: '#f1f2f7',
        mutedForeground: '#565b6e',
        border: '#dfe1ec',
      });
    case 'fintech':
      return darkTokens(accent);
    // The Raccoons site keeps the palette in globals.css untouched.
    case 'rfs':
      return null;
  }
};

/**
 * The `:root` rule that themes a site. It goes on `:root` rather than a wrapper
 * element because menus and dialogs render in a portal on `<body>`, outside
 * any wrapper, and must pick up the same colours.
 */
export const themeCss = (site: PublicSite): string => {
  const tokens = tokensFor(site.template, accentOf(site));

  if (!tokens) {
    return '';
  }

  const scheme = site.template === 'fintech' ? 'dark' : 'light';
  const body = Object.entries(tokens)
    .map(([name, value]) => `${name}:${value}`)
    .join(';');

  return `:root{color-scheme:${scheme};${body}}`;
};

/** Browser chrome colour for a site. */
export const themeColorOf = (site: PublicSite): string =>
  site.template === 'rfs' ? '#25397a' : accentOf(site);
