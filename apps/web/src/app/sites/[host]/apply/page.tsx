import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ApplyForm } from '@/components/site/apply-form';
import { RfsApplyPage, rfsApplyMetadata } from '@/components/rfs/apply-page';
import { resolveOpenSite, type SitePageProps } from '@/lib/site';
import { siteCopy } from '@/lib/site-copy';

export const generateMetadata = async ({ params }: SitePageProps): Promise<Metadata> => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  if (!site) return {};

  if (site.template === 'rfs') return rfsApplyMetadata;

  return {
    title: 'Apply',
    description: `Apply for a loan from ${site.name} in about five minutes.`,
    alternates: { canonical: '/apply' },
  };
};

const ApplyPage = async ({ params }: SitePageProps) => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  if (!site) {
    notFound();
  }

  if (site.template === 'rfs') {
    return <RfsApplyPage tenant={site.slug} />;
  }

  const copy = siteCopy(site);

  return (
    <section className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
      <div className="mb-8 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          Loan application
        </p>
        <h1 className="mt-2 text-3xl sm:text-4xl">Apply to {site.name}</h1>
        <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
          It takes about five minutes. Have your ID, latest payslip and three months of bank
          statements ready.
        </p>
      </div>
      <ApplyForm tenant={site.slug} products={copy.products} />
    </section>
  );
};

export default ApplyPage;
