import {
  ArrowRight,
  BadgeCheck,
  Calculator,
  FileSignature,
  Globe,
  LineChart,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';

const NAVY = '#25397a';
const DEEP = '#1b2a5e';
const LIME = '#d7df21';
// Where "Talk to us" goes. Set PLATFORM_CONTACT_EMAIL on the web container; with
// none set the page offers sign-in only rather than a made-up address.
const CONTACT_EMAIL = process.env.PLATFORM_CONTACT_EMAIL?.trim();
const CONTACT = CONTACT_EMAIL ? `mailto:${CONTACT_EMAIL}?subject=LoanPilot` : null;

const FEATURES = [
  {
    icon: Globe,
    title: 'Your own website',
    body: 'A branded landing page and online application on your own address, from a choice of designs.',
  },
  {
    icon: Calculator,
    title: 'Pricing that stays legal',
    body: 'Finance charges, terms and penalties are capped in the loan engine itself, in line with the Microlending Act.',
  },
  {
    icon: ShieldCheck,
    title: 'Affordability built in',
    body: 'Every application is checked so the borrower keeps at least half of their take-home pay.',
  },
  {
    icon: FileSignature,
    title: 'Agreements, signed',
    body: 'Loan and collateral agreements generated as PDFs with signatures, initials and your stamp.',
  },
  {
    icon: LineChart,
    title: 'Books and returns',
    body: 'Payments, expenses, a monthly report and the figures for the NAMFISA quarterly return.',
  },
  {
    icon: Users,
    title: 'A portal for your clients',
    body: 'Borrowers sign in to see their balance, schedule and statements — no phone call needed.',
  },
] as const;

const STEPS = [
  {
    title: 'We set you up',
    body: 'Your organisation, brand colour and web address are created for you.',
  },
  { title: 'You invite your team', body: 'Add staff with the permissions each role needs.' },
  { title: 'You start lending', body: 'Take applications online or capture them at the counter.' },
] as const;

const Wordmark = ({ className }: { className?: string }) => (
  <span className={className}>
    Loan<span style={{ color: LIME }}>Pilot</span>
  </span>
);

/** The platform's own page, shown on the root domain: what LoanPilot is, for lenders. */
export const PlatformLanding = ({ portalUrl }: { portalUrl: string }) => (
  <div className="flex min-h-svh flex-col bg-white text-[#16191c]">
    <header className="sticky top-0 z-40 border-b bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <span
          className="rounded-lg px-3 py-1.5 font-heading text-lg font-bold text-white"
          style={{ backgroundColor: NAVY }}
        >
          <Wordmark />
        </span>
        <div className="flex items-center gap-2">
          <a
            href={portalUrl}
            className="rounded-lg px-3 py-2 text-sm font-medium text-[#41474d] hover:bg-[#f1f2f7]"
          >
            Sign in
          </a>
          {CONTACT ? (
            <a
              href={CONTACT}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
              style={{ backgroundColor: NAVY }}
            >
              Talk to us
            </a>
          ) : null}
        </div>
      </div>
    </header>

    <main className="flex-1">
      <section
        className="relative overflow-hidden text-white"
        style={{ background: `linear-gradient(160deg, ${NAVY} 0%, ${DEEP} 100%)` }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.1]"
          style={{
            backgroundImage:
              'linear-gradient(currentColor 1px, transparent 1px), linear-gradient(90deg, currentColor 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
        <div className="relative mx-auto max-w-4xl px-4 py-20 text-center sm:py-28">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/25 px-3 py-1 text-xs font-medium text-white/80">
            <BadgeCheck className="size-3.5" /> Built for Namibian microlenders
          </span>
          <h1 className="mt-6 font-heading text-4xl font-bold leading-[1.05] tracking-tight text-white sm:text-6xl">
            Run your whole loan book in <span style={{ color: LIME }}>one place</span>.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-white/75">
            LoanPilot is lending software for licensed microlenders: online applications,
            affordability checks, agreements, repayments and regulatory reporting — under your own
            brand.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {CONTACT ? (
              <a
                href={CONTACT}
                className="inline-flex h-12 items-center gap-2 rounded-lg px-6 text-sm font-semibold text-[#16191c] hover:opacity-90"
                style={{ backgroundColor: LIME }}
              >
                Talk to us <ArrowRight className="size-4" />
              </a>
            ) : null}
            <a
              href={portalUrl}
              className="inline-flex h-12 items-center rounded-lg border border-white/30 px-6 text-sm font-semibold text-white hover:bg-white/10"
            >
              Sign in
            </a>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="max-w-xl font-heading text-3xl font-bold tracking-tight sm:text-4xl">
          Everything between an application and a settled loan
        </h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <article key={feature.title} className="rounded-2xl border border-[#e1e3ee] p-6">
              <span
                className="flex size-10 items-center justify-center rounded-xl"
                style={{ backgroundColor: '#eef1f8', color: NAVY }}
              >
                <feature.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-sans text-lg font-semibold tracking-normal">
                {feature.title}
              </h3>
              <p className="mt-2 text-sm text-[#5b6072]">{feature.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-[#f4f5fa]">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
              Getting started
            </h2>
            <p className="mt-3 text-[#5b6072]">
              Each lender is set up by us, so your data, staff and clients are kept separate from
              every other lender on the platform.
            </p>
            <p className="mt-6 flex items-center gap-2 text-sm text-[#5b6072]">
              <Smartphone className="size-4" /> Works on a phone, a tablet or a desktop.
            </p>
          </div>
          <ol className="space-y-4">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="flex gap-4 rounded-2xl border border-[#e1e3ee] bg-white p-5"
              >
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-full font-heading text-sm font-bold text-white"
                  style={{ backgroundColor: NAVY }}
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="font-sans text-base font-semibold tracking-normal">
                    {step.title}
                  </h3>
                  <p className="mt-1 text-sm text-[#5b6072]">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <div
          className="rounded-3xl px-6 py-14 text-center text-white"
          style={{ backgroundColor: DEEP }}
        >
          <h2 className="font-heading text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Want to see it with your own loan book?
          </h2>
          <p className="mx-auto mt-3 max-w-md text-white/75">
            {CONTACT
              ? 'Tell us about your business and we will set up a trial for you.'
              : 'Lenders are enrolled by the LoanPilot team. Already enrolled? Sign in.'}
          </p>
          <a
            href={CONTACT ?? portalUrl}
            className="mt-7 inline-flex h-12 items-center gap-2 rounded-lg px-6 text-sm font-semibold text-[#16191c] hover:opacity-90"
            style={{ backgroundColor: LIME }}
          >
            {CONTACT ? 'Talk to us' : 'Sign in'} <ArrowRight className="size-4" />
          </a>
        </div>
      </section>
    </main>

    <footer className="border-t border-[#e1e3ee]">
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-2 px-4 py-6 text-xs text-[#5b6072] sm:flex-row">
        <span>© {new Date().getFullYear()} LoanPilot. Micro-lending management for Namibia.</span>
        <a href={portalUrl} className="hover:text-[#16191c]">
          Sign in
        </a>
      </div>
    </footer>
  </div>
);
