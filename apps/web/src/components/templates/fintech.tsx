import Link from 'next/link';
import { ArrowRight, Check, Eye, ShieldCheck, Wallet } from 'lucide-react';
import { GUARANTEES, HOW_IT_WORKS, REQUIREMENTS } from '@/lib/site-copy';
import { LoanCalculator } from './loan-calculator';
import { Brand, LegalLine, SECTION_LINKS, contactRows, type TemplateProps } from './shared';

/**
 * "Fintech": dark, product-style. Surfaces are tinted with the lender's
 * colour, the accent is lifted so it reads on dark, cards are translucent.
 */

const GLASS = 'rounded-2xl border bg-card/70 backdrop-blur';
const ICONS = [Eye, ShieldCheck, Wallet] as const;

const Pill = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground">
    <span className="size-1.5 rounded-full bg-primary" aria-hidden />
    {children}
  </span>
);

export const FintechHeader = ({ site }: TemplateProps) => (
  <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
    <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
      <Brand site={site} tileClassName="rounded-xl" nameClassName="font-heading tracking-tight" />
      <nav className="hidden items-center gap-1 lg:flex" aria-label="Sections">
        {SECTION_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="rounded-full px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            {link.label}
          </Link>
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <a
          href={site.portalUrl}
          className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <span className="sm:hidden">Sign in</span>
          <span className="hidden sm:inline">Client sign in</span>
        </a>
        <Link
          href="/apply"
          className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          Apply
        </Link>
      </div>
    </div>
  </header>
);

export const FintechHome = ({ site, copy }: TemplateProps) => (
  <>
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[-18rem] size-[44rem] -translate-x-1/2 rounded-full bg-brand opacity-40 blur-[130px]"
      />
      <div className="relative mx-auto max-w-4xl px-4 pb-14 pt-16 text-center sm:pt-24">
        <Pill>{copy.licenceLine ?? copy.tagline}</Pill>
        <h1 className="mt-6 text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
          {copy.headline}
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">{copy.subheadline}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/apply"
            className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Apply now <ArrowRight className="size-4" />
          </Link>
          <Link
            href="/#calculator"
            className="inline-flex h-12 items-center rounded-full border px-6 text-sm font-semibold hover:bg-accent"
          >
            Check my repayment
          </Link>
        </div>
      </div>
    </section>

    <section id="calculator" className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-16">
      <div className="grid items-center gap-10 lg:grid-cols-2">
        <div>
          <Pill>Loan calculator</Pill>
          <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Know your repayment in seconds
          </h2>
          <p className="mt-3 text-muted-foreground">
            Set the amount and term. The figure includes every charge, so what you see is what you
            would repay.
          </p>
          <ul className="mt-6 space-y-3">
            {GUARANTEES.map((item) => (
              <li key={item.title} className="flex items-start gap-3 text-sm">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-3" />
                </span>
                <span>
                  <strong className="font-semibold">{item.title}.</strong>{' '}
                  <span className="text-muted-foreground">{item.body}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <LoanCalculator
          tenant={site.slug}
          products={copy.products}
          className={GLASS}
          buttonClassName="rounded-full"
        />
      </div>
    </section>

    <section id="loans" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16">
      <Pill>Loans</Pill>
      <h2 className="mt-4 max-w-xl text-3xl font-bold tracking-tight sm:text-4xl">
        Pick the loan that fits
      </h2>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {copy.products.map((product, index) => {
          const Icon = ICONS[index % ICONS.length] ?? Wallet;

          return (
            <article key={product.type} className={`${GLASS} flex flex-col p-6`}>
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Icon className="size-5" />
              </span>
              <h3 className="mt-5 text-lg font-semibold">{product.title}</h3>
              <p className="mt-2 flex-1 text-sm text-muted-foreground">{product.blurb}</p>
              <p className="mt-5 text-xs font-medium text-primary">{product.note}</p>
            </article>
          );
        })}
      </div>
    </section>

    <section id="how-it-works" className="scroll-mt-24 border-y bg-card/40">
      <div className="mx-auto max-w-6xl px-4 py-16">
        <Pill>How it works</Pill>
        <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
          Three steps to your offer
        </h2>
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {HOW_IT_WORKS.map((step, index) => (
            <li key={step.title} className="relative border-t pt-6">
              <span className="absolute -top-px left-0 h-px w-12 bg-primary" aria-hidden />
              <span className="font-heading text-sm font-semibold text-primary">
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3 className="mt-2 text-lg font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
        <div className={`${GLASS} mt-10 p-6`}>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Have these ready
          </h3>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {REQUIREMENTS.map((requirement) => (
              <li key={requirement} className="flex items-start gap-2 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                {requirement}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>

    <section id="about" className="mx-auto max-w-3xl scroll-mt-24 px-4 py-16 text-center">
      <Pill>About</Pill>
      <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{site.name}</h2>
      <p className="mt-4 whitespace-pre-line leading-relaxed text-muted-foreground">{copy.about}</p>
    </section>

    <section id="contact" className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-20">
      <div className={`${GLASS} grid gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_1.2fr]`}>
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Get in touch</h2>
          <p className="mt-3 text-muted-foreground">
            Prefer to talk first? Reach us on any of these.
          </p>
          <Link
            href="/apply"
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Apply now <ArrowRight className="size-4" />
          </Link>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2">
          {contactRows(copy).map((row) => (
            <div key={row.label} className="rounded-xl border p-4">
              <dt className="text-xs text-muted-foreground">{row.label}</dt>
              <dd className="mt-1 break-words text-sm font-medium">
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

export const FintechFooter = ({ site, copy }: TemplateProps) => (
  <footer className="border-t">
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Footer">
        {SECTION_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className="hover:text-foreground">
            {link.label}
          </Link>
        ))}
        <a href={site.portalUrl} className="hover:text-foreground">
          Client sign in
        </a>
      </nav>
      <span className="text-xs">Powered by LoanPilot</span>
    </div>
    <div className="mx-auto max-w-6xl px-4 pb-8 text-xs text-muted-foreground">
      <LegalLine copy={copy} />
    </div>
  </footer>
);
