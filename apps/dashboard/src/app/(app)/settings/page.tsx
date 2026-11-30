'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Building2,
  Globe,
  PenLine,
  Percent,
  Receipt,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import {
  FeeSettingsCard,
  LenderIdentityCard,
  ProductsCard,
  SigningCard,
} from '@/components/settings/settings-cards';
import { AiSettingsCard } from '@/components/settings/ai-settings-card';
import { WebsiteSettingsCard } from '@/components/settings/website-settings-card';
import { cn } from '@/lib/utils';

interface Section {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  render: () => React.ReactNode;
}

const SECTIONS: Section[] = [
  {
    id: 'business',
    label: 'Business details',
    hint: 'Name, licence, contacts and logo',
    icon: Building2,
    render: () => <LenderIdentityCard />,
  },
  {
    id: 'website',
    label: 'Website',
    hint: 'Your public site and client portal',
    icon: Globe,
    render: () => <WebsiteSettingsCard />,
  },
  {
    id: 'fees',
    label: 'Levies & fees',
    hint: 'What is added to every loan',
    icon: Receipt,
    render: () => <FeeSettingsCard />,
  },
  {
    id: 'plans',
    label: 'Rate plans',
    hint: 'Interest rates you lend at',
    icon: Percent,
    render: () => <ProductsCard />,
  },
  {
    id: 'signing',
    label: 'Signing & stamp',
    hint: 'How documents are signed',
    icon: PenLine,
    render: () => <SigningCard />,
  },
  {
    id: 'ai',
    label: 'AI review',
    hint: 'Document checks on applications',
    icon: Sparkles,
    render: () => <AiSettingsCard />,
  },
];

const Settings = () => {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const active = SECTIONS.find((section) => section.id === params.get('section')) ?? SECTIONS[0];

  const open = (id: string): void => {
    router.replace(`${pathname}?section=${id}`, { scroll: false });
  };

  return (
    <div>
      <PageHeader
        title="Settings"
        description="How your organisation lends, signs and is presented."
      />
      <div className="grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav
          aria-label="Settings sections"
          className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:sticky lg:top-20 lg:flex-col lg:self-start lg:overflow-visible lg:pb-0"
        >
          {SECTIONS.map((section) => {
            const selected = section.id === active?.id;

            return (
              <button
                key={section.id}
                type="button"
                aria-current={selected ? 'page' : undefined}
                onClick={() => open(section.id)}
                className={cn(
                  'flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                  selected
                    ? 'bg-muted font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <section.icon className="size-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block whitespace-nowrap">{section.label}</span>
                  <span className="hidden truncate text-xs font-normal text-muted-foreground lg:block">
                    {section.hint}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
        <div className="min-w-0 max-w-4xl">{active?.render()}</div>
      </div>
    </div>
  );
};

const SettingsPage = () => (
  <Suspense fallback={null}>
    <Settings />
  </Suspense>
);

export default SettingsPage;
