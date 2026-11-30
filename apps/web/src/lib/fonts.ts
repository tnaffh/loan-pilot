import {
  Anton,
  Archivo,
  IBM_Plex_Mono,
  IBM_Plex_Sans,
  Manrope,
  Space_Grotesk,
  Spectral,
} from 'next/font/google';
import type { SiteTemplateId } from '@loan-pilot/domain';

// Every family is declared under the same two CSS variables, so a template is
// a choice of which pair of classes goes on <html>. Only the Raccoons / Trust
// pair is preloaded; the others load when a page that uses them asks.

const plexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const spectral = Spectral({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-heading',
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  preload: false,
});

const manrope = Manrope({ subsets: ['latin'], variable: '--font-sans', preload: false });

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-heading',
  preload: false,
});

const archivo = Archivo({ subsets: ['latin'], variable: '--font-sans', preload: false });

const anton = Anton({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-heading',
  preload: false,
});

const FONT_CLASSES: Record<SiteTemplateId | 'platform', string> = {
  rfs: `${plexSans.variable} ${spectral.variable} ${plexMono.variable}`,
  trust: `${plexSans.variable} ${spectral.variable} ${plexMono.variable}`,
  fintech: `${manrope.variable} ${spaceGrotesk.variable} ${plexMono.variable}`,
  bold: `${archivo.variable} ${anton.variable} ${plexMono.variable}`,
  platform: `${plexSans.variable} ${spaceGrotesk.variable} ${plexMono.variable}`,
};

export const fontClassesFor = (look: SiteTemplateId | 'platform'): string => FONT_CLASSES[look];
