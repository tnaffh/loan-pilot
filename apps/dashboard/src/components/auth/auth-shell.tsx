import type { CSSProperties, ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { PublicSite } from '@loan-pilot/domain';
import { cn } from '@/lib/utils';

const NAVY = '#25397a';
const LIME = '#d7df21';

const isHex = (value: string): boolean => /^#[0-9a-fA-F]{6}$/.test(value);

/** Relative luminance of a `#rrggbb` colour (WCAG), to pick readable text on it. */
const luminance = (hex: string): number => {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;

    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
};

/** The LoanPilot wordmark. */
export const Wordmark = ({ className, accent = LIME }: { className?: string; accent?: string }) => (
  <span className={className}>
    Loan<span style={{ color: accent }}>Pilot</span>
  </span>
);

/** The lender's logo, or a monogram tile in their colour, with their name. */
const Brand = ({ site }: { site: PublicSite | null }) => {
  if (!site) {
    return (
      <div className="flex flex-col items-center gap-3">
        <span
          className="flex size-12 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-sm"
          style={{ backgroundColor: NAVY }}
        >
          LP
        </span>
        <Wordmark className="text-lg font-bold tracking-tight" accent={NAVY} />
      </div>
    );
  }

  const accent = isHex(site.accent) ? site.accent : NAVY;

  return (
    <div className="flex flex-col items-center gap-3">
      {site.logoUrl ? (
        // A lender-uploaded image on another origin: next/image would need every
        // lender's host allow-listed, and it is a small, already-sized logo.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={site.logoUrl} alt="" className="h-12 w-auto max-w-[180px] object-contain" />
      ) : (
        <span
          className="flex size-12 items-center justify-center rounded-2xl text-sm font-bold shadow-sm"
          style={{
            backgroundColor: accent,
            color: luminance(accent) > 0.45 ? '#111827' : '#ffffff',
          }}
        >
          {site.short}
        </span>
      )}
      <span className="text-center text-[15px] font-semibold tracking-tight">{site.name}</span>
    </div>
  );
};

/**
 * The public auth screens (sign in, invitation, forgot and reset password): one
 * centred card on a quiet background tinted with the lender's colour. Branded
 * for a lender when `site` is given, for LoanPilot otherwise. Pages supply the
 * form via `children`; `below` sits under the card (links, small print).
 */
export const AuthShell = ({
  title,
  subtitle,
  children,
  footer,
  below,
  site = null,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  /** Inside the card, under the form, separated by a rule. */
  footer?: ReactNode;
  /** Under the card. */
  below?: ReactNode;
  site?: PublicSite | null;
}) => {
  const accent = site && isHex(site.accent) ? site.accent : NAVY;
  const glow: CSSProperties = {
    background: `radial-gradient(60rem 28rem at 50% -8rem, color-mix(in oklab, ${accent} 22%, transparent), transparent 70%)`,
  };

  return (
    <div className="relative flex min-h-svh flex-col items-center bg-muted/40 px-4 py-10 dark:bg-background">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={glow} />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35] dark:opacity-[0.12]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, color-mix(in oklab, currentColor 18%, transparent) 1px, transparent 0)',
          backgroundSize: '22px 22px',
          maskImage: 'radial-gradient(ellipse 70% 55% at 50% 0%, black, transparent)',
        }}
      />

      <main className="relative my-auto w-full max-w-[420px]">
        <div className="mb-7">
          <Brand site={site} />
        </div>

        <div className="rounded-2xl border bg-card p-7 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-12px_rgba(0,0,0,0.12)] sm:p-8 dark:shadow-none">
          <div className="text-center">
            <h1 className="text-[22px] leading-tight font-semibold tracking-tight">{title}</h1>
            {subtitle ? (
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          <div className="mt-7">{children}</div>
          {footer ? (
            <div className="mt-6 border-t pt-5 text-center text-sm text-muted-foreground">
              {footer}
            </div>
          ) : null}
        </div>

        {below ? <div className="mt-5 text-center">{below}</div> : null}
      </main>

      <footer
        className={cn(
          'relative mt-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground',
        )}
      >
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="size-3.5" />
          {site?.licenceNo
            ? `${site.legalName ?? site.name} · NAMFISA ${site.licenceNo}`
            : 'Built for NAMFISA-regulated lenders'}
        </span>
        {site ? (
          <>
            <span aria-hidden>·</span>
            <span>
              Powered by{' '}
              <Wordmark className="font-semibold text-foreground" accent="currentColor" />
            </span>
          </>
        ) : null}
      </footer>
    </div>
  );
};
