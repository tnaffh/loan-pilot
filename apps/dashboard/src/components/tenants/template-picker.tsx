'use client';

import { Check } from 'lucide-react';
import type { SiteTemplate } from '@loan-pilot/domain';
import { cn } from '@/lib/utils';

/**
 * A miniature of each landing-page template, drawn in CSS so it always shows
 * the lender's own colour. Schematic, not a screenshot: enough to tell the
 * looks apart.
 */
const Thumbnail = ({ id, accent }: { id: string; accent: string }) => {
  if (id === 'fintech') {
    return (
      <div className="flex h-full flex-col gap-1.5 bg-slate-50 p-2.5">
        <div className="flex items-center justify-between">
          <span className="h-1.5 w-8 rounded-full bg-slate-800" />
          <span className="h-2.5 w-7 rounded-full" style={{ backgroundColor: accent }} />
        </div>
        <div className="mt-1 grid flex-1 grid-cols-2 gap-2">
          <div className="space-y-1.5 pt-1">
            <span className="block h-2 w-full rounded bg-slate-800" />
            <span className="block h-2 w-3/4 rounded bg-slate-800" />
            <span className="block h-1 w-full rounded bg-slate-300" />
          </div>
          <div className="rounded-md border border-slate-200 bg-white p-1.5 shadow-sm">
            <span className="block h-1 w-1/2 rounded bg-slate-300" />
            <span className="mt-1.5 block h-1 w-full rounded-full bg-slate-200">
              <span className="block h-1 w-2/3 rounded-full" style={{ backgroundColor: accent }} />
            </span>
            <span className="mt-1.5 block h-2.5 rounded" style={{ backgroundColor: accent }} />
          </div>
        </div>
      </div>
    );
  }

  if (id === 'bold') {
    return (
      <div className="flex h-full flex-col" style={{ backgroundColor: accent }}>
        <div className="flex items-center justify-between p-2.5">
          <span className="h-1.5 w-8 rounded-full bg-white" />
          <span className="h-2.5 w-7 rounded-sm bg-white" />
        </div>
        <div className="flex-1 space-y-1.5 px-2.5">
          <span className="block h-3 w-full rounded-sm bg-white" />
          <span className="block h-3 w-2/3 rounded-sm bg-white" />
          <span className="block h-1 w-1/2 rounded bg-white/60" />
        </div>
        <div className="grid grid-cols-3 gap-1 bg-white p-1.5">
          <span className="h-3 rounded-sm bg-slate-200" />
          <span className="h-3 rounded-sm bg-slate-200" />
          <span className="h-3 rounded-sm bg-slate-200" />
        </div>
      </div>
    );
  }

  if (id === 'rfs') {
    return (
      <div className="flex h-full flex-col bg-white">
        <span className="h-2 bg-slate-900" />
        <div className="flex items-center justify-between px-2.5 py-1.5">
          <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: accent }} />
          <span className="h-2.5 w-7 rounded" style={{ backgroundColor: accent }} />
        </div>
        <div className="grid flex-1 grid-cols-2 gap-2 px-2.5">
          <div className="space-y-1.5 pt-1">
            <span className="block h-2 w-full rounded bg-slate-800" />
            <span className="block h-2 w-2/3 rounded bg-slate-800" />
            <span className="block h-1 w-1/3 rounded bg-lime-400" />
          </div>
          <div className="mb-2 rounded-md border border-slate-200" />
        </div>
      </div>
    );
  }

  // trust
  return (
    <div className="flex h-full flex-col bg-[#faf8f4] p-2.5">
      <div className="flex items-center justify-between">
        <span className="h-1.5 w-8 rounded-full bg-stone-700" />
        <span
          className="h-2.5 w-7 rounded-sm border"
          style={{ borderColor: accent, backgroundColor: 'transparent' }}
        />
      </div>
      <div className="mt-3 flex flex-1 flex-col items-center gap-1.5">
        <span className="block h-2 w-3/4 rounded bg-stone-800" />
        <span className="block h-2 w-1/2 rounded bg-stone-800" />
        <span className="block h-1 w-2/3 rounded bg-stone-300" />
        <span className="mt-1 h-2.5 w-10 rounded-sm" style={{ backgroundColor: accent }} />
      </div>
    </div>
  );
};

/** Radio-card picker over the landing-page templates a lender may use. */
export const TemplatePicker = ({
  templates,
  value,
  accent,
  onChange,
  disabled,
}: {
  templates: readonly SiteTemplate[];
  value: string;
  accent: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) => (
  <div role="radiogroup" aria-label="Landing page template" className="grid gap-3 sm:grid-cols-3">
    {templates.map((template) => {
      const selected = template.id === value;

      return (
        <button
          key={template.id}
          type="button"
          role="radio"
          aria-checked={selected}
          disabled={disabled}
          onClick={() => onChange(template.id)}
          className={cn(
            'group overflow-hidden rounded-lg border text-left transition-shadow outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-60',
            selected ? 'border-foreground ring-1 ring-foreground' : 'hover:border-foreground/40',
          )}
        >
          <div className="relative h-24 border-b">
            <Thumbnail id={template.id} accent={accent} />
            {selected ? (
              <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-foreground text-background">
                <Check className="size-3" />
              </span>
            ) : null}
          </div>
          <div className="p-2.5">
            <div className="text-sm font-medium">{template.name}</div>
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
              {template.description}
            </p>
          </div>
        </button>
      );
    })}
  </div>
);
