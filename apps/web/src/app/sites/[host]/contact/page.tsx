import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RfsContactPage, rfsContactMetadata } from '@/components/rfs/contact-page';
import { resolveOpenSite, type SitePageProps } from '@/lib/site';

// Only the Raccoons site has this as a page of its own; the shared templates
// cover it in a section of their home page.

export const generateMetadata = async ({ params }: SitePageProps): Promise<Metadata> => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  return site?.template === 'rfs' ? rfsContactMetadata : {};
};

const ContactPage = async ({ params }: SitePageProps) => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  if (site?.template !== 'rfs') {
    notFound();
  }

  return <RfsContactPage />;
};

export default ContactPage;
