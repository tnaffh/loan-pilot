import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { GUARANTEES, HOW_IT_WORKS, REQUIREMENTS } from '@/lib/site-copy';
import { LoanCalculator } from './loan-calculator';
import { Brand, LegalLine, SECTION_LINKS, contactRows, type TemplateProps } from './shared';

/**
 * "Bold Growth": loud and energetic. Condensed uppercase display type, hard
 * edges, and large blocks of the lender's colour exactly as they chose it.
 */

const DISPLAY = 'font-heading font-normal uppercase leading-[0.95] tracking-normal';

const STRIP = [
  'Costs shown upfront',
  'Charges capped at 30%',
  'Affordability checked',
  'No hidden fees',
] as const;

export const BoldHeader = ({ site }: TemplateProps) => (
  <header className="sticky top-0 z-40 border-b-2 border-foreground bg-background">
    <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
      <Brand
        site={site}
        tileClassName="rounded-none"
        nameClassName={`${DISPLAY} text-xl leading-none`}
      />
      <nav className="hidden items-center gap-6 lg:flex" aria-label="Sections">
        {SECTION_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="text-sm font-bold uppercase tracking-wide hover:text-primary"
          >
            {link.label}
          </Link>
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <a
          href={site.portalUrl}
          className="px-3 py-2 text-sm font-bold uppercase tracking-wide hover:text-primary"
        >
          <span className="sm:hidden">Sign in</span>
          <span className="hidden sm:inline">Client sign in</span>
        </a>
        <Link
          href="/apply"
          className="bg-foreground px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-background hover:bg-primary hover:text-primary-foreground"
        >
          Apply
        </Link>
      </div>
    </div>
  </header>
);

export const BoldHome = ({ site, copy }: TemplateProps) => (
  <>
    <section className="bg-brand text-brand-foreground">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-[1.15fr_1fr] lg:py-20">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.18em] opacity-80">{copy.tagline}</p>
          <h1 className={`${DISPLAY} mt-4 text-5xl sm:text-7xl lg:text-[5.2rem]`}>
            {copy.headline}
          </h1>
          <p className="mt-6 max-w-lg text-lg opacity-85">{copy.subheadline}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/apply"
              className="inline-flex h-12 items-center gap-2 bg-brand-foreground px-6 text-sm font-bold uppercase tracking-wide text-brand hover:opacity-90"
            >
              Apply now <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/#how-it-works"
              className="inline-flex h-12 items-center border-2 border-current px-6 text-sm font-bold uppercase tracking-wide hover:bg-brand-foreground hover:text-brand"
            >
              How it works
            </Link>
          </div>
        </div>
        <LoanCalculator
          tenant={site.slug}
          products={copy.products}
          title="Build your loan"
          className="rounded-none border-2 border-foreground shadow-[8px_8px_0_0_var(--foreground)]"
          buttonClassName="rounded-none uppercase tracking-wide font-bold"
        />
      </div>
    </section>

    <div className="overflow-hidden bg-foreground text-background" aria-hidden>
      <div className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-8 gap-y-2 px-4 py-3 text-xs font-bold uppercase tracking-[0.18em]">
        {STRIP.map((item) => (
          <span key={item} className="flex items-center gap-8">
            {item}
          </span>
        ))}
      </div>
    </div>

    <section className="mx-auto max-w-6xl px-4 py-16">
      <h2 className={`${DISPLAY} text-4xl sm:text-6xl`}>
        Fair by <span className="text-primary">design</span>
      </h2>
      <ol className="mt-10 grid gap-px bg-border md:grid-cols-3">
        {GUARANTEES.map((item, index) => (
          <li key={item.title} className="bg-background p-6 md:p-8">
            <span className={`${DISPLAY} text-5xl text-primary`}>
              {String(index + 1).padStart(2, '0')}
            </span>
            <h3 className="mt-4 font-sans text-lg font-extrabold tracking-normal">{item.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{item.body}</p>
          </li>
        ))}
      </ol>
    </section>

    <section id="loans" className="scroll-mt-20 bg-muted">
      <div className="mx-auto max-w-6xl px-4 py-16">
        <h2 className={`${DISPLAY} text-4xl sm:text-6xl`}>
          Pick your <span className="text-primary">path</span>
        </h2>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {copy.products.map((product, index) => (
            <article
              key={product.type}
              className={
                index === 0
                  ? 'flex flex-col bg-brand p-7 text-brand-foreground'
                  : index === 1
                    ? 'flex flex-col bg-foreground p-7 text-background'
                    : 'flex flex-col border-2 border-foreground bg-background p-7'
              }
            >
              <h3 className={`${DISPLAY} text-3xl`}>{product.title}</h3>
              <p className="mt-4 flex-1 text-sm opacity-85">{product.blurb}</p>
              <p className="mt-6 border-t border-current/25 pt-4 text-xs font-bold uppercase tracking-wide">
                {product.note}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>

    <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16">
      <h2 className={`${DISPLAY} text-4xl sm:text-6xl`}>
        Three steps to <span className="text-primary">your offer</span>
      </h2>
      <ol className="mt-10 grid gap-8 md:grid-cols-3">
        {HOW_IT_WORKS.map((step, index) => (
          <li key={step.title} className="border-t-4 border-foreground pt-5">
            <span className={`${DISPLAY} text-2xl text-primary`}>Step {index + 1}</span>
            <h3 className="mt-2 font-sans text-xl font-extrabold tracking-normal">{step.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{step.body}</p>
          </li>
        ))}
      </ol>
      <div className="mt-12 border-2 border-foreground p-6">
        <h3 className="font-sans text-sm font-extrabold uppercase tracking-[0.14em]">
          Bring these
        </h3>
        <ul className="mt-4 grid gap-3 sm:grid-cols-3">
          {REQUIREMENTS.map((requirement) => (
            <li key={requirement} className="flex items-start gap-2 text-sm font-medium">
              <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-primary" />
              {requirement}
            </li>
          ))}
        </ul>
      </div>
    </section>

    <section id="about" className="scroll-mt-20 bg-foreground text-background">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 lg:grid-cols-[1fr_1.3fr]">
        <h2 className={`${DISPLAY} text-4xl sm:text-6xl`}>About {site.short}</h2>
        <p className="whitespace-pre-line text-lg leading-relaxed text-background/80">
          {copy.about}
        </p>
      </div>
    </section>

    <section id="contact" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
        <div>
          <h2 className={`${DISPLAY} text-4xl sm:text-6xl`}>
            Let&apos;s <span className="text-primary">talk</span>
          </h2>
          <Link
            href="/apply"
            className="mt-7 inline-flex h-12 items-center gap-2 bg-foreground px-6 text-sm font-bold uppercase tracking-wide text-background hover:bg-primary hover:text-primary-foreground"
          >
            Apply now <ArrowRight className="size-4" />
          </Link>
        </div>
        <dl className="grid gap-px bg-border sm:grid-cols-2">
          {contactRows(copy).map((row) => (
            <div key={row.label} className="bg-background p-5">
              <dt className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
                {row.label}
              </dt>
              <dd className="mt-1 break-words text-lg font-bold">
                {row.href ? (
                  <a href={row.href} className="hover:text-primary">
                    {row.value}
                  </a>
                ) : (
                  row.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  </>
);

export const BoldFooter = ({ site, copy }: TemplateProps) => (
  <footer className="border-t-2 border-foreground">
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 sm:flex-row sm:items-center sm:justify-between">
      <span className={`${DISPLAY} text-2xl`}>{site.name}</span>
      <nav
        className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-bold uppercase tracking-wide"
        aria-label="Footer"
      >
        {SECTION_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className="hover:text-primary">
            {link.label}
          </Link>
        ))}
        <a href={site.portalUrl} className="hover:text-primary">
          Client sign in
        </a>
      </nav>
    </div>
    <div className="mx-auto flex max-w-6xl flex-col justify-between gap-2 px-4 pb-8 text-xs text-muted-foreground sm:flex-row">
      <span>
        <LegalLine copy={copy} />
      </span>
      <span>Powered by LoanPilot</span>
    </div>
  </footer>
);
