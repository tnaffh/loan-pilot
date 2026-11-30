import type { Metadata } from 'next';
import { ApplyForm } from '@/components/site/apply-form';
import { pageOpenGraph } from '@/lib/rfs-seo';
import { RFS_FORM_PRODUCTS } from '@/lib/rfs-data';

const description = 'Apply for a Raccoons loan in about five minutes.';

export const rfsApplyMetadata: Metadata = {
  title: 'Apply',
  description,
  alternates: { canonical: '/apply' },
  openGraph: pageOpenGraph({
    title: 'Apply · Raccoons Financial Services',
    description,
    path: '/apply',
  }),
};

export const RfsApplyPage = ({ tenant }: { tenant: string }) => {
  return (
    <section>
      <div className="mx-auto max-w-3xl px-4 py-14">
        <div className="mb-8 text-center">
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            Loan application
          </span>
          <h1 className="mt-2 text-4xl">
            Apply in <em className="italic text-primary">about five minutes</em>
          </h1>
          <p className="mt-3 text-muted-foreground">
            Tell us a little about you and the loan you need — we will do an affordability check and
            come back with a transparent offer.
          </p>
        </div>
        <ApplyForm tenant={tenant} products={RFS_FORM_PRODUCTS} />
      </div>
    </section>
  );
};
