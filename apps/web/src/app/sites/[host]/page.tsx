import { notFound } from 'next/navigation';
import { TenantStatus } from '@loan-pilot/domain';
import { PlatformLanding } from '@/components/platform/landing';
import { RfsHomePage } from '@/components/rfs/home-page';
import { BoldHome } from '@/components/templates/bold';
import { FintechHome } from '@/components/templates/fintech';
import { TrustHome } from '@/components/templates/trust';
import { Unavailable } from '@/components/site/unavailable';
import { resolveSite, type SitePageProps } from '@/lib/site';
import { siteCopy } from '@/lib/site-copy';

const HomePage = async ({ params }: SitePageProps) => {
  const { host } = await params;
  const resolved = await resolveSite(host);

  if (resolved.kind === 'missing') {
    notFound();
  }

  if (resolved.kind === 'platform') {
    return <PlatformLanding portalUrl={resolved.portalUrl} />;
  }

  const { site } = resolved;

  if (site.status === TenantStatus.Suspended) {
    return <Unavailable name={site.name} />;
  }

  const copy = siteCopy(site);

  switch (site.template) {
    case 'rfs':
      return <RfsHomePage tenant={site.slug} />;
    case 'trust':
      return <TrustHome site={site} copy={copy} />;
    case 'fintech':
      return <FintechHome site={site} copy={copy} />;
    case 'bold':
      return <BoldHome site={site} copy={copy} />;
  }
};

export default HomePage;
