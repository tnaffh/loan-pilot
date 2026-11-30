import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RfsAboutPage, rfsAboutMetadata } from '@/components/rfs/about-page';
import { resolveOpenSite, type SitePageProps } from '@/lib/site';

// Only the Raccoons site has this as a page of its own; the shared templates
// cover it in a section of their home page.

export const generateMetadata = async ({ params }: SitePageProps): Promise<Metadata> => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  return site?.template === 'rfs' ? rfsAboutMetadata : {};
};

const AboutPage = async ({ params }: SitePageProps) => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  if (site?.template !== 'rfs') {
    notFound();
  }

  return <RfsAboutPage />;
};

export default AboutPage;
