import type { Metadata, Viewport } from 'next';
import '../../globals.css';
import { TenantStatus, type PublicSite } from '@loan-pilot/domain';
import { BoldFooter, BoldHeader } from '@/components/templates/bold';
import { FintechFooter, FintechHeader } from '@/components/templates/fintech';
import { TrustFooter, TrustHeader } from '@/components/templates/trust';
import { SiteFooter } from '@/components/rfs/site-footer';
import { SiteHeader } from '@/components/rfs/site-header';
import { Toaster } from '@/components/ui/sonner';
import { fontClassesFor } from '@/lib/fonts';
import { COMPANY, SITE_DESCRIPTION } from '@/lib/rfs-data';
import { rfsStructuredData } from '@/lib/rfs-seo';
import { resolveSite, siteOrigin, type SitePageProps } from '@/lib/site';
import { siteCopy, siteDescription } from '@/lib/site-copy';
import { themeColorOf, themeCss } from '@/lib/theme';
import { cn } from '@/lib/utils';

const RFS_TITLE = 'Raccoons Financial Services — Fair lending in Namibia, regulated by NAMFISA';

const ROBOTS_INDEX = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    'max-image-preview': 'large',
    'max-snippet': -1,
    'max-video-preview': -1,
  },
} as const;

const rfsMetadata = (origin: string): Metadata => ({
  metadataBase: new URL(origin),
  title: { default: RFS_TITLE, template: '%s · Raccoons Financial Services' },
  description: SITE_DESCRIPTION,
  applicationName: COMPANY.name,
  keywords: [
    'loans Namibia',
    'microlender Namibia',
    'payday loan Windhoek',
    'short-term loan Namibia',
    'cash loan Namibia',
    'business loan Namibia',
    'NAMFISA registered lender',
    'Raccoons Financial Services',
  ],
  authors: [{ name: COMPANY.name, url: origin }],
  creator: COMPANY.name,
  publisher: COMPANY.legalName,
  category: 'finance',
  alternates: { canonical: '/' },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/brand/rfs/favicon.ico', sizes: 'any' },
      { url: '/brand/rfs/icon.png', type: 'image/png' },
    ],
    apple: '/brand/rfs/apple-icon.png',
  },
  openGraph: {
    type: 'website',
    siteName: COMPANY.name,
    title: RFS_TITLE,
    description: SITE_DESCRIPTION,
    url: origin,
    locale: 'en_NA',
    images: [{ url: '/brand/rfs/og.png', width: 1200, height: 630, alt: COMPANY.name }],
  },
  twitter: {
    card: 'summary_large_image',
    title: RFS_TITLE,
    description: SITE_DESCRIPTION,
    images: ['/brand/rfs/og.png'],
  },
  robots: ROBOTS_INDEX,
  formatDetection: { telephone: true, address: true, email: true },
});

const tenantMetadata = (site: PublicSite, origin: string): Metadata => {
  const description = siteDescription(site);
  const title = `${site.name} — ${siteCopy(site).tagline}`;

  return {
    metadataBase: new URL(origin),
    title: { default: title, template: `%s · ${site.name}` },
    description,
    applicationName: site.name,
    category: 'finance',
    alternates: { canonical: '/' },
    manifest: '/manifest.webmanifest',
    icons: { icon: '/icon', apple: '/icon' },
    openGraph: {
      type: 'website',
      siteName: site.name,
      title,
      description,
      url: origin,
      locale: 'en_NA',
      images: [{ url: '/og', width: 1200, height: 630, alt: site.name }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og'] },
    robots: ROBOTS_INDEX,
    formatDetection: { telephone: true, address: true, email: true },
  };
};

export const generateMetadata = async ({ params }: SitePageProps): Promise<Metadata> => {
  const { host } = await params;
  const resolved = await resolveSite(host);

  if (resolved.kind === 'platform') {
    return {
      title: {
        default: 'LoanPilot — lending software for Namibian microlenders',
        template: '%s · LoanPilot',
      },
      description:
        'Online applications, affordability checks, agreements, repayments and regulatory reporting for licensed Namibian microlenders.',
      icons: { icon: '/icon', apple: '/icon' },
      robots: ROBOTS_INDEX,
    };
  }

  if (resolved.kind === 'missing' || resolved.site.status === TenantStatus.Suspended) {
    return { title: 'Not available', robots: { index: false, follow: false } };
  }

  const origin = siteOrigin(resolved.site, host);

  return resolved.site.template === 'rfs'
    ? rfsMetadata(origin)
    : tenantMetadata(resolved.site, origin);
};

export const generateViewport = async ({ params }: SitePageProps): Promise<Viewport> => {
  const { host } = await params;
  const resolved = await resolveSite(host);

  return {
    themeColor: resolved.kind === 'tenant' ? themeColorOf(resolved.site) : '#25397a',
    colorScheme:
      resolved.kind === 'tenant' && resolved.site.template === 'fintech' ? 'dark' : 'light',
  };
};

/** Header and footer for a lender's site, in its template's look. */
const Chrome = ({ site, children }: { site: PublicSite; children: React.ReactNode }) => {
  const copy = siteCopy(site);
  const main = <main className="flex-1">{children}</main>;

  switch (site.template) {
    case 'rfs':
      return (
        <>
          <SiteHeader portalUrl={site.portalUrl} />
          {main}
          <SiteFooter portalUrl={site.portalUrl} />
        </>
      );
    case 'trust':
      return (
        <>
          <TrustHeader site={site} copy={copy} />
          {main}
          <TrustFooter site={site} copy={copy} />
        </>
      );
    case 'fintech':
      return (
        <>
          <FintechHeader site={site} copy={copy} />
          {main}
          <FintechFooter site={site} copy={copy} />
        </>
      );
    case 'bold':
      return (
        <>
          <BoldHeader site={site} copy={copy} />
          {main}
          <BoldFooter site={site} copy={copy} />
        </>
      );
  }
};

/**
 * The root layout for whatever is served on this host. It is the only layout
 * in the app: there is deliberately none above `/sites/[host]`, so nothing can
 * render outside a resolved host.
 */
const SiteLayout = async ({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ host: string }>;
}) => {
  const { host } = await params;
  const resolved = await resolveSite(host);
  const site =
    resolved.kind === 'tenant' && resolved.site.status !== TenantStatus.Suspended
      ? resolved.site
      : null;
  const css = site ? themeCss(site) : '';

  return (
    <html
      lang="en"
      className={cn(
        'h-full scroll-smooth antialiased',
        fontClassesFor(site ? site.template : 'platform'),
      )}
    >
      <body className="flex min-h-full flex-col font-sans">
        {css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null}
        {site?.template === 'rfs' ? (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(rfsStructuredData(siteOrigin(site, host))),
            }}
          />
        ) : null}
        {site ? <Chrome site={site}>{children}</Chrome> : children}
        <Toaster richColors position="top-center" />
      </body>
    </html>
  );
};

export default SiteLayout;
