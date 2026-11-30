import type { CSSProperties, ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { PublicSite } from '@loan-pilot/domain';

const NAVY = '#25397a';
const LIME = '#d7df21';

/** Relative luminance of a `#rrggbb` colour (WCAG), to pick readable text on it. */
const luminance = (hex: string): number => {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;

    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
};

const isHex = (value: string): boolean => /^#[0-9a-fA-F]{6}$/.test(value);

/** The LoanPilot wordmark, used when the page is not branded for a lender. */
const Wordmark = ({ className, accent = LIME }: { className?: string; accent?: string }) => (
  <span className={className}>
    Loan<span style={{ color: accent }}>Pilot</span>
  </span>
);

const LenderMark = ({ site }: { site: PublicSite }) =>
  site.logoUrl ? (
    // A lender-uploaded image on another origin: next/image would need every
    // lender's host allow-listed, and it is a small, already-sized logo.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={site.logoUrl} alt={site.name} className="h-9 w-auto max-w-[200px] object-contain" />
  ) : (
    <span className="flex items-center gap-2.5">
      <span
        className="flex size-9 items-center justify-center rounded-lg text-xs font-bold text-white"
        style={{ backgroundColor: isHex(site.accent) ? site.accent : NAVY }}
      >
        {site.short}
      </span>
      <span className="text-[15px] font-semibold tracking-tight">{site.name}</span>
    </span>
  );

const PLATFORM_POINTS = [
  'Applications, loans and repayments in one place',
  'NAMFISA caps and affordability checks built in',
  'Agreements, statements and regulatory returns generated for you',
];

const CLIENT_POINTS = [
  'See what you owe and when your next payment is due',
  'Follow your application from submission to payout',
  'Your repayment schedule and loan history, any time',
];

/**
 * Shared shell for the public auth screens (sign in, invite, forgot, reset):
 * the form on the left, a brand panel on the right. Branded for a lender when
 * `site` is given — their colour, name and logo — and for LoanPilot otherwise.
 * Pure presentation: pages supply the form via `children`.
 */
export const AuthShell = ({
  title,
  subtitle,
  children,
  footer,
  site = null,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  site?: PublicSite | null;
}) => {
  const accent = site && isHex(site.accent) ? site.accent : NAVY;
  // Pale brand colours get dark text; everything else gets white.
  const onAccent = luminance(accent) > 0.45 ? '#111827' : '#ffffff';
  const panelStyle: CSSProperties = {
    color: onAccent,
    background: `linear-gradient(155deg, ${accent} 0%, color-mix(in oklab, ${accent} 72%, #000) 100%)`,
  };
  const points = site ? CLIENT_POINTS : PLATFORM_POINTS;

  return (
    <div className="grid min-h-svh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <header className="flex items-center justify-between">
          {site ? (
            <LenderMark site={site} />
          ) : (
            <Wordmark className="text-lg font-bold" accent={NAVY} />
          )}
        </header>

        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[380px]">
            <h1 className="text-[26px] leading-tight font-semibold tracking-tight">{title}</h1>
            {subtitle ? (
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
            ) : null}
            <div className="mt-7">{children}</div>
            {footer ? <div className="mt-6 text-center">{footer}</div> : null}
          </div>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5" />
            {site?.licenceNo
              ? `Regulated by NAMFISA · ${site.licenceNo}`
              : 'Built for NAMFISA-regulated lenders'}
          </span>
          {site ? (
            <span>
              Powered by{' '}
              <Wordmark className="font-semibold text-foreground" accent="currentColor" />
            </span>
          ) : null}
        </footer>
      </div>

      <aside className="hidden p-3 lg:block">
        <div
          className="relative flex h-full flex-col justify-between overflow-hidden rounded-3xl p-12"
          style={panelStyle}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.09]"
            style={{
              backgroundImage:
                'linear-gradient(currentColor 1px, transparent 1px), linear-gradient(90deg, currentColor 1px, transparent 1px)',
              backgroundSize: '32px 32px',
              maskImage: 'radial-gradient(ellipse at top right, black 10%, transparent 70%)',
            }}
          />
          <div className="relative text-sm font-medium opacity-80">
            {site ? 'Client portal' : <Wordmark className="text-xl font-bold" />}
          </div>

          <div className="relative max-w-md">
            <p className="text-[34px] leading-[1.15] font-semibold tracking-tight">
              {site
                ? `Your ${site.name} account, wherever you are.`
                : 'Micro-lending management, built for Namibian lenders.'}
            </p>
            <ul className="mt-8 space-y-3.5">
              {points.map((point) => (
                <li key={point} className="flex items-start gap-3 text-[15px] opacity-90">
                  <span
                    className="mt-[7px] size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: site ? 'currentColor' : LIME }}
                  />
                  {point}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative text-xs opacity-60">
            {site?.contact.phone || site?.contact.email
              ? `Need help? ${[site.contact.phone, site.contact.email].filter(Boolean).join(' · ')}`
              : 'By Namibians, for Namibians.'}
          </div>
        </div>
      </aside>
    </div>
  );
};
