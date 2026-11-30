import Link from 'next/link';
import { ArrowRight, Check, ShieldCheck } from 'lucide-react';
import { GUARANTEES, HOW_IT_WORKS, REQUIREMENTS } from '@/lib/site-copy';
import { LoanCalculator } from './loan-calculator';
import { Brand, LegalLine, SECTION_LINKS, contactRows, type TemplateProps } from './shared';

/**
 * "Trust": calm and established. Warm paper background, serif headings, a
 * dark regulatory strip above the header, generous whitespace.
 */

const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <span className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">{children}</span>
);

export const TrustHeader = ({ site, copy }: TemplateProps) => (
  <header className="sticky top-0 z-40">
    <div className="bg-foreground text-background/75">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 text-[13px]">
        <span className="flex items-center gap-2">
          <ShieldCheck className="size-3.5 shrink-0" />
          {copy.licenceLine ? `Registered microlender · ${copy.licenceLine}` : copy.tagline}
        </span>
        {copy.phone ? (
          <a href={copy.phone.href} className="hover:text-background">
            {copy.phone.display}
          </a>
        ) : null}
      </div>
    </div>
    <div className="border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Brand site={site} nameClassName="font-heading text-lg" />
        <nav className="hidden items-center gap-7 lg:flex" aria-label="Sections">
          {SECTION_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-[15px] font-medium text-foreground/65 hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <a
            href={site.portalUrl}
            className="rounded-lg px-3 py-2 text-sm font-medium text-foreground/75 hover:bg-muted hover:text-foreground"
          >
            <span className="sm:hidden">Sign in</span>
            <span className="hidden sm:inline">Client sign in</span>
          </a>
          <Link
            href="/apply"
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Apply
          </Link>
        </div>
      </div>
    </div>
  </header>
);

export const TrustHome = ({ site, copy }: TemplateProps) => (
  <>
    <section>
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-[1.1fr_1fr] lg:py-20">
        <div className="space-y-6">
          <Eyebrow>{copy.tagline}</Eyebrow>
          <h1 className="text-4xl leading-[1.1] sm:text-5xl lg:text-[3.4rem]">
            <span className="bg-[linear-gradient(transparent_78%,var(--highlight)_78%)]">
              {copy.headline}
            </span>
          </h1>
          <p className="max-w-lg text-lg text-muted-foreground">{copy.subheadline}</p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/apply"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Apply now <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/#loans"
              className="inline-flex h-11 items-center rounded-lg border bg-card px-5 text-sm font-semibold hover:bg-muted"
            >
              Explore loans
            </Link>
          </div>
          <dl className="grid max-w-lg grid-cols-3 gap-4 border-t pt-6">
            {[
              { value: '30%', label: 'Most you ever pay in finance charges' },
              { value: '50%+', label: 'Of your take-home pay stays yours' },
              { value: '5 min', label: 'To complete the application' },
            ].map((stat) => (
              <div key={stat.label}>
                <dt className="font-heading text-2xl font-semibold text-primary">{stat.value}</dt>
                <dd className="mt-1 text-xs leading-snug text-muted-foreground">{stat.label}</dd>
              </div>
            ))}
          </dl>
        </div>
        <LoanCalculator tenant={site.slug} products={copy.products} className="shadow-lg" />
      </div>
    </section>

    <section className="bg-foreground text-background/70">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-7 text-sm md:flex-row">
        <p className="font-heading text-lg italic text-background">
          “We will never lend you more than you can comfortably repay.”
        </p>
        <div className="flex flex-wrap justify-center gap-x-8 gap-y-1 text-[13px]">
          {GUARANTEES.map((item) => (
            <span key={item.title} className="font-medium text-background">
              {item.title}
            </span>
          ))}
        </div>
      </div>
    </section>

    <section id="loans" className="mx-auto max-w-6xl scroll-mt-28 px-4 py-16">
      <div className="mx-auto max-w-2xl text-center">
        <Eyebrow>Our loans</Eyebrow>
        <h2 className="mt-3 text-3xl sm:text-4xl">A loan for what you need</h2>
        <p className="mt-3 text-muted-foreground">
          Each one is assessed around what you can comfortably afford.
        </p>
      </div>
      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {copy.products.map((product) => (
          <article key={product.type} className="flex flex-col rounded-xl border bg-card p-6">
            <h3 className="text-xl">{product.title}</h3>
            <p className="mt-2 flex-1 text-sm text-muted-foreground">{product.blurb}</p>
            <dl className="mt-5 flex gap-8 border-t pt-4 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Repay in</dt>
                <dd className="font-medium">{product.term}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Collateral</dt>
                <dd className="font-medium">{product.collateral}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </section>

    <section id="how-it-works" className="scroll-mt-28 border-y bg-card">
      <div className="mx-auto max-w-6xl px-4 py-16">
        <div className="text-center">
          <Eyebrow>Simple by design</Eyebrow>
          <h2 className="mt-3 text-3xl sm:text-4xl">From application to offer in three steps</h2>
        </div>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {HOW_IT_WORKS.map((step, index) => (
            <li key={step.title} className="space-y-3">
              <span className="flex size-11 items-center justify-center rounded-full border border-primary/30 font-heading text-lg font-semibold text-primary">
                {index + 1}
              </span>
              <h3 className="text-xl">{step.title}</h3>
              <p className="text-sm text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-12 rounded-xl border bg-background p-6">
          <h3 className="text-lg">What you will need</h3>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {REQUIREMENTS.map((requirement) => (
              <li
                key={requirement}
                className="flex items-start gap-2 text-sm text-muted-foreground"
              >
                <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                {requirement}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>

    <section
      id="about"
      className="mx-auto grid max-w-6xl scroll-mt-28 gap-10 px-4 py-16 lg:grid-cols-2"
    >
      <div>
        <Eyebrow>About us</Eyebrow>
        <h2 className="mt-3 text-3xl sm:text-4xl">{site.name}</h2>
        <p className="mt-4 whitespace-pre-line leading-relaxed text-muted-foreground">
          {copy.about}
        </p>
      </div>
      <ul className="space-y-4">
        {GUARANTEES.map((item) => (
          <li key={item.title} className="rounded-xl border bg-card p-5">
            <h3 className="text-lg">{item.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
          </li>
        ))}
      </ul>
    </section>

    <section id="contact" className="scroll-mt-28 px-4 pb-16">
      <div className="mx-auto max-w-6xl rounded-3xl bg-brand-deep px-6 py-12 text-white sm:px-12">
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl text-white sm:text-4xl">Talk to us</h2>
            <p className="mt-3 max-w-md text-white/75">
              Questions before you apply? We are happy to walk you through it.
            </p>
            <Link
              href="/apply"
              className="mt-7 inline-flex h-11 items-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-[#16191c] hover:bg-white/90"
            >
              Start my application <ArrowRight className="size-4" />
            </Link>
          </div>
          <dl className="grid content-start gap-4 sm:grid-cols-2">
            {contactRows(copy).map((row) => (
              <div key={row.label}>
                <dt className="text-xs uppercase tracking-wider text-white/55">{row.label}</dt>
                <dd className="mt-1 font-medium">
                  {row.href ? (
                    <a href={row.href} className="hover:underline">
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
      </div>
    </section>
  </>
);

export const TrustFooter = ({ site, copy }: TemplateProps) => (
  <footer className="bg-foreground text-background/65">
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-start sm:justify-between">
      <div className="max-w-sm space-y-2">
        <p className="font-heading text-lg font-semibold text-background">{site.name}</p>
        <p className="text-sm leading-relaxed">
          We will never lend you more than you can comfortably repay.
        </p>
      </div>
      <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Footer">
        {SECTION_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className="hover:text-background">
            {link.label}
          </Link>
        ))}
        <a href={site.portalUrl} className="hover:text-background">
          Client sign in
        </a>
      </nav>
    </div>
    <div className="border-t border-background/10">
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-2 px-4 py-5 text-xs text-background/50 sm:flex-row">
        <span>
          <LegalLine copy={copy} />
        </span>
        <span>Powered by LoanPilot</span>
      </div>
    </div>
  </footer>
);
