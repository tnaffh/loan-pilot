import Link from 'next/link';
import type { PublicSite } from '@loan-pilot/domain';
import type { SiteCopy } from '@/lib/site-copy';
import { cn } from '@/lib/utils';

export interface TemplateProps {
  site: PublicSite;
  copy: SiteCopy;
}

/** In-page sections every template has, linked from its header and footer. */
export const SECTION_LINKS = [
  { href: '/#loans', label: 'Loans' },
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#about', label: 'About' },
  { href: '/#contact', label: 'Contact' },
] as const;

/**
 * The lender's mark: their uploaded logo, or a monogram tile beside their name.
 * `tileClassName` and `nameClassName` let each template set its own type.
 */
export const Brand = ({
  site,
  className,
  tileClassName,
  nameClassName,
}: {
  site: PublicSite;
  className?: string;
  tileClassName?: string;
  nameClassName?: string;
}) => (
  <Link
    href="/"
    className={cn('flex min-w-0 items-center gap-2.5', className)}
    aria-label={site.name}
  >
    {site.logoUrl ? (
      // The logo lives on the API host, which varies by deployment, so the
      // image optimiser's fixed allow-list cannot cover it.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={site.logoUrl} alt="" className="h-9 w-auto max-w-[9rem] object-contain" />
    ) : (
      <span
        aria-hidden
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand text-xs font-bold tracking-wide text-brand-foreground',
          tileClassName,
        )}
      >
        {site.short}
      </span>
    )}
    <span className={cn('truncate text-base font-semibold', nameClassName)}>{site.name}</span>
  </Link>
);

/** The legal line every lender's footer carries. */
export const LegalLine = ({ copy }: Pick<TemplateProps, 'copy'>) => (
  <>
    © {new Date().getFullYear()} {copy.legalName}.{copy.licenceLine ? ` ${copy.licenceLine}.` : ''}{' '}
    Complaints may be referred to NAMFISA.
  </>
);

/** The lender's contact channels as label / value / link rows, skipping blanks. */
export const contactRows = (copy: SiteCopy): { label: string; value: string; href?: string }[] => [
  ...(copy.phone ? [{ label: 'Call', value: copy.phone.display, href: copy.phone.href }] : []),
  ...(copy.whatsappUrl
    ? [{ label: 'WhatsApp', value: 'Chat with us', href: copy.whatsappUrl }]
    : []),
  ...(copy.email ? [{ label: 'Email', value: copy.email, href: `mailto:${copy.email}` }] : []),
  ...(copy.address ? [{ label: 'Visit', value: copy.address }] : []),
  ...(copy.hours ? [{ label: 'Hours', value: copy.hours }] : []),
];
